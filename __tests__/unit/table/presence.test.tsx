/**
 * Who is away (review of 2026-12-22):
 *  - presence per connection: two phones on one seat, one going to the background, leaves the seat present; it is
 *    away only once every phone on it is in the background or closed, from when the last one left (server clock);
 *  - the away countdown is the server's: the server stamps when the seat left and sends its clock; the phone moves
 *    the stamp to its own clock and only displays it (a phone whose clock is minutes off shows the same wait).
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { act, render, screen } from '@testing-library/react-native';

import { AwaySeatBar, awaySinceOnPhone } from '@/components/table/AwaySeatBar';
import { awayOnPhoneClock } from '@/hooks/useSharedTable';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { awayAfter, awayInfo, presentSeatsOf } from '../../../table-server/src/presence';
import { LiveTable } from '../rules/liveTable';

jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: async () => null }) }));

describe('presence per connection (table server)', () => {
  it('two phones on seat 1: one in the background, the seat is still here; both in the background (or closed): away', () => {
    const phone = { authed: true, seat: 1, fg: true };
    const ipad = { authed: true, seat: 1, fg: true };
    expect(presentSeatsOf([phone, ipad]).has(1)).toBe(true);
    expect(presentSeatsOf([{ ...phone, fg: false }, ipad]).has(1)).toBe(true);
    expect(presentSeatsOf([{ ...phone, fg: false }, { ...ipad, fg: false }]).has(1)).toBe(false);
    expect(presentSeatsOf([{ ...phone, fg: false }]).has(1)).toBe(false);
    // A replaced socket (signed out by the server) doesn't count.
    expect(presentSeatsOf([{ authed: false, seat: null }, { ...ipad, fg: false }]).has(1)).toBe(false);
  });

  it('away since: kept from when the seat first left, cleared when a phone is back', () => {
    expect(awayAfter(undefined, true, 1000)).toBeUndefined();
    expect(awayAfter(undefined, false, 1000)).toBe(1000);
    // The second phone closing later doesn't move the time on.
    expect(awayAfter(1000, false, 5000)).toBe(1000);
    expect(awayAfter(1000, true, 5000)).toBeUndefined();
  });

  it('what every phone is told: seats, stamps, the server clock and the wait', () => {
    expect(awayInfo({ 2: 900, 1: 500 }, 1000, 60000)).toEqual({ away: [1, 2], awaySince: { 1: 500, 2: 900 }, now: 1000, waitMs: 60000 });
  });
});

describe("the away countdown runs on the server's clock", () => {
  it('the stamp is moved to the phone clock by the difference of the two clocks', () => {
    // Server clock 1,000,000 as it sent; the phone reads 1,300,000 at that moment (5 min ahead).
    expect(awayOnPhoneClock({ awaySince: { 1: 950_000 }, now: 1_000_000 }, 1_300_000)).toEqual({ 1: 1_250_000 });
    expect(awayOnPhoneClock({ away: [1] } as never, 1)).toEqual({});
  });

  it('a seat with no phone and no stamp counts as away for long (as the server counts it); no stamps at all: old server', () => {
    expect(awaySinceOnPhone({ mySeat: 0, connected: [0], awayAt: {} }, 1)).toBe(0);
    expect(awaySinceOnPhone({ mySeat: 0, connected: [0, 1], awayAt: { 1: 42 } }, 1)).toBe(42);
    expect(awaySinceOnPhone({ mySeat: 0, connected: [0] }, 1)).toBeNull();
  });

  const waitingOnAna = () => {
    const g = new LiveTable({ Forest: ['Basic Land — Forest', ''], Zap: ['Instant', 'Zap deals 2 damage to any target.'] }, [['Zap'], []]);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    return g;
  };
  afterEach(() => jest.useRealTimers());

  it('Ana left 50 s ago by the server: the host reads 10 s left at once (not 60), whatever its own clock says', () => {
    jest.useFakeTimers();
    const g = waitingOnAna();
    const rules = { snap: g.snap, act: jest.fn() } as unknown as RulesControls;
    // The phone's clock: now; the server said Ana left 50 s before its clock (which is 2 min behind the phone's).
    const phoneNow = Date.now();
    const awayAt = awayOnPhoneClock({ awaySince: { 1: 1_000_000 - 50_000 }, now: 1_000_000 }, phoneNow);
    render(<AwaySeatBar state={g.t} rules={rules} seats={{ mySeat: 0, connected: [0, 1], away: [1], awayAt, awayWaitMs: 60_000 }} />);
    expect(screen.getByText(/In 10 s you can move the game on for them/)).toBeTruthy();
    act(() => { jest.advanceTimersByTime(11_000); });
    expect(screen.getByLabelText('Pass for Ana')).toBeTruthy();
  });

  it("the server's wait, not the phone's constant", () => {
    jest.useFakeTimers();
    const g = waitingOnAna();
    const rules = { snap: g.snap, act: jest.fn() } as unknown as RulesControls;
    render(<AwaySeatBar state={g.t} rules={rules} seats={{ mySeat: 0, connected: [0, 1], away: [1], awayAt: { 1: Date.now() }, awayWaitMs: 1500 }} />);
    expect(screen.getByText(/In 2 s you can move the game on for them/)).toBeTruthy();
  });
});
