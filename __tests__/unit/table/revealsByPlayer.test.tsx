/**
 * The sheet of cards everyone was shown, by whose they are ("exile the top card of each player's library"), on a phone:
 * headings, order, long names, both languages; and the question that follows says whose each card is.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react-native';
import i18n from 'i18next';

import { QuestionPrompt } from '@/components/table/RulesPanel';
import { RevealEntry, RevealSheet, revealBetween, showsReveal } from '@/components/table/reveals';
import { createTable, type CardDef, type TableDeck, type TableState } from '@/game';
import { withActor } from '@/game/describe';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { fixedRolls } from '@/game/actions';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { buildCatalog } from '@/rules/engine/catalog';
import { rulesPlug } from '@/rules/engine/server';
import type { Question } from '@/rules/stack/resolve';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
afterEach(async () => { await i18n.changeLanguage('en'); });

const LONG = 'The Extraordinarily Long-Winded Archivist of the Seventh Tower // A Name Longer Still';
const card = (name: string): CardDef => ({ id: name, name, typeLine: 'Artifact', oracleText: `${name} text.`, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost: '{1}', manaValue: 1 });
const NAMES = ['Gabo', 'Ana', 'Cara', 'Dani'];
const TOPS = ['Gabo Cup', LONG, 'Cara Key', 'Dani Bell'];
const table = (n = 4): TableState => createTable(TOPS.slice(0, n).map((c, i) => ({ name: NAMES[i], deck: { deckId: `d${i}`, name: 'd', commanders: [], library: [{ def: card(c), quantity: 3 }] } })));
const tops = (t: TableState, seat: number, k = 1) => t.players[seat].zones.library.slice(0, k);
type Group = { seat: number; how: 'revealed' | 'exiled' | 'milled'; iids: string[] };
/** The state with what the engine says it showed. `seats`: the turn order. */
const told = (t: TableState, groups: Group[] | undefined, seats = t.players.map((p) => p.seat)): TableState =>
  ({ ...t, seq: t.seq + 5, rules: { v: 1, stack: { items: [], seats }, ...(groups ? { shownBy: { n: 1, groups: groups.map((g) => ({ by: g.seat, ...g })) } } : {}) } as never });
const revealOf = (t: TableState, groups: Group[], seats?: number[]) => revealBetween(told(t, undefined, seats), { ...told(t, groups, seats), seq: t.seq + 9 })!;
const headings = () => screen.getAllByTestId(/^reveal-group-/).map((g) => g.props.testID);
const sheet = (r: ReturnType<typeof revealOf>) => render(<RevealSheet reveal={r} visible onClose={() => {}} onDismiss={() => {}} />);

it('four players: yours first as "You", then each opponent by name in turn order, each with their own cards', () => {
  const t = table();
  const groups: Group[] = [3, 0, 2, 1].map((seat) => ({ seat, how: 'exiled', iids: tops(t, seat, seat === 3 ? 2 : 1) }));
  sheet(revealOf(t, groups, [0, 2, 1, 3])); // turn order as this phone's seat numbers have it
  expect(headings()).toEqual(['reveal-group-exiled-0', 'reveal-group-exiled-2', 'reveal-group-exiled-1', 'reveal-group-exiled-3']);
  expect(screen.getByText('5 cards exiled from libraries, 4 players')).toBeTruthy();
  expect(screen.getByText('You: exiled from your library · 1')).toBeTruthy();
  expect(screen.getByText('Dani: exiled from their library · 2')).toBeTruthy();
  const ana = within(screen.getByTestId('reveal-group-exiled-1'));
  expect(ana.getByTestId(`revealed-${tops(t, 1)[0]}`)).toBeTruthy();
  expect(ana.queryByTestId(`revealed-${tops(t, 0)[0]}`)).toBeNull();
  // A tap reads it large inside its own group.
  fireEvent.press(ana.getByTestId(`revealed-${tops(t, 1)[0]}`));
  expect(ana.getAllByText(`${LONG} text.`).length).toBeGreaterThan(0);
  expect(screen.queryByText(/You revealed/)).toBeNull();
});

it('revealed and milled say so; in Spanish too; two players and three', async () => {
  const two = table(2), three = table(3);
  const a = sheet(revealOf(two, [0, 1].map((seat) => ({ seat, how: 'revealed', iids: tops(two, seat) }))));
  expect(screen.getByText('You revealed · 1')).toBeTruthy();
  expect(screen.getByText('Ana revealed · 1')).toBeTruthy();
  a.unmount();
  await i18n.changeLanguage('es');
  const b = sheet(revealOf(two, [0, 1].map((seat) => ({ seat, how: 'exiled', iids: tops(two, seat) }))));
  expect(screen.getByText('Tú: exiliadas de tu biblioteca · 1')).toBeTruthy();
  expect(screen.getByText('Ana: exiliadas de su biblioteca · 1')).toBeTruthy();
  b.unmount();
  sheet(revealOf(three, [0, 1, 2].map((seat) => ({ seat, how: 'milled', iids: tops(three, seat, 2) }))));
  expect(screen.getByText('6 cartas molidas, 3 jugadores')).toBeTruthy();
  expect(screen.getByText('Tú moliste · 2')).toBeTruthy();
  expect(screen.getByText('Cara molió · 2')).toBeTruthy();
});

it('one player\'s reveal reads as before, with no headings; the notice of several says how many players', () => {
  const t = table(2);
  const one = sheet(revealOf(t, [{ seat: 1, how: 'revealed', iids: tops(t, 1, 2) }]));
  expect(screen.getByText('Ana revealed 2 cards')).toBeTruthy();
  expect(screen.queryByText('Ana revealed · 2')).toBeNull();
  one.unmount();
  const r = revealOf(t, [0, 1].map((seat) => ({ seat, how: 'revealed', iids: tops(t, seat) })));
  render(<RevealEntry reveal={r} onOpen={() => {}} onDismiss={() => {}} />);
  expect(screen.getByText('2 cards revealed, 2 players')).toBeTruthy();
});

it('the log lines that open it: exiled cards as well as revealed ones', () => {
  const t = table(2);
  const r = revealOf(t, [0, 1].map((seat) => ({ seat, how: 'exiled', iids: tops(t, seat) })));
  const at = r.seqTo;
  expect(showsReveal(r, { seq: at, text: 'Dani Bell → exile (Dani)' })).toBe(true);
  expect(showsReveal(r, { seq: at, text: 'Drew a card' })).toBe(false);
  expect(showsReveal(r, { seq: at + 1, text: 'Dani Bell → exile' })).toBe(false);
});

/** The question's sheet on a phone of a table of three; `question` from the table's cards. */
function ask(make: (t: TableState) => Question) {
  const deck: TableDeck = { deckId: 'd', name: 'X', commanders: [], library: [{ def: card(TOPS[0]), quantity: 40 }] };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'Gabo'), buildCatalog([{ seat: 0, defs: [card(TOPS[0])] }], {})));
  act(() => { h.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  const rules = h.result.current.rules!, whole = table(3), question = make(whole);
  // As the view has it: the libraries are placeholders, the cards asked about are known by id.
  const state = { ...whole, players: whole.players.map((p) => ({ ...p, zones: { ...p.zones, library: p.zones.library.map((_, i) => `?${p.seat}-${i}`) } })) };
  const answers: unknown[] = [];
  const snap = { ...rules.snap, stack: { ...rules.snap.stack, seats: [0, 1, 2] }, pending: { kind: 'resolve', seat: 0, text: question.text } as never, private: { '0': { question } } };
  render(<QuestionPrompt state={state} rules={{ ...rules, snap, act: ((a: { answer?: unknown }) => { answers.push(a.answer); return true; }) as never }} />);
  return { answers, whole };
}

it('the question divides the cards by owner and lists the others by player', () => {
  const { whole, answers } = ask((t) => ({ kind: 'choose_objects', seat: 0, among: [tops(t, 0)[0], tops(t, 1)[0]], min: 0, max: 2, text: 'Gabo: cast any of them now without paying?', revealed: ['Forest', 'Island'],
    shownBy: [{ seat: 2, how: 'exiled', names: ['Forest'] }, { seat: 0, how: 'exiled', names: ['Island'] }] }));
  expect(within(screen.getByTestId('choice-group-cards-0')).getByText('Your cards · 1')).toBeTruthy();
  expect(within(screen.getByTestId('choice-group-cards-1')).getByText("Ana's cards · 1")).toBeTruthy();
  expect(screen.getAllByTestId(/^told-/).map((x) => x.props.testID)).toEqual(['told-exiled-0', 'told-exiled-2']);
  expect(screen.getByText('You: exiled from your library: Island')).toBeTruthy();
  expect(screen.getByText('Cara: exiled from their library: Forest')).toBeTruthy();
  expect(screen.queryByText(/Revealed so far/)).toBeNull();
  // Picked by its id.
  fireEvent.press(screen.getByLabelText(`${LONG}, Ana's card`));
  fireEvent.press(screen.getByText('Confirm (1)'));
  expect(answers).toEqual([[tops(whole, 1)[0]]]);
});

it('an older table server sends only the names: shown as before; your own cards alone need no owner', () => {
  const { whole } = ask((t) => ({ kind: 'choose_objects', seat: 0, among: tops(t, 0, 2), min: 0, max: 2, text: 'Gabo: choose any of these', revealed: ['Forest'] }));
  expect(screen.getByText('Revealed so far: Forest')).toBeTruthy();
  expect(screen.getByTestId(`choice-where-${tops(whole, 0)[0]}`)).toHaveTextContent('');
});

it('the shared table\'s log says whose card it was when another player\'s action showed it', () => {
  // Gabo's free sorcery: each player exiles from the top of their library until a card that isn't a land.
  const surge = { ...card('Lab Surge'), typeLine: 'Sorcery', manaCost: '{0}', manaValue: 0 };
  const defs = [surge, card(LONG)];
  const records = { x: { name: 'Lab Surge', faces: [{ name: 'Lab Surge', abilities: [{ kind: 'spell', effects: [{ kind: 'reveal_until', who: 'each_player', until: { quantifier: 'a', noun: 'card', notTypes: ['land'] }, to: 'exile', rest: 'exile' }] }] }] } } as never;
  const e = TableEngine.create(defs.map((def, i) => ({ name: NAMES[i], deck: { deckId: `d${i}`, name: 'd', commanders: [], library: [{ def, quantity: 40 }] } })), () => 0.4, rulesPlug(buildCatalog(defs.map((d, seat) => ({ seat, defs: [d] })), records), fixedRolls(20, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  const lines: { actor: number | string; text: string }[] = [];
  const send = (seat: number, action: unknown) => {
    const m = e.handle(seat, { kind: 'rules', action } as never).messages.get(seat) as ServerMessage & { lines?: { actor: number; text: string }[]; reason?: string };
    expect(m.reason).toBeUndefined();
    lines.push(...(m.lines ?? []));
  };
  send(0, { kind: 'start', flow: 'auto' });
  const snap = () => e.state.rules as unknown as { stack: { items: unknown[]; priority: number }; pending?: unknown };
  for (let i = 0; i < 12 && e.state.step !== 'main1'; i++) send(snap().stack.priority, { kind: 'pass', seat: snap().stack.priority });
  send(0, { kind: 'cast', seat: 0, iid: e.state.players[0].zones.hand[0], pay: { self: true } });
  for (let i = 0; i < 6 && snap().stack.items.length; i++) send(snap().stack.priority, { kind: 'pass', seat: snap().stack.priority });
  // Whoever's pass it resolved on, a line about the other player's card names them.
  const shown = lines.filter((l) => /^Revealed|→ exile/.test(l.text)).map((l) => withActor(l.text, NAMES[Number(l.actor)], NAMES));
  expect(shown).toHaveLength(4);
  for (const l of shown) expect(l).toMatch(l.includes('Lab Surge') ? /^Gabo: |\(Gabo\)$/ : /^Ana: |\(Ana\)$/);
});
