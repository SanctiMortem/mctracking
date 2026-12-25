/**
 * /match/setup?again=<matchId>: loads the match to repeat and switches to its
 * pod, so the form that opens next loads the right players and decks.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/clerk-expo';

import { useGroupContext } from '@/contexts/GroupContext';
import type { GroupWithRole } from '@/hooks/useGroups';
import { apiFetch } from '@/services/api';
import { contextForMatch, type SetupMatch } from '@/services/quickSetup';

export type AgainState = 'none' | 'loading' | 'error' | 'ready';

export function useAgainMatch(matchId: string | undefined) {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const { setActiveContext, userGroups, setUserGroups } = useGroupContext();
  const groupsRef = useRef(userGroups);
  groupsRef.current = userGroups;
  const setContextRef = useRef(setActiveContext);
  setContextRef.current = setActiveContext;

  const [state, setState] = useState<AgainState>(matchId ? 'loading' : 'none');
  const [match, setMatch] = useState<SetupMatch | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;
    setState('loading');
    (async () => {
      try {
        const token = (await getTokenRef.current()) ?? undefined;
        const res = await apiFetch<{ data: SetupMatch }>(`/api/matches/${matchId}`, 'GET', undefined, token);
        const groupId = res.data.match.groupId;
        let mine = groupsRef.current;
        // Opened by a link before Home loaded your pods: ask, rather than guess.
        if (groupId && !mine.some((g) => g.group.id === groupId)) {
          mine = (await apiFetch<{ data: GroupWithRole[] }>('/api/groups', 'GET', undefined, token)).data;
          if (!cancelled) setUserGroups(mine);
        }
        if (cancelled) return;
        setContextRef.current(contextForMatch(groupId, mine.map((g) => g.group.id)));
        setMatch(res.data);
        setState('ready');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [matchId, attempt, setUserGroups]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  /** Give up on the old match and open an empty form. */
  const skip = useCallback(() => setState('none'), []);

  return { state, match, retry, skip };
}
