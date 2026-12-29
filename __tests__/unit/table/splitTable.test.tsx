/**
 * The split table's line under a finger (SplitPanes, the real one; jest.setup.js stands in for it elsewhere), and the
 * board with one, two and three opponents.
 */
type Handlers = Record<string, (e?: unknown, ok?: boolean) => void> & { kind: string; used: Record<string, unknown> };
const mockGestures: Handlers[] = [];
import { drawn } from '../../helpers/renders';
/** `on`: time stands still, so what is told to glide stays where it is. */
const mockStuck = { on: false };
const mockTimed: [unknown, { duration: number; easing?: unknown }][] = [];
jest.mock('react-native-gesture-handler', () => {
  const make = (kind: string) => {
    const h = { kind, used: {} } as unknown as Handlers;
    mockGestures.push(h);
    const g: unknown = new Proxy({}, { get: (_t, k: string) => (a: unknown) => { h.used[k] = a; if (typeof a === 'function') h[k] = a as Handlers['x']; return g; } });
    return g;
  };
  return {
    Gesture: { Pan: () => make('Pan'), Tap: () => make('Tap'), Pinch: () => make('Pinch'), LongPress: () => make('LongPress'), Race: () => ({}), Exclusive: () => ({}), Simultaneous: () => ({}) },
    GestureDetector: ({ children }: { children: unknown }) => children,
  };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const { useRef } = require('react');
  const STUCK = {};
  const shared = (first: unknown) => { let now = first; return { get value() { return now; }, set value(v: unknown) { if (v !== STUCK) now = v; } }; };
  return { __esModule: true, default: { View }, runOnJS: (f: unknown) => f, cancelAnimation: () => {}, withDecay: () => 0, withTiming: (v: unknown, o: { duration: number }) => { mockTimed.push([v, o]); return mockStuck.on ? STUCK : v; }, Easing: { bezier: () => 'lane' }, useAnimatedStyle: (f: () => unknown) => f(), useAnimatedReaction: () => {}, useSharedValue: (v: unknown) => { const r = useRef(null); return (r.current ??= shared(v)); } };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: ({ testID }: { testID?: string }) => require('react').createElement(require('react-native').View, { testID }) }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ iid }: { iid: string }) => require('react').createElement(require('react-native').View, { testID: `card-${iid}` }),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
jest.unmock('@/components/table/SplitPanes');

import { type BoardLock, useBoardLock } from '@/components/table/padlock';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { COMBAT_TIMES } from '@/components/table/combatTimes';
import { finishMotions } from '@/components/table/stageClock';
import { clampLine, MIN_MINE, MIN_THEIRS } from '@/components/table/splitLayout';
import { TurnSignal } from '@/components/table/TurnSignal';
import { SplitPanes } from '@/components/table/SplitPanes';
import { apply, createTable, type CardDef, type TableState } from '@/game';

const sv = (value: unknown) => ({ value });
const camera = () => ({ tx: sv(0), ty: sv(0), scale: sv(1), vw: sv(0), vh: sv(0), intent: sv(null) }) as never;

describe('the line under a finger', () => {
  const setup = (axis: 'x' | 'y', share = 0.5) => {
    mockGestures.length = 0;
    const onHold = jest.fn(); const onAuto = jest.fn();
    render(<SplitPanes axis={axis} size={{ width: 600, height: 500 }} share={share} onHold={onHold} onAuto={onAuto} cameras={{ theirs: camera(), mine: camera() }} theirs={<Text>theirs</Text>} mine={<Text>mine</Text>} />);
    return { onHold, onAuto, pan: mockGestures.find((g) => g.kind === 'Pan')!, tap: mockGestures.find((g) => g.kind === 'Tap')! };
  };
  const drag = (pan: Handlers, by: { translationX: number; translationY: number }, ok = true) => { pan.onBegin({ absoluteX: 200, absoluteY: 300 }); pan.onStart(); pan.onUpdate({ absoluteX: 200 + by.translationX, absoluteY: 300 + by.translationY, translationX: 0, translationY: 0 }); if (ok) pan.onEnd({}, true); pan.onFinalize({}, ok); };

  it('while cards are held (a combat of yours) the handle says so, and is still the line', () => {
    const el = (locked: boolean) => <SplitPanes axis="y" size={{ width: 600, height: 500 }} share={0.5} onHold={() => {}} onAuto={() => {}} cameras={{ theirs: camera(), mine: camera() }} theirs={null} mine={null} locked={locked} />;
    const { rerender } = render(el(false));
    expect(screen.getByTestId('split-handle').props.accessibilityLabel).toBe('Line between the boards');
    rerender(el(true));
    expect(screen.getByTestId('split-handle').props.accessibilityLabel).toBe('Line between the boards. The board is locked: cards stay where they are');
    expect(screen.getByTestId('split-handle').props.accessibilityRole).toBe('adjustable');
  });

  it.each(['y', 'x'] as const)('the light of your turn goes with the line at every step of a drag, and the drag draws nothing (%s)', (axis) => {
    mockGestures.length = 0;
    const cams = { theirs: camera(), mine: camera() }, nop = () => {}, light = <TurnSignal box={null} say={null} onSaid={nop} />;
    const el = () => <SplitPanes axis={axis} size={{ width: 600, height: 500 }} share={0.5} onHold={nop} onAuto={nop} cameras={cams} theirs={null} mine={<Text>mine</Text>} light={light} />;
    const { rerender } = render(el());
    const pan = mockGestures.find((g) => g.kind === 'Pan')!;
    const at = (n: ReturnType<typeof screen.getByTestId>) => StyleSheet.flatten(n.props.style) as Record<string, number>;
    const line = () => at(screen.getByTestId('split-line')), pane = () => screen.getByTestId('pane-mine');
    const seen = new Set<number>();
    pan.onBegin({ absoluteX: 200, absoluteY: 300 }); pan.onStart();
    for (let d = 0; d <= 60; d += 6) {
      // (On a phone the same values move these views on the UI thread; here a render reads them.)
      expect(drawn(() => pan.onUpdate({ absoluteX: 200 + d, absoluteY: 300 + d })).total).toBe(0);
      rerender(el());
      const l = within(pane()).getByTestId('turn-mine');
      expect(at(l)).toMatchObject({ left: 0, right: 0, top: 0 });
      const edge = axis === 'y' ? 'top' : 'right';
      expect(at(pane())[edge]).toBe(line()[edge] + 1);
      seen.add(at(pane())[edge]);
    }
    expect(seen.size).toBe(11);
  });

  it('"Whole table": their pane takes the room above the folded lane at once, and gives it back only when it is out of sight', () => {
    jest.useFakeTimers();
    const cams = { theirs: camera(), mine: camera() }, nop = () => {}, size = { width: 375, height: 608 };
    const el = (fold: boolean, open = true) => <SplitPanes axis="y" size={size} share={0.48} onHold={nop} onAuto={nop} cameras={cams} theirs={null} mine={null} lane={{ open, veiled: open && !fold, line: 294, above: fold ? 266 : undefined, node: null }} />;
    const { rerender } = render(el(false));
    const h = (id: string) => (StyleSheet.flatten(screen.getByTestId(id, { includeHiddenElements: true }).props.style) as { height: number; top: number });
    const again = (fold: boolean) => { rerender(el(fold)); rerender(el(fold)); };
    const mine = h('pane-mine').top;
    expect(h('pane-theirs').height).toBe(294);
    again(true);
    expect(h('pane-theirs').height).toBe(266);
    expect(h('pane-mine').top).toBe(mine);
    again(false);
    expect(h('pane-theirs').height).toBe(266);
    act(() => { jest.advanceTimersByTime(250); });
    again(false);
    expect(h('pane-theirs').height).toBe(294);
    expect(h('pane-mine').top).toBe(mine);
    jest.useRealTimers();
  });

  it('a card selected draws the panes again, not the handle', () => {
    const cams = { theirs: camera(), mine: camera() }, nop = () => {};
    let lock!: BoardLock;
    function Phone({ n }: { n: number }) {
      lock = useBoardLock(true, false);
      return <SplitPanes axis="y" size={{ width: 600, height: 500 }} share={0.5} onHold={nop} onAuto={nop} cameras={cams} theirs={null} mine={<Text>{n}</Text>} locked={false} fixed={null} lock={lock} />;
    }
    const { rerender } = render(<Phone n={1} />);
    const again = drawn(() => rerender(<Phone n={2} />));
    if (process.env.SHOW) process.stdout.write(`panes again: ${again.total} ${JSON.stringify(again.by)}\n`);
    expect([again.of('SplitPanes'), again.of('Handle'), again.of('Feather')]).toEqual([1, 0, 0]);
    // The padlock turned: the handle, and nothing beside it.
    const turned = drawn(() => act(() => lock.turn()));
    expect([turned.of('Phone'), turned.of('SplitPanes'), turned.of('Handle')]).toEqual([0, 0, 1]);
  });

  it('the padlock: a tap opens and locks the board and only the handle is drawn; held by a combat it says so, for a moment', () => {
    jest.useFakeTimers();
    let lock!: BoardLock, tables = 0;
    const cams = { theirs: camera(), mine: camera() }, nop = () => {}, size = { width: 600, height: 500 };
    function Phone({ fixed = null, fresh = false }: { fixed?: string | null; fresh?: boolean }) {
      tables++;
      lock = useBoardLock(true, fresh);
      return <SplitPanes axis="y" size={size} share={0.5} onHold={nop} onAuto={nop} cameras={cams} theirs={null} mine={null} locked={!!fixed} fixed={fixed} lock={lock} />;
    }
    mockGestures.length = 0;
    const { rerender } = render(<Phone />);
    const tap = () => act(() => mockGestures.filter((g) => g.kind === 'Tap')[1].onEnd({}, true));
    // A slipped tap is still a tap, and no drag; past that it is a drag, and no tap.
    expect(mockGestures.filter((g) => g.kind === 'Tap').map((g) => g.used.maxDistance)).toEqual([24, 24]);
    expect(mockGestures.find((g) => g.kind === 'Pan')!.used.minDistance).toBe(24);
    expect(screen.getByTestId('split-locked')).toBeTruthy();
    const was = tables;
    tap();
    expect(screen.queryByTestId('split-locked')).toBeNull();
    expect(screen.getByTestId('split-open')).toBeTruthy();
    expect(lock.held.value).toBe(false);
    expect(tables).toBe(was);
    fireEvent(screen.getByTestId('split-handle'), 'accessibilityAction', { nativeEvent: { actionName: 'lock' } });
    expect(lock.held.value).toBe(true);
    tap();
    // In a combat of yours: closed whatever it was, and it stays as it was for afterwards.
    rerender(<Phone fixed="Held during combat" />);
    expect(screen.getByTestId('split-locked')).toBeTruthy();
    tap();
    expect(screen.getByTestId('split-said')).toHaveTextContent('Held during combat');
    act(() => { jest.advanceTimersByTime(1200); });
    expect(screen.queryByTestId('split-said')).toBeNull();
    rerender(<Phone />);
    expect(screen.getByTestId('split-open')).toBeTruthy();
    // A new game starts locked.
    rerender(<Phone fresh />);
    expect(screen.getByTestId('split-locked')).toBeTruthy();
    jest.useRealTimers();
  });

  const split = (axis: 'x' | 'y', lane: { open: boolean; veiled: boolean; line: number } | null, onHold = jest.fn()) => (
    <SplitPanes axis={axis} size={{ width: 600, height: 500 }} share={0.5} onHold={onHold} onAuto={() => {}} cameras={{ theirs: camera(), mine: camera() }} theirs={null} mine={null} lane={lane && { ...lane, node: <Text>the lane</Text> }} />
  );

  it('the combat lane lies over their board, which stays: it only goes out of sight, and takes no touch meanwhile', () => {
    const { rerender } = render(split('y', { open: false, veiled: false, line: 250 }));
    expect(screen.getByText('the lane')).toBeTruthy();
    expect(screen.getByTestId('pane-theirs').props.pointerEvents).toBe('auto');
    rerender(split('y', { open: true, veiled: true, line: 250 }));
    expect(screen.getByTestId('pane-theirs', { includeHiddenElements: true }).props.pointerEvents).toBe('none');
    // "Whole table": their board is back, the lane is not gone.
    rerender(split('y', { open: true, veiled: false, line: 250 }));
    expect(screen.getByTestId('pane-theirs').props.pointerEvents).toBe('auto');
    expect(screen.getByText('the lane')).toBeTruthy();
  });

  it('the lane closing: the line glides back, also when the table changes height with it or on the way', () => {
    const at = (open: boolean, height: number) => <SplitPanes axis="y" size={{ width: 375, height }} share={0.4} onHold={() => {}} onAuto={() => {}} cameras={{ theirs: camera(), mine: camera() }} theirs={null} mine={null} lane={{ open, veiled: open, line: 294, node: null }} />;
    const { rerender } = render(at(true, 608));
    const lines = () => mockTimed.filter(([, o]) => o.easing === 'lane');
    mockTimed.length = 0;
    rerender(at(false, 600));
    expect(lines()).toEqual([[240, { duration: 960, easing: 'lane' }]]);
    rerender(at(false, 620));
    expect(lines().length).toBe(2);
    expect(lines()[1][0]).toBe(248);
    expect(lines()[1][1].duration).toBeLessThanOrEqual(960);
  });

  it('a finger down while the lane closes: the line is where it was going, with the cards; at rest a touch moves nothing', () => {
    const mine = camera();
    const at = (open: boolean) => <SplitPanes axis="y" size={{ width: 375, height: 600 }} share={0.4} onHold={() => {}} onAuto={() => {}} cameras={{ theirs: camera(), mine }} theirs={null} mine={null} lane={{ open, veiled: open, line: 294, node: null }} />;
    // (The time here never passes: what is told to glide stays where it was.)
    mockStuck.on = true;
    const { rerender } = render(at(true));
    const top = () => (StyleSheet.flatten(screen.getByTestId('pane-mine').props.style) as { top: number }).top;
    rerender(at(false)); rerender(at(false));
    expect(top()).toBe(294);
    finishMotions({ ends: new Set(), still: false, now: COMBAT_TIMES.close });
    rerender(at(false));
    expect(top()).toBe(240);
    mockStuck.on = false;
  });

  it('with the lane open the line is not dragged: a padlock stands for its handle', () => {
    const onHold = jest.fn();
    const { rerender } = render(split('y', { open: false, veiled: false, line: 250 }, onHold));
    expect(screen.queryByTestId('split-locked')).toBeNull();
    rerender(split('y', { open: true, veiled: true, line: 250 }, onHold));
    expect(screen.getByTestId('split-locked')).toBeTruthy();
    fireEvent(screen.getByTestId('split-handle'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(onHold).not.toHaveBeenCalled();
  });

  it('"Whole table": their board takes the room above the lane, never under it', () => {
    const el = (above?: number) => <SplitPanes axis="y" size={{ width: 390, height: 600 }} share={0.5} onHold={() => {}} onAuto={() => {}} cameras={{ theirs: camera(), mine: camera() }} theirs={null} mine={null} lane={{ open: true, veiled: above === undefined, line: 300, above, node: null }} />;
    const { rerender } = render(el());
    const tall = () => (StyleSheet.flatten(screen.getByTestId('pane-theirs', { includeHiddenElements: true }).props.style) as { height: number }).height;
    expect(tall()).toBe(300);
    rerender(el(186)); rerender(el(186));
    expect(tall()).toBe(186);
  });

  it('a table side by side has no lane', () => {
    render(split('x', { open: true, veiled: true, line: 250 }));
    expect(screen.queryByText('the lane')).toBeNull();
  });

  it('dragged down their board grows, and React hears once, when it is let go', () => {
    const { onHold, pan } = setup('y');
    pan.onBegin({ absoluteX: 0, absoluteY: 0 }); pan.onStart(); pan.onUpdate({ absoluteX: 0, absoluteY: 20 }); pan.onUpdate({ absoluteX: 3, absoluteY: 50 });
    expect(onHold).not.toHaveBeenCalled();
    pan.onEnd({}, true); pan.onFinalize({}, true);
    expect(onHold.mock.calls).toEqual([[300 / 500]]);
  });

  it('it stops where a board would become too small', () => {
    const { onHold, pan } = setup('y');
    drag(pan, { translationX: 0, translationY: 900 });
    drag(pan, { translationX: 0, translationY: -900 });
    expect(onHold.mock.calls.map(([s]) => Math.round(s * 500))).toEqual([500 - MIN_MINE, MIN_THEIRS]);
  });

  it('side by side (a phone on its side), theirs on the right: dragged left it grows', () => {
    const { onHold, pan } = setup('x');
    drag(pan, { translationX: -60, translationY: 0 });
    expect(onHold).toHaveBeenCalledWith(360 / 600);
  });

  it('a drag taken away half-way holds nothing; a double tap goes back to automatic', () => {
    const { onHold, onAuto, pan, tap } = setup('y');
    drag(pan, { translationX: 0, translationY: 80 }, false);
    expect(onHold).not.toHaveBeenCalled();
    expect(tap.used.numberOfTaps).toBe(2);
    tap.onEnd({}, true);
    expect(onAuto).toHaveBeenCalledTimes(1);
  });

  it('no manualActivation (it leaves the app without taps on iOS), and the drag waits for a distance', () => {
    const { pan } = setup('y');
    for (const g of mockGestures) expect(Object.keys(g.used)).not.toContain('manualActivation');
    expect(pan.used.minDistance).toBeGreaterThan(0);
  });

  it('with a screen reader: a swipe on the handle moves it, a double tap gives it back (there is no lock here)', () => {
    const { onHold, onAuto } = setup('y');
    const handle = screen.getByLabelText('Line between the boards');
    fireEvent(handle, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(onHold.mock.calls[0][0]).toBeCloseTo(0.6);
    fireEvent(handle, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(onAuto).toHaveBeenCalled();
  });

  it('side by side and back leaves nothing of the other direction (an animated style keeps what it is not told)', () => {
    const drawn = (axis: 'x' | 'y') => {
      setup(axis);
      const of = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style);
      const { width, height } = of('pane-theirs'); const { top, right } = of('pane-mine');
      return { width, height, top, right };
    };
    expect(drawn('y')).toEqual({ width: 'auto', height: 250, top: 250, right: 0 });
    expect(drawn('x')).toEqual({ width: 300, height: 'auto', top: 0, right: 300 });
  });

  it('the drawn line keeps to the limits whatever it is asked for', () => {
    setup('y', 0.99);
    expect(StyleSheet.flatten(screen.getByTestId('pane-theirs').props.style).height).toBe(clampLine(495, 500));
  });
});

describe('the board', () => {
  const BEAR: CardDef = { id: 'Bear', name: 'Bear', typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2' } as CardDef;
  const table = (n: number, active = 0): TableState => {
    let t = createTable(['Gabo', 'Ana', 'Beto', 'Caro'].slice(0, n).map((name) => ({ name, deck: { deckId: name, name, commanders: [], library: [{ def: BEAR, quantity: 20 }] } })));
    for (const p of t.players) { t = apply(t, { type: 'keep', seat: p.seat } as never); t = apply(t, { type: 'move', seat: p.seat, iids: [t.players[p.seat].zones.library[0]], to: 'battlefield' }); }
    return { ...t, activeSeat: active };
  };
  const el = (t: TableState) => <TableBoard game={{ state: t, log: [], canUndo: false, dispatch: () => true, undo: () => {} }} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />;

  it('alone there is no line', () => {
    render(el(table(1)));
    expect(screen.queryByTestId('split-table')).toBeNull();
    expect(screen.getByTestId('mat-0')).toBeTruthy();
  });

  it('two players: both boards, no small ones; their name opens and closes their zones', () => {
    render(el(table(2)));
    expect(screen.getByTestId('split-handle')).toBeTruthy();
    expect(screen.getByTestId('mat-1')).toBeTruthy();
    expect(screen.queryByTestId('glance')).toBeNull();
    fireEvent.press(screen.getByTestId('their-name'));
    expect(screen.getByTestId('zone-rail-1')).toBeTruthy();
    fireEvent.press(screen.getByTestId('their-name'));
    expect(screen.queryByTestId('zone-rail-1')).toBeNull();
  });

  it('four players: one large, two small; a tap on a small one swaps them, and the next turn takes over', () => {
    const t = table(4, 1);
    const r = render(el(t));
    expect(screen.getByTestId('mat-1')).toBeTruthy();
    expect(screen.queryByTestId('glance-1')).toBeNull();
    expect(screen.getByLabelText(/^Beto: 1 of 1 creatures untapped, 0 of 0 lands untapped/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('glance-3'));
    expect(screen.getByTestId('mat-3')).toBeTruthy();
    expect(screen.getByTestId('glance-1')).toBeTruthy();
    r.rerender(el({ ...t, activeSeat: 2, turn: t.turn + 1 }));
    expect(screen.getByTestId('mat-2')).toBeTruthy();
    expect(screen.queryByTestId('mat-3')).toBeNull();
  });

  it('a player who lost leaves the table to the others', () => {
    const t = table(4);
    render(el({ ...t, players: t.players.map((p) => (p.seat === 2 ? { ...p, lost: true } : p)) } as TableState));
    expect(screen.queryByTestId('glance-2')).toBeNull();
    expect(screen.getByTestId('glance-3')).toBeTruthy();
  });
});
