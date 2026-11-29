/**
 * Pre-launch sign-up gate. Lets the team restrict who can CREATE an account
 * via the AUTH_ALLOWLIST env var (comma-separated emails, case-insensitive).
 *
 * Empty/unset → open mode (current dev/staging behavior).
 * Set → only listed emails may register; everyone else gets a friendly
 *        "join the waitlist" message — unless an admin has flipped the
 *        "open sign-ups" switch (see signup-gate.ts, which callers use).
 *
 * Existing accounts can always log in regardless of the list, so people who
 * signed up while sign-ups were open aren't locked out afterwards.
 */
import { env } from '$env/dynamic/private';

/** Returns true if the email may register or authenticate. */
export function isAllowedEmail(email: string): boolean {
  const list = (env.AUTH_ALLOWLIST ?? '').trim();
  if (!list) return true;
  const allowed = list.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

/** Number of emails on AUTH_ALLOWLIST (0 when unset). */
export function allowlistSize(): number {
  return (env.AUTH_ALLOWLIST ?? '').split(',').filter((s) => s.trim()).length;
}

/** True only when AUTH_ALLOWLIST is set AND contains this email. */
export function isOnAllowlist(email: string): boolean {
  return isAllowlistActive() && isAllowedEmail(email);
}

/**
 * May this account log in / keep its session? Listed emails always can, and
 * so can accounts admitted through the sign-up gate (including during an
 * admin-opened sign-up window). Pre-gate test accounts stay locked out.
 */
export function canSignIn(email: string, admitted: boolean): boolean {
  return admitted || isAllowedEmail(email);
}

/** Returns true if any allowlist is in effect. */
export function isAllowlistActive(): boolean {
  return (env.AUTH_ALLOWLIST ?? '').trim().length > 0;
}

/** Public-facing message shown when registration is denied. */
export const ALLOWLIST_DENY_MSG =
  "Member sign-ups aren't open right now. Bought a membership at the shop? Sign up with the same email you gave us. " +
  "Otherwise, join the waitlist below and we'll email you when accounts go live.";

/**
 * Auto-promote list. Any email in AUTH_ADMIN_EMAILS gets `role='admin'` —
 * applied at signup time and on every authenticated request via the auth
 * hook, so existing 'member' rows get upgraded automatically without DB
 * surgery. Comma-separated, case-insensitive. Empty/unset → nobody auto-
 * promoted.
 */
export function isAdminEmail(email: string): boolean {
  const list = (env.AUTH_ADMIN_EMAILS ?? '').trim();
  if (!list) return false;
  const allowed = list.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}
