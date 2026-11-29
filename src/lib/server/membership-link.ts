import { and, eq, inArray, ne } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/schema';
import { square, LOCATION_ID, getMembershipStatus } from '$lib/server/square';

/**
 * Membership resolution + auto-linking of website logins to Square customers.
 *
 * A login is linked to exactly one Square customer (users.square_customer_id).
 * Memberships sold in person can end up on a *different* Square customer with
 * the same email — either because the person bought in person before making a
 * login (signup always creates a fresh customer), or because staff created a
 * duplicate customer at the counter. This module finds those and re-links.
 *
 * Safety rules (see docs in the PR / chat):
 *   1. Only VERIFIED emails are ever matched. Matching on an unverified email
 *      would let someone register with another person's address and inherit
 *      their Square record — including saved cards usable for bay bookings.
 *      (Changing email on /app/profile resets email_verified to 0.)
 *   2. A Square customer already linked to another login is never taken over.
 *      If that's the only match, we report a conflict for staff to resolve.
 *   3. Only an ACTIVE/PAUSED subscription triggers a re-link — an empty
 *      duplicate customer is never preferred over the one we already have.
 *      A membership rung up as a one-time item sale is invisible here.
 *
 * Every re-link is logged so staff can audit it in Railway logs.
 */

export interface MembershipResult {
  status: 'active' | 'inactive';
  /** The Square customer ID to use for this request (may differ from the session's). */
  squareCustomerId: string | null;
  /** True when this call switched the login to a different Square customer. */
  relinked: boolean;
  /** Inactive, unverified email — a membership bought in person can't be matched yet. */
  needsVerification: boolean;
  /** An in-person membership exists for this email but is linked to another login. */
  conflict: boolean;
}

interface UserLike {
  id: string;
  email: string;
  emailVerified: boolean;
  squareCustomerId: string | null;
}

const ACTIVE_STATUSES = new Set(['ACTIVE', 'PAUSED']);

/**
 * Square customer IDs with this exact email that have an ACTIVE/PAUSED
 * membership subscription at our location. Throws on Square errors.
 */
async function customersWithMembership(rawEmail: string, excludeId?: string | null): Promise<string[]> {
  const email = rawEmail.trim().toLowerCase();
  const { customers } = await square.customers.search({
    limit: BigInt(100),
    query: { filter: { emailAddress: { exact: email } } }
  });
  const candidates = (customers ?? [])
    .filter((c) => c.id && c.id !== excludeId)
    .filter((c) => (c.emailAddress ?? '').trim().toLowerCase() === email)
    .map((c) => c.id as string);
  if (candidates.length === 0) return [];

  const { subscriptions } = await square.subscriptions.search({
    query: { filter: { customerIds: candidates, locationIds: [LOCATION_ID] } }
  });
  return [
    ...new Set(
      (subscriptions ?? [])
        .filter((s) => s.customerId && ACTIVE_STATUSES.has(String(s.status)))
        .map((s) => s.customerId as string)
    )
  ];
}

/**
 * Does Square have an active membership under this email? Used by the
 * sign-up gate so people who bought in person can always create a login.
 *
 * Safe to call on an UNVERIFIED email: it only decides whether an empty
 * account may be created. Linking that account to the Square customer (and
 * its saved cards) still waits for email verification in resolveMembership.
 * Throws on Square errors — callers decide how to fail.
 */
export async function emailHasActiveMembership(email: string): Promise<boolean> {
  return (await customersWithMembership(email)).length > 0;
}

export async function resolveMembership(user: UserLike): Promise<MembershipResult> {
  const base: MembershipResult = {
    status: 'inactive',
    squareCustomerId: user.squareCustomerId,
    relinked: false,
    needsVerification: false,
    conflict: false
  };

  // Fast path: the linked customer already has a membership.
  if (user.squareCustomerId && (await getMembershipStatus(user.squareCustomerId)) === 'active') {
    return { ...base, status: 'active' };
  }

  // Rule 1 — never match on an unverified email.
  if (!user.emailVerified) return { ...base, needsVerification: true };

  try {
    const withMembership = await customersWithMembership(user.email, user.squareCustomerId);
    if (withMembership.length === 0) return base;

    // Rule 2 — skip customers that already belong to another login.
    const taken = await db
      .select({ squareCustomerId: users.squareCustomerId })
      .from(users)
      .where(and(inArray(users.squareCustomerId, withMembership), ne(users.id, user.id)));
    const takenIds = new Set(taken.map((t) => t.squareCustomerId));
    const target = withMembership.find((id) => !takenIds.has(id));

    if (!target) {
      console.warn(
        `[membership-link] CONFLICT user=${user.id}: in-person membership on ` +
          `${withMembership.join(',')} is already linked to another login — staff review needed`
      );
      return { ...base, conflict: true };
    }

    await db.update(users).set({ squareCustomerId: target }).where(eq(users.id, user.id));
    console.info(
      `[membership-link] RELINK user=${user.id}: ` +
        `${user.squareCustomerId ?? '(none)'} -> ${target} (active membership found)`
    );
    return { ...base, status: 'active', squareCustomerId: target, relinked: true };
  } catch (err) {
    // Square hiccup — fall back to the old behaviour (inactive), don't relink.
    console.error('[membership-link] lookup failed:', err instanceof Error ? err.message : err);
    return base;
  }
}
