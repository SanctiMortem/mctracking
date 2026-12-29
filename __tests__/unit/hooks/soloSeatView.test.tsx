jest.mock('expo-file-system', () => {
  const files = new Map<string, string>();
  const uri = (parts: unknown[]) => parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
  class Directory { uri: string; constructor(...p: unknown[]) { this.uri = uri(p); } get exists() { return true; } create() {} }
  class File {
    uri: string;
    constructor(...p: unknown[]) { this.uri = uri(p); }
    get exists() { return files.has(this.uri); }
    create() { files.set(this.uri, ''); }
    write(t: string) { files.set(this.uri, t); }
    async text() { return files.get(this.uri)!; }
    delete() { files.delete(this.uri); }
  }
  return { Directory, File, Paths: { document: 'documents' } };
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
    useZoneRef: () => ({ ref: () => {}, onLayout: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
/**
 * Solo against the computer: the phone holds the whole game, but the human's screen is given seat 0's view
 * only, as at a table game (H-07). A secret card is planted in each hidden place of the Computer (hand,
 * library, a face-down permanent, a face-down exiled card, a face-down spell on the stack) and one of the
 * human's own cards is exiled face down with nobody allowed to look; none of their names is in what the
 * board is given or draws, the stack card's peek and the face-down names included. The human's own cards
 * still show. The phone's path: GoldfishTable resuming a saved two-seat game. Made-up cards.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { GoldfishTable } from '@/components/table/GoldfishTable';
import { useSeatView } from '@/components/table/seatView';
import { apply, type TableDeck, type TableEvent } from '@/game';
import { fixedRolls, mulliganEvent, shuffleEvent } from '@/game/actions';
import { viewerName } from '@/game/faceDown';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Own Bear': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Own Hidden': ['Sorcery', '', undefined, 1, '{G}'],
  'Secret Morph': ['Creature — Sliver', 'Morph {2}', ['3', '3'], 4, '{3}{G}'],
  'Secret Hand': ['Sorcery', 'Draw two cards.', undefined, 3, '{2}{G}'],
  'Secret Field': ['Creature — Wurm', 'Morph {4}', ['6', '6'], 6, '{4}{G}{G}'],
  'Secret Exile': ['Instant', 'Foretell {G}', undefined, 2, '{1}{G}'],
  'Secret Library': ['Artifact', '', undefined, 3, '{3}'],
};
const SECRETS = ['Secret Morph', 'Secret Hand', 'Secret Field', 'Secret Exile', 'Secret Library', 'Own Hidden'];

/** A game against the computer, the computer on the play, with a secret in each of its hidden places. */
function planted() {
  const g = new LiveTable(CARDS, [['Own Bear', 'Own Hidden'], ['Secret Morph', 'Secret Hand', 'Secret Field', 'Secret Exile', 'Secret Library']]);
  g.rng = fixedRolls(1, 20); // the computer goes first
  g.opening().act({ kind: 'start' });
  const by = (e: TableEvent) => { g.t = apply(g.t, e); };
  const forests = g.t.players[1].zones.library.filter((i) => g.t.cards[i].defId === 'Forest').slice(0, 4);
  by({ type: 'move', seat: 1, iids: forests, to: 'battlefield' });
  by({ type: 'move', seat: 1, iids: [g.hand('Secret Library', 1)], to: 'library', where: 'top' });
  by({ type: 'move', seat: 1, iids: [g.hand('Secret Field', 1)], to: 'battlefield', faceDown: true });
  by({ type: 'move', seat: 1, iids: [g.hand('Secret Exile', 1)], to: 'exile', faceDown: true });
  by({ type: 'move', seat: 0, iids: [g.hand('Own Hidden', 0)], to: 'exile', faceDown: true, unseen: true });
  expect(g.t.activeSeat).toBe(1);
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Secret Morph', 1), info: { faceDown: 'morph' }, pay: { self: true } });
  expect(g.snap.stack.items).toHaveLength(1);
  return g;
}

const deckOf = (seat: number, g: LiveTable): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: Object.values(g.t.defs).filter((d) => Object.values(g.t.cards).some((c) => c.owner === seat && c.defId === d.id)).map((def) => ({ def, quantity: 1 })) });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('solo against the computer: the board gets the human seat\'s view', () => {
  it('useSeatView: no secret name in the state or the engine snapshot the board is given; own cards still there', () => {
    const g = planted();
    const catalog = buildCatalog([{ seat: 0, defs: Object.values(g.t.defs) }, { seat: 1, defs: Object.values(g.t.defs) }], {});
    const saved = { v: 1 as const, deckId: 'd0', savedAt: '', state: g.t, log: [] };
    const { result } = renderHook(() => {
      const solo = useGoldfish(deckOf(0, g), 'You', { deckId: 'd0', saved });
      const engine = useRulesEngine(solo, catalog);
      return { full: solo.state, ...useSeatView(engine.game, engine.rules, true) };
    });
    const given = JSON.stringify({ state: result.current.game.state, snap: result.current.rules?.snap });
    for (const name of SECRETS) expect(given).not.toContain(name);
    // The engine still has everything (the computer plays from it).
    for (const name of SECRETS) expect(JSON.stringify(result.current.full)).toContain(name);
    // The human's own hand and the computer's face-down permanent (as a face-down card) are there.
    const shown = result.current.game.state;
    expect(shown.players[0].zones.hand.some((i) => shown.defs[shown.cards[i]?.defId]?.name === 'Own Bear')).toBe(true);
    const field = g.t.players[1].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    expect(shown.cards[field].defId).toBe('hidden');
    expect(viewerName(shown, field)).not.toMatch(/Secret/);
    // "Add a missed trigger or ability…" (By hand…) on it lists no abilities (the engine's hook reads the whole game).
    expect(result.current.rules!.abilitiesOf(field)).toEqual([]);
    // Look at the top card / search: the human's own library cards are shown while the sheet is open, never the computer's.
    act(() => { void result.current.game.peek!({ top: 2 }); });
    const lib = result.current.game.state.players[0].zones.library;
    expect(result.current.game.state.cards[lib[0]]).toBeDefined();
    expect(result.current.game.state.cards[lib[2]]).toBeUndefined();
    expect(JSON.stringify(result.current.game.state)).not.toContain('Secret Library');
    act(() => { void result.current.game.peek!(null); });
    expect(result.current.game.state.cards[lib[0]]).toBeUndefined();
  });

  it('the board (GoldfishTable resuming the game) draws none of the secrets, nor its stack card peek', () => {
    const g = planted();
    const catalog = buildCatalog([{ seat: 0, defs: Object.values(g.t.defs) }, { seat: 1, defs: Object.values(g.t.defs) }], {});
    const saved = { v: 1 as const, deckId: 'd0', savedAt: '', state: g.t, log: [] };
    render(<GoldfishTable deck={deckOf(0, g)} playerName="You" onExit={() => {}} searchTokens={async () => []} catalog={catalog} persist={{ deckId: 'd0', saved }} />);
    const drawn = () => JSON.stringify(screen.toJSON());
    for (const name of SECRETS) expect(drawn()).not.toContain(name);
    // The computer's face-down spell: open its card from the line.
    const show = screen.queryByTestId('event-stack-item');
    if (show) {
      act(() => { fireEvent.press(show); });
      for (const name of SECRETS) expect(drawn()).not.toContain(name);
    }
  });
  it('UX-01: Mulligan and Shuffle from the board work against the computer (the view hides the own library)', () => {
    const g = new LiveTable(CARDS, [['Own Bear', 'Own Hidden', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'], ['Secret Hand']]);
    g.t = { ...g.t, phase: 'mulligan', turn: 0 }; // the opening hand, before anyone kept
    const catalog = buildCatalog([{ seat: 0, defs: Object.values(g.t.defs) }, { seat: 1, defs: Object.values(g.t.defs) }], {});
    const saved = { v: 1 as const, deckId: 'd0', savedAt: '', state: g.t, log: [] };
    const { result } = renderHook(() => {
      const solo = useGoldfish(deckOf(0, g), 'You', { deckId: 'd0', saved });
      const engine = useRulesEngine(solo, catalog);
      return { full: solo.state, ...useSeatView(engine.game, engine.rules, true) };
    });
    const seq = result.current.full.seq;
    // What the board sends: built from the view it is given, whose library is placeholders.
    let ok = false;
    act(() => { ok = result.current.game.dispatch(mulliganEvent(result.current.game.state, 0)); });
    expect(ok).toBe(true);
    expect(result.current.full.seq).toBeGreaterThan(seq);
    act(() => { ok = result.current.game.dispatch(shuffleEvent(result.current.game.state, 0)); });
    expect(ok).toBe(true);
    const all = [...result.current.full.players[0].zones.library, ...result.current.full.players[0].zones.hand];
    expect(all.every((i) => !!result.current.full.cards[i])).toBe(true);
  });
});
