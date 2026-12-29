/**
 * Suspect 6: a tablet in landscape, a pile of attackers sent and being counted: how many "Attack with n" buttons are on
 * the screen? In portrait the pile's bar takes the place of the main one.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (iid: string) => void }) => require('react').createElement(require('react-native').Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: () => {}, glide: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { fireEvent, screen } from '@testing-library/react-native';

import { groupOf } from '@/game/tokenGroups';
import { suspectPhone } from '../../../helpers/suspectPhone';
import { JudgeTable, type Spec } from '../../rules/judgeSimTable';

jest.setTimeout(180_000);
const CARDS: Record<string, Spec> = { Soldier: ['Creature — Soldier', '{W}', ['1', '1'], ''] };

/** The buttons that say "Attack with n" once one of a pile of four has been sent at Ana. */
async function sendButtons(width: number, height: number, lane = true) {
  const dims = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width, height, scale: 2, fontScale: 1 });
  const names = () => screen.getAllByRole('button').filter((b) => /^Attack with \d$/.test(textOf(b))).map((b) => String(b.props.testID ?? 'the main button'));
  try {
    const t = new JudgeTable(CARDS, [0, 1, 2].map((seat) => ({ battlefield: [...(seat ? [] : Array(4).fill('Soldier')), 'Forest'], hand: ['Forest'] })));
    // (Four tokens that have been there since before this turn.)
    const four = t.find(0, 'Soldier');
    t.engine.state = { ...t.t, cards: { ...t.t.cards, ...Object.fromEntries(four.map((i) => [i, { ...t.t.cards[i], isToken: true }])) } };
    expect(groupOf(t.t, four[0])).toHaveLength(4);
    const p = suspectPhone(t);
    await p.settle(width > height ? width - 204 : width, height - (lane ? 170 : 30));
    p.askAttackers();
    expect(!!screen.queryByTestId('combat-lane')).toBe(lane);
    fireEvent.press(screen.getByTestId(`card-${four[0]}`));
    if (!lane) return names();
    fireEvent.press(screen.getByTestId('lane-place-p1'));
    expect(screen.getByTestId('pile-bar')).toBeTruthy();
    fireEvent.press(screen.getByTestId('pile-more'));
    expect(screen.getByTestId('pile-count')).toHaveTextContent(/2 of 4/);
    return names();
  } finally { dims.mockRestore(); }
}
const textOf = (n: unknown): string => (typeof n === 'string' ? n : ((n as { children?: unknown[] }).children ?? []).map(textOf).join(''));

it('a tablet in portrait: one button sends the attack', async () => {
  expect(await sendButtons(820, 1180)).toEqual(['pile-go']);
});

// (Failed until 2026-12-29, step 10 of the menus.) The pile's bar is drawn over the table's foot with its own send button while the right
// column keeps the main one.
it('a tablet in landscape: one button sends the attack', async () => {
  expect(await sendButtons(1180, 820)).toHaveLength(1);
});

// (There the two boards lie side by side and the lane never opens, so its pile bar is never drawn.)
it('a phone held sideways: one button sends the attack', async () => {
  expect(await sendButtons(844, 390, false)).toHaveLength(1);
});
