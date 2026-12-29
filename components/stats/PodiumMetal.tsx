/**
 * The podium's metal (the owner's pick of 2026-12-29: dark steps capped in metal, cast-metal frames, three tight lights):
 * docs/design/stats-podium/BUILD_CONTRACT.md. It follows the place and the theme only, never who stands there, so its
 * pieces are memoised and switching the list draws none of them again. Always on: Labs "Gold shine" is not asked.
 *
 * One drawing per frame (its coin with it), one per step (its cap and light with it) and the crown, with react-native-svg
 * like components/ui/GoldFinish. Gradients as the views' own backgrounds would need no drawing at all; they are
 * experimental in React Native 0.83 and nobody has seen them on a phone here. That version of this file is in d319b7d7.
 */
import { memo, useId } from 'react';
import { Text } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/contexts/ThemeContext';
import type { AppTheme } from '@/styles/themes/types';

export type Place = 1 | 2 | 3;
interface Metal { light: string; metal: string; shade: string; dark: string }

/** Second and third place: the same in every theme (first is the theme's gold). */
export const SILVER = '#c3ccdb';
export const BRONZE = '#c98a52';
const SILVER_METAL: Metal = { light: '#ffffff', metal: SILVER, shade: '#9aa5b6', dark: '#6c7686' };
const BRONZE_METAL: Metal = { light: '#f6d3ae', metal: BRONZE, shade: '#a66a38', dark: '#7a4720' };

export const metalOf = (t: AppTheme, place: Place): Metal => {
  if (place !== 1) return place === 2 ? SILVER_METAL : BRONZE_METAL;
  const { primary, primaryAlt } = t.colors.accent, shine = t.effects?.shine;
  return { light: shine?.light ?? primary, metal: primary, shade: primaryAlt, dark: shine?.dark ?? primaryAlt };
};

const frameOf = (width: number) => ({ width, height: Math.round(width * 0.84) });
export const FRAME = { 1: frameOf(108), 2: frameOf(76), 3: frameOf(68) } as const;
/** The metal round the picture. */
export const RIM = 2.5;
export const STEP_H = { 1: 116, 2: 84, 3: 60 } as const;
const CAP = 5;
const COIN = 24;
/** How far the coin and its ring reach past the frame's corner. */
const OUT = 9, RING = 1.5, REACH = OUT + RING;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** `over` at a strength between 0 and 1 upon `under`. */
const mix = (under: string, over: string, strength: number) => `#${rgb(under).map((u, i) => Math.round(u + (rgb(over)[i] - u) * strength).toString(16).padStart(2, '0')).join('')}`;

/** A step from top to bottom: dark to the page's colour, with the light that falls from its cap already in it. */
export function stepStops(t: AppTheme, place: Place): [number, string][] {
  const { elevated, surface, primary } = t.colors.background, { metal } = metalOf(t, place);
  const h = STEP_H[place], strength = place === 1 ? 0.15 : 0.07, end = (CAP + (place === 1 ? 40 : 30)) / h;
  const dark = (y: number) => (y <= 0.7 ? mix(elevated, surface, y / 0.7) : mix(surface, primary, (y - 0.7) / 0.3));
  return [[CAP / h, mix(dark(CAP / h), metal, strength)], [end, dark(end)], [0.7, surface], [1, primary]];
}

/** The ends of a CSS `160deg` gradient over a box (from the top, leaning right). */
function lean(x: number, y: number, w: number, h: number) {
  const sin = Math.sin((160 * Math.PI) / 180), cos = -Math.cos((160 * Math.PI) / 180), half = (w * sin + h * cos) / 2;
  const cx = x + w / 2, cy = y + h / 2;
  return { x1: cx - half * sin, y1: cy - half * cos, x2: cx + half * sin, y2: cy + half * cos, gradientUnits: 'userSpaceOnUse' as const };
}
const roundRect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;

const createMetals = (t: AppTheme) => ({
  1: metalOf(t, 1), 2: metalOf(t, 2), 3: metalOf(t, 3), stops: { 1: stepStops(t, 1), 2: stepStops(t, 2), 3: stepStops(t, 3) },
  onMetal: t.colors.accent.onPrimary, page: t.colors.background.primary,
  number: { position: 'absolute' as const, top: -OUT, right: -OUT, width: COIN, lineHeight: COIN, textAlign: 'center' as const, fontFamily: t.typography.fontFamily.bodyMedium, fontSize: 12, color: t.colors.accent.onPrimary },
});
/** One set of colours per theme. */
const made = new WeakMap<AppTheme, ReturnType<typeof createMetals>>();
function useMetals() {
  const { theme } = useTheme();
  let m = made.get(theme);
  if (!m) made.set(theme, (m = createMetals(theme)));
  return m;
}
/** (SVG ids are page-wide on web.) */
const useSvgId = () => `podium${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

/** Over the picture: the metal rim, and the coin with the place's number on its corner. */
export const FrameMetal = memo(function FrameMetal({ place }: { place: Place }) {
  const all = useMetals(), m = all[place], id = useSvgId();
  const { width: w, height: h } = FRAME[place], cx = w + OUT - COIN / 2, cy = REACH - OUT + COIN / 2;
  return (
    <>
      <Svg width={w + REACH} height={h + REACH} style={FRAME_AT} pointerEvents="none">
        <Defs>
          <LinearGradient id={`${id}r`} {...lean(0, REACH, w, h)}>
            <Stop offset="0" stopColor={m.light} /><Stop offset="0.38" stopColor={m.metal} /><Stop offset="0.78" stopColor={m.dark} /><Stop offset="1" stopColor={m.shade} />
          </LinearGradient>
          <LinearGradient id={`${id}c`} {...lean(cx - COIN / 2, cy - COIN / 2, COIN, COIN)}>
            <Stop offset="0" stopColor={m.light} /><Stop offset="0.45" stopColor={m.metal} /><Stop offset="1" stopColor={m.dark} />
          </LinearGradient>
        </Defs>
        <Path fillRule="evenodd" fill={`url(#${id}r)`} d={roundRect(0, REACH, w, h, 9) + roundRect(RIM, REACH + RIM, w - 2 * RIM, h - 2 * RIM, 7)} />
        <Circle cx={cx} cy={cy} r={(COIN + RING) / 2} fill={`url(#${id}c)`} stroke={all.page} strokeWidth={RING} />
      </Svg>
      <Text style={all.number}>{place}</Text>
    </>
  );
});
const FRAME_AT = { position: 'absolute' as const, left: 0, top: -REACH };

/** Behind a step's figures: its dark, the metal cap along its top, and the light that falls from it. */
export const StepMetal = memo(function StepMetal({ place }: { place: Place }) {
  const all = useMetals(), m = all[place], id = useSvgId(), h = STEP_H[place];
  return (
    <Svg width="100%" height={h} style={STEP_AT} pointerEvents="none">
      <Defs>
        <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          {all.stops[place].map(([y, color]) => <Stop key={y} offset={y} stopColor={color} />)}
        </LinearGradient>
        <LinearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={m.dark} /><Stop offset="0.28" stopColor={m.light} /><Stop offset="0.55" stopColor={m.metal} /><Stop offset="1" stopColor={m.dark} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width="100%" height={h} fill={`url(#${id}s)`} />
      {/* The side lines: half of each is outside the drawing, 1 point shows. */}
      <Line x1={0} y1={CAP} x2={0} y2={h} stroke="#ffffff" strokeOpacity={0.06} strokeWidth={2} />
      <Line x1="100%" y1={CAP} x2="100%" y2={h} stroke="#000000" strokeOpacity={0.35} strokeWidth={2} />
      <Rect x={0} y={0} width="100%" height={CAP} fill={`url(#${id}m)`} />
      <Rect x={0} y={0} width="100%" height={1} fill="#ffffff" fillOpacity={0.55} />
      <Rect x={0} y={CAP} width="100%" height={1} fill={all.onMetal} />
    </Svg>
  );
});
const STEP_AT = { position: 'absolute' as const, left: 0, top: 0 };

export const Crown = memo(function Crown() {
  const m = useMetals()[1], id = useSvgId();
  return (
    <Svg width={34} height={20} viewBox="0 0 30 18">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={m.light} /><Stop offset="0.45" stopColor={m.metal} /><Stop offset="1" stopColor={m.dark} />
        </LinearGradient>
      </Defs>
      <Path d="M2 16h26l1.500-11-7.500 5.500L15 1 8 10.500.500 5z" fill={`url(#${id})`} />
    </Svg>
  );
});
