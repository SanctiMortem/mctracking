/** Every deck picker of a table game offers only decks with a card list, and says where to add one when there is none. */
const mockPush = jest.fn();
let mockOwn: unknown[] = [];
let mockOwnError: string | null = null;
let mockPod: unknown[] = [];
let mockPodState: { loading: boolean; error: string | null } = { loading: false, error: null };
let mockChoice: string | null = null;
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: async () => null, userId: 'me' }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useLocalSearchParams: () => ({ group_id: 'g1' }), useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]) }));
jest.mock('@/hooks/useDecks', () => ({ useDecks: () => ({ decks: mockOwn, loading: false, error: mockOwnError }) }));
jest.mock('@/hooks/useGroups', () => { const groups = [{ group: { id: 'g1', name: 'Pod' } }]; return { useGroups: () => ({ groups }) }; });
jest.mock('@/hooks/usePodMembers', () => {
  const members = [{ player: { id: 'p1', name: 'Me', accountUserId: 'me' } }, { player: { id: 'p2', name: 'Ana', accountUserId: 'ana' } }];
  return { usePodMembers: () => ({ members }) };
});
jest.mock('@/hooks/usePodDecks', () => ({ usePodDecks: () => ({ podDecks: mockPod, ...mockPodState }) }));
jest.mock('@/services/api', () => ({
  apiFetch: jest.fn(async (url: string) => ({ data: url === '/api/groups' ? [{ group: { id: 'g1' } }] : url.startsWith('/api/groups/') ? mockPod : [] })),
}));
jest.mock('@/components/table/opponentChoice', () => ({ MIRROR: 'mirror', loadOpponentChoice: async () => mockChoice, saveOpponentChoice: async () => {} }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockModal = jest.fn();
jest.mock('@/components/match/DeckPickerModal', () => ({ DeckPickerModal: (p: unknown) => { mockModal(p); return null; } }));
jest.mock('@/components/ui/ManaSymbol', () => ({ ManaIdentityRow: () => null }));
jest.mock('@/components/ui/GoldFinish', () => ({ GoldFill: () => null, useGoldGlow: () => ({}) }));
jest.mock('@/services/labs/smartAi', () => ({ smartAiGate: async () => 'ok' }));
jest.mock('@/services/labs/aiKeys', () => ({ isVirtualTableEnabled: async () => true }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import TableGamesScreen from '@/app/table/games';
import { PlaySoloButton } from '@/components/labs/PlaySoloButton';
import { OpponentPicker } from '@/components/table/OpponentPicker';

const deck = (id: string, owner: string, hasList: boolean) => ({ id, name: `Deck ${id}`, commander: { name: `Cmdr ${id}`, colorIdentity: [] }, commander2: null, ownerName: owner, ownerUserId: owner, archivedAt: null, hasList });
beforeEach(() => { jest.clearAllMocks(); mockOwn = []; mockPod = []; mockOwnError = null; mockChoice = null; mockPodState = { loading: false, error: null }; });

describe("the computer's deck", () => {
  const open = async () => { const onPlay = jest.fn(); render(<OpponentPicker deckId="d1" deckName="Mine" onPlay={onPlay} onAlone={() => {}} />); await act(async () => {}); return onPlay; };
  const offered = () => mockModal.mock.calls.at(-1)[0].decks.map((d: { id: string }) => d.id);

  it('own and pod decks without a list are left out', async () => {
    mockOwn = [deck('d1', 'me', true), deck('d2', 'me', true), deck('d3', 'me', false)];
    mockPod = [deck('d4', 'ana', false), deck('d5', 'ana', true)];
    await open();
    expect(offered()).toEqual(['d2', 'd5']);
    expect(screen.queryByTestId('no-other-decks')).toBeNull();
  });

  it('a remembered deck whose list is gone falls back to the mirror match, and the empty list says where to add one', async () => {
    mockOwn = [deck('d1', 'me', true), deck('d3', 'me', false)];
    mockChoice = 'd3';
    const onPlay = await open();
    expect(screen.getByTestId('no-other-decks')).toHaveTextContent(/No other deck has a card list.*Decks tab/);
    fireEvent.press(screen.getByText('Play'));
    expect(onPlay).toHaveBeenLastCalledWith({ mirror: true }, false);
  });

  it('decks that failed to load are not called missing', async () => {
    mockOwnError = 'offline';
    await open();
    expect(screen.queryByTestId('no-other-decks')).toBeNull();
  });
});

describe('starting a table', () => {
  const open = async () => { render(<TableGamesScreen />); await act(async () => {}); };

  it('each seat offers only decks with a list', async () => {
    mockPod = [deck('d1', 'me', true), deck('d2', 'me', false), deck('d4', 'ana', false)];
    await open();
    expect(screen.getByText('Deck d1')).toBeTruthy();
    expect(screen.queryByText('Deck d2')).toBeNull();
    fireEvent.press(screen.getByText(/Ana/));
    expect(screen.queryByText('Deck d4')).toBeNull();
    expect(screen.getByText(/Ana has no deck with a card list yet/)).toBeTruthy();
  });

  it('none of yours: says so, and goes to the decks', async () => {
    mockPod = [deck('d2', 'me', false)];
    await open();
    expect(screen.getByText(/None of your decks has a card list yet/)).toBeTruthy();
    fireEvent.press(screen.getByText('Go to Decks'));
    expect(mockPush).toHaveBeenLastCalledWith('/(tabs)/decks');
  });

  it('while they load, nothing is called missing', async () => {
    mockPodState = { loading: true, error: null };
    await open();
    expect(screen.queryByText(/card list yet/)).toBeNull();
  });
});

describe('the deck page', () => {
  it('offers the table with a list, and says what is missing without one', async () => {
    const r = render(<PlaySoloButton deckId="d1" playable />);
    expect(await screen.findByText(/Play this deck solo/)).toBeTruthy();
    r.rerender(<PlaySoloButton deckId="d1" playable={false} />);
    expect(screen.queryByText(/Play this deck solo/)).toBeNull();
    expect(screen.getByTestId('solo-no-list')).toHaveTextContent(/needs a card list/);
  });
});
