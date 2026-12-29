/**
 * The foot of the table (EventLine.tsx): the event line slides up over it, and what stands there (the hand, the round
 * buttons, a card's details) rides up by the same amount, so the line covers none of it. All on the UI thread; the
 * boards and the table keep their size. (The one place for it: jest.setup.js stands in for this file.)
 */
import { useEffect } from 'react';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export type Lift = SharedValue<number>;
export const Foot = Animated.View;
export const LINE_MOVE_MS = 200;

/** How far things are lifted now, on its way to `height`. */
export function useLift(height: number): Lift {
  const lift = useSharedValue(0);
  useEffect(() => { lift.value = withTiming(height, { duration: LINE_MOVE_MS }); }, [height, lift]);
  return lift;
}

/** Where something at the foot stands: `from` without the line. */
export function useFoot(lift: Lift | undefined, from = 0) {
  return useAnimatedStyle(() => ({ bottom: from + (lift ? lift.value : 0) }), [lift, from]);
}

/** The line's own way in and out, from under the edge. `there`: it takes the place of words that stood there, so it is up at once. */
export function useSlide(up: boolean, height: number, there = false) {
  const at = useSharedValue(there && up ? 1 : 0);
  useEffect(() => { at.value = withTiming(up ? 1 : 0, { duration: LINE_MOVE_MS }); }, [up, at]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: (1 - at.value) * height }] }), [height]);
}
