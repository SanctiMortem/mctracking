/**
 * What the lane answers while a finger is still down (CombatStage.tsx): the light behind the player a carried card is
 * over, and the gold edge of the attacker a line points at. Worked out on the UI thread from the finger's place and the
 * lane's layout; nothing is drawn again for it. (jest.setup.js stands in for this file.)
 */
import { memo } from 'react';
import Animated, { useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Z } from './layers';
import { COMBAT_TIMES } from './combatTimes';
import { useDrag } from './DragLayer';

/** One opponent's part lights up under a carried card. */
export const PartLight = memo(function PartLight({ x, width, height, color, last, first }: { x: number; width: number; height: number; color: string; /** (The outer parts reach to the edge of the table and past it.) */ first: boolean; last: boolean }) {
  const { dragX, dragY, draggingId, carrying, tableX, tableY } = useDrag();
  const over = useDerivedValue(() => {
    const fx = dragX.value - tableX.value;
    return draggingId.value !== '' && carrying.value && dragY.value - tableY.value < height - 4 && (first || fx >= x) && (last || fx < x + width);
  }, [x, width, height, first, last]);
  const style = useAnimatedStyle(() => ({ opacity: withTiming(over.value ? 1 : 0, { duration: COMBAT_TIMES.light }) }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x, top: 0, width, height }, style]} testID="part-light">
      <Svg width={width} height={height}>
        <Defs><RadialGradient id="part" cx="50%" cy="80%" rx="50%" ry="79%"><Stop offset="0" stopColor={color} stopOpacity={0.16} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient></Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#part)" />
      </Svg>
    </Animated.View>
  );
});

/** The attacker nearest the line's tip, edged in gold. `top`, `bottom`: the band a line can point into. */
export const AimEdge = memo(function AimEdge({ spots, middles, top, bottom, color, ratio }: { spots: { x: number; y: number; w: number }[]; middles: number[]; top: number; bottom: number; color: string; ratio: number }) {
  const { dragX, dragY, draggingId, aimingLine, carrying, tableX, tableY } = useDrag();
  const at = useDerivedValue(() => {
    const fx = dragX.value - tableX.value, fy = dragY.value - tableY.value;
    if (draggingId.value === '' || !aimingLine.value || carrying.value || fy < top || fy > bottom) return -1;
    let best = -1, near = Infinity;
    for (let i = 0; i < middles.length; i++) { const d = Math.abs(middles[i] - fx); if (d < near) { near = d; best = i; } }
    return best;
  }, [middles, top, bottom]);
  return <>{spots.map((s, i) => <Edge key={i} i={i} at={at} s={s} color={color} ratio={ratio} />)}</>;
});
function Edge({ i, at, s, color, ratio }: { i: number; at: { value: number }; s: { x: number; y: number; w: number }; color: string; ratio: number }) {
  const style = useAnimatedStyle(() => ({ opacity: at.value === i ? 1 : 0 }), [i]);
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: s.x - 2, top: s.y - 2, width: s.w + 4, height: s.w * ratio + 4, borderWidth: 1.5, borderColor: color, borderRadius: 4, zIndex: Z.laneAim }, style]} testID="aim-edge" />;
}
