/** The Virtual tables screen: open tables under "Shuffling up" and "Playing", and what each waits for. */
const mockPush = jest.fn();
let mockFocus: () => void = () => {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (cb: () => void) => { mockFocus = cb; require('react').useEffect(cb, [cb]); },
}));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ userId: 'u1', getToken: async () => 'tok' }) }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn() }));
jest.mock('@/hooks/useGroups', () => ({ useGroups: () => ({ groups: [] }) }));
jest.mock('@/hooks/usePodDecks', () => ({ usePodDecks: () => ({ podDecks: [], loading: false, error: null }) }));
jest.mock('@/hooks/usePodMembers', () => { const members: never[] = []; return { usePodMembers: () => ({ members }) }; });
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import TableGamesScreen from '@/app/table/games';
import { apiFetch } from '@/services/api';

const table = (matchId: string, more: object) => ({
  matchId, createdAt: '2026-12-27T10:00:00Z', url: `wss://${matchId}`, turn: null,
  seats: ['Gabo', 'Ana', 'Beto'].map((name, seat) => ({ seat, name, deckName: 'd', isMe: seat === 0 })), ...more,
});
const show = async (tables: object[]) => {
  (apiFetch as jest.Mock).mockReset().mockResolvedValue({ data: tables });
  render(<TableGamesScreen />);
  await act(async () => {});
};

it('two groups, the waiting line, and a tap opens the table', async () => {
  await show([
    table('others', { started: false, opening: { kept: [0], waiting: [1, 2] } }),
    table('me', { started: false, opening: { kept: [1, 2], waiting: [0] } }),
    table('on', { started: true, opening: null, turn: { seat: 1, number: 3, step: 'Draw step' } }),
  ]);
  expect(screen.getByText('Shuffling up')).toBeTruthy();
  expect(screen.getByText('Playing')).toBeTruthy();
  expect(screen.getByText('Waiting for Ana and Beto · 1 of 3 hands kept')).toBeTruthy();
  expect(screen.getByText("Ana's turn · Turn 3 · Draw step")).toBeTruthy();
  fireEvent.press(screen.getByText('Keep your hand · 2 of 3 hands kept'));
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/table/live/[matchId]', params: { matchId: 'me', url: 'wss://me' } });
});

it('an empty group has no title, and coming back asks again', async () => {
  await show([table('on', { started: true, opening: null, turn: { seat: 0, number: 1, step: null } })]);
  expect(screen.queryByText('Shuffling up')).toBeNull();
  expect(screen.getByText('Your turn · Turn 1')).toBeTruthy();
  (apiFetch as jest.Mock).mockResolvedValue({ data: [] });
  await act(async () => mockFocus());
  expect(apiFetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Playing')).toBeNull();
  expect(screen.getByText('None yet.')).toBeTruthy();
});
