/**
 * Judges council, area `casting`, on the phone path (useGoldfish + useRulesEngine + the pay sheet), made-up cards.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { PaySheet, targetWords } from '@/components/table/RulesPanel';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';

const def = (name: string, typeLine: string, manaCost: string, manaValue: number, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const AXE = def('Axe', 'Instant', '{1}', 1);
const RAIN = def('Rain', 'Sorcery', '{1}', 1);
const GUARD = def('Guard', 'Creature — Bird', '{1}', 1, ['1', '1']);
const BEAR = def('Bear', 'Creature — Bear', '{1}', 1, ['2', '2']);
const HELPER = def('Helper', 'Enchantment', '{1}', 1);
const WASTES = def('Wastes', 'Basic Land', '', 0);
const ALL = [AXE, RAIN, GUARD, BEAR, HELPER, WASTES];
const one = (name: string, abilities: unknown[]) => ({ [name]: { name, faces: [{ name, abilities }] } });
const RECORDS: CouncilRecords = {
  // Discard a card or pay {5}: draw a card.
  ...one('Axe', [{ kind: 'spell', additionalCosts: [{ kind: 'one_of', options: [[{ kind: 'discard', amount: 1 }], [{ kind: 'mana', mana: '{5}' }]] }], effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]),
  // 3 damage divided among any number of target creatures.
  ...one('Rain', [{ kind: 'spell', effects: [{ kind: 'damage', to: { quantifier: 'any_number_target', types: ['creature'] }, amount: 3, divided: true }] }]),
  // Spells that target this cost {2} more.
  ...one('Guard', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', targets: { quantifier: 'this' } }, delta: '+{2}', who: 'any' } }]),
  // Instant spells cost {1} less.
  ...one('Helper', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', types: ['instant'] }, delta: '-{1}', who: 'any' } }]),
  ...one('Wastes', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true }]),
} as never;

function table(field: string[], hand: string[], commanders: CardDef[] = []) {
  const catalog = buildCatalog([{ seat: 0, defs: ALL }], RECORDS);
  const deck: TableDeck = { deckId: 'd', name: 'X', commanders, library: ALL.filter((d) => !commanders.includes(d)).map((d) => ({ def: d, quantity: 8 })) };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  // Turn 1 draws a card (504.1): it goes back on top, so the hand is the opening seven.
  act(() => { const hand = g().state.players[0].zones.hand; g().dispatch({ type: 'move', seat: 0, iids: [hand[hand.length - 1]], to: 'library' }); });
  const taken = new Set<string>();
  const take = (name: string) => {
    const s = g().state;
    const i = [...s.players[0].zones.library, ...s.players[0].zones.hand].find((x) => s.defs[s.cards[x].defId].name === name && !taken.has(x))!;
    taken.add(i);
    return i;
  };
  const onField = field.map(take);
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: onField, to: 'battlefield' }); });
  act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
  const inHand = hand.map(take);
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: inHand, to: 'hand' }); });
  const q = () => r().snap.private['0']?.question as { kind: string; among?: string[] } | undefined;
  const resolve = (pick?: (among: string[]) => string[]) => { for (let i = 0; i < 12 && (r().snap.stack.items.length || r().snap.pending); i++) { const x = q(); act(() => { r().act(x ? { kind: 'answer', seat: 0, answer: x.kind === 'choose_objects' ? (pick ? pick(x.among!) : [x.among![0]]) : x.kind === 'may' ? true : 0 } : { kind: 'pass', seat: 0 }); }); } };
  return { g, r, onField, inHand, resolve, q };
}
const recent = (t: ReturnType<typeof table>) => [...(t.r().snap.recent ?? []), ...(t.r().snap.notes ?? [])].join('\n');

it('casting-02: the sheet asks which additional cost is paid; the mana option is in the total, less the reduction', () => {
  const t = table(['Helper', ...Array(5).fill('Wastes')], ['Axe']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  fireEvent.press(screen.getByLabelText('pay {5}'));
  screen.unmount();
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(5);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.q()).toBeUndefined();
  expect(t.r().snap.stack.items).toHaveLength(1);
  expect(recent(t)).not.toMatch(/no mana was paid|doesn't cover/);
});

it('casting-01, casting-06: the sheet counts what targeting a permanent adds; the division is asked at the cast and shown on the stack', () => {
  const t = table(['Guard', 'Bear', 'Wastes', 'Wastes', 'Wastes'], ['Rain']);
  const [guard, bear] = t.onField;
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  expect(t.r().payAsk?.total).toBe(1);
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  fireEvent.press(screen.getByText('If it targets Guard'));
  screen.unmount();
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(3);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.q()?.kind).toBe('choose_objects');
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [bear, guard] }); });
  expect(t.q()?.kind).toBe('divide');
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [2, 1] }); });
  const item = t.r().snap.stack.items[0];
  expect(targetWords(t.g().state, item.targets, item.division)).toBe('→ Bear (2), Guard (1)');
  expect(recent(t)).not.toMatch(/no mana was paid|doesn't cover/);
  t.resolve();
  expect(t.g().state.players[0].zones.graveyard).toEqual(expect.arrayContaining([bear, guard]));
});
