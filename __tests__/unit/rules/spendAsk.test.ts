/** What a player may spend out of more mana than a cost takes (118.3a), said as what is spent (rules/engine/manaLeft.ts, components/table/spendMana.ts). */
import { canTap, spendTotal, spentAnswer, surelySpent, tapped, willHave } from '../../../components/table/spendMana';
import { parseCost, type SnowPool } from '../../../rules/engine/mana';
import { leftovers, spendAsk } from '../../../rules/engine/manaLeft';

const ask = (pool: SnowPool, cost: string) => spendAsk(pool, leftovers(pool, parseCost(cost))!);

it('every way to pay is there as what it spends, and what stays is the pool without it', () => {
  const pool = { W: 1, U: 2, G: 1 }, all = leftovers(pool, parseCost('{2}'))!, s = spendAsk(pool, all);
  expect(s.have).toEqual([['W', 1], ['U', 2], ['G', 1]]);
  s.ways.forEach((w, i) => { const ids = s.have.flatMap(([k], j) => Array.from({ length: w[j] }, (_, n) => `${k}${n}`)); expect(willHave(s, ids)).toEqual(all[i]); expect(spentAnswer(s, ids)).toHaveLength(2); });
});
it('a coloured symbol only one mana can pay is tapped already; a colour that pays nothing cannot be', () => {
  const s = ask({ W: 1, U: 1, G: 1 }, '{1}{W}');
  expect(surelySpent(s)).toEqual(['W0']);
  expect(spendTotal(s, ['W0'])).toBe(2);
  const g = ask({ W: 1, U: 1, G: 2 }, '{G}{G/U}');
  expect(canTap(g, [], 'W0')).toBe(false);
  expect(tapped(g, surelySpent(g), 'W0')).toEqual(surelySpent(g));
});
it('one tap too many takes the place of the first one tapped', () => {
  const s = ask({ W: 1, U: 1, G: 1 }, '{2}');
  expect(tapped(s, ['W0', 'U0'], 'G0')).toEqual(['U0', 'G0']);
});
it('more ways than a list can hold are still tapped in one go', () => {
  const s = ask({ W: 3, U: 3, B: 3, R: 3, G: 3 }, '{4}');
  expect(s.ways.length).toBeGreaterThan(8);
  expect(spentAnswer(s, ['W0', 'U0', 'B0', 'R0'])).toEqual(['W', 'U', 'B', 'R']);
});
