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
import { cast, type CardSpec, type LiveTable, life, notes, printed, type Q, rec, table } from './liveZonesKit';

/** Answer with `answer` (undefined: the plain choice) and pass priority until `stop`; every question is logged in `asked`. */
function run(g: LiveTable, answer: (q: Q) => unknown, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 80; i++) {
    if (stop(g)) return g;
    const s = g.snap;
    if (s.pending) {
      const q = g.question!;
      asked.push(`${s.pending.seat}: ${q.text}`);
      let a = answer(q);
      if (a === undefined) a = q.kind === 'choose_objects' ? q.among.slice(0, q.min) : q.kind === 'choose_option' ? 0 : q.kind === 'divide' ? q.preset : true;
      g.act({ kind: 'answer', seat: s.pending.seat, answer: a as never });
      continue;
    }
    g.act({ kind: 'pass', seat: s.stack.priority ?? g.t.activeSeat });
  }
  throw new Error(`did not get there: ${g.t.step}`);
}
const stackEmpty = (g: LiveTable) => !g.snap.stack.items.length && !g.snap.pending;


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

describe('replace-02 · 616.1, 702.16e, 615.5: protection is one prevention effect among the others', () => {
  const CARDS: Record<string, CardSpec> = {
    Knight: ['Creature — Knight', 'Protection from red', ['2', '2'], 2],
    Squire: ['Creature — Knight', '', ['2', '2'], 2],
    Ward: ['Enchantment', '', undefined, 3],
    Pyro: ['Sorcery', 'Pyro deals 2 damage to each creature.'],
  };
  // Prevent damage to creatures you control; gain that much life.
  const records: Record<string, CardBehaviour> = {
    Ward: rec('Ward', [{ kind: 'replacement', effect: { kind: 'prevent', damageTo: { quantifier: 'a', noun: 'creature', controller: 'you' }, then: [{ kind: 'gain_life', who: 'you', amount: { ref: 'damage_prevented' } }] } }] as never),
  };
  const burn = (creature: string, pick: RegExp) => {
    const g = table(CARDS, [['Pyro'], [creature, 'Ward']], records);
    printed(g, 'Pyro', { colors: ['R'] } as never);
    g.put(1, creature, 'Ward');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    cast(g, 'Pyro', 0);
    run(g, (q) => (q.kind === 'choose_option' && /616\.1/.test(q.text) ? Math.max(0, q.options.findIndex((o) => pick.test(o))) : undefined), stackEmpty, asked);
    return { g, asked: asked.filter((a) => a.startsWith('1:') && /616\.1/.test(a)) };
  };
  it('replace-02: control: without protection the Ward prevents the 2 and its controller gains 2', () => {
    expect(life(burn('Squire', /Ward/).g)).toEqual([40, 42]);
  });
  it('replace-02: with protection from red too, the controller is asked; the Ward first gains 2', () => {
    const { g, asked } = burn('Knight', /Ward/);
    expect(asked).toHaveLength(1);
    expect(life(g)).toEqual([40, 42]);
  });
  it('replace-02: choosing protection first prevents it all and gains nothing, and says so', () => {
    const { g, asked } = burn('Knight', /protection/);
    expect(asked).toHaveLength(1);
    expect(life(g)).toEqual([40, 40]);
    expect(notes(g)).toMatch(/protection from red: 2 damage .*702\.16e/);
    expect(g.field('Knight', 1)).toHaveLength(1);
  });
});
