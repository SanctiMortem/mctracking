/**
 * What the computer knows about its deck and its opening hands: mulligans by what a hand would do (hand.ts), which
 * land to play and fetch (lands.ts), and the parts of a Smart AI plan it plays by (planUse.ts). Made-up cards.
 */
import { apply } from '@/game/core';
import type { TableDeck } from '@/game/types';
import { viewFor } from '@/game/view';
import { bottomPicks, keepable } from '@/rules/ai/mulligan';
import { validatePlan, PLAN_SCHEMA, PLAN_VERSION, type GamePlan } from '@/rules/ai/plan';
import { comboMissing, comboStep, commanderTiming, findTogether, findWorth, gladToDie, threatWorth, type PlanSight } from '@/rules/ai/planUse';
import { entersPrice, handUse, landsNeeded } from '@/rules/ai/lands';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { etb, rec, spell, table, type CardSpec, type LiveTable } from './liveZonesKit';

const mana = (produces: string[], more: object = {}): Ability => ({ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces, ...more } as Effect], isManaAbility: true });
const tapped = { kind: 'replacement', effect: { kind: 'enters_tapped' } } as Ability;
const lands = (more: Partial<ObjectSpec> = {}): ObjectSpec => ({ quantifier: 'a', types: ['land'], ...more });

const CARDS: Record<string, CardSpec> = {
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  Quarry: ['Land', '', undefined, 0],
  'Slow Glade': ['Land', '', undefined, 0],
  'Hungry Field': ['Land', '', undefined, 0],
  'Needy Basin': ['Land', '', undefined, 0],
  'Loud Spire': ['Land', '', undefined, 0],
  Sprite: ['Creature — Elf Druid', '', ['1', '1'], 1, '{G}'],
  Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Trio: ['Creature — Bear', '', ['3', '3'], 3, '{2}{G}'],
  Giant: ['Creature — Giant', '', ['6', '6'], 6, '{5}{G}'],
  Titan: ['Creature — Giant', '', ['9', '9'], 9, '{8}{G}'],
  'No Thanks': ['Instant', '', undefined, 2, '{1}{G}'],
  'Red Pup': ['Creature — Dog', '', ['2', '2'], 2, '{1}{R}'],
  Seeker: ['Sorcery', '', undefined, 1, '{G}'],
  Grove: ['Legendary Creature — Treefolk', '', ['3', '4'], 4, '{3}{G}'],
  Altar: ['Artifact', '', undefined, 2, '{2}'],
  Flipper: ['Creature — Golem', '', ['1', '1'], 2, '{2}'],
  Sweep: ['Sorcery', '', undefined, 3, '{2}{G}'],
  Brute: ['Creature — Ogre', '', ['6', '6'], 5, '{4}{G}'],
  Beacon: ['Land', '', undefined, 0],
};
const RECS: Record<string, CardBehaviour> = {
  Quarry: rec('Quarry', [mana(['{C}'])]),
  'Slow Glade': rec('Slow Glade', [tapped, mana(['{G}'])]),
  // Enters tapped; when it enters, sacrifice two lands. {T}: three mana of one colour.
  'Hungry Field': rec('Hungry Field', [tapped, etb([{ kind: 'sacrifice', who: 'you', what: lands({ count: 2 }) }]), mana([], { amount: 3, choice: 'any_one_color' })]),
  // When it enters, sacrifice it unless you return an untapped Forest you control to its owner's hand.
  'Needy Basin': rec('Needy Basin', [tapped, etb([{ kind: 'unless_pays', who: 'you', costs: [{ kind: 'return_to_hand', what: { quantifier: 'a', subtypes: ['Forest'], controller: 'you', is: ['untapped'] } } as never], effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'this' } }] }]), mana(['{C}', '{G}'])]),
  // {T}: add {G}. A use from the hand: discard it, two mana: draw two cards.
  'Loud Spire': rec('Loud Spire', [mana(['{G}']), { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}{G}' }, { kind: 'discard', amount: 1, what: { quantifier: 'this' } }], effects: [{ kind: 'draw', who: 'you', amount: 2 }], isManaAbility: false, zone: 'hand' } as Ability]),
  Sprite: rec('Sprite', [mana(['{G}'])]),
  'No Thanks': spell('No Thanks', [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }]),
  // Search your library for a creature card, put it into your hand.
  Seeker: spell('Seeker', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['creature'], noun: 'card', zone: 'library', controller: 'you' }, to: 'hand', shuffle: true } as Effect]),
  Sweep: spell('Sweep', [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'] } }]),
  Altar: rec('Altar', []),
  Beacon: rec('Beacon', [mana(['{C}']), { kind: 'activated', costs: [{ kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'move', what: { quantifier: 'chosen', noun: 'card', is: ['commander'], controller: 'you', zone: 'command' }, from: 'command', to: 'hand' } as Effect], isManaAbility: false }]),
};

const PLAN: GamePlan = {
  v: PLAN_VERSION, strategy: 'Grove, Flipper and an Altar win.', attack: 'balanced', targets: ['creature'], ways: [], rules: [],
  cards: [{ name: 'Grove', role: 'engine', priority: 10 }],
  mulligan: { minLands: 2, maxLands: 5, wants: [] },
  combos: [{ cards: ['Grove', 'Flipper'], oneOf: ['Altar'], payoff: 'win' }],
};
const start = (hand: string[], field: string[] = [], theirs: string[] = []): LiveTable => table(CARDS, [[...hand, ...field], theirs], RECS).put(0, ...field).put(1, ...theirs).act({ kind: 'start', flow: 'auto' });
const decide = (g: LiveTable, plan: GamePlan | null = null) => { const p = new AiPlayer(0, g.behaviourOf, { plan }); return { a: p.decide(viewFor(g.t, 0)) as { kind: string; iid?: string }, why: p.why }; };

describe('opening hands', () => {
  const hand = (cards: string[], mulligans = 0) => {
    const g = table(CARDS, [cards, []], RECS);
    g.t = { ...g.t, phase: 'mulligan', turn: 0, players: g.t.players.map((p, i) => (i ? p : { ...p, mulligans })) };
    return g;
  };
  const keeps = (cards: string[], mulligans = 0, plan: GamePlan | null = null) => { const g = hand(cards, mulligans); return keepable(g.t, 0, plan, g.behaviourOf); };

  it('three lands and a curve: keep', () => expect(keeps(['Forest', 'Forest', 'Forest', 'Sprite', 'Cub', 'Trio', 'Giant'])).toBe(true));
  it('two lands and only giants: ship; two lands, cheap mana and plays: keep', () => {
    expect(keeps(['Forest', 'Forest', 'Giant', 'Giant', 'Titan', 'Titan', 'Brute'])).toBe(false);
    expect(keeps(['Forest', 'Forest', 'Sprite', 'Cub', 'Trio', 'Giant', 'Titan'])).toBe(true);
  });
  it('three lands that make none of its colours: ship', () => expect(keeps(['Quarry', 'Quarry', 'Quarry', 'Sprite', 'Cub', 'Cub', 'Trio'])).toBe(false));
  it('lands that eat other lands are not the lands of an opening hand', () => expect(keeps(['Hungry Field', 'Needy Basin', 'Cub', 'Cub', 'Trio', 'Trio', 'Giant'])).toBe(false));
  it('only answers and nothing to do: ship', () => expect(keeps(['Forest', 'Forest', 'Forest', 'No Thanks', 'No Thanks', 'No Thanks', 'Titan'])).toBe(false));
  it('six lands: ship', () => expect(keeps(['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Cub'])).toBe(false));
  it('the first mulligan is free, the next one costs a card: a middling hand is kept then', () => {
    const middling = ['Forest', 'Forest', 'Forest', 'Forest', 'Trio', 'Titan', 'Titan'];
    expect(keeps(middling)).toBe(false);
    expect(keeps(middling, 1)).toBe(true);
  });
  it('the bottom gets the card the hand misses least: the extra land of five, else the giant', () => {
    const bottom = (cards: string[]) => { const g = hand(cards, 2); g.t = { ...g.t, players: g.t.players.map((p, i) => (i ? p : { ...p, kept: true, toBottom: 1 })) }; return bottomPicks(g.t, 0, null, g.behaviourOf).map((i) => g.t.defs[g.t.cards[i].defId].name); };
    expect(bottom(['Forest', 'Forest', 'Forest', 'Sprite', 'Cub', 'Trio', 'Titan'])).toEqual(['Titan']);
    expect(bottom(['Forest', 'Forest', 'Quarry', 'Forest', 'Forest', 'Cub', 'Trio'])).toEqual(['Quarry']);
  });
});

describe('which land to play', () => {
  it('nothing to cast this turn: the one that enters tapped', () => {
    const g = start(['Slow Glade', 'Forest', 'Cub']);
    expect(decide(g).a).toMatchObject({ kind: 'play_land', iid: g.hand('Slow Glade') });
  });
  it('a one-drop in hand: the untapped one', () => {
    const g = start(['Slow Glade', 'Forest', 'Sprite']);
    expect(decide(g).a).toMatchObject({ kind: 'play_land', iid: g.hand('Forest') });
  });
  it('one that sacrifices two lands is not a first land, even with no other in hand', () => {
    const g = start(['Hungry Field', 'Cub'], ['Forest']);
    expect(decide(g).a.kind).toBe('pass');
  });
  it('"unless you return an untapped Forest": held while there is none', () => {
    const none = start(['Needy Basin', 'Titan'], ['Mountain']);
    expect(decide(none).a.kind).toBe('pass');
    const one = start(['Needy Basin', 'Titan'], ['Forest']);
    expect(decide(one).a).toMatchObject({ kind: 'play_land', iid: one.hand('Needy Basin') });
  });
  it('with enough lands out, the one with a use from the hand is kept while a plain one is there', () => {
    const g = start(['Loud Spire', 'Forest', 'Titan'], ['Forest', 'Forest', 'Forest', 'Forest', 'Forest']);
    expect(decide(g).a).toMatchObject({ kind: 'play_land', iid: g.hand('Forest') });
  });
  it('reads the price from the record', () => {
    const of = (n: string) => entersPrice(RECS[n].faces[0].abilities);
    expect(of('Hungry Field')).toMatchObject({ gives: 2, returns: null });
    expect(of('Needy Basin')).toMatchObject({ gives: 0, orDies: true });
    expect([landsNeeded(of('Hungry Field')), landsNeeded(of('Needy Basin')), landsNeeded(of('Quarry'))]).toEqual([4, 1, 0]);
    expect([handUse(RECS['Loud Spire'].faces[0].abilities), handUse(RECS.Quarry.faces[0].abilities)]).toEqual([true, false]);
  });
});

describe('the plan at work', () => {
  const sight = (out: string[], ready: string[] = [], more: Partial<PlanSight> = {}): PlanSight => ({ out: new Set(out.map((x) => x.toLowerCase())), ready: new Set(ready.map((x) => x.toLowerCase())), lands: 4, mana: 4, theirLife: 40, ...more });

  it('the last piece of a combo is worth most, one its hand can finish something, one alone nothing', () => {
    expect(comboMissing(PLAN.combos![0], sight(['Grove']), false)).toEqual(['Flipper', 'Altar']);
    const last = comboStep(PLAN, 'Flipper', sight(['Grove', 'Altar'])), half = comboStep(PLAN, 'Flipper', sight(['Grove'], ['Altar'])), alone = comboStep(PLAN, 'Flipper', sight([]));
    expect(last.score).toBeGreaterThan(half.score);
    expect(half.score).toBeGreaterThan(alone.score);
    expect(alone.score).toBe(0);
    expect(last.why).toMatch(/last piece with Grove and Altar/);
  });
  it('casts the last piece over a bigger creature', () => {
    const g = start(['Flipper', 'Brute'], ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Grove', 'Altar']);
    expect(decide(g).a).toMatchObject({ kind: 'cast', iid: g.hand('Brute') });
    const d = decide(g, PLAN);
    expect(d.a).toMatchObject({ kind: 'cast', iid: g.hand('Flipper') });
    expect(d.why).toMatch(/last piece/);
  });
  it('a tutor finds the missing piece', () => {
    expect(findWorth(PLAN, 'Flipper', sight(['Grove', 'Altar']), 'hand')).toBeGreaterThan(findWorth(PLAN, 'Trio', sight(['Grove', 'Altar']), 'hand') + 10);
  });
  it('a search for two cards finds the two that go together, the lethal pair at the right life', () => {
    const plan: GamePlan = { ...PLAN, combos: [{ cards: ['Brute', 'Titan'], payoff: 'damage', damage: 15 }, { cards: ['Giant', 'Titan'], payoff: 'win' }] };
    const all = ['Cub', 'Brute', 'Titan', 'Giant'];
    expect(findTogether(plan, all, 2, sight([], [], { theirLife: 15 }))).toEqual(['Brute', 'Titan']);
    expect(findTogether(plan, all, 2, sight([], [], { theirLife: 30 }))).toEqual(['Giant', 'Titan']);
    expect(findTogether(plan, all, 1, sight([]))).toBeNull();
  });
  it('"only with" keeps a wipe in hand, but not when the board would kill it', () => {
    const plan: GamePlan = { ...PLAN, rules: [{ kind: 'only_with', card: 'Sweep', other: 'Grove' }] };
    const g = start(['Sweep'], ['Forest', 'Forest', 'Forest'], ['Brute', 'Brute', 'Brute', 'Brute']);
    expect(decide(g, plan).a).toMatchObject({ kind: 'cast', iid: g.hand('Sweep') });
    const calm = start(['Sweep'], ['Forest', 'Forest', 'Forest'], ['Sprite', 'Sprite', 'Sprite']);
    expect(decide(calm).a).toMatchObject({ kind: 'cast' });
    expect(decide(calm, plan).a.kind).toBe('pass');
  });
  it('an early commander is pushed, a dear recast is not, a late one waits for spare mana', () => {
    const at = (when: 'early' | 'late', tax: number) => commanderTiming({ ...PLAN, commander: when }, sight([]), tax, 4);
    expect(at('early', 0)).toBeGreaterThan(0);
    expect(at('early', 4)).toBeLessThan(0);
    expect(at('late', 0)).toBeLessThan(0);
  });
  it('named threats, and creatures better dead while the engine is out', () => {
    const plan: GamePlan = { ...PLAN, threats: [{ against: 'any', cards: ['Grave Warden'] }], deaths: { good: 'nontoken', cards: [], needs: 'Grove' } };
    expect(threatWorth(plan, 'Grave Warden')).toBeGreaterThan(threatWorth(plan, 'Cub'));
    const cub = { name: 'Cub', token: false, creature: true };
    expect([gladToDie(plan, cub, new Set(['grove'])), gladToDie(plan, cub, new Set()), gladToDie(plan, { ...cub, token: true }, new Set(['grove'])), gladToDie(plan, { ...cub, name: 'Grove' }, new Set(['grove']))]).toEqual([true, false, false, false]);
  });
});

describe('cards on top of its library', () => {
  const ask = (field: string[], hand: string[], cards: string[], kind: 'order_library' | 'order_items') => {
    const g = start([...hand, ...cards], field);
    const iids = cards.map((n) => g.hand(n));
    g.t = apply(g.t, { type: 'move', seat: 0, iids, to: 'library' });
    // (Its own library is hidden from it too: the engine shows it the cards it looks at.)
    const q = kind === 'order_library' ? { kind, seat: 0, cards: iids, away: 'bottom', text: 'scry' } : { kind, seat: 0, items: iids.map((id) => ({ id, label: id })), top: true, text: 'order' };
    const p = new AiPlayer(0, g.behaviourOf, {}) as unknown as { answer(view: unknown, q: unknown, s: unknown): unknown };
    const a = p.answer(g.t, q, g.t.rules);
    const names = (l: string[]) => l.map((i) => g.t.defs[g.t.cards[i].defId].name);
    return kind === 'order_library' ? { top: names((a as { top: string[] }).top), away: names((a as { away: string[] }).away) } : names(a as string[]);
  };
  it('short of lands: the land stays on top, the giant goes', () => expect(ask(['Forest', 'Forest'], ['Cub'], ['Titan', 'Forest'], 'order_library')).toEqual({ top: ['Forest'], away: ['Titan'] }));
  it('lands enough: the land goes', () => expect(ask(Array(6).fill('Forest'), ['Cub'], ['Giant', 'Forest'], 'order_library')).toEqual({ top: ['Giant'], away: ['Forest'] }));
  it('in an order: the one it wants next first', () => expect(ask(['Forest', 'Forest'], ['Cub'], ['Titan', 'Trio', 'Forest'], 'order_items')).toEqual(['Forest', 'Trio', 'Titan']));
});

describe('a commander taxed twice and a land that takes it to hand', () => {
  it('is used when the commander can then be cast this turn', () => {
    const g = table(CARDS, [['Grove', 'Forest', 'Forest', 'Forest', 'Forest', 'Beacon'], []], RECS).put(0, 'Forest', 'Forest', 'Forest', 'Forest', 'Beacon');
    const cmd = g.hand('Grove');
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [cmd], to: 'command' });
    const iid = g.t.players[0].zones.command[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], commander: true } } };
    const taxed = (casts: number) => { const p = g.t.players[0]; g.t = { ...g.t, players: [{ ...p, commanderCasts: { ...(p as { commanderCasts?: object }).commanderCasts, [g.t.cards[iid].defId]: casts } } as typeof p, ...g.t.players.slice(1)] }; };
    taxed(2);
    g.act({ kind: 'start', flow: 'auto' });
    const d = decide(g);
    expect(d.a).toMatchObject({ kind: 'activate', iid: g.field('Beacon')[0] });
    expect(d.why).toMatch(/without its tax/);
  });
});

describe('the plan format', () => {
  const def = (name: string) => ({ id: name, name, typeLine: CARDS[name][0], oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null });
  const DECK: TableDeck = { deckId: 'd', name: 'd', commanders: [def('Grove')], library: ['Flipper', 'Altar', 'Cub', 'Titan', 'Brute'].map((n) => ({ def: def(n), quantity: 1 })) };
  const OLD = { strategy: 'Win.', cards: [{ name: 'Flipper', role: 'payoff', priority: 8 }], rules: [], mulligan: { minLands: 2, maxLands: 5, wants: [] }, targets: ['creature'], attack: 'balanced', ways: [] };

  it('a plan from before the format grew is still a plan', () => {
    const p = validatePlan(OLD, DECK)!.plan;
    expect(p.combos).toBeUndefined();
    expect(p.role).toBeUndefined();
  });
  it('the new parts are checked against the deck: a combo missing a card goes, an interchangeable one is dropped from the list', () => {
    const v = validatePlan({ ...OLD, role: 'Combo', commander: 'early', fetch: ['Flipper', 'Ghost'],
      combos: [{ cards: ['Grove', 'Flipper'], oneOf: ['Altar', 'Ghost'], payoff: 'win', damage: 0, note: 'again and again' }, { cards: ['Ghost', 'Cub'], oneOf: [], payoff: 'mana', damage: 0, note: '' }, { cards: ['Cub'], oneOf: [], payoff: 'win', damage: 0, note: '' }],
      deaths: { good: 'nontoken', cards: [], needs: 'Grove' }, threats: [{ against: 'any', cards: ['A Card Of Theirs'], note: '' }],
      mulligan: { minLands: 2, maxLands: 4, wants: ['Flipper'], needs: ['ramp', 'nonsense'] } }, DECK)!;
    expect(v.plan).toMatchObject({ role: 'combo', commander: 'early', fetch: ['Flipper'], combos: [{ cards: ['Grove', 'Flipper'], oneOf: ['Altar'], payoff: 'win' }], deaths: { good: 'nontoken', needs: 'Grove' }, threats: [{ cards: ['A Card Of Theirs'] }], mulligan: { needs: ['ramp'] } });
    expect(v.plan.combos).toHaveLength(1);
    expect(v.unknown).toEqual(['Ghost']);
    expect(validatePlan(v.plan, DECK)!.plan).toEqual(v.plan);
  });
  it('stays within the structured-output limits: everything required, few nullable', () => {
    let optional = 0, unions = 0;
    const walk = (s: { type?: unknown; properties?: Record<string, unknown>; required?: readonly string[]; items?: unknown }) => {
      if (Array.isArray(s.type)) unions++;
      for (const [k, v] of Object.entries(s.properties ?? {})) { if (!s.required?.includes(k)) optional++; walk(v as typeof s); }
      if (s.items) walk(s.items as typeof s);
    };
    walk(PLAN_SCHEMA as never);
    expect(optional).toBe(0);
    expect(unions).toBeLessThanOrEqual(4);
  });
});
