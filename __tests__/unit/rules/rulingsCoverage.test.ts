/**
 * Rulings as engine tests: every council check that can run through the engine
 * (rules/engine/rulings.ts) must agree with its ruling, and coverage must not
 * shrink. Raise the floors when more checks start to run.
 */
import { rulingsCoverage } from '@/rules/scripts/rulings-coverage';

describe('council rulings through the engine', () => {
  const r = rulingsCoverage();
  it('no ruling disagrees with the engine', () => {
    expect(r.fails).toEqual([]);
  });
  it('coverage does not shrink', () => {
    expect(r.tally.field.pass).toBeGreaterThanOrEqual(1550);
    expect(r.tally.triggers.pass).toBeGreaterThanOrEqual(137);
    expect(r.tally.causes.pass).toBeGreaterThanOrEqual(145);
  });
});
