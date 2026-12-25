/**
 * GroupContext — active group context for the app.
 *
 * Home shows running matches of every pod; the context picks whose games and score it shows.
 * ADR-005: context switcher lives in Home header (no dedicated screen).
 *
 * activeContext: 'personal' = no group scope, or a group_id string.
 * The choice is remembered per account on this phone (services/selectedPod.ts).
 *
 * PLAT-010 (EPIC-05)
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { useAuth } from '@clerk/clerk-expo';

import type { GroupWithRole } from '@/hooks/useGroups';
import { readSelectedPod, saveSelectedPod } from '@/services/selectedPod';

interface GroupContextValue {
  activeContext: 'personal' | string;
  setActiveContext: (ctx: 'personal' | string) => void;
  /** False until the remembered choice has been read. */
  contextReady: boolean;
  userGroups: GroupWithRole[];
  setUserGroups: (groups: GroupWithRole[]) => void;
}

const GroupContext = createContext<GroupContextValue>({
  activeContext: 'personal',
  setActiveContext: () => {},
  contextReady: true,
  userGroups: [],
  setUserGroups: () => {},
});

export function GroupProvider({ children }: { children: React.ReactNode }) {
  const [activeContext, setActiveContextState] = useState<'personal' | string>('personal');
  const [userGroups, setUserGroups] = useState<GroupWithRole[]>([]);

  const [readyFor, setReadyFor] = useState<string | null | undefined>(undefined);

  const { userId: signedInId } = useAuth();
  const userId = signedInId ?? null;
  // A choice made while the saved one is still being read wins.
  const chosen = useRef(false);

  // Each account starts from its own remembered pod.
  useEffect(() => {
    let cancelled = false;
    chosen.current = false;
    setActiveContextState('personal');
    setUserGroups([]);
    (userId ? readSelectedPod(userId) : Promise.resolve(null)).then((pod) => {
      if (cancelled) return;
      if (pod && !chosen.current) setActiveContextState(pod);
      setReadyFor(userId);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setActiveContext = useCallback((ctx: 'personal' | string) => {
    chosen.current = true;
    setActiveContextState(ctx);
    if (userId) void saveSelectedPod(userId, ctx);
  }, [userId]);

  const contextReady = readyFor === userId;

  return (
    <GroupContext.Provider value={{ activeContext, setActiveContext, contextReady, userGroups, setUserGroups }}>
      {children}
    </GroupContext.Provider>
  );
}

/** Returns the active group context and controls. */
export function useGroupContext() {
  return useContext(GroupContext);
}
