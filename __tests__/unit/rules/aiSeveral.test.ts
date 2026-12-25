/** Bot council: three opponents. Whom it attacks, when it stays home, attackers sent at two players, creatures that may not attack. */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability } from '@/rules/behaviour/types';
import { rec, table, type CardSpec } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Giant: ['Creature — Giant', '', ['6', '6'], 6, '{5}{G}'], Ogre: ['Creature — Ogre', '', ['5', '5'], 5, '{4}{G}'], Bear: ['Creature — Bear', '', ['4', '4'], 4, '{3}{G}'],
  Moat: ['Enchantment', '', undefined, 4, '{2}{W}{W}'],
};
const MOAT = rec('Moat', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' }, action: 'attack' } } as unknown as Ability]);

/** Seat 0's attack at its beginning of combat, as it says it: who goes for whom ('' for nobody). */
function attack(boards: string[][], lives: number[], tapped: string[] = []) {
  const g = table(CARDS, boards, { Moat: MOAT }, false);
  boards.forEach((b, seat) => { if (b.length) g.put(seat, ...b); });
  g.t = { ...g.t, cards: Object.fromEntries(Object.entries(g.t.cards).map(([k, c]) => [k, c.owner !== 0 && tapped.includes(g.t.defs[c.defId].name) ? { ...c, tapped: true } : c])), players: g.t.players.map((p) => ({ ...p, life: lives[p.seat] })) };
  g.act({ kind: 'start', flow: 'auto' });
  const me = new AiPlayer(0, g.behaviourOf);
  for (let i = 0; i < 8 && !/attack .*with which/i.test(g.question?.text ?? ''); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  const a = me.decide(viewFor(g.t, 0)) as { answer: string[] };
  return a.answer.length ? me.why : '';
}

describe('attacking with three opponents', () => {
  it('goes for the player with the board, not the one with nothing', () => {
    expect(attack([['Giant'], [], ['Ogre', 'Ogre', 'Ogre'], ['Bear']], [38, 34, 34, 34], ['Ogre', 'Bear'])).toMatch(/Giant.* at Cara$/);
  });
  it('sends an attacker at each of two players who both die to it', () => {
    const why = attack([['Giant', 'Ogre'], [], ['Bear'], []], [30, 5, 34, 5]);
    expect(why).toMatch(/Giant at Ana/);
    expect(why).toMatch(/Ogre at Dani/);
  });
  it('keeps its only blocker home at low life with an attacker to come from each of them', () => {
    expect(attack([['Giant'], ['Bear'], ['Bear'], ['Ogre']], [10, 30, 34, 33], ['Ogre'])).toBe('');
  });
});

it('one opponent: a swing back that a rule forbids is no reason to stay home', () => {
  expect(attack([['Giant'], ['Ogre', 'Ogre']], [9, 30], ['Ogre'])).toBe('');
  expect(attack([['Giant', 'Moat'], ['Ogre', 'Ogre']], [9, 30], ['Ogre'])).toMatch(/Giant/);
});
