import type { Square } from 'square';
import { describe, it, expect, vi, beforeEach } from 'vitest';

/** Admin panel membership dots + tally. Square is mocked. */

const sq = vi.hoisted(() => ({ search: vi.fn(), bulk: vi.fn() }));

vi.mock('$lib/server/square', () => ({
  LOCATION_ID: 'LOC1',
  square: {
    subscriptions: { search: sq.search },
    customers: { bulkRetrieveCustomers: sq.bulk }
  }
}));

const { statusFromSubscriptions, getMembershipIndex, statusFor, _clearMembershipIndexCache } = await import(
  '$lib/server/admin-membership-status'
);

const sub = (over: Record<string, unknown> = {}): Square.Subscription =>
  ({
    id: 'S1',
    customerId: 'C1',
    locationId: 'LOC1',
    status: 'ACTIVE',
    chargedThroughDate: '2027-01-29',
    actions: [],
    ...over
  }) as Square.Subscription;

describe('statusFromSubscriptions', () => {
  it('grey when there are no subscriptions', () => {
    expect(statusFromSubscriptions([]).dot).toBe('none');
  });

  it('green for an active renewing subscription', () => {
    const s = statusFromSubscriptions([sub()]);
    expect(s.dot).toBe('active');
    expect(s.detail).toContain('Jan 29, 2027');
  });

  it('yellow when a cancel is scheduled', () => {
    const s = statusFromSubscriptions([sub({ actions: [{ id: 'A1', type: 'CANCEL', effectiveDate: '2027-01-29' }] })]);
    expect(s.dot).toBe('ending');
    expect(s.detail).toContain('access until Jan 29, 2027');
  });

  it('yellow when paused', () => {
    expect(statusFromSubscriptions([sub({ status: 'PAUSED' })])).toEqual({ dot: 'ending', detail: 'Paused' });
  });

  it('red when every subscription has ended', () => {
    const s = statusFromSubscriptions([sub({ status: 'CANCELED', canceledDate: '2026-10-01' })]);
    expect(s.dot).toBe('inactive');
    expect(s.detail).toContain('Oct 1, 2026');
  });

  it('best status wins across multiple subscriptions', () => {
    const subs = [sub({ id: 'old', status: 'CANCELED', canceledDate: '2026-01-01' }), sub({ id: 'new' })];
    expect(statusFromSubscriptions(subs).dot).toBe('active');
  });
});

describe('getMembershipIndex / statusFor', () => {
  beforeEach(() => {
    _clearMembershipIndexCache();
    sq.search.mockReset();
    sq.bulk.mockReset();
  });

  it('matches by linked customer and by email, and tallies people once', async () => {
    sq.search.mockResolvedValueOnce({
      subscriptions: [
        sub({ id: 'S1', customerId: 'C1' }),
        // Same person (same email) bought again at the counter on a duplicate customer.
        sub({ id: 'S2', customerId: 'C1dup', status: 'CANCELED', canceledDate: '2026-05-01' }),
        sub({ id: 'S3', customerId: 'C2', actions: [{ type: 'CANCEL', effectiveDate: '2027-01-05' }] }),
        sub({ id: 'S4', customerId: 'C3', status: 'DEACTIVATED' })
      ],
      cursor: 'next'
    });
    sq.search.mockResolvedValueOnce({ subscriptions: [] });
    sq.bulk.mockResolvedValue({
      responses: {
        C1: { customer: { emailAddress: 'Pat@Example.com' } },
        C1dup: { customer: { emailAddress: 'pat@example.com' } },
        C2: { customer: { emailAddress: 'sam@example.com' } },
        C3: { customer: {} }
      }
    });

    const index = await getMembershipIndex();
    expect(index).not.toBeNull();
    expect(sq.search).toHaveBeenCalledTimes(2);
    expect(sq.search.mock.calls[1][0].cursor).toBe('next');
    expect(index!.tally).toEqual({ active: 1, ending: 1, inactive: 1 });

    expect(statusFor(index!, { email: ' PAT@example.com ' }).dot).toBe('active');
    expect(statusFor(index!, { email: 'other@example.com', squareCustomerId: 'C2' }).dot).toBe('ending');
    expect(statusFor(index!, { email: 'x@example.com', squareCustomerId: 'C3' }).dot).toBe('inactive');
    expect(statusFor(index!, { email: 'nobody@example.com' }).dot).toBe('none');
  });

  it('returns null (no dots) when Square fails, and caches successes', async () => {
    sq.search.mockRejectedValueOnce(new Error('boom'));
    expect(await getMembershipIndex()).toBeNull();

    sq.search.mockResolvedValue({ subscriptions: [] });
    sq.bulk.mockResolvedValue({ responses: {} });
    await getMembershipIndex();
    await getMembershipIndex();
    expect(sq.search).toHaveBeenCalledTimes(2); // 1 failed + 1 cached success
  });
});
