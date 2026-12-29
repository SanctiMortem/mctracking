/**
 * The podium's metal (the owner's pick of 2026-12-29: dark steps capped in metal, cast-metal frames, three tight lights):
 * docs/design/stats-podium/BUILD_CONTRACT.md. It follows the place and the theme only, never who stands there, so its
 * pieces are memoised and switching the list draws none of them again. Always on: Labs "Gold shine" is not asked.
 *
 * The gradients are the views' own backgrounds: no view is added for them. A phone that doesn't draw them shows the flat
 * colour under them.
 */
import { memo, useId } from 'react';
import { Platform, Text, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';

export type Place = 1 | 2 | 3;
interface Metal { light: string; metal: string; shade: string; dark: string }

/** Second and third place: the same in every theme (first is the theme's gold). */
export const SILVER = '#c3ccdb';
export const BRONZE = '#c98a52';
const SILVER_METAL: Metal = { light: '#ffffff', metal: SILVER, shade: '#9aa5b6', dark: '#6c7686' };
const BRONZE_METAL: Metal = { light: '#f6d3ae', metal: BRONZE, shade: '#a66a38', dark: '#7a4720' };

const metalOf = (t: AppTheme, place: Place): Metal => {
  if (place !== 1) return place === 2 ? SILVER_METAL : BRONZE_METAL;
  const { primary, primaryAlt } = t.colors.accent, shine = t.effects?.shine;
  return { light: shine?.light ?? primary, metal: primary, shade: primaryAlt, dark: shine?.dark ?? primaryAlt };
};

/** A gradient as the view's own background, over a flat colour. */
const gradient = (flat: string, image: string): ViewStyle => ({
  backgroundColor: flat,
  ...(Platform.OS === 'web' ? { backgroundImage: image } as object : { experimental_backgroundImage: image }),
});

/** A #rrggbb colour at a strength between 0 and 1. */
const at = (hex: string, strength: number) => `${hex}${Math.round(strength * 255).toString(16).padStart(2, '0')}`;

const FRAME = 2.5;
const CAP = 5;

/** The styles of one place's frame, coin, step and cap; `metal` is its plain colour, for the percentage. */
export function placeStyles(t: AppTheme, place: Place) {
  const m = metalOf(t, place), { background, accent } = t.colors;
  const first = place === 1, fall = CAP + (first ? 40 : 30);
  return {
    metal: { color: m.metal },
    frame: {
      ...gradient(m.metal, `linear-gradient(160deg, ${m.light} 0%, ${m.metal} 38%, ${m.dark} 78%, ${m.shade} 100%)`),
      borderRadius: 9, padding: FRAME, marginTop: 3,
      // (A CSS blur: `shadowRadius: 7` spreads twice as wide.)
      ...(first ? { boxShadow: `0 0 7px ${at(m.metal, 0.32)}` } : null),
    },
    // The light that falls from the cap, over the step's own dark.
    step: {
      ...gradient(background.surface, `linear-gradient(180deg, ${at(m.metal, first ? 0.15 : 0.07)} ${CAP}px, ${at(m.metal, 0)} ${fall}px), linear-gradient(180deg, ${background.elevated} 0%, ${background.surface} 70%, ${background.primary} 100%)`),
      borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.06)', borderRightWidth: 1, borderRightColor: 'rgba(0,0,0,0.35)',
    },
    // One point wider than the step's inside on each side: over its side lines. Lit along the top, a dark line under it.
    cap: {
      ...gradient(m.metal, `linear-gradient(90deg, ${m.dark} 0%, ${m.light} 28%, ${m.metal} 55%, ${m.dark} 100%)`),
      position: 'absolute' as const, left: -1, right: -1, top: 0, height: CAP,
      boxShadow: `0 1px 0 ${accent.onPrimary}, inset 0 1px 0 rgba(255,255,255,0.55)`,
    },
    coin: {
      ...gradient(m.metal, `linear-gradient(160deg, ${m.light} 0%, ${m.metal} 45%, ${m.dark} 100%)`),
      position: 'absolute' as const, top: -9, right: -9, width: 24, height: 24, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const,
      boxShadow: `0 0 0 1.5px ${background.primary}`,
    },
  };
}

const createStyles = (t: AppTheme) => ({
  cap1: placeStyles(t, 1).cap, cap2: placeStyles(t, 2).cap, cap3: placeStyles(t, 3).cap,
  coin1: placeStyles(t, 1).coin, coin2: placeStyles(t, 2).coin, coin3: placeStyles(t, 3).coin,
  number: { fontFamily: t.typography.fontFamily.bodyMedium, fontSize: 12, color: t.colors.accent.onPrimary },
  light: { color: metalOf(t, 1).light }, metal: { color: metalOf(t, 1).metal }, dark: { color: metalOf(t, 1).dark },
});

/** The metal along the top of a step. */
export const Cap = memo(function Cap({ place }: { place: Place }) {
  const styles = useThemedStyles(createStyles);
  return <View pointerEvents="none" style={styles[`cap${place}`]} />;
});

/** The place's number, on the corner of its frame. */
export const Coin = memo(function Coin({ place }: { place: Place }) {
  const styles = useThemedStyles(createStyles);
  return <View style={styles[`coin${place}`]}><Text style={styles.number}>{place}</Text></View>;
});

export const Crown = memo(function Crown() {
  const styles = useThemedStyles(createStyles);
  // (SVG ids are page-wide on web.)
  const id = `crown${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg width={34} height={20} viewBox="0 0 30 18">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={styles.light.color} />
          <Stop offset="0.45" stopColor={styles.metal.color} />
          <Stop offset="1" stopColor={styles.dark.color} />
        </LinearGradient>
      </Defs>
      <Path d="M2 16h26l1.500-11-7.500 5.500L15 1 8 10.500.500 5z" fill={`url(#${id})`} />
    </Svg>
  );
});
