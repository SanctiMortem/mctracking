/**
 * A soft, feathered edge glow: a few thin rings just inside a box, each fainter than the last, so the
 * colour fades inward instead of drawing a hard line. Used for "whose turn" and "who is to act" on the
 * mats and the life chips. Rings instead of a shadow so it looks the same on iOS and Android.
 */
import React from 'react';
import { View } from 'react-native';

/** Opacity of each ring, from the edge inward. */
const FADE = [0.34, 0.22, 0.13, 0.07, 0.03];

export function EdgeGlow({ color, step, radius, inset = 0, strength = 1 }: {
  color: string;
  /** Width of one ring; the whole glow is five of them. */
  step: number;
  /** Corner radius of the box it sits in. */
  radius: number;
  /** Start this far inside the box (to sit inside another glow). */
  inset?: number;
  /** Scales the opacity (1 = normal). */
  strength?: number;
}) {
  return (
    <>
      {FADE.map((o, i) => {
        const d = inset + i * step;
        return <View key={i} pointerEvents="none" style={{ position: 'absolute', top: d, left: d, right: d, bottom: d, borderRadius: Math.max(0, radius - d), borderWidth: step, borderColor: color, opacity: Math.min(1, o * strength) }} />;
      })}
    </>
  );
}
