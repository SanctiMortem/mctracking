/**
 * "Would this do anything right now?" (rules/ai/useful.ts) and the computer's use of it (rules/ai/player.ts):
 * no ability, spell or "you may" paid for when every effect has nothing to act on; a land that taps for mana
 * keeps its other {T} ability until nothing is left to cast. Made-up cards with their records given directly,
 * and Oran-Rief, the Vastwood's council record by name (no card text here).
 */
import { viewFor } from '@/game/view';
import { AiPlayer, snapOf, withoutPlaceholders } from '@/rules/ai/player';
import { usefulNow, type UsefulCtx } from '@/rules/ai/useful';
import type { Ability, CardBehaviour, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import type { RulesAction } from '@/rules/engine/live';
import { printed, rec, setup, spell, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
const ORAN = 'Oran-Rief, the Vastwood';
const oranRec = { name: ORAN, faces: Object.values(RECORDS).find((r) => r.name === ORAN)!.faces } as unknown as CardBehaviour;

const each = (more: Partial<ObjectSpec> = {}): ObjectSpec => ({ quantifier: 'each', ...more });
const tapAbility = (effects: Effect[], more: Partial<Extract<Ability, { kind: 'activated' }>> = {}): Ability => ({ kind: 'activated', costs: [{ kind: 'tap' }], effects, isManaAbility: false, ...more });
const greenMana: Ability = { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}'] }], isManaAbility: true };

const CARDS: Record<string, CardSpec> = {
  [ORAN]: ['Land', '', undefined, 0],
  'Green Cub': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Grey Golem': ['Artifact Creature — Golem', '', ['3', '3'], 3, '{3}'],
  Trinket: ['Artifact', '', undefined, 1, '{1}'],
  'Moss Hollow': ['Land', '', undefined, 0],
  'Root Call': ['Sorcery', '', undefined, 2, '{1}{G}'],
  'Kin Rally': ['Sorcery', '', undefined, 1, '{G}'],
  'Seer Stone': ['Artifact', '', undefined, 1, '{1}'],
  'Kin Offer': ['Sorcery', '', undefined, 1, '{G}'],
};

const RECS: Record<string, CardBehaviour> = {
  [ORAN]: oranRec,
  // A made-up utility land: {T}: add {G}; {T}: untap each creature you control.
  'Moss Hollow': rec('Moss Hollow', [greenMana, tapAbility([{ kind: 'untap', what: each({ types: ['creature'], controller: 'you' }) }])]),
  // "Return a creature card from your graveyard to your hand."
  'Root Call': spell('Root Call', [{ kind: 'return_from_graveyard', what: { quantifier: 'a', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'hand' }]),
  // "Put a +1/+1 counter on each creature you control."
  'Kin Rally': spell('Kin Rally', [{ kind: 'add_counters', what: each({ types: ['creature'], controller: 'you' }), counter: '+1/+1', amount: 1 }]),
  // "You may pay {1}. If you do, put a +1/+1 counter on each creature you control."
  'Kin Offer': spell('Kin Offer', [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{1}' }] }], ifDo: [{ kind: 'add_counters', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 1 }] }]),
  // {1}, {T}: draw a card.
  'Seer Stone': rec('Seer Stone', [tapAbility([{ kind: 'draw', who: 'you', amount: 1 }], { costs: [{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }] })]),
};

const ai = (g: LiveTable, seat = 0) => new AiPlayer(seat, g.behaviourOf);
const decide = (g: LiveTable, p: AiPlayer) => p.decide(viewFor(g.t, p.seat));
const iidOf = (g: LiveTable, name: string, seat = 0) => g.field(name, seat)[0];

/** The check's context for `seat`, as the computer sees the table. */
function cxOf(g: LiveTable, seat = 0, sourceIid: string | null = null): UsefulCtx {
  const view = viewFor(g.t, seat);
  const ev = { table: withoutPlaceholders(view), overlay: snapOf(view)!.overlay };
  return { view, ev, chars: charsFor(ev, g.behaviourOf), seat, sourceIid };
}
const useful = (g: LiveTable, effects: Effect[], seat = 0, source: string | null = null) => usefulNow(effects, cxOf(g, seat, source)).useful;

/** A started table (the engine on, seat 0's main phase 1). */
function game(seats: string[][], onField: string[][] = [[], []]) {
  const g = table(CARDS, seats, RECS, false);
  printed(g, 'Green Cub', { colors: ['G'] });
  onField.forEach((names, seat) => { if (names.length) g.put(seat, ...names); });
  g.act({ kind: 'start', flow: 'auto' });
  return g;
}
/** A card from hand put onto the battlefield through the engine (it entered this turn). */
const enter = (g: LiveTable, seat: number, name: string) => g.act({ kind: 'manual', seat, events: [{ type: 'move', seat, iids: [g.hand(name, seat)], to: 'battlefield' }] });
/** Empty a seat's library (into exile, as setup). */
const emptyLibrary = (g: LiveTable, seat: number) => setup(g, { type: 'move', seat, iids: [...g.t.players[seat].zones.library], to: 'exile' });

describe('useful.ts: "each / all" with nothing to act on', () => {
  it('counters, pump, destroy, damage, grant over "each X" with no X now: nothing; with one: something', () => {
    const g = game([['Green Cub', 'Grey Golem'], []]);
    const greenNew = each({ types: ['creature'], colors: ['green'], enteredThisTurn: true });
    expect(useful(g, [{ kind: 'add_counters', what: greenNew, counter: '+1/+1', amount: 1 }])).toBe(false);
    expect(useful(g, [{ kind: 'destroy', what: each({ types: ['artifact'] }) }])).toBe(false);
    expect(useful(g, [{ kind: 'damage', to: each({ types: ['creature'], controller: 'opponent' }), amount: 2 }])).toBe(false);
    expect(useful(g, [{ kind: 'grant', what: each({ types: ['creature'], controller: 'you' }), keywords: ['flying'], duration: 'end_of_turn' }])).toBe(false);
    enter(g, 0, 'Green Cub');
    enter(g, 0, 'Grey Golem');
    expect(useful(g, [{ kind: 'add_counters', what: greenNew, counter: '+1/+1', amount: 1 }])).toBe(true);
    expect(useful(g, [{ kind: 'destroy', what: each({ types: ['artifact'] }) }])).toBe(true);
    expect(useful(g, [{ kind: 'grant', what: each({ types: ['creature'], controller: 'you' }), keywords: ['flying'], duration: 'end_of_turn' }])).toBe(true);
  });

  it('add counters / pump / grant on nothing of mine, while the opponent has creatures: nothing', () => {
    const g = game([[], ['Green Cub']], [[], ['Green Cub']]);
    const mine = each({ types: ['creature'], controller: 'you' });
    expect(useful(g, [{ kind: 'add_counters', what: mine, counter: '+1/+1', amount: 1 }])).toBe(false);
    expect(useful(g, [{ kind: 'pump', what: mine, power: 2, toughness: 2, duration: 'end_of_turn' }])).toBe(false);
    expect(useful(g, [{ kind: 'grant', what: mine, keywords: ['trample'], duration: 'end_of_turn' }])).toBe(false);
    // A +0/+0 change on a creature that is there does nothing either.
    expect(useful(g, [{ kind: 'pump', what: each({ types: ['creature'] }), power: 0, toughness: 0, duration: 'end_of_turn' }])).toBe(false);
  });

  it('untap when every one is untapped, tap when every one is tapped: nothing', () => {
    const g = game([['Green Cub'], ['Grey Golem']], [['Green Cub'], ['Grey Golem']]);
    const mine = each({ types: ['creature'], controller: 'you' });
    const theirs = each({ types: ['creature'], controller: 'opponent' });
    expect(useful(g, [{ kind: 'untap', what: mine }])).toBe(false);
    expect(useful(g, [{ kind: 'tap', what: theirs }])).toBe(true);
    setup(g, { type: 'tap', seat: 0, iids: [iidOf(g, 'Green Cub')], tapped: true }, { type: 'tap', seat: 1, iids: [iidOf(g, 'Grey Golem', 1)], tapped: true });
    expect(useful(g, [{ kind: 'untap', what: mine }])).toBe(true);
    expect(useful(g, [{ kind: 'tap', what: theirs }])).toBe(false);
  });
});

describe('useful.ts: conditions, libraries, graveyards', () => {
  it('"if …" false now with nothing else to do: nothing; true: what it does decides', () => {
    const g = game([['Trinket'], []]);
    const ifArtifact: Effect = { kind: 'if', condition: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['artifact'] }, atLeast: 1 }, then: [{ kind: 'draw', who: 'you', amount: 1 }] };
    expect(useful(g, [ifArtifact])).toBe(false);
    // An "otherwise" that does something keeps it useful.
    expect(useful(g, [{ ...ifArtifact, else: [{ kind: 'gain_life', who: 'you', amount: 2 }] } as Effect])).toBe(true);
    enter(g, 0, 'Trinket');
    expect(useful(g, [ifArtifact])).toBe(true);
  });

  it('draw, mill, search from an empty library: nothing; a search in a hidden library: allowed', () => {
    const g = game([[], []]);
    const search: Effect = { kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['planeswalker'], noun: 'card' }, to: 'hand', shuffle: true };
    // The library is hidden and not empty: a search for a kind of card it may hold is allowed.
    expect(useful(g, [search])).toBe(true);
    expect(useful(g, [{ kind: 'draw', who: 'you', amount: 1 }])).toBe(true);
    emptyLibrary(g, 0);
    expect(useful(g, [{ kind: 'draw', who: 'you', amount: 1 }])).toBe(false);
    expect(useful(g, [{ kind: 'mill', who: 'you', amount: 2 }])).toBe(false);
    expect(useful(g, [search])).toBe(false);
    expect(useful(g, [{ kind: 'dig', who: 'you', amount: 3, take: { upTo: 1, to: 'hand' }, rest: 'bottom_any_order' }])).toBe(false);
  });

  it('return from a graveyard with no fitting card; sacrifice / exile "each" of what nobody has: nothing', () => {
    const g = game([['Green Cub'], []]);
    const raise: Effect = { kind: 'return_from_graveyard', what: { quantifier: 'a', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'hand' };
    expect(useful(g, [raise])).toBe(false);
    expect(useful(g, [{ kind: 'sacrifice', who: 'each_opponent', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }])).toBe(false);
    expect(useful(g, [{ kind: 'exile', what: each({ types: ['enchantment'] }) }])).toBe(false);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Green Cub')], to: 'graveyard' });
    expect(useful(g, [raise])).toBe(true);
  });

  it('mana and other effects stay useful; one effect that matters makes the sequence useful; an unknown kind is useful', () => {
    const g = game([[], []]);
    const idle: Effect = { kind: 'add_counters', what: each({ types: ['creature'], controller: 'you' }), counter: '+1/+1', amount: 1 };
    expect(useful(g, [{ kind: 'add_mana', produces: ['{G}'] }])).toBe(true);
    expect(useful(g, [idle, { kind: 'gain_life', who: 'you', amount: 1 }])).toBe(true);
    expect(useful(g, [idle, { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Bug', types: ['creature'], power: '1', toughness: '1' } }])).toBe(true);
    expect(useful(g, [{ kind: 'end_turn' }])).toBe(true);
    expect(useful(g, [{ kind: 'unparsed', text: 'something the engine cannot read' }])).toBe(true);
    expect(useful(g, [idle])).toBe(false);
  });
});

describe('the computer pays only for effects that do something', () => {
  it('a spell whose every effect has nothing to act on is not cast; with a target for it, it is', () => {
    const g = game([['Forest', 'Root Call', 'Kin Rally'], []], [['Forest'], []]);
    const p = ai(g);
    // Land first.
    g.act(decide(g, p)!);
    // No creature of its own for the counters, no creature card in its graveyard to return.
    expect(decide(g, p)).toMatchObject({ kind: 'pass' });
    // With a creature card in its graveyard, the return is worth casting.
    const g2 = game([['Forest', 'Forest', 'Forest', 'Root Call', 'Green Cub'], []], [['Forest', 'Forest'], []]);
    setup(g2, { type: 'move', seat: 0, iids: [g2.hand('Green Cub')], to: 'graveyard' });
    const p2 = ai(g2);
    g2.act(decide(g2, p2)!);
    expect(decide(g2, p2)).toMatchObject({ kind: 'cast', iid: g2.hand('Root Call') });
  });

  it('"you may pay {1}: if you do, counters on each creature you control" with no creature: it says no (and does not cast it)', () => {
    const g = game([['Forest', 'Forest', 'Kin Offer'], []], [['Forest', 'Forest'], []]);
    const p = ai(g);
    expect(decide(g, p)).toMatchObject({ kind: 'pass' });
    // Cast by hand for it: the "you may pay" question is answered no.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Kin Offer') });
    for (let i = 0; i < 4 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.snap.pending?.seat).toBe(0);
    const a = decide(g, p) as Extract<RulesAction, { kind: 'answer' }>;
    expect(a).toMatchObject({ kind: 'answer', answer: false });
    expect(p.why).toMatch(/^don.t pay \{1\} \(/); // (the question is a payment now)
  });

  it('a {1},{T}: draw artifact with an empty library is not activated', () => {
    const g = game([['Forest', 'Seer Stone'], []], [['Forest', 'Seer Stone'], []]);
    emptyLibrary(g, 0);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });

  it('a utility land does not untap creatures that are all untapped', () => {
    const g = game([['Moss Hollow', 'Green Cub'], []], [['Moss Hollow', 'Green Cub'], []]);
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'pass' });
  });
});

describe("Oran-Rief, the Vastwood (council record)", () => {
  it('no green creature entered this turn: its counters ability is not activated', () => {
    const g = game([[ORAN, 'Green Cub'], []], [[ORAN, 'Green Cub'], []]);
    const p = ai(g);
    expect(decide(g, p)).toMatchObject({ kind: 'pass' });
  });

  it('a green creature entered this turn: it is cast first (with the Forests), then Oran-Rief puts the counter on it', () => {
    const g = game([[ORAN, 'Forest', 'Forest', 'Green Cub'], []], [[ORAN, 'Forest', 'Forest'], []]);
    const p = ai(g);
    const oran = iidOf(g, ORAN);
    const cast = decide(g, p) as Extract<RulesAction, { kind: 'cast' }>;
    expect(cast).toMatchObject({ kind: 'cast', iid: g.hand('Green Cub') });
    // Paid with the plain lands: the utility land stays untapped.
    expect((cast.pay?.sources ?? []).map((x) => x.iid)).not.toContain(oran);
    g.act(cast);
    // The Cub resolves (both pass), then the computer has priority in main 1 with nothing left to cast.
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.field('Green Cub')).toHaveLength(1);
    const act = decide(g, p);
    expect(act).toMatchObject({ kind: 'activate', iid: oran, index: 2 });
    g.act(act!);
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.t.cards[iidOf(g, 'Green Cub')].counters['+1/+1']).toBe(1);
  });

  it("while a spell it can cast still needs Oran-Rief's mana, the land's counters ability waits", () => {
    // A green creature entered already (put by an effect); the computer has Oran-Rief and one Forest, and a 2-mana spell.
    const g = game([[ORAN, 'Forest', 'Green Cub', 'Grey Golem'], []], [[ORAN, 'Forest'], []]);
    enter(g, 0, 'Green Cub');
    printed(g, 'Grey Golem', { manaCost: '{2}', manaValue: 2 });
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Grey Golem') });
    expect((a as Extract<RulesAction, { kind: 'cast' }>).pay?.sources?.map((x) => x.iid)).toContain(iidOf(g, ORAN));
  });
});

describe('changing who controls something, by the kind of effect', () => {
  const control = (who: string, what: Partial<ObjectSpec>): Effect => ({ kind: 'rule', rule: { kind: 'control', what, who, layer: '2' }, duration: 'permanent' }) as unknown as Effect;
  const says = (g: LiveTable, e: Effect[]) => usefulNow(e, cxOf(g)).why;
  const home = [control('its_owner', { quantifier: 'each', types: ['creature'] })];
  it('"each player gains control of all creatures they own": only when somebody else has one of mine', () => {
    const g = game([['Green Cub', 'Trinket'], ['Grey Golem']], [['Green Cub', 'Trinket'], ['Grey Golem']]);
    const to = (iid: string, controller: number) => { g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], controller } } }; };
    expect(says(g, home)).toBe('nobody has one of mine');
    const golem = iidOf(g, 'Grey Golem');
    to(golem, 0); // theirs in my hands: it would only cost me
    expect(says(g, home)).toBe('nobody has one of mine');
    to(golem, 1); to(iidOf(g, 'Trinket'), 1); // not a creature
    expect(says(g, home)).toBe('nobody has one of mine');
    to(iidOf(g, 'Green Cub'), 1);
    expect(says(g, home)).toBe('');
  });
  it('giving a permanent away and nothing else: no; with something in return it is weighed', () => {
    const g = game([['Green Cub'], []], [['Green Cub'], []]);
    const give = control('target_opponent', { quantifier: 'target', noun: 'permanent', controller: 'you' });
    expect(says(g, [give])).toBe('it only gives a permanent away');
    expect(says(g, [give, { kind: 'draw', who: 'you', amount: 2 }])).toBe('');
  });
});

describe('useful.ts: what the ability can really act on', () => {
  const oneOfMine: Effect = { kind: 'untap', what: { quantifier: 'target', types: ['creature'] } };
  const tap = (g: LiveTable, name: string) => setup(g, { type: 'tap', seat: 0, iids: g.field(name), tapped: true });
  it('a tapped creature with shroud is not one to untap (702.18a)', () => {
    const at = (shroud: boolean) => {
      const g = table({ ...CARDS, 'Veiled Elk': ['Creature — Elk', '', ['3', '3'], 3, '{2}{G}'] }, [['Veiled Elk', 'Green Cub'], []], { ...RECS, 'Veiled Elk': rec('Veiled Elk', shroud ? [{ kind: 'keyword', name: 'shroud' }] : []) }, false);
      g.put(0, 'Veiled Elk', 'Green Cub');
      g.act({ kind: 'start', flow: 'auto' });
      tap(g, 'Veiled Elk');
      return useful(g, [oneOfMine]);
    };
    expect(at(false)).toBe(true);
    expect(at(true)).toBe(false);
  });
  it('no counters moved from a land that has none', () => {
    const g = game([['Moss Hollow', 'Green Cub'], []], [['Moss Hollow', 'Green Cub'], []]);
    const move: Effect = { kind: 'move_counters', from: { quantifier: 'target', types: ['land'], controller: 'you' }, to: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 'all' } as Effect;
    expect(useful(g, [move])).toBe(false);
    setup(g, { type: 'counter', seat: 0, iid: iidOf(g, 'Moss Hollow'), kind: '+1/+1', delta: 2 });
    expect(useful(g, [move])).toBe(true);
  });
  it('a copy of a card exiled with it, "with mana value X": only an X that finds one', () => {
    const as = (x: number): Effect => ({ kind: 'becomes', what: { quantifier: 'this' }, copyOf: { quantifier: 'chosen', noun: 'card', types: ['creature'], zone: 'exile', exiledWith: 'this', stat: { stat: 'mana_value', op: '==', value: x } }, duration: 'permanent' });
    const g = game([['Trinket', 'Green Cub'], []], [['Trinket'], []]);
    const src = iidOf(g, 'Trinket');
    expect(useful(g, [as(2)], 0, src)).toBe(false);
    const cub = g.hand('Green Cub', 0);
    setup(g, { type: 'move', seat: 0, iids: [cub], to: 'exile' });
    expect(useful(g, [as(2)], 0, src)).toBe(false);
    g.t = { ...g.t, cards: { ...g.t.cards, [cub]: { ...g.t.cards[cub], chosen: { ...g.t.cards[cub].chosen, exiledWith: src } } } };
    expect(useful(g, [as(2)], 0, src)).toBe(true);
    expect(useful(g, [as(3)], 0, src)).toBe(false);
  });
});
