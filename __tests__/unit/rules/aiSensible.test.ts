/**
 * Sensible play by the computer (rules/ai/), one describe per class found by reading computer-vs-computer traces
 * (PC-20 …): made-up cards with their records given directly, run through the real engine.
 */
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
  it('"destroy target creature" skips an indestructible creature worth more', () => {
    const g = game([['Forest', 'Forest', 'Fell Word'], ['Colossus', 'Pup']], [['Forest', 'Forest'], ['Colossus', 'Pup']], {}, { Colossus: rec('Colossus', [kw('Indestructible')]) });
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
  it('six 2/2s and a 3/2 commander against one 3/3: the 2/2s go, the commander stays', () => {
    const six = ['Pup', 'Pup', 'Pup', 'Pup', 'Pup', 'Pup'];
    const g = game([[...six, 'Chief'], ['Wall']], [[...six, 'Chief'], ['Wall']], { Chief: ['Legendary Creature — Dog', '', ['3', '2'], 3, '{2}{G}'] });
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
  const extra: Record<string, CardSpec> = { Tollgate: ['Enchantment', '', undefined, 3, '{2}{G}'] };
  const recs = { Tollgate: rec('Tollgate', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{2}' }] } } } as never]) };
  it('two lands, a tax of {2}, a 7/7 and a 4/4: only the 7/7 attacks, and the tax is paid', () => {
    const g = toAttack(scene([], ['Forest', 'Forest', 'Colossus', 'Brute'], ['Tollgate'], extra, recs));
    const p = ai(g);
    const got = attackAnswer(g, p);
    expect(got).toEqual(g.field('Colossus'));
    g.act({ kind: 'answer', seat: 0, answer: got as never });
    expect(g.question?.kind).toBe('pay');
    expect(decide(g, p)).toMatchObject({ kind: 'answer', answer: true });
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
