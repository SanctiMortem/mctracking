/**
 * Rules council, block B02a (tokens 111, spells 112, abilities 113, emblems 114, targets 115,
 * special actions 116, timing and priority 117), on the phone path with made-up cards:
 *  - 111.13 / 608.3f: the token a copy of a permanent spell becomes is not "created".
 *  - 111.4: a token created with a name of its own keeps its subtypes.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { board, cast, chars, type CardSpec, life, names, notes, rec, settle, setup, spell, table, type Q } from './liveZonesKit';

type G = ReturnType<typeof table>;
const answer = (g: G, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a as never });
const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : q.kind === 'choose_option' ? 0 : q.kind === 'order_items' ? q.items.map((i) => i.id) : true);
const tokensNamed = (g: G, name: string, seat = 0) => g.field(name, seat).filter((i) => g.t.cards[i].isToken);
void board; void chars; void names; void notes; void setup; void answer;

describe('111.13 / 608.3f: a copy of a permanent spell becomes a token that is not "created"', () => {
  const CARDS: Record<string, CardSpec> = {
    Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
    Mimic: ['Instant', '', undefined, 2, '{U}{U}'],
    Twofold: ['Enchantment', '', undefined, 4],
    Tally: ['Enchantment', '', undefined, 2],
    Greeter: ['Enchantment', '', undefined, 2],
    Sprout: ['Sorcery', '', undefined, 1, '{G}'],
  };
  const records: Record<string, CardBehaviour> = {
    Mimic: spell('Mimic', [{ kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell' } } as Effect]),
    Twofold: rec('Twofold', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', factor: 2, who: 'you' } } as never]),
    Tally: rec('Tally', [{ kind: 'triggered', event: { on: 'token_created', who: 'you' }, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] } as Ability]),
    Greeter: rec('Greeter', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', is: ['token'], controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as Ability]),
    Sprout: spell('Sprout', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Seedling', power: '1', toughness: '1', colors: ['green'], types: ['creature', 'Seedling'] } } as Effect]),
  };
  const game = () => {
    const g = table(CARDS, [['Cub', 'Mimic', 'Twofold', 'Tally', 'Greeter', 'Sprout'], []], records);
    g.put(0, 'Twofold', 'Tally', 'Greeter');
    g.act({ kind: 'start' });
    return g;
  };

  it('no doubling and no "whenever you create a token"; "whenever a token enters" still sees it', () => {
    const g = game();
    cast(g, 'Cub');
    const spellId = g.snap.stack.items[0].id;
    cast(g, 'Mimic', 0, [spellId]);
    settle(g, first);
    expect(g.field('Cub').length).toBe(2);
    expect(tokensNamed(g, 'Cub').length).toBe(1);
    expect(life(g)).toEqual([41, 40]);
  });

  it('a token an effect creates is still doubled and still counts as created', () => {
    const g = game();
    cast(g, 'Sprout');
    settle(g, first);
    expect(tokensNamed(g, 'Seedling').length).toBe(2);
    expect(life(g)).toEqual([42, 38]);
  });
});

describe('111.4: the name of a token and its subtypes are separate', () => {
  const CARDS: Record<string, CardSpec> = {
    Summons: ['Sorcery', '', undefined, 3, '{2}{R}'],
    Muster: ['Sorcery', '', undefined, 3, '{2}{R}'],
    'Wyrm Chief': ['Creature — Dragon', 'Other Dragons you control get +1/+1.', ['2', '2'], 3],
    'Axe Chief': ['Creature — Berserker', 'Other Berserkers you control get +1/+1.', ['2', '2'], 3],
    'Hill Chief': ['Creature — Dwarf', 'Other Dwarves you control get +1/+1.', ['2', '2'], 3],
  };
  const records: Record<string, CardBehaviour> = {
    // "Create Rex, a legendary 6/6 red Dragon creature token."
    Summons: spell('Summons', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Rex', power: '6', toughness: '6', colors: ['red'], types: ['legendary', 'creature', 'Dragon'] } } as Effect]),
    // Two 2/1 red Dwarf Berserker creature tokens.
    Muster: spell('Muster', [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Dwarf Berserker', power: '2', toughness: '1', colors: ['red'], types: ['creature', 'Dwarf', 'Berserker'] } } as Effect]),
  };

  it('a named legendary token is a Dragon named Rex: a Dragon lord finds it', () => {
    const g = table(CARDS, [['Summons', 'Wyrm Chief'], []], records);
    g.put(0, 'Wyrm Chief');
    g.act({ kind: 'start' });
    cast(g, 'Summons');
    settle(g, first);
    const rex = g.field('Rex')[0];
    expect(g.t.defs[g.t.cards[rex].defId].typeLine).toBe('Token Legendary Creature — Dragon');
    expect(chars(g, rex)?.power).toBe(7);
  });

  it('an unnamed token with two subtypes has both, once', () => {
    const g = table(CARDS, [['Muster', 'Axe Chief', 'Hill Chief'], []], records);
    g.put(0, 'Axe Chief', 'Hill Chief');
    g.act({ kind: 'start' });
    cast(g, 'Muster');
    settle(g, first);
    const [a] = g.field('Dwarf Berserker');
    expect(g.t.defs[g.t.cards[a].defId].typeLine).toBe('Token Creature — Dwarf Berserker');
    expect(chars(g, a)?.power).toBe(4);
  });
});
