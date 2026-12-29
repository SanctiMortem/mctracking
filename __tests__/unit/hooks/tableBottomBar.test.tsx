/**
 * The table screen's layout (the "one bar at the bottom" design): top to bottom, the players row,
 * the table, the step line (rules engine on), the commander and hand, and one bottom bar with
 * Library, Graveyard, Exile, More and the turn's two buttons.
 *  - engine off: the buttons are Draw and Next turn by hand; Undo sits in the players row;
 *  - engine on: End turn and the big Next step; Undo, Mana and Stack sit in the step line;
 *  - engine stuck: the by-hand buttons come back, so the table never freezes;
 *  - everything that left the top bar is still reachable (Leave the table is in More).
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children, onDrop }: { children: unknown; onDrop: unknown }) => { (global as unknown as { __onDrop: unknown }).__onDrop = onDrop; return children; },
    DraggableCard: ({ children, iid, onTap, onLongPress }: { children: unknown; iid: string; onTap: (i: string) => void; onLongPress: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid), onLongPress: () => onLongPress(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {}, toWorld: (x: number, y: number) => ({ x, y }) }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: ({ iid }: { iid: string }) => require('react').createElement(require('react-native').View, { testID: `focus-${iid}` }) }));
jest.mock('@/components/table/HandFan', () => ({
  // The open hand stands in as one button per card: a tap lifts it.
  HandFan: ({ state, seat, onSelect }: { state: { players: { zones: { hand: string[] } }[] }; seat: number; onSelect: (iid: string) => void }) => {
    const { Pressable, View } = require('react-native');
    const React = require('react');
    return React.createElement(View, { testID: 'hand-fan' }, state.players[seat].zones.hand.map((iid) => React.createElement(Pressable, { key: iid, testID: `fan-${iid}`, onPress: () => onSelect(iid) })));
  },
}));

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { RIGHT_COL_TABLET_W, RIGHT_COL_W, GoldfishTable, TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import es from '@/locales/es.json';
import { LiveTable } from '../rules/liveTable';

const card = (name: string, typeLine: string, oracleText: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const BEAR = card('Grizzly Bears', 'Creature — Bear', '');
const CHIEF = card('Bear Chief', 'Legendary Creature — Bear', '');
const deck: TableDeck = { deckId: 'd', name: 'Bears', commanders: [CHIEF], library: [{ def: BEAR, quantity: 40 }] };
const catalog = () => buildCatalog([{ seat: 0, defs: [BEAR, CHIEF] }], {});

/** Where each piece first appears in the drawn tree, to check the order top to bottom. */
const at = (needle: string) => JSON.stringify(screen.toJSON()).indexOf(needle);

describe('the table screen: one bar at the bottom', () => {
  it('the opening hand is open while you decide, and closes when the game starts', () => {
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} />);
    expect(screen.getByTestId('hand-fan')).toBeTruthy();
    fireEvent.press(screen.getByText('Keep'));
    expect(screen.queryByTestId('hand-fan')).toBeNull();
  });

  it('engine off: Draw and Next turn by the thumb, Undo in the players row, no step line; Leave the table is in More', () => {
    const onExit = jest.fn();
    render(<GoldfishTable deck={deck} playerName="You" onExit={onExit} searchTokens={async () => []} />);
    fireEvent.press(screen.getByText('Keep'));
    // Top: the deck and the turn, your life, Undo.
    expect(screen.getByText('Bears')).toBeTruthy();
    expect(screen.getByText('Turn 1')).toBeTruthy();
    expect(screen.getByLabelText('Life 40, poison 0. Change')).toBeTruthy();
    expect(screen.getByLabelText(/^Undo/)).toBeTruthy();
    // No engine: no step line, and the bar's two buttons are the by-hand ones.
    expect(screen.queryByText(/^Stack · /)).toBeNull();
    expect(screen.queryByLabelText('Next step')).toBeNull();
    expect(screen.getByText('Turn 1')).toBeTruthy();
    const hand = () => Number(String(screen.getByText(/^Hand · \d+$/).props.children).replace(/\D/g, ''));
    const before = hand();
    fireEvent.press(screen.getByLabelText('Next turn: untap, draw'));
    expect(screen.getByText('Turn 2')).toBeTruthy();
    expect(hand()).toBe(before + 1);
    fireEvent.press(screen.getByLabelText('Draw'));
    expect(hand()).toBe(before + 2);
    // The piles pop out of the Zones button, with their names and counts; the commander sits beside the hand.
    expect(screen.queryByTestId('zone-pop')).toBeNull();
    fireEvent.press(screen.getByTestId('zones-button'));
    expect(screen.getByLabelText(`Library, ${40 - before - 2} cards`)).toBeTruthy();
    expect(screen.getByLabelText('Graveyard, 0 cards')).toBeTruthy();
    expect(screen.getByLabelText('Exile, 0 cards')).toBeTruthy();
    fireEvent.press(screen.getByTestId('zones-button'));
    expect(screen.queryByTestId('zone-pop')).toBeNull();
    expect(screen.getByText('Commander')).toBeTruthy();
    // Top to bottom: the table, the hand with the commander, the bar.
    expect(at('table-wrap')).toBeLessThan(at('hand-row'));
    expect(at('hand-row')).toBeLessThan(at('bottom-bar'));
    expect(at('"Commander"')).toBeGreaterThan(at('hand-row'));
    expect(at('"Commander"')).toBeLessThan(at('bottom-bar'));
    // The ✕ left the top bar: leaving is in More.
    expect(screen.queryByLabelText('Leave the table')).toBeNull();
    fireEvent.press(screen.getByLabelText('More'));
    fireEvent.press(screen.getByText('Leave the table'));
    expect(onExit).toHaveBeenCalled();
  });

  it('engine on (option B): no step line; the turn and step are a label on the table, Undo top right, Mana beside More, no Stack button; End turn and Next step in the bar', () => {
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={catalog()} />);
    fireEvent.press(screen.getByText('Keep'));
    expect(screen.getByText(/^Turn 1 · Main 1( ·|$)/)).toBeTruthy();
    expect(at('table-wrap')).toBeLessThan(at('Turn 1 · Main 1'));
    expect(screen.getByText('Mana')).toBeTruthy();
    expect(at('bottom-bar')).toBeLessThan(at('mana-button'));
    expect(screen.queryByText(/^Stack · /)).toBeNull();
    expect(screen.getAllByLabelText(/^Undo/)).toHaveLength(1);
    // Undo is in the players row, before the table.
    expect(at('Undo')).toBeLessThan(at('table-wrap'));
    expect(screen.getByLabelText('End turn')).toBeTruthy();
    expect(screen.getByLabelText('Next step')).toBeTruthy();
    // The by-hand pair is gone (Draw stays under Library).
    expect(screen.queryByLabelText('Next turn: untap, draw')).toBeNull();
    expect(screen.queryByLabelText('Draw')).toBeNull();
    fireEvent.press(screen.getByTestId('zones-button'));
    fireEvent.press(screen.getByLabelText(/^Library, \d+ cards$/));
    expect(screen.getByText('Draw 1')).toBeTruthy();
    // Picking one puts the line away again.
    expect(screen.queryByTestId('zone-pop')).toBeNull();
    // Order: the table (with its label and the closed hand held in its bottom-left corner), then the bar.
    expect(at('table-wrap')).toBeLessThan(at('hand-row'));
    expect(at('hand-arc')).toBeLessThan(at('bottom-bar'));
    expect(at('Turn 1 · Main 1')).toBeLessThan(at('bottom-bar'));
    expect(at('"Next step"')).toBeGreaterThan(at('bottom-bar'));
  });

  it('Next step in the bar moves the game on; the open hand floats over the table and the strip becomes one line that closes it', () => {
    // (A phone. On a tablet nothing gives way: menusTablet.test.tsx.)
    const dims = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 2, fontScale: 1 });
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={catalog()} />);
    fireEvent.press(screen.getByText('Keep'));
    fireEvent.press(screen.getByLabelText('Zoom into your hand'));
    expect(screen.getByTestId('hand-fan')).toBeTruthy();
    // Inside the table (over its bottom), not a panel under it.
    expect(at('table-wrap')).toBeLessThan(at('hand-fan'));
    expect(at('hand-fan')).toBeLessThan(at('hand-row'));
    expect(screen.getByLabelText('Close your hand')).toBeTruthy();
    expect(screen.getByText('Tap a card to lift it')).toBeTruthy();
    // A lifted card: Cast and More in the bar (a discard by hand is in More); End turn gives way, Next step stays.
    const card = screen.getAllByTestId(/^fan-/)[0];
    fireEvent.press(card);
    expect(at('bottom-bar')).toBeLessThan(at('hand-card-buttons'));
    expect(screen.queryByLabelText('Discard')).toBeNull();
    expect(screen.getByLabelText('More for this card')).toBeTruthy();
    expect(screen.queryByLabelText('End turn')).toBeNull();
    expect(screen.getByLabelText('Next step')).toBeTruthy();
    const iid = String(card.props.testID).slice(4);
    fireEvent.press(screen.getByLabelText('More for this card'));
    fireEvent.press(screen.getByText('Discard'));
    expect(screen.queryByTestId(`fan-${iid}`)).toBeNull();
    expect(screen.getByLabelText('End turn')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Close your hand'));
    expect(screen.queryByTestId('hand-fan')).toBeNull();
    fireEvent.press(screen.getByLabelText('Zoom into your hand'));
    fireEvent.press(screen.getByLabelText('Next step'));
    expect(screen.queryByText(/^Turn 1 · Main 1( ·|$)/)).toBeNull();
    dims.mockRestore();
  });

  it('a tap on the commander beside the hand opens it, as it did in the command pile', () => {
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={catalog()} />);
    fireEvent.press(screen.getByText('Keep'));
    fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { width: 400, height: 600 } } });
    // The commander is the first card made (c1).
    fireEvent.press(screen.getByTestId('card-c1'));
    expect(screen.getByTestId('focus-c1')).toBeTruthy();
  });

  it('engine stuck: Draw and Next turn by hand come back in the bar', () => {
    const { result } = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog()));
    act(() => { result.current.game.dispatch({ type: 'keep', seat: 0 }); });
    const rules = { ...result.current.rules!, stuck: 'The rules engine got stuck on a step: continue by hand' };
    render(<TableBoard game={result.current.game} deck={deck} onExit={() => {}} searchTokens={async () => []} rules={rules} />);
    expect(screen.getByLabelText('Next turn: untap, draw')).toBeTruthy();
    expect(screen.getByLabelText('Draw')).toBeTruthy();
    expect(screen.queryByLabelText('Next step')).toBeNull();
    expect(screen.getByText('Turn on')).toBeTruthy();
  });

  it("a table game: the other players are chips in the top row (no second strip of names over the table); another player's spell shows above the buttons and the big button passes", () => {
    const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };
    const g = new LiveTable(CARDS, [[], ['Heal'], []]).act({ kind: 'start' }).act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1) }).act({ kind: 'pass', seat: 1 }).act({ kind: 'pass', seat: 2 });
    expect(g.snap.stack.priority).toBe(0);
    const pass = jest.fn(() => true);
    const game: BoardGame = { state: g.t, log: [], canUndo: false, dispatch: () => true, undo: () => {} };
    const rules = { snap: g.snap, act: pass, catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), promptHidden: false, error: null, stuck: null, recent: [], cardActions: () => [], tapAbilities: () => [], floatSources: () => [], peek: null, payAsk: null, countAsk: null, abilityPicker: null, tapPicker: null, manaSheet: null } as never;
    render(<TableBoard game={game} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} rules={rules} seats={{ mySeat: 0, connected: [0, 1] }} />);
    expect(screen.getByLabelText(/^Ana, 40 life, \d+ cards in hand\. Show their board$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Cara, 40 life, \d+ cards in hand\. Show their board$/)).toBeTruthy();
    expect(screen.queryByLabelText("Look at Ana's board")).toBeNull();
    // The call sits under the table and above the step line.
    expect(screen.getByText('Ana casts it · in your beginning of combat: respond or pass')).toBeTruthy();
    // One line, under the table (never over it) and above the buttons.
    expect(at('table-wrap')).toBeLessThan(at('event-line'));
    expect(at('event-line')).toBeLessThan(at('bottom-bar'));
    expect(screen.queryByLabelText('End turn')?.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(screen.getByLabelText('Pass'));
    expect(pass).toHaveBeenCalledWith({ kind: 'pass', seat: 0 });
  });

  it("a player's details (second tap on their chip): their commander is read in the same sheet, then Back", () => {
    const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };
    const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' });
    const heal = g.hand('Heal', 1);
    const state = { ...g.t, cards: { ...g.t.cards, [heal]: { ...g.t.cards[heal], commander: true } } };
    const game: BoardGame = { state, log: [], canUndo: false, dispatch: () => true, undo: () => {} };
    render(<TableBoard game={game} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} seats={{ mySeat: 0, connected: [0, 1] }} />);
    const chip = () => screen.getByLabelText(/^Ana, 40 life, .*Show their board$/);
    fireEvent.press(chip());
    fireEvent.press(chip());
    // The rail shows it too; the details sheet's copy is drawn last.
    const reads = screen.getAllByLabelText("Ana's commander Heal: read the card");
    fireEvent.press(reads[reads.length - 1]);
    expect(screen.getAllByText('You gain 5 life.').length).toBeGreaterThan(0);
    expect(screen.queryByText('Look at their board')).toBeNull();
    fireEvent.press(screen.getByText('Back'));
    expect(screen.getByText('Look at their board')).toBeTruthy();
  });

  it("looking at another player's board shows their zones down the left edge; graveyard opens, the commander reads; back home it goes", () => {
    const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };
    const g = new LiveTable(CARDS, [[], ['Heal', 'Forest']]).act({ kind: 'start' });
    const [heal, forest] = [g.hand('Heal', 1), g.hand('Forest', 1)];
    let state = { ...g.t, cards: { ...g.t.cards, [heal]: { ...g.t.cards[heal], commander: true } } };
    // A Forest in her graveyard.
    state = { ...state, players: state.players.map((p) => (p.seat === 1 ? { ...p, zones: { ...p.zones, hand: p.zones.hand.filter((i) => i !== forest), graveyard: [forest] } } : p)) };
    const game: BoardGame = { state, log: [], canUndo: false, dispatch: () => true, undo: () => {} };
    render(<TableBoard game={game} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} seats={{ mySeat: 0, connected: [0, 1] }} />);
    expect(screen.queryByTestId('zone-rail-1')).toBeNull();
    fireEvent.press(screen.getByLabelText(/^Ana, 40 life, .*Show their board$/));
    expect(screen.getByTestId('zone-rail-1')).toBeTruthy();
    expect(screen.getByLabelText(/^Ana's library, \d+ cards$/)).toBeTruthy();
    // Her commander: read in her details sheet.
    fireEvent.press(screen.getByLabelText("Ana's commander Heal: read the card"));
    expect(screen.getAllByText('You gain 5 life.').length).toBeGreaterThan(0);
    fireEvent.press(screen.getByText('Back'));
    fireEvent.press(screen.getAllByLabelText('Close')[0]);
    // Her graveyard opens (read-only, her cards).
    fireEvent.press(screen.getByLabelText("Ana's graveyard, 1 cards. Look through it"));
    expect(screen.getAllByText(/Forest/).length).toBeGreaterThan(0);
    // Back to my board: the rail goes.
    fireEvent.press(screen.getByLabelText('Show both boards whole'));
    expect(screen.queryByTestId('zone-rail-1')).toBeNull();
  });

  it('landscape: zones down a left rail, players, step and turn buttons down a right column, the hand along the bottom; rotating keeps the game and every control', () => {
    const RN = require('react-native');
    const dims = jest.spyOn(RN, 'useWindowDimensions');
    const land = { width: 844, height: 390, scale: 2, fontScale: 1 };
    const port = { width: 390, height: 844, scale: 2, fontScale: 1 };
    dims.mockReturnValue(land);
    const g = new LiveTable({ Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] }, [['Heal'], ['Heal']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal') });
    const game: BoardGame = { state: g.t, log: [], canUndo: true, dispatch: () => true, undo: () => {} };
    const act = jest.fn(() => true);
    const rules = { snap: g.snap, act, catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), promptHidden: false, error: null, stuck: null, recent: [], cardActions: () => [], tapAbilities: () => [], floatSources: () => [], peek: null, payAsk: null, countAsk: null, abilityPicker: null, tapPicker: null, manaSheet: null, openManaSheet: jest.fn() } as never;
    const board = () => <TableBoard game={game} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} rules={rules} seats={{ mySeat: 0, connected: [0, 1] }} />;
    const r = render(board());
    const reachable = () => {
      // Portrait: the piles are behind the Zones button.
      if (screen.queryByTestId('zones-button') && !screen.queryByTestId('zone-pop')) fireEvent.press(screen.getByTestId('zones-button'));
      for (const l of [/^Library, \d+ cards$/, /^Graveyard, \d+ cards$/, /^Exile, \d+ cards$/, /^More$/, /^End turn$/, /^Resolve$/, /^Undo$/, /^Zoom into your hand$/, /^Show both boards whole$/, /^Life 40, poison 0\. Change$/, /^Ana, 40 life/]) expect(screen.getAllByLabelText(l).length).toBeGreaterThan(0);
      expect(screen.getByText('Mana')).toBeTruthy();
    };
    // Landscape: left rail holds the piles, the right column the players, the step and the buttons.
    expect(screen.getByTestId('left-rail')).toBeTruthy();
    expect(screen.getByTestId('right-column')).toBeTruthy();
    expect(at('left-rail')).toBeLessThan(at('table-wrap'));
    expect(at('Graveyard')).toBeLessThan(at('table-wrap'));
    expect(at('table-wrap')).toBeLessThan(at('hand-row'));
    expect(at('hand-row')).toBeLessThan(at('right-column'));
    // The turn and step on the table itself, once (UX-02: the column repeated them); Mana is on the rail.
    expect(screen.getAllByText('Your turn 1 · Main 1')).toHaveLength(1);
    expect(screen.queryByTestId('step-words')).toBeNull();
    expect(at('right-column')).toBeLessThan(at('"Resolve"'));
    expect(at('mana-button')).toBeLessThan(at('table-wrap'));
    reachable();
    fireEvent.press(screen.getByLabelText('Resolve'));
    expect(act).toHaveBeenCalledWith({ kind: 'pass', seat: 0 });
    // Rotate to portrait mid-game: the old bars come back, the same game, nothing lost.
    dims.mockReturnValue(port);
    r.rerender(board());
    expect(screen.queryByTestId('left-rail')).toBeNull();
    expect(screen.queryByTestId('right-column')).toBeNull();
    expect(at('table-wrap')).toBeLessThan(at('hand-row'));
    expect(at('hand-row')).toBeLessThan(at('bottom-bar'));
    reachable();
    // And back.
    dims.mockReturnValue(land);
    r.rerender(board());
    expect(screen.getByTestId('right-column')).toBeTruthy();
    reachable();
    dims.mockRestore();
  });

  it('landscape, engine off: Draw and Next turn in the right column, Undo in the players grid', () => {
    const RN = require('react-native');
    const dims = jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 844, height: 390, scale: 2, fontScale: 1 });
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} />);
    fireEvent.press(screen.getByText('Keep'));
    expect(at('right-column')).toBeLessThan(at('Next turn'));
    expect(screen.getByLabelText(/^Undo/)).toBeTruthy();
    expect(screen.getByLabelText('Draw')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Next turn: untap, draw'));
    expect(screen.getByText('Turn 2')).toBeTruthy();
    dims.mockRestore();
  });

  it("landscape: the right column is narrow (Gabo: it made the table smaller), its buttons stacked inside it", () => {
    const RN = require('react-native');
    const flat = (st: unknown) => Object.assign({}, ...([st].flat(4).filter(Boolean) as object[]));
    const dims = jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 1024, height: 768, scale: 2, fontScale: 1 });
    const a = render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={catalog()} />);
    expect(flat(screen.getByTestId('right-column').props.style).width).toBe(RIGHT_COL_TABLET_W);
    expect(RIGHT_COL_TABLET_W).toBeLessThanOrEqual(140);
    expect(flat(screen.getAllByTestId('bottom-bar')[0].props.style)).toMatchObject({ alignSelf: 'stretch' });
    a.unmount();
    dims.mockReturnValue({ width: 844, height: 390, scale: 2, fontScale: 1 });
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={catalog()} />);
    expect(flat(screen.getByTestId('right-column').props.style).width).toBe(RIGHT_COL_W);
    expect(RIGHT_COL_W).toBeLessThanOrEqual(120);
    dims.mockRestore();
  });

  it('engine off: a lifted card has Play in the bar, and it goes onto the table', () => {
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} />);
    fireEvent.press(screen.getByText('Keep'));
    fireEvent.press(screen.getByLabelText('Zoom into your hand'));
    const card = screen.getAllByTestId(/^fan-/)[0];
    const iid = String(card.props.testID).slice(4);
    fireEvent.press(card);
    fireEvent.press(screen.getByLabelText('Play'));
    expect(screen.queryByTestId(`fan-${iid}`)).toBeNull();
    expect(screen.getByTestId(`card-${iid}`)).toBeTruthy();
  });

  it('dragging a card from the hand onto the table: engine on asks to cast it (or put it there without casting); engine off just puts it there', () => {
    const drop = (iid: string) => act(() => { (global as unknown as { __onDrop: (d: unknown) => void }).__onDrop({ iid, zone: 'battlefield', x: 900, y: 1800, rect: { x: 0, y: 0, width: 400, height: 600 } }); });
    const on = render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={catalog()} />);
    fireEvent.press(screen.getByText('Keep'));
    fireEvent.press(screen.getByLabelText('Zoom into your hand'));
    const iid = String(screen.getAllByTestId(/^fan-/)[0].props.testID).slice(4);
    drop(iid);
    expect(screen.getByText('Cast Grizzly Bears?')).toBeTruthy();
    expect(screen.getAllByText(/^Cast/).length).toBeGreaterThan(1);
    // Cancel: nothing moved.
    fireEvent.press(screen.getByText('Cancel'));
    expect(screen.getByTestId(`fan-${iid}`)).toBeTruthy();
    // Without casting: it is on the table, no stack.
    drop(iid);
    fireEvent.press(screen.getByText('Put onto the battlefield without casting'));
    expect(screen.queryByTestId(`fan-${iid}`)).toBeNull();
    expect(screen.queryByTestId('event-stack')).toBeNull();
    on.unmount();
    // Engine off: straight onto the table, no question.
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} />);
    fireEvent.press(screen.getByText('Keep'));
    fireEvent.press(screen.getByLabelText('Zoom into your hand'));
    const other = String(screen.getAllByTestId(/^fan-/)[0].props.testID).slice(4);
    drop(other);
    expect(screen.queryByText(/^Cast .*\?$/)).toBeNull();
    expect(screen.queryByTestId(`fan-${other}`)).toBeNull();
  });

  it('UX-14: New game asks before it wipes a game in progress', () => {
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} />);
    fireEvent.press(screen.getByText('Keep'));
    fireEvent.press(screen.getByLabelText('More'));
    fireEvent.press(screen.getByText('New game'));
    // Nothing is lost yet: the hand is still the kept one, and this leaves it.
    expect(screen.queryByText('Keep')).toBeNull();
    fireEvent.press(screen.getByText('Keep playing'));
    expect(screen.queryByText('Keep')).toBeNull();
    fireEvent.press(screen.getByLabelText('More'));
    fireEvent.press(screen.getByText('New game'));
    fireEvent.press(screen.getByText('Start a new game'));
    expect(screen.getByText('Keep')).toBeTruthy();
  });

  it('on a 320 pt phone Mana moves into the More menu, so the bar\'s buttons never overlap', () => {
    const RN = require('react-native');
    const dims = jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 320, height: 568, scale: 2, fontScale: 1 });
    render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={catalog()} />);
    fireEvent.press(screen.getByText('Keep'));
    expect(screen.queryByTestId('mana-button')).toBeNull();
    fireEvent.press(screen.getByLabelText('More'));
    expect(screen.getByText('Mana')).toBeTruthy();
    dims.mockRestore();
  });

  it('Spanish has the words of the new bar and players row', () => {
    const t = (es as { table: { bar: Record<string, string>; players: Record<string, string> } }).table;
    expect(t.bar.nextStep).toBe('Avanzar');
    expect(t.bar.endTurn).toBe('Fin de turno');
    expect(t.bar.yourPriority).toBe('Tu prioridad: responde o pasa');
    expect(t.players.lookBoard).toBe('Ver su mesa');
    expect(t.players.back).toBe('Volver');
  });
});
