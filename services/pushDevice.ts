/**
 * This phone and "X started a table with you" (Labs table games): tells our server this phone's
 * Expo push token, so an invite can reach it before the phone has ever opened that table.
 *
 * Registered only when all of these hold: the notifications module exists (build 1.1.0+, not
 * web), Labs "Virtual table" is on, "Game notifications" is on, "Table invites" is on, and the
 * system permission is ALREADY granted. This never asks for permission: the only prompt stays
 * the one at the table (hooks/usePushToken.ts). "Table invites" defaults to on only if
 * notifications are already allowed.
 *
 * Otherwise, if this phone registered before, the registration is deleted. Sign-out deletes it
 * too (forgetPushDevice, before Clerk signs out). The server side is services/pushDevices.ts.
 */
import * as SecureStore from 'expo-secure-store';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { isVirtualTableEnabled } from '@/services/labs/aiKeys';
import { getPushToken, isGameNotificationsEnabled, pushAvailable, pushPermission, type PushPermission } from '@/services/push';

const INVITES = 'labs_table_invites';
const REGISTERED = 'push_device_registered';

/** The stored switch: true / false, or null when never touched. */
export async function storedTableInvites(): Promise<boolean | null> {
  try {
    const v = await SecureStore.getItemAsync(INVITES);
    return v === '1' ? true : v === '0' ? false : null;
  } catch {
    return null;
  }
}

/** Never touched: on only if notifications are already allowed. */
export function effectiveTableInvites(stored: boolean | null, permission: PushPermission): boolean {
  return stored ?? permission === 'granted';
}

export async function isTableInvitesEnabled(): Promise<boolean> {
  return effectiveTableInvites(await storedTableInvites(), await pushPermission());
}

export async function setTableInvitesEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(INVITES, enabled ? '1' : '0');
}

export interface RegistrationInputs {
  available: boolean;
  virtualTable: boolean;
  gameNotifications: boolean;
  tableInvites: boolean;
  permission: PushPermission;
}

/** Whether this phone should be registered for invites. */
export function wantsDeviceRegistration(i: RegistrationInputs): boolean {
  return i.available && i.virtualTable && i.gameNotifications && i.tableInvites && i.permission === 'granted';
}

const locale = (): 'en' | 'es' => ((i18n.language ?? '').toLowerCase().startsWith('es') ? 'es' : 'en');

async function registered(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(REGISTERED);
  } catch {
    return null;
  }
}

async function setRegistered(token: string | null): Promise<void> {
  try {
    if (token) await SecureStore.setItemAsync(REGISTERED, token);
    else await SecureStore.deleteItemAsync(REGISTERED);
  } catch {
    // Next sync tries again.
  }
}

type AuthToken = () => Promise<string | null | undefined>;

/** Register or unregister this phone to match the switches. Never throws, never prompts. */
export async function syncPushDevice(authToken: AuthToken): Promise<'registered' | 'removed' | 'none'> {
  try {
    const available = pushAvailable();
    const permission = available ? await pushPermission() : 'unavailable';
    const want = wantsDeviceRegistration({
      available,
      virtualTable: await isVirtualTableEnabled(),
      gameNotifications: await isGameNotificationsEnabled(),
      tableInvites: effectiveTableInvites(await storedTableInvites(), permission),
      permission,
    });
    const before = await registered();
    if (want) {
      const token = await getPushToken();
      if (!token) return 'none';
      const auth = await authToken();
      if (!auth) return 'none';
      if (before && before !== token) {
        await apiFetch('/api/push-devices', 'DELETE', { token: before }, auth).catch(() => {});
      }
      const r = await apiFetch<{ data?: { stored?: boolean } }>(
        '/api/push-devices',
        'POST',
        { token, locale: locale(), table_invites: true },
        auth,
      );
      // stored false: the server has no table for it yet (feature off); try again next launch.
      await setRegistered(r?.data?.stored ? token : null);
      return r?.data?.stored ? 'registered' : 'none';
    }
    if (before) {
      await forgetPushDevice(authToken);
      return 'removed';
    }
    return 'none';
  } catch {
    return 'none';
  }
}

/** Sign-out / switch turned off: forget this phone on our server. Call before Clerk signs out. */
export async function forgetPushDevice(authToken: AuthToken): Promise<void> {
  const before = await registered();
  if (!before) return;
  try {
    const auth = await authToken();
    if (auth) await apiFetch('/api/push-devices', 'DELETE', { token: before }, auth);
  } catch {
    // The 30-day prune removes it if this fails.
  }
  await setRegistered(null);
}
