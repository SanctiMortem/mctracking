/**
 * useCloseMatch — loads participations + manages close-match form state + PATCH API call.
 *
 * State machine: 'win' | 'draw' | 'abandon'
 *  - win:     requires selectedWinnerId; no reason chosen is stored as 'other'
 *  - draw:    no extra fields (BR-MATCH-08)
 *  - abandon: no extra fields (BR-MATCH-06)
 *
 * Starts with the last player standing selected, or, for a finished match, with its saved result.
 *
 * MATCH-006 (EPIC-02)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';

import { deleteLocalForMatch } from '@/services/recording/pipeline';
import { endRecordingForMatch } from '@/services/recording/recorder';

import { apiFetch } from '@/services/api';
import type { Match, MatchEvent, MatchResult } from '@/db/index';
import { effectiveDurationSeconds } from '@/services/matchDuration';
import type { ParticipationDetail } from '@/services/matches';
import { outboxFor } from '@/services/matchOutbox';
import { lastPlayerStanding } from '@/services/playNight';

export type CloseMode = 'win' | 'draw' | 'abandon';

/** What went wrong, for the screen to say in the player's language. */
export type CloseMatchError = 'save' | 'unsent' | 'alreadyClosed' | 'editExpired' | 'forbidden';

export type UseCloseMatchReturn = {
  participations: ParticipationDetail[];
  loadingMatch: boolean;
  /** The players could not be loaded; `reload` tries again. */
  loadFailed: boolean;
  reload: () => void;
  /** The only player alive, when there is exactly one. */
  lastStandingId: string | null;
  /** Length of the game so far; null while unknown. */
  elapsedSeconds: number | null;
  mode: CloseMode;
  setMode: (mode: CloseMode) => void;
  selectedWinnerId: string | null;
  setSelectedWinnerId: (id: string | null) => void;
  selectedWinCondition: string | null;
  setSelectedWinCondition: (cond: string | null) => void;
  isValid: boolean;
  isSubmitting: boolean;
  error: CloseMatchError | null;
  /** Returns true on success, false on error. */
  submit: () => Promise<boolean>;
  /** Edit an existing result (15-min window). Returns true on success. */
  submitEdit: () => Promise<boolean>;
};

/** How long to wait for changes still on this phone: before the match ends, and before reading who is alive. */
const DRAIN_BEFORE_CLOSE_MS = 6000;
const DRAIN_BEFORE_LOAD_MS = 2000;

function errorOf(e: unknown): CloseMatchError {
  switch ((e as { code?: string })?.code) {
    case 'MATCH_ALREADY_CLOSED': return 'alreadyClosed';
    case 'EDIT_WINDOW_EXPIRED': return 'editExpired';
    case 'FORBIDDEN': return 'forbidden';
    default: return 'save';
  }
}

export function useCloseMatch(matchId: string): UseCloseMatchReturn {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [participations, setParticipations] = useState<ParticipationDetail[]>([]);
  const [loadingMatch, setLoadingMatch] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [lastStandingId, setLastStandingId] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number | null>(null);
  const [mode, setModeState] = useState<CloseMode>('win');
  const [selectedWinnerId, setSelectedWinnerId] = useState<string | null>(null);
  const [selectedWinCondition, setSelectedWinCondition] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<CloseMatchError | null>(null);

  // The chosen winner is kept, so coming back from "draw" finds it still selected.
  const setMode = useCallback((next: CloseMode) => {
    setModeState(next);
    setError(null);
  }, []);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  // Fetch the match on mount so the winner tiles are populated.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingMatch(true);
      setLoadFailed(false);
      try {
        // The last death may still be on its way; without it nobody is the last one standing.
        await outboxFor(matchId).drained(DRAIN_BEFORE_LOAD_MS);
        const token = await getTokenRef.current();
        const res = await apiFetch<{
          success: true;
          data: {
            match: Match;
            participations: ParticipationDetail[];
            result: MatchResult | null;
            events: MatchEvent[];
          };
        }>(`/api/matches/${matchId}`, 'GET', undefined, token ?? undefined);
        if (cancelled) return;
        const { match, participations: players, result } = res.data;
        const events = res.data.events ?? [];

        setParticipations(players);
        const last = lastPlayerStanding(players.map((p) => p.id), events);
        setLastStandingId(last);

        const counted = events.filter((e) => !e.isUndone);
        const lastEventAt = counted.length > 0 ? counted[counted.length - 1].createdAt : null;
        setElapsedSeconds(
          effectiveDurationSeconds(match.createdAt, match.endedAt ?? new Date(), lastEventAt),
        );

        if (result) {
          setModeState(result.isDraw ? 'draw' : 'win');
          setSelectedWinnerId(result.winnerParticipationId);
          setSelectedWinCondition(result.isDraw || result.winCondition === 'other' ? null : result.winCondition);
        } else {
          setSelectedWinnerId((chosen) => chosen ?? last);
        }
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setLoadingMatch(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [matchId, attempt]);

  const isValid = useMemo(() => {
    if (mode === 'win') return selectedWinnerId !== null;
    return true; // draw/abandon always valid
  }, [mode, selectedWinnerId]);

  const submit = useCallback(async (): Promise<boolean> => {
    if (!isValid || isSubmitting) return false;
    setIsSubmitting(true);
    setError(null);
    try {
      // A finished match takes no more changes, so the ones still on this phone go first.
      if (!(await outboxFor(matchId).drained(DRAIN_BEFORE_CLOSE_MS))) {
        setError('unsent');
        return false;
      }
      const token = await getTokenRef.current();
      const body =
        mode === 'win'
          ? {
              action: 'win',
              winner_participation_id: selectedWinnerId,
              win_condition: selectedWinCondition ?? 'other',
            }
          : { action: mode };
      await apiFetch(`/api/matches/${matchId}`, 'PATCH', body, token ?? undefined);
      // M2: the match is over, so is its recording (R-I6). Abandoned: its audio is deleted now (R-D2).
      if (mode === 'abandon') {
        await endRecordingForMatch(matchId, 'abandoned');
        await deleteLocalForMatch(matchId, () => getTokenRef.current());
      } else {
        await endRecordingForMatch(matchId, 'completed');
      }
      return true;
    } catch (e) {
      setError(errorOf(e));
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }, [isValid, isSubmitting, mode, selectedWinnerId, selectedWinCondition, matchId]);

  const submitEdit = useCallback(async (): Promise<boolean> => {
    if (!isValid || isSubmitting) return false;
    setIsSubmitting(true);
    setError(null);
    try {
      const token = await getTokenRef.current();
      const body =
        mode === 'win'
          ? {
              action: 'update_result',
              winner_participation_id: selectedWinnerId,
              win_condition: selectedWinCondition ?? 'other',
            }
          : { action: 'update_result_draw' };
      await apiFetch(`/api/matches/${matchId}`, 'PATCH', body, token ?? undefined);
      return true;
    } catch (e) {
      setError(errorOf(e));
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }, [isValid, isSubmitting, mode, selectedWinnerId, selectedWinCondition, matchId]);

  return {
    participations,
    loadingMatch,
    loadFailed,
    reload,
    lastStandingId,
    elapsedSeconds,
    mode,
    setMode,
    selectedWinnerId,
    setSelectedWinnerId,
    selectedWinCondition,
    setSelectedWinCondition,
    isValid,
    isSubmitting,
    error,
    submit,
    submitEdit,
  };
}
