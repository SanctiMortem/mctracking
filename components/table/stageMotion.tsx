/**
 * The combat lane's one way of moving (CombatStage.tsx): a view that goes to where it is told, by transform and opacity
 * alone, on the UI thread. React says a new place once; nothing here runs per frame in JS, and nothing loops. (The one
 * place for it: jest.setup.js stands in for this file, stageMotion.test.tsx tests the real one.)
 */
import { createContext, type ReactNode, useContext, useEffect, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { COMBAT_EASE, COMBAT_TIMES } from './combatTimes';
import type { Motions } from './stageClock';

export interface Pose { x: number; y: number; scale?: number; scaleY?: number; opacity?: number }

/** What moves now, how long it takes, and whether less motion is asked for: a plain object, so another speed draws nothing. */
export const StageMotions = createContext<Motions>({ ends: new Set(), still: false, now: COMBAT_TIMES.settle });

const EASE = Easing.bezier(...COMBAT_EASE);
const BASE = { position: 'absolute' as const, left: 0, top: 0, transformOrigin: 'left top' as const };

export function Go({ to, from, edge, style, children, pointerEvents, testID }: {
  to: Pose;
  /** Where it comes from, the first time it is drawn; null: it is simply there. */
  from?: Partial<Pose> | null;
  /** A part of the lane itself (the hairline, the light, a divider), not something that stands in it. */
  edge?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  pointerEvents?: 'none' | 'box-none' | 'auto';
  testID?: string;
}) {
  const motions = useContext(StageMotions);
  const { x, y, scale = 1, scaleY = 1, opacity = 1 } = to;
  const start = useRef<Required<Pose>>({ x, y, scale, scaleY, opacity, ...(motions.still ? (from ? { opacity: 0 } : null) : from) }).current;
  const vx = useSharedValue(start.x), vy = useSharedValue(start.y), vs = useSharedValue(start.scale), vsy = useSharedValue(start.scaleY), vo = useSharedValue(start.opacity);
  const at = useRef(start);
  useEffect(() => {
    const was = at.current;
    at.current = { x, y, scale, scaleY, opacity };
    const travels = was.x !== x || was.y !== y || was.scale !== scale || was.scaleY !== scaleY;
    if (!travels && was.opacity === opacity) return;
    if (motions.still) {
      // Less motion: it is there at once, and only comes up.
      vx.value = x; vy.value = y; vs.value = scale; vsy.value = scaleY;
      if (travels) vo.value = 0;
      vo.value = withTiming(opacity, { duration: COMBAT_TIMES.still });
      return;
    }
    const ms = edge ? motions.now.edge : motions.now.cards, dim = motions.now.fade;
    const move = { duration: ms, easing: EASE };
    if (was.x !== x) vx.value = withTiming(x, move);
    if (was.y !== y) vy.value = withTiming(y, move);
    if (was.scale !== scale) vs.value = withTiming(scale, move);
    if (was.scaleY !== scaleY) vsy.value = withTiming(scaleY, move);
    if (was.opacity !== opacity) vo.value = withTiming(opacity, { duration: dim, easing: Easing.linear });
    const end = () => { clear(); vx.value = x; vy.value = y; vs.value = scale; vsy.value = scaleY; vo.value = opacity; };
    const done = setTimeout(() => motions.ends.delete(end), Math.max(ms, dim));
    const clear = () => { clearTimeout(done); motions.ends.delete(end); };
    motions.ends.add(end);
    return clear;
  }, [x, y, scale, scaleY, opacity]); // eslint-disable-line react-hooks/exhaustive-deps
  const moving = useAnimatedStyle(() => ({ opacity: vo.value, transform: [{ translateX: vx.value }, { translateY: vy.value }, { scale: vs.value }, { scaleY: vsy.value }] }));
  return <Animated.View style={[BASE, style, moving]} pointerEvents={pointerEvents} testID={testID}>{children}</Animated.View>;
}
