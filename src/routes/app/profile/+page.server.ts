import type { PageServerLoad, Actions } from './$types';
import { fail } from '@sveltejs/kit';
import { lucia } from '$lib/server/auth';
import { db } from '$lib/server/db';
import { users, vehicles, emailVerificationTokens } from '$lib/server/schema';
import { eq, and } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { Argon2id } from 'oslo/password';
import { sendEmailVerification } from '$lib/server/email';
import { env as privateEnv } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { resolveMembership } from '$lib/server/membership-link';
import {
  listMemberSubscriptions,
  cancelMemberSubscription,
  undoCancelMemberSubscription,
  SubscriptionAccessError,
  type MemberSubscription
} from '$lib/server/member-subscriptions';
import {
  listMemberGiftCards,
  addGiftCard,
  removeGiftCard,
  GiftCardError,
  type GiftCardSummary
} from '$lib/server/gift-cards';
import { giftCardLimiter } from '$lib/server/rate-limit';

/** The member's Square customer ID, using the same linking rules as the dashboard. */
async function memberCustomerId(user: NonNullable<App.Locals['user']>): Promise<string | null> {
  const m = await resolveMembership(user);
  return m.squareCustomerId ?? null;
}

export const load: PageServerLoad = async ({ locals }) => {
  const user = locals.user;
  const userVehicles = user
    ? await db.select().from(vehicles).where(eq(vehicles.userId, user.id))
    : [];

  // Membership subscriptions for the self-service cancel section,
  // and gift cards on the account (used as balance at bay checkout).
  let memberships: MemberSubscription[] = [];
  let membershipError = false;
  let giftCards: GiftCardSummary[] = [];
  let giftCardsError = false;
  if (user) {
    let customerId: string | null = null;
    try {
      customerId = await memberCustomerId(user);
      if (customerId) memberships = await listMemberSubscriptions(customerId);
    } catch (err) {
      console.error('[profile] membership lookup failed:', err instanceof Error ? err.message : err);
      membershipError = true;
    }
    if (customerId) {
      try {
        giftCards = await listMemberGiftCards(customerId);
      } catch (err) {
        console.error('[profile] gift card lookup failed:', err instanceof Error ? err.message : err);
        giftCardsError = true;
      }
    }
  }
  return { user, vehicles: userVehicles, memberships, membershipError, giftCards, giftCardsError };
};

export const actions: Actions = {
  addGiftCard: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { giftError: 'Not authenticated' });
    const gan = (await request.formData()).get('gan')?.toString() ?? '';
    if (!gan.trim()) return fail(400, { giftError: 'Enter your gift card number.' });
    if (giftCardLimiter.isLimited(locals.user.id)) {
      return fail(429, { giftError: 'Too many tries. Please wait an hour, or ask us at the front desk.' });
    }
    try {
      const customerId = await memberCustomerId(locals.user);
      if (!customerId) {
        return fail(400, { giftError: `Your account isn't set up for payments yet. Please email ${privateEnv.SUPPORT_EMAIL ?? publicEnv.PUBLIC_SUPPORT_EMAIL ?? 'info@thewrench.club'}.` });
      }
      const card = await addGiftCard(customerId, gan);
      console.log(`[profile] gift card linked user=${locals.user.id} card=…${card.last4}`);
      return { giftAdded: card.last4 };
    } catch (err) {
      if (err instanceof GiftCardError) return fail(400, { giftError: err.message });
      console.error('[profile] add gift card failed:', err instanceof Error ? err.message : err);
      return fail(502, { giftError: "Couldn't add your gift card right now. Please try again." });
    }
  },

  removeGiftCard: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { giftError: 'Not authenticated' });
    const giftCardId = (await request.formData()).get('giftCardId')?.toString() ?? '';
    if (!giftCardId) return fail(400, { giftError: 'Missing gift card.' });
    try {
      const customerId = await memberCustomerId(locals.user);
      if (!customerId) return fail(404, { giftError: 'That gift card is not on your account.' });
      await removeGiftCard(customerId, giftCardId);
      console.log(`[profile] gift card unlinked user=${locals.user.id} card=${giftCardId}`);
      return { giftRemoved: true };
    } catch (err) {
      if (err instanceof GiftCardError) return fail(400, { giftError: err.message });
      console.error('[profile] remove gift card failed:', err instanceof Error ? err.message : err);
      return fail(502, { giftError: "Couldn't remove that gift card right now. Please try again." });
    }
  },

  cancelMembership: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { membershipError: 'Not authenticated' });
    const subscriptionId = (await request.formData()).get('subscriptionId')?.toString() ?? '';
    if (!subscriptionId) return fail(400, { membershipError: 'Missing membership.' });
    try {
      const customerId = await memberCustomerId(locals.user);
      if (!customerId) return fail(404, { membershipError: 'No membership found on this account.' });
      const endsOn = await cancelMemberSubscription(customerId, subscriptionId);
      console.log(`[profile] membership cancel scheduled user=${locals.user.id} sub=${subscriptionId} endsOn=${endsOn}`);
      return { membershipCancelled: true, endsOn };
    } catch (err) {
      console.error('[profile] membership cancel failed:', err instanceof Error ? err.message : err);
      const msg = err instanceof SubscriptionAccessError ? err.message : `Couldn't cancel right now. Please try again or email ${privateEnv.SUPPORT_EMAIL ?? publicEnv.PUBLIC_SUPPORT_EMAIL ?? 'info@thewrench.club'}.`;
      return fail(400, { membershipError: msg });
    }
  },

  undoCancelMembership: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { membershipError: 'Not authenticated' });
    const subscriptionId = (await request.formData()).get('subscriptionId')?.toString() ?? '';
    if (!subscriptionId) return fail(400, { membershipError: 'Missing membership.' });
    try {
      const customerId = await memberCustomerId(locals.user);
      if (!customerId) return fail(404, { membershipError: 'No membership found on this account.' });
      await undoCancelMemberSubscription(customerId, subscriptionId);
      console.log(`[profile] membership cancel undone user=${locals.user.id} sub=${subscriptionId}`);
      return { membershipResumed: true };
    } catch (err) {
      console.error('[profile] membership undo-cancel failed:', err instanceof Error ? err.message : err);
      const msg = err instanceof SubscriptionAccessError ? err.message : "Couldn't update your membership right now. Please try again.";
      return fail(400, { membershipError: msg });
    }
  },

  addVehicle: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { error: 'Not authenticated' });
    const data = await request.formData();
    const year  = data.get('year')?.toString().trim() ?? '';
    const make  = data.get('make')?.toString().trim() ?? '';
    const model = data.get('model')?.toString().trim() ?? '';

    if (!year || !make || !model) {
      return fail(400, { error: 'Year, make, and model are required.' });
    }
    if (!/^\d{4}$/.test(year) || +year < 1900 || +year > new Date().getFullYear() + 1) {
      return fail(400, { error: 'Enter a valid 4-digit year.' });
    }

    await db.insert(vehicles).values({ id: nanoid(), userId: locals.user.id, year, make, model });
    return { success: true };
  },

  updateName: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { nameError: 'Not authenticated' });
    const data = await request.formData();
    const firstName = data.get('firstName')?.toString().trim() ?? '';
    const lastName  = data.get('lastName')?.toString().trim() ?? '';
    if (!firstName || !lastName) return fail(400, { nameError: 'First and last name are required.' });

    const name = `${firstName} ${lastName}`;
    await db.update(users).set({ name }).where(eq(users.id, locals.user.id));

    if (locals.user.squareCustomerId) {
      const { updateSquareCustomer } = await import('$lib/server/square');
      updateSquareCustomer(locals.user.squareCustomerId, { givenName: firstName, familyName: lastName }).catch(() => {});
    }

    return { nameSuccess: true };
  },

  updateEmail: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { emailError: 'Not authenticated' });
    const data = await request.formData();
    const email = data.get('email')?.toString().trim().toLowerCase() ?? '';
    if (!email) return fail(400, { emailError: 'Email is required.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, { emailError: 'Enter a valid email address.' });

    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing && existing.id !== locals.user.id) return fail(400, { emailError: 'That email is already in use.' });

    await db.update(users).set({ email, emailVerified: 0 }).where(eq(users.id, locals.user.id));

    // Send a fresh verification email to the new address
    const verifyToken = nanoid(32);
    const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
    await db.delete(emailVerificationTokens).where(eq(emailVerificationTokens.userId, locals.user.id));
    await db.insert(emailVerificationTokens).values({ id: nanoid(), userId: locals.user.id, token: verifyToken, expiresAt });
    const origin = privateEnv.ORIGIN ?? publicEnv.PUBLIC_SITE_URL ?? 'http://localhost:5173';
    sendEmailVerification({ to: email, name: locals.user.name, verifyUrl: `${origin}/auth/verify/${verifyToken}` }).catch(() => {});

    if (locals.user.squareCustomerId) {
      const { updateSquareCustomer } = await import('$lib/server/square');
      updateSquareCustomer(locals.user.squareCustomerId, { email }).catch(() => {});
    }

    return { emailSuccess: true };
  },

  updatePassword: async ({ request, locals, cookies }) => {
    if (!locals.user) return fail(401, { passwordError: 'Not authenticated' });
    const data = await request.formData();
    const current    = data.get('currentPassword')?.toString() ?? '';
    const newPass    = data.get('newPassword')?.toString() ?? '';
    const confirmPass = data.get('confirmPassword')?.toString() ?? '';

    if (!current || !newPass || !confirmPass) return fail(400, { passwordError: 'All password fields are required.' });
    if (newPass.length < 8) return fail(400, { passwordError: 'New password must be at least 8 characters.' });
    if (newPass !== confirmPass) return fail(400, { passwordError: 'New passwords do not match.' });

    const [user] = await db.select().from(users).where(eq(users.id, locals.user.id)).limit(1);
    const valid = await new Argon2id().verify(user.passwordHash, current).catch(() => false);
    if (!valid) return fail(400, { passwordError: 'Current password is incorrect.' });

    const passwordHash = await new Argon2id().hash(newPass);
    await db.update(users).set({ passwordHash }).where(eq(users.id, locals.user.id));

    // Invalidate all sessions so any stolen session cookies are immediately dead,
    // then issue a fresh one so the current user stays logged in.
    await lucia.invalidateUserSessions(locals.user.id);
    const newSession = await lucia.createSession(locals.user.id, {});
    const cookie = lucia.createSessionCookie(newSession.id);
    cookies.set(cookie.name, cookie.value, { path: '/', ...cookie.attributes });

    return { passwordSuccess: true };
  },

  deleteVehicle: async ({ request, locals }) => {
    if (!locals.user) return fail(401, { error: 'Not authenticated' });
    const data = await request.formData();
    const id = data.get('id')?.toString() ?? '';
    if (!id) return fail(400, { error: 'Missing vehicle ID' });

    await db.delete(vehicles).where(and(eq(vehicles.id, id), eq(vehicles.userId, locals.user.id)));
    return { success: true };
  }
};
