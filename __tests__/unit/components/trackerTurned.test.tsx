/**
 * The match tracker turned to portrait and back (owner's iPad, 2026-12-27) draws exactly what it drew at the start:
 * both designs, the "new frames" switch, every arrangement, with life totals, a flipped frame and an open panel kept.
 */
jest.mock('react-native-gesture-handler', () => {
  const g: unknown = new Proxy({}, { get: () => () => g });
  return { Gesture: { Pan: () => g, Tap: () => g, LongPress: () => g, Race: () => g }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: { View }, runOnJS: (f: unknown) => f, withTiming: (v: unknown) => v, useAnimatedStyle: () => ({}), useSharedValue: (v: unknown) => require('react').useRef({ value: v }).current };
});
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/components/ui/ShineSweep', () => ({ ShineSweep: () => null }));
jest.mock('@/components/ui/GHPressable', () => ({ GHPressable: require('react-native').Pressable }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FrameExperimentProvider } from '@/components/match/frameExperiment';
import { TrackerLayout } from '@/components/match/TrackerLayout';
import { CentreControls } from '@/components/tracker/CentreControls';
import { CentreDashboard } from '@/components/tracker/CentreDashboard';
import { HitDragLayer } from '@/components/tracker/HitDragLayer';
import { LifeCounter } from '@/components/tracker/LifeCounter';
import { PlayerDashboard } from '@/components/tracker/PlayerDashboard';
import { DEFAULT_SLOT_ROTATIONS, LAYOUT_VARIANTS } from '@/hooks/useMatchSetup';
import { centreSpot, nameOnTop } from '@/services/centreSpot';

type Design = 'classic' | 'frames' | 'centre';
function Tracker({ n, variant, design }: { n: number; variant: string; design: Design }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const centre = design === 'centre';
  const rot = DEFAULT_SLOT_ROTATIONS[variant] ?? [];
  const sections = Array.from({ length: n }, (_, i) => {
    const shared = {
      playerName: `P${i}`, isDead: false, onMarkDead: () => {}, onRevive: () => {}, cameBack: false, poisonCount: i, cmdDamageTotal: i,
      poisonOverlay: <Text>{`poison ${i}`}</Text>, cmdDamageOverlay: null,
      lifeCounter: <LifeCounter lifeTotal={i === 1 ? 132 : 40 - i * 9} participationId={String(i)} onDelta={() => {}} widthShare={centre ? 0.6 : 1} />,
    };
    return {
      id: String(i), rotation: rot[i] ?? 0, isActive: i === 0,
      content: centre
        ? <CentreDashboard {...shared} isTurn={i === 0} nameOnTop={nameOnTop(variant, n)} onPressName={() => {}} />
        : <PlayerDashboard {...shared} timerSeconds={65} timerActive={i === 0} turnCount={2} onToggleTimer={() => {}} />,
    };
  });
  return (
    <View testID="table" onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <HitDragLayer players={[]} deadIds={new Set()} onHit={() => {}} onSetLife={() => {}}>
        <FrameExperimentProvider enabled={design === 'frames'}><TrackerLayout sections={sections} layoutVariant={variant} /></FrameExperimentProvider>
        {centre ? <CentreControls spot={centreSpot(variant, n)} size={size} undoLabel={null} onUndo={() => {}} onMenu={() => {}} /> : null}
      </HitDragLayer>
    </View>
  );
}

/** Each player's share of the table across and down, as TrackerLayout's rows and columns give it. */
const SLOTS: Record<string, [number, number][]> = {
  '2p-stack': [[1, 1 / 2], [1, 1 / 2]], '2p-side': [[1 / 2, 1], [1 / 2, 1]],
  '3p-top1-bot2': [[1, 1 / 3], [1 / 2, 2 / 3], [1 / 2, 2 / 3]], '3p-left1-right2': [[1 / 2, 1], [1 / 2, 1 / 2], [1 / 2, 1 / 2]], '3p-top2-bot1': [[1 / 2, 2 / 3], [1 / 2, 2 / 3], [1, 1 / 3]],
  '4p-grid': Array(4).fill([1 / 2, 1 / 2]), '4p-pod': [[1, 1 / 4], [1 / 2, 1 / 2], [1 / 2, 1 / 2], [1, 1 / 4]],
};
type Node = ReturnType<typeof screen.UNSAFE_getAllByType>[number];
const say = (at: Node, width: number, height: number) => act(() => at.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }));

/** Everything measured again for a w × h table: the frames, then what is inside each one at the size its frame drew it. */
function turnTo(n: number, variant: string, w: number, h: number) {
  say(screen.getByTestId('table'), w, h);
  const frames = () => screen.UNSAFE_getAllByType(require('@/components/match/PlayerSection').PlayerSection);
  frames().forEach((f, i) => {
    const [across, down] = (SLOTS[variant] ?? Array(n).fill([1 / n, 1]))[i];
    say(f.findAll((x: Node) => typeof x.type === 'string' && !!x.props.onLayout)[0], Math.round(w * across), Math.round(h * down));
  });
  for (const f of frames()) {
    const box = f.findAll((x: Node) => typeof x.type === 'string' && JSON.stringify(StyleSheet.flatten(x.props.style)?.transform ?? '').includes('rotate'))[0];
    const { width, height } = StyleSheet.flatten(box.props.style);
    for (const x of box.findAll((y: Node) => typeof y.type === 'string' && !!y.props.onLayout)) say(x, width * 0.8, height - 52);
  }
}
const drawn = () => JSON.stringify(screen.toJSON(), null, 1).split('\n');

const TABLES = [2, 3, 4, 5, 6].flatMap((n) => (LAYOUT_VARIANTS[n] ?? ['']).map((variant) => [n, variant] as const));
describe.each(['classic', 'frames', 'centre'] as Design[])('%s', (design) => {
  it.each(TABLES)('%i players %s: portrait and back is the same tracker', (n, variant) => {
    render(<Tracker n={n} variant={variant} design={design} />);
    turnTo(n, variant, 1180, 700);
    const start = drawn();
    turnTo(n, variant, 820, 1060);
    const portrait = drawn();
    expect(portrait).not.toEqual(start);
    turnTo(n, variant, 1180, 700);
    expect(drawn()).toEqual(start);
    turnTo(n, variant, 820, 1060);
    expect(drawn()).toEqual(portrait);
  });
});

it('a frame the player turned round and an open counter stay as they are', () => {
  render(<Tracker n={4} variant="4p-grid" design="centre" />);
  turnTo(4, '4p-grid', 1180, 700);
  fireEvent(screen.getByLabelText('P0'), 'longPress');
  fireEvent.press(screen.getAllByLabelText('tracker.poison')[1]);
  const start = drawn();
  expect(screen.getByText('poison 1')).toBeTruthy();
  turnTo(4, '4p-grid', 820, 1060);
  expect(screen.getByText('poison 1')).toBeTruthy();
  turnTo(4, '4p-grid', 1180, 700);
  expect(drawn()).toEqual(start);
});
