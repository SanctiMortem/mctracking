/**
 * Seat 0's phone at a table game with the engine on, for __tests__/unit/table/suspects: the real board on the state the
 * server would send it, and what the phone sends really happens at the table. (Mock what needs the native side in the test.)
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { type BoardGame, TableBoard } from '@/components/table/GoldfishTable';
import type { TableState } from '@/game/types';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import type { RulesAction } from '@/rules/engine/live';
import type { JudgeTable } from '../unit/rules/judgeSimTable';

const DECK = { name: 'D', commanders: [] };
const none = async () => [];
const nop = () => {};
const yes = () => true;
const LOG: BoardGame['log'] = [];

export function suspectPhone(t: JudgeTable) {
  const seen = () => JSON.parse(JSON.stringify(t.view(0))) as TableState;
  let state = seen();
  const sent: RulesAction[] = [];
  const line = { cut: false };
  let again = nop;
  const fromPhone = (action: RulesAction): boolean => {
    sent.push(action);
    // (The line is cut: what the phone would send is written down and nothing happens.)
    if (line.cut) return false;
    const no = t.refusal(0, action);
    if (no) return false;
    state = seen();
    again();
    return true;
  };
  function Phone() {
    const game: BoardGame = { state, log: LOG, canUndo: false, undo: nop, dispatch: yes, rules: fromPhone };
    const { game: wrapped, rules } = useRulesEngine(game, t.catalog);
    return <TableBoard game={wrapped} deck={DECK} onExit={nop} searchTokens={none} rules={rules} />;
  }
  const s = render(<Phone />);
  again = () => s.rerender(<Phone />);
  return {
    t, sent, line,
    async settle(width = 390, height = 640) { await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height, width, x: 0, y: 0 } } }); },
    /** Something done at the table by anybody, as this phone hears of it. */
    say(seat: number, action: RulesAction) { act(() => { t.act(seat, action); state = seen(); again(); }); },
    /** Everybody passes and answers with nothing (or as `answer` says) until `there`. */
    until(there: () => boolean, answer: () => unknown = () => []) {
      for (let i = 0; i < 40 && !there(); i++) {
        const q = t.snap.pending, p = t.snap.stack.priority;
        if (q) this.say(q.seat, { kind: 'answer', seat: q.seat, answer: answer() } as RulesAction);
        else if (p !== null) this.say(p, { kind: 'pass', seat: p } as RulesAction);
        else break;
      }
      if (!there()) throw new Error(`Never got there: ${JSON.stringify(t.snap.pending)}`);
    },
    /** Whose creature question it is: seat 0 is asked who attacks. */
    askAttackers() {
      this.say(0, { kind: 'advance', seat: 0, until: 'declare_attackers' } as RulesAction);
      this.until(() => t.snap.pending?.kind === 'combat' && t.snap.pending.seat === 0);
    },
  };
}

const keyOf = (n: ReturnType<typeof screen.getByTestId>) => String(n.props.testID ?? n.props.accessibilityLabel ?? '');
/**
 * Presses, one after the other, every button that is on the screen now (but those `skip` names), until `done`: the name of
 * the one that did it, or null: none of them does.
 */
export function pressUntil(done: () => boolean, skip: RegExp): { by: string | null; tried: string[] } {
  const say = (n: ReturnType<typeof screen.getByTestId>) => { const words = (x: unknown): string => (typeof x === 'string' ? x : Array.isArray(x) ? x.map(words).join('') : x && typeof x === 'object' && 'children' in x ? words((x as { children: unknown }).children) : ''); return keyOf(n) || words(n.children as unknown); };
  const names = [...new Set(screen.getAllByRole('button').map(say))].filter((x) => x && !skip.test(x));
  const tried: string[] = [];
  for (const name of names) {
    const at = screen.queryAllByRole('button').find((n) => say(n) === name);
    if (!at) continue;
    tried.push(name);
    fireEvent.press(at);
    if (done()) return { by: name, tried };
  }
  return { by: null, tried };
}
