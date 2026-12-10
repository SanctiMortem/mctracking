/**
 * Rules council, block B06 (casting 601, activating 602, mana abilities 605, loyalty 606, linked
 * abilities 607), on the phone path with made-up cards (records given directly):
 *  - 601.2f / 118.9d: a spell cast "without paying its mana cost" still pays its additional costs,
 *    a chosen kicker and commander tax (903.8); one it can't pay isn't cast (601.2h).
 *  - 601.2h: a cast with nothing paid is said, never silent.
 *  - 601.3: a card in a graveyard or exile is cast only when something lets you: the engine asks.
 *  - 601.2c / 115.3: a target answer has the right number of different legal targets; a spell without
 *    enough legal targets can't be cast; "one or two targets" is asked as one to two.
 *  - 601.2c before 601.2h: targets are chosen before a cost takes a permanent away.
 *  - 601.2a: a spell on the stack is not a card in the hand.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, commander, type CardSpec, kw, names, notes, offered, picking, rec, settle, setup, spell, table } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Largesse: ['Sorcery', ''],
  Legacy: ['Sorcery', '', undefined, 3, '{2}{G}'],
  Toll: ['Sorcery', '', undefined, 2, '{1}{B}'],
  Kick: ['Sorcery', '', undefined, 1, '{U}'],
  Rite: ['Sorcery', 'Draw a card.', undefined, 2, '{1}{B}'],
  Echo: ['Sorcery', '', undefined, 2, '{1}{U}'],
  Twin: ['Sorcery', '', undefined, 1, '{U}'],
  Pair: ['Sorcery', '', undefined, 1, '{G}'],
  Break: ['Sorcery', '', undefined, 1, '{B}'],
  Altar: ['Artifact', '', undefined, 2],
  Chief: ['Legendary Creature — Goblin', '', ['2', '2'], 4, '{3}{R}'],
  Warden: ['Creature — Bird', '', ['2', '2'], 3],
  Inscribe: ['Instant', '', undefined, 1, '{G}'],
  Doubler: ['Enchantment', '', undefined, 4],
  'Other Doubler': ['Enchantment', '', undefined, 4],
  Scales: ['Enchantment', '', undefined, 1],
  Grow: ['Instant', '', undefined, 1, '{G}'],
  Bestower: ['Enchantment Creature — Spirit', '', ['2', '2'], 3, '{2}{W}'],
  'Aura Flash': ['Enchantment', '', undefined, 2],
  'Creature Flash': ['Enchantment', '', undefined, 2],
  'Sorc Rock': ['Artifact', '{T}: Add {B}. Activate only as a sorcery.', undefined, 2],
  'Mill Rock': ['Artifact', '{T}, Mill a card: Add {C}.', undefined, 2],
};

const freeFromHand: Effect = { kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'hand' } } as Effect;
const draw: Effect = { kind: 'draw', who: 'you', amount: 1 } as Effect;
const sacCreature = { kind: 'sacrifice' as const, what: { quantifier: 'a' as const, types: ['creature'] } };
const destroyTarget = { kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } } as Effect;

const records: Record<string, CardBehaviour> = {
  Largesse: spell('Largesse', [freeFromHand]),
  Legacy: rec('Legacy', [{ kind: 'spell', additionalCosts: [sacCreature], effects: [draw] }]),
  Toll: rec('Toll', [{ kind: 'spell', additionalCosts: [{ kind: 'pay_life', amount: 3 }], effects: [draw] }]),
  Kick: rec('Kick', [kw('kicker', '{2}'), { kind: 'spell', effects: [draw] }]),
  Echo: rec('Echo', [kw('flashback', '{3}'), { kind: 'spell', effects: [draw] }]),
  Twin: spell('Twin', [{ kind: 'tap', what: { quantifier: 'target', count: 2, types: ['creature'] } } as Effect]),
  Pair: spell('Pair', [{ kind: 'tap', what: { quantifier: 'target', count: 2, min: 1, types: ['creature'] } } as Effect]),
  Break: rec('Break', [{ kind: 'spell', additionalCosts: [sacCreature], effects: [destroyTarget] }]),
  Altar: rec('Altar', [{ kind: 'activated', costs: [sacCreature], effects: [destroyTarget], isManaAbility: false }]),
  Chief: rec('Chief', [{ kind: 'static', effect: { kind: 'alt_cost', costs: 'free' } } as never]),
  // Spells cast from graveyards or from exile cost {2} more.
  Warden: rec('Warden', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', castFrom: ['graveyard', 'exile'] }, delta: '+{2}', who: 'any' } } as never]),
  // Kicker; choose one; if it was kicked, choose any number instead.
  Inscribe: rec('Inscribe', [kw('kicker', '{2}'), { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 1, allIf: { kind: 'kicked' }, modes: [[draw], [{ kind: 'gain_life', who: 'you', amount: 3 } as Effect]] } as Effect] }]),
  Doubler: rec('Doubler', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } } } as never]),
  'Other Doubler': rec('Other Doubler', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } } } as never]),
  Scales: rec('Scales', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'counters', plus: 1, filter: { quantifier: 'a', noun: 'permanent', controller: 'you' } } } as never]),
  Bestower: rec('Bestower', [kw('bestow', '{3}{W}')]),
  'Aura Flash': rec('Aura Flash', [{ kind: 'static', effect: { kind: 'cast_as_though_flash', who: 'you', what: { quantifier: 'a', noun: 'spell', subtypes: ['Aura'] } } } as never]),
  'Creature Flash': rec('Creature Flash', [{ kind: 'static', effect: { kind: 'cast_as_though_flash', who: 'you', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } } } as never]),
  Grow: spell('Grow', [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 1 } as Effect]),
};

type G = ReturnType<typeof table>;
const answer = (g: G, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a as never });
const refusal = (g: G, a: unknown) => g.refusal({ kind: 'answer', seat: g.snap.pending!.seat, answer: a as never });
const inYard = (g: G, name: string, to: 'graveyard' | 'exile' = 'graveyard') => { const iid = g.hand(name); setup(g, { type: 'move', seat: 0, iids: [iid], to }); return iid; };

describe('601.2f / 118.9d: "without paying its mana cost" waives the mana cost only', () => {
  it('an additional cost (sacrifice a creature) is still paid by a spell an effect casts free', () => {
    const g = table(CARDS, [['Largesse', 'Legacy', 'Bear']], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Largesse');
    settle(g, picking(g, 'Legacy'));
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Largesse', 'Legacy']);
    expect(names(g, 'battlefield')).not.toContain('Bear');
  });

  it('an additional cost that cannot be paid: the spell is not cast and stays where it was (601.2h)', () => {
    const g = table(CARDS, [['Largesse', 'Legacy']], records);
    g.act({ kind: 'start' });
    cast(g, 'Largesse');
    settle(g, picking(g, 'Legacy'));
    expect(names(g, 'hand')).toContain('Legacy');
    expect(names(g, 'graveyard')).toEqual(['Largesse']);
    expect(notes(g)).toMatch(/Gabo's card isn't cast: its additional cost can't be paid/) /* still in the hand: not named to the table (400.2) */;
  });

  it('life as an additional cost is paid by the free spell', () => {
    const g = table(CARDS, [['Largesse', 'Toll']], records);
    g.act({ kind: 'start' });
    cast(g, 'Largesse');
    settle(g, picking(g, 'Toll'));
    expect(g.t.players[0].life).toBe(37);
    expect(names(g, 'graveyard').sort()).toEqual(['Largesse', 'Toll']);
  });

  it('a kicker chosen for a free spell is still charged, and said', () => {
    const g = table(CARDS, [['Largesse', 'Kick']], records);
    g.act({ kind: 'start' });
    cast(g, 'Largesse');
    settle(g, picking(g, 'Kick'));
    expect(notes(g)).toMatch(/Kick: only its mana cost is free: \{2\} \(kicker\) is still paid \(118\.9d\)/);
    expect(notes(g)).toMatch(/Kick: no mana was paid for \{2\}; pay it by hand/);
  });
});

describe('601.2h: a cast with nothing paid is said', () => {
  it('no source tapped and nothing floating: the note says what is owed', () => {
    const g = table(CARDS, [['Rite']], records);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rite') });
    expect(notes(g)).toMatch(/Rite: no mana was paid for \{1\}\{B\}; pay it by hand/);
  });
});

describe('903.8: commander tax on top of a free alternative cost', () => {
  it('the tax is still owed and said', () => {
    const g = table(CARDS, [['Chief']], records);
    const iid = commander(g, 'Chief');
    g.t = { ...g.t, players: g.t.players.map((p) => ({ ...p, commanderCasts: { Chief: 2 } })) } as never;
    g.start = g.t;
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid, info: { alt: 'other' } });
    expect(g.stackNames()).toEqual(['Chief']);
    expect(notes(g)).toMatch(/Chief: only its mana cost is free: 4 \(commander tax\) is still paid \(118\.9d\)/);
    expect(notes(g)).toMatch(/Chief: no mana was paid for \{4\}; pay it by hand/);
  });
});

describe('601.3: casting from a graveyard or exile needs something that lets you', () => {
  it('a plain card in the graveyard: the engine asks; "no" refuses with the reason, "yes" casts it as the player\'s word', () => {
    const g = table(CARDS, [['Bear']], records);
    const bear = inYard(g, 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: bear, pay: { self: true } });
    expect(g.question?.kind).toBe('may');
    expect(g.question?.text).toMatch(/nothing the engine sees lets you cast Bear from the graveyard \(601\.3\)/);
    expect(g.stackNames()).toEqual([]);
    expect(refusal(g, false)).toMatch(/Bear: a card is cast from the graveyard only when something lets you \(601\.3\)/);
    answer(g, true);
    expect(g.stackNames()).toEqual(['Bear']);
    expect(notes(g)).toMatch(/cast Bear from the graveyard: the engine doesn't see what allows it/);
  });

  it('a card in exile with no permission is asked about too', () => {
    const g = table(CARDS, [['Rite']], records);
    const rite = inYard(g, 'Rite', 'exile');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: rite, pay: { self: true } });
    expect(g.question?.text).toMatch(/cast Rite from exile \(601\.3\)/);
  });

  it('flashback is its own permission: no question, and the card is exiled afterwards', () => {
    const g = table(CARDS, [['Echo']], records);
    const echo = inYard(g, 'Echo');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: echo, info: { alt: 'flashback' }, pay: { self: true } });
    expect(g.snap.pending).toBeUndefined();
    settle(g);
    expect(names(g, 'exile')).toEqual(['Echo']);
    expect(notes(g)).not.toMatch(/doesn't see what allows it/);
  });

  it('the same flashback card for its printed cost (no flashback chosen) is asked about', () => {
    const g = table(CARDS, [['Echo']], records);
    const echo = inYard(g, 'Echo');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: echo, pay: { self: true } });
    expect(g.question?.kind).toBe('may');
  });
});

describe('601.2c / 115.3: target answers', () => {
  it('one "any target": no answer and two answers are refused', () => {
    const g = table(CARDS, [['Shock', 'Bear', 'Elf']], records);
    g.put(0, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Shock');
    const [bear, elf] = [g.field('Bear')[0], g.field('Elf')[0]];
    expect(refusal(g, [])).toMatch(/Choose 1 target \(601\.2c\)/);
    expect(refusal(g, [bear, elf])).toMatch(/Choose 1 target \(601\.2c\)/);
    answer(g, [elf]);
    settle(g);
    expect(names(g, 'graveyard').sort()).toEqual(['Elf', 'Shock']);
  });

  it('"two target creatures": the same one twice is refused (115.3)', () => {
    const g = table(CARDS, [['Twin', 'Bear', 'Elf']], records);
    g.put(0, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Twin');
    const [bear, elf] = [g.field('Bear')[0], g.field('Elf')[0]];
    expect(refusal(g, [bear, bear])).toMatch(/same target can't be chosen twice/);
    expect(refusal(g, [bear])).toMatch(/Choose 2 targets/);
    answer(g, [bear, elf]);
    settle(g);
    expect(g.t.cards[bear].tapped && g.t.cards[elf].tapped).toBe(true);
  });

  it('"two target creatures" with one creature can\'t be cast: nothing happens', () => {
    const g = table(CARDS, [['Twin', 'Bear']], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Twin'), pay: { self: true } })).toMatch(/Twin: it needs 2 legal targets and there is only 1 \(601\.2c\)/);
  });

  it('targets sent with the cast are held to the same rules', () => {
    const g = table(CARDS, [['Twin', 'Bear', 'Elf', 'Relic']], records);
    g.put(0, 'Bear', 'Elf', 'Relic');
    g.act({ kind: 'start' });
    const [bear, relic] = [g.field('Bear')[0], g.field('Relic')[0]];
    const withTargets = (ids: string[]) => g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Twin'), pay: { self: true }, targets: { t0: ids.map((iid) => ({ iid })) } });
    expect(withTargets([bear, bear])).toMatch(/same target can't be chosen twice/);
    expect(withTargets([bear, relic])).toMatch(/not a legal target/);
    expect(withTargets([bear])).toMatch(/choose 2 targets/);
  });

  it('"one or two target creatures" is asked as one to two, and one may be chosen', () => {
    const g = table(CARDS, [['Pair', 'Bear', 'Elf']], records);
    g.put(0, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Pair');
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 1, max: 2 });
    const [bear, elf] = [g.field('Bear')[0], g.field('Elf')[0]];
    answer(g, [bear]);
    settle(g);
    expect(g.t.cards[bear].tapped).toBe(true);
    expect(g.t.cards[elf].tapped).toBeFalsy();
  });
});

describe('601.2c before 601.2h: targets are chosen before the costs are paid', () => {
  it('a spell whose cost sacrifices a creature can target the only creature: cast, sacrificed, and the spell does nothing', () => {
    const g = table(CARDS, [['Break', 'Bear']], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Break');
    expect(g.question?.text).toMatch(/choose a target for Break \(before its cost is paid, 601\.2c\)/);
    expect(offered(g)).toEqual([g.field('Bear')[0]]);
    answer(g, [g.field('Bear')[0]]);
    expect(names(g, 'graveyard')).toEqual(['Bear']);
    expect(g.stackNames()).toEqual(['Break']);
    settle(g);
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Break']);
  });

  it('with two creatures the one that will be sacrificed is offered as a target too', () => {
    const g = table(CARDS, [['Break', 'Bear', 'Elf']], records);
    g.put(0, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Break');
    const [bear, elf] = [g.field('Bear')[0], g.field('Elf')[0]];
    expect(offered(g).sort()).toEqual([bear, elf].sort());
    answer(g, [elf]);
    expect(g.question?.text).toMatch(/sacrifice 1 for Break/);
    answer(g, [bear]);
    settle(g);
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Break', 'Elf']);
  });

  it('an activated ability too (602.2b)', () => {
    const g = table(CARDS, [['Altar', 'Bear']], records);
    g.put(0, 'Altar', 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Altar')[0], index: 0 });
    expect(offered(g)).toEqual([g.field('Bear')[0]]);
    answer(g, [g.field('Bear')[0]]);
    expect(g.stackNames()).toEqual(['Altar']);
    settle(g);
    expect(names(g, 'graveyard')).toEqual(['Bear']);
  });
});

describe('601.2a: a spell on the stack is not in the hand', () => {
  it('"cast a card from your hand" does not offer the spell that is resolving', () => {
    const g = table(CARDS, [['Largesse', 'Rite']], records);
    g.act({ kind: 'start' });
    cast(g, 'Largesse');
    g.act({ kind: 'pass', seat: 0 });
    expect(offered(g).map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Rite']);
  });
});

describe('601.2f: a cost increase for spells cast from a graveyard or exile', () => {
  it('is part of the total of a flashback spell, and not of a spell cast from the hand', () => {
    const g = table(CARDS, [['Echo', 'Rite', 'Warden']], records);
    g.put(0, 'Warden');
    const echo = inYard(g, 'Echo');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: echo, info: { alt: 'flashback' } });
    expect(g.snap.stack.items[0].cast?.manaSpent).toBe(5);
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rite') });
    expect(g.snap.stack.items[0].cast?.manaSpent).toBe(2);
  });
});

describe('601.4: a kicked modal spell that may then have more modes', () => {
  const start = () => {
    const g = table(CARDS, [['Inscribe']], records);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Inscribe'), pay: { self: true } });
    return g;
  };
  it('the kicker is asked before the modes; kicked, both modes may be chosen', () => {
    const g = start();
    expect(g.question?.kind).toBe('pay');
    answer(g, true);
    expect(g.question).toMatchObject({ kind: 'choose_modes', min: 1, max: 2 });
    answer(g, ['0', '1']);
    settle(g);
    expect(g.t.players[0].life).toBe(43);
    expect(names(g, 'graveyard')).toEqual(['Inscribe']);
  });
  it('not kicked, exactly one mode: two are refused', () => {
    const g = start();
    answer(g, false);
    expect(g.question).toMatchObject({ kind: 'choose_modes', min: 1, max: 1 });
    expect(refusal(g, ['0', '1'])).toMatch(/Choose 1 mode \(700\.2a\)/);
  });
});

describe('601.3b: a flash permission looks at the spell as it is cast (bestowed: an Aura, not a creature spell)', () => {
  const withShockOnStack = (permission: string) => {
    const g = table(CARDS, [['Shock', 'Bestower', permission, 'Bear']], records);
    g.put(0, permission, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Shock');
    answer(g, [offered(g)[0]]);
    return g;
  };
  it('"Aura spells as though they had flash": the bestowed cast is allowed, the plain creature cast is not', () => {
    const g = withShockOnStack('Aura Flash');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Bestower'), pay: { self: true } })).toMatch(/Only when the stack is empty/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Bestower'), info: { alt: 'bestow' }, pay: { self: true } })).toBeNull();
  });
  it('"creature spells as though they had flash": the plain cast is allowed, the bestowed one is not', () => {
    const g = withShockOnStack('Creature Flash');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Bestower'), pay: { self: true } })).toBeNull();
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Bestower'), info: { alt: 'bestow' }, pay: { self: true } })).toMatch(/Only when the stack is empty/);
  });
});

describe('605.1: mana abilities', () => {
  it('"activate only as a sorcery" on a mana ability is enforced (602.5d)', () => {
    const g = table(CARDS, [['Shock', 'Sorc Rock', 'Bear']], records);
    g.put(0, 'Sorc Rock', 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Shock');
    answer(g, [offered(g)[0]]);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Sorc Rock')[0], index: 0 })).toMatch(/Activate only as a sorcery/);
    settle(g);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Sorc Rock')[0], index: 0 })).toBeNull();
  });
  it('an ability whose cost mills a card is not a mana ability: it uses the stack (605.1a)', () => {
    const g = table(CARDS, [['Mill Rock']], records);
    g.put(0, 'Mill Rock');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Mill Rock')[0], index: 0 });
    expect(g.stackNames()).toEqual(['Mill Rock']);
  });
});

describe('616.1: the order chosen for the same counter effects is remembered', () => {
  const asks = (g: G) => { const asked: string[] = []; settle(g, (q) => { if (q.kind === 'choose_option' && /which applies first/.test(q.text)) { asked.push(q.text); return q.options.indexOf('Scales (+1)'); } return picking(g, 'Bear')(q); }); return asked; };
  it('asked once, reused for the same effects, asked again when the set of effects changes', () => {
    const g = table(CARDS, [['Bear', 'Doubler', 'Scales', 'Other Doubler', 'Grow', 'Grow', 'Grow']], records);
    g.put(0, 'Bear', 'Doubler', 'Scales');
    g.act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Grow');
    expect(asks(g)).toHaveLength(1);
    // One counter, +1 first, then doubled: 4.
    expect(g.t.cards[bear].counters['+1/+1']).toBe(4);
    expect(notes(g)).toMatch(/Scales \(\+1\) then Doubler \(×2\) — that order is remembered for these effects/);
    cast(g, 'Grow');
    expect(asks(g)).toHaveLength(0);
    expect(g.t.cards[bear].counters['+1/+1']).toBe(8);
    // A third effect: a different set, so the player is asked again.
    g.put(0, 'Other Doubler');
    cast(g, 'Grow');
    expect(asks(g).length).toBeGreaterThan(0);
  });
});
