/**
 * "Floating mana from a signet is freezing the app" (Gabo's phone, 2026-12-28). Nothing loops: a sheet never came. A
 * Signet's own {1} is asked for on the pay sheet, opened from the Mana sheet (or from the {T} picker) while that one was
 * still up or fading out. An iPhone drops such a sheet and React Native never asks for it again (iosModal.tsx), so the
 * payment stayed open unseen: every later pay sheet and every question waited behind it.
 *
 * The real board and hook, with sheets as an iPhone presents them.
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

import { dropped, freshScreen } from './iosModal';

const card = (name: string, typeLine: string, oracleText: string, manaCost: string, manaValue = 0, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const FOREST = card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', '');
const SIGNET = card('Twin Signet', 'Artifact', '{1}, {T}: Add {R}{G}.', '{2}', 2);
const BEAR = card('Big Bear', 'Creature — Bear', '', '{3}{G}', 4, ['4', '4']);
const ALL = [FOREST, SIGNET, BEAR];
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
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const payIt = () => fireEvent.press(screen.getByText(/^Tap 1 and /));

it("from the Mana sheet: the Signet's {1} is asked for on a sheet that comes up, and the next pay sheet comes too", () => {
  const p = phone(['Forest', 'Forest', 'Forest', 'Twin Signet'], ['Big Bear']);
  act(() => { p.r().openManaSheet(true); });
  p.wait();
  fireEvent.press(screen.getByLabelText(/^Twin Signet · /));
  p.wait();
  expect(p.r().payAsk).toMatchObject({ kind: 'activate', total: 1 });
  payIt();
  p.wait();
  expect(p.pool()).toEqual({ R: 1, G: 1 });
  // The mana floats; a spell it pays for only in part opens the pay sheet.
  act(() => { p.r().castOrActivate({ kind: 'cast', iid: p.inHand[0] }); });
  p.wait();
  fireEvent.press(screen.getByText(/^Tap 2 and /));
  p.wait();
  expect(p.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Big Bear']);
  expect(p.pool()).toEqual({});
  expect(dropped.n).toBe(0);
});

it('from the picker of a card with {T} abilities: the same', () => {
  const p = phone(['Forest', 'Twin Signet']);
  act(() => { p.r().pickTap(p.onField[1]); });
  p.wait();
  fireEvent.press(screen.getByLabelText(/Add/));
  p.wait();
  payIt();
  p.wait();
  expect(p.pool()).toEqual({ R: 1, G: 1 });
  expect(dropped.n).toBe(0);
});

it('floating mana that pays the {1}: the Mana sheet stays, no pay sheet', () => {
  const p = phone(['Forest', 'Twin Signet']);
  act(() => { p.r().openManaSheet(true); });
  p.wait();
  fireEvent.press(screen.getByLabelText(/^Forest · /));
  fireEvent.press(screen.getByLabelText(/^Twin Signet · /));
  p.wait();
  expect(p.pool()).toEqual({ R: 1, G: 1 });
  expect(p.r().manaSheet).toBe(true);
});

it("a second Signet paid with the first one's mana: which of the two pays is asked at once, not behind the Mana sheet", () => {
  const p = phone(['Forest', 'Twin Signet', 'Twin Signet']);
  act(() => { p.r().openManaSheet(true); });
  p.wait();
  fireEvent.press(screen.getByLabelText(/^Forest · /));
  fireEvent.press(screen.getByLabelText(/^Twin Signet ×2 · /));
  p.wait();
  fireEvent.press(screen.getByLabelText(/^Twin Signet · /));
  p.wait();
  expect(p.r().snap.private['0']!.question!.text).toMatch(/keep which mana floating/);
  expect(p.r().promptBlocked).toBe(false);
  expect(screen.getByTestId('prompt-minimise')).toBeTruthy(); // the question's own sheet
  expect(dropped.n).toBe(0);
});
