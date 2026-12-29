/**
 * The tap panel shows a card's engine actions as buttons, not behind More (A-16): a modal double-faced card's
 * "Cast <face>" is its main button; an Equipment's Equip is a button; a card in the graveyard offers its
 * flashback before the by-hand moves. The phone's path: useGoldfish + useRulesEngine's cardActions, then the
 * panel's sorting (focusActions.ts). Made-up cards.
 */
import { act, renderHook } from '@testing-library/react-native';

import { buttonLabel, extraEngineActions, fromElsewhereFirst, mainEngineAction } from '@/components/table/focusActions';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine, type CardAction } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';

const card = (name: string, typeLine: string, oracleText: string, extra: Partial<CardDef> = {}): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, ...extra });
const TWIN: CardDef = card('Dawn Twin // Dusk Twin', 'Creature — Elf // Instant', '', {
  manaCost: '{1}{G}',
  faces: [
    { name: 'Dawn Twin', typeLine: 'Creature — Elf', oracleText: '', manaCost: '{1}{G}', power: '2', toughness: '2', imageNormal: null, imageSmall: null },
    { name: 'Dusk Twin', typeLine: 'Instant', oracleText: 'You gain 2 life.', manaCost: '{G}', imageNormal: null, imageSmall: null },
  ] as unknown as CardDef['faces'],
});
const CARDS = [
  card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)'),
  TWIN,
  card('Spade', 'Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip {1}', { manaCost: '{1}' }),
  card('Echo Flare', 'Sorcery', 'Echo Flare deals 2 damage to any target.\nFlashback {3}{R}', { manaCost: '{1}{R}' }),
];
const deck: TableDeck = { deckId: 'd', name: 'Test', commanders: [], library: CARDS.map((def) => ({ def, quantity: def.name === 'Forest' ? 20 : 2 })) };
const catalog = buildCatalog([{ seat: 0, defs: CARDS }], {});

function setup() {
  const r = renderHook(() => {
    const solo = useGoldfish(deck, 'You');
    return { solo, ...useRulesEngine(solo, catalog) };
  });
  act(() => { r.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  return r;
}
const libCard = (r: ReturnType<typeof setup>['result'], name: string) => {
  const s = r.current.game.state;
  // The shuffle may have dealt both copies into the opening hand: look there too.
  return [...s.players[0].zones.library, ...s.players[0].zones.hand].find((i) => s.defs[s.cards[i].defId].name === name)!;
};

it("a modal double-faced card's Cast <face> is the main button (it used to be only under More)", () => {
  const { result } = setup();
  const twin = libCard(result, 'Dawn Twin // Dusk Twin');
  act(() => { result.current.game.dispatch({ type: 'move', seat: 0, iids: [twin], to: 'hand' }); });
  const acts = result.current.rules!.cardActions(twin);
  expect(acts.map((a) => a.label)).toEqual(expect.arrayContaining(['Cast Dawn Twin', 'Cast Dusk Twin']));
  expect(mainEngineAction(acts)?.label).toBe('Cast Dawn Twin');
  // The other face is the next button.
  expect(extraEngineActions(acts, mainEngineAction(acts)).map((a) => a.label)).toContain('Cast Dusk Twin');
});

it("an Equipment's Equip is a button named by what it does", () => {
  const { result } = setup();
  const spade = libCard(result, 'Spade');
  act(() => { result.current.game.dispatch({ type: 'move', seat: 0, iids: [spade], to: 'battlefield' }); });
  const acts = result.current.rules!.cardActions(spade);
  const more = extraEngineActions(acts, null);
  expect(more.map(buttonLabel).some((l) => /Equip/.test(l))).toBe(true);
  // The escape hatch stays under More.
  expect(more.map((a) => a.label)).not.toContain('Add a missed trigger or ability…');
});

it('in the graveyard the rules action (flashback) comes first, before the by-hand moves', () => {
  const { result } = setup();
  const flare = libCard(result, 'Echo Flare');
  act(() => { result.current.game.dispatch({ type: 'move', seat: 0, iids: [flare], to: 'graveyard' }); });
  const acts = result.current.rules!.cardActions(flare);
  const more = extraEngineActions(fromElsewhereFirst(acts), null, 4);
  expect(more[0]?.label).toMatch(/Flashback/);
});

it('the sorting itself: plain Cast first, alternative costs and group tools never main', () => {
  const row = (label: string, hint?: string): CardAction => ({ label, hint, onPress: () => {} });
  expect(mainEngineAction([row('Cast · Dash {2}{R}'), row('Cast')])?.label).toBe('Cast');
  expect(mainEngineAction([row('Cast · Dash {2}{R}'), row('Cast face down · {3}')])).toBeNull();
  expect(mainEngineAction([row('Play as land: Some Land'), row('Cast Some Spell')])?.label).toBe('Cast Some Spell');
  const more = extraEngineActions([row('Turn face up · {2}{G}'), row('Mana'), row('Tap all 3'), row('Activate', 'Crew 2: tap creatures'), row('Unlock Left Door · {1}'), row('Activate', 'Level 2')], null);
  expect(more.map(buttonLabel)).toEqual(['Turn face up · {2}{G}', 'Crew 2: tap creatures', 'Unlock Left Door · {1}']);
});
