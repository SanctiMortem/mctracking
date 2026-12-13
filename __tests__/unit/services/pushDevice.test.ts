/**
 * The phone side of "X started a table with you" (services/pushDevice.ts): registered only with
 * every switch on and permission already granted, never prompting; unregistered when a switch
 * goes off; forgotten on sign-out. The API is a fake: nothing leaves the test.
 */
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));
jest.mock('i18next', () => ({ language: 'es-MX' }));
const mockPush = { available: true, permission: 'granted' as string, token: 'ExponentPushToken[phone1phone1]' as string | null, request: jest.fn() };
jest.mock('@/services/push', () => ({
  pushAvailable: () => mockPush.available,
  pushPermission: async () => mockPush.permission,
  getPushToken: async () => mockPush.token,
  requestPushPermission: (...a: unknown[]) => mockPush.request(...a),
  isGameNotificationsEnabled: async () => mockStore.get('labs_game_notifications') !== '0',
}));
jest.mock('@/services/labs/aiKeys', () => ({ isVirtualTableEnabled: async () => mockStore.get('labs_virtual_table') === '1' }));
const mockApi = jest.fn(async (_path: string, _method: string, _body?: unknown, _token?: string): Promise<unknown> => ({ data: { stored: true } }));
jest.mock('@/services/api', () => ({ apiFetch: (...a: [string, string, unknown?, string?]) => mockApi(...a) }));

import { effectiveTableInvites, forgetPushDevice, syncPushDevice, wantsDeviceRegistration } from '@/services/pushDevice';

const auth = async () => 'session';
const T1 = 'ExponentPushToken[phone1phone1]';

beforeEach(() => {
  mockStore.clear();
  mockStore.set('labs_virtual_table', '1');
  mockPush.available = true;
  mockPush.permission = 'granted';
  mockPush.token = T1;
  mockPush.request.mockReset();
  mockApi.mockClear();
});

describe('rules', () => {
  const on = { available: true, virtualTable: true, gameNotifications: true, tableInvites: true, permission: 'granted' as const };
  it('needs every switch on and permission already granted', () => {
    expect(wantsDeviceRegistration(on)).toBe(true);
    expect(wantsDeviceRegistration({ ...on, available: false })).toBe(false);
    expect(wantsDeviceRegistration({ ...on, virtualTable: false })).toBe(false);
    expect(wantsDeviceRegistration({ ...on, gameNotifications: false })).toBe(false);
    expect(wantsDeviceRegistration({ ...on, tableInvites: false })).toBe(false);
    expect(wantsDeviceRegistration({ ...on, permission: 'undetermined' })).toBe(false);
    expect(wantsDeviceRegistration({ ...on, permission: 'denied' })).toBe(false);
  });
  it('"Table invites" defaults to on only if notifications are already allowed', () => {
    expect(effectiveTableInvites(null, 'granted')).toBe(true);
    expect(effectiveTableInvites(null, 'undetermined')).toBe(false);
    expect(effectiveTableInvites(null, 'denied')).toBe(false);
    expect(effectiveTableInvites(false, 'granted')).toBe(false);
    expect(effectiveTableInvites(true, 'granted')).toBe(true);
  });
});

describe('syncPushDevice', () => {
  it('registers the token with the phone language', async () => {
    expect(await syncPushDevice(auth)).toBe('registered');
    expect(mockApi).toHaveBeenCalledWith('/api/push-devices', 'POST', { token: T1, locale: 'es', table_invites: true }, 'session');
  });

  it('never asks for permission and sends nothing when it is not granted', async () => {
    mockPush.permission = 'undetermined';
    expect(await syncPushDevice(auth)).toBe('none');
    expect(mockPush.request).not.toHaveBeenCalled();
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('sends nothing with Labs table off, on web / 1.0.2, or without a token', async () => {
    mockStore.delete('labs_virtual_table');
    expect(await syncPushDevice(auth)).toBe('none');
    mockStore.set('labs_virtual_table', '1');
    mockPush.available = false;
    expect(await syncPushDevice(auth)).toBe('none');
    mockPush.available = true;
    mockPush.token = null;
    expect(await syncPushDevice(auth)).toBe('none');
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('turning a switch off removes the registration', async () => {
    await syncPushDevice(auth);
    mockApi.mockClear();
    mockStore.set('labs_table_invites', '0');
    expect(await syncPushDevice(auth)).toBe('removed');
    expect(mockApi).toHaveBeenCalledWith('/api/push-devices', 'DELETE', { token: T1 }, 'session');
    mockApi.mockClear();
    expect(await syncPushDevice(auth)).toBe('none');
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('before the migration (stored:false) it keeps no marker and tries again next launch', async () => {
    mockApi.mockResolvedValueOnce({ data: { stored: false } });
    expect(await syncPushDevice(auth)).toBe('none');
    expect(mockStore.has('push_device_registered')).toBe(false);
  });

  it('a failing API never throws', async () => {
    mockApi.mockRejectedValueOnce(new Error('offline'));
    expect(await syncPushDevice(auth)).toBe('none');
  });
});

describe('sign-out', () => {
  it('deletes this phone on the server while the session still works, then forgets it locally', async () => {
    await syncPushDevice(auth);
    mockApi.mockClear();
    await forgetPushDevice(auth);
    expect(mockApi).toHaveBeenCalledWith('/api/push-devices', 'DELETE', { token: T1 }, 'session');
    expect(mockStore.has('push_device_registered')).toBe(false);
  });
  it('does nothing when this phone never registered', async () => {
    await forgetPushDevice(auth);
    expect(mockApi).not.toHaveBeenCalled();
  });
});
