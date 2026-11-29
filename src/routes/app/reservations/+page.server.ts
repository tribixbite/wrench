import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { BAYS, BAY_HOURLY_RATE, BAY_TYPE_LABEL, LOCATION_ID } from '$lib/server/square';

export const load: PageServerLoad = async ({ locals }) => {
  if (!locals.user) throw redirect(303, '/auth/login?next=/app/reservations');

  // Membership required to access bay reservations. resolveMembership also
  // picks up (and links) a membership bought in person under the same
  // verified email — see $lib/server/membership-link.ts.
  const { resolveMembership } = await import('$lib/server/membership-link');
  const { status: membershipStatus } = await resolveMembership(locals.user);
  if (membershipStatus === 'inactive') {
    throw redirect(303, '/app/dashboard?membership=required');
  }

  // App ID + environment are needed by the Web Payments SDK on the client.
  // The App ID is a public identifier (it's literally meant to be in HTML);
  // the access token stays server-side.
  const isProduction = env.SQUARE_ENVIRONMENT !== 'sandbox';
  const squareAppId = isProduction
    ? (env.PROD_APP_ID ?? '')
    : (env.SANDBOX_APP_ID ?? '');

  // Club Management switches (booking paused / bays out of service).
  const { getBayAvailability, pausedMessage } = await import('$lib/server/bay-availability');
  const bayState = await getBayAvailability();

  return {
    bays: BAYS.map(b => ({ id: b.id, type: b.type, label: b.label, outOfService: bayState.disabledBays.includes(b.id) })),
    bookingPaused: !bayState.bookingOpen,
    // Shown under a "Booking is paused" heading, so use the admin's note as-is.
    pausedMessage: bayState.bookingOpen ? null : (bayState.note ?? pausedMessage(bayState)),
    hourlyRate: BAY_HOURLY_RATE,
    typeLabel: BAY_TYPE_LABEL,
    square: {
      appId: squareAppId,
      locationId: LOCATION_ID,
      environment: isProduction ? 'production' : 'sandbox'
    }
  };
};
