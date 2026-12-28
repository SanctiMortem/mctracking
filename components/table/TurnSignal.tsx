/**
 * "Your turn", said on the board (when: useTurnSignal.ts). The lamp turns (Gabo's pick, 2026-12-27, design board
 * docs/design/turn-and-show, T4): pale light falls from the middle line onto your side of the table and fades out before
 * your cards end; it comes once, in under a second, and stays for as long as it is your turn. No line, no box, no words.
 *
 * The game waiting for you in someone else's turn is another, smaller thing: one violet breath behind your life total (Breath).
 *
 * Opacity and transform only, native driver, nothing left running; touches go through. Reduced motion: it is simply there.
 */
import { memo, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useReduceMotion } from '@/hooks/useReduceMotion';

import { Z } from './layers';
import { useTableColors } from './Sheet';
import type { Box } from './tableLayout';
import { SAY_MS } from './useTurnSignal';
import { tw } from './words';

/** How far down your side the light reaches. */
export const LIGHT_H = 156;

const rgb = (hex: string) => { const m = /^#?([0-9a-f]{6})/i.exec(hex); const n = m ? parseInt(m[1], 16) : 0xffffff; return [n >> 16, (n >> 8) & 255, n & 255]; };
/** The light: the theme's gold taken toward its text colour, so it stays a clean pale light on navy and on charcoal. */
export const lampLight = (gold: string, text: string) => { const a = rgb(gold), b = rgb(text); return `rgb(${a.map((v, i) => Math.round(v * 0.45 + b[i] * 0.55)).join(',')})`; };

export const TurnSignal = memo(function TurnSignal({ box, say, due = false, onSaid }: {
  /** Your side of the table: the light falls from its top edge. Null: it lies in your pane (SplitPanes), and is cut where that ends. */
  box: Box | null;
  /** The turn to say now, once. */
  say: number | null;
  /** It is still to be said: the light waits for it. */
  due?: boolean;
  onSaid: () => void;
}) {
  const T = useTableColors();
  const still = useReduceMotion();
  const id = useId();
  // 0: no light yet. 1: the light as it stays.
  const t = useRef(new Animated.Value(due ? 0 : 1)).current;
  useLayoutEffect(() => { if (say === null) t.setValue(due ? 0 : 1); }, [say, due, t]);
  const done = useRef(onSaid);
  done.current = onSaid;
  useEffect(() => {
    if (say === null) return;
    AccessibilityInfo.announceForAccessibility(tw('label.yourTurn'));
    if (still) { t.setValue(1); const wait = setTimeout(() => done.current(), SAY_MS); return () => clearTimeout(wait); }
    t.setValue(0);
    const run = Animated.timing(t, { toValue: 1, duration: SAY_MS, easing: Easing.out(Easing.quad), useNativeDriver: true });
    run.start(({ finished }) => { if (finished) done.current(); });
    return () => run.stop();
  }, [say, still, t]);

  const h = Math.max(0, Math.min(LIGHT_H, box?.height ?? LIGHT_H));
  const light = lampLight(T.turn, T.text);
  // (It opens downward from the line: scaled from its top edge.)
  const grow = t.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const drop = t.interpolate({ inputRange: [0, 1], outputRange: [-h * 0.3, 0] });
  return (
    <Animated.View pointerEvents="none" testID="turn-mine" style={[styles.light, box ? { left: box.x, top: box.y, width: box.width } : styles.inPane, { height: h, opacity: t, transform: still ? [] : [{ translateY: drop }, { scaleY: grow }] }]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={light} stopOpacity={0.15} />
            <Stop offset="0.22" stopColor={light} stopOpacity={0.09} />
            <Stop offset="0.5" stopColor={light} stopOpacity={0.045} />
            <Stop offset="0.78" stopColor={light} stopOpacity={0.015} />
            <Stop offset="1" stopColor={light} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
});

/**
 * One small violet breath behind your life total, each time `n` goes up (the game began to wait for you in someone
 * else's turn); a faint rest of it stays while `on`. Put it inside the life total's own box, before the box's content.
 */
export function Breath({ n, on }: { n: number; on: boolean }) {
  const T = useTableColors();
  const still = useReduceMotion();
  const id = useId();
  const v = useRef(new Animated.Value(0)).current;
  const last = useRef(n);
  useEffect(() => {
    if (!on) { v.setValue(0); return; }
    if (n === last.current) return;
    last.current = n;
    if (still) { v.setValue(1); return; }
    v.setValue(0);
    const run = Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [n, on, still, v]);
  if (!on) return null;
  return (
    <Animated.View pointerEvents="none" testID="waiting-breath" style={[styles.breath, { opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 0.3] }), transform: [{ scale: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.75, 1, 1] }) }] }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={T.priority} stopOpacity={0.46} />
            <Stop offset="0.55" stopColor={T.priority} stopOpacity={0.16} />
            <Stop offset="1" stopColor={T.priority} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  light: { position: 'absolute', zIndex: Z.turnSay },
  inPane: { left: 0, right: 0, top: 0 },
  breath: { position: 'absolute', left: -15, right: -15, top: -13, bottom: -13 },
});
