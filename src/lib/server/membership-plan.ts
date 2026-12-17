import { nanoid } from 'nanoid';
import type { Square } from 'square';
import { env } from '$env/dynamic/private';
import { square, LOCATION_ID } from '$lib/server/square';

/**
 * The membership subscription plans the website sells, read from Square.
 *
 *   monthly — SQUARE_MEMBERSHIP_PLAN_VARIATION_ID (required to sell online)
 *   yearly  — SQUARE_YEARLY_PLAN_VARIATION_ID (optional; when unset or
 *             unreadable the yearly option simply isn't offered)
 *
 * Each env var picks a plan variation. Two kinds of plan work:
 *
 *   STATIC   — legacy plan with a fixed price on the plan itself
 *              ("$10.00/month" in the Square dashboard).
 *   RELATIVE — "varies by item price": the price comes from a catalog item
 *              linked to the plan (e.g. "Wrench Club Membership – Monthly",
 *              $9.95). Change that item's price in Square and both the charge
 *              and every price shown on the site follow — no code change.
 *
 * RELATIVE plans need an order template per subscription: a DRAFT order that
 * holds the linked item, passed to CreateSubscription as a phase. Square
 * prices each billing cycle from that template.
 * Ref: https://developer.squareup.com/docs/subscriptions-api/plans-and-variations
 */

/** Shown when Square can't be reached. Keep in step with the Square item. */
export const FALLBACK_PRICE_CENTS = 995;

export type PlanKind = 'monthly' | 'yearly';

export function isPlanKind(v: unknown): v is PlanKind {
  return v === 'monthly' || v === 'yearly';
}

function planVariationIdFor(kind: PlanKind): string | undefined {
  const raw = kind === 'yearly' ? env.SQUARE_YEARLY_PLAN_VARIATION_ID : env.SQUARE_MEMBERSHIP_PLAN_VARIATION_ID;
  return raw?.trim() || undefined;
}

export interface MembershipPlan {
  kind: PlanKind;
  planVariationId: string;
  pricing: 'STATIC' | 'RELATIVE';
  /** Price per billing cycle, from the plan (STATIC) or linked item (RELATIVE). */
  priceCents: number | null;
  /** Linked catalog item variation (RELATIVE only) — goes in the order template. */
  itemVariationId: string | null;
  /** Ordinals of the plan's RELATIVE phases (each needs an order template). */
  relativePhaseOrdinals: bigint[];
}

export class MembershipPlanError extends Error {}

const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; plan: MembershipPlan }>();

function moneyCents(m: Square.Money | null | undefined): number | null {
  return m?.amount != null ? Number(m.amount) : null;
}

/**
 * Reads the configured monthly or yearly plan from Square (cached 10 minutes).
 * Returns null when that plan's env var isn't set.
 * Throws MembershipPlanError when the plan exists but can't be used.
 */
export async function getMembershipPlan(kind: PlanKind = 'monthly'): Promise<MembershipPlan | null> {
  const id = planVariationIdFor(kind);
  if (!id) return null;
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.plan, kind };

  const { objects } = await square.catalog.batchGet({ objectIds: [id] });
  const variation = objects?.find((o) => o.type === 'SUBSCRIPTION_PLAN_VARIATION') as
    | Square.CatalogObject.SubscriptionPlanVariation
    | undefined;
  const vData = variation?.subscriptionPlanVariationData;
  if (!variation || !vData || variation.isDeleted) {
    throw new MembershipPlanError(`Plan variation ${id} not found in Square`);
  }

  const phases = vData.phases ?? [];
  const relativePhases = phases.filter((p) => p.pricing?.type === 'RELATIVE');

  let plan: MembershipPlan;
  if (relativePhases.length === 0) {
    // STATIC / legacy — price lives on the first phase.
    const first = phases[0];
    plan = {
      kind,
      planVariationId: id,
      pricing: 'STATIC',
      priceCents: moneyCents(first?.pricing?.priceMoney ?? first?.recurringPriceMoney),
      itemVariationId: null,
      relativePhaseOrdinals: []
    };
  } else {
    // RELATIVE — find the item linked to the parent plan.
    const planId = vData.subscriptionPlanId;
    if (!planId) throw new MembershipPlanError(`Plan variation ${id} has no parent plan`);
    const parent = await square.catalog.batchGet({ objectIds: [planId] });
    const planObj = parent.objects?.find((o) => o.type === 'SUBSCRIPTION_PLAN') as
      | Square.CatalogObject.SubscriptionPlan
      | undefined;
    const itemIds = planObj?.subscriptionPlanData?.eligibleItemIds ?? [];
    if (itemIds.length === 0) {
      throw new MembershipPlanError(`Plan ${planId} has no linked item to take its price from`);
    }

    const items = await square.catalog.batchGet({ objectIds: itemIds });
    let itemVariation: Square.CatalogObject.ItemVariation | undefined;
    for (const obj of items.objects ?? []) {
      if (obj.type !== 'ITEM' || obj.isDeleted) continue;
      const vars = (obj as Square.CatalogObject.Item).itemData?.variations ?? [];
      itemVariation = vars.find(
        (v): v is Square.CatalogObject.ItemVariation =>
          v.type === 'ITEM_VARIATION' && !v.isDeleted && moneyCents(v.itemVariationData?.priceMoney) != null
      );
      if (itemVariation) break;
    }
    if (!itemVariation?.id) {
      throw new MembershipPlanError(`Plan ${planId}'s linked item has no priced variation`);
    }

    plan = {
      kind,
      planVariationId: id,
      pricing: 'RELATIVE',
      priceCents: moneyCents(itemVariation.itemVariationData?.priceMoney),
      itemVariationId: itemVariation.id,
      relativePhaseOrdinals: relativePhases.map((p) => BigInt(p.ordinal ?? 0))
    };
  }

  cache.set(id, { at: Date.now(), plan });
  return plan;
}

/**
 * Phases to pass to subscriptions.create. Undefined for STATIC plans; for
 * RELATIVE plans, creates one DRAFT order template (holding the linked item)
 * and uses it for every RELATIVE phase.
 */
export async function subscriptionPhases(
  plan: MembershipPlan,
  customerId: string
): Promise<Square.Phase[] | undefined> {
  if (plan.pricing === 'STATIC') return undefined;

  const { order } = await square.orders.create({
    idempotencyKey: nanoid(),
    order: {
      locationId: LOCATION_ID,
      customerId,
      state: 'DRAFT',
      lineItems: [{ quantity: '1', catalogObjectId: plan.itemVariationId! }]
    }
  });
  if (!order?.id) throw new MembershipPlanError('Square returned no order template ID');

  return plan.relativePhaseOrdinals.map((ordinal) => ({ ordinal, orderTemplateId: order.id! }));
}

/** "$9.95" — whole dollars drop the cents ("$10"). */
export function formatPrice(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/** Plan lookup that gives up after 3s and never throws (null on failure). */
async function planQuietly(kind: PlanKind): Promise<MembershipPlan | null> {
  try {
    return await Promise.race([
      getMembershipPlan(kind),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))
    ]);
  } catch (err) {
    console.error(`[membership-plan] ${kind} price lookup failed:`, err instanceof Error ? err.message : err);
    return null;
  }
}

export interface MembershipPrices {
  /** e.g. "$9.95" — falls back to FALLBACK_PRICE_CENTS if Square can't be read. */
  monthly: string;
  /** e.g. "$99" — null when no yearly plan is configured or it can't be priced,
   *  in which case the yearly option isn't offered anywhere on the site. */
  yearly: string | null;
}

/** Display prices for the site, read from Square. Never throws. */
export async function membershipPrices(): Promise<MembershipPrices> {
  const [monthly, yearly] = await Promise.all([planQuietly('monthly'), planQuietly('yearly')]);
  return {
    monthly: formatPrice(monthly?.priceCents ?? FALLBACK_PRICE_CENTS),
    yearly: yearly?.priceCents != null ? formatPrice(yearly.priceCents) : null
  };
}
