/**
 * Keywords that change a rule rather than stand for an ability: toxic (702.164), infect and wither
 * for damage that isn't combat damage (702.90, 702.80), "hexproof from" (702.11d), split second (702.61).
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';
import { attack, passUntil, pt, resolveStack } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Venom Rat': ['Creature — Phyrexian Rat', 'Toxic 2', ['1', '1'], 1, '{B}'],
  'Mite Maker': ['Sorcery', '', undefined, 1, '{W}'],
  'Plague Pinger': ['Creature — Phyrexian', 'Infect\n{T}: This creature deals 1 damage to any target.', ['1', '1'], 2, '{1}{B}'],
  'Rot Pinger': ['Creature — Elemental', 'Wither\n{T}: This creature deals 1 damage to any target.', ['1', '1'], 2, '{1}{R}'],
  'Shy Drake': ['Creature — Drake', 'Flying, hexproof from activated and triggered abilities', ['3', '2'], 2, '{1}{U}'],
  'Tapper': ['Creature — Human', '{T}: Tap target creature.', ['1', '1'], 1, '{W}'],
  'Freeze': ['Instant', 'Tap target creature.', undefined, 1, '{U}'],
  'Ward Knight': ['Creature — Knight', 'Hexproof from black', ['2', '2'], 2, '{W}{W}'],
  'Dark Doom': ['Instant', 'Destroy target creature.', undefined, 2, '{1}{B}'],
  'Final Word': ['Instant', 'Split second\nYou gain 3 life.', undefined, 2, '{1}{W}'],
  'Quick Thought': ['Instant', 'You gain 1 life.', undefined, 1, '{U}'],
};
// "Create a 1/1 colorless Phyrexian Mite artifact creature token with toxic 1", as a record gives it.
const MITE_MAKER = { oracleId: 'Mite Maker', name: 'Mite Maker', source: 'council', version: 1, schema: 1, faces: [{ name: 'Mite Maker', abilities: [
  { kind: 'spell', effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Phyrexian Mite', power: '1', toughness: '1', colors: [], types: ['artifact', 'creature', 'Phyrexian', 'Mite'], keywords: ['toxic 1'] } }] },
] }] } as unknown as CardBehaviour;
// A black spell: the test table's cards have no colours of their own, so the record's card def is given one below.
const black = (g: LiveTable, name: string) => { (g.t.defs[name] as { colors: string[] }).colors = ['B']; return g; };

describe('keywords that are rules', () => {
  it('toxic 2 (702.164c): combat damage to a player also gives two poison counters', () => {
    const g = new LiveTable(CARDS, [['Venom Rat'], ['Forest']]).put(0, 'Venom Rat').act({ kind: 'start' });
    attack(g, [g.field('Venom Rat')[0]]);
    passUntil(g, 'main2');
    if (g.question) g.act({ kind: 'answer', seat: g.question.seat, answer: g.question.kind === 'choose_objects' ? [] : 0 });
    passUntil(g, 'main2');
    expect(g.t.players[1].life).toBe(39);
    expect(g.t.players[1].poison).toBe(2);
  });

  it('a token created "with toxic 1" gives one poison counter', () => {
    const g = new LiveTable(CARDS, [['Mite Maker']], { 'Mite Maker': MITE_MAKER }).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mite Maker'), pay: { self: true } });
    resolveStack(g);
    const mite = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    expect(mite).toBeDefined();
    // Next turn it can attack.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    attack(g, [mite]);
    passUntil(g, 'main2');
    expect(g.snap.overlay.goldfish).toMatchObject({ life: 39, poison: 1 });
  });

  it('infect (702.90b): its noncombat damage gives a player poison, and a creature -1/-1 counters', () => {
    const g = new LiveTable(CARDS, [['Plague Pinger', 'Plague Pinger'], ['Bears']]).put(0, 'Plague Pinger', 'Plague Pinger').put(1, 'Bears').act({ kind: 'start' });
    const [a, b] = g.field('Plague Pinger');
    g.act({ kind: 'activate', seat: 0, iid: a, index: 1, targets: { t0: [{ seat: 1 }] } });
    resolveStack(g);
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.players[1].poison).toBe(1);
    const bears = g.field('Bears', 1)[0];
    g.act({ kind: 'activate', seat: 0, iid: b, index: 1, targets: { t0: [{ iid: bears }] } });
    resolveStack(g);
    expect(g.t.cards[bears].counters['-1/-1']).toBe(1);
    expect(pt(g, bears)).toBe('1/1');
    expect(g.snap.overlay.damage?.[bears] ?? 0).toBeFalsy();
  });

  it('wither (702.80a): its damage to a creature is -1/-1 counters; a player just loses life', () => {
    const g = new LiveTable(CARDS, [['Rot Pinger', 'Rot Pinger'], ['Bears']]).put(0, 'Rot Pinger', 'Rot Pinger').put(1, 'Bears').act({ kind: 'start' });
    const [a, b] = g.field('Rot Pinger');
    const bears = g.field('Bears', 1)[0];
    g.act({ kind: 'activate', seat: 0, iid: a, index: 1, targets: { t0: [{ iid: bears }] } });
    resolveStack(g);
    expect(g.t.cards[bears].counters['-1/-1']).toBe(1);
    g.act({ kind: 'activate', seat: 0, iid: b, index: 1, targets: { t0: [{ seat: 1 }] } });
    resolveStack(g);
    expect(g.t.players[1].life).toBe(39);
    expect(g.t.players[1].poison).toBe(0);
  });

  it('"hexproof from activated and triggered abilities" (702.11d): an opponent\'s ability can\'t target it, a spell can', () => {
    const g = new LiveTable(CARDS, [['Tapper', 'Freeze'], ['Shy Drake']]).put(0, 'Tapper').put(1, 'Shy Drake').act({ kind: 'start' });
    const drake = g.field('Shy Drake', 1)[0];
    // The ability may target the Tapper itself, never the Drake.
    const h = new LiveTable(CARDS, [['Tapper', 'Freeze'], ['Shy Drake']]).put(0, 'Tapper').put(1, 'Shy Drake').act({ kind: 'start' });
    h.act({ kind: 'activate', seat: 0, iid: h.field('Tapper')[0], index: 0 });
    if (h.question?.kind !== 'choose_objects') throw new Error('no target question');
    expect(h.question.among).toEqual([h.field('Tapper')[0]]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Freeze'), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    if (g.question?.kind !== 'choose_objects') throw new Error('no target question');
    expect(g.question.among).toContain(drake);
    g.act({ kind: 'answer', seat: 0, answer: [drake] });
    resolveStack(g);
    expect(g.t.cards[drake].tapped).toBe(true);
  });

  it('"hexproof from black": a black spell of an opponent can\'t target it; its controller\'s can', () => {
    const g = black(new LiveTable(CARDS, [['Dark Doom'], ['Ward Knight', 'Dark Doom']]).put(1, 'Ward Knight').act({ kind: 'start' }), 'Dark Doom');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Dark Doom'), pay: { self: true } })).toMatch(/no legal target/);
    // The opponent raises a hand for its next priority (no stop in the active player's main phase otherwise).
    g.act({ kind: 'hold', seat: 1 });
    g.act({ kind: 'pass', seat: 0 });
    // Its own controller may target it (hexproof only stops opponents).
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Dark Doom', 1), targets: { t0: [{ iid: g.field('Ward Knight', 1)[0] }] }, pay: { self: true } });
    resolveStack(g);
    expect(g.field('Ward Knight', 1)).toHaveLength(0);
  });

  it('split second (702.61a): nobody can cast spells or activate abilities while it is on the stack', () => {
    const g = new LiveTable(CARDS, [['Final Word', 'Quick Thought', 'Tapper'], ['Quick Thought', 'Bears']]).put(0, 'Tapper').put(1, 'Bears').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Final Word'), pay: { self: true } });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Quick Thought'), pay: { self: true } })).toMatch(/split second/);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Tapper')[0], index: 0, targets: { t0: [{ iid: g.field('Bears', 1)[0] }] } })).toMatch(/split second/);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.refusal({ kind: 'cast', seat: 1, iid: g.hand('Quick Thought', 1), pay: { self: true } })).toMatch(/split second/);
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.players[0].life).toBe(43);
    // Once it has resolved, spells are fine again.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Quick Thought'), pay: { self: true } })).toBeNull();
  });
});
