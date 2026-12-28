/**
 * The lines of the damage moment (CombatStage.tsx): eight views made ready beforehand, each laid where its blow goes when
 * the beat starts, then only stretched and faded, all on one clock of the UI thread. (jest.setup.js stands in for this.)
 */
import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Z } from './layers';
import { BLOW_LINES, COMBAT_TIMES } from './combatTimes';

export interface BlowPath { x1: number; y1: number; x2: number; y2: number }
const TIP = COMBAT_TIMES.lineTip;

/** `beat`: a new one starts the lines again. */
export const BlowLines = memo(function BlowLines({ paths, beat, color, light }: { paths: BlowPath[]; beat: number; color: string; light: string }) {
  const t = useSharedValue(1);
  useEffect(() => {
    if (beat < 0) return;
    t.value = 0;
    t.value = withTiming(1, { duration: COMBAT_TIMES.line, easing: Easing.bezier(0, 0, 0.58, 1) });
  }, [beat, t]);
  return <View style={[StyleSheet.absoluteFill, { zIndex: Z.laneBlow }]} pointerEvents="none" testID="blow-lines">{Array.from({ length: BLOW_LINES }, (_, i) => <Line key={i} t={t} p={paths[i]} color={color} light={light} />)}</View>;
}, (a, b) => a.beat === b.beat && a.color === b.color);

/**
 * Each line is drawn once, this long, and never again: where it goes and how long it is are only a turn and a stretch.
 * (Not a new width: on a phone, react-native-svg keeps what it drew for the first size when "100%" comes to mean another.
 * The lines are made ready before anyone knows where they go, a point wide, so all that ever showed was that one point.)
 */
const DRAWN = 100;

function Line({ t, p, color, light }: { t: SharedValue<number>; p?: BlowPath; color: string; light: string }) {
  const style = useAnimatedStyle(() => ({ opacity: t.value < TIP ? 1 : (1 - t.value) / (1 - TIP), transform: [{ scaleX: Math.min(1, Math.max(0.001, t.value / TIP)) }] }));
  const dx = p ? p.x2 - p.x1 : 0, dy = p ? p.y2 - p.y1 : 0, length = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  return (
    <View testID="blow-path" style={{ position: 'absolute', left: p?.x1 ?? 0, top: (p?.y1 ?? 0) - 1, width: DRAWN, height: 2, opacity: p ? 1 : 0, transformOrigin: 'left center', transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }, { scaleX: length / DRAWN }] }}>
      <Animated.View style={[{ width: DRAWN, height: 2, transformOrigin: 'left center' }, style]}>
        <Svg width={DRAWN} height={2}>
          <Defs><LinearGradient id="blow" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={color} stopOpacity={0} /><Stop offset="0.7" stopColor={color} /><Stop offset="1" stopColor={light} /></LinearGradient></Defs>
          <Rect width={DRAWN} height={2} fill="url(#blow)" />
        </Svg>
      </Animated.View>
    </View>
  );
}
