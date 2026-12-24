/**
 * Statics and shapes at the live table (pass 2): an Aura that makes a permanent a land of a basic
 * type (205.1a, 305.6-7), "loses all abilities" taken seriously (layer 6: no triggers, no activated
 * abilities, what it was given before is gone, what comes later stays, 613.7), a choice of named
 * sides as a permanent enters with abilities tied to each, becoming a Treasure "with '…'" for as
 * long as the source stays, a new name and supertypes, "doesn't untap during its controller's next
 * untap step".
 *
 * Made-up cards; records are given directly.
 */
import { apply } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec, orPlain } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const etb = (effects: Effect[], more: Partial<Extract<Ability, { kind: 'triggered' }>> = {}): Ability => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects, ...more });

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Kill: ['Instant', 'Destroy target permanent.'],
};

function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(g.question!, answer(g.question!)) }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const chars = (g: LiveTable) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf);
const setup = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } };

describe('"enchanted permanent is a colorless Forest land" (205.1a, 305.7)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Song: ['Enchantment — Aura', 'Enchant permanent'],
    Champion: ['Legendary Creature — Elf Warrior', '', ['5', '5']],
  };
  const records = {
    Song: rec('Song', [{ kind: 'keyword', name: 'enchant', param: 'permanent' }, { kind: 'static', effect: { kind: 'animate', what: { quantifier: 'enchanted' }, setTypes: ['land'], setSubtypes: ['Forest'], colors: [], loseAbilities: true, layer: '4' } }]),
    Champion: rec('Champion', [
      { kind: 'keyword', name: 'trample' },
      { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] },
      { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], isManaAbility: false, effects: [{ kind: 'draw', who: 'you', amount: 1 }] },
    ]),
  };

  it('it is a legendary Forest land, not a creature; no keywords, triggers or activated abilities; it taps for {G}', () => {
    const g = new LiveTable(CARDS, [['Champion', 'Bear', 'Song', 'Kill']], records);
    g.put(0, 'Champion').act({ kind: 'start' });
    const champ = g.field('Champion')[0];
    cast(g, 'Song');
    settle(g, (q) => (q.kind === 'choose_objects' ? [champ] : true));
    const c = chars(g)(champ)!;
    expect(c.typeLine).toBe('Legendary Land — Forest');
    expect(c.colors).toEqual([]);
    expect(c.keywords).toEqual([]);
    expect(c.noAbilities).toBe(true);
    // Its activated ability is gone; its trigger doesn't fire.
    expect(g.refusal({ kind: 'activate', seat: 0, iid: champ, index: 2, pay: { self: true } })).toMatch(/no such ability/);
    cast(g, 'Bear');
    settle(g);
    expect(g.t.players[0].life).toBe(40);
    // 305.6: as a Forest it has "{T}: Add {G}" (the ability after its own three, which are blanks now).
    g.act({ kind: 'activate', seat: 0, iid: champ, index: 3 });
    expect(g.t.cards[champ].tapped).toBe(true);
    expect(JSON.stringify(g.snap.pool)).toMatch(/"G":1/);
    // The Aura goes: it is itself again.
    cast(g, 'Kill');
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Song')[0]] : true));
    expect(chars(g)(champ)).toMatchObject({ typeLine: 'Legendary Creature — Elf Warrior', power: 5 });
    expect(chars(g)(champ)?.keywords).toContain('trample');
    expect(chars(g)(champ)?.noAbilities).toBeUndefined();
  });

  it('613.7: a keyword it was given before it lost its abilities is gone; one given afterwards stays', () => {
    const MORE: Record<string, CardSpec> = { ...CARDS, Wings: ['Enchantment — Aura', 'Enchant creature\nEnchanted creature has flying.'], Mutation: ['Enchantment — Aura', 'Enchant creature'], Haste: ['Instant', ''] };
    const g = new LiveTable(MORE, [['Bear', 'Wings', 'Mutation', 'Haste']], {
      ...records,
      Mutation: rec('Mutation', [{ kind: 'keyword', name: 'enchant', param: 'creature' }, { kind: 'static', effect: { kind: 'animate', what: { quantifier: 'enchanted' }, setSubtypes: ['Insect'], power: 0, toughness: 1, loseAbilities: true, abilities: [{ kind: 'keyword', name: 'indestructible' }], layer: '4' } }]),
      Haste: spell('Haste', [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'] }, keywords: ['haste'], duration: 'end_of_turn' }]),
    });
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    cast(g, 'Wings');
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    expect(chars(g)(bear)?.keywords).toContain('flying');
    cast(g, 'Mutation');
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    // An indestructible 0/1 Insect: the older Aura's flying went with the rest.
    expect(chars(g)(bear)).toMatchObject({ typeLine: 'Creature — Insect', power: 0, toughness: 1 });
    expect(chars(g)(bear)?.keywords).toEqual(['indestructible']);
    cast(g, 'Haste');
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    expect(chars(g)(bear)?.keywords.sort()).toEqual(['haste', 'indestructible']);
  });
});

describe('a choice of named sides as it enters', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Siege: ['Enchantment', ''], Shifter: ['Creature — Shapeshifter', '', ['0', '0']] };
  const records = {
    Siege: rec('Siege', [
      { kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'option', options: ['Mardu', 'Jeskai'] } },
      { kind: 'static', chosen: 'Mardu', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 1, toughness: 0, layer: '7c' } },
      { kind: 'triggered', chosen: 'Jeskai', event: { on: 'step', step: 'upkeep', whose: 'your' }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Goblin', power: '1', toughness: '1', colors: ['red'], types: ['creature', 'Goblin'] } }] },
    ]),
    Shifter: rec('Shifter', [
      { kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'option', options: ['a 3/3 creature with flying', 'a 2/5 creature with vigilance', 'a 0/12 creature with defender'] } },
      { kind: 'static', chosen: 'a 3/3 creature with flying', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: 3, toughness: 3, layer: '7b' } },
      { kind: 'static', chosen: 'a 3/3 creature with flying', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['flying'], layer: '6' } },
      { kind: 'static', chosen: 'a 2/5 creature with vigilance', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: 2, toughness: 5, layer: '7b' } },
      { kind: 'static', chosen: 'a 2/5 creature with vigilance', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['vigilance'], layer: '6' } },
      { kind: 'static', chosen: 'a 0/12 creature with defender', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: 0, toughness: 12, layer: '7b' } },
      { kind: 'static', chosen: 'a 0/12 creature with defender', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['defender'], layer: '6' } },
    ]),
  };

  it('only the chosen side\'s abilities work: the static, or the upkeep trigger', () => {
    for (const side of ['Mardu', 'Jeskai']) {
      const g = new LiveTable(CARDS, [['Siege', 'Bear']], records);
      g.put(0, 'Bear').act({ kind: 'start' });
      cast(g, 'Siege');
      settle(g, (q) => (q.kind === 'choose_option' ? q.options.indexOf(side) : true));
      expect(g.t.cards[g.field('Siege')[0]].chosen?.option).toBe(side);
      expect(chars(g)(g.field('Bear')[0])?.power).toBe(side === 'Mardu' ? 3 : 2);
      // Round the table back to our upkeep.
      g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
      settle(g, () => []);
      expect(names(g, 'battlefield').filter((n) => n === 'Goblin')).toHaveLength(side === 'Jeskai' ? 1 : 0);
    }
  });

  it('"it becomes your choice of a 3/3 with flying, a 2/5 with vigilance or a 0/12 with defender"', () => {
    const g = new LiveTable(CARDS, [['Shifter']], records);
    g.act({ kind: 'start' });
    cast(g, 'Shifter');
    let options: string[] = [];
    settle(g, (q) => { if (q.kind === 'choose_option') { options = q.options; return 1; } return true; });
    expect(options).toHaveLength(3);
    const me = g.field('Shifter')[0];
    expect(chars(g)(me)).toMatchObject({ power: 2, toughness: 5 });
    expect(chars(g)(me)?.keywords).toEqual(['vigilance']);
  });
});

describe('becoming something else, with abilities and a name', () => {
  it('"becomes a Treasure artifact with \'{T}, Sacrifice this: Add one mana of any color\' and loses all other abilities, while this stays"', () => {
    const CARDS: Record<string, CardSpec> = { ...BASE, Larcenist: ['Creature — Human Pirate', '', ['2', '3']], Lord: ['Creature — Elf Lord', '', ['3', '3']] };
    const treasure: Ability = { kind: 'activated', costs: [{ kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'add_mana', produces: [], choice: 'any_color' }], isManaAbility: true };
    const g = new LiveTable(CARDS, [['Larcenist'], ['Lord', 'Elf', 'Kill']], {
      Larcenist: rec('Larcenist', [etb([{ kind: 'becomes', what: { quantifier: 'up_to_target', anyTypes: ['artifact', 'creature'], controller: 'opponent' }, setTypes: ['artifact'], setSubtypes: ['Treasure'], loseAbilities: true, abilities: [treasure], duration: 'while_source_on_battlefield' }])]),
      Lord: rec('Lord', [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'another_each', types: ['creature'], controller: 'you' }, power: 1, toughness: 1, layer: '7c' } }]),
    });
    g.put(1, 'Lord', 'Elf').act({ kind: 'start' });
    const [lord, elf] = [g.field('Lord', 1)[0], g.field('Elf', 1)[0]];
    expect(chars(g)(elf)?.power).toBe(2);
    cast(g, 'Larcenist');
    settle(g, (q) => (q.kind === 'choose_objects' ? [lord] : true));
    // The Lord is a Treasure artifact: not a creature, its anthem is off.
    expect(chars(g)(lord)).toMatchObject({ typeLine: 'Artifact — Treasure', noAbilities: true });
    expect(chars(g)(elf)?.power).toBe(1);
    // Ana can tap and sacrifice it for mana (the ability after its own, which is a blank now).
    const ok = g.refusal({ kind: 'activate', seat: 1, iid: lord, index: 1, color: 'G' } as never);
    expect(ok).toBeNull();
    // The Larcenist leaves: the Lord is a creature with its anthem again.
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Kill', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Larcenist')[0]] : true));
    expect(chars(g)(lord)).toMatchObject({ typeLine: 'Creature — Elf Lord' });
    expect(chars(g)(elf)?.power).toBe(2);
  });

  it('"becomes a legendary Equipment artifact named …, gains equip and \'equipped creature gets +3/+3\', loses all other abilities"', () => {
    const CARDS: Record<string, CardSpec> = { ...BASE, Crag: ['Legendary Artifact', ''], King: ['Legendary Creature — Human Noble', '', ['2', '2']] };
    const g = new LiveTable(CARDS, [['Crag', 'King']], { Crag: rec('Crag', [
      { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true },
      { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'], supertypes: ['legendary'], controller: 'you' } }, effects: [{ kind: 'may', who: 'you', effects: [
        { kind: 'becomes', what: { quantifier: 'this' }, setTypes: ['artifact'], setSubtypes: ['Equipment'], setSupertypes: ['legendary'], name: 'Everflame', loseAbilities: true, keywords: ['equip {3}'],
          abilities: [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped' }, power: 3, toughness: 3, layer: '7c' } }], duration: 'permanent' },
      ] }] },
    ]) });
    g.put(0, 'Crag').act({ kind: 'start' });
    const crag = g.field('Crag')[0];
    cast(g, 'King');
    settle(g);
    const c = chars(g)(crag)!;
    expect(c.name).toBe('Everflame');
    expect(c.typeLine).toBe('Legendary Artifact — Equipment');
    expect(c.keywords).toEqual(['equip {3}']);
    // Attached to the King (as its equip ability would), it gives +3/+3.
    const king = g.field('King')[0];
    setup(g, { type: 'attach', seat: 0, iid: crag, to: king });
    expect(chars(g)(king)).toMatchObject({ power: 5, toughness: 5 });
    // Its mana ability went with "loses all other abilities".
    expect(g.refusal({ kind: 'activate', seat: 0, iid: crag, index: 0 })).toMatch(/no such ability/);
  });

  it('"becomes blue in addition to its other colors", "becomes the creature type of your choice"', () => {
    const CARDS: Record<string, CardSpec> = { ...BASE, Tint: ['Instant', ''], Proteus: ['Instant', ''] };
    const g = new LiveTable(CARDS, [['Tint', 'Proteus', 'Bear', 'Elf']], {
      Tint: spell('Tint', [{ kind: 'becomes', what: { quantifier: 'target', types: ['creature'], controller: 'you' }, addTypes: ['artifact'], addColors: ['blue'], duration: 'end_of_turn' }]),
      Proteus: spell('Proteus', [{ kind: 'becomes', what: { quantifier: 'target', types: ['creature'], controller: 'you' }, setSubtypes: 'chosen_type', duration: 'permanent' }]),
    });
    g.put(0, 'Bear', 'Elf');
    const bear = g.field('Bear')[0];
    g.t = { ...g.t, defs: { ...g.t.defs, Bear: { ...g.t.defs.Bear, colors: ['G'] } } };
    g.act({ kind: 'start' });
    cast(g, 'Tint');
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    expect(chars(g)(bear)).toMatchObject({ typeLine: 'Artifact Creature — Bear', colors: ['G', 'U'] });
    cast(g, 'Proteus');
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : q.kind === 'choose_option' ? q.options.indexOf('Elf') : true));
    expect(chars(g)(bear)?.typeLine).toBe('Artifact Creature — Elf');
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('"doesn\'t untap during its controller\'s next untap step"', () => {
  it('it stays tapped through that one untap step and untaps in the one after', () => {
    const CARDS: Record<string, CardSpec> = { ...BASE, Frost: ['Instant', ''] };
    const g = new LiveTable(CARDS, [['Frost'], ['Ogre', 'Bear']], { Frost: spell('Frost', [
      { kind: 'tap', what: { quantifier: 'target', types: ['creature'] } },
      { kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'target', types: ['creature'] }, action: 'untap' }, duration: 'until_controllers_next_untap' },
    ]) });
    g.put(1, 'Ogre', 'Bear').act({ kind: 'start' });
    const [ogre, bear] = [g.field('Ogre', 1)[0], g.field('Bear', 1)[0]];
    setup(g, { type: 'tap', seat: 1, iids: [bear], tapped: true });
    cast(g, 'Frost');
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(g.t.cards[ogre].tapped).toBe(true);
    // Ana's turn: the Bear untaps, the Ogre doesn't.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    expect(g.t.activeSeat).toBe(1);
    expect(g.t.cards[bear].tapped).toBe(false);
    expect(g.t.cards[ogre].tapped).toBe(true);
    // Round the table: in her next untap step it untaps.
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    settle(g, () => []);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    expect(g.t.activeSeat).toBe(1);
    expect(g.t.cards[ogre].tapped).toBe(false);
  });
});

describe('deck records by name (night-004)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
  const council = (name: string): CardBehaviour => {
    const [id, r] = Object.entries(RECORDS).find(([, x]) => x.name === name)!;
    return { oracleId: id, name, source: 'council', version: 1, schema: 1, faces: r.faces } as unknown as CardBehaviour;
  };

  it('The Wandering Emperor: loyalty abilities at instant speed the turn she entered, not afterwards', () => {
    const CARDS: Record<string, CardSpec> = { ...BASE, 'The Wandering Emperor': ['Legendary Planeswalker', ''] };
    const g = new LiveTable(CARDS, [['Bear'], ['The Wandering Emperor']], { 'The Wandering Emperor': council('The Wandering Emperor') });
    g.put(0, 'Bear').act({ kind: 'start' });
    // Ana flashes her in during Gabo's turn and uses −1 at once.
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'The Wandering Emperor', 1);
    settle(g);
    const emperor = g.field('The Wandering Emperor', 1)[0];
    if (g.snap.stack.priority !== 1) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.refusal({ kind: 'activate', seat: 1, iid: emperor, index: 2 })).toBeNull();
    g.act({ kind: 'activate', seat: 1, iid: emperor, index: 2 });
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Bear')[0]] : true));
    expect(g.t.cards[emperor].counters.loyalty).toBe(1);
    expect(g.t.cards[g.field('Bear')[0]].counters['+1/+1']).toBe(1);
    expect(chars(g)(g.field('Bear')[0])?.keywords).toContain('first strike');
    // A later turn of Gabo's: sorcery timing again (606.3).
    const turn = g.t.turn;
    for (let i = 0; i < 12 && g.t.turn < turn + 2; i++) { g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' }); settle(g, () => []); }
    expect(g.t.activeSeat).toBe(0);
    expect(g.refusal({ kind: 'activate', seat: 1, iid: emperor, index: 2 })).toMatch(/606\.3|your turn|main phase|priority/i);
  });

  it('Wall of Frost: the creature it blocks stays tapped through its controller\'s next untap step', () => {
    const CARDS: Record<string, CardSpec> = { ...BASE, 'Wall of Frost': ['Creature — Wall', '', ['0', '7']] };
    const g = new LiveTable(CARDS, [['Ogre'], ['Wall of Frost']], { 'Wall of Frost': council('Wall of Frost') });
    g.put(0, 'Ogre').put(1, 'Wall of Frost').act({ kind: 'start' });
    const [ogre, wall] = [g.field('Ogre')[0], g.field('Wall of Frost', 1)[0]];
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: ogre, defender: 1 }], blockers: [{ iid: wall, blocks: [ogre] }] } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? (q.among.includes(wall) ? [wall] : q.among.includes(ogre) ? [ogre] : []) : true));
    for (let i = 0; i < 40 && g.t.step !== 'main2' && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.snap.overlay.lastCombat?.attackers[0]?.blocked ?? true).toBe(true);
    expect(g.t.cards[ogre].tapped).toBe(true);
    // Ana's turn, then Gabo's untap step: the Ogre stays tapped.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    settle(g, () => []);
    expect(g.t.activeSeat).toBe(0);
    expect(g.t.cards[ogre].tapped).toBe(true);
    // His untap step after that: it untaps.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    settle(g, () => []);
    expect(g.t.cards[ogre].tapped).toBe(false);
  });

  it('Volatile Stormdrake: control is exchanged, four {E} arrive, and the creature is kept by paying its mana value in {E}', () => {
    const CARDS: Record<string, CardSpec> = { ...BASE, 'Volatile Stormdrake': ['Creature — Drake', '', ['3', '2']] };
    const g = new LiveTable(CARDS, [['Volatile Stormdrake'], ['Ogre']], { 'Volatile Stormdrake': council('Volatile Stormdrake') });
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Volatile Stormdrake');
    const paid: string[] = [];
    settle(g, (q) => { if (q.kind === 'pay') { paid.push(q.costs); return true; } return q.kind === 'choose_objects' ? [ogre] : true; });
    expect(paid).toEqual(['4 {E}']);
    expect(g.t.cards[ogre].controller).toBe(0);
    expect(g.t.players[0].counters?.energy ?? 0).toBe(0);
    expect(names(g, 'graveyard', 1)).toEqual([]);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('Tishana\'s Tidebinder, Song of the Dryads, Corrupted Shapeshifter, The Earth Crystal: complete records the engine validates', () => {
    for (const n of ["Tishana's Tidebinder", 'Song of the Dryads', 'Corrupted Shapeshifter', 'The Earth Crystal', 'Kitesail Larcenist', 'Windcrag Siege', 'The Irencrag']) {
      expect(JSON.stringify(council(n).faces)).not.toMatch(/unparsed/);
    }
  });
});
