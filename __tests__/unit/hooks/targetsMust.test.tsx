/**
 * The question sheet: a triggered ability's target has no "Take it back" row (603.3d), a spell's has; a limit on total
 * power shows its running total and holds Confirm; two of a name can't both be picked.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { QuestionPrompt } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { Question } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Bear: ['Creature — Bear', '', ['2', '2'], 2], Ogre: ['Creature — Ogre', '', ['4', '4'], 4] };

/** The prompt for a question of `kind`, as the engine sends it (`back`: a spell still being cast). */
function show(make: (g: LiveTable) => Question, pending: Record<string, unknown>) {
  const g = new LiveTable(CARDS, [['Bear', 'Bear', 'Ogre']]).put(0, 'Bear', 'Bear', 'Ogre');
  g.act({ kind: 'start' });
  const q = make(g);
  const snap = { ...g.snap, pending: { seat: 0, answers: [], text: q.text, ...pending }, private: { '0': { question: q } } } as unknown as RulesControls['snap'];
  const rules = { snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), showPeek: jest.fn(), reopenPrompt: jest.fn(), promptHidden: false, promptBlocked: false, promptNonce: 0, peek: null, abilitiesOf: () => [] } as unknown as RulesControls;
  render(<QuestionPrompt state={g.t} rules={rules} />);
  return { g, rules };
}
const creatures = (g: LiveTable) => [...g.field('Bear'), ...g.field('Ogre')];
const target = (min: number) => (g: LiveTable): Question => ({ kind: 'choose_objects', seat: 0, among: creatures(g), min, max: 1, text: 'Gabo: choose a target' });

it("a trigger's target: no \"Take it back\", and the sheet says why", () => {
  show(target(1), { kind: 'targets', itemId: 's1', slot: 't0' });
  expect(screen.queryByText('Take it back')).toBeNull();
  expect(screen.getByTestId('must-target').props.children).toMatch(/has to be chosen/);
});
it('with "up to one target" it says none may be chosen', () => {
  show(target(0), { kind: 'targets', itemId: 's1', slot: 't0' });
  expect(screen.queryByText('Take it back')).toBeNull();
  expect(screen.getByTestId('must-target').props.children).toMatch(/may choose none/);
});
it('a spell still being cast can be taken back', () => {
  const { rules } = show(target(1), { kind: 'targets', itemId: 's1', slot: 't0', back: { id: 's1', state: {}, undo: [] } });
  // (The row takes no press in its first moment: a double tap would hit it.)
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 1000);
  fireEvent.press(screen.getByText('Take it back'));
  clock.mockRestore();
  expect(screen.queryByTestId('must-target')).toBeNull();
  expect(rules.act).toHaveBeenCalledWith({ kind: 'cancel', seat: 0 });
});
it('a limit on total power: the running total, a card that would go over is refused', () => {
  const { g } = show((t) => ({ kind: 'choose_objects', seat: 0, among: creatures(t), min: 0, max: 3, keep: true, total: { stat: 'power', op: '<=', value: 4, of: { [t.field('Bear')[0]]: 2, [t.field('Bear')[1]]: 2, [t.field('Ogre')[0]]: 4 } }, text: 'Gabo: keep any number' }), { kind: 'resolve', itemId: 's1' });
  expect(screen.getByTestId('choice-total').props.children).toBe('Total power: 0 (4 or less)');
  fireEvent.press(screen.getByLabelText('Ogre'));
  expect(screen.getByTestId('choice-total').props.children).toBe('Total power: 4 (4 or less)');
  fireEvent.press(screen.getAllByLabelText(/^Bear/)[0]);
  expect(screen.getByTestId('choice-total').props.children).toBe('Total power: 4 (4 or less)');
  void g;
});
it('different names: the second of a name is greyed once the first is picked', () => {
  const { rules } = show((t) => ({ kind: 'choose_objects', seat: 0, among: creatures(t), min: 0, max: 3, distinct: { by: 'name', of: Object.fromEntries(creatures(t).map((i) => [i, t.t.defs[t.t.cards[i].defId].name])) }, text: 'Gabo: choose' }), { kind: 'resolve', itemId: 's1' });
  const bears = () => screen.getAllByRole('button', { name: 'Bear' }).filter((b) => b.props.accessibilityState?.selected !== undefined); // (not the large picture of the picked one)
  fireEvent.press(bears()[0]);
  expect(bears()[1].props.accessibilityState.disabled).toBe(true);
  fireEvent.press(bears()[1]);
  fireEvent.press(screen.getByText('Confirm (1)'));
  expect(rules.act).toHaveBeenCalledTimes(1);
});
