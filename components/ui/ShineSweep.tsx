/**
 * ShineSweep — a soft band of light that crosses its parent now and then.
 *
 * Drop it in as the LAST child of a gold element (a primary button, the active
 * player's panel). It fills the parent, takes no touches and draws nothing
 * unless all of these hold:
 *   - the active theme defines `effects.shine` (themes with a metal accent),
 *   - the player picked "Moving band" in Labs > Gold shine,
 *   - the system "reduce motion" setting is off,
 *   - `active` is true and the screen is focused.
 *
 * Cost: one extra view and one small SVG gradient per use. The sweep is a
 * single translateX driven by Reanimated on the UI thread: no React render
 * and no layout per frame. Between sweeps nothing animates. Keep it to a
 * handful of elements on a screen; do not put it on list rows.
 */
import { useEffect, useId, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useIsFocused } from 'expo-router';

import { useTheme } from '@/contexts/ThemeContext';
import { useReduceMotion } from '@/hooks/useReduceMotion';

interface ShineSweepProps {
  /** Run only while this is true (e.g. only for the player whose turn it is). Default true. */
  active?: boolean;
  /** Milliseconds from the start of one sweep to the start of the next. Default 5000. */
  period?: number;
  /** Milliseconds one sweep takes to cross. Default 1100. */
  duration?: number;
  /** Sweep once when it becomes active, then stop. Default false (repeat). */
  once?: boolean;
  /** Multiplies the theme's shine opacity; use below 1 on large surfaces. Default 1. */
  strength?: number;
  /** Light colour, when the theme's pale band is wrong for the surface (e.g. gold light on a dark panel). */
  color?: string;
  /** Corner radius of the parent, so the light is clipped to its shape. */
  borderRadius?: number;
}

/** True when the shine effect may run right now (theme, player switch, reduce motion). */
export function useShineAllowed(): boolean {
  const { theme, goldShine } = useTheme();
  const reduceMotion = useReduceMotion();
  return !!theme.effects?.shine && goldShine === 'band' && !reduceMotion;
}

export function ShineSweep(props: ShineSweepProps) {
  const allowed = useShineAllowed();
  const focused = useIsFocused();
  const active = props.active ?? true;
  // Unmounted when it must not run: no view, no SVG, no animation.
  if (!allowed || !focused || !active) return null;
  return <ShineSweepInner {...props} />;
}

function ShineSweepInner({
  period = 5000,
  duration = 1100,
  once = false,
  strength = 1,
  color,
  borderRadius = 0,
}: ShineSweepProps) {
  const { theme } = useTheme();
  const shine = theme.effects!.shine!;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const progress = useSharedValue(0);
  // SVG ids are page-wide on web; each sweep gets its own.
  const gradientId = `shine${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const bandWidth = Math.max(48, Math.round(size.w * 0.3));
  // The band is slanted, so it needs extra travel to leave completely.
  const slant = size.h * 0.4;
  const from = -bandWidth - slant;
  const to = size.w + slant;

  useEffect(() => {
    if (size.w === 0) return;
    progress.value = 0;
    const sweep = withTiming(1, { duration, easing: Easing.inOut(Easing.quad) });
    progress.value = once
      ? withDelay(250, sweep)
      : withRepeat(
          withSequence(withDelay(600, sweep), withDelay(Math.max(0, period - duration - 600), withTiming(0, { duration: 0 }))),
          -1,
          false,
        );
    return () => cancelAnimation(progress);
  }, [size.w, period, duration, once, progress]);

  const bandStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: from + (to - from) * progress.value }, { skewX: '-20deg' }],
  }));

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) => (Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1 ? prev : { w: width, h: height }));
  };

  return (
    <View style={[StyleSheet.absoluteFill, styles.clip, { borderRadius }]} pointerEvents="none" onLayout={onLayout}>
      {size.w > 0 && (
        <Animated.View style={[styles.band, { width: bandWidth }, bandStyle]}>
          <Svg width={bandWidth} height="100%">
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={color ?? shine.color} stopOpacity={0} />
                <Stop offset="0.5" stopColor={color ?? shine.color} stopOpacity={shine.opacity * strength} />
                <Stop offset="1" stopColor={color ?? shine.color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width={bandWidth} height="100%" fill={`url(#${gradientId})`} />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  band: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
