/** A round of the answer key as a jest suite: one test an item, so that a failure names the interaction. Used by answerKey*.test.ts. */
import { GENERAL, type General } from '../../../rules/scripts/answer-key/general';
import { readKey, resultsOf, type Item } from '../../../rules/scripts/answer-key/key';

const said = (i: Item) => {
  const { results, broken, general } = resultsOf(i);
  return [
    ...broken.map((b) => `${i.id} doesn't play to its end: ${b}`),
    ...results.flatMap((r) => (r.state === 'fail' ? [`${i.id}.${r.fact} ${i.facts[r.fact].what} [${i.facts[r.fact].rule}] → ${r.why}`]
      : r.state === 'fixed' ? [`${i.id}.${r.fact} was a known fault and holds now: take its known_fault mark off (rules/data/answer-key) and out of docs/ENGINE_ANSWER_KEY.md`] : [])),
    // (What needs no judge, of every item: general.ts.)
    ...(Object.keys(GENERAL) as General[]).filter((k) => general.bad[k].length).map((k) => `${i.id}: ${GENERAL[k]} → ${general.bad[k].slice(0, 3).join(' ;; ')}`),
  ];
};
/** `part` of `parts` of a round. */
export function holds(round: number, part = 0, parts = 1): void {
  jest.setTimeout(60000);
  const all = readKey(round), items = all.filter((_, n) => Math.floor((n * parts) / all.length) === part);
  it.each(items.map((i) => [i.id, i] as const))('%s', (_, i) => { expect(said(i)).toEqual([]); });
}
