import { createClient } from "@/lib/supabase/client";
import type { Dormer, DormerStatus } from "@/types";

const STORAGE_PREFIX = "dormer_status_";

const VALID_STATUSES = new Set<DormerStatus>([
  "active",
  "exempt",
  "evicted",
  "inactive",
]);

function isValidDormerStatus(val: unknown): val is DormerStatus {
  return typeof val === "string" && VALID_STATUSES.has(val as DormerStatus);
}

export function getDormerStatus(dormer: Dormer | undefined | null): DormerStatus {
  if (!dormer) return "active";

  if (isValidDormerStatus(dormer.status)) {
    return dormer.status;
  }

  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem(`${STORAGE_PREFIX}${dormer.id}`);
    if (isValidDormerStatus(stored)) {
      return stored;
    }
  }

  return "active";
}

/**
 * Returns true if the dormer is an active resident who should be evaluated and ranked.
 */
export function isDormerActive(dormer: Dormer | undefined | null): boolean {
  return getDormerStatus(dormer) === "active";
}

/**
 * Returns true if the person is exempt from being evaluated (e.g., Adviser, SA, Officer).
 */
export function isDormerExempt(dormer: Dormer | undefined | null): boolean {
  return getDormerStatus(dormer) === "exempt";
}

/**
 * Returns true if the person is eligible to act as an evaluator (`active` or `exempt`).
 */
export function canDormerEvaluate(dormer: Dormer | undefined | null): boolean {
  const status = getDormerStatus(dormer);
  return status === "active" || status === "exempt";
}

export async function updateDormerStatus(
  dormerIds: string[],
  status: DormerStatus
): Promise<{ savedToDb: boolean; missingColumn: boolean }> {
  if (dormerIds.length === 0) {
    return { savedToDb: true, missingColumn: false };
  }

  if (typeof window !== "undefined") {
    for (const id of dormerIds) {
      window.localStorage.setItem(`${STORAGE_PREFIX}${id}`, status);
    }
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("dormers")
    .update({ status })
    .in("id", dormerIds);

  if (error) {
    const code = (error as { code?: string }).code;
    const message = (error as { message?: string }).message ?? "";
    const missingColumn =
      code === "PGRST204" ||
      code === "42703" ||
      message.toLowerCase().includes("status");

    if (!missingColumn) {
      console.error("Error updating dormer status:", error);
    }

    return { savedToDb: false, missingColumn };
  }

  return { savedToDb: true, missingColumn: false };
}
