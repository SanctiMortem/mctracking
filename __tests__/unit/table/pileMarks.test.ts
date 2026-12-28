/** A pile's mark counts what its creatures do, instead of saying the first one's for all (the lane and the board must agree). */
import { pileMarksOf, type CombatMark } from '@/components/table/combatMarks';

const at = (whom: string): CombatMark => ({ role: 'attacker', label: `→ ${whom}` });

it('five Goblins, three at you and two at Beto: the drawn card says both', () => {
  const groups = new Map([['g1', ['g1', 'g2', 'g3', 'g4', 'g5']]]);
  const marks = new Map<string, CombatMark>([['g1', at('you')], ['g2', at('you')], ['g3', at('you')], ['g4', at('Beto')], ['g5', at('Beto')]]);
  expect(pileMarksOf(groups, marks).get('g1')).toEqual({ role: 'attacker', label: '3 → you · 2 → Beto', pile: true });
});

it('some stay home: only those that attack are counted, even when the drawn card is not one of them', () => {
  const groups = new Map([['g1', ['g1', 'g2', 'g3']]]);
  expect(pileMarksOf(groups, new Map([['g2', at('Ana')], ['g3', at('Ana')]])).get('g1')).toEqual({ role: 'attacker', label: '2 → Ana', pile: true });
});

it('all of them the same, or a mark that already counts the pile: left as it is', () => {
  const groups = new Map([['g1', ['g1', 'g2']], ['b1', ['b1', 'b2']], ['one', ['one']]]);
  const marks = new Map<string, CombatMark>([['g1', at('you')], ['g2', at('you')], ['b1', { role: 'blocker', label: '2 free', pile: true }], ['one', at('you')]]);
  expect(pileMarksOf(groups, marks).size).toBe(0);
  expect(pileMarksOf(groups, undefined).size).toBe(0);
});
