import type { Actions, PageServerLoad } from './$types';
import { fail, redirect } from '@sveltejs/kit';
import {
  createMerchCheckout,
  MerchCheckoutError,
  MAX_QTY,
  priceLines,
  readCart,
  writeCart,
  type PricedLine
} from '$lib/server/merch';

export const load: PageServerLoad = async ({ cookies }) => {
  const cart = readCart(cookies);
  let lines: PricedLine[] = [];
  let unavailable = false;
  try {
    lines = await priceLines(cart);
    // Drop lines whose Square variation was deleted so the cookie heals itself.
    if (lines.length !== cart.length) {
      writeCart(cookies, lines.map(({ variationId, quantity }) => ({ variationId, quantity })));
    }
  } catch (err) {
    console.error('[store/cart] Square pricing error:', err);
    unavailable = cart.length > 0;
  }

  const buyable = lines.filter((l) => !l.problem);
  const subtotalCents = buyable.reduce((sum, l) => sum + l.unitCents * l.quantity, 0);
  return {
    lines,
    subtotalCents,
    currency: lines[0]?.currency ?? 'USD',
    canCheckout: lines.length > 0 && buyable.length === lines.length,
    unavailable,
    maxQty: MAX_QTY
  };
};

export const actions: Actions = {
  /** Change a line's quantity (0 removes it). */
  update: async ({ request, cookies }) => {
    const form = await request.formData();
    const variationId = String(form.get('variationId') ?? '');
    const quantity = Math.floor(Number(form.get('quantity') ?? 0));
    const cart = readCart(cookies);
    const next =
      quantity <= 0 || !Number.isFinite(quantity)
        ? cart.filter((l) => l.variationId !== variationId)
        : cart.map((l) =>
            l.variationId === variationId ? { ...l, quantity: Math.min(MAX_QTY, quantity) } : l
          );
    writeCart(cookies, next);
    return { updated: true };
  },

  remove: async ({ request, cookies }) => {
    const form = await request.formData();
    const variationId = String(form.get('variationId') ?? '');
    writeCart(cookies, readCart(cookies).filter((l) => l.variationId !== variationId));
    return { updated: true };
  },

  /** One Square checkout for the whole cart. The cart is cleared on /store/thanks. */
  checkout: async ({ cookies, url }) => {
    let checkoutUrl: string;
    try {
      checkoutUrl = await createMerchCheckout({
        lines: readCart(cookies),
        origin: url.origin,
        fromCart: true
      });
    } catch (err) {
      if (err instanceof MerchCheckoutError) return fail(400, { error: err.message });
      console.error('[store/cart] Square checkout error:', err);
      return fail(502, { error: 'Checkout is unavailable right now. Please try again in a minute.' });
    }
    throw redirect(303, checkoutUrl);
  }
};
