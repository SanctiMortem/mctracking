/**
 * Night 2 (the twelve new decks), at the live table. Made-up cards only: read by the reader, or given
 * as records in the vocabulary of rules/behaviour/types.ts.
 *
 *  - 111.10h/u/v/w/x: the predefined Powerstone, Lander, Mutagen, Vibranium and Heartwood tokens;
 *    mana that "can't be spent to cast a nonartifact spell" pays for anything else (106.6).
 *  - 702.122a / 702.171a: "crews Vehicles as though its power were N greater", "… using its toughness".
 *  - 500.5 replaced: "if you would lose unspent mana, that mana becomes red instead"; "as long as you have six
 *    or more unspent mana".
 *  - 702.84a: an unearthed creature that would leave the battlefield is exiled instead; "you can't play lands";
 *    counters moved "this way" are "that much"; "that player or that permanent's controller" when the target is a player.
 *  - 702.177a: an exhaust ability is activated only once.
 *  - 702.189: firebending N adds N {R} as the creature attacks; the mana stays until end of combat.
 */
import { apply, type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { charsFor } from '@/rules/engine/characteristics';
import { tokenBehaviour, predefinedTokenDef } from '@/rules/engine/tokens';
import { LiveTable, type CardSpec } from './liveTable';

const pool = (g: LiveTable, seat = 0) => g.snap.pool?.[String(seat)] ?? {};
const tied = (g: LiveTable, seat = 0) => g.snap.tied?.[String(seat)] ?? [];
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};

describe('mana that can\'t be spent on something (106.6, 111.10h)', () => {
  const CARDS = {
    ...BASE,
    Stone: ['Artifact', "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell."] as CardSpec,
    Cog: ['Artifact', '', undefined, 1, '{1}'] as CardSpec,
    Cub: ['Creature — Bear', '', ['1', '1'], 1, '{1}'] as CardSpec,
    Pump: ['Creature — Bear', '{1}: This creature gets +1/+1 until end of turn.', ['1', '1'], 1, '{G}'] as CardSpec,
  };
  const setup = () => new LiveTable(CARDS, [['Stone', 'Cog', 'Cub', 'Pump'], ['Bear']]).put(0, 'Stone', 'Pump').act({ kind: 'start' });

  it('the reader keeps it as a filter of what it may not pay for', () => {
    const a = setup().behaviourOf('Stone')!.faces[0].abilities[0];
    expect(a.kind === 'activated' && a.effects).toEqual([{ kind: 'add_mana', produces: ['{C}'], notSpendOn: [{ quantifier: 'a', noun: 'spell', notTypes: ['artifact'] }] }]);
  });

  it("it doesn't pay for a creature spell: the mana stays and the cost is left", () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Stone')[0], index: 0 });
    expect(pool(g)).toEqual({});
    expect(tied(g)).toHaveLength(1);
    expect(notes(g)).toMatch(/anything but nonartifact spells/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cub') });
    expect(tied(g)[0].mana).toEqual({ C: 1 });
    expect(notes(g)).toMatch(/doesn't cover/);
  });

  it('it pays for an artifact spell', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Stone')[0], index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cog') });
    expect(tied(g)).toHaveLength(0);
    expect(g.stackNames()).toEqual(['Cog']);
  });

  it('it pays for an activated ability, whatever the permanent is', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Stone')[0], index: 0 });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Pump')[0], index: 0 });
    expect(tied(g)).toHaveLength(0);
    expect(g.stackNames()).toEqual(['Pump']);
  });
});

describe('predefined tokens (111.10)', () => {
  const abilities = (n: string) => tokenBehaviour(`token:${n.toLowerCase()}`)!.faces[0].abilities;
  it('a Lander finds a basic land, tapped (111.10u)', () => {
    expect(abilities('Lander')[0]).toMatchObject({ kind: 'activated', costs: [{ kind: 'mana', mana: '{2}' }, { kind: 'tap' }, { kind: 'sacrifice' }], effects: [{ kind: 'search_library', to: 'battlefield', tapped: true, shuffle: true, what: { supertypes: ['basic'], types: ['land'] } }] });
  });
  it('a Mutagen puts a +1/+1 counter on target creature, as a sorcery (111.10v)', () => {
    expect(abilities('Mutagen')[0]).toMatchObject({ kind: 'activated', timing: 'sorcery', effects: [{ kind: 'add_counters', counter: '+1/+1', amount: 1, what: { quantifier: 'target', types: ['creature'] } }] });
  });
  it('a Vibranium is indestructible and taps for restricted {C} (111.10w)', () => {
    expect(abilities('Vibranium')).toMatchObject([{ kind: 'keyword', name: 'indestructible' }, { kind: 'activated', isManaAbility: true, effects: [{ kind: 'add_mana', produces: ['{C}'], notSpendOn: [{ notTypes: ['artifact'] }] }] }]);
  });
  it('a Heartwood is red and green and taps for {R} or {G} (111.10x)', () => {
    expect(predefinedTokenDef('Heartwood')!.colors).toEqual(['R', 'G']);
    expect(abilities('Heartwood')[0]).toMatchObject({ kind: 'activated', isManaAbility: true, effects: [{ kind: 'add_mana', produces: ['{R}', '{G}'], choice: 'one_of' }] });
  });
});

/** A made-up card's council record, as the table's catalog builds it (keywords expanded into their abilities). */
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
/** Pass priority round the table until the stack is empty (answers nothing). */
const settle = (g: LiveTable) => { for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };

describe('firebending (702.189)', () => {
  const CARDS = {
    ...BASE,
    Bender: ['Creature — Human Soldier', 'Firebending 2', ['2', '2'], 2, '{1}{R}'] as CardSpec,
    Student: ['Creature — Human Monk', 'Firebending X, where X is this creature\'s power.', ['3', '3'], 2, '{1}{R}'] as CardSpec,
    Spark: ['Instant', 'Draw a card.', undefined, 2, '{R}{R}'] as CardSpec,
    Watcher: ['Enchantment', 'Whenever you firebend, you gain 1 life.'] as CardSpec,
  };
  const records = {
    Student: rec('Student', 'Creature — Human Monk', [{ kind: 'keyword', name: 'firebending', param: 'X', amount: { stat: 'power', of: { quantifier: 'this' } } }]),
    Watcher: rec('Watcher', 'Enchantment', [{ kind: 'triggered', event: { on: 'keyword_action', name: 'firebend', who: 'you' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  };
  const toAttack = (g: LiveTable, names: string[]) => {
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    g.act({ kind: 'answer', seat: 0, answer: names.map((n) => g.field(n)[0]) });
  };

  it('attacking adds N {R}, which stays through the combat steps and is gone after combat', () => {
    const g = new LiveTable(CARDS, [['Bender', 'Spark'], ['Bear']], records).put(0, 'Bender').act({ kind: 'start' });
    toAttack(g, ['Bender']);
    expect(g.stackNames()).toEqual(['Bender']);
    settle(g);
    expect(tied(g).map((t) => [t.mana, t.persists])).toEqual([[{ R: 2 }, 'this_combat']]);
    expect(notes(g)).toMatch(/until end of combat/);
    // On to the declare blockers step: an ordinary pool would have emptied (106.4).
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers' });
    for (let i = 0; i < 4 && g.snap.pending; i++) g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: [] });
    expect(tied(g).map((t) => t.mana)).toEqual([{ R: 2 }]);
    // It pays for an instant during combat.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Spark') });
    expect(g.stackNames()).toEqual(['Spark']);
    expect(tied(g)).toHaveLength(0);
  });

  it('unspent, it is lost when the combat phase ends', () => {
    const g = new LiveTable(CARDS, [['Bender', 'Spark'], ['Bear']], records).put(0, 'Bender').act({ kind: 'start' });
    toAttack(g, ['Bender']);
    settle(g);
    expect(tied(g)).toHaveLength(1);
    for (let i = 0; i < 30 && g.t.step !== 'main2' && g.t.turn === 1; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.step).toBe('main2');
    expect(tied(g)).toHaveLength(0);
  });

  it('with nothing to spend it on, combat runs on by itself and the mana is gone', () => {
    const g = new LiveTable(CARDS, [['Bender'], ['Bear']], records).put(0, 'Bender').act({ kind: 'start' });
    toAttack(g, ['Bender']);
    settle(g);
    expect(notes(g)).toMatch(/adds R2 .*until end of combat/);
    expect(tied(g)).toHaveLength(0);
  });

  it('"firebending X, where X is its power" counts the power as it resolves; "whenever you firebend" triggers', () => {
    const g = new LiveTable(CARDS, [['Student', 'Watcher', 'Spark'], ['Bear']], records).put(0, 'Student', 'Watcher').act({ kind: 'start' });
    const life = g.t.players[0].life;
    toAttack(g, ['Student']);
    settle(g);
    expect(tied(g).map((t) => t.mana)).toEqual([{ R: 3 }]);
    expect(g.t.players[0].life).toBe(life + 1);
  });
});

describe('crewing with more than its power (702.122a)', () => {
  const CARDS = {
    ...BASE,
    Cart: ['Artifact — Vehicle', 'Crew 3', ['4', '4'], 3, '{3}'] as CardSpec,
    Pilot: ['Creature — Pilot', 'This creature saddles Mounts and crews Vehicles as though its power were 2 greater.', ['1', '1'], 1, '{W}'] as CardSpec,
    Ox: ['Creature — Ox', 'This creature crews Vehicles using its toughness rather than its power.', ['0', '6'], 2, '{1}{W}'] as CardSpec,
    Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'] as CardSpec,
  };
  const crew = (g: LiveTable, name: string) => {
    const cart = g.field('Cart')[0];
    const index = g.behaviourOf('Cart')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'crew');
    g.act({ kind: 'activate', seat: 0, iid: cart, index });
    g.act({ kind: 'answer', seat: 0, answer: g.field(name) });
    return cart;
  };

  it('the reader knows both sentences', () => {
    const g = new LiveTable(CARDS, [['Pilot', 'Ox'], ['Bear']]);
    expect(g.behaviourOf('Pilot')!.faces[0].abilities).toEqual([{ kind: 'static', effect: { kind: 'crew_power', what: { quantifier: 'this' }, plus: 2 } }]);
    expect(g.behaviourOf('Ox')!.faces[0].abilities).toEqual([{ kind: 'static', effect: { kind: 'crew_power', what: { quantifier: 'this' }, useToughness: true, only: 'crew' } }]);
  });

  it('a 1/1 that crews as though its power were 2 greater crews 3 alone', () => {
    const g = new LiveTable(CARDS, [['Cart', 'Pilot'], ['Bear']]).put(0, 'Cart', 'Pilot').act({ kind: 'start' });
    const cart = crew(g, 'Pilot');
    settle(g);
    expect(g.t.cards[g.field('Pilot')[0]].tapped).toBe(true);
    expect(g.snap.overlay && cart).toBeTruthy();
    expect(notes(g)).not.toMatch(/total power/);
  });

  it('a plain 1/1 does not', () => {
    const g = new LiveTable(CARDS, [['Cart', 'Cub'], ['Bear']]).put(0, 'Cart', 'Cub').act({ kind: 'start' });
    const index = g.behaviourOf('Cart')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'crew');
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Cart')[0], index })).toMatch(/total power 3 or more/);
  });

  it('a 0/6 that crews with its toughness crews 3', () => {
    const g = new LiveTable(CARDS, [['Cart', 'Ox'], ['Bear']]).put(0, 'Cart', 'Ox').act({ kind: 'start' });
    crew(g, 'Ox');
    settle(g);
    expect(g.t.cards[g.field('Ox')[0]].tapped).toBe(true);
  });

  it('a Vehicle token made with "crew 1" can be crewed', () => {
    const cards = { ...CARDS, Yard: ['Artifact', ''] as CardSpec };
    const g = new LiveTable(cards, [['Yard', 'Cub'], ['Bear']], { Yard: rec('Yard', 'Artifact', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Buggy', power: '3', toughness: '2', types: ['artifact', 'vehicle'], keywords: ['crew 1'] } }], isManaAbility: false }]) })
      .put(0, 'Yard', 'Cub').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Yard')[0], index: 0 });
    settle(g);
    const buggy = g.field('Buggy')[0];
    expect(buggy).toBeTruthy();
    const index = g.behaviourOf(g.t.cards[buggy].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'crew');
    expect(index).toBeGreaterThanOrEqual(0);
    g.act({ kind: 'activate', seat: 0, iid: buggy, index });
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: g.field('Cub') });
    settle(g);
    expect(g.t.cards[g.field('Cub')[0]].tapped).toBe(true);
  });
});

describe('unspent mana that is not lost (500.5 replaced)', () => {
  const CARDS = {
    ...BASE,
    King: ['Legendary Creature — Human Noble', 'If you would lose unspent mana, that mana becomes red instead.\nThis creature has flying and indestructible as long as you have six or more unspent mana.', ['7', '7'], 6, '{4}{R}{R}'] as CardSpec,
    Keeper: ['Enchantment', "You don't lose unspent red mana as steps and phases end."] as CardSpec,
    Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'] as CardSpec,
    Spark: ['Instant', 'Draw a card.', undefined, 2, '{R}{R}'] as CardSpec,
  };
  const tap = (g: LiveTable, name: string, n: number) => g.field(name).filter((i) => !g.t.cards[i].tapped).slice(0, n).forEach((iid) => g.act({ kind: 'activate', seat: 0, iid, index: 0 }));
  const nextStep = (g: LiveTable) => { const step = g.t.step; for (let i = 0; i < 6 && g.t.step === step; i++) { if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); } };

  it('the reader knows the three sentences', () => {
    const g = new LiveTable(CARDS, [['King', 'Keeper'], ['Bear']]);
    expect(g.behaviourOf('King')!.faces[0].abilities).toEqual([
      { kind: 'static', effect: { kind: 'keep_mana', who: 'you', becomes: '{R}' } },
      { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['flying', 'indestructible'], layer: '6' }, condition: { kind: 'compare', left: { ref: 'unspent_mana', of: 'you' }, op: '>=', right: 6 } },
    ]);
    expect(g.behaviourOf('Keeper')!.faces[0].abilities).toEqual([{ kind: 'static', effect: { kind: 'keep_mana', who: 'you', only: ['{R}'] } }]);
  });

  it('green mana left as the step ends becomes red and stays; without the card it is lost', () => {
    const g = new LiveTable(CARDS, [['King', 'Forest', 'Forest', 'Spark'], ['Bear']]).put(0, 'King', 'Forest', 'Forest').act({ kind: 'start' });
    tap(g, 'Forest', 2);
    expect(pool(g)).toEqual({ G: 2 });
    nextStep(g);
    expect(g.t.step).not.toBe('main1');
    expect(pool(g)).toEqual({ R: 2 });
    const plain = new LiveTable(CARDS, [['Forest', 'Forest', 'Spark'], ['Bear']]).put(0, 'Forest', 'Forest').act({ kind: 'start' });
    tap(plain, 'Forest', 2);
    nextStep(plain);
    expect(pool(plain)).toEqual({});
  });

  it('"you don\'t lose unspent red mana" keeps red and loses the rest', () => {
    const g = new LiveTable(CARDS, [['Keeper', 'Forest', 'Mountain', 'Spark'], ['Bear']]).put(0, 'Keeper', 'Forest', 'Mountain').act({ kind: 'start' });
    tap(g, 'Forest', 1); tap(g, 'Mountain', 1);
    expect(pool(g)).toEqual({ G: 1, R: 1 });
    nextStep(g);
    expect(pool(g)).toEqual({ R: 1 });
  });

  it('"as long as you have six or more unspent mana" follows the pool', () => {
    const lands = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'];
    const g = new LiveTable(CARDS, [['King', ...lands, 'Spark'], ['Bear']]).put(0, 'King', ...lands).act({ kind: 'start' });
    tap(g, 'Forest', 5);
    expect(g.snap.overlay.unspent).toEqual({ 0: 5 });
    tap(g, 'Forest', 1);
    expect(g.snap.overlay.unspent).toEqual({ 0: 6 });
    nextStep(g);
    expect(pool(g)).toEqual({ R: 6 });
    expect(g.snap.overlay.unspent).toEqual({ 0: 6 });
  });
});

describe('small rules the new decks needed', () => {
  const CARDS = {
    ...BASE,
    Ghoul: ['Creature — Zombie', 'Unearth {B}', ['2', '2'], 2, '{1}{B}'] as CardSpec,
    Gust: ['Instant', "Return target creature to its owner's hand.", undefined, 1, '{U}'] as CardSpec,
    Miner: ['Enchantment', "You can't play lands."] as CardSpec,
    Mover: ['Sorcery', '', undefined, 1, '{G}'] as CardSpec,
    Counted: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'] as CardSpec,
    Zap: ['Sorcery', '', undefined, 1, '{R}'] as CardSpec,
  };
  const records = {
    Mover: rec('Mover', 'Sorcery', [{ kind: 'spell', effects: [
      { kind: 'move_counters', from: { quantifier: 'target', types: ['land'], controller: 'you' }, to: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 'all' },
      { kind: 'if', condition: { kind: 'compare', left: { ref: 'that_much' }, op: '>=', right: 1 }, then: [{ kind: 'gain_life', who: 'you', amount: { ref: 'that_much' } }] },
    ] }]),
    Zap: rec('Zap', 'Sorcery', [{ kind: 'spell', effects: [{ kind: 'damage', to: 'any_target', amount: 3 }, { kind: 'lose_life', who: 'controller_of_target', amount: 1 }] }]),
  };

  it('an unearthed creature bounced to hand is exiled instead (702.84a)', () => {
    const g = new LiveTable(CARDS, [['Ghoul'], ['Gust']], records).act({ kind: 'start' });
    g.t = { ...g.t }; // (setup below goes through the table, not the engine)
    const ghoul = g.hand('Ghoul');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [ghoul], to: 'graveyard' }] } as never);
    const inYard = g.find(0, 'Ghoul', 'graveyard');
    const index = g.behaviourOf('Ghoul')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'unearth');
    g.act({ kind: 'activate', seat: 0, iid: inYard, index, pay: { self: true } });
    settle(g);
    expect(g.field('Ghoul')).toHaveLength(1);
    expect(notes(g)).not.toMatch(/by hand/);
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Gust', 1), targets: { t0: [{ iid: g.field('Ghoul')[0] }] }, pay: { self: true } });
    settle(g);
    expect(g.field('Ghoul')).toHaveLength(0);
    expect(g.t.players[0].zones.hand.map((i) => g.t.defs[g.t.cards[i].defId].name)).not.toContain('Ghoul');
    expect(g.t.players[0].zones.exile.map((i) => g.t.defs[g.t.cards[i].defId].name)).toContain('Ghoul');
    expect(notes(g)).toMatch(/would leave the battlefield: it's exiled instead/);
  });

  it('"you can\'t play lands" refuses a land play', () => {
    const g = new LiveTable(CARDS, [['Miner', 'Forest'], ['Bear']], records).put(0, 'Miner').act({ kind: 'start' });
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') })).toMatch(/can't play lands \(Miner\)/);
    const free = new LiveTable(CARDS, [['Forest'], ['Bear']], records).act({ kind: 'start' });
    expect(free.refusal({ kind: 'play_land', seat: 0, iid: free.hand('Forest') })).toBeNull();
  });

  it('counters moved "this way" are counted: you gain that much life', () => {
    const g = new LiveTable(CARDS, [['Mover', 'Counted', 'Forest'], ['Bear']], records).put(0, 'Counted', 'Forest').act({ kind: 'start' });
    const forest = g.field('Forest')[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: forest, kind: '+1/+1', delta: 3 }] } as never);
    const life = g.t.players[0].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mover'), targets: { t0: [{ iid: forest }], u0: [{ iid: g.field('Counted')[0] }] }, pay: { self: true } });
    settle(g);
    expect(g.t.cards[g.field('Counted')[0]].counters?.['+1/+1']).toBe(3);
    expect(g.t.players[0].life).toBe(life + 3);
  });

  it('"that permanent\'s controller" is the player when the target was a player', () => {
    const g = new LiveTable(CARDS, [['Zap'], ['Bear']], records).act({ kind: 'start' });
    const life = g.t.players[1].life;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    settle(g);
    expect(g.t.players[1].life).toBe(life - 4);
  });
});

describe('exhaust (702.177a)', () => {
  const CARDS = {
    ...BASE,
    Racer: ['Creature — Goblin Pilot', 'Exhaust — {1}: Put a +1/+1 counter on this creature.', ['1', '1'], 1, '{R}'] as CardSpec,
    Gust: ['Instant', "Return target creature to its owner's hand.", undefined, 1, '{U}'] as CardSpec,
  };
  it('the reader marks the ability', () => {
    const a = new LiveTable(CARDS, [['Racer'], ['Bear']]).behaviourOf('Racer')!.faces[0].abilities[0];
    expect(a).toMatchObject({ kind: 'activated', keyword: 'exhaust', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'add_counters', counter: '+1/+1' }] });
  });
  it('it works once, is refused the second time, and works again on a new object', () => {
    const g = new LiveTable(CARDS, [['Racer'], ['Gust']]).put(0, 'Racer').act({ kind: 'start' });
    const racer = g.field('Racer')[0];
    g.act({ kind: 'activate', seat: 0, iid: racer, index: 0, pay: { self: true } });
    settle(g);
    expect(g.t.cards[racer].counters?.['+1/+1']).toBe(1);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: racer, index: 0, pay: { self: true } })).toMatch(/only once \(702\.177a\)/);
    // Back to hand and out again: a new object (400.7), so its exhaust ability is fresh.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [racer], to: 'hand' }] } as never);
    expect(g.field('Racer')).toHaveLength(0);
    g.put(0, 'Racer');
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Racer')[0], index: 0, pay: { self: true } })).toBeNull();
  });
});

describe('revealed until a creature card, which enters tapped and attacking (508.4)', () => {
  const CARDS = {
    ...BASE,
    Twins: ['Creature — Turtle', '', ['7', '7'], 7, '{5}{R}{G}'] as CardSpec,
    Ogre: ['Creature — Ogre', '', ['3', '3'], 3, '{2}{R}'] as CardSpec,
    Scroll: ['Artifact', '', undefined, 1, '{1}'] as CardSpec,
  };
  const twins = rec('Twins', 'Creature — Turtle', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', noun: 'card', types: ['creature'] }, to: 'battlefield', tapped: true, rest: 'bottom_random', attacking: 'chosen' }] }], ['7', '7']);

  it('the creature card joins the attack tapped, without having attacked; the rest goes to the bottom', () => {
    const g = new LiveTable(CARDS, [['Twins', 'Scroll', 'Ogre'], ['Bear']], { Twins: twins }).put(0, 'Twins').act({ kind: 'start' });
    for (const e of [{ type: 'move' as const, seat: 0, iids: [g.hand('Scroll'), g.hand('Ogre')], to: 'library' as const, where: 'top' as const }]) { g.t = apply(g.t, e); g.log.push(e); }
    const top = g.t.players[0].zones.library.slice(0, 2).map((i) => g.t.defs[g.t.cards[i].defId].name);
    expect(top).toEqual(['Scroll', 'Ogre']);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Twins') });
    settle(g);
    const ogre = g.field('Ogre')[0];
    expect(ogre).toBeTruthy();
    expect(g.t.cards[ogre].tapped).toBe(true);
    const attackers = (g.snap.overlay.combat?.attackers ?? g.snap.overlay.lastCombat?.attackers ?? []).map((a) => [g.t.defs[g.t.cards[a.iid].defId].name, a.defender]);
    expect(attackers).toEqual([['Twins', 1], ['Ogre', 1]]);
    // The artifact card revealed on the way is on the bottom of the library, not in a graveyard.
    expect(g.t.players[0].zones.library.map((i) => g.t.defs[g.t.cards[i].defId].name)).toContain('Scroll');
    expect(g.t.players[0].zones.graveyard).toHaveLength(0);
  });
});

describe('a Mount that becomes saddled and a Vehicle that becomes a creature as they enter (702.171b, 301.7)', () => {
  const CARDS = {
    ...BASE,
    Marshal: ['Creature — Human Pilot', '', ['2', '3'], 2, '{R}{W}'] as CardSpec,
    Pony: ['Creature — Horse Mount', 'Saddle 3', ['2', '2'], 0, '{0}'] as CardSpec,
    Wagon: ['Artifact — Vehicle', 'Crew 3', ['4', '4'], 0, '{0}'] as CardSpec,
  };
  const marshal = rec('Marshal', 'Creature — Human Pilot', [
    { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', controller: 'you', subtypes: ['Mount', 'Vehicle'] }, keywords: ['haste'], layer: '6' } },
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', controller: 'you', subtypes: ['Mount'] } }, effects: [{ kind: 'keyword_action', name: 'saddle', what: { quantifier: 'that' }, rule: '702.171' }] },
    { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', controller: 'you', subtypes: ['Vehicle'] } }, effects: [{ kind: 'becomes', what: { quantifier: 'that' }, addTypes: ['artifact', 'creature'], duration: 'end_of_turn' }] },
  ], ['2', '3']);
  const chars = (g: LiveTable) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf);

  it('the Mount is saddled this turn with nobody tapped; the Vehicle is a 4/4 artifact creature with haste until end of turn', () => {
    const g = new LiveTable(CARDS, [['Marshal', 'Pony', 'Wagon'], ['Bear']], { Marshal: marshal }).put(0, 'Marshal').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Pony') });
    settle(g); settle(g);
    const pony = g.field('Pony')[0];
    expect(g.t.cards[pony].chosen?.saddled).toBe(String(g.t.turn));
    expect(g.t.cards[g.field('Marshal')[0]].tapped).toBeFalsy();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wagon') });
    settle(g); settle(g);
    const wagon = g.field('Wagon')[0];
    const c = chars(g)(wagon)!;
    expect(c.typeLine).toMatch(/Creature/);
    expect(c.typeLine).toMatch(/Artifact/);
    expect([c.power, c.toughness]).toEqual([4, 4]);
    expect(c.keywords.map((k) => k.toLowerCase())).toContain('haste');
  });
});

describe('lethal damage on a permanent that is a creature only for now (704.5g)', () => {
  const CARDS = {
    ...BASE,
    Coin: ['Artifact — Treasure', ''] as CardSpec,
    Waker: ['Creature — Dwarf', '', ['3', '3'], 3, '{2}{R}'] as CardSpec,
    Giant: ['Creature — Giant', '', ['7', '7'], 7, '{5}{R}{R}'] as CardSpec,
  };
  const waker = rec('Waker', 'Creature — Dwarf', [
    { kind: 'triggered', event: { on: 'step', step: 'combat', whose: 'your' }, optional: true, effects: [{ kind: 'becomes', what: { quantifier: 'each', subtypes: ['Treasure'], controller: 'you' }, power: 3, toughness: 3, addTypes: ['artifact', 'creature', 'Construct'], duration: 'end_of_turn' }] },
  ], ['3', '3']);

  it('an artifact turned into a 3/3 until end of turn dies when a 7/7 blocks it', () => {
    const g = new LiveTable(CARDS, [['Coin', 'Coin', 'Waker'], ['Giant']], { Waker: waker }).put(0, 'Coin', 'Coin', 'Waker').put(1, 'Giant').act({ kind: 'start' });
    for (let i = 0; i < 40 && g.t.step !== 'main2'; i++) {
      const p = g.snap.pending; const q = g.question;
      if (!p || !q) { g.act({ kind: 'pass', seat: g.snap.stack.priority! }); continue; }
      if (q.kind === 'may') g.act({ kind: 'answer', seat: p.seat, answer: true });
      else if (q.kind === 'choose_objects') g.act({ kind: 'answer', seat: p.seat, answer: p.seat === 1 ? g.field('Giant', 1) : g.field('Coin') });
      else g.act({ kind: 'answer', seat: p.seat, answer: 0 });
    }
    expect(g.t.step).toBe('main2');
    expect(g.field('Coin')).toHaveLength(1);
    expect(g.t.players[0].zones.graveyard.map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Coin']);
    expect(g.t.players[1].life).toBe(37);
  });
});

describe('numbers read later (107.3m, 608.2h)', () => {
  const CARDS = {
    ...BASE,
    Hydra: ['Creature — Hydra', '', ['1', '1'], 2, '{X}{G}{G}'] as CardSpec,
    Nest: ['Creature — Insect', '', ['1', '1'], 1, '{G}'] as CardSpec,
  };
  const life = (g: LiveTable) => g.t.players[0].life;

  it('an enters trigger that says X uses the X the spell was cast with, without asking', () => {
    const hydra = rec('Hydra', 'Creature — Hydra', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 'X' }] }], ['1', '1']);
    const g = new LiveTable(CARDS, [['Hydra', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'], ['Bear']], { Hydra: hydra }).put(0, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Hydra'), info: { x: 3 } });
    settle(g); settle(g);
    expect(g.field('Hydra')).toHaveLength(1);
    expect(g.snap.pending).toBeFalsy();
    expect(life(g)).toBe(43);
  });

  it('"for each counter on it", whatever the kind, reads the counters a creature sacrificed as the cost had', () => {
    const nest = rec('Nest', 'Creature — Insect', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'gain_life', who: 'you', amount: { counters: 'any', on: { quantifier: 'this' } } }] }], ['1', '1']);
    const g = new LiveTable(CARDS, [['Nest'], ['Bear']], { Nest: nest }).put(0, 'Nest').act({ kind: 'start' });
    const iid = g.field('Nest')[0];
    for (const e of [{ type: 'counter' as const, seat: 0, iid, kind: 'egg', delta: 2 }, { type: 'counter' as const, seat: 0, iid, kind: '+1/+1', delta: 1 }]) { g.t = apply(g.t, e); g.log.push(e); }
    g.act({ kind: 'activate', seat: 0, iid, index: 0 });
    settle(g);
    expect(g.field('Nest')).toHaveLength(0);
    expect(life(g)).toBe(43);
  });
});

describe('"each other opponent" (the opponents other than the one the trigger is about)', () => {
  const CARDS = { ...BASE, Lizard: ['Creature — Lizard', '', ['3', '3'], 2, '{1}{R}'] as CardSpec };
  const lizard = rec('Lizard', 'Creature — Lizard', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' }, player: 'opponent' }, effects: [{ kind: 'damage', to: 'each_other_opponent', amount: { ref: 'that_much' }, source: { quantifier: 'this' } }] }], ['3', '3']);
  const play = (g: LiveTable) => {
    for (let i = 0; i < 40 && g.t.step !== 'main2'; i++) {
      const p = g.snap.pending; const q = g.question;
      if (!p || !q) { g.act({ kind: 'pass', seat: g.snap.stack.priority! }); continue; }
      if (q.kind === 'choose_objects') g.act({ kind: 'answer', seat: p.seat, answer: p.seat === 0 ? g.field('Lizard') : [] });
      else g.act({ kind: 'answer', seat: p.seat, answer: 0 });
    }
  };

  it('3 combat damage to one opponent: 3 to each of the other two, none more to the first, no by-hand note', () => {
    const g = new LiveTable(CARDS, [['Lizard'], ['Bear'], ['Bear'], ['Bear']], { Lizard: lizard }).put(0, 'Lizard').act({ kind: 'start' });
    play(g);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 37, 37, 37]);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('still hits the others when the damaged opponent lost to that combat damage (800.4a)', () => {
    const g = new LiveTable(CARDS, [['Lizard'], ['Bear'], ['Bear'], ['Bear']], { Lizard: lizard }).put(0, 'Lizard').act({ kind: 'start' });
    const e = { type: 'life' as const, seat: 1, delta: -38 };
    g.t = apply(g.t, e); g.log.push(e);
    play(g);
    expect(g.t.players[1].lost).toBeTruthy();
    expect([g.t.players[2].life, g.t.players[3].life]).toEqual([37, 37]);
  });
});

describe('"that much" after cards were moved (608.2c)', () => {
  const CARDS = { ...BASE, Vent: ['Enchantment', ''] as CardSpec, Ogre: ['Creature — Ogre', '', ['3', '3'], 3, '{2}{R}'] as CardSpec };
  const vent = rec('Vent', 'Enchantment', [{ kind: 'activated', isManaAbility: false, costs: [], effects: [
    { kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'graveyard' },
    { kind: 'damage', to: 'each_opponent', amount: { ref: 'that_much' } },
  ] }]);

  it('two cards moved: 2 damage to each opponent, no by-hand note', () => {
    const g = new LiveTable(CARDS, [['Vent', 'Ogre', 'Bear'], ['Bear']], { Vent: vent }).put(0, 'Vent').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Vent')[0], index: 0 });
    settle(g);
    expect(g.t.players[0].zones.graveyard).toHaveLength(2);
    expect(g.t.players[1].life).toBe(38);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('"any target" looks at what a permanent is now (115.4)', () => {
  const CARDS = { ...BASE, Shaper: ['Artifact', ''] as CardSpec, Zap: ['Instant', '', undefined, 1, '{R}'] as CardSpec };
  const shaper = rec('Shaper', 'Artifact', [{ kind: 'activated', isManaAbility: false, costs: [], effects: [{ kind: 'becomes', what: { quantifier: 'each', types: ['land'], controller: 'you' }, power: 2, toughness: 2, addTypes: ['creature'], duration: 'end_of_turn' }] }]);
  const zap = rec('Zap', 'Instant', [{ kind: 'spell', effects: [{ kind: 'damage', to: 'any_target', amount: 2 }] }]);

  it('a land that became a creature is offered as a target and takes the damage; a plain land is not offered', () => {
    const g = new LiveTable(CARDS, [['Shaper', 'Forest', 'Zap', 'Zap'], ['Bear']], { Shaper: shaper, Zap: zap }).put(0, 'Shaper').put(0, 'Forest').act({ kind: 'start' });
    const land = g.field('Forest')[0];
    const zaps = () => g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Zap');
    const offered = (): string[] => { const q = g.question; return q?.kind === 'choose_objects' ? q.among : q?.kind === 'choose_target' ? (q as unknown as { among: string[] }).among : []; };
    g.act({ kind: 'cast', seat: 0, iid: zaps()[0], pay: { self: true } });
    expect(offered()).not.toContain(land);

    const h = new LiveTable(CARDS, [['Shaper', 'Forest', 'Zap'], ['Bear']], { Shaper: shaper, Zap: zap }).put(0, 'Shaper').put(0, 'Forest').act({ kind: 'start' });
    const land2 = h.field('Forest')[0];
    h.act({ kind: 'activate', seat: 0, iid: h.field('Shaper')[0], index: 0 });
    settle(h);
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Zap'), pay: { self: true } });
    const q = h.question;
    expect(q?.kind === 'choose_objects' ? q.among : []).toContain(land2);
    h.act({ kind: 'answer', seat: 0, answer: [land2] });
    settle(h);
    expect(h.t.players[0].zones.graveyard).toContain(land2);
  });
});
