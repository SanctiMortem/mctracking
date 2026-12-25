/**
 * LABS: the roast, at the top of the Recap tab. Same roast, same rules and same switches as the block
 * inside components/labs/MatchNarration (NarrationRecap); it renders only when the match has a recap.
 */
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { NarrationReview } from '@/components/labs/MatchNarration';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { RoastIntensity, RoastLogLine, RoastSeat } from '@/services/labs/roast';
import { DEFAULT_ROAST_INTENSITY, ROAST_INTENSITIES } from '@/services/labs/roastPrompt';
import type { Narration } from '@/services/narration';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function RoastCard({ narration, review, log, seats }: {
  narration: Narration | null;
  review: NarrationReview;
  log: RoastLogLine[];
  seats: RoastSeat[];
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [intensity, setIntensity] = useState<RoastIntensity>(DEFAULT_ROAST_INTENSITY);
  if (!narration) return null;

  const { roast } = narration;
  const stale = !!roast && !!narration.corrected_at && narration.corrected_at > roast.created_at;

  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">{t('story.roast.title')}</Text>
      {roast ? (
        <>
          {roast.content.split(/\n\s*\n/).map((p, i) => (
            <Text key={i} style={styles.body}>{p.trim()}</Text>
          ))}
          <Text style={styles.meta}>
            {t(`story.roast.made.${roast.length}`)}
            {roast.model ? `  ·  ${roast.model}` : ''}
          </Text>
        </>
      ) : (
        <Text style={styles.meta}>{t('story.roast.about')}</Text>
      )}
      {stale && <Text style={styles.meta}>{t('fixes.roastStale')}</Text>}

      <Text style={styles.meta}>{t('fixes.intensity')}</Text>
      <View style={styles.row}>
        {ROAST_INTENSITIES.map((level) => {
          const on = intensity === level;
          return (
            <Pressable
              key={level}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => setIntensity(level)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${t('fixes.intensity')}: ${t(`fixes.intensityLevels.${level}`)}`}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(`fixes.intensityLevels.${level}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      {review.busy ? (
        <ActivityIndicator color={theme.colors.accent.primary} style={styles.spinner} />
      ) : (
        <View style={styles.row}>
          {(['short', 'long'] as const).map((length) => (
            <Pressable
              key={length}
              style={styles.button}
              onPress={() => review.roast(length, log, seats, intensity)}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>{t(`story.roast.${roast ? 'again' : 'make'}.${length}`)}</Text>
            </Pressable>
          ))}
          {roast && (
            <Pressable style={styles.linkButton} onPress={review.deleteRoast} accessibilityRole="button" accessibilityLabel={t('story.roast.delete')}>
              <Text style={styles.link}>{t('common.delete')}</Text>
            </Pressable>
          )}
        </View>
      )}
      {review.error ? <Text style={styles.error}>{review.error}</Text> : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  card: {
    gap: spacing[3],
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.bold,
  },
  body: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], lineHeight: 22 },
  meta: { color: t.colors.onSurfaceVariant, fontSize: t.typography.size['body-sm'] },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: spacing[2] },
  chip: {
    minHeight: 44,
    justifyContent: 'center' as const,
    borderRadius: t.radius.round,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    paddingHorizontal: spacing[3],
  },
  chipOn: { borderColor: t.colors.accent.primary, backgroundColor: t.colors.accent.primary + '22' },
  chipText: { color: t.colors.text.primary, fontSize: t.typography.size['body-sm'] },
  chipTextOn: { color: t.colors.accent.primary, fontWeight: t.typography.weight.semibold },
  button: {
    minHeight: 44,
    justifyContent: 'center' as const,
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.md,
    paddingHorizontal: spacing[4],
  },
  buttonText: {
    color: t.colors.accent.onPrimary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  linkButton: { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: spacing[2] },
  link: { color: t.colors.text.link, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  spinner: { alignSelf: 'flex-start' as const, minHeight: 44 },
  error: { color: t.colors.status.error, fontSize: t.typography.size['body-sm'] },
});
