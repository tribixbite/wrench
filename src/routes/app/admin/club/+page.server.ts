import type { Actions, PageServerLoad } from './$types';
import { error, fail } from '@sveltejs/kit';
import { getSignupGate, setSignupGate } from '$lib/server/signup-gate';

/**
 * Club Management — admin switches that change how the site behaves, saved
 * in the database so they take effect immediately (no redeploy).
 *
 * Page loads are admin-guarded by ../+layout.server.ts; form actions are not
 * covered by layout loads, so each action re-checks the role.
 */
export const load: PageServerLoad = async () => {
  return { signupGate: await getSignupGate() };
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
  }
};
