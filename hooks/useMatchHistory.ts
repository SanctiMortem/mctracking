/**
 * useMatchHistory — paginated match history with filters and infinite scroll.
 *
 * - Connects to GET /matches (HIST-001)
 * - Offset pagination (ADR-008): appends on loadMore, resets on filter change
 * - Pull-to-refresh resets offset and re-fetches
 *
 * HIST-002 (EPIC-04)
 */
import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';

import { apiFetch } from '@/services/api';
import { localDayBound } from '@/services/matchHistory';
import type { MatchSummary } from '@/services/matches';

const PAGE_SIZE = 20;
/** The most the server gives in one page. */
const MAX_PAGE = 100;

export type HistoryFilters = {
  player_id?: string;
  deck_id?: string;
  commander_id?: string;
  result?: 'win' | 'lose' | 'draw' | 'abandoned';
  win_condition?: string;
  date_from?: string;
  date_to?: string;
};

type HistoryPage = {
  matches: MatchSummary[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
};

type ApiResponse = { success: true; data: HistoryPage };

export type UseMatchHistoryReturn = {
  matches: MatchSummary[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  /** What could not be loaded: the list itself, or only the next page. */
  error: 'list' | 'more' | null;
  filters: HistoryFilters;
  setFilters: Dispatch<SetStateAction<HistoryFilters>>;
  /** Pull to refresh. */
  refresh: () => void;
  /** Reload what is on screen without showing it (a match was finished or deleted elsewhere). */
  reloadQuietly: () => void;
  loadMore: () => void;
};

/** The filters as the server reads them. A date typed halfway is left out; a day means this phone's day. */
export function historyQuery(filters: HistoryFilters, groupId?: string | null): string {
  const params = new URLSearchParams();
  const from = localDayBound(filters.date_from, 'start');
  const to = localDayBound(filters.date_to, 'end');
  if (groupId)              params.set('group_id', groupId);
  if (filters.player_id)    params.set('player_id', filters.player_id);
  if (filters.deck_id)      params.set('deck_id', filters.deck_id);
  if (filters.commander_id) params.set('commander_id', filters.commander_id);
  if (filters.result)       params.set('result', filters.result);
  if (filters.win_condition) params.set('win_condition', filters.win_condition);
  if (from)                 params.set('date_from', from);
  if (to)                   params.set('date_to', to);
  return params.toString();
}

export function useMatchHistory(groupId?: string | null): UseMatchHistoryReturn {
  const { getToken } = useAuth();
  // Clerk's getToken identity is unstable: hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<UseMatchHistoryReturn['error']>(null);
  const [filters, setFilters] = useState<HistoryFilters>({});

  const query = historyQuery(filters, groupId);
  // How many rows of the server's list are loaded.
  const offsetRef = useRef(0);
  const loadedRef = useRef(false);
  // Only the newest request may write: an older answer belongs to other filters.
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const fetchPage = useCallback(
    async (offset: number, limit: number, quiet = false) => {
      const request = ++requestRef.current;
      try {
        const token = await getTokenRef.current();
        const res = await apiFetch<ApiResponse>(
          `/api/matches?limit=${limit}&offset=${offset}${query ? `&${query}` : ''}`,
          'GET',
          undefined,
          token ?? undefined,
        );
        if (request !== requestRef.current) return;
        const page = res.data;
        setMatches((prev) => {
          if (offset === 0) return page.matches;
          // A match finished meanwhile moves the pages by one: never show one twice.
          const seen = new Set(prev.map((m) => m.match.id));
          return [...prev, ...page.matches.filter((m) => !seen.has(m.match.id))];
        });
        setTotal(page.total);
        setHasMore(page.has_more);
        offsetRef.current = offset + page.matches.length;
        loadedRef.current = true;
        setError(null);
      } catch {
        if (request === requestRef.current && !quiet) setError(offset === 0 ? 'list' : 'more');
      } finally {
        if (request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
          loadingMoreRef.current = false;
        }
      }
    },
    [query],
  );

  // First load, and again when the filters or the pod change.
  useEffect(() => {
    offsetRef.current = 0;
    loadedRef.current = false;
    setLoading(true);
    setMatches([]);
    setHasMore(false);
    void fetchPage(0, PAGE_SIZE);
  }, [fetchPage]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    void fetchPage(0, PAGE_SIZE);
  }, [fetchPage]);

  const reloadQuietly = useCallback(() => {
    // Nothing on screen yet: the first load is on its way, or failed and offers its own retry.
    if (!loadedRef.current || loadingMoreRef.current) return;
    void fetchPage(0, Math.min(MAX_PAGE, Math.max(PAGE_SIZE, offsetRef.current)), true);
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    if (!hasMore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    void fetchPage(offsetRef.current, PAGE_SIZE);
  }, [hasMore, fetchPage]);

  return { matches, total, hasMore, loading, refreshing, loadingMore, error, filters, setFilters, refresh, reloadQuietly, loadMore };
}
