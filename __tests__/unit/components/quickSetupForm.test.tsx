/** The new match setup (Labs) on screen: typing, picking, "same table", ?again= and what Start sends. */
const mockApi = jest.fn();
jest.mock('@/services/api', () => ({ apiFetch: (...a: unknown[]) => mockApi(...a) }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ userId: 'u-me', getToken: async () => 'tok' }) }));
jest.mock('react-i18next', () => {
  const en = jest.requireActual('../../../locales/en.json');
  const t = (k: string, v: Record<string, unknown> = {}) => {
    const s = k.split('.').reduce((o: any, p) => o?.[p], en);
    return typeof s === 'string' ? s.replace(/\{\{(\w+)\}\}/g, (_, n) => String(v[n])) : k;
  };
  return { useTranslation: () => ({ t }) };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: 'View',
}));
jest.mock('@/components/ui/ShineSweep', () => ({ ShineSweep: () => null }));
const mockRouter = { canDismiss: () => true, dismiss: jest.fn(), navigate: jest.fn() };
jest.mock('expo-router', () => ({ get router() { return mockRouter; } }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/recording/RecordSetupToggle', () => ({ RecordSetupToggle: () => null }));
const mockGroup = { activeContext: 'personal', setActiveContext: jest.fn(), userGroups: [], setUserGroups: jest.fn(), contextReady: true };
jest.mock('@/contexts/GroupContext', () => ({ useGroupContext: () => mockGroup }));
const mockCard = (name: string) => ({ id: `s-${name}`, name, colorIdentity: ['R'], artCrop: null, hasPartner: false });
jest.mock('@/services/scryfall', () => ({
  autocomplete: async (q: string) => (q.toLowerCase().startsWith('kren') ? ['Krenko, Mob Boss'] : []),
  findCommander: async (n: string) => (n === 'Krenko, Mob Boss' ? mockCard(n) : null),
}));

import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { MatchSetupForm } from '@/components/match/MatchSetupForm';
import { QuickSetupForm } from '@/components/match/setup/QuickSetupForm';

configure({ asyncUtilTimeout: 10000 }); // the first render loads modules, slow on a busy machine
jest.setTimeout(30000); // …and a test must outlast its waits: jest's own five seconds cut it before they were over

const commander = (name: string) => ({ id: `c-${name}`, name, colorIdentity: ['G'], isPartner: false });
const players = [
  { id: 'p-me', name: 'Marco', accountUserId: 'u-me' },
  { id: 'p-luis', name: 'Luis', accountUserId: null },
];
const decks = [
  { id: 'd1', name: 'Counters', createdBy: 'u-me', commander: commander('Atraxa'), commander2: null },
  { id: 'd2', name: 'Pirates', createdBy: 'u-me', commander: commander('Thrasios'), commander2: commander('Tymna') },
];
const last = {
  match: {
    id: 'm1', groupId: null, tracksTurns: false,
    layout: { playerOrder: ['p-luis', 'p-me'], rotations: { 'p-luis': 270, 'p-me': 90 }, layoutVariant: '2p-side' },
  },
  participations: [
    { id: 'x1', playerId: 'p-me', deckId: 'd1', lifeTotal: 30, player: { name: 'Marco' } },
    { id: 'x2', playerId: 'p-luis', deckId: 'd2', lifeTotal: 30, player: { name: 'Luis' } },
  ],
  events: [],
};

let posts: [string, any][];
let history: unknown[];
beforeEach(() => {
  posts = [];
  history = [];
  mockApi.mockReset().mockImplementation(async (path: string, method: string, body: any) => {
    if (method === 'POST') {
      posts.push([path, body]);
      if (path === '/api/matches') return { data: { match: { id: 'new-match' } } };
      return { id: `${path.split('/').pop()}-${posts.length}`, name: body.name, accountUserId: null };
    }
    if (path === '/api/players') return players;
    if (path === '/api/decks') return decks;
    if (path === '/api/settings') return { data: { defaultLifeTotal: 40 } };
    if (path.startsWith('/api/matches?')) return { data: { matches: history } };
    if (path === '/api/matches/m1') return { data: last };
    throw new Error(`unexpected ${method} ${path}`);
  });
});

const onStarted = jest.fn();
const open = async (again: any = null) => {
  onStarted.mockClear();
  render(<QuickSetupForm again={again} onStarted={onStarted} onCancel={jest.fn()} />);
  await waitFor(() => screen.getByLabelText('Player in seat 1'));
};
const press = async (label: string | RegExp) => {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
};

it('typed player and picked decks: Start creates the guest and the deck, then the match', async () => {
  await open();
  await press('Remove Seat 4');
  await press('Remove Seat 3');
  expect(screen.getByLabelText('Who is in seat 1?')).toBeTruthy();

  fireEvent(screen.getByLabelText('Player in seat 1'), 'focus');
  await press('Marco');
  fireEvent(screen.getByLabelText('Commander for Marco'), 'focus');
  await press('Thrasios / Tymna, Pirates, yours');

  fireEvent.changeText(screen.getByLabelText('Player in seat 2'), 'Sofía');
  expect(screen.getByLabelText('Pick a commander for Sofía')).toBeTruthy();
  fireEvent(screen.getByLabelText('Commander for Sofía'), 'focus');
  fireEvent.changeText(screen.getByLabelText('Commander for Sofía'), 'kren');
  await waitFor(() => screen.getByLabelText('Krenko, Mob Boss, new'));
  await press('Krenko, Mob Boss, new');
  expect(posts).toEqual([]); // nothing is created before Start

  await press('Start match');
  await waitFor(() => expect(onStarted).toHaveBeenCalled());
  expect(posts.map((p) => p[0])).toEqual(['/api/players', '/api/commanders', '/api/decks', '/api/matches']);
  expect(posts[2][1]).toMatchObject({ name: 'Krenko, Mob Boss (Sofía)', commander_id: 'commanders-2', commander_id_2: null });
  expect(posts[3][1]).toMatchObject({
    participants: [{ player_id: 'p-me', deck_id: 'd2' }, { player_id: 'players-1', deck_id: 'decks-3' }],
    starting_life_total: 40,
    tracks_turns: true,
    layout: { playerOrder: ['p-me', 'players-1'], layoutVariant: '2p-stack', rotations: { 'p-me': 180, 'players-1': 0 } },
  });
});

const sameMatch = {
  participants: [{ player_id: 'p-luis', deck_id: 'd2' }, { player_id: 'p-me', deck_id: 'd1' }],
  starting_life_total: 30,
  tracks_turns: false,
  layout: last.match.layout,
};

it('"Same table as last time" fills everything in one tap', async () => {
  history = [last];
  await open();
  await waitFor(() => screen.getByText('Luis, Marco'));
  await press('Same table as last time: Use');
  await waitFor(() => screen.getByLabelText('Start match'));
  await press('Start match');
  await waitFor(() => expect(onStarted).toHaveBeenCalled());
  expect(posts).toEqual([['/api/matches', sameMatch]]);
});

it('?again= fills the new form and the current one the same way', async () => {
  await open(last);
  await waitFor(() => screen.getByLabelText('Start match'));
  await press('Start match');
  await waitFor(() => expect(posts).toEqual([['/api/matches', sameMatch]]));
  screen.unmount();

  posts = [];
  const onSubmit = jest.fn();
  render(<MatchSetupForm onSubmit={onSubmit} again={last as any} />);
  await waitFor(() => screen.getByLabelText('Select deck... Luis'));
  await act(async () => {
    fireEvent.press(screen.getByText('✦  Start Match'));
  });
  await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  expect(posts).toEqual([['/api/matches', sameMatch]]);
});

it('players that cannot load are an error with a retry, not an empty form', async () => {
  const ok = mockApi.getMockImplementation()!;
  mockApi.mockImplementation(async (path: string, ...rest: unknown[]) => {
    if (path === '/api/players') throw new Error('offline');
    return (ok as any)(path, ...rest);
  });
  render(<QuickSetupForm again={null} onStarted={onStarted} onCancel={jest.fn()} />);
  await waitFor(() => screen.getByText("Couldn't load. Check your connection."));
  mockApi.mockImplementation(ok as any);
  await press('Try again');
  await waitFor(() => screen.getByLabelText('Player in seat 1'));
});

it('the current form: a failed load is an error with a retry, and "again" still fills in after it', async () => {
  const ok = mockApi.getMockImplementation()!;
  mockApi.mockImplementation(async (path: string, ...rest: unknown[]) => {
    if (path === '/api/decks') throw new Error('offline');
    return (ok as any)(path, ...rest);
  });
  render(<MatchSetupForm onSubmit={jest.fn()} again={last as any} />);
  await waitFor(() => screen.getByText("Couldn't load. Check your connection."));
  mockApi.mockImplementation(ok as any);
  await press('Try again');
  await waitFor(() => screen.getByLabelText('Select deck... Luis'));
  expect(screen.getByText('Atraxa')).toBeTruthy();
});

it('the current form: "no players yet" has a button to the Players tab', async () => {
  const ok = mockApi.getMockImplementation()!;
  mockApi.mockImplementation(async (path: string, ...rest: unknown[]) => (path === '/api/players' ? [] : (ok as any)(path, ...rest)));
  render(<MatchSetupForm onSubmit={jest.fn()} />);
  await waitFor(() => screen.getByLabelText('Go to Players'));
  await press('Go to Players');
  expect(mockRouter.dismiss).toHaveBeenCalled();
  expect(mockRouter.navigate).toHaveBeenCalledWith('/(tabs)/players');
});
