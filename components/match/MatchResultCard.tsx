/**
 * MatchResultCard — hero card for SCR-010 Match Results.
 * A win shows the winner over their commander's art; a draw or an abandoned
 * match says so on a plain gradient of the theme.
 *
 * MATCH-007 (EPIC-02)
 */
import { useId, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useGoldHalo } from '@/components/ui/GoldFinish';
import { imageSource } from '@/components/ui/imageSource';
import type { MatchOutcome } from '@/hooks/useMatchResults';
import type { ParticipationDetail } from '@/services/matches';
import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { useTheme } from '@/contexts/ThemeContext';

interface MatchResultCardProps {
  outcome: MatchOutcome;
  winner: ParticipationDetail | null;
  /** The stored reason; 'other' means none was given and is not shown. */
  winCondition: string | null;
  duration: string;
}

export function MatchResultCard({ outcome, winner, winCondition, duration }: MatchResultCardProps) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  // Labs Gold shine, Feathered: a victory card's gold edge glows faintly.
  const halo = useGoldHalo('soft', true);

  const isWin = outcome === 'win';
  const reason = winCondition && winCondition !== 'other' ? t(`finish.reason.${winCondition}`) : null;

  const [label, title, details] = isWin
    ? [t('match.winner'), winner?.player.name ?? t('match.outcomeVictory'), [winner?.deck.name, reason, duration]]
    : outcome === 'draw'
      ? [t('match.results'), t('match.outcomeDraw'), [t('match.outcomeDrawSubtext'), duration]]
      : [t('match.results'), t('match.outcomeAbandoned'), [t('match.outcomeAbandonedSubtext')]];

  return (
    <View style={[styles.frame, isWin && halo]} accessible accessibilityLabel={`${label}: ${title}. ${details.filter(Boolean).join(', ')}`}>
      <View style={styles.card}>
        <ArtBackdrop artCrop={isWin ? artOf(winner) : null} />
        <View style={styles.text}>
          <Text style={[styles.label, !isWin && styles.labelPlain]}>{label}</Text>
          <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>{title}</Text>
          <Text style={styles.details} numberOfLines={3}>{details.filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
    </View>
  );
}

function artOf(p: ParticipationDetail | null): string | null {
  return p?.commander.artCrop ?? p?.commander2?.artCrop ?? null;
}

/** Commander art under a shade that keeps the text readable; without art, a gradient of the theme. */
export function ArtBackdrop({ artCrop, fadeTo }: { artCrop: string | null; fadeTo?: string }) {
  const { theme } = useTheme();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [failed, setFailed] = useState<string | null>(null);
  const { accent, background } = theme.colors;
  const shade = fadeTo ?? background.primary;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`base${id}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={accent.primaryContainer} />
            <Stop offset="1" stopColor={background.elevated} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#base${id})`} />
      </Svg>
      {artCrop && failed !== artCrop && (
        <Image
          source={imageSource(artCrop)}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFailed(artCrop)}
        />
      )}
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`shade${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={shade} stopOpacity={0.12} />
            <Stop offset="0.45" stopColor={shade} stopOpacity={0.55} />
            <Stop offset="1" stopColor={shade} stopOpacity={fadeTo ? 1 : 0.94} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#shade${id})`} />
      </Svg>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => ({
  // Two views: the glow needs an unclipped one, the art a clipped one.
  frame: {
    borderRadius: t.radius.xl,
    backgroundColor: t.colors.background.surface,
  },
  card: {
    minHeight: 150,
    justifyContent: 'flex-end',
    borderRadius: t.radius.xl,
    overflow: 'hidden',
  },
  text: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[12],
    paddingBottom: spacing[3],
  },
  label: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-sm'],
  },
  labelPlain: { color: t.colors.text.secondary },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.display,
    fontSize: 34,
    lineHeight: 42,
  },
  details: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
    lineHeight: t.typography.size['body-md'] * 1.35,
  },
})
