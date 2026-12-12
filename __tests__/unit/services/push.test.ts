/**
 * services/push.ts on a binary without the notifications module (1.0.2, web): every call is a
 * quiet no-op. And the data of a tapped notification opens only a well-formed table id.
 */
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
jest.mock('expo-notifications', () => {
  throw new Error('must not be required without its native module');
});

import { getPushToken, notificationsModule, pushAvailable, pushPermission, requestPushPermission, tableFromNotification } from '@/services/push';

describe('push without the native module', () => {
  it('is unavailable and does nothing', async () => {
    expect(notificationsModule()).toBeNull();
    expect(pushAvailable()).toBe(false);
    expect(await pushPermission()).toBe('unavailable');
    expect(await requestPushPermission()).toBe(false);
    expect(await getPushToken()).toBeNull();
  });
});

describe('tableFromNotification', () => {
  const id = '3825a377-c05c-45a2-afff-2a4bd1eccc11';
  it('opens a table notification', () => {
    expect(tableFromNotification({ type: 'table', matchId: id, url: `/table/live/${id}` })).toBe(id);
  });
  it('ignores anything else', () => {
    expect(tableFromNotification({ type: 'other', matchId: id })).toBeNull();
    expect(tableFromNotification({ type: 'table', matchId: '../../auth' })).toBeNull();
    expect(tableFromNotification(null)).toBeNull();
  });
});
