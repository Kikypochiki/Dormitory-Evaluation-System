import type {
  Dormer,
  ExtendedPeriodCriteria,
  PeriodEvaluators,
  SubjectiveScores,
} from "@/types";

export type AnomalyFlagType =
  | "zero_variance"
  | "roommate_bias"
  | "extreme_outliers";

export interface OutlierVoteDetail {
  dormerName: string;
  criteriaName: string;
  givenScore: number;
  peerMedian: number;
  maxScore: number;
  direction: "high" | "low";
}

export interface EvaluatorAnomalyFlag {
  type: AnomalyFlagType;
  label: string;
  severity: "warning" | "high";
  description: string;
}

export interface EvaluatorAuditReport {
  periodEvaluatorId: string;
  dormerId: string;
  evaluatorName: string;
  evaluatorRoom: string;
  evaluatorStatus: PeriodEvaluators["evaluator_status"];
  dormersScoredCount: number;
  totalVotesCount: number;
  averagePct: number | null;
  flags: EvaluatorAnomalyFlag[];
  outliers: OutlierVoteDetail[];
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance =
    values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Analyzes subjective scores for an evaluation period to surface potential
 * evaluator anomalies: uniform/lazy voting, roommate glazing bias, and extreme
 * outlier votes far from the peer median.
 */
export function analyzeEvaluatorAnomalies(params: {
  evaluators: PeriodEvaluators[];
  dormers: Dormer[];
  criteria: ExtendedPeriodCriteria[];
  scores: SubjectiveScores[];
}): EvaluatorAuditReport[] {
  const { evaluators, dormers, criteria, scores } = params;

  const dormerMap = new Map(dormers.map((d) => [d.id, d]));
  const criteriaMap = new Map(criteria.map((c) => [c.id, c]));

  // Group all scores by (target_dormer_id, period_criteria_id) for peer medians
  const peerGroupMap = new Map<string, number[]>();
  for (const s of scores) {
    const key = `${s.target_dormer_id}:${s.period_criteria_id}`;
    const arr = peerGroupMap.get(key) ?? [];
    arr.push(s.score);
    peerGroupMap.set(key, arr);
  }

  const peerMedianMap = new Map<string, { med: number; count: number }>();
  for (const [key, vals] of peerGroupMap.entries()) {
    peerMedianMap.set(key, { med: median(vals), count: vals.length });
  }

  const reports: EvaluatorAuditReport[] = evaluators.map((ev) => {
    const evDormer = dormerMap.get(ev.dormer_id);
    const evaluatorName = evDormer
      ? `${evDormer.first_name} ${evDormer.last_name}`
      : `Evaluator ${ev.id.slice(0, 8)}`;
    const evaluatorRoom = evDormer?.room ?? "";

    const evScores = scores.filter((s) => s.period_evaluator_id === ev.id);
    const dormersScored = new Set(evScores.map((s) => s.target_dormer_id));

    const normalizedAll: number[] = [];
    const roommateNorms: number[] = [];
    const nonRoommateNorms: number[] = [];
    const outliers: OutlierVoteDetail[] = [];

    for (const s of evScores) {
      const pc = criteriaMap.get(s.period_criteria_id);
      const maxScore = pc?.max_score && pc.max_score > 0 ? pc.max_score : 10;
      const norm = s.score / maxScore;
      normalizedAll.push(norm);

      const targetDormer = dormerMap.get(s.target_dormer_id);
      if (evaluatorRoom && targetDormer?.room) {
        if (targetDormer.room === evaluatorRoom) {
          roommateNorms.push(norm);
        } else {
          nonRoommateNorms.push(norm);
        }
      }

      const peerInfo = peerMedianMap.get(
        `${s.target_dormer_id}:${s.period_criteria_id}`
      );
      if (peerInfo && peerInfo.count >= 3) {
        const diff = (s.score - peerInfo.med) / maxScore;
        if (Math.abs(diff) >= 0.35) {
          outliers.push({
            dormerName: targetDormer
              ? `${targetDormer.first_name} ${targetDormer.last_name}`
              : "Unknown Dormer",
            criteriaName: pc?.criteria?.name ?? "Criterion",
            givenScore: s.score,
            peerMedian: Number(peerInfo.med.toFixed(2)),
            maxScore,
            direction: diff > 0 ? "high" : "low",
          });
        }
      }
    }

    const flags: EvaluatorAnomalyFlag[] = [];

    // 1. Uniform / zero-variance voting
    if (dormersScored.size >= 3 && normalizedAll.length >= 3) {
      const sd = stdDev(normalizedAll);
      if (sd < 0.02) {
        flags.push({
          type: "zero_variance",
          label: "Uniform Voting",
          severity: "warning",
          description: `Gave virtually identical scores across all ${dormersScored.size} dormers evaluated (SD ${(sd * 100).toFixed(1)}%).`,
        });
      }
    }

    // 2. Roommate bias (glazing roommates vs non-roommates)
    if (roommateNorms.length >= 1 && nonRoommateNorms.length >= 2) {
      const rmAvg =
        roommateNorms.reduce((a, b) => a + b, 0) / roommateNorms.length;
      const nonRmAvg =
        nonRoommateNorms.reduce((a, b) => a + b, 0) / nonRoommateNorms.length;
      const gap = rmAvg - nonRmAvg;
      if (gap >= 0.25) {
        flags.push({
          type: "roommate_bias",
          label: "Roommate Bias",
          severity: "high",
          description: `Scored roommates ${(rmAvg * 100).toFixed(0)}% on average vs ${(nonRmAvg * 100).toFixed(0)}% for other dormers (+${(gap * 100).toFixed(0)} pts).`,
        });
      }
    }

    // 3. Extreme outlier votes compared to peer median
    if (outliers.length > 0) {
      flags.push({
        type: "extreme_outliers",
        label: `${outliers.length} Extreme Outlier${outliers.length > 1 ? "s" : ""}`,
        severity: outliers.length >= 3 ? "high" : "warning",
        description: `${outliers.length} vote${outliers.length > 1 ? "s" : ""} deviated by 35%+ of the max scale from the peer median.`,
      });
    }

    const averagePct =
      normalizedAll.length > 0
        ? Math.round(
            (normalizedAll.reduce((a, b) => a + b, 0) / normalizedAll.length) *
              100
          )
        : null;

    return {
      periodEvaluatorId: ev.id,
      dormerId: ev.dormer_id,
      evaluatorName,
      evaluatorRoom,
      evaluatorStatus: ev.evaluator_status,
      dormersScoredCount: dormersScored.size,
      totalVotesCount: evScores.length,
      averagePct,
      flags,
      outliers,
    };
  });

  // Sort flagged evaluators first, then by number of flags descending
  reports.sort((a, b) => b.flags.length - a.flags.length);
  return reports;
}
