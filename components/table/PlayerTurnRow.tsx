/**
 * "This turn", one compact row in a player's sheet (S-14, S-15): spells cast (with the table's total, for
 * storm), life gained and lost, creatures that died, whether they attacked, lands left to play of those
 * allowed, and the maximum hand size when it isn't seven. Icons with numbers; a tap says one in words (a
 * screen reader reads them all). Nothing with the rules engine off. See playerInfo.ts.
 */
import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { SeatId, TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { BehaviourOf } from '@/rules/engine/run';
import { MANA_FONT } from './cardIcons';
import { MANA_GLYPHS } from './manaGlyphs';
import { landsFor, MAX_HAND_SIZE, thisTurn } from './playerInfo';
import { tableStyles, useTableColors } from './Sheet';
import { tw } from './words';

type Item = { key: string; icon?: keyof typeof Feather.glyphMap; glyph?: string; text: string; words: string };

export function turnItems(state: TableState, seat: SeatId, behaviourOf?: BehaviourOf): Item[] {
  const t = thisTurn(state, seat);
  if (!t) return [];
  const out: Item[] = [];
  out.push({ key: 'spells', icon: 'zap', text: t.spellsAll !== t.spells ? `${t.spells} · ${t.spellsAll}` : String(t.spells), words: tw('playerInfo.spells', { n: t.spells, all: t.spellsAll }) });
  if (t.gained) out.push({ key: 'gained', icon: 'trending-up', text: `+${t.gained}`, words: tw('playerInfo.gained', { n: t.gained }) });
  if (t.lost) out.push({ key: 'lost', icon: 'trending-down', text: `−${t.lost}`, words: tw('playerInfo.lost', { n: t.lost }) });
  if (t.diedAll) out.push({ key: 'died', icon: 'x-circle', text: t.died !== t.diedAll ? `${t.died} · ${t.diedAll}` : String(t.died), words: tw('playerInfo.died', { n: t.died, all: t.diedAll }) });
  if (t.attacked) out.push({ key: 'attacked', icon: 'crosshair', text: tw('playerInfo.attackedChip'), words: tw('playerInfo.attacked') });
  const l = landsFor(state, behaviourOf, seat);
  if (l && state.activeSeat === seat) out.push({ key: 'lands', glyph: MANA_GLYPHS['ability-landfall'], text: `${l.left}/${l.total}`, words: tw('playerInfo.lands', { left: l.left, total: l.total }) });
  if (l && l.maxHand !== MAX_HAND_SIZE) out.push({ key: 'hand', icon: 'layers', text: l.maxHand === null ? '∞' : String(l.maxHand), words: [l.maxHand === null ? tw('playerInfo.noMaxHand') : tw('playerInfo.maxHand', { n: l.maxHand }), ...l.handWhy].join(' · ') });
  return out;
}

export function PlayerTurnRow({ state, seat, behaviourOf }: { state: TableState; seat: SeatId; behaviourOf?: BehaviourOf }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const items = turnItems(state, seat, behaviourOf);
  const [said, setSaid] = useState<string | null>(null);
  if (!items.length) return null;
  return (
    <View style={styles.wrap} testID={`this-turn-${seat}`}>
      <Text style={styles.title}>{tw('playerInfo.thisTurn')}</Text>
      <View style={styles.row}>
        {items.map((i) => (
          <Pressable key={i.key} onPress={() => setSaid((k) => (k === i.key ? null : i.key))} hitSlop={8} style={[styles.chip, said === i.key && styles.on]} accessibilityRole="button" accessibilityLabel={i.words} testID={`this-turn-${i.key}`}>
            {i.glyph ? <Text style={[styles.glyph, { color: T.text }]}>{i.glyph}</Text> : i.icon ? <Feather name={i.icon} size={12} color={T.text} /> : null}
            <Text style={styles.text}>{i.text}</Text>
          </Pressable>
        ))}
      </View>
      {items.some((i) => i.key === said) ? <Text style={styles.said} testID="this-turn-said">{items.find((i) => i.key === said)!.words}</Text> : null}
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  wrap: { paddingVertical: 6, gap: 4 },
  title: { fontFamily: T.fontMedium, color: T.muted, fontSize: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  on: { borderColor: T.accent },
  said: { fontFamily: T.font, color: T.text, fontSize: 13 },
  glyph: { fontFamily: MANA_FONT, fontSize: 12 },
  text: { fontFamily: T.fontMedium, color: T.text, fontSize: 12 },
}));
