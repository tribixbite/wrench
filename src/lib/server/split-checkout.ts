import { nanoid } from 'nanoid';
import { square, LOCATION_ID } from '$lib/server/square';
import { listMemberGiftCards, planGiftCardCharges } from '$lib/server/gift-cards';

/**
 * Paying a bay booking with the member's gift card balance (optionally plus a
 * credit card for the remainder).
 *
 * Square's rule for paying one order with several payments: create each
 * payment with autocomplete=false (funds are only APPROVED / set aside), then
 * PayOrder with all the payment IDs to take the money in one go. If anything
 * fails before PayOrder we CancelPayment, which releases the funds — nothing
 * is charged and nothing needs refunding.
 *
 * Each gift card is charged exactly its known balance (or less), read fresh
 * from Square just before charging, so we don't rely on partial authorization.
 * If a balance changed in the meantime (e.g. spent at the register a moment
 * earlier) Square declines it and the whole checkout is cancelled cleanly.
 *
 * The card-only checkout does NOT use this — it keeps its original path.
 */

export class CheckoutError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface AuthorizedPayment {
  id: string;
  cents: number;
  kind: 'gift_card' | 'card';
}

export interface SplitAuthorization {
  payments: AuthorizedPayment[];
  giftCardCents: number;
  cardCents: number;
}

const msg = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Release set-aside funds. Best effort — logs anything that couldn't be cancelled. */
export async function cancelPayments(payments: AuthorizedPayment[]): Promise<void> {
  await Promise.all(
    payments.map(async (p) => {
      try {
        await square.payments.cancel({ paymentId: p.id });
      } catch (err) {
        console.error(`[split-checkout] CANCEL FAILED payment=${p.id} (${p.kind}, ${p.cents}c) — check Square:`, msg(err));
      }
    })
  );
}

async function approve(
  sourceId: string,
  cents: number,
  kind: AuthorizedPayment['kind'],
  orderId: string,
  customerId: string
): Promise<AuthorizedPayment> {
  const res = await square.payments.create({
    idempotencyKey: nanoid(),
    sourceId,
    amountMoney: { amount: BigInt(cents), currency: 'USD' },
    orderId,
    customerId,
    locationId: LOCATION_ID,
    autocomplete: false
  });
  const p = res.payment;
  if (!p?.id || p.status !== 'APPROVED') throw new Error(`Payment status was ${p?.status ?? 'unknown'}`);
  const approved = Number(p.approvedMoney?.amount ?? p.amountMoney?.amount ?? 0);
  if (approved !== cents) {
    // Shouldn't happen without partial authorization — treat as a failure.
    await cancelPayments([{ id: p.id, cents: approved, kind }]);
    throw new Error(`Approved ${approved}c, expected ${cents}c`);
  }
  return { id: p.id, cents, kind };
}

/**
 * Set aside the booking amount: gift cards first, then the card for any
 * remainder. Throws CheckoutError (with everything already released) on failure.
 */
export async function authorizeWithGiftCards(opts: {
  orderId: string;
  customerId: string;
  amountCents: number;
  /** Card-on-file ID or nonce, needed only if the gift balance doesn't cover it all. */
  cardSourceId?: string;
}): Promise<SplitAuthorization> {
  const { orderId, customerId, amountCents, cardSourceId } = opts;

  let cards;
  try {
    cards = await listMemberGiftCards(customerId);
  } catch (err) {
    console.error('[split-checkout] gift card lookup failed:', msg(err));
    throw new CheckoutError(502, "Couldn't check your gift card balance — please try again");
  }

  const { charges, remainingCents } = planGiftCardCharges(cards, amountCents);
  if (charges.length === 0) {
    throw new CheckoutError(402, 'Your gift card balance is $0. Uncheck "Use my gift card balance" to pay by card.');
  }
  if (remainingCents > 0 && !cardSourceId) {
    const left = (remainingCents / 100).toFixed(2);
    throw new CheckoutError(402, `Your gift card balance doesn't cover the full amount — choose a card for the remaining $${left}.`);
  }

  const done: AuthorizedPayment[] = [];
  try {
    for (const c of charges) done.push(await approve(c.giftCardId, c.cents, 'gift_card', orderId, customerId));
  } catch (err) {
    console.error('[split-checkout] gift card charge failed:', msg(err));
    await cancelPayments(done);
    throw new CheckoutError(409, 'Your gift card balance just changed. Nothing was charged — please try again.');
  }

  if (remainingCents > 0) {
    try {
      done.push(await approve(cardSourceId!, remainingCents, 'card', orderId, customerId));
    } catch (err) {
      const m = msg(err);
      console.error('[split-checkout] card charge failed:', m);
      await cancelPayments(done);
      if (/declined|insufficient|expired|cvv/i.test(m)) {
        throw new CheckoutError(402, 'Card was declined — try another card or check the details. Nothing was charged.');
      }
      throw new CheckoutError(502, "Payment didn't go through — nothing was charged. Please try again.");
    }
  }

  const giftCardCents = done.filter((p) => p.kind === 'gift_card').reduce((s, p) => s + p.cents, 0);
  return { payments: done, giftCardCents, cardCents: amountCents - giftCardCents };
}

/** Take the set-aside funds: pays the order with every approved payment at once. */
export async function captureSplit(orderId: string, payments: AuthorizedPayment[]): Promise<void> {
  await square.orders.pay({
    orderId,
    idempotencyKey: nanoid(),
    paymentIds: payments.map((p) => p.id)
  });
}
