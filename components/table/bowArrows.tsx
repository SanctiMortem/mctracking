/**
 * The arrows of the show without the lane (BoardShow.tsx, Act; docs/design/combat/BOWED_ARROWS_CONTRACT.md) and of a
 * spell's result (ShowStage.tsx; SPELL_ARROWS_CONTRACT.md): the lane's
 * arrow, bowed. The curved line is drawn once, as a still drawing, and a window slides over it: transform and opacity
 * only, on the UI thread, one clock for the moment. Once drawn an arrow stands still; they leave with the show.
 * Five views each, seven with a number. (jest.setup.js stands in for this file, bowArrows.test.tsx tests the real one.)
 */
import { memo, type ReactNode, useEffect } from 'react';
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import Animated, { Easing, ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { BowArrow } from './bowPaths';
import { COMBAT_TIMES as C } from './combatTimes';
import { useTableColors } from './Sheet';
import { SHOW } from './showTimes';
import { drawn, HeadDrawing, Says } from './stageBlow';

/** How long after an arrow began it has landed. */
const lands = (calm: boolean) => (calm ? C.still : C.arrow);
/**
 * A clock, not a motion: each part reads its own time from it, and decides itself what less motion means (`calm`). Left to the
 * system's setting, Reanimated would put it at its end at once, and everything would be there from the start.
 */
const steady = (ms: number) => ({ duration: ms, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
/** The moment's clock: `t`, in ms from its drawing, as long as its last arrow and what that did need. `leave`: the show goes, in `ms`; `out` is worn by what does not lie in a layer of the show that fades. */
export function useBowClock(arrows: readonly BowArrow[] | null): { t: SharedValue<number>; out: SharedValue<number>; leave: (ms: number) => void } {
  const t = useSharedValue(0), out = useSharedValue(1);
  useEffect(() => {
    if (!arrows?.length) return;
    const ms = Math.max(...arrows.map((a) => a.at)) + C.arrow + SHOW.words;
    t.value = withTiming(ms, steady(ms));
  }, [arrows]); // eslint-disable-line react-hooks/exhaustive-deps
  return { t, out, leave: (ms) => { out.value = withTiming(0, steady(ms)); } };
}

export const BowArrows = memo(function BowArrows({ arrows, t, calm }: { arrows: readonly BowArrow[]; t: SharedValue<number>; calm: boolean }) {
  const T = useTableColors(), ink = (a: BowArrow) => (a.red ? T.danger : T.accent);
  return (
    <>
      {arrows.map((a) => <Line key={`l${a.key}`} t={t} a={a} color={ink(a)} dark={T.bg} calm={calm} />)}
      {arrows.map((a) => <Head key={`h${a.key}`} t={t} a={a} color={ink(a)} dark={T.bg} calm={calm} />)}
      {arrows.map((a) => (a.n === null ? null : <Says key={`n${a.key}`} t={t} p={{ at: a.at, n: a.n, nx: a.says.x, ny: a.says.y, s: a.k }} color={ink(a)} bg={T.bg} text={T.text} font={T.fontMedium} calm={calm} />))}
    </>
  );
});

/** Those of a spell's result, all of it in one layer. `leaving`: the show starts back, they fade as one (with less motion in the show's own time: it is gone by then); what comes after that is not drawn. */
export const SpellArrows = memo(function SpellArrows({ arrows, leaving, calm }: { arrows: readonly BowArrow[] | null; leaving: boolean; calm: boolean }) {
  const { t, out, leave } = useBowClock(arrows);
  useEffect(() => { if (leaving) leave(calm ? SHOW.still : C.arrowsOut); }, [leaving]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: out.value }));
  return arrows?.length ? <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none" testID="spell-arrows"><BowArrows arrows={arrows} t={t} calm={calm} /></Animated.View> : null;
});

interface Part { t: SharedValue<number>; a: BowArrow; color: string; dark: string; calm: boolean }

function Line({ t, a, color, dark, calm }: Part) {
  const { at, k, cx, cy, length, angle, box } = a, turn = `${angle}rad`, end = box.x + box.width;
  // The window's far edge goes with the head, just behind its notch; at the end it is past the drawing's.
  const back = (v: number, on: boolean) => {
    'worklet';
    const e = on ? drawn(v, at, false) : 1;
    if (e >= 1) return 0;
    const x = 2 * (1 - e) * e * cx + e * e * length, dx = (1 - e) * cx + e * (length - cx), dy = (1 - 2 * e) * cy;
    return Math.min(0, x - (4 * k * dx) / (Math.hypot(dx, dy) || 1) - end);
  };
  const window = useAnimatedStyle(() => { const e = drawn(t.value, at, calm); return { opacity: calm ? e : e > 0 ? 1 : 0, transform: [{ rotate: turn }, { translateX: back(t.value, !calm) }] }; }, [a, calm]);
  const still = useAnimatedStyle(() => ({ transform: [{ translateX: -back(t.value, !calm) }] }), [a, calm]);
  return (
    <Animated.View style={[{ position: 'absolute', left: a.bow.from.x + box.x, top: a.bow.from.y + box.y, width: box.width, height: box.height, overflow: 'hidden', transformOrigin: [-box.x, -box.y, 0] }, window]} testID="bow-line">
      <Animated.View style={[StyleSheet.absoluteFill, still]}>
        <Svg width={box.width} height={box.height}>
          <Path d={a.d} stroke={dark} strokeOpacity={0.65} strokeWidth={2.5 * k} strokeLinecap="round" fill="none" />
          <Path d={a.d} stroke={color} strokeWidth={1.5 * k} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/** Its tip on the curve, turned the way the curve goes there. */
function Head({ t, a, color, dark, calm }: Part) {
  const { at, k: size, bow: { from, ctl, to } } = a, c = { x: ctl.x - from.x, y: ctl.y - from.y }, b = { x: to.x - from.x, y: to.y - from.y };
  const style = useAnimatedStyle(() => {
    const e = drawn(t.value, at, calm), k = calm ? 1 : e, s = 1 - k;
    return {
      opacity: calm ? e : Math.min(1, e * 6),
      transform: [{ translateX: 2 * s * k * c.x + k * k * b.x }, { translateY: 2 * s * k * c.y + k * k * b.y }, { rotate: `${Math.atan2(s * c.y + k * (b.y - c.y), s * c.x + k * (b.x - c.x))}rad` }],
    };
  }, [a, calm]);
  return <Animated.View style={[{ position: 'absolute', left: from.x - 8.2 * size, top: from.y - 3.5 * size, width: 9 * size, height: 7 * size, transformOrigin: [8.2 * size, 3.5 * size, 0] }, style]} testID="bow-head"><HeadDrawing k={size} color={color} dark={dark} /></Animated.View>;
}

/** What a card looks like once the last arrow at it has landed (`at`: when that one began): `from` one opacity `to` another. */
export function OnLanding({ t, out, at, from, to, calm, fill, place, children }: { t: SharedValue<number>; out?: SharedValue<number>; at: number; from: number; to: number; calm: boolean; /** As large as what it lies in. */ fill?: boolean; place?: StyleProp<ViewStyle>; children: ReactNode }) {
  const start = at + lands(calm), ms = calm ? C.still : SHOW.words;
  const style = useAnimatedStyle(() => ({ opacity: (from + (to - from) * Math.min(1, Math.max(0, (t.value - start) / ms))) * (out ? out.value : 1) }), [start, ms, from, to]);
  return <Animated.View style={[fill && StyleSheet.absoluteFill, place, style]} pointerEvents="none">{children}</Animated.View>;
}
