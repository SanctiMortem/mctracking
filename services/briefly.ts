/**
 * Server-only: one answer shared by identical requests a few seconds apart.
 *
 * Old app bundles ask for a player's or commander's page again as soon as the
 * last answer arrives, for as long as the page is open (fixed in the app on
 * 2026-12-26, but a phone keeps its old bundle until it updates). Each server
 * instance answers those repeats from memory instead of from the database.
 */
const MAX_ENTRIES = 50;
const answers = new Map<string, { at: number; answer: Promise<unknown> }>();

export const REPEAT_MS = 5000;

/** `key` must name the caller too, whenever the answer depends on who asks. */
export function briefly<T>(key: string, ask: () => Promise<T>, ms: number = REPEAT_MS): Promise<T> {
  const known = answers.get(key);
  if (known && Date.now() - known.at < ms) return known.answer as Promise<T>;
  const answer = ask();
  answers.delete(key);
  answers.set(key, { at: Date.now(), answer });
  if (answers.size > MAX_ENTRIES) answers.delete(answers.keys().next().value!);
  // A failure is not an answer: the next request tries again.
  answer.catch(() => {
    if (answers.get(key)?.answer === answer) answers.delete(key);
  });
  return answer;
}
