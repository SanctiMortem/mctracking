/**
 * Sensible play by the computer (rules/ai/), one describe per class found by reading computer-vs-computer traces
 * (PC-20 …): made-up cards with their records given directly, run through the real engine.
 */
import { viewFor } from '@/game/view';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { printed, rec, spell, table, type CardSpec } from './liveZonesKit';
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
};
const RECS: Record<string, CardBehaviour> = {
  // {T}, pay 1 life, sacrifice this: search for a basic land card, put it onto the battlefield.
  'Dusty Flats': rec('Dusty Flats', [act([{ kind: 'tap' }, { kind: 'pay_life', amount: 1 }, { kind: 'sacrifice', what: { quantifier: 'this' } }], [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['land'], supertypes: ['basic'], noun: 'card' }, to: 'battlefield', shuffle: true }])]),
  // As an additional cost, sacrifice a creature. Draw two cards.
  'Grave Pact Bolt': { ...spell('Grave Pact Bolt', []), faces: [{ name: 'Grave Pact Bolt', abilities: [{ kind: 'spell', additionalCosts: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'draw', who: 'you', amount: 2 }] }] }] } as unknown as CardBehaviour,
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
