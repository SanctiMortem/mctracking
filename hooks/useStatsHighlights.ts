/**
 * useStatsHighlights — fetches the Stats-screen carousel data.
 *
 *  - `scopeGroupId = null` → personal scope (matches.createdBy = userId)
 *  - `scopeGroupId = "<uuid>"` → pod-scoped
 *
 * Returns null fields for any highlight that doesn't have enough data yet
 * (e.g. top winner needs ≥3 matches per player) — the carousel just skips
 * those slides.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { remembered, STATS_MAX_AGE_MS } from '@/services/apiMemory';
import { errorText } from '@/services/errorText';
import type { PodHighlights } from '@/services/stats';

export type StatsHighlights = PodHighlights;

type ApiResponse = {
  success: true;
  data: PodHighlights;
};

export function useStatsHighlights(scopeGroupId: string | null) {
  const { getToken, userId } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [data, setData] = useState<PodHighlights | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (fresh: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const qs = scopeGroupId ? `?group_id=${encodeURIComponent(scopeGroupId)}` : '';
      const path = `/api/stats/pod-highlights${qs}`;
      const res = await remembered(userId, path, { maxAgeMs: STATS_MAX_AGE_MS, fresh }, async () => {
        const token = await getTokenRef.current();
        return apiFetch<ApiResponse>(path, 'GET', undefined, token ?? undefined);
      });
      setData(res.data);
    } catch (e) {
      setError(errorText(e, i18n.t));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [scopeGroupId, userId]);

  useEffect(() => { void load(false); }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  return { data, loading, error, refresh };
}
