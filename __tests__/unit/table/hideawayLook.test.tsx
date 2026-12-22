/**
 * Gabo, 2026-12-22: "Hideaway works, but the user can't see the card exiled with it. You should be able to
 * consult it and so on." The card hidden under a permanent (702.75a) is now one tap away for whoever controls
 * that permanent NOW, is a card back for everyone else, the permanent carries a "Hides a card" chip, the card in
 * exile says where it is hidden and links back, and the question its ability asks shows it. Made-up cards.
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

import { apply } from '@/game';
import { canSee, HIDDEN_DEF_ID, viewFor } from '@/game/view';
import { FocusPanel } from '@/components/table/FocusPanel';
import { LinkedCards } from '@/components/table/LinkedCards';
import { linkedName, lookUnder, seesFace } from '@/components/table/linked';
import { permanentStatus } from '@/components/table/playerStatus';
import { ZoneBrowser } from '@/components/table/TableSheets';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import type { CardDef } from '@/game';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Hollow: ['Land', 'Hideaway 3\n{T}: Play the hidden card.'],
  Gem: ['Sorcery', '', undefined, 3, '{2}{G}'],
  Pebble: ['Sorcery', '', undefined, 1, '{G}'],
  Twig: ['Sorcery', '', undefined, 1, '{G}'],
};
const RECORDS = {
  Hollow: rec('Hollow', 'Land', [
    { kind: 'keyword', name: 'hideaway', param: '3' },
    { kind: 'activated', costs: [], effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'exile', exiledWith: 'this' }, mode: 'play', optional: true }], isManaAbility: false },
  ] as Ability[]),
};
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const pass = (g: LiveTable, n = 30) => { for (let i = 0; i < n && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };

/** Gabo's Hollow hides Gem (one of Gem, Pebble, Twig on top of his library). */
function hidden() {
  const g = new LiveTable(CARDS, [['Hollow', 'Gem', 'Pebble', 'Twig'], ['Forest']], RECORDS);
  // Gem, Pebble and Twig back on top of the library, Hollow onto the battlefield through the engine (its trigger).
  for (const n of ['Twig', 'Pebble', 'Gem']) g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
  g.act({ kind: 'start' });
  const hollow = g.hand('Hollow');
  const hides = g.behaviourOf('Hollow')!.faces[0].abilities.findIndex((a) => a.kind === 'triggered');
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [hollow], to: 'battlefield' });
  g.act({ kind: 'put_ability', seat: 0, iid: hollow, index: hides });
  pass(g);
  const gem = (g.question as { among: string[] }).among.find((x) => g.t.defs[g.t.cards[x].defId].name === 'Gem')!;
  answer(g, [gem]);
  pass(g);
  return { g, hollow, gem };
}

const panel = (state: LiveTable['t'], iid: string, mySeat: number, onPeek = jest.fn(), onFocus = jest.fn()) =>
  render(<FocusPanel state={state} iid={iid} mySeat={mySeat} locked={false} maxHeight={600} dispatch={() => true} onFocus={onFocus} onMore={() => {}} onCounters={() => {}} onPeek={onPeek} />);

it('the engine hides it; the view gives its face to Gabo (he controls the Hollow) and a back to Ana', () => {
  const { g, hollow, gem } = hidden();
  expect(g.snap.overlay.hidden?.[hollow]).toBe(gem);
  expect(g.t.cards[gem].faceDown).toBe(true);
  expect(viewFor(g.t, 0).cards[gem].defId).toBe('Gem');
  expect(viewFor(g.t, 1).cards[gem].defId).toBe(HIDDEN_DEF_ID);
  expect(JSON.stringify(viewFor(g.t, 1).defs)).not.toContain('Gem');
  // Ana's phone: no name, never "Face-down creature N".
  expect(linkedName(viewFor(g.t, 1), gem, 1)).toBe('a face-down card');
});

it("Gabo: the Hollow's details have 'Look at the hidden card' on the first screen and the card itself, a tap away", () => {
  const { g, hollow, gem } = hidden();
  const me = viewFor(g.t, 0);
  const onPeek = jest.fn();
  panel(me, hollow, 0, onPeek);
  fireEvent.press(screen.getByText(/^Look at the hidden card/));
  expect(onPeek).toHaveBeenLastCalledWith(gem);
  expect(screen.getByText('Hidden under it (hideaway)')).toBeTruthy();
  expect(screen.getByText('Gem · only you may look at it')).toBeTruthy();
  fireEvent.press(screen.getByTestId(`linked-${gem}`));
  expect(onPeek).toHaveBeenLastCalledWith(gem);
  // The chip on the land, for everyone.
  expect(permanentStatus(me, hollow, 0).map((c) => c.name)).toContain('Hides a card');
});

it("Ana: the Hollow says a card is hidden there, as a back; no look, no name", () => {
  const { g, hollow, gem } = hidden();
  const ana = viewFor(g.t, 1);
  panel(ana, hollow, 1);
  expect(screen.queryByText(/^Look at the hidden card/)).toBeNull();
  expect(screen.getByText('A card lies face down under it; only its controller may look at it')).toBeTruthy();
  expect(screen.queryByText(/Gem/)).toBeNull();
  expect(seesFace(ana, gem, 1)).toBe(false);
  expect(lookUnder(ana, hollow, 1)).toBeNull();
  const chips = permanentStatus(ana, hollow, 1);
  expect(chips.find((c) => c.name === 'Hides a card')?.source).toMatch(/only its controller may look/);
  expect(JSON.stringify(chips)).not.toContain('Gem');
});

it('Ana takes control of the Hollow: now she may look (702.75a); Gabo, who exiled it, still may (406.3)', () => {
  const { g, hollow, gem } = hidden();
  g.t = apply(g.t, { type: 'control', seat: 0, iid: hollow, controller: 1 });
  const ana = viewFor(g.t, 1);
  expect(ana.cards[gem].defId).toBe('Gem');
  expect(canSee(g.t, gem, 1)).toBe(true);
  expect(lookUnder(ana, hollow, 1)).toBe(gem);
  const onPeek = jest.fn();
  panel(ana, hollow, 1, onPeek);
  fireEvent.press(screen.getByText(/^Look at the hidden card/));
  expect(onPeek).toHaveBeenCalledWith(gem);
  // Gabo no longer controls it: no "Look" for him, though the view keeps his look at a card he exiled himself.
  expect(lookUnder(viewFor(g.t, 0), hollow, 0)).toBeNull();
  expect(viewFor(g.t, 0).cards[gem].defId).toBe('Gem');
  // A third player who never controlled it sees nothing.
});

it('in exile the card says where it is hidden, and a tap opens the Hollow', () => {
  const { g, hollow, gem } = hidden();
  const me = viewFor(g.t, 0);
  const onFocus = jest.fn();
  panel(me, gem, 0, jest.fn(), onFocus);
  fireEvent.press(screen.getByTestId('link-holder'));
  expect(onFocus).toHaveBeenCalledWith(hollow);
  expect(permanentStatus(me, gem, 0).map((c) => c.name)).toContain('Hidden under Hollow');
  // The exile browser: a tag under the card, a tap goes to the Hollow.
  const onShowCard = jest.fn();
  const onClose = jest.fn();
  render(<ZoneBrowser state={me} zone="exile" dispatch={() => true} onClose={onClose} commanderDefIds={new Set()} onShowCard={onShowCard} />);
  fireEvent.press(screen.getByTestId('zone-link'));
  expect(onShowCard).toHaveBeenCalledWith(hollow);
});

it("Ana's exile browser of Gabo's exile: a face-down card, never its name", () => {
  const { g } = hidden();
  const ana = viewFor(g.t, 1);
  render(<ZoneBrowser state={ana} zone="exile" seat={0} dispatch={() => true} onClose={() => {}} commanderDefIds={new Set()} />);
  expect(screen.queryByText(/Gem/)).toBeNull();
  expect(screen.getByText('Hidden under Hollow ›')).toBeTruthy();
});

it('the question its ability asks shows the hidden card (the play flow)', () => {
  const { g, hollow, gem } = hidden();
  const onOpen = jest.fn();
  render(<LinkedCards state={viewFor(g.t, 0)} host={hollow} viewer={0} onOpen={onOpen} />);
  fireEvent.press(screen.getByTestId(`linked-${gem}`));
  expect(onOpen).toHaveBeenCalledWith(gem);
  // And it plays: the ability asks, Gem leaves exile face up.
  const index = g.behaviourOf('Hollow')!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
  g.act({ kind: 'activate', seat: 0, iid: hollow, index });
  for (let i = 0; i < 10 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  expect(g.question).toBeTruthy();
});
