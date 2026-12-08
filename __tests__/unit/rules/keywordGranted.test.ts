/**
 * Keywords given by another card's static ability: riot to creatures as they enter (702.136a),
 * cascade to spells as they are cast (702.85), "whenever you cast a spell with cascade".
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';
import { chars, names, pt, resolveStack } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Wild Drums': ['Enchantment', ''],
  'Rowdy Goblin': ['Creature — Goblin', 'Riot', ['2', '2'], 2, '{1}{R}'],
  'Bounty Priest': ['Creature — Naga Druid', '', ['3', '1'], 5, '{3}{G}{U}'],
  'Huge Wurm': ['Creature — Wurm', '', ['7', '7'], 7, '{5}{G}{G}'],
  'Small Gift': ['Sorcery', 'You gain 3 life.', undefined, 2, '{1}{W}'],
};
const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
// "Nontoken creatures you control have riot."
const DRUMS = record('Wild Drums', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], controller: 'you', is: ['nontoken'] }, keywords: ['riot'], layer: '6' } }]);
// "Spells you cast with mana value 6 or greater have cascade."
const PRIEST = record('Bounty Priest', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', controller: 'you', stat: { stat: 'mana_value', op: '>=', value: 6 } }, keywords: ['cascade'], layer: '6' } }]);

describe('keywords given by other cards', () => {
  it('riot, printed (702.136a): it enters with a +1/+1 counter or with haste, as chosen', () => {
    const g = new LiveTable(CARDS, [['Rowdy Goblin', 'Rowdy Goblin']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rowdy Goblin'), pay: { self: true } });
    for (let i = 0; i < 4 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['A +1/+1 counter', 'Haste'] });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    const first = g.field('Rowdy Goblin')[0];
    expect(pt(g, first)).toBe('3/3');
    expect(chars(g, first)?.keywords).not.toContain('haste');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rowdy Goblin'), pay: { self: true } });
    for (let i = 0; i < 4 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    const second = g.field('Rowdy Goblin').find((x) => x !== first)!;
    expect(pt(g, second)).toBe('2/2');
    expect(chars(g, second)?.keywords).toContain('haste');
  });

  it('"nontoken creatures you control have riot": a creature entering under it gets the choice', () => {
    const g = new LiveTable(CARDS, [['Wild Drums', 'Bears']], { 'Wild Drums': DRUMS }).put(0, 'Wild Drums').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bears'), pay: { self: true } });
    for (let i = 0; i < 4 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
    expect(g.question?.text).toMatch(/riot/);
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    expect(chars(g, g.field('Bears')[0])?.keywords).toContain('haste');
  });

  it('"spells you cast with mana value 6 or greater have cascade": the big spell cascades, the small one doesn\'t', () => {
    const g = new LiveTable(CARDS, [['Bounty Priest', 'Huge Wurm', 'Small Gift', 'Small Gift']], { 'Bounty Priest': PRIEST }).put(0, 'Bounty Priest').act({ kind: 'start' });
    // A cheap spell on top of the library for the cascade to find.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Small Gift')], to: 'library', where: 'top' }] });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Small Gift'), pay: { self: true } });
    expect(g.stackNames()).toEqual(['Small Gift']);
    resolveStack(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Huge Wurm'), pay: { self: true } });
    expect(g.stackNames()).toEqual(['Huge Wurm', 'Huge Wurm']);
    expect(g.snap.stack.items[1].kind).toBe('triggered');
    g.act({ kind: 'pass', seat: 0 });
    // Cascade found the cheap spell: cast it for free?
    const q = g.question!;
    if (q.kind !== 'choose_objects') throw new Error('cascade did not ask');
    g.act({ kind: 'answer', seat: 0, answer: q.among });
    resolveStack(g);
    expect(g.t.players[0].life).toBe(46);
    expect(g.field('Huge Wurm')).toHaveLength(1);
    expect(names(g, 'graveyard').filter((n) => n === 'Small Gift')).toHaveLength(2);
  });
});
