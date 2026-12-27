/**
 * useCommanderStats — loads full commander stats for SCR-014 (Commander Detail FULL).
 *
 * Fetches GET /stats/commanders/:id, which returns commander info,
 * overall stats, decks using it, and players who piloted it.
 *
 * HIST-009 (EPIC-04)
 */
import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { remembered, STATS_MAX_AGE_MS } from '@/services/apiMemory';
import { errorText } from '@/services/errorText';
import type { CommanderStats } from '@/services/stats';

export type UseCommanderStatsReturn = {
  data: CommanderStats | null;
  loading: boolean;
  error: string | null;
};

type ApiResponse = {
  success: true;
  data: CommanderStats;
};

export function useCommanderStats(commanderId: string): UseCommanderStatsReturn {
  const { getToken, userId } = useAuth();
  // Clerk's getToken is a new function on every render: in the deps it would
  // ask again after every answer, for as long as the page is open.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [data, setData] = useState<CommanderStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const path = `/api/stats/commanders/${commanderId}`;
        const res = await remembered(userId, path, { maxAgeMs: STATS_MAX_AGE_MS }, async () => {
          const token = await getTokenRef.current();
          return apiFetch<ApiResponse>(path, 'GET', undefined, token ?? undefined);
        });

        if (cancelled) return;
        setData(res.data);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorText(e, i18n.t, { notFound: i18n.t('commanders.commanderNotFound') }));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [commanderId, userId]);

  return { data, loading, error };
}
