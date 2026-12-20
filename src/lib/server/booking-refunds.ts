import { nanoid } from 'nanoid';
import { square } from '$lib/server/square';

/**
 * Refund everything paid on a booking's order when a member cancels.
 *
 * A booking's order is paid either by one card payment (the original flow) or
 * by gift card(s) plus an optional card (gift card balance flow). We refund
 * each payment ("tender") on the order for the amount it paid: card money goes
 * back to the card, gift card money goes back onto the gift card balance.
 *
 * Bookings whose order has no tenders listed fall back to the old behaviour:
 * refund the order total against the payment ID in the booking note tag.
 */

export interface RefundResult {
  refundedCents: number;
  /** Portion of refundedCents that went back onto gift card balance. */
  giftCardRefundCents: number;
  /** Payments we tried to refund but couldn't — needs staff follow-up. */
  failed: string[];
}

const OK = new Set(['PENDING', 'COMPLETED', 'APPROVED']);

export async function refundBookingOrder(orderId: string, tagPaymentId: string): Promise<RefundResult> {
  const { order } = await square.orders.get({ orderId });
  const currency = order?.totalMoney?.currency ?? 'USD';

  let parts = (order?.tenders ?? [])
    .filter((t) => t.paymentId && Number(t.amountMoney?.amount ?? 0) > 0)
    .map((t) => ({
      paymentId: t.paymentId as string,
      cents: Number(t.amountMoney?.amount ?? 0),
      giftCard: t.type === 'SQUARE_GIFT_CARD'
    }));
  if (parts.length === 0) {
    const total = Number(order?.totalMoney?.amount ?? 0);
    parts = total > 0 ? [{ paymentId: tagPaymentId, cents: total, giftCard: false }] : [];
  }

  const result: RefundResult = { refundedCents: 0, giftCardRefundCents: 0, failed: [] };
  for (const p of parts) {
    try {
      const refund = await square.refunds.refundPayment({
        idempotencyKey: nanoid(),
        paymentId: p.paymentId,
        amountMoney: { amount: BigInt(p.cents), currency },
        reason: 'Member cancelled booking'
      });
      if (OK.has(String(refund.refund?.status))) {
        result.refundedCents += p.cents;
        if (p.giftCard) result.giftCardRefundCents += p.cents;
      } else {
        console.warn(`[booking-refunds] refund status ${refund.refund?.status} for payment=${p.paymentId}`);
        result.failed.push(p.paymentId);
      }
    } catch (err) {
      console.error(`[booking-refunds] refund failed payment=${p.paymentId}:`, err instanceof Error ? err.message : err);
      result.failed.push(p.paymentId);
    }
  }
  return result;
}
