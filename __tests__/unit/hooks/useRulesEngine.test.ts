/**
 * Unit tests — hooks/useRulesEngine.ts on a solo goldfish game: the engine switches on after the
 * mulligan, card menus offer Cast / Activate, passing resolves, questions are answered, undo
 * steps back through engine steps, and with no catalog the game is untouched.
 */
import { act, renderHook } from '@testing-library/react-native';

import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';

const card = (name: string, typeLine: string, oracleText: string, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null });
const CARDS = [
  card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)'),
  card('Llanowar Elves', 'Creature — Elf Druid', '{T}: Add {G}.', ['1', '1']),
  card('Divination', 'Sorcery', 'Draw two cards.'),
  card('Mind Stone', 'Artifact', '{T}: Add {C}.\n{1}, {T}, Sacrifice this artifact: Draw a card.'),
];
const deck: TableDeck = { deckId: 'd', name: 'Test', commanders: [], library: CARDS.map((def) => ({ def, quantity: def.name === 'Forest' ? 20 : 8 })) };
const catalog = buildCatalog([{ seat: 0, defs: CARDS }], {});

function setup(withEngine = true) {
  return renderHook(() => {
    const solo = useGoldfish(deck, 'You');
    return { solo, ...useRulesEngine(solo, withEngine ? catalog : null) };
  });
}
const inHand = (r: ReturnType<typeof setup>['result'], name: string) =>
  r.current.game.state.players[0].zones.hand.find((i) => r.current.game.state.defs[r.current.game.state.cards[i].defId].name === name);

describe('useRulesEngine', () => {
  it('starts after keep; Cast and Resolve through the card menu and the bar; undo steps back', () => {
    const { result } = setup();
    expect(result.current.rules).toBeNull();
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    expect(result.current.rules).not.toBeNull();
    expect(result.current.game.state.step).toBe('main1');
    // Make sure there is a Divination to cast.
    const lib = result.current.game.state.players[0].zones.library;
    const div = lib.find((i) => result.current.game.state.cards[i].defId === 'Divination')!;
    act(() => { result.current.game.dispatch({ type: 'move', seat: 0, iids: [div], to: 'hand' }); });
    const cast = result.current.rules!.cardActions(div);
    expect(cast.map((a) => a.label)).toEqual(['Cast']);
    const hand = result.current.game.state.players[0].zones.hand.length;
    act(() => cast[0].onPress());
    expect(result.current.rules!.snap.stack.items).toHaveLength(1);
    act(() => { result.current.rules!.act({ kind: 'pass', seat: 0 }); });
    expect(result.current.game.state.players[0].zones.hand.length).toBe(hand + 1); // −Divination +2
    expect(result.current.game.state.players[0].zones.graveyard).toEqual([div]);
    act(() => result.current.game.undo());
    expect(result.current.rules!.snap.stack.items).toHaveLength(1);
    expect(result.current.game.state.players[0].zones.hand.length).toBe(hand);
  });

  it('activated abilities in the card menu; mana abilities skip the stack', () => {
    const { result } = setup();
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    const lib = result.current.game.state.players[0].zones.library;
    const stone = lib.find((i) => result.current.game.state.cards[i].defId === 'Mind Stone')!;
    act(() => { result.current.game.dispatch({ type: 'move', seat: 0, iids: [stone], to: 'battlefield' }); });
    const actions = result.current.rules!.cardActions(stone);
    expect(actions.map((a) => a.label)).toEqual(['Mana', 'Activate', 'Add a missed trigger or ability…']);
    expect(actions[1].hint).toMatch(/Sacrifice/);
    act(() => actions[1].onPress());
    // {1} to pay and nothing floating: the pay sheet asks (Mind Stone itself isn't a source for its own cost).
    const ask = result.current.rules!.payAsk!;
    expect(ask).toMatchObject({ kind: 'activate', cost: '{1}', suggested: null });
    act(() => result.current.rules!.pay(ask, { self: true }));
    expect(result.current.rules!.snap.stack.items).toHaveLength(1);
    expect(result.current.game.state.players[0].zones.graveyard).toContain(stone);
    const hand = result.current.game.state.players[0].zones.hand.length;
    act(() => { result.current.rules!.act({ kind: 'pass', seat: 0 }); });
    expect(result.current.game.state.players[0].zones.hand.length).toBe(hand + 1);
  });

  it('"Next turn" walks the steps: untap, draw, main 1 of turn 2', () => {
    const { result } = setup();
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    // Turn 1 drew a card (eight in hand): one is put away, or cleanup would ask for a discard (514.1).
    expect(result.current.game.state.players[0].zones.hand).toHaveLength(8);
    act(() => { result.current.game.dispatch({ type: 'move', seat: 0, iids: [result.current.game.state.players[0].zones.hand[0]], to: 'library', where: 'bottom' }); });
    const hand = result.current.game.state.players[0].zones.hand.length;
    act(() => { result.current.game.dispatch({ type: 'next_turn', seat: 0 }); });
    expect(result.current.game.state).toMatchObject({ turn: 2, step: 'main1' });
    expect(result.current.game.state.players[0].zones.hand.length).toBe(hand + 1);
  });

  it('without a catalog nothing changes', () => {
    const { result } = setup(false);
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    expect(result.current.rules).toBeNull();
    expect(result.current.game.state.rules).toBeUndefined();
    expect(result.current.game.state.step).toBeUndefined();
    act(() => { result.current.game.dispatch({ type: 'next_turn', seat: 0 }); });
    expect(result.current.game.state.step).toBeUndefined();
    expect(result.current.game).toBe(result.current.solo);
  });
});
