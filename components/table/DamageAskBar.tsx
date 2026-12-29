/**
 * Dividing combat damage on the lane (useDamageAsk): the line above the buttons that says whose damage and what a tap
 * does, and the two buttons in the bar. The numbers themselves are in the lane, under the attacker.
 */
import { memo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { TurnButton } from './RulesPanel';
import { tableStyles } from './Sheet';
import type { DamageAsk } from './useDamageAsk';
import { tw } from './words';

export const DamageAskBar = memo(function DamageAskBar({ dmg, reader }: { dmg: DamageAsk; /** A screen reader is on: the list stays at hand. */ reader?: boolean }) {
  const styles = useThemedStyles(createStyles);
  if (!dmg.active) return null;
  const lethal = dmg.rows.some((r) => r.problem === 'lethal');
  // Points given to nobody (the sheet was left half done): how many, so the closed button explains itself.
  const left = dmg.rows.reduce((n, r) => n + Math.max(0, r.row.total - r.amounts.reduce((x, y) => x + y, 0)), 0);
  const refused = dmg.rows.find((r) => r.row.problem)?.row.problem;
  return (
    <View style={styles.bar} testID="damage-ask" accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <View style={styles.words}>
          {/* Several attackers at once: their names stand with them in the lane; here, how many and how much (two names were cut at 375 wide). */}
          <Text style={styles.title} numberOfLines={1} testID="damage-title">{dmg.rows.length > 1 ? tw('pick.divideTitleMany', { k: dmg.rows.length, n: dmg.rows.reduce((t, r) => t + r.row.total, 0) }) : tw('pick.divideTitle', { name: dmg.rows[0]?.row.name ?? '', n: dmg.rows[0]?.row.total ?? 0 })}</Text>
          {/* One line, always there: what a tap does, or what is still missing. The bar never grows while you tap. */}
          <Text style={[styles.hint, (lethal || left > 0) && styles.need]} numberOfLines={1} accessibilityRole={lethal || left ? 'alert' : undefined} accessibilityLabel={left || lethal ? undefined : tw('pick.divideHintA11y')} testID={left ? 'damage-left' : lethal ? 'damage-lethal' : 'damage-hint'}>{left ? tw('pick.divideLeft', { n: left }) : lethal ? tw('pick.divideLethal') : <>{tw('pick.divideHint')} · <Ionicons name="skull" size={12} color={StyleSheet.flatten(styles.hint).color} /> {tw('pick.dies')}</>}</Text>
        </View>
        {reader ? <Pressable onPress={dmg.openList} accessibilityRole="button" accessibilityLabel={tw('pick.listA11y')} testID="damage-list" style={({ pressed }) => [styles.list, pressed && styles.pressed]}>
          <Text style={styles.listText}>{tw('pick.list')}</Text>
        </Pressable> : null}
      </View>
      {refused && !lethal ? <Text style={styles.problem} numberOfLines={3} accessibilityRole="alert">{refused}</Text> : null}
    </View>
  );
});

/** In the bar while dividing: start over, and deal it. */
export function DamageAskButtons({ dmg, off, compact, stacked }: { dmg: DamageAsk; /** The lane is folded away: nothing is answered that can't be seen. */ off?: boolean; compact?: boolean; stacked?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.buttons, compact && !stacked && styles.buttonsCompact, stacked && styles.buttonsStacked]} testID="damage-buttons">
      <TurnButton compact={compact} label={tw('pick.divideReset')} onPress={dmg.reset} disabled={off || dmg.sent} />
      <TurnButton big compact={compact} primary={dmg.ok && !off} label={tw('pick.divideDeal')} onPress={dmg.confirm} disabled={off || !dmg.ok || dmg.sent} />
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  bar: { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: T.panel, borderTopWidth: 1, borderTopColor: T.line },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  words: { flex: 1, minWidth: 0 },
  title: { fontFamily: T.fontMedium, color: T.text, fontSize: 13.5, lineHeight: 17 },
  hint: { fontFamily: T.font, color: T.muted, fontSize: 11.5, lineHeight: 15 },
  need: { fontFamily: T.fontMedium, color: T.accent },
  problem: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12 },
  list: { minWidth: 44, minHeight: 44, paddingHorizontal: 12, alignItems: 'center' as const, justifyContent: 'center' as const, borderRadius: 8, borderWidth: 1, borderColor: T.line },
  listText: { fontFamily: T.fontMedium, color: T.text, fontSize: 13 },
  buttons: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, flexShrink: 1 },
  /** As RulesPanel's turnCompact. */
  buttonsCompact: { flexShrink: 0, flexGrow: 100, justifyContent: 'flex-end' as const, gap: 4 },
  buttonsStacked: { flexDirection: 'column' as const, alignItems: 'stretch' as const },
  pressed: { opacity: 0.6 },
}));
