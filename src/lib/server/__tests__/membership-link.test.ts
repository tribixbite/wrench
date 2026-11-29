import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * resolveMembership — auto-linking website logins to in-person memberships.
 * Square + DB are mocked; we only test the linking rules.
 */

const sq = vi.hoisted(() => ({
  getMembershipStatus: vi.fn(),
  customersSearch: vi.fn(),
  subscriptionsSearch: vi.fn()
}));
const dbState = vi.hoisted(() => ({
  takenRows: [] as Array<{ squareCustomerId: string }>,
  updates: [] as Array<Record<string, unknown>>
}));

vi.mock('$lib/server/square', () => ({
  LOCATION_ID: 'LOC1',
  getMembershipStatus: sq.getMembershipStatus,
  square: {
    customers: { search: sq.customersSearch },
    subscriptions: { search: sq.subscriptionsSearch }
  }
}));

vi.mock('$lib/server/db', () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => dbState.takenRows }) }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          dbState.updates.push(values);
        }
      })
    })
  }
}));

const { resolveMembership, emailHasActiveMembership } = await import('$lib/server/membership-link');

const user = (over: Partial<{ emailVerified: boolean; squareCustomerId: string | null }> = {}) => ({
  id: 'U1',
  email: 'Pat@Example.com',
  emailVerified: true,
  squareCustomerId: 'WEB_CUST',
  ...over
});

beforeEach(() => {
  vi.clearAllMocks();
  dbState.takenRows = [];
  dbState.updates = [];
  sq.getMembershipStatus.mockResolvedValue('inactive');
  sq.customersSearch.mockResolvedValue({ customers: [] });
  sq.subscriptionsSearch.mockResolvedValue({ subscriptions: [] });
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('resolveMembership', () => {
  it('active on the linked customer → active, no Square search', async () => {
    sq.getMembershipStatus.mockResolvedValue('active');
    const r = await resolveMembership(user());
    expect(r).toMatchObject({ status: 'active', squareCustomerId: 'WEB_CUST', relinked: false });
    expect(sq.customersSearch).not.toHaveBeenCalled();
  });

  it('unverified email → never searches Square (rule 1)', async () => {
    const r = await resolveMembership(user({ emailVerified: false }));
    expect(r).toMatchObject({ status: 'inactive', needsVerification: true });
    expect(sq.customersSearch).not.toHaveBeenCalled();
    expect(dbState.updates).toHaveLength(0);
  });

  it('in person first: verified login relinks to the customer with the membership', async () => {
    sq.customersSearch.mockResolvedValue({
      customers: [{ id: 'SHOP_CUST', emailAddress: 'pat@example.com' }]
    });
    sq.subscriptionsSearch.mockResolvedValue({
      subscriptions: [{ customerId: 'SHOP_CUST', status: 'ACTIVE' }]
    });
    const r = await resolveMembership(user());
    expect(r).toMatchObject({ status: 'active', squareCustomerId: 'SHOP_CUST', relinked: true });
    expect(dbState.updates).toEqual([{ squareCustomerId: 'SHOP_CUST' }]);
    // searched by lower-cased email, at our location only
    expect(sq.customersSearch.mock.calls[0][0].query.filter.emailAddress.exact).toBe('pat@example.com');
    expect(sq.subscriptionsSearch.mock.calls[0][0].query.filter).toEqual({
      customerIds: ['SHOP_CUST'],
      locationIds: ['LOC1']
    });
  });

  it('also links a login that has no Square customer yet', async () => {
    sq.customersSearch.mockResolvedValue({ customers: [{ id: 'SHOP_CUST', emailAddress: 'pat@example.com' }] });
    sq.subscriptionsSearch.mockResolvedValue({ subscriptions: [{ customerId: 'SHOP_CUST', status: 'PAUSED' }] });
    const r = await resolveMembership(user({ squareCustomerId: null }));
    expect(r).toMatchObject({ status: 'active', squareCustomerId: 'SHOP_CUST', relinked: true });
    expect(sq.getMembershipStatus).not.toHaveBeenCalled();
  });

  it('duplicate customer with no membership is NOT preferred (rule 3)', async () => {
    sq.customersSearch.mockResolvedValue({ customers: [{ id: 'DUP', emailAddress: 'pat@example.com' }] });
    sq.subscriptionsSearch.mockResolvedValue({ subscriptions: [{ customerId: 'DUP', status: 'CANCELED' }] });
    const r = await resolveMembership(user());
    expect(r).toMatchObject({ status: 'inactive', squareCustomerId: 'WEB_CUST', relinked: false, conflict: false });
    expect(dbState.updates).toHaveLength(0);
  });

  it('membership already linked to another login → conflict, no takeover (rule 2)', async () => {
    sq.customersSearch.mockResolvedValue({ customers: [{ id: 'OTHER', emailAddress: 'pat@example.com' }] });
    sq.subscriptionsSearch.mockResolvedValue({ subscriptions: [{ customerId: 'OTHER', status: 'ACTIVE' }] });
    dbState.takenRows = [{ squareCustomerId: 'OTHER' }];
    const r = await resolveMembership(user());
    expect(r).toMatchObject({ status: 'inactive', conflict: true, squareCustomerId: 'WEB_CUST' });
    expect(dbState.updates).toHaveLength(0);
  });

  it('ignores Square fuzzy/other-email results', async () => {
    sq.customersSearch.mockResolvedValue({ customers: [{ id: 'X', emailAddress: 'pat@example.co' }] });
    const r = await resolveMembership(user());
    expect(r.status).toBe('inactive');
    expect(sq.subscriptionsSearch).not.toHaveBeenCalled();
  });

  it('Square error → inactive, no relink', async () => {
    sq.customersSearch.mockRejectedValue(new Error('boom'));
    const r = await resolveMembership(user());
    expect(r).toMatchObject({ status: 'inactive', relinked: false });
    expect(dbState.updates).toHaveLength(0);
  });
});

describe('emailHasActiveMembership (sign-up gate)', () => {
  it('true when a customer with that exact email has an ACTIVE subscription', async () => {
    sq.customersSearch.mockResolvedValue({ customers: [{ id: 'SHOP', emailAddress: 'pat@example.com' }] });
    sq.subscriptionsSearch.mockResolvedValue({ subscriptions: [{ customerId: 'SHOP', status: 'ACTIVE' }] });
    expect(await emailHasActiveMembership(' Pat@Example.com ')).toBe(true);
    expect(sq.customersSearch.mock.calls[0][0].query.filter.emailAddress.exact).toBe('pat@example.com');
  });

  it('false when the customer exists but the subscription is cancelled', async () => {
    sq.customersSearch.mockResolvedValue({ customers: [{ id: 'SHOP', emailAddress: 'pat@example.com' }] });
    sq.subscriptionsSearch.mockResolvedValue({ subscriptions: [{ customerId: 'SHOP', status: 'CANCELED' }] });
    expect(await emailHasActiveMembership('pat@example.com')).toBe(false);
  });

  it('false (no subscription lookup) when no customer has that email', async () => {
    sq.customersSearch.mockResolvedValue({ customers: [{ id: 'X', emailAddress: 'someone@else.com' }] });
    expect(await emailHasActiveMembership('pat@example.com')).toBe(false);
    expect(sq.subscriptionsSearch).not.toHaveBeenCalled();
  });

  it('throws on Square errors so the caller can fail closed', async () => {
    sq.customersSearch.mockRejectedValue(new Error('down'));
    await expect(emailHasActiveMembership('pat@example.com')).rejects.toThrow('down');
  });
});
