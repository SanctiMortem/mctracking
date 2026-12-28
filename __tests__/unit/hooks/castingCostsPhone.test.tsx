/**
 * Casting and costs on the phone (useGoldfish + useRulesEngine + the pay sheet), made-up cards with records:
 *  - emerge (702.119): "Cast · Emerge" on the hand menu; the sheet asks what to sacrifice and its total drops by that
 *    creature's mana value; the creature chosen is the one sacrificed.
 *  - jump-start (702.133): counted on the graveyard, "Cast · Jump-start" from it; the discard is asked; exiled after.
 *  - plot (702.170): "Plot" on the hand menu (pay sheet), the card sits beside the hand as "Plotted · from next turn",
 *    greyed this turn, cast free on the next.
 *  - escalate, spree, tiered, entwine: modes chosen on the sheet first (601.2b), the total includes them (601.2f).
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { PaySheet } from '@/components/table/RulesPanel';
import { graveyardCastables, playableElsewhere, untilText } from '@/components/table/mayPlay';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';

const def = (name: string, typeLine: string, manaCost: string, manaValue: number, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const GIANT = def('Giant', 'Creature — Giant', '{4}', 4, ['4', '4']);
const BEAR = def('Bear', 'Creature — Bear', '{2}', 2, ['2', '2']);
const EMERGER = def('Emerger', 'Creature — Eldrazi', '{7}', 7, ['6', '6']);
const JUMPER = def('Jumper', 'Instant', '{2}', 2);
const PLOTTER = def('Plotter', 'Creature — Beast', '{4}', 4, ['3', '3']);
const SPREE = def('Spree', 'Sorcery', '{1}', 1);
const LADDER = def('Ladder', 'Instant', '{1}', 1);
const TIERS = def('Tiers', 'Instant', '{1}', 1);
const TWIN = def('Twin', 'Sorcery', '{1}', 1);
const WASTES = def('Wastes', 'Basic Land', '', 0);
const RAID = def('Raid', 'Sorcery', '{1}', 1);
/** A stand-in for Cyclonic Rift: {1}, or Overload {3}. */
const RIFT = def('Rift', 'Instant', '{1}', 1);
/** "You may play cards exiled with this; if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost." */
const EATER = def('Eater', 'Enchantment', '{4}', 4);
const ALL = [EATER, GIANT, BEAR, EMERGER, JUMPER, PLOTTER, SPREE, LADDER, TIERS, TWIN, WASTES, RAID, RIFT];
const gain = (n: number) => [{ kind: 'gain_life', who: 'you', amount: n }];
const RECORDS: CouncilRecords = {
  Eater: { name: 'Eater', faces: [{ name: 'Eater', abilities: [{ kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'card', exiledWith: 'this' }, zone: 'exile', mode: 'play', lifeForCost: true } }] }] },
  Emerger: { name: 'Emerger', faces: [{ name: 'Emerger', abilities: [{ kind: 'keyword', name: 'emerge', param: '{5}' }] }] },
  Jumper: { name: 'Jumper', faces: [{ name: 'Jumper', abilities: [{ kind: 'keyword', name: 'jump-start' }, { kind: 'spell', effects: gain(3) }] }] },
  Plotter: { name: 'Plotter', faces: [{ name: 'Plotter', abilities: [{ kind: 'keyword', name: 'plot', param: '{1}' }] }] },
  // Spree: + {1}: gain 1 life; + {2}: gain 2 life.
  Spree: { name: 'Spree', faces: [{ name: 'Spree', abilities: [{ kind: 'keyword', name: 'spree' }, { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 2, modeCosts: ['{1}', '{2}'], modes: [gain(1), gain(2)] }] }] }] },
  // Escalate {1}: choose one or more — gain 1 life; gain 2 life; gain 4 life.
  Ladder: { name: 'Ladder', faces: [{ name: 'Ladder', abilities: [{ kind: 'keyword', name: 'escalate', param: '{1}' }, { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 3, modes: [gain(1), gain(2), gain(4)] }] }] }] },
  // Tiered: choose one — {0}: gain 1 life; {2}: gain 5 life.
  Tiers: { name: 'Tiers', faces: [{ name: 'Tiers', abilities: [{ kind: 'keyword', name: 'tiered' }, { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 1, modeCosts: ['{0}', '{2}'], modes: [gain(1), gain(5)] }] }] }] },
  // Choose one — gain 1 life; gain 2 life. Entwine {2}.
  Twin: { name: 'Twin', faces: [{ name: 'Twin', abilities: [{ kind: 'keyword', name: 'entwine', param: '{2}' }, { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 1, modes: [gain(1), gain(2)] }] }] }] },
  // Spree: + {1}: gain 1 life; + {2}: destroy target creature.
  Raid: { name: 'Raid', faces: [{ name: 'Raid', abilities: [{ kind: 'keyword', name: 'spree' }, { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 2, modeCosts: ['{1}', '{2}'], modes: [gain(1), [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }]] }] }] }] },
  Rift: { name: 'Rift', faces: [{ name: 'Rift', abilities: [{ kind: 'keyword', name: 'overload', param: '{3}' }, { kind: 'spell', effects: gain(1) }] }] },
  Wastes: { name: 'Wastes', faces: [{ name: 'Wastes', abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true }] }] },
} as never;

function table(field: string[], hand: string[], yard: string[] = []) {
  const catalog = buildCatalog([{ seat: 0, defs: ALL }], RECORDS);
  const deck: TableDeck = { deckId: 'd', name: 'X', commanders: [], library: ALL.map((d) => ({ def: d, quantity: 8 })) };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  act(() => { const hd = g().state.players[0].zones.hand; g().dispatch({ type: 'move', seat: 0, iids: [hd[hd.length - 1]], to: 'library' }); });
  // Out of the way: the opening hand goes back, so the hand is only what the test names.
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: [...g().state.players[0].zones.hand], to: 'library' }); });
  const taken = new Set<string>();
  const take = (name: string) => {
    const s = g().state;
    const i = s.players[0].zones.library.find((x) => s.defs[s.cards[x].defId].name === name && !taken.has(x))!;
    taken.add(i);
    return i;
  };
  const onField = field.map(take);
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: onField, to: 'battlefield' }); });
  act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
  const inHand = hand.map(take);
  const inYard = yard.map(take);
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: inHand, to: 'hand' }); });
  if (inYard.length) act(() => { g().dispatch({ type: 'move', seat: 0, iids: inYard, to: 'graveyard' }); });
  const q = () => r().snap.private['0']?.question as { kind: string; among?: string[] } | undefined;
  const resolve = (pick?: (among: string[]) => string[]) => { for (let i = 0; i < 12 && (r().snap.stack.items.length || r().snap.pending); i++) { const x = q(); act(() => { r().act(x ? { kind: 'answer', seat: 0, answer: x.kind === 'choose_objects' ? (pick ? pick(x.among!) : [x.among![0]]) : x.kind === 'may' ? true : 0 } : { kind: 'pass', seat: 0 }); }); } };
  return { g, r, onField, inHand, inYard, resolve, q };
}
const recent = (t: ReturnType<typeof table>) => [...(t.r().snap.recent ?? []), ...(t.r().snap.notes ?? [])].join('\n');
const tappedCount = (t: ReturnType<typeof table>) => t.onField.filter((x) => t.g().state.cards[x].tapped).length;

it('emerge: on the hand menu; the sheet asks what to sacrifice; its mana value comes off the total; that one is sacrificed', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes', 'Giant', 'Bear'], ['Emerger']);
  const [, , , giant, bear] = t.onField;
  const row = t.r().cardActions(t.inHand[0]).find((a) => a.label.startsWith('Cast · Emerge'))!;
  expect(row.label).toBe('Cast · Emerge {5} (sacrifice a creature: its mana value comes off)');
  expect(row.hint).toMatch(/sacrifice a creature/);
  act(() => { row.onPress(); });
  expect(t.r().payAsk?.emerge?.among.map((c) => [c.name, c.manaValue])).toEqual([['Giant', 4], ['Bear', 2]]);
  expect(t.r().payAsk?.total).toBe(5);
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getByText('Choose what to sacrifice first')).toBeTruthy();
  fireEvent.press(screen.getByText('Bear'));
  screen.unmount();
  expect(t.r().payAsk?.total).toBe(3);
  act(() => { t.r().setPayEmerge(giant); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(1);
  expect(ask.lines).toContain('− 4 (emerge: Giant)');
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.q()).toBeUndefined();
  t.resolve();
  const s = t.g().state;
  expect(s.players[0].zones.graveyard).toContain(giant);
  expect(s.players[0].zones.battlefield).toContain(bear);
  expect(s.players[0].zones.battlefield).toContain(t.inHand[0]);
  expect(tappedCount(t)).toBe(1);
  expect(recent(t)).not.toMatch(/doesn't cover|by hand/);
});

it('jump-start: counted on the graveyard, cast from it with a discard, exiled afterwards', () => {
  const t = table(['Wastes', 'Wastes'], ['Bear'], ['Jumper']);
  const jumper = t.inYard[0];
  expect(graveyardCastables(t.g().state, 0, t.r().catalog.behaviourOf)).toEqual([jumper]);
  const row = t.r().cardActions(jumper).find((a) => a.label.startsWith('Cast · Jump-start'))!;
  expect(row.hint).toMatch(/discard a card; exiled afterwards/);
  expect(row.disabled).toBeFalsy();
  act(() => { row.onPress(); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(2);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.q()?.kind).toBe('choose_objects');
  t.resolve(() => [t.inHand[0]]);
  const s = t.g().state;
  expect(s.players[0].life).toBe(43);
  expect(s.players[0].zones.exile).toContain(jumper);
  expect(s.players[0].zones.graveyard).toContain(t.inHand[0]);
  expect(recent(t)).not.toMatch(/doesn't cover|by hand/);
});

it('plot: a hand action with a pay sheet; beside the hand as plotted, greyed this turn; cast free next turn', () => {
  const t = table(['Wastes', 'Wastes'], ['Plotter']);
  const plotter = t.inHand[0];
  const row = t.r().cardActions(plotter).find((a) => a.label.startsWith('Plot'))!;
  expect(row.label).toBe('Plot {1}: exile it, cast it free on a later turn');
  expect(row.disabled).toBeFalsy();
  act(() => { row.onPress(); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(1);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.g().state.players[0].zones.exile).toContain(plotter);
  // Beside the hand and in the "you may cast" bar, with when.
  const there = playableElsewhere(t.g().state, 0, t.r().catalog.behaviourOf);
  expect(there).toEqual([expect.objectContaining({ iid: plotter, kind: 'plotted', free: true })]);
  expect(untilText(t.g().state, there[0], 0)).toBe('Plotted · from next turn');
  const now = t.r().cardActions(plotter).find((a) => a.label.startsWith('Cast'))!;
  expect(now.label).toBe('Cast · Plotted (free)');
  expect(now.disabled).toMatch(/from your next turn/);
  act(() => { t.g().dispatch({ type: 'next_turn', seat: 0 }); });
  for (let i = 0; i < 6 && t.r().snap.pending; i++) t.resolve();
  const later = playableElsewhere(t.g().state, 0, t.r().catalog.behaviourOf);
  expect(untilText(t.g().state, later[0], 0)).toBe('Plotted · free');
  const cast = t.r().cardActions(plotter).find((a) => a.label.startsWith('Cast'))!;
  expect(cast.disabled).toBeFalsy();
  act(() => { cast.onPress(); });
  expect(t.r().payAsk).toBeNull();
  t.resolve();
  expect(t.g().state.players[0].zones.battlefield).toContain(plotter);
  expect(tappedCount(t)).toBe(0);
});

it('spree: the modes are chosen on the sheet first and each one\'s cost is on the total', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes', 'Wastes'], ['Spree']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  expect(t.r().payAsk?.modes).toMatchObject({ min: 1, max: 2, picked: [], costs: ['{1}', '{2}'] });
  expect(t.r().payAsk?.total).toBe(1);
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getByText('Choose 1 to 2 modes')).toBeTruthy();
  expect(screen.getByText('Choose the modes first')).toBeTruthy();
  screen.unmount();
  act(() => { t.r().togglePayMode(0); });
  act(() => { t.r().togglePayMode(1); });
  const ask = t.r().payAsk!;
  expect(ask.modes?.picked).toEqual([0, 1]);
  expect(ask.total).toBe(4);
  expect(ask.lines).toEqual(expect.arrayContaining(['+ {1} (mode 1)', '+ {2} (mode 2)']));
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  expect(t.q()).toBeUndefined();
  t.resolve();
  expect(t.g().state.players[0].life).toBe(43);
  expect(tappedCount(t)).toBe(4);
  expect(recent(t)).not.toMatch(/doesn't cover|by hand/);
});

it('escalate: each mode beyond the first adds its cost', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes'], ['Ladder']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  act(() => { t.r().togglePayMode(0); });
  expect(t.r().payAsk?.total).toBe(1);
  act(() => { t.r().togglePayMode(2); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(2);
  expect(ask.lines).toContain('+ {1} (escalate, 2 modes)');
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  t.resolve();
  expect(t.g().state.players[0].life).toBe(45);
  expect(tappedCount(t)).toBe(2);
});

it('tiered: choose one; a tap moves the choice; its cost is on the total', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes'], ['Tiers']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  act(() => { t.r().togglePayMode(0); });
  expect(t.r().payAsk?.total).toBe(1);
  act(() => { t.r().togglePayMode(1); });
  const ask = t.r().payAsk!;
  expect(ask.modes?.picked).toEqual([1]);
  expect(ask.total).toBe(3);
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  t.resolve();
  expect(t.g().state.players[0].life).toBe(45);
  expect(tappedCount(t)).toBe(3);
});

it('entwine: both modes chosen on the sheet add the entwine cost', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes'], ['Twin']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getAllByLabelText('Choose 1 mode or all of them with entwine {2}').length).toBeGreaterThan(0);
  screen.unmount();
  act(() => { t.r().togglePayMode(0); });
  act(() => { t.r().togglePayMode(1); });
  const ask = t.r().payAsk!;
  expect(ask.total).toBe(3);
  expect(ask.lines).toContain('+ {2} (entwine)');
  act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
  t.resolve();
  expect(t.g().state.players[0].life).toBe(43);
  expect(tappedCount(t)).toBe(3);
});

it('a mode with no legal target is greyed on the pay sheet with why, before anything is paid (700.2a)', () => {
  // No creature anywhere: "destroy target creature" can't be chosen.
  const t = table(['Wastes', 'Wastes', 'Wastes', 'Wastes'], ['Raid']);
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: t.inHand[0] }); });
  expect(t.r().payAsk?.modes?.unavailable).toEqual({ 1: 'no legal target' });
  render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getByText('Can\'t choose: no legal target')).toBeTruthy();
  screen.unmount();
  act(() => { t.r().togglePayMode(1); });
  expect(t.r().payAsk?.modes?.picked).toEqual([]);
  act(() => { t.r().togglePayMode(0); });
  expect(t.r().payAsk?.modes?.picked).toEqual([0]);
  expect(t.r().payAsk?.total).toBe(2);
});

it('118.9: a card cast for life equal to its mana value: the row says so, no pay sheet for its mana cost, no other cost offered', () => {
  const t = table(['Eater', 'Wastes', 'Wastes', 'Wastes', 'Wastes', 'Wastes'], ['Emerger']);
  const card = t.inHand[0];
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [card], to: 'exile' }); });
  act(() => { t.g().dispatch({ type: 'choose', seat: 0, iid: card, key: 'exiledWith', value: t.onField[0] }); });
  const rows = t.r().cardActions(card).filter((a) => a.label.startsWith('Cast'));
  expect(rows.map((a) => [a.label, a.hint])).toEqual([['Cast', 'you pay life equal to its mana value, no mana']]);
  act(() => { rows[0].onPress(); });
  expect(t.r().payAsk).toBeNull();
  t.resolve();
  expect([t.g().state.players[0].life, tappedCount(t)]).toEqual([33, 0]);
  expect(t.g().state.players[0].zones.battlefield).toContain(card);
});

it('two ways to cast it (Cast, Overload): Cast opens the mana sheet with both to choose from, even when the mana is already there', () => {
  const t = table(['Wastes', 'Wastes', 'Wastes'], ['Rift', 'Bear']);
  const rift = t.inHand[0];
  const rows = () => t.r().cardActions(rift).filter((a) => /^Cast( |$)/.test(a.label));
  expect(rows().map((a) => a.label)).toEqual(['Cast', 'Cast · Overload {3}']);
  // Mana enough for either is floating: a card with one way would be cast by the tap. This one asks how.
  for (const w of t.onField) act(() => { t.r().act({ kind: 'activate', seat: 0, iid: w, index: 0 }); });
  act(() => { rows()[0].onPress(); });
  expect(t.r().payAsk).toMatchObject({ kind: 'cast', iid: rift, way: 'Cast', total: 1 });
  expect(t.r().snap.stack.items).toHaveLength(0);
  const v = render(<PaySheet state={t.g().state} rules={t.r()} />);
  expect(screen.getByTestId('pay-ways')).toBeTruthy();
  expect(screen.getByText(/● Cast/)).toBeTruthy();
  // The other way, chosen on the sheet: the sheet is now for Overload, with its cost.
  fireEvent.press(screen.getByText(/○ Overload/));
  v.unmount();
  expect(t.r().payAsk).toMatchObject({ kind: 'cast', iid: rift, way: 'Cast · Overload {3}', total: 3 });
  expect(t.r().payAsk?.alt?.alt).toBe('overload');
  // Paying casts it that way.
  act(() => { t.r().pay(t.r().payAsk!, { sources: [] }); });
  expect(t.r().payAsk).toBeNull();
  expect(t.r().snap.stack.items).toHaveLength(1);
});

it('one way to cast it: as before, one tap casts when the mana is there, and no sheet opens', () => {
  const t = table(['Wastes', 'Wastes'], ['Bear']);
  for (const w of t.onField) act(() => { t.r().act({ kind: 'activate', seat: 0, iid: w, index: 0 }); });
  const cast = t.r().cardActions(t.inHand[0]).find((a) => a.label === 'Cast')!;
  act(() => { cast.onPress(); });
  expect(t.r().payAsk).toBeNull();
  expect(t.r().snap.stack.items).toHaveLength(1);
});

