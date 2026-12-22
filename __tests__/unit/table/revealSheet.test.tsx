jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
    useZoneRef: () => ({ ref: () => {}, onLayout: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
/**
 * H-12: Ana reveals her hand of seven. Before, the play feed showed three cards at a time for 2.5 s and
 * kept six. Now Gabo's phone has one entry "Ana revealed 7 cards", kept until dismissed (after the reveal's
 * step too); a tap opens a sheet with all seven; while the reveal is current the log line opens it again.
 * Ana's own phone has no entry. A real TableEngine with the rules plug; made-up cards.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useMemo, useRef } from 'react';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { revealBetween } from '@/components/table/reveals';
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck, TableState } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { swapSeats } from '@/game/view';
import type { LogLine } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, swapSnapshotSeats, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

/** What seat `seat`'s phone holds (useSharedTable): its own seat shown as seat 0, the engine's snapshot swapped too. */
function phoneView(v: TableState, seat: number): TableState {
  const s = swapSeats(v, seat, 0);
  const snap = snapshotOf(v);
  return snap ? { ...s, rules: swapSnapshotSeats(snap, seat, 0) as unknown as TableState['rules'] } : s;
}


function seeded(seed = 3) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
const card = (name: string): CardDef => ({ id: name, name, typeLine: 'Artifact', oracleText: `${name} text.`, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost: '{1}' });
const ANA = ['Ana Cup', 'Ana Key', 'Ana Lamp', 'Ana Ring', 'Ana Coin', 'Ana Bell', 'Ana Map', 'Ana Comb'].map(card);
const ZAP = card('Gabo Stone');
const catalog = buildCatalog([{ seat: 0, defs: [ZAP] }, { seat: 1, defs: ANA }], {});

function table() {
  const theirs: TableDeck = { deckId: 'd1', name: 'D1', commanders: [], library: ANA.map((def) => ({ def, quantity: 5 })) };
  const mine: TableDeck = { deckId: 'd0', name: 'D0', commanders: [], library: [{ def: ZAP, quantity: 40 }] };
  const e = TableEngine.create([{ name: 'Gabo', deck: mine }, { name: 'Ana', deck: theirs }], seeded(), rulesPlug(catalog, fixedRolls(20, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  send(e, 0, { kind: 'start', flow: 'auto' });
  return e;
}
const logs: Record<number, LogLine[]> = { 0: [], 1: [] };
function send(e: TableEngine, seat: number, action: RulesAction) {
  const r = e.handle(seat, { kind: 'rules', action });
  for (const [v, m] of r.messages) if (v !== null && (m as ServerMessage).t === 'update') logs[v].push(...((m as { lines?: LogLine[] }).lines ?? []));
  const mine = r.messages.get(seat) as ServerMessage;
  if (mine.t === 'reject') throw new Error(mine.reason);
}

function Phone({ e, seat, version }: { e: TableEngine; seat: number; version: number }) {
  const state = useMemo(() => phoneView(e.view(seat), seat), [e, seat, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const log = useRef<LogLine[]>([]);
  log.current = [...logs[seat]];
  const game: BoardGame = { state, log: log.current, canUndo: false, undo: () => {}, dispatch: () => false, rules: () => false };
  const { game: g, rules } = useRulesEngine(game, catalog);
  return <TableBoard game={g} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} rules={rules} />;
}

beforeEach(() => { logs[0] = []; logs[1] = []; });

it('a revealed hand of seven: every card reaches every phone in one reveal, Ana\'s own too', () => {
  const e = table();
  const before = [phoneView(e.view(0), 0), phoneView(e.view(1), 1)];
  const hand = e.state.players[1].zones.hand;
  expect(hand).toHaveLength(7);
  send(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'reveal', seat: 1, iids: hand }] });
  const r = revealBetween(before[0], e.view(0));
  expect(r?.cards.map((c) => c.iid)).toEqual(hand);
  expect(r?.who).toBe('Ana');
  expect(revealBetween(before[1], phoneView(e.view(1), 1))?.cards).toHaveLength(7);
});

it('on Gabo\'s phone: one entry, a sheet with all seven, kept after the step; dismissed with Done; the log line reopens it', () => {
  jest.useFakeTimers();
  const e = table();
  const view = render(<Phone e={e} seat={0} version={0} />);
  const hand = e.state.players[1].zones.hand;
  const names = hand.map((i) => e.state.defs[e.state.cards[i].defId].name);
  send(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'reveal', seat: 1, iids: hand }] });
  view.rerender(<Phone e={e} seat={0} version={1} />);
  expect(screen.getByText('Ana revealed 7 cards')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Ana revealed 7 cards. Show the cards'));
  for (const iid of hand) expect(screen.getByTestId(`revealed-${iid}`)).toBeTruthy();
  for (const n of new Set(names)) expect(screen.getAllByText(n).length).toBeGreaterThan(0);
  // A tap reads one large, with its words.
  fireEvent.press(screen.getByTestId(`revealed-${hand[0]}`));
  expect(screen.getAllByText(`${names[0]} text.`).length).toBeGreaterThan(0);
  // Close the sheet: the entry stays. The log line of the reveal opens it again while it is current.
  fireEvent.press(screen.getAllByLabelText('Close')[0]);
  expect(screen.getByTestId('reveal-entry')).toBeTruthy();
  fireEvent.press(screen.getAllByLabelText('More')[0]);
  fireEvent.press(screen.getByText('Game log'));
  fireEvent.press(screen.getByTestId('log-reveal'));
  act(() => { jest.advanceTimersByTime(400); });
  expect(screen.getAllByTestId(/^revealed-/).length).toBe(7);
  fireEvent.press(screen.getAllByLabelText('Close')[0]);
  // The next step: the cards are no longer public on the table, but the entry keeps them until dismissed.
  send(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -1 }] });
  view.rerender(<Phone e={e} seat={0} version={2} />);
  expect(e.view(0).cards[hand[0]]).toBeUndefined();
  expect(screen.getByTestId('reveal-entry')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Ana revealed 7 cards. Show the cards'));
  expect(screen.getAllByTestId(/^revealed-/).length).toBe(7);
  fireEvent.press(screen.getByTestId('reveal-done'));
  expect(screen.queryByTestId('reveal-entry')).toBeNull();
  jest.useRealTimers();
});

it("Ana's own phone has an entry for her own reveal, in her words", () => {
  const e = table();
  const view = render(<Phone e={e} seat={1} version={0} />);
  send(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'reveal', seat: 1, iids: e.state.players[1].zones.hand }] });
  view.rerender(<Phone e={e} seat={1} version={1} />);
  expect(screen.getByTestId('reveal-entry')).toBeTruthy();
  expect(screen.getByText('You revealed 7 cards')).toBeTruthy();
});
