/**
 * The table on a tablet (shorter side 600 or more; the menus contract, step 10): sideways the rail is laid from the bottom,
 * upright a lifted hand card hides nothing of the bar. A phone, either way up, stays as it is.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (iid: string) => void }) => require('react').createElement(require('react-native').Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain = (): unknown => new Proxy({}, { get: () => () => chain() });
  return { Gesture: { Pan: () => chain() }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, tx: { value: 0 }, ty: { value: 0 }, fit: () => {}, keepAbove: () => {}, look: () => {} }), []),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/HandFan', () => ({
  HandFan: ({ state, seat, onSelect }: { state: { players: { zones: { hand: string[] } }[] }; seat: number; onSelect: (iid: string) => void }) => {
    const { Pressable, View } = require('react-native');
    const React = require('react');
    return React.createElement(View, { testID: 'hand-fan' }, state.players[seat].zones.hand.map((iid) => React.createElement(Pressable, { key: iid, testID: `fan-${iid}`, onPress: () => onSelect(iid) })));
  },
  LIFT_SCALE: 1, fanCardWidth: () => 100, liftScale: () => 1,
}));
import { cleanup, fireEvent, screen, within } from '@testing-library/react-native';

import { tableColors } from '@/components/table/Sheet';
import { defaultTheme } from '@/styles/themes';
import { flat, menuPhone } from '../../helpers/menuPhone';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

jest.setTimeout(180_000);
const CARDS: Record<string, Spec> = { 'Quiet Bear': ['Creature — Bear', '{1}{G}', ['2', '2'], ''] };
let dims: jest.SpyInstance;
async function at(width: number, height: number, engine = true) {
  dims = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width, height, scale: 2, fontScale: 1 });
  const t = new JudgeTable(CARDS, [0, 1].map(() => ({ battlefield: ['Forest', 'Forest', 'Forest'], hand: ['Quiet Bear', 'Forest'] })));
  const p = menuPhone(t, { engine });
  await p.settle();
  return { ...p, lift: () => { fireEvent.press(screen.getByLabelText('Zoom into your hand')); fireEvent.press(screen.getByTestId(`fan-${t.hand(0, 'Quiet Bear')}`)); } };
}
afterEach(() => { cleanup(); dims.mockRestore(); });

/** The buttons in a part of the screen, in order: the first words of each. */
const names = (testID: string) => within(screen.getByTestId(testID)).getAllByRole('button').map((b) => String(b.props.accessibilityLabel ?? within(b).queryAllByText(/./)[0]?.props.children).split(/[,:.]/)[0]);
const golds = (testID: string) => within(screen.getByTestId(testID)).getAllByRole('button').filter((b) => flat(b.props.style).backgroundColor === tableColors(defaultTheme).accent).map((b) => String(b.props.accessibilityLabel));

test('a tablet sideways: from the bottom up Mana, •••, Library, Graveyard, Exile', async () => {
  await at(1180, 820);
  expect(names('left-rail').reverse()).toEqual([expect.stringMatching(/mana/i), 'More', 'Library', 'Graveyard', 'Exile']);
  expect(flat(screen.getByTestId('left-rail').props.style).justifyContent).toBe('flex-end');
});
test('a phone sideways: as it was, from the top', async () => {
  await at(844, 390);
  expect(names('left-rail')).toEqual(['Library', 'Graveyard', 'Exile', 'More', expect.stringMatching(/mana/i)]);
  expect(flat(screen.getByTestId('left-rail').props.style).justifyContent).toBeUndefined();
});
test.each([[820, 1180], [744, 1133]])('a tablet upright (%i), a card lifted: nothing hides, and Cast is the only gold', async (w, h) => {
  const p = await at(w, h);
  const idle = names('bottom-bar');
  p.lift();
  const now = names('bottom-bar');
  expect(now.filter((x) => !['Cast', 'More for this card'].includes(x))).toEqual(idle);
  expect(now.slice(0, 5)).toEqual([expect.stringMatching(/^Your zones|^Zones/), 'More', expect.stringMatching(/mana/i), 'Cast', 'More for this card']);
  expect(now).toContain('End turn');
  expect(golds('bottom-bar')).toEqual(['Cast']);
});
test('a tablet upright, engine off: nothing hides either', async () => {
  const p = await at(820, 1180, false);
  const idle = names('bottom-bar');
  p.lift();
  expect(names('bottom-bar').filter((x) => !['Play', 'More for this card', 'Discard'].includes(x))).toEqual(idle);
  expect(golds('bottom-bar')).toEqual(['Play']);
});
test('a tablet sideways, a card lifted: Cast is the only gold', async () => {
  const p = await at(1180, 820);
  p.lift();
  expect(golds('right-column')).toEqual(['Cast']);
});
test('a phone upright, a card lifted: the bar gives its place, as before', async () => {
  const p = await at(390, 844);
  p.lift();
  expect(names('bottom-bar')).not.toContain('End turn');
  expect(names('bottom-bar')).not.toContain('More');
});
