/**
 * Rules council, block B08 (611 continuous effects, 613 layers): each finding the review agreed with,
 * pinned on the phone path with made-up cards (records given directly, or read from made-up text).
 */
import type { Ability, CardBehaviour, StaticEffect } from '@/rules/behaviour/types';
import { maxHandSize } from '@/rules/engine/turn';
import { cast, chars, type CardSpec, kw, life, names, notes, printed, rec, settle, setup, spell, table, type LiveTable, type Q } from './liveZonesKit';

const stat = (effect: unknown, more: object = {}): Ability => ({ kind: 'static', effect: effect as StaticEffect, ...more }) as Ability;
const line = (g: LiveTable, name: string, seat = 0) => { const c = chars(g, g.field(name, seat)[0] ?? g.field(name, 1 - seat)[0]); return c ? `${c.typeLine} ${c.power ?? '-'}/${c.toughness ?? '-'}` : 'gone'; };
const keywords = (g: LiveTable, name: string) => chars(g, g.field(name)[0])?.keywords ?? [];
const land = (g: LiveTable, name: string, seat = 0) => { g.act({ kind: 'play_land', seat, iid: g.hand(name, seat) }); return settle(g); };
/** Cast and resolve, answering target questions with the named permanents. */
const play = (g: LiveTable, name: string, seat = 0, ...targets: string[]) => { cast(g, name, seat, targets); return settle(g, first); };
const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : q.kind === 'choose_option' ? 0 : true);
/** Activate the equip ability of an Equipment on a creature. */
function equip(g: LiveTable, name: string, to: string) {
  const iid = g.field(name)[0];
  const index = g.behaviourOf(g.t.cards[iid].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.effects[0]?.kind === 'attach');
  g.act({ kind: 'activate', seat: 0, iid, index, pay: { self: true } });
  if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [to] as never });
  return settle(g, first);
}

const CARDS: Record<string, CardSpec> = {
  Tower: ['Land', '{T}: Add {C}.'],
  // "Each land is a Forest in addition to its other land types."
  Cradle: ['Legendary Land', ''],
  // "Each land is a Swamp in addition to its other land types."
  Bog: ['Legendary Land', ''],
  // "Nonbasic lands are Mountains."
  Moon: ['Enchantment', '', undefined, 3],
  // "All Forests are 1/1 green Saproling creatures in addition to their other types."
  Limb: ['Enchantment', '', undefined, 4],
  // "Enchanted permanent is a Forest land and loses all abilities."
  Song: ['Enchantment — Aura', '', undefined, 3],
  // "Nontoken creatures you control are Forest lands in addition"; power and toughness = lands you control.
  Soul: ['Legendary Creature — Elemental', '', ['*', '*'], 5],
  // "+1/+1 for each Forest you control."
  Bloom: ['Creature — Plant', '', ['0', '0'], 2],
  Lord: ['Creature — Elf', '', ['2', '2'], 3],
  Mimic: ['Creature — Shapeshifter', '', ['1', '1'], 1],
  Hush: ['Instant', '', undefined, 2],
  Sting: ['Instant', '', undefined, 2],
  Boots: ['Artifact — Equipment', '', undefined, 2],
  Big: ['Artifact — Equipment', '', undefined, 2],
  Small: ['Artifact — Equipment', '', undefined, 2],
  March: ['Enchantment', '', undefined, 4],
  Honor: ['Enchantment', '', undefined, 2],
  Bleach: ['Instant', '', undefined, 1],
  Thief: ['Creature — Human Rogue', '', ['2', '2'], 4],
  Grab: ['Sorcery', '', undefined, 4],
  Falter: ['Sorcery', '', undefined, 2],
  Rite: ['Instant', 'You gain 1 life.', undefined, 1],
  Flasher: ['Creature — Elf', 'Flash', ['1', '1'], 1],
  Vault: ['Artifact', '', undefined, 2],
  Null: ['Enchantment', '', undefined, 3],
  Crown: ['Enchantment — Aura', '', undefined, 2],
  Alias: ['Enchantment — Aura', '', undefined, 1],
};
const enchant = (what: string) => kw('enchant', what);
const R: Record<string, CardBehaviour> = {
  Cradle: rec('Cradle', [stat({ kind: 'add_types', what: { quantifier: 'each', types: ['land'] }, subtypes: ['Forest'], layer: '4' })]),
  Bog: rec('Bog', [stat({ kind: 'add_types', what: { quantifier: 'each', types: ['land'] }, subtypes: ['Swamp'], layer: '4' })]),
  Moon: rec('Moon', [stat({ kind: 'animate', what: { quantifier: 'each', types: ['land'], notSupertypes: ['basic'] }, setSubtypes: ['Mountain'], layer: '4' })]),
  Limb: rec('Limb', [stat({ kind: 'animate', what: { quantifier: 'each', subtypes: ['Forest'] }, addTypes: ['creature'], addSubtypes: ['Saproling'], colors: ['green'], power: 1, toughness: 1, layer: '4' })]),
  Song: rec('Song', [enchant('permanent'), stat({ kind: 'animate', what: { quantifier: 'enchanted' }, setTypes: ['land'], setSubtypes: ['Forest'], colors: [], loseAbilities: true, layer: '4' })]),
  Soul: rec('Soul', [
    stat({ kind: 'set_pt', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', controller: 'you', types: ['land'] } }, toughness: { countOf: { quantifier: 'each', controller: 'you', types: ['land'] } }, layer: '7a' }),
    stat({ kind: 'add_types', what: { quantifier: 'each', controller: 'you', types: ['creature'], is: ['nontoken'] }, types: ['land'], subtypes: ['Forest'], layer: '4' }),
  ]),
  Bloom: rec('Bloom', [stat({ kind: 'pump_all', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', controller: 'you', subtypes: ['Forest'] } }, toughness: { countOf: { quantifier: 'each', controller: 'you', subtypes: ['Forest'] } }, layer: '7c' })]),
  Lord: rec('Lord', [
    stat({ kind: 'pump_all', what: { quantifier: 'another_each', subtypes: ['Elf'], controller: 'you' }, power: 1, toughness: 1, layer: '7c' }),
    { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}'] }], isManaAbility: true } as Ability,
  ]),
  Mimic: rec('Mimic', [kw('changeling')]),
  Hush: spell('Hush', [{ kind: 'becomes', what: { quantifier: 'target', types: ['creature'] }, loseAbilities: true, duration: 'end_of_turn' } as never]),
  Sting: spell('Sting', [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'] }, keywords: [], removeAll: true, duration: 'end_of_turn' } as never]),
  Boots: rec('Boots', [stat({ kind: 'grant_all', what: { quantifier: 'equipped', types: ['creature'] }, keywords: ['haste'], layer: '6' }), kw('equip', '{1}')]),
  Big: rec('Big', [stat({ kind: 'set_pt', what: { quantifier: 'equipped', types: ['creature'] }, power: 5, toughness: 5, layer: '7b' }), kw('equip', '{1}')]),
  Small: rec('Small', [stat({ kind: 'set_pt', what: { quantifier: 'equipped', types: ['creature'] }, power: 1, toughness: 1, layer: '7b' }), kw('equip', '{1}')]),
  March: rec('March', [stat({ kind: 'animate', what: { quantifier: 'each', types: ['artifact'], notTypes: ['creature'] }, addTypes: ['creature'], power: 2, toughness: 2, layer: '4' })]),
  Honor: rec('Honor', [stat({ kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you', colors: ['white'] }, power: 1, toughness: 1, layer: '7c' })]),
  Bleach: spell('Bleach', [{ kind: 'becomes', what: { quantifier: 'target', types: ['creature'] }, colors: ['white'], duration: 'end_of_turn' } as never]),
  Thief: rec('Thief', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_control', what: { quantifier: 'target', types: ['artifact'] }, duration: 'while_you_control_source' }] } as Ability]),
  Grab: spell('Grab', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'permanent' } as never]),
  Falter: spell('Falter', [{ kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'block' }, duration: 'end_of_turn' } as never]),
  Vault: rec('Vault', [stat({ kind: 'no_max_hand_size', who: 'you' })]),
  Null: rec('Null', [stat({ kind: 'hand_size', who: 'you', set: 2 })]),
  Crown: rec('Crown', [enchant('creature'), stat({ kind: 'grant_all', what: { quantifier: 'enchanted', types: ['creature'] }, keywords: [], abilities: [stat({ kind: 'pump_all', what: { quantifier: 'another_each', types: ['creature'], controller: 'you' }, power: 1, toughness: 1, layer: '7c' })], layer: '6' })]),
  Alias: rec('Alias', [enchant('creature'), stat({ kind: 'animate', what: { quantifier: 'enchanted', types: ['creature'] }, setTypes: ['creature'], setSubtypes: ['Citizen'], colors: ['green', 'white'], power: 1, toughness: 1, loseAbilities: true, name: 'Plain Person', layer: '4' })]),
};
const start = (hand: string[], onField: string[] = [], other: string[] = [], otherField: string[] = []) => {
  const g = table(CARDS, [[...hand, ...onField], [...other, ...otherField]], R);
  if (onField.length) g.put(0, ...onField);
  if (otherField.length) g.put(1, ...otherField);
  g.act({ kind: 'start' });
  return g;
};

describe('B08-08: a number counted inside the layers sees the types worked out so far (613.4a)', () => {
  it('a creature as big as your lands counts the creatures an effect made lands', () => {
    const g = start([], ['Forest', 'Forest', 'Soul', 'Bear']);
    // Two Forests, and Soul and the Bear are Forest lands too.
    expect(line(g, 'Soul')).toBe('Legendary Land Creature — Elemental Forest 4/4');
  });
  it('"+1/+1 for each Forest you control" counts the lands an effect made Forests', () => {
    const g = start([], ['Forest', 'Tower', 'Tower', 'Cradle', 'Bloom']);
    expect(line(g, 'Bloom')).toBe('Creature — Plant 4/4');
  });
});

describe('B08-04: "loses all abilities" from a resolved effect takes every ability (613.1f)', () => {
  it('the lord stops pumping and its mana ability is gone until the effect ends', () => {
    const g = start(['Sting'], ['Lord', 'Elf']);
    expect(line(g, 'Elf')).toBe('Creature — Elf Druid 2/2');
    play(g, 'Sting', 0, g.field('Lord')[0]);
    expect(line(g, 'Elf')).toBe('Creature — Elf Druid 1/1');
    expect(chars(g, g.field('Lord')[0])?.noAbilities).toBe(true);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Lord')[0], index: 1, pay: { self: true } })).toMatch(/no such ability/i);
  });
});

describe('B08-02: an ability removed in layer 4 never applies (305.7, 613.8a)', () => {
  it('an Aura that makes the land a plain Forest stops that land making other lands Forests', () => {
    const g = start(['Song'], ['Tower', 'Cradle']);
    expect(line(g, 'Tower')).toBe('Land — Forest -/-');
    play(g, 'Song', 0, g.field('Cradle')[0]);
    expect(line(g, 'Cradle')).toBe('Legendary Land — Forest -/-');
    expect(line(g, 'Tower')).toBe('Land -/-');
  });
  it('the same Aura on the creature that makes creatures lands: they are not lands any more', () => {
    const g = start(['Song'], ['Soul', 'Bear', 'Forest']);
    expect(line(g, 'Bear')).toBe('Land Creature — Bear Forest 2/2');
    play(g, 'Song', 0, g.field('Soul')[0]);
    expect(line(g, 'Soul')).toBe('Legendary Land — Forest -/-');
    expect(line(g, 'Bear')).toBe('Creature — Bear 2/2');
  });
  it.each([['the land first', true], ['the enchantment first', false]])('"nonbasic lands are Mountains" against "each land is a Swamp", %s: no Swamps either way', (_n, landFirst) => {
    const g = start(['Moon', 'Bog'], ['Forest', 'Tower']);
    if (landFirst) { land(g, 'Bog'); play(g, 'Moon'); } else { play(g, 'Moon'); land(g, 'Bog'); }
    expect(line(g, 'Bog')).toBe('Legendary Land — Mountain -/-');
    expect(line(g, 'Tower')).toBe('Land — Mountain -/-');
    expect(line(g, 'Forest')).toBe('Basic Land — Forest -/-');
    expect(chars(g, g.field('Bog')[0])?.noAbilities).toBe(true);
  });
});

describe('B08-01: dependency inside layer 4 (613.8)', () => {
  it.each([['the older one names Forests', true], ['the older one makes Forests', false]])('"all Forests are 1/1 creatures" waits for "each land is a Forest", %s', (_n, limbFirst) => {
    const g = start(['Limb', 'Cradle'], ['Forest', 'Tower', 'Bear']);
    if (limbFirst) { play(g, 'Limb'); land(g, 'Cradle'); } else { land(g, 'Cradle'); play(g, 'Limb'); }
    expect(line(g, 'Tower')).toBe('Land Creature — Forest Saproling 1/1');
    expect(line(g, 'Cradle')).toBe('Legendary Land Creature — Forest Saproling 1/1');
    expect(line(g, 'Forest')).toBe('Basic Land Creature — Forest Saproling 1/1');
    expect(chars(g, g.field('Tower')[0])?.colors).toEqual(['G']);
    expect(line(g, 'Bear')).toBe('Creature — Bear 2/2');
  });
  it('a dependency loop falls back to timestamps (613.8b), and each effect keeps the set it began with (613.6)', () => {
    // Limb (older) makes Forests creatures, which Soul would then make Forest lands; Soul makes creatures
    // Forests, which Limb would then cover: a loop. Limb first: only the real Forest; then Soul's creatures.
    const g = start(['Limb', 'Soul'], ['Forest', 'Bear']);
    play(g, 'Limb');
    play(g, 'Soul');
    expect(line(g, 'Forest')).toBe('Basic Land Creature — Forest Saproling 1/1');
    expect(line(g, 'Bear')).toBe('Land Creature — Bear Forest 2/2');
    expect(line(g, 'Soul')).toBe('Legendary Land Creature — Elemental Forest 3/3');
  });
});

describe('B08-03: a static that works in several layers keeps the objects it began with (613.6)', () => {
  it('"each noncreature artifact is a 2/2 artifact creature" gives the 2/2 to what it made a creature', () => {
    const g = start([], ['Relic', 'March']);
    expect(line(g, 'Relic')).toBe('Artifact Creature 2/2');
  });
});

describe('B08-09: a "*" whose defining ability is lost is 0 (107.2, 613.4a)', () => {
  it('the creature is 0/0 and is put into the graveyard', () => {
    const g = start(['Hush'], ['Forest', 'Soul']);
    expect(line(g, 'Soul')).toBe('Legendary Land Creature — Elemental Forest 2/2');
    play(g, 'Hush', 0, g.field('Soul')[0]);
    expect(names(g, 'graveyard')).toContain('Soul');
  });
});

describe('B08-07: changeling\'s types apply in layer 4, before the ability goes in layer 6 (613.3)', () => {
  it('a changeling that lost its abilities is still an Elf for the lord', () => {
    const g = start(['Hush'], ['Lord', 'Mimic']);
    expect(line(g, 'Mimic')).toBe('Creature — Shapeshifter 2/2');
    play(g, 'Hush', 0, g.field('Mimic')[0]);
    expect(keywords(g, 'Mimic')).toEqual([]);
    expect(line(g, 'Mimic')).toBe('Creature — Shapeshifter 2/2');
  });
});

describe('B08-05: an Equipment gets a new timestamp when it becomes attached (613.7e)', () => {
  it('attached after the creature lost its abilities, it still gives its keyword; attached before, it does not', () => {
    const g = start(['Hush', 'Hush'], ['Boots', 'Bear', 'Ogre']);
    equip(g, 'Boots', g.field('Ogre')[0]);
    play(g, 'Hush', 0, g.field('Ogre')[0]);
    expect(keywords(g, 'Ogre')).toEqual([]);
    play(g, 'Hush', 0, g.field('Bear')[0]);
    equip(g, 'Boots', g.field('Bear')[0]);
    expect(keywords(g, 'Bear')).toEqual(['haste']);
  });
  it('of two Equipment that set base power and toughness, the one attached last wins', () => {
    const g = start([], ['Big', 'Small', 'Bear', 'Elf']);
    equip(g, 'Big', g.field('Bear')[0]);
    equip(g, 'Small', g.field('Bear')[0]);
    expect(line(g, 'Bear')).toBe('Creature — Bear 1/1');
    equip(g, 'Big', g.field('Elf')[0]);
    equip(g, 'Big', g.field('Bear')[0]);
    expect(line(g, 'Bear')).toBe('Creature — Bear 5/5');
  });
});

describe('B08-06: a keyword counter has the timestamp of when it was put on (613.7c)', () => {
  const counter = (g: LiveTable, name: string) => g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: g.field(name)[0], kind: 'flying', delta: 1 }] });
  it('put on after "loses all abilities", it gives its keyword; put on before, it does not', () => {
    const g = start(['Hush', 'Hush'], ['Bear', 'Ogre']);
    counter(g, 'Ogre');
    expect(keywords(g, 'Ogre')).toEqual(['flying']);
    play(g, 'Hush', 0, g.field('Ogre')[0]);
    expect(keywords(g, 'Ogre')).toEqual([]);
    play(g, 'Hush', 0, g.field('Bear')[0]);
    counter(g, 'Bear');
    expect(keywords(g, 'Bear')).toEqual(['flying']);
  });
});

describe('B08-10: a colour set in layer 5 is seen by the later layers (613.5)', () => {
  it('"white creatures you control get +1/+1" covers a creature an effect turned white', () => {
    const g = start(['Bleach'], ['Honor', 'Bear']);
    expect(line(g, 'Bear')).toBe('Creature — Bear 2/2');
    play(g, 'Bleach', 0, g.field('Bear')[0]);
    expect(line(g, 'Bear')).toBe('Creature — Bear 3/3');
  });
});

describe('B08-12: "for as long as you control this" ends when the source changes controller (611.2b)', () => {
  it('the stolen artifact goes back when an opponent takes the thief', () => {
    const g = start(['Thief', 'Rite'], [], ['Grab'], ['Relic']);
    const relic = g.field('Relic', 1)[0];
    cast(g, 'Thief');
    settle(g, (q) => (q.kind === 'choose_objects' ? [relic] : true));
    expect(g.t.cards[relic].controller).toBe(0);
    // The other player takes the thief on their own turn.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, first);
    play(g, 'Grab', 1, g.field('Thief')[0]);
    expect(g.t.cards[g.field('Thief', 1)[0]].controller).toBe(1);
    expect(g.t.cards[relic].controller).toBe(1);
  });
});

describe('B08-11: an untargeted "creatures can\'t block this turn" also binds creatures that arrive later (611.2c)', () => {
  it('a creature flashed in after the spell resolved is not offered as a blocker', () => {
    const g = start(['Falter', 'Rite'], ['Bear'], ['Flasher'], ['Ogre']);
    play(g, 'Falter');
    expect(notes(g)).toMatch(/can't block until end of turn, those that arrive later too/);
    cast(g, 'Rite');
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Flasher', 1);
    settle(g, first);
    expect(g.field('Flasher', 1)).toHaveLength(1);
    const asked: string[] = [];
    g.act({ kind: 'advance', seat: 0, until: 'end', attackers: [{ iid: g.field('Bear')[0], defender: 1 }] });
    settle(g, (q) => { asked.push(q.text); return q.kind === 'choose_objects' ? q.among : true; });
    expect(asked.filter((t) => /block/i.test(t))).toEqual([]);
    expect(life(g)[1]).toBe(38);
  });
});

describe('B08-13: maximum hand size effects apply in timestamp order (613.11)', () => {
  const max = (g: LiveTable) => maxHandSize({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0).max;
  it('a later "is two" overrides an earlier "no maximum"; the other way round there is none', () => {
    const g = start(['Vault', 'Null']);
    play(g, 'Vault');
    expect(max(g)).toBeNull();
    play(g, 'Null');
    expect(max(g)).toBe(2);
    const h = start(['Vault', 'Null']);
    play(h, 'Null');
    play(h, 'Vault');
    expect(max(h)).toBeNull();
  });
});

describe('B08-14: a static ability another permanent gives works (613.1f, 613.7a)', () => {
  it('an Aura that gives its creature an anthem pumps the other creatures', () => {
    const g = start(['Crown'], ['Bear', 'Elf']);
    play(g, 'Crown', 0, g.field('Bear')[0]);
    expect(line(g, 'Elf')).toBe('Creature — Elf Druid 2/2');
    expect(line(g, 'Bear')).toBe('Creature — Bear 2/2');
  });
});

describe('B08-16: an Aura that makes its creature someone else (layers 4 to 7b from one static, 612.8)', () => {
  it('sets types, colours, name and base size, and takes the abilities', () => {
    const g = table(CARDS, [['Alias', 'Lord', 'Elf'], []], R);
    printed(g, 'Lord', { colors: ['B'] });
    g.put(0, 'Lord', 'Elf');
    g.act({ kind: 'start' });
    play(g, 'Alias', 0, g.field('Lord')[0]);
    const c = chars(g, g.field('Lord')[0])!;
    expect([c.name, c.typeLine, c.power, c.toughness, c.colors, c.noAbilities]).toEqual(['Plain Person', 'Creature — Citizen', 1, 1, ['G', 'W'], true]);
    // Not an Elf any more, and its own anthem is gone.
    expect(line(g, 'Elf')).toBe('Creature — Elf Druid 1/1');
  });
});

void setup;
