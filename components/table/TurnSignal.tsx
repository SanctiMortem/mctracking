/**
 * "Your turn", said on the board (when: useTurnSignal.ts). A plate grows out of the handle on the table's middle line, a gold
 * line runs from it along the top of your side and down its edges, and the plate goes back; the line stays for as
 * long as it is your turn. Transform and opacity only, native driver, nothing left running; touches go through it.
 *
 * Under the hand, the event line and everything that opens (layers.ts). Reduced motion: the same plate and line, still.
 */
import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Text, Vibration, View } from 'react-native';

import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { Z } from './layers';
import { tableStyles } from './Sheet';
import type { Box } from './tableLayout';
import { SAY_MS } from './useTurnSignal';
import { tw } from './words';

const PLATE_W = 210;
const PLATE_H = 48;

export const TurnSignal = memo(function TurnSignal({ box, online, say, due = false, onSaid }: {
  /** Your side of the table; its line is drawn round it. */
  box: Box;
  /** The table's middle line is the top of your side: the plate sits on it. Otherwise it stands inside your side. */
  online: boolean;
  /** The turn to say now, once. */
  say: number | null;
  /** It is still to be said: the line waits for it. */
  due?: boolean;
  onSaid: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const still = useReduceMotion();
  // 0..1 over SAY_MS: 0 nothing yet, 1 the plate gone and the line whole.
  const t = useRef(new Animated.Value(due ? 0 : 1)).current;
  useLayoutEffect(() => { if (say === null) t.setValue(due ? 0 : 1); }, [say, due, t]);
  const done = useRef(onSaid);
  done.current = onSaid;
  useEffect(() => {
    if (say === null) return;
    AccessibilityInfo.announceForAccessibility(tw('label.yourTurn'));
    if (Platform.OS === 'android') Vibration.vibrate(30); // as the event line's tick: iOS needs a native build
    if (still) {
      const wait = setTimeout(() => done.current(), SAY_MS);
      return () => clearTimeout(wait);
    }
    t.setValue(0);
    const run = Animated.timing(t, { toValue: 1, duration: SAY_MS, easing: Easing.linear, useNativeDriver: true });
    run.start(({ finished }) => { if (finished) done.current(); });
    return () => run.stop();
  }, [say, still, t]);

  const at = (inputRange: number[], outputRange: number[], easing?: (n: number) => number) => t.interpolate({ inputRange, outputRange, easing, extrapolate: 'clamp' });
  const plate = still ? null : {
    opacity: at([0, 0.05, 0.86, 1], [0, 1, 1, 0]),
    transform: [{ scaleX: at([0, 0.13, 0.19, 0.84, 1], [0.21, 1.06, 1, 1, 0.21]) }, { scaleY: at([0, 0.13, 0.19, 0.84, 1], [0.38, 1.06, 1, 1, 0.38]) }],
  };
  const side = Math.max(0, box.height);
  const down = at([0.34, 0.58], [0, 1], Easing.out(Easing.cubic));
  // (Scaled from its top end: moved up by half of what it lacks.)
  const fall = still ? null : { transform: [{ translateY: at([0.34, 0.58], [-side / 2, 0], Easing.out(Easing.cubic)) }, { scaleY: down }] };
  return (
    <View pointerEvents="none" style={[styles.side, { left: box.x, top: box.y, width: box.width, height: side }]} testID="turn-mine">
      <Animated.View style={[styles.edge, styles.top, still ? null : { transform: [{ scaleX: at([0.1, 0.36], [0, 1], Easing.inOut(Easing.cubic)) }] }]} />
      <Animated.View style={[styles.edge, styles.left, fall]} />
      <Animated.View style={[styles.edge, styles.right, fall]} />
      {say !== null ? (
        <Animated.View style={[styles.plate, { left: (box.width - PLATE_W) / 2, top: online ? -PLATE_H / 2 : Math.max(8, side * 0.3 - PLATE_H / 2) }, plate]} testID="turn-say">
          <Text style={styles.words} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{tw('label.yourTurn')}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
});

/** One small beat, each time `n` goes up: the game waits for you in someone else's turn. */
export function useBeat(n: number) {
  const still = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  const last = useRef(n);
  useEffect(() => {
    if (n === last.current) return;
    last.current = n;
    if (still) return;
    v.setValue(0);
    const run = Animated.timing(v, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    run.start();
    return () => { run.stop(); v.setValue(0); };
  }, [n, still, v]);
  return { transform: [{ scale: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.14, 1] }) }] };
}

const createStyles = tableStyles((T) => ({
  side: { position: 'absolute' as const, zIndex: Z.turnSay },
  edge: { position: 'absolute' as const, backgroundColor: T.turn },
  top: { left: 0, right: 0, top: 0, height: 3 },
  left: { left: 0, top: 0, bottom: 0, width: 3 },
  right: { right: 0, top: 0, bottom: 0, width: 3 },
  plate: { position: 'absolute' as const, width: PLATE_W, height: PLATE_H, borderRadius: PLATE_H / 2, paddingHorizontal: 16, backgroundColor: T.turn, alignItems: 'center' as const, justifyContent: 'center' as const },
  words: { fontFamily: T.fontTitle, fontSize: 24, lineHeight: 32, color: T.onAccent },
}));
