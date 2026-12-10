/**
 * Night 2, two small mechanics at the live table. Made-up cards only.
 *
 *  - 614.1a / 614.5 / 616.1: a replacement effect that adds one token of another kind to every
 *    creation of tokens: once for each creation (not for each token), made with the others (what
 *    watches tokens being created sees it), looked at again after each other effect (616.1f), and
 *    ordered by the player when a doubler is there too.
 *  - 506.2 / 508.1c / 508.1g-h: "can't attack you or planeswalkers you control", with or without a cost
 *    for each attacker (a counted one included); plain "can't attack you" leaves the planeswalkers open.
 */
import { apply } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const stat = (effect: unknown) => ({ kind: 'static', effect });
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
/** Pass until the stack is empty or something is asked. */
function settle(g: LiveTable) {
  for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
/** Pass until something is asked. */
function toQuestion(g: LiveTable) {
  for (let i = 0; i < 30 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
/** Answer everything by default until main 2 (damage dealt). */
function finish(g: LiveTable) {
  for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
    const q = g.question;
    if (q) answer(g, q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : q.kind === 'pay' ? true : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
}
const names = (g: LiveTable, seat = 0) => g.t.players[seat].zones.battlefield.map((i) => g.t.defs[g.t.cards[i].defId].name).sort();
const count = (g: LiveTable, name: string, seat = 0) => names(g, seat).filter((n) => n === name).length;
const life = (g: LiveTable, seat: number) => g.t.players[seat].life;

describe('"those tokens plus an additional token" (614.1a)', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Larder: ['Enchantment', 'If one or more tokens would be created under your control, those tokens plus an additional Food token are created instead.'],
    Hangar: ['Artifact', 'If one or more artifact tokens would be created under your control, those tokens plus an additional 1/1 colorless Drone artifact creature token with flying are created instead.'],
    Twin: ['Enchantment', 'If one or more tokens would be created under your control, twice that many of those tokens are created instead.'],
    Litter: ['Sorcery', 'Create two 1/1 green Cub creature tokens.'],
    Stash: ['Sorcery', 'Create a Treasure token.'],
    Tally: ['Enchantment', ''],
  };
  const RECORDS = {
    /** "Whenever a token is created under your control, you gain 1 life." */
    Tally: record('Tally', [{ kind: 'triggered', event: { on: 'token_created', who: 'you' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  };
  const table = (field: string[], hand: string[], other: string[] = []) => {
    const g = new LiveTable(CARDS, [[...field, ...hand], other], RECORDS);
    g.put(0, ...field);
    for (const n of other) g.put(1, n);
    return g.act({ kind: 'start' });
  };
  const cast = (g: LiveTable, name: string, seat = 0) => { g.act({ kind: 'cast', seat, iid: g.hand(name, seat) }); settle(g); return g; };

  it('the reader reads both sentences: the extra token, and which tokens it is about', () => {
    const g = table(['Larder', 'Hangar'], []);
    expect(g.behaviourOf('Larder')!.faces[0].abilities[0]).toEqual({ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', who: 'you', also: { name: 'Food', types: ['artifact', 'Food'] } } });
    expect(g.behaviourOf('Hangar')!.faces[0].abilities[0]).toEqual({
      kind: 'replacement',
      effect: { kind: 'multiply', what: 'tokens', who: 'you', filter: { quantifier: 'a', types: ['artifact'] }, also: { name: 'Drone', power: '1', toughness: '1', colors: ['colorless'], types: ['artifact', 'creature', 'Drone'], keywords: ['flying'] } },
    });
  });

  it('one more token for the whole creation, not one for each token; the trigger that counts tokens sees it', () => {
    const g = table(['Larder', 'Tally'], ['Litter']);
    cast(g, 'Litter');
    settle(g);
    expect(count(g, 'Cub')).toBe(2);
    expect(count(g, 'Food')).toBe(1);
    // Three tokens were created: three triggers.
    expect(life(g, 0)).toBe(43);
    // The Food is the real predefined token: it has its ability.
    expect(g.behaviourOf(g.t.cards[g.field('Food')[0]].defId)!.faces[0].abilities.some((a) => a.kind === 'activated')).toBe(true);
  });

  it("another player's tokens get nothing", () => {
    const g = new LiveTable(CARDS, [['Litter'], ['Larder']], RECORDS);
    g.put(1, 'Larder');
    g.act({ kind: 'start' });
    cast(g, 'Litter');
    expect(names(g)).toEqual(['Cub', 'Cub']);
  });

  it('"artifact tokens": creature tokens alone add nothing; a Treasure adds the flying 1/1', () => {
    const g = table(['Hangar'], ['Litter', 'Stash']);
    cast(g, 'Litter');
    expect(count(g, 'Drone')).toBe(0);
    cast(g, 'Stash');
    expect(count(g, 'Treasure')).toBe(1);
    expect(count(g, 'Drone')).toBe(1);
    const drone = g.t.defs[g.t.cards[g.field('Drone')[0]].defId];
    expect([drone.power, drone.toughness, drone.typeLine]).toEqual(['1', '1', 'Token Artifact Creature — Drone']);
    expect(g.behaviourOf(drone.id)!.faces[0].abilities).toContainEqual({ kind: 'keyword', name: 'flying' });
  });

  it('two such effects: nothing is asked (any order gives the same); the Food added makes the artifact one apply (616.1f)', () => {
    const g = table(['Larder', 'Hangar'], ['Litter']);
    cast(g, 'Litter');
    expect(g.snap.pending).toBeFalsy();
    expect(names(g).filter((n) => !['Larder', 'Hangar'].includes(n))).toEqual(['Cub', 'Cub', 'Drone', 'Food']);
  });

  it('two of the same: one extra token from each', () => {
    const g = new LiveTable(CARDS, [['Larder', 'Larder', 'Stash'], []], RECORDS);
    g.put(0, 'Larder', 'Larder');
    g.act({ kind: 'start' });
    cast(g, 'Stash');
    expect(g.snap.pending).toBeFalsy();
    expect([count(g, 'Treasure'), count(g, 'Food')]).toEqual([1, 2]);
  });

  it('with a doubler the order matters: the player creating the tokens is asked (616.1), and each order does what it says', () => {
    const g = table(['Larder', 'Twin'], ['Litter']);
    cast(g, 'Litter');
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0 });
    const options = (g.question as { options: string[] }).options;
    expect(options).toHaveLength(2);
    expect(g.question!.text).toMatch(/in which order\? \(616\.1\)/);
    const addFirst = options.findIndex((o) => /^Larder .* then Twin/.test(o));
    expect(options[addFirst]).toMatch(/4 Cub, 2 Food/);
    expect(options[1 - addFirst]).toMatch(/4 Cub, 1 Food/);
    answer(g, addFirst);
    settle(g);
    expect([count(g, 'Cub'), count(g, 'Food')]).toEqual([4, 2]);

    const h = table(['Larder', 'Twin'], ['Litter']);
    cast(h, 'Litter');
    answer(h, (h.question as { options: string[] }).options.findIndex((o) => /^Twin .* then Larder/.test(o)));
    settle(h);
    expect([count(h, 'Cub'), count(h, 'Food')]).toEqual([4, 1]);
    // Replaying the events rebuilds the same table.
    expect(h.replayed().players[0].zones.battlefield).toEqual(h.t.players[0].zones.battlefield);
  });
});

describe('"can\'t attack you or planeswalkers you control" (506.2, 508.1c, 508.1h)', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Ogre: ['Creature — Ogre', '', ['3', '3']],
    Bird: ['Creature — Bird', 'Flying', ['1', '1']],
    Walker: ['Legendary Planeswalker — Test', ''],
    Shrine: ['Enchantment', ''],
    Dome: ['Enchantment', "Creatures can't attack you or planeswalkers you control unless their controller pays {X} for each of those creatures, where X is the number of enchantments you control."],
    Gate: ['Enchantment', "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you."],
    Net: ['Enchantment', "Creatures with flying can't attack you or planeswalkers you control."],
    Canopy: ['Enchantment', "Creatures with flying can't attack you."],
  };
  function table(...seats: string[][]) {
    const g = new LiveTable(CARDS, seats);
    seats.forEach((cards, seat) => g.put(seat, ...cards));
    const walker = g.field('Walker', 1)[0];
    if (walker) g.t = apply(g.t, { type: 'counter', seat: 1, iid: walker, kind: 'loyalty', delta: 5 });
    return g.act({ kind: 'start' });
  }
  const loyalty = (g: LiveTable) => g.t.cards[g.field('Walker', 1)[0]].counters.loyalty;

  it('the reader keeps the planeswalkers, and the counted cost', () => {
    const g = table(['Ogre'], ['Dome', 'Net', 'Gate', 'Canopy']);
    const effect = (n: string) => (g.behaviourOf(n)!.faces[0].abilities[0] as { effect: Record<string, unknown> }).effect;
    expect(effect('Dome')).toEqual({ kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana_amount', amount: { countOf: { quantifier: 'each', controller: 'you', types: ['enchantment'] } } }] }, planeswalkers: true });
    expect(effect('Net')).toEqual({ kind: 'cant', what: { quantifier: 'each', types: ['creature'], hasKeyword: 'flying' }, action: 'attack_you', planeswalkers: true });
    expect(effect('Canopy')).toEqual({ kind: 'cant', what: { quantifier: 'each', types: ['creature'], hasKeyword: 'flying' }, action: 'attack_you' });
    expect(effect('Gate').planeswalkers).toBeUndefined();
  });

  it('attacking the planeswalker costs {X}, X counted as the attack is declared; unpaid, the creature stays home', () => {
    const g = table(['Ogre'], ['Dome', 'Shrine', 'Walker']);
    toQuestion(g);
    answer(g, g.field('Ogre'));
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['Ana', "Walker (Ana's planeswalker)"] });
    answer(g, 1);
    // Two enchantments: {2}.
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0, costs: '{2}' });
    expect(g.question!.text).toMatch(/pay \{2\} for Ogre to attack Walker .*\(Dome, 508\.1h\)/);
    answer(g, false);
    finish(g);
    expect(loyalty(g)).toBe(5);
    expect(life(g, 1)).toBe(40);
    expect(g.t.cards[g.field('Ogre')[0]].tapped).toBe(false);
  });

  it('paid, it attacks the planeswalker; attacking the player costs the same', () => {
    const g = table(['Ogre'], ['Dome', 'Shrine', 'Walker']);
    toQuestion(g);
    answer(g, g.field('Ogre'));
    answer(g, 1);
    answer(g, true);
    finish(g);
    expect(loyalty(g)).toBe(2);

    const h = table(['Ogre'], ['Dome', 'Walker']);
    toQuestion(h);
    answer(h, h.field('Ogre'));
    answer(h, 0);
    // One enchantment: {1}.
    expect(h.question).toMatchObject({ kind: 'pay', seat: 0, costs: '{1}' });
    answer(h, true);
    finish(h);
    expect(life(h, 1)).toBe(37);
  });

  it('plain "can\'t attack you unless": the planeswalker is attacked for free', () => {
    const g = table(['Ogre'], ['Gate', 'Walker']);
    toQuestion(g);
    answer(g, g.field('Ogre'));
    answer(g, 1);
    expect(g.question?.kind).not.toBe('pay');
    finish(g);
    expect(loyalty(g)).toBe(2);
    expect(life(g, 1)).toBe(40);
  });

  it('creatures with flying can attack neither the player nor the planeswalker: they are not offered', () => {
    const g = table(['Ogre', 'Bird'], ['Net', 'Walker']);
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: g.field('Ogre') });
    answer(g, g.field('Ogre'));
    answer(g, 0);
    finish(g);
    expect(life(g, 1)).toBe(37);
  });

  it('without the planeswalker words, a flyer can still attack the planeswalker (only that)', () => {
    const g = table(['Bird'], ['Canopy', 'Walker']);
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: g.field('Bird') });
    answer(g, g.field('Bird'));
    finish(g);
    expect(loyalty(g)).toBe(4);
    expect(life(g, 1)).toBe(40);
  });
});
