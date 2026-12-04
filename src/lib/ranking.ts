import type { Results } from "@/types";

const roundScore = (score: number) => Math.round(score * 100) / 100;

/**
 * Computes standard competition rankings (1, 1, 3, 4...) for a list of results
 * sorted by `total_weighted_score` descending. Tied scores receive the same rank.
 */
export function computeRankMap(results: Results[]): Map<string, number> {
  const sorted = [...results].sort(
    (a, b) => b.total_weighted_score - a.total_weighted_score
  );

  const rankMap = new Map<string, number>();
  let currentRank = 1;

  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) {
      const prevScore = roundScore(sorted[i - 1].total_weighted_score);
      const currScore = roundScore(sorted[i].total_weighted_score);
      if (currScore < prevScore) {
        currentRank = i + 1;
      }
    }
    rankMap.set(sorted[i].id, currentRank);
  }

  return rankMap;
}

export interface EvictionEvaluation {
  isEvicted: boolean;
  isTiedAtCutoff: boolean;
}

/**
 * Evaluates whether a result falls into the bottom `evictedCount` spots while
 * detecting score ties across the eviction boundary so ties are never silently
 * broken arbitrarily.
 */
export function getEvictionStatus(
  resultId: string,
  allResults: Results[],
  evictedCount: number
): EvictionEvaluation {
  const safeCount = Math.max(0, Math.floor(evictedCount));
  if (safeCount === 0 || allResults.length === 0) {
    return { isEvicted: false, isTiedAtCutoff: false };
  }

  const sorted = [...allResults].sort(
    (a, b) => b.total_weighted_score - a.total_weighted_score
  );

  const target = sorted.find((r) => r.id === resultId);
  if (!target) {
    return { isEvicted: false, isTiedAtCutoff: false };
  }

  if (safeCount >= sorted.length) {
    return { isEvicted: true, isTiedAtCutoff: false };
  }

  const cutoffIndex = sorted.length - safeCount;
  const lastRetainedScore = roundScore(sorted[cutoffIndex - 1].total_weighted_score);
  const firstEvictedScore = roundScore(sorted[cutoffIndex].total_weighted_score);
  const targetScore = roundScore(target.total_weighted_score);

  const boundaryHasTie = lastRetainedScore === firstEvictedScore;

  if (boundaryHasTie && targetScore === firstEvictedScore) {
    return { isEvicted: false, isTiedAtCutoff: true };
  }

  return {
    isEvicted: targetScore <= firstEvictedScore,
    isTiedAtCutoff: false,
  };
}
