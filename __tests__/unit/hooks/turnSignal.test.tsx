/** "Your turn" (Gabo, 2026-12-26): when each of the two cues fires, and when it must not. */
import type { ShowNews } from '@/components/table/BoardShow';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { Breath, lampLight, LIGHT_H, TurnSignal } from '@/components/table/TurnSignal';
import type { Back } from '@/components/table/useAwayRecap';
import { LATE_MS, SAY_MS, SETTLE_MS, STAYS_MS, useTurnSignal } from '@/components/table/useTurnSignal';
import type { TableState } from '@/game';

/** Seat `active`'s turn `turn`; the engine waits for `priority` (null: no rules engine). */
const at = (turn: number, active: number, { priority = null, out = [], phase = 'playing', players = 3 }: { priority?: number | null; out?: number[]; phase?: string; players?: number } = {}) => ({
  phase, turn, activeSeat: active, players: Array.from({ length: players }, (_, seat) => ({ seat, name: `P${seat}`, lost: out.includes(seat) ? 'life' : null })),
  rules: priority === null ? undefined : { v: 1, stack: { items: [], priority } },
}) as unknown as TableState;

type P = { s: TableState; catching?: boolean; back?: Back | null; showing?: boolean; busy?: boolean };
const start = (first: P) => {
  // (The live show, kept beside the table: BoardShow.tsx.)
  const heard = new Set<() => void>(), show = { now: null as unknown as ShowNews['now'], subscribe: (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; } };
  const set = (on = false) => { const now = (on ? {} : null) as ShowNews['now']; if (!!now !== !!show.now) { show.now = now; heard.forEach((f) => f()); } };
  set(first.showing);
  const h = renderHook(({ s, showing: _on, busy = false, ...o }: P) => useTurnSignal(s, { ...o, show, busy }), { initialProps: first });
  return { now: () => h.result.current, go: (p: P) => act(() => { set(p.showing); h.rerender(p); }) };
};
const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const left = (s: TableState): Back => ({ left: { state: s, at: 0, cards: new Map(), boards: new Map() }, awayMs: 60_000 });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('your turn begins', () => {
  it('is said once a turn: not again for a new state, an undo into the turn before and back, or a redraw', () => {
    const h = start({ s: at(4, 2) });
    h.go({ s: at(5, 0) });
    wait(SETTLE_MS);
    expect(h.now().say).toBe(5);
    act(() => h.now().said());
    h.go({ s: at(5, 0) }); wait(1000);
    expect(h.now().say).toBeNull();
    h.go({ s: at(4, 2) }); h.go({ s: at(5, 0) }); wait(1000);
    expect(h.now().say).toBeNull();
    h.go({ s: at(6, 1) }); h.go({ s: at(8, 0) }); wait(SETTLE_MS);
    expect(h.now().say).toBe(8);
    h.go({ s: at(9, 1) });
    expect(h.now().say).toBeNull();
  });

  it('is said for the first turn of the game, with the engine or without; not on a phone that opens the table in your turn', () => {
    const h = start({ s: at(1, 0, { phase: 'mulligan' }) });
    h.go({ s: at(1, 0) }); wait(SETTLE_MS);
    expect(h.now().say).toBe(1);
    const open = start({ s: at(5, 0, { priority: 0 }) });
    wait(1000);
    expect(open.now().say).toBeNull();
  });

  it('not for a player who is out, a game alone, someone else\'s turn, or a game that is over', () => {
    for (const s of [at(5, 0, { out: [0] }), at(5, 0, { players: 1 }), at(5, 1), at(5, 0, { out: [1, 2] })]) {
      const h = start({ s: at(4, s.players.length > 1 ? 2 : 0, { players: s.players.length }) });
      h.go({ s }); wait(1000);
      expect(h.now().say).toBeNull();
    }
  });

  it('waits for the live show; gives way to a question, and too late it is not said', () => {
    const h = start({ s: at(4, 2) });
    h.go({ s: at(5, 0), showing: true }); wait(LATE_MS + 1000);
    expect(h.now().say).toBeNull();
    h.go({ s: at(5, 0) }); wait(SETTLE_MS);
    expect(h.now().say).toBe(5);
    // A question opens over it before it could be read: again after it…
    wait(200); h.go({ s: at(5, 0), busy: true });
    expect(h.now().say).toBeNull();
    wait(1000); h.go({ s: at(5, 0) }); wait(SETTLE_MS);
    expect(h.now().say).toBe(5);
    // …but not once it was read.
    wait(1000); h.go({ s: at(5, 0), busy: true }); h.go({ s: at(5, 0) }); wait(1000);
    expect(h.now().say).toBeNull();
    h.go({ s: at(8, 0), busy: true }); wait(LATE_MS); h.go({ s: at(8, 0) }); wait(1000);
    expect(h.now().say).toBeNull();
  });

  it('back at the table: said if your turn began while you were away, after the recap; a dropped line says nothing', () => {
    const h = start({ s: at(3, 1) });
    h.go({ s: at(3, 1), catching: true });
    h.go({ s: at(5, 0), catching: true }); wait(1000);
    expect(h.now().say).toBeNull();
    const back = left(at(3, 1));
    h.go({ s: at(5, 0), back, showing: true }); wait(1000);
    h.go({ s: at(5, 0), back }); wait(SETTLE_MS);
    expect(h.now().say).toBe(5);
    act(() => h.now().said());
    // The line drops and comes back in the same turn.
    h.go({ s: at(5, 0), back, catching: true });
    h.go({ s: at(5, 0), back: left(at(5, 0)) }); wait(1000);
    expect(h.now().say).toBeNull();
    // The app was closed: this phone only has what it saved.
    const again = start({ s: at(5, 0), catching: true });
    again.go({ s: at(5, 0), back: left(at(3, 1)) }); wait(SETTLE_MS);
    expect(again.now().say).toBe(5);
    const same = start({ s: at(5, 0), catching: true });
    same.go({ s: at(5, 0), back: left(at(5, 0)) }); wait(1000);
    expect(same.now().say).toBeNull();
  });
});

describe('the game waits for you in someone else\'s turn', () => {
  it('one beat each time it begins and stays; never "your turn", nothing in your own turn, or as priority only passes by', () => {
    const h = start({ s: at(4, 2, { priority: 2 }) });
    h.go({ s: at(4, 2, { priority: 0 }) }); wait(STAYS_MS - 50);
    h.go({ s: at(4, 2, { priority: 1 }) }); wait(1000);
    expect(h.now().beat).toBe(0);
    h.go({ s: at(4, 2, { priority: 0 }) }); wait(STAYS_MS);
    h.go({ s: at(4, 2, { priority: 0 }) }); wait(1000);
    expect(h.now()).toMatchObject({ beat: 1, say: null });
    h.go({ s: at(5, 0, { priority: 0 }) }); wait(1000);
    expect(h.now().beat).toBe(1);
  });

  it('not over a question that opens by itself, nor for a player who is out', () => {
    const h = start({ s: at(4, 2, { priority: 2 }) });
    h.go({ s: at(4, 2, { priority: 0 }), busy: true }); wait(1000);
    h.go({ s: at(4, 2, { priority: 1 }) });
    h.go({ s: at(4, 2, { priority: 0, out: [0] }) }); wait(1000);
    expect(h.now().beat).toBe(0);
  });
});

describe('on the board', () => {
  const box = { x: 0, y: 300, width: 360, height: 250 };
  const flat = (st: unknown) => Object.assign({}, ...([st].flat(4).filter(Boolean) as object[]));
  it('light falls from the top of your side and stays; no words, no frame; touches go through', async () => {
    const said = jest.fn();
    const v = render(<TurnSignal box={box} say={5} due onSaid={said} />);
    const light = () => screen.getByTestId('turn-mine');
    expect(flat(light().props.style)).toMatchObject({ left: 0, top: 300, width: 360, height: LIGHT_H });
    expect(light().props.pointerEvents).toBe('none');
    expect(screen.queryByText('Your turn')).toBeNull();
    wait(SAY_MS + 100);
    expect(said).toHaveBeenCalledTimes(1);
    v.unmount();
    // A phone that opens the table in your turn: the light is there, nothing plays.
    const open = render(<TurnSignal box={box} say={null} onSaid={said} />);
    expect(flat(light().props.style).opacity).toBe(1);
    const v2 = open;
    // A low board: the light is no taller than your side.
    v2.rerender(<TurnSignal box={{ ...box, height: 90 }} say={null} onSaid={said} />);
    expect(flat(light().props.style).height).toBe(90);
  });

  it('reduced motion: nothing moves, it is simply there', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const said = jest.fn();
    render(<TurnSignal box={box} say={null} onSaid={said} />);
    await act(async () => {});
    const timing = jest.spyOn(require('react-native').Animated, 'timing');
    screen.rerender(<TurnSignal box={box} say={5} onSaid={said} />);
    wait(SAY_MS);
    expect(said).toHaveBeenCalledTimes(1);
    expect(timing).not.toHaveBeenCalled();
  });

  it('the game waits for you: a violet breath behind your life total, only while it waits; the light is a pale gold, not the gold itself', () => {
    const v = render(<Breath n={0} on={false} />);
    expect(screen.queryByTestId('waiting-breath')).toBeNull();
    v.rerender(<Breath n={1} on />);
    expect(screen.getByTestId('waiting-breath').props.pointerEvents).toBe('none');
    v.rerender(<Breath n={1} on={false} />);
    expect(screen.queryByTestId('waiting-breath')).toBeNull();
    expect(lampLight('#e9c400', '#e8ecf4')).toBe('rgb(232,218,134)');
  });
});
