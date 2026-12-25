/**
 * useHome — data for the Home screen.
 *
 *   - /api/auth/session            running matches in every pod of the user
 *   - /api/matches?limit=20        last games of the selected pod (tonight's score, Play again)
 *   - /api/matches/:id (+ /sync)   life totals of the running match on the top card
 *   - /api/stats/account-home      the one-line "your numbers" row
 *   - /api/tables                  open table games, only with Labs "Virtual table" on
 *
 * Loads each time Home gains focus (or the app comes back to it) and when the pod changes. What is on
 * screen stays until the new answer arrives; a pod change drops the other pod's games.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@clerk/clerk-expo';
import { useFocusEffect } from 'expo-router';

import { apiFetch } from '@/services/api';
import { splitRunning, turnNumber, type RunningMatch } from '@/services/homeLogic';
import { isVirtualTableEnabled } from '@/services/labs/aiKeys';
import type { MatchSummary, MatchSyncState, ParticipationDetail } from '@/services/matches';
import type { AccountHomeStats } from '@/services/stats';
import type { OpenTable } from '@/services/tables';

const RECENT_LIMIT = 20;

type Ok<T> = { success: true; data: T };
type SessionData = { active_match?: RunningMatch | null; active_matches?: RunningMatch[] };

/** The running match on the top card, as it stands now. */
export type LiveMatch = {
  matchId: string;
  players: ParticipationDetail[];
  deadIds: string[];
  turn: number | null;
};

type HomeData = {
  context: 'personal' | string;
  /** null = not known yet. */
  running: RunningMatch[] | null;
  recent: MatchSummary[] | null;
  total: number;
  live: LiveMatch | null;
  account: AccountHomeStats | null;
  /** Labs "Virtual table" is on. */
  tableOn: boolean;
  tables: OpenTable[];
  tablesFailed: boolean;
  /** The first answer for this context has come back, good or bad. */
  settled: boolean;
  /** The last refresh missed something; what is shown may be old. */
  failed: boolean;
};

const EMPTY: HomeData = {
  context: 'personal',
  running: null,
  recent: null,
  total: 0,
  live: null,
  account: null,
  tableOn: false,
  tables: [],
  tablesFailed: false,
  settled: false,
  failed: false,
};

export type UseHomeReturn = Omit<HomeData, 'context' | 'settled'> & { loading: boolean; refresh: () => Promise<void> };

/** `ready` is false while the remembered pod is still being read. */
export function useHome(context: 'personal' | string, ready: boolean): UseHomeReturn {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [data, setData] = useState<HomeData>(EMPTY);
  // Only the newest load may write, so a slow answer never lands on another pod.
  const loadId = useRef(0);
  // Names, decks and art of a running match do not change: fetched once, then only /sync.
  const seats = useRef<{ matchId: string; players: ParticipationDetail[] } | null>(null);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    const patch = (part: Partial<HomeData>) => {
      if (loadId.current === id) setData((d) => ({ ...d, ...part }));
    };
    setData((d) => (d.context === context ? d : { ...d, context, recent: null, total: 0, settled: false, failed: false }));

    const get = async <T,>(path: string): Promise<T> => {
      const token = await getTokenRef.current();
      return (await apiFetch<Ok<T>>(path, 'GET', undefined, token ?? undefined)).data;
    };

    // Extras: they never hold back or break the rest.
    get<AccountHomeStats>('/api/stats/account-home').then((account) => patch({ account }), () => {});
    isVirtualTableEnabled().then(async (tableOn) => {
      if (!tableOn) return patch({ tableOn, tables: [], tablesFailed: false });
      patch({ tableOn });
      await get<OpenTable[]>('/api/tables').then(
        (tables) => patch({ tables, tablesFailed: false }),
        () => patch({ tablesFailed: true }),
      );
    });

    const pod = context === 'personal' ? '' : `&group_id=${encodeURIComponent(context)}`;
    const [session, history] = await Promise.allSettled([
      get<SessionData>('/api/auth/session'),
      get<{ matches: MatchSummary[]; total: number }>(`/api/matches?limit=${RECENT_LIMIT}${pod}`),
    ]);
    const failed = session.status === 'rejected' || history.status === 'rejected';
    const running =
      session.status === 'fulfilled'
        ? (session.value.active_matches ?? (session.value.active_match ? [session.value.active_match] : []))
        : null;
    patch({
      settled: true,
      failed,
      ...(running ? { running } : {}),
      ...(history.status === 'fulfilled' ? { recent: history.value.matches, total: history.value.total } : {}),
    });

    const main = running && splitRunning(running, context, Date.now()).main;
    if (!main || loadId.current !== id) return;
    try {
      const known = seats.current?.matchId === main.id ? seats.current.players : null;
      const [players, sync] = await Promise.all([
        known ?? get<{ participations: ParticipationDetail[] }>(`/api/matches/${main.id}`).then((m) => m.participations),
        get<MatchSyncState>(`/api/matches/${main.id}/sync`),
      ]);
      seats.current = { matchId: main.id, players };
      const now = new Map(sync.participations.map((p) => [p.id, p.lifeTotal]));
      patch({
        live: {
          matchId: main.id,
          players: players.map((p) => ({ ...p, lifeTotal: now.get(p.id) ?? p.lifeTotal })),
          deadIds: sync.deadParticipationIds,
          turn: turnNumber(sync.turnCounts),
        },
      });
    } catch {
      patch({ failed: true });
    }
  }, [context]);

  useFocusEffect(
    useCallback(() => {
      if (!ready) return;
      void load();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => sub.remove();
    }, [ready, load]),
  );

  useEffect(() => () => { loadId.current++; }, []);

  const { context: shown, settled, ...rest } = data;
  const current = shown === context;
  return {
    ...rest,
    recent: current ? rest.recent : null,
    loading: !ready || !current || !settled,
    refresh: load,
  };
}
