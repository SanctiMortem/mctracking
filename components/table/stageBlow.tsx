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

function Line({ t, p, color, light }: { t: SharedValue<number>; p?: BlowPath; color: string; light: string }) {
  const style = useAnimatedStyle(() => ({ opacity: t.value < TIP ? 1 : (1 - t.value) / (1 - TIP), transform: [{ scaleX: Math.min(1, Math.max(0.001, t.value / TIP)) }] }));
  const dx = p ? p.x2 - p.x1 : 0, dy = p ? p.y2 - p.y1 : 0, width = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  return (
    <View style={{ position: 'absolute', left: p?.x1 ?? 0, top: (p?.y1 ?? 0) - 1, width, height: 2, opacity: p ? 1 : 0, transformOrigin: 'left center', transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }}>
      <Animated.View style={[{ width, height: 2, transformOrigin: 'left center' }, style]}>
        <Svg width="100%" height={2}>
          <Defs><LinearGradient id="blow" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={color} stopOpacity={0} /><Stop offset="0.7" stopColor={color} /><Stop offset="1" stopColor={light} /></LinearGradient></Defs>
          <Rect width="100%" height={2} fill="url(#blow)" />
        </Svg>
      </Animated.View>
    </View>
  );
}
