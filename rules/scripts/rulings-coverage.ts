/**
 * Rulings as engine tests: run every council check that can run through the
 * engine (rules/engine/rulings.ts) and report how many pass, fail, or can't
 * run yet, and why. Writes rules/data/rulings-coverage.json.
 *
 *   npx tsx rules/scripts/rulings-coverage.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadCouncilFiles, runCheck, type CouncilRecord } from '../behaviour/store';
import { runCausesCheck, runTriggersCheck, type Verdict } from '../engine/rulings';

export function rulingsCoverage() {
  const latest = new Map<string, CouncilRecord>();
  for (const f of loadCouncilFiles()) for (const [id, r] of Object.entries(f.records)) latest.set(id, r);
  const tally: Record<string, Record<string, number>> = {};
  const why: Record<string, number> = {};
  const fails: { card: string; check: string; why: string }[] = [];
  let cards = 0;
  for (const [id, rec] of latest) {
    if (!rec.checks?.length) continue;
    cards++;
    for (const c of rec.checks) {
      let v: Verdict;
      if (c.kind === 'field') v = runCheck(rec, c) === null ? { result: 'pass' } : { result: 'fail', why: runCheck(rec, c)! };
      else if (c.kind === 'triggers') v = runTriggersCheck(rec, c);
      else v = runCausesCheck(rec, c, id);
      (tally[c.kind] ??= { pass: 0, fail: 0, cannot: 0 })[v.result]++;
      if (v.result === 'cannot') why[`${c.kind}: ${v.why}`] = (why[`${c.kind}: ${v.why}`] ?? 0) + 1;
      if (v.result === 'fail') fails.push({ card: rec.name, check: c.says, why: v.why ?? '' });
    }
  }
  return { records: latest.size, cardsWithChecks: cards, tally, cannot: Object.fromEntries(Object.entries(why).sort((a, b) => b[1] - a[1])), fails };
}

if (require.main === module) {
  const r = rulingsCoverage();
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'rulings-coverage.json'), `${JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), ...r }, null, 2)}\n`);
  console.log(JSON.stringify({ records: r.records, cardsWithChecks: r.cardsWithChecks, tally: r.tally }, null, 1));
  console.log('cannot:', JSON.stringify(r.cannot, null, 1));
  console.log(`fails (${r.fails.length}):`);
  for (const f of r.fails) console.log(`  ${f.card}: ${f.check} — ${f.why}`);
}
