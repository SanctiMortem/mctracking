/**
 * Dec 22 decks, the phone path (useGoldfish + useRulesEngine + the pay sheet), made-up cards with records:
 *  - "Cast · Blitz …" on the hand menu for a creature spell a commander gives blitz (702.152a); the sheet's
 *    total takes {1} off per commander cast (601.2f); cast that way it has haste.
 *  - 601.2b: kicker announced on the pay sheet: the total includes it, the lands pay it, the spell is kicked.
 *  - a kicker that sacrifices a creature: the sheet offers it, the engine asks which creature, it is sacrificed and kicked.
 *  - squad paid twice on the sheet: two token copies as it enters (702.157a).
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { PaySheet } from '@/components/table/RulesPanel';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import { charsFor } from '@/rules/engine/characteristics';

const def = (name: string, typeLine: string, manaCost: string, manaValue: number, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const BOSS = def('Boss', 'Legendary Creature — Devil Rogue', '{2}', 2, ['2', '3']);
const BRUTE = def('Brute', 'Creature — Ogre', '{4}', 4, ['5', '5']);
const ZAP = def('Zap', 'Sorcery', '{1}', 1);
const GROW = def('Grow', 'Sorcery', '{1}', 1);
const ELF = def('Elfling', 'Creature — Elf', '{1}', 1, ['1', '1']);
const BEAR = def('Bear', 'Creature — Bear', '{1}', 1, ['2', '2']);
const WASTES = def('Wastes', 'Basic Land', '', 0);
const ALL = [BOSS, BRUTE, ZAP, GROW, ELF, BEAR, WASTES];
const RECORDS: CouncilRecords = {
  Boss: { name: 'Boss', faces: [{ name: 'Boss', abilities: [
    { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', types: ['creature'], controller: 'you', stat: { stat: 'mana_value', op: '>=', value: 4 } }, keywords: ['blitz'], keywordCost: 'its_mana_cost', layer: '6' } },
    { kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', controller: 'you' }, delta: '-{1}', per: { ref: 'commander_casts' }, who: 'you', onlyAlt: 'blitz' } },
  ] }] },
  // Kicker {2}: deals 1 damage to each opponent, 3 if kicked (made-up).
  Zap: { name: 'Zap', faces: [{ name: 'Zap', abilities: [
    { kind: 'keyword', name: 'kicker', param: '{2}' },
    { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'kicked' }, then: [{ kind: 'lose_life', who: 'each_opponent', amount: 3 }], else: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] }] },
  ] }] },
  // Kicker—sacrifice a creature: you gain 1 life, 5 if kicked (made-up).
  Grow: { name: 'Grow', faces: [{ name: 'Grow', abilities: [
    { kind: 'keyword', name: 'kicker', cost: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }] },
    { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'kicked' }, then: [{ kind: 'gain_life', who: 'you', amount: 5 }], else: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] },
  ] }] },
  Elfling: { name: 'Elfling', faces: [{ name: 'Elfling', abilities: [{ kind: 'keyword', name: 'squad', param: '{1}' }] }] },
  Wastes: { name: 'Wastes', faces: [{ name: 'Wastes', abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true }] }] },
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

it('blitz granted by the commander: on the hand menu, {1} less per commander cast on the sheet, cast with haste', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes', 'Wastes', 'Wastes'], ['Brute'], [BOSS]);
  const boss = t.g().state.players[0].zones.command[0];
  // Cast the commander from the command zone once ({2}).
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: boss }); });
  act(() => { t.r().pay(t.r().payAsk!, { sources: t.r().payAsk!.suggested! }); });
  t.resolve();
  expect(t.g().state.players[0].zones.battlefield).toContain(boss);
  const brute = t.inHand[0];
  const row = t.r().cardActions(brute).find((a) => a.label.startsWith('Cast · Blitz'))!;
  expect(row.label).toBe('Cast · Blitz {4} (Boss)');
  expect(row.disabled).toBeFalsy();
  expect(row.hint).toMatch(/haste/);
  act(() => { row.onPress(); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(3);
  expect(ask.lines).toContain('− 1 (Boss)');
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  t.resolve();
  expect(t.g().state.players[0].zones.battlefield).toContain(brute);
  expect(charsFor({ table: t.g().state, overlay: t.r().snap.overlay }, t.r().catalog.behaviourOf)(brute)?.keywords).toContain('haste');
  expect(recent(t)).not.toMatch(/doesn't cover|by hand/);
});

it('kicker on the pay sheet: the total includes it, the lands pay it, and the spell is kicked', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes'], ['Zap']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  expect(t.r().payAsk?.extras).toEqual([expect.objectContaining({ key: 'kicker', label: 'Kicker {2}', count: 0 })]);
  expect(t.r().payAsk?.total).toBe(1);
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  fireEvent.press(screen.getByLabelText('Kicker {2}'));
  screen.unmount();
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(3);
  expect(ask.suggested).toHaveLength(3);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  t.resolve();
  expect(t.r().snap.overlay.goldfish?.life ?? 40).toBe(37);
  expect(t.onField.every((x) => t.g().state.cards[x].tapped)).toBe(true);
  expect(recent(t)).not.toMatch(/doesn't cover|by hand/);
});

it('not kicked from the sheet: no question afterwards, only the plain cost', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes'], ['Zap']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  const ask = t.r().payAsk!;
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.q()).toBeUndefined();
  t.resolve();
  expect(t.r().snap.overlay.goldfish?.life ?? 40).toBe(39);
  expect(t.onField.filter((x) => t.g().state.cards[x].tapped)).toHaveLength(1);
});

it('a kicker that sacrifices a creature: offered on the sheet; the engine asks which; sacrificed and kicked', () => {
  const t = table(['Wastes', 'Bear', 'Elfling'], ['Grow']);
  const [, bear, elf] = t.onField;
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  expect(t.r().payAsk?.extras?.[0]).toMatchObject({ key: 'kicker', label: 'Kicker sacrifice a creature', other: ['sacrifice a creature'] });
  act(() => { t.r().setPayExtra('kicker', 1); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(1);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  // Which creature to sacrifice.
  expect(t.q()?.kind).toBe('choose_objects');
  expect(t.q()?.among).toEqual(expect.arrayContaining([bear, elf]));
  t.resolve(() => [bear]);
  expect(t.g().state.players[0].zones.graveyard).toContain(bear);
  expect(t.g().state.players[0].zones.battlefield).toContain(elf);
  expect(t.g().state.players[0].life).toBe(45);
  expect(recent(t)).not.toMatch(/by hand/);
});

it('squad paid twice on the sheet: two token copies as it enters', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes'], ['Elfling']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  expect(t.r().payAsk?.extras?.[0]).toMatchObject({ key: 'squad', label: 'Squad {1}', max: 20 });
  act(() => { t.r().setPayExtra('squad', 2); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(3);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  t.resolve();
  const s = t.g().state;
  expect(s.players[0].zones.battlefield.filter((x) => (s.defs[s.cards[x].defId]?.name ?? '').startsWith('Elfling') || s.cards[x].copyOf === t.inHand[0] || s.defs[s.cards[x].copyOf ?? '']?.name === 'Elfling')).toHaveLength(3);
});
