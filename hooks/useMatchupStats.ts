/**
 * useMatchupStats — loads head-to-head stats for SCR-015 (Matchup Stats).
 *
 * Auto-fetches when both entityAId and entityBId are non-null.
 * Passes `scope` to GET /api/stats/matchup (BR-STATS-06).
 *
 * HIST-011 (EPIC-04)
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { errorText } from '@/services/errorText';
import type { MatchupResult } from '@/services/stats';

export type UseMatchupStatsReturn = {
  data: MatchupResult | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

type ApiResponse = {
  success: true;
  data: MatchupResult;
};

export function useMatchupStats(
  entityType: 'player' | 'deck' | 'commander',
  entityAId: string | null,
  entityBId: string | null,
  scope: 'all' | '1v1',
  scopeGroupId?: string | null,
): UseMatchupStatsReturn {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [data, setData] = useState<MatchupResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    // Only fetch when both IDs are set and distinct
    if (!entityAId || !entityBId || entityAId === entityBId) {
      setData(null);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    async function load() {
      try {
        // Hold via ref — Clerk's getToken identity is unstable and would
        // otherwise rerun this effect on every render, causing the result
        // card to flash through its loading state.
        const token = await getTokenRef.current();
        const params = new URLSearchParams({
          entity_type: entityType,
          entity_a_id: entityAId!,
          entity_b_id: entityBId!,
          scope,
        });
        if (scopeGroupId) params.set('scope_group_id', scopeGroupId);
        const res = await apiFetch<ApiResponse>(
          `/api/stats/matchup?${params.toString()}`,
          'GET',
          undefined,
          token ?? undefined,
        );
        if (!cancelled) {
          setData(res.data);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) {
          // The earlier result was for another pair or scope.
          setData(null);
          setError(errorText(e, i18n.t));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [entityType, entityAId, entityBId, scope, scopeGroupId, attempt]);

  return { data, loading, error, refresh };
}
