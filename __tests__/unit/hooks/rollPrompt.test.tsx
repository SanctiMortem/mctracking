/**
 * The roll prompt: Roll → the die spins → the result stays on screen with what it makes → Continue
 * sends it to the engine. The engine's roll question says what the result feeds into.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import fs from 'node:fs';

import { RollBody } from '@/components/table/RulesPanel';
import { LiveTable } from '../rules/liveTable';

describe('rolling at the table', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the result and what it makes before continuing', () => {
    const answer = jest.fn();
    jest.spyOn(Math, 'random').mockReturnValue(0.65); // d20 → 14
    render(<RollBody sides={20} then="Treasure tokens" answer={answer} />);
    fireEvent.press(screen.getByText('Roll the d20'));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(screen.getByText('Rolled 14 → 14 Treasure tokens')).toBeTruthy();
    expect(answer).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('Continue'));
    expect(answer).toHaveBeenCalledWith(14);
    (Math.random as jest.Mock).mockRestore();
  });

  it('a coin shows heads or tails', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.1);
    render(<RollBody sides={2} answer={() => {}} />);
    fireEvent.press(screen.getByText('Flip the coin'));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(screen.getByText('Heads!')).toBeTruthy();
    (Math.random as jest.Mock).mockRestore();
  });

  it("Ancient Copper Dragon's trigger asks the roll and says it makes Treasures (council record)", () => {
    const R = JSON.parse(fs.readFileSync('rules/data/records.json', 'utf8')) as Record<string, { name: string; faces: unknown }>;
    const [id, r] = Object.entries(R).find(([, v]) => v.name === 'Ancient Copper Dragon')!;
    const g = new LiveTable({ Forest: ['Basic Land — Forest', ''], 'Ancient Copper Dragon': ['Creature — Elder Dragon', 'Flying', ['6', '5']] }, [['Ancient Copper Dragon']],
      { 'Ancient Copper Dragon': { oracleId: id, name: r.name, source: 'council', version: 1, schema: 1, faces: r.faces } as never }).put(0, 'Ancient Copper Dragon').act({ kind: 'start' });
    g.act({ kind: 'put_ability', seat: 0, iid: g.field('Ancient Copper Dragon')[0], index: 1 }).act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'roll', sides: 20, then: 'Treasure tokens' });
    g.act({ kind: 'answer', seat: 0, answer: 5 });
    expect(g.field('Treasure')).toHaveLength(5);
  });
});
