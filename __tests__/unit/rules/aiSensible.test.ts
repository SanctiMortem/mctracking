/**
 * Sensible play by the computer (rules/ai/), one describe per class found by reading computer-vs-computer traces
 * (PC-20 …): made-up cards with their records given directly, run through the real engine.
 */
import { apply } from '@/game/core';
import { viewFor } from '@/game/view';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { kw, printed, rec, spell, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const act = (costs: Cost[], effects: Effect[], more: Partial<Extract<Ability, { kind: 'activated' }>> = {}): Ability => ({ kind: 'activated', costs, effects, isManaAbility: false, ...more });
const mana = (produces: string[], costs: Cost[] = [{ kind: 'tap' }], more: Partial<Extract<Effect, { kind: 'add_mana' }>> = {}): Ability => ({ kind: 'activated', costs, effects: [{ kind: 'add_mana', produces, ...more } as Effect], isManaAbility: true });
const target = (more: Partial<ObjectSpec> = {}): ObjectSpec => ({ quantifier: 'target', ...more });

const CARDS: Record<string, CardSpec> = {
  'Dusty Flats': ['Land', '', undefined, 0],
  'Grave Pact Bolt': ['Sorcery', '', undefined, 1, '{G}'],
  'Green Cub': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Ramp Sorcery': ['Sorcery', '', undefined, 2, '{1}{G}'],
  'Twin Bear': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Plains: ['Basic Land — Plains', '({T}: Add {W}.)'],
  'Sore Ford': ['Land', '', undefined, 0],
  'Tri Beast': ['Creature — Beast', '', ['4', '4'], 3, '{R}{G}{W}'],
  'Two Beast': ['Creature — Beast', '', ['3', '3'], 2, '{1}{G}'],
  'Vault Hollow': ['Land', '', undefined, 0],
  'Three Beast': ['Creature — Beast', '', ['3', '3'], 3, '{2}{G}'],
  'Spur Idol': ['Artifact', '', undefined, 1, '{1}'],
  'Fell Word': ['Sorcery', '', undefined, 2, '{1}{G}'],
  'Turn Doom': ['Sorcery', '', undefined, 2, '{1}{G}'],
  'Life Urn': ['Artifact', '', undefined, 1, '{1}'],
  Boss: ['Legendary Creature — Giant', '', ['5', '5'], 5, '{4}{G}'],
  Mouse: ['Creature — Mouse', '', ['1', '1'], 1, '{G}'],
  Brute: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{G}'],
  Pup: ['Creature — Dog', '', ['2', '2'], 2, '{1}{G}'],
  Wall: ['Creature — Wall', '', ['3', '3'], 3, '{2}{G}'],
  Bully: ['Creature — Ogre', '', ['3', '3'], 3, '{2}{G}'],
  'Heat Ray': ['Sorcery', '', undefined, 1, '{G}'],
  Colossus: ['Creature — Giant', '', ['7', '7'], 7, '{6}{G}'],
  'Stop Dial': ['Artifact', '', undefined, 1, '{1}'],
  'Dark Pact': ['Sorcery', '', undefined, 1, '{G}'],
};
const RECS: Record<string, CardBehaviour> = {
  // {T}, pay 1 life, sacrifice this: search for a basic land card, put it onto the battlefield.
  'Dusty Flats': rec('Dusty Flats', [act([{ kind: 'tap' }, { kind: 'pay_life', amount: 1 }, { kind: 'sacrifice', what: { quantifier: 'this' } }], [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['land'], supertypes: ['basic'], noun: 'card' }, to: 'battlefield', shuffle: true }])]),
  // As an additional cost, sacrifice a creature. Draw two cards.
  'Grave Pact Bolt': { ...spell('Grave Pact Bolt', []), faces: [{ name: 'Grave Pact Bolt', abilities: [{ kind: 'spell', additionalCosts: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'draw', who: 'you', amount: 2 }] }] }] } as unknown as CardBehaviour,
  // A painland: {T}: add {C}; {T}: add {R} or {W}, and it deals 1 damage to you.
  'Sore Ford': rec('Sore Ford', [mana(['{C}']), { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{R}', '{W}'], choice: 'one_of' }, { kind: 'damage', to: 'you', amount: 1 }], isManaAbility: true }]),
  // {T}: add {C}; {1}: this becomes a 2/2 creature until end of turn (a creature land).
  'Vault Hollow': rec('Vault Hollow', [mana(['{C}']), act([{ kind: 'mana', mana: '{1}' }], [{ kind: 'becomes', what: { quantifier: 'this' }, addTypes: ['Creature'], power: 2, toughness: 2, duration: 'end_of_turn' }])]),
  // {T}: target creature gets +1/+1 until end of turn.
  'Spur Idol': rec('Spur Idol', [act([{ kind: 'tap' }], [{ kind: 'pump', what: target({ types: ['creature'] }), power: 1, toughness: 1, duration: 'end_of_turn' }])]),
  // Destroy target creature.
  'Fell Word': spell('Fell Word', [{ kind: 'destroy', what: target({ types: ['creature'] }) }]),
  // If it's your turn, destroy target creature.
  'Turn Doom': spell('Turn Doom', [{ kind: 'if', condition: { kind: 'turn', whose: 'your' }, then: [{ kind: 'destroy', what: target({ types: ['creature'] }) }] }]),
  // {2}, {T}: gain 1 life.
  'Life Urn': rec('Life Urn', [act([{ kind: 'mana', mana: '{2}' }, { kind: 'tap' }], [{ kind: 'gain_life', who: 'you', amount: 1 }])]),
  // "Creatures with power 2 or less can't block this."
  Bully: rec('Bully', [{ kind: 'static', effect: { kind: 'cant', action: 'block', what: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '<=', value: 2 } }, whom: { quantifier: 'this' } } } as never]),
  // Heat Ray deals 3 damage to target creature.
  'Heat Ray': spell('Heat Ray', [{ kind: 'damage', to: target({ types: ['creature'] }), amount: 3 }]),
  // {1}, {T}: end the turn.
  'Stop Dial': rec('Stop Dial', [act([{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }], [{ kind: 'end_turn' }])]),
  // You draw three cards and lose 5 life.
  'Dark Pact': spell('Dark Pact', [{ kind: 'draw', who: 'you', amount: 3 }, { kind: 'lose_life', who: 'you', amount: 5 }]),
  // Search for a basic land card, put it onto the battlefield tapped.
  'Ramp Sorcery': spell('Ramp Sorcery', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['land'], supertypes: ['basic'], noun: 'card' }, to: 'battlefield', tapped: true, shuffle: true }]),
};

const ai = (g: LiveTable, seat = 0) => new AiPlayer(seat, g.behaviourOf);
const decide = (g: LiveTable, p: AiPlayer) => p.decide(viewFor(g.t, p.seat));

/** A started table (the engine on, seat 0's main phase 1). */
function game(seats: string[][], onField: string[][] = [[], []], extra: Record<string, CardSpec> = {}, recs: Record<string, CardBehaviour> = {}) {
  const g = table({ ...CARDS, ...extra }, seats, { ...RECS, ...recs }, false);
  printed(g, 'Green Cub', { colors: ['G'] });
  onField.forEach((names, seat) => { if (names.length) g.put(seat, ...names); });
  g.act({ kind: 'start', flow: 'auto' });
  return g;
}

describe('PC-20: a refused action leads to a new decision, not a lost main phase', () => {
  it('a spell whose additional cost it cannot pay (sacrifice a creature, none) is not tried; the bear is cast', () => {
    const g = game([['Forest', 'Forest', 'Grave Pact Bolt', 'Green Cub'], []], [['Forest', 'Forest'], []]);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Green Cub') });
  });

  it('the driver asks again after the engine refuses a cast', () => {
    const g = game([['Forest', 'Forest', 'Green Cub'], []], [['Forest', 'Forest'], []]);
    const p = ai(g);
    g.act({ kind: 'pass_level', seat: 0, level: 'computer' }); // (its first step sets this: not what is tested)
    let first = true;
    // A computer whose first idea is a card that isn't there: refused, then it decides again.
    const flaky = { seat: 0, get why() { return p.why; }, noteRefusal: (k: string, t: number) => p.noteRefusal(k, t), decide: (v: never) => { if (first) { first = false; return { kind: 'cast', seat: 0, iid: 'nope' } as RulesAction; } return p.decide(v); } };
    const step = aiStep(g.t, 0, flaky, g.behaviourOf);
    expect(step?.refused).toBe(1);
    expect(step?.action).toMatchObject({ kind: 'cast', iid: g.hand('Green Cub') });
  });
});

describe('PC-34: fetch lands and land searches', () => {
  it('a fetch land on the battlefield is cracked (1 life, at a safe life total)', () => {
    const g = game([['Dusty Flats'], []], [['Dusty Flats'], []]);
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'activate', iid: g.field('Dusty Flats')[0], index: 0 });
    g.act(a!);
  });

  it('a land-search sorcery gets the "mana first" push over an equal bear', () => {
    const g = game([['Forest', 'Forest', 'Ramp Sorcery', 'Twin Bear'], []], [['Forest', 'Forest'], []]);
    const p = ai(g);
    expect(decide(g, p)).toMatchObject({ kind: 'cast', iid: g.hand('Ramp Sorcery') });
    expect(p.why).toMatch(/mana first/);
  });
});

describe('PC-35: every mana ability of a permanent counts', () => {
  it('a painland whose first ability makes {C} still pays the {R} of a three-colour card (its coloured ability)', () => {
    const g = game([['Forest', 'Plains', 'Sore Ford', 'Tri Beast'], []], [['Forest', 'Plains', 'Sore Ford'], []]);
    const a = decide(g, ai(g)) as Extract<RulesAction, { kind: 'cast' }>;
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Tri Beast') });
    expect(a.pay?.sources).toContainEqual({ iid: g.field('Sore Ford')[0], index: 1 });
    g.act(a);
  });

  it('for generic mana the painland uses its harmless {C}', () => {
    const g = game([['Forest', 'Sore Ford', 'Two Beast'], []], [['Forest', 'Sore Ford'], []]);
    const a = decide(g, ai(g)) as Extract<RulesAction, { kind: 'cast' }>;
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Two Beast') });
    expect(a.pay?.sources).toContainEqual({ iid: g.field('Sore Ford')[0], index: 0 });
  });
});

describe('PC-21: a land that makes itself a creature is animated only to attack, after spells', () => {
  it('played this turn (it could not attack): not animated', () => {
    const g = game([['Forest', 'Forest', 'Vault Hollow'], []], [['Forest', 'Forest'], []]);
    const p = ai(g);
    g.act(decide(g, p)!); // the land drop
    expect(g.field('Vault Hollow')).toHaveLength(1);
    expect(decide(g, p)).toMatchObject({ kind: 'pass' });
  });

  it('from an earlier turn, nothing to cast, an open board: animated (paid by the Forest), and it attacks', () => {
    const g = game([['Forest', 'Vault Hollow'], []], [['Forest', 'Vault Hollow'], []]);
    const p = ai(g);
    const a = decide(g, p) as Extract<RulesAction, { kind: 'activate' }>;
    expect(a).toMatchObject({ kind: 'activate', iid: g.field('Vault Hollow')[0], index: 1 });
    expect(a.pay?.sources?.map((x) => x.iid)).toEqual(g.field('Forest'));
    g.act(a);
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    for (let i = 0; i < 6 && !/attack .*with which/i.test(g.question?.text ?? ''); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect([g.t.step, g.question?.text]).toEqual([expect.anything(), expect.stringMatching(/attack .*with which creatures/i)]);
    expect((decide(g, p) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual(g.field('Vault Hollow'));
  });

  it('a spell it can cast takes the mana first: cast, not animated', () => {
    const g = game([['Forest', 'Forest', 'Vault Hollow', 'Three Beast'], []], [['Forest', 'Forest', 'Vault Hollow'], []]);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Three Beast') });
  });
});

describe('PC-22: help never goes to an opponent', () => {
  it('a "+1/+1 to target creature" ability with only an opposing creature: not activated', () => {
    const g = game([['Spur Idol'], ['Green Cub']], [['Spur Idol'], ['Green Cub']]);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-23: harm never goes to its own permanents when avoidable', () => {
  it('"destroy target creature" when the opponent has only an artifact and I have a creature: not cast', () => {
    const g = game([['Forest', 'Forest', 'Fell Word', 'Green Cub'], ['Spur Idol']], [['Forest', 'Forest', 'Green Cub'], ['Spur Idol']]);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });

  it('a destroy inside an "if" is removal: aimed at theirs, not at my best creature', () => {
    const g = game([['Forest', 'Forest', 'Turn Doom', 'Three Beast'], ['Green Cub']], [['Forest', 'Forest', 'Three Beast'], ['Green Cub']]);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Turn Doom') });
    g.act(a!);
    const t = decide(g, p) as Extract<RulesAction, { kind: 'answer' }>;
    expect(t.answer).toEqual(g.field('Green Cub', 1));
  });
});

describe('PC-24: spells before small abilities', () => {
  it('"{2},{T}: gain 1 life" waits while a 3-drop can be cast; with nothing to cast it is used', () => {
    const g = game([['Forest', 'Forest', 'Forest', 'Life Urn', 'Three Beast'], []], [['Forest', 'Forest', 'Forest', 'Life Urn'], []]);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Three Beast') });
    const g2 = game([['Forest', 'Forest', 'Life Urn'], []], [['Forest', 'Forest', 'Life Urn'], []]);
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'activate', iid: g2.field('Life Urn')[0] });
  });
});

/** Pass in main 1 until the attack question comes (seat 0's turn). */
const toAttack = (g: LiveTable) => { for (let i = 0; i < 6 && !/attack .*with which/i.test(g.question?.text ?? ''); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); return g; };
const attackAnswer = (g: LiveTable, p = ai(g)) => (decide(g, p) as Extract<RulesAction, { kind: 'answer' }>).answer as string[];

describe('PC-25: commander damage (903.10a) counts', () => {
  it('a commander at 16 commander damage with 5 power is lethal through an open board, though life is 40', () => {
    const g = game([['Boss'], ['Wall']], [['Boss'], []]);
    const boss = g.field('Boss')[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [boss]: { ...g.t.cards[boss], commander: true } }, players: g.t.players.map((pl) => (pl.seat === 1 ? { ...pl, commanderDamage: { [`0:Boss`]: 16 } } : pl)) };
    toAttack(g);
    const p = ai(g);
    expect(attackAnswer(g, p)).toEqual([boss]);
    expect(p.why).toMatch(/21 commander damage/);
  });

  it('blocking: a 1/1 chumps a commander whose hit would reach 21, at 30 life', () => {
    const g = game([['Mouse'], ['Boss']], [['Mouse'], ['Boss']]);
    const boss = g.field('Boss', 1)[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [boss]: { ...g.t.cards[boss], commander: true } }, players: g.t.players.map((pl) => (pl.seat === 0 ? { ...pl, life: 30, commanderDamage: { [`1:Boss`]: 16 } } : pl)) };
    // Seat 1's turn: it attacks with Boss; seat 0 is asked to block.
    const players = [ai(g, 0), ai(g, 1)];
    for (let i = 0; i < 300 && !/block with which/i.test(g.question?.text ?? ''); i++) {
      const seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? g.t.activeSeat;
      const step = aiStep(g.t, seat, players[seat], g.behaviourOf);
      if (!step) break;
      g.t = step.events.reduce((t, e) => require('@/game').apply(t, e), g.t);
    }
    expect(g.question?.text).toMatch(/block with which/i);
    expect(attackAnswer(g, players[0])).toEqual(g.field('Mouse'));
  });
});

describe('PC-26: attacks see the best pair of blockers, and the engine\'s own block rules', () => {
  it('a 4/4 does not attack into two untapped 2/2s; into one it does', () => {
    const g = toAttack(game([['Brute'], ['Pup', 'Pup']], [['Brute'], ['Pup', 'Pup']]));
    expect(attackAnswer(g)).toEqual([]);
    const g2 = toAttack(game([['Brute'], ['Pup']], [['Brute'], ['Pup']]));
    expect(attackAnswer(g2)).toEqual(g2.field('Brute'));
  });

  it('"creatures with power 2 or less can\'t block this": a 3/3 attacks past two 2/2s that could kill it together, since the engine says neither may block it', () => {
    const g = toAttack(game([['Bully'], ['Pup', 'Pup']], [['Bully'], ['Pup', 'Pup']]));
    expect(attackAnswer(g)).toEqual(g.field('Bully'));
  });
});

describe('PC-27: a dominating board attacks as a set', () => {
  it('six 2/2s against one 3/3 at 20 life: the attack goes', () => {
    const g = toAttack(game([['Pup', 'Pup', 'Pup', 'Pup', 'Pup', 'Pup'], ['Wall']], [['Pup', 'Pup', 'Pup', 'Pup', 'Pup', 'Pup'], ['Wall']]));
    expect(attackAnswer(g).length).toBeGreaterThanOrEqual(5);
  });
});

describe('PC-36: damage that kills nothing is not worth a card', () => {
  it('3 damage: aimed at the 3/3 it kills, not at the 7/7; against a lone 7/7 it is not cast', () => {
    const g = game([['Forest', 'Heat Ray'], ['Colossus', 'Wall']], [['Forest'], ['Colossus', 'Wall']]);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Heat Ray') });
    g.act(a!);
    expect((decide(g, p) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual(g.field('Wall', 1));
    const g2 = game([['Forest', 'Heat Ray'], ['Colossus']], [['Forest'], ['Colossus']]);
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-37: never lose by its own hand', () => {
  it('"end the turn" is never used in its own turn', () => {
    const g = game([['Forest', 'Stop Dial'], []], [['Forest', 'Stop Dial'], []]);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });

  it('"draw three, lose 5 life" at 4 life: not cast (at 20: cast)', () => {
    const g = game([['Forest', 'Dark Pact'], []], [['Forest'], []]);
    g.t = { ...g.t, players: g.t.players.map((pl) => (pl.seat === 0 ? { ...pl, life: 4 } : pl)) };
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
    const g2 = game([['Forest', 'Dark Pact'], []], [['Forest'], []]);
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'cast', iid: g2.hand('Dark Pact') });
  });
});

describe('PC-30: discard by need', () => {
  const discardQ = (g: LiveTable, among: string[]) => ({ kind: 'choose_objects', seat: 0, among, min: 1, max: 1, text: 'Gabo: discard a card' }) as never;
  it('short of lands: the 7-drop goes, the land stays; with 7 lands: the land goes', () => {
    const g = game([['Forest', 'Forest', 'Forest', 'Colossus'], []], [['Forest', 'Forest'], []]);
    const p = ai(g);
    const among = [g.hand('Forest'), g.hand('Colossus')];
    expect(p.answer(viewFor(g.t, 0), discardQ(g, among), g.snap)).toEqual([g.hand('Colossus')]);
    const seven = Array(8).fill('Forest');
    const g2 = game([[...seven, 'Wall'], []], [[...seven.slice(1)], []]);
    const among2 = [g2.hand('Forest'), g2.hand('Wall')];
    expect(ai(g2).answer(viewFor(g2.t, 0), discardQ(g2, among2), g2.snap)).toEqual([g2.hand('Forest')]);
  });
});

describe('PC-29: removal is not wasted', () => {
  // (At 10 life: at a healthy life total it now keeps this for more than a 2/2.)
  it('"destroy target creature" skips an indestructible creature worth more', () => {
    const g = game([['Forest', 'Forest', 'Fell Word'], ['Colossus', 'Pup']], [['Forest', 'Forest'], ['Colossus', 'Pup']], {}, { Colossus: rec('Colossus', [kw('Indestructible')]) });
    g.t = { ...g.t, players: g.t.players.map((pl) => (pl.seat === 0 ? { ...pl, life: 10 } : pl)) };
    const p = ai(g);
    g.act(decide(g, p)!);
    expect((decide(g, p) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual(g.field('Pup', 1));
  });
});

// ── Second pass ──

/** Put the named seat-0 cards on the table from an earlier turn, a hand beside them; the game starts in seat 0's main 1. */
const scene = (hand: string[], field: string[], theirs: string[], extra: Record<string, CardSpec> = {}, recs: Record<string, CardBehaviour> = {}) =>
  game([[...field, ...hand], theirs], [field, theirs], extra, recs);
const withLife = (g: LiveTable, seat: number, life: number) => { g.t = { ...g.t, players: g.t.players.map((pl) => (pl.seat === seat ? { ...pl, life } : pl)) }; return g; };
const asCommander = (g: LiveTable, iid: string) => { g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], commander: true } } }; return g; };
const picks = (g: LiveTable, p: AiPlayer) => (decide(g, p) as Extract<RulesAction, { kind: 'answer' }>).answer as string[];
const ask = (g: LiveTable, q: object, p = ai(g)) => p.answer(viewFor(g.t, p.seat), q as never, g.snap);
const etbOf = (effects: Effect[]): Ability => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects });
const SORC = (cost: string, mv: number): CardSpec => ['Sorcery', '', undefined, mv, cost];

describe('PC-36: damage that does more than kill', () => {
  it('3 damage to any target finishes a player at 3 life, past a 3/3 it could kill', () => {
    const g = withLife(scene(['Zap'], ['Forest'], ['Wall'], { Zap: SORC('{G}', 1) }, { Zap: spell('Zap', [{ kind: 'damage', to: 'any_target', amount: 3 }]) }), 1, 3);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Zap') });
    g.act(a!);
    expect(picks(g, p)).toEqual(['p1']);
  });
  it('3 damage to any target at a 7/7 and 40 life: kept', () => {
    const g = withLife(scene(['Zap'], ['Forest'], ['Colossus'], { Zap: SORC('{G}', 1) }, { Zap: spell('Zap', [{ kind: 'damage', to: 'any_target', amount: 3 }]) }), 1, 40);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
  it('"2 damage to each opponent" is cast on an empty board', () => {
    const g = scene(['Spray'], ['Forest'], [], { Spray: SORC('{G}', 1) }, { Spray: spell('Spray', [{ kind: 'damage', to: 'each_opponent', amount: 2 }]) });
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Spray') });
  });
  it('"3 damage to target creature; draw a card" is cast though it kills nothing', () => {
    const g = scene(['Sting'], ['Forest'], ['Colossus'], { Sting: SORC('{G}', 1) }, { Sting: spell('Sting', [{ kind: 'damage', to: target({ types: ['creature'] }), amount: 3 }, { kind: 'draw', who: 'you', amount: 1 }]) });
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Sting') });
  });
});

describe('PC-27: the wide attack keeps what is worth more than the damage at home', () => {
  it('six 2/2s and a 3/2 commander against one 4/4: the 2/2s go, the commander stays', () => {
    const six = ['Pup', 'Pup', 'Pup', 'Pup', 'Pup', 'Pup'];
    const g = game([[...six, 'Chief'], ['Brute']], [[...six, 'Chief'], ['Brute']], { Chief: ['Legendary Creature — Dog', '', ['3', '2'], 3, '{2}{G}'] });
    asCommander(g, g.field('Chief')[0]);
    toAttack(g);
    const got = attackAnswer(g);
    expect(got).not.toContain(g.field('Chief')[0]);
    expect(got.length).toBeGreaterThanOrEqual(5);
  });
});

describe('PC-37: paying X from nothing, harmful Auras', () => {
  it('"pay {X}" with no mana is a no; with two lands it is a yes for 2', () => {
    const q = { kind: 'pay', seat: 0, costs: '{X}', text: 'Gabo: pay {X}?' };
    const g = scene([], [], []);
    expect(ask(g, q)).toBe(false);
    const g2 = scene([], ['Forest', 'Forest'], []);
    const p = ai(g2);
    expect(ask(g2, q, p)).toBe(true);
    expect(ask(g2, { kind: 'number', seat: 0, text: 'choose X' }, p)).toBe(2);
  });
  const recs = { Shackle: rec('Shackle', [kw('Enchant', 'creature'), { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'enchanted' }, action: 'attack' } } as never]) };
  const extra: Record<string, CardSpec> = { Shackle: ['Enchantment — Aura', 'Enchant creature', undefined, 1, '{G}'] };
  it('"enchanted creature can\'t attack" goes on theirs, and is not cast with only mine', () => {
    const g = scene(['Shackle'], ['Forest', 'Colossus'], ['Wall'], extra, recs);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Shackle') });
    g.act(a!);
    expect(picks(g, p)).toEqual(g.field('Wall', 1));
    const g2 = scene(['Shackle'], ['Forest', 'Colossus'], [], extra, recs);
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-21: a land that is a creature still pays for spells', () => {
  it('a Forest that became a creature is tapped for the spell it is needed for', () => {
    const g = scene(['Three Beast'], ['Forest', 'Forest', 'Vault Hollow'], []);
    const p = ai(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Vault Hollow')[0], index: 1, pay: { self: true } } as never);
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const a = decide(g, p) as Extract<RulesAction, { kind: 'cast' }>;
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Three Beast') });
    expect(a.pay?.sources?.at(-1)?.iid ?? '').toBe(g.field('Vault Hollow')[0]);
  });
});

describe('PC-35: Signets, filter lands and the least waste', () => {
  const extra: Record<string, CardSpec> = {
    'Twin Seal': ['Artifact', '', undefined, 2, '{2}'], 'Rich Grove': ['Land', '', undefined, 0], 'Wisp Hound': ['Creature — Dog', '', ['3', '3'], 3, '{1}{R}{W}'],
    'Mixed Vale': ['Land', '', undefined, 0], 'Coal Imp': ['Creature — Imp', '', ['2', '2'], 2, '{B}{B}'], Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  };
  const recs: Record<string, CardBehaviour> = {
    'Twin Seal': rec('Twin Seal', [mana(['{R}', '{W}'], [{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }])]),
    'Rich Grove': rec('Rich Grove', [mana(['{G}'], [{ kind: 'tap' }], { amount: 5 })]),
    'Mixed Vale': rec('Mixed Vale', [mana(['{C}']), mana(['{B}', '{R}'], [{ kind: 'mana', mana: '{B/R}' }, { kind: 'tap' }], { amount: 2, choice: 'any_combination' })]),
  };
  it('two Forests and a "{1},{T}: add {R}{W}" rock pay {1}{R}{W}, and the engine takes it', () => {
    const g = scene(['Wisp Hound'], ['Forest', 'Forest', 'Twin Seal'], [], extra, recs);
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Wisp Hound') });
    g.act(a!);
    expect(g.stackNames().join()).toMatch(/Wisp Hound/);
  });
  it('a filter land turns {R} into {B}{B}', () => {
    const g = scene(['Coal Imp'], ['Mountain', 'Mixed Vale'], [], extra, recs);
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Coal Imp') });
    g.act(a!);
    expect(g.stackNames().join()).toMatch(/Coal Imp/);
  });
  it('{G} is paid with the Forest, not with the land that makes five', () => {
    const g = scene(['Mouse'], ['Rich Grove', 'Forest'], [], extra, recs);
    const a = decide(g, ai(g)) as Extract<RulesAction, { kind: 'cast' }>;
    expect(a.pay?.sources?.map((x) => x.iid)).toEqual(g.field('Forest'));
  });
});

describe('PC-33: modes, players and abilities by what they do', () => {
  const sweep = (type: string): Effect => ({ kind: 'exile', what: { quantifier: 'each', types: [type] } }) as Effect;
  it('"choose one: exile all artifacts, or exile all creatures": the creatures, when they have three and I have an artifact', () => {
    const g = scene(['Clean Slate'], ['Forest', 'Forest', 'Spur Idol'], ['Pup', 'Wall', 'Brute'], { 'Clean Slate': SORC('{1}{G}', 2) },
      { 'Clean Slate': spell('Clean Slate', [{ kind: 'choose_modes', min: 1, max: 2, modes: [[sweep('artifact')], [sweep('creature')]] }]) });
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Clean Slate') });
    g.act(a!);
    expect(g.question?.kind).toBe('choose_modes');
    expect(picks(g, p)).toEqual(['1']);
  });
  it('"target player draws two cards and loses 2 life": me; an opponent at 2 life: them', () => {
    const recs = { 'Blood Note': spell('Blood Note', [{ kind: 'draw', who: 'target_player', amount: 2 }, { kind: 'lose_life', who: 'target_player', amount: 2 }]) };
    for (const [life, who] of [[40, 'p0'], [2, 'p1']] as const) {
      const g = withLife(scene(['Blood Note'], ['Forest'], ['Pup'], { 'Blood Note': SORC('{G}', 1) }, recs), 1, life);
      const p = ai(g);
      const a = decide(g, p);
      expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Blood Note') });
      g.act(a!);
      expect(picks(g, p)).toEqual([who]);
    }
  });
  it('of "{2},{T}: gain 1 life" and "{2},{T}: draw a card" on one permanent, the card', () => {
    const cost: Cost[] = [{ kind: 'mana', mana: '{2}' }, { kind: 'tap' }];
    const g = scene([], ['Forest', 'Forest', 'Odd Urn'], [], { 'Odd Urn': ['Artifact', '', undefined, 1, '{1}'] },
      { 'Odd Urn': rec('Odd Urn', [act(cost, [{ kind: 'gain_life', who: 'you', amount: 1 }]), act(cost, [{ kind: 'draw', who: 'you', amount: 1 }])]) });
    g.t = { ...g.t, players: g.t.players.map((pl) => (pl.seat === 0 && !pl.zones.library.length ? { ...pl, zones: { ...pl.zones, library: [] } } : pl)) };
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'activate', index: g.t.players[0].zones.library.length ? 1 : 0 });
  });
});

describe('PC-28: attack taxes', () => {
  /** Who attacked: combat runs through by itself, with nobody to block. */
  const went = (g: LiveTable) => g.field('Colossus').filter((x) => g.t.cards[x].tapped);
  const life = (g: LiveTable) => g.t.players[1].life;
  const extra: Record<string, CardSpec> = { Tollgate: ['Enchantment', '', undefined, 3, '{2}{G}'] };
  const recs = { Tollgate: rec('Tollgate', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{2}' }] } } } as never]) };
  it('two lands, a tax of {2}, a 7/7 and a 4/4: only the 7/7 attacks, and the tax is paid', () => {
    const g = toAttack(scene([], ['Forest', 'Forest', 'Colossus', 'Brute'], ['Tollgate'], extra, recs));
    const p = ai(g);
    const got = attackAnswer(g, p);
    expect(got).toEqual(g.field('Colossus'));
    g.act({ kind: 'answer', seat: 0, answer: got as never });
    expect(g.question?.kind).toBe('pay');
    // It names its lands, so that the engine takes the mana for real (PC-67).
    const yes = decide(g, p)!;
    expect(yes).toMatchObject({ kind: 'answer', answer: { sources: g.field('Forest').map((iid) => ({ iid })) } });
    g.act(yes);
    expect([went(g), life(g)]).toEqual([g.field('Colossus'), 33]);
    expect(g.field('Forest').every((x) => g.t.cards[x].tapped)).toBe(true);
    expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((n, x) => n + (x ?? 0), 0)).toBe(0);
    expect(g.snap.notes.join('\n')).toMatch(/Colossus attacks .*\{2\} paid/);
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand/);
  });
  it('three attackers and mana for two: two attack, each paid for; a creature that makes the mana stays home (PC-67)', () => {
    const more = { ...extra, Druid: ['Creature — Elf Druid', '{T}: Add {G}.', ['4', '4'], 1, '{G}'] as CardSpec };
    const g = toAttack(scene([], ['Forest', 'Forest', 'Forest', 'Druid', 'Colossus', 'Colossus', 'Colossus'], ['Tollgate'], more, recs));
    const p = ai(g);
    for (let i = 0; i < 8 && g.question && g.t.step === 'beginning_of_combat'; i++) g.act(decide(g, p)!);
    expect([went(g).length, life(g)]).toEqual([2, 26]);
    expect([...g.field('Forest'), ...g.field('Druid')].every((x) => g.t.cards[x].tapped)).toBe(true);
    expect(g.snap.notes.join('\n')).toMatch(/\{4\} paid/);
    expect(g.snap.notes.join('\n')).not.toMatch(/by hand|doesn't attack/);
  });
  it('sources named for the tax are checked: not an attacker, not twice, not too few, not somebody else\'s; a refusal leaves the question', () => {
    const g = toAttack(scene([], ['Forest', 'Forest', 'Colossus'], ['Tollgate', 'Forest'], extra, recs));
    g.act({ kind: 'answer', seat: 0, answer: g.field('Colossus') as never });
    const [a, b] = g.field('Forest').filter((x) => g.t.cards[x].controller === 0);
    const theirs = g.t.players[1].zones.battlefield.find((x) => g.t.defs[g.t.cards[x].defId].name === 'Forest')!;
    const say = (...iids: string[]) => g.refusal({ kind: 'answer', seat: 0, answer: { sources: iids.map((iid) => ({ iid, index: 0 })) } });
    expect(say(a)).toMatch(/doesn't cover \{2\}/);
    expect(say(a, a)).toMatch(/only once/);
    expect(say(a, theirs)).toMatch(/can't be tapped/);
    expect(say(a, g.field('Colossus')[0])).toMatch(/can't be tapped/);
    expect(g.question?.kind).toBe('pay');
    // Any other shape is refused too; the question stays, nothing is stuck, and yes, no and the right lands all still go.
    for (const bad of [[], 3, ['x'], { sources: 'x' }, { sources: [{ iid: a }] }, { sources: [{ iid: 'nope', index: 0 }] }, { top: [], away: [] }]) expect(g.refusal({ kind: 'answer', seat: 0, answer: bad as never })).toBeTruthy();
    expect(g.question?.kind).toBe('pay');
    expect(g.snap.stuck).toBeUndefined();
    expect(g.refusal({ kind: 'answer', seat: 0, answer: true })).toBeNull();
    expect(g.refusal({ kind: 'answer', seat: 0, answer: false })).toBeNull();
    expect(say(a, b)).toBeNull();
  });
  it('a tax that is counted (as Sphere of Safety): the sources are taken for it', () => {
    const counted = { Tollgate: rec('Tollgate', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana_amount', amount: { countOf: { quantifier: 'each', controller: 'you', types: ['enchantment'] } } }] } } } as never]) };
    const g = toAttack(scene([], ['Forest', 'Forest', 'Colossus'], ['Tollgate'], extra, counted));
    g.act({ kind: 'answer', seat: 0, answer: g.field('Colossus') as never });
    expect(g.question).toMatchObject({ kind: 'pay', costs: '{1}' });
    const [a, b] = g.field('Forest');
    g.act({ kind: 'answer', seat: 0, answer: { sources: [{ iid: a, index: 0 }] } });
    expect(g.snap.stuck).toBeUndefined();
    expect([went(g).length, life(g)]).toEqual([1, 33]);
    expect([a, b].map((x) => g.t.cards[x].tapped)).toEqual([true, false]);
  });
  it('a land named for one attacker is tapped by hand before the next question: that one stays home, and the questions go on', () => {
    const g = toAttack(scene([], ['Forest', 'Forest', 'Forest', 'Forest', 'Colossus', 'Colossus'], ['Tollgate'], extra, recs));
    g.act({ kind: 'answer', seat: 0, answer: g.field('Colossus') as never });
    const [a, b, c, d] = g.field('Forest').map((iid) => ({ iid, index: 0 }));
    g.act({ kind: 'answer', seat: 0, answer: { sources: [a, b] } });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'tap', seat: 0, iids: [a.iid], tapped: true }] });
    expect(g.question?.kind).toBe('pay');
    g.act({ kind: 'answer', seat: 0, answer: { sources: [c, d] } });
    expect(g.snap.stuck).toBeUndefined();
    expect(g.snap.pending).toBeUndefined();
    expect([went(g), life(g)]).toEqual([[g.field('Colossus')[1]], 33]);
    expect([b, c, d].map((x) => g.t.cards[x.iid].tapped)).toEqual([false, true, true]);
  });
  it('a person\'s plain yes is their word, as before: nothing is tapped, and a note says to pay by hand', () => {
    const g = toAttack(scene([], ['Forest', 'Forest', 'Colossus'], ['Tollgate'], extra, recs));
    g.act({ kind: 'answer', seat: 0, answer: g.field('Colossus') as never });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect([went(g).length, life(g)]).toEqual([1, 33]);
    expect(g.field('Forest').some((x) => g.t.cards[x].tapped)).toBe(false);
    expect(g.snap.notes.join('\n')).toMatch(/pay \{2\} by hand/);
  });
  it('no mana for the tax: no attack is declared', () => {
    const g = toAttack(scene([], ['Colossus'], ['Tollgate'], extra, recs));
    expect(attackAnswer(g)).toEqual([]);
  });
  it('the spell that would eat the tax for a 7/7 waits for the second main phase', () => {
    const g = scene(['Pup'], ['Forest', 'Forest', 'Colossus'], ['Tollgate'], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-31: sweeping enters triggers are weighed like board wipes', () => {
  const extra: Record<string, CardSpec> = { Cinderfall: ['Enchantment', '', undefined, 2, '{X}{G}'] };
  const recs = { Cinderfall: rec('Cinderfall', [etbOf([{ kind: 'damage', to: { quantifier: 'each', types: ['creature'] }, amount: 'X' }])]) };
  const lands = Array(6).fill('Forest');
  it('my three creatures against one: not cast', () => {
    const g = scene(['Cinderfall'], [...lands, 'Pup', 'Pup', 'Wall'], ['Pup'], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
  it('three of theirs with toughness 2 and my 4/4: cast with X = 2, not 5', () => {
    const g = scene(['Cinderfall'], [...lands, 'Brute'], ['Pup', 'Pup', 'Pup'], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Cinderfall'), info: { x: 2 } });
  });
});

describe('PC-30: hideaway, tapping as a price, tutors', () => {
  it('hideaway keeps the 7-drop, not the land', () => {
    const g = scene(['Forest', 'Colossus', 'Pup'], [], []);
    expect(ask(g, { kind: 'choose_objects', seat: 0, among: [g.hand('Forest'), g.hand('Pup'), g.hand('Colossus')], min: 1, max: 1, text: 'Gabo: hideaway — exile one face down under Den (the rest go to the bottom in a random order)' })).toEqual([g.hand('Colossus')]);
  });
  it('"tap a creature you control" taps the 1/1, not the 7/7', () => {
    const g = scene([], ['Colossus', 'Mouse'], []);
    expect(ask(g, { kind: 'choose_objects', seat: 0, among: [...g.field('Colossus'), ...g.field('Mouse')], min: 1, max: 1, text: 'Gabo: tap 1 for Drum' })).toEqual(g.field('Mouse'));
  });
  it('a tutor to hand with three lands takes the 4-drop over the 7-drop and the land; with one land and none in hand, the land', () => {
    const q = (g: LiveTable) => { const among = ['Forest', 'Colossus', 'Brute'].map((n) => g.hand(n)); return { kind: 'search', seat: 0, among, unsure: [], max: 1, to: 'hand', text: 'search' }; };
    const g = scene(['Forest', 'Colossus', 'Brute'], ['Forest', 'Forest', 'Forest'], []);
    expect(ask(g, q(g))).toEqual([g.hand('Brute')]);
    // (The land offered comes from a library: here a card of the opponent's, so that its own hand holds none.)
    const g2 = game([['Forest', 'Colossus', 'Brute'], ['Forest']], [['Forest'], []]);
    expect(ask(g2, { kind: 'search', seat: 0, among: [g2.hand('Forest', 1), g2.hand('Colossus')], unsure: [], max: 1, to: 'hand', text: 'search' })).toEqual([g2.hand('Forest', 1)]);
  });
});

describe('PC-24: abilities aimed at their own source for nothing', () => {
  it('"target permanent becomes an artifact until end of turn", and charge counters nothing reads: not activated', () => {
    const extra: Record<string, CardSpec> = { 'Tin Ring': ['Artifact', '', undefined, 1, '{1}'], 'Hum Tube': ['Artifact', '', undefined, 1, '{1}'] };
    const recs = {
      'Tin Ring': rec('Tin Ring', [act([{ kind: 'tap' }], [{ kind: 'becomes', what: target(), addTypes: ['artifact'], duration: 'end_of_turn' }])]),
      'Hum Tube': rec('Hum Tube', [act([{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }], [{ kind: 'add_counters', what: target({ types: ['artifact'] }), counter: 'charge', amount: 2 }])]),
    };
    const g = scene([], ['Forest', 'Tin Ring', 'Hum Tube'], [], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-29: removal waits for something worth it', () => {
  it('"destroy target creature" is kept with only a 1/1 to hit; at 8 life it is cast', () => {
    const g = withLife(scene(['Fell Word'], ['Forest', 'Forest'], ['Mouse']), 0, 40);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
    withLife(g, 0, 8);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Fell Word') });
  });
  it('with only an indestructible creature to hit it is not cast', () => {
    const g = scene(['Fell Word'], ['Forest', 'Forest'], ['Colossus'], {}, { Colossus: rec('Colossus', [kw('Indestructible')]) });
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-32: which land', () => {
  const extra: Record<string, CardSpec> = { 'Slow Glade': ['Land', '', undefined, 0], 'Back Turf': ['Land', '', undefined, 0] };
  const tapped = { kind: 'replacement', effect: { kind: 'enters_tapped' } } as never;
  const recs = {
    'Slow Glade': rec('Slow Glade', [tapped, mana(['{G}'])]),
    'Back Turf': rec('Back Turf', [tapped, etbOf([{ kind: 'bounce', what: { quantifier: 'a', controller: 'you', types: ['land'] }, to: 'hand' }]), mana(['{R}', '{G}'])]),
  };
  it('the untapped land when it lets a spell be cast now, the tapped one when nothing can be', () => {
    const g = scene(['Slow Glade', 'Forest', 'Pup'], ['Forest'], [], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'play_land', iid: g.hand('Forest') });
    const g2 = scene(['Forest', 'Slow Glade', 'Colossus'], ['Forest'], [], extra, recs);
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'play_land', iid: g2.hand('Slow Glade') });
  });
  it('a land that returns a land is not the first one', () => {
    const g = scene(['Back Turf', 'Forest'], [], [], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'play_land', iid: g.hand('Forest') });
    const g2 = scene(['Back Turf'], [], [], extra, recs);
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'pass' });
  });
  it('a land search takes the colour it lacks', () => {
    const g = scene(['Forest', 'Plains', 'Tri Beast'], ['Forest'], []);
    expect(ask(g, { kind: 'search', seat: 0, among: [g.hand('Forest'), g.hand('Plains')], unsure: [], max: 1, to: 'battlefield', text: 'search' })).toEqual([g.hand('Plains')]);
  });
});

describe('PC-38: mana rocks, "can\'t be blocked"', () => {
  it('a mana rock is not sacrificed for a card with three lands', () => {
    const g = scene([], ['Forest', 'Forest', 'Forest', 'Old Stone'], [], { 'Old Stone': ['Artifact', '', undefined, 2, '{2}'] },
      { 'Old Stone': rec('Old Stone', [mana(['{C}']), act([{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'this' } }], [{ kind: 'draw', who: 'you', amount: 1 }])]) });
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
  const extra: Record<string, CardSpec> = { 'Side Door': ['Land', '', undefined, 0] };
  const recs = { 'Side Door': rec('Side Door', [act([{ kind: 'tap' }], [{ kind: 'rule', rule: { kind: 'cant', what: target({ types: ['creature'] }), action: 'be_blocked' }, duration: 'end_of_turn' } as Effect])]) };
  it('goes on my creature that can attack (not theirs), and is not used without one', () => {
    const g = scene([], ['Side Door', 'Pup'], ['Colossus'], extra, recs);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'activate', iid: g.field('Side Door')[0] });
    g.act(a!);
    expect(picks(g, p)).toEqual(g.field('Pup'));
    const g2 = scene([], ['Side Door'], ['Colossus'], extra, recs);
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-39: a land on the back of a card', () => {
  const faces = (g: LiveTable, name: string, layoutText: string, front: string, back: string) => printed(g, name, { typeLine: `${front} // ${back}`, oracleText: layoutText, faces: [{ name, typeLine: front }, { name: `${name} Back`, typeLine: back }] as never });
  const RECS2 = { 'Chart Table': rec('Chart Table', [], [{ name: 'Chart Table Back', abilities: [mana(['{C}'])] }]) };
  const build = (text: string, front = 'Artifact') => {
    const g = table({ ...CARDS, 'Chart Table': [front, '', undefined, 2, '{1}{G}'] }, [['Forest', 'Forest', 'Chart Table'], []], { ...RECS, ...RECS2 }, false);
    faces(g, 'Chart Table', text, front, 'Land');
    g.put(0, 'Forest', 'Forest');
    g.act({ kind: 'start', flow: 'auto' });
    return g;
  };
  it('a transforming artifact whose back is a land is cast, never played as the land drop', () => {
    const g = build('{1}, {T}: transform Chart Table.');
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Chart Table') });
  });
  it('a modal double-faced card with a land back is a land drop by that face while short of lands, and the engine takes it', () => {
    const g = build('');
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'play_land', iid: g.hand('Chart Table'), face: 1 });
    g.act(a!);
    expect(g.t.players[0].zones.battlefield).toHaveLength(3);
  });
});

describe('PC-49: questions are read by what they ask, never by a card\'s name', () => {
  const extra: Record<string, CardSpec> = { 'Exile the Weak': ['Enchantment', '', undefined, 3, '{2}{G}'], 'Sacrifice Pit': ['Land', '', undefined, 0], 'Tap Dance': ['Enchantment', '', undefined, 1, '{G}'] };
  const q = (g: LiveTable, text: string, min = 1, max = 1) => ({ kind: 'choose_objects', seat: 0, among: [...g.field('Mouse'), ...g.field('Colossus')], min, max, text });
  it('a card named after a verb: "keep one" still takes the best, "sacrifice" still gives up the least', () => {
    const g = scene([], ['Mouse', 'Colossus', 'Exile the Weak', 'Sacrifice Pit', 'Tap Dance'], [], extra);
    for (const n of ['Exile the Weak', 'Sacrifice Pit', 'Tap Dance']) {
      expect(ask(g, q(g, `Gabo: ${n} — choose a creature you control`))).toEqual(g.field('Colossus'));
      expect(ask(g, q(g, `Gabo: ${n} — choose a creature you control. If you do: draw a card. If you don't: sacrifice it`))).toEqual(g.field('Colossus'));
      expect(ask(g, q(g, `Gabo: ${n} — sacrifice a creature`))).toEqual(g.field('Mouse'));
      expect(ask(g, q(g, `Gabo: sacrifice 1 for ${n}`))).toEqual(g.field('Mouse'));
    }
  });
  it('"sacrifice any number of creatures" for a copy of the spell each: the 1/1, not the 7/7; none when it brings nothing', () => {
    const ability = (copies: boolean): Ability[] => [
      ...(copies ? [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'this' }, who: 'you' }, zone: 'stack', effects: [{ kind: 'copy_spell', what: { quantifier: 'this' }, times: { ref: 'sacrificed_this_way' } }] } as never] : []),
      { kind: 'spell', additionalCosts: [{ kind: 'sacrifice', what: { quantifier: 'any_number', types: ['creature'], controller: 'you' } }], effects: [{ kind: 'draw', who: 'you', amount: 2 }] } as never,
    ];
    for (const copies of [true, false]) {
      const g = scene(['Pact'], ['Forest', 'Mouse', 'Colossus'], [], { Pact: SORC('{G}', 1) }, { Pact: rec('Pact', ability(copies)) });
      const p = ai(g);
      const a = decide(g, p);
      expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Pact') });
      g.act(a!);
      expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0 });
      expect(picks(g, p)).toEqual(copies ? g.field('Mouse') : []);
    }
    // With no creature at all the cost is still payable: it is cast.
    const g = scene(['Pact'], ['Forest'], [], { Pact: SORC('{G}', 1) }, { Pact: rec('Pact', ability(true)) });
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Pact') });
  });
  it('"put a creature card and/or a land card from your hand onto the battlefield": the best creature and the land', () => {
    const recs = { Gate: spell('Gate', [{ kind: 'move', what: { quantifier: 'up_to', count: 2, anyTypes: ['creature', 'land'], noun: 'card', zone: 'hand', controller: 'you', oneOfEach: true }, from: 'hand', to: 'battlefield' } as never]) };
    const g = scene(['Gate', 'Pup', 'Colossus', 'Plains'], ['Forest'], [], { Gate: SORC('{G}', 1) }, recs);
    const p = ai(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Gate'), pay: { self: true } });
    const want = [g.hand('Colossus'), g.hand('Plains')];
    for (let i = 0; i < 4 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const got = picks(g, p);
    expect([...got].sort()).toEqual([...want].sort());
    g.act({ kind: 'answer', seat: 0, answer: got as never });
  });
});

describe('PC-50: from the mid audit', () => {
  it('a land that became a Forest is tapped for its new mana, not the printed ability', () => {
    const extra: Record<string, CardSpec> = { 'Split Vale': ['Land', '', undefined, 0] };
    const recs = { 'Split Vale': rec('Split Vale', [{ kind: 'replacement', effect: { kind: 'enters_tapped', unless: { kind: 'controls', who: 'you', what: { quantifier: 'another', types: ['land'] }, atLeast: 2 } } } as never, mana(['{R}', '{G}'])]) };
    const g = scene(['Mouse'], ['Split Vale'], [], extra, recs);
    const iid = g.field('Split Vale')[0];
    const overlay = { ...g.snap.overlay, effects: [...(g.snap.overlay.effects ?? []), { kind: 'becomes', iid, until: 'permanent', by: 0, turn: 1, setTypes: ['land', 'Forest'], seq: 1 }] };
    g.t = { ...g.t, rules: { ...(g.t.rules as object), overlay } as never };
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Mouse') });
    g.act(a!);
    expect(g.stackNames().join()).toMatch(/Mouse/);
  });
  it('a Class goes up one level at a time', () => {
    const lvl = (to: number) => act([{ kind: 'mana', mana: '{1}' }], [{ kind: 'level_up', to } as Effect]);
    const g = scene([], ['Forest', 'Forest', 'Study'], [], { Study: ['Enchantment — Class', '', undefined, 1, '{G}'] }, { Study: rec('Study', [lvl(2), lvl(3)]) });
    const id = g.field('Study')[0];
    expect(decide(g, ai(g))).toMatchObject({ kind: 'activate', index: 0 });
    g.t = { ...g.t, cards: { ...g.t.cards, [id]: { ...g.t.cards[id], chosen: { level: '2' } } } };
    expect(decide(g, ai(g))).toMatchObject({ kind: 'activate', index: 1 });
  });
  it('"untap target creature": not with only untapped ones of mine; with a tapped one, that one', () => {
    const extra: Record<string, CardSpec> = { Den: ['Artifact', '', undefined, 1, '{1}'] };
    const recs = { Den: rec('Den', [act([{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }], [{ kind: 'untap', what: target({ types: ['creature'] }) }])]) };
    const g = scene([], ['Forest', 'Den', 'Colossus', 'Mouse'], ['Brute'], extra, recs);
    g.t = apply(g.t, { type: 'tap', seat: 1, iids: g.field('Brute', 1), tapped: true });
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
    g.t = apply(g.t, { type: 'tap', seat: 0, iids: g.field('Mouse'), tapped: true });
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'activate', iid: g.field('Den')[0] });
    g.act(a!);
    expect(picks(g, p)).toEqual(g.field('Mouse'));
  });
  it('the spell first, Equipment with what is left', () => {
    const extra: Record<string, CardSpec> = { Blade: ['Artifact — Equipment', '', undefined, 1, '{1}'] };
    const recs = { Blade: rec('Blade', [{ ...act([{ kind: 'mana', mana: '{1}' }], [{ kind: 'attach', what: { quantifier: 'this' }, to: target({ types: ['creature'], controller: 'you' }) }]), timing: 'sorcery', keyword: 'equip' } as Ability]) };
    const g = scene(['Pup'], ['Forest', 'Forest', 'Blade', 'Mouse'], [], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand('Pup') });
    const g2 = scene([], ['Forest', 'Forest', 'Blade', 'Mouse'], [], extra, recs);
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'activate', iid: g2.field('Blade')[0] });
  });
});

describe('PC-51: several opponents, survival blocks, targets asked before the cost', () => {
  it('three opponents: it attacks the open one, though another has less life, and says so when asked whom', () => {
    const mine = ['Two Beast', 'Two Beast'];
    const g = game([mine, ['Colossus'], [], ['Colossus']], [mine, ['Colossus'], [], ['Colossus']]);
    withLife(g, 1, 20);
    toAttack(g);
    const p = ai(g);
    const got = attackAnswer(g, p);
    expect(got).toHaveLength(2);
    g.act({ kind: 'answer', seat: 0, answer: got as never });
    const q = g.question as { options: string[] };
    const k = (decide(g, p) as { answer: number }).answer;
    expect(q.options[k]).toMatch(/Cara$/);
  });
  it('a creature whose staying home would stop nothing attacks all the same', () => {
    const extra: Record<string, CardSpec> = { Hawk: ['Creature — Bird', 'Flying', ['4', '4'], 4, '{3}{G}'] };
    const recs = { Hawk: rec('Hawk', [kw('Flying')]) };
    const g = withLife(game([['Pup'], ['Hawk']], [['Pup'], ['Hawk']], extra, recs), 0, 8);
    g.t = apply(g.t, { type: 'tap', seat: 1, iids: g.field('Hawk', 1), tapped: true });
    toAttack(g);
    expect(attackAnswer(g)).toEqual(g.field('Pup'));
  });
  it('lethal damage: three attackers of 4, three small blockers, 5 life: all three block, never two on one', () => {
    const at = ['Brute', 'Brute', 'Brute'], de = ['Pup', 'Pup', 'Mouse'];
    const g = withLife(game([at, de], [at, de]), 1, 5);
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Brute') as never });
    for (let i = 0; i < 4 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.question?.text).toMatch(/block with which/);
    expect([...((decide(g, ai(g, 1)) as { answer: string[] }).answer)].sort()).toEqual([...g.field('Pup', 1), ...g.field('Mouse', 1)].sort());
  });
  it('"sacrifice this: put a +1/+1 counter on target creature": on mine, though theirs is better', () => {
    const extra: Record<string, CardSpec> = { Vial: ['Artifact', '', undefined, 1, '{1}'] };
    const recs = { Vial: rec('Vial', [act([{ kind: 'mana', mana: '{1}' }, { kind: 'sacrifice', what: { quantifier: 'this' } }], [{ kind: 'add_counters', what: target({ types: ['creature'] }), counter: '+1/+1', amount: 1 }])]) };
    const g = scene([], ['Forest', 'Vial', 'Mouse'], ['Colossus'], extra, recs);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'activate', iid: g.field('Vial')[0] });
    g.act(a!);
    expect(picks(g, p)).toEqual(g.field('Mouse'));
  });
  it('not cast or activated for nothing: adapt with a counter on it, lands sacrificed for lands, "exile each attacker" in a main phase', () => {
    const extra: Record<string, CardSpec> = { Shifter: SORC('{G}', 1), Wreck: SORC('{G}', 1), Growth: ['Creature — Ooze', '', ['0', '1'], 1, '{G}'] };
    const lands: ObjectSpec = { quantifier: 'any_number', types: ['land'] };
    const recs = {
      Shifter: spell('Shifter', [{ kind: 'sacrifice', who: 'you', what: lands }, { kind: 'search_library', who: 'you', countAmount: { ref: 'sacrificed_this_way' }, what: { quantifier: 'a', noun: 'card', zone: 'library', types: ['land'] }, to: 'battlefield', upTo: true, shuffle: true } as never]),
      Wreck: spell('Wreck', [{ kind: 'exile', what: { quantifier: 'each', types: ['creature'], is: ['attacking'], controller: 'target_player' } } as never]),
      Growth: rec('Growth', [act([{ kind: 'mana', mana: '{G}' }], [{ kind: 'keyword_action', name: 'adapt', amount: 2, what: { quantifier: 'this' } } as never])]),
    };
    expect(decide(...[scene(['Shifter', 'Wreck'], ['Forest'], ['Colossus'], extra, recs)].flatMap((g) => [g, ai(g)]) as [LiveTable, AiPlayer])).toMatchObject({ kind: 'pass' });
    const g = scene([], ['Forest', 'Growth'], [], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'activate' });
    const id = g.field('Growth')[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [id]: { ...g.t.cards[id], counters: { '+1/+1': 2 } } } };
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-52: pressing an advantage, X no bigger than needed', () => {
  it('three 2/2s against one 4/4 blocker and 7 life: they attack; at 40 life they don\'t', () => {
    const three = ['Pup', 'Pup', 'Pup'];
    for (const [life, n] of [[7, 3], [40, 0]] as const) {
      const g = withLife(game([three, ['Brute']], [three, ['Brute']]), 1, life);
      toAttack(g);
      expect(attackAnswer(g)).toHaveLength(n);
    }
  });
  it('"X damage to any target" with six lands: X = 4 for the 4/4; all of it when that finishes a player', () => {
    const six = Array(6).fill('Forest');
    const extra: Record<string, CardSpec> = { Blaze: SORC('{X}{G}', 1) };
    const recs = { Blaze: spell('Blaze', [{ kind: 'damage', to: 'any_target', amount: 'X' }]) };
    const g = scene(['Blaze'], six, ['Brute'], extra, recs);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', info: { x: 4 } });
    withLife(g, 1, 5);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', info: { x: 5 } });
  });
});

describe('PC-53: "for each player, up to one permanent that player controls"', () => {
  it('one target for each opponent, the best of each', () => {
    const shapes: Effect[] = [
      { kind: 'exile', what: { quantifier: 'any_number_target', types: ['creature'], controller: 'opponent', differentControllers: true } } as never,
      { kind: 'for_each', of: 'each_opponent', effects: [{ kind: 'exile', what: { quantifier: 'up_to_target', count: 1, noun: 'permanent', notTypes: ['land'], controller: 'that_player' } }] } as never,
    ];
    for (const shape of shapes) {
    const recs = { Grasp: rec('Grasp', [etbOf([shape])]) };
    const g = game([['Forest', 'Grasp'], ['Colossus', 'Brute'], ['Pup', 'Mouse']], [['Forest'], ['Colossus', 'Brute'], ['Pup', 'Mouse']], { Grasp: ['Enchantment', '', undefined, 1, '{G}'] }, recs);
    const p = ai(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grasp'), pay: { self: true } });
    for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const got = picks(g, p);
    expect([...got].sort()).toEqual([...g.field('Colossus', 1), ...g.field('Pup', 2)].sort());
    g.act({ kind: 'answer', seat: 0, answer: got as never });
    }
  });
});

describe('PC-54: from the second audit', () => {
  it('a creature land is tapped for mana after the plain lands, then attacks', () => {
    const g = scene(['Mouse'], ['Vault Hollow', 'Forest', 'Forest'], []);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Mouse') });
    expect(JSON.stringify(a)).not.toContain(g.field('Vault Hollow')[0]);
    g.act(a!);
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(decide(g, p)).toMatchObject({ kind: 'activate', iid: g.field('Vault Hollow')[0] });
  });
  it('several opponents: a creature land attacks when one of them is open', () => {
    const mine = ['Vault Hollow', 'Forest'];
    const g = game([mine, ['Colossus'], []], [mine, ['Colossus'], []]);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'activate', iid: g.field('Vault Hollow')[0] });
  });
  it("no land drop while an effect says you can't play lands", () => {
    const recs = { Mine: rec('Mine', [{ kind: 'static', effect: { kind: 'cant', who: 'you', action: 'play_lands' } } as never]) };
    const extra: Record<string, CardSpec> = { Mine: ['Enchantment', '', undefined, 1, '{G}'] };
    expect(decide(scene(['Forest'], [], [], extra, recs), ai(scene(['Forest'], [], [], extra, recs)))).toMatchObject({ kind: 'play_land' });
    const g = scene(['Forest'], ['Mine'], [], extra, recs);
    expect(decide(g, ai(g))?.kind).not.toBe('play_land');
  });
  it('champion: only with a creature to champion', () => {
    const extra: Record<string, CardSpec> = { Leader: ['Creature — Dog', '', ['5', '5'], 4, '{3}{G}'] };
    const recs = { Leader: rec('Leader', [{ kind: 'keyword', name: 'champion', param: 'a Dog' } as never]) };
    const lands = Array(4).fill('Forest');
    const no = scene(['Leader'], [...lands, 'Mouse'], [], extra, recs), yes = scene(['Leader'], [...lands, 'Pup'], [], extra, recs);
    expect(decide(no, ai(no))?.kind).not.toBe('cast');
    expect(decide(yes, ai(yes))).toMatchObject({ kind: 'cast', iid: yes.hand('Leader') });
  });
  it('identical blockers: how many block each attacker follows the plan', () => {
    const g = game([['Forest'], ['Pup']], [['Forest'], ['Pup']]);
    const p = ai(g) as unknown as { plannedBlocks: Map<string, string>; answer: (v: unknown, q: unknown, s: unknown) => unknown };
    const b = g.field('Pup', 1)[0];
    p.plannedBlocks = new Map([[b, 'y']]);
    const view = viewFor(g.t, 0);
    const q = { kind: 'divide', seat: 0, total: 1, parts: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }], preset: [1, 0], text: 'P: 1 Pup block — how many block each attacker?' };
    expect(p.answer(view, q, g.snap)).toEqual([0, 1]);
  });
});

describe('PC-55: costs from the graveyard, ward, "target opponent" and then nothing', () => {
  it('escape: the card itself is no part of its cost (two others needed)', () => {
    const extra: Record<string, CardSpec> = { Riser: ['Creature — Giant', '', ['6', '6'], 2, '{1}{G}'] };
    const recs = { Riser: rec('Riser', [{ kind: 'keyword', name: 'escape', param: '{G}{G}', cost: [{ kind: 'mana', mana: '{G}{G}' }, { kind: 'exile', what: { quantifier: 'another', noun: 'card', zone: 'graveyard', controller: 'you', count: 2 } }] } as never]) };
    const at = (yard: string[]) => {
      const g = game([['Forest', 'Forest', 'Riser', ...yard], []], [['Forest', 'Forest'], []], extra, recs);
      for (const n of ['Riser', ...yard]) g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'graveyard' });
      return g;
    };
    const no = at(['Brute']), yes = at(['Brute', 'Wall']);
    expect(decide(no, ai(no))?.kind).not.toBe('cast');
    expect(decide(yes, ai(yes))).toMatchObject({ kind: 'cast', iid: yes.t.players[0].zones.graveyard.find((i) => yes.t.defs[yes.t.cards[i].defId].name === 'Riser') });
  });
  it('ward {3}: no removal for it without the mana; with the mana, yes', () => {
    const extra: Record<string, CardSpec> = { Shy: ['Creature — Elk', 'Ward {3}', ['6', '6'], 6, '{5}{G}'] };
    const recs = { Shy: rec('Shy', [{ kind: 'keyword', name: 'ward', param: '{3}', cost: [{ kind: 'mana', mana: '{3}' }] } as never]) };
    const poor = scene(['Fell Word'], ['Forest', 'Forest'], ['Shy'], extra, recs);
    expect(decide(poor, ai(poor))?.kind).not.toBe('cast');
    const rich = scene(['Fell Word'], Array(5).fill('Forest'), ['Shy'], extra, recs);
    expect(decide(rich, ai(rich))).toMatchObject({ kind: 'cast', iid: rich.hand('Fell Word') });
  });
  it('"target opponent", then a count that is 0: not cast', () => {
    const recs = { Gather: spell('Gather', [{ kind: 'target', who: 'target_opponent' } as never, { kind: 'return_from_graveyard', what: { quantifier: 'up_to_target', countAmount: { countOf: { quantifier: 'each', noun: 'permanent', colors: ['black'], controller: 'target_player' } }, noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'hand' } as never]) };
    const g = game([['Forest', 'Forest', 'Gather', 'Brute'], ['Pup']], [['Forest', 'Forest'], ['Pup']], { Gather: SORC('{1}{G}', 2) }, recs);
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand('Brute')], to: 'graveyard' });
    expect(decide(g, ai(g))?.kind).not.toBe('cast');
  });
});

describe('PC-56: removal that works only on some targets ("if its mana value is 2 or less")', () => {
  const small = { kind: 'that_is', what: { quantifier: 'that', stat: { stat: 'mana_value', op: '<=', value: 2 } } };
  const recs = { Shove: spell('Shove', [{ kind: 'if', condition: small, then: [{ kind: 'destroy', what: target({ types: ['creature'] }) }] } as never]) };
  const extra: Record<string, CardSpec> = { Shove: SORC('{G}', 1) };
  it('aimed at the one it destroys, not at the best one', () => {
    const g = scene(['Shove'], ['Forest'], ['Colossus', 'Pup', 'Mouse'], extra, recs);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Shove') });
    g.act(a!);
    expect(picks(g, p)).toEqual(g.field('Pup', 1));
  });
  it('not cast when it destroys none of theirs', () => {
    const g = scene(['Shove'], ['Forest'], ['Colossus', 'Brute'], extra, recs);
    expect(decide(g, ai(g))?.kind).not.toBe('cast');
  });
});

describe('PC-57: a creature land attacks when the attack made with it is a good one', () => {
  const animates = (g: LiveTable) => { const a = decide(g, ai(g)); return a?.kind === 'activate' && g.field('Vault Hollow').includes(a.iid); };
  it('past a blocker that could kill it, when it makes the attack lethal; not at 40 life', () => {
    for (const [life, yes] of [[4, true], [40, false]] as const) {
      const g = withLife(scene([], ['Vault Hollow', 'Forest', 'Pup', 'Pup'], ['Colossus']), 1, life);
      expect([life, animates(g)]).toEqual([life, yes]);
    }
  });
  it('"{X}{G}: this becomes an X/X": with all the mana left, past a smaller blocker', () => {
    const recs = { 'Hydra Den': rec('Hydra Den', [mana(['{G}']), act([{ kind: 'mana', mana: '{X}{G}' }], [{ kind: 'becomes', what: { quantifier: 'this' }, addTypes: ['creature'], power: 'X', toughness: 'X', duration: 'end_of_turn' } as never])]) };
    const at = (forests: number) => scene([], ['Hydra Den', ...Array(forests).fill('Forest')], ['Pup'], { 'Hydra Den': ['Land', '', undefined, 0] }, recs);
    const big = at(4), small = at(2);
    expect(decide(big, ai(big))).toMatchObject({ kind: 'activate', iid: big.field('Hydra Den')[0], x: 3 });
    expect(decide(small, ai(small))?.kind).not.toBe('activate');
  });
  it('before the spells when it makes the attack lethal', () => {
    for (const [life, kind] of [[4, 'activate'], [40, 'cast']] as const) {
      const g = withLife(scene(['Pup'], ['Vault Hollow', 'Forest', 'Forest', 'Pup'], []), 1, life);
      expect(decide(g, ai(g))).toMatchObject({ kind });
    }
  });
  it('once animated, it isn\'t tapped for a spell before the attack', () => {
    const g = withLife(scene(['Mouse'], ['Vault Hollow', 'Forest', 'Pup'], []), 1, 4);
    const den = g.field('Vault Hollow')[0];
    expect(decide(g, ai(g))).toMatchObject({ kind: 'activate', iid: den });
    // The spell costs what only the land could still pay.
    const h = withLife(scene(['Grey Tool'], ['Vault Hollow', 'Forest', 'Pup'], [], { 'Grey Tool': ['Creature — Rat', '', ['1', '1'], 1, '{1}'] }), 1, 4);
    const p = ai(h);
    for (let i = 0; i < 8 && h.t.step === 'main1'; i++) { const st = aiStep(h.t, h.snap.stack.priority ?? 0, h.snap.stack.priority === 1 ? ai(h, 1) : p, h.behaviourOf)!; h.t = st.events.reduce(apply, h.t); }
    expect(h.t.cards[h.field('Vault Hollow')[0]].tapped).toBe(false);
  });
  it('a mana rock pays before it does', () => {
    const recs = { Rock: rec('Rock', [mana(['{C}'])]) };
    const g = scene(['Pup'], ['Vault Hollow', 'Forest', 'Rock'], [], { Rock: ['Artifact', '', undefined, 2, '{2}'] }, recs);
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Pup') });
    expect(JSON.stringify(a)).not.toContain(g.field('Vault Hollow')[0]);
  });
});

describe('PC-58: nobody goes along in a wide attack only to be blocked and die', () => {
  it('two blockers that kill a 3/2 together: it stays home at 40 life, and goes when the attack is lethal with it', () => {
    const extra: Record<string, CardSpec> = { Hireling: ['Creature — Rogue', '', ['3', '2'], 4, '{3}{G}'] };
    const mine = ['Brute', 'Brute', 'Wall', 'Wall', 'Hireling'];
    for (const [life, goes] of [[40, false], [9, true]] as const) {
      const g = withLife(game([mine, ['Mouse', 'Mouse']], [mine, ['Mouse', 'Mouse']], extra), 1, life);
      toAttack(g);
      const got = attackAnswer(g);
      expect(got).toEqual(expect.arrayContaining([...g.field('Brute'), ...g.field('Wall')]));
      expect([life, got.includes(g.field('Hireling')[0])]).toEqual([life, goes]);
    }
  });
  it('1/1s into two big blockers: home at 40 life; tokens by the dozen still go', () => {
    const at = (n: number, token: boolean) => {
      const mine = ['Colossus', ...Array(n).fill('Mouse')], theirs = ['Brute', 'Brute'];
      const g = game([mine, theirs], [mine, theirs]);
      if (token) g.t = { ...g.t, cards: Object.fromEntries(Object.entries(g.t.cards).map(([k, c]) => [k, g.field('Mouse').includes(k) ? { ...c, isToken: true } : c])) };
      toAttack(g);
      return attackAnswer(g).filter((i) => g.field('Mouse').includes(i)).length;
    };
    expect(at(4, false)).toBe(0);
    expect(at(12, true)).toBe(12);
  });
});

describe('PC-59: the exact payment, from the fewest sources', () => {
  const extra: Record<string, CardSpec> = { 'Great Stag': ['Creature — Elk', '', ['0', '3'], 3, '{2}{G}'], 'Grey Rock': ['Artifact', '', undefined, 1, '{1}'] };
  const recs = { 'Great Stag': rec('Great Stag', [mana(['{G}'], [{ kind: 'tap' }], { amount: 3 })]), 'Grey Rock': rec('Grey Rock', [mana(['{C}'], [{ kind: 'tap' }], { amount: 2 })]) };
  const paidWith = (g: LiveTable) => (decide(g, ai(g)) as Extract<RulesAction, { kind: 'cast' }>).pay?.sources?.map((x) => g.t.defs[g.t.cards[x.iid].defId].name).sort();
  it('{2}{G}: the creature that makes three, and the Forests are left for the next spell', () => {
    expect(paidWith(scene(['Three Beast'], ['Forest', 'Forest', 'Forest', 'Great Stag'], [], extra, recs))).toEqual(['Great Stag']);
  });
  it('{1}{G}: a Forest for {G}, the two-mana rock not wasted on {1}', () => {
    expect(paidWith(scene(['Pup'], ['Forest', 'Forest', 'Great Stag', 'Grey Rock'], [], extra, recs))).toEqual(['Forest', 'Forest']);
  });
  it('{3}{G}: the rock and two Forests, nothing left over', () => {
    expect(paidWith(scene(['Brute'], ['Forest', 'Forest', 'Forest', 'Grey Rock'], [], extra, recs))).toEqual(['Forest', 'Forest', 'Grey Rock']);
  });
});

describe('The decision log: what the computer weighed', () => {
  it('a cast: the chosen one first, the others with their value or why not, five at most, and new each time', () => {
    const g = scene(['Bully', 'Pup', 'Colossus', 'Fell Word', 'Mouse', 'Boss'], ['Forest', 'Forest', 'Forest'], []);
    const p = ai(g);
    decide(g, p);
    expect(p.considered[0]).toMatchObject({ what: 'cast Bully', chosen: true, why: expect.stringMatching(/cast Bully/) });
    expect(p.considered.length).toBeLessThanOrEqual(5);
    expect(p.considered.slice(1).every((x) => !x.chosen)).toBe(true);
    expect(p.considered[1].value!).toBeLessThanOrEqual(p.considered[0].value!);
    expect(p.considered).toContainEqual({ what: 'cast Fell Word', why: expect.any(String) });
    const none = scene(['Colossus'], ['Forest'], []);
    const q = ai(none);
    decide(none, q);
    expect(q.considered).toEqual([{ what: 'pass', why: 'nothing worth doing: pass', chosen: true }, { what: 'cast Colossus', why: "can't pay" }]);
  });
  it('aiStep carries it, with the refused actions and the engine\'s words', () => {
    const g = scene(['Pup', 'Colossus'], ['Forest', 'Forest'], []);
    g.act({ kind: 'pass_level', seat: 0, level: 'computer' }); // (its first step sets this: not what is tested)
    const p = ai(g);
    const st = aiStep(g.t, 0, p, g.behaviourOf)!;
    expect(st.considered[0]).toMatchObject({ what: 'cast Pup', chosen: true });
    expect(st.refusals).toEqual([]);
    const h = scene(['Colossus'], ['Forest'], []);
    h.act({ kind: 'pass_level', seat: 0, level: 'computer' });
    const bad = { kind: 'cast', seat: 0, iid: 'nothing' } as RulesAction;
    const stubborn = { seat: 0, why: 'try it', decide: () => bad, noteRefusal: () => undefined, considered: [{ what: 'cast Colossus', chosen: true }] };
    const r = aiStep(h.t, 0, stubborn, h.behaviourOf)!;
    expect(r.refusals[0]).toEqual({ action: bad, error: expect.any(String) });
    expect(r.considered.filter((x) => x.chosen)).toEqual([{ what: 'pass', why: 'pass', chosen: true }]);
    expect(r.text).toBeNull();
  });
});

describe('PC-62: ninjutsu, the swap weighed for what it gives and gives up', () => {
  const nin = (name: string, more: Ability[] = [], cost = '{G}') => rec(name, [act([{ kind: 'mana', mana: cost }], [], { zone: 'hand', keyword: 'ninjutsu' } as never), ...more]);
  const onHit = (what: ObjectSpec, effects: Effect[]): Ability => ({ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what }, effects } as Ability);
  const draw = (n: number): Effect[] => [{ kind: 'draw', who: 'you', amount: n }];
  const extra: Record<string, CardSpec> = {
    Whelp: ['Creature — Dragon', 'Flying', ['5', '5'], 0, ''], Sneak: ['Creature — Rogue', 'Flying', ['1', '1'], 1, '{G}'],
    Shade: ['Creature — Human Ninja', '', ['2', '2'], 4, '{3}{G}'], 'Great Shade': ['Creature — Human Ninja', '', ['2', '2'], 4, '{3}{G}'],
    Warlord: ['Legendary Creature — Goblin', '', ['3', '4'], 4, '{3}{G}'],
  };
  const recs = {
    Shade: nin('Shade', [onHit({ quantifier: 'this' }, draw(1))]), 'Great Shade': nin('Great Shade', [onHit({ quantifier: 'this' }, draw(3))]),
    // Whenever one or more creatures you control that entered this turn deal combat damage to a player, create a 5/5 token with flying.
    Warlord: rec('Warlord', [onHit({ quantifier: 'one_or_more', types: ['creature'], controller: 'you', enteredThisTurn: true } as ObjectSpec, [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Whelp', power: '5', toughness: '5', colors: ['red'], types: ['creature', 'Dragon'], keywords: ['flying'] } } as Effect])]),
  };
  const at = (hand: string[], field: string[], theirs: string[] = []) => {
    const g = scene(hand, field, theirs, extra, recs);
    g.t = { ...g.t, cards: Object.fromEntries(Object.entries(g.t.cards).map(([k, c]) => [k, g.field('Whelp').includes(k) ? { ...c, isToken: true } : c])) };
    return g;
  };
  /** Attack with `who`, nobody blocks, and the computer's decision after blocks. */
  const swap = (g: LiveTable, who: string[]) => {
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: who.map((n) => g.field(n)[0]) });
    for (let i = 0; i < 20 && !(g.t.step === 'declare_blockers' && g.snap.stack.priority === 0 && !g.snap.pending); i++) g.act(g.snap.pending ? { kind: 'answer', seat: g.snap.pending.seat, answer: [] } : { kind: 'pass', seat: g.snap.stack.priority! });
    const p = ai(g);
    const a = decide(g, p);
    return { a, p, ninja: a?.kind === 'activate' };
  };
  it('a 5/5 token isn\'t given up for a 2/2 that draws a card, and the reason is in the log', () => {
    const r = swap(at(['Shade'], ['Forest', 'Whelp']), ['Whelp']);
    expect(r.a?.kind).toBe('pass');
    expect(r.p.considered).toContainEqual({ what: 'ninjutsu Shade', value: expect.any(Number), why: 'giving up Whelp costs more than it brings' });
  });
  it('it is for a trigger worth more than the token, with a permanent that rewards creatures that just entered, and when lethal', () => {
    expect(swap(at(['Great Shade'], ['Forest', 'Whelp']), ['Whelp']).ninja).toBe(true);
    expect(swap(at(['Shade'], ['Forest', 'Whelp', 'Warlord']), ['Whelp']).ninja).toBe(true);
    const more = { ...recs, Shade: nin('Shade', []) }, big = { ...extra, Shade: ['Creature — Human Ninja', '', ['6', '1'], 4, '{3}{G}'] as CardSpec };
    for (const [life, yes] of [[6, true], [40, false]] as const) {
      const g = withLife(scene(['Shade'], ['Forest', 'Whelp'], [], big, more), 1, life);
      g.t = { ...g.t, cards: { ...g.t.cards, [g.field('Whelp')[0]]: { ...g.t.cards[g.field('Whelp')[0]], isToken: true } } };
      expect([life, swap(g, ['Whelp']).ninja]).toEqual([life, yes]);
    }
  });
  it('a lethal attack is not undone', () => {
    expect(swap(withLife(at(['Great Shade'], ['Forest', 'Whelp']), 1, 5), ['Whelp']).ninja).toBe(false);
  });
  it('the small attacker goes back, not the token', () => {
    const g = at(['Shade'], ['Forest', 'Whelp', 'Sneak']);
    const r = swap(g, ['Whelp', 'Sneak']);
    expect(r.p.why).toBe('ninjutsu: Shade in for Sneak');
  });
  it('an attacker it took goes to its owner\'s hand: nothing to cast again, lost for good, or no loss when it goes home as the turn ends', () => {
    const g = at(['Shade'], ['Forest', 'Sneak']), sneak = g.field('Sneak')[0], shade = g.hand('Shade');
    type Inside = { swapGain(v: unknown, c: unknown, ninja: string, back: string, all: string[], at: number): number; charsOf(v: unknown): unknown };
    const gain = (owner: number, turn = false) => {
      const r = g.t.rules as unknown as { overlay: { effects?: object[] } };
      const t = { ...g.t, cards: { ...g.t.cards, [sneak]: { ...g.t.cards[sneak], owner } }, rules: { ...r, overlay: { ...r.overlay, effects: turn ? [{ kind: 'control', iid: sneak, controller: 0, until: 'end_of_turn' }] : [] } } } as unknown as typeof g.t;
      const p = ai(g) as unknown as Inside, v = viewFor(t, 0);
      return p.swapGain(v, p.charsOf(v), shade, sneak, [sneak], 1);
    };
    // Its own costs half its mana value to cast again (0.5); a 1/1 of theirs kept for good is worth 1.4; one going home costs nothing.
    expect([gain(1, true) - gain(0), gain(1) - gain(0)].map((n) => Math.round(n * 10) / 10)).toEqual([0.5, -0.9]);
  });
  it('main 1 keeps the mana for it: a spell beside it is cast, one in its place waits for main 2, a far bigger one doesn\'t', () => {
    const say = (hand: string[], forests: number, field = ['Sneak'], theirs: string[] = ['Pup']) => { const g = at(hand, [...Array(forests).fill('Forest'), ...field], theirs); const p = ai(g); const a = decide(g, p); return a?.kind === 'cast' ? p.why : `${a?.kind}: ${p.considered.find((x) => /main 2/.test(x.why ?? ''))?.what}`; };
    expect(say(['Shade', 'Pup'], 2)).toBe('pass: cast Pup');
    expect(say(['Shade', 'Pup'], 3)).toMatch(/^cast Pup/);
    expect(say(['Shade', 'Colossus'], 7)).toMatch(/^cast Colossus/);
    // Nothing that gets through: nothing to keep it for.
    expect(say(['Shade', 'Pup'], 2, ['Pup'], ['Colossus'])).toMatch(/^cast Pup/);
  });
});

describe('PC-65: spells that are certain to do nothing', () => {
  const inYard = (g: LiveTable, seat: number, ...names: string[]) => {
    for (const n of names) { const id = g.t.players[seat].zones.hand.find((i) => g.t.defs[g.t.cards[i].defId].name === n)!; g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, hand: p.zones.hand.filter((i) => i !== id), graveyard: [...p.zones.graveyard, id] } } : p)) }; }
    return g;
  };
  const creatureCard = { types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' } as const;
  const casts = (effects: Effect[], field: string[] = [], theirs: string[] = [], dead: string[] = [], extra: Record<string, CardSpec> = {}) => {
    const g = inYard(scene(['Rite', ...dead], ['Forest', ...field], theirs, { Rite: SORC('{G}', 1), ...extra }, { Rite: spell('Rite', effects) }), 0, ...dead);
    const p = ai(g);
    const a = decide(g, p);
    return { cast: a?.kind === 'cast' && a.iid === g.hand('Rite'), p, g };
  };
  it('up to two creature cards of small total mana value, then counters "on one of them"', () => {
    const rite: Effect[] = [{ kind: 'return_from_graveyard', what: { quantifier: 'up_to_target', ...creatureCard, count: 2, totalManaValue: { op: '<=', value: 3 } } as never, to: 'battlefield' }, { kind: 'add_counters', what: { quantifier: 'one_of_those' }, counter: 'menace', amount: 1 }];
    expect(casts(rite).cast).toBe(false);
    expect(casts(rite, [], [], ['Colossus']).cast).toBe(false);
    expect(casts(rite, [], [], ['Bully']).cast).toBe(true);
  });
  it('"with total mana value 3 or less": those that fit together, not the best one alone', () => {
    const back: Effect[] = [{ kind: 'return_from_graveyard', what: { quantifier: 'up_to_target', ...creatureCard, count: 2, totalManaValue: { op: '<=', value: 3 } } as never, to: 'battlefield' }];
    const r = casts(back, [], [], ['Brute', 'Pup', 'Mouse']);
    r.g.act({ kind: 'cast', seat: 0, iid: r.g.hand('Rite'), pay: { self: true } } as RulesAction);
    expect(picks(r.g, r.p).map((i) => r.g.t.defs[r.g.t.cards[i].defId].name).sort()).toEqual(['Mouse', 'Pup']);
  });
  it('creature cards of a chosen type: none in the graveyard; else the type that comes back is chosen', () => {
    const back = (quantifier: string): Effect => ({ kind: 'return_from_graveyard', what: { quantifier, ...creatureCard, ofChosen: 'creature_type' } as never, to: 'battlefield' });
    const rite: Effect[] = [{ kind: 'choose', who: 'you', choice: 'creature_type' }, { kind: 'if', condition: { kind: 'foretold' }, then: [back('each')], else: [back('up_to')] }];
    expect(casts(rite, ['Mouse', 'Mouse']).cast).toBe(false);
    const r = casts([rite[0], back('each')], ['Mouse', 'Mouse'], [], ['Brute']);
    expect(r.cast).toBe(true);
    for (let i = 0; i < 8 && r.g.question?.kind !== 'choose_option'; i++) { const seat = r.g.snap.pending?.seat ?? r.g.snap.stack.priority ?? 0; r.g.t = aiStep(r.g.t, seat, seat === 0 ? r.p : ai(r.g, 1), r.g.behaviourOf)!.events.reduce(apply, r.g.t); }
    decide(r.g, r.p);
    expect(r.p.why).toMatch(/^creature type Ogre/);
  });
  it('a number the board makes 0: tokens for each, a search for as many as are tapped', () => {
    const forEach: Effect[] = [{ kind: 'create_token', who: 'you', amount: { countOf: { quantifier: 'each', controller: 'you', subtypes: ['Mouse'] } }, token: { name: 'Mouse', power: '1', toughness: '1', types: ['creature', 'Mouse'] } } as Effect];
    expect([casts(forEach).cast, casts(forEach, ['Mouse']).cast]).toEqual([false, true]);
    const seek: Effect[] = [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', types: ['land'], supertypes: ['basic'] }, countAmount: { countOf: { quantifier: 'each', types: ['creature'], controller: 'you', is: ['tapped'] } }, upTo: true, to: 'battlefield', shuffle: true } as Effect];
    expect(casts(seek, ['Mouse']).cast).toBe(false);
  });
  it('a token copy: not of its only creature when that is legendary, and never of the legendary one', () => {
    const copy: Effect[] = [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'target', controller: 'you', types: ['creature'] } } } as Effect];
    expect(casts(copy, ['Boss']).cast).toBe(false);
    const r = casts(copy, ['Boss', 'Mouse']);
    expect(r.cast).toBe(true);
    r.g.act({ kind: 'cast', seat: 0, iid: r.g.hand('Rite'), pay: { self: true } } as RulesAction);
    expect(picks(r.g, r.p)).toEqual(r.g.field('Mouse'));
  });
  it('goad when they are all goaded already', () => {
    const goad: Effect[] = [{ kind: 'keyword_action', name: 'goad', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' } } as Effect];
    expect(casts(goad, [], ['Mouse']).cast).toBe(true);
    const g = scene(['Rite'], ['Forest'], ['Mouse'], { Rite: SORC('{G}', 1) }, { Rite: spell('Rite', goad) });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rite'), pay: { self: true } } as RulesAction);
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const view = viewFor(g.t, 0), p = ai(g);
    expect((p as unknown as { idle(v: unknown, e: Effect[], i: null): string | null }).idle(view, goad, null)).toBe('they are goaded already');
  });
  it('a 0/0 with devour gives up lands enough to live, and isn\'t cast with nothing to give up', () => {
    const extra: Record<string, CardSpec> = { Maw: ['Creature — Leviathan', 'Devour land 3', ['0', '0'], 1, '{G}'] }, recs = { Maw: rec('Maw', [kw('devour', 'land 3')]) };
    const few = scene(['Maw'], ['Forest'], [], extra, recs);
    expect(decide(few, ai(few))?.kind).toBe('pass');
    const g = scene(['Maw'], Array(9).fill('Forest'), [], extra, recs), p = ai(g);
    for (let i = 0; i < 10 && !g.field('Maw').length; i++) { const seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0; g.t = aiStep(g.t, seat, seat === 0 ? p : ai(g, 1), g.behaviourOf)!.events.reduce(apply, g.t); }
    expect(g.t.cards[g.field('Maw')[0]].counters['+1/+1']).toBe(9);
    expect(g.field('Forest')).toHaveLength(6);
  });
  it('conspire taps two creatures or none; a replacement only a player can carry out is declined', () => {
    const g = scene([], ['Mouse', 'Mouse', 'Boss'], []);
    const q = { kind: 'choose_objects', seat: 0, among: [...g.field('Boss'), ...g.field('Mouse')], min: 0, max: 2, text: 'A: Rite — conspire: tap two untapped creatures you control that share a colour with it to copy it?' };
    expect((ask(g, q) as string[]).length).toBe(0); // they can still attack
    g.t = { ...g.t, step: 'main2' };
    expect([...(ask(g, q) as string[])].sort()).toEqual([...g.field('Mouse')].sort());
    expect(ask(g, { kind: 'may', seat: 0, text: 'A: Relic — replace drawing 3 cards with its effect? (you then do it by hand)' })).toBe(false);
  });
});

describe('PC-66: double strike counts twice when it decides its blocks', () => {
  it('two attackers with 7 power at 26 life: chump blocks when they have double strike, none without', () => {
    for (const [words, blocks] of [['Double strike', true], ['', false]] as const) {
      const extra: Record<string, CardSpec> = { Twin: ['Creature — Giant', words, ['7', '7'], 7, '{6}{G}'] };
      const recs = { Twin: rec('Twin', words ? [kw('double strike')] : []) };
      const g = withLife(game([['Twin', 'Twin'], ['Mouse', 'Mouse', 'Mouse']], [['Twin', 'Twin'], ['Mouse', 'Mouse', 'Mouse']], extra, recs), 1, 26);
      toAttack(g);
      g.act({ kind: 'answer', seat: 0, answer: g.field('Twin') });
      for (let i = 0; i < 10 && !/block with which/i.test(g.question?.text ?? ''); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
      const got = attackAnswer(g, ai(g, 1));
      expect([words, got.length > 0]).toEqual([words, blocks]);
    }
  });
  // (At 2 life three Walls don't save it: none is thrown away.)
  // (At 2 life nothing saves it: it blocks all the same, with one. A player who is dead anyway loses nothing by it.)
  it('a lethal trampler: as many blockers as it takes together, when that saves it', () => {
    const extra: Record<string, CardSpec> = { Rex: ['Creature — Dinosaur', 'Trample', ['12', '12'], 8, '{7}{G}'] };
    const recs = { Rex: rec('Rex', [kw('trample')]) };
    for (const [life, n] of [[4, 3], [2, 1]] as const) {
      const walls = ['Wall', 'Wall', 'Wall'];
      const g = withLife(game([['Rex'], walls], [['Rex'], walls], extra, recs), 1, life);
      toAttack(g);
      g.act({ kind: 'answer', seat: 0, answer: g.field('Rex') });
      for (let i = 0; i < 10 && !/block with which/i.test(g.question?.text ?? ''); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
      expect([life, attackAnswer(g, ai(g, 1)).length]).toEqual([life, n]);
    }
  });
});

describe('a card it took is not one of its own (108.3, 400.3)', () => {
  const taken = (g: LiveTable, ...iids: string[]) => { g.t = { ...g.t, cards: { ...g.t.cards, ...Object.fromEntries(iids.map((i) => [i, { ...g.t.cards[i], owner: 1 }])) } }; return g; };
  it('a land returned to its owner\'s hand: its own goes, not the one it took', () => {
    for (const k of [0, 1]) {
      const g = scene([], ['Forest', 'Forest', 'Forest'], []), lands = g.field('Forest').slice(0, 2);
      const a = ask(taken(g, lands[k]), { kind: 'choose_objects', seat: 0, among: lands, min: 1, max: 1, text: "Return a land you control to its owner's hand" });
      expect(a).toEqual([lands[1 - k]]);
    }
  });
  it('what it may turn up from its library is guessed from its own cards', () => {
    const finder: Ability = { kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', types: ['creature'] }, to: 'battlefield' } as unknown as Effect] };
    const extra: Record<string, CardSpec> = { Finder: ['Creature — Elf', '', ['1', '1'], 1, '{G}'], Giant: ['Creature — Giant', '', ['9', '9'], 9, '{8}{G}'] };
    type Inside = { attackGain(v: unknown, c: unknown, a: string): number; charsOf(v: unknown): unknown };
    const gain = (g: LiveTable) => { const p = ai(g) as unknown as Inside, v = viewFor(g.t, 0); return p.attackGain(v, p.charsOf(v), g.field('Finder')[0]); };
    const at = (field: string[]) => scene([], ['Forest', 'Finder', ...field], [], extra, { Finder: rec('Finder', [finder]) });
    const mine = at(['Giant']), theirs = at(['Giant']);
    expect(gain(taken(theirs, theirs.field('Giant')[0]))).toBe(gain(at([])));
    expect(gain(mine)).toBeGreaterThan(gain(at([])));
  });
});
