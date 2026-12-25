/**
 * LABS — a pod's table games on the pod screen (virtual table, docs/VIRTUAL_TABLE_PLAN.md).
 *
 * Only with Labs "Virtual table" on: otherwise it renders nothing and asks the server for nothing,
 * so the pod screen is exactly as before. Lists the pod's table games (in progress and finished)
 * from `GET /api/tables?group_id=…` (pod members only, checked on the server); in progress ones you
 * have a seat at open the live table, finished ones open the match. "Start a table game" opens
 * the table games screen with this pod chosen (the table is created with `group_id`).
 *
 * Table games stay a test: still out of stats and of the match history.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import { isVirtualTableEnabled } from '@/services/labs/aiKeys';
import type { PodTable } from '@/services/tables';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function PodTableGames({ groupId }: { groupId: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    isVirtualTableEnabled().then((v) => !cancelled && setOn(v));
    return () => {
      cancelled = true;
    };
  }, []);
  return on ? <PodTableGamesList groupId={groupId} /> : null;
}

function PodTableGamesList({ groupId }: { groupId: string }) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { getToken } = useAuth();
  // Clerk's getToken identity is unstable — hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [tables, setTables] = useState<PodTable[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const token = await getTokenRef.current();
      const res = await apiFetch<{ data: PodTable[] }>(`/api/tables?group_id=${encodeURIComponent(groupId)}`, 'GET', undefined, token ?? undefined);
      setTables(res.data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [groupId]);
  useEffect(() => {
    load();
  }, [load]);

  const open = (tbl: PodTable) => {
    if (tbl.status === 'in_progress') {
      router.push({ pathname: '/table/live/[matchId]', params: tbl.url ? { matchId: tbl.matchId, url: tbl.url } : { matchId: tbl.matchId } } as never);
    } else {
      router.push(`/match/${tbl.matchId}` as never);
    }
  };

  const live = tables?.filter((x) => x.status === 'in_progress') ?? [];
  const done = tables?.filter((x) => x.status === 'completed') ?? [];

  const row = (tbl: PodTable) => {
    // An in-progress table only opens for its seated players (the server refuses the others).
    const canOpen = tbl.status === 'completed' || tbl.mine;
    return (
      <Pressable
        key={tbl.matchId}
        onPress={canOpen ? () => open(tbl) : undefined}
        disabled={!canOpen}
        style={({ pressed }) => [styles.row, pressed && canOpen && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canOpen }}
      >
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={1}>{tbl.seats.map((s) => s.name).join(' · ')}</Text>
          {turnLine(tbl)}
          <Text style={styles.rowSub} numberOfLines={1}>
            {tbl.seats.map((s) => s.deckName).join(' · ')} · {new Date(tbl.endedAt ?? tbl.createdAt).toLocaleDateString(i18n.language)}
          </Text>
        </View>
        {canOpen ? (
          <Text style={styles.action}>{tbl.status === 'in_progress' ? t('groups.tableGamesResume') : t('groups.tableGamesView')}</Text>
        ) : null}
      </Pressable>
    );
  };

  // In progress: whose turn it is, from the table's log (null on older servers / before turn 1).
  const turnLine = (tbl: PodTable) => {
    if (tbl.status !== 'in_progress' || !tbl.turn) return null;
    const active = tbl.seats.find((s) => s.seat === tbl.turn!.seat);
    if (!active) return null;
    const who = active.isMe ? t('groups.tableGamesYourTurn') : t('groups.tableGamesTheirTurn', { name: active.name });
    const parts = [who, t('groups.tableGamesTurnNumber', { number: tbl.turn.number }), tbl.turn.step].filter(Boolean);
    return (
      <Text style={[styles.rowTurn, active.isMe && styles.rowTurnMine]} numberOfLines={1}>
        {parts.join(' · ')}
      </Text>
    );
  };

  return (
    <View testID="pod-table-games">
      <Text style={styles.sectionHeader}>{t('groups.tableGames')}</Text>
      {tables === null && !failed ? <ActivityIndicator color={theme.colors.accent.primary} style={styles.loading} /> : null}
      {failed ? <Text style={styles.muted}>{t('groups.tableGamesError')}</Text> : null}
      {tables?.length === 0 ? <Text style={styles.muted}>{t('groups.tableGamesNone')}</Text> : null}
      {live.length ? <Text style={styles.subHeader}>{t('groups.tableGamesInProgress')}</Text> : null}
      {live.map(row)}
      {done.length ? <Text style={styles.subHeader}>{t('groups.tableGamesFinished')}</Text> : null}
      {done.map(row)}
      <Pressable
        onPress={() => router.push({ pathname: '/table/games', params: { group_id: groupId } } as never)}
        style={({ pressed }) => [styles.start, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
      >
        <Text style={styles.startText}>{t('groups.tableGamesStart')}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  sectionHeader: {
    color: t.colors.text.muted,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
    paddingHorizontal: spacing[4],
    paddingTop: spacing[6],
    paddingBottom: spacing[2],
  },
  subHeader: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size.caption,
    fontWeight: t.typography.weight.semibold,
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    paddingBottom: spacing[1],
  },
  loading: { paddingVertical: spacing[3] },
  muted: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'], paddingHorizontal: spacing[4], paddingVertical: spacing[2] },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: t.colors.text.primary, fontSize: t.typography.size['body-lg'], fontWeight: t.typography.weight.medium },
  rowSub: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'] },
  rowTurn: { color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  rowTurnMine: { color: t.colors.accent.primary },
  action: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  start: {
    marginHorizontal: spacing[4],
    marginTop: spacing[2],
    paddingVertical: spacing[3],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.accent.primary,
    alignItems: 'center' as const,
  },
  startText: { color: t.colors.accent.primary, fontSize: t.typography.size['body-lg'], fontWeight: t.typography.weight.semibold },
});
