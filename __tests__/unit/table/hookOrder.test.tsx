/**
 * Turning the phone or the tablet, and the board as a list: the table calls its hooks in the same order throughout. React says
 * so on the console when it doesn't, and what the table remembers is then in the wrong places. (React Native's own screen-size
 * hook, not a mock: helpers/screenSize.)
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => {} }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children }: { children: unknown }) => children,
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: () => {}, glide: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { act, fireEvent, screen } from '@testing-library/react-native';

import { firstSize, screenSize } from '../../helpers/screenSize';
import { suspectPhone } from '../../helpers/suspectPhone';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

jest.setTimeout(180_000);
const CARDS: Record<string, Spec> = { Bear: ['Creature — Bear', '{G}', ['2', '2'], ''] };
const SIZES: [string, number, number][] = [['a phone', 390, 844], ['it turned', 844, 390], ['a tablet', 820, 1180], ['it turned', 1180, 820], ['a small phone', 320, 568]];
afterEach(firstSize);

it('turned and turned back, with the board drawn and as a list, before a combat and in one: the same hooks in the same order', async () => {
  const said: string[] = [];
  const spy = jest.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { said.push(a.map(String).join(' ')); });
  screenSize(390, 844);
  const t = new JudgeTable(CARDS, [{ battlefield: ['Bear', 'Bear'], hand: ['Forest'] }, { battlefield: ['Bear'], hand: ['Forest'] }]);
  const p = suspectPhone(t);
  await p.settle();
  const turnAbout = async () => {
    for (const list of [false, true, false]) {
      if (!!screen.queryByTestId('board-list') !== list) {
        if (list) { fireEvent.press(screen.getAllByLabelText('More')[0]); fireEvent.press(screen.getByText('Show the board as a list')); } else fireEvent.press(screen.getByTestId('list-to-table'));
        await act(async () => {});
      }
      expect(!!screen.queryByTestId('board-list')).toBe(list);
      for (const [, w, h] of SIZES) {
        screenSize(w, h);
        await p.settle(w > h ? w - 204 : w, h - 170);
        expect(!!screen.queryByTestId('right-column')).toBe(w > h);
      }
      screenSize(390, 844);
    }
  };
  await turnAbout();
  p.askAttackers();
  await turnAbout();
  spy.mockRestore();
  expect(said.filter((x) => /order of Hooks|Rendered (more|fewer) hooks/.test(x))).toEqual([]);
});
