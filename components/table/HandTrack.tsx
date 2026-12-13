/**
 * The open hand's sideways scroll (HandFan), done with our own gestures instead of a scroll view.
 *
 * Why: react-native-gesture-handler's ScrollView never lets go once it starts (disallowInterruption),
 * and on iOS it starts on movement in any direction, so it raced every card's drag: a sideways swipe
 * sometimes became a drag, and a drag out of the hand was cancelled half-way (its drop targets popped
 * up and vanished). Now each card's own gesture decides scroll or drag (dragIntent.ts handIntent) and
 * moves `offset`; this track's pan only takes swipes that start beside the cards, and waits for a card.
 */
import { type ReactNode, useCallback, useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDecay, withTiming } from 'react-native-reanimated';

import type { HandScroll } from './DragLayer';
import { clampScroll, HAND_SLOP_PX } from './dragIntent';

export interface HandScrollState {
  scroll: HandScroll;
  /** Bring a position into view (the lifted card). */
  scrollTo: (x: number) => void;
}

export function useHandScroll(trackWidth: number, width: number): HandScrollState {
  const offset = useSharedValue(0);
  const max = useSharedValue(trackWidth - width);
  const from = useSharedValue(0);
  useEffect(() => {
    max.value = trackWidth - width;
    offset.value = clampScroll(offset.value, trackWidth - width);
  }, [trackWidth, width, max, offset]);

  const track = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-HAND_SLOP_PX, HAND_SLOP_PX])
        .failOffsetY([-2 * HAND_SLOP_PX, 2 * HAND_SLOP_PX])
        .onTouchesDown(() => {
          cancelAnimation(offset);
        })
        .onStart((e) => {
          from.value = offset.value + e.translationX;
        })
        .onUpdate((e) => {
          offset.value = clampScroll(from.value - e.translationX, max.value);
        })
        .onEnd((e) => {
          offset.value = withDecay({ velocity: -e.velocityX, clamp: [0, Math.max(0, max.value)] });
        }),
    [offset, max, from],
  );
  const scroll = useMemo<HandScroll>(() => ({ offset, max, track }), [offset, max, track]);
  const scrollTo = useCallback(
    (x: number) => {
      offset.value = withTiming(clampScroll(x, max.value), { duration: 220 });
    },
    [offset, max],
  );
  return useMemo(() => ({ scroll, scrollTo }), [scroll, scrollTo]);
}

export function HandTrack({ hand, width, trackWidth, height, children }: { hand: HandScrollState; width: number; trackWidth: number; height: number; children: ReactNode }) {
  const { offset, track } = hand.scroll;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -offset.value }] }));
  return (
    <GestureDetector gesture={track!}>
      <View style={{ width, height, overflow: 'hidden' }} testID="hand-track">
        <Animated.View style={[{ width: trackWidth, height }, style]}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}
