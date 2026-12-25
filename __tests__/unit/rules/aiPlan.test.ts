/**
 * LABS "Smart AI": the deck's game plan (rules/ai/plan.ts) checked against its schema and the deck, and the
 * computer playing it (player.ts, mulligan.ts) through the real engine, with made-up cards and a made-up plan.
 * No network: the plan is a recorded fixture.
 */
import { apply } from '@/game';
import type { CardDef, TableDeck } from '@/game/types';
import { viewFor } from '@/game/view';
import { keepable } from '@/rules/ai/mulligan';
import { deckKey, planGaps, planWords, validatePlan, PLAN_SCHEMA, type GamePlan } from '@/rules/ai/plan';
import { AiPlayer } from '@/rules/ai/player';
import { NORMAL } from '@/rules/ai/weights';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Old Drummer': ['Legendary Creature — Centaur Druid', '', ['2', '5'], 4, '{2}{G}{G}'],
  Lurker: ['Creature — Beast', 'Morph {1}{G}', ['5', '5'], 5, '{4}{G}'],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Hill Brute': ['Creature — Giant', '', ['4', '4'], 4, '{3}{G}'],
  'Field Mouse': ['Creature — Mouse', '', ['1', '1'], 1, '{G}'],
};

const def = (name: string): CardDef => ({ id: name, name, typeLine: CARDS[name][0], oracleText: CARDS[name][1], imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: null, toughness: null, manaCost: CARDS[name][4] ?? null, manaValue: CARDS[name][3] ?? 0 });
const DECK: TableDeck = { deckId: 'd', name: 'Faces', commanders: [def('Old Drummer')], library: ['Forest', 'Lurker', 'Grizzly Bears', 'Hill Brute', 'Field Mouse'].map((n) => ({ def: def(n), quantity: n === 'Forest' ? 30 : 4 })) };

/** A recorded plan, the shape Claude answers in. */
const RAW = {
  strategy: 'Get Old Drummer out, then cast creatures face down and flip them for value.',
  cards: [
    { name: 'Old Drummer', role: 'engine', priority: 10 },
    { name: 'Lurker', role: 'payoff', priority: 8 },
    { name: 'Field Mouse', role: 'utility', priority: 9 },
    { name: 'Not In This Deck', role: 'finisher', priority: 10 },
  ],
  rules: [
    { kind: 'only_with', card: 'Hill Brute', other: 'Old Drummer' },
    { kind: 'cast_before', card: 'Old Drummer', other: 'Lurker' },
    { kind: 'hold_for_response', card: 'Grizzly Bears', other: null },
  ],
  mulligan: { minLands: 3, maxLands: 4, wants: ['Old Drummer'] },
  targets: ['commander', 'creature', 'nonsense'],
  attack: 'aggressive',
  ways: [{ card: 'Lurker', way: 'face_down', needs: 'Old Drummer' }, { card: 'Grizzly Bears', way: 'foretell', needs: null }],
};
const PLAN = validatePlan(RAW, DECK)!.plan;

describe('the plan: schema and validation against the deck', () => {
  it('the schema asks for every part, strict', () => {
    expect(PLAN_SCHEMA.required).toEqual(['strategy', 'role', 'combos', 'cards', 'rules', 'commander', 'fetch', 'deaths', 'threats', 'mulligan', 'targets', 'attack', 'ways']);
    expect(PLAN_SCHEMA.additionalProperties).toBe(false);
  });

  it('keeps what the deck has, drops unknown cards and values, lists the unknown names', () => {
    const v = validatePlan(RAW, DECK)!;
    expect(v.plan.cards.map((c) => c.name)).toEqual(['Old Drummer', 'Lurker', 'Field Mouse']);
    expect(v.unknown).toEqual(['Not In This Deck']);
    expect(v.plan.targets).toEqual(['commander', 'creature']);
    expect(v.plan.rules).toHaveLength(3);
    expect(v.plan.attack).toBe('aggressive');
  });

  it('clamps numbers and fixes a backwards land range', () => {
    const v = validatePlan({ ...RAW, cards: [{ name: 'lurker', role: 'payoff', priority: 99 }], mulligan: { minLands: 5, maxLands: 2, wants: [] } }, DECK)!;
    expect(v.plan.cards).toEqual([{ name: 'Lurker', role: 'payoff', priority: 10 }]);
    expect(v.plan.mulligan).toEqual({ minLands: 5, maxLands: 5, wants: [] });
  });

  it('a rule or way about an unknown card goes with it', () => {
    const v = validatePlan({ ...RAW, rules: [{ kind: 'only_with', card: 'Lurker', other: 'Ghost Card' }], ways: [{ card: 'Ghost', way: 'face_down', needs: null }] }, DECK)!;
    expect(v.plan.rules).toEqual([]);
    expect(v.plan.ways).toEqual([]);
  });

  it('not a plan, no strategy, or nothing usable: null (the game uses the default weights)', () => {
    expect(validatePlan(null, DECK)).toBeNull();
    expect(validatePlan('a plan', DECK)).toBeNull();
    expect(validatePlan({ ...RAW, strategy: '' }, DECK)).toBeNull();
    expect(validatePlan({ strategy: 'Win.', cards: [{ name: 'Ghost', role: 'engine', priority: 5 }], rules: [], ways: [] }, DECK)).toBeNull();
  });

  it('the parts it can\'t follow yet are said', () => {
    expect(planGaps(PLAN).join(' ')).toMatch(/foretell \(Grizzly Bears\)/);
    expect(planGaps(PLAN).join(' ')).toMatch(/holding Grizzly Bears/);
    expect(planWords(PLAN).keys[0]).toBe('Old Drummer (engine)');
  });
});

describe('the cache key: one per deck version', () => {
  it('the same list in another order is the same key; a changed card or count is a new key', () => {
    const k = deckKey(DECK);
    expect(deckKey({ ...DECK, library: [...DECK.library].reverse() })).toBe(k);
    expect(deckKey({ ...DECK, library: DECK.library.map((l) => (l.def.name === 'Forest' ? { ...l, quantity: 29 } : l)) })).not.toBe(k);
    expect(deckKey({ ...DECK, commanders: [def('Hill Brute')] })).not.toBe(k);
  });
});

/** Seat 0's hand, and what it has on the battlefield (put there from the hand as setup). */
const start = (hand: string[], field: string[] = []) => new LiveTable(CARDS, [[...hand, ...field], []]).put(0, ...field).act({ kind: 'start', flow: 'auto' });
const decide = (g: LiveTable, p: AiPlayer) => p.decide(viewFor(g.t, p.seat));
const withPlan = (g: LiveTable, plan: GamePlan | null = PLAN) => new AiPlayer(0, g.behaviourOf, { plan });

describe('the computer plays the plan', () => {
  it('face down with the plan\'s card out: {3} for a 2/2, through the engine', () => {
    const g = start(['Lurker'], ['Forest', 'Forest', 'Forest', 'Old Drummer']);
    expect(decide(g, withPlan(g, null))).toMatchObject({ kind: 'pass' }); // can't pay {4}{G}: nothing
    const a = decide(g, withPlan(g));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Lurker'), info: { faceDown: 'morph' } });
    g.act(a!);
    expect(g.t.cards[(a as { iid: string }).iid].faceDown).toBe(true);
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    expect(g.field('Lurker').map((iid) => g.t.cards[iid].faceDown)).toEqual([true]);
    expect(g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].defId === 'Forest' && g.t.cards[i].tapped)).toHaveLength(3);
  });

  it('not face down while the card the plan needs is missing', () => {
    const g = start(['Lurker'], ['Forest', 'Forest', 'Forest']);
    expect(decide(g, withPlan(g))).toMatchObject({ kind: 'pass' });
  });

  it('turns its face-down creature face up when it can pay', () => {
    const g = start([], ['Forest', 'Forest', 'Lurker']);
    const iid = g.field('Lurker')[0];
    g.t = apply(g.t, { type: 'flip', seat: 0, iid, faceDown: true });
    // (Without a plan too, when the creature under it is worth more than its cost and the 2/2: rules/ai/workshop.ts.)
    expect(decide(g, withPlan(g, null))).toMatchObject({ kind: 'turn_face_up', iid });
    const a = decide(g, withPlan(g));
    expect(a).toMatchObject({ kind: 'turn_face_up', iid });
    g.act(a!);
    expect(g.t.cards[iid].faceDown).toBeFalsy();
  });

  it('its priorities: the card the plan rates highest over the bigger one', () => {
    const g = start(['Field Mouse', 'Grizzly Bears'], ['Forest', 'Forest']);
    expect(decide(g, withPlan(g, null))).toMatchObject({ kind: 'cast', iid: g.hand('Grizzly Bears') });
    expect(decide(g, withPlan(g, { ...PLAN, rules: [] }))).toMatchObject({ kind: 'cast', iid: g.hand('Field Mouse') });
  });

  it('"only with": not cast while the other card is missing and something else can be', () => {
    const g = start(['Hill Brute', 'Field Mouse'], ['Forest', 'Forest', 'Forest', 'Forest']);
    expect(decide(g, withPlan(g, null))).toMatchObject({ kind: 'cast', iid: g.hand('Hill Brute') });
    expect(decide(g, withPlan(g))).toMatchObject({ kind: 'cast', iid: g.hand('Field Mouse') });
  });

  it('a card held for a response is not cast on its own turn while something else can be', () => {
    const g = start(['Grizzly Bears', 'Field Mouse'], ['Forest', 'Forest']);
    expect(decide(g, withPlan(g, { ...PLAN, cards: [] }))).toMatchObject({ kind: 'cast', iid: g.hand('Field Mouse') });
  });

  it('PC-71: with nothing else to cast, a permanent the plan holds is cast: a plan never leaves the board empty', () => {
    const g = start(['Hill Brute'], ['Forest', 'Forest', 'Forest', 'Forest']);
    const p = withPlan(g);
    expect(decide(g, p)).toMatchObject({ kind: 'cast', iid: g.hand('Hill Brute') });
    expect(p.why).toMatch(/the plan would hold it/);
    const h = start(['Grizzly Bears'], ['Forest', 'Forest']);
    expect(decide(h, withPlan(h))).toMatchObject({ kind: 'cast', iid: h.hand('Grizzly Bears') });
  });

  it('PC-71: a finisher held for another card still waits while the board has something', () => {
    const plan: GamePlan = { ...PLAN, cards: [{ name: 'Hill Brute', role: 'finisher', priority: 8 }] };
    const g = start(['Hill Brute'], ['Forest', 'Forest', 'Forest', 'Forest', 'Field Mouse']);
    expect(decide(g, withPlan(g, plan))).toMatchObject({ kind: 'pass' });
  });

  it('attack posture moves the combat weights', () => {
    const g = start([]);
    expect(withPlan(g, { ...PLAN, attack: 'aggressive' }).weights.safetyLife).toBe(0);
    expect(withPlan(g, { ...PLAN, attack: 'defensive' }).weights.safetyLife).toBe(NORMAL.safetyLife + 6);
    expect(withPlan(g, { ...PLAN, attack: 'balanced' }).weights).toEqual(NORMAL);
  });
});

describe('the plan\'s mulligan', () => {
  const hand = (cards: string[]) => {
    const g = new LiveTable(CARDS, [cards, []]);
    g.t = { ...g.t, phase: 'mulligan', turn: 0 };
    return g;
  };
  it('its land range: two lands is a mulligan for a plan that wants 3 to 4', () => {
    const g = hand(['Forest', 'Forest', 'Lurker', 'Grizzly Bears', 'Hill Brute', 'Field Mouse', 'Lurker']);
    expect(keepable(g.t, 0)).toBe(true);
    expect(keepable(g.t, 0, PLAN)).toBe(false);
  });
  it('a hand with the card it wants is kept one land short', () => {
    const g = hand(['Forest', 'Forest', 'Old Drummer', 'Grizzly Bears', 'Hill Brute', 'Field Mouse', 'Lurker']);
    expect(keepable(g.t, 0, PLAN)).toBe(true);
  });
});

describe('a defenders deck (walls that may attack)', () => {
  const card = (name: string, typeLine: string, oracleText: string): CardDef => ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: ['W'], power: '0', toughness: '5', manaCost: '{W}', manaValue: 1 });
  const planner = card('Wall Planner', 'Legendary Creature — Dragon', "Each creature you control with defender assigns combat damage equal to its toughness rather than its power and can attack as though it didn't have defender.");
  const rally = card('Brief Rally', 'Instant', "Target creature you control with defender can attack this turn as though it didn't have defender.");
  const wall = card('Tall Wall', 'Creature — Wall', 'Defender');
  const deckOf = (...extra: CardDef[]): TableDeck => ({ deckId: 'w', name: 'Walls', commanders: [planner], library: [wall, ...extra].map((def) => ({ def, quantity: 4 })) });
  const raw = { ...RAW, cards: [{ name: 'Wall Planner', role: 'engine', priority: 10 }], rules: [], ways: [], mulligan: { minLands: 3, maxLands: 4, wants: [] }, attack: 'defensive' };

  it('a "defensive" answer becomes balanced: the deck attacks with its walls', () => {
    expect(validatePlan(raw, deckOf())!.plan.attack).toBe('balanced');
    expect(validatePlan({ ...raw, attack: 'aggressive' }, deckOf())!.plan.attack).toBe('aggressive');
  });

  it('says it cannot yet use a one-turn permission before combat', () => {
    expect(planGaps(validatePlan(raw, deckOf())!.plan)).toEqual([]);
    expect(planGaps(validatePlan(raw, deckOf(rally))!.plan).join(' ')).toMatch(/Brief Rally.*defender/);
  });
});
