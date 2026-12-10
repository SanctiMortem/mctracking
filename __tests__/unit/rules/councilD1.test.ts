/**
 * Rules council, block D1 (deep interactions: layers, replacement effects, copies, last known
 * information): each finding the review agreed with, pinned on the phone path with made-up cards.
 */
import type { Effect, ObjectSpec } from '@/rules/behaviour/types';
import { cast, type CardSpec, chars, life, names, notes, picking, rec, settle, spell, table, where, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Dragon: ['Creature — Dragon', 'Flying', ['5', '5'], 5],
  Giant: ['Creature — Giant', '', ['6', '6'], 6],
  Bite: ['Sorcery', 'x', undefined, 2],
  Brawl: ['Sorcery', 'Target creature you control gets +2/+2 until end of turn. It fights target creature an opponent controls.', undefined, 2],
  Study: ['Sorcery', 'x', undefined, 2],
  Punch: ['Sorcery', 'Target creature you control fights target creature an opponent controls.', undefined, 2],
};
const MINE = { quantifier: 'target', types: ['creature'], controller: 'you' } as ObjectSpec, THEIRS = { quantifier: 'target', types: ['creature'], controller: 'opponent' } as ObjectSpec, IT = { quantifier: 'that' } as ObjectSpec;
const RECORDS = {
  // "Put two +1/+1 counters on target creature you control. It deals damage equal to its power to target creature an opponent controls."
  Bite: spell('Bite', [{ kind: 'add_counters', what: MINE, counter: '+1/+1', amount: 2 }, { kind: 'damage', to: THEIRS, amount: { stat: 'power', of: IT }, source: IT }] as Effect[]),
  // "Put two +1/+1 counters on target creature you control. Draw cards equal to its power."
  Study: spell('Study', [{ kind: 'add_counters', what: MINE, counter: '+1/+1', amount: 2 }, { kind: 'draw', who: 'you', amount: { stat: 'power', of: IT } }] as Effect[]),
};

const dmg = (g: LiveTable, name: string, seat: number) => g.snap.overlay.damage?.[g.field(name, seat)[0]] ?? 0;
const zone = (g: LiveTable, name: string) => where(g, name)?.zone ?? null;
const duel = (spellName: string) => {
  const g = table(CARDS, [[spellName, 'Dragon', ...Array(9).fill('Forest')], ['Giant']], RECORDS);
  g.put(0, 'Dragon'); g.put(1, 'Giant');
  g.act({ kind: 'start' });
  return g;
};

describe('D1-03: a later instruction of one resolution sees what the earlier ones did (608.2c, 608.2h)', () => {
  it('counters, then damage equal to its power: the counters count', () => {
    const g = duel('Bite');
    cast(g, 'Bite', 0, [g.field('Dragon')[0], g.field('Giant', 1)[0]]);
    settle(g, picking(g));
    expect(chars(g, g.field('Dragon')[0])?.power).toBe(7);
    // 7 damage on a 6/6: it dies.
    expect(zone(g, 'Giant')).toBe('graveyard');
  });

  it('a pump, then a fight: the pumped power is dealt', () => {
    const g = duel('Brawl');
    cast(g, 'Brawl', 0, [g.field('Dragon')[0], g.field('Giant', 1)[0]]);
    settle(g, picking(g));
    expect(zone(g, 'Giant')).toBe('graveyard');
    // The Dragon (7/7 this turn) took 6 and lives.
    expect(dmg(g, 'Dragon', 0)).toBe(6);
    expect(zone(g, 'Dragon')).toBe('battlefield');
  });

  it('counters, then draw cards equal to its power', () => {
    const g = duel('Study');
    const before = names(g, 'hand').length;
    cast(g, 'Study', 0, [g.field('Dragon')[0]]);
    settle(g, picking(g));
    expect(names(g, 'hand').length).toBe(before - 1 + 7);
  });

  it('control: nothing changed before the instruction, the printed size is used', () => {
    const g = duel('Punch');
    cast(g, 'Punch', 0, [g.field('Dragon')[0], g.field('Giant', 1)[0]]);
    settle(g, picking(g));
    expect(dmg(g, 'Giant', 1)).toBe(5);
    expect(zone(g, 'Giant')).toBe('battlefield');
    expect(zone(g, 'Dragon')).toBe('graveyard');
    expect(life(g)).toEqual([40, 40]);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

const MORE: Record<string, CardSpec> = {
  Grove: ['Land Creature — Forest Dryad', '', ['1', '1'], 0],
  Dunes: ['Land — Desert', '', undefined, 0],
  Moon: ['Enchantment', 'x', undefined, 3],
  Crystal: ['Artifact', 'x', undefined, 4],
  Scout: ['Creature — Human Scout', 'As Scout enters, choose a creature type.\nWhenever a creature of the chosen type dies, you may draw a card.', ['2', '3'], 3],
  Mirror: ['Artifact', 'x', undefined, 3],
  Salve: ['Instant', 'x', undefined, 1],
};
const MORE_RECORDS = {
  // "Nonbasic lands are Mountains."
  Moon: rec('Moon', [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'each', types: ['land'], notSupertypes: ['basic'] }, setSubtypes: ['Mountain'], layer: '4' } } as never]),
  // "If a nontoken creature an opponent controls would die, exile it instead and you gain 2 life."
  Crystal: rec('Crystal', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'], controller: 'opponent' } }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }, { kind: 'gain_life', who: 'you', amount: 2 }] } } as never]),
  // "{0}: This becomes a copy of target creature until end of turn."
  Mirror: rec('Mirror', [{ kind: 'activated', costs: [], isManaAbility: false, effects: [{ kind: 'becomes', what: { quantifier: 'this' }, copyOf: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }] } as never]),
  // "Prevent the next 3 damage that would be dealt to target creature this turn."
  Salve: spell('Salve', [{ kind: 'prevent_damage', to: { quantifier: 'target', types: ['creature'] }, amount: 3, duration: 'end_of_turn' }] as Effect[]),
};

describe('D1-01: a set basic land type replaces land types only (305.7, 205.1a)', () => {
  it('a land creature keeps its creature type; a plain nonbasic land has only the new type', () => {
    const g = table({ ...CARDS, ...MORE }, [['Grove', 'Dunes', 'Moon', 'Forest']], MORE_RECORDS);
    g.put(0, 'Grove'); g.put(0, 'Dunes'); g.put(0, 'Forest');
    g.act({ kind: 'start' });
    expect(chars(g, g.field('Grove')[0])?.typeLine).toBe('Land Creature — Forest Dryad');
    g.put(0, 'Moon');
    expect(chars(g, g.field('Grove')[0])?.typeLine).toBe('Land Creature — Mountain Dryad');
    expect(chars(g, g.field('Grove')[0])?.power).toBe(1);
    expect(chars(g, g.field('Dunes')[0])?.typeLine).toBe('Land — Mountain');
    expect(chars(g, g.field('Forest')[0])?.typeLine).toBe('Basic Land — Forest');
  });
});

describe('D1-04: "exile it instead and you gain life": the life is part of the replaced event (614.1a, 614.6)', () => {
  it("the creature is exiled and the effect's controller gains the life, with no by-hand note", () => {
    const g = table({ ...CARDS, ...MORE }, [['Crystal', 'Murder', ...Array(6).fill('Forest')], ['Giant']], MORE_RECORDS);
    g.put(0, 'Crystal'); g.put(1, 'Giant');
    g.act({ kind: 'start' });
    cast(g, 'Murder', 0, [g.field('Giant', 1)[0]]);
    settle(g, picking(g));
    expect(zone(g, 'Giant')).toBe('exile');
    expect(life(g)).toEqual([42, 40]);
    expect(notes(g)).not.toMatch(/Crystal/);
  });
});

describe('D1-05: a permanent that became a copy made no "as this enters" choice (607.2d, 707.2)', () => {
  it('its "of the chosen type" trigger does nothing and nothing is asked by hand; the original still triggers', () => {
    const g = table({ ...CARDS, ...MORE }, [['Scout', 'Mirror', 'Elf', 'Murder', ...Array(8).fill('Forest')], ['Bear']], MORE_RECORDS);
    g.put(0, 'Mirror'); g.put(0, 'Elf');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Scout'), pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_option' && q.options.includes('Elf') ? q.options.indexOf('Elf') : picking(g)(q)));
    const scout = g.field('Scout')[0];
    g.act({ kind: 'activate', seat: 0, iid: g.field('Mirror')[0], index: 0, pay: { self: true } } as never);
    settle(g, picking(g, scout));
    expect(chars(g, g.field('Mirror')[0])?.typeLine).toMatch(/Scout/);
    const before = names(g, 'hand').length;
    let asked = 0;
    cast(g, 'Murder', 0, [g.field('Elf')[0]]);
    settle(g, (q) => { if (q.kind === 'may') { asked++; return true; } return picking(g)(q); });
    expect(asked).toBe(1);
    expect(names(g, 'hand').length).toBe(before - 1 + 1);
    expect(notes(g)).not.toMatch(/can't tell whether/);
  });
});

describe('D1-06: a shield on a target (615.7, 601.2c)', () => {
  it('the target is asked as it is cast and the next 3 damage to it is prevented', () => {
    const g = table({ ...CARDS, ...MORE }, [['Salve', 'Shock', ...Array(6).fill('Forest')], ['Giant']], MORE_RECORDS);
    g.put(1, 'Giant');
    g.act({ kind: 'start' });
    cast(g, 'Salve', 0, [g.field('Giant', 1)[0]]);
    settle(g, picking(g));
    cast(g, 'Shock', 0, [g.field('Giant', 1)[0]]);
    settle(g, picking(g));
    expect(dmg(g, 'Giant', 1)).toBe(0);
    // The shield has 1 left.
    expect((g.snap.overlay.effects ?? []).filter((x) => x.kind === 'prevent').map((x) => (x as { amount?: unknown }).amount)).toEqual([1]);
  });
});
