/**
 * "When choosing a target it should be divided on battlefields … not on the same line" (Gabo, 2026-12-29): a heading and a row
 * of its own for each battlefield, as the cards exiled from several libraries have; nothing changes where all is one player's.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { fireEvent, render, screen, within } from '@testing-library/react-native';
import i18n from 'i18next';

import { StackByHandSheet } from '@/components/table/ByHandSheet';
import * as groupsOf from '@/components/table/choiceGroups';
import { QuestionBody } from '@/components/table/RulesPanel';
import { apply, createTable, type CardDef, type TableState } from '@/game';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
afterEach(async () => { await i18n.changeLanguage('en'); jest.restoreAllMocks(); });

const def = (name: string, more: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine: 'Creature — Bear', manaCost: '{1}', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2', ...more });
const NAMES = ['Gabo', 'Ana', 'Cara', 'Dani'];
/** Four players, two creatures on each battlefield, one card in each graveyard; Cara plays right after Gabo; a spell of Ana's on the stack. */
function table() {
  let t: TableState = createTable(NAMES.map((name, i) => ({ name, deck: { deckId: `d${i}`, name: 'd', commanders: [], library: [{ def: def(`${name} Bear`), quantity: 1 }, { def: def(`${name} Ox`), quantity: 1 }, { def: def(`${name} Elk`), quantity: 1 }] } })));
  const of = NAMES.map((_, seat) => [...t.players[seat].zones.library]);
  of.forEach((ids, seat) => { t = apply(t, { type: 'move', seat, iids: ids.slice(0, 2), to: 'battlefield' }); t = apply(t, { type: 'move', seat, iids: ids.slice(2), to: 'graveyard' }); });
  return { t: { ...t, rules: { v: 1, stack: { items: [{ id: 's9', kind: 'spell', controller: 1, text: 'Big Spell', source: { name: 'Big Spell' }, targets: {} }], seats: [0, 2, 1, 3] } } as never } as TableState, of };
}
const ask = (t: TableState, among: string[], more: object = {}, answer = jest.fn()) => {
  render(<QuestionBody q={{ kind: 'choose_objects', seat: 0, text: 'Gabo: choose a target for Shock', among, min: 1, max: 1, ...more } as never} state={t} answer={answer} />);
  return answer;
};
const keys = () => screen.queryAllByTestId(/^choice-group-/).map((g) => String(g.props.testID).slice(13));

it('players, then every battlefield (yours, then in turn order), then the rest; each its own heading and cards, in the order given', () => {
  const { t, of } = table();
  const answer = ask(t, [of[3][0], of[1][2], of[1][1], 's9', of[1][0], of[0][0], of[2][0], 'p1', 'p0', of[0][2]]);
  expect(keys()).toEqual(['players', 'battlefield-0', 'battlefield-2', 'battlefield-1', 'battlefield-3', 'stack', 'graveyard-0', 'graveyard-1']);
  const ana = within(screen.getByTestId('choice-group-battlefield-1'));
  expect(ana.getByText("Ana's battlefield · 2")).toBeTruthy();
  expect(ana.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([expect.stringMatching(/^Ana \w+/), expect.stringMatching(/^Ana \w+/)]);
  expect(ana.queryByLabelText(/Cara|Dani|Gabo/)).toBeNull();
  for (const h of ['Players · 2', 'Your battlefield · 1', "Cara's battlefield · 1", 'On the stack · 1', 'Your graveyard · 1']) expect(screen.getByText(h)).toBeTruthy();
  // The heading says it: not again under each card. A tap picks the card itself, read large in its own group.
  expect(screen.queryByTestId(/^choice-where-/)).toBeNull();
  fireEvent.press(ana.getAllByRole('button')[0]);
  expect(ana.getAllByRole('button')).toHaveLength(3);
  fireEvent.press(screen.getByText('Confirm (1)'));
  expect(answer).toHaveBeenCalledWith([of[1][1]]);
});

it('all of it one player\'s: as it was, no heading, the place under each card', () => {
  const { t, of } = table();
  ask(t, [of[1][0], of[1][1]]);
  expect(keys()).toEqual([]);
  expect(screen.getByTestId(`choice-where-${of[1][0]}`)).toHaveTextContent("Ana's battlefield");
});

it('a creature someone took is on the battlefield of who controls it', () => {
  const { t, of } = table();
  const took = { ...t, cards: { ...t.cards, [of[1][0]]: { ...t.cards[of[1][0]], controller: 0 } } };
  ask(took, [of[1][0], of[1][1]]);
  expect(keys()).toEqual(['battlefield-0', 'battlefield-1']);
});

it('a pile of identical tokens stays one card; the heading counts all of it', () => {
  const { t, of } = table();
  const made = apply(t, { type: 'token_create', seat: 1, count: 3, def: { ...def('Soldier'), id: 'token:s', isToken: true } } as never);
  const tokens = made.players[1].zones.battlefield.filter((x) => made.cards[x].isToken);
  ask({ ...made, rules: { ...(t.rules as object), overlay: { damage: {}, pumps: [] } } as never }, [of[0][0], ...tokens]);
  expect(screen.getByText("Ana's battlefield · 3")).toBeTruthy();
  expect(within(screen.getByTestId('choice-group-battlefield-1')).getAllByRole('button')).toHaveLength(1);
});

it('a face-down creature of another player keeps its back in its group', () => {
  const { t, of } = table();
  const id = of[1][0], name = t.defs[t.cards[id].defId].name;
  ask({ ...t, cards: { ...t.cards, [id]: { ...t.cards[id], faceDown: true } } }, [of[0][0], id]);
  expect(keys()).toEqual(['battlefield-0', 'battlefield-1']);
  expect(screen.queryByText(name)).toBeNull();
  expect(screen.queryByLabelText(new RegExp(name))).toBeNull();
});

it('Spanish', async () => {
  await i18n.changeLanguage('es');
  const { t, of } = table();
  ask(t, ['p0', 'p1', of[0][0], of[1][0]]);
  for (const h of ['Jugadores · 2', 'Tu campo · 1', 'Campo de Ana · 1']) expect(screen.getByText(h)).toBeTruthy();
});

it('SPEED: picking does not work the groups out again', () => {
  const { t, of } = table();
  const spy = jest.spyOn(groupsOf, 'choiceGroups');
  ask(t, [of[0][0], of[1][0], of[2][0]], { max: 3 });
  const n = spy.mock.calls.length;
  expect(n).toBe(1);
  for (const x of [of[0][0], of[1][0]]) fireEvent.press(screen.getByLabelText(new RegExp(`^${t.defs[t.cards[x].defId].name}`)));
  expect(spy.mock.calls.length).toBe(n);
});

it('targets changed by hand: the same division', () => {
  const { t } = table();
  const item = { id: 's1', kind: 'spell', controller: 0, text: 'Shock', source: { name: 'Shock' }, targets: { t0: [] } };
  const act = jest.fn(() => true);
  const rules = { act, snap: { stack: { items: [item, { ...item, id: 's9', controller: 1, text: 'Big Spell' }] } } };
  render(<StackByHandSheet state={t} rules={rules as never} id="s1" onClose={() => {}} />);
  expect(screen.getAllByTestId(/^target-group-/).map((g) => g.props.testID)).toEqual(['players', 'battlefield-0', 'battlefield-2', 'battlefield-1', 'battlefield-3', 'stack'].map((k) => `target-group-${k}`));
  fireEvent.press(within(screen.getByTestId('target-group-battlefield-2')).getAllByRole('button')[0]);
  fireEvent.press(screen.getByText(en.table.byHand.saveTargets));
  expect(act).toHaveBeenCalledWith(expect.objectContaining({ event: expect.objectContaining({ targets: { t0: [{ iid: t.players[2].zones.battlefield[0] }] } }) }));
});
