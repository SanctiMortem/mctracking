/**
 * A tapped table notification opens that live table (app/table/live/[matchId].tsx), whether the
 * app was closed (cold start: the last response, read once signed in) or running (warm: the
 * response listener). Each notification is opened once.
 *
 * `ready`: signed in to an account (not a guest) and Clerk loaded, so the auth gate will not
 * redirect away from the table right after.
 */
import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'expo-router';

import { notificationsModule, tableFromNotification } from '@/services/push';

export function useTableNotificationRouting(ready: boolean) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  // Already at that table (the app was only in the background): stay, don't open a second copy.
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const opened = useRef(new Set<string>());

  useEffect(() => {
    if (!ready) return;
    const N = notificationsModule();
    if (!N) return;

    const open = (response: import('expo-notifications').NotificationResponse | null) => {
      if (!response || response.actionIdentifier !== N.DEFAULT_ACTION_IDENTIFIER) return;
      const id = response.notification.request.identifier;
      if (opened.current.has(id)) return;
      const matchId = tableFromNotification(response.notification.request.content.data);
      if (!matchId) return;
      opened.current.add(id);
      void N.clearLastNotificationResponseAsync().catch(() => {});
      if (pathRef.current === `/table/live/${matchId}`) return;
      routerRef.current.push({ pathname: '/table/live/[matchId]', params: { matchId } });
    };

    // Cold start: the tap that launched the app.
    N.getLastNotificationResponseAsync().then(open).catch(() => {});
    // Warm: a tap while the app is running or in the background.
    const sub = N.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [ready]);
}
