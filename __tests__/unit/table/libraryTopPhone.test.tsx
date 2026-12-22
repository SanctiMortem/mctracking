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
 * The phone's path at a table game (the TableEngine's views, as the server sends them, with useRulesEngine and
 * the board): with "look at the top card any time / play lands from the top", Gabo's library pile shows his top
 * card face up with the eye, the Library sheet reads it and offers Play land, and playing it works. Ana's phone
 * never gets the card. A library played with its top revealed is drawn on the other phone's zone rail and
 * player strip, tappable to read. Made-up cards.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { ZoneRail } from '@/components/table/ZoneRail';
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck, TableState } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { swapSeats } from '@/game/view';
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


function seeded(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
const card = (name: string, typeLine: string, oracleText: string, manaCost = ''): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost });
const SEER = card('Root Seer', 'Creature — Elf Druid', 'You may look at the top card of your library any time.\nYou may play lands from the top of your library.', '{1}{G}');
const GLADE = card('Mossy Glade', 'Land', '{T}: Add {G}.');
const STONE = card('Grey Stone', 'Artifact', '', '{3}');
const ZAP = card('Zap Bolt', 'Instant', 'Zap Bolt deals 2 damage to any target.', '{R}');
const catalog = buildCatalog([{ seat: 0, defs: [SEER, GLADE, STONE] }, { seat: 1, defs: [ZAP] }], {});
const deck0: TableDeck = { deckId: 'd0', name: 'D0', commanders: [], library: [{ def: SEER, quantity: 2 }, { def: GLADE, quantity: 1 }, { def: STONE, quantity: 30 }] };

function table() {
  const theirs: TableDeck = { deckId: 'd1', name: 'D1', commanders: [], library: [{ def: ZAP, quantity: 40 }] };
  const e = TableEngine.create([{ name: 'Gabo', deck: deck0 }, { name: 'Ana', deck: theirs }], seeded(), rulesPlug(catalog, fixedRolls(20, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  send(e, 0, { kind: 'start', flow: 'auto' });
  return e;
}
function send(e: TableEngine, seat: number, action: RulesAction) {
  const m = e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
  return m.t !== 'reject';
}
const find = (e: TableEngine, name: string) => [...e.state.players[0].zones.hand, ...e.state.players[0].zones.library].find((i) => e.state.defs[e.state.cards[i].defId].name === name)!;

/** One phone: its seat's view (its own seat shown as seat 0), the engine's controls, the board. */
function Phone({ e, seat, out }: { e: TableEngine; seat: number; out: { state?: TableState } }) {
  const viewOf = () => phoneView(e.view(seat), seat);
  const [state, setState] = useState(viewOf);
  out.state = state;
  const game: BoardGame = {
    state, log: [], canUndo: false, undo: () => {},
    dispatch: () => false,
    rules: (a) => { const ok = send(e, seat, a); setState(viewOf()); return ok; },
  };
  const { game: g, rules } = useRulesEngine(game, catalog);
  return <TableBoard game={g} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} rules={rules} />;
}

describe('the top card of your own library at a table game, on the phone', () => {
  it('Gabo sees his top land on the pile, reads it and plays it from the Library sheet; Ana gets nothing', () => {
    const e = table();
    send(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [find(e, 'Root Seer')], to: 'battlefield' }] });
    const land = find(e, 'Mossy Glade');
    send(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [land], to: 'library', where: 'top' }] });

    const anaOut: { state?: TableState } = {};
    const ana = render(<Phone e={e} seat={1} out={anaOut} />);
    expect(ana.queryByTestId('library-top-mine')).toBeNull();
    expect(ana.queryByTestId('library-top-revealed')).toBeNull();
    expect(JSON.stringify(anaOut.state)).not.toContain('Mossy Glade');
    ana.unmount();

    const out: { state?: TableState } = {};
    render(<Phone e={e} seat={0} out={out} />);
    // A phone held upright: the piles pop out of the zones button.
    if (screen.queryByTestId('zones-button')) fireEvent.press(screen.getByTestId('zones-button'));
    expect(screen.getAllByTestId('library-top-mine').length).toBeGreaterThan(0);
    fireEvent.press(screen.getAllByLabelText(/^Library, \d+ cards$/)[0]);
    expect(screen.getByText('Look at the top card: Mossy Glade')).toBeTruthy();
    act(() => { fireEvent.press(screen.getByText('Play land Mossy Glade')); });
    expect(e.state.players[0].zones.battlefield).toContain(land);
    expect(out.state!.players[0].zones.battlefield).toContain(land);
  });

  it("Gabo plays with his top card revealed: Ana's rail and strip draw it, and a tap reads it", () => {
    const e = table();
    send(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'top_revealed', seat: 0, on: true }] });
    const top = e.state.players[0].zones.library[0];
    const name = e.state.defs[e.state.cards[top].defId].name;
    // Ana's board: her own seat is 0, Gabo's is 1.
    const v = phoneView(e.view(1), 1);
    const onCommander = jest.fn();
    const rail = render(<ZoneRail state={v} seat={1} onZone={() => {}} onCommander={onCommander} />);
    expect(rail.getByTestId('library-top-revealed')).toBeTruthy();
    fireEvent.press(rail.getByLabelText(`Gabo's top card, revealed: ${name}. Read it`));
    expect(onCommander).toHaveBeenCalledWith(1, top);
    rail.unmount();
    const onRead = jest.fn();
    const strip = render(<OpponentStrip state={v} mySeat={1} connected={[0, 1]} onRead={onRead} />);
    fireEvent.press(strip.getByTestId('revealed-top-1'));
    expect(onRead).toHaveBeenCalledWith(top);
    strip.unmount();
    // Without the switch: a card back and a count, as before.
    send(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'top_revealed', seat: 0, on: false }] });
    const hidden = render(<ZoneRail state={phoneView(e.view(1), 1)} seat={1} onZone={() => {}} onCommander={onCommander} />);
    expect(hidden.queryByTestId('library-top-revealed')).toBeNull();
  });
});
