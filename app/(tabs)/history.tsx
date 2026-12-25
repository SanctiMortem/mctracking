/**
 * SCR-005 — History: finished matches grouped by the night they were played.
 *
 * Each night has a header (day, pod, games, score) that opens the Night Card; each match opens its
 * detail. Filters in MatchHistoryFilterBar, infinite scroll and pull-to-refresh.
 *
 * HIST-002 (EPIC-04)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@clerk/clerk-expo';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { MatchCard, MatchCardSkeleton } from '@/components/match/MatchCard';
import { MatchHistoryFilterBar } from '@/components/match/MatchHistoryFilterBar';
import { useAccountPlayer } from '@/contexts/AccountPlayerContext';
import { useGroupContext } from '@/contexts/GroupContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useGroups } from '@/hooks/useGroups';
import { useMatchHistory } from '@/hooks/useMatchHistory';
import { useMatchupOptions } from '@/hooks/useMatchupOptions';
import { useResponsive } from '@/hooks/useResponsive';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import { type HistoryNight, type HistoryRow, historyNights, historyRows } from '@/services/historyNights';
import { dayLabel, headlineOf, headlineText, mayDeleteMatch } from '@/services/matchHistory';
import type { MatchSummary } from '@/services/matches';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

// ─── Night header ─────────────────────────────────────────────────────────────

function NightHeader({ night, podName, onPress }: { night: HistoryNight; podName: string | null; onPress?: () => void }) {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const { t, i18n } = useTranslation();
  const { accountPlayer } = useAccountPlayer();

  const count = night.matches.length;
  const games =
    night.counted === 'some' ? t('nights.matching', { count })
    : night.counted === 'more' ? t('nights.gamesOrMore', { count })
    : t('nights.games', { count });
  const score = night.score
    .map((s) => `${s.playerId === accountPlayer?.id ? t('nights.you') : s.name} ${s.wins}`)
    .join(', ');
  const day = dayLabel(night.startedAt, t, i18n.language);
  const facts = [podName, games, score].filter(Boolean).join(' · ');

  return (
    <Pressable
      style={styles.night}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'header'}
      accessibilityLabel={`${day}, ${facts}`}
      accessibilityHint={onPress ? t('nights.openNight') : undefined}
    >
      <Text style={styles.nightText} numberOfLines={3}>
        <Text style={styles.nightDay}>{day}</Text>
        {`   ${facts}`}
      </Text>
      {onPress && <Feather name="chevron-right" size={16} color={theme.colors.onSurfaceVariant} />}
    </Pressable>
  );
}

// ─── Empty, error and loading ─────────────────────────────────────────────────

function Message({ icon, title, text, action, onAction }: { icon: string; title: string; text?: string; action?: string; onAction?: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyIcon}>{icon}</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.emptySubtitle}>{text}</Text> : null}
      {action ? (
        <Pressable style={styles.retry} onPress={onAction} accessibilityRole="button">
          <Text style={styles.retryText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function HistoryScreen() {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();

  const router = useRouter();
  const { getToken, userId } = useAuth();
  const { t, i18n } = useTranslation();
  const { accountPlayer } = useAccountPlayer();
  const { activeContext } = useGroupContext();
  // Scope shown on this tab: null = my matches (any pod), or one pod's id =
  // every match played in that pod. Starts on the app-wide context and can
  // be changed here without affecting the rest of the app.
  const [groupId, setGroupId] = useState<string | null>(
    activeContext !== 'personal' ? activeContext : null,
  );
  useEffect(() => {
    setGroupId(activeContext !== 'personal' ? activeContext : null);
  }, [activeContext]);
  const { groups } = useGroups();
  const pods = useMemo(() => groups.map((g) => ({ id: g.group.id, name: g.group.name })), [groups]);
  // Players / decks / commanders that can be filtered on in this scope.
  const { data: filterOptions } = useMatchupOptions(groupId);
  const { columns, contentMaxWidth, contentPadding } = useResponsive();
  const {
    matches, hasMore, loading, refreshing, loadingMore, error,
    filters, setFilters, refresh, reloadQuietly, loadMore,
  } = useMatchHistory(groupId);

  // Coming back to the tab: a match may have been finished or deleted meanwhile.
  const reloadRef = useRef(reloadQuietly);
  reloadRef.current = reloadQuietly;
  useFocusEffect(useCallback(() => reloadRef.current(), []));

  const hasFilters = Object.values(filters).some(Boolean);
  // Dates cut the list between nights; the other filters leave games of a night out.
  const partial = !!(filters.result || filters.win_condition || filters.player_id || filters.deck_id || filters.commander_id);
  const nights = useMemo(() => historyNights(matches, { hasMore, partial }), [matches, hasMore, partial]);
  const rows = useMemo(() => historyRows(nights, columns), [nights, columns]);

  const handleDeleteMatch = ({ match, participations, result }: MatchSummary) => {
    const title = headlineText(headlineOf({ match, participations, result }, accountPlayer?.id), t);
    Alert.alert(
      t('nights.deleteTitle'),
      t('nights.deleteBody', {
        match: `${title}, ${dayLabel(match.createdAt, t, i18n.language)}`,
        players: participations.map((p) => p.player.name).join(', '),
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              const token = await getToken();
              await apiFetch(`/api/matches/${match.id}`, 'DELETE', undefined, token ?? undefined);
              reloadRef.current();
            } catch {
              Alert.alert(t('nights.deleteFailed'));
            }
          },
        },
      ],
    );
  };

  const myGroupIds = pods.map((p) => p.id);
  const renderRow = ({ item }: { item: HistoryRow }) => {
    if (item.kind === 'night') {
      const { night } = item;
      return (
        <NightHeader
          night={night}
          podName={night.groupId ? (pods.find((p) => p.id === night.groupId)?.name ?? null) : t('nights.personal')}
          onPress={night.openWith ? () => router.push(`/match/night?matchId=${night.openWith}` as never) : undefined}
        />
      );
    }
    return (
      <View style={styles.row}>
        {item.games.map(({ summary, number }) => (
          <View key={summary.match.id} style={styles.cell}>
            <MatchCard
              summary={summary}
              gameNumber={number ?? undefined}
              showDate={false}
              onPress={() => router.push(`/match/${summary.match.id}`)}
              onDelete={mayDeleteMatch(summary.match, userId, myGroupIds) ? () => handleDeleteMatch(summary) : undefined}
            />
          </View>
        ))}
        {/* Keeps the last card of a night as wide as the others on a tablet. */}
        {Array.from({ length: columns - item.games.length }, (_, i) => <View key={i} style={styles.cell} />)}
      </View>
    );
  };

  const widthLimit = contentMaxWidth
    ? { maxWidth: contentMaxWidth, alignSelf: 'center' as const, width: '100%' as const }
    : undefined;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { paddingHorizontal: contentPadding }, widthLimit]}>
        <Text style={styles.title} accessibilityRole="header">{t('tabs.history')}</Text>
      </View>

      <MatchHistoryFilterBar
        filters={filters}
        onChange={setFilters}
        options={filterOptions}
        myPlayerId={accountPlayer?.id}
        pods={pods}
        podId={groupId}
        onPod={(id) => {
          if (id === groupId) return;
          // A deck / commander / other player picked in one scope may not exist in the next: drop
          // those, keep "I won", result, condition and dates.
          setFilters((f) => ({
            ...f,
            player_id: f.player_id === accountPlayer?.id ? f.player_id : undefined,
            deck_id: undefined,
            commander_id: undefined,
          }));
          setGroupId(id);
        }}
      />

      {loading ? (
        <View style={[styles.skeletons, { paddingHorizontal: contentPadding }, widthLimit]}>
          <MatchCardSkeleton />
          <MatchCardSkeleton />
          <MatchCardSkeleton />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderRow}
          contentContainerStyle={[
            styles.list,
            { paddingHorizontal: contentPadding },
            widthLimit,
            rows.length === 0 && styles.listEmpty,
          ]}
          ListHeaderComponent={
            error === 'list' && rows.length > 0 ? (
              <Pressable style={styles.banner} onPress={refresh} accessibilityRole="button">
                <Text style={styles.bannerText}>{t('nights.loadFailed')} {t('common.retry')}</Text>
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            error === 'list' ? (
              <Message icon="⚠️" title={t('nights.loadFailed')} action={t('common.retry')} onAction={refresh} />
            ) : hasFilters ? (
              <Message icon="🃏" title={t('history.noMatchesFound')} text={t('history.adjustFilters')} />
            ) : (
              <Message icon="🃏" title={t('history.noMatchesYet')} text={t('history.startFirst')} />
            )
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={styles.footer} color={theme.colors.accent.primary} accessibilityLabel={t('history.loadingMore')} />
            ) : error === 'more' ? (
              <Pressable style={styles.banner} onPress={loadMore} accessibilityRole="button">
                <Text style={styles.bannerText}>{t('nights.moreFailed')} {t('common.retry')}</Text>
              </Pressable>
            ) : null
          }
          // After a failed page only the button asks again, so a bad connection is not asked in a loop.
          onEndReached={() => { if (hasMore && !error) loadMore(); }}
          onEndReachedThreshold={0.3}
          onRefresh={refresh}
          refreshing={refreshing}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => ({
  screen: { flex: 1, backgroundColor: t.colors.background.primary },

  header: { paddingTop: spacing[4], paddingBottom: spacing[1] },
  title: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-lg'],
    fontFamily: t.typography.fontFamily.headline,
    fontWeight: t.typography.weight.bold,
  },

  list: { paddingBottom: spacing[6] },
  listEmpty: { flexGrow: 1, justifyContent: 'center' as const },
  skeletons: { paddingTop: spacing[6], gap: spacing[2] },

  night: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[2],
    minHeight: 44,
    marginTop: spacing[3],
    paddingVertical: spacing[1],
  },
  nightText: {
    flex: 1,
    color: t.colors.onSurfaceVariant,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
  },
  nightDay: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-lg'],
    fontFamily: t.typography.fontFamily.headline,
    fontWeight: t.typography.weight.bold,
  },
  row: { flexDirection: 'row' as const, gap: spacing[3], marginBottom: spacing[2] },
  cell: { flex: 1, minWidth: 0 },

  empty: { alignItems: 'center' as const, gap: spacing[3], paddingVertical: spacing[12] },
  emptyIcon: { fontSize: 48 },
  emptyTitle: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.semibold,
    textAlign: 'center' as const,
  },
  emptySubtitle: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center' as const,
  },
  retry: {
    minHeight: 44,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[4],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '88',
  },
  retryText: { color: t.colors.accent.primary, fontWeight: t.typography.weight.semibold },

  banner: {
    minHeight: 44,
    justifyContent: 'center' as const,
    marginTop: spacing[3],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: t.radius.md,
    backgroundColor: t.colors.status.error + '22',
  },
  bannerText: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center' as const,
  },
  footer: { paddingVertical: spacing[4] },
});
