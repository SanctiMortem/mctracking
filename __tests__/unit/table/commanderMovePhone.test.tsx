/**
 * Gabo, 2026-12-25: a commander went on top of his library by a move by hand and nobody could find it. On the board,
 * a commander sent by hand into a graveyard or a library is asked first: the drag, the card menu, the by-hand sheet
 * (another player's commander), looking at the top cards. "Command zone instead" goes there, "Move it anyway" moves
 * it, Cancel leaves everything as it was, and Undo never asks. Made-up cards.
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
    DraggableCard: ({ children, iid, onTap, onLongPress }: { children: unknown; iid: string; onTap: (i: string) => void; onLongPress?: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid), onLongPress: () => onLongPress?.(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
    useZoneRef: () => ({ ref: () => {}, onLayout: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {}, toWorld: (x: number, y: number) => ({ x, y }) }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/components/table/PlayersRow', () => ({
  PlayersRow: () => null, PlayerDetailSheet: () => null,
}));
jest.mock('@/components/table/PlayerBadges', () => ({ PlayerBadgeSheet: () => null, PlayerBadges: () => null }));
// A card's panel stands in as the way to its menu and its by-hand sheet.
jest.mock('@/components/table/FocusPanel', () => ({
  FocusPanel: (p: { iid: string; onMore: (i: string) => void; onByHand?: (i: string) => void }) => {
    const { Pressable, View } = require('react-native');
    const h = require('react').createElement;
    return h(View, null, h(Pressable, { testID: 'open-menu', onPress: () => p.onMore(p.iid) }), h(Pressable, { testID: 'open-by-hand', onPress: () => p.onByHand?.(p.iid) }));
  },
}));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import type { CardDef, TableDeck, TableEvent, TableState } from '@/game';
import { fixedRolls } from '@/game/actions';
import { TableEngine } from '@/game/engine';
import { useGoldfish, type UseGoldfishReturn } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

const card = (name: string, typeLine: string): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2' });
const BEAR = card('Plain Bear', 'Creature — Bear');
const CHIEF = card('Bear Chief', 'Legendary Creature — Bear');
const OWL = card('Owl Queen', 'Legendary Creature — Bird');
const deck: TableDeck = { deckId: 'd', name: 'Bears', commanders: [CHIEF], library: [{ def: BEAR, quantity: 40 }] };
const catalog = buildCatalog([{ seat: 0, defs: [BEAR, CHIEF] }, { seat: 1, defs: [BEAR, OWL] }], {});
const none = async () => [];

const out: { g: UseGoldfishReturn } = { g: null as never };
function Solo({ engine = false }: { engine?: boolean }) {
  const solo = useGoldfish(deck, 'Gabo');
  out.g = solo;
  const { game, rules } = useRulesEngine(solo, engine ? catalog : null);
  return <TableBoard game={game} deck={deck} onExit={() => {}} searchTokens={none} rules={rules} />;
}
const zones = () => out.g.state.players[0].zones;
const chief = () => Object.values(out.g.state.cards).find((c) => c.commander)!.iid;
const hand = (e: TableEvent | TableEvent[]) => act(() => { out.g.dispatch(e); });
/** The table has its size (a card's panel waits for it). */
const sized = () => fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } });
/** The commander on the battlefield (put there under the board, not through it). */
function start(engine = false) {
  render(<Solo engine={engine} />);
  hand({ type: 'keep', seat: 0 });
  hand({ type: 'move', seat: 0, iids: [chief()], to: 'battlefield' });
  sized();
}
const drop = (iid: string, zone: string) => act(() => { (global as unknown as { __onDrop: (d: unknown) => void }).__onDrop({ iid, zone, x: 10, y: 10, rect: { x: 0, y: 0, width: 50, height: 50 } }); });
const TITLE = 'Move Bear Chief?';
const asked = (title = TITLE) => screen.findByText(title, {}, { timeout: 5000 });

describe('a commander dragged into a graveyard or a library', () => {
  it('Cancel: nothing moves; Move it anyway: it moves, in one step that Undo takes back without a question', async () => {
    start();
    drop(chief(), 'library');
    expect(await asked()).toBeTruthy();
    expect(screen.getByText('This puts your commander, Bear Chief, on top of your library, where nobody can see it.')).toBeTruthy();
    expect(zones().battlefield).toEqual([chief()]);
    fireEvent.press(screen.getByText('Cancel'));
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(zones().battlefield).toEqual([chief()]);

    drop(chief(), 'library');
    await asked();
    fireEvent.press(screen.getByText('Move it anyway'));
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(zones().library[0]).toBe(chief());
    act(() => out.g.undo());
    expect(zones().battlefield).toEqual([chief()]);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('command zone instead: it goes there', async () => {
    start();
    drop(chief(), 'graveyard');
    await asked();
    expect(screen.getByText('This puts your commander, Bear Chief, into your graveyard.')).toBeTruthy();
    fireEvent.press(screen.getByText('Put it in the command zone instead'));
    expect(zones().command).toEqual([chief()]);
    expect(zones().graveyard).toEqual([]);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it('exile, and any other card: moved at once, no question', () => {
    start();
    const bear = zones().hand[0];
    drop(bear, 'graveyard');
    expect(zones().graveyard).toEqual([bear]);
    drop(chief(), 'exile');
    expect(zones().exile).toEqual([chief()]);
    expect(screen.queryByText(/^Move /)).toBeNull();
  });

  it('moved by someone else while it was being asked: the question goes away', async () => {
    start();
    drop(chief(), 'graveyard');
    await asked();
    hand({ type: 'move', seat: 0, iids: [chief()], to: 'graveyard' });
    await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
  });

  it('with the rules engine on: the same question', async () => {
    start(true);
    drop(chief(), 'library');
    await asked();
    fireEvent.press(screen.getByText('Put it in the command zone instead'));
    expect(zones().command).toEqual([chief()]);
    // Moved anyway: the engine's own question (903.9b) still follows, and "No" there puts it in the library.
    act(() => out.g.undo());
    drop(chief(), 'library');
    await asked();
    fireEvent.press(screen.getByText('Move it anyway'));
    expect(snapshotOf(out.g.state)?.pending?.text).toMatch(/903\.9b/);
    expect(zones().battlefield).toEqual([chief()]);
    fireEvent.press(await screen.findByText('No', {}, { timeout: 5000 }));
    expect(zones().library[0]).toBe(chief());
  });
});

describe('the menus', () => {
  const menu = (label: string) => {
    fireEvent(screen.getAllByTestId(`card-${chief()}`)[0], 'longPress');
    fireEvent.press(screen.getByTestId('open-menu'));
    fireEvent.press(screen.getByText(label));
  };
  it('card menu, Library bottom: Cancel, then command zone, then anyway', async () => {
    start();
    menu('Library bottom');
    await asked();
    expect(screen.getByText('This puts your commander, Bear Chief, on the bottom of your library, where nobody can see it.')).toBeTruthy();
    fireEvent.press(screen.getByText('Cancel'));
    expect(zones().battlefield).toEqual([chief()]);
    menu('Library bottom');
    await asked();
    fireEvent.press(screen.getByText('Put it in the command zone instead'));
    expect(zones().command).toEqual([chief()]);
    act(() => out.g.undo());
    menu('Graveyard');
    await asked();
    fireEvent.press(screen.getByText('Move it anyway'));
    expect(zones().graveyard).toEqual([chief()]);
  });

  it('looking at the top cards with the commander among them: asked once, the other cards go where they were sent; Cancel goes back to the look', async () => {
    start();
    hand({ type: 'move', seat: 0, iids: [chief()], to: 'library', where: 'top' });
    const [boss, second] = zones().library;
    const look = async () => {
      if (!screen.queryByLabelText(/^Library, \d+ cards$/)) fireEvent.press(screen.getByTestId('zones-button'));
      fireEvent.press(screen.getAllByLabelText(/^Library, \d+ cards$/)[0]);
      fireEvent.press(screen.getByText('Look at the top…'));
      fireEvent.press(screen.getByText('2'));
      fireEvent.press(screen.getByText('OK'));
      await waitFor(() => expect(screen.getAllByText('Grave').length).toBe(2));
    };
    const both = () => { for (const k of [0, 1]) fireEvent.press(screen.getAllByText('Grave')[k]); fireEvent.press(screen.getByText('Done')); };
    await look();
    both();
    await asked();
    expect(screen.getByText('The other cards go where you sent them, unless you cancel.')).toBeTruthy();
    fireEvent.press(screen.getByText('Cancel'));
    expect(zones().library.slice(0, 2)).toEqual([boss, second]);
    await waitFor(() => expect(screen.getAllByText('Grave').length).toBe(2), { timeout: 5000 });
    both();
    await asked();
    fireEvent.press(screen.getByText('Put it in the command zone instead'));
    expect(zones().command).toEqual([boss]);
    expect(zones().graveyard).toEqual([second]);
  });
});

describe("a two-phone table: another player's commander, through the by-hand sheet", () => {
  function Phone({ e }: { e: TableEngine }) {
    const [state, setState] = useState<TableState>(() => e.view(0));
    const game: BoardGame = {
      state, log: [], canUndo: false, undo: () => {}, dispatch: () => false,
      rules: (a) => { const m = e.handle(0, { kind: 'rules', action: a }).messages.get(0) as { t: string }; setState(e.view(0)); return m.t !== 'reject'; },
    };
    const { game: g, rules } = useRulesEngine(game, catalog);
    return <TableBoard game={g} deck={deck} onExit={() => {}} searchTokens={none} rules={rules} />;
  }
  it("asked with the owner's name; the command zone is the owner's", async () => {
    const theirs: TableDeck = { ...deck, deckId: 'e', name: 'Owls', commanders: [OWL] };
    const e = TableEngine.create([{ name: 'Gabo', deck }, { name: 'Ana', deck: theirs }], () => 0.5, rulesPlug(catalog, fixedRolls(20, 1)));
    e.start(new Date(0));
    for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
    e.handle(0, { kind: 'rules', action: { kind: 'start', flow: 'auto' } });
    const owl = e.state.players[1].zones.command[0];
    e.handle(1, { kind: 'rules', action: { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [owl], to: 'battlefield' }] } });
    expect(e.state.players[1].zones.battlefield).toContain(owl);
    render(<Phone e={e} />);
    sized();
    fireEvent(screen.getAllByTestId(`card-${owl}`)[0], 'longPress');
    const open = () => { fireEvent.press(screen.getByTestId('open-by-hand')); fireEvent.press(screen.getByLabelText('Library top')); };
    open();
    await asked('Move Owl Queen?');
    expect(screen.getByText("This puts Ana's commander, Owl Queen, on top of Ana's library, where nobody can see it.")).toBeTruthy();
    fireEvent.press(screen.getByText('Cancel'));
    expect(e.state.players[1].zones.battlefield).toContain(owl);
    open();
    await asked('Move Owl Queen?');
    fireEvent.press(screen.getByText('Put it in the command zone instead'));
    expect(e.state.players[1].zones.command).toEqual([owl]);
  });
});
