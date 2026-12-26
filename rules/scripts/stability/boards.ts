/**
 * Big boards with made-up cards, for measuring the engine and the computer (rules/scripts/speed-bench.ts) and for the
 * test that holds them to the budgets (__tests__/unit/rules/speedBudgets.test.ts). Each scene sets a table up outside
 * the engine and gives the step to time. What a scene leaves is checked: a fast wrong answer is no good.
 */
import { fixedRolls } from '@/game/actions';
import { apply, createTable } from '@/game/core';
import type { CardDef, TableEvent, TableState } from '@/game/types';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { rngOf } from '@/rules/ai/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { tokenBehaviour } from '@/rules/engine/tokens';

type Spec = { type: string; pt?: [number, number]; cost?: string; abilities?: unknown[] };
const you = { controller: 'you' };
const CARDS: Record<string, Spec> = {
  Forest: { type: 'Basic Land — Forest' },
  Mountain: { type: 'Basic Land — Mountain' },
  // Landfall: a copy of itself with six lands (a board that doubles with every land).
  'Budding Hive': { type: 'Creature — Insect', pt: [1, 1], cost: '{2}{G}', abilities: [{ kind: 'triggered', event: { on: 'landfall', who: 'you' }, effects: [{ kind: 'if', condition: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['land'] }, atLeast: 6 }, then: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'this' } } }], else: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Mite', power: '1', toughness: '1', colors: ['green'], types: ['creature', 'Insect'] } }] }] }] },
  // A counter put on anything: damage (one trigger for each permanent).
  'Kiln of Tallies': { type: 'Enchantment', cost: '{4}{R}', abilities: [{ kind: 'triggered', event: { on: 'counter_placed', what: { quantifier: 'a', noun: 'permanent', orPlayer: 'any' }, by: 'you' }, effects: [{ kind: 'damage', to: { quantifier: 'target', anyTypes: ['creature', 'planeswalker'], controller: 'opponent', orPlayer: 'opponent' }, amount: { ref: 'that_much' } }] }] },
  'Rain of Tallies': { type: 'Sorcery', cost: '{G}', abilities: [{ kind: 'spell', effects: [{ kind: 'add_counters', what: { quantifier: 'each', types: ['creature'], ...you }, counter: '+1/+1', amount: 1 }] }] },
  // A creature dies: each opponent loses 1, you gain 1.
  'Ash Collector': { type: 'Creature — Shaman', pt: [1, 1], cost: '{1}{R}', abilities: [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'] } }, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }, { kind: 'gain_life', who: 'you', amount: 1 }] }] },
  'Clean Slate': { type: 'Sorcery', cost: '{G}', abilities: [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'], subtypes: ['Bear'] } }] }] },
  'Herd Captain': { type: 'Creature — Bear', pt: [2, 2], cost: '{2}{G}', abilities: [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'another_each', types: ['creature'], subtypes: ['Bear'], ...you }, power: 1, toughness: 1, layer: '7c' } }] },
  'Grove Bear': { type: 'Creature — Bear', pt: [2, 2], cost: '{1}{G}' },
  'Tall Ogre': { type: 'Creature — Ogre', pt: [5, 4], cost: '{3}{G}' },
  'Sky Moth': { type: 'Creature — Insect', pt: [2, 1], cost: '{1}{G}', abilities: [{ kind: 'keyword', name: 'flying' }] },
  'Red Banner': { type: 'Artifact', cost: '{3}', abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{R}'] }], isManaAbility: true }] },
};

const defOf = (name: string): CardDef => {
  const c = CARDS[name];
  return { id: name, name, typeLine: c.type, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: c.cost?.includes('{G}') ? ['G'] : c.cost?.includes('{R}') ? ['R'] : [], power: c.pt ? String(c.pt[0]) : null, toughness: c.pt ? String(c.pt[1]) : null, manaCost: c.cost ?? '', manaValue: (c.cost ?? '').match(/\{[^}]+\}/g)?.reduce((n, m) => n + (Number(m.slice(1, -1)) || 1), 0) ?? 0 };
};
const RECORDS = Object.fromEntries(Object.entries(CARDS).map(([n, c]) => [n, { name: n, faces: [{ name: n, abilities: (c.abilities ?? []) as CardBehaviour['faces'][number]['abilities'] }] }]));
const KNOWN = new Map(Object.keys(CARDS).map((n) => [n, behaviourFor(defOf(n), RECORDS as never)]));
export const behaviourOf: BehaviourOf = (id) => (KNOWN.has(id) ? KNOWN.get(id)! : tokenBehaviour(id));

/** Per seat: cards on the battlefield, in the hand, and tokens (that many copies of a card). */
export interface SeatBoard { field?: Record<string, number>; hand?: string[]; tokens?: Record<string, number> }

/** The table in main 1 of seat 0's turn 9, nobody summoning sick, the engine on. */
export function board(seats: SeatBoard[], flow: 'auto' | undefined = 'auto'): TableState {
  const pile = (s: SeatBoard) => [...Object.entries(s.field ?? {}).flatMap(([n, k]) => Array<string>(k).fill(n)), ...(s.hand ?? [])];
  let t = createTable(seats.map((s, i) => ({ name: `Seat ${'ABCD'[i]}`, deck: { deckId: `d${i}`, name: 'd', commanders: [], library: [...pile(s).map((n) => ({ def: defOf(n), quantity: 1 })), { def: defOf('Forest'), quantity: 30 }] } })));
  const put = (e: TableEvent) => { t = apply(t, e); };
  t = { ...t, phase: 'playing', turn: 9, hiddenIds: seats.length > 2 || undefined };
  seats.forEach((s, seat) => {
    const field = pile({ field: s.field }).length;
    if (field) put({ type: 'move', seat, iids: t.players[seat].zones.library.slice(0, field), to: 'battlefield' });
    if (s.hand?.length) put({ type: 'move', seat, iids: t.players[seat].zones.library.slice(0, s.hand.length), to: 'hand' });
    for (const [n, count] of Object.entries(s.tokens ?? {})) put({ type: 'token_create', seat, def: { ...defOf(n), id: `token:${n}`, name: n }, count } as TableEvent);
  });
  // (A token of a card here does what the card does.)
  for (const n of Object.keys(CARDS)) if (!KNOWN.has(`token:${n}`)) KNOWN.set(`token:${n}`, KNOWN.get(n)!);
  return run(t, { kind: 'start', ...(flow ? { flow } : {}) }).t;
}

const dice = () => fixedRolls(20, 1, 1, 1);
export function run(t: TableState, action: RulesAction): { t: TableState; events: TableEvent[] } {
  const r = rulesStep(t, action, behaviourOf, dice());
  if (r.error) throw new Error(r.error);
  return { t: r.events.reduce(apply, t), events: r.events };
}
export const inHand = (t: TableState, name: string, seat = 0) => t.players[seat].zones.hand.find((i) => t.defs[t.cards[i].defId].name === name)!;
export const field = (t: TableState, seat = 0) => t.players[seat].zones.battlefield;

export interface Scene {
  name: string;
  /** 'step': the engine. 'decision': the computer deciding, with the engine step it takes. */
  what: 'step' | 'decision';
  setup: () => TableState;
  /** The step to time. */
  go: (t: TableState) => TableState;
  /** What must be true afterwards (a word on what is wrong, or null). */
  check: (after: TableState, before: TableState) => string | null;
}

const stuckOr = (t: TableState, wrong: string | null) => (snapshotOf(t)?.stuck ? `the engine got stuck on ${snapshotOf(t)!.stuck!.what}` : wrong);
/** Land played with `n` hives: their triggers go on the stack and as many resolve as the step takes. */
const hives = (n: number): Scene => ({
  name: `a land with ${n} copying landfall creatures`, what: 'step',
  setup: () => board([{ field: { Forest: 7, 'Budding Hive': 1 }, tokens: { 'Budding Hive': n - 1 }, hand: ['Forest'] }, { field: { Forest: 5, 'Grove Bear': 4 } }]),
  go: (t) => { let x = run(t, { kind: 'play_land', seat: 0, iid: inHand(t, 'Forest') }).t; const s = snapshotOf(x)!; if (s.stack.priority !== null && !s.pending) x = run(x, { kind: 'pass', seat: s.stack.priority }).t; return x; },
  check: (a, b) => stuckOr(a, field(a).length > field(b).length + Math.min(n, 30) / 2 ? null : `only ${field(a).length - field(b).length - 1} made`),
});
const cast = (name: string) => (t: TableState) => { let x = run(t, { kind: 'cast', seat: 0, iid: inHand(t, name), pay: { self: true } }).t; for (let i = 0; i < 6 && snapshotOf(x)!.stack.items.some((it) => it.source.name === name); i++) x = run(x, { kind: 'pass', seat: snapshotOf(x)!.stack.priority! }).t; return x; };
const decide = (seat: number) => (t: TableState) => { const s = aiStep(t, seat, new AiPlayer(seat, behaviourOf, { rng: rngOf(1) }), behaviourOf, dice()); if (!s) throw new Error('no move'); return s.events.reduce(apply, t); };
const computer = (t: TableState, seat: number) => run(t, { kind: 'pass_level', seat, level: 'computer' }).t;

const podSeat = (k: number): SeatBoard => ({ field: { Forest: 8, Mountain: 3, 'Red Banner': 2, 'Herd Captain': 2, 'Grove Bear': 6, 'Tall Ogre': 2 + k, 'Sky Moth': 3, 'Ash Collector': 1 }, tokens: { 'Grove Bear': 12 }, hand: ['Grove Bear', 'Tall Ogre', 'Forest', 'Rain of Tallies'] });
/** The scenes a table really gets to; the last ones are the extremes. */
export const SCENES: Scene[] = [
  hives(32), hives(128), hives(512),
  { name: '120 counters at once, a trigger for each, two seats', what: 'step', setup: () => board([{ field: { Forest: 6, 'Kiln of Tallies': 1 }, tokens: { 'Grove Bear': 120 }, hand: ['Rain of Tallies'] }, { field: { Forest: 4 } }]), go: cast('Rain of Tallies'), check: (a) => stuckOr(a, field(a).filter((i) => a.cards[i].counters['+1/+1']).length === 120 ? null : 'not every counter was put') },
  { name: 'a sweep of 100 creatures with 3 death triggers each, four seats', what: 'step', setup: () => board([{ field: { Forest: 6, 'Ash Collector': 3 }, hand: ['Clean Slate'], tokens: { 'Grove Bear': 40 } }, { tokens: { 'Grove Bear': 30 } }, { tokens: { 'Grove Bear': 30 } }, {}]), go: cast('Clean Slate'), check: (a) => stuckOr(a, a.players.every((p) => field(a, p.seat).every((i) => !/Bear/.test(a.defs[a.cards[i].defId].name))) ? null : 'Bears are left') },
  { name: 'the turn passed with 160 permanents, four seats', what: 'step', setup: () => board([0, 1, 2, 3].map(podSeat)), go: (t) => run(t, { kind: 'pass', seat: 0 }).t, check: (a) => stuckOr(a, null) },
  { name: 'the computer in main 1 with 160 permanents, four seats', what: 'decision', setup: () => computer(board([0, 1, 2, 3].map(podSeat)), 0), go: decide(0), check: (a) => stuckOr(a, null) },
  { name: 'the computer declares attackers with 27 creatures against three boards like it', what: 'decision', setup: () => toAttack(computer(board([{ ...podSeat(0), hand: [] }, podSeat(1), podSeat(2), podSeat(3)]), 0)), go: decide(0), check: (a) => stuckOr(a, null) },
];
/** On to the question which creatures attack. */
function toAttack(t: TableState): TableState {
  let x = t;
  for (let i = 0; i < 12 && !snapshotOf(x)!.pending; i++) x = run(x, { kind: 'pass', seat: snapshotOf(x)!.stack.priority! }).t;
  if (!/attack/i.test(snapshotOf(x)!.pending?.text ?? '')) throw new Error('no attack asked for');
  return x;
}
