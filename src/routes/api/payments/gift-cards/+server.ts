import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { listMemberGiftCards, totalBalanceCents } from '$lib/server/gift-cards';

/**
 * GET /api/payments/gift-cards
 * The member's spendable gift card balance, for the "Use my gift card
 * balance" option at bay checkout. Cards are added on /app/profile.
 *
 * Response: { balanceCents, cardCount }
 * Never fails the checkout: on a Square error it reports a $0 balance.
 */
export const GET: RequestHandler = async ({ locals }) => {
  if (!locals.user) throw error(401, 'Not authenticated');
  if (!locals.user.squareCustomerId) return json({ balanceCents: 0, cardCount: 0 });

  try {
    const cards = (await listMemberGiftCards(locals.user.squareCustomerId)).filter((c) => c.active);
    return json({ balanceCents: totalBalanceCents(cards), cardCount: cards.length });
  } catch (err) {
    console.error('[payments/gift-cards]', err instanceof Error ? err.message : err);
    return json({ balanceCents: 0, cardCount: 0, error: true });
  }
};
