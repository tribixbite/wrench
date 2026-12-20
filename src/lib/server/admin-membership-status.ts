import type { Square } from 'square';
import { square, LOCATION_ID } from '$lib/server/square';

/**
 * Admin-only membership status dots for the Waitlist & Members panel.
 *
 * One pass over every subscription at our location (paged), then one bulk
 * customer lookup for just the customers who appear in those subscriptions —
 * so the cost doesn't grow with the size of the Square customer directory.
 * People are matched to subscriptions by their linked Square customer ID
 * and/or by email (case-insensitive). Email matching here is display-only:
 * nothing is linked or changed (unlike membership-link.ts).
 */

/** green / yellow / red / grey */
export type MemberDot = 'active' | 'ending' | 'inactive' | 'none';

export interface DotStatus {
  dot: MemberDot;
  /** Short human-readable detail for the tooltip, e.g. "Renews Jan 29, 2027". */
  detail: string;
}

export interface MembershipTally {
  active: number;
  ending: number;
  inactive: number;
}

export interface MembershipIndex {
  byCustomer: Map<string, Square.Subscription[]>;
  customersByEmail: Map<string, string[]>;
  tally: MembershipTally;
}

const CACHE_MS = 60_000;
const TIMEOUT_MS = 6_000;
let cache: { at: number; index: MembershipIndex } | null = null;

const normEmail = (e: string | null | undefined) => (e ?? '').trim().toLowerCase();

function fmt(date: string | null | undefined): string {
  if (!date) return '';
  // YYYY-MM-DD → local date without timezone shift.
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return date;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const hasCancel = (s: Square.Subscription) =>
  !!s.canceledDate || (s.actions ?? []).some((a) => a.type === 'CANCEL');
const endDate = (s: Square.Subscription) =>
  s.canceledDate ?? (s.actions ?? []).find((a) => a.type === 'CANCEL')?.effectiveDate ?? null;
const isLive = (s: Square.Subscription) =>
  s.status === 'ACTIVE' || s.status === 'PAUSED' || s.status === 'PENDING';

/**
 * Status for one person from all of their subscriptions. Best status wins:
 * renewing > ending/paused > ended > never had one.
 */
export function statusFromSubscriptions(subs: Square.Subscription[]): DotStatus {
  if (subs.length === 0) return { dot: 'none', detail: 'No membership' };

  const renewing = subs.find((s) => (s.status === 'ACTIVE' || s.status === 'PENDING') && !hasCancel(s));
  if (renewing) {
    if (renewing.status === 'PENDING') return { dot: 'active', detail: `Starts ${fmt(renewing.startDate)}`.trim() };
    const when = fmt(renewing.chargedThroughDate);
    return { dot: 'active', detail: when ? `Active · renews ${when}` : 'Active' };
  }

  const ending = subs.find((s) => isLive(s) && hasCancel(s));
  if (ending) {
    const when = fmt(endDate(ending));
    return { dot: 'ending', detail: when ? `Cancelled · access until ${when}` : 'Cancelled · ending soon' };
  }

  const paused = subs.find((s) => s.status === 'PAUSED');
  if (paused) return { dot: 'ending', detail: 'Paused' };

  const last = [...subs].sort((a, b) => (endDate(b) ?? '').localeCompare(endDate(a) ?? ''))[0];
  const when = fmt(endDate(last));
  return { dot: 'inactive', detail: when ? `Ended ${when}` : 'Membership ended' };
}

async function allSubscriptions(): Promise<Square.Subscription[]> {
  const out: Square.Subscription[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page++) {
    const res = await square.subscriptions.search({
      cursor,
      limit: 200,
      query: { filter: { locationIds: [LOCATION_ID] } },
      include: ['actions']
    });
    out.push(...(res.subscriptions ?? []));
    cursor = res.cursor ?? undefined;
    if (!cursor) break;
  }
  return out;
}

async function customerEmails(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { responses } = await square.customers.bulkRetrieveCustomers({ customerIds: ids.slice(i, i + 100) });
    for (const [id, r] of Object.entries(responses ?? {})) {
      const email = normEmail(r.customer?.emailAddress);
      if (email) out.set(id, email);
    }
  }
  return out;
}

async function buildIndex(): Promise<MembershipIndex> {
  const subs = await allSubscriptions();
  const byCustomer = new Map<string, Square.Subscription[]>();
  for (const s of subs) {
    if (!s.customerId) continue;
    const list = byCustomer.get(s.customerId) ?? [];
    list.push(s);
    byCustomer.set(s.customerId, list);
  }

  const emails = await customerEmails([...byCustomer.keys()]);
  const customersByEmail = new Map<string, string[]>();
  for (const [id, email] of emails) {
    customersByEmail.set(email, [...(customersByEmail.get(email) ?? []), id]);
  }

  // Tally people, not Square records: customers sharing an email count once.
  const tally: MembershipTally = { active: 0, ending: 0, inactive: 0 };
  const seen = new Set<string>();
  for (const id of byCustomer.keys()) {
    const email = emails.get(id);
    const group = email ? (customersByEmail.get(email) ?? [id]) : [id];
    const key = email ?? `id:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const { dot } = statusFromSubscriptions(group.flatMap((c) => byCustomer.get(c) ?? []));
    if (dot !== 'none') tally[dot]++;
  }

  return { byCustomer, customersByEmail, tally };
}

/** Cached index of every membership at our location, or null if Square is unavailable. */
export async function getMembershipIndex(): Promise<MembershipIndex | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.index;
  try {
    const index = await Promise.race([
      buildIndex(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), TIMEOUT_MS))
    ]);
    cache = { at: Date.now(), index };
    return index;
  } catch (err) {
    console.error('[admin-membership-status] lookup failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

/** Status for one person, matched by linked Square customer and/or email. */
export function statusFor(
  index: MembershipIndex,
  person: { email: string; squareCustomerId?: string | null }
): DotStatus {
  const ids = new Set(index.customersByEmail.get(normEmail(person.email)) ?? []);
  if (person.squareCustomerId) ids.add(person.squareCustomerId);
  return statusFromSubscriptions([...ids].flatMap((id) => index.byCustomer.get(id) ?? []));
}

/** Test hook. */
export function _clearMembershipIndexCache() {
  cache = null;
}
