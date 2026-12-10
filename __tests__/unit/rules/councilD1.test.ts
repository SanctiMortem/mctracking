/**
 * Rules council, block D1 (deep interactions: layers, replacement effects, copies, last known
 * information): each finding the review agreed with, pinned on the phone path with made-up cards.
 */
import type { Effect, ObjectSpec } from '@/rules/behaviour/types';
import { cast, type CardSpec, chars, life, names, notes, picking, settle, spell, table, where, type LiveTable } from './liveZonesKit';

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
