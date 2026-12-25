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

for (const solo of [true, false]) {
  it(`${solo ? 'solo' : 'at a table'}: target prompt, then a Bear chip, +2/+2 in the P/T, trample, and two cards drawn`, () => {
    const g = new JudgeTable(CARDS, solo ? [{ battlefield: ['Beorn the Fierce', 'Bear', 'Elf'] }] : [{ battlefield: ['Beorn the Fierce', 'Bear', 'Elf'] }, {}]);
    const hand = g.t.players[0].zones.hand.length;
    for (let i = 0; i < 6 && !g.question; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    // The trigger is on the stack and Gabo's phone asks for its target.
    const view = g.view(0);
    expect((view.rules as unknown as RulesSnapshot).stack.items.map((i) => i.source.name)).toEqual(['Beorn the Fierce']);
    const q = (view.rules as unknown as RulesSnapshot).private['0'].question;
    const answer = jest.fn();
    render(<QuestionBody q={q!} state={view} answer={answer} />);
    fireEvent.press(screen.getByRole('button', { name: 'Elf' }));
    fireEvent.press(screen.getByText('Confirm (1)'));
    const elf = g.field(0, 'Elf');
    expect(answer).toHaveBeenCalledWith([elf]);
    g.answer([elf]);
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    // Three Bears (Beorn, the Bear, the Elf now): two cards.
    expect(g.t.players[0].zones.hand.length - hand).toBe(2);
    // The card face on the phone: a Bear chip, the total 3/3 (1/1 +2/+2), trample from the counter.
    const engine = { overlay: g.snap.overlay, behaviourOf: g.catalog.behaviourOf };
    const pt = ptOf(g.t, elf, engine)!;
    expect([pt.power, pt.toughness, pt.tone]).toEqual([3, 3, 'up']);
    expect(pt.lines).toEqual(['printed 1/1', '+2/+2 from Beorn the Fierce', '= 3/3']);
    render(<BoardCard def={g.t.defs[g.t.cards[elf].defId]} card={g.t.cards[elf]} width={90} pt={pt} keywords={keywordIcons(g.t, elf, engine)} types={typeChips(g.t, elf, engine)} />);
    expect(screen.getByLabelText('Elf is also: Bear')).toBeTruthy();
    expect(screen.getByLabelText('3/3')).toBeTruthy();
    expect(screen.getByLabelText('Elf: Trample')).toBeTruthy();
    // Tapping it lists where things came from.
    render(<FocusPanel state={g.t} iid={elf} mySeat={0} locked={false} maxHeight={600} dispatch={() => true} onFocus={() => {}} onMore={() => {}} onCounters={() => {}} ptLines={() => pt.lines} iconLines={(iid) => iconLines(g.t, iid, engine)} />);
    expect(screen.getByText('Bear · from Beorn the Fierce')).toBeTruthy();
    expect(screen.getByText('+2/+2 from Beorn the Fierce')).toBeTruthy();
  });
}
