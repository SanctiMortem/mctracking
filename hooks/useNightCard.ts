/**
 * useNightCard: the play session around one match, for app/match/night.tsx.
 *
 * Reads the match, then the pod's games around it, then the events of that
 * night's own games (for the time played and the biggest hit). If an event log
 * can't be read those two numbers are left out; the score still shows.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';

import { useGroupContext } from '@/contexts/GroupContext';
import type { Match, MatchEvent } from '@/db/index';
import { apiFetch } from '@/services/api';
import type { MatchSummary, ParticipationDetail } from '@/services/matches';
import { type NightFacts, type NightGame, nightFacts } from '@/services/nightCard';
import { groupIntoNights } from '@/services/playNight';

/** How far around the match to look for the rest of its night. */
const AROUND_MS = 36 * 60 * 60 * 1000;

type Detail = { match: Match; participations: ParticipationDetail[]; events: MatchEvent[] };

type Night = { games: NightGame[]; startedAt: string; groupId: string | null };

export type UseNightCardReturn = {
  /** null while loading, on an error, and when the night has no finished game. */
  facts: NightFacts | null;
  loading: boolean;
  failed: boolean;
  reload: () => void;
};

async function loadNight(matchId: string, token: string | undefined): Promise<Night> {
  const detail = async (id: string) =>
    (await apiFetch<{ data: Detail }>(`/api/matches/${id}`, 'GET', undefined, token)).data;

  const anchor = await detail(matchId);
  const { match } = anchor;
  const params = new URLSearchParams({
    limit: '100',
    date_from: new Date(new Date(match.createdAt).getTime() - AROUND_MS).toISOString(),
    date_to: new Date(new Date(match.endedAt ?? match.createdAt).getTime() + AROUND_MS).toISOString(),
  });
  if (match.groupId) params.set('group_id', match.groupId);
  const list = await apiFetch<{ data: { matches: MatchSummary[] } }>(
    `/api/matches?${params.toString()}`, 'GET', undefined, token,
  );

  const around = list.data.matches
    .filter((s) => s.match.id !== matchId)
    .map((s) => ({ ...s.match, participations: s.participations }));
  const nights = groupIntoNights([...around, { ...match, participations: anchor.participations }]);
  const night = nights.find((n) => n.matches.some((m) => m.id === matchId))!;

  const games = await Promise.all(
    night.matches
      .filter((m) => m.status === 'completed')
      .map(async (m): Promise<NightGame> => ({
        ...m,
        events: m.id === matchId ? anchor.events : await detail(m.id).then((d) => d.events, () => null),
      })),
  );
  return { games, startedAt: night.startedAt, groupId: night.groupId };
}

export function useNightCard(matchId: string | undefined): UseNightCardReturn {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const { userGroups } = useGroupContext();

  const [night, setNight] = useState<Night | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setFailed(false);
      setNight(null);
      try {
        if (!matchId) throw new Error('no match');
        const token = await getTokenRef.current();
        const loaded = await loadNight(matchId, token ?? undefined);
        if (!cancelled) setNight(loaded);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [matchId, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const podName = userGroups.find((g) => g.group.id === night?.groupId)?.group.name ?? null;
  const facts = night && night.games.length > 0 ? nightFacts(night.games, night.startedAt, podName) : null;
  return { facts, loading, failed, reload };
}
