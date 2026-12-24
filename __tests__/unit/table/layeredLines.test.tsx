/**
 * Layered characteristics never reached the screen (audit S-04): the card details printed the printed type
 * line. Now "As it is now" lists each difference from the printed card with its cause, a tap away: types,
 * name, colours, loses all abilities (layers 3-6), goad and "can't attack" from another permanent's static
 * (S-17), whose it is when someone else controls it (S-16), who made a token (H-14). Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain = (): unknown => new Proxy({}, { get: () => () => chain() });
  return { Gesture: { Pan: () => chain() }, GestureDetector: ({ children }: { children: unknown }) => children };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { apply, type CardDef } from '@/game';
import { FocusPanel } from '@/components/table/FocusPanel';
import { layeredLines, sourcedText } from '@/components/table/layered';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const ENCHANTED = { quantifier: 'enchanted', noun: 'creature' } as const;
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Wolf: ['Creature — Wolf', '', ['3', '3'], 3, '{2}{G}'],
  Shackle: ['Enchantment — Aura', '', undefined, 1, '{W}'],
  Teapot: ['Enchantment — Aura', '', undefined, 2, '{1}{U}'],
  Taunt: ['Enchantment — Aura', '', undefined, 1, '{R}'],
};
const RECORDS = {
  Shackle: rec('Shackle', 'Enchantment — Aura', [{ kind: 'static', effect: { kind: 'cant', what: ENCHANTED, action: 'attack' } }] as unknown as Ability[]),
  Teapot: rec('Teapot', 'Enchantment — Aura', [{ kind: 'static', effect: { kind: 'animate', what: ENCHANTED, setTypes: ['Artifact'], colors: ['blue'], name: 'Kettle', loseAbilities: true, layer: '4' } }] as unknown as Ability[]),
  Taunt: rec('Taunt', 'Enchantment — Aura', [{ kind: 'static', effect: { kind: 'goaded', what: ENCHANTED } }] as unknown as Ability[]),
};
const GREEN = (g: LiveTable) => { for (const iid of Object.keys(g.t.cards)) if (['Bear', 'Wolf'].includes(g.t.defs[g.t.cards[iid].defId]?.name)) g.t = { ...g.t, defs: { ...g.t.defs, [g.t.cards[iid].defId]: { ...g.t.defs[g.t.cards[iid].defId], colors: ['G'] } } }; };

function table() {
  const g = new LiveTable(CARDS, [['Bear', 'Wolf', 'Shackle', 'Teapot', 'Taunt', 'Forest'], ['Wolf']], RECORDS);
  GREEN(g);
  g.put(0, 'Bear', 'Wolf', 'Shackle', 'Teapot', 'Taunt', 'Forest').put(1, 'Wolf');
  g.act({ kind: 'start' });
  const [bear] = g.field('Bear');
  const [wolf] = g.field('Wolf', 0);
  const [anaWolf] = g.field('Wolf', 1);
  for (const [aura, to] of [['Shackle', bear], ['Teapot', wolf], ['Taunt', anaWolf]] as const) g.t = apply(g.t, { type: 'attach', seat: 0, iid: g.field(aura)[0], to });
  const engine = { overlay: g.snap.overlay, behaviourOf: g.behaviourOf };
  return { g, bear, wolf, anaWolf, engine };
}

it('nothing for a card as printed (no false differences)', () => {
  const { g, engine } = table();
  expect(layeredLines(g.t, g.field('Forest')[0], engine, 0)).toEqual([]);
});

it("Can't attack · from Shackle, on the creature; a tap on Shackle opens it", () => {
  const { g, bear, engine } = table();
  const lines = layeredLines(g.t, bear, engine, 0);
  expect(lines.map(sourcedText)).toEqual(["Can't attack · from Shackle"]);
  const onFocus = jest.fn();
  render(<FocusPanel state={g.t} iid={bear} mySeat={0} locked={false} maxHeight={600} dispatch={() => true} onFocus={onFocus} onMore={() => {}} onCounters={() => {}} sourced={(i) => layeredLines(g.t, i, engine, 0)} />);
  expect(screen.getByText('As it is now')).toBeTruthy();
  fireEvent.press(screen.getByText('from Shackle'));
  expect(onFocus).toHaveBeenCalledWith(g.field('Shackle')[0]);
});

it('becomes a blue artifact named Kettle with no abilities: name, types, colours, abilities, each from Teapot', () => {
  const { g, wolf, engine } = table();
  const text = layeredLines(g.t, wolf, engine, 0).map(sourcedText);
  expect(text).toEqual(expect.arrayContaining([
    'Named Kettle (printed: Wolf) · from Teapot',
    'Now: Artifact · Artifact in addition · no longer Creature Wolf · from Teapot', // 205.1a: no creature type once not a creature (judges layers-06)
    expect.stringMatching(/Colours: blue \(printed: green\) · from Teapot$/),
    "Loses all abilities: the text on the card doesn't apply · from Teapot",
  ]));
});

it("goaded by an Aura's static, on Ana's creature, with the source", () => {
  const { g, anaWolf, engine } = table();
  expect(layeredLines(g.t, anaWolf, engine, 1).map(sourcedText)).toContain('Goaded: attacks each combat, a player other than its goader if it can · from Taunt');
});

it('a stolen permanent says whose it is; a token says who made it', () => {
  const { g, anaWolf, engine } = table();
  g.t = apply(g.t, { type: 'control', seat: 1, iid: anaWolf, controller: 0 });
  expect(layeredLines(g.t, anaWolf, { ...engine }, 0).map(sourcedText)).toContain('Owned by Ana');
  g.t = apply(g.t, { type: 'token_create', seat: 0, count: 1, def: { id: 'token:spirit', name: 'Spirit', typeLine: 'Token Creature — Spirit', oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [], power: '1', toughness: '1', madeBy: 'Bear' } as CardDef });
  const token = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
  expect(layeredLines(g.t, token, undefined, 0).map(sourcedText)).toEqual(['Made by Bear']);
});
