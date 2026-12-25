/**
 * ResultEdge: the thin line at the left edge of a match card. Gold when you won, silver when you lost,
 * dim when it was a draw or not your match.
 *
 * It glows softly, like the Feathered gold look, whatever look is chosen in Labs. A theme with no shine
 * colours gets a plain line. Drawn once: no animation and no layout pass, so a long list pays nothing for it.
 * Put it inside a card that does not clip its children.
 */
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/contexts/ThemeContext';

export type ResultTone = 'won' | 'lost' | 'none';

const WIDTH = 4;
const GLOW = 44;

export function ResultEdge({ tone }: { tone: ResultTone }) {
  const { theme } = useTheme();
  const shine = tone === 'none' ? undefined : theme.effects?.shine;
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { accent, text, border, onSurfaceVariant } = theme.colors;
  const color = tone === 'won' ? accent.primary : tone === 'lost' ? text.tertiary : border.strong;

  if (!shine) return <View style={[styles.line, { backgroundColor: color }]} pointerEvents="none" />;

  const [light, dark] = tone === 'won' ? [shine.light, shine.dark] : [text.primary, onSurfaceVariant];
  return (
    <>
      {/* The glow that falls on the card. */}
      <View style={styles.glow} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id={`g${id}`} cx="0%" cy="50%" r="50%">
              <Stop offset="0" stopColor={color} stopOpacity={tone === 'won' ? 0.34 : 0.22} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#g${id})`} />
        </Svg>
      </View>
      {/* The metal, with a soft light around it (iOS and web). */}
      <View
        style={[styles.line, styles.halo, { backgroundColor: color, shadowColor: color, shadowOpacity: tone === 'won' ? 0.7 : 0.45 }]}
        pointerEvents="none"
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={`m${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={light} />
              <Stop offset="0.45" stopColor={color} />
              <Stop offset="1" stopColor={dark} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" rx={WIDTH / 2} fill={`url(#m${id})`} />
        </Svg>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute', left: 0, top: 6, bottom: 6, width: WIDTH, borderRadius: WIDTH / 2 },
  halo: { shadowOffset: { width: 0, height: 0 }, shadowRadius: 6 },
  glow: { position: 'absolute', left: WIDTH / 2, top: 0, bottom: 0, width: GLOW },
});
