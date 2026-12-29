/**
 * The board of the player asked to sacrifice a creature, with a pile of two identical tokens (a two-phone game,
 * 2026-12-27: both went). Taps on the pile, "Sacrifice some…" and moves by hand, against the real engine.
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
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { apply, type CardDef, type TableEvent, type TableState } from '@/game';
import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable } from '../rules/liveTable';

const SAPROLING: CardDef = { id: 'token:saproling', name: 'Saproling', typeLine: 'Token Creature — Saproling', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '1', toughness: '1' };
const tokens = (t: TableState) => t.players[0].zones.battlefield.filter((x) => t.cards[x].isToken);

/** Seat 0 is asked which creature it sacrifices: two Saprolings and a Bear. */
function asked(count = 1) {
  const edict = { oracleId: 'x', name: 'Edict', source: 'council', version: 1, schema: 1, faces: [{ name: 'Edict', abilities: [{ kind: 'spell', effects: [{ kind: 'sacrifice', who: 'each_player', what: { quantifier: 'a', count, types: ['creature'] } }] }] }] } as unknown as CardBehaviour;
  const g = new LiveTable({ Forest: ['Basic Land — Forest', ''], Edict: ['Sorcery', '', undefined, 0, '{0}'], Bear: ['Creature — Bear', '', ['2', '2']] }, [['Edict', 'Bear'], []], { Edict: edict }).put(0, 'Bear');
  g.t = apply(g.t, { type: 'token_create', seat: 0, def: SAPROLING, count: 2 });
  g.act({ kind: 'start' }).act({ kind: 'cast', seat: 0, iid: g.hand('Edict') });
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, gives: 'sacrifice' });
  return g;
}
const none = async () => [];
function Phone({ g }: { g: LiveTable }) {
  const game: BoardGame = { state: g.t, log: [], canUndo: false, undo: () => {}, dispatch: (e) => { for (const x of (Array.isArray(e) ? e : [e]) as TableEvent[]) g.t = apply(g.t, x); return true; } };
  const { game: wrapped, rules } = useRulesEngine(game, { behaviourOf: g.behaviourOf } as never);
  return <TableBoard game={wrapped} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={none} rules={rules} />;
}
const tapPile = () => fireEvent(screen.getByLabelText(/^Saproling, ×2/), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });

it('set aside, tapped on the board (twice), confirmed: one goes', () => {
  const g = asked();
  render(<Phone g={g} />);
  fireEvent.press(screen.getByTestId('prompt-minimise'));
  act(() => { tapPile(); });
  expect(screen.getByText('You sacrifice: 1 of your 2 Saproling tokens')).toBeTruthy();
  // Set aside again: the pile itself says how many of it are chosen.
  fireEvent.press(screen.getByTestId('prompt-minimise'));
  expect(screen.getByLabelText('1 of 2 chosen')).toBeTruthy();
  act(() => { tapPile(); });
  fireEvent.press(screen.getByText('Confirm (1)'));
  expect(tokens(g.t)).toHaveLength(1);
  expect(g.snap.pending?.seat).not.toBe(0);
});

it('two asked for: the second tap on the pile is the second one', () => {
  const g = asked(2);
  render(<Phone g={g} />);
  for (let i = 0; i < 2; i++) {
    fireEvent.press(screen.getByTestId('prompt-minimise'));
    act(() => { tapPile(); });
  }
  expect(screen.getByText('You sacrifice: 2 of your 2 Saproling tokens')).toBeTruthy();
  fireEvent.press(screen.getByText('Confirm (2)'));
  expect(tokens(g.t)).toHaveLength(0);
});

it('by hand on a phone that runs the engine itself: both at once is refused and nothing moves; one is the answer', () => {
  const g = asked();
  const game = (): BoardGame => ({ state: g.t, log: [], canUndo: false, undo: () => {}, dispatch: (e) => { for (const x of (Array.isArray(e) ? e : [e]) as TableEvent[]) g.t = apply(g.t, x); return true; } });
  const catalog = { behaviourOf: g.behaviourOf } as never;
  const h = renderHook(() => useRulesEngine(game(), catalog));
  const iid = tokens(g.t)[0];
  act(() => { h.result.current.rules!.doCount({ iid, max: 2, what: 'sacrifice' }, 2); });
  expect(tokens(g.t)).toHaveLength(2);
  expect(h.result.current.rules!.error).toMatch(/asked to sacrifice 1, not 2/);
  act(() => { h.result.current.rules!.doCount({ iid, max: 2, what: 'sacrifice' }, 1); });
  expect(tokens(g.t)).toHaveLength(1);
  expect(g.snap.pending?.seat).not.toBe(0);
});

it('a pile stands over its neighbours, so the card beside it never covers its number; a single card does not', () => {
  const g = asked();
  render(<Phone g={g} />);
  const over = Object.fromEntries(screen.getAllByTestId(/^slot-/).map((n) => [g.t.defs[g.t.cards[(n.props.testID as string).slice(5)].defId].name, StyleSheet.flatten(n.props.style).zIndex ?? 0]));
  expect(over).toMatchObject({ Saproling: 1, Bear: 0 });
});
