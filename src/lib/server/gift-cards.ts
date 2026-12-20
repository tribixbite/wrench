import type { Square } from 'square';
import { inArray } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { users } from '$lib/server/schema';
import { square } from '$lib/server/square';

/**
 * Gift card balance on a member's account ("Amazon-style").
 *
 * A member adds a Square gift card once from their Profile. We link it to
 * their Square customer (Gift Cards API LinkCustomerToGiftCard) — Square calls
 * this a "gift card on file". It stays a normal Square gift card: the same
 * balance still works at the register, and staff can see it on the customer's
 * profile in Square.
 *
 * At bay checkout the member can tick "Use my gift card balance"; the booking
 * endpoint charges the linked cards (by gift card ID, no number needed) and
 * puts any remainder on a credit card. If they don't tick it, the balance is
 * untouched.
 *
 * Safety:
 *   - A card already linked to a Square customer that belongs to ANOTHER
 *     website login is refused — one member can't attach another's card.
 *   - Removing a card checks it's linked to this member first.
 *   - Adding is rate limited per member to stop number guessing.
 */

export interface GiftCardSummary {
  id: string;
  /** Last 4 of the gift card number, for display only. */
  last4: string;
  balanceCents: number;
  /** Only ACTIVE cards can be spent. */
  active: boolean;
}

export class GiftCardError extends Error {}

const cents = (m: Square.Money | undefined) => Number(m?.amount ?? 0);

function summarize(gc: Square.GiftCard): GiftCardSummary | null {
  if (!gc.id) return null;
  const gan = gc.gan ?? '';
  return {
    id: gc.id,
    last4: gan.slice(-4),
    balanceCents: cents(gc.balanceMoney),
    active: gc.state === 'ACTIVE'
  };
}

/** Gift cards linked to this Square customer. Throws on Square errors. */
export async function listMemberGiftCards(customerId: string): Promise<GiftCardSummary[]> {
  const out: GiftCardSummary[] = [];
  const page = await square.giftCards.list({ customerId, limit: 50 });
  for await (const gc of page) {
    const s = summarize(gc);
    if (s) out.push(s);
    if (out.length >= 50) break; // Square's per-customer cap
  }
  return out.sort((a, b) => b.balanceCents - a.balanceCents);
}

/** Total spendable balance (ACTIVE cards only). */
export function totalBalanceCents(cards: GiftCardSummary[]): number {
  return cards.filter((c) => c.active).reduce((sum, c) => sum + c.balanceCents, 0);
}

/** Normalise what a member typed: drop spaces and dashes. */
export function normalizeGan(raw: string): string {
  return raw.replace(/[\s-]/g, '');
}

/**
 * Link a gift card (by its number) to the member's Square customer.
 * Returns the card. Idempotent if it's already on this account.
 */
export async function addGiftCard(customerId: string, rawGan: string): Promise<GiftCardSummary> {
  const gan = normalizeGan(rawGan);
  if (!/^[A-Za-z0-9]{8,20}$/.test(gan)) {
    throw new GiftCardError('Enter the gift card number exactly as it appears on the card or email.');
  }

  let gc: Square.GiftCard | undefined;
  try {
    gc = (await square.giftCards.getFromGan({ gan })).giftCard;
  } catch (err) {
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 404 || status === 400) gc = undefined;
    else throw err;
  }
  if (!gc?.id) {
    throw new GiftCardError("We couldn't find that gift card. Check the number and try again.");
  }
  if (gc.state !== 'ACTIVE') {
    throw new GiftCardError(
      gc.state === 'PENDING'
        ? "That gift card hasn't been activated yet. Please ask us at the front desk."
        : "That gift card can't be used. Please ask us at the front desk."
    );
  }

  const linked = gc.customerIds ?? [];
  if (linked.includes(customerId)) return summarize(gc)!;

  // Refuse if it's already on another member's website account.
  if (linked.length > 0) {
    const owners = await db
      .select({ squareCustomerId: users.squareCustomerId })
      .from(users)
      .where(inArray(users.squareCustomerId, linked));
    if (owners.some((o) => o.squareCustomerId && o.squareCustomerId !== customerId)) {
      throw new GiftCardError(
        "That gift card is already on another member's account. If it's yours, please ask us at the front desk."
      );
    }
  }

  const res = await square.giftCards.linkCustomer({ giftCardId: gc.id, customerId });
  return summarize(res.giftCard ?? gc)!;
}

/** Unlink a gift card from the member's account (the card and its balance are untouched). */
export async function removeGiftCard(customerId: string, giftCardId: string): Promise<void> {
  const { giftCard } = await square.giftCards.get({ id: giftCardId });
  if (!giftCard?.customerIds?.includes(customerId)) {
    throw new GiftCardError('That gift card is not on your account.');
  }
  await square.giftCards.unlinkCustomer({ giftCardId, customerId });
}

export interface GiftCardCharge {
  giftCardId: string;
  cents: number;
}

/**
 * How to split an amount across gift cards: highest balance first, each card
 * charged at most its balance. Pure — the booking endpoint uses fresh balances.
 */
export function planGiftCardCharges(
  cards: GiftCardSummary[],
  amountCents: number
): { charges: GiftCardCharge[]; remainingCents: number } {
  const charges: GiftCardCharge[] = [];
  let remaining = amountCents;
  for (const c of [...cards].filter((c) => c.active && c.balanceCents > 0).sort((a, b) => b.balanceCents - a.balanceCents)) {
    if (remaining <= 0) break;
    const take = Math.min(c.balanceCents, remaining);
    charges.push({ giftCardId: c.id, cents: take });
    remaining -= take;
  }
  return { charges, remainingCents: remaining };
}
