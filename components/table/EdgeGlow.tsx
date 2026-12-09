/**
 * The life tracker's active glow, for the table: four gradients, one per edge, fading from the colour
 * at the border to nothing a short way in, so a box looks lit from its edges (no lines, no bands).
 * Used for "whose turn" and "who is to act" on the mats and the life chips. It measures the box it
 * sits in, is drawn under the content and never takes touches. Cheap: four rectangles.
 */
import React, { useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

export function EdgeGlow({ color, depth, peak = 0.24, inset = 0 }: {
  color: string;
  /** How far the glow reaches in from each edge. */
  depth: number;
  /** Opacity at the very edge. */
  peak?: number;
  /** Start this far inside the box (to sit inside another glow). */
  inset?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const w = size ? size.w : 0;
  const h = size ? size.h : 0;
  const d = Math.max(1, Math.min(depth, w / 2, h / 2));
  const grad = (name: string, x1: number, y1: number, x2: number, y2: number) => (
    <LinearGradient id={`${id}${name}`} x1={x1} y1={y1} x2={x2} y2={y2}>
      <Stop offset="0" stopColor={color} stopOpacity={peak} />
      <Stop offset="1" stopColor={color} stopOpacity={0} />
    </LinearGradient>
  );
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: inset, left: inset, right: inset, bottom: inset }]}
      onLayout={(e) => { const { width, height } = e.nativeEvent.layout; if (!size || size.w !== width || size.h !== height) setSize({ w: width, h: height }); }}>
      {size && w > 0 && h > 0 ? (
        <Svg width={w} height={h}>
          <Defs>
            {grad('t', 0, 0, 0, 1)}
            {grad('b', 0, 1, 0, 0)}
            {grad('l', 0, 0, 1, 0)}
            {grad('r', 1, 0, 0, 0)}
          </Defs>
          <Rect x={0} y={0} width={w} height={d} fill={`url(#${id}t)`} />
          <Rect x={0} y={h - d} width={w} height={d} fill={`url(#${id}b)`} />
          <Rect x={0} y={0} width={d} height={h} fill={`url(#${id}l)`} />
          <Rect x={w - d} y={0} width={d} height={h} fill={`url(#${id}r)`} />
        </Svg>
      ) : null}
    </View>
  );
}
