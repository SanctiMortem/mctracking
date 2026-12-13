/**
 * On launch and sign-in: keep this phone's "Table invites" registration in step with the
 * switches (services/pushDevice.ts). Once per signed-in account per launch. Never prompts.
 */
import { useEffect, useRef } from 'react';
import { useAuth } from '@clerk/clerk-expo';

import { syncPushDevice } from '@/services/pushDevice';

export function usePushDeviceSync(ready: boolean) {
  const { getToken, userId } = useAuth();
  // Clerk's getToken identity is unstable — hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const done = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || !userId || done.current === userId) return;
    done.current = userId;
    void syncPushDevice(() => getTokenRef.current());
  }, [ready, userId]);
}
