/**
 * The judge sim's hidden-information check (rules/scripts/judge-sim/referee.ts): it must flag a
 * phone naming a card it can't see, and not flag rules words or a longer public card name. The
 * long sims with Gabo's deck flagged "Island" in "Volcanic Island" (Cara's permanents leaving the
 * game, public) and "reveal a Swamp or Mountain card" (a land-type question): neither names a card.
 */
import { leakedNames } from '@/rules/scripts/judge-sim/referee';

const secret = new Set(['Island', 'Mountain', 'Swamp', 'Lightning Bolt']);

it('a land type in rules words is not a card name', () => {
  expect(leakedNames(['Cara: reveal a Swamp or Mountain card from your hand so Foreboding Ruins enters untapped?'], secret, [])).toEqual([]);
  expect(leakedNames(['Cara: reveal an Island or Swamp card from your hand so Choked Estuary enters untapped?'], secret, [])).toEqual([]);
});

it('part of a longer card name the viewer can see is not that card', () => {
  expect(leakedNames(['Put Volcanic Island on the bottom of the library', 'Tapped Volcanic Island'], secret, ['Volcanic Island'])).toEqual([]);
});

it('a hidden card really named is still flagged', () => {
  expect(leakedNames(['Ana drew Lightning Bolt'], secret, [])).toEqual(['Lightning Bolt']);
  expect(leakedNames(['Put Island on the bottom of the library'], secret, ['Volcanic Island'])).toEqual(['Island']);
  expect(leakedNames(['Cara revealed Mountain'], secret, [])).toEqual(['Mountain']);
});
