import type { User } from "@supabase/supabase-js";

/**
 * Checks whether the authenticated Supabase user has administrator privileges.
 * Grants access if:
 *  1. `user.app_metadata.role === "admin"` (set via Supabase service role / dashboard), OR
 *  2. `user.email` is listed in the server-side `ADMIN_EMAILS` comma-separated env variable.
 */
export function isAdminUser(user: User | null | undefined): boolean {
  if (!user) return false;

  if (user.app_metadata?.role === "admin") {
    return true;
  }

  const rawAllowlist = process.env.ADMIN_EMAILS;
  if (rawAllowlist && user.email) {
    const allowedEmails = rawAllowlist
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    if (allowedEmails.includes(user.email.toLowerCase())) {
      return true;
    }
  }

  return false;
}

export function isSignupAllowed(): boolean {
  return process.env.NEXT_PUBLIC_ALLOW_SIGNUP === "true";
}
