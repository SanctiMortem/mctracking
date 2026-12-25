/**
 * The pod's standings: ranked players first, then those still under the minimum number of games.
 * The order and the minimum come from the server (services/stats2/rankings.ts).
 */
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PlayerAvatar } from '@/components/pod/PlayerAvatar';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { RankingListV2 } from '@/services/stats2/contract';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

const ROWS_SHOWN = 6;

export function PodStandings({ standings, onPlayer }: { standings: RankingListV2; onPlayer: (id: string) => void }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const rows = [...standings.ranked, ...standings.unranked].slice(0, ROWS_SHOWN);
  const waiting = rows.some((r) => r.rank === null);
  return (
    <View>
      <View style={styles.box}>
        {rows.map((r, i) => {
          const pct = r.win_pct === null ? null : t('podPage.winRate', { pct: Math.round(r.win_pct) });
          return (
            <Pressable
              key={r.id}
              onPress={() => onPlayer(r.id)}
              style={({ pressed }) => [styles.row, i > 0 && styles.line, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={[
                r.rank === null ? t('podPage.notRanked') : t('podPage.rankA11y', { rank: r.rank }),
                r.name,
                t('podPage.winsOfA11y', { wins: r.wins, matches: r.matches }),
              ].join(', ')}
            >
              <Text style={styles.rank}>{r.rank ?? '–'}</Text>
              <PlayerAvatar name={r.name} size={28} />
              <View style={styles.who}>
                <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
                <Text style={styles.sub} numberOfLines={1}>{r.rank === null ? t('podPage.notRanked') : pct}</Text>
              </View>
              <Text style={styles.wins}>
                {r.wins} <Text style={styles.of}>{t('podPage.ofGames', { matches: r.matches })}</Text>
              </Text>
            </Pressable>
          );
        })}
      </View>
      {waiting ? <Text style={styles.note}>{t('podPage.minGames', { min: standings.min_matches })}</Text> : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  box: { borderRadius: t.radius.lg, backgroundColor: t.colors.background.surface },
  row: {
    minHeight: 56,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
  },
  line: { borderTopWidth: 1, borderTopColor: t.colors.border.default },
  rank: {
    minWidth: 14,
    color: t.colors.onSurfaceVariant,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.body,
  },
  who: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], fontFamily: t.typography.fontFamily.bodyMedium },
  sub: { color: t.colors.onSurfaceVariant, fontSize: t.typography.size['body-sm'], fontFamily: t.typography.fontFamily.body },
  wins: { color: t.colors.text.primary, fontSize: t.typography.size['heading-md'], fontFamily: t.typography.fontFamily.headline },
  of: { color: t.colors.onSurfaceVariant, fontSize: t.typography.size['body-sm'], fontFamily: t.typography.fontFamily.body },
  note: {
    marginTop: spacing[2],
    color: t.colors.onSurfaceVariant,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
  },
});
