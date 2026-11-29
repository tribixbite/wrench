import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { clearCart } from '$lib/server/merch';

/**
 * Square redirects here after a successful payment. Cart checkouts come back
 * with ?cart=1 — empty the cart, then bounce to the clean URL so the layout
 * (header cart icon) re-renders without the old cookie. Layout and page loads
 * run in parallel, so clearing without the redirect would leave a stale count.
 * "Buy now" orders don't touch the cart.
 *
 * This page is NOT proof of payment; staff verify the paid order in Square.
 */
export const load: PageServerLoad = async ({ url, cookies }) => {
  if (url.searchParams.get('cart') === '1') {
    clearCart(cookies);
    throw redirect(303, '/store/thanks');
  }
  return {};
};
