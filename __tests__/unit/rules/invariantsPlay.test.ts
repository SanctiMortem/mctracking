/**
 * The general checks (docs/ENGINE_INVARIANTS.md) over real play, a fast part of it: every scene of the replay library and
 * two recorded games, the comparing checks on one step in a few. All of it: `npx tsx rules/scripts/invariants/corpus.ts`.
 */
import { files, readCards, readFile, type Game } from '@/rules/scripts/replay/library';
import { CHECKS } from '@/rules/scripts/invariants';
import { KNOWN_SKIPS } from '@/rules/scripts/invariants/secret';
import { watchGame } from '@/rules/scripts/invariants/playback';

jest.setTimeout(180000);
const cards = readCards();
/**
 * Scenes whose hand-made start isn't a legal table, so a check speaks of the start and not of what the engine did:
 * an instant put on the battlefield, and double-faced cards whose made-up record has no size for its back.
 */
const SET_BY_HAND: Record<string, string> = {
  'exilePlay-10': 'an instant or sorcery on the battlefield', 'judgesZones-9': 'option: a hole',
  'liveZonesCopies-4': 'a', 'liveZonesCopies-5': 'a creature of unknown size', 'liveTriggers-12': 'a creature of unknown size',
};
/** (KNOWN_SKIPS: the two the owner keeps, listed in docs/ENGINE_SECRETS.md; the corpus and the games name them each time.) */
const violations = (g: Game, every: number): string[] => {
  const out: string[] = [];
  watchGame(g, cards, CHECKS, every, (line, found) => { for (const v of found) if (!KNOWN_SKIPS.test(v.sort.replace(/^.*(?=asked or not: )/, '')) && !(g.head.name in SET_BY_HAND && v.sort.includes(SET_BY_HAND[g.head.name]))) out.push(`${g.head.name}:${line} ${v.check} · ${v.sort}: ${v.what}`); });
  return out;
};

describe('nothing general is broken', () => {
  test('in any scene of the replay library', () => { expect(readFile('scenes.jsonl.gz').flatMap((g) => violations(g, 7)).slice(0, 5)).toEqual([]); });
  test.each([files().find((f) => f.startsWith('two-'))!, files().find((f) => f.startsWith('four-'))!])('in %s', (f) => { expect(readFile(f).flatMap((g) => violations(g, 15)).slice(0, 5)).toEqual([]); });
});
