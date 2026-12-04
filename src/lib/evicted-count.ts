import { createClient } from "@/lib/supabase/client";
import type { EvaluationPeriod, SchoolYear } from "@/types";

const STORAGE_PREFIX = "evicted_count_";
const SCHOOL_YEAR_STORAGE_PREFIX = "sy_evicted_count_";

export function getSessionEvictedCount(period: EvaluationPeriod | undefined | null): number {
  if (!period) return 0;

  if (typeof period.evicted_count === "number" && !Number.isNaN(period.evicted_count) && period.evicted_count >= 0) {
    return Math.floor(period.evicted_count);
  }

  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem(`${STORAGE_PREFIX}${period.id}`);
    if (stored !== null) {
      const parsed = parseInt(stored, 10);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        return parsed;
      }
    }
  }

  return 0;
}

export async function saveSessionEvictedCount(
  periodId: string,
  count: number
): Promise<{ savedToDb: boolean; missingColumn: boolean }> {
  const safeCount = Math.max(0, Math.floor(Number.isNaN(count) ? 0 : count));

  if (typeof window !== "undefined") {
    window.localStorage.setItem(`${STORAGE_PREFIX}${periodId}`, String(safeCount));
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("evaluation_period")
    .update({ evicted_count: safeCount })
    .eq("id", periodId);

  if (error) {
    const code = (error as { code?: string }).code;
    const message = (error as { message?: string }).message ?? "";
    const missingColumn =
      code === "PGRST204" ||
      code === "42703" ||
      message.toLowerCase().includes("evicted_count");

    if (!missingColumn) {
      console.error("Error saving evicted_count:", error);
    }

    return { savedToDb: false, missingColumn };
  }

  return { savedToDb: true, missingColumn: false };
}

export function getSchoolYearEvictedCount(schoolYear: SchoolYear | undefined | null): number {
  if (!schoolYear) return 0;

  if (
    typeof schoolYear.evicted_count === "number" &&
    !Number.isNaN(schoolYear.evicted_count) &&
    schoolYear.evicted_count >= 0
  ) {
    return Math.floor(schoolYear.evicted_count);
  }

  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem(`${SCHOOL_YEAR_STORAGE_PREFIX}${schoolYear.id}`);
    if (stored !== null) {
      const parsed = parseInt(stored, 10);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        return parsed;
      }
    }
  }

  return 0;
}

export async function saveSchoolYearEvictedCount(
  schoolYearId: string,
  count: number
): Promise<{ savedToDb: boolean; missingColumn: boolean }> {
  const safeCount = Math.max(0, Math.floor(Number.isNaN(count) ? 0 : count));

  if (typeof window !== "undefined") {
    window.localStorage.setItem(`${SCHOOL_YEAR_STORAGE_PREFIX}${schoolYearId}`, String(safeCount));
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("school_year")
    .update({ evicted_count: safeCount })
    .eq("id", schoolYearId);

  if (error) {
    const code = (error as { code?: string }).code;
    const message = (error as { message?: string }).message ?? "";
    const missingColumn =
      code === "PGRST204" ||
      code === "42703" ||
      message.toLowerCase().includes("evicted_count");

    if (!missingColumn) {
      console.error("Error saving school_year evicted_count:", error);
    }

    return { savedToDb: false, missingColumn };
  }

  return { savedToDb: true, missingColumn: false };
}
