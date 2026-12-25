/** The smaller pieces of Home under the top card: start actions, compact rows, tonight's score. */
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { PlayerAvatar } from '@/components/pod/PlayerAvatar';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Two to a line; a third takes its own line. */
export function StartActions({ actions }: { actions: { icon: IconName; label: string; onPress: () => void }[] }) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.actions}>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          onPress={a.onPress}
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.75 }]}
          accessibilityRole="button"
          accessibilityLabel={a.label}
        >
          <Ionicons name={a.icon} size={18} color={theme.colors.text.primary} />
          <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** One line that opens something. `live` marks a game in progress, `highlight` one that waits for you. */
export function CompactRow({ icon, title, sub, live, highlight, onPress }: {
  icon?: IconName;
  title: string;
  sub?: string | null;
  live?: boolean;
  highlight?: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, highlight && styles.rowOn, pressed && { opacity: 0.75 }]}
      accessibilityRole="button"
      accessibilityLabel={sub ? `${title}. ${sub}` : title}
    >
      {live ? <View style={styles.dot} /> : null}
      {icon ? <Ionicons name={icon} size={18} color={theme.colors.text.secondary} /> : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, highlight && styles.rowTitleOn]} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.onSurfaceVariant} />
    </Pressable>
  );
}

export type ScoreEntry = { playerId: string; name: string; wins: number };

/** Wins of each player tonight, most first. Opens the Night Card. */
export function TonightScore({ score, label, onPress }: { score: ScoreEntry[]; label: string; onPress: () => void }) {
  const styles = useThemedStyles(createStyles);
  const best = score[0]?.wins ?? 0;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.score, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${score.map((s) => `${s.name} ${s.wins}`).join(', ')}`}
    >
      {score.map((s) => (
        <View key={s.playerId} style={styles.scoreCell}>
          <View style={styles.scoreTop}>
            <PlayerAvatar name={s.name} size={36} />
            <Text style={[styles.wins, best > 0 && s.wins === best && styles.winsBest]}>{s.wins}</Text>
          </View>
          <Text style={styles.scoreName} numberOfLines={1}>{s.name}</Text>
        </View>
      ))}
    </Pressable>
  );
}

const createStyles = (t: AppTheme) => ({
  actions: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 10 },
  action: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 46,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    paddingHorizontal: spacing[2],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.surface,
  },
  actionText: {
    flexShrink: 1,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.bodyMedium,
  },

  row: {
    minHeight: 52,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.subtle,
    backgroundColor: t.colors.background.surface,
  },
  rowOn: { borderColor: t.colors.accent.primaryContainer },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.bodyMedium,
  },
  rowTitleOn: { color: t.colors.accent.primary },
  rowSub: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
  },
  dot: { width: 9, height: 9, borderRadius: t.radius.round, backgroundColor: t.colors.status.success },

  score: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    rowGap: spacing[3],
    paddingVertical: spacing[3],
    paddingHorizontal: 6,
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.background.surface,
  },
  scoreCell: { flexGrow: 1, flexBasis: '22%', minWidth: 0, alignItems: 'center' as const, gap: 5, paddingHorizontal: 2 },
  scoreTop: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6 },
  wins: { color: t.colors.text.primary, fontSize: t.typography.size['heading-lg'], fontFamily: t.typography.fontFamily.headline },
  winsBest: { color: t.colors.accent.primary },
  scoreName: {
    maxWidth: '100%',
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
  },
});
