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
jest.mock('@/services/api', () => ({
  apiFetch: async (path: string) => {
    if (path.startsWith('/api/decks/')) return { data: { ...require('./soloResumeDeck').DECK, unresolved: [] } };
    if (path === '/api/decks') return [{ id: 'deck-2', name: 'Other Bears', commander: { name: 'Bear King' }, commander2: null }];
    if (path === '/api/groups') return { data: [] };
    return { data: {} };
  },
}));

import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';

import GoldfishScreen from '@/app/table/[deckId]';
import { loadSoloGame, setSoloStore } from '@/components/table/soloSave';
import { useGoldfish, type SoloPersist } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';

import { DECK, STUDY } from './soloResumeDeck';

const files = (require('expo-file-system') as { __files: Map<string, string> }).__files;
const catalog = buildCatalog([{ seat: 0, defs: [...DECK.library.map((l) => l.def), ...DECK.commanders] }], {});
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

function table(persist: SoloPersist) {
  return renderHook(() => useRulesEngine(useGoldfish(DECK, 'You', persist), catalog));
}

beforeEach(() => { files.clear(); setSoloStore(undefined); });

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
  await waitFor(() => expect(screen.getAllByText(new RegExp(`^Turn ${turn}\\b`)).length).toBeGreaterThan(0));
  expect(screen.queryByText('Resume your game?')).toBeNull();
  screen.unmount();

  render(<GoldfishScreen />);
  await waitFor(() => expect(screen.getByText('New game')).toBeTruthy());
  fireEvent.press(screen.getByText('New game'));
  await waitFor(() => expect(screen.queryByText('Resume your game?')).toBeNull());
  expect(await loadSoloGame('deck-1')).toBeNull();
  screen.unmount();
});

it('with "Play against the computer" on, a new game asks who you play against; the computer takes seat 1', async () => {
  mockFlags.ai = true;
  try {
    render(<GoldfishScreen />);
    await waitFor(() => expect(screen.getByText('Who do you play against?')).toBeTruthy());
    expect(screen.getByText('Nobody')).toBeTruthy();
    expect(screen.getByText('The computer: mirror match')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('The computer: Other Bears')).toBeTruthy());
    fireEvent.press(screen.getByText('The computer: Other Bears'));
    // The table, with the computer's seat (its chip in the players row).
    await waitFor(() => expect(screen.getAllByText(/Computer/).length).toBeGreaterThan(0));
    expect(screen.queryByText('Who do you play against?')).toBeNull();
    screen.unmount();
    // The game against the computer was saved: reopening offers it back (its second seat comes with it).
    render(<GoldfishScreen />);
    await waitFor(() => expect(screen.getByText('Resume your game?')).toBeTruthy());
    expect((await loadSoloGame('deck-1'))?.state.players.map((p) => p.name)).toEqual(['You', 'Computer']);
    fireEvent.press(screen.getByText('New game'));
    // "Nobody": the table alone, as before.
    await waitFor(() => expect(screen.getByText('Nobody')).toBeTruthy());
    fireEvent.press(screen.getByText('Nobody'));
    await waitFor(() => expect(screen.queryByText('Nobody')).toBeNull());
    await waitFor(() => expect(screen.queryByText('Who do you play against?')).toBeNull());
    expect(screen.queryAllByText(/Computer/)).toHaveLength(0);
    screen.unmount();
  } finally {
    mockFlags.ai = false;
  }
});
