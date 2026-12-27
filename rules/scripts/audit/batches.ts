/**
 * The batches of a measured round apart (ids R7a-…, R7b-…, R7c-…): wrong results and misleading text, each out of everything judged, with Wilson's 95% margin.
 *
 *   npx tsx rules/scripts/audit/batches.ts --round 7
 */
import fs from 'node:fs';
import path from 'node:path';
import { AUDIT_DIR } from './items';

const round = Number(process.argv[process.argv.indexOf('--round') + 1]), dir = path.join(AUDIT_DIR, `round${round}`);
interface V { id: string; verdict: string; kind?: string }
const read = (prefix: string) => new Map(fs.readdirSync(dir).filter((f) => f.startsWith(prefix)).sort().flatMap((f) => (JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as V[]).map((v) => [v.id, v] as const)));
const final = [...new Map([...read('judged'), ...read('second'), ...read('settled')]).values()];
const span = (k: number, n: number) => { const z = 1.96, p = k / n, d = 1 + z * z / n, m = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d; return `${k} of ${n}, ${(100 * p).toFixed(1)}% (${(100 * Math.max(0, m - h)).toFixed(1)} to ${(100 * (m + h)).toFixed(1)}%)`; };
for (const b of ['', ...new Set(final.map((v) => v.id.replace(/-.*/, '')).sort())]) {
  const l = final.filter((v) => v.id.startsWith(b)), judged = l.filter((v) => ['right', 'expected_wrong', 'wrong'].includes(v.verdict)).length;
  const of = (...ks: string[]) => l.filter((v) => v.verdict === 'wrong' && ks.includes(v.kind ?? 'result')).length;
  console.log(`${b || `round ${round}`}: ${l.length} played, by hand ${l.filter((v) => v.verdict === 'by_hand').length}; wrong results ${span(of('result', 'choice'), judged)} (board ${of('result')}, choice ${of('choice')}); misleading text ${span(of('text'), judged)}`);
}
