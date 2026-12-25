/** The board as a list (BoardList): optional, remembered on the phone, and a tap on a row does what a tap on the card does. */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({ getItemAsync: async (k: string) => mockStore.get(k) ?? null, setItemAsync: async (k: string, v: string) => { mockStore.set(k, v); } }));
jest.mock('@/components/table/DragLayer', () => ({ DragProvider: ({ children }: { children: unknown }) => children, DraggableCard: ({ children }: { children: unknown }) => children, useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }) }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, { testID: 'drawn-table' }, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: ({ iid }: { iid: string }) => require('react').createElement(require('react-native').Text, { testID: 'open-card' }, iid) }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { apply } from '@/game';
import { boardRows } from '@/components/table/BoardList';
import { type BoardGame, TableBoard } from '@/components/table/GoldfishTable';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Bear: ['Creature — Bear', '', ['2', '2']], Rock: ['Artifact', ''], Secret: ['Creature — Spy', '', ['5', '5']] };
const table = () => new LiveTable(CARDS, [['Bear', 'Rock', 'Forest', 'Forest', 'Forest'], ['Bear', 'Secret']]).put(0, 'Rock', 'Forest', 'Bear', 'Forest', 'Forest').put(1, 'Bear', 'Secret');
const gameOf = (g: LiveTable): BoardGame => ({ state: g.t, log: [], canUndo: false, dispatch: () => true, undo: () => {} });
const show = async (g: LiveTable) => { const v = render(<TableBoard game={gameOf(g)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />); await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 500, width: 375, x: 0, y: 0 } } }); return v; };

it('rows: creatures, then the rest, then lands; equal lands are one row, a tapped one apart', () => {
  const g = table();
  g.t = apply(g.t, { type: 'tap', seat: 0, iids: [g.field('Forest')[0]], tapped: true } as never);
  expect(boardRows(g.t, 0).map((r) => [r.name, r.ids.length, r.tapped])).toEqual([['Bear', 1, false], ['Rock', 1, false], ['Forest', 1, true], ['Forest', 2, false]]);
});

it("an opponent's face-down card keeps its secret: no name, no real size", async () => {
  const g = table().act({ kind: 'start' });
  const id = g.field('Secret', 1)[0];
  g.t = { ...g.t, cards: { ...g.t.cards, [id]: { ...g.t.cards[id], faceDown: true } } };
  mockStore.set('table_board_as_list', '1');
  await show(g);
  const row = screen.getByTestId(`row-${id}`);
  expect(row.props.accessibilityLabel).not.toMatch(/Secret|Spy|5\/5/);
});

it('the drawn table is the default; the menu shows the list, and the phone remembers it', async () => {
  mockStore.clear();
  const g = table().act({ kind: 'start' });
  const v = await show(g);
  expect(screen.getAllByTestId('drawn-table')).toHaveLength(2);
  expect(screen.queryByTestId('board-list')).toBeNull();
  fireEvent.press(screen.getByLabelText('More'));
  await act(async () => { fireEvent.press(screen.getByText('Show the board as a list')); });
  expect(screen.getByTestId('board-list')).toBeTruthy();
  expect(screen.queryByTestId('drawn-table')).toBeNull();
  v.unmount();
  await show(g);
  expect(screen.getByTestId('board-list')).toBeTruthy();
  const bear = g.field('Bear')[0];
  expect(screen.getByTestId(`row-${bear}`).props.accessibilityLabel).toMatch(/^Bear, 2\/2/);
  fireEvent(screen.getByTestId(`row-${bear}`), 'longPress');
  expect(screen.getByTestId('open-card').props.children).toBe(bear);
  await act(async () => { fireEvent.press(screen.getByTestId('list-to-table')); });
  expect(screen.getAllByTestId('drawn-table')).toHaveLength(2);
  expect(mockStore.get('table_board_as_list')).toBe('0');
});
