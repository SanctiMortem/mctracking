/**
 * Gabo's iPad, 2026-12-12: a game against the computer froze. The watchdog: when the table waits on the
 * computer and nothing changes for AI_WATCHDOG_MS (here: the table refuses every move the computer picks),
 * the state is logged and the plain choice is forced, with a line in the game log.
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

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("the table refuses the computer's own moves: after the watchdog's wait the plain choice goes through, logged", () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const { result } = renderHook(() => {
    const solo = useGoldfish(deck('mine'), 'You', undefined, { deck: deck('theirs'), name: 'Computer' });
    // Only the watchdog's dispatches are let through (its log line says so).
    useAiOpponent({ state: solo.state, dispatch: (e, line) => (line && /was stuck/.test(line) ? solo.dispatch(e, line) : false) }, catalog, 1);
    return { solo, ...useRulesEngine(solo, catalog) };
  });
  act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  act(() => { jest.advanceTimersByTime(AI_WATCHDOG_MS - 100); });
  expect(result.current.solo.state.players[1].kept).toBe(false); // frozen, as on the iPad
  act(() => { jest.advanceTimersByTime(200); });
  expect(result.current.solo.state.players[1].kept).toBe(true);
  expect(result.current.solo.log.some((l) => /Computer was stuck/.test(l.text))).toBe(true);
  expect(aiStalls().at(-1)).toMatch(/waiting on 1 .*computer 1 · last ai: .*keeps.*the table refused it/);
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

it('a game the computer plays normally never trips the watchdog', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const before = aiStalls().length;
  const { result } = renderHook(() => {
    const solo = useGoldfish(deck('mine'), 'You', undefined, { deck: deck('theirs'), name: 'Computer' });
    useAiOpponent(solo, catalog, 1);
    return { solo, ...useRulesEngine(solo, catalog) };
  });
  act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  for (let i = 0; i < 40; i++) act(() => { jest.advanceTimersByTime(1000); });
  expect(result.current.solo.log.some((l) => /was stuck/.test(l.text))).toBe(false);
  expect(aiStalls().length).toBe(before);
  warn.mockRestore();
});
