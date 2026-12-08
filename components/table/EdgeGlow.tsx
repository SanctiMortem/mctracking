/**
 * A soft, feathered edge glow: many hair-thin rings just inside a box, each a little fainter than the
 * last, so the colour fades inward smoothly instead of drawing a line (or visible bands). Used for
 * "whose turn" and "who is to act" on the mats and the life chips. Rings instead of a shadow so it
 * looks the same on iOS and Android.
 */
import React from 'react';
import { View } from 'react-native';

export function EdgeGlow({ color, width, rings, radius, inset = 0, strength = 1 }: {
  color: string;
  /** How far the glow reaches into the box. */
  width: number;
  /** How many rings it is drawn with: more is smoother. */
  rings: number;
  /** Corner radius of the box it sits in. */
  radius: number;
  /** Start this far inside the box (to sit inside another glow). */
  inset?: number;
  /** Opacity at the very edge (it falls to nothing across `width`). */
  strength?: number;
}) {
  const step = width / rings;
  return (
    <>
      {Array.from({ length: rings }, (_, i) => {
        const d = inset + i * step;
        // Eased falloff: bright at the edge, long soft tail.
        const fade = (1 - i / rings) ** 2.2;
        return <View key={i} pointerEvents="none" style={{ position: 'absolute', top: d, left: d, right: d, bottom: d, borderRadius: Math.max(0, radius - d), borderWidth: step + 0.5, borderColor: color, opacity: Math.min(1, strength * fade) }} />;
      })}
    </>
  );
}
