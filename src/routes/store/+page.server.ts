import type { Actions, PageServerLoad } from './$types';
import { fail, redirect } from '@sveltejs/kit';
import { square, LOCATION_ID } from '$lib/server/square';
import {
  createMerchCheckout,
  isBayOrService,
  MerchCheckoutError,
  MAX_LINES,
  MAX_QTY,
  parseLine,
  readCart,
  writeCart
} from '$lib/server/merch';

export interface CatalogItem {
  id: string;
  name: string;
  description: string;
  imageUrl: string | undefined;
  /** Every photo on the item in Square, in Square's order (first = imageUrl). */
  imageUrls: string[];
  variations: Array<{
    id: string;
    name: string;
    priceCents: number;
    currency: string;
    soldOut: boolean;
  }>;
}

export const load: PageServerLoad = async () => {
  try {
    // catalog.list() omits items in sandbox; catalog.search() is reliable.
    // includeRelatedObjects pulls the IMAGE objects so we get product photo URLs.
    const result = await square.catalog.search({
      objectTypes: ['ITEM'],
      includeRelatedObjects: true
    });

    const imageUrls = new Map<string, string>();
    for (const o of result.relatedObjects ?? []) {
      if (o.type === 'IMAGE' && o.id && o.imageData?.url) imageUrls.set(o.id, o.imageData.url);
    }

    const items: CatalogItem[] = (result.objects ?? [])
      .filter(o => o.type === 'ITEM')
      .map(o => {
        const photos = (o.itemData?.imageIds ?? [])
          .map(id => imageUrls.get(id))
          .filter((u): u is string => !!u);
        return {
          id: o.id ?? '',
          name: o.itemData?.name ?? '',
          description: o.itemData?.description ?? '',
          imageUrl: photos[0],
          imageUrls: photos,
          variations: (o.itemData?.variations ?? []).map((v: any) => ({
            id: v.id ?? '',
            name: v.itemVariationData?.name ?? '',
            priceCents: Number(v.itemVariationData?.priceMoney?.amount ?? 0),
            currency: String(v.itemVariationData?.priceMoney?.currency ?? 'USD'),
            // Square computes sold_out per location for inventory-tracked variations
            soldOut: Boolean(
              v.itemVariationData?.locationOverrides?.find(
                (l: any) => l.locationId === LOCATION_ID
              )?.soldOut
            )
          }))
        };
      });

    // Deduplicate by name — Square sandbox often contains duplicate entries
    const seen = new Set<string>();
    const unique = items
      .filter(i => {
        const key = i.name.toLowerCase().trim();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      // The Detail Bay was removed from the site. Its catalog item may still
      // exist in Square, so keep it out of the public store.
      .filter(i => !i.name.toLowerCase().includes('detail bay'));

    // Bay/membership items — categorised first so gift cards with "bay" in name
    // don't bleed into the merch section.
    const bays = unique.filter(i => isBayOrService(i.name));
    const bayIds = new Set(bays.map(i => i.id));

    // Everything else = merch. This lets Coleman add any new SKU in Square
    // (snapback, beanie, keychain, coffee mug, etc.) without code changes.
    const merch = unique.filter(i => !bayIds.has(i.id));

    return { merch, bays, allItems: unique };
  } catch (err) {
    console.error('Square catalog error:', err);
    return { merch: [], bays: [], allItems: [] };
  }
};

export const actions: Actions = {
  /** "Add to cart" — merges the line into the cart cookie and stays on the page. */
  add: async ({ request, cookies }) => {
    const form = await request.formData();
    const itemId = String(form.get('itemId') ?? '');
    let line;
    try {
      line = parseLine(String(form.get('variationId') ?? ''), Number(form.get('quantity') ?? 1));
    } catch (err) {
      if (err instanceof MerchCheckoutError) return fail(400, { itemId, error: err.message });
      throw err;
    }

    const cart = readCart(cookies);
    const existing = cart.find((l) => l.variationId === line.variationId);
    if (existing) {
      existing.quantity = Math.min(MAX_QTY, existing.quantity + line.quantity);
    } else if (cart.length >= MAX_LINES) {
      return fail(400, { itemId, error: 'Your cart is full. Check out or remove something first.' });
    } else {
      cart.push(line);
    }
    writeCart(cookies, cart);
    return { itemId, added: true };
  },

  /** "Buy now" — skips the cart and goes straight to a Square checkout for one line. */
  buy: async ({ request, url }) => {
    const form = await request.formData();
    const itemId = String(form.get('itemId') ?? '');

    let checkoutUrl: string;
    try {
      const line = parseLine(String(form.get('variationId') ?? ''), Number(form.get('quantity') ?? 1));
      checkoutUrl = await createMerchCheckout({ lines: [line], origin: url.origin });
    } catch (err) {
      if (err instanceof MerchCheckoutError) {
        return fail(400, { itemId, error: err.message });
      }
      console.error('[store/buy] Square checkout error:', err);
      return fail(502, { itemId, error: 'Checkout is unavailable right now. Please try again in a minute.' });
    }
    throw redirect(303, checkoutUrl);
  }
};
