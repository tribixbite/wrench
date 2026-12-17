import type { LayoutServerLoad } from './$types';
import { env } from '$env/dynamic/private';
import { building } from '$app/environment';
import { cartCount } from '$lib/server/merch';
import { membershipPrices, formatPrice, FALLBACK_PRICE_CENTS } from '$lib/server/membership-plan';

/**
 * Layout-wide server data:
 *   - `user`    — session user (or null), used by Header, app guards, etc.
 *   - `buildId` — short git SHA from Railway's auto-injected env var, used as
 *                 `data-tag` on the analytics tracker so events can be
 *                 segmented by deploy. Empty in dev/local. Server-only env
 *                 var so we can't read it from Analytics.svelte directly;
 *                 plumbing it through layout data is the SvelteKit-idiomatic
 *                 way to expose a private env var to a client-rendered tag.
 */
export const load: LayoutServerLoad = async ({ locals, cookies }) => {
  const sha = env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? '';
  // Membership price ("$9.95") from the Square plan/item, cached 10 min, with a
  // fallback — so pages never show a price that differs from the charge.
  // Skipped while prerendering at build time (no Square call during builds).
  // yearlyMembershipPrice is null when no yearly plan is set up — pages then
  // don't mention a yearly option at all.
  const prices = building
    ? { monthly: formatPrice(FALLBACK_PRICE_CENTS), yearly: null }
    : await membershipPrices();
  // Merch cart item count for the header icon (cookie only — no Square call).
  return {
    user: locals.user,
    buildId: sha,
    cartCount: cartCount(cookies),
    membershipPrice: prices.monthly,
    yearlyMembershipPrice: prices.yearly
  };
};
