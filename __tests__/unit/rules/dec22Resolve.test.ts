/**
 * Resolution gaps the dec22 council checkers found (the record was right, the engine was not), at the live
 * table with made-up cards:
 *
 *  - E1  "target spell or nonland permanent an opponent controls": the words outside the alternatives bind the spell too.
 *  - E6  "return target spell to its owner's hand": the spell leaves the stack (not countered), its card goes home.
 *  - E9  "choose any number of target opponents; for each of those opponents …": the loop runs over the chosen ones.
 *  - E3  "you may sacrifice a creature; if you do, … the sacrificed creature's mana value" (608.2h).
 *  - E4  mana-value limits that are amounts, inside a dig's take filter and a reveal-until stop filter.
 *  - E5  "exile any number of cards from your graveyard with total mana value 4 or more" (collect evidence, 701.59a).
 *  - E10 "search for any number of creature cards with total mana value 6 or less": several, the total enforced.
 *  - E13 "put a creature card from your hand onto the battlefield; if it's an artifact, …": checked, not asked.
 *  - "put any number of cards from your hand on the bottom, then draw that many plus one" (the spell itself excluded).
 *  - "each player reveals until a nonland card; you may cast the cards exiled this way".
 */
import type { CardDef } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const spell = (name: string, typeLine: string, effects: Effect[]) => rec(name, typeLine, [{ kind: 'spell', effects }]);
const tool = (name: string, effects: Effect[]) => rec(name, 'Artifact', [{ kind: 'activated', costs: [], isManaAbility: false, effects }]);
const settle = (g: LiveTable) => { for (let i = 0; i < 40 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const refused = (g: LiveTable, a: unknown) => g.refusal({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const name = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid].defId].name;
const names = (g: LiveTable, seat: number, zone: 'hand' | 'battlefield' | 'graveyard' | 'library' | 'exile') => g.t.players[seat].zones[zone].map((x) => name(g, x));
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
/** Setup outside the engine: cards from the hand to the top of the library (first named ends on top) or to a graveyard. */
const toLibrary = (g: LiveTable, seat: number, ...cards: string[]) => { for (const n of [...cards].reverse()) { const e = { type: 'move' as const, seat, iids: [g.hand(n, seat)], to: 'library' as const, where: 'top' as const }; g.t = (require('@/game') as typeof import('@/game')).apply(g.t, e); g.log.push(e); } return g; };
const toGraveyard = (g: LiveTable, seat: number, ...cards: string[]) => { for (const n of cards) { const e = { type: 'move' as const, seat, iids: [g.hand(n, seat)], to: 'graveyard' as const }; g.t = (require('@/game') as typeof import('@/game')).apply(g.t, e); g.log.push(e); } return g; };

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Giant: ['Creature — Giant', '', ['4', '4'], 4, '{3}{G}'],
  Golem: ['Artifact Creature — Golem', '', ['3', '3'], 3, '{3}'],
  Rite: ['Sorcery', '', undefined, 2, '{1}{B}'],
  Quick: ['Instant', '', undefined, 1, '{U}'],
};
const RITE = spell('Rite', 'Sorcery', [{ kind: 'gain_life', who: 'you', amount: 1 }]);
const QUICK = spell('Quick', 'Instant', [{ kind: 'gain_life', who: 'you', amount: 1 }]);

describe('E1 / E6: spells as targets', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Hush: ['Instant', '', undefined, 2, '{1}{U}'], Shoo: ['Instant', '', undefined, 2, '{1}{U}'] };
  const records = {
    Rite: RITE, Quick: QUICK,
    // "Return target spell or nonland permanent an opponent controls to its owner's hand."
    Hush: spell('Hush', 'Instant', [{ kind: 'bounce', to: 'hand', what: { quantifier: 'target', controller: 'opponent', anyOf: [{ quantifier: 'target', noun: 'spell' }, { quantifier: 'target', noun: 'permanent', notTypes: ['land'] }] } }]),
    // "Return target spell to its owner's hand."
    Shoo: spell('Shoo', 'Instant', [{ kind: 'bounce', to: 'hand', what: { quantifier: 'target', noun: 'spell' } }]),
  };
  /** Seat 0 casts Rite, seat 1 answers with Quick; seat 0 has priority with both on the stack. */
  const setup = (card: string) => {
    const g = new LiveTable(CARDS, [['Rite', card, 'Bear'], ['Quick', 'Cub']], records).put(0, 'Bear').put(1, 'Cub').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rite'), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Quick', 1), pay: { self: true } });
    g.act({ kind: 'pass', seat: 1 });
    const [rite, quick] = g.snap.stack.items.map((x) => x.id);
    return { g, rite, quick };
  };

  it('E1: the outer "an opponent controls" binds the spell alternative too', () => {
    const { g, rite, quick } = setup('Hush');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Hush'), targets: { t0: [{ stackId: rite }] }, pay: { self: true } })).toMatch(/not a legal target/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Hush'), targets: { t0: [{ iid: g.field('Bear')[0] }] }, pay: { self: true } })).toMatch(/not a legal target/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Hush'), targets: { t0: [{ iid: g.field('Cub', 1)[0] }] }, pay: { self: true } })).toBeNull();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Hush'), targets: { t0: [{ stackId: quick }] }, pay: { self: true } });
    settle(g);
    // E6 too: the opponent's spell went back to its owner's hand, without resolving; Rite resolved.
    expect(names(g, 1, 'hand')).toContain('Quick');
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.players[0].life).toBe(41);
    expect(g.snap.stack.history.find((h) => h.item.source.name === 'Quick')).toMatchObject({ outcome: 'removed', reason: "returned to its owner's hand" });
  });

  it('E6: "return target spell to its owner\'s hand" works on your own spell; it is not countered', () => {
    const { g, rite } = setup('Shoo');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Shoo'), targets: { t0: [{ stackId: rite }] }, pay: { self: true } });
    settle(g);
    expect(names(g, 0, 'hand')).toContain('Rite');
    expect(names(g, 0, 'graveyard')).not.toContain('Rite');
    // Rite never resolved; Quick did.
    expect(g.t.players[0].life).toBe(40);
    expect(g.t.players[1].life).toBe(41);
    expect(JSON.stringify(g.t)).toBe(JSON.stringify(g.replayed()));
  });
});

describe('E9: "choose any number of target opponents; for each of those opponents …"', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Will: ['Sorcery', '', undefined, 3, '{2}{B}'] };
  const records = {
    Will: spell('Will', 'Sorcery', [
      { kind: 'target', who: 'target_opponent', anyNumber: true },
      { kind: 'for_each', of: 'target_opponent', effects: [{ kind: 'sacrifice', who: 'that_player', what: { quantifier: 'a', types: ['creature'] } }, { kind: 'lose_life', who: 'that_player', amount: 3 }] },
    ]),
  };
  const setup = () => new LiveTable(CARDS, [['Will'], ['Cub'], ['Bear']], records).put(1, 'Cub').put(2, 'Bear').act({ kind: 'start' });

  it('only the chosen opponents sacrifice and lose life', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Will'), targets: { p0: [{ seat: 1 }] }, pay: { self: true } });
    settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 37, 40]);
    expect(names(g, 1, 'graveyard')).toEqual(['Cub']);
    expect(g.field('Bear', 2)).toHaveLength(1);
  });

  it('both chosen: both do it; none chosen: nobody', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Will'), targets: { p0: [{ seat: 1 }, { seat: 2 }] }, pay: { self: true } });
    settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 37, 37]);
    const h = setup();
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Will'), targets: { p0: [] }, pay: { self: true } });
    settle(h);
    expect(h.t.players.map((p) => p.life)).toEqual([40, 40, 40]);
  });
});

describe('E3 / E4: the sacrificed creature\'s mana value in a dig and a reveal-until', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Ritual: ['Artifact', ''], Crucible: ['Artifact', ''] };
  const THAT_MV = { stat: 'mana_value' as const, of: { quantifier: 'that' as const } };
  const records = {
    // "You may sacrifice a creature. If you do, look at the top four: put a creature card with mana value up to 1 more than it onto the battlefield."
    Ritual: tool('Ritual', [{ kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['creature'] } }], ifDo: [
      { kind: 'dig', who: 'you', amount: 4, take: { upTo: 1, optional: true, what: { quantifier: 'a', noun: 'card', types: ['creature'], stat: { stat: 'mana_value', op: '<=', value: { sum: [1, THAT_MV] } } }, to: 'battlefield' }, rest: 'bottom_any_order' },
    ] }]),
    // "You may sacrifice another creature. If you do, reveal until a creature card with lesser mana value; put it onto the battlefield."
    Crucible: tool('Crucible', [{ kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'another', types: ['creature'] } }], ifDo: [
      { kind: 'reveal_until', who: 'you', until: { quantifier: 'a', noun: 'card', types: ['creature'], stat: { stat: 'mana_value', op: '<', value: THAT_MV } }, to: 'battlefield', rest: 'bottom_any_order' },
    ] }]),
  };

  it('E3+E4: the dig offers only creature cards with mana value up to 1 more than the sacrificed one', () => {
    const g = toLibrary(new LiveTable(CARDS, [['Ritual', 'Bear', 'Giant', 'Golem', 'Elf', 'Cub'], []], records).put(0, 'Ritual', 'Bear'), 0, 'Giant', 'Golem', 'Elf', 'Cub').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Ritual')[0], index: 0 });
    settle(g);
    answer(g, true); // sacrifice the Bear (the only creature: no choice to make)
    const q = g.question!;
    expect(q.kind).toBe('dig');
    if (q.kind !== 'dig') return;
    // Bear has mana value 2: Golem (3), Elf (1), Cub (2) fit; Giant (4) doesn't.
    expect(q.fit.map((x) => name(g, x)).sort()).toEqual(['Cub', 'Elf', 'Golem']);
    answer(g, { top: [q.fit.find((x) => name(g, x) === 'Golem')], away: q.cards });
    settle(g);
    expect(names(g, 0, 'battlefield')).toEqual(expect.arrayContaining(['Ritual', 'Golem']));
    expect(names(g, 0, 'graveyard')).toEqual(['Bear']);
    expect(notes(g)).not.toMatch(/can't (check|judge)/);
  });

  it('E3+E4: the reveal stops at the first creature card with lesser mana value, with no by-hand note', () => {
    const g = toLibrary(new LiveTable(CARDS, [['Crucible', 'Golem', 'Giant', 'Cub', 'Elf'], []], records).put(0, 'Crucible', 'Golem'), 0, 'Giant', 'Cub', 'Elf').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Crucible')[0], index: 0 });
    settle(g);
    answer(g, true); // sacrifice the Golem (mana value 3)
    if (g.snap.pending) answer(g, { top: [], away: (g.question as { cards: string[] }).cards });
    settle(g);
    // Giant (4) is passed over; Cub (2) is put onto the battlefield; Elf stays on top of the library.
    expect(g.field('Cub')).toHaveLength(1);
    expect(g.field('Giant')).toHaveLength(0);
    expect(names(g, 0, 'library')[0]).toBe('Elf');
    expect(notes(g)).not.toMatch(/reveal until|can't judge/);
  });
});

describe('E5 / E10: a total mana value on a whole choice', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Evidence: ['Artifact', ''], Summoner: ['Artifact', ''] };
  const records = {
    // "You may exile any number of cards from your graveyard with total mana value 4 or more. If you do, you gain 5 life."
    Evidence: tool('Evidence', [{ kind: 'may', who: 'you', effects: [{ kind: 'exile', what: { quantifier: 'any_number', noun: 'card', zone: 'graveyard', controller: 'you', totalManaValue: { op: '>=', value: 4 } } }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 5 }] }]),
    // "Search your library for any number of creature cards with total mana value 6 or less, put them onto the battlefield."
    Summoner: tool('Summoner', [{ kind: 'search_library', who: 'you', what: { quantifier: 'any_number', noun: 'card', zone: 'library', controller: 'you', types: ['creature'], totalManaValue: { op: '<=', value: 6 } }, to: 'battlefield', shuffle: true }]),
  };

  it('E5: the question carries the total; under it is refused, the question stays; at it, exiled and "if you do" happens', () => {
    const g = toGraveyard(new LiveTable(CARDS, [['Evidence', 'Bear', 'Elf', 'Giant'], []], records).put(0, 'Evidence'), 0, 'Bear', 'Elf', 'Giant').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Evidence')[0], index: 0 });
    settle(g);
    answer(g, true);
    const q = g.question!;
    expect(q.kind).toBe('choose_objects');
    if (q.kind !== 'choose_objects') return;
    expect(q.total).toMatchObject({ stat: 'mana_value', op: '>=', value: 4 });
    expect(Object.values(q.total!.of).sort()).toEqual([1, 2, 4]);
    expect(q.text).toMatch(/total mana value 4 or more/);
    const bear = q.among.find((x) => name(g, x) === 'Bear')!, elf = q.among.find((x) => name(g, x) === 'Elf')!, giant = q.among.find((x) => name(g, x) === 'Giant')!;
    expect(refused(g, [bear, elf])).toMatch(/add up to 3/);
    answer(g, [giant]);
    settle(g);
    expect(names(g, 0, 'exile')).toEqual(['Giant']);
    expect(g.t.players[0].life).toBe(45);
  });

  it('E5: choosing none is allowed: nothing exiled, no life', () => {
    const g = toGraveyard(new LiveTable(CARDS, [['Evidence', 'Bear'], []], records).put(0, 'Evidence'), 0, 'Bear').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Evidence')[0], index: 0 });
    settle(g);
    answer(g, true);
    answer(g, []);
    settle(g);
    expect(names(g, 0, 'graveyard')).toEqual(['Bear']);
    expect(g.t.players[0].life).toBe(40);
  });

  it('E10: any number of cards up to the total: several are found; over the total is refused', () => {
    const g = toLibrary(new LiveTable(CARDS, [['Summoner', 'Giant', 'Bear', 'Cub', 'Elf'], []], records).put(0, 'Summoner'), 0, 'Giant', 'Bear', 'Cub', 'Elf').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Summoner')[0], index: 0 });
    settle(g);
    const q = g.question!;
    expect(q.kind).toBe('search');
    if (q.kind !== 'search') return;
    expect(q.max).toBe(4);
    expect(q.total).toMatchObject({ op: '<=', value: 6 });
    expect(q.text).toMatch(/any number of creature cards with total mana value 6 or less/);
    const by = (n: string) => q.among.filter((x) => name(g, x) === n);
    expect(refused(g, [...by('Giant'), ...by('Bear')])).toBeNull(); // 6: fine
    expect(refused(g, [...by('Giant'), ...by('Bear'), ...by('Elf')])).toMatch(/add up to 7/);
    answer(g, [...by('Bear'), ...by('Cub'), ...by('Elf')]);
    settle(g);
    expect(names(g, 0, 'battlefield').sort()).toEqual(['Bear', 'Cub', 'Elf', 'Summoner']);
    expect(names(g, 0, 'library')).toContain('Giant');
  });
});

describe('E13: "if it\'s an artifact" after putting a card onto the battlefield', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Workshop: ['Artifact', ''] };
  const records = {
    Workshop: tool('Workshop', [{ kind: 'may', who: 'you', effects: [{ kind: 'move', what: { quantifier: 'a', noun: 'card', zone: 'hand', controller: 'you', types: ['creature'] }, from: 'hand', to: 'battlefield' }], ifDo: [
      { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', types: ['artifact'] } }, then: [{ kind: 'add_counters', what: { quantifier: 'that' }, counter: '+1/+1', amount: 2 }] },
    ] }]),
  };
  const run = (card: string) => {
    const g = new LiveTable(CARDS, [['Workshop', card], []], records).put(0, 'Workshop').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Workshop')[0], index: 0 });
    settle(g);
    answer(g, true);
    if (g.question?.kind === 'choose_objects') answer(g, [g.hand(card)]);
    // No "is it true that it is an artifact?" question.
    expect(g.question).toBeUndefined();
    settle(g);
    return g;
  };
  it('an artifact creature gets the counters', () => { const g = run('Golem'); expect(g.t.cards[g.field('Golem')[0]].counters['+1/+1']).toBe(2); });
  it('a plain creature does not', () => { const g = run('Bear'); expect(g.t.cards[g.field('Bear')[0]].counters['+1/+1'] ?? 0).toBe(0); });
});

describe('"put any number from your hand on the bottom, then draw that many plus one"', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Recycle: ['Instant', '', undefined, 1, '{R}'] };
  const records = { Recycle: spell('Recycle', 'Instant', [{ kind: 'move', what: { quantifier: 'any_number', noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'library_bottom' }, { kind: 'draw', who: 'you', amount: { sum: [{ ref: 'that_much' }, 1] } }]) };
  it('the spell itself is not among the cards; two put back, three drawn', () => {
    const g = new LiveTable(CARDS, [['Recycle', 'Bear', 'Elf'], []], records).act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Recycle'), pay: { self: true } });
    settle(g);
    const q = g.question!;
    expect(q.kind).toBe('choose_objects');
    if (q.kind !== 'choose_objects') return;
    expect(q.among.map((x) => name(g, x))).not.toContain('Recycle');
    answer(g, [g.hand('Bear'), g.hand('Elf')]);
    settle(g);
    expect(g.t.players[0].zones.hand.length).toBe(hand - 1 - 2 + 3);
    expect(names(g, 0, 'library').slice(-2).sort()).toEqual(['Bear', 'Elf']);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('"each player reveals until a nonland card; you may cast the cards exiled this way"', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Conqueror: ['Artifact', ''] };
  const records = {
    Rite: RITE, Quick: QUICK,
    Conqueror: tool('Conqueror', [
      { kind: 'reveal_until', who: 'each_player', until: { quantifier: 'a', noun: 'card', notTypes: ['land'] }, to: 'exile', rest: 'exile' },
      { kind: 'cast_free', who: 'you', optional: true, mode: 'cast', what: { quantifier: 'each', noun: 'card', notTypes: ['land'], zone: 'exile', exiledWith: 'this' } },
    ]),
  };
  it('every player exiles until a nonland card; each of those may be cast', () => {
    const g = new LiveTable(CARDS, [['Conqueror', 'Rite'], ['Quick']], records).put(0, 'Conqueror');
    toLibrary(g, 0, 'Rite');
    toLibrary(g, 1, 'Quick');
    // A Forest on top of seat 1's Quick.
    g.t = (require('@/game') as typeof import('@/game')).apply(g.t, { type: 'move', seat: 1, iids: [g.t.players[1].zones.library[1]], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Conqueror')[0], index: 0 });
    settle(g);
    // One question for both, answered in the order they are cast (608.2g).
    const q = g.question as { among: string[] };
    expect(q.among.map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Quick', 'Rite']);
    answer(g, q.among); settle(g);
    expect(notes(g)).not.toMatch(/reveal cards until/);
    expect(names(g, 1, 'exile')).toEqual(['Forest']);
  });
});

describe('convention 18i vocabulary', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE, Island: ['Basic Land — Island', '({T}: Add {U}.)'], Rally: ['Sorcery', '', undefined, 3, '{2}{G}'], Defiler: ['Artifact', ''], Bringer: ['Artifact', ''],
    Broken: ['Creature — Eldrazi', '', ['9', '9'], 9, '{9}'],
  };
  const records = {
    // "Mill four cards, then put up to two land cards from among them into your hand."
    Rally: spell('Rally', 'Sorcery', [{ kind: 'mill', who: 'you', amount: 4 }, { kind: 'move', what: { quantifier: 'one_of_those', count: 2, min: 0, noun: 'card', types: ['land'], zone: 'graveyard' }, from: 'graveyard', to: 'hand' }]),
    // "For each opponent, choose a nonland permanent that player controls. Destroy one of them chosen at random."
    Defiler: tool('Defiler', [
      { kind: 'for_each', of: 'each_opponent', effects: [{ kind: 'choose', who: 'you', choice: 'object', what: { quantifier: 'chosen', noun: 'permanent', notTypes: ['land'], controller: 'that_player' } }] },
      { kind: 'destroy', what: { quantifier: 'chosen_this_way', noun: 'permanent' }, random: true },
    ]),
    // "Each player sacrifices all creatures they control, then returns the creature cards in their graveyard that weren't put there this way."
    Bringer: tool('Bringer', [
      { kind: 'sacrifice', who: 'each_player', what: { quantifier: 'each', types: ['creature'] } },
      { kind: 'return_from_graveyard', what: { quantifier: 'each', noun: 'card', types: ['creature'], zone: 'graveyard', notPutThereThisWay: true }, to: 'battlefield' },
    ]),
    // "When you cast this spell, up to two target players each manifest two cards from their hands. You draw a card for each card manifested this way."
    Broken: rec('Broken', 'Creature — Eldrazi', [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'this' }, who: 'you' }, zone: 'stack', effects: [
      { kind: 'target', who: 'target_player', upTo: 2 },
      { kind: 'for_each', of: 'target_player', effects: [{ kind: 'keyword_action', name: 'manifest', who: 'that_player', what: { quantifier: 'a', noun: 'card', zone: 'hand' }, amount: 2, rule: '701.40' }] },
      { kind: 'draw', who: 'you', amount: { ref: 'manifested_this_way' } },
    ] } as Ability], ['9', '9']),
  };

  it('one_of_those with count 2 and min 0: up to two land cards from among the cards milled this way', () => {
    const g = toLibrary(new LiveTable(CARDS, [['Rally', 'Bear', 'Island', 'Elf'], []], records), 0, 'Bear', 'Island', 'Elf').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rally'), pay: { self: true } });
    settle(g);
    const q = g.question!;
    expect(q.kind).toBe('choose_objects');
    if (q.kind !== 'choose_objects') return;
    // Milled: Bear, Island, Elf and a Forest — the two lands are offered, up to two, none required.
    expect(q.among.map((x) => name(g, x)).sort()).toEqual(['Forest', 'Island']);
    expect([q.min, q.max]).toEqual([0, 2]);
    answer(g, q.among);
    settle(g);
    expect(names(g, 0, 'hand').sort()).toEqual(['Forest', 'Island']);
    expect(names(g, 0, 'graveyard').sort()).toEqual(['Bear', 'Elf', 'Rally']);
  });

  it('chosen_this_way + random: one permanent per opponent chosen, one of them destroyed by a die everyone sees', () => {
    const g = new LiveTable(CARDS, [['Defiler'], ['Bear', 'Golem'], ['Giant']], records).put(0, 'Defiler').put(1, 'Bear', 'Golem').put(2, 'Giant').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Defiler')[0], index: 0 });
    settle(g);
    answer(g, [g.field('Golem', 1)[0]]); // seat 1 has two: the controller chooses
    settle(g);
    const q = g.question!;
    expect(q.kind).toBe('roll');
    if (q.kind !== 'roll') return;
    expect(q.sides).toBe(2);
    expect(q.text).toMatch(/1 Golem, 2 Giant/);
    answer(g, 2);
    settle(g);
    expect(g.field('Giant', 2)).toHaveLength(0);
    expect(g.field('Golem', 1)).toHaveLength(1);
    expect(g.log.some((e) => e.type === 'dice' && e.sides === 2 && e.result === 2)).toBe(true);
    expect(notes(g)).toMatch(/picked at random/);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('notPutThereThisWay: the creature cards already in the graveyards return, the ones just sacrificed stay', () => {
    const g = toGraveyard(new LiveTable(CARDS, [['Bringer', 'Bear', 'Giant'], ['Cub', 'Elf']], records).put(0, 'Bringer', 'Bear').put(1, 'Cub'), 0, 'Giant');
    toGraveyard(g, 1, 'Elf').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Bringer')[0], index: 0 });
    settle(g);
    expect(g.field('Giant')).toHaveLength(1);
    expect(g.field('Elf', 1)).toHaveLength(1);
    expect(names(g, 0, 'graveyard')).toEqual(['Bear']);
    expect(names(g, 1, 'graveyard')).toEqual(['Cub']);
  });

  it('target upTo 2 on a cast trigger: each manifests two from hand, you draw one per card manifested', () => {
    const g = new LiveTable(CARDS, [['Broken', 'Bear', 'Elf'], ['Cub', 'Golem', 'Giant'], ['Rite']], records).act({ kind: 'start' });
    const hand0 = g.t.players[0].zones.hand.length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Broken'), pay: { self: true } });
    // The trigger's targets: up to two players, chosen together.
    const q = g.question!;
    expect(q.kind).toBe('choose_objects');
    if (q.kind !== 'choose_objects') return;
    expect([q.min, q.max]).toEqual([0, 2]);
    answer(g, ['p0', 'p1']);
    for (let k = 0; k < 12 && g.snap.stack.items.some((x) => x.kind === 'triggered'); k++) {
      if (g.snap.pending) { const p = g.question as { among?: string[] }; answer(g, p.among ? [p.among[0]] : true); } else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    const down = (seat: number) => g.t.players[seat].zones.battlefield.filter((x) => g.t.cards[x].faceDown);
    expect(down(0)).toHaveLength(2);
    expect(down(1)).toHaveLength(2);
    expect(g.t.players[1].zones.hand).toHaveLength(1);
    expect(g.t.players[2].zones.battlefield).toHaveLength(0);
    // Broken still waits on the stack (its card counted in hand), Bear and Elf manifested, four drawn.
    expect(g.t.players[0].zones.hand.length).toBe(hand0 - 2 + 4);
  });
});
