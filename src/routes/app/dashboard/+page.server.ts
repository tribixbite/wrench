import type { PageServerLoad } from './$types';
import { listBookingsForCustomer, partitionByTime, totalMinutes } from '$lib/server/bookings';
import { LOCATION_ID } from '$lib/server/square';
import { resolveMembership } from '$lib/server/membership-link';
import { env } from '$env/dynamic/private';

export const load: PageServerLoad = async ({ locals }) => {
  const user = locals.user;

  // Check real membership status via Square Subscriptions. For verified emails
  // this also finds memberships bought in person on another Square customer
  // with the same email, and re-links the login to it (see membership-link.ts).
  const membership = user
    ? await resolveMembership(user)
    : { status: 'inactive' as const, squareCustomerId: null, relinked: false, needsVerification: false, conflict: false };
  const membershipStatus = membership.status;
  const squareCustomerId = membership.squareCustomerId;

  // Only fetch bookings for active members
  let upcoming: Awaited<ReturnType<typeof listBookingsForCustomer>> = [];
  let pastHoursUsed = 0;
  if (membershipStatus === 'active' && squareCustomerId) {
    try {
      const bookings = await listBookingsForCustomer(squareCustomerId);
      const { upcoming: up, past } = partitionByTime(bookings);
      upcoming = up;
      pastHoursUsed = Math.round(totalMinutes(past) / 60);
    } catch (err) {
      console.error('[dashboard load] bookings fetch failed:', err);
    }
  }

  // Return Square Web Payments SDK credentials when membership is inactive
  // so the Buy Membership card form can be shown inline.
  const isProduction = env.SQUARE_ENVIRONMENT !== 'sandbox';
  const squareAppId = isProduction ? (env.PROD_APP_ID ?? '') : (env.SANDBOX_APP_ID ?? '');

  return {
    user,
    upcoming,
    pastHoursUsed,
    membershipStatus,
    membershipNotice: membership.relinked
      ? ('linked' as const)
      : membership.conflict
        ? ('conflict' as const)
        : membership.needsVerification
          ? ('verify' as const)
          : null,
    square: {
      appId: squareAppId,
      locationId: LOCATION_ID,
      environment: isProduction ? 'production' as const : 'sandbox' as const
    }
  };
};
