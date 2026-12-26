/**
 * What the engine's sentences leave out (rules/scripts/clauses/unsaid.ts): no more of any field of the deck cards' records
 * than when the clause pass was closed. Each one there was read: the default ("you", one, the battlefield), or a part the
 * sentence says another way. A new one is a word a player is never told: say it in rules/stack/words.ts, or, when it says
 * nothing to a player, raise the number in rules/data/clauses/unsaid.allow.json.
 */
import ALLOW from '../../../rules/data/clauses/unsaid.allow.json';
import { unsaid } from '../../../rules/scripts/clauses/unsaid';

jest.setTimeout(170000);
it('no field of a deck card goes unsaid that was said', () => {
  const by: Record<string, string[]> = {};
  for (const u of unsaid()) (by[u.field] ??= []).push(`${u.card} ${u.key}: ${u.value.slice(0, 60)}`);
  const more = Object.entries(by).filter(([f, l]) => l.length > ((ALLOW as Record<string, number>)[f] ?? 0)).map(([f, l]) => `${f}: ${l.length}, allowed ${(ALLOW as Record<string, number>)[f] ?? 0} (${l.slice(0, 5).join(' | ')})`);
  expect(more).toEqual([]);
});
