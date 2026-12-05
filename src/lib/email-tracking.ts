export type EmailScope = "result" | "annual" | "invite";

const PREFIX = "email_sent_log_";

function makeKey(scope: EmailScope, scopeId: string) {
  return `${PREFIX}${scope}_${scopeId}`;
}

function readLog(scope: EmailScope, scopeId: string): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(makeKey(scope, scopeId));
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function markEmailSent(
  scope: EmailScope,
  scopeId: string,
  targetId: string
): string {
  const timestamp = new Date().toISOString();
  if (typeof window !== "undefined") {
    const current = readLog(scope, scopeId);
    current[targetId] = timestamp;
    try {
      window.localStorage.setItem(
        makeKey(scope, scopeId),
        JSON.stringify(current)
      );
      window.dispatchEvent(new Event("email-tracking-updated"));
    } catch {
      // ignore storage errors
    }
  }
  return timestamp;
}

export function getEmailSentAt(
  scope: EmailScope,
  scopeId: string,
  targetId: string
): string | null {
  const log = readLog(scope, scopeId);
  return log[targetId] ?? null;
}

export function getSentIdsForScope(
  scope: EmailScope,
  scopeId: string
): Set<string> {
  return new Set(Object.keys(readLog(scope, scopeId)));
}
