import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Member self-service cancel / undo-cancel. Square is mocked; we test the
 * ownership checks and which Square calls are (and aren't) made.
 */

const sq = vi.hoisted(() => ({
  search: vi.fn(),
  get: vi.fn(),
  cancel: vi.fn(),
  deleteAction: vi.fn(),
  batchGet: vi.fn()
}));

vi.mock('$lib/server/square', () => ({
  LOCATION_ID: 'LOC1',
  square: {
    subscriptions: { search: sq.search, get: sq.get, cancel: sq.cancel, deleteAction: sq.deleteAction },
    catalog: { batchGet: sq.batchGet }
  }
}));

const {
  listMemberSubscriptions,
  cancelMemberSubscription,
  undoCancelMemberSubscription,
  SubscriptionAccessError
} = await import('$lib/server/member-subscriptions');

const sub = (over: Record<string, unknown> = {}) => ({
  id: 'S1',
  customerId: 'C1',
  locationId: 'LOC1',
  status: 'ACTIVE',
  planVariationId: 'PV1',
  startDate: '2026-11-29',
  chargedThroughDate: '2026-12-29',
  actions: [],
  ...over
});

beforeEach(() => {
  vi.clearAllMocks();
  sq.batchGet.mockResolvedValue({
    objects: [
      {
        type: 'SUBSCRIPTION_PLAN_VARIATION',
        id: 'PV1',
        subscriptionPlanVariationData: { name: 'Wrench Club Membership', phases: [{ cadence: 'MONTHLY' }] }
      }
    ]
  });
});

describe('listMemberSubscriptions', () => {
  it('returns only ACTIVE/PAUSED subscriptions with plan name and dates', async () => {
    sq.search.mockResolvedValue({
      subscriptions: [sub(), sub({ id: 'S2', status: 'CANCELED' }), sub({ id: 'S3', status: 'PAUSED' })]
    });
    const rows = await listMemberSubscriptions('C1');
    expect(sq.search).toHaveBeenCalledWith({
      query: { filter: { customerIds: ['C1'], locationIds: ['LOC1'] } },
      include: ['actions']
    });
    expect(rows.map((r) => r.id)).toEqual(['S1', 'S3']);
    expect(rows[0]).toMatchObject({
      planName: 'Wrench Club Membership',
      cadence: 'MONTHLY',
      paidThrough: '2026-12-29',
      endsOn: null,
      cancelActionId: null
    });
  });

  it('reports a scheduled cancel (end date + undo-able action)', async () => {
    sq.search.mockResolvedValue({
      subscriptions: [sub({ actions: [{ id: 'A1', type: 'CANCEL', effectiveDate: '2026-12-29' }] })]
    });
    const [row] = await listMemberSubscriptions('C1');
    expect(row.endsOn).toBe('2026-12-29');
    expect(row.cancelActionId).toBe('A1');
  });

  it('still lists memberships if the plan-name lookup fails', async () => {
    sq.search.mockResolvedValue({ subscriptions: [sub()] });
    sq.batchGet.mockRejectedValue(new Error('catalog down'));
    const [row] = await listMemberSubscriptions('C1');
    expect(row.planName).toBe('Wrench Club Membership');
  });
});

describe('cancelMemberSubscription', () => {
  it('cancels the member’s own subscription and returns the end date', async () => {
    sq.get.mockResolvedValue({ subscription: sub() });
    sq.cancel.mockResolvedValue({ subscription: sub({ canceledDate: '2026-12-29' }) });
    await expect(cancelMemberSubscription('C1', 'S1')).resolves.toBe('2026-12-29');
    expect(sq.cancel).toHaveBeenCalledWith({ subscriptionId: 'S1' });
  });

  it('refuses another customer’s subscription without calling cancel', async () => {
    sq.get.mockResolvedValue({ subscription: sub({ customerId: 'SOMEONE_ELSE' }) });
    await expect(cancelMemberSubscription('C1', 'S1')).rejects.toBeInstanceOf(SubscriptionAccessError);
    expect(sq.cancel).not.toHaveBeenCalled();
  });

  it('refuses a subscription at another location', async () => {
    sq.get.mockResolvedValue({ subscription: sub({ locationId: 'OTHER' }) });
    await expect(cancelMemberSubscription('C1', 'S1')).rejects.toBeInstanceOf(SubscriptionAccessError);
    expect(sq.cancel).not.toHaveBeenCalled();
  });

  it('refuses an already-ended subscription', async () => {
    sq.get.mockResolvedValue({ subscription: sub({ status: 'CANCELED' }) });
    await expect(cancelMemberSubscription('C1', 'S1')).rejects.toBeInstanceOf(SubscriptionAccessError);
    expect(sq.cancel).not.toHaveBeenCalled();
  });

  it('is a no-op when a cancel is already scheduled (double-click safe)', async () => {
    sq.get.mockResolvedValue({
      subscription: sub({ actions: [{ id: 'A1', type: 'CANCEL', effectiveDate: '2026-12-29' }] })
    });
    await expect(cancelMemberSubscription('C1', 'S1')).resolves.toBe('2026-12-29');
    expect(sq.cancel).not.toHaveBeenCalled();
  });
});

describe('undoCancelMemberSubscription', () => {
  it('deletes the scheduled CANCEL action', async () => {
    sq.get.mockResolvedValue({
      subscription: sub({
        actions: [
          { id: 'P1', type: 'PAUSE' },
          { id: 'A1', type: 'CANCEL', effectiveDate: '2026-12-29' }
        ]
      })
    });
    await undoCancelMemberSubscription('C1', 'S1');
    expect(sq.deleteAction).toHaveBeenCalledWith({ subscriptionId: 'S1', actionId: 'A1' });
  });

  it('errors when there is nothing to undo', async () => {
    sq.get.mockResolvedValue({ subscription: sub() });
    await expect(undoCancelMemberSubscription('C1', 'S1')).rejects.toBeInstanceOf(SubscriptionAccessError);
    expect(sq.deleteAction).not.toHaveBeenCalled();
  });

  it('refuses another customer’s subscription', async () => {
    sq.get.mockResolvedValue({
      subscription: sub({ customerId: 'X', actions: [{ id: 'A1', type: 'CANCEL' }] })
    });
    await expect(undoCancelMemberSubscription('C1', 'S1')).rejects.toBeInstanceOf(SubscriptionAccessError);
    expect(sq.deleteAction).not.toHaveBeenCalled();
  });
});
