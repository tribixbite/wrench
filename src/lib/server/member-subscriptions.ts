import type { Square } from 'square';
import { square, LOCATION_ID } from '$lib/server/square';

/**
 * Member-facing view of their Square membership subscription(s), plus
 * self-service cancel / undo-cancel for the Profile page.
 *
 * Cancelling uses Square's CancelSubscription, which schedules the cancel for
 * the end of the period already paid for (chargedThroughDate): no refund, no
 * further charges, and access continues until then — matching the Terms page.
 * Until that date the member can undo it (DeleteSubscriptionAction removes the
 * scheduled CANCEL action).
 *
 * Every mutating call re-reads the subscription and checks it belongs to the
 * signed-in member's Square customer at our location before touching it.
 */

export interface MemberSubscription {
  id: string;
  status: 'ACTIVE' | 'PAUSED';
  planName: string;
  cadence: string | null;
  startDate: string | null;
  /** Paid through this date (YYYY-MM-DD); next charge is on/after it. */
  paidThrough: string | null;
  /** Set when a cancel is scheduled: the last day of membership (YYYY-MM-DD). */
  endsOn: string | null;
  /** Scheduled CANCEL action — present means the cancel can still be undone. */
  cancelActionId: string | null;
}

export class SubscriptionAccessError extends Error {}

function pendingCancel(sub: Square.Subscription): Square.SubscriptionAction | undefined {
  return (sub.actions ?? []).find((a) => a.type === 'CANCEL');
}

async function planInfo(variationIds: string[]): Promise<Map<string, { name: string; cadence: string | null }>> {
  const out = new Map<string, { name: string; cadence: string | null }>();
  if (variationIds.length === 0) return out;
  try {
    const { objects } = await square.catalog.batchGet({ objectIds: variationIds });
    for (const o of objects ?? []) {
      if (o.type !== 'SUBSCRIPTION_PLAN_VARIATION' || !o.id) continue;
      const d = (o as Square.CatalogObject.SubscriptionPlanVariation).subscriptionPlanVariationData;
      out.set(o.id, { name: d?.name ?? 'Membership', cadence: d?.phases?.[0]?.cadence ?? null });
    }
  } catch (err) {
    console.error('[member-subscriptions] plan lookup failed:', err instanceof Error ? err.message : err);
  }
  return out;
}

/** Active/paused membership subscriptions for a Square customer at our location. */
export async function listMemberSubscriptions(customerId: string): Promise<MemberSubscription[]> {
  const { subscriptions } = await square.subscriptions.search({
    query: { filter: { customerIds: [customerId], locationIds: [LOCATION_ID] } },
    include: ['actions']
  });
  const live = (subscriptions ?? []).filter(
    (s): s is Square.Subscription & { id: string } =>
      !!s.id && (s.status === 'ACTIVE' || s.status === 'PAUSED')
  );
  const plans = await planInfo([...new Set(live.map((s) => s.planVariationId).filter((v): v is string => !!v))]);

  return live.map((s) => {
    const cancel = pendingCancel(s);
    const plan = s.planVariationId ? plans.get(s.planVariationId) : undefined;
    return {
      id: s.id,
      status: s.status as 'ACTIVE' | 'PAUSED',
      planName: plan?.name ?? 'Wrench Club Membership',
      cadence: plan?.cadence ?? null,
      startDate: s.startDate ?? null,
      paidThrough: s.chargedThroughDate ?? null,
      endsOn: s.canceledDate ?? cancel?.effectiveDate ?? null,
      cancelActionId: cancel?.id ?? null
    };
  });
}

/** Fetch a subscription and confirm it's this member's, at our location. */
async function ownedSubscription(customerId: string, subscriptionId: string): Promise<Square.Subscription> {
  const { subscription } = await square.subscriptions.get({ subscriptionId, include: 'actions' });
  if (!subscription || subscription.customerId !== customerId || subscription.locationId !== LOCATION_ID) {
    throw new SubscriptionAccessError('Subscription not found for this account');
  }
  return subscription;
}

/** Schedule cancellation at the end of the paid period. Returns the end date. */
export async function cancelMemberSubscription(customerId: string, subscriptionId: string): Promise<string | null> {
  const sub = await ownedSubscription(customerId, subscriptionId);
  if (sub.status !== 'ACTIVE' && sub.status !== 'PAUSED') {
    throw new SubscriptionAccessError('This membership is no longer active');
  }
  const existing = pendingCancel(sub);
  if (sub.canceledDate || existing) return sub.canceledDate ?? existing?.effectiveDate ?? null;

  const res = await square.subscriptions.cancel({ subscriptionId });
  return res.subscription?.canceledDate ?? pendingCancel(res.subscription ?? {})?.effectiveDate ?? res.actions?.find((a) => a.type === 'CANCEL')?.effectiveDate ?? null;
}

/** Remove a scheduled cancel so the membership keeps renewing. */
export async function undoCancelMemberSubscription(customerId: string, subscriptionId: string): Promise<void> {
  const sub = await ownedSubscription(customerId, subscriptionId);
  const action = pendingCancel(sub);
  if (!action?.id) throw new SubscriptionAccessError('There is no scheduled cancellation to undo');
  await square.subscriptions.deleteAction({ subscriptionId, actionId: action.id });
}
