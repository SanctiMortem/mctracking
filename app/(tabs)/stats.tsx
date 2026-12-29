/**
 * SCR-006: the Stats page, as the pod's leaderboard (the owner's pick of 2026-12-27: "the podium", decks first).
 *
 *   - Title and the scope chips (all my matches, or a pod)
 *   - The pod's numbers in one band
 *   - A switch: Decks · Players · Commanders
 *   - The podium of the best three, then the chase from 4th down, with "All"
 *   - "Did you know" facts under the section they talk about (components/stats/didYouKnow.ts): decks under the podium,
 *     players by the players' graph, the games before the tiles; swiped by hand, never turning by themselves
 *   - The race (win rates as bars); players' wins vs expected, above and below a line
 *   - Leaderboards and Matchup
 *
 * Nothing here asks the server for more than the page did before: every part is drawn from the same four answers.
 * No colour identity is shown. Empty: plain sentences.
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { SectionHead } from '@/components/home/SectionHead';
import { factsOf, groupFacts } from '@/components/stats/didYouKnow';
import { BoldTiles, ChaseRow, FactPager, Headline, LensSwitch, Medallions, Podium, RaceChart, VsExpectedChart, type PodiumEntry } from '@/components/stats/LeaderboardParts';
import { StatsScopePicker } from '@/components/stats/StatsScopePicker';
import { useGlobalStats } from '@/hooks/useGlobalStats';
import { useGroups } from '@/hooks/useGroups';
import { useStatsHighlights } from '@/hooks/useStatsHighlights';
import { fullGlobalStatsPath, useNewStatsEnabled, useRankingsV2, useStatsV2 } from '@/hooks/useStatsV2';
import { useResponsive } from '@/hooks/useResponsive';
import type { GlobalStats } from '@/services/stats';
import { mergePlayerRankings, orderByRanking } from '@/services/stats2/view';
import { LoadError } from '@/components/ui/LoadError';
import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { useTheme } from '@/contexts/ThemeContext';

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState() {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{t('stats.noStatsYet')}</Text>
      <Text style={styles.emptySubtitle}>{t('stats.board.emptyHint')}</Text>
    </View>
  );
}

type Lens = 'decks' | 'players' | 'commanders';

/** "61 h 20 m", "48 m". */
function playTime(seconds: number): string {
  const m = Math.round(seconds / 60), h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} m` : `${m} m`;
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function StatsScreen() {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);

  const router = useRouter();
  const { t } = useTranslation();
  const { contentMaxWidth, contentPadding } = useResponsive();
  const [scopeGroupId, setScopeGroupId] = useState<string | null>(null);
  const [scopeAutoSet, setScopeAutoSet] = useState(false);
  const [lens, setLens] = useState<Lens>('decks');
  const { groups } = useGroups();
  const { data, loading, error, refresh } = useGlobalStats(scopeGroupId);
  const { data: podHighlightsData } = useStatsHighlights(scopeGroupId);

  // LABS — stats v2. v2 decides who is ranked and in what order; the rows
  // themselves are still the current ones. `full` is the current payload
  // without its top-5 cap, so every deck and commander v2 ranks has its row.
  // If either request fails or is still loading, the current lists show.
  const newStats = useNewStatsEnabled();
  const v2 = useRankingsV2(scopeGroupId, newStats);
  const full = useStatsV2<GlobalStats>(newStats ? fullGlobalStatsPath(scopeGroupId) : null);

  // If the user belongs to exactly one pod and hasn't picked a scope yet,
  // default to that pod on first render so the carousel + rankings show
  // pod data instead of personal. Only fires once.
  useEffect(() => {
    if (scopeAutoSet) return;
    if (scopeGroupId !== null) return;
    if (groups.length === 1) {
      setScopeGroupId(groups[0].group.id);
      setScopeAutoSet(true);
    }
  }, [groups, scopeGroupId, scopeAutoSet]);

  const scopeOptions: Array<{ id: string | null; label: string }> = [
    { id: null, label: t('stats.scopePersonal') },
    ...groups.map((g) => ({ id: g.group.id, label: g.group.name })),
  ];

  // Map player → top commander name for the "often [Commander]" subline
  // on the ranking rows. Built off top_player_decks already returned by
  // the global stats endpoint.
  const playerTopCommanderName = useMemo(() => {
    const m = new Map<string, string>();
    for (const entry of data?.top_player_decks ?? []) {
      const first = entry.commanders[0];
      if (first) m.set(entry.playerId, first.name);
    }
    return m;
  }, [data?.top_player_decks]);

  // What the page says, worked out when an answer comes in, not each time the list below is switched.
  const board = useMemo(() => {
    if (!data || data.total_matches === 0) return null;
    const v2Lists = v2.data && full.data && Array.isArray(full.data.top_decks) && Array.isArray(full.data.top_commanders);
    // Every deck and commander the page has (for the race and the facts), and the ranked ones in order.
    const everyDeck = (full.data && Array.isArray(full.data.top_decks) ? full.data.top_decks : data.top_decks);
    const everyCommander = (full.data && Array.isArray(full.data.top_commanders) ? full.data.top_commanders : data.top_commanders);
    const decks = v2Lists ? orderByRanking(full.data!.top_decks, (e) => e.deck.id, v2.data!.decks) : data.top_decks;
    const commanders = v2Lists ? orderByRanking(full.data!.top_commanders, (e) => e.commander.id, v2.data!.commanders) : data.top_commanders;
    const players = mergePlayerRankings(data.player_rankings, v2.data?.players);
    const rankedPlayers = players.filter((p) => !p.unranked);
    const facts = factsOf(podHighlightsData, everyDeck, everyCommander, data, v2.data, t);
    return {
      everyDeck, everyCommander, decks, commanders, players, rankedPlayers, facts: groupFacts(facts),
      race: decks.filter((e) => typeof e.win_rate_pct === 'number').slice(0, 8).map((e) => ({ key: e.deck.id, label: e.deck.name, pct: e.win_rate_pct as number })),
      vsRows: rankedPlayers.filter((p) => typeof p.winsVsExpected === 'number').map((p) => ({ key: p.ranking.player.id, name: p.ranking.player.name, n: p.winsVsExpected as number })),
    };
  }, [data, full.data, v2.data, podHighlightsData, t]);

  // ALL links → dedicated per-entity screens. Forward the active scope so
  // the user lands on the same lens they were viewing in the dashboard;
  // the in-screen picker can still override it.
  const allParams = scopeGroupId ? { group_id: scopeGroupId } : undefined;
  const navigateToAllDecks = () => router.push({ pathname: '/stats/decks', params: allParams });
  const navigateToAllPlayers = () => router.push({ pathname: '/stats/players', params: allParams });
  const navigateToAllCommanders = () => router.push({ pathname: '/stats/commanders', params: allParams });

  const header = (
    <View
      style={[
        styles.header,
        { paddingHorizontal: contentPadding },
        contentMaxWidth
          ? { maxWidth: contentMaxWidth, alignSelf: 'center' as const, width: '100%' as unknown as number }
          : undefined,
      ]}
    >
      <Text style={styles.title} accessibilityRole="header">{t('stats.title')}</Text>
    </View>
  );

  const scopePicker = (
    <StatsScopePicker options={scopeOptions} value={scopeGroupId} onChange={setScopeGroupId} />
  );

  if (loading && !data) {
    return (
      <SafeAreaView style={styles.screen}>
        {header}
        {scopePicker}
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.accent.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (error && !data) {
    return (
      <SafeAreaView style={styles.screen}>
        {header}
        {scopePicker}
        <LoadError onRetry={refresh} />
      </SafeAreaView>
    );
  }

  if (!data || !board) {
    return (
      <SafeAreaView style={styles.screen}>
        {header}
        {scopePicker}
        <View style={styles.center}>
          <EmptyState />
        </View>
      </SafeAreaView>
    );
  }

  const { everyDeck, everyCommander, decks, commanders, players, rankedPlayers, facts, race, vsRows } = board;
  const didYouKnow = t('stats.board.didYouKnow'), swipe = t('stats.board.factSwipe');
  const won = (wins: number, matches: number) => t('stats.board.record', { wins, matches });
  const artOf = (list: { artCrop: string | null }[]) => list.find((c) => c.artCrop)?.artCrop ?? null;
  const podium: PodiumEntry[] = lens === 'decks'
    ? decks.slice(0, 3).map((e) => ({ id: e.deck.id, name: e.deck.name, sub: e.commanders[0]?.name ?? null, art: artOf(e.commanders), pct: e.win_rate_pct, record: won(e.wins, e.total_matches) }))
    : lens === 'commanders'
      ? commanders.slice(0, 3).map((e) => ({ id: e.commander.id, name: e.commander.name, art: e.commander.artCrop ?? null, pct: e.win_rate_pct, record: won(e.wins, e.total_matches) }))
      : rankedPlayers.slice(0, 3).map(({ ranking: r }) => ({ id: r.player.id, name: r.player.name, sub: playerTopCommanderName.get(r.player.id) ?? null, art: artOf(data.top_player_decks?.find((e) => e.playerId === r.player.id)?.commanders ?? []), pct: r.win_rate_pct, record: won(r.wins, r.total_matches) }));
  const open = (id: string) => router.push(lens === 'decks' ? `/decks/${id}` : lens === 'commanders' ? `/commanders/${id}` : `/players/${id}`);
  const total = lens === 'decks' ? everyDeck.length : lens === 'commanders' ? everyCommander.length : players.length;
  const toAll = lens === 'decks' ? navigateToAllDecks : lens === 'commanders' ? navigateToAllCommanders : navigateToAllPlayers;

  const seconds = podHighlightsData?.total_play_time_seconds ?? 0;

  return (
    <SafeAreaView style={styles.screen}>
      {header}
      <ScrollView
        style={styles.mainScroll}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: contentPadding },
          contentMaxWidth ? { maxWidth: contentMaxWidth, alignSelf: 'center' as const, width: '100%' as unknown as number } : undefined,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {scopePicker}

        <Headline items={[
          { value: `${data.total_matches}`, label: t('stats.board.matches', { count: data.total_matches }) },
          ...(seconds > 0 ? [{ value: playTime(seconds), label: t('stats.board.played') }] : []),
          { value: `${players.length}`, label: t('stats.board.players', { count: players.length }) },
          { value: `${everyDeck.length}`, label: t('stats.board.decks', { count: everyDeck.length }) },
        ]} />

        <LensSwitch<Lens>
          value={lens}
          onChange={setLens}
          options={[{ key: 'decks', label: t('stats.board.lensDecks') }, { key: 'players', label: t('stats.board.lensPlayers') }, { key: 'commanders', label: t('stats.board.lensCommanders') }]}
        />

        {podium.length > 0 ? <Podium entries={podium} onPress={open} /> : <Text style={styles.emptySubtitle}>{t('stats.board.noneRanked')}</Text>}

        <FactPager testID="fact-pager-decks" facts={facts.decks} label={didYouKnow} about={t('stats.board.factsDecks')} hint={swipe} />

        {/* The chase: from 4th place down. */}
        {(lens === 'decks' ? decks.length : lens === 'commanders' ? commanders.length : rankedPlayers.length) > 3 ? (
          <View>
            <SectionHead title={t('stats.board.chase')} link={t('stats.board.all', { count: total })} onLink={toAll} />
            {lens === 'decks' ? decks.slice(3, 5).map((e, i) => (
              <ChaseRow key={e.deck.id} rank={i + 4} name={e.deck.name} sub={e.commanders[0]?.name ?? null} art={artOf(e.commanders)} pct={e.win_rate_pct} record={won(e.wins, e.total_matches)} onPress={() => router.push(`/decks/${e.deck.id}`)} />
            )) : lens === 'commanders' ? commanders.slice(3, 5).map((e, i) => (
              <ChaseRow key={e.commander.id} rank={i + 4} name={e.commander.name} art={e.commander.artCrop ?? null} pct={e.win_rate_pct} record={won(e.wins, e.total_matches)} onPress={() => router.push(`/commanders/${e.commander.id}`)} />
            )) : rankedPlayers.slice(3, 6).map(({ ranking: r }) => (
              <ChaseRow key={r.player.id} rank={r.rank || null} avatar name={r.player.name} sub={playerTopCommanderName.get(r.player.id) ?? null} pct={r.win_rate_pct} record={won(r.wins, r.total_matches)} onPress={() => router.push(`/players/${r.player.id}`)} />
            ))}
          </View>
        ) : podium.length > 0 ? <SectionHead title={t('stats.board.chase')} link={t('stats.board.all', { count: total })} onLink={toAll} /> : null}

        <RaceChart title={t('stats.board.race')} note={t('stats.board.raceNote')} rows={race} />

        {/* Players come second on a page about decks: their best five, and who beats the odds. */}
        {lens !== 'players' && rankedPlayers.length > 0 ? (
          <View style={styles.section}>
            <SectionHead title={t('stats.board.lensPlayers')} link={t('stats.board.all', { count: players.length })} onLink={navigateToAllPlayers} />
            <Medallions players={rankedPlayers.slice(0, 5).map(({ ranking: r }) => ({ id: r.player.id, name: r.player.name, pct: r.win_rate_pct, rank: r.rank }))} onPress={(id) => router.push(`/players/${id}`)} />
          </View>
        ) : null}
        <FactPager testID="fact-pager-players" facts={facts.players} label={didYouKnow} about={t('stats.board.factsPlayers')} hint={swipe} />
        <VsExpectedChart title={t('stats.board.vsExpected')} note={t('stats.board.vsNote')} rows={vsRows} />
        <FactPager testID="fact-pager-games" facts={facts.games} label={didYouKnow} about={t('stats.board.factsGames')} hint={swipe} />

        <BoldTiles tiles={[
          { key: 'leaderboards', gold: true, title: t('stats.leaderboards'), sub: t('stats.board.leaderboardsSub'), onPress: () => router.push({ pathname: '/stats/leaderboards', params: allParams }) },
          { key: 'matchup', title: t('stats.board.matchup'), sub: t('stats.headToHead'), onPress: () => router.push('/stats/matchup') },
        ]} />
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => ({
  screen: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
  },
  content: {
    paddingTop: spacing[3],
    paddingBottom: spacing[8],
    gap: spacing[4],
  },
  center: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },

  header: {
    gap: 6,
    paddingTop: spacing[3],
    paddingBottom: spacing[3],
  },
  title: {
    color: t.colors.text.primary,
    fontSize: 24,
    lineHeight: 30,
    fontFamily: t.typography.fontFamily.headline,
    fontWeight: t.typography.weight.bold,
  },

  // Main scroll fills the remaining viewport — without flex:1 the content
  // would size to its own height and force siblings to shrink awkwardly.
  mainScroll: {
    flex: 1,
  },

  section: { gap: spacing[3] },

  empty: {
    alignItems: 'center' as const,
    gap: spacing[3],
    paddingVertical: spacing[12],
  },
  emptyTitle: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontFamily: t.typography.fontFamily.headline,
    fontWeight: t.typography.weight.semibold,
    textAlign: 'center' as const,
  },
  emptySubtitle: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
    textAlign: 'center' as const,
  },

});
