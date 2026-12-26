/**
 * The score of an audit round, from its files (rules/data/audit/round<N>/): counts, rate, what each fault was.
 *
 *   npx tsx rules/scripts/audit/score.ts --round 1 [--list]        # counts; every item that isn't right
 *   npx tsx rules/scripts/audit/score.ts --round 1 --second        # who needs a second opinion: every "wrong" and a random fifth of the "right" (seeded)
 *
 * Final verdict of an item: `settled.json` (the lead, after a disagreement or a re-run), else the second auditor's, else the first's.
 * "expected_wrong" counts as right. Rate: wrong ÷ (right + wrong). A round counts only when at most 5% couldn't be set up.
 */
import fs from 'node:fs';
import path from 'node:path';
import { AUDIT_DIR, type SampleItem } from './items';

interface Verdict { id: string; verdict: 'right' | 'wrong' | 'by_hand' | 'not_set_up' | 'expected_wrong'; why?: string; words?: string; fault?: string;
  /** Of a "wrong" (from round 5 on): the board or outcome is wrong, a choice was taken away, or only a line, number or wording misleads. */
  kind?: 'result' | 'choice' | 'text' }
const args = process.argv.slice(2);
const round = Number(args[args.indexOf('--round') + 1]), dir = path.join(AUDIT_DIR, `round${round}`);
const read = <T>(prefix: string): T[] => fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.json')).sort().flatMap((f) => { const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); return (Array.isArray(j) ? j : j.items) as T[]; });
const byId = (l: Verdict[]) => new Map(l.map((v) => [v.id, v]));

const sample = read<SampleItem>('sample'), expected = read<{ id: string; status: string }>('expected');
const first = byId(read<Verdict>('judged')), second = byId(read<Verdict>('second')), settled = byId(read<Verdict>('settled'));
const none = new Set(expected.filter((e) => e.status === 'no_interaction').map((e) => e.id));

if (args.includes('--second')) {
  let a = round * 7919; const rnd = () => { a = (a * 48271) % 2147483647; return a / 2147483647; };
  const right = [...first.values()].filter((v) => v.verdict === 'right').map((v) => ({ id: v.id, at: rnd() })).sort((x, y) => x.at - y.at);
  console.log('wrong and doubtful:', [...first.values()].filter((v) => v.verdict !== 'right').map((v) => `${v.id}(${v.verdict})`).join(' '));
  console.log('a fifth of the right:', right.slice(0, Math.ceil(right.length / 5)).map((v) => v.id).sort().join(' '));
} else {
  const played = [...first.keys(), ...settled.keys()].filter((id, i, l) => l.indexOf(id) === i && !none.has(id));
  const final = played.map((id) => { const v = settled.get(id) ?? second.get(id) ?? first.get(id)!; return { ...v, kind: sample.find((x) => x.id === id)?.kind ?? '?', of: v.kind, verdict: v.verdict === 'expected_wrong' ? 'right' as const : v.verdict }; });
  const n = (v: string, l = final) => l.filter((x) => x.verdict === v).length;
  const rate = (l = final) => `${(100 * n('wrong', l) / Math.max(1, n('right', l) + n('wrong', l))).toFixed(1)}%`;
  console.log(`round ${round}: ${final.length} played; right ${n('right')}, wrong ${n('wrong')}, by hand ${n('by_hand')}, not set up ${n('not_set_up')} (${(100 * n('not_set_up') / Math.max(1, final.length)).toFixed(1)}%); wrong rate ${rate()}`);
  if (final.some((x) => x.verdict === 'wrong' && x.of)) {
    const judged = n('right') + n('wrong'), of = (...ks: string[]) => final.filter((x) => x.verdict === 'wrong' && ks.includes(x.of ?? 'result')).length;
    // (Both out of everything judged. The margin is Wilson's, 95%.)
    const span = (k: number) => { const z = 1.96, p = k / judged, d = 1 + z * z / judged, m = (p + z * z / (2 * judged)) / d, h = (z * Math.sqrt(p * (1 - p) / judged + z * z / (4 * judged * judged))) / d; return `${k} of ${judged}, ${(100 * p).toFixed(1)}% (${(100 * Math.max(0, m - h)).toFixed(1)} to ${(100 * (m + h)).toFixed(1)}%)`; };
    console.log(`  wrong results: ${span(of('result', 'choice'))}: ${of('result')} a wrong board or outcome, ${of('choice')} a choice taken away`);
    console.log(`  misleading text only: ${span(of('text'))}`);
  }
  for (const k of [...new Set(final.map((x) => x.kind))]) { const l = final.filter((x) => x.kind === k); console.log(`  ${k}: ${l.length} played, ${n('right', l)} right, ${n('wrong', l)} wrong, ${n('by_hand', l)} by hand, ${n('not_set_up', l)} not set up, ${rate(l)}`); }
  console.log(`second opinions: ${second.size}, overturned ${[...second.values()].filter((v) => { const f = first.get(v.id)?.verdict; return f && (f === 'expected_wrong' ? 'right' : f) !== v.verdict; }).length}`);
  if (args.includes('--list')) for (const x of final) if (x.verdict !== 'right') console.log(`${x.id} ${x.verdict}: ${x.fault ?? ''} — ${x.why ?? ''}`);
}
