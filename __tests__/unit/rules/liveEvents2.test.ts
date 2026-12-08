/**
 * Trigger events the vocabulary gained (docs/ENGINE_VOCAB_GAPS.md 2.3), at the live table: put into
 * the command zone (903.9), noncombat damage dealt to something, a player searching their library,
 * "attacks and isn't blocked" (509.1h), "one or more … attack a player" once per player attacked,
 * enters from anywhere but a hand, a mana ability resolving and the mana it made, "attacks while …"
 * (checked only as it triggers), "during the declare attackers step", and mana from a kind of
 * permanent spent to cast a spell.
 * Cards are made up; their records are written here in the engine's vocabulary.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour, Effect, TriggerEvent } from '@/rules/behaviour/types';
import { validateFaces } from '@/rules/behaviour/validate';
import { matches } from '@/rules/stack/triggers';
import { LiveTable, type CardSpec } from './liveTable';

const gain = (n: number | { ref: 'that_much' }): Effect => ({ kind: 'gain_life', who: 'you', amount: n });
const record = (name: string, ...abilities: Ability[]): CardBehaviour => {
  const b = { oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as CardBehaviour;
  // Every record here must be valid vocabulary.
  const problems = validateFaces(b.faces);
  if (problems.length) throw new Error(`${name}: ${problems.join('; ')}`);
  return b;
};
const listens = (name: string, event: TriggerEvent, n: number | { ref: 'that_much' } = 1, extra: Partial<Extract<Ability, { kind: 'triggered' }>> = {}) =>
  record(name, { kind: 'triggered', event, effects: [gain(n)], ...extra });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Giant: ['Creature — Giant', '', ['5', '5']],
  Toy: ['Artifact Creature — Toy', '', ['1', '1']],
  Chief: ['Legendary Creature — Human', '', ['3', '3']],
  Watcher: ['Enchantment', ''],
  Wyrm: ['Creature — Dragon', '', ['8', '7']],
  Zap: ['Instant', 'Zap deals 3 damage to target creature.', undefined, 1, '{G}'],
  Seek: ['Instant', 'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.'],
  Master: ['Creature — Demon', '', ['0', '4']],
  Wall: ['Creature — Wall', 'Defender', ['0', '4']],
  Sprite: ['Creature — Elf', '{T}: Add {G}{G}.', ['1', '1']],
  Wolf: ['Creature — Wolf', '', ['2', '2']],
  Post: ['Artifact', ''],
  Drummer: ['Creature — Goblin', 'Whenever this creature attacks, you gain 1 life.', ['1', '1']],
  Trinket: ['Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.'],
  Grove: ['Land', '{T}: Add {G}.'],
};
const life = (g: LiveTable, seat = 0) => g.t.players[seat].life;
const byHand = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => g.act({ kind: 'manual', seat: 0, events });
const resolve = (g: LiveTable) => { for (let i = 0; i < 12 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };
const passUntil = (g: LiveTable, step: string) => { for (let i = 0; i < 40 && g.t.step !== step && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const makeCommander = (g: LiveTable, iid: string) => {
  g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], commander: true } } };
  g.start = { ...g.start, cards: { ...g.start.cards, [iid]: { ...g.start.cards[iid], commander: true } } };
};

describe('put into the command zone (903.9a-b)', () => {
  const MYTH = listens('Watcher', { on: 'put_into_command_zone', what: { quantifier: 'a', is: ['commander'], owner: 'you' }, from: 'anywhere' });

  it('"whenever your commander is put into the command zone from anywhere": from the battlefield and from a graveyard', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Chief', 'Bear']], { Watcher: MYTH }).put(0, 'Watcher', 'Chief', 'Bear');
    const [chief] = g.field('Chief');
    makeCommander(g, chief);
    g.act({ kind: 'start' });
    byHand(g, { type: 'move', seat: 0, iids: [chief], to: 'command' });
    expect(g.stackNames()).toEqual(['Watcher']);
    resolve(g);
    expect(life(g)).toBe(41);
    // Not for a card that isn't a commander.
    byHand(g, { type: 'move', seat: 0, iids: g.field('Bear'), to: 'command' });
    expect(g.stackNames()).toEqual([]);
    // 903.9a: it died, then its owner moves it from the graveyard.
    byHand(g, { type: 'move', seat: 0, iids: [chief], to: 'battlefield' });
    byHand(g, { type: 'move', seat: 0, iids: [chief], to: 'graveyard' });
    // The engine asks about 903.9a itself.
    if (g.question?.kind === 'may') g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.t.players[0].zones.command).toContain(chief);
    resolve(g);
    expect(life(g)).toBe(42);
    expect(g.replayed()).toEqual(g.t);
  });

  it('"dies or is put into the command zone, if it had +1/+1 counters": that many counters, from what it last was (603.10a)', () => {
    const had: TriggerEvent['on'] extends string ? { quantifier: 'a'; types: string[]; controller: 'you'; hasCounter: string } : never = { quantifier: 'a', types: ['creature'], controller: 'you', hasCounter: '+1/+1' };
    const REY = record('Watcher', {
      kind: 'triggered', optional: true,
      event: { on: 'any_of', events: [{ on: 'dies', what: had }, { on: 'put_into_command_zone', what: had, from: 'battlefield' }] },
      effects: [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: { counters: '+1/+1', on: { quantifier: 'that' } } }],
    });
    const g = new LiveTable(CARDS, [['Watcher', 'Chief', 'Bear']], { Watcher: REY }).put(0, 'Watcher', 'Chief', 'Bear');
    const [chief] = g.field('Chief');
    const [bear] = g.field('Bear');
    makeCommander(g, chief);
    g.act({ kind: 'start' });
    byHand(g, { type: 'counter', seat: 0, iid: chief, kind: '+1/+1', delta: 3 });
    // 903.9b: it goes to the command zone instead of somewhere else; it left the battlefield with three counters.
    byHand(g, { type: 'move', seat: 0, iids: [chief], to: 'command' });
    expect(g.stackNames()).toEqual(['Watcher']);
    if (g.question?.kind === 'choose_objects') g.act({ kind: 'answer', seat: 0, answer: [bear] });
    g.act({ kind: 'pass', seat: 0 });
    if (g.question?.kind === 'may') g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.t.cards[bear].counters['+1/+1']).toBe(3);
    // A creature with no counters going there doesn't trigger it.
    byHand(g, { type: 'move', seat: 0, iids: [chief], to: 'battlefield' });
    byHand(g, { type: 'move', seat: 0, iids: [chief], to: 'command' });
    expect(g.stackNames()).toEqual([]);
  });
});

describe('damage dealt to it: combat or not', () => {
  it('"whenever this is dealt noncombat damage, … that many": a spell\'s damage counts, combat damage does not', () => {
    const HOARD = listens('Wyrm', { on: 'dealt_damage', what: { quantifier: 'this' }, combat: false }, { ref: 'that_much' });
    const g = new LiveTable(CARDS, [['Wyrm', 'Zap', 'Forest']], { Wyrm: HOARD }).put(0, 'Wyrm', 'Forest').act({ kind: 'start' });
    const [wyrm] = g.field('Wyrm');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ iid: wyrm }] }, pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    resolve(g);
    expect(life(g)).toBe(43);
    const info = { controller: 0, typeLine: 'Creature — Dragon', iid: wyrm };
    const te: TriggerEvent = { on: 'dealt_damage', what: { quantifier: 'this' }, combat: false };
    expect(matches(te, { kind: 'damage', source: { controller: 1, typeLine: 'Creature' }, combat: true, amount: 2, toObj: info }, { iid: wyrm, controller: 0 })).toBe(false);
    expect(matches({ ...te, combat: true }, { kind: 'damage', source: { controller: 1, typeLine: 'Creature' }, combat: true, amount: 2, toObj: info }, { iid: wyrm, controller: 0 })).toBe(true);
  });
});

describe('a player searches their library (701.19)', () => {
  const OWL = listens('Watcher', { on: 'searches_library', who: 'opponent' });

  it('"whenever an opponent searches their library": their search, not yours', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Seek'], ['Seek']], { Watcher: OWL }).put(0, 'Watcher').act({ kind: 'start' });
    // Your own search: nothing.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Seek') });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.question).toMatchObject({ kind: 'search', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: [g.question!.kind === 'search' ? g.question.among[0] : ''] });
    expect(g.stackNames()).toEqual([]);
    // The opponent's: it triggers.
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Seek', 1) });
    g.act({ kind: 'pass', seat: 1 }).act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'search', seat: 1 });
    g.act({ kind: 'answer', seat: 1, answer: [] });
    expect(g.stackNames()).toEqual(['Watcher']);
    resolve(g);
    expect(life(g)).toBe(41);
  });
});

describe('attacks and isn\'t blocked (509.1h)', () => {
  const MASTER = record('Master', { kind: 'triggered', event: { on: 'becomes_unblocked', what: { quantifier: 'this' }, attacking: 'player' }, effects: [{ kind: 'set_life', who: 'that_player', amount: 1 }] });

  it('triggers as blockers are declared with none for it: that player\'s life becomes 1', () => {
    const g = new LiveTable(CARDS, [['Master'], ['Wall']], { Master: MASTER }).put(0, 'Master').put(1, 'Wall').act({ kind: 'start' });
    const [master] = g.field('Master');
    passUntil(g, 'declare_attackers');
    g.act({ kind: 'answer', seat: 0, answer: [master] });
    expect(g.stackNames()).toEqual([]); // not on attacking
    passUntil(g, 'declare_blockers');
    g.act({ kind: 'answer', seat: 1, answer: [] });
    expect(g.t.step).toBe('declare_blockers');
    expect(g.stackNames()).toEqual(['Master']);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(life(g, 1)).toBe(1);
  });

  it('blocked: no trigger', () => {
    const g = new LiveTable(CARDS, [['Master'], ['Wall']], { Master: MASTER }).put(0, 'Master').put(1, 'Wall').act({ kind: 'start' });
    passUntil(g, 'declare_attackers');
    g.act({ kind: 'answer', seat: 0, answer: g.field('Master') });
    passUntil(g, 'declare_blockers');
    g.act({ kind: 'answer', seat: 1, answer: g.field('Wall', 1) });
    expect(g.stackNames()).toEqual([]);
  });
});

describe('"one or more … attack a player": once for each player attacked', () => {
  const SHOP = listens('Watcher', { on: 'attacks', what: { quantifier: 'one_or_more', types: ['creature'], notSubtypes: ['Toy'], controller: 'you' }, target: 'player', perPlayerAttacked: true });

  it('two players attacked by non-Toys: two triggers; a Toy alone at a third player: none for them', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Bear', 'Giant', 'Wolf', 'Toy'], [], [], []], { Watcher: SHOP }).put(0, 'Watcher', 'Bear', 'Giant', 'Wolf', 'Toy').act({ kind: 'start' });
    const [bear] = g.field('Bear'), [giant] = g.field('Giant'), [wolf] = g.field('Wolf'), [toy] = g.field('Toy');
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }, { iid: giant, defender: 1 }, { iid: wolf, defender: 2 }, { iid: toy, defender: 3 }] });
    expect(g.stackNames()).toEqual(['Watcher', 'Watcher']);
  });
});

describe('enters from anywhere other than a hand', () => {
  const LOST = listens('Watcher', { on: 'enters', what: { quantifier: 'a', types: ['land'], controller: 'you' }, notFrom: 'hand' });

  it('a land played from the hand doesn\'t trigger it; one put there from a graveyard does', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Forest', 'Grove']], { Watcher: LOST }).put(0, 'Watcher').act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(g.stackNames()).toEqual([]);
    const grove = g.hand('Grove');
    byHand(g, { type: 'move', seat: 0, iids: [grove], to: 'graveyard' });
    byHand(g, { type: 'move', seat: 0, iids: [grove], to: 'battlefield' });
    expect(g.stackNames()).toEqual(['Watcher']);
  });
});

describe('a mana ability resolves; the mana it made', () => {
  // "Each creature you control has 'Whenever a mana ability of this creature resolves, put a number of +1/+1
  // counters on it equal to the amount of mana this creature produced. This ability triggers only once each turn.'"
  const WARLORD = record('Watcher', { kind: 'static', effect: { kind: 'grant_all', layer: '6', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, keywords: [], abilities: [
    { kind: 'triggered', oncePerTurn: true, event: { on: 'mana_ability_resolves', what: { quantifier: 'this' } }, effects: [{ kind: 'add_counters', what: { quantifier: 'this' }, counter: '+1/+1', amount: { ref: 'mana_produced' } }] },
  ] } });

  it('a creature tapped for two mana gets two counters, once a turn; a land\'s mana ability isn\'t a creature\'s', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Sprite', 'Forest']], { Watcher: WARLORD }).put(0, 'Watcher', 'Sprite', 'Forest').act({ kind: 'start' });
    const [sprite] = g.field('Sprite');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    expect(g.stackNames()).toEqual([]);
    g.act({ kind: 'activate', seat: 0, iid: sprite, index: 0 });
    expect(g.stackNames()).toEqual(['Sprite']);
    resolve(g);
    expect(g.t.cards[sprite].counters['+1/+1']).toBe(2);
    // Untapped by hand and tapped again this turn: only once each turn.
    byHand(g, { type: 'tap', seat: 0, iids: [sprite], tapped: false });
    g.act({ kind: 'activate', seat: 0, iid: sprite, index: 0 });
    expect(g.stackNames()).toEqual([]);
  });
});

describe('"attacks while …": checked only as it triggers', () => {
  const WARG = record('Wolf', {
    kind: 'triggered', conditionOnTrigger: true, event: { on: 'attacks', what: { quantifier: 'this' } },
    condition: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['creature'], stat: { stat: 'power', op: '>=', value: 4 } }, atLeast: 1 },
    effects: [gain(1)],
  });

  it('the big creature leaves before it resolves: it still resolves; with none as it attacks, it never triggers', () => {
    const g = new LiveTable(CARDS, [['Wolf', 'Giant']], { Wolf: WARG }).put(0, 'Wolf', 'Giant').act({ kind: 'start' });
    const [wolf] = g.field('Wolf');
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: wolf, defender: -1 }] });
    expect(g.stackNames()).toEqual(['Wolf']);
    byHand(g, { type: 'move', seat: 0, iids: g.field('Giant'), to: 'graveyard' });
    resolve(g);
    expect(life(g)).toBe(41);

    const h = new LiveTable(CARDS, [['Wolf', 'Bear']], { Wolf: WARG }).put(0, 'Wolf', 'Bear').act({ kind: 'start' });
    h.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: h.field('Wolf')[0], defender: -1 }] });
    expect(h.stackNames()).toEqual([]);
  });
});

describe('"during the declare attackers step" (a condition on the step)', () => {
  const POST = listens('Post', { on: 'enters', what: { quantifier: 'this' } }, 1, { condition: { kind: 'step', step: 'declare_attackers' } });

  it('entering in a main phase: nothing; entering once attackers are declared: it triggers', () => {
    const g = new LiveTable(CARDS, [['Post', 'Post', 'Drummer']], { Post: POST }).put(0, 'Drummer').act({ kind: 'start' });
    const [a, b] = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Post');
    byHand(g, { type: 'move', seat: 0, iids: [a], to: 'battlefield' });
    expect(g.stackNames()).toEqual([]);
    // (The Drummer's own attack trigger keeps the step open.)
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Drummer')[0], defender: -1 }] });
    expect(g.t.step).toBe('declare_attackers');
    byHand(g, { type: 'move', seat: 0, iids: [b], to: 'battlefield' });
    expect(g.stackNames()).toEqual(['Drummer', 'Post']);
    g.act({ kind: 'pass', seat: 0 });
    expect(life(g)).toBe(41);
  });
});

describe('mana from a kind of permanent spent to cast a spell', () => {
  // "Whenever you cast a spell, if mana from a Treasure was spent to cast it, you gain 1 life."
  const SMAUG = listens('Watcher', { on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell', manaSpentFrom: { quantifier: 'a', subtypes: ['Treasure'] } } });

  it('paid with a Treasure: it triggers; paid with a Forest: it doesn\'t', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Trinket', 'Forest', 'Zap', 'Zap', 'Bear']], { Watcher: SMAUG }).put(0, 'Watcher', 'Trinket', 'Forest', 'Bear').act({ kind: 'start' });
    const [bear] = g.field('Bear');
    const zaps = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Zap');
    g.act({ kind: 'cast', seat: 0, iid: zaps[0], targets: { t0: [{ iid: bear }] }, pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Zap']);
    resolve(g);
    g.act({ kind: 'cast', seat: 0, iid: zaps[1], targets: { t0: [{ iid: g.field('Watcher')[0] }] }, pay: { sources: [{ iid: g.field('Trinket')[0], index: 0, color: 'G' }] } });
    expect(g.stackNames()).toEqual(['Zap', 'Watcher']);
    expect(g.snap.notes.join(' ')).not.toMatch(/can't tell/);
  });

  it('the Treasure\'s mana floated first, then the spell was cast from the pool: still known', () => {
    const g = new LiveTable(CARDS, [['Watcher', 'Trinket', 'Zap', 'Bear']], { Watcher: SMAUG }).put(0, 'Watcher', 'Trinket', 'Bear').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Trinket')[0], index: 0, color: 'G' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ iid: g.field('Bear')[0] }] } });
    expect(g.stackNames()).toEqual(['Zap', 'Watcher']);
  });

  it('"the first spell you cast each turn that mana from a Treasure was spent to cast": only the first such spell', () => {
    const FIRST = listens('Watcher', { on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell', nthThisTurn: 1, manaSpentFrom: { quantifier: 'a', subtypes: ['Treasure'] } } });
    const g = new LiveTable(CARDS, [['Watcher', 'Trinket', 'Trinket', 'Forest', 'Zap', 'Zap', 'Zap', 'Bear']], { Watcher: FIRST }).put(0, 'Watcher', 'Trinket', 'Trinket', 'Forest', 'Bear').act({ kind: 'start' });
    const zaps = g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Zap');
    const [bear] = g.field('Bear');
    const [t1, t2] = g.field('Trinket');
    // A Forest-paid spell first: it isn't "such a spell", so the next Treasure-paid one is still the first.
    g.act({ kind: 'cast', seat: 0, iid: zaps[0], targets: { t0: [{ iid: bear }] }, pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Zap']);
    resolve(g);
    g.act({ kind: 'cast', seat: 0, iid: zaps[1], targets: { t0: [{ iid: g.field('Watcher')[0] }] }, pay: { sources: [{ iid: t1, index: 0, color: 'G' }] } });
    expect(g.stackNames()).toEqual(['Zap', 'Watcher']);
    resolve(g);
    g.act({ kind: 'cast', seat: 0, iid: zaps[2], targets: { t0: [{ iid: g.field('Watcher')[0] }] }, pay: { sources: [{ iid: t2, index: 0, color: 'G' }] } });
    expect(g.stackNames()).toEqual(['Zap']);
  });

  it('"when that mana is spent to cast a creature spell": the mana ability\'s rider triggers for a creature spell only', () => {
    const PATH = record('Grove', { kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }], effects: [
      { kind: 'add_mana', produces: ['{G}'] },
      { kind: 'delayed', event: { on: 'mana_spent', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } }, effects: [gain(1)] },
    ] });
    const g = new LiveTable(CARDS, [['Grove', 'Grove', 'Forest', 'Bear', 'Zap']], { Grove: PATH }).put(0, 'Grove', 'Grove', 'Forest').act({ kind: 'start' });
    const [g1, g2] = g.field('Grove');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { sources: [{ iid: g1, index: 0 }, { iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.stackNames()).toEqual(['Bear', 'Grove']);
    resolve(g);
    expect(life(g)).toBe(41);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ iid: g.field('Bear')[0] }] }, pay: { sources: [{ iid: g2, index: 0 }] } });
    expect(g.stackNames()).toEqual(['Zap']);
  });
});
