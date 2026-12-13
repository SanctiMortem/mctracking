/**
 * Push notifications for live table games (build 1.1.0+): permission, the Expo push token, the
 * "Game notifications" setting, and opening the table from a tapped notification.
 *
 * The same JS runs on the 1.0.2 binary (no notifications module), on web, and in Expo Go during
 * the cut-over: everything here checks the native module first and quietly does nothing without it.
 * `expo-notifications` is only required after that check, because importing it without its native
 * side throws.
 *
 * The token goes to the table server over the table's own socket (hooks/useSharedTable.ts); the
 * server keeps it for that table (table-server/src/push.ts). With "Table invites" on it also goes
 * to our API, so "X started a table with you" can reach a phone that has not joined yet
 * (services/pushDevice.ts, services/pushDevices.ts, migration 0021).
 */
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

type NotificationsModule = typeof import('expo-notifications');

export const TABLE_CHANNEL = 'table';
const SETTING = 'labs_game_notifications';
const EXPLAINED = 'push_table_explained';

function hasNative(name: string): boolean {
  try {
    const { requireOptionalNativeModule } = require('expo') as typeof import('expo');
    return !!requireOptionalNativeModule(name);
  } catch {
    return false;
  }
}

let cached: NotificationsModule | null | undefined;

/** expo-notifications, or null where it cannot work (web, the 1.0.2 binary). */
export function notificationsModule(): NotificationsModule | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS === 'web') return cached;
  if (!hasNative('ExpoPushTokenManager') || !hasNative('ExpoNotificationPermissionsModule')) return cached;
  try {
    const N = require('expo-notifications') as NotificationsModule;
    // A table notification that arrives while the app is open on another screen still shows.
    N.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    cached = N;
  } catch {
    cached = null;
  }
  return cached;
}

export const pushAvailable = () => notificationsModule() !== null;

// ─── The setting (Labs, default on) ──────────────────────────────────────────

export async function isGameNotificationsEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(SETTING)) !== '0';
  } catch {
    return true;
  }
}

export async function setGameNotificationsEnabled(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.deleteItemAsync(SETTING);
  else await SecureStore.setItemAsync(SETTING, '0');
}

/** The short explanation before the system prompt was shown once (answered either way). */
export async function wasExplained(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(EXPLAINED)) === '1';
  } catch {
    return false;
  }
}

export async function markExplained(): Promise<void> {
  try {
    await SecureStore.setItemAsync(EXPLAINED, '1');
  } catch {
    // Asking again next time is harmless.
  }
}

// ─── Permission and token ────────────────────────────────────────────────────

export type PushPermission = 'granted' | 'undetermined' | 'denied' | 'unavailable';

export async function pushPermission(): Promise<PushPermission> {
  const N = notificationsModule();
  if (!N) return 'unavailable';
  try {
    const p = await N.getPermissionsAsync();
    if (p.granted) return 'granted';
    return p.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function requestPushPermission(): Promise<boolean> {
  const N = notificationsModule();
  if (!N) return false;
  try {
    return (await N.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** A real device? Simulators and emulators without Play services get no token. */
function isDevice(): boolean {
  if (!hasNative('ExpoDevice')) return true;
  try {
    return (require('expo-device') as typeof import('expo-device')).isDevice !== false;
  } catch {
    return true;
  }
}

/** This phone's Expo push token, once permission is granted; null when it cannot get one. */
export async function getPushToken(): Promise<string | null> {
  const N = notificationsModule();
  if (!N || !isDevice()) return null;
  const projectId = (Constants.expoConfig?.extra?.eas?.projectId as string | undefined) ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  try {
    // Android 13+: the channel must exist before the token is asked for.
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync(TABLE_CHANNEL, {
        name: 'Table games',
        importance: N.AndroidImportance.HIGH,
      });
    }
    return (await N.getExpoPushTokenAsync({ projectId })).data;
  } catch (e) {
    console.warn('[push] no token', (e as Error).message);
    return null;
  }
}

/**
 * Sign-out and account deletion (R-PUSH3): invalidate this phone's push token, so tables that
 * still hold it get DeviceNotRegistered on the next send and forget it (table-server push.ts).
 * The next sign-in asks for a fresh token when a table is joined. Never throws.
 */
export async function forgetPushOnThisPhone(): Promise<void> {
  const N = notificationsModule();
  if (!N) return;
  try {
    await N.unregisterForNotificationsAsync();
  } catch {
    // no token to forget
  }
}

// ─── A tapped notification ───────────────────────────────────────────────────

/** The live table a notification opens, from its data (`{type:'table', matchId}`), or null. */
export function tableFromNotification(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { type?: unknown; matchId?: unknown };
  if (d.type !== 'table' || typeof d.matchId !== 'string') return null;
  return /^[0-9a-f-]{36}$/i.test(d.matchId) ? d.matchId : null;
}
