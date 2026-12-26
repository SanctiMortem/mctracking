/**
 * Rules council, block B13a (702.2–702.50, keyword abilities): what the section check found, each
 * pinned on the phone path with made-up cards.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, chars, type CardSpec, kw, life, names, notes, rec, settle, spell, table, toStep, type LiveTable, type Q } from './liveZonesKit';

const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : q.kind === 'order_items' ? q.items.map((i) => i.id) : q.kind === 'choose_option' ? 0 : true);
/** Pass priority until something is asked (or the stack is empty). */
const toQuestion = (g: LiveTable) => { for (let k = 0; k < 8 && !g.snap.pending && g.snap.stack.items.length; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! }); return g; };
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a as never });
const stackTexts = (g: LiveTable) => g.snap.stack.items.map((i) => i.text);

describe('702.21a: ward', () => {
  const CARDS: Record<string, CardSpec> = {
    Hero: ['Legendary Creature — Human', '', ['3', '3'], 3],
    Banner: ['Enchantment', ''],
    Aegis: ['Instant', ''],
    Twin: ['Creature — Spirit', '', ['2', '4'], 3],
    Sentry: ['Creature — Soldier', 'Ward {2}', ['2', '2'], 2],
    Hoarder: ['Creature — Dragon', '', ['5', '5'], 5],
    Sweep: ['Instant', 'Destroy all creatures.'],
    Sear: ['Instant', "This spell can't be countered.\nSear deals 2 damage to any target."],
  };
  const records: Record<string, CardBehaviour> = {
    // "Legendary creatures you control have ward {1}", the keyword given as an ability with its cost.
    Banner: rec('Banner', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], supertypes: ['legendary'], controller: 'you' }, keywords: [], abilities: [kw('ward', '{1}')], layer: '6' } } as never]),
    // "Target creature you control gains ward {2} until end of turn."
    Aegis: spell('Aegis', [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'], controller: 'you' }, keywords: [], abilities: [kw('ward', '{2}')], duration: 'end_of_turn' } as never]),
    // Two ward abilities: {1}, and pay 2 life.
    Twin: rec('Twin', [kw('ward', '{1}'), { kind: 'keyword', name: 'ward', cost: [{ kind: 'pay_life', amount: 2 }] } as Ability]),
    // "Ward—Sacrifice three nonland permanents."
    Hoarder: rec('Hoarder', [{ kind: 'keyword', name: 'ward', cost: [{ kind: 'sacrifice', what: { quantifier: 'a', count: 3, noun: 'permanent', notTypes: ['land'] } }] } as Ability]),
  };
  /** Seat 1 has `field` on the battlefield; seat 0 casts `spellName` at seat 1's `target`. */
  const aimed = (field: string[], target: string, spellName = 'Shock', hand: string[] = []) => {
    const g = table(CARDS, [[spellName, ...hand, 'Forest', 'Forest'], field], records);
    // (Two lands to pay a ward cost with: a caster without the mana isn't asked, 118.3.)
    g.put(0, 'Forest', 'Forest').put(1, ...field);
    g.act({ kind: 'start' });
    cast(g, spellName, 0, [g.field(target, 1)[0]]);
    return g;
  };

  it('B13a-02: ward given by a static ability exists: the trigger goes on the stack and unpaid counters the spell', () => {
    const g = aimed(['Hero', 'Banner'], 'Hero');
    expect(chars(g, g.field('Hero', 1)[0])?.keywords).toContain('ward {1}');
    expect(g.stackNames()).toEqual(['Shock', 'Hero']);
    expect(g.snap.stack.items[1]).toMatchObject({ kind: 'triggered', controller: 1 });
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0, costs: '{1}' });
    expect(g.question!.text).toBe('Gabo: Hero — pay {1}, or Shock is countered');
    answer(g, false);
    settle(g, first);
    expect(names(g, 'graveyard', 0)).toEqual(['Shock']);
    expect(g.field('Hero', 1)).toHaveLength(1);
    expect(notes(g)).toMatch(/Shock: countered by ward \(Hero\)/);
  });

  it('B13a-02: ward given until end of turn is on the creature with its cost', () => {
    const g = table(CARDS, [['Aegis', 'Bear'], []], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Aegis', 0, [g.field('Bear')[0]]);
    settle(g, first);
    expect(chars(g, g.field('Bear')[0])?.keywords).toContain('ward {2}');
  });

  it('B13a-03: each ward ability triggers on its own; every one is paid or the spell is countered', () => {
    const g = aimed(['Twin'], 'Twin');
    // Two different abilities of one player at the same time: that player orders them (603.3b).
    const q = g.question!;
    expect(q).toMatchObject({ kind: 'order_items', seat: 1 });
    g.act({ kind: 'answer', seat: 1, answer: q.kind === 'order_items' ? q.items.map((i) => i.id) : [] });
    expect(g.stackNames()).toEqual(['Shock', 'Twin', 'Twin']);
    toQuestion(g);
    expect(g.question!.text).toBe('Gabo: Twin — pay 2 life, or Shock is countered');
    answer(g, true);
    expect(life(g)).toEqual([38, 40]);
    toQuestion(g);
    expect(g.question!.text).toBe('Gabo: Twin — pay {1}, or Shock is countered');
    answer(g, false);
    settle(g, first);
    expect(names(g, 'graveyard', 0)).toEqual(['Shock']);
    expect(g.t.cards[g.field('Twin', 1)[0]].counters?.damage ?? 0).toBe(0);
  });

  it('B13a-04: the caster may respond to the ward trigger; paid, the spell resolves', () => {
    const g = aimed(['Sentry', 'Elf'], 'Sentry', 'Shock', ['Murder']);
    expect(g.snap.stack.priority).toBe(0);
    // In response, with the ward trigger on the stack.
    cast(g, 'Murder', 0, [g.field('Elf', 1)[0]]);
    expect(g.stackNames()).toEqual(['Shock', 'Sentry', 'Murder']);
    toQuestion(g);
    expect(g.field('Elf', 1)).toHaveLength(0);
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0 });
    answer(g, true);
    settle(g, first);
    expect(g.field('Sentry', 1)).toHaveLength(0);
  });

  it('B13a-04: the warded permanent leaving before the trigger resolves changes nothing (603.3)', () => {
    const g = aimed(['Sentry'], 'Sentry', 'Murder', ['Sweep']);
    cast(g, 'Sweep');
    expect(g.stackNames()).toEqual(['Murder', 'Sentry', 'Sweep']);
    toQuestion(g);
    expect(g.field('Sentry', 1)).toHaveLength(0);
    expect(g.question!.text).toBe('Gabo: Sentry — pay {2}, or Murder is countered');
    answer(g, false);
    expect(g.stackNames()).toEqual([]);
    expect(notes(g)).toMatch(/Murder: countered by ward \(Sentry\)/);
  });

  it("B13a-04: a spell that can't be countered: the trigger resolves, nothing is asked, the spell stays (101.2)", () => {
    const g = aimed(['Sentry'], 'Sentry', 'Sear');
    expect(g.stackNames()).toEqual(['Sear', 'Sentry']);
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.text); return first(q); });
    expect(asked).toEqual([]);
    expect(notes(g)).toMatch(/Sear can't be countered/);
    expect(g.field('Sentry', 1)).toHaveLength(0);
  });

  it('own spells and abilities do not trigger ward', () => {
    const g = table(CARDS, [['Shock', 'Sentry'], []], records);
    g.put(0, 'Sentry');
    g.act({ kind: 'start' });
    cast(g, 'Shock', 0, [g.field('Sentry')[0]]);
    expect(g.stackNames()).toEqual(['Shock']);
  });

  it('B13a-09: the question reads the cost as the card words it', () => {
    const g = aimed(['Hoarder'], 'Hoarder', 'Murder');
    expect(stackTexts(g)[1]).toBe('Hoarder — ward (sacrifice 3 nonland permanents): Gabo pays or Murder is countered');
    toQuestion(g);
    // (Nothing to sacrifice: the cost can't be paid, so it isn't offered.)
    expect(g.snap.pending).toBeUndefined();
    expect(notes(g)).toMatch(/Murder: countered by ward \(Hoarder\)/);
    const h = table(CARDS, [['Murder', 'Relic', 'Bear', 'Elf'], ['Hoarder']], records);
    h.put(0, 'Relic', 'Bear', 'Elf'); h.put(1, 'Hoarder');
    h.act({ kind: 'start' });
    cast(h, 'Murder', 0, [h.field('Hoarder', 1)[0]]);
    toQuestion(h);
    expect(h.question!.text).toBe('Gabo: Hoarder — sacrifice 3 nonland permanents, or Murder is countered');
    expect(h.question).toMatchObject({ kind: 'pay', costs: 'sacrifice 3 nonland permanents' });
  });
});

describe('B13a-05 (702.16b, 601.2c): "protection from the color of your choice" on a target', () => {
  const CARDS: Record<string, CardSpec> = {
    Runer: ['Creature — Cleric', '{T}: Target creature you control gains protection from the color of your choice until end of turn.', ['1', '1'], 1],
    Giver: ['Creature — Cleric', '{T}: Another target creature you control gains protection from colorless or from the color of your choice until end of turn.', ['1', '1'], 1],
  };
  const run = (name: string, option?: number) => {
    const g = table(CARDS, [[name, 'Bear'], []]);
    g.put(0, name, 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field(name)[0], index: 0, pay: { self: true } });
    const asked: Q[] = [];
    const q0 = g.question!;
    return { g, q0, asked, go: () => settle(g, (q) => { asked.push(q); return q.kind === 'choose_objects' ? q.among.filter((i) => i === g.field('Bear')[0]) : q.kind === 'choose_option' ? (asked.filter((x) => x.kind === 'choose_option').length === 1 && option !== undefined ? option : q.options.length - 1) : true; }) };
  };

  it('the target is asked as the ability is activated, the colour as it resolves', () => {
    const { g, q0, go } = run('Runer');
    expect(q0).toMatchObject({ kind: 'choose_objects', seat: 0 });
    go();
    expect((chars(g, g.field('Bear')[0])?.keywords ?? []).some((k) => /^protection from (white|blue|black|red|green)$/.test(k))).toBe(true);
  });

  it('"colorless or the color of your choice": one shared target ("another": not itself), then the choice', () => {
    const { g, q0, go } = run('Giver', 0);
    expect(q0.kind).toBe('choose_objects');
    expect(q0.kind === 'choose_objects' ? q0.among : []).toEqual([g.field('Bear')[0]]);
    go();
    expect(chars(g, g.field('Bear')[0])?.keywords).toContain('protection from colorless');
    const second = run('Giver', 1);
    second.go();
    expect((chars(second.g, second.g.field('Bear')[0])?.keywords ?? []).some((k) => /^protection from (white|blue|black|red|green)$/.test(k))).toBe(true);
  });
});

describe('B13a-06 (702.24a): cumulative upkeep whose cost is not a payment', () => {
  const CARDS: Record<string, CardSpec> = {
    Brazier: ['Enchantment', 'Cumulative upkeep—Add {R}.'],
    Toll: ['Enchantment', 'Cumulative upkeep—Put a -1/-1 counter on a creature you control.'],
  };
  const upkeep = (g: LiveTable, pay: boolean, asked: string[] = []) => toStep(g, 'upkeep', (q) => { asked.push(q.text); return q.kind === 'pay' ? pay : q.kind === 'choose_objects' ? [] : first(q); });

  it('"add {R}": the age counter, then that much mana for each counter, or it is sacrificed', () => {
    const g = table(CARDS, [['Brazier']]);
    g.put(0, 'Brazier');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    upkeep(g, true, asked); settle(g, (q) => { asked.push(q.text); return true; });
    const it = g.field('Brazier')[0];
    expect(g.t.cards[it].counters?.age).toBe(1);
    expect(asked.join('\n')).toMatch(/cumulative upkeep — add \{R\} for Brazier \(1 age counter\), or sacrifice it/);
    expect(notes(g)).toMatch(/Brazier: Gabo adds {R} /);
    asked.length = 0;
    upkeep(g, true, asked); settle(g, (q) => { asked.push(q.text); return true; });
    expect(g.t.cards[it].counters?.age).toBe(2);
    expect(asked.join('\n')).toMatch(/add \{R\}\{R\} for Brazier \(2 age counters\)/);
    upkeep(g, false); settle(g, () => false);
    expect(names(g, 'graveyard')).toEqual(['Brazier']);
  });

  it('a cost only the words give: the counter, the question, and a by-hand note when the player says it was paid', () => {
    const g = table(CARDS, [['Toll']]);
    g.put(0, 'Toll');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    upkeep(g, true, asked); settle(g, (q) => { asked.push(q.text); return true; });
    expect(g.t.cards[g.field('Toll')[0]].counters?.age).toBe(1);
    expect(asked.join('\n')).toMatch(/cumulative upkeep — pay Put a -1\/-1 counter on a creature you control/);
    expect(notes(g)).toMatch(/Toll: .*put a -1\/-1 counter on a creature you control\.? — do it by hand/i);
  });
});

describe('B13a-07 (702.33d, 702.33g, 603.4): "when you cast this spell, if it was kicked"', () => {
  const CARDS: Record<string, CardSpec> = {
    Sprout: ['Creature — Fungus', 'Kicker {1}{W}\nWhen you cast this spell, if it was kicked, exile target land.\nWhen you cast this spell, you gain 1 life.', ['3', '3'], 4],
  };
  const play = (kick: boolean) => {
    const g = table(CARDS, [['Sprout'], ['Forest', 'Forest']]);
    g.put(1, 'Forest', 'Forest');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sprout'), pay: { self: true } });
    const asked: Q[] = [];
    settle(g, (q) => { asked.push(q); return q.kind === 'pay' && /kick/i.test(q.text) ? kick : first(q); });
    return { g, asked };
  };

  it('unkicked: the trigger is not made, no land is asked for, nothing is asked about the kick afterwards', () => {
    const { g, asked } = play(false);
    expect(asked.map((q) => q.kind)).toEqual(['pay']);
    expect(g.field('Forest', 1)).toHaveLength(2);
    expect(life(g)).toEqual([41, 40]);
  });

  it('kicked: the land is asked for and exiled; whether it was kicked is known, never asked', () => {
    const { g, asked } = play(true);
    // (Its two cast triggers do different things: their player orders them, 603.3b.)
    expect(asked.map((q) => q.kind)).toEqual(['pay', 'order_items', 'choose_objects']);
    expect(asked.some((q) => /is it true/i.test(q.text))).toBe(false);
    expect(names(g, 'exile', 1)).toEqual(['Forest']);
    expect(life(g)).toEqual([41, 40]);
  });
});

describe('B13a-08: a keyword the engine does not run is said, once, as the card is cast or enters', () => {
  const CARDS: Record<string, CardSpec> = {
    Lancer: ['Creature — Knight', 'Flanking\nRampage 2', ['2', '2'], 2],
    Recall: ['Instant', 'Buyback {3}\nDraw a card.'],
    Tether: ['Enchantment — Aura', 'Enchant creature\nEnchant red permanent'],
    Stomper: ['Creature — Beast', 'Trample over planeswalkers', ['4', '4'], 4],
  };

  it('flanking and rampage on a creature; buyback on an instant', () => {
    const g = table(CARDS, [['Lancer', 'Recall']]);
    g.act({ kind: 'start' });
    cast(g, 'Lancer'); settle(g, first);
    expect(notes(g)).toMatch(/Lancer has flanking \(702\.25\), rampage 2 \(702\.23\): the engine doesn't run these abilities yet — do what they say by hand/);
    cast(g, 'Recall'); settle(g, first);
    expect(notes(g)).toMatch(/Recall has buyback \{3\} \(702\.27\): the engine doesn't run this ability yet — do what it says by hand/);
    expect(notes(g).match(/Lancer has flanking/g)).toHaveLength(1);
  });

  it('"trample over planeswalkers" and a second enchant line', () => {
    const g = table(CARDS, [['Stomper', 'Tether', 'Bear']]);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Stomper'); settle(g, first);
    expect(notes(g)).toMatch(/Stomper has trample over planeswalkers \(702\.19c; the engine treats it as plain trample\)/);
    cast(g, 'Tether'); settle(g, first);
    expect(notes(g)).toMatch(/Tether has a second enchant ability, "enchant red permanent" \(702\.5c; only the first is checked\)/);
  });
});

describe('B13a side remark: raising a hand while a question is asked', () => {
  it('the asked player keeps the question and its choices', () => {
    const g = table({}, [['Shock'], ['Bear']]);
    g.put(1, 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shock'), pay: { self: true } });
    const q = g.question;
    expect(q?.kind).toBe('choose_objects');
    g.act({ kind: 'hold', seat: 0, on: true });
    expect(g.question).toEqual(q);
    g.act({ kind: 'hold', seat: 1, on: true });
    expect(g.question).toEqual(q);
    answer(g, [g.field('Bear', 1)[0]]);
    expect(g.stackNames()).toEqual(['Shock']);
  });
});

void ({} as Effect);
