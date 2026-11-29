import type { PageServerLoad } from './$types';
import { addDays, getWeekSchedule, parseDateParam, weekStartOf } from '$lib/server/admin-schedule';

// Admin role guard: ../+layout.server.ts
//
// ?view=week|day  (default week)
// ?date=YYYY-MM-DD (default today) — the day shown in day view; week view
//                  shows the Sunday–Saturday week containing it.
export const load: PageServerLoad = async ({ url }) => {
  const view = url.searchParams.get('view') === 'day' ? 'day' : 'week';
  const date = parseDateParam(url.searchParams.get('date'));
  const startKey = weekStartOf(date);

  const step = view === 'day' ? 1 : 7;
  const nav = { prev: addDays(date, -step), next: addDays(date, step) };

  try {
    const schedule = await getWeekSchedule(startKey);
    return { schedule, view, date, nav, error: null };
  } catch (err) {
    console.error('[admin/schedule] Square bookings error:', err);
    return {
      schedule: null,
      view,
      date,
      nav,
      error: "Couldn't load bookings from Square. Try refreshing in a minute."
    };
  }
};
