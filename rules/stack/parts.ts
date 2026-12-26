/**
 * Marks on the events of one resolution, kept as symbols: they travel with an event when a replacement effect
 * rewrites it (`{ ...e }`), and never reach the saved table log (JSON leaves symbols out).
 *
 * - PART: one resolution can hold several separate events of the same kind (two instructions, 603.2c, 608.2c): "one
 *   or more …" abilities trigger once for each part. No mark: the resolution is one event. Where a new part begins is
 *   worked out from the effects (`verbOf`: another verb is another instruction; each chosen mode is one), or said by the
 *   record (`newEvent`) when two instructions use the same verb ("create a Soldier. Then create a Treasure").
 * - AGE: a delayed trigger doesn't see what happened before it was created, even earlier in the same resolution (603.7a).
 * - STEP: see below.
 */
import type { Effect } from '../behaviour/types';

export const PART = Symbol('part');
export const AGE = Symbol('age');
/**
 * STEP: which instruction of the resolution an event belongs to, in order (608.2c). It says what was on the battlefield
 * right after one event (603.2, 603.6). It never splits "one or more" (that is PART) and `sameMarks` ignores it.
 */
export const STEP = Symbol('step');

interface Marks { [PART]?: number; [AGE]?: number; [STEP]?: number }

export const partOf = (e: object): number | undefined => (e as Marks)[PART];
export const ageOf = (e: object): number | undefined => (e as Marks)[AGE];
export const stepOf = (e: object): number | undefined => (e as Marks)[STEP];

/** Mark the events that have no such mark yet. */
export function mark(events: object[], key: typeof PART | typeof AGE | typeof STEP, n: number) {
  for (const e of events) if ((e as Marks)[key] === undefined) (e as Marks)[key] = n;
}

/** Take a mark off again: it tells nothing apart. */
export function unmark(events: object[], key: typeof PART | typeof AGE | typeof STEP) {
  for (const e of events) delete (e as Marks)[key];
}

/** Copy the marks of the table event `from` onto the game events it amounted to. */
export function carryMarks(from: object, to: object[]) {
  for (const key of [PART, AGE, STEP] as const) { const n = (from as Marks)[key]; if (n !== undefined) mark(to, key, n); }
}

export const sameMarks = (a: object, b: object): boolean => partOf(a) === partOf(b) && ageOf(a) === ageOf(b);

/** Events a replacement effect added carry no mark: they are part of the event they came with, the one just before. */
export function fillMarks(events: object[]) {
  for (const key of [PART, AGE, STEP] as const) {
    let last = (events.find((e) => (e as Marks)[key] !== undefined) as Marks | undefined)?.[key];
    if (last === undefined) continue;
    for (const e of events) { const n = (e as Marks)[key]; if (n === undefined) (e as Marks)[key] = last; else last = n; }
  }
}

/** Effects that say more about what the instruction before them did ("put a deathtouch counter on it"). */
const ABOUT_THAT = new Set(['that', 'one_of_those']);

/**
 * What an effect does, as the verb of its instruction; null when it does nothing a "one or more" ability could count
 * (it only changes something: a pump, a grant), when it goes with the instruction before it, or when it only holds others.
 *
 * Two effects with different verbs are always two instructions, so two events (603.2c, 608.2c, 608.2e: "sacrifices a
 * creature, discards a card"). Two with the same verb may be one printed instruction written as two effects ("destroy
 * target artifact and target enchantment", "put both cards onto the battlefield"): those stay one event unless the
 * record says `newEvent`. So kinds that can share one printed verb share it here: a trigger too few is better than one twice.
 */
export function verbOf(e: Effect): string | null {
  switch (e.kind) {
    case 'create_token': return 'create';
    case 'destroy': case 'discard': case 'mill': case 'draw': case 'gain_life': case 'lose_life': case 'scry': case 'surveil': return e.kind;
    case 'sacrifice': case 'sacrifice_rest': return 'sacrifice';
    case 'exile': case 'impulse': return 'exile';
    case 'move': return e.to === 'exile' ? 'exile' : 'put';
    case 'bounce': case 'return_from_graveyard': case 'search_library': case 'search_player': case 'dig': case 'reveal_until': return 'put';
    case 'damage': case 'fight': return 'damage';
    case 'add_counters': return typeof e.what === 'object' && ABOUT_THAT.has(e.what.quantifier) ? 'counters on that' : 'counters';
    case 'move_counters': return 'counters';
    case 'keyword_action': return e.name;
    default: return null;
  }
}

/** The verbs of everything inside an effect ("for each player, …"). What it costs or waits for is no part of it. */
export function verbsIn(e: Effect): string[] {
  const own = verbOf(e);
  if (own) return [own];
  if (e.kind === 'delayed' || e.kind === 'reflexive' || e.kind === 'emblem') return [];
  const inside = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((x) => (x && typeof x === 'object' ? (typeof (x as Effect).kind === 'string' ? verbsIn(x as Effect) : Object.values(x).flatMap(inside)) : [])) : []);
  return Object.entries(e).flatMap(([k, v]) => (k === 'costs' ? [] : inside(v)));
}

/** Does an instruction with this verb start a new event after the ones of the event so far? */
export function startsEvent(verb: string, soFar: ReadonlySet<string>): boolean {
  if (!soFar.size || soFar.has(verb)) return false;
  // Counters on what was just created or put there, or a second kind of counter on the same permanent: with it.
  if (verb === 'counters on that') return !(soFar.has('create') || soFar.has('put') || soFar.has('counters'));
  if (verb === 'counters') return !soFar.has('counters on that');
  return true;
}
