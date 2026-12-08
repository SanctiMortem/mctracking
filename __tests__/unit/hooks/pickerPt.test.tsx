/**
 * Beorn the Fierce (council record, matching its Oracle text) on the phone, solo and at a table:
 * the beginning-of-combat trigger goes on the stack and asks for its target (up to one creature you
 * control) through the phone's question; on resolution the creature gets a trample counter and
 * becomes a Bear (a "Bear" chip on the card; "Bear · from Beorn the Fierce" when tapped), Beorn's
 * "other Bears you control get +2/+2" shows in its P/T total and breakdown, and with three Bears
 * its controller draws two.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { FocusPanel } from '@/components/table/FocusPanel';
import { QuestionBody } from '@/components/table/RulesPanel';
import { iconLines, keywordIcons, typeChips } from '@/components/table/cardIcons';
import { ptOf } from '@/components/table/pt';
import type { RulesSnapshot } from '@/rules/engine/live';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const CARDS: Record<string, Spec> = {
  'Beorn the Fierce': ['Legendary Creature — Bear Shapeshifter Warrior', '{3}{G}{G}', ['6', '6']],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Elf: ['Creature — Elf', '{G}', ['1', '1'], ''],
};

it('choosing among permanents shows their power and toughness as they are now, like the board (not the printed ones)', () => {
  const g = new JudgeTable(CARDS, [{ battlefield: ['Beorn the Fierce', 'Bear', 'Elf'] }]);
  for (let i = 0; i < 6 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  const elf = g.field(0, 'Elf');
  g.answer([elf]);
  for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  const engine = { overlay: g.snap.overlay, behaviourOf: g.catalog.behaviourOf };
  // "Attack with which creatures?": the Elf is a 3/3 this turn, and the picker says so.
  render(<QuestionBody q={{ kind: 'choose_objects', seat: 0, among: [elf], min: 0, max: 1, text: 'Attack with which creatures?' }} state={g.t} answer={jest.fn()} engine={engine} />);
  expect(screen.getByLabelText('3/3')).toBeTruthy();
});
