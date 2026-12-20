import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Gift card balance on a member's account, split checkout, and refunds.
 * Square and the DB are mocked; we test which Square calls are made.
 */

const sq = vi.hoisted(() => ({
  list: vi.fn(),
  getFromGan: vi.fn(),
  get: vi.fn(),
  linkCustomer: vi.fn(),
  unlinkCustomer: vi.fn(),
  payCreate: vi.fn(),
  payCancel: vi.fn(),
  orderPay: vi.fn(),
  orderGet: vi.fn(),
  refund: vi.fn(),
  owners: [] as { squareCustomerId: string | null }[]
}));

vi.mock('$lib/server/square', () => ({
  LOCATION_ID: 'LOC1',
  square: {
    giftCards: {
      list: sq.list,
      getFromGan: sq.getFromGan,
      get: sq.get,
      linkCustomer: sq.linkCustomer,
      unlinkCustomer: sq.unlinkCustomer
    },
    payments: { create: sq.payCreate, cancel: sq.payCancel },
    orders: { pay: sq.orderPay, get: sq.orderGet },
    refunds: { refundPayment: sq.refund }
  }
}));

vi.mock('$lib/server/db', () => ({
  db: { select: () => ({ from: () => ({ where: async () => sq.owners }) }) }
}));

const gc = await import('$lib/server/gift-cards');
const split = await import('$lib/server/split-checkout');
const { refundBookingOrder } = await import('$lib/server/booking-refunds');

const card = (id: string, balance: number, over: Record<string, unknown> = {}) => ({
  id,
  gan: `77830000000${id.padStart(5, '0')}`,
  state: 'ACTIVE',
  balanceMoney: { amount: BigInt(balance), currency: 'USD' },
  customerIds: ['ME'],
  ...over
});

/** Square's list() returns an async-iterable page. */
const pageOf = (items: unknown[]) => ({
  async *[Symbol.asyncIterator]() {
    yield* items;
  }
});

/** payments.create echoes back an APPROVED payment for the amount requested. */
function approveEverything() {
  let n = 0;
  sq.payCreate.mockImplementation(async (req: { amountMoney: { amount: bigint } }) => ({
    payment: { id: `P${++n}`, status: 'APPROVED', amountMoney: req.amountMoney, approvedMoney: req.amountMoney }
  }));
}

beforeEach(() => {
  for (const f of Object.values(sq)) if (typeof f === 'function') (f as ReturnType<typeof vi.fn>).mockReset();
  sq.owners = [];
});

describe('planGiftCardCharges', () => {
  const s = (id: string, cents: number, active = true) => ({ id, last4: id, balanceCents: cents, active });

  it('uses the biggest balance first and stops when covered', () => {
    expect(gc.planGiftCardCharges([s('a', 1000), s('b', 5000)], 4000)).toEqual({
      charges: [{ giftCardId: 'b', cents: 4000 }],
      remainingCents: 0
    });
  });

  it('spreads across cards and reports what is left for the card', () => {
    expect(gc.planGiftCardCharges([s('a', 1000), s('b', 1500)], 4000)).toEqual({
      charges: [
        { giftCardId: 'b', cents: 1500 },
        { giftCardId: 'a', cents: 1000 }
      ],
      remainingCents: 1500
    });
  });

  it('ignores inactive and empty cards', () => {
    expect(gc.planGiftCardCharges([s('a', 9000, false), s('b', 0)], 4000).charges).toEqual([]);
  });
});

describe('addGiftCard', () => {
  it('links an active card by number (spaces and dashes ignored)', async () => {
    sq.getFromGan.mockResolvedValue({ giftCard: card('G1', 2500, { customerIds: [] }) });
    sq.linkCustomer.mockResolvedValue({ giftCard: card('G1', 2500) });
    const out = await gc.addGiftCard('ME', '7783 0000-0000 0G1');
    expect(sq.getFromGan).toHaveBeenCalledWith({ gan: '7783000000000G1' });
    expect(sq.linkCustomer).toHaveBeenCalledWith({ giftCardId: 'G1', customerId: 'ME' });
    expect(out.balanceCents).toBe(2500);
  });

  it('is a no-op when the card is already on this account', async () => {
    sq.getFromGan.mockResolvedValue({ giftCard: card('G1', 2500) });
    await gc.addGiftCard('ME', '7783000000000001');
    expect(sq.linkCustomer).not.toHaveBeenCalled();
  });

  it("refuses a card already on another member's account", async () => {
    sq.getFromGan.mockResolvedValue({ giftCard: card('G1', 2500, { customerIds: ['OTHER'] }) });
    sq.owners = [{ squareCustomerId: 'OTHER' }];
    await expect(gc.addGiftCard('ME', '7783000000000001')).rejects.toBeInstanceOf(gc.GiftCardError);
    expect(sq.linkCustomer).not.toHaveBeenCalled();
  });

  it('allows a card linked only to a Square customer with no website login (e.g. the buyer)', async () => {
    sq.getFromGan.mockResolvedValue({ giftCard: card('G1', 2500, { customerIds: ['BUYER'] }) });
    sq.owners = [];
    sq.linkCustomer.mockResolvedValue({ giftCard: card('G1', 2500, { customerIds: ['BUYER', 'ME'] }) });
    await gc.addGiftCard('ME', '7783000000000001');
    expect(sq.linkCustomer).toHaveBeenCalled();
  });

  it('gives a friendly error for unknown, inactive, or malformed numbers', async () => {
    sq.getFromGan.mockRejectedValueOnce(Object.assign(new Error('nf'), { statusCode: 404 }));
    await expect(gc.addGiftCard('ME', '7783000000000001')).rejects.toThrow(/couldn't find/);
    sq.getFromGan.mockResolvedValueOnce({ giftCard: card('G1', 0, { state: 'DEACTIVATED' }) });
    await expect(gc.addGiftCard('ME', '7783000000000001')).rejects.toThrow(/can't be used/);
    await expect(gc.addGiftCard('ME', '12')).rejects.toBeInstanceOf(gc.GiftCardError);
    expect(sq.linkCustomer).not.toHaveBeenCalled();
  });
});

describe('removeGiftCard', () => {
  it('unlinks only cards on this account', async () => {
    sq.get.mockResolvedValueOnce({ giftCard: card('G1', 100) });
    await gc.removeGiftCard('ME', 'G1');
    expect(sq.unlinkCustomer).toHaveBeenCalledWith({ giftCardId: 'G1', customerId: 'ME' });

    sq.get.mockResolvedValueOnce({ giftCard: card('G2', 100, { customerIds: ['OTHER'] }) });
    await expect(gc.removeGiftCard('ME', 'G2')).rejects.toBeInstanceOf(gc.GiftCardError);
    expect(sq.unlinkCustomer).toHaveBeenCalledTimes(1);
  });
});

describe('authorizeWithGiftCards', () => {
  const base = { orderId: 'O1', customerId: 'ME', amountCents: 4000 };

  it('gift card covers it all: one approved (not completed) payment, no card needed', async () => {
    sq.list.mockResolvedValue(pageOf([card('G1', 5000)]));
    approveEverything();
    const out = await split.authorizeWithGiftCards(base);
    expect(out).toMatchObject({ giftCardCents: 4000, cardCents: 0 });
    expect(sq.payCreate).toHaveBeenCalledTimes(1);
    expect(sq.payCreate.mock.calls[0][0]).toMatchObject({ sourceId: 'G1', autocomplete: false, orderId: 'O1' });
  });

  it('partial balance: gift card for its balance, card for the rest', async () => {
    sq.list.mockResolvedValue(pageOf([card('G1', 2500)]));
    approveEverything();
    const out = await split.authorizeWithGiftCards({ ...base, cardSourceId: 'ccof:1' });
    expect(out).toMatchObject({ giftCardCents: 2500, cardCents: 1500 });
    expect(sq.payCreate.mock.calls.map((c) => [c[0].sourceId, Number(c[0].amountMoney.amount)])).toEqual([
      ['G1', 2500],
      ['ccof:1', 1500]
    ]);
  });

  it('partial balance with no card: refuses before charging anything', async () => {
    sq.list.mockResolvedValue(pageOf([card('G1', 2500)]));
    await expect(split.authorizeWithGiftCards(base)).rejects.toMatchObject({ status: 402 });
    expect(sq.payCreate).not.toHaveBeenCalled();
  });

  it('card declined after the gift card was approved: releases the gift card funds', async () => {
    sq.list.mockResolvedValue(pageOf([card('G1', 2500)]));
    sq.payCreate
      .mockResolvedValueOnce({ payment: { id: 'PG', status: 'APPROVED', amountMoney: { amount: 2500n } } })
      .mockRejectedValueOnce(new Error('CARD_DECLINED: declined'));
    await expect(split.authorizeWithGiftCards({ ...base, cardSourceId: 'ccof:1' })).rejects.toMatchObject({ status: 402 });
    expect(sq.payCancel).toHaveBeenCalledWith({ paymentId: 'PG' });
  });

  it('balance changed (gift card declined): releases earlier gift cards, charges no card', async () => {
    sq.list.mockResolvedValue(pageOf([card('G1', 2000), card('G2', 1000)]));
    sq.payCreate
      .mockResolvedValueOnce({ payment: { id: 'PG1', status: 'APPROVED', amountMoney: { amount: 2000n } } })
      .mockRejectedValueOnce(new Error('INSUFFICIENT_FUNDS'));
    await expect(split.authorizeWithGiftCards({ ...base, cardSourceId: 'ccof:1' })).rejects.toMatchObject({ status: 409 });
    expect(sq.payCancel).toHaveBeenCalledWith({ paymentId: 'PG1' });
    expect(sq.payCreate).toHaveBeenCalledTimes(2);
  });

  it('captureSplit pays the order with every payment ID', async () => {
    await split.captureSplit('O1', [
      { id: 'A', cents: 1, kind: 'gift_card' },
      { id: 'B', cents: 1, kind: 'card' }
    ]);
    expect(sq.orderPay.mock.calls[0][0]).toMatchObject({ orderId: 'O1', paymentIds: ['A', 'B'] });
  });
});

describe('refundBookingOrder', () => {
  it('refunds each payment on the order: gift card part back to the gift card', async () => {
    sq.orderGet.mockResolvedValue({
      order: {
        totalMoney: { amount: 4000n, currency: 'USD' },
        tenders: [
          { type: 'SQUARE_GIFT_CARD', paymentId: 'PG', amountMoney: { amount: 2500n } },
          { type: 'CARD', paymentId: 'PC', amountMoney: { amount: 1500n } }
        ]
      }
    });
    sq.refund.mockResolvedValue({ refund: { status: 'PENDING' } });
    const r = await refundBookingOrder('O1', 'PG');
    expect(r).toEqual({ refundedCents: 4000, giftCardRefundCents: 2500, failed: [] });
    expect(sq.refund.mock.calls.map((c) => [c[0].paymentId, Number(c[0].amountMoney.amount)])).toEqual([
      ['PG', 2500],
      ['PC', 1500]
    ]);
  });

  it('card-only booking: same single full refund as before', async () => {
    sq.orderGet.mockResolvedValue({
      order: {
        totalMoney: { amount: 4000n, currency: 'USD' },
        tenders: [{ type: 'CARD', paymentId: 'PC', amountMoney: { amount: 4000n } }]
      }
    });
    sq.refund.mockResolvedValue({ refund: { status: 'COMPLETED' } });
    expect(await refundBookingOrder('O1', 'PC')).toEqual({ refundedCents: 4000, giftCardRefundCents: 0, failed: [] });
    expect(sq.refund).toHaveBeenCalledTimes(1);
  });

  it('order with no tenders listed: falls back to the payment in the booking tag', async () => {
    sq.orderGet.mockResolvedValue({ order: { totalMoney: { amount: 4000n, currency: 'USD' } } });
    sq.refund.mockResolvedValue({ refund: { status: 'PENDING' } });
    await refundBookingOrder('O1', 'PTAG');
    expect(sq.refund.mock.calls[0][0]).toMatchObject({ paymentId: 'PTAG', amountMoney: { amount: 4000n } });
  });

  it('keeps going if one refund fails and reports it', async () => {
    sq.orderGet.mockResolvedValue({
      order: {
        totalMoney: { amount: 4000n, currency: 'USD' },
        tenders: [
          { type: 'SQUARE_GIFT_CARD', paymentId: 'PG', amountMoney: { amount: 2500n } },
          { type: 'CARD', paymentId: 'PC', amountMoney: { amount: 1500n } }
        ]
      }
    });
    sq.refund.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ refund: { status: 'PENDING' } });
    expect(await refundBookingOrder('O1', 'PG')).toEqual({ refundedCents: 1500, giftCardRefundCents: 0, failed: ['PG'] });
  });
});
