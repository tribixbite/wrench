import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Club Management bay switches. DB is an in-memory stand-in for the
 * app_settings row; BAYS is a fixed 5-bay roster.
 */

const store = vi.hoisted(() => ({ row: null as null | { key: string; value: string; updatedBy: string; updatedAt: Date } }));

vi.mock('$lib/server/square', () => ({
  BAYS: [1, 2, 3, 4, 5].map((id) => ({ id, type: id === 5 ? 'flat' : 'hoist', label: `Bay ${id}`, teamMemberId: `TM${id}` }))
}));

vi.mock('$lib/server/db', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => (store.row ? [store.row] : []) }) }) }),
    insert: () => ({
      values: (v: { key: string; value: string; updatedBy: string; updatedAt: Date }) => ({
        onConflictDoUpdate: async () => {
          store.row = { ...v };
        }
      })
    })
  }
}));

const { getBayAvailability, setBookingOpen, setBayEnabled, isBayBookable, pausedMessage } = await import(
  '$lib/server/bay-availability'
);

beforeEach(() => {
  store.row = null;
});

describe('bay availability switches', () => {
  it('defaults to open with every bay in rotation', async () => {
    const s = await getBayAvailability();
    expect(s).toMatchObject({ bookingOpen: true, disabledBays: [], note: null });
    expect(isBayBookable(s, 3)).toBe(true);
  });

  it('takes a bay out of rotation and back', async () => {
    await setBayEnabled(3, false, 'admin@x');
    let s = await getBayAvailability();
    expect(s.disabledBays).toEqual([3]);
    expect(isBayBookable(s, 3)).toBe(false);
    expect(isBayBookable(s, 2)).toBe(true);
    await setBayEnabled(3, true, 'admin@x');
    s = await getBayAvailability();
    expect(s.disabledBays).toEqual([]);
  });

  it('pausing blocks every bay and keeps the per-bay list', async () => {
    await setBayEnabled(4, false, 'admin@x');
    await setBookingOpen(false, '  Opens Jan 5  ', 'admin@x');
    const s = await getBayAvailability();
    expect(s.bookingOpen).toBe(false);
    expect(s.disabledBays).toEqual([4]);
    expect(s.note).toBe('Opens Jan 5');
    expect([1, 2, 3, 4, 5].some((id) => isBayBookable(s, id))).toBe(false);
    expect(pausedMessage(s)).toContain('Opens Jan 5');
  });

  it('resuming clears the member message', async () => {
    await setBookingOpen(false, 'Back soon', 'admin@x');
    await setBookingOpen(true, 'ignored', 'admin@x');
    const s = await getBayAvailability();
    expect(s.bookingOpen).toBe(true);
    expect(s.note).toBeNull();
  });

  it('ignores unknown bay numbers in a stored row and rejects them on save', async () => {
    store.row = { key: 'bay_availability', value: JSON.stringify({ bookingOpen: true, disabledBays: [2, 99, 'x', 2] }), updatedBy: 'a', updatedAt: new Date() };
    expect((await getBayAvailability()).disabledBays).toEqual([2]);
    await expect(setBayEnabled(99, false, 'admin@x')).rejects.toThrow();
  });

  it('a malformed row keeps booking open rather than shutting it', async () => {
    store.row = { key: 'bay_availability', value: '{not json', updatedBy: 'a', updatedAt: new Date() };
    const s = await getBayAvailability();
    expect(s.bookingOpen).toBe(true);
    expect(s.disabledBays).toEqual([]);
  });
});
