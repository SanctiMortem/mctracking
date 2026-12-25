/**
 * What the computer spends its turn on (rules/ai/turn.ts, threats.ts and their hooks in player.ts): the set of plays and
 * their order, mana kept for an instant, which removal at what, what not to cast. Made-up cards with their records.
 */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import { answerGrade, engineWorth, losesLater } from '@/rules/ai/threats';
import { turnPlans, type Play } from '@/rules/ai/turn';
import type { RulesAction } from '@/rules/engine/live';
import type { Ability, CardBehaviour, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { rec, spell, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const target = (more: Partial<ObjectSpec> = {}): ObjectSpec => ({ quantifier: 'target', ...more });
const creature = target({ types: ['creature'] });
const landfall = (effects: Effect[]): Ability => ({ kind: 'triggered', event: { on: 'landfall', who: 'you' }, effects });

const CARDS: Record<string, CardSpec> = {
  'Seed Snake': ['Creature — Snake', '', ['2', '1'], 2, '{1}{G}'],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{G}'],
  Giant: ['Creature — Giant', '', ['7', '7'], 7, '{6}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Small Ray': ['Instant', '', undefined, 1, '{G}'],
  'Final Word': ['Instant', '', undefined, 1, '{G}'],
  'Toll Doom': ['Sorcery', '', undefined, 1, '{G}'],
  'Last Hour': ['Instant', '', undefined, 1, '{G}'],
  'Rush Field': ['Enchantment', '', undefined, 1, '{G}'],
  'Fog Frog': ['Creature — Frog', '', ['1', '1'], 1, '{G}'],
  'Blood Altar': ['Artifact', '', undefined, 3, '{3}'],
  'Card Beast': ['Creature — Beast', '', ['3', '3'], 3, '{2}{G}'],
  'Dread Queen': ['Creature — Praetor', '', ['4', '7'], 7, '{6}{G}'],
  'Wide Wurm': ['Creature — Wurm', '', ['15', '15'], 11, '{10}{G}'],
  'Sky Terror': ['Creature — Dragon', '', ['5', '4'], 5, '{4}{G}'],
  Brawl: ['Sorcery', '', undefined, 1, '{G}'],
  Hexer: ['Instant', '', undefined, 1, '{G}'],
  'Stone Idol': ['Creature — Golem', '', ['3', '3'], 3, '{3}'],
  'Shield All': ['Instant', '', undefined, 2, '{1}{G}'],
};
const RECS: Record<string, CardBehaviour> = {
  // Whenever a land enters under your control, add one mana of any colour.
  'Seed Snake': rec('Seed Snake', [landfall([{ kind: 'add_mana', produces: [], amount: 1, choice: 'any_color' } as Effect])]),
  Elf: rec('Elf', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}'] } as Effect], isManaAbility: true }]),
  'Small Ray': spell('Small Ray', [{ kind: 'damage', to: creature, amount: 3 }]),
  'Final Word': spell('Final Word', [{ kind: 'exile', what: creature }]),
  // Destroy target creature; you lose life equal to its toughness.
  'Toll Doom': spell('Toll Doom', [{ kind: 'destroy', what: creature }, { kind: 'lose_life', who: 'you', amount: { stat: 'toughness', of: { quantifier: 'that' } } } as Effect]),
  // Take an extra turn; at its end you lose the game.
  'Last Hour': spell('Last Hour', [{ kind: 'extra_turn', who: 'you' }, { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'that_turn' }, effects: [{ kind: 'lose_game', who: 'you' }] } as Effect]),
  // All creatures have haste.
  'Rush Field': rec('Rush Field', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'] }, keywords: ['haste'], layer: '6' } } as Ability]),
  // Sacrifice this: prevent all combat damage this turn.
  'Fog Frog': rec('Fog Frog', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'prevent_damage', amount: 'all', combatOnly: true, duration: 'end_of_turn' }], isManaAbility: false }]),
  // Sacrifice a creature: add {C}{C}.
  'Blood Altar': rec('Blood Altar', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'add_mana', produces: ['{C}', '{C}'] } as Effect], isManaAbility: true }]),
  // Creatures your opponents control get -2/-2.
  'Dread Queen': rec('Dread Queen', [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' }, power: -2, toughness: -2, layer: '7c' } } as Ability]),
  // Target creature you control fights target creature an opponent controls.
  Brawl: spell('Brawl', [{ kind: 'fight', a: target({ types: ['creature'], controller: 'you' }), b: target({ types: ['creature'], controller: 'opponent' }) }]),
  // Target creature gains hexproof until end of turn.
  Hexer: spell('Hexer', [{ kind: 'grant', what: creature, keywords: ['hexproof'], duration: 'end_of_turn' }]),
  // Whenever another creature enters under your control, this deals damage equal to that creature's power to any target.
  'Sky Terror': rec('Sky Terror', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'damage', to: 'any_target', amount: { stat: 'power', of: { quantifier: 'that' } } } as Effect] } as Ability]),
  'Stone Idol': rec('Stone Idol', [{ kind: 'keyword', name: 'indestructible' }]),
  // Permanents you control gain hexproof and indestructible until end of turn.
  'Shield All': spell('Shield All', [{ kind: 'grant', what: { quantifier: 'each', noun: 'permanent', controller: 'you' }, keywords: ['hexproof', 'indestructible'], duration: 'end_of_turn' }]),
};
const F = (n: number) => Array<string>(n).fill('Forest');
/** Hands and fields by seat; the cards in play are taken from the hand they were dealt in. */
function game(hand: string[], field: string[], theirs: string[] = [], life?: [number, number]): LiveTable {
  const g = table(CARDS, [[...field, ...hand], theirs], RECS);
  if (field.length) g.put(0, ...field);
  if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  if (life) g.t = { ...g.t, players: g.t.players.map((p, i) => ({ ...p, life: life[i] })) };
  return g;
}
const ai = (g: LiveTable) => new AiPlayer(0, g.behaviourOf);
const decide = (g: LiveTable, p = ai(g)) => p.decide(viewFor(g.t, 0));

describe('turn.ts: the set of plays and their order', () => {
  const p = (id: string, cost: number, worth: number, more: Partial<Play> = {}): Play => ({ id, cost, worth, ...more });
  const top = (plays: Play[], mana: number, next = mana + 1, land: { mana: number } | null = null) => turnPlans({ plays, mana, next, land })[0];

  it('two spells that use all the mana before one that wastes some', () => {
    expect(top([p('three', 3, 4), p('two', 2, 3), p('also two', 2, 3)], 4).order.sort()).toEqual(['also two', 'two']);
  });
  it('a rock that pays for itself first, then the spell it makes possible', () => {
    expect(top([p('rock', 1, 3, { mana: 2, ramp: 2 }), p('big', 4, 6, { short: true })], 3).order).toEqual(['rock', 'big']);
  });
  it('what the land feeds comes before the land, and its mana pays for the next spell', () => {
    expect(top([p('snake', 2, 3, { feeds: { on: 'land', worth: 0, mana: 1 } }), p('three', 3, 3.5)], 3, 4, { mana: 1 }).order).toEqual(['snake', 'land', 'three']);
  });
  it('the spell that makes the others cheaper goes first', () => {
    expect(top([p('a', 3, 4), p('cutter', 2, 2, { cuts: { ids: ['a'], by: 1 } })], 4).order).toEqual(['cutter', 'a']);
  });
  it('mana is kept for an instant worth more than the marginal spell, and not for one worth less', () => {
    expect(top([p('small', 2, 2)].concat(p('shield', 2, 7, { hold: true })), 3)).toMatchObject({ order: [], hold: ['shield'] });
    expect(top([p('small', 2, 5)].concat(p('shield', 2, 1, { hold: true })), 3)).toMatchObject({ order: ['small'], hold: [] });
  });
});

describe('threats.ts: engines and answers', () => {
  it('a permanent that draws a card every turn is worth far more than a vanilla one; an enters trigger is no engine', () => {
    expect(engineWorth(rec('x', [{ kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'your' }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]))).toBeGreaterThanOrEqual(3);
    expect(engineWorth(rec('y', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]))).toBe(0);
  });
  it('three damage is a narrower answer than exile', () => {
    expect(answerGrade([{ kind: 'damage', to: creature, amount: 3 }])).toBeLessThan(answerGrade([{ kind: 'exile', what: creature }]));
  });
  it('knows an extra turn that ends in losing', () => {
    expect(losesLater([{ kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'lose_game', who: 'you' }] } as Effect])).toBe(true);
  });
});

describe('the computer', () => {
  it('casts the landfall creature before its land', () => {
    const g = game(['Seed Snake', 'Forest', 'Card Beast'], F(3));
    expect(decide(g)).toMatchObject({ kind: 'cast', iid: g.hand('Seed Snake') });
  });
  it('plays the land first when nothing is fed by it', () => {
    const g = game(['Bear', 'Forest'], F(3));
    expect(decide(g)).toMatchObject({ kind: 'play_land' });
  });
  it('uses the lesser answer on what both can kill', () => {
    const g = game(['Final Word', 'Small Ray'], F(1), ['Bear', 'Bear']);
    expect(decide(g)).toMatchObject({ kind: 'cast', iid: g.hand('Small Ray') });
  });
  it('keeps the unconditional answer from a mana elf, and spends it on a giant', () => {
    expect(decide(game(['Final Word'], F(1), ['Elf']))).not.toMatchObject({ kind: 'cast' });
    // (Bot council: an instant for a plain body waits, its mana kept, and is cast by the end of the other turn.)
    const g = game(['Final Word'], F(1), ['Giant']), p = ai(g), giant = g.field('Giant', 1)[0];
    g.act({ kind: 'pass_level', seat: 0, level: 'computer' });
    expect(decide(g, p)).not.toMatchObject({ kind: 'cast' });
    expect(p.reserved).toMatchObject({ cards: [g.hand('Final Word')] });
    for (let i = 0; i < 40 && g.t.turn < 3 && g.t.players[1].zones.battlefield.includes(giant); i++) {
      const a = p.decide(viewFor(g.t, 0)), q = g.question;
      g.act(a ?? (q ? { kind: 'answer', seat: 1, answer: q.kind === 'choose_objects' ? [] : 0 } : { kind: 'pass', seat: 1 }));
    }
    expect(g.t.players[1].zones.battlefield).not.toContain(giant);
  });
  it('never pays more life than it has for a removal spell', () => {
    expect(decide(game(['Toll Doom'], F(1), ['Giant'], [6, 40]))).not.toMatchObject({ kind: 'cast' });
    expect(decide(game(['Toll Doom'], F(1), ['Giant'], [30, 40]))).toMatchObject({ kind: 'cast' });
  });
  it('takes no extra turn that would only lose the game', () => {
    expect(decide(game(['Last Hour'], [...F(1), 'Bear'], [], [40, 30]))).not.toMatchObject({ kind: 'cast' });
  });
  it('gives nobody haste when only they gain by it', () => {
    expect(decide(game(['Rush Field'], F(1), ['Ogre']))).not.toMatchObject({ kind: 'cast' });
  });
  it('facing a lethal attack, the fog creature comes before a body that does not stop it', () => {
    const g = game(['Fog Frog', 'Card Beast'], F(3), ['Giant', 'Giant'], [7, 40]);
    expect(decide(g)).toMatchObject({ kind: 'cast', iid: g.hand('Fog Frog') });
  });
  it('an altar with nothing to sacrifice is no mana: the creature first', () => {
    const g = game(['Blood Altar', 'Card Beast'], F(3));
    expect(decide(g)).toMatchObject({ kind: 'cast', iid: g.hand('Card Beast') });
  });
  it('ahead on the board it keeps the mana for the spell that saves it, and says so', () => {
    const g = game(['Shield All', 'Bear'], [...F(3), 'Giant', 'Giant', 'Ogre'], F(5));
    const p = ai(g);
    expect(decide(g, p)).not.toMatchObject({ kind: 'cast' });
    expect(p.reserved).toMatchObject({ mana: 2, cards: [g.hand('Shield All')] });
  });
  it('burn does not go to an indestructible creature', () => {
    expect(decide(game(['Small Ray'], F(1), ['Stone Idol']))).not.toMatchObject({ kind: 'cast' });
  });
  it('a spell that protects one creature waits for something to protect it from', () => {
    expect(decide(game(['Hexer'], [...F(1), 'Ogre'], ['Bear']))).not.toMatchObject({ kind: 'cast' });
  });
  it('a creature put in from the hand: the one that stops the attack, not the biggest', () => {
    const g = game(['Wide Wurm', 'Dread Queen'], F(3), ['Bear', 'Bear', 'Bear', 'Bear'], [6, 40]);
    const q = { kind: 'choose_objects', seat: 0, among: [g.hand('Wide Wurm'), g.hand('Dread Queen')], min: 0, max: 1, text: 'put a creature card from your hand onto the battlefield' } as never;
    expect(ai(g).answer(viewFor(g.t, 0), q, g.snap)).toEqual([g.hand('Dread Queen')]);
  });
  it('cards going back on top: the one it can use next ends on top', () => {
    const g = game(['Wide Wurm', 'Card Beast', 'Forest'], F(3));
    const [wurm, beast] = [g.hand('Wide Wurm'), g.hand('Card Beast')];
    const q = { kind: 'order_items', seat: 0, top: true, items: [{ id: wurm, label: 'a' }, { id: beast, label: 'b' }], text: 'order' } as never;
    expect(ai(g).answer(viewFor(g.t, 0), q, g.snap)).toEqual([beast, wurm]);
  });
  it('a creature that would die as it arrives is kept', () => {
    expect(decide(game(['Bear'], F(2), ['Dread Queen']))).not.toMatchObject({ kind: 'cast' });
    expect(decide(game(['Card Beast'], F(3), ['Dread Queen']))).toMatchObject({ kind: 'cast' });
  });
  it("a trigger's damage counted from the creature that entered goes where it kills, else to the player", () => {
    const at = (theirs: string[]) => {
      const g = game(['Bear'], [...F(2), 'Sky Terror'], theirs);
      const p = ai(g);
      for (let i = 0; i < 12; i++) {
        const a = p.decide(viewFor(g.t, 0));
        if (g.snap.pending?.kind === 'targets') return (a as Extract<RulesAction, { kind: 'answer' }>).answer;
        g.act(a ?? { kind: 'pass', seat: g.snap.stack.priority ?? 0 });
      }
      return 'no question';
    };
    expect(at(['Giant', 'Ogre'])).toEqual(['p1']);
    expect(String(at(['Giant', 'Elf']))).toMatch(/^c\d+$/);
  });
  it('an optional trigger that keeps coming back is declined in the end', () => {
    const g = game(['Bear'], F(2));
    const p = ai(g);
    const q = { kind: 'may', seat: 0, text: 'Return it to the battlefield?' } as never;
    const said = Array.from({ length: 70 }, () => p.answer(viewFor(g.t, 0), q, g.snap));
    expect(said[0]).toBe(true);
    expect(said[69]).toBe(false);
  });
  it('a fight is chosen as a pair: the creature that kills and lives; no even trade of a card for nothing', () => {
    const g = game(['Brawl'], [...F(1), 'Giant', 'Bear'], ['Ogre', 'Elf']);
    const p = ai(g);
    const said: unknown[] = [];
    for (let i = 0; i < 4; i++) {
      const a = p.decide(viewFor(g.t, 0));
      if (a?.kind === 'answer') said.push(a.answer);
      if (!a || a.kind === 'pass') break;
      g.act(a);
    }
    expect(said.slice(0, 2)).toEqual([g.field('Giant'), g.t.players[1].zones.battlefield.concat(g.t.players[1].zones.graveyard).filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Ogre')]);
    expect(decide(game(['Brawl'], [...F(1), 'Ogre'], ['Ogre']))).not.toMatchObject({ kind: 'cast' });
  });
});

describe('the merged player', () => {
  // The first of these to attack each turn: untap the team, another combat. (Position G-41: the lethal play before the bigger card.)
  const FURY = rec('War Fury', [{ kind: 'triggered', event: { on: 'attack_declared', who: 'you' }, firstTimeEachTurn: true, effects: [{ kind: 'untap', what: { quantifier: 'each', types: ['creature'], controller: 'you' } }, { kind: 'extra_combat' }] } as unknown as Ability]);
  const cards: Record<string, CardSpec> = { ...CARDS, 'War Fury': ['Creature — Barbarian', '', ['2', '2'], 5, '{4}{G}'], 'Heart Trap': ['Enchantment', '', undefined, 4, '{3}{G}'], Boss: ['Creature — Elf', '', ['6', '6'], 4, '{3}{G}'], Denial: ['Instant', '', undefined, 1, '{G}'], Growth: ['Sorcery', '', undefined, 1, '{G}'] };
  // At the beginning of your upkeep, if an opponent controls three or more creatures, draw five cards.
  const TRAP = rec('Heart Trap', [{ kind: 'triggered', event: { on: 'step', step: 'upkeep', whose: 'your' }, condition: { kind: 'controls', who: 'any_opponent', what: { quantifier: 'a', types: ['creature'] }, atLeast: 3 }, effects: [{ kind: 'draw', who: 'you', amount: 5 }] } as unknown as Ability]);
  const recs = { ...RECS, 'War Fury': FURY, 'Heart Trap': TRAP, Denial: spell('Denial', [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }]), Growth: spell('Growth', [{ kind: 'draw', who: 'you', amount: 1 }]) };
  const at = (hand: string[], field: string[], theirs: string[], life: number) => {
    const g = table(cards, [[...field, ...hand], theirs], recs);
    g.put(0, ...field); if (theirs.length) g.put(1, ...theirs);
    g.act({ kind: 'start', flow: 'auto' });
    g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 1 ? { ...p, life } : p)) };
    return g;
  };
  const plan = (cardsOf: { name: string; role: 'engine' | 'payoff'; priority: number }[], more: object = {}) => ({ version: 2, strategy: 'x', role: 'midrange', combos: [], threats: [], fetch: [], commander: 'early', deaths: [], mulligan: { lands: [2, 5], needs: [], keep: [] }, cards: cardsOf, rules: [], targets: [], ...more }) as never;
  const why = (g: LiveTable, pl: unknown = null) => { const p = new AiPlayer(0, g.behaviourOf, { plan: pl as never }); const a = p.decide(viewFor(g.t, 0)); return [a?.kind === 'cast' ? g.t.defs[g.t.cards[a.iid].defId].name : a?.kind, p.why]; };

  it('the permanent that makes this attack kill is cast before a bigger one, whatever the plan prefers', () => {
    const field = [...F(5), 'Giant'];
    expect(why(at(['War Fury', 'Sky Terror'], field, [], 40))[0]).toBe('Sky Terror');
    expect(why(at(['War Fury', 'Sky Terror'], field, [], 14))).toEqual(['War Fury', expect.stringMatching(/the attack kills with it/)]);
    expect(why(at(['War Fury', 'Sky Terror'], field, [], 14), plan([{ name: 'Sky Terror', role: 'payoff', priority: 10 }]))[0]).toBe('War Fury');
  });
  it('weighing "would this win now" never asks itself again: a hand of four such cards took minutes', () => {
    // {T}: draw a card. Its worth at home is asked when it could attack, and what an altar's mana buys is asked then.
    const more = { ...recs, Boss: rec('Boss', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'draw', who: 'you', amount: 1 }], isManaAbility: false } as Ability]) };
    const field = [...F(5), 'Blood Altar', 'Boss', 'Ogre', 'Elf'];
    const g = table(cards, [[...field, 'War Fury', 'War Fury', 'War Fury', 'War Fury', 'Giant'], ['Ogre']], more);
    g.put(0, ...field); g.put(1, 'Ogre');
    g.act({ kind: 'start', flow: 'auto' });
    g.t = { ...g.t, players: g.t.players.map((x) => (x.seat === 1 ? { ...x, life: 30 } : x)) };
    const p = new AiPlayer(0, g.behaviourOf) as unknown as { winsNow: (...a: unknown[]) => boolean; decide: AiPlayer['decide']; weighing: boolean };
    const own = p.winsNow.bind(p);
    let depth = 0, deepest = 0, asked = 0;
    p.winsNow = (...a) => { asked++; deepest = Math.max(deepest, ++depth); try { return own(...a); } finally { depth--; } };
    expect(p.decide(viewFor(g.t, 0))).not.toBeNull();
    expect(asked).toBeGreaterThan(0);
    expect(deepest).toBeLessThanOrEqual(2);
    expect(p.weighing).toBe(false);
  });
  it('the mana meant for something it cannot do goes to a spell', () => {
    // {T}: add {G}{G}: what it would make does not pay for itself, and with Forests alone there is no {B}{B}.
    const henge = rec('Dark Henge', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}', '{G}'] } as Effect], isManaAbility: true }, { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] } as Ability]);
    const g = table({ ...cards, 'Dark Henge': ['Artifact', '', undefined, 9, '{2}{B}{B}'] }, [[...F(4), 'Dark Henge', 'Bear', 'Card Beast'], []], { ...recs, 'Dark Henge': henge });
    g.put(0, ...F(4));
    g.act({ kind: 'start', flow: 'auto' });
    expect(why(g)[0]).toMatch(/Bear|Card Beast/);
  });
  it('an ability that is there next turn too does not keep a creature in hand turn after turn', () => {
    // {4}: create two 2/2s.
    const maker = rec('Maker', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{4}' }], effects: [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Cadet', power: '2', toughness: '2', colors: ['colorless'], types: ['creature'] } }], isManaAbility: false } as Ability]);
    const run = (n: number) => {
      const g = table({ ...cards, Maker: ['Enchantment', '', undefined, 3, '{2}{G}'] }, [[...F(n), 'Maker', 'Seed Snake', 'Card Beast'], []], { ...recs, Maker: maker });
      g.put(0, ...F(n), 'Maker');
      g.act({ kind: 'start', flow: 'auto' });
      return why(g)[0];
    };
    expect(run(4)).toMatch(/Seed Snake|Card Beast/);
  });
  it('a mana creature that came this turn is not tapped to be untapped by a land (302.6)', () => {
    // {T}: add {G}{G}{G}{G}. The land: {T}: untap target creature.
    const big = rec('Boss', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}', '{G}', '{G}', '{G}'] } as Effect], isManaAbility: true }]);
    const lodge = rec('Lodge', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'untap', what: creature }], isManaAbility: false } as Ability]);
    const first = (fresh: boolean) => {
      const g = table({ ...cards, Lodge: ['Land', '', undefined, 0] }, [['Lodge', 'Boss', fresh ? 'Ogre' : 'Giant'], []], { ...recs, Boss: big, Lodge: lodge });
      g.put(0, 'Lodge'); if (!fresh) g.put(0, 'Boss');
      g.act({ kind: 'start', flow: 'auto' });
      if (fresh) g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Boss', 0)], to: 'battlefield' }] });
      const p = new AiPlayer(0, g.behaviourOf), a = p.decide(viewFor(g.t, 0));
      return a?.kind === 'activate' ? g.t.defs[g.t.cards[a.iid].defId].name : null;
    };
    expect(first(false)).toBe('Boss');
    expect(first(true)).toBeNull();
  });
  it('a permanent that became an Equipment stays on the creature it is on', () => {
    // {3}: attach this to target creature you control, without the word equip.
    const flame = rec('Flame', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{3}' }], effects: [{ kind: 'attach', what: { quantifier: 'this' }, to: target({ types: ['creature'], controller: 'you' }) }], isManaAbility: false, timing: 'sorcery' } as Ability, { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped' }, power: 3, toughness: 3, layer: '7c' } } as Ability]);
    const g = table({ ...cards, Flame: ['Artifact — Equipment', '', undefined, 4, '{4}'] }, [[...F(3), 'Flame', 'Ogre'], []], { ...recs, Flame: flame });
    g.put(0, ...F(3), 'Flame', 'Ogre');
    g.act({ kind: 'start', flow: 'auto' });
    expect(why(g)[0]).toBe('activate');
    const [flameId] = g.field('Flame'), [ogre] = g.field('Ogre');
    g.t = { ...g.t, cards: { ...g.t.cards, [flameId]: { ...g.t.cards[flameId], attachedTo: ogre } } };
    expect(why(g)[0]).toBe('pass');
  });
  it('kicked, with every mode: the player who gains the life is itself, and gains it (S-11)', () => {
    const boon = rec('Boon', [{ kind: 'spell', effects: [{ kind: 'choose_modes', min: 2, max: 2, modes: [[{ kind: 'gain_life', who: 'target_player', amount: { aggregate: 'greatest', stat: 'power', among: { quantifier: 'each', types: ['creature'], controller: 'target_player' } } }], [{ kind: 'fight', a: target({ types: ['creature'], controller: 'you' }), b: target({ types: ['creature'], controller: 'opponent' }) }]] }] } as unknown as Ability]);
    const g = table({ ...cards, Boon: ['Sorcery', '', undefined, 1, '{G}'] }, [['Forest', 'Giant', 'Boon'], ['Ogre']], { ...recs, Boon: boon });
    g.put(0, 'Forest', 'Giant'); g.put(1, 'Ogre');
    g.act({ kind: 'start', flow: 'auto' });
    const before = g.t.players.map((x) => x.life);
    const p = new AiPlayer(0, g.behaviourOf), q = new AiPlayer(1, g.behaviourOf);
    for (let i = 0; i < 14 && !g.field('Boon').length && !g.t.players[0].zones.graveyard.length; i++) {
      const seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0;
      const a = (seat ? q : p).decide(viewFor(g.t, seat));
      g.act(a ?? { kind: 'pass', seat });
    }
    expect(g.t.players.map((x, i) => x.life - before[i])).toEqual([7, 0]);
  });
  it('an enchantment whose condition is met already comes before a creature of the same cost; unmet, after it', () => {
    expect(why(at(['Heart Trap', 'Boss'], F(4), ['Elf', 'Elf', 'Elf'], 40))[0]).toBe('Heart Trap');
    expect(why(at(['Heart Trap', 'Boss'], F(4), [], 40))[0]).toBe('Boss');
  });
  it('a counterspell the plan holds is not spent on a spell that does little', () => {
    const g = at(['Growth'], F(1), ['Denial', 'Forest'], 40);
    g.t = { ...g.t };
    g.act({ kind: 'pass_level', seat: 1, level: 'respond' });
    g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 1 ? { ...p, zones: { ...p.zones, battlefield: p.zones.battlefield.filter((i) => g.t.defs[g.t.cards[i].defId].name !== 'Denial'), hand: [...p.zones.hand, ...p.zones.battlefield.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Denial')] } } : p)) };
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Growth') } as RulesAction);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1);
    const p = new AiPlayer(1, g.behaviourOf, { plan: plan([{ name: 'Denial', role: 'payoff', priority: 5 }], { rules: [{ kind: 'hold_for_response', card: 'Denial', other: null }] }) });
    expect(p.decide(viewFor(g.t, 1))).toEqual({ kind: 'pass', seat: 1 });
  });
});

describe('what the experts saw it do more than once', () => {
  const kicked = (n: number): Effect => ({ kind: 'search_library', who: 'you', what: { quantifier: 'a', count: n, noun: 'card', zone: 'library', controller: 'you', supertypes: ['basic'], types: ['land'] }, to: 'battlefield', shuffle: true } as unknown as Effect);
  const tapFor = (...produces: string[]): Ability => ({ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces } as Effect], isManaAbility: true } as Ability);
  const cards: Record<string, CardSpec> = {
    ...CARDS,
    'Old Growth': ['Sorcery', '', undefined, 3, '{2}{G}'],
    Chief: ['Creature — Elf', '', ['8', '8'], 4, '{3}{G}'],
    Hill: ['Land', '', undefined, 0, ''],
    Quarry: ['Land', '', undefined, 0, ''],
    'Red Drake': ['Creature — Dragon', '', ['5', '5'], 2, '{R}{R}'],
    Trinket: ['Artifact', '', undefined, 1, '{1}'],
    Grove: ['Land Creature — Forest Dryad', '', ['1', '1'], 0, ''],
    Elder: ['Creature — Treefolk', '', ['10', '10'], 6, '{5}{G}'],
    Lord: ['Creature — Treefolk', '', ['6', '6'], 5, '{4}{G}'],
  };
  const recs: Record<string, CardBehaviour> = {
    ...RECS,
    // Search for a basic land; two instead if a creature was sacrificed as its kicker.
    'Old Growth': rec('Old Growth', [{ kind: 'keyword', name: 'kicker', cost: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }] } as unknown as Ability, { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'kicked' }, then: [kicked(2)], else: [kicked(1)] }] } as Ability]),
    Hill: rec('Hill', [tapFor('{C}')]),
    Grove: rec('Grove', [tapFor('{G}')]),
    // One mana; or, for a mana, tapped and sacrificed: destroy target land.
    Quarry: rec('Quarry', [tapFor('{C}'), { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'destroy', what: target({ types: ['land'] }) }], isManaAbility: false } as Ability]),
  };
  const at = (hand: string[], field: string[], theirs: string[] = []) => {
    const g = table(cards, [[...field, ...hand], theirs], recs);
    g.put(0, ...field); if (theirs.length) g.put(1, ...theirs);
    g.act({ kind: 'start', flow: 'auto' });
    return g;
  };
  const name = (g: LiveTable, i: string) => g.t.defs[g.t.cards[i].defId].name;
  const play = (g: LiveTable) => { const p = new AiPlayer(0, g.behaviourOf); const a = p.decide(viewFor(g.t, 0)); return [a?.kind, a && 'iid' in a && a.iid ? name(g, a.iid) : null, p.why]; };

  it('a land search counts the land it finds without its kicker: the four-drop is cast on four mana', () => {
    expect(play(at(['Old Growth', 'Chief'], F(4))).slice(0, 2)).toEqual(['cast', 'Chief']);
  });
  it('a bigger spell whose colour nothing gives keeps no other spell in hand', () => {
    expect(play(at(['Red Drake', 'Bear'], F(2))).slice(0, 2)).toEqual(['cast', 'Bear']);
  });
  it('a land that destroys another costs its own mana next turn too: the big creature first', () => {
    expect(play(at(['Lord', 'Elf'], [...F(4), 'Quarry'], ['Forest', 'Hill'])).slice(0, 2)).toEqual(['cast', 'Lord']);
  });
  it('a land given up for mana is tapped for its own first', () => {
    const g = at(['Elder'], [...F(3), 'Grove', 'Blood Altar']);
    const p = new AiPlayer(0, g.behaviourOf), said: unknown[] = [];
    for (let i = 0; i < 8; i++) { const a = p.decide(viewFor(g.t, 0)); if (!a || a.kind === 'pass') break; said.push('iid' in a && a.iid ? `${a.kind} ${name(g, a.iid)}` : a.kind); g.act(a); }
    expect(said).toEqual(['activate Grove', 'activate Blood Altar', 'cast Elder']);
  });
  it('permanents to give up: the trinket and the spare creature before the lands', () => {
    const g = at([], [...F(3), 'Trinket', 'Elf', 'Blood Altar']);
    const p = new AiPlayer(0, g.behaviourOf);
    const mine = g.t.players[0].zones.battlefield;
    const out = p.answer(viewFor(g.t, 0), { kind: 'choose_objects', seat: 0, among: mine, min: 3, max: 3, text: 'Sacrifice three permanents' }, g.snap) as string[];
    expect(out.map((i) => name(g, i)).sort()).toEqual(['Blood Altar', 'Elf', 'Trinket']);
  });
});
