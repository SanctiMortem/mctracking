/**
 * The phone path of a game against the computer: useGoldfish with a computer seat, useAiOpponent
 * and useRulesEngine together, as GoldfishTable runs them. The computer keeps its hand, the engine
 * starts with the table's auto-pass, the computer's moves play out one at a time after a pause and
 * show in the log, the log never names its hidden cards, and undo makes it wait longer.
 */
import { act, renderHook } from '@testing-library/react-native';

import type { CardDef, TableDeck } from '@/game';
import { opponentOf, useGoldfish } from '@/hooks/useGoldfish';
import { AI_AFTER_UNDO_MS, AI_SHOWN_MS, useAiOpponent } from '@/hooks/useAiOpponent';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { defaultAnswer } from '@/rules/engine/sandbox';

const card = (name: string, typeLine: string, oracleText: string, manaCost: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue: manaCost ? manaCost.match(/\{[^}]+\}/g)!.length : 0 });
const FOREST = card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');
const BEAR = card('Grove Bear', 'Creature — Bear', '', '{1}{G}', ['2', '2']);
const SECRET = card('Secret Plan', 'Sorcery', 'Draw two cards.', '{2}{G}');
const mine: TableDeck = { deckId: 'mine', name: 'Mine', commanders: [], library: [{ def: FOREST, quantity: 20 }, { def: BEAR, quantity: 20 }] };
const theirs: TableDeck = { deckId: 'theirs', name: 'Theirs', commanders: [], library: [{ def: FOREST, quantity: 20 }, { def: SECRET, quantity: 20 }] };
const catalog = buildCatalog([{ seat: 0, defs: [FOREST, BEAR] }, { seat: 1, defs: [FOREST, SECRET] }], {});

/** No lands: the computer always takes a mulligan (up to twice). */
const landless: TableDeck = { deckId: 'landless', name: 'Landless', commanders: [], library: [{ def: SECRET, quantity: 40 }] };

function setup(opp: TableDeck = theirs) {
  return renderHook(() => {
    const solo = useGoldfish(mine, 'You', undefined, { deck: opp, name: 'Computer' });
    useAiOpponent(solo, catalog, 1);
    return { solo, ...useRulesEngine(solo, catalog) };
  });
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('a game against the computer on the phone', () => {
  it('two seats; the computer keeps after a pause and the game starts with the table auto-pass', () => {
    const { result } = setup();
    expect(result.current.solo.state.players.map((p) => p.name)).toEqual(['You', 'Computer']);
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    expect(result.current.solo.state.phase).toBe('mulligan'); // waiting on the computer
    // Nothing happens before the pause.
    act(() => { jest.advanceTimersByTime(AI_SHOWN_MS - 50); });
    expect(result.current.solo.state.players[1].kept).toBe(false);
    for (let i = 0; i < 4 && result.current.solo.state.phase === 'mulligan'; i++) act(() => { jest.advanceTimersByTime(AI_SHOWN_MS); });
    expect(result.current.solo.state.phase).toBe('playing');
    expect(result.current.rules?.snap.flow).toBe('auto');
    expect(result.current.solo.log.some((l) => /^Computer (keeps|takes a mulligan)/.test(l.text))).toBe(true);
  });

  it('the computer plays its turn one move at a time, in the log, without naming its hidden cards', () => {
    const { result } = setup();
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    // Let the computer play for a while: on its turn it plays lands and passes; on mine it waits for me.
    for (let i = 0; i < 300; i++) {
      const s = result.current.solo.state;
      const snap = result.current.rules?.snap;
      // My turn (or my priority): pass along so the game goes on.
      if (snap && !snap.pending && snap.stack.priority === 0) act(() => { result.current.rules!.act({ kind: 'pass', seat: 0 }); });
      else if (snap && !snap.pending && snap.stack.priority === null && s.activeSeat === 0) act(() => { result.current.rules!.act({ kind: 'advance', seat: 0, until: 'next_turn' }); });
      else if (snap?.pending?.seat === 0) act(() => { result.current.rules!.act({ kind: 'answer', seat: 0, answer: defaultAnswer(snap.private['0']!.question!) }); });
      act(() => { jest.advanceTimersByTime(AI_SHOWN_MS); });
      if (s.turn >= 4) break;
    }
    const st = result.current.solo.state;
    expect(st.turn).toBeGreaterThanOrEqual(3);
    expect(st.players[1].zones.battlefield.length).toBeGreaterThan(0);
    const lines = result.current.solo.log.map((l) => l.text);
    expect(lines.some((l) => /^Computer plays Forest/.test(l))).toBe(true);
    // The computer's draws and hand stay unnamed: "Secret Plan" appears only once it is cast (public).
    const cast = lines.findIndex((l) => /^Computer casts Secret Plan/.test(l));
    const named = lines.findIndex((l) => l.includes('Secret Plan'));
    expect(named === -1 || named === cast).toBe(true);
  });

  it('after an undo the computer waits longer before moving again', () => {
    const { result } = setup(landless);
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    act(() => { jest.advanceTimersByTime(AI_SHOWN_MS + 10); });
    expect(result.current.solo.state.players[1].mulligans).toBe(1);
    // Undo goes back to where you had something to decide (your own keep), not to the computer about to do it again.
    act(() => { result.current.solo.undo(); });
    expect(result.current.solo.state.players.map((p) => [p.kept, p.mulligans])).toEqual([[false, 0], [false, 0]]);
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    act(() => { jest.advanceTimersByTime(AI_SHOWN_MS + 10); });
    expect(result.current.solo.state.players[1].mulligans).toBe(0); // still waiting
    act(() => { jest.advanceTimersByTime(AI_AFTER_UNDO_MS); });
    expect(result.current.solo.state.players[1].mulligans).toBe(1);
  });

  it('a saved game against the computer rebuilds the computer\'s deck from the table', () => {
    const { result } = setup();
    const opp = opponentOf(result.current.solo.state)!;
    expect(opp.name).toBe('Computer');
    expect(opp.deck.library.map((l) => [l.def.name, l.quantity]).sort()).toEqual([['Forest', 20], ['Secret Plan', 20]]);
  });
});
