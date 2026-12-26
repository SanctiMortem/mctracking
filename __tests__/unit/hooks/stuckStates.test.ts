/**
 * The owner, 2026-12-25: "the table stops taking taps". States of the phone's own hooks where it waited on something
 * that could never come: a sheet of a card that is gone, of the game before, a clock that moved back, a computer whose
 * every move is refused, an engine that is off. After each one there is a way on.
 */
import { act, renderHook } from '@testing-library/react-native';

import { sheetHolds } from '@/components/table/sheetSettle';
import { useSeatView } from '@/components/table/seatView';
import type { CardDef, TableDeck } from '@/game';
import { AI_WATCHDOG_MS, useAiOpponent } from '@/hooks/useAiOpponent';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import * as driver from '@/rules/ai/driver';
import { waitingOn } from '@/rules/ai/driver';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf } from '@/rules/engine/live';
import { wayForward } from '@/rules/engine/wayForward';
import { defaultAnswer } from '@/rules/engine/sandbox';

const card = (name: string, typeLine: string, oracleText: string, manaCost: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue: manaCost ? manaCost.match(/\{[^}]+\}/g)!.length : 0 });
const FOREST = card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');
const BEAR = card('Grove Bear', 'Creature — Bear', '', '{1}{G}', ['2', '2']);
const deck = (id: string): TableDeck => ({ deckId: id, name: id, commanders: [], library: [{ def: FOREST, quantity: 20 }, { def: BEAR, quantity: 20 }] });
const catalog = buildCatalog([{ seat: 0, defs: [FOREST, BEAR] }, { seat: 1, defs: [FOREST, BEAR] }], {});

/** The computer's moves the table refuses while this is on. */
const table = { refuses: false };
const setup = () => renderHook(() => {
  const solo = useGoldfish(deck('mine'), 'You', undefined, { deck: deck('theirs'), name: 'Computer' });
  useAiOpponent({ ...solo, dispatch: (e, line) => (table.refuses ? false : solo.dispatch(e, line)) }, catalog, 1);
  const engine = useRulesEngine(solo, catalog);
  return { solo, ...engine, shown: useSeatView(engine.game, engine.rules, true) };
});
type Hook = ReturnType<typeof setup>['result'];
const tick = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
function begin(r: Hook) {
  act(() => { r.current.game.dispatch({ type: 'keep', seat: 0 }); });
  for (let i = 0; i < 30 && r.current.solo.state.phase !== 'playing'; i++) tick(1000);
  expect(r.current.rules).not.toBeNull();
}
/** Plays on, both sides plainly, until `done`. */
function playUntil(r: Hook, done: () => boolean, steps = 300): boolean {
  for (let i = 0; i < steps && !done(); i++) {
    const s = snapshotOf(r.current.solo.state);
    if (s?.pending?.seat === 0) act(() => { r.current.rules!.act({ kind: 'answer', seat: 0, answer: defaultAnswer(s.private['0'].question!) }); });
    else if (waitingOn(r.current.solo.state) === 0) act(() => { r.current.rules!.act(s!.stack.priority === 0 ? { kind: 'pass', seat: 0 } : { kind: 'advance', seat: 0, until: 'next_turn' }); });
    else tick(3100);
  }
  return done();
}
const myMain = (r: Hook) => () => { const s = r.current.solo.state; const p = snapshotOf(s); return s.activeSeat === 0 && s.step === 'main1' && !p?.pending && p?.stack.priority === 0 && !p.stack.items.length; };
/** One of my cards of this name put onto the battlefield (or into my hand) by hand. */
function get(r: Hook, name: string, to: 'battlefield' | 'hand'): string {
  const s = r.current.solo.state;
  const iid = [...s.players[0].zones.hand, ...s.players[0].zones.library].find((i) => s.cards[i].defId === name)!;
  act(() => { r.current.game.dispatch({ type: 'move', seat: 0, iids: [iid], to }); });
  return iid;
}

let warn: jest.SpyInstance;
beforeEach(() => { jest.useFakeTimers(); table.refuses = false; warn = jest.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { warn.mockRestore(); jest.restoreAllMocks(); jest.useRealTimers(); });

it("the phone's clock moves back after a sheet closed: the question comes at once, not an hour later", () => {
  const { result } = setup();
  begin(result);
  act(() => { result.current.rules!.openManaSheet(true); });
  act(() => { result.current.rules!.openManaSheet(null); });
  expect(result.current.rules!.promptBlocked).toBe(true); // iOS: the sheet is still going away
  jest.setSystemTime(Date.now() - 3_600_000);
  tick(1000);
  expect(result.current.rules!.promptBlocked).toBe(false);
  expect(sheetHolds(1_000_000 - 3_600_000, false, 1_000_000, 1_000_000)).toBe(false);
});

it.each(['pickTap', 'pickAbility'] as const)('%s open on a permanent that goes into the library: the sheet, which has nothing to draw, is let go', (open) => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, myMain(result))).toBe(true);
  const bear = get(result, BEAR.id, 'battlefield');
  act(() => { result.current.rules![open](bear); });
  expect(result.current.rules!.promptBlocked).toBe(true);
  act(() => { result.current.solo.dispatch({ type: 'move', seat: 0, iids: [bear], to: 'library' }); });
  expect(result.current.shown.game.state.cards[bear]).toBeUndefined(); // not in what the board is given
  tick(1000);
  expect(result.current.rules!.promptBlocked).toBe(false);
  expect([result.current.rules!.tapPicker, result.current.rules!.abilityPicker]).toEqual([null, null]);
});

it('sheets of the game before are gone in a new game, and once the engine is switched off', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, myMain(result))).toBe(true);
  const bear = get(result, BEAR.id, 'hand');
  act(() => { result.current.rules!.castOrActivate({ kind: 'cast', iid: bear }); });
  expect(result.current.rules!.payAsk).not.toBeNull();
  act(() => { result.current.rules!.askCount({ iid: bear, max: 2, what: 'sacrifice' }); result.current.rules!.showPeek({ iid: bear }); result.current.rules!.openManaSheet(bear); });
  act(() => { result.current.game.restart!(); });
  begin(result);
  const r = result.current.rules!;
  expect([r.payAsk, r.countAsk, r.peek, r.manaSheet]).toEqual([null, null, null, null]);
  tick(1000);
  expect(result.current.rules!.promptBlocked).toBe(false);
});

it('the table refuses the computer for a long time, then not any more: it plays on', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => waitingOn(result.current.solo.state) === 1)).toBe(true);
  table.refuses = true;
  for (let i = 0; i < 60; i++) tick(AI_WATCHDOG_MS / 2);
  table.refuses = false;
  const seq = result.current.solo.state.seq;
  for (let i = 0; i < 8; i++) tick(AI_WATCHDOG_MS / 2);
  expect(result.current.solo.state.seq).toBeGreaterThan(seq);
  expect(playUntil(result, () => result.current.solo.state.turn >= 4)).toBe(true);
});

it('the engine switched off can be switched on again, and the computer plays on', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => result.current.solo.state.turn >= 2)).toBe(true);
  act(() => { result.current.rules!.act({ kind: 'stop' }); });
  tick(1000);
  expect(result.current.rules).toBeNull();
  expect(result.current.game.engineOn).toBeDefined();
  const turn = result.current.solo.state.turn;
  act(() => { result.current.game.engineOn!(); });
  expect(result.current.rules).not.toBeNull();
  expect(result.current.game.engineOn).toBeUndefined();
  expect(playUntil(result, () => result.current.solo.state.turn >= turn + 2)).toBe(true);
});

it('the engine takes no move at all from the computer: it stops, says so, and "Turn on" goes past that step', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => { const s = result.current.solo.state; return s.activeSeat === 1 && waitingOn(s) === 1 && !snapshotOf(s)!.pending && !snapshotOf(s)!.stack.items.length; })).toBe(true);
  const turn = result.current.solo.state.turn;
  const none = [jest.spyOn(driver, 'aiStep').mockReturnValue(null), jest.spyOn(driver, 'aiFallback').mockReturnValue(null)];
  for (let i = 0; i < 30 && !result.current.rules!.stuck; i++) tick(AI_WATCHDOG_MS / 2);
  expect(result.current.rules!.stuck).toMatch(/Computer's move/);
  none.forEach((m) => m.mockRestore());
  act(() => { result.current.rules!.resume(); });
  const s = result.current.solo.state;
  expect([s.turn, s.activeSeat, snapshotOf(s)!.stack.priority]).toEqual([turn + 1, 0, 0]);
  expect(playUntil(result, () => result.current.solo.state.turn >= turn + 3)).toBe(true);
});

it('seeded games through undo, New game, the app closed and opened again, the engine off and on, sheets left open: there is always a way on', () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  let turns = 0;
  const did: Record<string, number> = {};
  for (let seed = 1; seed <= 6; seed++) {
    let x = seed * 7919;
    const r = () => { x = (x * 1103515245 + 12345) % 2 ** 31; return x / 2 ** 31; };
    jest.spyOn(Math, 'random').mockImplementation(r);
    const open = (saved?: { state: unknown; log: unknown }) => renderHook(() => {
      const solo = useGoldfish(deck('mine'), 'You', saved ? { deckId: 'walk', saved: saved as never } : undefined, { deck: deck('theirs'), name: 'Computer' });
      useAiOpponent(solo, catalog, 1);
      return { solo, ...useRulesEngine(solo, catalog) };
    });
    let h = open();
    const now = () => h.result.current;
    const trail: string[] = [];
    const op = (name: string, f: () => void) => { did[name] = (did[name] ?? 0) + 1; trail.push(name); act(f); };
    for (let i = 0; i < 120; i++) {
      const dead = (why: string): never => { throw new Error(`seed ${seed}, step ${i}: ${why}. turn ${now().solo.state.turn} ${now().solo.state.step} waiting on ${waitingOn(now().solo.state)}\n${trail.slice(-8).join(', ')}`); };
      const way = wayForward(now().solo.state, catalog.behaviourOf);
      if (!way) return dead('nobody can act');
      if (way.by === 'over') { op('new game', () => now().game.restart!()); continue; }
      const d = r();
      if (d < 0.08 && now().solo.canUndo) op('undo', () => now().solo.undo());
      else if (d < 0.1) op('new game', () => now().game.restart!());
      else if (d < 0.13) { const { state, log } = now().solo; h.unmount(); h = open({ state, log }); trail.push('reopened'); did.reopened = (did.reopened ?? 0) + 1; }
      else if (d < 0.15 && now().rules) op('engine off', () => { now().rules!.act({ kind: 'stop' }); });
      else if (d < 0.2 && now().rules) { const all = Object.keys(now().solo.state.cards); const iid = all[Math.floor(r() * all.length)]; op('picker', () => (r() < 0.5 ? now().rules!.pickTap(iid) : now().rules!.pickAbility(iid))); }
      if (now().game.engineOn) op('engine on', () => now().game.engineOn!());
      // The player closes what is drawn, and plays on; the computer's timers run.
      const s = now().solo.state, seq = s.seq;
      act(() => { now().rules?.pickTap(null); now().rules?.pickAbility(null); });
      const snap = snapshotOf(s);
      if (s.phase === 'mulligan' && !s.players[0].kept) op('keep', () => { now().game.dispatch({ type: 'keep', seat: 0 }); });
      else if (snap?.pending?.seat === 0) op('answer', () => { now().rules!.act({ kind: 'answer', seat: 0, answer: defaultAnswer(snap.private['0'].question!) }); });
      else if (snap && waitingOn(s) === 0) op('pass', () => { now().rules!.act(snap.stack.priority === 0 ? { kind: 'pass', seat: 0 } : { kind: 'advance', seat: 0, until: 'next_turn' }); });
      for (let k = 0; k < 4 && now().solo.state.seq === seq; k++) tick(AI_WATCHDOG_MS / 2);
      if (now().solo.state.seq === seq) dead('nothing moved');
      if (now().rules?.promptBlocked) { tick(1000); if (now().rules?.promptBlocked) dead('questions held back'); }
    }
    turns += now().solo.state.turn;
    h.unmount();
  }
  expect(turns).toBeGreaterThan(10);
  for (const k of ['undo', 'new game', 'reopened', 'engine off', 'picker']) expect(did[k]).toBeGreaterThan(0);
}, 120_000);
