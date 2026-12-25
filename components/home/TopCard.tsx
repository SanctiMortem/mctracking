/**
 * Home's top card: always the next useful thing. A running match (life totals, "Back to the game"),
 * else the last game to play again, else a new match.
 */
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GoldButton } from '@/components/home/GoldButton';
import { SeatTiles } from '@/components/home/SeatTiles';
import type { LiveMatch } from '@/hooks/useHome';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { elapsed, type RunningMatch } from '@/services/homeLogic';
import type { MatchSummary } from '@/services/matches';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

export function RunningCard({ match, live, podName, onOpen }: {
  match: RunningMatch;
  /** null while the life totals load. */
  live: LiveMatch | null;
  podName: string | null;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const time = elapsed(match.started_at, Date.now());
  const meta = [t(`home.${time.key}`, { n: time.n, m: time.m }), live?.turn ? t('home.turn', { n: live.turn }) : null]
    .filter(Boolean)
    .join(' · ');
  const where = [podName, match.host_name ? t('home.hostedBy', { name: match.host_name }) : null].filter(Boolean).join(' · ');
  return (
    <View style={[styles.card, styles.cardGold]}>
      <View>
        <View style={styles.head}>
          <View style={styles.dot} />
          <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>{t('home.playingNow')}</Text>
          <Text style={styles.meta} numberOfLines={1}>{meta}</Text>
        </View>
        {where ? <Text style={styles.where} numberOfLines={1}>{where}</Text> : null}
      </View>
      {live ? <SeatTiles seats={live.players} deadIds={live.deadIds} /> : <View style={styles.tilesWaiting} />}
      <GoldButton label={t('home.backToGame')} onPress={onOpen} />
    </View>
  );
}

export function PlayAgainCard({ last, onPress }: { last: MatchSummary; onPress: () => void }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.card, styles.cardGold]}>
      <View>
        <Text style={styles.title} accessibilityRole="header">{t('home.playAgainTitle')}</Text>
        <Text style={styles.where}>{t('home.playAgainHint')}</Text>
      </View>
      <SeatTiles seats={last.participations} />
      <GoldButton label={t('home.playAgain')} onPress={onPress} />
    </View>
  );
}

export function NewMatchCard({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.card, styles.cardGold]}>
      <View>
        <Text style={styles.title} accessibilityRole="header">{t('home.readyTitle')}</Text>
        <Text style={styles.where}>{t('home.readyHint')}</Text>
      </View>
      <GoldButton label={t('home.newMatch')} onPress={onPress} />
    </View>
  );
}

export function TopCardSkeleton() {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  return <View style={[styles.card, styles.waiting]} accessible accessibilityLabel={t('common.loading')} />;
}

const createStyles = (t: AppTheme) => ({
  card: {
    borderWidth: 1,
    borderColor: t.colors.border.default,
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.background.surface,
    padding: 14,
    gap: spacing[3],
  },
  cardGold: { borderColor: t.colors.accent.primaryContainer, backgroundColor: t.colors.accent.primary + '0d' },
  waiting: { height: 222, opacity: 0.5 },
  tilesWaiting: { height: 98, borderRadius: t.radius.sm, backgroundColor: t.colors.background.elevated, opacity: 0.5 },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[2] },
  dot: { width: 9, height: 9, borderRadius: t.radius.round, backgroundColor: t.colors.status.success },
  title: {
    flexShrink: 1,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-lg'],
    fontFamily: t.typography.fontFamily.headline,
  },
  meta: {
    marginLeft: 'auto' as const,
    flexShrink: 0,
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
  },
  where: {
    marginTop: 2,
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
  },
});
