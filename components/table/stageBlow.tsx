/**
 * The arrows of the damage moment (CombatStage.tsx, ShowStage.tsx): made ready beforehand, each laid where its hit goes
 * when the beat starts, then only stretched, moved and faded, all on one clock of the UI thread. Once drawn an arrow
 * stands still; they leave as one. (jest.setup.js stands in for this file, stageBlow.test.tsx tests the real one.)
 */
import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { Easing, ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { seeThrough } from './color';
import { Z } from './layers';
import { BLOW_LINES, COMBAT_TIMES as C } from './combatTimes';
import { useTableColors } from './Sheet';
import { ARROW, type ArrowPath } from './stageArrows';

/** The curve they are drawn with. */
const DRAWN = Easing.bezierFn(0, 0, 0.58, 1);
/**
 * Times and fades, never a way travelled: they run as they are with less motion too (`calm` says what is not to travel). Left
 * to the phone's setting, Reanimated puts a value at its end at once, a waiting one too: every arrow was there together, and
 * those of the first strike were gone before they came.
 */
const steady = (to: number, ms: number) => withTiming(to, { duration: ms, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
const after = (wait: number, to: number, ms: number) => withDelay(wait, steady(to, ms), ReduceMotion.Never);

/**
 * `run`: a new one starts the arrows; null: made ready, none out. `last`: they stand until `run` is null or another; else
 * they are gone by `next`, ms from their start. `calm`: nothing travels, each fades in whole at its own time.
 */
export const BlowArrows = memo(function BlowArrows({ arrows, run, next, calm, cut = false, z = Z.laneBlow }: { arrows: ArrowPath[]; run: string | null; next?: number; calm: boolean; /** With less motion what they lie on goes at once: they go in that same drawing, or they would point at other cards. */ cut?: boolean; /** Over what; 0: over what comes before it only. */ z?: number }) {
  const T = useTableColors();
  const t = useSharedValue(0), out = useSharedValue(1);
  // (They stay as they were while they leave.)
  const [shown, setShown] = useState<{ run: string | null; arrows: ArrowPath[] }>({ run: null, arrows: [] });
  let now = shown;
  if (run !== null && shown.run !== run) setShown(now = { run, arrows });
  else if (run === null && shown.run !== null && calm && cut) setShown(now = { run, arrows: [] });
  const was = useRef<string | null>(null);
  useEffect(() => {
    if (run === null) {
      if (was.current === null) return;
      was.current = null;
      if (calm && cut) { out.value = 0; return; }
      out.value = steady(0, C.arrowsOut);
      const gone = setTimeout(() => setShown({ run: null, arrows: [] }), C.arrowsOut);
      return () => clearTimeout(gone);
    }
    was.current = run;
    const ms = Math.max(0, ...now.arrows.map((a) => a.at)) + C.arrowNumber + C.arrowNumberIn;
    t.value = 0; out.value = 1;
    t.value = steady(ms, ms);
    if (next !== undefined) out.value = after(next - C.arrowsNext, 0, C.arrowsNext);
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = useAnimatedStyle(() => ({ opacity: out.value }));
  const dark = T.bg, slots = Array.from({ length: BLOW_LINES }, (_, i) => now.arrows[i]);
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 0 }, leave]} pointerEvents="none" testID="blow-under">
        {slots.map((p, i) => (p?.under ? <Shaft key={i} t={t} p={p} color={p.red ? T.danger : T.accent} dark={dark} calm={calm} /> : null))}
      </Animated.View>
      {now.arrows.some((p) => p.middle) ? (
        <Animated.View style={[StyleSheet.absoluteFill, { zIndex: Z.laneShared }, leave]} pointerEvents="none" testID="blow-middle">
          {slots.map((p, i) => (p?.middle ? <Shaft key={i} t={t} p={p} color={p.red ? T.danger : T.accent} dark={dark} calm={calm} /> : null))}
        </Animated.View>
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, { zIndex: z }, leave]} pointerEvents="none" testID="blow-over">
        {slots.map((p, i) => (p?.under || p?.middle ? null : <Shaft key={`s${i}`} t={t} p={p} color={p?.red ? T.danger : T.accent} dark={dark} calm={calm} />))}
        {slots.map((p, i) => <Head key={`h${i}`} t={t} p={p} color={p?.red ? T.danger : T.accent} dark={dark} calm={calm} />)}
        {slots.map((p, i) => (p && p.n !== null ? <Says key={`n${i}`} t={t} p={p} color={p.red ? T.danger : T.accent} bg={T.bg} text={T.text} font={T.fontMedium} calm={calm} /> : null))}
      </Animated.View>
    </>
  );
}, (a, b) => a.run === b.run && a.calm === b.calm);

/**
 * What the lane said would come (its totals, what gets through) gives way to the blow: one opacity, worn by the parts
 * that say it (PlanView, PlanText). `out`: a number, they fade so many ms from now; true, they are gone and stay so;
 * false, they stand (more damage is still to come); null: none is drawn, nothing changes.
 */
export function usePlanOut(out: number | boolean | null, calm: boolean) {
  const o = useSharedValue(out === true ? 0 : 1), was = useRef(out ?? false);
  useEffect(() => {
    const had = was.current;
    if (out === null || had === out) { if (typeof out !== 'number') return; } else was.current = out;
    if (out === true && had !== false) return;
    const ms = calm ? C.still : C.planOut;
    o.value = typeof out === 'number' ? after(out, 0, ms) : steady(out ? 0 : 1, ms);
  }, [out]); // eslint-disable-line react-hooks/exhaustive-deps
  return useAnimatedStyle(() => ({ opacity: o.value }));
}
export const PlanView = Animated.View, PlanText = Animated.Text;

interface Part { t: SharedValue<number>; p: ArrowPath | undefined; color: string; dark: string; calm: boolean }
/** How far it is drawn, 0 to 1. */
export function drawn(t: number, at: number, calm: boolean): number {
  'worklet';
  const x = Math.min(1, Math.max(0, (t - at) / (calm ? C.still : C.arrow)));
  return calm ? x : DRAWN(x);
}
/**
 * One view each for the shaft and the number, and one that carries the head's drawing: an arrow is three views, five with
 * its number. Turned about its own start; the turn and the motion are one transform.
 */
const START = 'left center' as const;

function Shaft({ t, p, color, dark, calm }: Part) {
  const at = p?.at ?? 0, k = p?.k ?? 1, on = !!p, turn = `${p?.angle ?? 0}rad`, height = 1.5 * k;
  const style = useAnimatedStyle(() => { const e = on ? drawn(t.value, at, calm) : 0; return { opacity: calm ? e : e > 0 ? 1 : 0, transform: [{ rotate: turn }, { scaleX: calm ? 1 : Math.max(0.001, e) }] }; }, [at, calm, on, turn]);
  return <Animated.View style={[{ position: 'absolute', left: p?.x ?? 0, top: (p?.y ?? 0) - height / 2, width: Math.max(1, (p?.length ?? 0) - ARROW.tuck * k), height, borderRadius: k, backgroundColor: color, outlineWidth: 0.5, outlineColor: seeThrough(dark, 0.65), outlineStyle: 'solid', transformOrigin: START }, style]} testID="blow-shaft" />;
}

function Head({ t, p, color, dark, calm }: Part) {
  const at = p?.at ?? 0, k = p?.k ?? 1, on = !!p, turn = `${p?.angle ?? 0}rad`, end = Math.max(0, (p?.length ?? 0) - ARROW.head * k);
  const style = useAnimatedStyle(() => { const e = on ? drawn(t.value, at, calm) : 0; return { opacity: calm ? e : Math.min(1, e / 0.3), transform: [{ rotate: turn }, { translateX: calm ? end : e * end }] }; }, [at, calm, end, on, turn]);
  return (
    <Animated.View style={[{ position: 'absolute', left: p?.x ?? 0, top: (p?.y ?? 0) - 3.5 * k, width: 9 * k, height: 7 * k, transformOrigin: START }, style]} testID="blow-head">
      <HeadDrawing k={k} color={color} dark={dark} />
    </Animated.View>
  );
}
export const HeadDrawing = ({ k, color, dark }: { k: number; color: string; dark: string }) => <Svg width={9 * k} height={7 * k} viewBox="0 0 9 7"><Path d="M1 1 L8.2 3.5 L1 6 L2.5 3.5 Z" fill={color} stroke={dark} strokeOpacity={0.7} strokeWidth={0.5} strokeLinejoin="round" /></Svg>;

export function Says({ t, p, color, bg, text, font, calm }: Omit<Part, 'dark' | 'p'> & { p: Pick<ArrowPath, 'at' | 'n' | 'nx' | 'ny' | 's'>; bg: string; text: string; font: string }) {
  const at = p.at + (calm ? 0 : C.arrowNumber), k = p.s;
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (t.value - at) / C.arrowNumberIn)) }), [at]);
  return (
    <Animated.View style={[{ position: 'absolute', left: p.nx, top: p.ny - 8 * k, minWidth: 16 * k, paddingHorizontal: 3 * k, borderRadius: 8 * k, borderWidth: 1, borderColor: seeThrough(color, 0.75), backgroundColor: bg, transform: [{ translateX: '-50%' }] }, style]} testID="blow-number">
      <Text allowFontScaling={false} style={{ fontFamily: font, fontWeight: '600', fontSize: 10 * k, lineHeight: 14 * k, textAlign: 'center', color: text }}>{p.n}</Text>
    </Animated.View>
  );
}
