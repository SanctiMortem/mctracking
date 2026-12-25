/**
 * The debug log on the phone's own path: the solo table's hooks (useGoldfish, useAiOpponent, useRulesEngine) keep it
 * as the game goes, it replays to the same table, and "Game log for debugging" shares it from the More menu and once
 * the game is over — only in a game against the computer, with its Labs switch on.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children }: { children: unknown }) => children,
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
const mockFlags = { ai: true };
jest.mock('@/services/labs/aiKeys', () => ({ isAiOpponentEnabled: async () => mockFlags.ai }));

import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { Platform, Share } from 'react-native';

import { GoldfishTable, TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { setLogStore } from '@/components/table/soloLog';
import { bare, diff, parseLog } from '@/components/table/soloLogFormat';
import { loadSoloGame, setSoloStore } from '@/components/table/soloSave';
import { tw } from '@/components/table/words';
import { AI_SHOWN_MS, useAiOpponent } from '@/hooks/useAiOpponent';
import { useGoldfish, type SoloPersist } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { replayLog } from '@/rules/scripts/solo-log/replay';

import { DECK } from './soloResumeDeck';

jest.setTimeout(60_000);

const defs = DECK.library.map((l) => l.def);
const catalog = buildCatalog([{ seat: 0, defs }, { seat: 1, defs }], {});
const computer = { name: 'Computer', deck: { ...DECK, name: 'Other Bears' } };
const LABEL = 'Game log for debugging';

const logs = new Map<string, string>();
const saves = new Map<string, string>();
beforeEach(() => {
  logs.clear(); saves.clear(); mockFlags.ai = true;
  setLogStore({ list: () => [...logs.keys()], read: (i) => logs.get(i) ?? null, write: (i, t) => { logs.set(i, t); }, append: (i, t) => { logs.set(i, logs.get(i)! + t); }, remove: (i) => { logs.delete(i); }, uri: (i) => `file:///${i}.txt` });
  setSoloStore({ read: async (k) => saves.get(k) ?? null, write: (k, t) => { saves.set(k, t); }, remove: (k) => { saves.delete(k); } });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
afterAll(() => { setLogStore(undefined); setSoloStore(undefined); });

function phone(persist?: SoloPersist) {
  return renderHook(() => {
    const solo = useGoldfish(DECK, 'You', persist, persist?.saved ? null : computer);
    useAiOpponent(solo, catalog, 1);
    return { solo, ...useRulesEngine(solo, catalog) };
  });
}
/** Play on for a while: the player plays a land or a creature when it can, answers plainly, and passes. */
function play(r: ReturnType<typeof phone>['result'], rounds: number) {
  for (let i = 0; i < rounds; i++) {
    const s = r.current.solo.state;
    const snap = r.current.rules?.snap;
    if (snap?.pending?.seat === 0) act(() => { r.current.rules!.act({ kind: 'answer', seat: 0, answer: defaultAnswer(snap.private['0']!.question!) }); });
    else if (snap && !snap.pending && snap.stack.priority === 0) {
      const land = s.players[0].zones.hand.find((x) => s.cards[x].defId === 'Forest');
      if (land && s.activeSeat === 0 && i % 2) act(() => { r.current.rules!.act({ kind: 'play_land', seat: 0, iid: land }); });
      else act(() => { r.current.rules!.act({ kind: 'pass', seat: 0 }); });
    } else if (snap && !snap.pending && snap.stack.priority === null && s.activeSeat === 0) act(() => { r.current.rules!.act({ kind: 'advance', seat: 0, until: 'next_turn' }); });
    act(() => { jest.advanceTimersByTime(AI_SHOWN_MS); });
  }
}

it('the hooks keep the log: moves by hand, engine actions, the computer, an undo, closing and resuming; it replays to the same table', async () => {
  jest.useFakeTimers();
  const one = phone({ deckId: 'deck-1' });
  act(() => { one.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  play(one.result, 40);
  act(() => { one.result.current.game.dispatch({ type: 'life', seat: 0, delta: -2 }); });
  act(() => { one.result.current.solo.undo(); });
  const deep = one.result.current.solo.state.players[0].zones.library[5];
  act(() => { one.result.current.rules!.act({ kind: 'cast', seat: 0, iid: deep }); }); // refused: it is in the library
  play(one.result, 10);
  const id = one.result.current.solo.soloLog!.id;
  one.unmount();
  const saved = await loadSoloGame('deck-1');
  expect(saved?.logId).toBe(id);
  const two = phone({ deckId: 'deck-1', saved });
  play(two.result, 20);
  const end = two.result.current.solo.state;
  expect(end.turn).toBeGreaterThan(3);
  two.unmount();

  expect([...logs.keys()]).toEqual([id]);
  const log = parseLog(logs.get(id)!);
  const kinds = new Set(log.entries.map((e) => e.k));
  for (const k of ['ev', 'do', 'no', 'undo', 'cards', 'resume'] as const) expect(kinds).toContain(k);
  expect(log.entries.some((e) => e.by === 'ai' && e.a?.kind === 'play_land' && e.why)).toBe(true);
  expect(log.entries.some((e) => e.by === 'you' && e.a?.kind === 'manual')).toBe(true);
  const r = replayLog(log, catalog.behaviourOf);
  expect(r.differences).toEqual([]);
  expect(diff(bare(end), bare(r.state))).toBeNull();
});

it('a new game starts a new log; a game without the computer keeps none', () => {
  jest.useFakeTimers();
  const r = phone();
  const first = r.result.current.solo.soloLog!.id;
  act(() => { r.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  act(() => { r.result.current.game.restart!(); });
  act(() => { r.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  const second = r.result.current.solo.soloLog!.id;
  expect(second).not.toBe(first);
  r.unmount();
  expect([...logs.keys()].sort()).toEqual([first, second].sort());
  logs.clear();
  const alone = renderHook(() => useGoldfish(DECK, 'You', { deckId: 'deck-1' }));
  act(() => { alone.result.current.dispatch({ type: 'keep', seat: 0 }); });
  alone.unmount();
  expect(alone.result.current.soloLog).toBeNull();
  expect(logs.size).toBe(0);
});

it('logging that fails does not stop the game', () => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  setLogStore({ list: () => { throw new Error('no'); }, read: () => { throw new Error('no'); }, write: () => { throw new Error('no'); }, append: () => { throw new Error('no'); }, remove: () => { throw new Error('no'); }, uri: () => { throw new Error('no'); } });
  const r = phone();
  act(() => { r.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  play(r.result, 30);
  expect(r.result.current.solo.state.turn).toBeGreaterThan(2);
  r.unmount();
});

describe('"Game log for debugging"', () => {
  const props = { deck: DECK, playerName: 'You', onExit: () => {}, searchTokens: async () => [], catalog };
  const more = () => screen.getAllByLabelText(tw('bar.more'))[0];
  const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

  it('in the More menu of a game against the computer: says what is in it, and shares the file on iOS', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    render(<GoldfishTable {...props} opponent={computer} />);
    await settle();
    fireEvent.press(more());
    await waitFor(() => expect(screen.getByText(LABEL)).toBeTruthy());
    expect(screen.getByText("It includes both players' hands and decks, and leaves this phone only when you share it.")).toBeTruthy();
    expect(share).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText(LABEL));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ url: `file:///${[...logs.keys()][0]}.txt` }));
    // No storage at all: it says so instead.
    screen.unmount();
    setLogStore(null);
    render(<GoldfishTable {...props} opponent={computer} />);
    await settle();
    fireEvent.press(more());
    fireEvent.press(await screen.findByText(LABEL));
    await waitFor(() => expect(screen.getByText('There is no log of this game on this phone.')).toBeTruthy());
    expect(share).toHaveBeenCalledTimes(1);
    screen.unmount();
  });

  it('once the game is over it is under "You lost", and shares the log', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const hook = phone();
    const game = () => hook.result.current.solo as unknown as BoardGame;
    const view = render(<TableBoard {...props} game={game()} />);
    await settle();
    expect(screen.queryByTestId('solo-log-over')).toBeNull();
    act(() => { hook.result.current.solo.dispatch({ type: 'player_lost', seat: 0, reason: 'conceded' }); });
    view.rerender(<TableBoard {...props} game={game()} />);
    await settle();
    expect(screen.getByText(/^You lost/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('solo-log-over'));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const id = hook.result.current.solo.soloLog!.id;
    expect(share).toHaveBeenCalledWith({ url: `file:///${id}.txt` });
    expect(parseLog(logs.get(id)!).entries.length).toBeGreaterThan(1);
    // Android shares text only.
    const os = Platform.OS;
    try {
      (Platform as { OS: string }).OS = 'android';
      fireEvent.press(screen.getByTestId('solo-log-over'));
      await waitFor(() => expect(share).toHaveBeenLastCalledWith({ message: logs.get(id) }));
    } finally { (Platform as { OS: string }).OS = os; }
    view.unmount();
    hook.unmount();
  });

  it('absent with the Labs switch off, in a game alone, and at a table game', async () => {
    const menu = async () => { await settle(); fireEvent.press(more()); await waitFor(() => expect(screen.getByText('Game log')).toBeTruthy()); await settle(); };
    mockFlags.ai = false;
    render(<GoldfishTable {...props} opponent={computer} />);
    await menu();
    expect(screen.queryByText(LABEL)).toBeNull();
    screen.unmount();
    mockFlags.ai = true;
    render(<GoldfishTable {...props} />);
    await menu();
    expect(screen.queryByText(LABEL)).toBeNull();
    screen.unmount();
    // A table game's board: the server's game, two seats, no recorder and no New game.
    const hook = phone();
    const { state, log, canUndo, dispatch, undo } = hook.result.current.solo;
    render(<TableBoard {...props} game={{ state, log, canUndo, dispatch, undo, rules: () => true }} />);
    await menu();
    expect(screen.queryByText(LABEL)).toBeNull();
    screen.unmount();
    hook.unmount();
  });
});
