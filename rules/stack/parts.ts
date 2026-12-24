/**
 * Marks on the events of one resolution, kept as symbols: they travel with an event when a replacement effect
 * rewrites it (`{ ...e }`), and never reach the saved table log (JSON leaves symbols out).
 *
 * - PART: one resolution can hold several separate events of the same kind (two instructions, 603.2c, 608.2c): "one
 *   or more …" abilities trigger once for each part. No mark: the resolution is one event.
 * - AGE: a delayed trigger doesn't see what happened before it was created, even earlier in the same resolution (603.7a).
 */
export const PART = Symbol('part');
export const AGE = Symbol('age');

interface Marks { [PART]?: number; [AGE]?: number }

export const partOf = (e: object): number | undefined => (e as Marks)[PART];
export const ageOf = (e: object): number | undefined => (e as Marks)[AGE];

/** Mark the events that have no such mark yet. */
export function mark(events: object[], key: typeof PART | typeof AGE, n: number) {
  for (const e of events) if ((e as Marks)[key] === undefined) (e as Marks)[key] = n;
}

/** Copy the marks of the table event `from` onto the game events it amounted to. */
export function carryMarks(from: object, to: object[]) {
  for (const key of [PART, AGE] as const) { const n = (from as Marks)[key]; if (n !== undefined) mark(to, key, n); }
}

export const sameMarks = (a: object, b: object): boolean => partOf(a) === partOf(b) && ageOf(a) === ageOf(b);

/** Events a replacement effect added carry no mark: they are part of the event they came with, the one just before. */
export function fillMarks(events: object[]) {
  for (const key of [PART, AGE] as const) {
    let last = (events.find((e) => (e as Marks)[key] !== undefined) as Marks | undefined)?.[key];
    if (last === undefined) continue;
    for (const e of events) { const n = (e as Marks)[key]; if (n === undefined) (e as Marks)[key] = last; else last = n; }
  }
}
