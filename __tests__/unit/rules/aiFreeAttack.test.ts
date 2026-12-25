/** Bot council: mistakes read in the audit's games. Attacks nobody can block, a body with haste weighed as a blocker, mana held for nothing. */
import { viewFor } from '@/game/view';
import { bestAttack, type AttackAsk, type Fighter } from '@/rules/ai/combat';
import { AiPlayer } from '@/rules/ai/player';
import { turnPlans, type Play } from '@/rules/ai/turn';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { kw, rec, table, type CardSpec } from './liveZonesKit';

const f = (id: string, p: number, t: number, more: Partial<Fighter> = {}): Fighter => ({ id, p, t, value: 3 + (p + t) / 2, ...more } as Fighter);
const ask = (q: Partial<AttackAsk>): AttackAsk => ({ ready: [], home: [], blockers: [], others: [], me: { life: 40 }, them: { life: 40 }, canBlock: () => true, dials: { press: 1 }, ...q } as AttackAsk);
const who = (q: Partial<AttackAsk>) => bestAttack(ask(q)).attack.map((x) => x.id);

describe('an attacker nobody can block', () => {
  const board = (life: number): Partial<AttackAsk> => ({
    ready: [f('dragon', 5, 5)], blockers: [f('a', 3, 3), f('b', 1, 1), f('c', 6, 5), f('d', 3, 2)], me: { life }, canBlock: (b, a) => a.id !== 'dragon',
  });
  it('attacks while the swing back takes less than half its life', () => expect(who(board(33))).toEqual(['dragon']));
  it('stays home when that swing back would kill', () => expect(who(board(11))).toEqual([]));
});

describe('mana held for an instant', () => {
  const top = (plays: Play[]) => turnPlans({ plays, mana: 4, next: 5, land: null })[0];
  const shield = (firm?: boolean): Play => ({ id: 'shield', cost: 2, worth: 5, hold: true, ...(firm ? { firm } : {}) });
  it('is not held through a turn in which nothing is played', () => expect(top([{ id: 'elf', cost: 4, worth: 9, later: true }, shield()]).order).toEqual(['elf']));
  it('is held when it protects a board that wins already', () => expect(top([{ id: 'elf', cost: 4, worth: 9, later: true }, shield(true)]).hold).toEqual(['shield']));
});

/** The first thing seat 0 casts from its hand in main 1, at `life`, facing `theirs` untapped. */
function first(cards: Record<string, CardSpec>, recs: Record<string, CardBehaviour>, hand: string[], lands: number, theirs: string[], life: number) {
  const g = table({ ...cards, Mountain: ['Basic Land — Mountain', '{T}: Add {R}.', undefined, 0] }, [[...hand, ...Array(lands).fill('Mountain')], theirs], recs, false);
  g.put(0, ...Array(lands).fill('Mountain')).put(1, ...theirs);
  const inHand = hand.map((n) => Object.keys(g.t.cards).find((i) => g.t.defs[g.t.cards[i].defId].name === n)!);
  g.t = { ...g.t, players: g.t.players.map((p) => (p.seat !== 0 ? p : { ...p, life, zones: { ...p.zones, hand: inHand, library: p.zones.library.filter((i) => !inHand.includes(i)) } })) };
  g.act({ kind: 'start', flow: 'auto' });
  const a = new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0)) as { kind: string; iid: string };
  return a?.kind === 'cast' ? g.t.defs[g.t.cards[a.iid].defId].name : a?.kind;
}

describe('a creature with haste', () => {
  const cards: Record<string, CardSpec> = {
    Runner: ['Creature — Goblin', 'Haste', ['3', '2'], 3, '{2}{R}'], Wall: ['Creature — Giant', '', ['4', '5'], 3, '{2}{R}'], Brute: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{R}'],
  };
  const recs = { Runner: rec('Runner', [kw('haste')]) };
  it('is not cast for an attack it would stay home from: the better body comes first', () => {
    expect(first(cards, recs, ['Runner', 'Wall'], 3, ['Brute', 'Brute'], 10)).toBe('Wall');
  });
  it('comes first when it attacks an empty board', () => expect(first(cards, recs, ['Runner', 'Wall'], 3, [], 40)).toBe('Runner'));
});

describe('a creature type to name', () => {
  it('with no creature in play: the one of its commander and the creatures in its hand', () => {
    const g = table({ Elfling: ['Creature — Elf', '', ['1', '1'], 1, '{G}'], Pixie: ['Creature — Elf Druid', '', ['1', '1'], 1, '{G}'], Ox: ['Creature — Ox', '', ['2', '2'], 2, '{1}{G}'] }, [['Elfling', 'Pixie', 'Ox'], []], {}, false);
    g.act({ kind: 'start', flow: 'auto' });
    const hand = Object.keys(g.t.cards).filter((i) => g.t.cards[i].controller === 0);
    g.t = { ...g.t, players: g.t.players.map((p) => (p.seat !== 0 ? p : { ...p, zones: { ...p.zones, hand, library: [] } })) };
    const me = new AiPlayer(0, g.behaviourOf), view = viewFor(g.t, 0);
    const q = { kind: 'choose_option', seat: 0, text: 'Hall: choose a creature type', options: ['Alien', 'Elf', 'Ox'] } as never;
    expect(me.answer(view, q, g.snap)).toBe(1);
  });
});

describe('a board that grows in its controller’s turn', () => {
  it('a land drop of theirs is counted in the swing back: 0/1 creatures that become 1/2 are attackers', () => {
    const plants = Array.from({ length: 12 }, (_, i) => f(`p${i}`, 0, 1, { value: 2, grow: 1 }));
    const q = { ready: [f('bear', 2, 2)], blockers: plants, me: { life: 9 }, canBlock: () => true };
    expect(bestAttack(ask(q)).back.lethal).toBe(true);
    expect(bestAttack(ask({ ...q, blockers: plants.map((x) => ({ ...x, grow: 0 })) })).back.dmg).toBe(0);
  });
});
