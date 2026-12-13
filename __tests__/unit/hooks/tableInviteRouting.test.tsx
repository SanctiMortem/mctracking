/**
 * Tapping "X started a table with you" opens that table, on a cold start (the tap that launched
 * the app) and warm (a tap while it runs), once per notification; and only once signed in.
 */
const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => '/(tabs)' }));
type MockN = {
  DEFAULT_ACTION_IDENTIFIER: string;
  last: unknown;
  listener: null | ((r: unknown) => void);
  getLastNotificationResponseAsync: jest.Mock;
  clearLastNotificationResponseAsync: jest.Mock;
  addNotificationResponseReceivedListener: jest.Mock;
};
const mockN: MockN = {
  DEFAULT_ACTION_IDENTIFIER: 'default',
  last: null as unknown,
  listener: null as null | ((r: unknown) => void),
  getLastNotificationResponseAsync: jest.fn(async (): Promise<unknown> => mockN.last),
  clearLastNotificationResponseAsync: jest.fn(async () => {}),
  addNotificationResponseReceivedListener: jest.fn((fn: (r: unknown) => void) => {
    mockN.listener = fn;
    return { remove: jest.fn() };
  }),
};
jest.mock('@/services/push', () => ({
  ...jest.requireActual('@/services/push'),
  notificationsModule: () => mockN,
}));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));

import { renderHook, waitFor } from '@testing-library/react-native';

import { useTableNotificationRouting } from '@/hooks/useTableNotificationRouting';
import { inviteMessage } from '@/services/tableInvites';

jest.mock('@/services/db', () => ({ db: {} }));

const MATCH = '3825a377-c05c-45a2-afff-2a4bd1eccc11';
const invite = (id: string) => ({
  actionIdentifier: 'default',
  notification: { request: { identifier: id, content: { data: inviteMessage(MATCH, { userId: 'u', token: 't', locale: 'en' }, 'Gabo').data } } },
});

beforeEach(() => {
  mockRouter.push.mockClear();
  mockN.last = null;
  mockN.listener = null;
  mockN.getLastNotificationResponseAsync.mockClear();
});

it('cold start: the tap that opened the app opens the table', async () => {
  mockN.last = invite('n1');
  renderHook(() => useTableNotificationRouting(true));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/table/live/[matchId]', params: { matchId: MATCH } }));
});

it('warm: a tap while running opens it, and the same notification only once', async () => {
  renderHook(() => useTableNotificationRouting(true));
  await waitFor(() => expect(mockN.listener).not.toBeNull());
  mockN.listener!(invite('n2'));
  mockN.listener!(invite('n2'));
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
});

it('waits until signed in', async () => {
  mockN.last = invite('n3');
  const { rerender } = renderHook(({ ready }: { ready: boolean }) => useTableNotificationRouting(ready), { initialProps: { ready: false } });
  expect(mockN.getLastNotificationResponseAsync).not.toHaveBeenCalled();
  rerender({ ready: true });
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledTimes(1));
});
