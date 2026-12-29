/**
 * Smoke test — the goldfish board renders with the rules engine on: the rules bar, the stack
 * sheet and a question prompt, and the Cast action in a card's menu works through the real UI.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
// The drag layer needs native Reanimated; plain pass-throughs here.
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap, onLongPress }: { children: unknown; iid: string; onTap: (i: string) => void; onLongPress: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid), onLongPress: () => onLongPress(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});

// The camera, the hand fan and the focus panel run on Reanimated; plain stand-ins here.
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({
  // The focus panel stands in as two buttons: its "More" (the card's full menu) and its "Fix this card…".
  FocusPanel: ({ iid, onMore, onByHand }: { iid: string; onMore: (iid: string) => void; onByHand?: (iid: string) => void }) => {
    const { createElement, Fragment } = require('react'), { Pressable } = require('react-native');
    return createElement(Fragment, null, createElement(Pressable, { testID: `focus-more-${iid}`, onPress: () => onMore(iid) }), createElement(Pressable, { testID: `focus-fix-${iid}`, onPress: () => onByHand?.(iid) }));
  },
}));
jest.mock('@/components/table/HandFan', () => ({
  HandFan: ({ state, seat, onMore }: { state: { players: { zones: { hand: string[] } }[] }; seat: number; onMore: (iid: string) => void }) => {
    const { Pressable, View } = require('react-native');
    const React = require('react');
    return React.createElement(View, null, state.players[seat].zones.hand.map((iid) => React.createElement(Pressable, { key: iid, testID: `hand-${iid}`, onPress: () => onMore(iid) })));
  },
}));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { GoldfishTable } from '@/components/table/GoldfishTable';
import type { CardDef, TableDeck } from '@/game';
import { SHEET_SETTLE_MS } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';

const card = (name: string, typeLine: string, oracleText: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const CARDS = [card('Opt', 'Instant', 'Scry 1.\nDraw a card.')];
const deck: TableDeck = { deckId: 'd', name: 'Test', commanders: [], library: [{ def: CARDS[0], quantity: 40 }] };

it('renders the rules bar, opens the stack, casts from the card menu and asks the scry question', async () => {
  render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={buildCatalog([{ seat: 0, defs: CARDS }], {})} />);
  fireEvent.press(screen.getByText('Keep'));
  expect(screen.getByText(/^Turn 1 · Main 1( ·|$)/)).toBeTruthy();
  // No Stack button any more: the stack list is in More (and on the line above the buttons while several things are on it).
  expect(screen.queryByTestId('event-stack')).toBeNull();
  fireEvent.press(screen.getByLabelText('More'));
  fireEvent.press(screen.getByText('The stack'));
  expect(screen.getByText('Nothing on the stack')).toBeTruthy();
  // Open a card in hand, cast it, resolve it, answer the scry.
  fireEvent.press(screen.getByLabelText('Zoom into your hand'));
  const handCards = screen.getAllByTestId(/^hand-c[0-9]+$/);
  fireEvent.press(handCards[handCards.length - 1]);
  fireEvent.press(screen.getByText('Cast'));
  expect(await screen.findByLabelText('Opt. You cast it · Waiting to resolve. Show the card.')).toBeTruthy();
  fireEvent.press(screen.getByText('Resolve'));
  // The question's sheet, and under it the bar that brings it back if it is ever lost.
  expect(screen.getAllByText(/scry 1/i).length).toBeGreaterThan(0);
  expect(screen.getByTestId('call-answer')).toBeTruthy();
  // The card menu closed on Cast a moment ago: the question waits for that close to settle (A-14, sheetSettle.ts).
  const done = await screen.findByText('Done', {}, { timeout: 2000 });
  act(() => { fireEvent.press(done); });
  expect(screen.queryByTestId('event-stack')).toBeNull();
  expect(screen.getAllByTestId(/^hand-c[0-9]+$/).length).toBe(handCards.length); // −Opt +1 card
});

it('with the switch off (no catalog) the board has no rules bar', () => {
  render(<GoldfishTable deck={deck} playerName="You" onExit={() => {}} searchTokens={async () => []} />);
  fireEvent.press(screen.getByText('Keep'));
  expect(screen.queryByText(/^Stack ·/)).toBeNull();
  expect(screen.queryByText('Cast')).toBeNull();
});

describe('tokens and spells through the real board (engine on)', () => {
  const TREASURES = card('Treasure Trove Spell', 'Sorcery', 'Create three Treasure tokens.');
  const tdeck: TableDeck = { deckId: 't', name: 'T', commanders: [], library: [{ def: TREASURES, quantity: 40 }] };
  function castFromHand() {
    fireEvent.press(screen.getByLabelText('Zoom into your hand'));
    const handCards = screen.getAllByTestId(/^hand-c[0-9]+$/);
    fireEvent.press(handCards[handCards.length - 1]);
    fireEvent.press(screen.getByText('Cast'));
    fireEvent.press(screen.getByText('Resolve'));
  }

  it('identical tokens show as one card with a count (display only)', () => {
    render(<GoldfishTable deck={tdeck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={buildCatalog([{ seat: 0, defs: [TREASURES] }], {})} />);
    fireEvent.press(screen.getByText('Keep'));
    castFromHand();
    expect(screen.getByLabelText('3 of them')).toBeTruthy();
    expect(screen.getByText('×3')).toBeTruthy();
    // One card is drawn for the three tokens.
    expect(screen.getAllByTestId(/^card-/)).toHaveLength(1);
  });

  it('Activate ×N on the Treasure group: how many, then the mana floats on the rules bar', () => {
    render(<GoldfishTable deck={tdeck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={buildCatalog([{ seat: 0, defs: [TREASURES] }], {})} />);
    fireEvent.press(screen.getByText('Keep'));
    fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } });
    castFromHand();
    const group = screen.getAllByTestId(/^card-/)[0];
    fireEvent.press(group);
    fireEvent.press(screen.getAllByTestId(/^focus-more-/)[0]);
    fireEvent.press(screen.getByText('Activate ×N'));
    // Each one is sacrificed: it starts at one, and "All" takes the pile.
    expect(screen.getByText('Activate 1')).toBeTruthy();
    fireEvent.press(screen.getByText('All'));
    // The engine has asked by the time the press returns; its sheet waits only for the one before it to slide away (sheetSettle.ts).
    // The clock is the test's own, so a busy machine changes nothing.
    jest.useFakeTimers();
    try {
      fireEvent.press(screen.getByText('Activate 3'));
      act(() => { jest.advanceTimersByTime(SHEET_SETTLE_MS - 50); });
      expect(screen.queryByLabelText('{W}: 1')).toBeNull();
      act(() => { jest.advanceTimersByTime(100); });
    } finally { jest.useRealTimers(); }
    // 106.1b: one question for the pile's colours, an even split to begin with.
    expect(screen.getByLabelText('{W}: 1')).toBeTruthy();
    fireEvent.press(screen.getByText('Confirm'));
    expect(screen.getByLabelText(/^Floating mana: 1 white mana, 1 blue mana, 1 black mana/)).toBeTruthy();
    expect(screen.queryAllByTestId(/^card-/)).toHaveLength(0);
  });

  it('a sorcery goes to the graveyard, not the battlefield', () => {
    render(<GoldfishTable deck={tdeck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={buildCatalog([{ seat: 0, defs: [TREASURES] }], {})} />);
    fireEvent.press(screen.getByText('Keep'));
    castFromHand();
    // The Zones button says what is in each pile: the sorcery is in the graveyard.
    expect(screen.getByLabelText(/graveyard 1,/)).toBeTruthy();
    expect(screen.getAllByTestId(/^card-/)).toHaveLength(1); // only the Treasure group, no sorcery on the battlefield
  });
});

it('"Add a missed trigger or ability…" → an activated "Pay 2 life" ability pays the life before it goes on the stack', async () => {
  const ALTAR = card('Blood Pact Altar', 'Artifact', 'Pay 2 life: Draw a card.');
  const adeck: TableDeck = { deckId: 'a', name: 'A', commanders: [], library: [{ def: ALTAR, quantity: 40 }] };
  render(<GoldfishTable deck={adeck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={buildCatalog([{ seat: 0, defs: [ALTAR] }], {})} />);
  fireEvent.press(screen.getByText('Keep'));
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } });
  fireEvent.press(screen.getByLabelText('Zoom into your hand'));
  const handCards = screen.getAllByTestId(/^hand-c[0-9]+$/);
  fireEvent.press(handCards[handCards.length - 1]);
  fireEvent.press(screen.getByText('Cast'));
  fireEvent.press(screen.getByText('Resolve'));
  fireEvent.press(screen.getAllByTestId(/^card-/)[0]);
  fireEvent.press(screen.getAllByTestId(/^focus-fix-/)[0]);
  fireEvent.press(screen.getByText('Add a missed trigger or ability…'));
  expect(screen.getByText('Activated abilities')).toBeTruthy();
  const rows = screen.getAllByText('Pay 2 life: Draw a card.');
  fireEvent.press(rows[rows.length - 1]);
  expect(screen.getByLabelText(/^Life 38/)).toBeTruthy();
  expect(await screen.findByTestId('event-stack-item')).toBeTruthy();
});

it('engine on: one tap on a basic land taps it for mana; a long press opens it', () => {
  const FOREST = card('Forest', 'Basic Land — Forest', '({T}: Add {G}.)');
  const fdeck: TableDeck = { deckId: 'f', name: 'F', commanders: [], library: [{ def: FOREST, quantity: 40 }] };
  render(<GoldfishTable deck={fdeck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={buildCatalog([{ seat: 0, defs: [FOREST] }], {})} />);
  fireEvent.press(screen.getByText('Keep'));
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } });
  fireEvent.press(screen.getByLabelText('Zoom into your hand'));
  const handCards = screen.getAllByTestId(/^hand-c[0-9]+$/);
  fireEvent.press(handCards[handCards.length - 1]);
  fireEvent.press(screen.getByText('Play land'));
  const land = screen.getAllByTestId(/^card-/)[0];
  // A basic land: one tap taps it for its mana (nobody needs to read it); a long press opens it.
  fireEvent.press(land);
  expect(screen.queryAllByTestId(/^focus-more-/)).toHaveLength(0);
  expect(screen.getByLabelText('Floating mana: 1 green mana')).toBeTruthy();
  fireEvent(screen.getAllByTestId(/^card-/)[0], 'longPress');
  expect(screen.getAllByTestId(/^focus-more-/)).toHaveLength(1);
});

it('auto-pass: with nothing anyone can do, Next step in main 1 skips combat to main 2', () => {
  const SORC = card('Plain Sorcery', 'Sorcery', 'Draw a card.');
  const sdeck: TableDeck = { deckId: 's', name: 'S', commanders: [], library: [{ def: SORC, quantity: 40 }] };
  render(<GoldfishTable deck={sdeck} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={buildCatalog([{ seat: 0, defs: [SORC] }], {})} />);
  fireEvent.press(screen.getByText('Keep'));
  expect(screen.getByText(/^Turn 1 · Main 1( ·|$)/)).toBeTruthy();
  fireEvent.press(screen.getByText('Next step'));
  expect(screen.getByText(/^Turn 1 · Main 2( ·|$)/)).toBeTruthy();
});
