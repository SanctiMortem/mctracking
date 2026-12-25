/** Labs > "Claim your seat": off by default, and with it off no way in is shown. */
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: jest.fn(async () => 't') }) }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn() }));
jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  return {
    useRouter: () => ({ replace: jest.fn() }),
    useLocalSearchParams: () => ({ code: 'from-a-link' }),
    Redirect: ({ href }: { href: string }) => <Text>{`to ${href}`}</Text>,
  };
});

import { act, render, screen } from '@testing-library/react-native';

import ClaimScreen from '@/app/claim';
import { GiveSeat } from '@/components/players/GiveSeat';
import { apiFetch } from '@/services/api';
import { isSeatClaimsEnabled, setSeatClaimsEnabled } from '@/services/labs/aiKeys';

const settle = () => act(async () => {});

beforeEach(() => {
  mockStore.clear();
  (apiFetch as jest.Mock).mockReset().mockResolvedValue({ data: { name: 'Ana', host_name: null, matches: 1, wins: 0 } });
});

test('off by default, and the choice is remembered', async () => {
  expect(await isSeatClaimsEnabled()).toBe(false);
  await setSeatClaimsEnabled(true);
  expect(await isSeatClaimsEnabled()).toBe(true);
  await setSeatClaimsEnabled(false);
  expect(await isSeatClaimsEnabled()).toBe(false);
});

test("a guest's page follows the switch while it is open", async () => {
  render(<GiveSeat playerId="p" name="Ana" />);
  await settle();
  expect(screen.queryByText('seat.giveTitle')).toBeNull();
  await act(() => setSeatClaimsEnabled(true));
  expect(screen.getByText('seat.giveTitle')).toBeTruthy();
  await act(() => setSeatClaimsEnabled(false));
  expect(screen.queryByText('seat.giveTitle')).toBeNull();
});

test('a link with a code goes Home, asking nothing, while the switch is off', async () => {
  render(<ClaimScreen />);
  await settle();
  expect(screen.getByText('to /(tabs)')).toBeTruthy();
  expect(apiFetch).not.toHaveBeenCalled();
});

test('with the switch on the link shows whose seat it is', async () => {
  await setSeatClaimsEnabled(true);
  render(<ClaimScreen />);
  await settle();
  expect(screen.getByText('seat.take')).toBeTruthy();
});
