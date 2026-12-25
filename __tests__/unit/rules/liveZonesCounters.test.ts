/**
 * Counters at the live table: +1/+1 and -1/-1 cancel out (704.5q); "enters with N counters" and
 * "put a counter" through doublers (the affected permanent's controller orders them, 616.1);
 * proliferate; moving counters; a token copy doesn't copy counters (707.2); loyalty; keyword
 * counters give the keyword (122.1b); "whenever one or more counters are put" triggers once per
 * permanent; -1/-1 counters kill through indestructible (704.5f).
 *
 * Made-up cards; records given directly.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, chars, type CardSpec, etb, expectReplays, kw, life, notes, picking, printed, rec, settle, setup, spell, table, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Hydra: ['Creature — Hydra', '', ['0', '0'], 2],
  Season: ['Enchantment', '', undefined, 5],
  Scales: ['Enchantment', '', undefined, 1],
  Rally: ['Sorcery', ''],
  Wither: ['Instant', ''],
  Spread: ['Sorcery', ''],
  Shift: ['Instant', ''],
  Twin: ['Sorcery', ''],
  Wings: ['Instant', ''],
  Coach: ['Creature — Human', '', ['1', '1'], 2],
  Wall: ['Creature — Wall', '', ['0', '4'], 2],
  Mage: ['Legendary Planeswalker — Mage', '', undefined, 3],
  Venom: ['Sorcery', ''],
};
const records: Record<string, CardBehaviour> = {
  Hydra: rec('Hydra', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', counter: '+1/+1', amount: 2 } }]),
  // "If an effect would put one or more counters on a permanent you control, it puts twice that many instead."
  Season: rec('Season', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } } }]),
  // "If one or more +1/+1 counters would be put on a creature you control, that many plus one are put on it instead."
  Scales: rec('Scales', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', counter: '+1/+1', filter: { quantifier: 'a', types: ['creature'], controller: 'you' }, plus: 1 } }]),
  // "Put a +1/+1 counter on each creature you control."
  Rally: spell('Rally', [{ kind: 'add_counters', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 1 }]),
  // "Put two -1/-1 counters on target creature."
  Wither: spell('Wither', [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '-1/-1', amount: 2 }]),
  Spread: spell('Spread', [{ kind: 'keyword_action', name: 'proliferate' }]),
  // "Move all +1/+1 counters from target creature onto another target creature."  (given as two picks)
  Shift: spell('Shift', [{ kind: 'move_counters', from: { quantifier: 'target', types: ['creature'] }, to: { quantifier: 'chosen', types: ['creature'], notThat: true }, counter: '+1/+1', amount: 'all' }]),
  // "Create a token that's a copy of target creature."
  Twin: spell('Twin', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'target', types: ['creature'] } } }]),
  // "Put a flying counter on target creature."
  Wings: spell('Wings', [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: 'flying', amount: 1 }]),
  // "Whenever one or more +1/+1 counters are put on a creature you control, you gain 1 life."
  Coach: rec('Coach', [{ kind: 'triggered', event: { on: 'counter_placed', counter: '+1/+1', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  Wall: rec('Wall', [kw('indestructible'), kw('defender')]),
  // "+1: You gain 2 life." / "−2: This deals 2 damage to any target."
  Mage: rec('Mage', [
    { kind: 'activated', costs: [{ kind: 'loyalty', amount: 1 }], effects: [{ kind: 'gain_life', who: 'you', amount: 2 }], isManaAbility: false, timing: 'sorcery' },
    { kind: 'activated', costs: [{ kind: 'loyalty', amount: -2 }], effects: [{ kind: 'damage', to: 'any_target', amount: 2 }], isManaAbility: false, timing: 'sorcery' },
  ]),
  // "Target player gets two poison counters."
  Venom: spell('Venom', [{ kind: 'add_counters', what: 'target_player', counter: 'poison', amount: 2 }]),
};
const all = (q: Q) => (q.kind === 'choose_objects' ? q.among : q.kind === 'order_items' ? q.items.map((i) => i.id) : true);

describe('+1/+1 and -1/-1 counters', () => {
  it('cancel each other out (704.5q): two +1/+1 and two -1/-1 leave none; the creature is its printed size', () => {
    const g = table(CARDS, [['Wither', 'Wither', 'Bear', 'Ogre']], records);
    g.put(0, 'Bear', 'Ogre');
    const bear = g.field('Bear')[0], ogre = g.field('Ogre')[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 2 }, { type: 'counter', seat: 0, iid: ogre, kind: '+1/+1', delta: 3 });
    g.act({ kind: 'start' });
    cast(g, 'Wither', 0, [bear]); settle(g);
    cast(g, 'Wither', 0, [ogre]); settle(g);
    expect(board(g)).toEqual([{ battlefield: ['Bear 2/2', 'Ogre 5/5 +1/+1×1'], graveyard: ['Wither', 'Wither'] }]);
    expectReplays(g);
  });

  it('-1/-1 counters kill a creature with toughness 0, indestructible or not (704.5f)', () => {
    const g = table(CARDS, [['Wither', 'Wither', 'Wall']], records);
    g.put(0, 'Wall').act({ kind: 'start' });
    const wall = g.field('Wall')[0];
    cast(g, 'Wither', 0, [wall]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Wall -2/2 -1/-1×2 defender indestructible']);
    cast(g, 'Wither', 0, [wall]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Wall', 'Wither', 'Wither'] }]);
    // In the graveyard it has no counters.
    expect(g.t.cards[wall].counters).toEqual({});
    expectReplays(g);
  });
});

describe('doublers', () => {
  it('"enters with two +1/+1 counters" with a doubler: four', () => {
    const g = table(CARDS, [['Hydra', 'Season']], records);
    g.put(0, 'Season').act({ kind: 'start' });
    cast(g, 'Hydra'); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Hydra 4/4 +1/+1×4', 'Season']);
    expectReplays(g);
  });

  it('"plus one" and "twice" together: the controller orders them; plus one first gives the most (2 + 1) × 2 = 6', () => {
    const g = table(CARDS, [['Hydra', 'Season', 'Scales']], records);
    g.put(0, 'Season', 'Scales').act({ kind: 'start' });
    cast(g, 'Hydra'); settle(g, (q) => (q.kind === 'choose_option' ? q.options.findIndex((o) => /\+1/.test(o)) : true));
    expect(g.t.cards[g.field('Hydra')[0]].counters['+1/+1']).toBe(6);
    expectReplays(g);
  });

  it('"put a +1/+1 counter on each creature you control" with "plus one": each gets two; an opponent\'s doubler doesn\'t help', () => {
    const g = table(CARDS, [['Rally', 'Scales', 'Bear', 'Elf', 'Coach'], ['Season', 'Ogre']], records);
    g.put(0, 'Scales', 'Bear', 'Elf', 'Coach').put(1, 'Season', 'Ogre').act({ kind: 'start' });
    cast(g, 'Rally'); settle(g, all);
    expect(board(g)).toEqual([{ battlefield: ['Bear 4/4 +1/+1×2', 'Coach 3/3 +1/+1×2', 'Elf 3/3 +1/+1×2', 'Scales'], graveyard: ['Rally'] }, { battlefield: ['Ogre 4/4', 'Season'] }]);
    // "Whenever one or more +1/+1 counters are put on a creature you control": once per creature (three), not per counter.
    expect(life(g)).toEqual([43, 40]);
    expectReplays(g);
  });
});

describe('proliferate (701.34)', () => {
  it('each chosen permanent gets one more of each kind it has; each chosen player one more poison; things without counters aren\'t offered', () => {
    const g = table(CARDS, [['Spread', 'Venom', 'Bear', 'Ogre', 'Mage'], ['Elf']], records);
    g.put(0, 'Bear', 'Ogre').put(1, 'Elf');
    const bear = g.field('Bear')[0], elf = g.field('Elf', 1)[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 1 }, { type: 'counter', seat: 0, iid: bear, kind: 'flying', delta: 1 }, { type: 'counter', seat: 1, iid: elf, kind: '-1/-1', delta: 0 });
    printed(g, 'Mage', { loyalty: '3' }).act({ kind: 'start' });
    cast(g, 'Mage'); settle(g);
    const mage = g.field('Mage')[0];
    expect(g.t.cards[mage].counters.loyalty).toBe(3);
    cast(g, 'Venom', 0, [{ seat: 1 }]); settle(g);
    cast(g, 'Spread');
    let offered: string[] = [];
    settle(g, (q) => { if (q.kind === 'choose_objects') { offered = q.among; return q.among; } return true; });
    expect(offered.sort()).toEqual([bear, mage, 'p1'].sort());
    expect(g.t.cards[bear].counters).toEqual({ '+1/+1': 2, flying: 2 });
    expect(g.t.cards[mage].counters.loyalty).toBe(4);
    expect(g.t.players[1].poison).toBe(3);
    expect(g.t.players[0].poison).toBe(0);
    expectReplays(g);
  });
});

describe('moving, copying and keyword counters', () => {
  it('moving counters: they leave one creature and land on the other (they are put there: "plus one" applies)', () => {
    const g = table(CARDS, [['Shift', 'Bear', 'Ogre']], records);
    g.put(0, 'Bear', 'Ogre');
    const bear = g.field('Bear')[0], ogre = g.field('Ogre')[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 3 });
    g.act({ kind: 'start' });
    cast(g, 'Shift', 0, [bear]); settle(g, picking(g, ogre));
    expect(board(g)).toEqual([{ battlefield: ['Bear 2/2', 'Ogre 7/7 +1/+1×3'], graveyard: ['Shift'] }]);
    expect(notes(g)).not.toMatch(/by hand/);
    expectReplays(g);
  });

  it('a token copy of a creature with counters and an Aura is a plain copy: no counters, no Aura (707.2)', () => {
    const g = table({ ...CARDS, 'Holy Strength': ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+2.'] }, [['Twin', 'Bear', 'Holy Strength']], records);
    g.put(0, 'Bear', 'Holy Strength');
    const bear = g.field('Bear')[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 2 }, { type: 'attach', seat: 0, iid: g.field('Holy Strength')[0], to: bear });
    g.act({ kind: 'start' });
    cast(g, 'Twin', 0, [bear]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 2/2 token', 'Bear 5/6 +1/+1×2', 'Holy Strength on:Bear']);
    expectReplays(g);
  });

  it('a keyword counter gives the keyword while it is there (122.1b), and is gone when the creature changes zones', () => {
    const g = table({ ...CARDS, Blink: ['Instant', ''] }, [['Wings', 'Bear', 'Blink']], { ...records, Blink: spell('Blink', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'], controller: 'you' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }]) });
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Wings', 0, [bear]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 2/2 flying×1 flying']);
    expect(chars(g, bear)?.keywords).toContain('flying');
    cast(g, 'Blink', 0, [bear]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Bear 2/2']);
    expectReplays(g);
  });
});

describe('loyalty (306.5)', () => {
  it('enters with its loyalty; +1 and −2 change it; one ability a turn; at 0 it goes to the graveyard (704.5i)', () => {
    const g = table(CARDS, [['Mage', 'Shock'], ['Bear']], records);
    printed(g.put(1, 'Bear'), 'Mage', { loyalty: '3' }).act({ kind: 'start' });
    cast(g, 'Mage'); settle(g);
    const mage = g.field('Mage')[0];
    expect(g.t.cards[mage].counters.loyalty).toBe(3);
    g.act({ kind: 'activate', seat: 0, iid: mage, index: 1, pay: { self: true } });
    settle(g, picking(g, 'Bear'));
    expect(g.t.cards[mage].counters.loyalty).toBe(1);
    expect(board(g)[1]).toEqual({ graveyard: ['Bear'] });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: mage, index: 0, pay: { self: true } })).toMatch(/loyalty|once|turn/i);
    // Damage removes loyalty (120.3c): 2 damage on 1 loyalty → gone.
    cast(g, 'Shock', 0, [mage]); settle(g);
    expect(board(g)).toEqual([{ graveyard: ['Mage', 'Shock'] }, { graveyard: ['Bear'] }]);
    expectReplays(g);
  });
});
void etb;
