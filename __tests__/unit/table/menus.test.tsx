/**
 * The table's menus as the owner approved them on 28 December 2026 (docs/design/table-menus/BUILD_CONTRACT.md on the design
 * branch): what stands in each, in which order, with the rules engine on and off, and that each row still does its thing.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => { const icon = (p: { testID?: string }) => require('react').createElement(require('react-native').View, { testID: p.testID }); return { Feather: icon, Ionicons: icon }; });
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
// The open hand stands in as one button per card: a tap lifts it.
jest.mock('@/components/table/HandFan', () => ({
  HandFan: ({ state, seat, onSelect }: { state: { players: { zones: { hand: string[] } }[] }; seat: number; onSelect: (iid: string) => void }) => {
    const { Pressable, View } = require('react-native');
    const React = require('react');
    return React.createElement(View, { testID: 'hand-fan' }, state.players[seat].zones.hand.map((iid) => React.createElement(Pressable, { key: iid, testID: `fan-${iid}`, onPress: () => onSelect(iid) })));
  },
  LIFT_SCALE: 1, fanCardWidth: () => 100, liftScale: () => 1,
}));
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react-native';

import { tableColors } from '@/components/table/Sheet';
import { defaultTheme } from '@/styles/themes';
import { flat, menuPhone, sheetRows } from '../../helpers/menuPhone';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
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
  test('a host at a table game: eleven rows; what you use on top, the ways out together at the end', async () => {
    const p = menuPhone(table(), host);
    await p.settle();
    more();
    expect(screen.getByText('Game menu')).toBeTruthy();
    expect(sheetRows()).toEqual(['Game log', 'The stack', 'Roll a die or flip a coin…', 'Show the board as a list', 'Hand order: by mana cost', 'Animations and recap ›', 'Fix the game by hand ›', REPORT, 'Concede…', 'End the game…', 'Leave the table']);
  });
  test('a guest: the same eleven; switching the engine off is not theirs', async () => {
    const p = menuPhone(table(), { ...host, game: { rulesHost: false } });
    await p.settle();
    more();
    expect(sheetRows()).toHaveLength(11);
    press('Fix the game by hand ›');
    expect(sheetRows()).toEqual(['Create a token…', 'Change many creatures at once…', 'Untap all', 'Discard at random']);
  });
  test('alone on this phone: no board show, no conceding; New game above Leave', async () => {
    const restart = jest.fn();
    const p = menuPhone(table(1), { game: { restart } });
    await p.settle();
    more();
    expect(sheetRows()).toEqual(['Game log', 'The stack', 'Roll a die or flip a coin…', 'Show the board as a list', 'Hand order: by mana cost', 'Frame around a fight: Plate', 'Fix the game by hand ›', REPORT, 'New game', 'Leave the table']);
    press('New game');
    expect(restart).not.toHaveBeenCalled();
    expect(sheetRows()).toEqual(['Start a new game', 'Keep playing']);
  });
  test('against the computer: the board show and New game', async () => {
    const p = menuPhone(table(2), { game: { restart: () => {} } });
    await p.settle();
    more();
    // The board show and the frame around a fight: behind one row.
    expect(sheetRows().map((r) => r.replace(/^Board show: .*/, 'Board show'))).toEqual(['Game log', 'The stack', 'Roll a die or flip a coin…', 'Show the board as a list', 'Hand order: by mana cost', 'Animations and recap ›', 'Fix the game by hand ›', REPORT, 'New game', 'Concede…', 'Leave the table']);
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
    const [show, frame, recap] = sheetRows();
    expect(frame).toBe('Frame around a fight: Plate');
    expect(show).toMatch(/^Board show: /);
    expect(recap).toMatch(/^Recap when I come back: /);
    press(show);
    expect(sheetRows()[0]).toMatch(/^Board show: /);
    expect(sheetRows()[0]).not.toBe(show);
    press(recap);
    expect(sheetRows()[2]).toBe(recap.endsWith('on') ? 'Recap when I come back: off' : 'Recap when I come back: on');
    press(sheetRows()[2]);
    expect(sheetRows()[2]).toBe(recap);
  });
  test('engine off: the rows and the order they had, all at the top', async () => {
    const p = menuPhone(table(), { ...host, engine: false });
    await p.settle();
    more();
    const rows = sheetRows();
    expect(rows.map((r) => r.replace(/: (on|off)$/, ''))).toEqual(['Untap all', 'Create a token…', 'Show the board as a list', 'Hand order: by mana cost', 'Recap when I come back', 'Roll a die or flip a coin…', 'Game log', REPORT, 'Discard at random', 'End the game…', 'Leave the table']);
  });
  test('switched off in the middle of a game: switching it on is in the menu itself', async () => {
    const engineOn = jest.fn();
    const p = menuPhone(table(), { engine: false, game: { engineOn } });
    await p.settle();
    more(); press('Switch the rules engine on');
    expect(engineOn).toHaveBeenCalled();
  });
});

describe("a player's sheet", () => {
  const ana = () => { const chip = () => screen.getByLabelText(/^Ana, 40 life, .*Show their board$/); fireEvent.press(chip()); fireEvent.press(chip()); };
  const TOP = "Exile the top card of Ana's library";
  /** Only the action rows and headings: the strip above them (zones, badges) is as it was. */
  const rows = () => { const all = sheetRows(); return all.slice(all.findIndex((r) => /^(Fix this player|Look at their board)/.test(r))); };
  test('an opponent, engine on: the fix first, no "Look at their board", exiling their top card last', async () => {
    const p = menuPhone(table());
    await p.settle();
    ana();
    expect(screen.queryByText('Look at their board')).toBeNull();
    expect(rows()[0]).toBe('Fix this player…');
    expect(rows()[1]).toBe('# Commander damage dealt to Ana');
    expect(rows()[rows().length - 1]).toBe(TOP);
    press('Fix this player…');
    expect(screen.getByText('Fix: Ana')).toBeTruthy();
  });
  test('an opponent, engine off: as it was', async () => {
    const p = menuPhone(table(), { engine: false });
    await p.settle();
    ana();
    expect(rows().slice(0, 2)).toEqual(['Look at their board', '# Commander damage dealt to Ana']);
    expect(screen.queryByText('Fix this player…')).toBeNull();
  });
  test('yours: Reveal my hand, one tap, nothing asked; it left the long by-hand sheet, where showing it to one player stays', async () => {
    const p = menuPhone(table());
    await p.settle();
    const mine = () => fireEvent.press(screen.getByLabelText('Life 40, poison 0. Change'));
    mine();
    const order = sheetRows();
    expect(order.slice(order.indexOf('Counters and effects…'))).toEqual(['Counters and effects…', 'Reveal my hand', 'Fix this player…']);
    press('Reveal my hand');
    expect(p.sent).toEqual([{ kind: 'by_hand', seat: 0, events: [{ type: 'reveal', seat: 0, iids: p.state().players[0].zones.hand }] }]);
    expect(screen.queryByText('Life and poison')).toBeNull();
    mine(); press('Fix this player…');
    expect(screen.queryByText('Reveal my hand')).toBeNull();
    expect(sheetRows()).toContain('Ana');
  });
  test('yours with an empty hand, or with the engine off: nothing to reveal', async () => {
    const p = menuPhone(table(), { engine: false });
    await p.settle();
    fireEvent.press(screen.getByLabelText('Life 40, poison 0. Change'));
    expect(sheetRows()).toContain('Counters and effects…');
    expect(screen.queryByText('Reveal my hand')).toBeNull();
  });
});

describe('a lifted hand card', () => {
  const lift = async (engine: boolean, width = 390) => {
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width, height: 844, scale: 2, fontScale: 1 });
    const t = table(), p = menuPhone(t, { engine });
    await p.settle();
    fireEvent.press(screen.getByLabelText('Zoom into your hand'));
    const iid = t.hand(0, 'Small Study');
    fireEvent.press(screen.getByTestId(`fan-${iid}`));
    return { ...p, iid };
  };
  const bar = () => within(screen.getByTestId('hand-card-buttons'));
  afterEach(() => jest.restoreAllMocks());
  test('engine on: Cast and More, in words, no bin; Discard is in More, after what the rules let you do, and not gold', async () => {
    const p = await lift(true);
    expect(bar().getByText('Cast')).toBeTruthy();
    expect(bar().getByText('More')).toBeTruthy();
    expect(screen.queryByLabelText('Discard')).toBeNull();
    fireEvent.press(bar().getByLabelText('More for this card'));
    const rows = sheetRows();
    expect(rows.slice(0, 2)).toEqual(['Cast', 'Discard']);
    expect(gold().map((b) => within(b).queryByText('Discard')).filter(Boolean)).toHaveLength(0);
    press('Discard');
    expect(p.events).toEqual([{ type: 'move', seat: 0, iids: [p.iid], to: 'graveyard', where: undefined }]);
    expect(p.state().players[0].zones.graveyard).toContain(p.iid);
    expect(screen.queryByTestId('hand-card-buttons')).toBeNull();
  });
  // (Three buttons and their words do not fit beside Next turn.)
  test.each([320, 375, 390])('engine off on a phone %i wide: Play in words, More and Discard as their icons, as always; Discard acts at once', async (width) => {
    const p = await lift(false, width);
    const icons = () => bar().UNSAFE_getAllByType(require('@expo/vector-icons').Feather).map((f) => f.props.name);
    expect(icons()).toEqual(['play', 'more-vertical', 'trash-2']);
    expect(bar().getByText('Play')).toBeTruthy();
    for (const w of ['More', 'Discard']) expect(bar().queryByText(w)).toBeNull();
    fireEvent.press(bar().getByLabelText('More for this card'));
    expect(sheetRows()).not.toContain('Discard');
    fireEvent.press(screen.getAllByLabelText('Close')[0]);
    fireEvent.press(bar().getByLabelText('Discard'));
    expect(p.state().players[0].zones.graveyard).toContain(p.iid);
  });
  test('engine off on a tablet: Play, More and Discard, in words', async () => {
    await lift(false, 820);
    for (const w of ['Play', 'More', 'Discard']) expect(bar().getByText(w)).toBeTruthy();
  });
  test('320 wide: More keeps its icon, there is no room for the word', async () => {
    await lift(true, 320);
    expect(bar().queryByText('More')).toBeNull();
    expect(bar().getByLabelText('More for this card')).toBeTruthy();
  });
});

describe('the event line and the stack', () => {
  test('nothing on it: Log; one item: Stack 1, which opens the stack; two: Stack 2', async () => {
    const t = table(), p = menuPhone(t);
    await p.settle();
    expect(screen.queryByTestId('event-stack')).toBeNull();
    p.hear(0, { kind: 'cast', seat: 0, iid: t.hand(0, 'Small Study') });
    // (Your own lone spell gets its line after half a second: most are gone by then.)
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    expect(within(screen.getByTestId('event-stack')).getByText('Stack 1 ›')).toBeTruthy();
    expect(screen.queryByTestId('event-log')).toBeNull();
    fireEvent.press(screen.getByTestId('event-stack'));
    expect(screen.getByText('The stack')).toBeTruthy();
    expect(screen.getByText('Remove')).toBeTruthy();
    fireEvent.press(screen.getAllByLabelText('Close')[0]);
    p.hear(0, { kind: 'put_ability', seat: 0, text: 'a missed trigger' });
    expect(within(screen.getByTestId('event-stack')).getByText('Stack 2 ›')).toBeTruthy();
  });
});

describe('the pass setting in a combat', () => {
  const fight = async (width: number) => {
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width, height: 844, scale: 2, fontScale: 1 });
    // (Two players: whom the attackers go for is not asked apart.)
    const t = table(2), p = menuPhone(t);
    await p.settle({ width, height: 640 });
    const snap = () => t.t.rules as unknown as RulesSnapshot;
    const on = (upTo: () => boolean) => { for (let i = 0; i < 20 && !upTo(); i++) { const q = snap().pending; if (q) p.hear(q.seat, { kind: 'answer', seat: q.seat, answer: [] }); else p.hear(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! }); } };
    return { p, t, snap, on };
  };
  afterEach(() => jest.restoreAllMocks());
  test('375 wide: named before it, absent while you choose, its icon alone while others move, and it still opens and sets; named again after', async () => {
    const { p, t, snap, on } = await fight(375);
    expect(screen.getByTestId('pass-setting-name')).toBeTruthy();
    p.hear(0, { kind: 'advance', seat: 0, until: 'declare_attackers' });
    on(() => snap().pending?.kind === 'combat' && snap().pending?.seat === 0);
    expect(snap().pending).toMatchObject({ kind: 'combat', seat: 0 });
    expect(screen.queryByTestId('pass-setting')).toBeNull();
    p.hear(0, { kind: 'answer', seat: 0, answer: t.t.players[0].zones.battlefield.filter((x) => t.t.defs[t.t.cards[x].defId].name === 'Quiet Bear') });
    expect(snap().overlay.combat?.attackers).toHaveLength(1);
    expect(screen.getByTestId('combat-lane')).toBeTruthy();
    const setting = () => screen.getByLabelText(/^Pass setting: Pass until something targets me/);
    expect(setting()).toBeTruthy();
    expect(screen.getByTestId('pass-setting-icon')).toBeTruthy();
    // (A bolt whatever is set: "until targeted" has the recentre button's crosshair, and that button stands right above.)
    const drawn = () => screen.UNSAFE_getAllByType(require('@expo/vector-icons').Feather).find((f) => f.props.testID === 'pass-setting-icon')!.props.name;
    expect(drawn()).toBe('zap');
    expect(screen.queryByTestId('pass-setting-name')).toBeNull();
    fireEvent.press(setting());
    press('Hold next priority (once)');
    expect(p.sent[p.sent.length - 1]).toMatchObject({ kind: 'hold', seat: 0, mode: 'next' });
    expect(screen.getByLabelText(/^Pass setting: Hold next priority/)).toBeTruthy();
    expect(drawn()).toBe('zap');
    on(() => !snap().overlay.combat && t.t.step === 'main2');
    expect(t.t.step).toBe('main2');
    expect(screen.getByTestId('pass-setting-name')).toBeTruthy();
  });
  test('430 wide: its name stays all through, as before', async () => {
    const { p, t, snap, on } = await fight(430);
    p.hear(0, { kind: 'advance', seat: 0, until: 'declare_attackers' });
    on(() => snap().pending?.kind === 'combat' && snap().pending?.seat === 0);
    p.hear(0, { kind: 'answer', seat: 0, answer: t.t.players[0].zones.battlefield.filter((x) => t.t.defs[t.t.cards[x].defId].name === 'Quiet Bear') });
    expect(screen.getByTestId('pass-setting-name')).toBeTruthy();
  });
});

describe('casting from the hand', () => {
  test('nothing to choose: one press, no sheet, and the table hears one cast with its payment; the button\'s words as before', async () => {
    const t = new JudgeTable(CARDS, [{ battlefield: ['Forest', 'Forest', 'Forest'], hand: ['Quiet Bear'] }, { battlefield: ['Forest'] }]), p = menuPhone(t);
    await p.settle();
    fireEvent.press(screen.getByLabelText('Zoom into your hand'));
    const iid = t.hand(0, 'Quiet Bear');
    fireEvent.press(screen.getByTestId(`fan-${iid}`));
    fireEvent.press(within(screen.getByTestId('hand-card-buttons')).getByText('Cast'));
    expect(p.sent).toEqual([{ kind: 'cast', seat: 0, iid, pay: { sources: [{ iid: expect.any(String), index: expect.any(Number) }, { iid: expect.any(String), index: expect.any(Number) }] } }]);
    expect(screen.queryByText(/^Pay to cast/)).toBeNull();
    expect((t.t.rules as unknown as RulesSnapshot).stack.items.map((x) => x.source.name)).toEqual(['Quiet Bear']);
    expect(t.t.players[0].zones.battlefield.filter((x) => t.t.cards[x].tapped)).toHaveLength(2);
    // One Undo at the table (what the Undo button sends): the card is back in the hand and both lands are untapped.
    t.engine.handle(0, { kind: 'undo' });
    expect((t.t.rules as unknown as RulesSnapshot).stack.items).toEqual([]);
    expect(t.t.players[0].zones.hand).toContain(iid);
    expect(t.t.players[0].zones.battlefield.filter((x) => t.t.cards[x].tapped)).toEqual([]);
  });
});
