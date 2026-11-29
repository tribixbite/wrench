/**
 * Admin bay schedule — every booking across all bays for one week
 * (Sunday–Saturday, shop time), with per-bay hour totals. Read-only view of
 * Square Bookings (Square stays the source of truth).
 */
import { square, LOCATION_ID, BAYS, type BayType } from './square';

/** Shop time zone — bookings are grouped and labelled in Grand Rapids time. */
export const SHOP_TZ = 'America/Detroit';

const INACTIVE_STATUSES = new Set(['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER', 'NO_SHOW', 'DECLINED']);

export interface ScheduleBooking {
  id: string;
  /** YYYY-MM-DD in shop time */
  dateKey: string;
  startAt: string;
  /** Minutes after local midnight (shop time) — for placing timeline bars */
  startMin: number;
  /** e.g. "9:00 AM" in shop time */
  startLabel: string;
  endLabel: string;
  minutes: number;
  bayId: number | null;
  bayLabel: string;
  bayType: BayType | 'other';
  customerName: string;
  status: string;
}

export interface BayTotal {
  bayId: number | null;
  label: string;
  type: BayType | 'other';
  minutes: number;
  bookings: number;
}

export interface WeekDay {
  /** YYYY-MM-DD */
  key: string;
  /** "Sun" */
  weekday: string;
  /** "Nov 23" */
  label: string;
  /** Open/close as minutes after midnight (from Square business hours); null = closed */
  openMin: number | null;
  closeMin: number | null;
}

export interface WeekSchedule {
  /** YYYY-MM-DD of the Sunday that starts this week */
  startKey: string;
  prevKey: string;
  nextKey: string;
  /** "Nov 22 – 28, 2026" */
  weekLabel: string;
  days: WeekDay[];
  /** YYYY-MM-DD of "today" in shop time (for highlighting) */
  todayKey: string;
  bookings: ScheduleBooking[];
  /** Every bay in the roster (even with 0 hours), plus "Other" if needed */
  bayTotals: BayTotal[];
  /** 'square' = business hours came from the Square location; 'default' = fallback */
  hoursSource: 'square' | 'default';
}

/* ── Business hours (Square Locations API, cached) ───────────────────────── */

type DayHours = { openMin: number; closeMin: number } | null;
const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
/** Used only if Square has no hours set or the lookup fails. */
const FALLBACK_HOURS: DayHours = { openMin: 10 * 60, closeMin: 20 * 60 };
const HOURS_TTL_MS = 10 * 60_000;
let hoursCache: { at: number; byWeekday: DayHours[]; source: 'square' | 'default' } | null = null;

const toMin = (t: string | null | undefined) => {
  const [h, m] = String(t ?? '').split(':').map(Number);
  return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : NaN;
};

/** Open/close per weekday (index 0 = Sunday) from the Square location's business hours. */
async function getBusinessHours(): Promise<{ byWeekday: DayHours[]; source: 'square' | 'default' }> {
  if (hoursCache && Date.now() - hoursCache.at < HOURS_TTL_MS) return hoursCache;
  let result: { byWeekday: DayHours[]; source: 'square' | 'default' } = {
    byWeekday: DAY_CODES.map(() => FALLBACK_HOURS),
    source: 'default'
  };
  try {
    const { location } = await square.locations.get({ locationId: LOCATION_ID });
    const periods = location?.businessHours?.periods ?? [];
    if (periods.length > 0) {
      const byWeekday: DayHours[] = DAY_CODES.map((code) => {
        const todays = periods.filter((p) => p.dayOfWeek === code);
        if (todays.length === 0) return null; // closed that day
        const open = Math.min(...todays.map((p) => toMin(p.startLocalTime)));
        let close = Math.max(...todays.map((p) => toMin(p.endLocalTime)));
        if (close <= open) close = 24 * 60; // e.g. open until midnight ("00:00")
        return Number.isFinite(open) && Number.isFinite(close) ? { openMin: open, closeMin: close } : FALLBACK_HOURS;
      });
      result = { byWeekday, source: 'square' };
    }
  } catch (err) {
    console.error('[admin-schedule] business hours lookup failed:', err instanceof Error ? err.message : err);
  }
  hoursCache = { at: Date.now(), ...result };
  return result;
}

/* ── date helpers (no date library in this project) ──────────────────────── */

function tzOffsetMs(at: Date, tz: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value])
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - at.getTime();
}

/** UTC instant of local midnight on a YYYY-MM-DD key in shop time (handles DST). */
function localMidnightUtc(key: string, tz = SHOP_TZ): Date {
  const [y, m, d] = key.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - tzOffsetMs(new Date(guess), tz);
  return new Date(guess - tzOffsetMs(new Date(first), tz));
}

const dateKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: SHOP_TZ, hour: 'numeric', minute: '2-digit' });

export function shopDateKey(d: Date): string {
  return dateKeyFmt.format(d); // en-CA → YYYY-MM-DD
}

/** Calendar arithmetic on YYYY-MM-DD keys (pure dates, no time zone). */
function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function weekdayOf(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Validate a YYYY-MM-DD param; invalid/missing → today (shop time). */
export function parseDateParam(param: string | null, now = new Date()): string {
  if (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) {
    const [y, m, d] = param.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (y >= 2024 && y <= 2100 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) return param;
  }
  return shopDateKey(now);
}

/** The Sunday starting the week that contains `key`. */
export function weekStartOf(key: string): string {
  return addDays(key, -weekdayOf(key));
}

export { addDays };

function fmtDay(key: string, opts: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

function weekLabel(startKey: string): string {
  const endKey = addDays(startKey, 6);
  const [sy, sm] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  const start = fmtDay(startKey, { month: 'short', day: 'numeric' });
  if (sy !== ey) return `${start}, ${sy} – ${fmtDay(endKey, { month: 'short', day: 'numeric' })}, ${ey}`;
  if (sm !== em) return `${start} – ${fmtDay(endKey, { month: 'short', day: 'numeric' })}, ${ey}`;
  return `${start} – ${ed}, ${ey}`;
}

/* ── main ────────────────────────────────────────────────────────────────── */

export async function getWeekSchedule(startKey: string): Promise<WeekSchedule> {
  const hours = await getBusinessHours();
  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(startKey, i);
    const h = hours.byWeekday[weekdayOf(key)];
    return {
      key,
      weekday: fmtDay(key, { weekday: 'short' }),
      label: fmtDay(key, { month: 'short', day: 'numeric' }),
      openMin: h?.openMin ?? null,
      closeMin: h?.closeMin ?? null
    };
  });

  const page = await square.bookings.list({
    locationId: LOCATION_ID,
    startAtMin: localMidnightUtc(startKey).toISOString(),
    startAtMax: localMidnightUtc(addDays(startKey, 7)).toISOString(),
    limit: 100
  });
  const raw = [];
  for await (const b of page) raw.push(b);

  const live = raw.filter((b) => b.id && b.startAt && !INACTIVE_STATUSES.has(b.status ?? ''));

  // Member names — bulk lookup, 100 per call.
  const customerIds = [...new Set(live.map((b) => b.customerId).filter(Boolean) as string[])];
  const names = new Map<string, string>();
  for (let i = 0; i < customerIds.length; i += 100) {
    try {
      const { responses } = await square.customers.bulkRetrieveCustomers({
        customerIds: customerIds.slice(i, i + 100)
      });
      for (const [id, r] of Object.entries(responses ?? {})) {
        const c = r.customer;
        const name = [c?.givenName, c?.familyName].filter(Boolean).join(' ') || c?.emailAddress || '';
        if (name) names.set(id, name);
      }
    } catch (err) {
      console.error('[admin-schedule] customer lookup failed:', err instanceof Error ? err.message : err);
    }
  }

  const bayByTeamMember = new Map(BAYS.map((b) => [b.teamMemberId, b]));

  const bookings: ScheduleBooking[] = live
    .map((b) => {
      const seg = b.appointmentSegments?.[0];
      const minutes = (b.appointmentSegments ?? []).reduce((n, s) => n + Number(s.durationMinutes ?? 0), 0);
      const bay = seg?.teamMemberId ? bayByTeamMember.get(seg.teamMemberId) : undefined;
      const startDate = new Date(b.startAt as string);
      const endDate = new Date(startDate.getTime() + minutes * 60_000);
      return {
        id: b.id as string,
        dateKey: shopDateKey(startDate),
        startAt: b.startAt as string,
        startMin: Math.round((startDate.getTime() - localMidnightUtc(shopDateKey(startDate)).getTime()) / 60_000),
        startLabel: timeFmt.format(startDate),
        endLabel: timeFmt.format(endDate),
        minutes,
        bayId: bay?.id ?? null,
        bayLabel: bay?.label ?? 'Other / unassigned',
        bayType: bay?.type ?? ('other' as const),
        customerName: (b.customerId && names.get(b.customerId)) || 'Walk-in / unknown',
        status: b.status ?? ''
      };
    })
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  // Totals — every bay listed (even with 0 hours) so empty hoists stand out.
  const totals = new Map<string, BayTotal>(
    BAYS.map((b) => [String(b.id), { bayId: b.id, label: b.label, type: b.type, minutes: 0, bookings: 0 }])
  );
  for (const b of bookings) {
    const key = b.bayId === null ? 'other' : String(b.bayId);
    if (!totals.has(key)) totals.set(key, { bayId: null, label: b.bayLabel, type: 'other', minutes: 0, bookings: 0 });
    const t = totals.get(key)!;
    t.minutes += b.minutes;
    t.bookings += 1;
  }

  return {
    startKey,
    prevKey: addDays(startKey, -7),
    nextKey: addDays(startKey, 7),
    weekLabel: weekLabel(startKey),
    days,
    todayKey: shopDateKey(new Date()),
    bookings,
    bayTotals: [...totals.values()],
    hoursSource: hours.source
  };
}
