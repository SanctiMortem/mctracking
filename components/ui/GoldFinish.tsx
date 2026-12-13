/**
 * GoldFinish — how the theme's gold catches light (Labs > Gold shine).
 *
 * One place for every gold highlight, so no screen styles its own shine:
 *   <GoldFill />   last child of a gold-FILLED element (a primary button).
 *   <GoldFrame />  last child of a gold-OUTLINED element (the active player's frame).
 *   useGoldGlow()  a soft outer glow to spread onto the element's own style.
 *
 * What they draw depends on the player's choice:
 *   off        nothing (flat gold, as before).
 *   feathered  static: a light-to-dark gradient so the gold reads as metal,
 *              plus a glow that fades out. Drawn once, nothing per frame.
 *   band       the moving band (ShineSweep) on fills; frames stay flat.
 *
 *   useGoldHalo()  a faint static glow for gold highlights anywhere, list rows
 *              included (the #1 rank, a winner, a selected chip): a plain
 *              shadow, one style object per theme, nothing per row.
 *
 * Colours come from the theme (`effects.shine`); a theme without it gets
 * nothing. GoldFill/GoldFrame/useGoldGlow: a few key elements only.
 */
import { useId, useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { ShineSweep } from '@/components/ui/ShineSweep';
import { useTheme } from '@/contexts/ThemeContext';
import type { GoldShineMode } from '@/styles/themes/types';

/** The look in force: the player's choice, or 'off' when the theme has no shine. */
export function useGoldShine(): GoldShineMode {
  const { theme, goldShine } = useTheme();
  return theme.effects?.shine ? goldShine : 'off';
}

/** A soft glow around a gold element (feathered look only; empty otherwise). */
export function useGoldGlow(): ViewStyle {
  const { theme } = useTheme();
  const mode = useGoldShine();
  if (mode !== 'feathered') return EMPTY;
  return {
    shadowColor: theme.colors.accent.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 8,
  };
}
const EMPTY: ViewStyle = {};

/** How strong a highlight's halo is: `soft` for the one top item (the #1 rank, the winner), `faint` for the rest. */
export type HaloStrength = 'soft' | 'faint';

const halos = new WeakMap<object, Record<HaloStrength, ViewStyle>>();

/**
 * Feathered look only: a faint, static glow on a gold-highlighted edge (the #1 rank, a winner, a selected
 * chip), much softer than useGoldGlow on the primary buttons. A plain shadow style, the same object for every
 * row of a theme, so lists pay nothing for it (no layout pass, no animation, no re-render). Off and Moving
 * band: nothing. On Android the glow shows only on elements with a background (elevation needs one).
 */
export function useGoldHalo(strength: HaloStrength = 'faint', filled = false): ViewStyle {
  const { theme } = useTheme();
  const mode = useGoldShine();
  if (mode !== 'feathered') return EMPTY;
  let set = halos.get(theme);
  if (!set) {
    const base = { shadowColor: theme.colors.accent.primary, shadowOffset: { width: 0, height: 0 } };
    set = { soft: { ...base, shadowOpacity: 0.32, shadowRadius: 7 }, faint: { ...base, shadowOpacity: 0.2, shadowRadius: 5 } };
    halos.set(theme, set);
  }
  return filled && Platform.OS === 'android' ? withElevation(set, strength) : set[strength];
}
const elevated = new WeakMap<ViewStyle, ViewStyle>();
function withElevation(set: Record<HaloStrength, ViewStyle>, strength: HaloStrength): ViewStyle {
  const s = set[strength];
  let e = elevated.get(s);
  if (!e) { e = { ...s, elevation: strength === 'soft' ? 3 : 2 }; elevated.set(s, e); }
  return e;
}

function useSize() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((p) => (Math.abs(p.w - width) < 1 && Math.abs(p.h - height) < 1 ? p : { w: width, h: height }));
  };
  return { size, onLayout };
}

/** SVG ids are page-wide on web; each drawing gets its own. */
function useSvgId(prefix: string) {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

interface GoldFillProps {
  /** Corner radius of the parent, so the light is clipped to its shape. */
  borderRadius?: number;
  /** Moving band only: run while true. Default true. */
  active?: boolean;
}

/** Last child of a gold-filled element. */
export function GoldFill({ borderRadius = 0, active = true }: GoldFillProps) {
  const mode = useGoldShine();
  if (mode === 'band') return <ShineSweep active={active} borderRadius={borderRadius} />;
  if (mode === 'feathered') return <FeatheredFill borderRadius={borderRadius} />;
  return null;
}

function FeatheredFill({ borderRadius }: { borderRadius: number }) {
  const { theme } = useTheme();
  const shine = theme.effects!.shine!;
  const { size, onLayout } = useSize();
  const body = useSvgId('goldBody');
  const edge = useSvgId('goldEdge');
  return (
    <View style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]} pointerEvents="none" onLayout={onLayout}>
      {size.w > 0 && (
        <Svg width={size.w} height={size.h}>
          <Defs>
            {/* Lit from above: light at the top, the theme's gold in the middle, shade at the bottom. */}
            <LinearGradient id={body} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={shine.light} stopOpacity={0.6} />
              <Stop offset="0.42" stopColor={shine.light} stopOpacity={0} />
              <Stop offset="0.6" stopColor={shine.dark} stopOpacity={0} />
              <Stop offset="1" stopColor={shine.dark} stopOpacity={0.55} />
            </LinearGradient>
            <LinearGradient id={edge} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={shine.light} stopOpacity={0.9} />
              <Stop offset="1" stopColor={shine.dark} stopOpacity={0.7} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={size.w} height={size.h} fill={`url(#${body})`} />
          <Rect
            x={0.5}
            y={0.5}
            width={Math.max(0, size.w - 1)}
            height={Math.max(0, size.h - 1)}
            rx={borderRadius}
            fill="none"
            stroke={`url(#${edge})`}
            strokeWidth={1}
          />
        </Svg>
      )}
    </View>
  );
}

interface GoldFrameProps {
  borderRadius?: number;
  /** Outline thickness. Default 2. */
  strokeWidth?: number;
  /** Also feather light inward from the edges. Default true; pass false where the frame already glows. */
  innerGlow?: boolean;
}

/** Last child of a gold-outlined element: a metal outline in place of the flat one. Feathered look only. */
export function GoldFrame({ borderRadius = 0, strokeWidth = 2, innerGlow = true }: GoldFrameProps) {
  const mode = useGoldShine();
  if (mode !== 'feathered') return null;
  return <FeatheredFrame borderRadius={borderRadius} strokeWidth={strokeWidth} innerGlow={innerGlow} />;
}

function FeatheredFrame({ borderRadius, strokeWidth, innerGlow }: Required<GoldFrameProps>) {
  const { theme } = useTheme();
  const shine = theme.effects!.shine!;
  const gold = theme.colors.accent.primary;
  const { size, onLayout } = useSize();
  const stroke = useSvgId('goldStroke');
  const top = useSvgId('goldTop');
  const bottom = useSvgId('goldBottom');
  const left = useSvgId('goldLeft');
  const right = useSvgId('goldRight');
  const { w, h } = size;
  const depth = Math.max(12, Math.min(30, Math.min(w, h) * 0.14));
  const half = strokeWidth / 2;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
      {w > 0 && (
        <Svg width={w} height={h}>
          <Defs>
            {/* Light catches the top-left corner and falls off to the bottom-right. */}
            <LinearGradient id={stroke} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={shine.light} />
              <Stop offset="0.35" stopColor={gold} />
              <Stop offset="0.7" stopColor={shine.dark} />
              <Stop offset="1" stopColor={gold} />
            </LinearGradient>
            <LinearGradient id={top} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={shine.light} stopOpacity={0.22} />
              <Stop offset="1" stopColor={gold} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id={left} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={shine.light} stopOpacity={0.16} />
              <Stop offset="1" stopColor={gold} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id={bottom} x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={gold} stopOpacity={0.1} />
              <Stop offset="1" stopColor={gold} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id={right} x1="1" y1="0" x2="0" y2="0">
              <Stop offset="0" stopColor={gold} stopOpacity={0.1} />
              <Stop offset="1" stopColor={gold} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {innerGlow && (
            <>
              <Rect x={0} y={0} width={w} height={depth} fill={`url(#${top})`} />
              <Rect x={0} y={0} width={depth} height={h} fill={`url(#${left})`} />
              <Rect x={0} y={h - depth} width={w} height={depth} fill={`url(#${bottom})`} />
              <Rect x={w - depth} y={0} width={depth} height={h} fill={`url(#${right})`} />
            </>
          )}
          <Rect
            x={half}
            y={half}
            width={Math.max(0, w - strokeWidth)}
            height={Math.max(0, h - strokeWidth)}
            rx={borderRadius}
            fill="none"
            stroke={`url(#${stroke})`}
            strokeWidth={strokeWidth}
          />
        </Svg>
      )}
    </View>
  );
}
