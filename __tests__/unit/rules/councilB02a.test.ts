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

describe('111.6, 113.6k, 113.7a: tokens are not cards; abilities and their sources', () => {
  const CARDS: Record<string, CardSpec> = {
    Mourner: ['Enchantment', '', undefined, 2],
    Sprout: ['Sorcery', '', undefined, 1, '{G}'],
    Lancer: ['Creature — Archer', '{T}: This creature deals damage equal to its power to any target.', ['3', '3'], 3],
    Ember: ['Creature — Spirit', '', ['1', '1'], 1],
    Grind: ['Sorcery', '', undefined, 1, '{U}'],
  };
  const records: Record<string, CardBehaviour> = {
    // "Whenever a creature card is put into a graveyard from anywhere, you lose 1 life."
    Mourner: rec('Mourner', [{ kind: 'triggered', event: { on: 'put_into_graveyard', what: { quantifier: 'a', types: ['creature'], noun: 'card' }, from: 'anywhere' }, effects: [{ kind: 'lose_life', who: 'you', amount: 1 }] } as Ability]),
    Sprout: spell('Sprout', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Seedling', power: '1', toughness: '1', colors: ['green'], types: ['creature', 'Seedling'] } } as Effect]),
    // "When this card is put into a graveyard from anywhere, you gain 2 life."
    Ember: rec('Ember', [{ kind: 'triggered', event: { on: 'put_into_graveyard', what: { quantifier: 'this' }, from: 'anywhere' }, effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] } as Ability]),
    Grind: spell('Grind', [{ kind: 'mill', who: 'you', amount: 1 } as Effect]),
  };

  it('a token dying is not a creature card put into a graveyard; a card dying is (111.6)', () => {
    const g = table(CARDS, [['Mourner', 'Sprout', 'Shock', 'Shock', 'Bear'], []], records);
    g.put(0, 'Mourner', 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Sprout');
    settle(g, first);
    cast(g, 'Shock', 0, [g.field('Seedling')[0]]);
    settle(g, first);
    expect(g.field('Seedling').length).toBe(0);
    expect(life(g)).toEqual([40, 40]);
    cast(g, 'Shock', 0, [g.field('Bear')[0]]);
    settle(g, first);
    expect(life(g)).toEqual([39, 40]);
  });

  it('"when this card is put into a graveyard from anywhere" triggers from the library and from the battlefield (113.6k)', () => {
    const g = table(CARDS, [['Ember', 'Ember', 'Grind', 'Shock'], []], records);
    g.put(0, 'Ember');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Ember')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Grind');
    settle(g, first);
    expect(names(g, 'graveyard', 0).sort()).toEqual(['Ember', 'Grind']);
    expect(life(g)).toEqual([42, 40]);
    cast(g, 'Shock', 0, [g.field('Ember')[0]]);
    settle(g, first);
    expect(life(g)).toEqual([44, 40]);
  });

  it('an ability on the stack whose source was destroyed uses the power the source last had (113.7a)', () => {
    const g = table(CARDS, [['Lancer'], ['Murder']], {});
    g.put(0, 'Lancer');
    const lancer = g.field('Lancer')[0];
    setup(g, { type: 'counter', seat: 0, iid: lancer, kind: '+1/+1', delta: 3 });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: lancer, index: 0 });
    answer(g, ['p1']);
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Murder', 1, [lancer]);
    settle(g, first);
    expect(names(g, 'graveyard', 0)).toEqual(['Lancer']);
    expect(life(g)).toEqual([40, 34]);
  });
});

describe('115.7: changing targets and choosing new targets', () => {
  const CARDS: Record<string, CardSpec> = {
    Slay: ['Instant', 'Destroy target creature.', undefined, 2, '{1}{B}'],
    Twinslay: ['Instant', '', undefined, 4, '{2}{B}{B}'],
    Tilt: ['Instant', '', undefined, 2, '{1}{G}'],
    Bend: ['Instant', '', undefined, 4, '{3}{R}'],
    Swerve: ['Instant', '', undefined, 3, '{2}{R}'],
    Hoard: ['Creature — Drake', '', ['4', '4'], 5],
    Sentry: ['Creature — Wall', '', ['2', '2'], 2],
  };
  const records: Record<string, CardBehaviour> = {
    Twinslay: spell('Twinslay', [{ kind: 'destroy', what: { quantifier: 'target', count: 2, types: ['creature'] } } as Effect]),
    Tilt: spell('Tilt', [
      { kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: 2, toughness: 2, duration: 'end_of_turn' } as Effect,
      { kind: 'pump', what: { quantifier: 'another_target', types: ['creature'] }, power: -1, toughness: -1, duration: 'end_of_turn' } as Effect,
    ]),
    // "Change the target of target spell or ability with a single target" (115.7a).
    Bend: spell('Bend', [{ kind: 'change_targets', what: { quantifier: 'target', noun: 'spell_or_ability', singleTarget: true } } as Effect]),
    // "You may choose new targets for target spell or ability" (115.7d).
    Swerve: spell('Swerve', [{ kind: 'may', who: 'you', effects: [{ kind: 'change_targets', what: { quantifier: 'target', noun: 'spell_or_ability' } }] } as Effect]),
    Hoard: rec('Hoard', [{ kind: 'triggered', event: { on: 'becomes_target', what: { quantifier: 'this' }, by: 'spell' }, effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] } as Ability]),
    Sentry: rec('Sentry', [{ kind: 'keyword', name: 'ward', param: '{2}' } as Ability]),
  };
  /** Seat 0 casts `name` at `targets`, passes; seat 1 answers with `reply` aimed at that spell; everyone passes once. */
  const duel = (g: G, name: string, targets: string[], reply: string) => {
    cast(g, name, 0, targets);
    const id = g.snap.stack.items[0].id;
    g.act({ kind: 'pass', seat: 0 });
    cast(g, reply, 1, [id]);
    for (let k = 0; k < g.t.players.length && !g.snap.pending && g.stackNames().includes(reply); k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    return id;
  };
  const among = (g: G) => (g.question?.kind === 'choose_objects' ? g.question.among.map((i) => g.t.defs[g.t.cards[i]?.defId ?? '']?.name ?? i).sort() : []);
  const pick = (g: G, name: string | null) => answer(g, name === null ? [] : (g.question as Extract<Q, { kind: 'choose_objects' }>).among.filter((i) => g.t.defs[g.t.cards[i]?.defId ?? '']?.name === name).slice(0, 1));

  it('a spell moved onto a permanent makes it "become the target": its trigger goes on the stack (603.2)', () => {
    const g = table(CARDS, [['Slay', 'Hoard'], ['Bend', 'Elf']], records);
    g.put(0, 'Hoard'); g.put(1, 'Elf');
    g.act({ kind: 'start' });
    duel(g, 'Slay', [g.field('Elf', 1)[0]], 'Bend');
    expect(among(g)).toEqual(['Hoard']);
    pick(g, 'Hoard');
    expect(g.stackNames()).toEqual(['Slay', 'Hoard']);
    settle(g, first);
    expect(life(g)).toEqual([43, 40]);
    expect(names(g, 'graveyard', 0).sort()).toEqual(['Hoard', 'Slay']);
    expect(g.field('Elf', 1).length).toBe(1);
  });

  it('a spell moved onto a ward creature of another player: its controller pays or it is countered (702.21a)', () => {
    const g = table(CARDS, [['Slay'], ['Bend', 'Elf'], ['Sentry']], records);
    g.put(1, 'Elf'); g.put(2, 'Sentry');
    g.act({ kind: 'start' });
    duel(g, 'Slay', [g.field('Elf', 1)[0]], 'Bend');
    pick(g, 'Sentry');
    expect(g.question?.kind).toBe('pay');
    expect(g.snap.pending?.seat).toBe(0);
    answer(g, false);
    settle(g, first);
    expect(g.field('Sentry', 2).length).toBe(1);
    expect(g.field('Elf', 1).length).toBe(1);
    expect(notes(g)).toMatch(/Slay: countered by ward/);
  });

  it('"change the target" must change it when another legal target exists; with none it stays (115.7a)', () => {
    const g = table(CARDS, [['Slay', 'Ogre'], ['Bend', 'Elf']], records);
    g.put(0, 'Ogre'); g.put(1, 'Elf');
    g.act({ kind: 'start' });
    duel(g, 'Slay', [g.field('Elf', 1)[0]], 'Bend');
    const q = g.question as Extract<Q, { kind: 'choose_objects' }>;
    expect([q.min, q.max, q.none]).toEqual([1, 1, undefined]);
    expect(among(g)).toEqual(['Ogre']);
    pick(g, 'Ogre');
    settle(g, first);
    expect(g.field('Ogre').length).toBe(0);
    expect(g.field('Elf', 1).length).toBe(1);

    const h = table(CARDS, [['Slay'], ['Bend', 'Elf']], records);
    h.put(1, 'Elf');
    h.act({ kind: 'start' });
    duel(h, 'Slay', [h.field('Elf', 1)[0]], 'Bend');
    expect(h.snap.pending).toBeUndefined();
    settle(h, first);
    expect(h.field('Elf', 1).length).toBe(0);
    expect(notes(h)).toMatch(/Slay keeps its target/);
  });

  it('"choose new targets" for two targets: changing one keeps the other, and no creature twice (115.7d, 115.3)', () => {
    const g = table(CARDS, [['Twinslay', 'Ogre'], ['Swerve', 'Elf', 'Bear']], records);
    g.put(0, 'Ogre'); g.put(1, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Twinslay');
    answer(g, [g.field('Bear', 1)[0], g.field('Elf', 1)[0]]);
    const id = g.snap.stack.items[0].id;
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Swerve', 1, [id]);
    g.act({ kind: 'pass', seat: 1 }); g.act({ kind: 'pass', seat: 0 });
    answer(g, true);
    expect(g.question?.text).toMatch(/in place of Bear/);
    expect(among(g)).toEqual(['Ogre']);
    pick(g, 'Ogre');
    // The second target: Ogre is taken now; keeping is allowed.
    expect(g.question?.text).toMatch(/in place of Elf/);
    expect(among(g)).toEqual(['Bear']);
    pick(g, null);
    settle(g, first);
    expect(g.field('Ogre').length).toBe(0);
    expect(g.field('Elf', 1).length).toBe(0);
    expect(g.field('Bear', 1).length).toBe(1);
  });

  it('"another target" stays another: a swap is legal, the same creature for both is not (115.7e)', () => {
    const g = table(CARDS, [['Tilt', 'Ogre'], ['Swerve', 'Elf', 'Bear']], records);
    g.put(0, 'Ogre'); g.put(1, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    duel(g, 'Tilt', [g.field('Ogre')[0], g.field('Bear', 1)[0]], 'Swerve');
    answer(g, true);
    expect(among(g)).toEqual(['Bear', 'Elf']);
    pick(g, 'Bear');
    // Bear is now the first target: the second can't stay on it, and can't be chosen as it.
    const q = g.question as Extract<Q, { kind: 'choose_objects' }>;
    expect([q.min, q.none]).toEqual([1, undefined]);
    expect(among(g)).toEqual(['Elf', 'Ogre']);
    pick(g, 'Ogre');
    settle(g, first);
    expect(chars(g, g.field('Bear', 1)[0])?.power).toBe(4);
    expect(chars(g, g.field('Ogre')[0])?.power).toBe(3);
  });
});
