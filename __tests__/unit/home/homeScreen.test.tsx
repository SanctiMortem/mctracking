/** Home and the pod page on their data: what each shows, where it leads, and what a failure looks like. */
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const React = require('react');
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), canGoBack: () => true, dismissTo: mockPush }),
    useLocalSearchParams: () => ({ id: 'A' }),
    useFocusEffect: (cb: () => void) => React.useEffect(cb, [cb]),
    Stack: { Screen: ({ options }: any) => options.headerRight?.() ?? null },
  };
});
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ userId: 'u1', getToken: jest.fn(async () => 'tok') }) }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn() }));
jest.mock('@/services/labs/aiKeys', () => ({ isVirtualTableEnabled: jest.fn(async () => false) }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => {}), deleteItemAsync: jest.fn(async () => {}) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@/components/ui/GoldFinish', () => ({ GoldFill: () => null, useGoldGlow: () => ({}), useGoldHalo: () => ({}) }));
jest.mock('react-i18next', () => {
  const en = require('../../../locales/en.json');
  const t = (k: string, o: Record<string, unknown> = {}) => {
    const s = k.split('.').reduce((a: any, p) => a?.[p], en) ?? k;
    return typeof s === 'string' ? s.replace(/{{(\w+)}}/g, (_: string, n: string) => String(o[n])) : k;
  };
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }), initReactI18next: { type: '3rdParty', init: () => {} } };
});
jest.mock('@/components/match/MatchCard', () => {
  const { Text } = require('react-native');
  return { MatchCard: ({ summary }: any) => <Text>{`card ${summary.match.id}`}</Text>, MatchCardSkeleton: () => null };
});

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import HomeScreen from '@/app/(tabs)/index';
import PodDetailScreen from '@/app/groups/[id]';
import { GroupProvider } from '@/contexts/GroupContext';
import { apiFetch } from '@/services/api';
import { isVirtualTableEnabled } from '@/services/labs/aiKeys';

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const part = (name: string, life: number, result: string | null = null) => ({
  id: `p-${name}`, playerId: `pl-${name}`, lifeTotal: life, result,
  player: { id: `pl-${name}`, name }, deck: { id: `d-${name}`, name: `${name} deck` }, commander: { artCrop: null }, commander2: null,
});
const finished = {
  match: { id: 'm1', groupId: 'A', status: 'completed', createdAt: ago(120), endedAt: ago(60) },
  participations: [part('Ana', 12, 'win'), part('Diego', 0, 'lose')],
  result: null,
};
const PODS = [{ group: { id: 'A', name: 'Thursday Night' }, role: 'owner' }, { group: { id: 'B', name: 'Office Pod' }, role: 'member' }];

let routes: Record<string, unknown>;
beforeEach(() => {
  jest.clearAllMocks();
  (isVirtualTableEnabled as jest.Mock).mockResolvedValue(false);
  (SecureStore.getItemAsync as jest.Mock).mockImplementation(async (k: string) => (k === 'mtg_selected_pod' ? 'u1|A' : null));
  routes = {
    '/api/groups': PODS,
    '/api/groups/A/members': [{ member: { id: 'gm', role: 'owner' }, player: { id: 'pl-Ana', name: 'Ana' } }],
    '/api/auth/session': { active_matches: [] },
    '/api/matches': { matches: [finished], total: 26 },
    '/api/stats/account-home': { player: { id: 'pl-Ana' }, total_matches: 10, wins: 4, win_rate_pct: 40 },
    '/api/stats/v2/rankings': {
      players: {
        min_matches: 3,
        ranked: [{ id: 'pl-Ana', name: 'Ana', matches: 9, wins: 5, win_pct: 55.6, rank: 1 }],
        unranked: [{ id: 'pl-Leo', name: 'Leo', matches: 1, wins: 1, win_pct: 100, rank: null }],
      },
    },
  };
  (apiFetch as jest.Mock).mockImplementation(async (path: string) => {
    const data = routes[path] ?? routes[path.split('?')[0]];
    if (data === undefined) throw new Error(`HTTP 500 ${path}`);
    return { success: true, data };
  });
});

const show = async (el: React.ReactElement) => {
  render(<GroupProvider>{el}</GroupProvider>);
  for (let i = 0; i < 5; i++) await act(async () => {});
};
const paths = () => (apiFetch as jest.Mock).mock.calls.map((c) => c[0] as string);

describe('Home', () => {
  it('opens on the remembered pod: play again, tonight, last games', async () => {
    await show(<HomeScreen />);
    expect(screen.getByText('Thursday Night')).toBeTruthy();
    expect(paths().filter((p) => p.startsWith('/api/matches'))).toEqual(['/api/matches?limit=20&group_id=A']);
    expect(screen.getByLabelText('Tonight so far: Ana 1, Diego 0')).toBeTruthy();
    expect(screen.getByText('card m1')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Play again'));
    expect(mockPush).toHaveBeenLastCalledWith('/match/setup?again=m1');
    expect(screen.queryByText('Virtual table')).toBeNull();
    expect(paths()).not.toContain('/api/tables');
  });

  it('a match running in another pod takes the card, with its pod and life totals', async () => {
    routes['/api/auth/session'] = {
      active_matches: [
        { id: 'r1', group_id: 'B', started_at: ago(47), host_name: 'Marco' },
        { id: 'r2', group_id: null, started_at: ago(90), host_name: null },
      ],
    };
    routes['/api/matches/r1'] = { participations: [part('Marco', 40), part('Sofía', 40)] };
    routes['/api/matches/r1/sync'] = {
      participations: [{ id: 'p-Marco', lifeTotal: 20 }, { id: 'p-Sofía', lifeTotal: 7 }],
      deadParticipationIds: [], turnCounts: { 'p-Marco': 7, 'p-Sofía': 6 },
    };
    await show(<HomeScreen />);
    expect(screen.getByText('47 min · turn 7')).toBeTruthy();
    expect(screen.getByText('Office Pod · started by Marco')).toBeTruthy();
    expect(screen.getByLabelText('Sofía, 7 life')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Back to the game'));
    expect(mockPush).toHaveBeenLastCalledWith('/match/r1/tracker');
    fireEvent.press(screen.getByLabelText('Personal. 1 h 30 min'));
    expect(mockPush).toHaveBeenLastCalledWith('/match/r2/tracker');
  });

  it('a failed load says so and never looks like an empty account; the pod is kept', async () => {
    routes = {};
    await show(<HomeScreen />);
    expect(screen.getByText("Couldn't load everything. Tap to try again.")).toBeTruthy();
    expect(screen.queryByText('Your finished games will show here.')).toBeNull();
    expect(screen.queryByText('Ready to play?')).toBeNull();
    expect(screen.getByLabelText('New match')).toBeTruthy();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it('Labs "Virtual table" on: the entry and the tables with a turn', async () => {
    (isVirtualTableEnabled as jest.Mock).mockResolvedValue(true);
    routes['/api/tables'] = [{
      matchId: 't1', createdAt: ago(5), url: 'wss://x', turn: { seat: 0, number: 3, step: null },
      seats: [{ seat: 0, name: 'Ana', deckName: 'd', isMe: true }, { seat: 1, name: 'Leo', deckName: 'd', isMe: false }],
    }];
    await show(<HomeScreen />);
    fireEvent.press(screen.getByLabelText('Virtual table'));
    expect(mockPush).toHaveBeenLastCalledWith('/table/games');
    fireEvent.press(screen.getByLabelText('Your turn. Turn 3 · Ana, Leo'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/table/live/[matchId]', params: { matchId: 't1', url: 'wss://x' } });
  });

  it('tables still at their opening hands are on Home too, under their own title, saying whom they wait for', async () => {
    (isVirtualTableEnabled as jest.Mock).mockResolvedValue(true);
    const seats = ['Ana', 'Leo', 'Mia'].map((name, seat) => ({ seat, name, deckName: 'd', isMe: seat === 0 }));
    const base = { createdAt: ago(5), url: 'wss://x', turn: null, seats };
    routes['/api/tables'] = [
      { ...base, matchId: 't1', started: false, opening: { kept: [0], waiting: [1, 2] } },
      { ...base, matchId: 't2', started: false, opening: { kept: [1], waiting: [0, 2] } },
    ];
    await show(<HomeScreen />);
    expect(screen.getByText('Shuffling up')).toBeTruthy();
    expect(screen.queryByText('Playing')).toBeNull();
    expect(screen.getByLabelText('Waiting for Leo and Mia. 1 of 3 hands kept · Ana, Leo, Mia')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Keep your hand. 1 of 3 hands kept · Ana, Leo, Mia'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/table/live/[matchId]', params: { matchId: 't2', url: 'wss://x' } });
  });

  it('a started and a not-started table: both titles; Labs off: neither, and nothing asked', async () => {
    (isVirtualTableEnabled as jest.Mock).mockResolvedValue(true);
    const seats = ['Ana', 'Leo'].map((name, seat) => ({ seat, name, deckName: 'd', isMe: seat === 0 }));
    const base = { createdAt: ago(5), url: null, seats };
    // The first as an older server answers: no `started`, no `opening`.
    routes['/api/tables'] = [{ ...base, matchId: 't1', turn: null }, { ...base, matchId: 't2', turn: { seat: 1, number: 3, step: null } }];
    await show(<HomeScreen />);
    expect(screen.getByText('Shuffling up')).toBeTruthy();
    expect(screen.getByLabelText('Not started yet. Ana, Leo')).toBeTruthy();
    expect(screen.getByText('Playing')).toBeTruthy();
    expect(screen.getByLabelText("Leo's turn. Turn 3 · Ana, Leo")).toBeTruthy();
    screen.unmount();

    (apiFetch as jest.Mock).mockClear();
    (isVirtualTableEnabled as jest.Mock).mockResolvedValue(false);
    await show(<HomeScreen />);
    expect(screen.queryByText('Shuffling up')).toBeNull();
    expect(screen.queryByText('Playing')).toBeNull();
    expect(paths()).not.toContain('/api/tables');
  });
});

describe('pod page', () => {
  it('members, standings and games; Start a match picks this pod', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    await show(<PodDetailScreen />);
    fireEvent.press(screen.getByLabelText('Ana, Owner'));
    expect(mockPush).toHaveBeenLastCalledWith('/players/pl-Ana');
    expect(screen.getByLabelText('Place 1, Ana, wins: 5 of 9')).toBeTruthy();
    expect(screen.getByLabelText('Not ranked yet, Leo, wins: 1 of 1')).toBeTruthy();
    expect(screen.getByText('card m1')).toBeTruthy();
    expect(screen.getByLabelText('Invite')).toBeTruthy();
    expect(screen.queryByText('Delete Pod')).toBeNull();
    fireEvent.press(screen.getByLabelText('More options'));
    expect(screen.getByText('Delete Pod')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Start a match'));
    expect(mockPush).toHaveBeenLastCalledWith('/match/setup');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('mtg_selected_pod', 'u1|A');
  });

  it('a member cannot invite (the server only lets the owner) and can leave', async () => {
    routes['/api/groups'] = [{ ...PODS[0], role: 'member' }];
    await show(<PodDetailScreen />);
    expect(screen.queryByLabelText('Invite')).toBeNull();
    fireEvent.press(screen.getByLabelText('More options'));
    expect(screen.getByText('Leave Pod')).toBeTruthy();
  });

  it('standings that fail say so, and the rest stays', async () => {
    delete routes['/api/stats/v2/rankings'];
    await show(<PodDetailScreen />);
    expect(screen.getByText("Couldn't load the standings. Tap to try again.")).toBeTruthy();
    expect(screen.getByText('card m1')).toBeTruthy();
  });
});
