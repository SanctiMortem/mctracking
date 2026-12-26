/**
 * A solo game survives closing the app, through the phone's own path:
 *  - the solo screen's hooks (useGoldfish with persistence + useRulesEngine), saving to files with
 *    the real save code (expo-file-system replaced by an in-memory one);
 *  - "closing the app" = the table unmounting; reopening = the hooks again from the saved game,
 *    with the rules engine's snapshot (the question being asked mid-resolution) intact;
 *  - the solo screen (app/table/[deckId].tsx) offering Resume game / New game.
 * Only the latest game per deck is kept; New game and a lost game clear it.
 */
jest.mock('expo-file-system', () => {
  const files = new Map<string, string>();
  const uri = (parts: unknown[]) => parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
  class Directory { uri: string; constructor(...p: unknown[]) { this.uri = uri(p); } get exists() { return true; } create() {} }
  class File {
    uri: string;
    constructor(...p: unknown[]) { this.uri = uri(p); }
    get exists() { return files.has(this.uri); }
    create() { files.set(this.uri, ''); }
    write(t: string) { if (!files.has(this.uri)) throw new Error('write: no such file'); files.set(this.uri, t); }
    async text() { return files.get(this.uri)!; }
    delete() { files.delete(this.uri); }
  }
  return { Directory, File, Paths: { document: 'documents' }, __files: files };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
// The solo screen's surroundings.
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: async () => 'token' }) }));
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ deckId: 'deck-1' }), useRouter: () => ({ canDismiss: () => false, canGoBack: () => false, replace: () => {}, dismiss: () => {}, back: () => {} }) }));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: () => {} }));
/** Labs "Play against the computer": off unless a test turns it on. */
const mockFlags = { ai: false };
jest.mock('@/services/labs/aiKeys', () => ({ isRulesEngineEnabled: async () => true, isAiOpponentEnabled: async () => mockFlags.ai }));
/** The computer's last deck per deck, kept in secure storage: an in-memory store here. */
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return { getItemAsync: async (k: string) => store.get(k) ?? null, setItemAsync: async (k: string, v: string) => { store.set(k, v); } };
});
jest.mock('@/services/api', () => ({
  apiFetch: async (path: string) => {
    if (path.startsWith('/api/decks/')) return { data: { ...require('./soloResumeDeck').DECK, unresolved: [] } };
    if (path === '/api/decks') return [
      { id: 'deck-1', name: 'Bears', commander: { name: 'Bear Queen', colorIdentity: ['G'] }, commander2: null },
      { id: 'deck-2', name: 'Other Bears', commander: { name: 'Bear King', colorIdentity: ['G'] }, commander2: null },
    ];
    if (path === '/api/groups') return { data: [{ group: { id: 'pod-1' } }] };
    if (path === '/api/groups/pod-1/decks') return { data: [
      { id: 'deck-2', name: 'Other Bears', commander: { name: 'Bear King', colorIdentity: ['G'] }, commander2: null, ownerName: 'Me' },
      { id: 'deck-3', name: 'Ana Wolves', commander: { name: 'Wolf Lord', colorIdentity: ['R', 'G'] }, commander2: null, ownerName: 'Ana' },
    ] };
    return { data: {} };
  },
}));

import { act, configure, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';

import GoldfishScreen from '@/app/table/[deckId]';
import { loadSoloGame, setSoloStore } from '@/components/table/soloSave';
import { useGoldfish, type SoloPersist } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';

import { DECK, STUDY } from './soloResumeDeck';

// The clock is the test's own: the wait for a save and waitFor's limit are counted in steps of it, not in real time, so a
// busy machine (drawing the whole board takes seconds of processor time) only makes it slower. The one real limit is the whole test's.
configure({ asyncUtilTimeout: 30_000 });
jest.setTimeout(300_000);

const files = (require('expo-file-system') as { __files: Map<string, string> }).__files;
const catalog = buildCatalog([{ seat: 0, defs: [...DECK.library.map((l) => l.def), ...DECK.commanders] }], {});
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

function table(persist: SoloPersist) {
  return renderHook(() => useRulesEngine(useGoldfish(DECK, 'You', persist), catalog));
}

beforeEach(() => { jest.useFakeTimers(); files.clear(); setSoloStore(undefined); });
afterEach(() => jest.useRealTimers());

it('a game mid-question is saved as it goes, survives closing the app, and resumes with the engine where it was', async () => {
  const first = table({ deckId: 'deck-1' });
  const g = () => first.result.current.game;
  const r = () => first.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  const s = g().state;
  const study = [...s.players[0].zones.hand, ...s.players[0].zones.library].find((i) => s.defs[s.cards[i].defId].name === STUDY.name)!;
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: [study], to: 'hand' }); });
  act(() => { r().castOrActivate({ kind: 'cast', iid: study }); });
  for (let i = 0; i < 3 && !r().snap.pending; i++) act(() => { r().act({ kind: 'pass', seat: 0 }); });
  expect(r().snap.private['0']?.question?.kind).toBe('choose_objects'); // discard a card
  const hand = g().state.players[0].zones.hand.length;
  await wait(700);
  expect(files.size).toBe(1);
  // Closing the app: the table goes away (whatever wasn't written yet is written now).
  const before = g().state;
  first.unmount();

  const saved = await loadSoloGame('deck-1');
  expect(saved?.state).toEqual(before);
  const again = table({ deckId: 'deck-1', saved });
  const g2 = () => again.result.current.game;
  const r2 = () => again.result.current.rules!;
  expect(g2().state).toEqual(before);
  expect(g2().log[g2().log.length - 1].text).toBe('Resumed the saved game');
  // The engine is on and still asking; answering goes on from there.
  const q = r2().snap.private['0']?.question as { kind: string; among: string[] };
  expect(q.kind).toBe('choose_objects');
  act(() => { r2().act({ kind: 'answer', seat: 0, answer: [q.among[0]] }); });
  expect(r2().snap.pending).toBeUndefined();
  // Quick Study left the hand, two drawn, one discarded.
  expect(g2().state.players[0].zones.hand.length).toBe(hand);
  expect(g2().state.players[0].zones.graveyard).toHaveLength(2);
  again.unmount();
});

it('only the latest game per deck: New game clears the old one; a lost game is not offered', async () => {
  const one = table({ deckId: 'deck-1' });
  act(() => { one.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  await wait(700);
  expect(await loadSoloGame('deck-1')).not.toBeNull();
  act(() => { one.result.current.game.restart?.(); });
  expect(await loadSoloGame('deck-1')).toBeNull(); // abandoned
  await wait(700);
  const fresh = await loadSoloGame('deck-1');
  expect(fresh?.state.phase).toBe('mulligan'); // the new game, saved as it goes
  // You lost: the game is over, nothing to resume.
  act(() => { one.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  act(() => { one.result.current.game.dispatch({ type: 'player_lost', seat: 0, reason: 'conceded' } as never); });
  expect(one.result.current.game.state.players[0].lost).toBeTruthy();
  one.unmount();
  expect(files.size).toBe(0);
  expect(await loadSoloGame('deck-1')).toBeNull();
});

it('the solo screen offers Resume game or New game when a game of this deck was saved', async () => {
  // A game saved earlier on this phone, at turn 3.
  const one = table({ deckId: 'deck-1' });
  act(() => { one.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  for (let k = 0; k < 2; k++) act(() => { one.result.current.game.dispatch({ type: 'next_turn', seat: 0 }); });
  const turn = one.result.current.game.state.turn;
  one.unmount();

  render(<GoldfishScreen />);
  await waitFor(() => expect(screen.getByText('Resume your game?')).toBeTruthy());
  expect(screen.getByText(new RegExp(`^Turn ${turn} · 40 life · \\d+ cards in hand · saved just now$`))).toBeTruthy();
  fireEvent.press(screen.getByText('Resume game'));
  await waitFor(() => expect(screen.queryByText('Resume your game?')).toBeNull());
  await waitFor(() => expect(screen.getAllByText(new RegExp(`^Turn ${turn}\\b`)).length).toBeGreaterThan(0));
  screen.unmount();

  render(<GoldfishScreen />);
  await waitFor(() => expect(screen.getByText('New game')).toBeTruthy());
  fireEvent.press(screen.getByText('New game'));
  await waitFor(() => expect(screen.queryByText('Resume your game?')).toBeNull());
  expect(await loadSoloGame('deck-1')).toBeNull();
  screen.unmount();
});

it('with "Play against the computer" on, a new game picks the computer\'s deck as match setup does; the computer takes seat 1', async () => {
  mockFlags.ai = true;
  try {
    render(<GoldfishScreen />);
    await waitFor(() => expect(screen.getByText('Play against the computer')).toBeTruthy());
    // The computer's slot opens on the mirror match.
    await waitFor(() => expect(screen.getByLabelText('Select a deck Computer')).toBeTruthy());
    await waitFor(() => expect(screen.getAllByText('Mirror my deck').length).toBe(1));
    // The setup deck picker: "Mirror my deck" first, your decks (not this one), then the pods' decks by owner.
    fireEvent.press(screen.getByLabelText('Select a deck Computer'));
    await waitFor(() => expect(screen.getByText("The computer's deck")).toBeTruthy());
    expect(screen.getByText('It plays Bears too')).toBeTruthy();
    expect(screen.getByText('Bear King')).toBeTruthy();
    expect(screen.getByText('Ana')).toBeTruthy();
    expect(screen.getAllByText('Bear Queen')).toHaveLength(1); // the deck you play: your slot only, not a pick
    fireEvent.press(screen.getByText('Bear King'));
    await waitFor(() => expect(screen.getAllByText('Bear King').length).toBeGreaterThan(0));
    fireEvent.press(screen.getByText('Play'));
    // The table, with the computer's seat (its chip in the players row).
    await waitFor(() => expect(screen.getAllByText(/Computer/).length).toBeGreaterThan(0));
    expect(screen.queryByText('Play against the computer')).toBeNull();
    screen.unmount();
    // The game against the computer was saved: reopening offers it back (its second seat comes with it).
    render(<GoldfishScreen />);
    await waitFor(() => expect(screen.getByText('Resume your game?')).toBeTruthy());
    expect((await loadSoloGame('deck-1'))?.state.players.map((p) => p.name)).toEqual(['You', 'Computer']);
    fireEvent.press(screen.getByText('New game'));
    // The last choice is remembered for this deck.
    await waitFor(() => expect(screen.getByText('Play against the computer')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('Bear King')).toBeTruthy());
    // "Play alone": the table alone, as before.
    fireEvent.press(screen.getByText('Play alone'));
    await waitFor(() => expect(screen.queryByText('Play alone')).toBeNull());
    expect(screen.queryAllByText(/Computer/)).toHaveLength(0);
    screen.unmount();
  } finally {
    mockFlags.ai = false;
  }
});

it('a game against the computer starts with "stop when I could respond" for the player (nobody to learn the hand from the wait)', async () => {
  const both = buildCatalog([{ seat: 0, defs: [...DECK.library.map((l) => l.def), ...DECK.commanders] }, { seat: 1, defs: [...DECK.library.map((l) => l.def), ...DECK.commanders] }], {});
  const r = renderHook(() => useRulesEngine(useGoldfish(DECK, 'You', undefined, { name: 'Computer', deck: DECK }), both));
  act(() => { r.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  act(() => { r.result.current.game.dispatch({ type: 'keep', seat: 1 }); });
  await waitFor(() => expect(r.result.current.rules?.snap.passLevel?.['0']).toBe('respond'));
  expect(r.result.current.rules?.local).toBe(true);
  expect(r.result.current.rules?.snap.passLevel?.['1']).toBeUndefined();
});
