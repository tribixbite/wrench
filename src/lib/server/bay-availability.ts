import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { appSettings } from '$lib/server/schema';
import { BAYS } from '$lib/server/square';

/**
 * Bay availability switches (Club Management), stored in app_settings so an
 * admin can flip them with no redeploy:
 *
 *   bookingOpen  — master switch. Off = members can't book any bay (they can
 *                  still sign up, pay for a membership, and see/cancel
 *                  existing bookings). `note` is shown to members while off.
 *   disabledBays — individual bays taken out of rotation (maintenance etc.).
 *                  They're hidden from availability and can't be booked.
 *
 * Enforced server-side in /api/bookings/availability and /api/bookings/create
 * (before any charge), not just in the UI. Existing Square bookings are never
 * touched — staff handle those from the Bay Schedule / Square.
 */

const KEY = 'bay_availability';
export const NOTE_MAX = 200;

export interface BayAvailability {
  bookingOpen: boolean;
  disabledBays: number[];
  /** Optional message shown to members while booking is paused. */
  note: string | null;
  updatedBy: string | null;
  updatedAt: Date | null;
}

const DEFAULT: BayAvailability = { bookingOpen: true, disabledBays: [], note: null, updatedBy: null, updatedAt: null };

export async function getBayAvailability(): Promise<BayAvailability> {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, KEY)).limit(1);
  if (!row) return { ...DEFAULT };
  try {
    const v = JSON.parse(row.value);
    const valid = new Set(BAYS.map((b) => b.id));
    return {
      bookingOpen: v?.bookingOpen !== false,
      disabledBays: Array.isArray(v?.disabledBays)
        ? [...new Set<number>(v.disabledBays.filter((n: unknown) => typeof n === 'number' && valid.has(n)))].sort((a, b) => a - b)
        : [],
      note: typeof v?.note === 'string' && v.note.trim() ? v.note.trim().slice(0, NOTE_MAX) : null,
      updatedBy: row.updatedBy ?? null,
      updatedAt: row.updatedAt ?? null
    };
  } catch {
    // Malformed row — keep booking available rather than silently shutting it.
    return { ...DEFAULT, updatedBy: row.updatedBy ?? null, updatedAt: row.updatedAt ?? null };
  }
}

async function save(state: Pick<BayAvailability, 'bookingOpen' | 'disabledBays' | 'note'>, adminEmail: string) {
  const value = JSON.stringify(state);
  const now = new Date();
  await db
    .insert(appSettings)
    .values({ key: KEY, value, updatedBy: adminEmail, updatedAt: now })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: adminEmail, updatedAt: now } });
}

/** Pause or resume all bay booking. */
export async function setBookingOpen(open: boolean, note: string | null, adminEmail: string): Promise<void> {
  const cur = await getBayAvailability();
  const cleanNote = open ? null : note?.trim().slice(0, NOTE_MAX) || null;
  await save({ bookingOpen: open, disabledBays: cur.disabledBays, note: cleanNote }, adminEmail);
  console.info(`[bay-availability] booking ${open ? 'RESUMED' : 'PAUSED'} by ${adminEmail}`);
}

/** Put one bay back in rotation, or take it out. */
export async function setBayEnabled(bayId: number, enabled: boolean, adminEmail: string): Promise<void> {
  if (!BAYS.some((b) => b.id === bayId)) throw new Error(`Unknown bay ${bayId}`);
  const cur = await getBayAvailability();
  const set = new Set(cur.disabledBays);
  if (enabled) set.delete(bayId);
  else set.add(bayId);
  await save({ bookingOpen: cur.bookingOpen, disabledBays: [...set].sort((a, b) => a - b), note: cur.note }, adminEmail);
  console.info(`[bay-availability] bay ${bayId} ${enabled ? 'BACK IN' : 'OUT OF'} rotation by ${adminEmail}`);
}

/** Members' message when booking is paused. */
export function pausedMessage(state: BayAvailability): string {
  return state.note
    ? `Bay booking is paused: ${state.note}`
    : "Bay booking is paused right now. Check back soon — your membership is still active.";
}

/** May this bay be booked right now? */
export function isBayBookable(state: BayAvailability, bayId: number): boolean {
  return state.bookingOpen && !state.disabledBays.includes(bayId);
}
