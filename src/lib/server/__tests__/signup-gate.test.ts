import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * canRegister — who may create an account. DB, env and the Square
 * membership lookup are mocked.
 */

const state = vi.hoisted(() => ({
  env: { AUTH_ALLOWLIST: '', AUTH_ADMIN_EMAILS: '' } as Record<string, string>,
  settingRow: null as null | { value: string; updatedBy: string | null; updatedAt: Date | null },
  hasMembership: vi.fn()
}));

vi.mock('$env/dynamic/private', () => ({ env: state.env }));
vi.mock('$lib/server/membership-link', () => ({ emailHasActiveMembership: state.hasMembership }));
vi.mock('$lib/server/db', () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => (state.settingRow ? [state.settingRow] : []) }) })
    })
  }
}));

const { canRegister, getSignupGate } = await import('$lib/server/signup-gate');

const setSwitch = (open: boolean, until: number | null = null) => {
  state.settingRow = { value: JSON.stringify({ open, until }), updatedBy: 'boss@example.com', updatedAt: new Date() };
};

beforeEach(() => {
  state.env.AUTH_ALLOWLIST = '';
  state.env.AUTH_ADMIN_EMAILS = 'boss@example.com';
  state.settingRow = null;
  state.hasMembership.mockReset().mockResolvedValue(false);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('canRegister', () => {
  it('switch open → anyone may register (no Square lookup)', async () => {
    setSwitch(true);
    expect(await canRegister('stranger@example.com')).toBe(true);
    expect(state.hasMembership).not.toHaveBeenCalled();
  });

  it('switch closed, no membership → blocked', async () => {
    setSwitch(false);
    expect(await canRegister('stranger@example.com')).toBe(false);
    expect(state.hasMembership).toHaveBeenCalledWith('stranger@example.com');
  });

  it('switch closed, but bought a membership in person → allowed', async () => {
    setSwitch(false);
    state.hasMembership.mockResolvedValue(true);
    expect(await canRegister('member@example.com')).toBe(true);
  });

  it('switch closed and Square errors → blocked (fails closed)', async () => {
    setSwitch(false);
    state.hasMembership.mockRejectedValue(new Error('down'));
    expect(await canRegister('member@example.com')).toBe(false);
  });

  it('admins and access-list emails may always register', async () => {
    setSwitch(false);
    state.env.AUTH_ALLOWLIST = 'vip@example.com';
    expect(await canRegister('boss@example.com')).toBe(true);
    expect(await canRegister('VIP@example.com')).toBe(true);
    expect(state.hasMembership).not.toHaveBeenCalled();
  });

  it('auto-close time in the past → treated as closed', async () => {
    setSwitch(true, Date.now() - 1000);
    expect((await getSignupGate()).open).toBe(false);
    expect(await canRegister('stranger@example.com')).toBe(false);
  });

  it('never toggled: open with no access list, closed with one', async () => {
    expect((await getSignupGate()).open).toBe(true);
    state.env.AUTH_ALLOWLIST = 'vip@example.com';
    expect((await getSignupGate()).open).toBe(false);
  });
});
