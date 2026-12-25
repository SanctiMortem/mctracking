/**
 * SCR-012 — Player Profile FULL.
 *
 * Shows player initials + name, win rate hero (amber large number or
 * "Sin partidas"), W/L/D breakdown, favorite decks (top 5), and
 * favorite commanders (top 5 with color chips).
 *
 * Replaces DATA-008 stub (EPIC-01).
 * HIST-005 (EPIC-04)
 */
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useAuth } from '@clerk/clerk-expo';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { CircularWinRate } from '@/components/ui/CircularWinRate';
import { ManaIdentityRow } from '@/components/ui/ManaSymbol';
import { DeckStatRow } from '@/components/match/DeckStatRow';
import { AnalyzeButton } from '@/components/labs/AnalyzeButton';
import { NewStatsBoundary } from '@/components/labs/NewStatsBoundary';
import { GiveSeat } from '@/components/players/GiveSeat';
import { CareerBreakdown } from '@/components/stats/CareerBreakdown';
import { PlayerExtrasBlock } from '@/components/stats/PlayerExtrasBlock';
import { WinConditionBreakdown } from '@/components/stats/WinConditionBreakdown';
import { usePlayerStats } from '@/hooks/usePlayerStats';
import { useNewStatsEnabled, usePlayerExtrasV2 } from '@/hooks/useStatsV2';
import { useResponsive } from '@/hooks/useResponsive';
import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { useTheme } from '@/contexts/ThemeContext';
import { imageSource } from '@/components/ui/imageSource';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** "47s" under a minute, "1:30" otherwise. Kept local — only used here. */
function formatTempoSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Decks shown before the "see all" toggle. */
const TOP_DECKS = 5;

// ─── Section title ────────────────────────────────────────────────────────────

function SectionTitle({ label, count }: { label: string; count?: number }) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{label}</Text>
      {count !== undefined && (
        <Text style={styles.sectionCount}>{count}</Text>
      )}
    </View>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function PlayerProfileScreen() {
  const { theme } = useTheme();

  const styles = useThemedStyles(createStyles);

  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { contentMaxWidth, contentPadding } = useResponsive();
  const { data, loading, error } = usePlayerStats(id);

  // LABS — stats v2: wins vs expected and placement. Additive: the block
  // only appears once its data is in, and never if the request fails.
  const newStats = useNewStatsEnabled();
  const extrasV2 = usePlayerExtrasV2(id, newStats);
  const { userId } = useAuth();
  const [showAllDecks, setShowAllDecks] = useState(false);

  if (loading) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.accent.primary} size="large" />
        </View>
      </View>
    );
  }

  if (error || !data) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.center}>
          <Text style={styles.errorText}>{error ?? t('player.playerNotFound')}</Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.linkText}>{t('common.back')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const { player, total_matches, wins, losses, draws, win_rate_pct, favorite_decks, favorite_commanders, avg_turn_time_seconds, longest_turn_seconds, timed_turn_count } = data;

  const initials = player.name
    .split(' ')
    .map((w: string) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const hasMatches = total_matches > 0;
  const bgArt = favorite_decks[0]?.commanders[0]?.artCrop ?? null;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* ── Faded commander background (most-used deck) ── */}
      {bgArt && (
        <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
          <Image
            source={imageSource(bgArt)}
            style={[StyleSheet.absoluteFillObject, styles.bgImage]}
            resizeMode="cover"
          />
          <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none">
            <Defs>
              <RadialGradient id="playerBgVignette" cx="50%" cy="40%" rx="75%" ry="75%" fx="50%" fy="40%">
                <Stop offset="0" stopColor={theme.colors.background.primary} stopOpacity="0.55" />
                <Stop offset="1" stopColor={theme.colors.background.primary} stopOpacity="1" />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#playerBgVignette)" />
          </Svg>
        </View>
      )}

      {/* ── Navigation header ── */}
      <View style={styles.navHeader}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={8}>
          <Text style={styles.backIcon}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.navTitle} numberOfLines={1}>{player.name}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing[8], paddingHorizontal: contentPadding }, contentMaxWidth ? { maxWidth: contentMaxWidth, alignSelf: 'center' as const, width: '100%' as unknown as number } : undefined]}
      >
        {/* ── Hero: avatar + name ── */}
        <View style={styles.hero}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <Text style={styles.playerName} numberOfLines={2}>{player.name}</Text>
        </View>

        {/* ── Win rate hero ── */}
        <View style={styles.winRateCard}>
          {hasMatches ? (
            <CircularWinRate winRate={win_rate_pct} label={t('common.winRate')} />
          ) : (
            <Text style={styles.noMatchesText}>{t('common.noMatchesYet')}</Text>
          )}

          {/* W / L / D breakdown */}
          <View style={styles.wldRow}>
            <View style={styles.wldItem}>
              <Text style={[styles.wldValue, styles.wldWin]}>{wins}</Text>
              <Text style={styles.wldLabel}>{t('common.wins')}</Text>
            </View>
            <View style={styles.wldDivider} />
            <View style={styles.wldItem}>
              <Text style={styles.wldValue}>{losses}</Text>
              <Text style={styles.wldLabel}>{t('common.losses')}</Text>
            </View>
            <View style={styles.wldDivider} />
            <View style={styles.wldItem}>
              <Text style={styles.wldValue}>{draws}</Text>
              <Text style={styles.wldLabel}>{t('common.draws')}</Text>
            </View>
            <View style={styles.wldDivider} />
            <View style={styles.wldItem}>
              <Text style={styles.wldValue}>{total_matches}</Text>
              <Text style={styles.wldLabel}>{t('common.total')}</Text>
            </View>
          </View>

          {/* Tempo row — only when at least one timed turn has been recorded.
              Pre-feature matches contribute nothing here and the row stays
              hidden until the first timed match completes. */}
          {timed_turn_count > 0 && (
            <View style={styles.tempoRow}>
              <View style={styles.tempoItem}>
                <Text style={styles.tempoValue}>{formatTempoSeconds(avg_turn_time_seconds ?? 0)}</Text>
                <Text style={styles.tempoLabel}>{t('player.avgTurnTime')}</Text>
              </View>
              <View style={styles.tempoDivider} />
              <View style={styles.tempoItem}>
                <Text style={styles.tempoValue}>{formatTempoSeconds(longest_turn_seconds ?? 0)}</Text>
                <Text style={styles.tempoLabel}>{t('player.longestTurn')}</Text>
              </View>
            </View>
          )}
        </View>

        {!!userId && data.player.createdBy === userId && !data.player.accountUserId && (
          <GiveSeat playerId={data.player.id} name={data.player.name} />
        )}

        {/* Labs: "Analyze my stats" is for your own profile only. */}
        {!!userId && data.player.accountUserId === userId && (
          <AnalyzeButton kind="player" id={data.player.id} />
        )}

        {extrasV2.data && (
          <NewStatsBoundary>
            <PlayerExtrasBlock data={extrasV2.data} />
          </NewStatsBoundary>
        )}

        <WinConditionBreakdown title={t('player.howItWins')} rows={data.wins_by_condition} />

        <CareerBreakdown title={t('career.title')} career={data.career} />

        {/* ── Decks más usados ── */}
        <View style={styles.section}>
          <SectionTitle label={t('player.decksUsed')} count={favorite_decks.length} />
          {favorite_decks.length === 0 ? (
            <View style={styles.emptySection}>
              <Text style={styles.emptyText}>{t('player.noDecksData')}</Text>
            </View>
          ) : (
            <View style={styles.list}>
              {(showAllDecks ? favorite_decks : favorite_decks.slice(0, TOP_DECKS)).map((fd) => (
                <DeckStatRow
                  key={fd.deck.id}
                  deck={fd.deck}
                  commanders={fd.commanders}
                  matches={fd.matches}
                  win_rate_pct={fd.win_rate_pct}
                  onPress={() => router.push(`/decks/${fd.deck.id}`)}
                />
              ))}
              {favorite_decks.length > TOP_DECKS && (
                <TouchableOpacity
                  onPress={() => setShowAllDecks((v) => !v)}
                  hitSlop={8}
                  style={styles.seeAllBtn}
                >
                  <Text style={styles.seeAllText}>
                    {showAllDecks
                      ? t('player.showTopDecks')
                      : t('player.seeAllDecks', { count: favorite_decks.length })}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {/* Every deck this player OWNS (played or not) lives on its own page. */}
          {(data.owned_decks?.length ?? 0) > 0 && (
            <TouchableOpacity
              onPress={() => router.push(`/players/${player.id}/decks` as never)}
              style={styles.ownedDecksBtn}
              activeOpacity={0.75}
            >
              <Text style={styles.ownedDecksText}>
                {t('player.viewOwnedDecks', { name: player.name, count: data.owned_decks.length })}
              </Text>
              <Text style={styles.ownedDecksChevron}>›</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ── Commanders más usados ── */}
        <View style={styles.section}>
          <SectionTitle label={t('stats.topCommanders')} count={favorite_commanders.length} />
          {favorite_commanders.length === 0 ? (
            <View style={styles.emptySection}>
              <Text style={styles.emptyText}>{t('player.noDecksData')}</Text>
            </View>
          ) : (
            <View style={styles.list}>
              {favorite_commanders.map((fc) => (
                <TouchableOpacity
                  key={fc.commander.id}
                  style={styles.commanderRow}
                  onPress={() => router.push(`/commanders/${fc.commander.id}`)}
                  activeOpacity={0.7}
                >
                  <View style={styles.commanderInfo}>
                    <Text style={styles.commanderName} numberOfLines={1}>
                      {fc.commander.name}
                    </Text>
                    <ManaIdentityRow colors={fc.commander.colorIdentity} size="xs" />
                  </View>
                  <View style={styles.commanderStats}>
                    <Text style={styles.cmdMatchCount}>{t('stats.gamesShort', { n: fc.matches })}</Text>
                    <View style={[styles.wrBadge, fc.win_rate_pct !== null && styles.wrBadgeActive]}>
                      <Text style={[styles.wrText, fc.win_rate_pct !== null && styles.wrTextActive]}>
                        {fc.win_rate_pct !== null ? `${fc.win_rate_pct}%` : '—'}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => ({
  root: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
  },
  bgImage: {
    opacity: 0.35,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[3],
    padding: spacing[6],
  },
  errorText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-lg'],
    textAlign: 'center',
  },
  linkText: {
    color: t.colors.text.link,
    fontSize: t.typography.size['body-lg'],
  },

  // Nav header
  navHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  backBtn: { width: 32, alignItems: 'center' },
  backIcon: {
    color: t.colors.text.primary,
    fontSize: 28,
    lineHeight: 32,
  },
  navTitle: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
    flex: 1,
    textAlign: 'center',
  },

  // Scroll content
  content: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    gap: spacing[4],
  },

  // Hero
  hero: { alignItems: 'center', gap: spacing[3] },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: t.radius.round,
    backgroundColor: t.colors.accent.primary + '33',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['heading-xl'],
    fontWeight: t.typography.weight.bold,
  },
  playerName: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.bold,
    textAlign: 'center',
  },

  // Win rate card
  winRateCard: {
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    paddingVertical: spacing[4],
    paddingHorizontal: spacing[4],
    gap: spacing[4],
    alignItems: 'center',
  },
  noMatchesText: {
    color: t.colors.text.muted,
    fontSize: t.typography.size['body-lg'],
    fontStyle: 'italic',
  },

  // W/L/D row
  wldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  wldItem: { flex: 1, alignItems: 'center', gap: 2 },
  wldValue: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.bold,
  },
  wldWin: { color: t.colors.accent.primary },
  wldLabel: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
  },
  wldDivider: {
    width: 1,
    height: 32,
    backgroundColor: t.colors.border.subtle,
  },

  // Tempo row — sits below the W/L/D row with a soft separator above it,
  // visually distinct so it reads as "different category of stat."
  tempoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginTop: spacing[3],
    paddingTop: spacing[3],
    borderTopWidth: 1,
    borderTopColor: t.colors.border.subtle,
  },
  tempoItem: { flex: 1, alignItems: 'center', gap: 2 },
  tempoValue: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontFamily: t.typography.fontFamily.displayItalic,
    fontStyle: 'italic',
    fontWeight: t.typography.weight.semibold,
  },
  tempoLabel: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
  },
  tempoDivider: {
    width: 1,
    height: 32,
    backgroundColor: t.colors.border.subtle,
  },

  // Sections
  section: { gap: spacing[3] },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  sectionTitle: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.label,
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  sectionCount: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.label,
    backgroundColor: t.colors.background.elevated,
    paddingHorizontal: spacing[2],
    paddingVertical: 1,
    borderRadius: t.radius.round,
    overflow: 'hidden',
  },
  list: { gap: spacing[2] },

  // Empty section
  emptySection: {
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.md,
    paddingVertical: spacing[4],
    alignItems: 'center',
  },
  emptyText: {
    color: t.colors.text.muted,
    fontSize: t.typography.size['body-sm'],
    fontStyle: 'italic',
  },
  seeAllBtn: { alignSelf: 'center', paddingVertical: spacing[2] },
  ownedDecksBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
    minHeight: 48,
    paddingHorizontal: spacing[4],
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '66',
    backgroundColor: t.colors.accent.primary + '0F',
  },
  ownedDecksText: {
    flexShrink: 1,
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },
  ownedDecksChevron: { color: t.colors.accent.primary, fontSize: t.typography.size['heading-lg'] },
  seeAllText: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },

  // Commander row
  commanderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.md,
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[4],
    gap: spacing[3],
  },
  commanderInfo: { flex: 1, gap: 4 },
  commanderName: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.medium,
  },
  commanderStats: { alignItems: 'flex-end', gap: 4, flexShrink: 0 },
  cmdMatchCount: {
    color: t.colors.text.muted,
    fontSize: t.typography.size['body-sm'],
  },
  wrBadge: {
    backgroundColor: t.colors.background.elevated,
    borderRadius: t.radius.sm,
    paddingHorizontal: spacing[2],
    paddingVertical: 2,
    minWidth: 44,
    alignItems: 'center',
  },
  wrBadgeActive: { backgroundColor: t.colors.accent.primary + '22' },
  wrText: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.label,
    fontWeight: t.typography.weight.semibold,
  },
  wrTextActive: { color: t.colors.accent.primary },
})
