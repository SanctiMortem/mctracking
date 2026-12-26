/**
 * The guard of the engine's coverage (docs/ENGINE_COVERAGE.md): the census run again on the committed deck cards
 * (rules/data/census/deck-cards.json), split over several test files so they run side by side.
 *
 * Each card goes only through the scenarios that proved it (`route` in coverage.json); one that isn't full that way
 * gets the whole census before it is called a loss.
 *
 * All of them take ten minutes of processor or more: the normal suite looks at one card in ten, the stability command
 * (rules/scripts/stability.ts) at every one. By hand: `CENSUS=all npx jest engineCensus --maxWorkers=2`.
 */
import fs from 'node:fs';

import { censusCard, readDeckFile } from '@/rules/scripts/census/deckFile';
import { COVERAGE, reasonsOf } from '@/rules/scripts/census/report';
import { runCard, type CardReport } from '@/rules/scripts/census/lab';

export const readCoverage = (): CardReport[] => JSON.parse(fs.readFileSync(COVERAGE, 'utf8')) as CardReport[];
const CHUNK = 50;
const ALL = process.env.CENSUS === 'all';

/** The tests of shard `n` of `of`: no card that resolves fully may stop doing so. */
export function guardShard(n: number, of: number) {
  jest.setTimeout(600000);
  const was = new Map(readCoverage().map((r) => [r.id, r]));
  const cards = readDeckFile().cards.filter((c) => was.get(c.def.id)?.cls === 'full').filter((_, i) => ALL || i % 10 === 0).filter((_, i) => i % of === n - 1);
  describe(`deck cards that resolve fully still do (${n} of ${of}${ALL ? '' : ', one card in ten'})`, () => {
    for (let at = 0; at < cards.length; at += CHUNK) {
      const some = cards.slice(at, at + CHUNK);
      it(`cards ${at + 1} to ${at + some.length}`, () => {
        const lost = some.flatMap((c) => {
          const card = censusCard(c);
          const quick = runCard(card, was.get(c.def.id)!.route ?? []);
          const r = quick.cls === 'full' ? quick : runCard(card);
          return r.cls === 'full' ? [] : [`${r.name}: ${r.cls} (${reasonsOf(r).join('; ')})`];
        });
        // A card here was clean before this change. Fix it, or (left by hand on purpose) add it to rules/data/census/by-hand.json
        // with a test of its path, and run `npx tsx rules/scripts/engine-census.ts --write`.
        expect(lost).toEqual([]);
      });
    }
  });
}
