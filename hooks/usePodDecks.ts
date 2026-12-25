/**
 * usePodDecks — fetch all decks from all pod members for a group.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/clerk-expo';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { errorText } from '@/services/errorText';
import type { PodDeck } from '@/services/pods';

export function usePodDecks(groupId: string | null) {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [podDecks, setPodDecks] = useState<PodDeck[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!groupId) { setPodDecks([]); return; }
    setLoading(true);
    setError(null);
    try {
      const token = await getTokenRef.current();
      const res = await apiFetch<{ success: boolean; data: PodDeck[] }>(
        `/api/groups/${groupId}/decks`,
        'GET',
        undefined,
        token ?? undefined,
      );
      setPodDecks(res.data);
    } catch (e) {
      setError(errorText(e, i18n.t));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { refresh(); }, [refresh]);

  return { podDecks, loading, error, refresh };
}
