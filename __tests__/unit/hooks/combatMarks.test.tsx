/**
 * Combat on every phone (rules engine on): once attackers are declared they are framed in red with
 * whom they attack — on the board (yours and the one you watch) and in the opponents' strip — and
 * blockers show what they block, on the attacker's phone too.
 */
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
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { render, screen } from '@testing-library/react-native';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { BoardCard } from '@/components/table/BoardCard';
import { sickCreatures } from '@/components/table/combatMarks';
import { swapSeats } from '@/game/view';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import type { TableState } from '@/game';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Cobra: ['Creature — Snake', '', ['3', '3']],
  Squire: ['Creature — Human', '', ['1', '1']],
  Heal: ['Instant', 'You gain 5 life.', undefined, 1, '{G}'],
};
const gameOf = (t: TableState): BoardGame => ({ state: t, log: [], canUndo: false, dispatch: () => true, undo: () => {} });
const board = (t: TableState) => render(<TableBoard game={gameOf(t)} deck={{ name: 'D', commanders: [] }} onExit={() => {}} searchTokens={async () => []} />);
/** Ana's phone: she is seat 0, the engine's snapshot in her numbering too (useSharedTable). */
const anaView = (t: TableState): TableState => { const s = swapSeats(t, 1, 0); return { ...s, rules: swapSnapshotSeats(snapshotOf(s)!, 1, 0) as unknown as TableState['rules'] }; };

/** Gabo attacks Ana with Cobra; Ana is being asked for blockers. */
function attacking() {
  const g = new LiveTable(CARDS, [['Cobra'], ['Squire']]).put(0, 'Cobra').put(1, 'Squire').act({ kind: 'start' });
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'answer', seat: 0, answer: g.field('Cobra') });
  return g;
}

describe('attackers in red', () => {
  it("Gabo's phone: Cobra framed in red, attacking Ana", () => {
    const g = attacking();
    board(g.t);
    expect(screen.getByLabelText('Cobra: attacking, → Ana')).toBeTruthy();
  });

  it("Ana's phone: Cobra attacks you, on the board and in Gabo's strip card", () => {
    const g = attacking();
    const ana = anaView(g.t);
    board(ana);
    expect(screen.getByLabelText('Cobra: attacking, → you')).toBeTruthy();
    render(<OpponentStrip state={ana} mySeat={1} connected={[0, 1]} />);
    expect(screen.getByText('⚔ Attacking: Cobra → you')).toBeTruthy();
  });

  it('after combat the red is gone', () => {
    const g = attacking();
    g.act({ kind: 'answer', seat: 1, answer: [] });
    expect(g.t.step).toBe('main2');
    board(g.t);
    expect(screen.queryByLabelText(/attacking/)).toBeNull();
  });
});

describe('blocks seen by everyone', () => {
  /** Ana blocks Cobra with the Squire and holds Heal with a Forest up: she gets priority after blocks. */
  function blocked() {
    const g = new LiveTable(CARDS, [['Cobra'], ['Squire', 'Heal', 'Forest']]).put(0, 'Cobra').put(1, 'Squire', 'Forest').act({ kind: 'start' });
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Cobra') });
    // 508.2: Ana (holding Heal) gets priority after attackers are declared; she passes.
    expect(g.t.step).toBe('declare_attackers');
    expect(g.snap.stack.priority).toBe(1);
    for (let i = 0; i < 4 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    g.act({ kind: 'answer', seat: 1, answer: g.field('Squire', 1) });
    return g;
  }

  it("the attacker's phone shows who blocks: Cobra 'Blocked by Squire', the Squire 'Blocking Cobra'", () => {
    const g = blocked();
    expect(g.t.step).toBe('declare_blockers');
    expect(g.snap.stack.priority).toBe(1);
    board(g.t);
    expect(screen.getByLabelText('Cobra: attacking, Blocked by Squire')).toBeTruthy();
    expect(screen.getByLabelText('Squire: Blocking Cobra')).toBeTruthy();
  });

  it("the attacker's strip card on Ana's phone, and Ana's on Gabo's", () => {
    const g = blocked();
    render(<OpponentStrip state={g.t} mySeat={0} connected={[0, 1]} />);
    expect(screen.getByText('🛡 Blocking: Squire → Cobra')).toBeTruthy();
    const ana = anaView(g.t);
    render(<OpponentStrip state={ana} mySeat={1} connected={[0, 1]} />);
    expect(screen.getByText('⚔ Attacking: Cobra → you')).toBeTruthy();
  });
});

describe('summoning sick, shown subtly', () => {
  const SICK: Record<string, CardSpec> = { ...CARDS, Elves: ['Creature — Elf', '', ['1', '1']], Rusher: ['Creature — Goblin', 'Haste', ['1', '1']] };
  it("a creature that entered this turn is marked 'zZ' on every phone; one with haste and old ones aren't", () => {
    const g = new LiveTable(SICK, [['Cobra', 'Elves', 'Rusher'], []]).put(0, 'Cobra').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Elves'), g.hand('Rusher')], to: 'battlefield' }] });
    const names = (t: TableState) => [...sickCreatures(t, g.behaviourOf)].map((i) => t.defs[t.cards[i].defId].name);
    expect(names(g.t)).toEqual(['Elves']);
    expect(names(anaView(g.t))).toEqual(['Elves']);
    const elves = g.field('Elves')[0];
    render(<BoardCard def={g.t.defs[g.t.cards[elves].defId]} card={g.t.cards[elves]} width={80} sick />);
    expect(screen.getByLabelText("Elves: summoning sick, can't attack or tap yet")).toBeTruthy();
    expect(screen.getByText('zZ')).toBeTruthy();
  });

  it("on Gabo's next turn the mark is gone", () => {
    const g = new LiveTable(SICK, [['Elves'], []]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Elves')], to: 'battlefield' }] });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(sickCreatures(g.t, g.behaviourOf).size).toBe(1); // Ana's turn: still Gabo's most recent turn
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    expect(g.t.activeSeat).toBe(0);
    expect(sickCreatures(g.t, g.behaviourOf).size).toBe(0);
  });
});
