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
    expect(a.pay?.sources.map((x) => x.iid)).toEqual(g.field('Forest'));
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
