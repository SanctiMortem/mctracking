/**
 * Mana as pips, drawn here (no network images): a coloured circle per mana with its symbol from the
 * Mana font (docs/MANA_FONT.md), the number for generic mana, a star for "any colour". Used by the
 * pay sheet for the cost, the sources (grouped by what they make) and the floating pool.
 */
import { memo } from 'react';
import { type StyleProp, Text, type TextStyle, View } from 'react-native';

import type { ManaKey, ManaPool } from '@/rules/engine/mana';

import { MANA_FONT } from './cardIcons';
import { manaRuns, manaRunWords } from './manaAmount';
import { MANA_GLYPHS } from './manaGlyphs';
import { useTableColors } from './Sheet';
import { tw } from './words';

/** The printed pip colours of Magic's mana symbols (content, like card art; not the app theme). `name`: a key of the locale files. */
const PIP: Record<string, { bg: string; fg: string; name: string }> = {
  W: { bg: '#F8F3D4', fg: '#3A3424', name: 'layeredColour.white' },
  U: { bg: '#A9D1EC', fg: '#12324A', name: 'layeredColour.blue' },
  B: { bg: '#B9AEA8', fg: '#1C1716', name: 'layeredColour.black' },
  R: { bg: '#EE9C7C', fg: '#3D130A', name: 'layeredColour.red' },
  G: { bg: '#9BC79B', fg: '#11301A', name: 'layeredColour.green' },
  C: { bg: '#CFCAC6', fg: '#2A2724', name: 'layeredColour.colourless' },
  any: { bg: '#E6D9A8', fg: '#3A3015', name: 'pips.any' },
  generic: { bg: '#CFCAC6', fg: '#2A2724', name: 'pips.generic' },
};

export const manaName = (k: string) => (PIP[k] ? tw(PIP[k].name) : k);

/** One pip: W U B R G C, "any", or a generic number ("2"). */
export const Pip = memo(function Pip({ k, size = 22, dim }: { k: string; size?: number; dim?: boolean }) {
  const generic = /^\d+$/.test(k) || k === 'X';
  const p = generic ? PIP.generic : PIP[k] ?? PIP.generic;
  // The Mana font's symbol (sun, drop, skull, fire, tree, diamond, X, 0–20); "any" and odd numbers stay text.
  const font = k === 'any' ? undefined : MANA_GLYPHS[k === 'T' ? 'tap' : k === 'Q' ? 'untap' : k.toLowerCase()];
  const glyph = font ?? (k === 'any' ? '✶' : k);
  return (
    <View accessibilityLabel={generic ? tw('pips.nGeneric', { n: k }) : tw(p.name)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center', opacity: dim ? 0.35 : 1, borderWidth: 1, borderColor: 'rgba(0,0,0,0.25)' }}>
      <Text style={font ? { color: p.fg, fontFamily: MANA_FONT, fontSize: size * 0.62, lineHeight: size * 0.8 } : { color: p.fg, fontSize: size * 0.55, fontWeight: '700', lineHeight: size * 0.75 }}>{glyph}</Text>
    </View>
  );
});

/** "{2}{G}{G}" as pips; hybrid "{G/W}" as both colours, half size. */
export function CostPips({ cost, size = 22 }: { cost: string; size?: number }) {
  const syms = [...cost.matchAll(/\{([^}]+)\}/g)].map((m) => m[1].toUpperCase());
  return (
    <View style={{ flexDirection: 'row', gap: 3, flexWrap: 'wrap', alignItems: 'center' }} accessibilityLabel={tw('pips.cost', { cost })}>
      {syms.map((s, i) => (s.includes('/')
        ? <View key={i} style={{ flexDirection: 'row' }}>{s.split('/').map((h, j) => <Pip key={j} k={h === 'P' ? 'C' : h} size={size * 0.7} />)}</View>
        : <Pip key={i} k={s} size={size} />))}
    </View>
  );
}

/**
 * An amount of mana as pips, in WUBRG-C order ("any" as stars): one per mana up to 4 of a symbol, then one and "×12"
 * (manaAmount.ts). `countStyle`: the text style of the row it is in. It wraps rather than push what is beside it away.
 */
export function PoolPips({ pool, size = 20, countStyle }: { pool: ManaPool | undefined; size?: number; countStyle?: StyleProp<TextStyle> }) {
  const T = useTableColors();
  const runs = manaRuns(pool);
  if (!runs.length) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 3, flexWrap: 'wrap', flexShrink: 1, alignItems: 'center' }} testID="mana-amount">
      {runs.flatMap((r) => (r.grouped ? [
        <View key={r.k} accessible accessibilityLabel={manaRunWords(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Pip k={r.k} size={size} />
          <Text style={[{ color: T.text, fontSize: Math.max(11, size * 0.6), fontWeight: '600' }, countStyle]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{`×${r.n}`}</Text>
        </View>,
      ] : Array.from({ length: r.n }, (_, i) => <Pip key={`${r.k}${i}`} k={r.k} size={size} />)))}
    </View>
  );
}

/** What one source makes, as pips: its fixed mana, or its options ("B/G", five colours = ✶). */
export function SourcePips({ makes, options, size = 22, countStyle }: { makes: ManaPool; options?: ManaKey[]; size?: number; countStyle?: StyleProp<TextStyle> }) {
  const T = useTableColors();
  if (options?.length) {
    if (options.length >= 5) return <Pip k="any" size={size} />;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
        {options.map((k, i) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center' }}>
            {i ? <Text style={{ color: T.muted, fontSize: size * 0.5 }}>/</Text> : null}
            <Pip k={k} size={size * 0.8} />
          </View>
        ))}
      </View>
    );
  }
  return <PoolPips pool={makes} size={size} countStyle={countStyle} />;
}
