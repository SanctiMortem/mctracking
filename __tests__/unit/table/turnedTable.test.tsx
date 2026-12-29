/**
 * Owner, 2026-12-27: "when I turn the iPad portrait mode and go back to landscape the match layout changes, doesn't go
 * back to the regular one from the start". The board turned to portrait and back is the board it was: the line, the
 * cards' places, the small boards and both cameras, with what the player moved kept in the orientation it was moved in.
 *
 * Shared values stand in as on a phone: written from JS, they read as before until the next turn of JS.
 */
jest.mock('react-native-gesture-handler', () => {
  const g: unknown = new Proxy({}, { get: () => () => g });
  return { Gesture: { Pan: () => g, Tap: () => g, Pinch: () => g, LongPress: () => g, Race: () => g, Exclusive: () => g, Simultaneous: () => g }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const { useRef } = require('react');
  const late = (first: unknown) => {
    let now = first;
    return { get value() { return now; }, set value(v: unknown) { queueMicrotask(() => { now = v; }); } };
  };
  const useSharedValue = (v: unknown) => { const r = useRef(null); return (r.current ??= late(v)); };
  return { __esModule: true, default: { View }, runOnJS: (f: unknown) => f, cancelAnimation: () => {}, withDecay: () => 0, withTiming: (v: unknown) => v, useAnimatedStyle: () => ({}), useAnimatedReaction: () => {}, useSharedValue, Easing: { bezier: () => 0 } };
});
let mockInsets = { top: 24, bottom: 20, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => mockInsets, SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ iid }: { iid: string }) => require('react').createElement(require('react-native').View, { testID: `card-${iid}` }),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
// (What was just played is said line after line, by the clock.)
jest.mock('@/components/table/EventLine', () => ({ ...jest.requireActual('@/components/table/EventLine'), EventLine: () => null }));
// (The light that falls on your half as your turn begins plays by the clock: only where it lies counts here.)
jest.mock('@/components/table/TurnSignal', () => ({
  ...jest.requireActual('@/components/table/TurnSignal'),
  TurnSignal: ({ box }: { box: object }) => require('react').createElement(require('react-native').View, { testID: 'turn-mine', style: box }),
}));
type Panes = { share: number; size: { width: number; height: number }; axis: 'x' | 'y'; onHold: (s: number) => void; cameras: { theirs: Camera; mine: Camera } };
let mockPanes: Panes;
jest.mock('@/components/table/SplitPanes', () => ({
  SplitPanes: (p: Panes & { theirs: unknown; mine: unknown }) => { mockPanes = p; return [p.theirs, p.mine]; },
}));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { clampLine } from '@/components/table/splitLayout';
import type { Camera } from '@/components/table/TableCamera';
import { tw } from '@/components/table/words';
import { apply, createTable, type CardDef, type TableState } from '@/game';

const RN = require('react-native');
const def = (id: string, typeLine: string) => ({ id, name: id, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] }) as unknown as CardDef;
const DEFS = [def('Bear', 'Creature — Bear'), def('Forest', 'Basic Land — Forest'), def('Elf', 'Creature — Elf'), def('Ring', 'Artifact'), def('Island', 'Basic Land — Island')];

/** `n` players choosing their opening hands; then their boards (`cards`: how many each has out). */
const dealt = (n: number) => createTable(['Gabo', 'Ana', 'Beto', 'Caro'].slice(0, n).map((name) => ({ name, deck: { deckId: name, name, commanders: [], library: DEFS.map((d) => ({ def: d, quantity: 12 })) } })));
const playing = (from: TableState, cards: number[]): TableState => {
  let t = from;
  for (const p of t.players) {
    t = apply(t, { type: 'keep', seat: p.seat } as never);
    for (let i = 0; i < cards[p.seat]; i++) {
      const iid = t.players[p.seat].zones.library.find((id) => t.cards[id].defId === DEFS[i % DEFS.length].id)!;
      t = apply(t, { type: 'move', seat: p.seat, iids: [iid], to: 'battlefield' });
    }
  }
  return t;
};
const el = (t: TableState) => <TableBoard game={{ state: t, log: [], canUndo: false, dispatch: () => true, undo: () => {} }} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />;

const settle = () => act(async () => { await Promise.resolve(); });
const layout = (id: string, width: number, height: number) => { const at = screen.queryByTestId(id); if (at) fireEvent(at, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } } }); };
/** What stands above and below the table, by orientation (rails, the bottom bar), and a banner of `bar` points. */
const tableAt = (w: number, h: number, bar = 0) => (w > h ? { width: w - 204, height: h - 44 - bar } : { width: w, height: h - 170 - bar });

let dims: { w: number; h: number };
let table: TableState;
beforeEach(() => { jest.spyOn(RN, 'useWindowDimensions').mockImplementation(() => ({ width: dims.w, height: dims.h, scale: 2, fontScale: 1 })); });
afterEach(() => jest.restoreAllMocks());

/** The panes measured, as the line leaves them, in the order a phone says it: the table, then each board. */
async function measured(w: number, h: number, bar = 0) {
  const at = tableAt(w, h, bar);
  layout('table-wrap', at.width, at.height);
  await settle();
  const seat = table.players.length > 1 ? /mat-([1-3])/.exec(JSON.stringify(screen.toJSON()))?.[1] : undefined;
  const line = seat ? clampLine(mockPanes.share * at.height, at.height) : 0;
  layout('mat-0', at.width, at.height - line);
  if (seat) layout(`mat-${seat}`, at.width, line);
  await settle();
}
/** `first`: which arrives first after a turn, the window's new size or the table's. */
async function turnTo(r: ReturnType<typeof render>, w: number, h: number, first: 'window' | 'table' = 'window', bar = 0) {
  if (first === 'table') { const at = tableAt(w, h, bar); layout('table-wrap', at.width, at.height); await settle(); }
  dims = { w, h };
  r.rerender(el(table));
  await settle();
  await measured(w, h, bar);
}
const cam = (c: Camera) => ({ x: Math.round(c.tx.value), y: Math.round(c.ty.value), s: Math.round(c.scale.value * 1000), follow: c.follow.value });
const seen = () => ({ drawn: JSON.stringify(screen.toJSON(), null, 1).split('\n'), ...(table.players.length > 1 ? { share: mockPanes.share, size: mockPanes.size, mine: cam(mockPanes.cameras.mine), theirs: cam(mockPanes.cameras.theirs) } : {}) });

/** Three iPads in landscape, and how many cards each player has out. */
const IPADS: [number, number, number[]][] = [[1180, 820, [1, 14, 3, 9]], [1024, 768, [14, 2, 9, 1]], [1366, 1024, [20, 24, 14, 3]]];

for (const first of ['window', 'table'] as const) {
  it.each([1, 2, 3, 4])(`%i players: portrait and back is the board from the start (the ${first}'s size arrives first)`, async (n) => {
    for (const [w, h, cards] of IPADS) {
      // As a real game starts: the opening hand first, with its bar under the table.
      table = dealt(n);
      dims = { w, h };
      const r = render(el(table));
      await measured(w, h, 64);
      table = playing(table, cards);
      r.rerender(el(table));
      await settle();
      await measured(w, h);
      const start = seen();
      await turnTo(r, h, w, first);
      const portrait = seen();
      expect(portrait.drawn).not.toEqual(start.drawn);
      await turnTo(r, w, h, first);
      expect(seen()).toEqual(start);
      await turnTo(r, h, w, first);
      expect(seen()).toEqual(portrait);
      r.unmount();
    }
  });
}

describe('what the player moved', () => {
  const start = async () => {
    table = playing(dealt(2), [14, 9]);
    dims = { w: 1180, h: 820 };
    const r = render(el(table));
    await settle();
    await measured(1180, 820);
    return r;
  };
  /** As the camera's pan leaves it. */
  const pan = async (c: Camera, by: number) => {
    c.touched.value = true; c.follow.value = false; c.tx.value += by;
    c.intent.value = { x: -(c.tx.value + by) / c.scale.value, y: -c.ty.value / c.scale.value, width: c.vw.value / c.scale.value, height: c.vh.value / c.scale.value };
    await settle();
  };

  it('a board moved in portrait does not come along to landscape, and is there again in portrait', async () => {
    const r = await start();
    const before = seen();
    await turnTo(r, 820, 1180);
    await pan(mockPanes.cameras.mine, 90);
    const moved = cam(mockPanes.cameras.mine);
    await turnTo(r, 1180, 820);
    expect(seen()).toEqual(before);
    await turnTo(r, 820, 1180);
    expect(cam(mockPanes.cameras.mine)).toEqual(moved);
  });

  it('a board moved in landscape is whole in portrait and where it was left on the way back', async () => {
    const r = await start();
    await pan(mockPanes.cameras.mine, 90);
    const moved = cam(mockPanes.cameras.mine);
    await turnTo(r, 820, 1180);
    expect(mockPanes.cameras.mine.follow.value).toBe(true);
    await turnTo(r, 1180, 820);
    expect(cam(mockPanes.cameras.mine)).toEqual(moved);
  });

  it('the line dragged in portrait stays there: landscape keeps its own', async () => {
    const r = await start();
    const before = seen();
    await turnTo(r, 820, 1180);
    act(() => mockPanes.onHold(0.7));
    await turnTo(r, 1180, 820);
    expect(seen()).toEqual(before);
    await turnTo(r, 820, 1180);
    expect(mockPanes.share).toBe(0.7);
  });

  it('what is open stays open: their zones, the menu, and the life total', async () => {
    const r = await start();
    fireEvent.press(screen.getByTestId('their-name'));
    fireEvent.press(screen.getByLabelText(tw('bar.more')));
    await measured(1180, 820);
    const before = seen();
    await turnTo(r, 820, 1180);
    expect(screen.getByTestId('zone-rail-1')).toBeTruthy();
    expect(screen.getByText(tw('menu.untapAll'))).toBeTruthy();
    await turnTo(r, 1180, 820);
    expect(seen()).toEqual(before);
  });

  it('the opening view fits the view it was just measured at', async () => {
    await start();
    const { mine } = mockPanes.cameras;
    expect(mine.vw.value).toBe(976);
    expect(mine.scale.value).toBeGreaterThan(0.3);
  });
});

it('a phone that is never turned: a banner coming and going still moves no card', async () => {
  mockInsets = { top: 47, bottom: 34, left: 0, right: 0 };
  table = playing(dealt(2), [9, 9]);
  dims = { w: 390, h: 844 };
  render(el(table));
  await measured(390, 844);
  const before = seen();
  await measured(390, 844, 40);
  await measured(390, 844);
  expect(seen()).toEqual(before);
  mockInsets = { top: 24, bottom: 20, left: 0, right: 0 };
});
