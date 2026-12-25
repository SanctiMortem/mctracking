/**
 * Rules council, block B09 (replacement effects 614, prevention 615, their interaction 616), on the
 * phone path with made-up cards (records given directly):
 *  - 616.1: when the order of two effects changes the result, the affected player is asked which
 *    applies first (counters, damage with a shield, two "exile it instead", draws, tokens); when
 *    every order gives the same result nobody is asked.
 *  - 119.4 / 119.8 / 614.17b: life that can't be paid is neither offered nor taken.
 *  - 614.12 with 707.5: a permanent entering as a copy enters the way the copied card says.
 *  - 614.12: a general "enter tapped" effect leaves its own source and what enters with it alone.
 *  - 614.1a: a damage doubler that names no controller counts any source.
 *  - 614.11: a replaced draw never happens, even with an empty library.
 *  - 122.1h finality counters; 614.10 a skipped turn, and the table is told about skipped steps.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { cast, chars, type CardSpec, life, names, notes, picking, printed, rec, settle, setup, spell, table, toStep, type LiveTable, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Season: ['Enchantment', '', undefined, 5],
  'Second Season': ['Enchantment', '', undefined, 5],
  Halver: ['Enchantment', '', undefined, 3],
  Blight: ['Instant', ''],
  Grow: ['Instant', ''],
  Aegis: ['Instant', ''],
  Amplifier: ['Enchantment', '', undefined, 3],
  Mirrorward: ['Instant', ''],
  Halo: ['Enchantment', '', undefined, 4],
  Blast: ['Instant', 'Blast deals 4 damage to any target.'],
  Voider: ['Enchantment', '', undefined, 2],
  Eater: ['Enchantment', '', undefined, 6],
  Vault: ['Enchantment', '', undefined, 2],
  'Second Vault': ['Enchantment', '', undefined, 2],
  Insight: ['Enchantment', '', undefined, 4],
  Archive: ['Artifact', '', undefined, 5],
  Thief: ['Enchantment', '', undefined, 4],
  Solace: ['Enchantment', '', undefined, 2],
  Scout: ['Enchantment', '', undefined, 2],
  Study: ['Sorcery', ''],
  Crypt: ['Land', ''],
  Statue: ['Artifact', '', undefined, 8],
  Jar: ['Artifact', '', undefined, 2],
  Mimic: ['Creature — Shapeshifter', '', ['0', '0'], 4],
  Looking: ['Enchantment', '', undefined, 3],
  Sloth: ['Creature — Beast', '', ['3', '3'], 3],
  Sprout: ['Creature — Hydra', '', ['0', '0'], 2],
  Throne: ['Artifact Creature — Golem', '', ['4', '4'], 4],
  Tale: ['Enchantment — Saga', '', undefined, 2],
  Orb: ['Artifact', '', undefined, 2],
  Recall: ['Sorcery', ''],
  Warden: ['Creature — Angel', '', ['5', '5'], 7],
  Slumber: ['Sorcery', ''],
  Daze: ['Sorcery', ''],
  Visit: ['Enchantment', '', undefined, 5],
  Drill: ['Enchantment', '', undefined, 3],
  Muster: ['Sorcery', ''],
};

const exileInstead = (more: object[] = []) => ({ kind: 'replacement', effect: { kind: 'instead', event: { on: 'put_into_graveyard', what: { quantifier: 'a', noun: 'card', owner: 'opponent' }, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }, ...more] } }) as never;
const drawInstead = (who: 'you' | 'opponent', effects: object[], optional = false) => ({ kind: 'replacement', effect: { kind: 'instead', event: { on: 'draws', who }, effects, ...(optional ? { optional } : {}) } }) as never;

const records: Record<string, CardBehaviour> = {
  // Twice as many counters on permanents you control.
  Season: rec('Season', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } } }]),
  'Second Season': rec('Second Season', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } } }]),
  // Half as many counters, rounded down, when an opponent puts them.
  Halver: rec('Halver', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 0.5, round: 'down', who: 'opponent' } }]),
  Blight: spell('Blight', [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '-1/-1', amount: 3 }]),
  Grow: spell('Grow', [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 3 }]),
  // A shield: the next 3 damage to you this turn.
  Aegis: spell('Aegis', [{ kind: 'prevent_damage', to: 'you', amount: 3, duration: 'end_of_turn' }]),
  // Prevent all damage to you this turn; gain that much life. / Prevent half the damage dealt to you, rounded up.
  Mirrorward: spell('Mirrorward', [{ kind: 'prevent_damage', to: 'you', amount: 'all', duration: 'end_of_turn', then: [{ kind: 'gain_life', who: 'you', amount: { ref: 'damage_prevented' } }] } as never]),
  Halo: rec('Halo', [{ kind: 'replacement', effect: { kind: 'prevent', damageTo: { quantifier: 'a', noun: 'permanent', controller: 'you', orPlayer: 'you' }, half: 'up' } }]),
  Amplifier: rec('Amplifier', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'damage', factor: 2, who: 'any' } }]),
  // Two "exile it instead" for opponents' cards: one adds a counter, one remembers what it exiled.
  Voider: rec('Voider', [exileInstead([{ kind: 'add_counters', what: { quantifier: 'that' }, counter: 'void', amount: 1 }])]),
  Eater: rec('Eater', [exileInstead(), { kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'card', exiledWith: 'this' }, zone: 'exile', mode: 'play' } } as never]),
  Vault: rec('Vault', [exileInstead()]),
  'Second Vault': rec('Second Vault', [exileInstead()]),
  Insight: rec('Insight', [drawInstead('you', [{ kind: 'draw', who: 'you', amount: 2 }])]),
  Archive: rec('Archive', [drawInstead('you', [{ kind: 'draw', who: 'you', amount: 2 }])]),
  Thief: rec('Thief', [drawInstead('opponent', [{ kind: 'draw', who: 'you', amount: 1 }])]),
  Solace: rec('Solace', [drawInstead('you', [{ kind: 'gain_life', who: 'you', amount: 1 }])]),
  Scout: rec('Scout', [drawInstead('you', [{ kind: 'gain_life', who: 'you', amount: 1 }], true)]),
  Study: spell('Study', [{ kind: 'draw', who: 'you', amount: 2 }]),
  Crypt: rec('Crypt', [{ kind: 'replacement', effect: { kind: 'enters_tapped', unlessPays: [{ kind: 'pay_life', amount: 2 }] } }]),
  Statue: rec('Statue', [{ kind: 'static', effect: { kind: 'cant', who: 'you', action: 'life_change' } } as never]),
  Jar: rec('Jar', [{ kind: 'activated', costs: [{ kind: 'pay_life', amount: 2 }], effects: [{ kind: 'draw', who: 'you', amount: 1 }], isManaAbility: false }]),
  Mimic: rec('Mimic', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], zone: 'battlefield' }, optional: true } }]),
  Looking: rec('Looking', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', anyTypes: ['artifact', 'enchantment'], noun: 'permanent' }, optional: true } }]),
  Sloth: rec('Sloth', [{ kind: 'replacement', effect: { kind: 'enters_tapped' } }]),
  Sprout: rec('Sprout', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', counter: '+1/+1', amount: 3 } }]),
  Throne: rec('Throne', [{ kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'creature_type' } }]),
  Tale: rec('Tale', [
    { kind: 'triggered', event: { on: 'chapter', chapters: [1] }, effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] } as never,
    { kind: 'triggered', event: { on: 'chapter', chapters: [3] }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as never,
  ]),
  // "Permanents enter tapped."
  Orb: rec('Orb', [{ kind: 'replacement', effect: { kind: 'enters_tapped', what: { quantifier: 'each', noun: 'permanent' } } }]),
  Recall: spell('Recall', [{ kind: 'return_from_graveyard', what: { quantifier: 'each', zone: 'graveyard', controller: 'you', noun: 'card' }, to: 'battlefield' } as never]),
  // Double damage to opponents and their permanents, from any source.
  Warden: rec('Warden', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'damage', factor: 2, to: { quantifier: 'a', noun: 'permanent', controller: 'opponent', orPlayer: 'opponent' } } }]),
  Slumber: spell('Slumber', [{ kind: 'skip', who: 'each_opponent', step: 'turn', next: true }]),
  Daze: spell('Daze', [{ kind: 'skip', who: 'you', step: 'combat', next: true }]),
  // Creature tokens you'd create are 4/4 Angels instead; twice as many Soldier tokens.
  Visit: rec('Visit', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'token_created', who: 'you', what: { quantifier: 'one_or_more', noun: 'token', types: ['creature'] } }, effects: [{ kind: 'create_token', who: 'you', amount: { ref: 'that_much' }, token: { name: 'Angel', power: '4', toughness: '4', colors: ['white'], types: ['creature', 'Angel'], keywords: ['flying'] } }] } } as never]),
  Drill: rec('Drill', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', factor: 2, who: 'you', filter: { quantifier: 'one_or_more', noun: 'token', subtypes: ['Soldier'] } } }]),
  Muster: spell('Muster', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'] } } as never]),
};

/** Answers: for "which applies first" (616.1) the option naming `first` (the first one when none is given), remembered in `asked`; the plain choice for the rest. */
const ordering = (g: LiveTable, asked: Q[], first?: string, prefer: string[] = []) => (q: Q): unknown => {
  if (q.kind === 'choose_option' && /616\.1/.test(q.text)) { asked.push(q); return first ? Math.max(0, q.options.findIndex((o) => o.startsWith(first))) : 0; }
  return picking(g, ...prefer)(q);
};
const options = (q: Q | undefined) => (q?.kind === 'choose_option' ? q.options : []);
/** Seat 1 gets priority in seat 0's main phase with an empty stack. */
const giveSeat1Priority = (g: LiveTable) => { g.act({ kind: 'hold', seat: 1 }); g.act({ kind: 'pass', seat: 0 }); };
const tokens = (g: LiveTable, seat = 0) => g.t.players[seat].zones.battlefield.filter((i) => g.t.cards[i].isToken).map((i) => g.t.defs[g.t.cards[i].defId].name);

describe('616.1: the affected player chooses which effect applies first when the order matters', () => {
  const blighted = (first: string) => {
    const g = table(CARDS, [['Ogre', 'Season', 'Halver'], ['Blight']], records);
    g.put(0, 'Ogre', 'Season', 'Halver');
    g.act({ kind: 'start' });
    giveSeat1Priority(g);
    const asked: Q[] = [];
    cast(g, 'Blight', 1, [g.field('Ogre')[0]]);
    settle(g, ordering(g, asked, first));
    return { g, asked };
  };

  it('counters an opponent puts on my creature, with my doubler and my halver: I am asked, and halving first is what I get when I say so', () => {
    const { g, asked } = blighted('Halver');
    expect(asked).toHaveLength(1);
    // The permanent's controller is asked (not the player putting the counters); the plain choice (fewest) comes first.
    expect(asked[0].seat).toBe(0);
    expect(options(asked[0])).toEqual(['Halver (×0.5)', 'Season (×2)']);
    expect(asked[0].text).toMatch(/3 -1\/-1 counter\(s\) on Ogre .*which applies first\? \(616\.1\)/);
    // Half of 3, rounded down, is 1; doubled: 2.
    expect(g.t.cards[g.field('Ogre')[0]].counters['-1/-1']).toBe(2);
  });

  it('… and doubling first gives 3 (3 doubled is 6, halved)', () => {
    const { g } = blighted('Season');
    expect(g.t.cards[g.field('Ogre')[0]].counters['-1/-1']).toBe(3);
  });

  it('two doublers give the same result in either order: nobody is asked (614.5: each applies once)', () => {
    const g = table(CARDS, [['Ogre', 'Season', 'Second Season', 'Grow'], []], records);
    g.put(0, 'Ogre', 'Season', 'Second Season');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    cast(g, 'Grow', 0, [g.field('Ogre')[0]]);
    settle(g, ordering(g, asked));
    expect(asked).toEqual([]);
    expect(g.t.cards[g.field('Ogre')[0]].counters['+1/+1']).toBe(12);
  });

  const shocked = (first: string) => {
    const g = table(CARDS, [['Aegis'], ['Amplifier', 'Shock', 'Shock']], records);
    g.put(1, 'Amplifier');
    g.act({ kind: 'start' });
    cast(g, 'Aegis'); settle(g);
    giveSeat1Priority(g);
    const asked: Q[] = [];
    cast(g, 'Shock', 1, [{ seat: 0 }]);
    settle(g, ordering(g, asked, first));
    return { g, asked };
  };

  it('a "next 3 damage" shield and an opponent\'s doubler (615.7): the shielded player is asked; shield first prevents it all and keeps 1', () => {
    const { g, asked } = shocked('Aegis');
    expect(asked).toHaveLength(1);
    expect(asked[0].seat).toBe(0);
    expect(options(asked[0])).toEqual(['Aegis (prevent the next 3)', 'Amplifier (×2)']);
    expect(life(g)[0]).toBe(40);
    // 615.7: what is left of the shield (1) takes 1 off the next damage: 2 doubled is 4, or 1 left of 2 doubled: asked again.
    giveSeat1Priority(g);
    cast(g, 'Shock', 1, [{ seat: 0 }]);
    settle(g, ordering(g, asked, 'Aegis'));
    expect(options(asked[1])).toEqual(['Aegis (prevent the next 1)', 'Amplifier (×2)']);
    expect(life(g)[0]).toBe(38);
  });

  it('… doubler first: 4 damage, the shield takes 3 of it', () => {
    const { g } = shocked('Amplifier');
    expect(life(g)[0]).toBe(39);
  });

  it('a prevention with a follow-up and my own partial prevention: I choose; the follow-up one first counts all of the damage (615.5)', () => {
    const run = (first: string) => {
      const g = table(CARDS, [['Mirrorward', 'Halo'], ['Blast']], records);
      g.put(0, 'Halo');
      g.act({ kind: 'start' });
      cast(g, 'Mirrorward'); settle(g);
      giveSeat1Priority(g);
      const asked: Q[] = [];
      cast(g, 'Blast', 1, [{ seat: 0 }]);
      settle(g, ordering(g, asked, first));
      expect(asked.map((q) => [q.seat, options(q)])).toEqual([[0, ['Mirrorward (prevent all)', 'Halo (prevent half, rounded up)']]]);
      return life(g)[0];
    };
    expect(run('Mirrorward')).toBe(44);
    expect(run('Halo')).toBe(42);
  });

  const destroyed = (first: string) => {
    const g = table(CARDS, [['Bear', 'Murder'], ['Voider'], ['Eater']], records);
    g.put(0, 'Bear').put(1, 'Voider').put(2, 'Eater');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    cast(g, 'Murder', 0, [g.field('Bear')[0]]);
    settle(g, ordering(g, asked, first));
    return { g, asked };
  };

  it('two "exile it instead" of two opponents on my creature (616.1e): I choose which one applies; the other does nothing', () => {
    const { g, asked } = destroyed('Eater');
    // Asked for the creature, and again for the spell card on its way to the graveyard.
    expect(asked.map((q) => q.seat)).toEqual([0, 0]);
    expect(options(asked[0])).toEqual(['Voider', 'Eater']);
    expect(asked[0].text).toMatch(/Bear would go to the graveyard .*which one applies\? \(616\.1\)/);
    expect(names(g, 'exile').sort()).toEqual(['Bear', 'Murder']);
    const bear = g.t.players[0].zones.exile.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Bear')!;
    expect(g.t.cards[bear].counters.void ?? 0).toBe(0);
    expect(g.t.cards[bear].chosen?.exiledWith).toBe(g.field('Eater', 2)[0]);
  });

  it('… choosing the other one: exiled with its counter, not "with" the first', () => {
    const { g } = destroyed('Voider');
    const bear = g.t.players[0].zones.exile.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Bear')!;
    expect(g.t.cards[bear].counters.void).toBe(1);
    expect(g.t.cards[bear].chosen?.exiledWith).toBeUndefined();
  });

  it('two plain "exile it instead" do the same thing: nobody is asked', () => {
    const g = table(CARDS, [['Bear', 'Murder'], ['Vault'], ['Second Vault']], records);
    g.put(0, 'Bear').put(1, 'Vault').put(2, 'Second Vault');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    cast(g, 'Murder', 0, [g.field('Bear')[0]]);
    settle(g, ordering(g, asked));
    expect(asked).toEqual([]);
    expect(names(g, 'exile').sort()).toEqual(['Bear', 'Murder']);
  });

  const mustered = (first: string) => {
    const g = table(CARDS, [['Visit', 'Drill', 'Muster'], []], records);
    g.put(0, 'Visit', 'Drill');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    cast(g, 'Muster');
    settle(g, ordering(g, asked, first));
    return { g, asked };
  };

  it('tokens that become another kind, and a doubler for the kind they were: the player creating them chooses', () => {
    const { g, asked } = mustered('Drill');
    expect(asked).toHaveLength(1);
    expect(options(asked[0])).toEqual([expect.stringMatching(/^Drill .* then Visit .*: 2 Angel$/), expect.stringMatching(/^Visit .*: 1 Angel$/)]);
    // Doubled first (two Soldiers), then each becomes an Angel.
    expect(tokens(g)).toEqual(['Angel', 'Angel']);
  });

  it('… the change first: one Angel, which the Soldier doubler no longer counts (616.1f)', () => {
    const { g } = mustered('Visit');
    expect(tokens(g)).toEqual(['Angel']);
  });
});

describe('614.11 / 616.1f: draw replacements', () => {
  it('two "draw two instead" each apply once to every draw: 2 draws become 8 cards, nobody is asked', () => {
    const g = table(CARDS, [['Insight', 'Archive', 'Study'], []], records, false);
    g.put(0, 'Insight', 'Archive');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    cast(g, 'Study'); settle(g, ordering(g, asked));
    expect(asked).toEqual([]);
    expect(g.t.players[0].zones.hand).toHaveLength(8);
  });

  it('"if an opponent would draw, you draw instead": the opponent draws nothing, even from an empty library, and doesn\'t lose', () => {
    const g = table(CARDS, [['Study'], ['Thief']], records);
    g.put(1, 'Thief');
    setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.library], to: 'exile' });
    g.act({ kind: 'start' });
    const before = g.t.players[1].zones.hand.length;
    cast(g, 'Study'); settle(g);
    expect(g.t.players[0].zones.hand).toHaveLength(0);
    expect(g.t.players[1].zones.hand).toHaveLength(before + 2);
    expect(g.t.players[0].lost).toBeFalsy();
  });

  it('my doubler and an opponent\'s "you draw instead": I choose which applies first; mine first, they draw 4', () => {
    const g = table(CARDS, [['Insight', 'Study'], ['Thief']], records);
    g.put(0, 'Insight').put(1, 'Thief');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    cast(g, 'Study'); settle(g, ordering(g, asked, 'Insight'));
    expect(asked).toHaveLength(1);
    expect(asked[0].seat).toBe(0);
    expect(options(asked[0])).toEqual(['Insight', 'Thief']);
    expect(g.t.players[0].zones.hand).toHaveLength(0);
    expect(g.t.players[1].zones.hand).toHaveLength(4);
  });

  it('a replacement the engine leaves by hand: the draw doesn\'t happen (no loss with an empty library) and the table is told', () => {
    const g = table(CARDS, [['Solace', 'Study'], []], records);
    g.put(0, 'Solace');
    setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.library], to: 'exile' });
    g.act({ kind: 'start' });
    cast(g, 'Study'); settle(g);
    expect(g.t.players[0].lost).toBeFalsy();
    expect(g.t.players[0].zones.hand).toHaveLength(0);
    expect(notes(g)).toMatch(/Solace: 2 draws were replaced, no card drawn/);
  });

  it('an optional one is asked: no keeps the draw, yes replaces it', () => {
    const run = (yes: boolean) => {
      const g = table(CARDS, [['Scout', 'Study'], []], records);
      g.put(0, 'Scout');
      g.act({ kind: 'start' });
      const asked: string[] = [];
      cast(g, 'Study'); settle(g, (q) => { asked.push(q.text); return q.kind === 'may' ? yes : picking(g)(q); });
      expect(asked.filter((t) => /Scout — replace drawing 2 cards/.test(t))).toHaveLength(1);
      return g.t.players[0].zones.hand.length;
    };
    expect(run(false)).toBe(2);
    expect(run(true)).toBe(0);
  });
});

describe('119.4 / 119.8 / 614.17b: life that can\'t be paid', () => {
  it('a land that enters tapped unless 2 life is paid, at 1 life: not offered, enters tapped, no life lost', () => {
    const g = table(CARDS, [['Crypt'], []], records);
    setup(g, { type: 'life', seat: 0, delta: -39 });
    g.act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Crypt') });
    expect(g.snap.pending).toBeFalsy();
    expect(g.t.cards[g.field('Crypt')[0]].tapped).toBe(true);
    expect(life(g)[0]).toBe(1);
    expect(notes(g)).toMatch(/Crypt: entered tapped — Gabo can't pay 2 life: only 1 life \(119\.4\)/);
  });

  it('with enough life it is offered, and yes pays', () => {
    const g = table(CARDS, [['Crypt'], []], records);
    g.act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Crypt') });
    expect(g.question?.kind).toBe('pay');
    settle(g, () => true);
    expect(g.t.cards[g.field('Crypt')[0]].tapped).toBe(false);
    expect(life(g)[0]).toBe(38);
  });

  it('"your life total can\'t change": the payment isn\'t offered and the land enters tapped', () => {
    const g = table(CARDS, [['Crypt', 'Statue'], []], records);
    g.put(0, 'Statue');
    g.act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Crypt') });
    expect(g.snap.pending).toBeFalsy();
    expect(g.t.cards[g.field('Crypt')[0]].tapped).toBe(true);
    expect(life(g)[0]).toBe(40);
    expect(notes(g)).toMatch(/Statue: that life total can't go down, so life can't be paid \(119\.8\)/);
  });

  it('an ability that costs life can\'t be activated then, nor with less life than the cost', () => {
    const g = table(CARDS, [['Jar', 'Statue'], []], records);
    g.put(0, 'Jar', 'Statue');
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Jar')[0], index: 0, pay: { self: true } })).toMatch(/can't pay 2 life/);
    const h = table(CARDS, [['Jar'], []], records);
    h.put(0, 'Jar');
    setup(h, { type: 'life', seat: 0, delta: -39 });
    h.act({ kind: 'start' });
    expect(h.refusal({ kind: 'activate', seat: 0, iid: h.field('Jar')[0], index: 0, pay: { self: true } })).toMatch(/only 1 life \(119\.4\)/);
    setup(h, { type: 'life', seat: 0, delta: 5 });
    expect(h.refusal({ kind: 'activate', seat: 0, iid: h.field('Jar')[0], index: 0, pay: { self: true } })).toBeNull();
  });
});

describe('614.12 with 707.5: a permanent entering as a copy enters the way the copied card says', () => {
  const copying = (clone: string, original: string, answer?: (g: LiveTable) => (q: Q) => unknown) => {
    const g = table(CARDS, [[clone, original], []], records);
    g.put(0, original);
    if (original === 'Sprout') setup(g, { type: 'counter', seat: 0, iid: g.field('Sprout')[0], kind: '+1/+1', delta: 3 });
    if (original === 'Tale') setup(g, { type: 'counter', seat: 0, iid: g.field('Tale')[0], kind: 'lore', delta: 1 });
    g.act({ kind: 'start' });
    cast(g, clone);
    settle(g, answer ? answer(g) : picking(g, original));
    const copy = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].defId === clone)!;
    return { g, copy };
  };

  it('a copy of an "enters tapped" creature enters tapped', () => {
    const { g, copy } = copying('Mimic', 'Sloth');
    expect(chars(g, copy)?.name).toBe('Sloth');
    expect(g.t.cards[copy].tapped).toBe(true);
  });

  it('a copy of a 0/0 that enters with three counters gets them, and lives', () => {
    const { g, copy } = copying('Mimic', 'Sprout');
    expect(g.t.cards[copy]?.counters['+1/+1']).toBe(3);
    expect(g.field('Mimic')).toEqual([copy]);
  });

  it('a copy of "as this enters, choose a creature type" asks its controller, and remembers the type', () => {
    const asked: string[] = [];
    const { g, copy } = copying('Mimic', 'Throne', (t) => (q) => { asked.push(q.text); return picking(t, 'Throne')(q); });
    expect(asked.some((x) => /enters — choose a creature type/.test(x))).toBe(true);
    expect(g.t.cards[copy].chosen?.creature_type).toBeTruthy();
  });

  it('a copy of a Saga gets its lore counter as it enters, and chapter I triggers (714.3a)', () => {
    const { g, copy } = copying('Looking', 'Tale');
    expect(g.t.cards[copy].counters.lore).toBe(1);
    expect(life(g)[0]).toBe(43);
  });

  it('copying nothing: it enters as itself, with none of that', () => {
    const { g, copy } = copying('Looking', 'Tale', () => (q) => (q.kind === 'choose_objects' ? [] : true));
    expect(g.t.cards[copy].counters.lore ?? 0).toBe(0);
    expect(life(g)[0]).toBe(40);
  });
});

describe('614.12: "permanents enter tapped"', () => {
  it('doesn\'t tap itself; what enters later is tapped', () => {
    const g = table(CARDS, [['Orb', 'Bear'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Orb'); settle(g);
    expect(g.t.cards[g.field('Orb')[0]].tapped).toBe(false);
    cast(g, 'Bear'); settle(g);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(true);
  });

  it('nor what enters at the same time as it', () => {
    const g = table(CARDS, [['Orb', 'Bear', 'Recall'], []], records);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Orb'), g.hand('Bear')], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Recall'); settle(g);
    expect(g.field('Orb')).toHaveLength(1);
    expect(g.t.cards[g.field('Orb')[0]].tapped).toBe(false);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(false);
  });
});

describe('614.1a: a damage doubler that names no controller counts any source', () => {
  it('a third player\'s damage to my opponent and to their creature is doubled; damage to me is not', () => {
    const g = table(CARDS, [['Warden'], ['Shock', 'Shock', 'Shock'], ['Ogre']], records);
    g.put(0, 'Warden').put(2, 'Ogre');
    g.act({ kind: 'start' });
    giveSeat1Priority(g);
    cast(g, 'Shock', 1, [{ seat: 2 }]); settle(g);
    expect(life(g)).toEqual([40, 40, 36]);
    giveSeat1Priority(g);
    cast(g, 'Shock', 1, [g.field('Ogre', 2)[0]]); settle(g);
    expect(names(g, 'graveyard', 2)).toContain('Ogre');
    giveSeat1Priority(g);
    cast(g, 'Shock', 1, [{ seat: 0 }]); settle(g);
    expect(life(g)).toEqual([38, 40, 36]);
  });
});

describe('122.1h: finality counters', () => {
  it('a permanent with one is exiled instead of going to the graveyard from the battlefield', () => {
    const g = table(CARDS, [['Bear', 'Murder'], []], records);
    g.put(0, 'Bear');
    setup(g, { type: 'counter', seat: 0, iid: g.field('Bear')[0], kind: 'finality', delta: 1 });
    g.act({ kind: 'start' });
    cast(g, 'Murder', 0, [g.field('Bear')[0]]); settle(g);
    expect(names(g, 'exile')).toEqual(['Bear']);
    expect(names(g, 'graveyard')).toEqual(['Murder']);
    expect(notes(g)).toMatch(/Bear has a finality counter: it's exiled instead \(122\.1h\)/);
  });
});

describe('614.10: skipping', () => {
  const nextTurn = (g: LiveTable) => { g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' }); settle(g, (q) => (q.kind === 'choose_objects' ? [] : false)); return g.t.activeSeat; };

  it('"skips their next turn", twice: the next two turns of that player don\'t happen (614.10a), and the table is told', () => {
    const g = table(CARDS, [['Slumber', 'Slumber'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Slumber'); settle(g);
    cast(g, 'Slumber'); settle(g);
    expect(nextTurn(g)).toBe(0);
    expect(notes(g)).toMatch(/Ana skips this turn \(614\.10\)/);
    expect(nextTurn(g)).toBe(0);
    expect(nextTurn(g)).toBe(1);
    expect(g.snap.overlay.skips ?? []).toEqual([]);
  });

  it('a skipped combat phase is said to the table', () => {
    const g = table(CARDS, [['Daze', 'Bear'], []], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Daze'); settle(g);
    toStep(g, 'main2');
    expect(notes(g)).toMatch(/Gabo skips this combat phase \(614\.10\)/);
  });
});

describe('replacement effects the reader now reads from a card\'s words (614.1a, 614.1c)', () => {
  const TEXT: Record<string, CardSpec> = {
    Kiln: ['Enchantment', 'If a green or artifact source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 3 instead.', undefined, 3],
    Spikes: ['Enchantment', 'If a source you control would deal noncombat damage to an opponent, it deals that much damage plus 2 instead.', undefined, 3],
    Hollow: ['Land', 'If you control three or more other lands, this land enters tapped.'],
    Torpor: ['Creature — Beast', 'This creature enters tapped with two stun counters on it.', ['6', '6'], 4],
  };

  it('"that much damage plus N" from a source you control of a colour or a type; any source you control for noncombat damage to an opponent', () => {
    const g = table(TEXT, [['Kiln', 'Shock', 'Shock'], ['Ogre']], {});
    g.put(0, 'Kiln').put(1, 'Ogre');
    g.act({ kind: 'start' });
    // A colourless instant isn't a green or artifact source.
    cast(g, 'Shock', 0, [{ seat: 1 }]); settle(g);
    expect(life(g)[1]).toBe(38);
    const h = printed(table(TEXT, [['Kiln', 'Spikes', 'Shock', 'Shock'], ['Ogre']], {}), 'Shock', { colors: ['G'] });
    h.put(0, 'Kiln').put(1, 'Ogre');
    h.act({ kind: 'start' });
    cast(h, 'Shock', 0, [h.field('Ogre', 1)[0]]); settle(h);
    expect(names(h, 'graveyard', 1)).toContain('Ogre');
    // With the second one too: 2, plus 3, plus 2 (to an opponent; either order gives 7, so nobody is asked).
    h.put(0, 'Spikes');
    cast(h, 'Shock', 0, [{ seat: 1 }]); settle(h);
    expect(h.snap.pending).toBeFalsy();
    expect(life(h)[1]).toBe(33);
  });

  it('"if you control three or more other lands, this enters tapped": untapped with two, tapped with three', () => {
    const run = (lands: number) => {
      const g = table(TEXT, [['Hollow', 'Forest', 'Forest', 'Forest'], []], {});
      for (let k = 0; k < lands; k++) g.put(0, 'Forest');
      g.act({ kind: 'start' });
      g.act({ kind: 'play_land', seat: 0, iid: g.hand('Hollow') });
      return g.t.cards[g.field('Hollow')[0]].tapped;
    };
    expect(run(2)).toBe(false);
    expect(run(3)).toBe(true);
  });

  it('"enters tapped with two stun counters on it": both', () => {
    const g = table(TEXT, [['Torpor'], []], {});
    g.act({ kind: 'start' });
    cast(g, 'Torpor'); settle(g);
    const c = g.t.cards[g.field('Torpor')[0]];
    expect([c.tapped, c.counters.stun]).toEqual([true, 2]);
  });
});
