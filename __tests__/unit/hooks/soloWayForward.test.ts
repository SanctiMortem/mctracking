/**
 * Gabo, 2026-12-24: "the match sometimes gets stuck" against the computer. Whatever happened (New game, undo past
 * the start, the engine giving up on a step in either turn, leaving and coming back, a bug in the computer), the
 * game must offer a way on: the computer moves, or the player has a control the engine takes.
 */
import { act, renderHook } from '@testing-library/react-native';

import type { CardDef, TableDeck } from '@/game';
import { AI_WATCHDOG_MS, useAiOpponent } from '@/hooks/useAiOpponent';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { waitingOn } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { buildCatalog, type TableCatalog } from '@/rules/engine/catalog';
import { snapshotOf } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';

const card = (name: string, typeLine: string, oracleText: string, manaCost: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue: manaCost ? manaCost.match(/\{[^}]+\}/g)!.length : 0 });
const FOREST = card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');
const BEAR = card('Grove Bear', 'Creature — Bear', '', '{1}{G}', ['2', '2']);
const LOOP = card('Endless Loop', 'Sorcery', 'Draw a card.', '{G}');
const LOOP_ETB = card('Loop Beast', 'Creature — Beast', 'When this creature enters, draw a card.', '{G}', ['1', '1']);
const deck = (id: string, spell = BEAR): TableDeck => ({ deckId: id, name: id, commanders: [], library: [{ def: FOREST, quantity: 20 }, { def: spell, quantity: 20 }] });

/** The catalog with the two loop cards repeating a billion times: the engine gives up on each. */
function catalogOf(): TableCatalog {
  const base = buildCatalog([{ seat: 0, defs: [FOREST, BEAR, LOOP, LOOP_ETB] }, { seat: 1, defs: [FOREST, BEAR, LOOP, LOOP_ETB] }], {});
  const loops = new Map([LOOP, LOOP_ETB].map((d) => {
    const b = base.behaviourOf(d.id)!;
    const abilities = b.faces[0].abilities.map((a) => ('effects' in a ? { ...a, effects: [{ kind: 'repeat', times: 1_000_000_000, effects: a.effects }] as Effect[] } : a));
    return [d.id, { ...b, faces: [{ ...b.faces[0], abilities }] } as CardBehaviour];
  }));
  return { ...base, behaviourOf: (id: string) => loops.get(id) ?? base.behaviourOf(id) };
}
const catalog = catalogOf();

type Game = { solo: ReturnType<typeof useGoldfish> } & ReturnType<typeof useRulesEngine>;
type Hook = { current: Game };
const setup = (mine = deck('mine'), theirs = deck('theirs')) => renderHook(() => {
  const solo = useGoldfish(mine, 'You', undefined, { deck: theirs, name: 'Computer' });
  useAiOpponent(solo, catalog, 1);
  return { solo, ...useRulesEngine(solo, catalog) };
});
const tick = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
function begin(r: Hook) {
  act(() => { r.current.game.dispatch({ type: 'keep', seat: 0 }); });
  for (let i = 0; i < 20 && r.current.solo.state.phase !== 'playing'; i++) tick(1000);
  expect(r.current.solo.state.phase).toBe('playing');
}
/** The player passes along and answers plainly, the computer's timers run, until `done`; false when nothing moved. */
function playUntil(r: Hook, done: () => boolean, steps = 200): boolean {
  for (let i = 0; i < steps; i++) {
    if (done()) return true;
    const seq = r.current.solo.state.seq;
    const s = snapshotOf(r.current.solo.state);
    if (s?.stuck) act(() => { r.current.rules!.resume(); });
    else if (s?.pending?.seat === 0) act(() => { r.current.rules!.act({ kind: 'answer', seat: 0, answer: defaultAnswer(s.private['0'].question!) }); });
    else if (s && !s.stuck && !s.pending && s.stack.priority === 0) act(() => { r.current.rules!.act({ kind: 'pass', seat: 0 }); });
    else if (s && !s.stuck && !s.pending && s.stack.priority === null && r.current.solo.state.activeSeat === 0) act(() => { r.current.rules!.act({ kind: 'advance', seat: 0, until: 'next_turn' }); });
    else tick(3100);
    if (r.current.solo.state.seq === seq) tick(AI_WATCHDOG_MS);
    if (r.current.solo.state.seq === seq) return done();
  }
  return done();
}

let warn: jest.SpyInstance;
beforeEach(() => { jest.useFakeTimers(); warn = jest.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { warn.mockRestore(); jest.restoreAllMocks(); jest.useRealTimers(); });

it('New game: the engine runs in the second game too, and the computer plays it', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => result.current.solo.state.turn >= 3)).toBe(true);
  act(() => { result.current.game.restart!(); });
  begin(result);
  expect(result.current.rules).not.toBeNull();
  expect(playUntil(result, () => result.current.solo.state.turn >= 4)).toBe(true);
});

it('undo to before the engine started: it starts again', () => {
  const { result } = setup();
  begin(result);
  for (let i = 0; i < 30 && result.current.solo.state.rules; i++) act(() => { result.current.solo.undo(); result.current.solo.undo(); });
  begin2(result);
  expect(result.current.rules).not.toBeNull();
  expect(playUntil(result, () => result.current.solo.state.turn >= 3)).toBe(true);
});
function begin2(r: Hook) {
  if (!r.current.solo.state.players[0].kept) act(() => { r.current.game.dispatch({ type: 'keep', seat: 0 }); });
  for (let i = 0; i < 20 && !r.current.rules; i++) tick(3100);
}

it('the engine switched off in the middle of a game stays off', () => {
  const { result } = setup();
  begin(result);
  act(() => { result.current.rules!.act({ kind: 'stop' }); });
  tick(1000);
  expect(result.current.rules).toBeNull();
});

it('a card of the computer the engine gives up on: the game goes on, Try again at most twice', () => {
  const { result } = setup(deck('mine'), deck('theirs', LOOP));
  begin(result);
  expect(playUntil(result, () => result.current.solo.state.turn >= 6)).toBe(true);
}, 60_000);

it('your own spell the engine gives up on: Try again a second time leaves it to you by hand, and the game goes on', () => {
  const { result } = setup(deck('mine', LOOP));
  begin(result);
  const mine = () => { const s = result.current.solo.state; const p = snapshotOf(s); return s.activeSeat === 0 && s.step === 'main1' && p?.stack.priority === 0 && !p.stack.items.length; };
  expect(playUntil(result, mine)).toBe(true);
  const s = result.current.solo.state;
  const loop = [...s.players[0].zones.hand, ...s.players[0].zones.library].find((i) => s.cards[i].defId === LOOP.id)!;
  act(() => { result.current.solo.dispatch({ type: 'move', seat: 0, iids: [loop], to: 'hand' }); });
  act(() => { result.current.rules!.act({ kind: 'cast', seat: 0, iid: loop, pay: { self: true } }); });
  expect(result.current.rules!.snap.stack.items).toHaveLength(1);
  for (let i = 0; i < 4 && result.current.rules!.snap.stack.items.length; i++) {
    if (result.current.rules!.stuck) act(() => { result.current.rules!.resume(); });
    else if (waitingOn(result.current.solo.state) === 0) act(() => { result.current.rules!.act({ kind: 'pass', seat: 0 }); });
    else tick(3100);
  }
  if (result.current.rules!.stuck) act(() => { result.current.rules!.resume(); });
  expect(result.current.rules!.snap.stack.items).toHaveLength(0);
  expect(result.current.rules!.stuck).toBeNull();
  expect(result.current.rules!.recent.join(' ')).toMatch(/Endless Loop.*by hand/);
  expect(playUntil(result, () => result.current.solo.state.turn >= s.turn + 2)).toBe(true);
}, 60_000);

it('the engine stuck, Next turn by hand, Try again: priority is with the player whose turn it is now', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => result.current.solo.state.activeSeat === 1 && !!snapshotOf(result.current.solo.state) && !snapshotOf(result.current.solo.state)!.pending)).toBe(true);
  const st = result.current.solo.state;
  act(() => { result.current.solo.dispatch({ type: 'rules', seat: 1, state: { ...st.rules!, overlay: { ...snapshotOf(st)!.overlay, combat: { attackers: [], blocks: [] } }, stuck: { what: 'a test', action: 'pass' } } as never }); });
  act(() => { result.current.game.dispatch({ type: 'next_turn', seat: 0 }); });
  act(() => { result.current.rules!.resume(); });
  const snap = snapshotOf(result.current.solo.state)!;
  expect(result.current.solo.state.activeSeat).toBe(0);
  expect([snap.stack.activeSeat, snap.stack.priority]).toEqual([0, 0]);
  expect(snap.overlay.combat ?? null).toBeNull(); // 511.3
  expect(playUntil(result, () => result.current.solo.state.turn >= st.turn + 3)).toBe(true);
});

it('undo while the computer is about to move: it waits, then moves', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => result.current.solo.state.turn >= 2 && waitingOn(result.current.solo.state) === 1)).toBe(true);
  tick(100);
  act(() => { result.current.solo.undo(); });
  expect(playUntil(result, () => result.current.solo.state.turn >= 5)).toBe(true);
});

it('the app in the background: the timers stand still for an hour, then the computer moves on', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => waitingOn(result.current.solo.state) === 1)).toBe(true);
  jest.setSystemTime(Date.now() + 3_600_000);
  expect(playUntil(result, () => result.current.solo.state.turn >= 4)).toBe(true);
});

it('the computer\'s decision throws every time: the plain choice is taken, the turns go by', () => {
  jest.spyOn(AiPlayer.prototype, 'decide').mockImplementation(() => { throw new Error('boom'); });
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => result.current.solo.state.turn >= 5)).toBe(true);
});

it('a picker left open on a card that is gone never holds a question back', () => {
  const { result } = setup();
  begin(result);
  act(() => { result.current.rules!.pickTap('no-such-card'); });
  tick(1000);
  expect(result.current.rules!.promptBlocked).toBe(false);
  act(() => { result.current.rules!.pickTap(null); result.current.rules!.pickAbility('no-such-card'); });
  tick(1000);
  expect(result.current.rules!.promptBlocked).toBe(false);
});

it('an answer that means it can\'t be done drops the question, and says why', () => {
  const { result } = setup();
  begin(result);
  const mine = () => { const s = result.current.solo.state; const p = snapshotOf(s); return s.activeSeat === 0 && s.step === 'main1' && p?.stack.priority === 0 && !p.stack.items.length; };
  expect(playUntil(result, mine)).toBe(true);
  const s = result.current.solo.state;
  const bear = [...s.players[0].zones.hand, ...s.players[0].zones.library].find((i) => s.cards[i].defId === BEAR.id)!;
  act(() => { result.current.solo.dispatch({ type: 'move', seat: 0, iids: [bear], to: 'graveyard' }); });
  act(() => { result.current.rules!.act({ kind: 'cast', seat: 0, iid: bear, pay: { self: true } }); });
  expect(result.current.rules!.snap.pending?.text).toMatch(/lets you cast/);
  act(() => { result.current.rules!.act({ kind: 'answer', seat: 0, answer: false }); });
  expect(result.current.rules!.snap.pending).toBeUndefined();
  expect(result.current.rules!.error).toMatch(/601\.3/);
});

it('stuck twice on a step of the computer\'s turn with nothing on the stack: your turn begins', () => {
  const { result } = setup();
  begin(result);
  expect(playUntil(result, () => { const s = result.current.solo.state; return s.activeSeat === 1 && !snapshotOf(s)?.pending && !snapshotOf(s)?.stack.items.length; })).toBe(true);
  const st = result.current.solo.state;
  act(() => { result.current.solo.dispatch({ type: 'rules', seat: 1, state: { ...st.rules!, stuck: { what: 'a test', action: 'pass', on: `step:${st.turn}:${st.step}`, again: true } } as never }); });
  act(() => { result.current.rules!.resume(); });
  const s = result.current.solo.state;
  expect([s.turn, s.activeSeat, snapshotOf(s)!.stack.priority]).toEqual([st.turn + 1, 0, 0]);
  expect(result.current.rules!.recent.join(' ')).toMatch(/turn begins/);
  expect(playUntil(result, () => result.current.solo.state.turn >= st.turn + 3)).toBe(true);
});

it.each([['Hold every priority', 'all', 'holdAll'], ['Hold when I could answer', 'could', 'holdCould']] as const)('%s never lapses against the computer: passing goes on through its turns and yours, without the watchdog', (_name, mode, field) => {
  const { result } = setup();
  begin(result);
  tick(100);
  act(() => { result.current.rules!.act({ kind: 'hold', seat: 0, mode }); });
  expect(playUntil(result, () => result.current.solo.state.turn >= 7, 600)).toBe(true);
  expect(snapshotOf(result.current.solo.state)![field]).toEqual([0]);
  expect(result.current.solo.log.some((l) => /was stuck/.test(l.text))).toBe(false);
});
