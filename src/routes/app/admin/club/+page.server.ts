import type { Actions, PageServerLoad } from './$types';
import { error, fail } from '@sveltejs/kit';
import { getSignupGate, setSignupGate } from '$lib/server/signup-gate';
import { getBayAvailability, setBookingOpen, setBayEnabled, NOTE_MAX } from '$lib/server/bay-availability';
import { BAYS } from '$lib/server/square';

/**
 * Club Management — admin switches that change how the site behaves, saved
 * in the database so they take effect immediately (no redeploy).
 *
 * Page loads are admin-guarded by ../+layout.server.ts; form actions are not
 * covered by layout loads, so each action re-checks the role.
 */
export const load: PageServerLoad = async () => {
  const [signupGate, bayAvailability] = await Promise.all([getSignupGate(), getBayAvailability()]);
  return {
    signupGate,
    bayAvailability,
    bays: BAYS.map((b) => ({ id: b.id, type: b.type, label: b.label }))
  };
};

const ALLOWED_HOURS = new Set([0, 2, 4, 8, 12, 24, 48]);

export const actions: Actions = {
  /** Open or close public sign-ups. */
  signups: async ({ request, locals }) => {
    if (!locals.user || locals.user.role !== 'admin') throw error(403, 'Forbidden');

    const form = await request.formData();
    const open = form.get('open') === '1';
    const hours = Number(form.get('hours') ?? 0);
    if (open && !ALLOWED_HOURS.has(hours)) {
      return fail(400, { signupError: 'Pick how long sign-ups should stay open.' });
    }

    await setSignupGate({ open, hours: open ? hours : null, adminEmail: locals.user.email });
    return { signupSaved: true };
  },

  /** Pause or resume all bay booking (members can still sign up). */
  booking: async ({ request, locals }) => {
    if (!locals.user || locals.user.role !== 'admin') throw error(403, 'Forbidden');
    const form = await request.formData();
    const open = form.get('open') === '1';
    const note = form.get('note')?.toString() ?? '';
    if (note.length > NOTE_MAX) {
      return fail(400, { bayError: `Keep the message under ${NOTE_MAX} characters.` });
    }
    await setBookingOpen(open, note, locals.user.email);
    return { baySaved: true };
  },

  /** Take one bay out of rotation, or put it back. */
  bay: async ({ request, locals }) => {
    if (!locals.user || locals.user.role !== 'admin') throw error(403, 'Forbidden');
    const form = await request.formData();
    const bayId = Number(form.get('bayId'));
    const enabled = form.get('enabled') === '1';
    if (!BAYS.some((b) => b.id === bayId)) return fail(400, { bayError: 'Unknown bay.' });
    await setBayEnabled(bayId, enabled, locals.user.email);
    return { baySaved: true };
  }
};
