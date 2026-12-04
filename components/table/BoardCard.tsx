/**
 * Virtual table — one card as drawn on the board. Visual only; gestures live
 * in DraggableCard. Flat on purpose: no shadows, blurs or running
 * animations (docs/VIRTUAL_TABLE_PLAN.md §3.7).
 */
import { memo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import type { CardDef, CardInstance } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { tableStyles } from './Sheet';

export const CARD_RATIO = 680 / 488;

export function faceOf(def: CardDef | undefined, faceIndex: number) {
  const face = def?.faces?.[faceIndex];
  return {
    name: face?.name ?? def?.name ?? '?',
    typeLine: face?.typeLine ?? def?.typeLine ?? null,
    oracleText: face?.oracleText ?? def?.oracleText ?? null,
    imageNormal: face?.imageNormal ?? def?.imageNormal ?? null,
    imageSmall: face?.imageSmall ?? def?.imageSmall ?? null,
  };
}

const COUNTER_SHORT: Record<string, string> = {
  '+1/+1': '+1',
  '-1/-1': '−1',
  loyalty: 'L',
  charge: 'C',
};

function counterLabel(kind: string, n: number) {
  const short = COUNTER_SHORT[kind] ?? kind.slice(0, 3);
  return `${short}×${n}`;
}

export const CardBack = memo(function CardBack({ width }: { width: number }) {
  const styles = useThemedStyles(createStyles);
  const height = width * CARD_RATIO;
  return (
    <View style={[styles.back, { width, height, borderRadius: width * 0.06 }]}>
      <View style={[styles.backInner, { borderRadius: width * 0.04 }]}>
        <Text style={[styles.backGlyph, { fontSize: Math.max(8, width * 0.28) }]}>◆</Text>
      </View>
    </View>
  );
});

interface Props {
  def: CardDef | undefined;
  card?: CardInstance;
  width: number;
  /** Use the large image (inspecting a card). */
  large?: boolean;
  /**
   * Battlefield zoomed in: load the large image over the small one, so the
   * card never goes blank while the large one arrives.
   */
  sharp?: boolean;
  /** Show the card's face even when it is face down (its owner looking). */
  peek?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  /** The creature's current power/toughness (one total): coloured up / down against the printed values. */
  pt?: { power: number; toughness: number; tone: 'up' | 'down' | 'mixed' | 'same'; damage: number } | null;
}

export const BoardCard = memo(function BoardCard({ def, card, width, large, sharp, peek, dimmed, selected, pt }: Props) {
  const styles = useThemedStyles(createStyles);
  const height = width * CARD_RATIO;
  const faceDown = !!card?.faceDown && !peek;
  if (faceDown) {
    return (
      <View style={dimmed ? styles.dimmed : undefined}>
        <CardBack width={width} />
        {selected && <View style={[styles.selected, { borderRadius: width * 0.06 }]} />}
      </View>
    );
  }

  const face = faceOf(def, card?.faceIndex ?? 0);
  const uri = large ? face.imageNormal ?? face.imageSmall : face.imageSmall ?? face.imageNormal;
  const sharpUri = sharp && !large && face.imageNormal && face.imageNormal !== uri ? face.imageNormal : null;
  // With a P/T total shown, +1/+1 and -1/-1 counters are in it; other counters stay chips.
  const counters = card ? Object.entries(card.counters).filter(([k]) => !(pt && (k === '+1/+1' || k === '-1/-1'))) : [];
  const radius = width * 0.05;

  return (
    <View style={[{ width, height }, dimmed && styles.dimmed]}>
      {uri ? (
        <>
          <Image source={{ uri }} style={{ width, height, borderRadius: radius }} resizeMode="cover" />
          {sharpUri ? (
            <Image source={{ uri: sharpUri }} style={[StyleSheet.absoluteFill, { width, height, borderRadius: radius }]} resizeMode="cover" />
          ) : null}
        </>
      ) : (
        <View style={[styles.textCard, { width, height, borderRadius: radius, padding: width * 0.06 }]}>
          <Text style={[styles.textName, { fontSize: Math.max(7, width * 0.12) }]} numberOfLines={3}>
            {face.name}
          </Text>
          {width > 90 && face.typeLine ? (
            <Text style={[styles.textType, { fontSize: width * 0.07 }]} numberOfLines={2}>
              {face.typeLine}
            </Text>
          ) : null}
          {width > 120 && face.oracleText ? (
            <Text style={[styles.textType, { fontSize: width * 0.065 }]} numberOfLines={8}>
              {face.oracleText}
            </Text>
          ) : null}
          {def?.power || def?.toughness ? (
            <Text style={[styles.textPT, { fontSize: Math.max(8, width * 0.14) }]}>
              {def.power ?? '0'}/{def.toughness ?? '0'}
            </Text>
          ) : null}
        </View>
      )}
      {card?.isToken && uri ? (
        <View style={styles.tokenBadge}>
          <Text style={styles.badgeText}>T</Text>
        </View>
      ) : null}
      {counters.length > 0 ? (
        <View style={styles.counters}>
          {counters.map(([kind, n]) => (
            <View key={kind} style={styles.counterPill}>
              <Text style={[styles.badgeText, { fontSize: Math.max(8, Math.min(12, width * 0.16)) }]}>
                {counterLabel(kind, n)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {pt ? (
        <View style={styles.ptWrap} pointerEvents="none">
          {pt.damage ? <Text style={[styles.ptDamage, { fontSize: Math.max(8, Math.min(12, width * 0.15)) }]}>{`${pt.damage} dmg`}</Text> : null}
          <View style={[styles.ptBadge, pt.tone === 'up' && styles.ptUp, pt.tone === 'down' && styles.ptDown, pt.tone === 'mixed' && styles.ptMixed]}>
            <Text style={[styles.ptText, pt.tone !== 'same' && styles.ptTextOn, { fontSize: Math.max(9, Math.min(15, width * 0.19)) }]} accessibilityLabel={`${pt.power}/${pt.toughness}`}>{`${pt.power}/${pt.toughness}`}</Text>
          </View>
        </View>
      ) : null}
      {selected && <View style={[styles.selected, { borderRadius: radius }]} />}
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  ptWrap: { position: 'absolute', right: 2, bottom: 2, alignItems: 'flex-end', gap: 1 },
  ptBadge: { paddingHorizontal: 4, paddingVertical: 1, borderRadius: 5, backgroundColor: T.panel, borderWidth: 1, borderColor: T.line },
  ptUp: { backgroundColor: T.online, borderColor: T.online },
  ptDown: { backgroundColor: T.danger, borderColor: T.danger },
  ptMixed: { backgroundColor: T.accent, borderColor: T.accent },
  ptText: { fontFamily: T.fontNumber, color: T.text },
  ptTextOn: { color: T.onAccent },
  ptDamage: { fontFamily: T.fontMedium, color: T.danger, backgroundColor: T.panel, paddingHorizontal: 3, borderRadius: 4, overflow: 'hidden' },
  back: {
    backgroundColor: T.raised,
    borderWidth: 1,
    borderColor: T.accentDeep,
    padding: 3,
  },
  backInner: {
    flex: 1,
    borderWidth: 1,
    borderColor: T.accentDim,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: T.panel,
  },
  backGlyph: { color: T.accentDim },
  textCard: {
    backgroundColor: T.text,
    borderWidth: 1,
    borderColor: T.accentDeep,
    justifyContent: 'flex-start',
  },
  textName: { fontFamily: T.fontMedium, color: T.bg },
  textType: { color: T.raised, marginTop: 2 },
  textPT: { fontFamily: T.fontMedium, color: T.bg, position: 'absolute', right: 4, bottom: 2 },
  dimmed: { opacity: 0.35 },
  selected: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 3,
    borderColor: T.accent,
  },
  tokenBadge: {
    position: 'absolute',
    top: 2,
    left: 2,
    backgroundColor: T.overlay,
    borderRadius: 6,
    paddingHorizontal: 4,
  },
  counters: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 2,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 2,
  },
  counterPill: {
    backgroundColor: T.overlay,
    borderColor: T.accent,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  badgeText: { fontFamily: T.fontMedium, color: T.text, fontSize: 10 },
}));
