/**
 * Judges' council 2026-12-24, area "replace" (replacement and prevention effects, CR 614–616), with made-up
 * cards whose records copy the council records' shapes (no card text here):
 *  - replace-01 615.7: a numbered shield hit by several sources at once: the shielded player splits it.
 *  - replace-02 616.1 / 702.16e: protection is one more prevention effect the affected player may order.
 *  - replace-03 616.1: a regeneration shield and umbra armor on the same destruction: its controller chooses.
 *  - replace-04 614.1a / 701.36a: populate under a token doubler.
 *  - replace-05 615.7: a shield is used up by damage outside a resolution or combat (mana abilities, dealt-back damage).
 *  - replace-06/07/08 614.1a: "instead" on milling, on proliferating, on entering (Mox Diamond's shape).
 *  - replace-X01 614.12 / 616.1f: "enter untapped" from one permanent doesn't stop another's "enters with counters".
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { type CardSpec, rec, table } from './liveZonesKit';

describe('replace-X01 · 614.12, 616.1f: entry replacements from several permanents all apply', () => {
  const CARDS: Record<string, CardSpec> = {
    Arbor: ['Land Creature — Forest Dryad', '', ['1', '1']],
    Delver: ['Enchantment', '', undefined, 3],
    Weaver: ['Legendary Creature — Elf Noble', '', ['2', '2'], 2],
  };
  const records: Record<string, CardBehaviour> = {
    // Spelunking's shape: lands you control enter untapped.
    Delver: rec('Delver', [{ kind: 'replacement', effect: { kind: 'enters_untapped', what: { quantifier: 'each', types: ['land'], controller: 'you' } } }] as never),
    // Arwen's shape: each other creature you control enters with +1/+1 counters equal to this one's toughness.
    Weaver: rec('Weaver', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', what: { quantifier: 'another_each', controller: 'you', types: ['creature'] }, counter: '+1/+1', amount: { stat: 'toughness', of: { quantifier: 'this' } } } }] as never),
  };
  for (const order of [['Delver', 'Weaver'], ['Weaver', 'Delver']]) {
    it(`replace-X01: a land creature enters untapped with the counters, ${order.join(' before ')}`, () => {
      const g = table(CARDS, [[...order, 'Arbor'], []], records);
      g.put(0, ...order);
      g.act({ kind: 'start' });
      g.act({ kind: 'play_land', seat: 0, iid: g.hand('Arbor') } as never);
      const arbor = g.field('Arbor')[0];
      expect(g.t.cards[arbor].tapped).toBe(false);
      expect(g.t.cards[arbor].counters['+1/+1']).toBe(2);
    });
  }
});
