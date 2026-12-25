/**
 * usePodMembers — fetch pod members (account players) for a group.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/clerk-expo';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { errorText } from '@/services/errorText';
import type { GroupMember, Player } from '@/db/index';

export type PodMemberData = {
  member: GroupMember;
  player: Player;
};

export function usePodMembers(groupId: string | null) {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [members, setMembers] = useState<PodMemberData[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!groupId) { setMembers([]); return; }
    setLoading(true);
    setError(null);
    try {
      const token = await getTokenRef.current();
      const res = await apiFetch<{ success: boolean; data: PodMemberData[] }>(
        `/api/groups/${groupId}/members`,
        'GET',
        undefined,
        token ?? undefined,
      );
      setMembers(res.data);
    } catch (e) {
      setError(errorText(e, i18n.t));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { refresh(); }, [refresh]);

  return { members, loading, error, refresh };
}
