/**
 * usePodOverview — standings and last games of one pod, for the pod page.
 *
 * Standings come from /api/stats/v2/rankings (the ranking rules of docs/STATS_REDESIGN_SPEC.md, all
 * time). Reloads quietly when the page regains focus; each half fails on its own.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';

import { apiFetch } from '@/services/api';
import type { MatchSummary } from '@/services/matches';
import type { RankingListV2, RankingsV2 } from '@/services/stats2/contract';

const GAMES_SHOWN = 3;

type Part<T> = { data: T | null; failed: boolean };
type Games = { matches: MatchSummary[]; total: number };

export function usePodOverview(groupId: string | null) {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [standings, setStandings] = useState<Part<RankingListV2>>({ data: null, failed: false });
  const [games, setGames] = useState<Part<Games>>({ data: null, failed: false });
  const loadId = useRef(0);

  const refresh = useCallback(async () => {
    if (!groupId) return;
    const id = ++loadId.current;
    const gid = encodeURIComponent(groupId);
    const run = async <T, R>(path: string, pick: (d: T) => R, set: (u: (p: Part<R>) => Part<R>) => void) => {
      try {
        const token = await getTokenRef.current();
        const res = await apiFetch<{ data: T }>(path, 'GET', undefined, token ?? undefined);
        if (loadId.current === id) set(() => ({ data: pick(res.data), failed: false }));
      } catch {
        if (loadId.current === id) set((p) => ({ ...p, failed: true }));
      }
    };
    await Promise.all([
      run<RankingsV2, RankingListV2>(`/api/stats/v2/rankings?group_id=${gid}`, (d) => d.players, setStandings),
      run<Games, Games>(`/api/matches?limit=${GAMES_SHOWN}&group_id=${gid}`, (d) => d, setGames),
    ]);
  }, [groupId]);

  useEffect(() => () => { loadId.current++; }, []);

  return { standings, games, refresh };
}
