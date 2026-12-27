/** Home loads on every visit: what it may reuse, and what it must ask again. */
let mockTableOn = false;
let mockFocus: () => void = () => {};
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: async () => 'token', userId: 'me' }) }));
jest.mock('expo-router', () => ({
  useFocusEffect: (fn: () => void) => {
    mockFocus = fn;
    require('react').useEffect(() => { fn(); }, [fn]);
  },
}));
jest.mock('@/services/labs/aiKeys', () => ({ isVirtualTableEnabled: async () => mockTableOn }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn() }));

import { act, renderHook } from '@testing-library/react-native';

import { useHome } from '@/hooks/useHome';
import { apiFetch } from '@/services/api';
import { forgetAnswers } from '@/services/apiMemory';

const settle = () => act(() => new Promise<void>((r) => { setTimeout(r, 30); }));

it('asks what is running on every visit, the rest once a minute, and everything when a match ended', async () => {
  forgetAnswers();
  let running = [{ id: 'm1', group_id: 'other-pod', started_at: new Date().toISOString(), host_name: null }];
  let total = 1;
  const asked: string[] = [];
  (apiFetch as jest.Mock).mockImplementation(async (path: string) => {
    asked.push(path.split('?')[0]);
    if (path.includes('session')) return { data: { active_matches: running } };
    if (path.endsWith('/sync')) return { data: { participations: [], turnCounts: {}, deadParticipationIds: [] } };
    if (path.startsWith('/api/matches?')) return { data: { matches: [], total } };
    if (path.startsWith('/api/matches/')) return { data: { participations: [] } };
    return { data: { wins: total } };
  });
  const count = (path: string) => asked.filter((p) => p === path).length;

  const view = renderHook(() => useHome('personal', true));
  await settle();
  act(() => mockFocus());
  await settle();
  expect([count('/api/auth/session'), count('/api/matches'), count('/api/stats/account-home')]).toEqual([2, 1, 1]);

  running = [];
  total = 2;
  act(() => mockFocus());
  await settle();
  expect([count('/api/auth/session'), count('/api/matches'), count('/api/stats/account-home')]).toEqual([3, 2, 2]);
  expect(view.result.current.total).toBe(2);
  expect(view.result.current.running).toEqual([]);

  await act(() => view.result.current.refresh());
  expect([count('/api/matches'), count('/api/stats/account-home')]).toEqual([3, 3]);
  view.unmount();
});

it('an invitation to a table from another phone shows at the next visit, however soon', async () => {
  forgetAnswers();
  mockTableOn = true;
  let tables: { matchId: string }[] = [];
  (apiFetch as jest.Mock).mockImplementation(async (path: string) => {
    if (path === '/api/tables') return { data: tables };
    if (path.includes('session')) return { data: { active_matches: [] } };
    return { data: { matches: [], total: 0 } };
  });
  const view = renderHook(() => useHome('personal', true));
  await settle();
  expect(view.result.current.tables).toEqual([]);
  tables = [{ matchId: 'invited' }];
  act(() => mockFocus());
  await settle();
  expect(view.result.current.tables).toEqual(tables);
  view.unmount();
});
