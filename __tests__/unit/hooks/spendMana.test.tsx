/**
 * More mana floating than a cost takes (118.3a): "leave a 'you will have' mana but the tap should be the one you are spending"
 * (Gabo's phone, 2026-12-28). A tap on mana in a payment spends it; what stays is written under it and follows every tap.
 */
jest.mock('react-native/Libraries/Modal/Modal', () => require('./iosModal'));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children }: { children: unknown }) => children,
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine, type RulesControls } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import i18n from '@/services/i18n';

import { dropped, freshScreen } from './iosModal';

const card = (name: string, typeLine: string, oracleText: string, manaCost: string, manaValue = 0, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const FOREST = card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');
const SIGNET = card('Twin Signet', 'Artifact', '{1}, {T}: Add {R}{G}.', '{2}', 2);
const RELIC = card('Dear Relic', 'Artifact', '{2}, {T}: Add {R}{G}.', '{2}', 2);
const BEAR = card('Big Bear', 'Creature — Bear', '', '{3}{G}', 4, ['4', '4']);
const ALL = [FOREST, SIGNET, RELIC, BEAR];
const DECK: TableDeck = { deckId: 'd', name: 'D', commanders: [], library: ALL.map((def) => ({ def, quantity: 12 })) };
const catalog = buildCatalog([{ seat: 0, defs: ALL }], {});
const none = async () => [];
const exit = () => {};

function phone(field: string[], hand: string[] = []) {
  let game!: BoardGame, rules!: RulesControls;
  function Phone() {
    const e = useRulesEngine(useGoldfish(DECK, 'You'), catalog);
    game = e.game;
    rules = e.rules!;
    return <TableBoard game={e.game} deck={DECK} onExit={exit} searchTokens={none} rules={e.rules} />;
  }
  render(<Phone />);
  const wait = (ms = 1000) => act(() => { jest.advanceTimersByTime(ms); });
  act(() => { game.dispatch({ type: 'keep', seat: 0 }); });
  const taken = new Set<string>();
  const put = (names: string[], to: 'battlefield' | 'hand') => {
    const iids = names.map((n) => { const i = game.state.players[0].zones.library.find((x) => game.state.cards[x].defId === n && !taken.has(x))!; taken.add(i); return i; });
    act(() => { game.dispatch({ type: 'move', seat: 0, iids, to }); });
    return iids;
  };
  const onField = put(field, 'battlefield'), inHand = put(hand, 'hand');
  wait();
  return { onField, inHand, wait, r: () => rules, pool: () => rules.snap.pool?.['0'] ?? {} };
}

beforeEach(() => { jest.useFakeTimers(); freshScreen(); jest.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(async () => { await i18n.changeLanguage('en'); jest.useRealTimers(); jest.restoreAllMocks(); });


/** {R}{G} floating from a Signet, twice when `n` is 2, then what costs mana is used from the Mana sheet. */
function floating(field: string[], n = 1) {
  const p = phone([...Array(n).fill('Forest'), ...Array(n).fill('Twin Signet'), ...field], ['Big Bear']);
  act(() => { p.r().openManaSheet(true); });
  p.wait();
  for (let k = 0; k < n; k++) {
    const row = (name: string) => p.r().floatSources().find((s) => s.name === name)!;
    act(() => { p.r().floatMana(row('Forest')); });
    act(() => { p.r().floatMana(row('Twin Signet')); });
    if (p.r().snap.pending) act(() => { p.r().act({ kind: 'answer', seat: 0, answer: ['G'] }); });
  }
  p.wait();
  return p;
}
const use = (p: ReturnType<typeof phone>, name: string) => { act(() => { p.r().floatMana(p.r().floatSources().find((s) => s.name === name)!); }); p.wait(); };
const tap = (id: string) => fireEvent.press(screen.getByTestId(`spend-${id}`));
const on = (id: string) => screen.getByTestId(`spend-${id}`).props.accessibilityState.selected;
const left = () => { const w = require('@testing-library/react-native').within(screen.getByTestId('will-have')); return ['white', 'blue', 'black', 'red', 'green'].flatMap((c) => w.queryAllByLabelText(c).map(() => c)); };
const confirm = () => screen.getByRole('button', { name: 'Confirm' });

it('{1} with {R}{G} floating: the mana tapped is the mana spent, and what stays is said', () => {
  const p = floating(['Dear Relic', 'Twin Signet']);
  expect(p.pool()).toEqual({ R: 1, G: 1 });
  use(p, 'Twin Signet');
  // (The line on the table and the sheet, in the same words.)
  expect(screen.getAllByText('Twin Signet — spend which floating mana?').length).toBeGreaterThan(0);
  expect(screen.queryByText(/keep/i)).toBeNull();
  expect(screen.getByText('Tap the mana you spend: 0 of 1')).toBeTruthy();
  expect(screen.getByText('You will have:')).toBeTruthy();
  expect(left()).toEqual(['red', 'green']);
  // Nothing to confirm before the cost is covered.
  fireEvent.press(confirm());
  expect(p.r().snap.pending).toBeTruthy();
  tap('R0');
  expect(screen.getByText('Tap the mana you spend: 1 of 1')).toBeTruthy();
  expect(left()).toEqual(['green']);
  // Another mind: the other one instead, and taken back.
  tap('G0');
  expect([on('R0'), on('G0')]).toEqual([false, true]);
  expect(left()).toEqual(['red']);
  tap('G0');
  expect(left()).toEqual(['red', 'green']);
  tap('R0');
  fireEvent.press(confirm());
  p.wait();
  // {R} spent, {G} kept, {R}{G} made.
  expect(p.pool()).toEqual({ R: 1, G: 2 });
  expect(p.r().snap.pending).toBeFalsy();
  expect(dropped.n).toBe(0);
});

it('{2} with {R}{R}{G}{G} floating: two taps, the count and the rest follow', () => {
  const p = floating(['Dear Relic'], 2);
  expect(p.pool()).toEqual({ R: 2, G: 2 });
  use(p, 'Dear Relic');
  tap('R0');
  expect(screen.getByText('Tap the mana you spend: 1 of 2')).toBeTruthy();
  expect(confirm().props.accessibilityState?.disabled ?? true).toBe(true);
  tap('R1');
  expect(left()).toEqual(['green', 'green']);
  fireEvent.press(confirm());
  p.wait();
  expect(p.pool()).toEqual({ R: 1, G: 3 });
});

it('Cancel: nothing is spent and nothing is tapped', () => {
  const p = floating(['Dear Relic', 'Twin Signet']);
  use(p, 'Twin Signet');
  tap('R0');
  fireEvent.press(screen.getByRole('button', { name: /^Cancel/ }));
  p.wait();
  expect(p.pool()).toEqual({ R: 1, G: 1 });
  expect(p.r().snap.pending).toBeFalsy();
});

it('floating mana that covers only part of a cost: all of it goes, the pay sheet asks for the rest, nothing to choose', () => {
  const p = floating(['Forest', 'Forest']);
  act(() => { p.r().openManaSheet(null); });
  p.wait();
  act(() => { p.r().castOrActivate({ kind: 'cast', iid: p.inHand[0] }); });
  p.wait();
  expect(screen.queryByTestId('will-have')).toBeNull();
  fireEvent.press(screen.getByText(/^Tap 2 and /));
  p.wait();
  expect(p.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Big Bear']);
  expect(p.pool()).toEqual({});
});

it('a phone from before answers which way to keep, by its place in the list, and is understood', () => {
  const p = floating(['Dear Relic', 'Twin Signet']);
  use(p, 'Twin Signet');
  const q = p.r().snap.private['0']!.question as { options: string[]; text: string };
  expect(q.text).toMatch(/keep which mana floating/);
  act(() => { p.r().act({ kind: 'answer', seat: 0, answer: q.options.indexOf('{G}') }); });
  expect(p.pool()).toEqual({ R: 1, G: 2 });
});

it('mana that does not pay it is refused, and the question stays', () => {
  const p = floating(['Dear Relic', 'Twin Signet']);
  use(p, 'Twin Signet');
  for (const bad of [[], ['W'], ['R', 'G']]) act(() => { p.r().act({ kind: 'answer', seat: 0, answer: bad }); });
  expect(p.r().snap.pending).toBeTruthy();
  expect(p.pool()).toEqual({ R: 1, G: 1 });
});

it('in Spanish', async () => {
  await act(async () => { await i18n.changeLanguage('es'); });
  const p = floating(['Dear Relic', 'Twin Signet']);
  use(p, 'Twin Signet');
  expect(screen.getAllByText('Twin Signet: ¿qué maná flotante gastas?').length).toBeGreaterThan(0);
  expect(screen.getByText('Toca el maná que gastas: 0 de 1')).toBeTruthy();
  expect(screen.getByText('Te quedará:')).toBeTruthy();
});
