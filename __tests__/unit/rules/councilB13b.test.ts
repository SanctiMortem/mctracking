/**
 * Rules council, block B13b (CR 702.51–702.100, keyword abilities): each finding the review agreed
 * with, pinned on the phone path with made-up cards.
 */
import { altCosts } from '@/rules/engine/altCosts';
import type { Ability } from '@/rules/behaviour/types';
import { cast, type CardSpec, life, names, notes, offered, picking, rec, settle, setup, table, toStep, toTurn, where, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Revenant: ['Creature — Spirit', 'Unearth {1}', ['3', '3'], 3],
  Raider: ['Creature — Goblin', 'Dash {1}', ['2', '2'], 2, '{1}{R}'],
  Flicker: ['Instant', "Exile target creature, then return it to the battlefield under its owner's control.", undefined, 1],
  Maul: ['Sorcery', "Target creature you control deals damage equal to its power to target creature you don't control.", undefined, 2],
  Colossus: ['Creature — Beast', '', ['9', '7'], 10],
  Herald: ['Creature — Wizard', 'Spells you cast have split second.', ['1', '1'], 2],
  Spark: ['Instant', 'You gain 1 life.', undefined, 1],
  Wisp: ['Creature — Elemental', 'When Wisp enters, you gain 3 life.\nEvoke {1}', ['3', '3'], 4, '{3}{G}'],
  Echo: ['Instant', 'Target player loses 1 life.\nReplicate {1}', undefined, 1, '{B}'],
  Windfall: ['Sorcery', 'You gain 5 life.\nMiracle {W}', undefined, 6, '{5}{W}'],
};
/** A suspended card's own ability, usable from exile: a cost, then "remove a time counter from this". */
const COLOSSUS = rec('Colossus', [
  { kind: 'keyword', name: 'suspend', param: '10—{R}' },
  { kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', anyTypes: ['artifact', 'creature', 'land'] } }], effects: [{ kind: 'remove_counters', what: { quantifier: 'this' }, counter: 'time', amount: 1 }], isManaAbility: false, zone: 'exile' } as Ability,
]);
/** "Target creature you control deals damage equal to its power to target creature you don't control." */
const MAUL = rec('Maul', [{ kind: 'spell', effects: [{ kind: 'damage', source: { quantifier: 'target', types: ['creature'], controller: 'you' }, to: { quantifier: 'target', types: ['creature'], controller: 'opponent' }, amount: { stat: 'power', of: { quantifier: 'that', types: ['creature'], controller: 'you' } } }] } as Ability]);
/** "Spells you cast have split second." */
const HERALD = rec('Herald', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', controller: 'you' }, keywords: ['split second'], layer: '6' } } as Ability]);
const RECORDS = { Maul: MAUL, Herald: HERALD };
const zone = (g: LiveTable, name: string) => where(g, name)?.zone ?? null;
const abilityIndex = (g: LiveTable, name: string, keyword: string) => (g.behaviours[name]?.faces[0].abilities ?? []).findIndex((a) => a.kind === 'activated' && (a as { keyword?: string }).keyword === keyword);
const unearth = (g: LiveTable) => {
  const iid = g.find(0, 'Revenant', 'graveyard');
  g.act({ kind: 'activate', seat: 0, iid, index: abilityIndex(g, 'Revenant', 'unearth'), pay: { self: true } });
  settle(g);
};

describe('B13b-01: a delayed trigger about a permanent forgets it once it leaves the battlefield (400.7, 603.7c)', () => {
  const start = () => {
    const g = table(CARDS, [['Revenant', 'Flicker'], []]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Revenant')], to: 'graveyard' });
    g.act({ kind: 'start' });
    return g;
  };
  it('unearthed and left alone: exiled at the beginning of the next end step', () => {
    const g = start();
    unearth(g);
    expect(zone(g, 'Revenant')).toBe('battlefield');
    toStep(g, 'end'); settle(g);
    expect(zone(g, 'Revenant')).toBe('exile');
  });
  it('unearthed, then exiled and returned: the new object stays at the end step, and dies like any creature', () => {
    const g = start();
    unearth(g);
    cast(g, 'Flicker', 0, [where(g, 'Revenant')!.iid]);
    settle(g);
    expect(zone(g, 'Revenant')).toBe('battlefield');
    expect(g.snap.overlay.delayed ?? []).toEqual([]);
    toTurn(g, 1);
    expect(zone(g, 'Revenant')).toBe('battlefield');
  });
  it('dashed, then exiled and returned: it is not returned to the hand at the end step', () => {
    const g = table(CARDS, [['Raider', 'Flicker'], []]);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Raider'), info: { alt: 'dash' }, pay: { self: true } });
    settle(g);
    cast(g, 'Flicker', 0, [where(g, 'Raider')!.iid]);
    settle(g);
    toTurn(g, 1);
    expect(zone(g, 'Raider')).toBe('battlefield');
  });
  it('dashed and left alone: back in the hand at the end step', () => {
    const g = table(CARDS, [['Raider'], []], {}, false);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Raider'), info: { alt: 'dash' }, pay: { self: true } });
    settle(g);
    toStep(g, 'end'); settle(g);
    expect(zone(g, 'Raider')).toBe('hand');
  });
});

describe('B13b-02: a spell whose damage has a targeted source and a targeted receiver has two targets (601.2c)', () => {
  it('asks for my creature first, then theirs; the damage is my creature\'s power', () => {
    const g = table(CARDS, [['Maul', 'Ogre', 'Elf'], ['Bear', 'Ogre']], RECORDS);
    g.put(0, 'Ogre', 'Elf'); g.put(1, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Maul'), pay: { self: true } });
    expect(offered(g).sort()).toEqual([...g.field('Ogre', 0), ...g.field('Elf', 0)].sort());
    g.act({ kind: 'answer', seat: 0, answer: g.field('Elf', 0) as never });
    expect(offered(g).sort()).toEqual([...g.field('Bear', 1), ...g.field('Ogre', 1)].sort());
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bear', 1) as never });
    settle(g);
    // The 1/1 dealt 1: the 2/2 lives.
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Bear', 'Ogre']);
    expect(g.snap.overlay.damage?.[g.field('Bear', 1)[0]]).toBe(1);
  });
  it('the 4/4 chosen as the source kills the 2/2', () => {
    const g = table(CARDS, [['Maul', 'Ogre', 'Elf'], ['Bear']], RECORDS);
    g.put(0, 'Ogre', 'Elf'); g.put(1, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Maul', 0, [g.field('Ogre', 0)[0], g.field('Bear', 1)[0]]);
    settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
  });
  it('with no creature of my own it can\'t be cast', () => {
    const g = table(CARDS, [['Maul'], ['Bear']], RECORDS);
    g.put(1, 'Bear');
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Maul'), pay: { self: true } })).toMatch(/no legal target/i);
  });
  it('my creature gone before it resolves: no damage is dealt', () => {
    const g = table(CARDS, [['Maul', 'Ogre', 'Murder'], ['Bear']], RECORDS);
    g.put(0, 'Ogre'); g.put(1, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Maul', 0, [g.field('Ogre', 0)[0], g.field('Bear', 1)[0]]);
    cast(g, 'Murder', 0, [g.field('Ogre', 0)[0]]);
    settle(g);
    expect(names(g, 'battlefield', 1)).toEqual(['Bear']);
    expect(g.snap.overlay.damage?.[g.field('Bear', 1)[0]] ?? 0).toBe(0);
  });
});

describe('B13b-03: an ability used from exile acts on the card there (602.2, 122.1)', () => {
  it('each activation removes one time counter from the suspended card', () => {
    const g = table(CARDS, [['Colossus', 'Bear', 'Elf'], []], { Colossus: COLOSSUS }, false);
    g.put(0, 'Bear', 'Elf');
    const it = g.hand('Colossus');
    setup(g, { type: 'move', seat: 0, iids: [it], to: 'exile' }, { type: 'counter', seat: 0, iid: it, kind: 'time', delta: 3 });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: it, index: 1 });
    settle(g, picking(g, 'Bear'));
    expect(g.t.cards[it].counters.time).toBe(2);
    expect(names(g, 'graveyard')).toEqual(['Bear']);
    g.act({ kind: 'activate', seat: 0, iid: it, index: 1 });
    settle(g, picking(g, 'Elf'));
    expect(g.t.cards[it].counters.time).toBe(1);
  });
});

describe('B13b-04: split second given to a spell counts like the printed one (702.61a)', () => {
  it('nobody can cast a spell while the spell that was given it is on the stack; afterwards they can', () => {
    const g = table(CARDS, [['Herald', 'Spark'], ['Spark']], RECORDS);
    g.put(0, 'Herald');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Spark'), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.refusal({ kind: 'cast', seat: 1, iid: g.hand('Spark', 1), pay: { self: true } })).toMatch(/split second/);
    settle(g);
    expect(life(g)[0]).toBe(41);
  });
  it('a spell of the player who has no such effect can be answered; the phone can\'t claim split second', () => {
    const g = table(CARDS, [['Spark'], ['Herald', 'Spark']], RECORDS);
    g.put(1, 'Herald');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Spark'), info: { splitSecond: true }, pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.refusal({ kind: 'cast', seat: 1, iid: g.hand('Spark', 1), pay: { self: true } })).toBeNull();
  });
});

describe('B13b-05: evoke (702.74a)', () => {
  it('is offered at its own cost; evoked, it enters, its enter trigger happens and it is sacrificed', () => {
    const g = table(CARDS, [['Wisp'], []]);
    g.act({ kind: 'start' });
    const ways = altCosts({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Wisp'));
    expect(ways.map((w) => [w.alt, w.mana])).toEqual([['evoke', '{1}']]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wisp'), info: { alt: 'evoke' }, pay: { self: true } });
    expect(g.snap.stack.items[0].cast?.alt).toBe('evoke');
    settle(g, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : picking(g)(q)));
    expect(life(g)[0]).toBe(43);
    expect(zone(g, 'Wisp')).toBe('graveyard');
  });
  it('cast for its mana cost it stays', () => {
    const g = table(CARDS, [['Wisp'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Wisp');
    settle(g);
    expect(zone(g, 'Wisp')).toBe('battlefield');
  });
});

describe('B13b-06: replicate (702.56a)', () => {
  it('asks how many times as it is cast, and a cast trigger copies it once for each', () => {
    const g = table(CARDS, [['Echo'], []]);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Echo'), pay: { self: true } });
    expect(g.question?.kind).toBe('number');
    expect(g.snap.pending?.text).toMatch(/replicate \{1\}/);
    g.act({ kind: 'answer', seat: 0, answer: 2 as never });
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.filter((x) => x === 'p1') : q.kind === 'may' ? false : picking(g)(q)));
    expect(life(g)[1]).toBe(37);
  });
  it('answered 0: one spell, no copy', () => {
    const g = table(CARDS, [['Echo'], []]);
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Echo'), pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: 0 as never });
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.filter((x) => x === 'p1') : picking(g)(q)));
    expect(life(g)[1]).toBe(39);
  });
});

describe('B13b-07: miracle is left to the players, said and never charged wrong (702.94a)', () => {
  it('a cast sent as miracle is refused; cast for its mana cost, a note says what to do by hand', () => {
    const g = table(CARDS, [['Windfall'], []]);
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Windfall'), info: { alt: 'miracle' }, pay: { self: true } })).toMatch(/can't be cast that way/);
    cast(g, 'Windfall');
    expect(notes(g)).toMatch(/doesn't run miracle \{W\}.*702\.94a/);
  });
});
