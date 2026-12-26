/**
 * Round 3, cards A: the pod's deck cards the card lab still left "by hand", at the live table.
 * Made-up cards with the same wording or the same record shape (never a printed card's text).
 */
import { apply } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[], more: { name: string; abilities: Ability[] }[] = []): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }, ...more] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Relic: ['Artifact', '', undefined, 2],
  Shrine: ['Enchantment', '', undefined, 2],
};

/** Answer the question being asked, or pass priority, until the stack is empty and nothing is asked. */
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, seat = 0, more: object = {}) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true }, ...more });
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'command' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)!;
const setup = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } return g; };
/** Pass priority until something is asked (or the stack is empty). */
const toQuestion = (g: LiveTable) => { for (let i = 0; i < 12 && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };
void spell; void names; void notes; void chars; void setup; void cast; void toQuestion;

describe('waterbend (701.67)', () => {
  const CARDS = { ...BASE, Floe: ['Enchantment', ''] as CardSpec };
  const records = { Floe: rec('Floe', [{ kind: 'activated', costs: [{ kind: 'keyword', name: 'waterbend', param: '{3}' }], effects: [{ kind: 'draw', who: 'you', amount: 1 }], isManaAbility: false }]) };

  it('asks which artifacts and creatures to tap, each paying {1}; the rest is mana', () => {
    const g = new LiveTable(CARDS, [['Floe', 'Bear', 'Relic', 'Elf', 'Shrine'], []], records);
    g.put(0, 'Floe', 'Bear', 'Relic', 'Elf', 'Shrine');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Floe')[0], index: 0 });
    const q = g.question!;
    expect(q.kind).toBe('choose_objects');
    if (q.kind !== 'choose_objects') return;
    // Only untapped artifacts and creatures can help (not the enchantments).
    expect(q.among.sort()).toEqual([g.field('Bear')[0], g.field('Relic')[0], g.field('Elf')[0]].sort());
    expect(q.max).toBe(3);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0], g.field('Relic')[0]] });
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Relic')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Elf')[0]].tapped).toBe(false);
    expect(notes(g)).toMatch(/waterbend, 2 permanents tapped paid \{2\}/);
    expect(notes(g)).not.toMatch(/by hand \(waterbend/);
    const hand = g.t.players[0].zones.hand.length;
    settle(g);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
  });
});

describe('each opponent keeps one permanent of each type and sacrifices the rest', () => {
  const CARDS = { ...BASE, Purge: ['Sorcery', ''] as CardSpec, Golem: ['Artifact Creature — Golem', '', ['3', '3']] as CardSpec };
  const records = { Purge: spell('Purge', [{ kind: 'sacrifice_rest', who: 'each_opponent', among: { quantifier: 'each', noun: 'permanent', notTypes: ['land'] },
    keep: [{ quantifier: 'a', types: ['artifact'] }, { quantifier: 'a', types: ['creature'] }, { quantifier: 'a', types: ['enchantment'] }, { quantifier: 'a', types: ['planeswalker'] }] }]) };

  it('asks only where there is a choice; one of each kind must be kept; lands are untouched', () => {
    const g = new LiveTable(CARDS, [['Purge', 'Bear'], ['Golem', 'Relic', 'Bear', 'Ogre', 'Shrine', 'Forest']], records);
    g.put(0, 'Bear').put(1, 'Golem', 'Relic', 'Bear', 'Ogre', 'Shrine', 'Forest');
    g.act({ kind: 'start' });
    cast(g, 'Purge');
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    // The opponent picks the artifact first: the Golem (an artifact creature) or the Relic.
    let q = g.question!;
    expect(q).toMatchObject({ kind: 'choose_objects', seat: 1, min: 1, max: 1 });
    expect(q.text).toMatch(/keep an artifact; the rest are sacrificed/);
    g.act({ kind: 'answer', seat: 1, answer: [g.field('Golem', 1)[0]] });
    // Then a creature: the Golem is one too, and may be chosen for both kinds (608.2d).
    q = g.question!;
    expect(q.kind === 'choose_objects' && q.among.sort()).toEqual([g.field('Golem', 1)[0], g.field('Bear', 1)[0], g.field('Ogre', 1)[0]].sort());
    g.act({ kind: 'answer', seat: 1, answer: [g.field('Ogre', 1)[0]] });
    // One enchantment: nothing to choose. No planeswalker: nothing kept for it.
    expect(g.snap.pending).toBeFalsy();
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Forest', 'Golem', 'Ogre', 'Shrine']);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Bear', 'Relic']);
    // The caster's own permanents stay.
    expect(names(g, 'battlefield', 0)).toEqual(['Bear']);
  });
});

describe('a spree spell: an extra combat only in your combat phase, and a Treasure for each hit on the chosen opponent', () => {
  const CARDS = { ...BASE, Heist: ['Instant', ''] as CardSpec };
  const records = { Heist: spell('Heist', [{ kind: 'choose_modes', min: 1, max: 2, modeCosts: ['{2}{R}', '{R}'], modes: [
    [{ kind: 'untap', what: { quantifier: 'each', controller: 'you', types: ['creature'] } }, { kind: 'if', condition: { kind: 'your_combat' }, then: [{ kind: 'extra_combat' }] }],
    [{ kind: 'target', who: 'target_opponent' }, { kind: 'delayed', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'a', types: ['creature'], controller: 'you' }, player: 'target_player' }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'], tapped: true } }], repeatsUntil: 'end_of_turn' }],
  ] }]) };
  const start = (hand: string[]) => {
    const g = new LiveTable(CARDS, [[...hand, 'Bear', 'Ogre'], []], records);
    g.put(0, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    return g;
  };

  it('cast in a main phase: the creatures untap and there is no extra combat', () => {
    const g = start(['Heist']);
    cast(g, 'Heist', 0, { modes: [0] });
    settle(g);
    expect(g.snap.overlay.extraCombats ?? 0).toBe(0);
  });

  it('cast during your combat: another combat phase follows, and each creature that connects makes a tapped Treasure', () => {
    const g = start(['Heist']);
    const bear = g.field('Bear')[0], ogre = g.field('Ogre')[0];
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: bear, defender: 1 }, { iid: ogre, defender: 1 }] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    expect(g.t.step).toBe('declare_blockers');
    cast(g, 'Heist', 0, { modes: [0, 1] });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.t.cards[bear].tapped).toBe(false);
    expect(g.snap.overlay.extraCombats).toBe(1);
    // Combat damage: two creatures hit the chosen opponent, two Treasures (tapped).
    for (let i = 0; i < 12 && g.t.step !== 'beginning_of_combat'; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.players[1].life).toBe(34);
    const treasures = g.field('Treasure');
    expect(treasures).toHaveLength(2);
    expect(treasures.every((x) => g.t.cards[x].tapped)).toBe(true);
    // The additional combat phase: attackers are asked again this turn.
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.t.turn).toBe(1);
  });
});

describe('"choose any number of target opponents" with strive', () => {
  const CARDS = { ...BASE, Muster: ['Instant', ''] as CardSpec };
  const records = { Muster: rec('Muster', [{ kind: 'keyword', name: 'strive', param: '{1}{W}' }, { kind: 'spell', effects: [
    { kind: 'target', who: 'target_opponent', anyNumber: true },
    { kind: 'create_token', who: 'you', amount: { countOf: { quantifier: 'each', types: ['creature'], controller: 'target_player' } }, token: { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'] } },
  ] }]) };
  const start = () => {
    const g = new LiveTable(CARDS, [['Muster', 'Bear'], ['Bear', 'Elf'], ['Ogre']], records);
    g.put(0, 'Bear').put(1, 'Bear', 'Elf').put(2, 'Ogre');
    g.act({ kind: 'start' });
    return g;
  };

  it('both opponents: a token for each creature they control between them, and strive is charged once', () => {
    const g = start();
    cast(g, 'Muster');
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: ['p1', 'p2'], min: 0, max: 2 });
    g.act({ kind: 'answer', seat: 0, answer: ['p1', 'p2'] });
    expect(notes(g)).toMatch(/strive, \{1\}\{W\} more for 2 targets/);
    settle(g);
    expect(g.field('Soldier')).toHaveLength(3);
  });

  it('one opponent: only their creatures count, no strive; none: it resolves and makes nothing', () => {
    const g = start();
    cast(g, 'Muster');
    g.act({ kind: 'answer', seat: 0, answer: ['p2'] });
    expect(notes(g)).not.toMatch(/strive/);
    settle(g);
    expect(g.field('Soldier')).toHaveLength(1);
    const h = start();
    cast(h, 'Muster');
    h.act({ kind: 'answer', seat: 0, answer: [] });
    settle(h);
    expect(h.field('Soldier')).toHaveLength(0);
    expect(names(h, 'graveyard')).toEqual(['Muster']);
  });
});

describe('"as you cascade, you may put a land card from among the exiled cards onto the battlefield tapped"', () => {
  const CARDS = { ...BASE, Bloom: ['Creature — Elemental', '', ['4', '2']] as CardSpec, Rusher: ['Creature — Elf', 'Cascade', ['3', '2'], 4] as CardSpec, Island: ['Basic Land — Island', ''] as CardSpec };
  const records = { Bloom: rec('Bloom', [{ kind: 'static', effect: { kind: 'as_you_cascade', put: { quantifier: 'a', types: ['land'], noun: 'card' }, tapped: true } }]) };
  const start = (withBloom: boolean) => {
    // Library after the opening hand: Island, Elf, then Forests.
    const g = new LiveTable(CARDS, [['Rusher', 'Bloom', 'Island', 'Elf'], []], records);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Elf')], to: 'library', where: 'top' }, { type: 'move', seat: 0, iids: [g.hand('Island')], to: 'library', where: 'top' });
    if (withBloom) g.put(0, 'Bloom');
    g.act({ kind: 'start' });
    cast(g, 'Rusher');
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    return g;
  };

  it('asks before the cast decision; the land enters tapped and the rest go to the bottom', () => {
    const g = start(true);
    const island = g.find(0, 'Island', 'library') ?? g.t.players[0].zones.exile.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Island')!;
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0, max: 1 });
    expect(g.question!.text).toMatch(/Bloom — cascade exiled Island: put one onto the battlefield tapped\?/);
    g.act({ kind: 'answer', seat: 0, answer: [(g.question as { among: string[] }).among[0]] });
    void island;
    // Then the usual question: cast the Elf?
    expect(g.question!.text).toMatch(/cast Elf without paying its mana cost/);
    g.act({ kind: 'answer', seat: 0, answer: [] });
    settle(g);
    const land = g.field('Island')[0];
    expect(land).toBeDefined();
    expect(g.t.cards[land].tapped).toBe(true);
    // The Elf wasn't cast: it went to the bottom; the Island didn't.
    expect(names(g, 'library').at(-1)).toBe('Elf');
    expect(names(g, 'exile')).toEqual([]);
  });

  it('without that permanent, cascade asks only about casting', () => {
    const g = start(false);
    expect(g.question!.text).toMatch(/cast Elf without paying its mana cost/);
  });
});

describe('"target player adds two mana of any one colour; the next spell they cast this turn has cascade"', () => {
  const CARDS = { ...BASE, Booth: ['Artifact', ''] as CardSpec };
  const records = { Booth: rec('Booth', [{ kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: false, effects: [
    { kind: 'add_mana', produces: [], amount: 2, who: 'target_player', choice: 'any_one_color' },
    { kind: 'next_spell', who: 'target_player', keywords: ['cascade'] },
  ] }]) };

  it('the chosen player gets the mana; only their next spell cascades', () => {
    const g = new LiveTable(CARDS, [['Booth', 'Ogre', 'Bear', 'Elf'], []], records);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Elf')], to: 'library', where: 'top' });
    g.put(0, 'Booth');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Booth')[0], index: 0 });
    // One target for both sentences: asked once.
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: ['p0', 'p1'] });
    g.act({ kind: 'answer', seat: 0, answer: ['p0'] });
    settle(g, (q) => (q.kind === 'choose_option' ? q.options.indexOf('{G}{G}') : true));
    expect(g.snap.pool?.['0']).toEqual({ G: 2 });
    // The next spell: cascade triggers (mana value less than 4 → the Elf on top).
    cast(g, 'Ogre');
    expect(notes(g)).toMatch(/Ogre has cascade \(Booth\)/);
    expect(g.snap.stack.items).toHaveLength(2);
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among : true));
    expect(names(g, 'battlefield').sort()).toEqual(['Booth', 'Elf', 'Ogre']);
    // The one after that doesn't.
    cast(g, 'Bear');
    expect(g.snap.stack.items).toHaveLength(1);
  });

  it('unused, it ends with the turn', () => {
    const g = new LiveTable(CARDS, [['Booth', 'Ogre'], []], records);
    g.put(0, 'Booth');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Booth')[0], index: 0 });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g, (q) => (q.kind === 'choose_option' ? 0 : true));
    expect((g.snap.overlay.playerEffects ?? []).some((x) => x.seat === 1 && x.nextSpell)).toBe(true);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    expect((g.snap.overlay.playerEffects ?? []).some((x) => x.nextSpell)).toBe(false);
  });
});

describe('"for each colour, put a +1/+1 counter on a Dragon you control of that colour; five Dragons this way wins"', () => {
  const dragon = (): CardSpec => ['Creature — Dragon', 'Flying', ['4', '4']];
  const CARDS = { ...BASE, Summons: ['Enchantment', ''] as CardSpec, 'White Wyrm': dragon(), 'Blue Wyrm': dragon(), 'Black Wyrm': dragon(), 'Red Wyrm': dragon(), 'Green Wyrm': dragon(), 'Prism Wyrm': dragon() };
  const COLOURS: Record<string, string[]> = { 'White Wyrm': ['W'], 'Blue Wyrm': ['U'], 'Black Wyrm': ['B'], 'Red Wyrm': ['R'], 'Green Wyrm': ['G'], 'Prism Wyrm': ['W', 'U', 'B', 'R', 'G'] };
  const records = { Summons: rec('Summons', [{ kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'your' }, effects: [
    ...['white', 'blue', 'black', 'red', 'green'].map((c): Effect => ({ kind: 'add_counters', what: { quantifier: 'chosen', subtypes: ['Dragon'], controller: 'you', colors: [c] }, counter: '+1/+1', amount: 1 })),
    { kind: 'if', condition: { kind: 'compare', left: { ref: 'permanents_countered_this_way' }, op: '>=', right: 5 }, then: [{ kind: 'win_game', who: 'you' }] },
  ] }]) };
  const start = (dragons: string[]) => {
    const g = new LiveTable(CARDS, [['Summons', ...dragons], []], records);
    for (const [n, c] of Object.entries(COLOURS)) if (g.t.defs[n]) (g.t.defs[n] as { colors: string[] }).colors = c;
    g.put(0, 'Summons', ...dragons);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    g.act({ kind: 'advance', seat: 1, until: 'upkeep' });
    return g;
  };

  it('five Dragons, one of each colour: nothing to choose, each gets a counter, and you win', () => {
    const g = start(['White Wyrm', 'Blue Wyrm', 'Black Wyrm', 'Red Wyrm', 'Green Wyrm']);
    settle(g);
    for (const n of ['White Wyrm', 'Blue Wyrm', 'Black Wyrm', 'Red Wyrm', 'Green Wyrm']) expect(g.t.cards[g.field(n)[0]].counters['+1/+1']).toBe(1);
    expect(g.t.players[1].lost).toBe('card_effect');
  });

  it('a five-coloured Dragon can take several of the counters, but then fewer than five Dragons got one: no win', () => {
    const g = start(['Prism Wyrm', 'Red Wyrm', 'Green Wyrm']);
    const prism = g.field('Prism Wyrm')[0];
    // White, blue and black: only the Prism Wyrm. Red and green: asked.
    settle(g, (q) => (q.kind === 'choose_objects' ? [prism] : true));
    expect(g.t.cards[prism].counters['+1/+1']).toBe(5);
    expect(g.t.players[1].lost).toBeFalsy();
    expect(g.snap.pending).toBeFalsy();
  });
});

describe('a counter chosen at random from the kinds the creature doesn\'t have yet', () => {
  const CARDS = { ...BASE, Prism: ['Artifact Creature — Giant', '', ['3', '3']] as CardSpec };
  const records = { Prism: rec('Prism', [{ kind: 'triggered', event: { on: 'step', step: 'combat', whose: 'your' }, effects: [{ kind: 'random_counter', what: { quantifier: 'this' }, among: ['flying', 'deathtouch', 'lifelink', '+1/+1'] }] }]) };

  it('rolls among the kinds it lacks; the counter gives the keyword; with one kind left there is no roll', () => {
    const g = new LiveTable(CARDS, [['Prism'], []], records);
    g.put(0, 'Prism');
    const prism = g.field('Prism')[0];
    setup(g, { type: 'counter', seat: 0, iid: prism, kind: 'flying', delta: 1 });
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' });
    toQuestion(g);
    // It has a flying counter already: three kinds left, a d3.
    expect(g.question).toMatchObject({ kind: 'roll', sides: 3 });
    expect(g.question!.text).toMatch(/1 deathtouch, 2 lifelink, 3 \+1\/\+1/);
    g.act({ kind: 'answer', seat: 0, answer: 2 });
    expect(g.t.cards[prism].counters).toMatchObject({ flying: 1, lifelink: 1 });
    expect(chars(g, prism).keywords).toEqual(expect.arrayContaining(['flying', 'lifelink']));
    expect(notes(g)).not.toMatch(/by hand/);
    // With only one kind missing, that one is put on without a roll.
    setup(g, { type: 'counter', seat: 0, iid: prism, kind: 'deathtouch', delta: 1 });
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' }); settle(g, () => []);
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' });
    settle(g, (q) => { if (q.kind === 'roll') throw new Error('no roll expected'); return []; });
    expect(g.t.cards[prism].counters['+1/+1']).toBe(1);
  });
});

describe('"whenever enchanted player is attacked, create a token; each opponent attacking that player does the same"', () => {
  const CARDS = { ...BASE, Hex: ['Enchantment — Aura Curse', ''] as CardSpec };
  const coin = { name: 'Gold', types: ['artifact', 'Gold'] };
  const records = { Hex: rec('Hex', [{ kind: 'keyword', name: 'enchant', param: 'player', rule: '702.5' }, { kind: 'triggered', event: { on: 'player_attacked', who: 'enchanted_player' }, effects: [
    { kind: 'create_token', who: 'you', amount: 1, token: coin },
    { kind: 'create_token', who: 'each_opponent_attacking_that_player', amount: 1, token: coin },
  ] }]) };

  it('you attack them: one for you. Another opponent attacks them: one for you and one for the attacker', () => {
    const g = new LiveTable(CARDS, [['Hex', 'Bear'], ['Elf'], ['Ogre']], records);
    g.put(0, 'Bear').put(1, 'Elf').put(2, 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Hex');
    settle(g, (q) => (q.kind === 'choose_objects' ? ['p1'] : true));
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Bear')[0], defender: 1 }] });
    settle(g, () => []);
    expect(g.field('Gold', 0)).toHaveLength(1);
    expect(g.field('Gold', 2)).toHaveLength(0);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' }); settle(g, () => []);
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' }); settle(g, () => []);
    expect(g.t.activeSeat).toBe(2);
    g.act({ kind: 'advance', seat: 2, until: 'declare_attackers', attackers: [{ iid: g.field('Ogre', 2)[0], defender: 1 }] });
    settle(g, () => []);
    expect(g.field('Gold', 0)).toHaveLength(2);
    expect(g.field('Gold', 2)).toHaveLength(1);
    expect(g.field('Gold', 1)).toHaveLength(0);
    // Attacking someone else doesn't count.
    g.act({ kind: 'advance', seat: 2, until: 'next_turn' }); settle(g, () => []);
    expect(g.field('Gold', 0)).toHaveLength(2);
  });
});

describe('bestow (702.103)', () => {
  const CARDS = { ...BASE, Emberbird: ['Enchantment Creature — Phoenix', '', ['2', '2'], 3, '{2}{R}'] as CardSpec, Murder: ['Instant', 'Destroy target creature.'] as CardSpec, Sleuthbird: ['Enchantment Creature — Phoenix', '', ['2', '2'], 3, '{2}{R}'] as CardSpec };
  const body: Ability[] = [
    { kind: 'keyword', name: 'flying', rule: '702.9' },
    { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted', types: ['creature'] }, power: 2, toughness: 2, layer: '7c' } },
    { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'enchanted', types: ['creature'] }, keywords: ['flying'], layer: '6' } },
  ];
  const records = {
    Emberbird: rec('Emberbird', [{ kind: 'keyword', name: 'bestow', param: '{1}{R}', rule: '702.103' }, ...body]),
    // "Bestow—{R}, collect evidence 4" and "you may cast this from your graveyard using its bestow ability".
    Sleuthbird: rec('Sleuthbird', [
      { kind: 'keyword', name: 'bestow', rule: '702.103', cost: [{ kind: 'mana', mana: '{R}' }, { kind: 'exile', what: { quantifier: 'any_number', noun: 'card', zone: 'graveyard', totalManaValue: { op: '>=', value: 4 } } }] },
      ...body,
      { kind: 'static', zone: 'graveyard', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'this' }, zone: 'graveyard', mode: 'cast', using: 'bestow' } },
    ]),
  };
  const typeLine = (g: LiveTable, iid: string) => chars(g, iid).typeLine;

  it('cast bestowed: an Aura on the creature, not a creature itself; when the creature dies it stays as a creature', () => {
    const g = new LiveTable(CARDS, [['Emberbird', 'Bear', 'Murder'], []], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Emberbird', 0, { info: { alt: 'bestow' }, targets: { t0: [{ iid: bear }] } });
    settle(g);
    const bird = g.field('Emberbird')[0];
    expect(g.t.cards[bird].attachedTo).toBe(bear);
    expect(typeLine(g, bird)).toBe('Enchantment — Aura');
    expect(chars(g, bird).power).toBeUndefined();
    expect(chars(g, bear)).toMatchObject({ power: 4, toughness: 4 });
    expect(chars(g, bear).keywords).toContain('flying');
    // The creature dies: 702.103f, the Aura isn't put into the graveyard; it is a 2/2 creature again.
    cast(g, 'Murder', 0, { targets: { t0: [{ iid: bear }] } });
    settle(g);
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Murder']);
    expect(g.t.cards[bird].attachedTo).toBeFalsy();
    expect(typeLine(g, bird)).toBe('Enchantment Creature — Phoenix');
    expect(chars(g, bird)).toMatchObject({ power: 2, toughness: 2 });
  });

  it('its target is gone as it resolves: it enters as a creature instead (702.103e)', () => {
    const g = new LiveTable(CARDS, [['Emberbird', 'Bear'], ['Murder']], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Emberbird', 0, { info: { alt: 'bestow' }, targets: { t0: [{ iid: bear }] } });
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Murder', 1, { targets: { t0: [{ iid: bear }] } });
    settle(g);
    const bird = g.field('Emberbird')[0];
    expect(bird).toBeDefined();
    expect(typeLine(g, bird)).toBe('Enchantment Creature — Phoenix');
    expect(notes(g)).toMatch(/isn't bestowed — it enters as a creature \(702\.103e\)/);
  });

  it('cast normally it is just a creature', () => {
    const g = new LiveTable(CARDS, [['Emberbird', 'Bear'], []], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Emberbird');
    settle(g);
    expect(g.snap.pending).toBeFalsy();
    expect(g.t.cards[g.field('Emberbird')[0]].attachedTo).toBeFalsy();
    expect(chars(g, g.field('Bear')[0]).power).toBe(2);
  });

  it('from the graveyard only with bestow, paying its cost: {R} and collecting evidence', () => {
    const g = new LiveTable(CARDS, [['Sleuthbird', 'Bear', 'Ogre', 'Elf', 'Relic'], []], records);
    g.put(0, 'Bear');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Sleuthbird'), g.hand('Ogre'), g.hand('Elf'), g.hand('Relic')], to: 'graveyard' });
    g.act({ kind: 'start' });
    const bird = g.find(0, 'Sleuthbird', 'graveyard');
    g.act({ kind: 'cast', seat: 0, iid: bird, pay: { self: true } });
    // What it will enchant is chosen before the cost is paid (601.2c, 601.2h).
    expect(g.question?.text).toMatch(/choose a target for Sleuthbird/);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0]] });
    // Collect evidence 4: the other cards in the graveyard (not the spell itself).
    const q = g.question!;
    expect(q.text).toMatch(/exile which cards\? \(their mana values must add up to at least 4\)/);
    expect(q.kind === 'choose_objects' && q.among.map((x) => g.t.defs[g.t.cards[x].defId].name).sort()).toEqual(['Elf', 'Ogre', 'Relic']);
    // Too little is refused.
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [g.find(0, 'Elf', 'graveyard'), g.find(0, 'Relic', 'graveyard')] })).toMatch(/add up to 3, not at least 4/);
    g.act({ kind: 'answer', seat: 0, answer: [g.find(0, 'Ogre', 'graveyard')] });
    settle(g, (qq) => (qq.kind === 'choose_objects' ? qq.among.slice(0, 1) : true));
    expect(names(g, 'exile')).toEqual(['Ogre']);
    expect(g.t.cards[bird].attachedTo).toBe(g.field('Bear')[0]);
    expect(chars(g, g.field('Bear')[0]).power).toBe(4);
  });
});
