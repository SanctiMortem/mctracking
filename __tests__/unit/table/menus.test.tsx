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

describe('the game menu', () => {
  const more = () => fireEvent.press(screen.getAllByLabelText('More')[0]);
  const host = { game: { rulesHost: true }, board: { onEnd: () => {}, visit: { id: 'm', here: true } as never } };
  const REPORT = 'Report a rules mistake';
  test('a host at a table game: ten rows; what you use on top, the ways out together at the end', async () => {
    const p = menuPhone(table(), host);
    await p.settle();
    more();
    expect(screen.getByText('Game menu')).toBeTruthy();
    expect(sheetRows()).toEqual(['Game log', 'The stack', 'Roll a die or flip a coin…', 'Show the board as a list', 'Animations and recap ›', 'Fix the game by hand ›', REPORT, 'Concede…', 'End the game…', 'Leave the table']);
  });
  test('a guest: the same ten; switching the engine off is not theirs', async () => {
    const p = menuPhone(table(), { ...host, game: { rulesHost: false } });
    await p.settle();
    more();
    expect(sheetRows()).toHaveLength(10);
    press('Fix the game by hand ›');
    expect(sheetRows()).toEqual(['Create a token…', 'Change many creatures at once…', 'Untap all', 'Discard at random']);
  });
  test('alone on this phone: no board show, no conceding; New game above Leave', async () => {
    const restart = jest.fn();
    const p = menuPhone(table(1), { game: { restart } });
    await p.settle();
    more();
    expect(sheetRows()).toEqual(['Game log', 'The stack', 'Roll a die or flip a coin…', 'Show the board as a list', 'Fix the game by hand ›', REPORT, 'New game', 'Leave the table']);
    press('New game');
    expect(restart).not.toHaveBeenCalled();
    expect(sheetRows()).toEqual(['Start a new game', 'Keep playing']);
  });
  test('against the computer: the board show and New game', async () => {
    const p = menuPhone(table(2), { game: { restart: () => {} } });
    await p.settle();
    more();
    // Only one of the two settings applies (nobody is away from a game on this phone): that one itself, no sheet for it.
    expect(sheetRows().map((r) => r.replace(/^Board show: .*/, 'Board show'))).toEqual(['Game log', 'The stack', 'Roll a die or flip a coin…', 'Show the board as a list', 'Board show', 'Fix the game by hand ›', REPORT, 'New game', 'Concede…', 'Leave the table']);
  });
  test('Fix the game by hand: every row does what it did', async () => {
    const t = table();
    const p = menuPhone(t, host);
    await p.settle();
    const fix = () => { more(); press('Fix the game by hand ›'); };
    fix();
    expect(screen.getByText('When the game got something wrong, or cannot read a card')).toBeTruthy();
    expect(sheetRows()).toEqual(['Create a token…', 'Change many creatures at once…', 'Untap all', 'Discard at random', 'Switch the rules engine off']);
    press('Untap all');
    expect(p.events).toEqual([{ type: 'untap_all', seat: 0 }]);
    expect(sheetRows()).toEqual([]);
    const hand = p.state().players[0].zones.hand.length;
    fix(); press('Discard at random');
    expect(p.state().players[0].zones.hand).toHaveLength(hand - 1);
    fix(); press('Create a token…');
    expect(screen.getByText('Create token')).toBeTruthy();
    fireEvent.press(screen.getAllByLabelText('Close')[0]);
    fix(); press('Change many creatures at once…');
    expect(screen.getByText(/^My creatures/)).toBeTruthy();
    fireEvent.press(screen.getAllByLabelText('Close')[0]);
    fix(); press('Switch the rules engine off');
    // Asked first, as before.
    expect(p.sent.some((a) => a.kind === 'stop')).toBe(false);
    press('Switch it off');
    expect(p.sent.some((a) => a.kind === 'stop')).toBe(true);
  });
  test('Animations and recap: both settings change in place, the sheet stays', async () => {
    const p = menuPhone(table(), host);
    await p.settle();
    more(); press('Animations and recap ›');
    const [show, recap] = sheetRows();
    expect(show).toMatch(/^Board show: /);
    expect(recap).toMatch(/^Recap when I come back: /);
    press(show);
    expect(sheetRows()[0]).toMatch(/^Board show: /);
    expect(sheetRows()[0]).not.toBe(show);
    press(recap);
    expect(sheetRows()[1]).toBe(recap.endsWith('on') ? 'Recap when I come back: off' : 'Recap when I come back: on');
    press(sheetRows()[1]);
    expect(sheetRows()[1]).toBe(recap);
  });
  test('engine off: the rows and the order they had, all at the top', async () => {
    const p = menuPhone(table(), { ...host, engine: false });
    await p.settle();
    more();
    const rows = sheetRows();
    expect(rows.map((r) => r.replace(/: (on|off)$/, ''))).toEqual(['Untap all', 'Create a token…', 'Show the board as a list', 'Recap when I come back', 'Roll a die or flip a coin…', 'Game log', REPORT, 'Discard at random', 'End the game…', 'Leave the table']);
  });
  test('switched off in the middle of a game: switching it on is in the menu itself', async () => {
    const engineOn = jest.fn();
    const p = menuPhone(table(), { engine: false, game: { engineOn } });
    await p.settle();
    more(); press('Switch the rules engine on');
    expect(engineOn).toHaveBeenCalled();
  });
});
