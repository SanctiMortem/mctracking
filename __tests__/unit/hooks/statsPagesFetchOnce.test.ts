/**
 * Clerk's getToken is a new function on every render. A page whose fetch
 * effect depends on it asks again after every answer, for as long as it is
 * open: that loop read gigabytes out of the database.
 */
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: async () => 'token', userId: 'me' }) }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn(() => new Promise((r) => setTimeout(() => r({ success: true, data: { fresh: {} } }), 5))) }));

import { act, renderHook } from '@testing-library/react-native';

import { useCommanderStats } from '@/hooks/useCommanderStats';
import { useDeckStats } from '@/hooks/useDeckStats';
import { usePlayerStats } from '@/hooks/usePlayerStats';
import { apiFetch } from '@/services/api';

it.each([
  ['player', usePlayerStats],
  ['deck', useDeckStats],
  ['commander', useCommanderStats],
])('an open %s page asks for its numbers once', async (_name, useStats) => {
  (apiFetch as jest.Mock).mockClear();
  const view = renderHook(() => useStats('some-id'));
  // One act per answer: renders wait for the end of it.
  for (let i = 0; i < 10; i++) await act(() => new Promise<void>((r) => { setTimeout(r, 20); }));
  expect(apiFetch).toHaveBeenCalledTimes(1);
  view.unmount();
});
