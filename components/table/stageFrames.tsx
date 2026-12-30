/**
 * The frame around each blocked fight (CombatStage.tsx): a plate, or its corners, in one layer under the lane's cards.
 * It never moves: laid out once when the cards have settled, then only faded. Half strength while blocks are chosen is the
 * whole layer's. No card is drawn for it. (jest.setup.js stands in for this file, stageFrames.test.tsx tests the real one.)
 */
import { memo, useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useFightFrame } from '@/services/labs/fightFrame';

import { seeThrough } from './color';
import { COMBAT_TIMES } from './combatTimes';
import { useTableColors } from './Sheet';
import type { Frame } from './stageArrows';
import { StageMotions } from './stageMotion';

const FADE = { duration: 200, easing: Easing.linear };
/** Of full strength, while blocks are chosen. */
const CHOSEN = { plate: 0.05 / 0.1, corners: 0.28 / 0.6 } as const;

/**
 * `on`: the lane is open. `final`: the blocks are made. `k`: the table's scale. `ground`: what the lane stands on; another
 * one ("Whole table", a part made wide, a pile split) sends every card elsewhere, and the frames are gone meanwhile.
 */
export const StageFrames = memo(function StageFrames({ frames, on, final, k, ground }: { frames: Frame[]; on: boolean; final: boolean; k: number; ground: string }) {
  const motions = useContext(StageMotions), look = useFightFrame(), T = useTableColors();
  const [laid, setLaid] = useState<{ frames: Frame[]; ground: string }>({ frames: [], ground });
  const said = JSON.stringify(frames), old = on && laid.ground !== ground;
  useEffect(() => {
    if (!on || (JSON.stringify(laid.frames) === said && !old)) return;
    // (After the cards: a frame laid out sooner would stand where nobody stands yet.)
    const t = setTimeout(() => setLaid({ frames, ground }), motions.still ? COMBAT_TIMES.still : Math.max(motions.now.cards, motions.now.edge));
    return () => clearTimeout(t);
  }, [said, on, ground]); // eslint-disable-line react-hooks/exhaustive-deps
  const strength = useSharedValue(final ? 1 : CHOSEN[look]), there = useSharedValue(1);
  useEffect(() => { strength.value = withTiming(final ? 1 : CHOSEN[look], FADE); }, [final, look, strength]);
  const gone = !on || old, first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    // (Gone at once when the cards set off elsewhere; at the end they fade with the arrows.)
    if (old) there.value = 0; else there.value = withTiming(gone ? 0 : 1, FADE);
  }, [gone, old, there]);
  const layer = useAnimatedStyle(() => ({ opacity: strength.value * there.value }));
  const keys = new Set(frames.map((f) => f.key));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 0 }, layer]} pointerEvents="none" testID="fight-frames">
      {laid.frames.map((f) => <One key={f.key} f={f} k={k} on={!on || keys.has(f.key)} corners={look === 'corners'} color={look === 'corners' ? seeThrough(T.accent, 0.6) : seeThrough(T.muted, 0.1)} />)}
    </Animated.View>
  );
}, (a, b) => a.on === b.on && a.final === b.final && a.k === b.k && a.ground === b.ground && JSON.stringify(a.frames) === JSON.stringify(b.frames));

const CORNERS = [
  { left: 0, top: 0, borderLeftWidth: 1, borderTopWidth: 1 }, { right: 0, top: 0, borderRightWidth: 1, borderTopWidth: 1 },
  { left: 0, bottom: 0, borderLeftWidth: 1, borderBottomWidth: 1 }, { right: 0, bottom: 0, borderRightWidth: 1, borderBottomWidth: 1 },
] as const;
const ROUND = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'] as const;

/** One fight's: it comes up as it is laid out, and fades when its last blocker leaves. */
const One = memo(function One({ f, k, on, corners, color }: { f: Frame; k: number; on: boolean; corners: boolean; color: string }) {
  const v = useSharedValue(0);
  useEffect(() => { v.value = withTiming(on ? 1 : 0, FADE); }, [on, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value }));
  return (
    <Animated.View testID={`fight-frame-${f.key}`} style={[{ position: 'absolute', left: f.x, top: f.y, width: f.width, height: f.height }, corners ? null : { borderRadius: 7 * k, backgroundColor: color }, style]}>
      {corners ? CORNERS.map((c, i) => <View key={ROUND[i]} style={[{ position: 'absolute', width: 9 * k, height: 9 * k, borderColor: color, [ROUND[i]]: 7 * k }, c]} />) : null}
    </Animated.View>
  );
}, (a, b) => a.on === b.on && a.k === b.k && a.corners === b.corners && a.color === b.color && JSON.stringify(a.f) === JSON.stringify(b.f));
