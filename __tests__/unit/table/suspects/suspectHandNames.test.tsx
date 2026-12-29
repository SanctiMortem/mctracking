/**
 * Suspect 4: the open hand on the real table, its pictures arrived (the words that stand in for a picture are gone then):
 * is each card's name anywhere on the screen, as a label or as text? A card on the battlefield says its own.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
// (The cards' own touch layer and the hand's track are the real ones, over gestures and motion that do nothing.)
jest.mock('react-native-gesture-handler', () => {
  const chain = (): unknown => new Proxy({}, { get: () => () => chain() });
  return { Gesture: new Proxy({}, { get: () => () => chain() }), GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const { useRef } = require('react');
  return { __esModule: true, default: { View }, runOnJS: (f: unknown) => f, cancelAnimation: () => {}, withDecay: () => 0, withTiming: (v: unknown) => v, Easing: { bezier: () => 'e' }, useAnimatedStyle: (f: () => unknown) => f(), useAnimatedReaction: () => {}, useSharedValue: (v: unknown) => useRef({ value: v }).current };
});
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, tx: { value: 0 }, ty: { value: 0 }, fit: () => {}, keepAbove: () => {}, look: () => {} }), []),
  useCameraGestures: () => [], useCameraMoves: () => [], useCameraFingers: () => null,
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));

import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Image } from 'react-native';

import { type BoardGame, TableBoard } from '@/components/table/GoldfishTable';
import { LiveTable, type CardSpec } from '../../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Bear: ['Creature — Bear', '', ['2', '2']], Heal: ['Instant', 'You gain 5 life.'], Rock: ['Artifact', ''] };

/** Every picture on the screen has come. */
function picturesCome() { for (const i of screen.UNSAFE_queryAllByType(Image)) fireEvent(i, 'load'); }

async function board() {
  const g = new LiveTable(CARDS, [['Bear', 'Heal', 'Rock'], ['Rock']]).put(0, 'Bear').act({ kind: 'start' });
  for (const d of Object.values(g.t.defs)) Object.assign(d, { imageSmall: `https://cards.test/${d.name}/small.jpg`, imageNormal: `https://cards.test/${d.name}/normal.jpg` });
  const game: BoardGame = { state: g.t, log: [], canUndo: false, dispatch: () => true, undo: () => {} };
  render(<TableBoard game={game} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />);
  await act(async () => {});
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 500, width: 375, x: 0, y: 0 } } });
  fireEvent.press(screen.getByLabelText('Zoom into your hand'));
  picturesCome();
  return g;
}

it('a card on the battlefield says its name', async () => {
  await board();
  expect(screen.getAllByLabelText(/^Bear/).length).toBeGreaterThan(0);
});

// (It failed until 2026-12-29: the words under a picture go when it comes, and the cards had no label.)
it('each card in the open hand says its name', async () => {
  const g = await board();
  expect(g.t.players[0].zones.hand.map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(expect.arrayContaining(['Heal', 'Rock']));
  const fan = screen.getByTestId('hand-fan');
  // The cards are there, each with its picture.
  expect(within(fan).UNSAFE_queryAllByType(Image).length).toBeGreaterThanOrEqual(2);
  const said = (name: string) => within(fan).queryAllByLabelText(new RegExp(name)).length + within(fan).queryAllByText(new RegExp(name)).length > 0;
  expect(['Heal', 'Rock'].filter((n) => !said(n))).toEqual([]);
});

it('a screen reader lifts a hand card, and hears which one is lifted; held, its menu opens', async () => {
  await board();
  const heal = () => within(screen.getByTestId('hand-fan')).getByLabelText(/^Heal/);
  expect(heal().props.accessibilityRole).toBe('button');
  expect(heal().props.accessibilityState).toEqual({ selected: false });
  fireEvent(heal(), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
  expect(heal().props.accessibilityState).toEqual({ selected: true });
  expect(screen.getByTestId('hand-card-buttons')).toBeTruthy();
  fireEvent(heal(), 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
  expect(screen.getAllByLabelText('Close').length).toBeGreaterThan(0);
});
