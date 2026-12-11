import {
  ObjectiveScores,
  SubjectiveScores,
  ExtendedPeriodCriteria,
  Dormer,
  Results,
  ResultsPerCriteria,
} from "@/types";
import { createClient } from "@/lib/supabase/client";
import { isDormerExempt } from "@/lib/dormer-status";

/**
 * Computes a trimmed mean (Olympic scoring) to resist extreme "glaze" or "hate"
 * outlier votes. When there are 3+ scores, drops at least the single highest and
 * single lowest score (10% from each end for larger groups) before averaging.
 * Falls back to the arithmetic mean when fewer than 3 scores exist.
 */
export function calculateTrimmedMean(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);

  if (sorted.length >= 3) {
    const trimCount = Math.max(1, Math.floor(sorted.length * 0.1));
    if (trimCount * 2 < sorted.length) {
      const trimmed = sorted.slice(trimCount, sorted.length - trimCount);
      return trimmed.reduce((sum, v) => sum + v, 0) / trimmed.length;
    }
  }

  return sorted.reduce((sum, v) => sum + v, 0) / sorted.length;
}

/**
 * Safely calculates and synchronizes `results_per_criteria` and `results` for
 * an evaluation period without destructively wiping rows beforehand.
 */
export async function storeResultsPerDormer(evaluationPeriodId: string) {
  const supabase = createClient();

  try {
    const { data: dormersData, error: dormersError } = await supabase
      .from("dormers")
      .select("*");

    if (dormersError) throw dormersError;
    const dormers = ((dormersData ?? []) as Dormer[]).filter(
      (d) => !isDormerExempt(d)
    );

    const { data: periodCriteriaData, error: periodCriteriaError } =
      await supabase
        .from("period_criteria")
        .select("*")
        .eq("evaluation_period_id", evaluationPeriodId);

    if (periodCriteriaError) throw periodCriteriaError;
    const periodCriteria = (periodCriteriaData ?? []) as ExtendedPeriodCriteria[];

    if (periodCriteria.length === 0 || dormers.length === 0) {
      return {
        resultsPerCriteria: [] as ResultsPerCriteria[],
        results: [] as Results[],
      };
    }

    const BATCH_SIZE = 1000;

    const subjectiveScores: SubjectiveScores[] = [];
    let subjectivePage = 0;
    while (true) {
      const { data, error } = await supabase
        .from("subjective_scores")
        .select("*")
        .eq("evaluation_period_id", evaluationPeriodId)
        .range(
          subjectivePage * BATCH_SIZE,
          (subjectivePage + 1) * BATCH_SIZE - 1
        );

      if (error) throw error;
      const batch = (data ?? []) as SubjectiveScores[];
      subjectiveScores.push(...batch);
      if (batch.length < BATCH_SIZE) break;
      subjectivePage++;
    }

    const objectiveScores: ObjectiveScores[] = [];
    let objectivePage = 0;
    while (true) {
      const { data, error } = await supabase
        .from("objective_scores")
        .select("*")
        .eq("evaluation_period_id", evaluationPeriodId)
        .range(
          objectivePage * BATCH_SIZE,
          (objectivePage + 1) * BATCH_SIZE - 1
        );

      if (error) throw error;
      const batch = (data ?? []) as ObjectiveScores[];
      objectiveScores.push(...batch);
      if (batch.length < BATCH_SIZE) break;
      objectivePage++;
    }

    const resultsPerCriteriaData: Omit<ResultsPerCriteria, "id">[] = [];
    const dormersWithScores = new Set<string>();

    for (const dormer of dormers) {
      for (const pc of periodCriteria) {
        const subjectiveScoresForCriteria = subjectiveScores.filter(
          (ss) =>
            ss.period_criteria_id === pc.id &&
            ss.target_dormer_id === dormer.id
        );

        const objectiveScoresForCriteria = objectiveScores.filter(
          (os) =>
            os.period_criteria_id === pc.id &&
            os.target_dormer_id === dormer.id
        );

        let rawScore = 0;

        if (subjectiveScoresForCriteria.length > 0) {
          dormersWithScores.add(dormer.id);
          rawScore = calculateTrimmedMean(
            subjectiveScoresForCriteria.map((ss) => ss.score || 0)
          );
        } else if (objectiveScoresForCriteria.length > 0) {
          dormersWithScores.add(dormer.id);
          const sumObjectiveScores = objectiveScoresForCriteria.reduce(
            (sum, os) => sum + (os.score || 0),
            0
          );
          rawScore = sumObjectiveScores / objectiveScoresForCriteria.length;
        }

        // Guard against division by zero if max_score is 0 or invalid
        const normalizedScore =
          pc.max_score > 0 ? rawScore / pc.max_score : 0;
        const weightedScore = Number(
          (normalizedScore * (pc.weight || 0)).toFixed(4)
        );

        resultsPerCriteriaData.push({
          period_criteria_id: pc.id,
          target_dormer_id: dormer.id,
          total_score: weightedScore,
          evaluation_period_id: evaluationPeriodId,
        });
      }
    }

    const resultsData: Omit<Results, "id">[] = [];

    for (const dormer of dormers) {
      // Include every dormer that has at least one recorded score, even if their total is 0
      if (!dormersWithScores.has(dormer.id)) continue;

      const dormerResults = resultsPerCriteriaData.filter(
        (rpc) => rpc.target_dormer_id === dormer.id
      );

      const totalWeightedScore = Number(
        dormerResults
          .reduce((sum, rpc) => sum + rpc.total_score, 0)
          .toFixed(4)
      );

      resultsData.push({
        target_dormer_id: dormer.id,
        total_weighted_score: totalWeightedScore,
        evaluation_period_id: evaluationPeriodId,
      });
    }

    // Non-destructive sync for `results_per_criteria`
    const { data: existingRpcRows, error: fetchRpcError } = await supabase
      .from("results_per_criteria")
      .select("id, period_criteria_id, target_dormer_id, total_score")
      .eq("evaluation_period_id", evaluationPeriodId);

    if (fetchRpcError) throw fetchRpcError;

    const existingRpcMap = new Map<string, { id: string; total_score: number }>();
    for (const row of existingRpcRows ?? []) {
      const key = `${row.period_criteria_id}:${row.target_dormer_id}`;
      existingRpcMap.set(key, { id: row.id, total_score: row.total_score });
    }

    const rpcToInsert: Omit<ResultsPerCriteria, "id">[] = [];
    const rpcToUpdate: { id: string; total_score: number }[] = [];
    const activeRpcKeys = new Set<string>();

    for (const item of resultsPerCriteriaData) {
      const key = `${item.period_criteria_id}:${item.target_dormer_id}`;
      activeRpcKeys.add(key);
      const existing = existingRpcMap.get(key);
      if (!existing) {
        rpcToInsert.push(item);
      } else if (existing.total_score !== item.total_score) {
        rpcToUpdate.push({ id: existing.id, total_score: item.total_score });
      }
    }

    const rpcIdsToDelete: string[] = [];
    for (const [key, val] of existingRpcMap.entries()) {
      if (!activeRpcKeys.has(key)) {
        rpcIdsToDelete.push(val.id);
      }
    }

    if (rpcToInsert.length > 0) {
      const { error } = await supabase
        .from("results_per_criteria")
        .insert(rpcToInsert);
      if (error) throw error;
    }

    for (const upd of rpcToUpdate) {
      const { error } = await supabase
        .from("results_per_criteria")
        .update({ total_score: upd.total_score })
        .eq("id", upd.id);
      if (error) throw error;
    }

    if (rpcIdsToDelete.length > 0) {
      const { error } = await supabase
        .from("results_per_criteria")
        .delete()
        .in("id", rpcIdsToDelete);
      if (error) throw error;
    }

    // Non-destructive sync for `results`
    const { data: existingResultRows, error: fetchResultsError } =
      await supabase
        .from("results")
        .select("id, target_dormer_id, total_weighted_score")
        .eq("evaluation_period_id", evaluationPeriodId);

    if (fetchResultsError) throw fetchResultsError;

    const existingResultMap = new Map<
      string,
      { id: string; total_weighted_score: number }
    >();
    for (const row of existingResultRows ?? []) {
      existingResultMap.set(row.target_dormer_id, {
        id: row.id,
        total_weighted_score: row.total_weighted_score,
      });
    }

    const resultsToInsert: Omit<Results, "id">[] = [];
    const resultsToUpdate: { id: string; total_weighted_score: number }[] = [];
    const activeDormerIds = new Set<string>();

    for (const item of resultsData) {
      activeDormerIds.add(item.target_dormer_id);
      const existing = existingResultMap.get(item.target_dormer_id);
      if (!existing) {
        resultsToInsert.push(item);
      } else if (existing.total_weighted_score !== item.total_weighted_score) {
        resultsToUpdate.push({
          id: existing.id,
          total_weighted_score: item.total_weighted_score,
        });
      }
    }

    const resultIdsToDelete: string[] = [];
    for (const [dormerId, val] of existingResultMap.entries()) {
      if (!activeDormerIds.has(dormerId)) {
        resultIdsToDelete.push(val.id);
      }
    }

    if (resultsToInsert.length > 0) {
      const { error } = await supabase.from("results").insert(resultsToInsert);
      if (error) throw error;
    }

    for (const upd of resultsToUpdate) {
      const { error } = await supabase
        .from("results")
        .update({ total_weighted_score: upd.total_weighted_score })
        .eq("id", upd.id);
      if (error) throw error;
    }

    if (resultIdsToDelete.length > 0) {
      const { error } = await supabase
        .from("results")
        .delete()
        .in("id", resultIdsToDelete);
      if (error) throw error;
    }

    const [{ data: finalRpc, error: finalRpcErr }, { data: finalRes, error: finalResErr }] =
      await Promise.all([
        supabase
          .from("results_per_criteria")
          .select("*")
          .eq("evaluation_period_id", evaluationPeriodId),
        supabase
          .from("results")
          .select("*")
          .eq("evaluation_period_id", evaluationPeriodId),
      ]);

    if (finalRpcErr) throw finalRpcErr;
    if (finalResErr) throw finalResErr;

    return {
      resultsPerCriteria: (finalRpc ?? []) as ResultsPerCriteria[],
      results: (finalRes ?? []) as Results[],
    };
  } catch (error) {
    console.error("Error in storeResultsPerDormer:", error);
    throw error;
  }
}
