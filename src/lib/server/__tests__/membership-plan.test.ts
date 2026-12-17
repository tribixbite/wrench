import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Monthly + yearly membership plans read from Square. Catalog and Orders are
 * mocked with a tiny in-memory catalog; env vars are set per test.
 */

const env = vi.hoisted(() => ({}) as Record<string, string | undefined>);
const sq = vi.hoisted(() => ({ batchGet: vi.fn(), ordersCreate: vi.fn() }));

vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('$lib/server/square', () => ({
  LOCATION_ID: 'LOC1',
  square: { catalog: { batchGet: sq.batchGet }, orders: { create: sq.ordersCreate } }
}));

const money = (cents: number) => ({ amount: BigInt(cents), currency: 'USD' });

// Monthly: item-priced (RELATIVE) $9.95. Yearly: item-priced $99. Legacy: STATIC $10.
const CATALOG: Record<string, unknown> = {
  PV_MONTH: {
    type: 'SUBSCRIPTION_PLAN_VARIATION', id: 'PV_MONTH',
    subscriptionPlanVariationData: { subscriptionPlanId: 'P_MONTH', phases: [{ ordinal: 0, cadence: 'MONTHLY', pricing: { type: 'RELATIVE' } }] }
  },
  P_MONTH: { type: 'SUBSCRIPTION_PLAN', id: 'P_MONTH', subscriptionPlanData: { eligibleItemIds: ['I_MONTH'] } },
  I_MONTH: {
    type: 'ITEM', id: 'I_MONTH',
    itemData: { variations: [{ type: 'ITEM_VARIATION', id: 'IV_MONTH', itemVariationData: { priceMoney: money(995) } }] }
  },
  PV_YEAR: {
    type: 'SUBSCRIPTION_PLAN_VARIATION', id: 'PV_YEAR',
    subscriptionPlanVariationData: { subscriptionPlanId: 'P_YEAR', phases: [{ ordinal: 0, cadence: 'ANNUAL', pricing: { type: 'RELATIVE' } }] }
  },
  P_YEAR: { type: 'SUBSCRIPTION_PLAN', id: 'P_YEAR', subscriptionPlanData: { eligibleItemIds: ['I_YEAR'] } },
  I_YEAR: {
    type: 'ITEM', id: 'I_YEAR',
    itemData: { variations: [{ type: 'ITEM_VARIATION', id: 'IV_YEAR', itemVariationData: { priceMoney: money(9900) } }] }
  },
  PV_LEGACY: {
    type: 'SUBSCRIPTION_PLAN_VARIATION', id: 'PV_LEGACY',
    subscriptionPlanVariationData: { phases: [{ cadence: 'MONTHLY', pricing: { type: 'STATIC', priceMoney: money(1000) } }] }
  }
};

beforeEach(() => {
  vi.resetModules(); // fresh 10-minute cache per test
  vi.clearAllMocks();
  for (const k of Object.keys(env)) delete env[k];
  sq.batchGet.mockImplementation(async ({ objectIds }: { objectIds: string[] }) => ({
    objects: objectIds.map((id) => CATALOG[id]).filter(Boolean)
  }));
  sq.ordersCreate.mockResolvedValue({ order: { id: 'ORDER_TEMPLATE_1' } });
});

const load = () => import('$lib/server/membership-plan');

describe('membership plans', () => {
  it('reads monthly and yearly prices from their linked Square items', async () => {
    env.SQUARE_MEMBERSHIP_PLAN_VARIATION_ID = 'PV_MONTH';
    env.SQUARE_YEARLY_PLAN_VARIATION_ID = 'PV_YEAR';
    const { membershipPrices } = await load();
    await expect(membershipPrices()).resolves.toEqual({ monthly: '$9.95', yearly: '$99' });
  });

  it('offers no yearly option when the yearly plan is not configured', async () => {
    env.SQUARE_MEMBERSHIP_PLAN_VARIATION_ID = 'PV_MONTH';
    const { membershipPrices, getMembershipPlan } = await load();
    await expect(membershipPrices()).resolves.toEqual({ monthly: '$9.95', yearly: null });
    await expect(getMembershipPlan('yearly')).resolves.toBeNull();
  });

  it('hides yearly (rather than guessing a price) when Square fails for it', async () => {
    env.SQUARE_MEMBERSHIP_PLAN_VARIATION_ID = 'PV_MONTH';
    env.SQUARE_YEARLY_PLAN_VARIATION_ID = 'PV_MISSING';
    const { membershipPrices } = await load();
    await expect(membershipPrices()).resolves.toEqual({ monthly: '$9.95', yearly: null });
  });

  it('falls back to $9.95 for monthly when Square is unreachable', async () => {
    env.SQUARE_MEMBERSHIP_PLAN_VARIATION_ID = 'PV_MONTH';
    sq.batchGet.mockRejectedValue(new Error('Square down'));
    const { membershipPrices } = await load();
    await expect(membershipPrices()).resolves.toEqual({ monthly: '$9.95', yearly: null });
  });

  it('getMembershipPlan picks the plan for the requested kind', async () => {
    env.SQUARE_MEMBERSHIP_PLAN_VARIATION_ID = 'PV_MONTH';
    env.SQUARE_YEARLY_PLAN_VARIATION_ID = 'PV_YEAR';
    const { getMembershipPlan } = await load();
    await expect(getMembershipPlan('yearly')).resolves.toMatchObject({
      kind: 'yearly', planVariationId: 'PV_YEAR', pricing: 'RELATIVE', priceCents: 9900, itemVariationId: 'IV_YEAR'
    });
    await expect(getMembershipPlan()).resolves.toMatchObject({ kind: 'monthly', planVariationId: 'PV_MONTH', priceCents: 995 });
  });

  it('yearly subscriptions get a DRAFT order template holding the yearly item', async () => {
    env.SQUARE_YEARLY_PLAN_VARIATION_ID = 'PV_YEAR';
    const { getMembershipPlan, subscriptionPhases } = await load();
    const plan = (await getMembershipPlan('yearly'))!;
    const phases = await subscriptionPhases(plan, 'CUST1');
    expect(sq.ordersCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        order: expect.objectContaining({
          locationId: 'LOC1', customerId: 'CUST1', state: 'DRAFT',
          lineItems: [{ quantity: '1', catalogObjectId: 'IV_YEAR' }]
        })
      })
    );
    expect(phases).toEqual([{ ordinal: 0n, orderTemplateId: 'ORDER_TEMPLATE_1' }]);
  });

  it('legacy fixed-price plans need no order template', async () => {
    env.SQUARE_MEMBERSHIP_PLAN_VARIATION_ID = 'PV_LEGACY';
    const { getMembershipPlan, subscriptionPhases } = await load();
    const plan = (await getMembershipPlan())!;
    expect(plan).toMatchObject({ pricing: 'STATIC', priceCents: 1000 });
    await expect(subscriptionPhases(plan, 'CUST1')).resolves.toBeUndefined();
    expect(sq.ordersCreate).not.toHaveBeenCalled();
  });

  it('isPlanKind accepts only monthly and yearly', async () => {
    const { isPlanKind } = await load();
    expect(isPlanKind('monthly')).toBe(true);
    expect(isPlanKind('yearly')).toBe(true);
    expect(isPlanKind('weekly')).toBe(false);
    expect(isPlanKind(undefined)).toBe(false);
  });
});
