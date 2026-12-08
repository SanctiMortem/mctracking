/**
 * A spell's total cost (601.2f): the mana cost, plus every increase (commander tax, "costs {2}
 * more"), minus every reduction, then "costs at least three". A reduction can take off what an
 * increase put on, whatever order the permanents entered in; a coloured reduction takes that colour
 * and the rest comes off the generic part (118.7c), unless the card reduces only coloured mana;
 * hybrid and X costs.
 *
 * Made-up cards; records given in the vocabulary of rules/behaviour/types.ts.
 */
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { spellCost } from '@/rules/engine/costs';
import { parseCost, partsText, payFromPool } from '@/rules/engine/mana';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const change = (delta: string, more: Record<string, unknown> = {}): Ability => ({ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell' }, delta, who: 'you', ...more } }) as Ability;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Mage: ['Creature — Wizard', '', ['2', '2'], 2, '{U}{R}'],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{R}'],
  Sprite: ['Creature — Faerie', '', ['1', '1'], 1, '{U}'],
  Chief: ['Legendary Creature — Elf', '', ['2', '2'], 2, '{1}{G}'],
  Hydra: ['Creature — Hydra', '', ['0', '0'], 2, '{X}{G}{G}'],
  Twin: ['Creature — Kithkin', '', ['2', '2'], 2, '{G/W}{G/W}'],
  Tax: ['Enchantment', ''],
  Helper: ['Artifact', ''],
  Prism: ['Artifact', ''],
  'Pure Prism': ['Artifact', ''],
  Sphere: ['Artifact', ''],
};
const RECORDS = {
  Tax: rec('Tax', [change('+{2}', { who: 'opponent' })]),
  Helper: rec('Helper', [change('-{2}')]),
  Prism: rec('Prism', [change('-{W}{U}{B}{R}{G}')]),
  'Pure Prism': rec('Pure Prism', [change('-{W}{U}{B}{R}{G}', { coloredOnly: true })]),
  Sphere: rec('Sphere', [change('', { who: 'any', minimum: 3 })]),
};
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const cost = (g: LiveTable, name: string, x = 0) => spellCost(view(g), g.behaviourOf, 0, g.hand(name), x)!;

describe('601.2f: increases, then reductions, then minimums', () => {
  it('a reduction takes off what an increase put on, whichever entered first', () => {
    // {U}{R} has no generic mana: +2 (an opponent's tax) then −2 is {U}{R} again, not {2}{U}{R}.
    for (const order of [['Helper', 'Tax'], ['Tax', 'Helper']]) {
      const g = new LiveTable(CARDS, [['Mage', 'Helper'], ['Tax']], RECORDS);
      for (const n of order) g.put(n === 'Tax' ? 1 : 0, n);
      g.act({ kind: 'start' });
      const c = cost(g, 'Mage');
      expect(partsText(c.parts)).toBe('{U}{R}');
      expect(c.lines).toEqual(['{U}{R}', '+ 2 (Tax)', '− 2 (Helper)', '= 2']);
    }
  });

  it('commander tax is an increase: a reduction takes it off too (903.8)', () => {
    const g = new LiveTable(CARDS, [['Chief', 'Helper'], []], RECORDS).put(0, 'Helper');
    const chief = g.hand('Chief');
    g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 0 ? { ...p, commanderCasts: { Chief: 1 }, zones: { ...p.zones, hand: p.zones.hand.filter((x) => x !== chief), command: [chief] } } : p)) };
    g.act({ kind: 'start' });
    const c = spellCost(view(g), g.behaviourOf, 0, chief)!;
    // {1}{G} + 2 − 2 = {1}{G}.
    expect(partsText(c.parts)).toBe('{1}{G}');
    expect(c.total).toBe(2);
  });

  it('a generic reduction never goes below the generic part', () => {
    const g = new LiveTable(CARDS, [['Sprite', 'Ogre', 'Helper'], []], RECORDS).put(0, 'Helper').act({ kind: 'start' });
    expect(partsText(cost(g, 'Sprite').parts)).toBe('{U}');
    expect(partsText(cost(g, 'Ogre').parts)).toBe('{1}{R}');
  });

  it('a coloured reduction takes its colours and the rest comes off the generic part (118.7c)', () => {
    const g = new LiveTable(CARDS, [['Ogre', 'Prism'], []], RECORDS).put(0, 'Prism').act({ kind: 'start' });
    // {3}{R} less {W}{U}{B}{R}{G}: the {R}, then four generic of the three there are.
    expect(cost(g, 'Ogre').total).toBe(0);
  });

  it('"reduces only the coloured mana you pay": the generic part stays', () => {
    const g = new LiveTable(CARDS, [['Ogre', 'Mage', 'Pure Prism'], []], RECORDS).put(0, 'Pure Prism').act({ kind: 'start' });
    expect(partsText(cost(g, 'Ogre').parts)).toBe('{3}');
    expect(cost(g, 'Mage').total).toBe(0);
  });

  it('"costs at least three" is applied last, as generic mana', () => {
    const g = new LiveTable(CARDS, [['Sprite', 'Ogre', 'Helper', 'Sphere'], []], RECORDS).put(0, 'Helper', 'Sphere').act({ kind: 'start' });
    expect(partsText(cost(g, 'Sprite').parts)).toBe('{2}{U}');
    // {3}{R} − 2 = {1}{R}, then up to three.
    expect(partsText(cost(g, 'Ogre').parts)).toBe('{2}{R}');
  });
});

describe('X, hybrid', () => {
  it('X counts in the total and a reduction takes generic mana off it', () => {
    const g = new LiveTable(CARDS, [['Hydra', 'Helper'], []], RECORDS).put(0, 'Helper').act({ kind: 'start' });
    expect(partsText(cost(g, 'Hydra', 5).parts)).toBe('{3}{G}{G}');
    expect(partsText(cost(g, 'Hydra', 1).parts)).toBe('{G}{G}');
  });

  it('a hybrid symbol is paid by either colour, not by a third', () => {
    const c = parseCost('{G/W}{G/W}');
    expect(payFromPool({ G: 1, W: 1 }, c)).toEqual({});
    expect(payFromPool({ G: 2 }, c)).toEqual({});
    expect(payFromPool({ G: 1, U: 1 }, c)).toBeNull();
    // {2/G}: a green, or two of anything.
    expect(payFromPool({ U: 2 }, parseCost('{2/G}'))).toEqual({});
    expect(payFromPool({ U: 1 }, parseCost('{2/G}'))).toBeNull();
  });

  it('a hybrid spell cast with a Forest and a Plains-like source is covered', () => {
    const g = new LiveTable({ ...CARDS, Plains: ['Basic Land — Plains', '({T}: Add {W}.)'] }, [['Twin', 'Forest', 'Plains'], []], RECORDS).put(0, 'Forest', 'Plains').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Twin'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }, { iid: g.field('Plains')[0], index: 0 }] } });
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
    expect(g.snap.pool?.['0'] ?? {}).toEqual({});
  });
});

describe("a cost counted on the table: life equal to the colours of your commanders' identity (903.4)", () => {
  const CARDS2: Record<string, CardSpec> = {
    ...CARDS,
    Chamber: ['Land', "{T}: Add {C}.\n{3}, {T}, Pay life equal to the number of colors in your commanders' color identity: Draw a card."],
    Captain: ['Legendary Creature — Human', '{R}: This creature gets +1/+0 until end of turn.', ['2', '2'], 2, '{1}{W}'],
  };
  it('a white commander with a red ability: 2 life, not asked', () => {
    const g = new LiveTable(CARDS2, [['Chamber', 'Captain'], []]).put(0, 'Chamber');
    const cap = g.hand('Captain');
    g.t = { ...g.t, cards: { ...g.t.cards, [cap]: { ...g.t.cards[cap], commander: true } } };
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Chamber')[0], index: 1, pay: { self: true } });
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.players[0].life).toBe(38);
    expect(g.snap.notes.join(' ')).not.toMatch(/by hand/);
    expect(g.stackNames()).toEqual(['Chamber']);
  });
});
