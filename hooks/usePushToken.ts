/**
 * Push for live table games, at the table: once you are seated, decide whether this phone gets
 * "your turn" notifications, and hand the result to the table socket.
 *
 * Never asks on app launch. The first time you sit at a live table with permission not yet
 * decided, the screen shows a short explanation (`prompt`); only "Turn on" opens the system
 * prompt. Either answer is remembered. With the Labs switch off, the table is told "off".
 *
 * Does nothing on web and on the 1.0.2 binary (services/push.ts).
 */
import { useCallback, useEffect, useState } from 'react';
import i18n from 'i18next';

import {
  getPushToken,
  isGameNotificationsEnabled,
  markExplained,
  pushPermission,
  requestPushPermission,
  wasExplained,
} from '@/services/push';

/** What the phone tells the table server (`{t:'push', ...}`). */
export interface PushRegistration {
  token: string | null;
  locale: 'en' | 'es';
  enabled: boolean;
}

const locale = (): 'en' | 'es' => ((i18n.language ?? '').toLowerCase().startsWith('es') ? 'es' : 'en');

export function usePushToken(active: boolean) {
  const [registration, setRegistration] = useState<PushRegistration | null>(null);
  const [prompt, setPrompt] = useState(false);

  const register = useCallback(async () => {
    const token = await getPushToken();
    setRegistration(token ? { token, locale: locale(), enabled: true } : null);
  }, []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    (async () => {
      const permission = await pushPermission();
      if (cancelled || permission === 'unavailable') return;
      if (!(await isGameNotificationsEnabled())) {
        if (!cancelled) setRegistration({ token: null, locale: locale(), enabled: false });
        return;
      }
      if (permission === 'granted') {
        if (!cancelled) await register();
      } else if (permission === 'undetermined' && !(await wasExplained())) {
        if (!cancelled) setPrompt(true);
      } else if (!cancelled) {
        // Denied in the system settings: make sure the table stops trying an old token.
        setRegistration({ token: null, locale: locale(), enabled: false });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, register]);

  const accept = useCallback(async () => {
    setPrompt(false);
    await markExplained();
    if (await requestPushPermission()) await register();
  }, [register]);

  const decline = useCallback(async () => {
    setPrompt(false);
    await markExplained();
  }, []);

  return { registration, prompt, accept, decline };
}
