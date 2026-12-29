/**
 * The table's menus as the owner approved them on 28 December 2026 (docs/design/table-menus/BUILD_CONTRACT.md on the design
 * branch): what stands in each, in which order, with the rules engine on and off, and that each row still does its thing.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (iid: string) => void }) => require('react').createElement(require('react-native').Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, tx: { value: 0 }, ty: { value: 0 }, fit: () => {}, keepAbove: () => {}, look: () => {} }), []),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
import { cleanup, fireEvent, screen } from '@testing-library/react-native';

import { tableColors } from '@/components/table/Sheet';
import { defaultTheme } from '@/styles/themes';
import { flat, menuPhone, sheetRows } from '../../helpers/menuPhone';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const CARDS: Record<string, Spec> = {
  'Quiet Bear': ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  'Small Study': ['Sorcery', '{G}', null, 'Scry 2.'],
};
const table = (players = 3) => new JudgeTable(CARDS, Array.from({ length: players }, () => ({ battlefield: ['Forest', 'Forest', 'Quiet Bear'], hand: ['Quiet Bear', 'Small Study', 'Forest'] })));
const press = (text: string | RegExp) => fireEvent.press(screen.getByText(text));
/** The rows of the open sheet drawn in gold. */
const gold = () => screen.getAllByRole('button').filter((b) => flat(b.props.style).backgroundColor === tableColors(defaultTheme).accent && flat(b.props.style).minHeight === 46);

afterEach(cleanup);

describe('the library sheet', () => {
  const open = async (engine: boolean) => {
    const p = menuPhone(table(), { engine });
    await p.settle();
    fireEvent.press(screen.getByTestId('zones-button'));
    fireEvent.press(screen.getByLabelText(/^Library, \d+ cards/));
    return p;
  };
  test('engine on: looking first, then what the game does by itself under a heading, and nothing gold', async () => {
    const p = await open(true);
    expect(sheetRows()).toEqual(['Search', 'Look at the top…', '# By hand, when the game missed it', 'Draw 1', 'Draw…', 'Shuffle', 'Mill…', 'Exile the top card…', 'Play with the top card revealed']);
    expect(gold()).toHaveLength(0);
    const before = p.state().players[0].zones.hand.length;
    press('Draw 1');
    expect(p.state().players[0].zones.hand).toHaveLength(before + 1);
  });
  test('engine off: as it was, Draw 1 first and gold', async () => {
    await open(false);
    expect(sheetRows()).toEqual(['Draw 1', 'Draw…', 'Look at the top…', 'Search', 'Shuffle', 'Mill…', 'Play with the top card revealed']);
    expect(gold()).toHaveLength(1);
  });
});
