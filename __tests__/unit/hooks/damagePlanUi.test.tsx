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

  it("Gabo's phone, before damage: the plan in lines", () => {
    const g = dividing();
    render(<CombatPanel state={g.t} behaviourOf={g.behaviourOf} />);
    expect(screen.getByText('⚔ Combat · you attack')).toBeTruthy();
    expect(screen.getByText('Before damage')).toBeTruthy();
    for (const l of ['Maw deals 2 to Bear', 'Maw: 2 tramples over to Ana', 'Unblocked: Kaalia deals 2 to Ana', 'Bear deals 2 to Maw']) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
  });

  it("Ana's phone: the same plan, 'you' for her", () => {
    const g = dividing();
    render(<CombatPanel state={anaView(g.t)} behaviourOf={g.behaviourOf} />);
    expect(screen.getByText('⚔ Combat · Gabo attacks')).toBeTruthy();
    expect(screen.getByText('Maw: 2 tramples over to you')).toBeTruthy();
    expect(screen.getByText('Unblocked: Kaalia deals 2 to you')).toBeTruthy();
  });

  it('after damage: what was dealt, with the division Gabo chose', () => {
    const g = dividing();
    g.act({ kind: 'answer', seat: 0, answer: [3, 3, 0] });
    expect(g.t.step).toBe('main2');
    render(<CombatPanel state={anaView(g.t)} behaviourOf={g.behaviourOf} />);
    expect(screen.getByText('⚔ Last combat')).toBeTruthy();
    expect(screen.getAllByText('Maw dealt 3 to Bear')).toHaveLength(2);
    expect(screen.getByText('Unblocked: Kaalia dealt 2 to you')).toBeTruthy();
    expect(screen.queryByText('Before damage')).toBeNull();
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
