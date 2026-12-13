/**
 * Table games: the phone that must act gets a bar just above its buttons ("Your priority: respond
 * or pass", with what waits) and the big button passes; the others read "Waiting for Ana…" in the
 * step line. A question whose sheet was closed shows in the same bar. Solo shows neither.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { CallBar, isCalled, RulesBar, TurnButtons } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string], Heal: ['Instant', 'You gain 5 life.'] as [string, string] };
const controls = (g: LiveTable, actFn = jest.fn()) => ({ snap: g.snap, act: actFn, catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), reopenPrompt: jest.fn(), promptHidden: false } as unknown as RulesControls);

describe('waiting indicators at a table', () => {
  it("the phone holding priority on an opponent's spell gets the bar; the big button passes", () => {
    const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 }); // Ana gets priority in Gabo's main 1
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1) }).act({ kind: 'pass', seat: 1 }); // her spell; priority to Gabo
    expect(g.snap.stack.priority).toBe(0);
    expect(isCalled(g.t, g.snap)).toBe(true);
    const pass = jest.fn();
    render(<><CallBar state={g.t} rules={controls(g, pass)} /><TurnButtons state={g.t} rules={controls(g, pass)} /></>);
    expect(screen.getByText('Your priority: respond or pass')).toBeTruthy();
    expect(screen.getByText(/Heal \(Ana\)/)).toBeTruthy();
    // No Respond button: playing a card is the response. Pass is the big button.
    expect(screen.queryByText('Respond')).toBeNull();
    fireEvent.press(screen.getByLabelText('Pass'));
    expect(pass).toHaveBeenCalledWith({ kind: 'pass', seat: 0 });
  });

  it('the other phones read "Waiting for Ana to pass" in the step line, and get no bar', () => {
    // Ana holds an instant, so passing to her is a real stop (no auto-pass).
    const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' }).act({ kind: 'pass', seat: 0 });
    render(<><RulesBar state={g.t} rules={controls(g)} onStack={() => {}} /><CallBar state={g.t} rules={controls(g)} /></>);
    expect(screen.getByText(/Waiting for Ana to pass/)).toBeTruthy();
    expect(screen.queryByText('Your priority: respond or pass')).toBeNull();
    expect(isCalled(g.t, g.snap)).toBe(false);
  });

  it('a question whose sheet was closed shows in the bar; a tap brings the sheet back', () => {
    const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' });
    const c = { ...controls(g), snap: { ...g.snap, pending: { kind: 'combat', seat: 0, text: 'Gabo: attack with which creatures?' } }, promptHidden: true } as unknown as RulesControls;
    render(<CallBar state={g.t} rules={c} />);
    fireEvent.press(screen.getByText('Gabo: attack with which creatures?'));
    expect(c.reopenPrompt).toHaveBeenCalled();
    expect(screen.getByText('Tap Answer to choose')).toBeTruthy();
  });

  it("the bar is there even when the sheet counts as shown (iOS can lose a Modal shown over another): a tap mounts it anew", () => {
    const g = new LiveTable(CARDS, [[], ['Heal']]).act({ kind: 'start' });
    const c = { ...controls(g), snap: { ...g.snap, pending: { kind: 'combat', seat: 0, text: 'Gabo: attack with which creatures?' } }, promptHidden: false } as unknown as RulesControls;
    render(<CallBar state={g.t} rules={c} />);
    fireEvent.press(screen.getByTestId('call-answer'));
    expect(c.reopenPrompt).toHaveBeenCalled();
  });

  it("your own spell at a table is no call to respond: no bar, the big button says Resolve in gold", () => {
    const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal') });
    expect(g.snap.stack.priority).toBe(0);
    expect(isCalled(g.t, g.snap)).toBe(false);
    render(<><CallBar state={g.t} rules={controls(g)} /><TurnButtons state={g.t} rules={controls(g)} /></>);
    expect(screen.queryByText('Your priority: respond or pass')).toBeNull();
    expect(screen.getByLabelText('Resolve')).toBeTruthy();
  });

  it('solo: neither shows', () => {
    const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
    render(<><RulesBar state={g.t} rules={controls(g)} onStack={() => {}} /><CallBar state={g.t} rules={controls(g)} /></>);
    expect(screen.queryByText(/Waiting for/)).toBeNull();
    expect(screen.queryByText(/respond or pass/)).toBeNull();
  });
});
