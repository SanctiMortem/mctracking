/**
 * SCR-002 — Home: what do I need right now? (docs/APP_IMPROVEMENTS.md, idea 1)
 *
 * The top card is the next useful thing: the running match, else play the last game again, else a new
 * match. Below it: the start actions, other running games, tonight's score, the last games, and one
 * row each for your numbers and your pods. The title chooses the pod.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CompactRow, StartActions, TonightScore } from '@/components/home/HomeRows';
import { PodSwitcher } from '@/components/home/PodSwitcher';
import { SectionHead } from '@/components/home/SectionHead';
import { NewMatchCard, PlayAgainCard, RunningCard, TopCardSkeleton } from '@/components/home/TopCard';
import { MatchCard, MatchCardSkeleton } from '@/components/match/MatchCard';
import { useGroupContext } from '@/contexts/GroupContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useGroups } from '@/hooks/useGroups';
import { useHome } from '@/hooks/useHome';
import { useResponsive } from '@/hooks/useResponsive';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { currentNight, elapsed, openingWords, playAgainMatch, splitRunning, splitTables, type RunningMatch } from '@/services/homeLogic';
import { groupIntoNights, nightScore } from '@/services/playNight';
import type { OpenTable } from '@/services/tables';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

const GAMES_SHOWN = 3;

export default function HomeScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { contentMaxWidth, contentPadding } = useResponsive();

  const { activeContext, setActiveContext, contextReady, userGroups, setUserGroups } = useGroupContext();
  const { groups, loading: loadingGroups, error: groupsError, refreshQuietly: refreshGroups } = useGroups();
  const home = useHome(activeContext, contextReady);
  const { running, recent, total, live, account, tableOn, tables, tablesFailed, loading } = home;

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [pulling, setPulling] = useState(false);

  useFocusEffect(useCallback(() => { void refreshGroups(); }, [refreshGroups]));

  // Share the pods with the rest of the app, and drop a remembered pod the user is no longer in.
  // Never on a failed load: that would forget the choice.
  useEffect(() => {
    if (loadingGroups || groupsError || !contextReady) return;
    setUserGroups(groups);
    if (activeContext !== 'personal' && !groups.some((g) => g.group.id === activeContext)) setActiveContext('personal');
  }, [loadingGroups, groupsError, groups, contextReady]);

  const refreshAll = useCallback(async () => {
    setPulling(true);
    await Promise.all([home.refresh(), refreshGroups()]);
    setPulling(false);
  }, [home.refresh, refreshGroups]);

  const podName = (id: string | null) =>
    id === null ? t('home.contextPersonal') : (userGroups.find((g) => g.group.id === id)?.group.name ?? null);
  const hasPods = userGroups.length > 0;
  const title = (hasPods && podName(activeContext === 'personal' ? null : activeContext)) || t('tabs.home');

  const now = Date.now();
  const { main, others } = splitRunning(running ?? [], activeContext, now);
  const again = recent && playAgainMatch(recent, now);

  const tonight = useMemo(() => {
    const finished = (recent ?? [])
      .filter((s) => s.match.status === 'completed')
      .map((s) => ({
        id: s.match.id,
        groupId: s.match.groupId,
        createdAt: s.match.createdAt,
        endedAt: s.match.endedAt,
        participations: s.participations,
      }));
    const night = currentNight(groupIntoNights(finished), running ?? [], Date.now());
    return night && { matchId: night.matches[0].id, score: nightScore(night.matches) };
  }, [recent, running]);

  const newMatch = () => router.push('/match/setup');
  const openMatch = (m: RunningMatch) => router.push(`/match/${m.id}/tracker`);
  const openTable = (matchId: string, url: string | null) =>
    router.push({ pathname: '/table/live/[matchId]', params: url ? { matchId, url } : { matchId } } as never);

  // Running matches are unknown when their load failed: then no card claims there are none.
  const showsNewMatchCard = !loading && !main && !again && running !== null;
  const { shuffling, playing } = splitTables(tableOn ? tables : []);
  const namesOf = (table: OpenTable) => table.seats.map((s) => s.name).join(', ');
  const numbers =
    account?.player && account.total_matches > 0
      ? t('home.numbersLine', { wins: account.wins, matches: account.total_matches, pct: Math.round(account.win_rate_pct ?? 0) })
      : t('home.numbersEmpty');

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { paddingHorizontal: contentPadding }]}>
        {hasPods ? (
          <Pressable
            onPress={() => setSwitcherOpen(true)}
            style={({ pressed }) => [styles.titleButton, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={t('home.switcherA11y', { name: title })}
          >
            <Text style={styles.title} numberOfLines={1}>{title}</Text>
            <Ionicons name="chevron-down" size={18} color={theme.colors.onSurfaceVariant} />
          </Pressable>
        ) : (
          <Text style={[styles.title, styles.titleAlone]} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        )}
        <Pressable
          onPress={() => router.push('/settings')}
          style={({ pressed }) => [styles.gear, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={t('tabs.settings')}
        >
          <Ionicons name="settings-outline" size={22} color={theme.colors.text.secondary} />
        </Pressable>
      </View>

      <PodSwitcher
        visible={switcherOpen}
        selected={activeContext}
        pods={userGroups}
        onSelect={setActiveContext}
        onOpenPod={(id) => router.push(`/groups/${id}`)}
        onOpenPods={() => router.push('/groups')}
        onClose={() => setSwitcherOpen(false)}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingHorizontal: contentPadding },
          contentMaxWidth ? { maxWidth: contentMaxWidth, alignSelf: 'center' as const, width: '100%' as const } : undefined,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={refreshAll} tintColor={theme.colors.text.secondary} />}
      >
        {home.failed || (groupsError && !hasPods) ? (
          <Pressable
            onPress={refreshAll}
            style={({ pressed }) => [styles.error, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={t('home.loadError')}
          >
            <Text style={styles.errorText}>{t('home.loadError')}</Text>
          </Pressable>
        ) : null}

        {/* The next useful thing. A known running match does not wait for the rest. */}
        {main ? (
          <RunningCard
            match={main}
            live={live?.matchId === main.id ? live : null}
            podName={podName(main.group_id)}
            onOpen={() => openMatch(main)}
          />
        ) : loading ? (
          <TopCardSkeleton />
        ) : again ? (
          <PlayAgainCard last={again} onPress={() => router.push(`/match/setup?again=${again.match.id}` as never)} />
        ) : showsNewMatchCard ? (
          <NewMatchCard onPress={newMatch} />
        ) : null}

        <StartActions
          actions={[
            ...(showsNewMatchCard ? [] : [{ icon: 'add' as const, label: t('home.newMatch'), onPress: newMatch }]),
            { icon: 'flash-outline' as const, label: t('home.justCountLife'), onPress: () => router.push('/match/casual') },
            // Labs "Virtual table" only.
            ...(tableOn
              ? [{ icon: 'albums-outline' as const, label: t('home.virtualTable'), onPress: () => router.push('/table/games' as never) }]
              : []),
          ]}
        />

        {others.length > 0 ? (
          <View style={styles.section}>
            <SectionHead title={t('home.alsoRunning')} />
            {others.map((m) => {
              const time = elapsed(m.started_at, now);
              return (
                <CompactRow
                  key={m.id}
                  live
                  title={podName(m.group_id) ?? t('home.playingNow')}
                  sub={[m.host_name, t(`home.${time.key}`, { n: time.n, m: time.m })].filter(Boolean).join(' · ')}
                  onPress={() => openMatch(m)}
                />
              );
            })}
          </View>
        ) : null}

        {/* Labs "Virtual table" only. */}
        {shuffling.length > 0 ? (
          <View style={styles.section}>
            <SectionHead title={t('table.openList.shuffling')} />
            {shuffling.map((o) => {
              const { line, count } = openingWords(o, (key, vars) => t(`table.openList.${key}`, vars ?? {}));
              return (
                <CompactRow
                  key={o.table.matchId}
                  highlight={o.mine}
                  title={line}
                  sub={[count, namesOf(o.table)].filter(Boolean).join(' · ')}
                  onPress={() => openTable(o.table.matchId, o.table.url)}
                />
              );
            })}
          </View>
        ) : null}

        {playing.length > 0 ? (
          <View style={styles.section}>
            <SectionHead title={t('table.openList.playing')} />
            {playing.map(({ table, mine, turn }) => (
              <CompactRow
                key={table.matchId}
                live
                highlight={mine}
                title={!turn ? namesOf(table) : mine ? t('home.yourTurn') : t('home.theirTurn', { name: turn.name })}
                sub={turn ? `${t('home.turnTitle', { n: turn.number })} · ${namesOf(table)}` : null}
                onPress={() => openTable(table.matchId, table.url)}
              />
            ))}
          </View>
        ) : null}

        {tableOn && tablesFailed ? (
          <View style={styles.section}>
            <SectionHead title={t('home.virtualTables')} />
            <Text style={styles.note}>{t('home.tablesError')}</Text>
          </View>
        ) : null}

        {tonight && tonight.score.length > 0 ? (
          <View style={styles.section}>
            <SectionHead title={t('home.tonight')} />
            <TonightScore
              score={tonight.score}
              label={t('home.tonight')}
              onPress={() => router.push(`/match/night?matchId=${tonight.matchId}` as never)}
            />
          </View>
        ) : null}

        <View style={styles.section}>
          <SectionHead
            title={t('home.lastGames')}
            link={total > 0 ? t('home.allGames', { total }) : undefined}
            onLink={() => router.push('/(tabs)/history')}
          />
          {recent ? (
            recent.length > 0 ? (
              recent.slice(0, GAMES_SHOWN).map((s) => (
                <MatchCard key={s.match.id} summary={s} onPress={() => router.push(`/match/${s.match.id}`)} />
              ))
            ) : (
              <Text style={styles.note}>{t('home.noGames')}</Text>
            )
          ) : loading ? (
            <>
              <MatchCardSkeleton />
              <MatchCardSkeleton />
            </>
          ) : (
            <Text style={styles.note}>{t('home.gamesError')}</Text>
          )}
        </View>

        <View style={styles.section}>
          <CompactRow
            icon="stats-chart-outline"
            title={t('home.yourNumbers')}
            sub={account ? numbers : null}
            onPress={() => router.push('/(tabs)/stats')}
          />
          <CompactRow
            icon="people-circle-outline"
            title={t('home.myPods')}
            sub={hasPods ? userGroups.map((g) => g.group.name).join(', ') : t('home.myPodsHint')}
            onPress={() => router.push('/groups')}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  screen: { flex: 1, backgroundColor: t.colors.background.primary },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing[2],
    paddingVertical: spacing[1],
  },
  titleButton: {
    flexShrink: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[2],
  },
  title: {
    flexShrink: 1,
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-lg'],
    fontFamily: t.typography.fontFamily.display,
  },
  titleAlone: { paddingVertical: spacing[2] },
  gear: { width: 44, height: 44, marginRight: -11, alignItems: 'center' as const, justifyContent: 'center' as const },
  scroll: { paddingTop: spacing[1], paddingBottom: spacing[8], gap: spacing[3] },
  section: { gap: spacing[2] },
  error: {
    minHeight: 44,
    justifyContent: 'center' as const,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.status.error,
    padding: spacing[3],
  },
  errorText: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
    textAlign: 'center' as const,
  },
  note: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
    paddingVertical: spacing[2],
  },
});
