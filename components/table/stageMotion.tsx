/**
 * The combat lane's one way of moving (CombatStage.tsx): a view that goes to where it is told, by transform and opacity
 * alone, on the UI thread. React says a new place once; nothing here runs per frame in JS, and nothing loops. (The one
 * place for it: jest.setup.js stands in for this file, stageMotion.test.tsx tests the real one.)
 */
import { createContext, memo, type ReactNode, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { type StyleProp, View, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { TableState } from '@/game';
import { COMBAT_EASE, COMBAT_TIMES } from './combatTimes';
import { usePictureGone } from './laneHold';
import { samePlace } from './samePlace';
import type { Motions } from './stageClock';

export interface Pose { x: number; y: number; scale?: number; scaleY?: number; opacity?: number }

/** What moves now, how long it takes, and whether less motion is asked for: a plain object, so another speed draws nothing. */
export const StageMotions = createContext<Motions>({ ends: new Set(), still: false, now: COMBAT_TIMES.settle });

const EASE = Easing.bezier(...COMBAT_EASE);
const BASE = { position: 'absolute' as const, left: 0, top: 0, transformOrigin: 'left top' as const };

export function Go({ to, from, edge, gone = false, style, children, pointerEvents, testID }: {
  to: Pose;
  /** Where it comes from, the first time it is drawn; null: it is simply there. */
  from?: Partial<Pose> | null;
  /** A part of the lane itself (the hairline, the light, a divider), not something that stands in it. */
  edge?: boolean;
  /** Not to be seen for now: it fades where it stands and goes nowhere, and once out of sight it comes back at its place of then. */
  gone?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  pointerEvents?: 'none' | 'box-none' | 'auto';
  testID?: string;
}) {
  const motions = useContext(StageMotions);
  const { x, y, scale = 1, scaleY = 1, opacity = 1 } = to;
  const start = useRef<Required<Pose>>({ x, y, scale, scaleY, opacity, ...(motions.still ? (from ? { opacity: 0 } : null) : from) }).current;
  const vx = useSharedValue(start.x), vy = useSharedValue(start.y), vs = useSharedValue(start.scale), vsy = useSharedValue(start.scaleY), vo = useSharedValue(start.opacity);
  const at = useRef(start), hid = useRef(gone);
  useEffect(() => {
    if (gone) {
      if (hid.current) return;
      if (at.current.opacity) { at.current = { ...at.current, opacity: 0 }; vo.value = withTiming(0, { duration: motions.still ? COMBAT_TIMES.still : motions.now.fade, easing: Easing.linear }); }
      const end = () => { clear(); hid.current = true; vo.value = 0; };
      const done = setTimeout(end, motions.still ? COMBAT_TIMES.still : motions.now.fade);
      const clear = () => { clearTimeout(done); motions.ends.delete(end); };
      motions.ends.add(end);
      return clear;
    }
    if (hid.current) {
      hid.current = false;
      at.current = { x, y, scale, scaleY, opacity: 0 };
      vx.value = x; vy.value = y; vs.value = scale; vsy.value = scaleY; vo.value = 0;
    }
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
  }, [x, y, scale, scaleY, opacity, gone]); // eslint-disable-line react-hooks/exhaustive-deps
  const moving = useAnimatedStyle(() => ({ opacity: vo.value, transform: [{ translateX: vx.value }, { translateY: vy.value }, { scale: vs.value }, { scaleY: vsy.value }] }));
  return <Animated.View style={[BASE, style, moving]} pointerEvents={pointerEvents} testID={testID}>{children}</Animated.View>;
}

/** The board turns a card in the time of what only fades, with its own curve (CSS "ease-out"). */
const TURN = Easing.bezier(0, 0, 0.58, 1);
/** A card turned a quarter about its middle, as a tapped one lies: while it walks (Go), on the same clock and ended by the same touch. `began`: how it lay when it was first drawn. */
export function Turn({ on, began = on, width, height, children }: { on: boolean; began?: boolean; width: number; height: number; children?: ReactNode }) {
  const motions = useContext(StageMotions);
  const v = useSharedValue(began ? 1 : 0), at = useRef(began);
  useEffect(() => {
    if (at.current === on) return;
    at.current = on;
    const to = on ? 1 : 0;
    if (motions.still) { v.value = to; return; }
    v.value = withTiming(to, { duration: motions.now.fade, easing: TURN });
    const end = () => { clear(); v.value = to; };
    const done = setTimeout(() => motions.ends.delete(end), motions.now.fade);
    const clear = () => { clearTimeout(done); motions.ends.delete(end); };
    motions.ends.add(end);
    return clear;
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const turning = useAnimatedStyle(() => ({ transform: [{ rotate: `${v.value * 90}deg` }] }));
  return <Animated.View style={[{ width, height }, turning]}>{children}</Animated.View>;
}

/** A picture that is let go of; and one a screen reader does not read (the card is gone). */
const OUT = { opacity: 0 }, UNSAID = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };
type PlaceProps = { x: number; y: number; /** Which closing this is, while it begins; 0: none. */ glides?: number; way: SharedValue<number>; style?: StyleProp<ViewStyle>; children?: ReactNode; /** The card of it is gone from this table: its picture stays until the show covers it (laneHold.ts). */ of?: TableState; ghost?: string } & Pick<ViewProps, 'pointerEvents' | 'testID' | 'accessibilityLabel'>;
/**
 * A place in your rows. Changed by the game it is simply there, as any view is. `glides` (the lane closes): it goes from the
 * old place to the new one by the camera's clock (`way`, TableCamera glide). It then stays laid out where it was and carries the
 * difference as a transform for good: a layout and a transform that change together may be a frame apart on a phone.
 */
export const Place = memo(function Place({ x, y, glides, way, style, children, of, ghost, ...rest }: PlaceProps) {
  const gone = usePictureGone(of, ghost);
  const leg = useSharedValue({ x0: 0, y0: 0, x1: 0, y1: 0 });
  const at = useRef({ x, y, left: x, top: y, carries: false }).current;
  const was = useRef({ x, y });
  if (at.x !== x || at.y !== y) {
    if (glides) at.carries = true;
    if (!at.carries) { at.left = x; at.top = y; }
    at.x = x; at.y = y;
  }
  const go = (from: { x: number; y: number }) => {
    was.current = { x, y };
    if (at.carries) leg.value = { x0: from.x - at.left, y0: from.y - at.top, x1: x - at.left, y1: y - at.top };
  };
  useLayoutEffect(() => { if (!glides) go({ x, y }); }, [x, y]); // eslint-disable-line react-hooks/exhaustive-deps
  // (Together with the clock's start, an effect of the table's: told sooner, they would stand at the end for a frame.)
  // (At every closing, also when it stays: the clock starts anew, and the way it went at the last one is over.)
  useEffect(() => { if (glides) go(was.current); }, [x, y, glides]); // eslint-disable-line react-hooks/exhaustive-deps
  const moving = useAnimatedStyle(() => {
    const { x0, y0, x1, y1 } = leg.value;
    if (x0 === x1 && y0 === y1) return { transform: [{ translateX: x1 }, { translateY: y1 }] };
    return { transform: [{ translateX: x0 + (x1 - x0) * way.value }, { translateY: y0 + (y1 - y0) * way.value }] };
  });
  return <Animated.View {...rest} {...(ghost && UNSAID)} style={[style, { left: at.left, top: at.top }, gone && OUT, moving]}>{children}</Animated.View>;
}, samePlace);
/** The same on another player's board, whose rows never glide (they come up after the lane, already in their places). */
export const PlaceStill = memo(function PlaceStill({ x, y, glides: _g, way: _w, style, of, ghost, ...rest }: PlaceProps) {
  const gone = usePictureGone(of, ghost);
  return <View {...rest} {...(ghost && UNSAID)} style={[style, { left: x, top: y }, gone && OUT]} />;
}, samePlace);
