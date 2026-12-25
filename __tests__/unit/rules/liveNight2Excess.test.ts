/**
 * Excess damage (120.4a, 120.10), at the live table. Made-up cards only.
 *
 *  - "the excess damage dealt this way" as a number: beyond lethal, counting damage already marked (120.6);
 *    from a deathtouch source 1 is lethal (702.2c); a planeswalker's loyalty, a battle's defense; with
 *    `of`, only the permanents that fit (a fight: the opposing creature only).
 *  - "whenever one or more … are dealt excess (noncombat) damage": one trigger for the batch (603.2c).
 */
import type { CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { excessDamage } from '@/rules/engine/excess';
import { LiveTable, type CardSpec, orPlain } from './liveTable';

const pool = (g: LiveTable, seat = 0) => g.snap.pool?.[String(seat)] ?? {};
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const settle = (g: LiveTable) => { for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const treasures = (g: LiveTable, seat = 0) => g.field('Treasure', seat);

const EXCESS = { ref: 'excess_damage_dealt_this_way' } as const;
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Giant: ['Creature — Giant', '', ['5', '5'], 5, '{4}{G}'],
  Brute: ['Creature — Ogre', '', ['3', '1'], 2, '{1}{R}'],
  Burn: ['Sorcery', '', undefined, 1, '{R}'],
  Sweep: ['Sorcery', '', undefined, 1, '{R}'],
  Duel: ['Instant', '', undefined, 1, '{R}'],
  Viper: ['Creature — Snake', '', ['1', '1'], 1, '{G}'],
  Hoard: ['Enchantment', 'Whenever one or more creatures your opponents control are dealt excess noncombat damage, you gain 1 life.'],
  Scribe: ['Enchantment', ''],
};
const records = {
  Burn: rec('Burn', 'Sorcery', [{ kind: 'spell', effects: [
    { kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 5 },
    { kind: 'create_token', who: 'you', amount: EXCESS, token: { name: 'Treasure', types: ['artifact', 'Treasure'], tapped: true } },
  ] }]),
  Sweep: rec('Sweep', 'Sorcery', [{ kind: 'spell', effects: [{ kind: 'damage', to: { quantifier: 'each', types: ['creature'] }, amount: 3 }] }]),
  Duel: rec('Duel', 'Instant', [{ kind: 'spell', effects: [
    { kind: 'fight', a: { quantifier: 'target', types: ['creature'], controller: 'you' }, b: { quantifier: 'target', types: ['creature'], controller: 'opponent' } },
    { kind: 'add_mana', produces: ['{R}'], amount: { ...EXCESS, of: { quantifier: 'that', types: ['creature'], controller: 'opponent' } } },
  ] }]),
  Viper: rec('Viper', 'Creature — Snake', [
    { kind: 'keyword', name: 'deathtouch' },
    { kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: false, effects: [
      { kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 2 },
      { kind: 'gain_life', who: 'you', amount: EXCESS },
    ] },
  ], ['1', '1']),
  // Combat damage only, any creature: the other half of the filter.
  Scribe: rec('Scribe', 'Enchantment', [{ kind: 'triggered', event: { on: 'dealt_damage', what: { quantifier: 'a', types: ['creature'] }, combat: true, excess: true }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
};

describe('the number (120.4a)', () => {
  it('what a damage is beyond lethal, loyalty or defense', () => {
    expect(excessDamage(5, { typeLine: 'Creature — Bear', toughness: 2, marked: 0 }, false)).toBe(3);
    expect(excessDamage(2, { typeLine: 'Creature — Bear', toughness: 2, marked: 0 }, false)).toBe(0);
    // Damage already marked counts (120.6); more than lethal already: all of it is excess.
    expect(excessDamage(3, { typeLine: 'Creature — Giant', toughness: 5, marked: 4 }, false)).toBe(2);
    expect(excessDamage(3, { typeLine: 'Creature — Giant', toughness: 5, marked: 7 }, false)).toBe(3);
    // Deathtouch: 1 is lethal; after deathtouch damage in the same event, nothing more is needed.
    expect(excessDamage(4, { typeLine: 'Creature — Giant', toughness: 5, marked: 0 }, true)).toBe(3);
    expect(excessDamage(1, { typeLine: 'Creature — Giant', toughness: 5, marked: 0 }, true)).toBe(0);
    expect(excessDamage(2, { typeLine: 'Creature — Giant', toughness: 5, marked: 1, deathtouched: true }, false)).toBe(2);
    expect(excessDamage(6, { typeLine: 'Legendary Planeswalker — Sage', marked: 0, loyalty: 4 }, false)).toBe(2);
    expect(excessDamage(6, { typeLine: 'Battle — Siege', marked: 0, defense: 5 }, false)).toBe(1);
    // Two of those types: the greatest of the amounts.
    expect(excessDamage(6, { typeLine: 'Creature Planeswalker — Sage', toughness: 5, marked: 0, loyalty: 2 }, false)).toBe(4);
    // Anything else is never dealt excess damage.
    expect(excessDamage(6, { typeLine: 'Artifact', marked: 0 }, false)).toBe(0);
  });
});

describe('"the excess damage dealt this way" (120.4a)', () => {
  it('that many tapped tokens: 5 damage to a 2/2 makes three', () => {
    const g = new LiveTable(CARDS, [['Burn'], ['Bear']], records).put(1, 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Burn'), targets: { t0: [{ iid: g.field('Bear', 1)[0] }] }, pay: { self: true } });
    settle(g);
    expect(treasures(g)).toHaveLength(3);
    expect(treasures(g).every((i) => g.t.cards[i].tapped)).toBe(true);
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('exactly lethal is no excess: no tokens', () => {
    const g = new LiveTable(CARDS, [['Burn'], ['Giant']], records).put(1, 'Giant').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Burn'), targets: { t0: [{ iid: g.field('Giant', 1)[0] }] }, pay: { self: true } });
    settle(g);
    expect(treasures(g)).toHaveLength(0);
    expect(g.field('Giant', 1)).toHaveLength(0);
  });

  it('damage already marked this turn counts toward lethal (120.6)', () => {
    const g = new LiveTable(CARDS, [['Sweep', 'Burn'], ['Giant']], records).put(1, 'Giant').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sweep'), pay: { self: true } });
    settle(g);
    expect(g.field('Giant', 1)).toHaveLength(1);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Burn'), targets: { t0: [{ iid: g.field('Giant', 1)[0] }] }, pay: { self: true } });
    settle(g);
    expect(treasures(g)).toHaveLength(3);
  });

  it('from a source with deathtouch, all but 1 is excess (702.2c)', () => {
    const g = new LiveTable(CARDS, [['Viper'], ['Giant']], records).put(0, 'Viper').put(1, 'Giant').act({ kind: 'start' });
    const life = g.t.players[0].life;
    const index = g.behaviourOf('Viper')!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Viper')[0], index, targets: { t0: [{ iid: g.field('Giant', 1)[0] }] } });
    settle(g);
    expect(g.t.players[0].life).toBe(life + 1);
    expect(g.field('Giant', 1)).toHaveLength(0);
  });

  it('a fight: only the opposing creature\'s excess becomes mana', () => {
    // 3/1 against 2/2: 1 excess to each; only the opponent's counts.
    const g = new LiveTable(CARDS, [['Duel', 'Brute'], ['Bear']], records).put(0, 'Brute').put(1, 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Duel'), targets: { t0: [{ iid: g.field('Brute')[0] }], u0: [{ iid: g.field('Bear', 1)[0] }] }, pay: { self: true } });
    settle(g);
    expect(pool(g)).toEqual({ R: 1 });
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(g.field('Brute')).toHaveLength(0);
  });

  it('a fight with no excess to the opposing creature adds nothing', () => {
    const g = new LiveTable(CARDS, [['Duel', 'Brute'], ['Giant']], records).put(0, 'Brute').put(1, 'Giant').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Duel'), targets: { t0: [{ iid: g.field('Brute')[0] }], u0: [{ iid: g.field('Giant', 1)[0] }] }, pay: { self: true } });
    settle(g);
    expect(pool(g)).toEqual({});
    expect(g.field('Giant', 1)).toHaveLength(1);
  });
});

describe('"whenever one or more … are dealt excess noncombat damage" (120.10)', () => {
  it('the reader reads it as one trigger for the batch', () => {
    const g = new LiveTable(CARDS, [['Hoard'], ['Bear']], records);
    expect(g.behaviourOf('Hoard')!.faces[0].abilities[0]).toMatchObject({ kind: 'triggered', event: { on: 'dealt_damage', what: { quantifier: 'one_or_more', types: ['creature'], controller: 'opponent' }, combat: false, excess: true } });
  });

  it('two creatures dealt excess damage at once: one trigger; mine do not count', () => {
    const g = new LiveTable(CARDS, [['Hoard', 'Sweep', 'Bear'], ['Bear', 'Bear', 'Giant']], records).put(0, 'Hoard', 'Bear').put(1, 'Bear', 'Bear', 'Giant').act({ kind: 'start' });
    const life = g.t.players[0].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sweep'), pay: { self: true } });
    settle(g);
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(g.t.players[0].life).toBe(life + 1);
  });

  it('damage that is not more than lethal does not trigger it', () => {
    const g = new LiveTable(CARDS, [['Hoard', 'Sweep'], ['Giant']], records).put(0, 'Hoard').put(1, 'Giant').act({ kind: 'start' });
    const life = g.t.players[0].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sweep'), pay: { self: true } });
    settle(g);
    expect(g.t.players[0].life).toBe(life);
  });

  it('only my own creature dealt excess damage: nothing', () => {
    const g = new LiveTable(CARDS, [['Hoard', 'Sweep', 'Bear'], ['Giant']], records).put(0, 'Hoard', 'Bear').put(1, 'Giant').act({ kind: 'start' });
    const life = g.t.players[0].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sweep'), pay: { self: true } });
    settle(g);
    expect(g.field('Bear')).toHaveLength(0);
    expect(g.t.players[0].life).toBe(life);
  });

  it('combat damage beyond lethal is excess combat damage: the noncombat one stays quiet, the combat one triggers', () => {
    const g = new LiveTable(CARDS, [['Hoard', 'Scribe', 'Giant'], ['Bear']], records).put(0, 'Hoard', 'Scribe', 'Giant').put(1, 'Bear').act({ kind: 'start' });
    const life = g.t.players[0].life;
    const giant = g.field('Giant')[0];
    const bear = g.field('Bear', 1)[0];
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: giant, defender: 1 }], blockers: [{ iid: bear, blocks: [giant] }] } as never);
    for (let i = 0; i < 40 && g.t.step !== 'main2'; i++) {
      const q = g.question;
      if (q) g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: orPlain(q, q.kind === 'choose_objects' ? (q.among.includes(bear) ? [bear] : q.among.includes(giant) ? [giant] : []) : true) });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(g.t.players[0].life).toBe(life + 1);
  });
});
