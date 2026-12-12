/**
 * G15 / R-T1 / R-PUSH3: when the table server deletes what it stored.
 */
import { IDLE_MS, nextTokenExpiry, pruneTokens, PUSH_TOKEN_MAX_MS, storageStep } from '../../../table-server/src/retention';

const DAY = 24 * 60 * 60 * 1000;
const t0 = Date.UTC(2026, 11, 1);

describe('storageStep', () => {
  it('keeps a live table while it is played, and checks again at lastActivity + 14 days', () => {
    expect(storageStep({ status: 'live', lastActivity: t0, now: t0 + 13 * DAY, synced: true })).toEqual({
      do: 'keep',
      nextCheck: t0 + IDLE_MS,
    });
  });

  it('a table resumed before the 14 days is kept (new lastActivity)', () => {
    const resumed = t0 + 13 * DAY;
    expect(storageStep({ status: 'live', lastActivity: resumed, now: t0 + 15 * DAY, synced: true }).do).toBe('keep');
  });

  it('abandons a live table after 14 idle days', () => {
    expect(storageStep({ status: 'live', lastActivity: t0, now: t0 + IDLE_MS, synced: true })).toEqual({ do: 'abandon' });
  });

  it('deletes an ended or abandoned table only once everything is in Neon', () => {
    expect(storageStep({ status: 'ended', lastActivity: t0, now: t0, synced: true })).toEqual({ do: 'delete' });
    expect(storageStep({ status: 'abandoned', lastActivity: t0, now: t0, synced: true })).toEqual({ do: 'delete' });
    expect(storageStep({ status: 'ended', lastActivity: t0, now: t0, synced: false })).toEqual({ do: 'retry' });
  });
});

describe('push tokens (30 days after last use)', () => {
  const reg = (usedAt?: number) => ({ token: 'ExponentPushToken[x]', locale: 'en' as const, enabled: true, usedAt });

  it('drops a token unused for 30 days, keeps a recently used one', () => {
    const regs = { 0: reg(t0), 1: reg(t0), 2: reg(t0 + 20 * DAY) };
    const sent = { 1: { at: t0 + 10 * DAY, turn: 3, epoch: 1 } };
    const now = t0 + PUSH_TOKEN_MAX_MS;
    const out = pruneTokens(regs, sent, now);
    expect(out.changed).toBe(true);
    expect(Object.keys(out.regs).sort()).toEqual(['1', '2']);
  });

  it('a registration stored before usedAt existed is kept and counted from now', () => {
    expect(pruneTokens({ 0: reg(undefined) }, {}, t0 + 100 * DAY).changed).toBe(false);
  });

  it('the next expiry wakes the alarm', () => {
    expect(nextTokenExpiry({ 0: reg(t0), 1: reg(t0 + DAY) }, {})).toBe(t0 + PUSH_TOKEN_MAX_MS);
    expect(nextTokenExpiry({}, {})).toBeNull();
  });
});
