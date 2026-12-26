/**
 * The engine and the computer stay fast on big boards (rules/scripts/stability/boards.ts, made-up cards). Counted in
 * `paces` (helpers/pace.ts), not in milliseconds, so a busy computer doesn't fail it; the limits are about two and a half
 * times what it took when they were set (25 December 2026). In milliseconds: `npx tsx rules/scripts/speed-bench.ts`.
 */
import { BUDGET, clockCuts } from '@/rules/engine/budget';
import { SCENES } from '@/rules/scripts/stability/boards';
import { paces } from '../../helpers/pace';

const LIMITS: Record<string, number> = {
  'a land with 32 copying landfall creatures': 20,
  '120 counters at once, a trigger for each, two seats': 28,
  'a sweep of 100 creatures with 3 death triggers each, four seats': 32,
  'the turn passed with 160 permanents, four seats': 4,
  'the computer in main 1 with 160 permanents, four seats': 4,
  'the computer declares attackers with 27 creatures against three boards like it': 50,
};
const wasMs = BUDGET.ms;
beforeAll(() => { BUDGET.ms = 600_000; });
afterAll(() => { BUDGET.ms = wasMs; });

describe('speed on big boards', () => {
  test('every limit is of a scene there is', () => { expect(Object.keys(LIMITS).filter((n) => !SCENES.some((s) => s.name === n))).toEqual([]); });
  for (const s of SCENES.filter((x) => LIMITS[x.name])) {
    test(s.name, () => {
      const t = s.setup();
      let best = Infinity, after = t;
      for (let k = 0; k < 3 && best > LIMITS[s.name]; k++) {
        // (A fresh copy: nothing kept about this very table from the time before.)
        const fresh = JSON.parse(JSON.stringify(t)) as typeof t;
        best = Math.min(best, paces(() => { after = s.go(fresh); }));
      }
      expect(s.check(after, t)).toBeNull();
      expect(best).toBeLessThan(LIMITS[s.name]);
      expect(clockCuts()).toBe(0);
    });
  }
});
