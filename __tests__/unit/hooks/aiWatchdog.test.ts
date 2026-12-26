/**
 * Gabo's iPad, 2026-12-12: a game against the computer froze. The watchdog: when the table waits on the
 * computer and nothing changes for AI_WATCHDOG_MS (here: the table refuses every move the computer picks),
 * the state is logged and the plain choice is forced, with a line in the game log.
 *
 * Each game is dealt from a seed. Dealt at random, about one computer hand in six is one it sends back, and then the
 * plain choice at the first wait is the mulligan, not the keep: both are tested.
 */
import { act, renderHook } from '@testing-library/react-native';

import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { AI_WATCHDOG_MS, aiStalls, useAiOpponent } from '@/hooks/useAiOpponent';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { gameStateText } from '@/components/table/gameStateText';
import { waitsOnComputer } from '@/rules/ai/driver';

const card = (name: string, typeLine: string, oracleText: string, manaCost: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue: manaCost ? manaCost.match(/\{[^}]+\}/g)!.length : 0 });
const FOREST = card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');
const BEAR = card('Grove Bear', 'Creature — Bear', '', '{1}{G}', ['2', '2']);
const deck = (id: string): TableDeck => ({ deckId: id, name: id, commanders: [], library: [{ def: FOREST, quantity: 20 }, { def: BEAR, quantity: 20 }] });
const catalog = buildCatalog([{ seat: 0, defs: [FOREST, BEAR] }, { seat: 1, defs: [FOREST, BEAR] }], {});

/** The shuffles and who goes first, the same on every run. */
function deal(seed: number) {
  let x = seed * 7919;
  jest.spyOn(Math, 'random').mockImplementation(() => { x = (x * 1103515245 + 12345) % 2 ** 31; return x / 2 ** 31; });
}
const { crypto } = globalThis;
beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true }); // defaultRng: Math.random
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  Object.defineProperty(globalThis, 'crypto', { value: crypto, configurable: true, writable: true });
});
const KEEPS = 1, SENDS_BACK = 15;
/** The computer's turn at the table, only the watchdog's moves let through (its log line says so). */
const refused = () => renderHook(() => {
  const solo = useGoldfish(deck('mine'), 'You', undefined, { deck: deck('theirs'), name: 'Computer' });
  useAiOpponent({ state: solo.state, dispatch: (e, line) => (line && /was stuck/.test(line) ? solo.dispatch(e, line) : false) }, catalog, 1);
  return { solo, ...useRulesEngine(solo, catalog) };
});

it("the table refuses the computer's own moves: after the watchdog's wait the plain choice goes through, logged", () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  deal(KEEPS);
  const { result } = refused();
  act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  act(() => { jest.advanceTimersByTime(AI_WATCHDOG_MS - 100); });
  expect(result.current.solo.state.players[1].kept).toBe(false); // frozen, as on the iPad
  act(() => { jest.advanceTimersByTime(200); });
  expect(result.current.solo.state.players[1].kept).toBe(true);
  expect(result.current.solo.log.some((l) => /Computer was stuck/.test(l.text))).toBe(true);
  expect(aiStalls().at(-1)).toMatch(/waiting on 1 .*computer 1 · last ai: .*keep.*the table refused it/);
  expect(warn).toHaveBeenCalledWith('[ai-watchdog]', expect.stringContaining('turn'));

  // The game goes on under the watchdog alone: the computer's priority passes keep coming, every 10–30 s.
  // (Whoever won the roll: when the table waits on the computer, its moves keep coming.)
  if (waitsOnComputer(result.current.solo.state, 1)) {
    const seq = result.current.solo.state.seq;
    act(() => { jest.advanceTimersByTime(AI_WATCHDOG_MS * 3 + 100); });
    expect(result.current.solo.state.seq).toBeGreaterThan(seq);
  }

  // "Copy game state": the whole position, the reports and the log, as one JSON text.
  const text = JSON.parse(gameStateText(result.current.solo.state, result.current.solo.log, 1));
  expect(text.kind).toBe('sliver-table-state');
  expect(text.state.players).toHaveLength(2);
  expect(text.stalls.length).toBeGreaterThan(0);
  warn.mockRestore();
});

it('dealt a hand it sends back, with its own moves refused: the watchdog takes the mulligan, then keeps, and the game begins', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  deal(SENDS_BACK);
  const { result } = refused();
  const it1 = () => result.current.solo.state.players[1];
  act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  act(() => { jest.advanceTimersByTime(AI_WATCHDOG_MS + 100); });
  expect([it1().mulligans, it1().kept]).toEqual([1, false]);
  expect(aiStalls().at(-1)).toMatch(/last ai: .*mulligan.*the table refused it/);
  for (let i = 0; i < 6 && result.current.solo.state.phase !== 'playing'; i++) act(() => { jest.advanceTimersByTime(AI_WATCHDOG_MS * 3); });
  expect(result.current.solo.state.phase).toBe('playing');
  expect([it1().kept, it1().toBottom]).toEqual([true, 0]);
  warn.mockRestore();
});

it('games the computer plays normally never trip the watchdog, mulligans or not', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  let mulligans = 0;
  for (let seed = 1; seed <= 40; seed++) {
    deal(seed);
    const before = aiStalls().length;
    const { result, unmount } = renderHook(() => {
      const solo = useGoldfish(deck('mine'), 'You', undefined, { deck: deck('theirs'), name: 'Computer' });
      useAiOpponent(solo, catalog, 1);
      return { solo, ...useRulesEngine(solo, catalog) };
    });
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    for (let i = 0; i < 40; i++) act(() => { jest.advanceTimersByTime(1000); });
    mulligans += result.current.solo.state.players[1].mulligans;
    const stuck = result.current.solo.log.filter((l) => /was stuck/.test(l.text)).map((l) => l.text);
    expect({ seed, stuck, stalls: aiStalls().length - before, phase: result.current.solo.state.phase }).toEqual({ seed, stuck: [], stalls: 0, phase: 'playing' });
    unmount();
  }
  expect(mulligans).toBeGreaterThan(3);
  warn.mockRestore();
});
