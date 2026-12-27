/**
 * The seam scenes (docs/ENGINE_SEAMS.md), played again whenever wanted:
 *
 *   npx tsx rules/scripts/seams/suite.ts [03 S-CZ-04 …]        # all, some files (by the start of their name) or some scenes
 *   … --out dir      # every transcript, one file each            … --show S-CZ-04   # its transcript here
 *   … --names        # without playing: card names, ids and facts are in order (for whoever writes scenes)
 *   … --blind out.md [--ids file | --fifth seed]   # the scenes and the questions without the answers, for the second judge
 *   … --opinion answers.json   # a second judge's answers ({ id: [answer, …] }) against the expected ones
 */
import fs from 'node:fs';
import path from 'node:path';
import { oracleCards } from '../judge-sim/decks';
import { STOCK } from '../judge-sim/scene';
import { Seam, type SeamScene } from './kit';
import { UNCOVERED } from './uncovered';

const dir = path.join(__dirname, 'scenes');
export interface Outcome { id: string; seam: string; bad: { ask: string; be: unknown; got: unknown; rule: string }[]; trouble: string[]; /** Answers nobody asked for, refusals (often meant): only worth a look when something is off. */ aside: string[]; text: string }

export function load(only: string[] = []): SeamScene[] {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.ts') && (!only.length || !only.every((o) => /^\d\d$/.test(o)) || only.some((o) => f.startsWith(o)))).sort().flatMap((f) => (require(path.join(dir, f)).default as SeamScene[]).map((x) => ({ f, x })));
  return all.filter(({ f, x }) => (only.length ? only.some((o) => f.startsWith(o) || x.id === o || x.id.startsWith(`${o}-`)) : !f.startsWith('00'))).map(({ x }) => x);
}
export function playScene(d: SeamScene): Outcome {
  const lines: string[] = [], print = console.log;
  console.log = (l: unknown) => { lines.push(String(l)); };
  const bad: Outcome['bad'] = [], trouble: string[] = [], aside: string[] = [];
  try {
    const s = new Seam(d);
    try { d.play(s); s.replies(); } catch (e) { trouble.push(`script threw: ${(e as Error).message}`); }
    s.show('the end');
    for (const f of d.facts) { const got = s.read(f); if (JSON.stringify(got) !== JSON.stringify(f.be)) bad.push({ ask: f.ask, be: f.be, got, rule: f.rule }); }
    if (s.crashed) trouble.push(`crashed: ${s.crashed}`);
    if (s.snap?.stuck) trouble.push(`stuck: ${s.snap.stuck.what}`);
    trouble.push(...lines.filter((l) => /^# SCRIPT/.test(l)));
    aside.push(...s.unused.map((u) => `answer never used: ${u}`), ...s.errors.map((e) => `refused: ${e}`));
  } catch (e) { trouble.push(`no scene: ${(e as Error).message}`); } finally { console.log = print; }
  return { id: d.id, seam: d.seam, bad, trouble, aside, text: lines.join('\n') };
}

function main() {
  const args = process.argv.slice(2), opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
  const only = args.filter((a, i) => !a.startsWith('--') && !/^--(out|show|blind|ids|fifth|opinion)$/.test(args[i - 1] ?? ''));
  const show = opt('show'), list = load(show ? [show] : only);
  if (args.includes('--names')) {
    const by = oracleCards(), ids = new Set<string>(); let wrong = 0;
    const say = (l: string) => { wrong++; console.log(l); };
    for (const d of list) {
      if (ids.has(d.id)) say(`${d.id}: twice`); ids.add(d.id);
      for (const s of d.seats) for (const c of Object.values(s).flat()) if (!STOCK[c] && !/^Lab /.test(c) && !by.has(c)) say(`${d.id}: no card named ${c}`);
      if (d.facts.length < 3) say(`${d.id}: only ${d.facts.length} facts`);
      for (const f of d.facts) if (f.at && !d.play.toString().includes(f.at)) say(`${d.id}: no mark "${f.at}"`);
    }
    console.log(`${list.length} scenes, ${list.reduce((k, d) => k + d.facts.length, 0)} facts, ${wrong} things to mend`);
    return;
  }
  // (For the answer key, rules/scripts/answer-key/score.ts: one line of numbers.)
  if (args.includes('--count')) {
    const l = list.map(playScene), bad = l.filter((r) => r.bad.length || r.trouble.length), facts = list.filter((d) => !(d.id in UNCOVERED)).reduce((k, d) => k + d.facts.length, 0);
    console.log(JSON.stringify({ items: list.length, facts, uncovered: bad.filter((r) => r.id in UNCOVERED).length, fail: bad.filter((r) => !(r.id in UNCOVERED)).map((r) => r.id) }));
    return;
  }
  if (opt('blind')) {
    let pick = list;
    if (opt('ids')) { const w = new Set(fs.readFileSync(opt('ids')!, 'utf8').split(/\s+/)); pick = list.filter((d) => w.has(d.id)); }
    fs.writeFileSync(opt('blind')!, pick.map((d) => `## ${d.id}\nSetup: ${d.setup}\nCards placed: ${d.seats.map((s, i) => `${['You', 'Opp', 'Cara', 'Dani'][i]} {${Object.entries(s).map(([z, c]) => `${z}: ${(c as string[]).join(', ')}`).join('; ')}}`).join(' ')}\nPlay:\n${d.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}\nQuestions:\n${d.facts.map((f, i) => `${i + 1}. ${f.at ? `(at the moment "${f.at}") ` : ''}${f.ask} [${Array.isArray(f.be) ? 'list' : typeof f.be}]`).join('\n')}\n\nLine of play in code (only to settle an unclear step):\n${d.play.toString()}\n`).join('\n'));
    console.log(`${pick.length} scenes written`);
    return;
  }
  if (opt('opinion')) {
    const said = JSON.parse(fs.readFileSync(opt('opinion')!, 'utf8')) as Record<string, unknown[]>, by = new Map(load(only).map((d) => [d.id, d]));
    let same = 0;
    for (const [id, l] of Object.entries(said)) { const d = by.get(id); if (!d) { console.log(`${id}: no such scene`); continue; } const off = d.facts.flatMap((f, i) => (JSON.stringify(f.be).toLowerCase() === JSON.stringify(l[i] ?? null).toLowerCase() ? [] : [`  ${f.ask}: expected ${JSON.stringify(f.be)}, second ${JSON.stringify(l[i])}`])); if (off.length) console.log(`${id}\n${off.join('\n')}`); else same++; }
    console.log(`${same} of ${Object.keys(said).length} the same`);
    return;
  }
  const out = opt('out'); if (out) fs.mkdirSync(out, { recursive: true });
  let ok = 0;
  for (const d of list) {
    const r = playScene(d);
    if (out) fs.writeFileSync(path.join(out, `${d.id}.txt`), r.text);
    if (show) console.log(r.text);
    if (!r.bad.length && !r.trouble.length) { ok++; continue; }
    console.log(`${r.bad.length ? '✗' : '~'} ${d.id} (${d.seam})`);
    for (const b of r.bad) console.log(`    ${b.ask} [${b.rule}]: expected ${JSON.stringify(b.be)}, got ${JSON.stringify(b.got)}`);
    for (const t of [...new Set([...r.trouble, ...r.aside])]) console.log(`    · ${t}`);
  }
  const out0 = list.filter((d) => d.id in UNCOVERED).length;
  console.log(`${ok} of ${list.length} as expected${out0 ? `, ${out0} on the list of what records can't say (uncovered.ts)` : ''}`);
}
if (require.main === module) main();
