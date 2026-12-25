/**
 * Questions are never lost behind a closing board sheet (A-14), and the plain answers on the table cover
 * "pay or not" and numbers (A-15). Made-up cards; questions built as the engine sends them.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { PROMPT_SHOW_MS, QuestionPrompt } from '@/components/table/RulesPanel';
import { sheetHolds, useSheetSettle } from '@/components/table/sheetSettle';
import { SHEET_SETTLE_MS, type RulesControls } from '@/hooks/useRulesEngine';
import type { Question } from '@/rules/stack/resolve';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string] };

function asking(q: Question) {
  const g = new LiveTable(CARDS, [[]]);
  g.act({ kind: 'start' });
  const snap = { ...g.snap, pending: { kind: 'step', seat: 0, answers: [], text: q.text }, private: { '0': { question: q } } } as unknown as RulesControls['snap'];
  const rules = { snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), showPeek: jest.fn(), reopenPrompt: jest.fn(), promptHidden: false, promptBlocked: false, promptNonce: 0, peek: null, abilitiesOf: () => [] } as unknown as RulesControls;
  return { g, rules };
}

describe('a board sheet closing holds the question back (A-14)', () => {
  it('holds a question that appears as the sheet closes, never one already up, never while nothing closed', () => {
    expect(sheetHolds(1000, false, 900, 950)).toBe(true); // asked just after the close
    expect(sheetHolds(1000, false, 900, 600)).toBe(true); // asked in the same moment (just before the close)
    expect(sheetHolds(1000, false, 900, 100)).toBe(false); // up long before: left alone
    expect(sheetHolds(900 + SHEET_SETTLE_MS + 1, false, 900, 950)).toBe(false); // settled
    expect(sheetHolds(1000, true, 900, 950)).toBe(false); // the sheet is open: nothing is closing
    expect(sheetHolds(1000, false, -Infinity, 950)).toBe(false);
  });

  it('the hook: the zone browser closes in the same render the question arrives; it shows once the close settled', () => {
    jest.useFakeTimers();
    const { result, rerender } = renderHook(({ open, q }: { open: boolean; q: string | null }) => useSheetSettle(open, q), { initialProps: { open: true, q: null as string | null } });
    expect(result.current).toBe(false);
    rerender({ open: false, q: 'targets|Choose a target' });
    expect(result.current).toBe(true);
    act(() => { jest.advanceTimersByTime(SHEET_SETTLE_MS + 50); });
    expect(result.current).toBe(false);
    jest.useRealTimers();
  });

  it('QuestionPrompt held: the sheet is not presented', () => {
    const { g, rules } = asking({ kind: 'may', seat: 0, text: 'Draw a card?' });
    const v = render(<QuestionPrompt state={g.t} rules={rules} held />);
    expect(screen.queryByText('Yes')).toBeNull();
    v.rerender(<QuestionPrompt state={g.t} rules={rules} />);
    expect(screen.getByText('Yes')).toBeTruthy();
  });
});

describe('the plain answers on the table (A-15)', () => {
  /** Answer pressed twice while the sheet should be up: the list on the table. */
  function plain(q: Question) {
    jest.useFakeTimers();
    const { g, rules } = asking(q);
    const v = render(<QuestionPrompt state={g.t} rules={rules} />);
    act(() => { jest.advanceTimersByTime(PROMPT_SHOW_MS + 10); });
    v.rerender(<QuestionPrompt state={g.t} rules={{ ...rules, promptNonce: 1 }} />);
    act(() => { jest.advanceTimersByTime(PROMPT_SHOW_MS + 10); });
    v.rerender(<QuestionPrompt state={g.t} rules={{ ...rules, promptNonce: 2 }} />);
    expect(screen.getByTestId('plain-answers')).toBeTruthy();
    jest.useRealTimers();
    return rules;
  }

  it('pay: Pay {2}{B} and Don\'t pay', () => {
    const rules = plain({ kind: 'pay', seat: 0, costs: '{2}{B}', text: 'Kick it?' });
    fireEvent.press(screen.getByLabelText('Pay {2}{B}'));
    expect(rules.act).toHaveBeenLastCalledWith({ kind: 'answer', seat: 0, answer: true });
    fireEvent.press(screen.getByText("Don't pay"));
    expect(rules.act).toHaveBeenLastCalledWith({ kind: 'answer', seat: 0, answer: false });
  });

  it('number: a stepper and OK', () => {
    const rules = plain({ kind: 'number', seat: 0, text: 'What was X?' });
    expect(screen.getByTestId('plain-number')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Plus 1'));
    fireEvent.press(screen.getByLabelText('Plus 1'));
    fireEvent.press(screen.getByLabelText('Plus 1'));
    fireEvent.press(screen.getByLabelText('Minus 1'));
    fireEvent.press(screen.getByText('OK · 2'));
    expect(rules.act).toHaveBeenLastCalledWith({ kind: 'answer', seat: 0, answer: 2 });
  });
});
