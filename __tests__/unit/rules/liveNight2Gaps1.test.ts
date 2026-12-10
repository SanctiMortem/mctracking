/**
 * Night 2, silent gaps found by reading the engine: the record was right and nothing was said, but the
 * table played it wrong. Made-up cards only, through the phone path.
 *
 *  1. 400.7: "shuffle this card into your library from your graveyard" finds it only in the graveyard.
 *  2. 614.1: "double all damage equipped creature would deal" doubles that creature's damage only.
 *  3. 601.2f / 602.2b: a cost change on activated abilities changes what activating them costs.
 *  4. 702.6a/c: equip with a cost that isn't only mana, and "equip [quality]".
 *  5. 113.7: "target ability from an enchantment source" looks at the ability's source.
 *  6. 607.2a / 108.3: "the exiled card's owner" is the owner of the card this permanent exiled.
 *  7. 118.9: "the next creature spell you cast this turn can be cast without paying its mana cost" is one spell.
 *  8. 601.2h / 118.3: "sacrifice two artifacts with different names" refuses two with the same name.
 *  9. 107.3e / 702.29c: "when you cycle this card, … X …" uses the X paid for cycling.
 */
import { type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { validateFaces } from '@/rules/behaviour/validate';
import { LiveTable, type CardSpec } from './liveTable';

const pool = (g: LiveTable, seat = 0) => g.snap.pool?.[String(seat)] ?? {};
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
const names = (g: LiveTable, seat: number, zone: 'hand' | 'graveyard' | 'library' | 'exile' | 'battlefield') => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
/** Pass priority round the table until the stack is empty (answers nothing). */
const settle = (g: LiveTable) => { for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const by = (g: LiveTable, seat: number, events: unknown[]) => g.act({ kind: 'manual', seat, events } as never);
const indexOf = (g: LiveTable, name: string, test: (a: Ability) => boolean) => g.behaviourOf(name)!.faces[0].abilities.findIndex(test);

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
};

describe('1. shuffle this card into your library from your graveyard (400.7)', () => {
  const CARDS = { ...BASE, Roller: ['Creature — Turtle', '', ['3', '3'], 3, '{2}{G}'] as CardSpec };
  const records = {
    Roller: rec('Roller', 'Creature — Turtle', [{ kind: 'activated', zone: 'hand', isManaAbility: false,
      costs: [{ kind: 'mana', mana: '{1}' }, { kind: 'discard', amount: 1, what: { quantifier: 'this' } }],
      effects: [{ kind: 'shuffle', who: 'you', what: { quantifier: 'this', zone: 'graveyard' } }, { kind: 'draw', who: 'you', amount: 1 }] }], ['3', '3']),
  };
  const activated = () => {
    const g = new LiveTable(CARDS, [['Roller'], ['Bear']], records).act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Roller'), index: 0, pay: { self: true } });
    expect(names(g, 0, 'graveyard')).toEqual(['Roller']);
    return g;
  };

  it('from the graveyard it goes into the library', () => {
    const g = activated();
    settle(g);
    expect(names(g, 0, 'graveyard')).toEqual([]);
    expect([...names(g, 0, 'library'), ...names(g, 0, 'hand')]).toContain('Roller'); // (shuffled in; the draw may find it)
  });

  it('exiled from the graveyard in response, it stays in exile', () => {
    const g = activated();
    by(g, 0, [{ type: 'move', seat: 0, iids: [g.find(0, 'Roller', 'graveyard')], to: 'exile' }]);
    const hand = g.t.players[0].zones.hand.length;
    settle(g);
    expect(names(g, 0, 'exile')).toEqual(['Roller']);
    expect(names(g, 0, 'library')).not.toContain('Roller');
    expect(g.t.players[0].zones.hand).toHaveLength(hand + 1); // the rest still happens
  });
});

describe('2. double the damage the equipped creature would deal (614.1)', () => {
  const CARDS = {
    ...BASE,
    Maul: ['Artifact — Equipment', '', undefined, 2, '{2}'] as CardSpec,
    Archer: ['Creature — Elf', '{T}: This creature deals 1 damage to any target.', ['1', '1'], 1, '{G}'] as CardSpec,
    Zap: ['Sorcery', '', undefined, 1, '{R}'] as CardSpec,
  };
  const records = {
    Maul: rec('Maul', 'Artifact — Equipment', [
      { kind: 'replacement', effect: { kind: 'multiply', what: 'damage', factor: 2, who: 'any', source: { quantifier: 'equipped' } } },
      { kind: 'keyword', name: 'equip', param: '{1}', rule: '702.6' },
    ]),
    Zap: rec('Zap', 'Sorcery', [{ kind: 'spell', effects: [{ kind: 'damage', to: 'any_target', amount: 3 }] }]),
  };
  const setup = () => new LiveTable(CARDS, [['Maul', 'Archer', 'Zap'], ['Bear']], records).put(0, 'Maul', 'Archer').act({ kind: 'start' });

  it("another source's damage is not doubled", () => {
    const g = setup();
    const life = g.t.players[1].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    settle(g);
    expect(g.t.players[1].life).toBe(life - 3);
  });

  it("the equipped creature's damage is doubled; another source's still isn't", () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Maul')[0], index: indexOf(g, 'Maul', (a) => a.kind === 'activated'), targets: { t0: [{ iid: g.field('Archer')[0] }] }, pay: { self: true } });
    settle(g);
    expect(g.t.cards[g.field('Maul')[0]].attachedTo).toBe(g.field('Archer')[0]);
    const life = g.t.players[1].life;
    g.act({ kind: 'activate', seat: 0, iid: g.field('Archer')[0], index: 0, targets: { t0: [{ seat: 1 }] } });
    settle(g);
    expect(g.t.players[1].life).toBe(life - 2);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    settle(g);
    expect(g.t.players[1].life).toBe(life - 5);
  });
});

describe('3. activated abilities of artifact tokens you control cost {1} less (601.2f, 602.2b)', () => {
  const CARDS = {
    ...BASE,
    Brewer: ['Creature — Ooze', '', ['2', '3'], 3, '{1}{G}{G}'] as CardSpec,
    Vat: ['Artifact', '', undefined, 2, '{2}'] as CardSpec,
    Lamp: ['Artifact', '{1}: You gain 1 life.', undefined, 1, '{1}'] as CardSpec,
    Imp: ['Creature — Imp', '', ['1', '1'], 1, '{B}'] as CardSpec,
  };
  const records = {
    Brewer: rec('Brewer', 'Creature — Ooze', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'ability', abilityKind: 'activated', types: ['artifact'], is: ['token'], controller: 'you' }, delta: '-{1}' } }], ['2', '3']),
    Vat: rec('Vat', 'Artifact', [{ kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: false, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Mutagen', types: ['artifact', 'Mutagen'] } }] }]),
  };
  /** A Mutagen token (its ability costs {1}, {T}, sacrifice) and one {G} floating. */
  const setup = (...field: string[]) => {
    const g = new LiveTable(CARDS, [['Brewer', 'Vat', 'Lamp', 'Bear', 'Forest'], ['Imp']], records).put(0, 'Vat', 'Lamp', 'Bear', 'Forest', ...field).act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Vat')[0], index: 0 });
    settle(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    expect(pool(g)).toEqual({ G: 1 });
    return g;
  };
  const token = (g: LiveTable) => g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
  const useToken = (g: LiveTable) => {
    const t = token(g);
    const index = g.behaviourOf(g.t.cards[t].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: t, index, targets: { t0: [{ iid: g.field('Bear')[0] }] } });
  };

  it('without it, the token ability takes the {1}', () => {
    const g = setup();
    useToken(g);
    expect(pool(g)).toEqual({});
  });

  it('with it, the token ability costs nothing in mana and the floating mana stays', () => {
    const g = setup('Brewer');
    useToken(g);
    expect(pool(g)).toEqual({ G: 1 });
    expect(notes(g)).toMatch(/− 1 \(Brewer\)/);
    settle(g);
    expect(g.t.cards[g.field('Bear')[0]].counters?.['+1/+1']).toBe(1);
  });

  it("an artifact that isn't a token still pays in full", () => {
    const g = setup('Brewer');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Lamp')[0], index: 0 });
    expect(pool(g)).toEqual({});
  });

  it('a cost change about abilities of creatures does not make creature spells cheaper', () => {
    const trainer = rec('Trainer', 'Creature — Human', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'ability', abilityKind: 'activated', types: ['creature'], controller: 'you' }, delta: '-{1}' } }], ['1', '1']);
    const cards = { ...BASE, Trainer: ['Creature — Human', '', ['1', '1'], 1, '{W}'] as CardSpec, Pump: ['Creature — Bear', '{1}: This creature gets +1/+1 until end of turn.', ['1', '1'], 1, '{G}'] as CardSpec };
    const g = new LiveTable(cards, [['Trainer', 'Pump', 'Bear', 'Forest', 'Forest'], ['Cub']], { Trainer: trainer }).put(0, 'Trainer', 'Pump', 'Forest', 'Forest').act({ kind: 'start' });
    for (const f of g.field('Forest')) g.act({ kind: 'activate', seat: 0, iid: f, index: 0 });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Pump')[0], index: 0 });
    expect(pool(g)).toEqual({ G: 2 }); // the ability is free
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear') });
    expect(pool(g)).toEqual({}); // the spell still costs {1}{G}
  });
});

describe('4. equip with another cost, equip [quality] (702.6a, 702.6c)', () => {
  const CARDS = {
    ...BASE,
    Band: ['Artifact — Equipment', '', undefined, 3, '{3}'] as CardSpec,
    Mace: ['Legendary Artifact — Equipment', '', undefined, 4, '{3}{R}'] as CardSpec,
    Flail: ['Artifact — Equipment', '', undefined, 1, '{1}'] as CardSpec,
    Hero: ['Legendary Creature — Human Knight', '', ['3', '3'], 3, '{2}{R}'] as CardSpec,
    Rogue: ['Legendary Creature — Human Villain', '', ['3', '3'], 3, '{2}{R}'] as CardSpec,
    Sage: ['Legendary Creature — Human Wizard', '', ['1', '3'], 3, '{2}{U}'] as CardSpec,
  };
  const records = {
    Band: rec('Band', 'Artifact — Equipment', [{ kind: 'keyword', name: 'equip', rule: '702.6', cost: [{ kind: 'mana', mana: '{2}' }, { kind: 'pay_life', amount: 2 }] }]),
    Mace: rec('Mace', 'Legendary Artifact — Equipment', [{ kind: 'keyword', name: 'equip', param: 'worthy {1}', rule: '702.6' }]),
    Flail: rec('Flail', 'Artifact — Equipment', [{ kind: 'keyword', name: 'equip', param: 'gleaming {1}', rule: '702.6' }]),
  };
  const setup = () => {
    const g = new LiveTable(CARDS, [['Band', 'Mace', 'Flail', 'Hero', 'Rogue', 'Sage', 'Bear', 'Forest', 'Forest'], ['Cub']], records);
    const paint = (name: string, colors: string[]) => { g.t = { ...g.t, defs: { ...g.t.defs, [name]: { ...g.t.defs[name], colors } } }; };
    paint('Hero', ['R']); paint('Rogue', ['R']); paint('Sage', ['U']); paint('Bear', ['G']);
    g.start = g.t;
    return g.put(0, 'Band', 'Mace', 'Flail', 'Hero', 'Rogue', 'Sage', 'Bear', 'Forest', 'Forest').act({ kind: 'start' });
  };
  const equip = (g: LiveTable, what: string) => ({ kind: 'activate' as const, seat: 0, iid: g.field(what)[0], index: indexOf(g, what, (a) => a.kind === 'activated' && a.keyword === 'equip') });

  it('"equip — {2}, pay 2 life" is an equip ability with both costs', () => {
    const g = setup();
    expect(g.behaviourOf('Band')!.faces[0].abilities[0]).toMatchObject({ kind: 'activated', keyword: 'equip', timing: 'sorcery', costs: [{ kind: 'mana', mana: '{2}' }, { kind: 'pay_life', amount: 2 }], effects: [{ kind: 'attach', to: { quantifier: 'target', types: ['creature'], controller: 'you' } }] });
    for (const f of g.field('Forest')) g.act({ kind: 'activate', seat: 0, iid: f, index: 0 });
    const life = g.t.players[0].life;
    g.act({ ...equip(g, 'Band'), targets: { t0: [{ iid: g.field('Bear')[0] }] } });
    expect(pool(g)).toEqual({});
    expect(g.t.players[0].life).toBe(life - 2);
    settle(g);
    expect(g.t.cards[g.field('Band')[0]].attachedTo).toBe(g.field('Bear')[0]);
  });

  it('"equip worthy {1}": a legendary creature that is red or white and not a Villain', () => {
    const g = setup();
    expect(g.behaviourOf('Mace')!.faces[0].abilities[0]).toMatchObject({ kind: 'activated', keyword: 'equip', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'attach', to: { quantifier: 'target', types: ['creature'], controller: 'you', supertypes: ['legendary'], colors: ['red', 'white'], notSubtypes: ['Villain'] } }] });
    // Of the legendary Hero (red), Rogue (red, a Villain), Sage (blue) and the plain Bear, only the Hero is a legal target.
    g.act({ ...equip(g, 'Mace'), pay: { self: true } });
    if (g.snap.pending) { expect((g.question as { among?: string[] }).among).toEqual(g.field('Hero')); g.act({ kind: 'answer', seat: 0, answer: g.field('Hero') }); }
    settle(g);
    expect(g.t.cards[g.field('Mace')[0]].attachedTo).toBe(g.field('Hero')[0]);
  });

  it('a quality the engine does not know: the ability is there, and the players are told to check the creature', () => {
    const g = setup();
    g.act({ ...equip(g, 'Flail'), pay: { self: true } });
    expect(g.question?.kind).toBe('choose_objects');
    expect(notes(g)).toMatch(/can't check "gleaming" — check by hand/);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bear') });
    settle(g);
    expect(g.t.cards[g.field('Flail')[0]].attachedTo).toBe(g.field('Bear')[0]);
  });
});

describe('5. target ability from an enchantment source (113.7)', () => {
  const CARDS = {
    ...BASE,
    Echo: ['Creature — Snake', '', ['2', '2'], 2, '{1}{G}'] as CardSpec,
    Shrine: ['Enchantment', '{1}: You gain 1 life.', undefined, 2, '{1}{W}'] as CardSpec,
    Lamp: ['Artifact', '{1}: You gain 1 life.', undefined, 1, '{1}'] as CardSpec,
  };
  const records = {
    Echo: rec('Echo', 'Creature — Snake', [{ kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: false, effects: [{ kind: 'copy_spell', what: { quantifier: 'target', noun: 'ability', controller: 'you', types: ['enchantment'] }, newTargets: true }] }], ['2', '2']),
  };
  const setup = (source: string) => {
    const g = new LiveTable(CARDS, [['Echo', 'Shrine', 'Lamp'], ['Bear']], records).put(0, 'Echo', 'Shrine', 'Lamp').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field(source)[0], index: 0, pay: { self: true } });
    return g;
  };

  it("an enchantment's ability can be targeted and is copied", () => {
    const g = setup('Shrine');
    const life = g.t.players[0].life;
    g.act({ kind: 'activate', seat: 0, iid: g.field('Echo')[0], index: 0 });
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [g.snap.stack.items[0].id] });
    settle(g);
    expect(g.t.players[0].life).toBe(life + 2);
  });

  it("an artifact's ability can't", () => {
    const g = setup('Lamp');
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Echo')[0], index: 0 })).toMatch(/no legal target/);
  });
});

describe("6. the exiled card's owner (607.2a, 108.3)", () => {
  const CARDS = {
    ...BASE,
    Saucer: ['Artifact Creature — Construct', '', ['2', '2'], 3, '{3}'] as CardSpec,
    Smash: ['Instant', 'Destroy target artifact.', undefined, 2, '{1}{R}'] as CardSpec,
  };
  const saucer: Ability[] = [
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'exile', what: { quantifier: 'up_to_target', count: 1, types: ['creature'] } }] },
    { kind: 'triggered', event: { on: 'leaves', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'owner_of_exiled', amount: 3 }] },
  ];
  const records = { Saucer: rec('Saucer', 'Artifact Creature — Construct', saucer, ['2', '2']) };
  const setup = () => new LiveTable(CARDS, [['Saucer', 'Smash'], ['Bear']], records).put(1, 'Bear').act({ kind: 'start' });
  const smash = (g: LiveTable) => { g.act({ kind: 'cast', seat: 0, iid: g.hand('Smash'), targets: { t0: [{ iid: g.field('Saucer')[0] }] }, pay: { self: true } }); settle(g); settle(g); };

  it('the vocabulary accepts it', () => {
    expect(validateFaces([{ name: 'Saucer', abilities: saucer }])).toEqual([]);
  });

  it("the owner of the card it exiled gains the life, not the permanent's own owner", () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Saucer'), pay: { self: true } });
    settle(g);
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
    settle(g);
    expect(names(g, 1, 'exile')).toEqual(['Bear']);
    const life = [g.t.players[0].life, g.t.players[1].life];
    smash(g);
    expect(g.field('Saucer')).toHaveLength(0);
    expect([g.t.players[0].life, g.t.players[1].life]).toEqual([life[0], life[1] + 3]);
  });

  it('nothing was exiled: nobody gains it', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Saucer'), pay: { self: true } });
    settle(g);
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [] });
    settle(g);
    expect(names(g, 1, 'exile')).toEqual([]);
    const life = [g.t.players[0].life, g.t.players[1].life];
    smash(g);
    expect(g.field('Saucer')).toHaveLength(0);
    expect([g.t.players[0].life, g.t.players[1].life]).toEqual(life);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('7. the next creature spell you cast this turn is free: one spell (118.9)', () => {
  const CARDS = { ...BASE, Rally: ['Sorcery', '', undefined, 1, '{G}'] as CardSpec, Lamp: ['Artifact', '', undefined, 1, '{1}'] as CardSpec };
  const records = {
    Rally: rec('Rally', 'Sorcery', [{ kind: 'spell', effects: [{ kind: 'rule', rule: { kind: 'free_cast', who: 'you', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } }, duration: 'end_of_turn', next: true }] }]),
  };
  const setup = () => {
    const g = new LiveTable(CARDS, [['Rally', 'Bear', 'Cub', 'Lamp'], ['Forest']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rally'), pay: { self: true } });
    settle(g);
    return g;
  };
  const free = (g: LiveTable, name: string) => ({ kind: 'cast' as const, seat: 0, iid: g.hand(name), info: { alt: 'other' as const } });

  it('the first creature spell may be cast free; the one after may not', () => {
    const g = setup();
    g.act(free(g, 'Bear'));
    expect(g.stackNames()).toEqual(['Bear']);
    settle(g);
    expect(g.refusal(free(g, 'Cub'))).toMatch(/can't be cast that way/);
  });

  it('a spell it does not describe leaves it there', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Lamp'), pay: { self: true } });
    settle(g);
    expect(g.refusal(free(g, 'Cub'))).toBeNull();
  });

  it('a creature spell paid for in full is still "the next" one: the permission is gone', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    settle(g);
    expect(g.refusal(free(g, 'Cub'))).toMatch(/can't be cast that way/);
  });
});

describe('8. sacrifice two artifacts with different names (118.3)', () => {
  const CARDS = {
    ...BASE,
    Font: ['Artifact', '', undefined, 5, '{5}'] as CardSpec,
    Cog: ['Artifact', '', undefined, 1, '{1}'] as CardSpec,
    Gear: ['Artifact', '', undefined, 1, '{1}'] as CardSpec,
  };
  const records = {
    Font: rec('Font', 'Artifact', [{ kind: 'activated', isManaAbility: false,
      costs: [{ kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'another', count: 2, types: ['artifact'], differentNames: true } }],
      effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] }]),
  };
  const use = (g: LiveTable) => ({ kind: 'activate' as const, seat: 0, iid: g.field('Font')[0], index: 0 });

  it('two with the same name are refused; two with different names pay it', () => {
    const g = new LiveTable(CARDS, [['Font', 'Cog', 'Cog', 'Gear'], ['Bear']], records).put(0, 'Font', 'Cog', 'Cog', 'Gear').act({ kind: 'start' });
    g.act(use(g));
    expect(g.question?.kind).toBe('choose_objects');
    expect(g.refusal({ kind: 'answer', seat: 0, answer: g.field('Cog') })).toMatch(/different names/);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Cog')[0], g.field('Gear')[0]] });
    expect(names(g, 0, 'graveyard').sort()).toEqual(['Cog', 'Gear']);
    expect(g.stackNames()).toEqual(['Font']);
  });

  it("only two with the same name on the table: it can't be paid", () => {
    const g = new LiveTable(CARDS, [['Font', 'Cog', 'Cog'], ['Bear']], records).put(0, 'Font', 'Cog', 'Cog').act({ kind: 'start' });
    expect(g.refusal(use(g))).toMatch(/different names/);
  });
});

describe('9. when you cycle this card, X is the X paid for cycling (107.3e, 702.29c)', () => {
  const CARDS = { ...BASE, Carrier: ['Artifact — Vehicle', '', ['7', '7'], 7, '{4}{W}{W}{W}'] as CardSpec };
  const records = {
    Carrier: rec('Carrier', 'Artifact — Vehicle', [
      { kind: 'keyword', name: 'cycling', param: '{X}{1}', rule: '702.29' },
      { kind: 'triggered', event: { on: 'cycles', who: 'you', what: { quantifier: 'this' } }, zone: 'hand', effects: [{ kind: 'create_token', who: 'you', amount: 'X', token: { name: 'Pilot', power: '1', toughness: '1', colors: ['colorless'], types: ['creature', 'Pilot'] } }] },
    ], ['7', '7']),
  };

  it('cycled with X = 2: two tokens, and nobody is asked what X was', () => {
    const g = new LiveTable(CARDS, [['Carrier'], ['Bear']], records).act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Carrier'), index: indexOf(g, 'Carrier', (a) => a.kind === 'activated' && a.keyword === 'cycling'), x: 2, pay: { self: true } });
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) { expect(g.question?.kind).not.toBe('number'); settle(g); }
    expect(g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken)).toHaveLength(2);
  });
});
