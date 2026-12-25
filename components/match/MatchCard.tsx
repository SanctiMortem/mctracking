/**
 * MatchCard — one finished match in History and on Home: who won and with what deck, how long it
 * took, how it ended and who else played. The line at the left edge is gold when you won and silver
 * when you lost (components/ui/ResultEdge).
 *
 * CMP-008 (design doc) · HIST-002 (EPIC-04)
 */
import { Image, Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { imageSource } from '@/components/ui/imageSource';
import { ResultEdge } from '@/components/ui/ResultEdge';
import { useAccountPlayer } from '@/contexts/AccountPlayerContext';
import { useTheme } from '@/contexts/ThemeContext';
import { formatMatchDuration } from '@/hooks/useMatchResults';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { dayLabel, edgeTone, headlineOf, headlineText } from '@/services/matchHistory';
import type { MatchSummary } from '@/services/matches';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

interface MatchCardProps {
  summary: MatchSummary;
  onPress: () => void;
  /** Long press. Leave it out when the user may not delete this match. */
  onDelete?: () => void;
  /** Which game of its night this was. Shown in place of the other players. */
  gameNumber?: number;
  /** False under a night header, which already says the day. Default true. */
  showDate?: boolean;
}

export function MatchCard({ summary, onPress, onDelete, gameNumber, showDate = true }: MatchCardProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { t, i18n } = useTranslation();
  const { accountPlayer } = useAccountPlayer();
  const { match, participations, result } = summary;

  const headline = headlineOf(summary, accountPlayer?.id);
  const title = headlineText(headline, t);
  const me = participations.find((p) => p.playerId === accountPlayer?.id);
  // Without a winner the card shows your own deck.
  const shown = headline.winner ?? me ?? participations[0];
  const duration = formatMatchDuration(match.createdAt, match.endedAt);
  const others = participations
    .filter((p) => p.id !== headline.winner?.id && p.id !== me?.id)
    .map((p) => p.player.name)
    .join(', ');
  const line = [
    showDate ? dayLabel(match.createdAt, t, i18n.language) : null,
    gameNumber ? t('nights.gameNumber', { number: gameNumber }) : null,
    duration === '–' ? null : duration,
    result && !result.isDraw ? t(`nights.reason.${result.winCondition}`) : null,
    !gameNumber && others ? t('nights.with', { names: others }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onDelete}
      delayLongPress={600}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={[title, shown?.deck.name, line].filter(Boolean).join(', ')}
      accessibilityActions={onDelete ? [{ name: 'delete', label: t('nights.deleteMatch') }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'delete' && onDelete?.()}
    >
      <ResultEdge tone={edgeTone(headline, participations, accountPlayer?.id)} />
      <View style={styles.art}>
        {shown?.commander.artCrop ? (
          <Image source={imageSource(shown.commander.artCrop)} style={styles.artImage} resizeMode="cover" />
        ) : null}
      </View>
      <View style={styles.words}>
        <Text style={styles.title} numberOfLines={2}>
          <Text style={headline.kind === 'you' && styles.titleMine}>{title}</Text>
          {shown ? <Text style={styles.deck}>{`   ${shown.deck.name}`}</Text> : null}
        </Text>
        {line ? (
          <Text style={styles.line} numberOfLines={2}>
            {line}
          </Text>
        ) : null}
      </View>
      <Feather name="chevron-right" size={18} color={theme.colors.onSurfaceVariant} />
    </Pressable>
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

export function MatchCardSkeleton() {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={[styles.card, styles.skeleton]}>
      <View style={styles.art} />
      <View style={[styles.words, { gap: spacing[2] }]}>
        <View style={[styles.skeletonBar, { width: '70%' }]} />
        <View style={[styles.skeletonBar, { width: '45%' }]} />
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => ({
  card: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    minHeight: 60,
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.md,
    paddingVertical: spacing[2],
    paddingLeft: spacing[3],
    paddingRight: spacing[3],
  },
  cardPressed: { opacity: 0.75 },
  art: {
    width: 50,
    height: 42,
    borderRadius: t.radius.sm,
    overflow: 'hidden' as const,
    backgroundColor: t.colors.background.elevated,
  },
  artImage: { width: '100%' as const, height: '100%' as const },
  words: { flex: 1, minWidth: 0, gap: 2 },
  title: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontWeight: t.typography.weight.semibold,
  },
  titleMine: { color: t.colors.accent.primary },
  deck: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontWeight: t.typography.weight.regular,
  },
  line: {
    color: t.colors.onSurfaceVariant,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
  },

  skeleton: { opacity: 0.5 },
  skeletonBar: { height: 12, borderRadius: t.radius.xs, backgroundColor: t.colors.background.elevated },
});
