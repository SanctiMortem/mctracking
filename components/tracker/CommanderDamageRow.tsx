/**
 * CommanderDamageRow — one row per enemy commander in CommanderDamagePanel.
 *
 * Name and running total on the left, always both readable; the hit being
 * entered between two 44-point buttons on the right. Below 0 the hit is a
 * correction: it lowers the total and gives the life back. Alert when the
 * total plus this hit reaches 21 (BR-TRACK-04). The panel owns the hit state.
 *
 * TRACK-005 (EPIC-03)
 */
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GHPressable } from '@/components/ui/GHPressable';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { shortName } from '@/services/hitDrag';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const COMMANDER_DAMAGE_LIMIT = 21;

interface CommanderDamageRowProps {
  commanderName: string;
  commanderId: string;
  /** Running total already applied from this commander. */
  totalDamage: number;
  /** Damage entered for the hit in progress (not applied yet). */
  hit: number;
  height: number;
  /** Called on every tap with +1 or −1 to adjust the hit in progress. */
  onAdjust: (commanderId: string, delta: number) => void;
}

export function CommanderDamageRow({ commanderName, commanderId, totalDamage, hit, height, onAdjust }: CommanderDamageRowProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const total = totalDamage + hit;
  // Lethal once this hit lands, not only after it has been saved.
  const lethal = total >= COMMANDER_DAMAGE_LIMIT;
  const canLower = total > 0;

  return (
    <View style={[styles.row, { height }]}>
      <View style={styles.who}>
        <Text style={styles.name} numberOfLines={1}>{shortName(commanderName)}</Text>
        <Text style={[styles.total, lethal && styles.alert]} numberOfLines={1}>
          {total} / {COMMANDER_DAMAGE_LIMIT}{lethal ? ' ☠' : ''}
        </Text>
      </View>
      <GHPressable
        onPress={() => onAdjust(commanderId, -1)}
        disabled={!canLower}
        style={[styles.btn, { height }, !canLower && styles.btnOff]}
        accessibilityRole="button"
        accessibilityLabel={t('trackerPlus.lessFrom', { name: commanderName })}
      >
        <Text style={styles.btnText}>−</Text>
      </GHPressable>
      <Text style={[styles.hit, hit !== 0 && styles.hitOn, lethal && styles.alert]}>
        {hit > 0 ? `+${hit}` : hit < 0 ? `−${-hit}` : '0'}
      </Text>
      <GHPressable
        onPress={() => onAdjust(commanderId, 1)}
        style={[styles.btn, { height }]}
        accessibilityRole="button"
        accessibilityLabel={t('trackerPlus.moreFrom', { name: commanderName })}
      >
        <Text style={styles.btnText}>+</Text>
      </GHPressable>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  row: { flexDirection: 'row' as const, alignItems: 'center' as const },
  who: { flex: 1, minWidth: 0, paddingRight: spacing[1] },
  name: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  total: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size.caption,
    fontVariant: ['tabular-nums' as const],
  },
  btn: {
    width: 46,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.elevated,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  btnOff: { opacity: 0.3 },
  btnText: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.semibold,
  },
  hit: {
    width: 38,
    textAlign: 'center' as const,
    color: t.colors.text.muted,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.bold,
    fontVariant: ['tabular-nums' as const],
  },
  hitOn: { color: t.colors.accent.primary },
  alert: { color: t.colors.status.error },
});
