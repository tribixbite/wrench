import type { PageServerLoad } from './$types';
import { db } from '$lib/server/db';
import { waitlist, users } from '$lib/server/schema';
import { desc } from 'drizzle-orm';
import { getMembershipIndex, statusFor, type DotStatus } from '$lib/server/admin-membership-status';

// Auth + role guard applied by +layout.server.ts.
// The sign-up switch lives on /app/admin/club (Club Management).
export const load: PageServerLoad = async () => {
  const [waitlistEntries, allUsers, index] = await Promise.all([
    db.select().from(waitlist).orderBy(desc(waitlist.createdAt)),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
        squareCustomerId: users.squareCustomerId
      })
      .from(users)
      .orderBy(desc(users.createdAt)),
    getMembershipIndex()
  ]);

  const status = (p: { email: string; squareCustomerId?: string | null }): DotStatus | null =>
    index ? statusFor(index, p) : null;

  return {
    waitlistEntries: waitlistEntries.map((e) => ({ ...e, membership: status(e) })),
    // Don't send Square customer IDs to the browser.
    allUsers: allUsers.map(({ squareCustomerId, ...u }) => ({
      ...u,
      membership: status({ email: u.email, squareCustomerId })
    })),
    membershipTally: index?.tally ?? null
  };
};
