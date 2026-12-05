import { createClient } from "@/lib/supabase/client";

const STORAGE_KEY_PREFIX = "eval_feedback_";

function makeLocalKey(evaluationPeriodId: string, periodEvaluatorId: string) {
  return `${STORAGE_KEY_PREFIX}${evaluationPeriodId}_${periodEvaluatorId}`;
}

function readLocalEvaluatorFeedback(
  evaluationPeriodId: string,
  periodEvaluatorId: string
): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(
      makeLocalKey(evaluationPeriodId, periodEvaluatorId)
    );
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeLocalEvaluatorFeedback(
  evaluationPeriodId: string,
  periodEvaluatorId: string,
  targetDormerId: string,
  comment: string
) {
  if (typeof window === "undefined") return;
  try {
    const current = readLocalEvaluatorFeedback(
      evaluationPeriodId,
      periodEvaluatorId
    );
    if (comment) {
      current[targetDormerId] = comment;
    } else {
      delete current[targetDormerId];
    }
    window.localStorage.setItem(
      makeLocalKey(evaluationPeriodId, periodEvaluatorId),
      JSON.stringify(current)
    );
  } catch {
    // ignore storage quota errors
  }
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string }).code ?? "";
  const message = ((error as { message?: string }).message ?? "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    message.includes("evaluator_feedback")
  );
}

export async function saveEvaluatorFeedback(params: {
  evaluationPeriodId: string;
  periodEvaluatorId: string;
  targetDormerId: string;
  comment: string;
}): Promise<{ savedToDb: boolean; missingTable: boolean }> {
  const cleaned = params.comment.trim().slice(0, 500);
  writeLocalEvaluatorFeedback(
    params.evaluationPeriodId,
    params.periodEvaluatorId,
    params.targetDormerId,
    cleaned
  );

  const supabase = createClient();

  const { data: existing, error: selectError } = await supabase
    .from("evaluator_feedback")
    .select("id")
    .eq("evaluation_period_id", params.evaluationPeriodId)
    .eq("period_evaluator_id", params.periodEvaluatorId)
    .eq("target_dormer_id", params.targetDormerId)
    .maybeSingle();

  if (selectError) {
    const missingTable = isMissingTableError(selectError);
    if (!missingTable) {
      console.error("Error checking evaluator feedback:", selectError);
    }
    return { savedToDb: false, missingTable };
  }

  if (!cleaned) {
    if (existing) {
      await supabase.from("evaluator_feedback").delete().eq("id", existing.id);
    }
    return { savedToDb: true, missingTable: false };
  }

  if (existing) {
    const { error } = await supabase
      .from("evaluator_feedback")
      .update({ comment: cleaned })
      .eq("id", existing.id);
    if (error) {
      console.error("Error updating evaluator feedback:", error);
      return { savedToDb: false, missingTable: isMissingTableError(error) };
    }
  } else {
    const { error } = await supabase.from("evaluator_feedback").insert({
      evaluation_period_id: params.evaluationPeriodId,
      period_evaluator_id: params.periodEvaluatorId,
      target_dormer_id: params.targetDormerId,
      comment: cleaned,
    });
    if (error) {
      console.error("Error inserting evaluator feedback:", error);
      return { savedToDb: false, missingTable: isMissingTableError(error) };
    }
  }

  return { savedToDb: true, missingTable: false };
}

export async function fetchFeedbackByEvaluator(
  evaluationPeriodId: string,
  periodEvaluatorId: string
): Promise<Record<string, string>> {
  const localMap = readLocalEvaluatorFeedback(
    evaluationPeriodId,
    periodEvaluatorId
  );
  const supabase = createClient();
  const { data, error } = await supabase
    .from("evaluator_feedback")
    .select("target_dormer_id, comment")
    .eq("evaluation_period_id", evaluationPeriodId)
    .eq("period_evaluator_id", periodEvaluatorId);

  if (error || !data) {
    return localMap;
  }

  const merged: Record<string, string> = { ...localMap };
  for (const row of data as { target_dormer_id: string; comment: string }[]) {
    if (row.comment?.trim()) {
      merged[row.target_dormer_id] = row.comment.trim();
    }
  }
  return merged;
}

export async function fetchAnonymousFeedbackForDormer(
  evaluationPeriodId: string,
  targetDormerId: string
): Promise<string[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("evaluator_feedback")
    .select("comment")
    .eq("evaluation_period_id", evaluationPeriodId)
    .eq("target_dormer_id", targetDormerId);

  if (!error && data) {
    return (data as { comment: string }[])
      .map((r) => (r.comment ?? "").trim())
      .filter(Boolean);
  }

  // Fallback: collect from localStorage across evaluators for this period
  if (typeof window === "undefined") return [];
  const comments: string[] = [];
  const prefix = `${STORAGE_KEY_PREFIX}${evaluationPeriodId}_`;
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (!key || !key.startsWith(prefix)) continue;
    try {
      const map = JSON.parse(
        window.localStorage.getItem(key) || "{}"
      ) as Record<string, string>;
      const c = map[targetDormerId]?.trim();
      if (c) comments.push(c);
    } catch {
      // ignore malformed entry
    }
  }
  return comments;
}
