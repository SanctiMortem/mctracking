/**
 * The seats of a match side by side over their commanders' art: life totals while it is running,
 * the decks when it is a finished game to play again.
 */
import { Image, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { imageSource } from '@/components/ui/imageSource';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { ParticipationDetail } from '@/services/matches';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

type Seat = Pick<ParticipationDetail, 'id' | 'lifeTotal' | 'player' | 'deck' | 'commander'>;

/** Same steps as the tracker's life counter. */
function lifeColor(life: number, c: AppTheme['colors']['lifeTotal']): string {
  if (life <= 4) return c.critical;
  if (life <= 9) return c.low;
  return life <= 20 ? c.medium : c.high;
}

export function SeatTiles({ seats, deadIds }: { seats: Seat[]; /** Set while the match is running. */ deadIds?: string[] }) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      {seats.map((s) => {
        const out = deadIds?.includes(s.id) ?? false;
        const label = !deadIds
          ? `${s.player.name}, ${s.deck.name}`
          : out
            ? t('home.seatOutA11y', { name: s.player.name })
            : t('home.seatLifeA11y', { name: s.player.name, life: s.lifeTotal });
        return (
          <View key={s.id} style={[styles.tile, out && styles.out]} accessible accessibilityLabel={label}>
            {s.commander.artCrop ? (
              <Image source={imageSource(s.commander.artCrop)} style={styles.art} resizeMode="cover" />
            ) : null}
            <View style={styles.shade} />
            {deadIds ? (
              <Text
                style={[styles.life, { color: out ? theme.colors.text.secondary : lifeColor(s.lifeTotal, theme.colors.lifeTotal) }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                allowFontScaling={false}
              >
                {s.lifeTotal}
              </Text>
            ) : null}
            <Text style={styles.name} numberOfLines={1}>{s.player.name}</Text>
            {deadIds ? null : <Text style={styles.deck} numberOfLines={2}>{s.deck.name}</Text>}
            {out ? <Text style={styles.deck} numberOfLines={1}>{t('home.seatOut')}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  row: { flexDirection: 'row' as const, gap: spacing[1] },
  tile: {
    flex: 1,
    minWidth: 0,
    height: 98,
    borderRadius: t.radius.sm,
    overflow: 'hidden' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 4,
    backgroundColor: t.colors.background.elevated,
  },
  out: { opacity: 0.55 },
  art: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  shade: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: t.colors.background.primary,
    opacity: 0.6,
  },
  life: { fontSize: 36, lineHeight: 44, fontFamily: t.typography.fontFamily.lifeTotal },
  name: {
    maxWidth: '100%',
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.bodyMedium,
  },
  deck: {
    maxWidth: '100%',
    marginTop: 2,
    color: t.colors.text.secondary,
    fontSize: t.typography.size.caption,
    fontFamily: t.typography.fontFamily.body,
    textAlign: 'center' as const,
  },
});
