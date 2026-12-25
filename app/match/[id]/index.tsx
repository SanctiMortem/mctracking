/**
 * SCR-011: the story of a match. Who won, how the life totals went, and three tabs:
 * Players (result, numbers, delete), Recap (roast, AI recap, fixes) and Full log.
 *
 * HIST-003 (EPIC-04)
 */
import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';

import { useAuth } from '@clerk/clerk-expo';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { NarrationCause, NarrationRecap, causeLabel, useNarration } from '@/components/labs/MatchNarration';
import { FixSheet, type FixTarget } from '@/components/labs/FixSheet';
import { WhatHappened } from '@/components/labs/WhatHappened';
import { RecapPipelineCard } from '@/components/recording/RecapPipelineCard';
import { EventLogItem } from '@/components/tracker/EventLogItem';
import { ParticipantResultRow } from '@/components/match/ParticipantResultRow';
import { LifeChart } from '@/components/match/story/LifeChart';
import { RoastCard } from '@/components/match/story/RoastCard';
import { lifeText, logLine } from '@/components/match/story/words';
import { useAccountPlayer } from '@/contexts/AccountPlayerContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useGroups } from '@/hooks/useGroups';
import { useMatchDetail } from '@/hooks/useMatchDetail';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import { dayLabel, headlineOf, headlineText, mayDeleteMatch } from '@/services/matchHistory';
import type { ParticipationDetail } from '@/services/matches';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

type Tab = 'players' | 'recap' | 'log';
const TABS: readonly Tab[] = ['players', 'recap', 'log'];

/** Commander damage taken, most first, by the commander that dealt it. */
function damageTaken(p: ParticipationDetail, seats: ParticipationDetail[]): { name: string; amount: number }[] {
  const names = new Map(seats.flatMap((s) => [s.commander, s.commander2]).flatMap((c) => (c ? [[c.id, c.name] as const] : [])));
  return Object.entries((p.commanderDamage as Record<string, number> | null) ?? {})
    .flatMap(([id, amount]) => (amount > 0 ? [{ name: names.get(id) ?? '?', amount }] : []))
    .sort((a, b) => b.amount - a.amount);
}

export default function MatchDetailScreen() {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { getToken, userId } = useAuth();
  const { accountPlayer } = useAccountPlayer();
  const { groups } = useGroups();
  const { data, loading, error, reload } = useMatchDetail(id);
  // LABS: AI recap + per-event causes. Empty unless Labs is on and the match has one.
  const { narration, causes, review, reload: reloadNarration } = useNarration(id);
  // LABS: fixing who caused a log entry opens the same sheet as "What happened".
  const [causeFix, setCauseFix] = useState<FixTarget | null>(null);
  const [tab, setTab] = useState<Tab>('players');
  const [deleting, setDeleting] = useState(false);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.colors.accent.primary} size="large" />
      </View>
    );
  }

  if (error || !data) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{t(error === 'not_found' ? 'match.matchNotFound' : 'story.loadFailed')}</Text>
        {error !== 'not_found' && (
          <Pressable style={styles.outlineBtn} onPress={reload} accessibilityRole="button">
            <Text style={styles.outlineBtnText}>{t('common.retry')}</Text>
          </Pressable>
        )}
        <Pressable style={styles.textBtn} onPress={goBack} accessibilityRole="button">
          <Text style={styles.linkText}>{t('common.back')}</Text>
        </Pressable>
      </View>
    );
  }

  const { match, participations, result, formattedEvents, log, story, outcome, winner, duration, turnCounts, turnTimes } = data;
  // LABS: the log entries that have a visible cause, as the roast is told them.
  const roastLog = formattedEvents.flatMap((e) => {
    const cause = causes.get(e.id);
    return cause && !e.isUndone ? [{ description: e.description, cause: causeLabel(cause), event_id: e.id }] : [];
  });
  // LABS: what the roast knows about each seat (deck, result, turn times).
  const roastSeats = participations.map((p) => ({
    player: p.player.name,
    deck: p.deck.name,
    commander: [p.commander.name, p.commander2?.name].filter(Boolean).join(' + '),
    result: winner?.id === p.id ? 'winner' : null,
    turns: turnTimes[p.id]?.turns,
    longestTurnSeconds: turnTimes[p.id]?.longestSeconds,
    totalTurnSeconds: turnTimes[p.id]?.totalSeconds,
  }));
  const seatNames = participations.map((p) => p.player.name);
  const canFixCauses = !!narration?.can_review && !!narration.corrections_available && !review.busy;
  const recapWaitsForMe = !!narration?.can_review && narration.status === 'draft' && !narration.i_approved;

  // 15-min edit window — mirrors backend EDIT_WINDOW_MS in services/matches.ts.
  const canEditResult =
    match.status === 'completed' &&
    outcome !== 'abandoned' &&
    !!match.endedAt &&
    Date.now() - new Date(match.endedAt).getTime() < 15 * 60 * 1000;
  const canDelete = mayDeleteMatch(match, userId, groups.map((g) => g.group.id));

  const inProgress = match.status === 'in_progress';
  const title = inProgress
    ? t('match.statusInProgress')
    : headlineText(headlineOf({ match, result, participations }, accountPlayer?.id), t);
  const day = dayLabel(match.createdAt, t, i18n.language);
  const facts = [
    day,
    duration === '–' ? null : duration,
    result && !result.isDraw ? t(`nights.reason.${result.winCondition}`) : null,
    groups.find((g) => g.group.id === match.groupId)?.group.name,
  ].filter(Boolean);

  const resultWord = (p: ParticipationDetail) =>
    winner?.id === p.id || p.result === 'win' ? t('story.result.win')
    : p.result === 'draw' ? t('story.result.draw')
    : p.result === 'lose' ? t('story.result.lose')
    : '–';

  const confirmDelete = () =>
    Alert.alert(t('nights.deleteTitle'), t('nights.deleteBody', { match: `${title}, ${day}`, players: seatNames.join(', ') }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          try {
            const token = await getToken();
            await apiFetch(`/api/matches/${id}`, 'DELETE', undefined, token ?? undefined);
            // Past every screen of this match, back to the tabs.
            if (router.canDismiss()) router.dismissAll();
            else router.replace('/(tabs)');
          } catch {
            setDeleting(false);
            Alert.alert(t('nights.deleteFailed'));
          }
        },
      },
    ]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={goBack} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={theme.colors.text.primary} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.backBtn} />
      </View>

      <FlatList
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        data={tab === 'log' ? log : []}
        keyExtractor={(e) => e.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing[6] }]}
        ListHeaderComponent={
          <View style={styles.sections}>
            <Text style={styles.facts}>{facts.join(' · ')}</Text>

            {inProgress && (
              <Pressable style={styles.inProgressBanner} onPress={() => router.push(`/match/${id}/tracker`)} accessibilityRole="button">
                <Text style={styles.inProgressText}>{t('match.inProgressBanner')}</Text>
                <Text style={styles.inProgressText}>{t('match.goToTracker')}</Text>
              </Pressable>
            )}

            {story.status === 'ok' ? (
              <LifeChart story={story} winnerId={winner?.id ?? null} />
            ) : (
              <Text style={styles.noChart}>{t(`story.noChart.${story.reason}`)}</Text>
            )}

            {canEditResult && (
              <Pressable style={styles.outlineBtn} onPress={() => router.push(`/match/${id}/close?edit=true` as never)} accessibilityRole="button">
                <Text style={styles.outlineBtnText}>{t('match.editResult')}</Text>
              </Pressable>
            )}

            <View style={styles.tabs} accessibilityRole="tablist">
              {TABS.map((key) => {
                const dot = key === 'recap' && recapWaitsForMe;
                return (
                  <Pressable
                    key={key}
                    style={[styles.tab, tab === key && styles.tabOn]}
                    onPress={() => setTab(key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: tab === key }}
                    accessibilityLabel={dot ? t('story.recapWaiting') : t(`story.tabs.${key}`)}
                  >
                    <Text style={[styles.tabText, tab === key && styles.tabTextOn]} numberOfLines={1}>
                      {t(`story.tabs.${key}`)}
                    </Text>
                    {dot && <View style={styles.tabDot} />}
                  </Pressable>
                );
              })}
            </View>

            {tab === 'players' && (
              <View style={styles.participantList}>
                {participations.map((p) => (
                  <ParticipantResultRow
                    key={p.id}
                    participation={p}
                    isWinner={winner?.id === p.id}
                    turnCount={turnCounts[p.id] ?? 0}
                    turnTimeStats={turnTimes[p.id]}
                    final={{
                      result: resultWord(p),
                      life: lifeText(p.lifeTotal),
                      poison: p.poisonCounters,
                      commanderDamage: damageTaken(p, participations),
                    }}
                  />
                ))}
                {canDelete && (
                  <Pressable
                    style={[styles.deleteBtn, deleting && styles.deleteBtnBusy]}
                    onPress={confirmDelete}
                    disabled={deleting}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: deleting }}
                  >
                    <Feather name="trash-2" size={16} color={theme.colors.status.error} />
                    <Text style={styles.deleteText}>{t('nights.deleteMatch')}</Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* Stays mounted behind the other tabs: the recording phone carries on with its recap as soon as the match is opened. */}
            <View style={[styles.sections, tab !== 'recap' && styles.hidden]}>
              <RoastCard narration={narration} review={review} log={roastLog} seats={roastSeats} />
              {/* M2: the recording phone turns its audio into a draft here (resumable). */}
              <RecapPipelineCard matchId={id} matchStatus={match.status} onDraftReady={reloadNarration} />
              <NarrationRecap narration={narration} review={review} log={roastLog} seats={roastSeats} players={seatNames} showRoast={false} />
              <WhatHappened
                narration={narration}
                review={review}
                players={seatNames}
                log={roastLog}
                onRoast={() => review.roast('short', roastLog, roastSeats)}
              />
              {!narration && <Text style={styles.empty}>{t('story.noRecap')}</Text>}
            </View>
            <FixSheet target={causeFix} onTarget={setCauseFix} narration={narration} players={seatNames} review={review} log={roastLog} />
          </View>
        }
        renderItem={({ item }) => {
          const description = logLine(item, t);
          return (
            <View style={styles.eventItem}>
              <EventLogItem event={{ id: item.id, description, isUndone: item.isUndone, createdAt: item.createdAt }} />
              <NarrationCause
                cause={causes.get(item.id)}
                onFlag={narration?.can_review && !review.busy ? () => review.flag('event', item.id) : undefined}
                onFix={
                  canFixCauses
                    ? () => setCauseFix({ type: 'cause', eventId: item.id, description, cause: causes.get(item.id) })
                    : undefined
                }
              />
            </View>
          );
        }}
        ListEmptyComponent={tab === 'log' ? <Text style={styles.empty}>{t('match.noEvents')}</Text> : null}
      />
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  root: { flex: 1, backgroundColor: t.colors.background.primary },
  center: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing[3],
    padding: spacing[6],
  },
  errorText: { color: t.colors.text.secondary, fontSize: t.typography.size['body-lg'], textAlign: 'center' as const },
  textBtn: { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: spacing[4] },
  linkText: { color: t.colors.text.link, fontSize: t.typography.size['body-lg'] },

  header: { flexDirection: 'row' as const, alignItems: 'center' as const, paddingHorizontal: spacing[2] },
  backBtn: { width: 44, height: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
  headerTitle: {
    flex: 1,
    textAlign: 'center' as const,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.bold,
  },

  content: { paddingHorizontal: spacing[4], paddingTop: spacing[1] },
  sections: { gap: spacing[4] },
  hidden: { display: 'none' as const },
  facts: { color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'] },
  noChart: {
    color: t.colors.onSurfaceVariant,
    fontSize: t.typography.size['body-sm'],
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    overflow: 'hidden' as const,
    padding: spacing[4],
  },

  inProgressBanner: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    columnGap: spacing[3],
    minHeight: 48,
    backgroundColor: t.colors.accent.primary + '22',
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '44',
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[4],
  },
  inProgressText: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },

  outlineBtn: {
    minHeight: 44,
    alignSelf: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[4],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '88',
    backgroundColor: t.colors.accent.primary + '11',
  },
  outlineBtnText: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },

  tabs: {
    flexDirection: 'row' as const,
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.md,
    padding: 3,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    borderRadius: t.radius.sm,
  },
  tabOn: { backgroundColor: t.colors.background.elevated },
  tabText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.medium,
  },
  tabTextOn: { color: t.colors.text.primary },
  tabDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: t.colors.accent.primary },

  participantList: { gap: spacing[2] },
  deleteBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing[2],
    minHeight: 48,
    marginTop: spacing[4],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.status.error + '66',
  },
  deleteBtnBusy: { opacity: 0.5 },
  deleteText: {
    color: t.colors.status.error,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },

  eventItem: { paddingHorizontal: spacing[1] },
  empty: {
    paddingVertical: spacing[6],
    textAlign: 'center' as const,
    color: t.colors.onSurfaceVariant,
    fontSize: t.typography.size['body-sm'],
  },
});
