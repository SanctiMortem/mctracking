/**
 * useGlobalStats — loads global stats dashboard data (SCR-006).
 *
 * Fetches GET /api/stats/global, which returns total_matches, total_players,
 * player_rankings, top_decks, and top_commanders.
 *
 * Pass a `groupId` to scope the stats to a specific pod. When null/undefined
 * the stats are personal (matches created by the user).
 *
 * Pass `{ limit: 'all' }` to lift the default top-5 cap on decks +
 * commanders — used by the per-entity ALL screens.
 *
 * HIST-011 (EPIC-04)
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { remembered, STATS_MAX_AGE_MS } from '@/services/apiMemory';
import { errorText } from '@/services/errorText';
import type { GlobalStats } from '@/services/stats';

export type UseGlobalStatsReturn = {
  data: GlobalStats | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

export type UseGlobalStatsOptions = {
  /** `'all'` removes the top-5 cap on decks + commanders. */
  limit?: 'all';
};

type ApiResponse = {
  success: true;
  data: GlobalStats;
};

export function useGlobalStats(
  groupId?: string | null,
  options: UseGlobalStatsOptions = {},
): UseGlobalStatsReturn {
  const { getToken, userId } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const limitParam = options.limit;

  // Kept with the scope it belongs to: a failed refresh keeps what is on
  // screen, but one pod's numbers never stand in for another's.
  const scopeKey = `${groupId ?? ''}|${limitParam ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; data: GlobalStats } | null>(null);
  const data = loaded?.key === scopeKey ? loaded.data : null;
  const requestRef = useRef(0);

  const load = useCallback(async (fresh: boolean) => {
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (groupId) params.set('group_id', groupId);
      if (limitParam) params.set('limit', limitParam);
      const qs = params.toString();
      const path = qs ? `/api/stats/global?${qs}` : '/api/stats/global';
      const res = await remembered(userId, path, { maxAgeMs: STATS_MAX_AGE_MS, fresh }, async () => {
        const token = await getTokenRef.current();
        return apiFetch<ApiResponse>(path, 'GET', undefined, token ?? undefined);
      });
      if (request === requestRef.current) {
        setLoaded({ key: scopeKey, data: res.data });
        setError(null);
      }
    } catch (e) {
      if (request === requestRef.current) setError(errorText(e, i18n.t));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [groupId, limitParam, scopeKey, userId]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const refresh = useCallback(() => { void load(true); }, [load]);

  // Right after a scope change the request has not started yet: still loading, not empty.
  return { data, loading: loading || (!data && !error), error, refresh };
}
