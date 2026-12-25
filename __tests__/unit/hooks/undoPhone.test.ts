/**
 * "Undo" against the computer did nothing, four presses in a row: it went back one move, to where the computer was
 * about to pass, and the computer passed again. One Undo now returns to the player's own last decision and stays.
 */
import { act, renderHook } from '@testing-library/react-native';

import type { CardDef, TableDeck } from '@/game';
import { useAiOpponent } from '@/hooks/useAiOpponent';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { waitingOn } from '@/rules/ai/driver';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';

const FOREST: CardDef = { id: 'Forest', name: 'Forest', typeLine: 'Basic Land — Forest', oracleText: '({T}: Add {G}.)', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost: '', manaValue: 0 };
const deck = (id: string): TableDeck => ({ deckId: id, name: id, commanders: [], library: [{ def: FOREST, quantity: 40 }] });
const catalog = buildCatalog([{ seat: 0, defs: [FOREST] }, { seat: 1, defs: [FOREST] }], {});
const tick = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => jest.useFakeTimers());
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

function started() {
  const h = renderHook(() => {
    const solo = useGoldfish(deck('mine'), 'You', undefined, { deck: deck('theirs'), name: 'Computer' });
    useAiOpponent(solo, catalog, 1);
    return { solo, ...useRulesEngine(solo, catalog) };
  });
  const r = h.result;
  act(() => { r.current.game.dispatch({ type: 'keep', seat: 0 }); });
  for (let i = 0; i < 30 && r.current.solo.state.phase !== 'playing'; i++) tick(1000);
  return r;
}
const where = (r: ReturnType<typeof started>) => { const s = r.current.solo.state; return `${s.turn}|${s.activeSeat}|${s.step}`; };

it.each([1, 2, 3, 4])('one Undo after the computer answered goes back to my own decision, and the game stays there (game %i)', (seed) => {
  // The shuffle and who goes first, the same on every run.
  let x = seed * 7919;
  jest.spyOn(Math, 'random').mockImplementation(() => { x = (x * 1103515245 + 12345) % 2 ** 31; return x / 2 ** 31; });
  const r = started();
  const seq = () => r.current.solo.state.seq;
  const mine = () => waitingOn(r.current.solo.state) === 0;
  /** What I do at a moment that is mine: answer (a discard at the end of the turn), pass, or go on. */
  const go = () => act(() => {
    const snap = r.current.rules!.snap;
    const q = snap.pending?.seat === 0 ? snap.private['0']?.question : undefined;
    r.current.rules!.act(q ? { kind: 'answer', seat: 0, answer: defaultAnswer(q) } : snap.stack.priority === 0 ? { kind: 'pass', seat: 0 } : { kind: 'advance', seat: 0 });
  });
  const wait = () => { for (let k = 0; k < 30 && !mine(); k++) tick(3100); };
  let tried = 0;
  for (let i = 0; i < 40 && tried < 3; i++) {
    wait();
    const at = [where(r), seq()];
    go();
    if (mine()) continue; // the computer had no part in this one
    wait();
    tried++;
    expect(r.current.solo.canUndo).toBe(true);
    act(() => { r.current.solo.undo(); });
    expect([where(r), seq()]).toEqual(at);
    tick(10000);
    expect([where(r), seq()]).toEqual(at);
    go();
  }
  expect(tried).toBeGreaterThan(0);
});

it('Undo is off when there is nothing of mine to go back to', () => {
  const r = started();
  for (let i = 0; i < 50 && r.current.solo.canUndo; i++) act(() => { r.current.solo.undo(); });
  expect(r.current.solo.canUndo).toBe(false);
  const seq = r.current.solo.state.seq;
  act(() => { r.current.solo.undo(); });
  expect(r.current.solo.state.seq).toBe(seq);
  expect(r.current.solo.state.players[0].kept).toBe(false);
});
