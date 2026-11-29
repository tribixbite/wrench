import { randomUUID } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { square, LOCATION_ID } from '$lib/server/square';

/**
 * Online merch — cart + checkout, pickup only.
 *
 * Flow: "Add to cart" / "Buy now" on /store → (cart cookie) → createMerchCheckout()
 * → Square-hosted payment link → buyer pays on Square → Square redirects back
 * to /store/thanks (which clears the cart). The order lands in Square Dashboard
 * → Orders as a PICKUP order, and Square decrements tracked inventory itself.
 *
 * The cart cookie only ever holds variation IDs + quantities. Names, prices and
 * sold-out status are re-read from Square every time the cart is shown and
 * again at checkout, so a stale cookie can't lock in an old price.
 */

export const PICKUP_ADDRESS = '522 Stocking Ave NW, Grand Rapids, MI';
export const MAX_QTY = 10;
export const MAX_LINES = 20;
const CART_COOKIE = 'wc_cart';
const VARIATION_ID = /^[A-Z0-9]{10,40}$/;

/**
 * Bay / membership / service items — everything else in the catalog is merch.
 * Shared by the store page (to split sections) and checkout (so a forged form
 * post can't buy a bay block outside the booking flow).
 */
export function isBayOrService(name: string): boolean {
  const n = name.toLowerCase();
  return (
    n.includes('bay') ||
    n.includes('membership') ||
    n.includes('storage') ||
    n.includes('hoist') ||
    n.includes('detail')
  );
}

export class MerchCheckoutError extends Error {}

/* ── Cart cookie ─────────────────────────────────────────────────────────── */

export interface CartLine {
  variationId: string;
  quantity: number;
}

const clampQty = (n: number) => Math.min(MAX_QTY, Math.max(1, Math.floor(n)));

export function readCart(cookies: Cookies): CartLine[] {
  try {
    const raw = JSON.parse(cookies.get(CART_COOKIE) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((l) => l && VARIATION_ID.test(String(l.v)) && Number.isFinite(Number(l.q)))
      .slice(0, MAX_LINES)
      .map((l) => ({ variationId: String(l.v), quantity: clampQty(Number(l.q)) }));
  } catch {
    return [];
  }
}

export function writeCart(cookies: Cookies, lines: CartLine[]): void {
  if (lines.length === 0) {
    cookies.delete(CART_COOKIE, { path: '/' });
    return;
  }
  const compact = lines.slice(0, MAX_LINES).map((l) => ({ v: l.variationId, q: l.quantity }));
  cookies.set(CART_COOKIE, JSON.stringify(compact), {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 30 // 30 days
  });
}

export function clearCart(cookies: Cookies): void {
  cookies.delete(CART_COOKIE, { path: '/' });
}

export function cartCount(cookies: Cookies): number {
  return readCart(cookies).reduce((n, l) => n + l.quantity, 0);
}

/** Validate form input for a single variation + quantity. */
export function parseLine(variationId: string, quantity: number): CartLine {
  if (!VARIATION_ID.test(variationId)) throw new MerchCheckoutError('Please pick a size.');
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_QTY) {
    throw new MerchCheckoutError(`Quantity must be between 1 and ${MAX_QTY}.`);
  }
  return { variationId, quantity: Math.floor(quantity) };
}

/* ── Live pricing from Square ────────────────────────────────────────────── */

export interface PricedLine extends CartLine {
  itemName: string;
  variationName: string;
  unitCents: number;
  currency: string;
  imageUrl: string | undefined;
  /** Set when the line can't be bought right now (sold out, removed, etc.). */
  problem: string | undefined;
}

/**
 * Look up every line in Square and attach the current name, price, photo and
 * availability. Lines whose variation no longer exists are dropped entirely.
 */
export async function priceLines(lines: CartLine[]): Promise<PricedLine[]> {
  if (lines.length === 0) return [];
  const { objects, relatedObjects } = await square.catalog.batchGet({
    objectIds: [...new Set(lines.map((l) => l.variationId))],
    includeRelatedObjects: true
  });

  const byId = new Map((objects ?? []).map((o) => [o.id, o]));
  const related = new Map((relatedObjects ?? []).map((o) => [o.id, o]));

  const priced: PricedLine[] = [];
  for (const line of lines) {
    const variation = byId.get(line.variationId);
    if (!variation || variation.type !== 'ITEM_VARIATION' || variation.isDeleted) continue;
    const vd = variation.itemVariationData;
    const item = vd?.itemId ? related.get(vd.itemId) : undefined;
    if (!item || item.type !== 'ITEM') continue;
    const itemName = item.itemData?.name ?? '';
    const imageId = item.itemData?.imageIds?.[0];
    const image = imageId ? related.get(imageId) : undefined;

    let problem: string | undefined;
    if (!itemName || isBayOrService(itemName)) problem = 'Not sold online';
    else if (vd?.pricingType !== 'FIXED_PRICING' || !vd?.priceMoney?.amount) problem = 'No online price';
    else if (vd.locationOverrides?.find((l) => l.locationId === LOCATION_ID)?.soldOut) problem = 'Sold out';

    priced.push({
      ...line,
      itemName,
      variationName: vd?.name ?? '',
      unitCents: Number(vd?.priceMoney?.amount ?? 0),
      currency: String(vd?.priceMoney?.currency ?? 'USD'),
      imageUrl: image?.type === 'IMAGE' ? (image.imageData?.url ?? undefined) : undefined,
      problem
    });
  }
  return priced;
}

/* ── Checkout ────────────────────────────────────────────────────────────── */

/**
 * Validate lines against the live Square catalog and create one hosted checkout
 * link for all of them. Prices always come from Square — never from the client.
 */
export async function createMerchCheckout(opts: {
  lines: CartLine[];
  origin: string;
  /** Cart checkouts return to /store/thanks?cart=1 so that page clears the cart.
   *  "Buy now" leaves any in-progress cart alone. */
  fromCart?: boolean;
}): Promise<string> {
  if (opts.lines.length === 0) throw new MerchCheckoutError('Your cart is empty.');

  const priced = await priceLines(opts.lines);
  if (priced.length !== opts.lines.length) {
    throw new MerchCheckoutError('An item in your order is no longer available.');
  }
  const bad = priced.find((l) => l.problem);
  if (bad) {
    throw new MerchCheckoutError(
      `${bad.itemName}${bad.variationName ? ` (${bad.variationName})` : ''}: ${bad.problem?.toLowerCase()}. Remove it to continue.`
    );
  }

  const summary = priced.map((l) => `${l.quantity}× ${l.itemName}`).join(', ');

  const { paymentLink } = await square.checkout.paymentLinks.create({
    idempotencyKey: randomUUID(),
    order: {
      locationId: LOCATION_ID,
      source: { name: 'Wrench Club website' },
      lineItems: priced.map((l) => ({
        catalogObjectId: l.variationId,
        quantity: String(l.quantity)
      })),
      fulfillments: [
        {
          type: 'PICKUP',
          pickupDetails: {
            scheduleType: 'ASAP',
            note: `Online merch order — pickup at ${PICKUP_ADDRESS}`
          }
        }
      ]
    },
    checkoutOptions: {
      askForShippingAddress: false,
      allowTipping: false,
      redirectUrl: `${opts.origin}/store/thanks${opts.fromCart ? '?cart=1' : ''}`
    },
    paymentNote: `Wrench Club merch (pickup): ${summary}`.slice(0, 500)
  });

  if (!paymentLink?.url) {
    throw new Error('Square did not return a checkout URL');
  }
  return paymentLink.url;
}
