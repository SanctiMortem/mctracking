/**
 * Short memory of what the API just answered, so walking back and forth
 * between screens does not ask the server for the same numbers every time
 * (each question reads the database, which is billed by the byte).
 *
 * Kept only while it is surely ours and recent:
 *  - per account and address, for `maxAgeMs`;
 *  - dropped whole after anything this phone writes (services/api.ts), and
 *    when the live sync reports that a match ended (hooks/useTracker.ts).
 * Pull-to-refresh and "try again" always ask (`fresh`).
 */

/** Statistics: they only move when a match ends or something is renamed. */
export const STATS_MAX_AGE_MS = 2 * 60_000;
/** Home is where people look for what just happened. */
export const HOME_MAX_AGE_MS = 60_000;

const MAX_ENTRIES = 40;

type Entry = { at: number; answer: unknown };
let entries = new Map<string, Entry>();
/** Goes up on every forget: an answer asked for before it must not be kept after it. */
let generation = 0;

export function forgetAnswers(): void {
  generation += 1;
  entries = new Map();
}

/** `ask`, or its answer from less than `maxAgeMs` ago. Without a user id nothing is remembered. */
export async function remembered<T>(
  userId: string | null | undefined,
  path: string,
  options: { maxAgeMs: number; fresh?: boolean },
  ask: () => Promise<T>,
): Promise<T> {
  if (!userId) return ask();
  const key = `${userId} ${path}`;
  const known = entries.get(key);
  const age = known ? Date.now() - known.at : Infinity;
  if (known && !options.fresh && age >= 0 && age < options.maxAgeMs) return known.answer as T;

  const asked = generation;
  const answer = await ask();
  if (asked === generation) {
    entries.delete(key);
    entries.set(key, { at: Date.now(), answer });
    if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
  }
  return answer;
}
