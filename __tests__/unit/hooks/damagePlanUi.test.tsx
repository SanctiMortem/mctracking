/**
 * The damage plan on every phone: after blocks, before damage, the lines of what will be dealt
 * ("you" on the defender's phone); after damage, what was dealt, until cleanup. The divide sheet:
 * steppers from the engine's division, Confirm only when it adds up and a trampler's blockers have
 * lethal first.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { fireEvent, render, screen } from '@testing-library/react-native';

import { CombatPanel } from '@/components/table/CombatPanel';
import { DivideBody } from '@/components/table/RulesPanel';
import { swapSeats } from '@/game/view';
import type { TableState } from '@/game';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import type { Question } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Maw: ['Creature — Dinosaur', 'Trample', ['6', '6']],
  Kaalia: ['Creature — Human', '', ['2', '2']],
  Bear: ['Creature — Bear', '', ['2', '2']],
};
const anaView = (t: TableState): TableState => { const s = swapSeats(t, 1, 0); return { ...s, rules: swapSnapshotSeats(snapshotOf(s)!, 1, 0) as unknown as TableState['rules'] }; };

/** Maw (trample) and Kaalia attack Ana; both Bears block Maw; Gabo is asked to divide. */
function dividing() {
  const g = new LiveTable(CARDS, [['Maw', 'Kaalia'], ['Bear', 'Bear']]).put(0, 'Maw', 'Kaalia').put(1, 'Bear', 'Bear').act({ kind: 'start' });
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'answer', seat: 0, answer: [...g.field('Maw'), ...g.field('Kaalia')] });
  g.act({ kind: 'answer', seat: 1, answer: g.field('Bear', 1) });
  while (g.question?.kind === 'choose_option' && g.question.seat === 1) g.act({ kind: 'answer', seat: 1, answer: 0 });
  expect(g.question?.kind).toBe('divide');
  return g;
}

describe('the damage plan, on every phone', () => {
  it('game over (Gabo, 2026-12-12): the last damage is a centred card above the table, its lines scroll, no fold', () => {
    const g = dividing();
    g.act({ kind: 'answer', seat: 0, answer: [3, 3, 0] });
    const flat = (st: unknown) => Object.assign({}, ...([st].flat(4).filter(Boolean) as object[]));
    const v = render(<CombatPanel state={g.t} behaviourOf={g.behaviourOf} over />);
    const wrap = flat(screen.getByTestId('combat-over').props.style);
    // Above the hand arc (25), the hand fan (30), the stack and the play feed: the highest layer on the table.
    expect(wrap.zIndex).toBeGreaterThan(30);
    expect([wrap.top, wrap.bottom, wrap.left, wrap.right]).toEqual([12, 12, 12, 12]);
    expect(screen.UNSAFE_getAllByType(require('react-native').ScrollView).length).toBe(1);
    expect(screen.queryByLabelText('Fold the combat display')).toBeNull();
    expect(screen.getByText('Dealt')).toBeTruthy();
    v.unmount();
    // During the game: top right (clear of the hand arc and commander at the bottom left), above them too.
    render(<CombatPanel state={g.t} behaviourOf={g.behaviourOf} />);
    const during = flat(screen.getByTestId('combat-panel').props.style);
    expect(during).toMatchObject({ right: 8, top: 8 });
    expect(during.zIndex).toBeGreaterThan(25);
  });

  const rows = () => screen.getAllByTestId('combat-row').map((r) => r.props.accessibilityLabel as string);
  const totals = () => screen.getAllByTestId('combat-total').map((r) => [r.props.children].flat(5).map((c: any) => (typeof c === 'string' ? c : c?.props?.children ?? '')).join(''));

  it("Gabo's phone, before damage: one row per attacker — whom, blocked by, damage each way — and Ana's life after", () => {
    const g = dividing();
    render(<CombatPanel state={g.t} behaviourOf={g.behaviourOf} />);
    expect(screen.getByText('⚔ Combat · you attack')).toBeTruthy();
    expect(screen.getByText('Before damage')).toBeTruthy();
    expect(rows()).toEqual(['Maw. Ana, blocked by Bear, Bear. deals 6, takes 4. Dies: Bear, Bear', 'Kaalia. Ana · unblocked. deals 2.']);
    expect(totals()).toEqual(['Ana · will take 4 · life 40 → 36']);
  });

  it("Ana's phone: the same table, 'you' for her", () => {
    const g = dividing();
    render(<CombatPanel state={anaView(g.t)} behaviourOf={g.behaviourOf} />);
    expect(screen.getByText('⚔ Combat · Gabo attacks')).toBeTruthy();
    expect(rows()[1]).toBe('Kaalia. you · unblocked. deals 2.');
    expect(totals()).toEqual(['you · will take 4 · life 40 → 36']);
  });

  it('after damage: what was dealt and what died (both Bears, gone from the board but still named)', () => {
    const g = dividing();
    g.act({ kind: 'answer', seat: 0, answer: [3, 3, 0] });
    expect(g.t.step).toBe('main2');
    render(<CombatPanel state={anaView(g.t)} behaviourOf={g.behaviourOf} />);
    expect(screen.getByText('⚔ Last combat · Gabo attacked you')).toBeTruthy();
    expect(screen.getByText('Dealt')).toBeTruthy();
    expect(rows()).toEqual(['Maw. you, blocked by Bear, Bear. deals 6, takes 4. Died: Bear, Bear', 'Kaalia. you · unblocked. deals 2. Died: —']);
    expect(screen.queryByText('Before damage')).toBeNull();
  });

  it("tapping a row opens that card's details; names wrap, never cut (no numberOfLines)", () => {
    const g = dividing();
    const onOpen = jest.fn();
    render(<CombatPanel state={g.t} behaviourOf={g.behaviourOf} onOpen={onOpen} />);
    fireEvent.press(screen.getAllByTestId('combat-row')[0]);
    expect(onOpen).toHaveBeenCalledWith(g.field('Maw')[0]);
    expect(screen.getByText('Tap a row to see the card')).toBeTruthy();
    for (const t of screen.UNSAFE_getAllByType(require('react-native').Text)) expect(t.props.numberOfLines).toBeUndefined();
  });

  it('the divide sheet: starts at the engine division; trample short blocks Confirm', () => {
    const g = dividing();
    const q = g.question as Extract<Question, { kind: 'divide' }>;
    const answer = jest.fn();
    render(<DivideBody q={q} answer={answer} />);
    expect(screen.getByText('All 6 assigned')).toBeTruthy();
    expect(screen.getByLabelText('Ana: 2')).toBeTruthy();
    // Take one off the first Bear and give it to Ana: short of lethal with damage past → can't confirm.
    fireEvent.press(screen.getAllByLabelText('Bear (2/2) minus 1')[0]);
    fireEvent.press(screen.getByLabelText('Ana plus 1'));
    expect(screen.getByText(/give each blocker lethal damage/)).toBeTruthy();
    fireEvent.press(screen.getByText('Deal combat damage'));
    expect(answer).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText('Ana minus 1'));
    fireEvent.press(screen.getAllByLabelText('Bear (2/2) plus 1')[0]);
    fireEvent.press(screen.getByText('Deal combat damage'));
    expect(answer).toHaveBeenCalledWith([2, 2, 2]);
  });
});
