/**
 * Writes down every engine step the rules tests take, for the library's scenes (`replay-library.ts scenes`): loaded
 * before each test file by tap.config.js, it stands between the tests and `rulesStep`. Nothing of it runs in the suite.
 */
jest.mock('@/rules/engine/live', () => {
  const real = jest.requireActual<typeof import('@/rules/engine/live')>('@/rules/engine/live');
  const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
  const out = process.env.TAP_SCENES!;
  return {
    ...real,
    rulesStep: (table: unknown, action: unknown, behaviourOf: (id: string) => unknown, rng?: () => number) => {
      let rolled = false;
      const dice = rng && Object.assign(() => { rolled = true; return rng(); }, rng);
      const r = real.rulesStep(table as never, action as never, behaviourOf as never, dice as never);
      const at = expect.getState();
      if (!r.error && at.currentTestName) {
        const defs = (table as { defs: Record<string, unknown> }).defs;
        const made = r.events.flatMap((e) => ('def' in e && e.def ? [(e.def as { id: string }).id] : []));
        const behaviours = Object.fromEntries([...new Set([...Object.keys(defs), ...made])].map((id) => [id, behaviourOf(id) ?? null]));
        fs.appendFileSync(out, `${JSON.stringify({ file: at.testPath?.split('/').pop()?.replace(/\.test\.tsx?$/, ''), test: at.currentTestName, before: table, action, events: r.events, rolled: rolled || !rng, behaviours })}\n`);
      }
      return r;
    },
  };
});

export {};
