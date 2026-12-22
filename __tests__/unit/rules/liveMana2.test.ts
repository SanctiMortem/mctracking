/**
 * Mana colours at the live table (106): "three mana of any one color" is one colour; a filter land
 * gives only its two colours, in any split; "{R}{R} or {G}{G}" is one of the two in full; mana tied
 * to what it may pay for (106.6) pays only for that and gives the spell what it says; mana that
 * stays as steps end; mana for another player; doublers and "add one additional mana"; lands that
 * make what other lands could; the commander's identity; {C}; Phyrexian mana; ward with a cost
 * that isn't mana.
 *
 * Made-up cards: read by the reader, or given as records in the vocabulary of rules/behaviour/types.ts.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { payFromPool, parseCost } from '@/rules/engine/mana';
import RECORDS from '@/rules/data/records.json';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const tapFor = (effects: Effect[]): Ability => ({ kind: 'activated', costs: [{ kind: 'tap' }], effects, isManaAbility: true });
const mana = (more: Record<string, unknown>): Effect => ({ kind: 'add_mana', produces: [], ...more }) as Effect;

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Island: ['Basic Land — Island', '({T}: Add {U}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Drake: ['Creature — Drake', 'Flying', ['2', '2'], 3, '{U}{U}{U}'],
  Mage: ['Creature — Wizard', '', ['2', '2'], 2, '{U}{R}'],
  Bolt: ['Instant', 'Bolt deals 3 damage to any target.', undefined, 1, '{R}'],
  Murder: ['Instant', 'Destroy target creature.', undefined, 3, '{1}{B}{B}'],
  Cancel: ['Instant', 'Counter target spell.', undefined, 3, '{1}{U}{U}'],
};
const pool = (g: LiveTable, seat = 0) => g.snap.pool?.[String(seat)] ?? {};
const tied = (g: LiveTable, seat = 0) => g.snap.tied?.[String(seat)] ?? [];
const notes = (g: LiveTable) => g.snap.notes.join('\n');
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}

describe('"N mana of any one color" (106.1b)', () => {
  const CARDS = { ...BASE, 'Lotus Meadow': ['Land', '{T}: Add three mana of any one color.'] as CardSpec };
  const setup = () => new LiveTable(CARDS, [['Lotus Meadow', 'Drake', 'Mage'], []]).put(0, 'Lotus Meadow').act({ kind: 'start' });

  it('the reader reads it as one colour', () => {
    const a = setup().behaviourOf('Lotus Meadow')!.faces[0].abilities[0];
    expect(a.kind === 'activated' && a.effects[0]).toMatchObject({ kind: 'add_mana', amount: 3, choice: 'any_one_color' });
  });

  it('the council records of the cards that say "any one color" are recorded so (night-002)', () => {
    const byName = new Map(Object.values(RECORDS as unknown as Record<string, { name: string; faces: unknown }>).map((r) => [r.name, JSON.stringify(r.faces)]));
    for (const name of ['Lotus Field', 'Goldspan Dragon', 'Command Chair', 'Wirewood Channeler', 'Branch of Vitu-Ghazi', 'Zaxara, the Exemplary']) {
      expect(byName.get(name)).toContain('"any_one_color"');
      expect(byName.get(name)).not.toContain('"any_color"');
    }
  });

  it('with the colour named on the sheet: three of that colour', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Lotus Meadow')[0], index: 0, color: 'U' });
    expect(pool(g)).toEqual({ U: 3 });
  });

  it('with no colour named it is asked, and the answer is the colour of all three', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Lotus Meadow')[0], index: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['{W}{W}{W}', '{U}{U}{U}', '{B}{B}{B}', '{R}{R}{R}', '{G}{G}{G}'] });
    expect(pool(g)).toEqual({});
    g.act({ kind: 'answer', seat: 0, answer: 3 });
    expect(pool(g)).toEqual({ R: 3 });
    // Three red don't pay {U}{R}.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mage') });
    expect(notes(g)).toMatch(/doesn't cover/);
  });

  it('tapped to pay with no colour named: the colour the cost needs', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Drake'), pay: { sources: [{ iid: g.field('Lotus Meadow')[0], index: 0 }] } });
    expect(notes(g)).not.toMatch(/doesn't cover/);
    expect(pool(g)).toEqual({});
  });
});

describe('a filter land: two mana in any combination of its two colours', () => {
  const CARDS = { ...BASE, Bluffs: ['Land', '{T}: Add {U}{U}, {U}{R}, or {R}{R}.'] as CardSpec };
  const setup = () => new LiveTable(CARDS, [['Bluffs', 'Mage', 'Bear'], []]).put(0, 'Bluffs').act({ kind: 'start' });

  it('asks which of the three, and gives exactly that', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Bluffs')[0], index: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['{U}{U}', '{U}{R}', '{R}{R}'] });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    expect(pool(g)).toEqual({ U: 1, R: 1 });
  });

  it('tapped to pay {U}{R}: one of each, nothing asked', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mage'), pay: { sources: [{ iid: g.field('Bluffs')[0], index: 0 }] } });
    expect(g.snap.pending).toBeUndefined();
    expect(notes(g)).not.toMatch(/doesn't cover/);
    expect(pool(g)).toEqual({});
  });

  it("it never makes green: {1}{G} isn't covered", () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { sources: [{ iid: g.field('Bluffs')[0], index: 0 }] } });
    expect(notes(g)).toMatch(/doesn't cover/);
    expect(pool(g).G).toBeUndefined();
    expect(pool(g).any).toBeUndefined();
  });
});

describe('"{R}{R} or {G}{G}": one of the listed results in full', () => {
  const CARDS = { ...BASE, Grotto: ['Land', ''] as CardSpec };
  const records = { Grotto: rec('Grotto', [tapFor([mana({ produces: ['{R}{R}', '{G}{G}'], choice: 'one_of' })])]) };
  it('asks which, and adds both symbols', () => {
    const g = new LiveTable(CARDS, [['Grotto'], []], records).put(0, 'Grotto').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Grotto')[0], index: 0 });
    expect(g.question).toMatchObject({ options: ['{R}{R}', '{G}{G}'] });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    expect(pool(g)).toEqual({ G: 2 });
  });
});

describe('mana tied to what it may pay for (106.6)', () => {
  const CARDS = { ...BASE, Cavern: ['Land', ''] as CardSpec, Heirloom: ['Artifact', '{T}: Add {G}. Spend this mana only to cast creature spells.'] as CardSpec, Growth: ['Sorcery', 'Draw a card.', undefined, 1, '{G}'] as CardSpec };
  const records = {
    Cavern: rec('Cavern', [tapFor([mana({ amount: 1, choice: 'any_color', spendOn: [{ quantifier: 'a', noun: 'spell', types: ['creature'] }], grantsSpell: { cantBeCountered: true } })])]),
  };
  const setup = () => new LiveTable(CARDS, [['Cavern', 'Heirloom', 'Bear', 'Growth', 'Forest'], ['Cancel']], records).put(0, 'Cavern', 'Heirloom', 'Forest').act({ kind: 'start' });

  it('the reader turns "only to cast creature spells" into a filter', () => {
    const a = setup().behaviourOf('Heirloom')!.faces[0].abilities[0];
    expect(a.kind === 'activated' && a.effects[0]).toMatchObject({ kind: 'add_mana', spendOn: [{ noun: 'spell', types: ['creature'] }] });
  });

  it("it doesn't pay for a sorcery: the mana stays, the cost is left to pay by hand", () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Heirloom')[0], index: 0 });
    expect(pool(g)).toEqual({});
    expect(tied(g)).toHaveLength(1);
    expect(notes(g)).toMatch(/only for creature spells/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Growth') });
    expect(tied(g)[0].mana).toEqual({ G: 1 });
    expect(notes(g)).toMatch(/doesn't cover/);
  });

  it('it pays for a creature spell, before the plain mana', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Heirloom')[0], index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    expect(tied(g)).toHaveLength(0);
    expect(pool(g)).toEqual({});
    expect(notes(g)).not.toMatch(/doesn't cover/);
  });

  it("a creature spell paid with it can't be countered", () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { sources: [{ iid: g.field('Cavern')[0], index: 0, color: 'G' }, { iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.snap.stack.items[0].cast?.cantBeCountered).toBe(true);
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Cancel', 1), targets: { t0: [{ stackId: g.snap.stack.items[0].id }] }, pay: { self: true } });
    settle(g);
    expect(g.field('Bear')).toHaveLength(1);
  });

  it('tied mana empties with the step like any other', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Heirloom')[0], index: 0 });
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' });
    expect(tied(g)).toHaveLength(0);
  });
});

describe('mana that stays, and mana for someone else', () => {
  const CARDS = { ...BASE, Surge: ['Sorcery', '', undefined, 1, '{R}'] as CardSpec, Gift: ['Sorcery', '', undefined, 1, '{G}'] as CardSpec };
  const records = {
    Surge: rec('Surge', [{ kind: 'spell', effects: [{ kind: 'add_mana', produces: ['{R}', '{R}', '{R}'], persists: 'end_of_turn' } as Effect] }]),
    Gift: rec('Gift', [{ kind: 'spell', effects: [{ kind: 'add_mana', produces: ['{G}', '{G}'], who: 'each_opponent' } as Effect] }]),
  };

  it('"until end of turn, you don\'t lose this mana": it survives the steps and is gone next turn', () => {
    const g = new LiveTable(CARDS, [['Surge', 'Bolt'], []], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Surge'), pay: { self: true } });
    settle(g);
    expect(tied(g)[0]).toMatchObject({ mana: { R: 3 }, persists: 'end_of_turn' });
    g.act({ kind: 'advance', seat: 0, until: 'main2' });
    settle(g);
    expect(g.t.step).toBe('main2');
    expect(tied(g)[0]?.mana).toEqual({ R: 3 });
    // It pays for anything.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bolt'), targets: { t0: [{ seat: 1 }] } });
    expect(tied(g)[0].mana).toEqual({ R: 2 });
    settle(g);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g);
    expect(g.t.turn).toBe(2);
    expect(tied(g)).toHaveLength(0);
  });

  it('"each opponent adds {G}{G}": it goes to their floating mana', () => {
    const g = new LiveTable(CARDS, [['Gift'], []], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Gift'), pay: { self: true } });
    settle(g);
    expect(pool(g, 1)).toEqual({ G: 2 });
    expect(pool(g, 0)).toEqual({});
  });
});

describe('doublers and "add one additional mana" (106.12b, 605.1b)', () => {
  const CARDS = {
    ...BASE,
    Mirror: ['Enchantment', ''] as CardSpec,
    Wake: ['Enchantment', 'Whenever you tap a land for mana, add one additional mana of any type that land produced.'] as CardSpec,
  };
  const records = { Mirror: rec('Mirror', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'mana', factor: 2, who: 'you', source: { quantifier: 'a', noun: 'permanent' } } } as Ability]) };

  it('two doublers: a Forest makes four', () => {
    const g = new LiveTable({ ...CARDS, 'Mirror B': CARDS.Mirror }, [['Mirror', 'Mirror B', 'Forest'], []], { ...records, 'Mirror B': rec('Mirror B', records.Mirror.faces[0].abilities) }).put(0, 'Mirror', 'Mirror B', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    expect(pool(g)).toEqual({ G: 4 });
  });

  it('two "one additional mana" enchantments and a doubler: 2 from the land, 1 from each', () => {
    const g = new LiveTable({ ...CARDS, 'Wake B': CARDS.Wake }, [['Mirror', 'Wake', 'Wake B', 'Forest'], []], records).put(0, 'Mirror', 'Wake', 'Wake B', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    expect(pool(g)).toEqual({ G: 4 });
  });

  it('the extra mana of a dual land is the colour it was tapped for', () => {
    const g = new LiveTable({ ...CARDS, Grove: ['Land', '{T}: Add {B} or {G}.'] }, [['Wake', 'Grove'], []], records).put(0, 'Wake', 'Grove').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Grove')[0], index: 0, color: 'B' });
    expect(pool(g)).toEqual({ B: 2 });
  });
});

describe('lands that make what other lands could, and the commander\'s identity', () => {
  const CARDS = {
    ...BASE,
    Orchard: ['Land', '{T}: Add one mana of any color that a land an opponent controls could produce.'] as CardSpec,
    Grove: ['Land', '{T}: Add {B} or {G}.'] as CardSpec,
    Tower: ['Land', "{T}: Add one mana of any color in your commander's color identity."] as CardSpec,
    Lantern: ['Artifact', 'Lands you control have "{T}: Add one mana of any color."'] as CardSpec,
    Captain: ['Legendary Creature — Human', '{R}: This creature gets +1/+0 until end of turn.', ['2', '2'], 2, '{1}{W}'] as CardSpec,
  };

  it('the colours offered are the ones an opponent\'s lands could make', () => {
    const g = new LiveTable(CARDS, [['Orchard'], ['Grove', 'Island']]).put(0, 'Orchard').put(1, 'Grove', 'Island').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Orchard')[0], index: 0 });
    expect(g.question).toMatchObject({ options: ['{U}', '{B}', '{G}'] });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    expect(pool(g)).toEqual({ U: 1 });
  });

  it('with no opposing land it makes nothing; two of them facing each other make nothing', () => {
    const g = new LiveTable(CARDS, [['Orchard'], ['Orchard']]).put(0, 'Orchard').put(1, 'Orchard').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Orchard')[0], index: 0 });
    expect(g.snap.pending).toBeUndefined();
    expect(pool(g)).toEqual({});
  });

  it('a commander-identity land offers only the identity (cost and rules text symbols, 903.4)', () => {
    const g = new LiveTable(CARDS, [['Tower', 'Captain'], []]).put(0, 'Tower');
    const cap = g.hand('Captain');
    g.t = { ...g.t, cards: { ...g.t.cards, [cap]: { ...g.t.cards[cap], commander: true } } };
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Tower')[0], index: 0 });
    expect(g.question).toMatchObject({ options: ['{W}', '{R}'] });
    // A colour outside the identity named on the sheet isn't taken.
    g.act({ kind: 'cancel', seat: 0 });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Tower')[0], index: 0, color: 'W' });
    expect(pool(g)).toEqual({ W: 1 });
  });

  it('a colourless commander: the land makes no mana; a table with no commander at all: any colour, as before', () => {
    const CARDS2 = { ...CARDS, Golem: ['Legendary Artifact Creature — Golem', '', ['3', '3'], 3, '{3}'] as CardSpec };
    const g = new LiveTable(CARDS2, [['Tower', 'Golem'], []]).put(0, 'Tower');
    const golem = g.hand('Golem');
    g.t = { ...g.t, cards: { ...g.t.cards, [golem]: { ...g.t.cards[golem], commander: true } } };
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Tower')[0], index: 0, color: 'G' });
    expect(pool(g)).toEqual({});
    const h = new LiveTable(CARDS2, [['Tower'], []]).put(0, 'Tower').act({ kind: 'start' });
    h.act({ kind: 'activate', seat: 0, iid: h.field('Tower')[0], index: 0, color: 'G' });
    expect(pool(h)).toEqual({ G: 1 });
  });

  it('"lands you control have {T}: add any colour": a Forest can be tapped for blue', () => {
    const g = new LiveTable(CARDS, [['Lantern', 'Forest'], []]).put(0, 'Lantern', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 1, color: 'U' });
    expect(pool(g)).toEqual({ U: 1 });
  });
});

describe('costs: {C}, Phyrexian mana', () => {
  it('{C} is paid only with colourless mana, never with mana "of any colour"', () => {
    expect(payFromPool({ any: 2 }, parseCost('{1}{C}'))).toBeNull();
    expect(payFromPool({ any: 1, C: 1 }, parseCost('{1}{C}'))).toEqual({});
    expect(payFromPool({ G: 2 }, parseCost('{C}{C}'))).toBeNull();
  });

  const CARDS = { ...BASE, Probe: ['Creature — Horror', '', ['1', '1'], 2, '{1}{U/P}'] as CardSpec };
  it('a Phyrexian symbol: asked, paid with 2 life, the rest with mana', () => {
    const g = new LiveTable(CARDS, [['Probe', 'Forest'], []]).put(0, 'Forest').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Probe'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.question).toMatchObject({ kind: 'pay' });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.t.players[0].life).toBe(38);
    expect(pool(g)).toEqual({});
    expect(notes(g)).not.toMatch(/doesn't cover/);
  });

  it('a Phyrexian symbol paid with mana: no life lost', () => {
    const g = new LiveTable(CARDS, [['Probe', 'Forest', 'Island'], []]).put(0, 'Forest', 'Island').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Probe'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }, { iid: g.field('Island')[0], index: 0 }] } });
    g.act({ kind: 'answer', seat: 0, answer: false });
    expect(g.t.players[0].life).toBe(40);
    expect(pool(g)).toEqual({});
    expect(notes(g)).not.toMatch(/doesn't cover/);
  });
});

describe('ward with a cost that is not mana (702.21a)', () => {
  const CARDS = { ...BASE, Tyrant: ['Creature — Avatar', '', ['5', '5'], 5] as CardSpec, Squelcher: ['Creature — Goblin', '', ['2', '2'], 2] as CardSpec };
  const records = {
    Tyrant: rec('Tyrant', [{ kind: 'keyword', name: 'ward', cost: [{ kind: 'pay_life', amount: 3 }] } as Ability]),
    Squelcher: rec('Squelcher', [{ kind: 'keyword', name: 'ward', cost: [{ kind: 'discard', amount: 1 }] } as Ability]),
  };
  const setup = (target: string, hand: string[]) => {
    const g = new LiveTable(CARDS, [[target], hand], records).put(0, target).act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    return g;
  };
  // 702.21a: ward is a trigger on the stack; its question comes as it resolves (both players pass).
  const toWard = (g: LiveTable) => { for (let k = 0; k < 4 && !g.snap.pending && g.stackNames().length > 1; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! }); };

  it('a record with `cost` and no `param` is not free: paying 3 life is asked and charged', () => {
    const g = setup('Tyrant', ['Murder']);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Murder', 1), pay: { self: true } }).act({ kind: 'answer', seat: 1, answer: [g.field('Tyrant')[0]] });
    toWard(g);
    expect(g.question).toMatchObject({ kind: 'pay', costs: 'pay 3 life' });
    g.act({ kind: 'answer', seat: 1, answer: true });
    expect(g.t.players[1].life).toBe(37);
    expect(g.stackNames()).toEqual(['Murder']);
  });

  it('declining counters the spell', () => {
    const g = setup('Tyrant', ['Murder']);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Murder', 1), pay: { self: true } }).act({ kind: 'answer', seat: 1, answer: [g.field('Tyrant')[0]] });
    toWard(g);
    g.act({ kind: 'answer', seat: 1, answer: false });
    expect(g.stackNames()).toEqual([]);
    expect(g.t.players[1].life).toBe(40);
  });

  it('"ward: discard a card": the card is discarded; with nothing to discard the spell is countered', () => {
    const g = setup('Squelcher', ['Murder', 'Bolt']);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Murder', 1), pay: { self: true } }).act({ kind: 'answer', seat: 1, answer: [g.field('Squelcher')[0]] });
    toWard(g);
    g.act({ kind: 'answer', seat: 1, answer: true });
    expect(g.t.players[1].zones.graveyard.map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Bolt']);
    expect(g.stackNames()).toEqual(['Murder']);
    const h = setup('Squelcher', ['Murder']);
    h.act({ kind: 'cast', seat: 1, iid: h.hand('Murder', 1), pay: { self: true } }).act({ kind: 'answer', seat: 1, answer: [h.field('Squelcher')[0]] });
    toWard(h);
    expect(h.stackNames()).toEqual([]);
    expect(notes(h)).toMatch(/Murder: countered by ward \(Squelcher\)/);
  });
});

describe('a mana ability that does something else too (605.3b: at once, no stack)', () => {
  const CARDS = { ...BASE, Wastes: ['Land', '{T}: Add {C}.\n{T}: Add {W} or {U}. This land deals 1 damage to you.'] as CardSpec, Henge: ['Artifact', ''] as CardSpec };
  const records = { Henge: rec('Henge', [tapFor([{ kind: 'add_mana', produces: ['{G}', '{G}'] } as Effect, { kind: 'gain_life', who: 'you', amount: 2 } as Effect])]) };

  it('a painland: the coloured mana and 1 damage to you; the colourless ability hurts nobody', () => {
    const g = new LiveTable(CARDS, [['Wastes'], []], records).put(0, 'Wastes').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Wastes')[0], index: 1, color: 'U' });
    expect(pool(g)).toEqual({ U: 1 });
    expect(g.t.players[0].life).toBe(39);
    expect(g.snap.stack.items).toHaveLength(0);
    expect(notes(g)).not.toMatch(/by hand/);
    const h = new LiveTable(CARDS, [['Wastes'], []], records).put(0, 'Wastes').act({ kind: 'start' });
    h.act({ kind: 'activate', seat: 0, iid: h.field('Wastes')[0], index: 0 });
    expect(pool(h)).toEqual({ C: 1 });
    expect(h.t.players[0].life).toBe(40);
  });

  it('"add {G}{G}. You gain 2 life": both happen as it is tapped', () => {
    const g = new LiveTable(CARDS, [['Henge'], []], records).put(0, 'Henge').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Henge')[0], index: 0 });
    expect(pool(g)).toEqual({ G: 2 });
    expect(g.t.players[0].life).toBe(42);
  });
});

describe('"when that mana is spent to cast …": the mana is followed to what it pays for', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Pathway: ['Land', ''],
    Elder: ['Legendary Creature — Bear Druid', '', ['2', '2'], 2, '{1}{G}'],
    Growth: ['Sorcery', 'You gain 1 life.', undefined, 1, '{G}'],
    Seer: ['Creature — Human Wizard', '', ['1', '1'], 1, '{G}'],
  };
  const records = {
    Pathway: rec('Pathway', [tapFor([
      mana({ produces: ['{G}'] }),
      { kind: 'delayed', event: { on: 'mana_spent', what: { quantifier: 'a', types: ['creature'], noun: 'spell', sharesCreatureTypeWith: 'commander' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] } as unknown as Effect,
    ])]),
  };
  const setup = (hand: string[]) => {
    const g = new LiveTable(CARDS, [['Pathway', 'Forest', 'Elder', ...hand], []], records).put(0, 'Pathway', 'Forest');
    const elder = g.hand('Elder');
    g.t = { ...g.t, cards: { ...g.t.cards, [elder]: { ...g.t.cards[elder], commander: true } } };
    return g.act({ kind: 'start' });
  };
  const paying = (g: LiveTable) => ({ sources: [{ iid: g.field('Pathway')[0], index: 0 }, { iid: g.field('Forest')[0], index: 0 }] });

  it('spent on a creature spell that shares a type with the commander: the ability triggers, above the spell', () => {
    const g = setup(['Bear']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: paying(g) });
    expect(g.stackNames()).toEqual(['Bear', 'Pathway (mana spent)']);
    expect(pool(g)).toEqual({});
    expect(tied(g)).toHaveLength(0);
    settle(g);
    expect(g.t.players[0].life).toBe(42);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it("spent on a sorcery, or on a creature that shares no type: nothing triggers", () => {
    const g = setup(['Growth', 'Seer']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Growth'), pay: { sources: [{ iid: g.field('Pathway')[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Growth']);
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Seer'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Seer']);
  });

  it('floated by hand it is kept apart, said once, and pays for anything', () => {
    const g = setup(['Growth']);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Pathway')[0], index: 0 });
    expect(tied(g)[0]).toMatchObject({ mana: { G: 1 }, source: 'Pathway' });
    expect(notes(g)).toMatch(/Pathway: Gabo adds {G} \(its ability triggers when/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Growth') });
    expect(tied(g)).toHaveLength(0);
    expect(notes(g)).not.toMatch(/doesn't cover/);
  });
});
