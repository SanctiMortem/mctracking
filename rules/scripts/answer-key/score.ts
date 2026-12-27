/**
 * The one number: every audited interaction played on the engine as it is, held against the answer key.
 *
 *   npx tsx rules/scripts/answer-key/score.ts [--round 6] [--only R6-001,R6-002] [--list] [--known] [--idle] [--out file.json] [--shards 3] [--key-only] [--patch p.json,q.json]
 *
 * --list: what fails, with what is there instead, and the known faults that hold now. --known: the open faults too. --idle: the facts whose
 * checks would hold on a table where nothing had happened (they are only worth something as "doesn't happen").
 * --patch: with these patches (draft.ts) laid over the key, without writing it.
 * With the whole key, the staged scenes and the matrix of docs/ENGINE_SEAMS.md are played too (--key-only: not). Their lines are counted apart.
 * The general facts (general.ts: three of every item, that need no judge) are counted apart, never in the rate.
 * Rate: items with a fact that doesn't hold, out of the items with a fact that is checked.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fails } from './checks';
import { GENERAL, type General, type GeneralResult } from './general';
import { patched, readKey, resultsOf, rounds, type Patches, type FaultKind, type Item, type Result } from './key';
import { playItem, type Trace } from './trace';

const args = process.argv.slice(2), opt = (k: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args[i + 1]; };
const only = opt('only')?.split(',').filter(Boolean), chosen = opt('round')?.split(',').map(Number) ?? rounds();
const patches = Object.assign({}, ...(opt('patch')?.split(',').filter(Boolean) ?? []).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as Patches)) as Patches;
const items = patched(chosen.flatMap((r) => readKey(r)), patches).filter((i) => !only || only.includes(i.id)), byId = new Map(items.map((i) => [i.id, i]));

/** The same plays on a table where nothing ever happened. */
function idle(tr: Trace): Trace {
  const first = tr.lines.find((l) => l.t);
  return { ...tr, asked: [], stacked: [], actions: tr.actions.map(({ line, words }) => ({ line, words })), lines: tr.lines.map((l) => ({ text: /^(> |--- |=== )/.test(l.text) ? l.text : '', t: first?.t ?? null, stage: first?.stage ?? null })) };
}

interface Out { results: Result[]; broken: Record<string, string[]>; idle: string[]; general: Record<string, GeneralResult> }
function part(k: number, of: number): Out {
  const out: Out = { results: [], broken: {}, idle: [], general: {} };
  // (By file, so that each process loads its own scripts; items of one file follow each other in the key.)
  for (const i of items.filter((_, n) => Math.floor((n * of) / items.length) === k)) {
    const r = resultsOf(i);
    out.results.push(...r.results);
    out.general[i.id] = r.general;
    if (r.broken.length) out.broken[i.id] = r.broken;
    if (args.includes('--idle')) { const e = idle(playItem(i.id)); i.facts.forEach((f, n) => { if (f.checks && f.checks.every((c) => !fails(e, c))) out.idle.push(`${i.id}.${n}`); }); }
  }
  return out;
}

const RANK: FaultKind[] = ['result', 'choice', 'text'], WORDS: Record<FaultKind, string> = { result: 'wrong board or outcome', choice: 'choice taken away', text: 'misleading text' };
const pct = (n: number, of: number) => `${n} of ${of}, ${((100 * n) / Math.max(1, of)).toFixed(1)}%`;
function print(o: Out): number {
  const of = (l: Item[]) => {
    const ids = new Set(l.map((i) => i.id)), rs = o.results.filter((r) => ids.has(r.id)), n = (s: Result['state']) => rs.filter((r) => r.state === s).length;
    const checked = l.filter((i) => rs.some((r) => r.id === i.id && r.state !== 'manual'));
    const kind = (i: Item) => RANK.find((k) => rs.some((r) => r.id === i.id && r.state === 'known_fault' && i.facts[r.fact].known_fault!.kind === k));
    return { rs, n, checked, wrong: checked.filter((i) => rs.some((r) => r.id === i.id && (r.state === 'known_fault' || r.state === 'fail'))), kinds: RANK.map((k) => [k, checked.filter((i) => kind(i) === k).length] as const), unmarked: checked.filter((i) => rs.some((r) => r.id === i.id && r.state === 'fail')).length };
  };
  const line = (name: string, l: Item[]) => { const a = of(l); console.log(`${name}: ${l.length} items, ${a.rs.length} facts: ${a.n('pass') + a.n('fixed')} hold, ${a.n('known_fault')} known faults, ${a.n('manual')} manual, ${a.n('fail')} FAIL${a.n('fixed') ? `, ${a.n('fixed')} known faults hold now (take the mark off)` : ''}; items wrong ${pct(a.wrong.length, a.checked.length)}`); return a; };
  const all = line('answer key', items);
  for (const [k, n] of all.kinds) console.log(`  ${WORDS[k]}: ${pct(n, all.checked.length)}`);
  const design = items.flatMap((i) => i.facts).filter((f) => f.by_design).length;
  if (design) console.log(`  held as the app does it on purpose, not by the letter of the rule: ${design} facts`);
  if (all.unmarked) console.log(`  not looked into yet: ${pct(all.unmarked, all.checked.length)}`);
  if (chosen.length > 1) for (const r of chosen) line(`  round ${r}`, items.filter((i) => i.id.match(/^R(\d+)/)![1] === String(r)));
  const gen = Object.entries(o.general), kinds = Object.keys(GENERAL) as General[], sum = (f: (g: GeneralResult) => number) => gen.reduce((n, [, g]) => n + f(g), 0);
  const wrong = gen.flatMap(([id, g]) => kinds.filter((k) => g.bad[k].length).map((k) => ({ id, k, what: g.bad[k] })));
  console.log(`general facts, that need no judge: ${gen.length * kinds.length}: ${gen.length * kinds.length - wrong.length} hold, ${wrong.length} FAIL (${sum((g) => g.steps)} steps, ${sum((g) => g.questions)} questions, ${sum((g) => g.notesRead)} of ${sum((g) => g.notes)} notes could be read against the table)`);
  for (const w of wrong) console.log(`GENERAL ${w.id} ${GENERAL[w.k]}\n    → ${w.what.slice(0, 3).join(' ;; ').slice(0, 600)}`);
  for (const [id, b] of Object.entries(o.broken)) console.log(`BROKEN ${id}: ${b.slice(0, 2).join(' | ').slice(0, 300)}`);
  for (const r of o.results) if ((args.includes('--list') && (r.state === 'fail' || r.state === 'fixed')) || (args.includes('--known') && r.state === 'known_fault')) console.log(`${r.state} ${r.id}.${r.fact} ${byId.get(r.id)!.facts[r.fact].what}\n    → ${r.why}`);
  if (args.includes('--idle')) console.log(`hold on an idle table too: ${o.idle.length}: ${o.idle.join(' ')}`);
  return all.n('fail') + all.n('fixed') + Object.keys(o.broken).length + wrong.length;
}

/** A suite of its own with its expected results, played in one process: what it counts. */
const suite = (script: string): Promise<{ items?: number; facts?: number; uncovered?: number; passing?: number; notApplicable?: number; total?: number; fail: string[] }> => new Promise((over, bad) => {
  const p = spawn(path.join(process.cwd(), 'node_modules/.bin/tsx'), [path.join(__dirname, script), '--count'], { stdio: ['ignore', 'pipe', 'inherit'] });
  let said = '';
  p.stdout.on('data', (d: Buffer) => { said += d.toString(); });
  p.on('exit', (c) => { try { if (c) throw new Error(`ended with ${c}`); over(JSON.parse(said.trim().split('\n').at(-1)!) as Awaited<ReturnType<typeof suite>>); } catch (e) { bad(new Error(`${script}: ${(e as Error).message}`)); } });
});
/** The staged scenes and the matrix (docs/ENGINE_SEAMS.md): how many of their items fail. */
async function staged(): Promise<number> {
  const [seams, matrix] = await Promise.all([suite('../seams/suite.ts'), suite('../matrix/run.ts')]);
  console.log(`seam scenes: ${seams.items} scenes: ${seams.items! - seams.uncovered! - seams.fail.length} hold (${seams.facts} facts), ${seams.uncovered} not covered (a record can't say the card yet), ${seams.fail.length} FAIL${seams.fail.length ? `: ${seams.fail.join(' ')}` : ''}`);
  console.log(`matrix: ${matrix.total! - matrix.notApplicable!} cells: ${matrix.passing} hold, ${matrix.fail.length} FAIL${matrix.fail.length ? `: ${matrix.fail.slice(0, 12).join(' | ')}` : ''}`);
  return seams.fail.length + matrix.fail.length;
}

async function main(): Promise<void> {
  const mine = opt('shard');
  if (mine) { const [k, of] = mine.split('/').map(Number); fs.writeFileSync(opt('out')!, JSON.stringify(part(k, of))); return; }
  const n = Math.min(3, Number(opt('shards') ?? 3), Math.max(1, Math.ceil(items.length / 10))), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'answer-key-'));
  const rest = args.filter((a, i) => !['--shards', '--out', '--list', '--known'].includes(a) && !['--shards', '--out'].includes(args[i - 1]));
  try {
    await Promise.all(Array.from({ length: n }, (_, k) => new Promise<void>((over, bad) => {
      spawn(path.join(process.cwd(), 'node_modules/.bin/tsx'), [__filename, ...rest, '--shard', `${k}/${n}`, '--out', path.join(tmp, `${k}.json`)], { stdio: ['ignore', 'ignore', 'inherit'] }).on('exit', (c) => (c ? bad(new Error(`a part ended with ${c}`)) : over()));
    })));
    const parts = Array.from({ length: n }, (_, k) => JSON.parse(fs.readFileSync(path.join(tmp, `${k}.json`), 'utf8')) as Out);
    const o: Out = { results: parts.flatMap((p) => p.results), broken: Object.assign({}, ...parts.map((p) => p.broken)) as Out['broken'], idle: parts.flatMap((p) => p.idle), general: Object.assign({}, ...parts.map((p) => p.general)) as Out['general'] };
    if (opt('out')) fs.writeFileSync(opt('out')!, JSON.stringify(o));
    const off = print(o) + (only || opt('round') || opt('patch') || args.includes('--key-only') ? 0 : await staged());
    process.exitCode = off ? 1 : 0;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
void main();
