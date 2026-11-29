import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { appSettings } from '$lib/server/schema';
import { allowlistSize, isAdminEmail, isAllowlistActive, isOnAllowlist } from '$lib/server/auth-allowlist';
import { emailHasActiveMembership } from '$lib/server/membership-link';

/**
 * Sign-up gate — an admin on/off switch for creating new accounts, stored in
 * the database so it can be flipped from /app/admin with no redeploy.
 *
 *   Switch ON  → anyone may create an account (until turned off, or until the
 *                optional auto-close time passes).
 *   Switch OFF → only emails on AUTH_ALLOWLIST (optional) or AUTH_ADMIN_EMAILS
 *                may create accounts. Everyone else sees the "join the
 *                waitlist" message.
 *
 * Before an admin has ever used the switch, the default preserves the old
 * behaviour: open when AUTH_ALLOWLIST is empty, closed when it's set.
 *
 * The gate only applies to CREATING accounts. Anyone who already has an
 * account can always log in — otherwise everyone who signed up during an
 * open event would be locked out (and their paid membership unusable) the
 * moment the switch is turned back off.
 *
 * Stored in app_settings under SIGNUPS_KEY as JSON: { open: boolean, until: number | null }
 * (`until` = unix ms auto-close time, null = stays open until turned off).
 */

const SIGNUPS_KEY = 'signups_open';

export interface SignupGateState {
  /** True when anyone can create an account right now. */
  open: boolean;
  /** Auto-close time (unix ms) while open, or null for "until turned off". */
  until: number | null;
  /** True once an admin has used the switch (otherwise `open` is the default). */
  configured: boolean;
  /** Number of emails on AUTH_ALLOWLIST (always allowed, even when closed). */
  allowlistCount: number;
  updatedBy: string | null;
  updatedAt: Date | null;
}

export async function getSignupGate(): Promise<SignupGateState> {
  const allowlistCount = allowlistSize();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, SIGNUPS_KEY)).limit(1);

  if (!row) {
    // Never toggled — keep pre-switch behaviour.
    return {
      open: !isAllowlistActive(),
      until: null,
      configured: false,
      allowlistCount,
      updatedBy: null,
      updatedAt: null
    };
  }

  let switchOn = false;
  let until: number | null = null;
  try {
    const parsed = JSON.parse(row.value);
    switchOn = parsed?.open === true;
    until = typeof parsed?.until === 'number' ? parsed.until : null;
  } catch {
    /* malformed — treat as closed */
  }
  const open = switchOn && (until === null || Date.now() < until);

  return {
    open,
    until: open ? until : null,
    configured: true,
    allowlistCount,
    updatedBy: row.updatedBy ?? null,
    updatedAt: row.updatedAt ?? null
  };
}

export async function setSignupGate(opts: {
  open: boolean;
  /** Hours until auto-close; null/0 = stays open until turned off. Ignored when closing. */
  hours?: number | null;
  adminEmail: string;
}): Promise<void> {
  const until = opts.open && opts.hours && opts.hours > 0 ? Date.now() + opts.hours * 3_600_000 : null;
  const value = JSON.stringify({ open: opts.open, until });
  await db
    .insert(appSettings)
    .values({ key: SIGNUPS_KEY, value, updatedBy: opts.adminEmail, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedBy: opts.adminEmail, updatedAt: new Date() }
    });
  console.info(
    `[signup-gate] ${opts.open ? 'OPENED' : 'CLOSED'} by ${opts.adminEmail}` +
      (until ? ` until ${new Date(until).toISOString()}` : '')
  );
}

const MEMBERSHIP_LOOKUP_TIMEOUT_MS = 6000;

/**
 * May this email create a new account right now?
 *
 *   1. On the access list or an admin email → yes
 *   2. Sign-ups switched open              → yes
 *   3. Square has an active membership under this email (bought in person)
 *                                          → yes, even while closed
 *   4. Otherwise                           → no ("join the waitlist")
 *
 * Step 3 fails closed: if Square is slow or erroring, the person sees the
 * normal message and can try again or ask staff.
 */
export async function canRegister(email: string): Promise<boolean> {
  if (isOnAllowlist(email) || isAdminEmail(email)) return true;
  if ((await getSignupGate()).open) return true;

  try {
    const hasMembership = await Promise.race([
      emailHasActiveMembership(email),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('membership lookup timed out')), MEMBERSHIP_LOOKUP_TIMEOUT_MS)
      )
    ]);
    if (hasMembership) {
      console.info('[signup-gate] closed, but allowing sign-up: active in-person membership found for this email');
    }
    return hasMembership;
  } catch (err) {
    console.error('[signup-gate] membership lookup failed:', err instanceof Error ? err.message : err);
    return false;
  }
}
