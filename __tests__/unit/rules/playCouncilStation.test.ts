/**
 * Play council, PC-15: a Spacecraft that has become a creature (722.2b) next to a static that changes
 * types. Working out the layers threw, so every action at that table was refused. Made-up cards only.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';
import { ability, chars, resolveStack } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Big Beast': ['Creature — Beast', '', ['5', '5'], 5, '{4}{G}'],
  'Star Skiff': ['Artifact — Spacecraft', 'Station\n3+ | Flying', ['4', '5'], 0, '{0}'],
  'Grave Banner': ['Enchantment', 'Your creatures are Zombies too.', undefined, 0, '{0}'],
};

const BANNER = { name: 'Grave Banner', faces: [{ name: 'Grave Banner', abilities: [{ kind: 'static', effect: { kind: 'add_types', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, subtypes: ['Zombie'] } }] }] } as unknown as CardBehaviour;

describe('PC-15: a charged Spacecraft and a type-changing static', () => {
  it('the layers work out, the Spacecraft gets the type too (613.8), and the game goes on', () => {
    const g = new LiveTable(CARDS, [['Star Skiff', 'Big Beast', 'Grave Banner', 'Forest'], ['Forest']], { 'Grave Banner': BANNER }).put(0, 'Grave Banner', 'Big Beast').act({ kind: 'start' });
    // The type-changing static is the older one: the order in which the layers looked at the Spacecraft first.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Star Skiff') });
    resolveStack(g);
    const skiff = g.field('Star Skiff')[0];
    expect(chars(g, g.field('Big Beast')[0])!.typeLine).toMatch(/Zombie/);
    g.act({ kind: 'activate', seat: 0, iid: skiff, index: ability(g, 'Star Skiff', 'station') });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Big Beast')[0]] });
    resolveStack(g);
    expect(chars(g, skiff)).toMatchObject({ power: 4, toughness: 5 });
    expect(chars(g, skiff)!.typeLine).toMatch(/Creature.*Zombie/);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(g.field('Forest')).toHaveLength(1);
  });
});
