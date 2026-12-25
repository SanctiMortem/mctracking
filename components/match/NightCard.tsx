/**
 * NightCard: the night's winner, everybody's wins and three numbers.
 * NightCardImage.tsx draws the same words as a picture to share.
 */
import { Text, View } from 'react-native';

import { ArtBackdrop } from '@/components/match/MatchResultCard';
import { useGoldHalo } from '@/components/ui/GoldFinish';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { NightWords } from '@/services/nightCard';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

export function NightCard({ words, artCrop }: { words: NightWords; artCrop: string | null }) {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const halo = useGoldHalo('soft', true);
  const most = Math.max(1, ...words.rows.map((r) => r.wins));

  return (
    <View style={[styles.frame, halo]} accessible accessibilityLabel={words.text}>
      <View style={styles.card}>
        <View style={styles.hero}>
          <ArtBackdrop artCrop={artCrop} fadeTo={theme.colors.background.surface} />
          <Text style={styles.where} numberOfLines={2}>{words.where}</Text>
          <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>
            {words.title}
          </Text>
        </View>

        <View style={styles.rows}>
          {words.rows.map((r, i) => (
            <View key={`${r.name}-${i}`} style={styles.row}>
              <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
              <View style={styles.track}>
                {r.wins > 0 && (
                  <View
                    style={[
                      styles.bar,
                      { flex: r.wins / most },
                      r.wins === most && styles.barBest,
                    ]}
                  />
                )}
                <Text style={styles.wins}>{r.wins}</Text>
                <View style={{ flex: 1 - r.wins / most }} />
              </View>
            </View>
          ))}
        </View>

        <View style={styles.stats}>
          {words.stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  frame: { borderRadius: t.radius.xxl, backgroundColor: t.colors.background.surface },
  card: {
    borderRadius: t.radius.xxl,
    borderWidth: 1,
    borderColor: t.colors.accent.primaryContainer,
    overflow: 'hidden',
  },
  hero: {
    minHeight: 230,
    justifyContent: 'flex-end',
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[2],
  },
  where: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
  },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.display,
    fontSize: 36,
    lineHeight: 45,
  },
  rows: { paddingHorizontal: spacing[4], paddingVertical: spacing[3], gap: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  name: {
    width: '28%',
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
  },
  track: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  bar: {
    height: 14,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    backgroundColor: t.colors.onSurfaceVariant,
  },
  barBest: { backgroundColor: t.colors.accent.primary },
  wins: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
  },
  stats: {
    flexDirection: 'row',
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    paddingBottom: spacing[4],
    borderTopWidth: 1,
    borderTopColor: t.colors.border.default,
  },
  stat: { flex: 1 },
  value: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: 21,
  },
  statLabel: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size.caption,
    lineHeight: t.typography.size.caption * 1.4,
  },
})
