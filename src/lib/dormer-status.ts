import { createClient } from "@/lib/supabase/client";
import type { Dormer, DormerStatus } from "@/types";

const STORAGE_PREFIX = "dormer_status_";

export function getDormerStatus(dormer: Dormer | undefined | null): DormerStatus {
  if (!dormer) return "active";

  if (dormer.status === "active" || dormer.status === "evicted" || dormer.status === "inactive") {
    return dormer.status;
  }

  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem(`${STORAGE_PREFIX}${dormer.id}`);
    if (stored === "active" || stored === "evicted" || stored === "inactive") {
      return stored;
    }
  }

  return "active";
}

export function isDormerActive(dormer: Dormer | undefined | null): boolean {
  return getDormerStatus(dormer) === "active";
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
