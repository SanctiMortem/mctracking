/**
 * Offline roast evaluation: old prompt vs new prompt on the fixtures, judged blind by Claude.
 *
 *   ANTHROPIC_API_KEY=sk-ant-… npx tsx scripts/roast-eval/run.ts            # generate + judge, writes out/
 *   npx tsx scripts/roast-eval/run.ts --dump                                # no key: write every prompt to out/prompts/
 *   … --variants old,new-spicy,new-savage --length long
 *   … --variants prev-savage,new-savage --baseline prev-savage      # the comparison rewrite (§10)
 *
 * Offline (no key; how the Dec 24 run was done, with Claude Code subagents standing in for the API):
 *   1. --dump                    prompts → out/prompts/<fixture>.<variant>.md
 *   2. a generator writes        out/<fixture>.<variant>.json  (the model's JSON answer to that prompt)
 *   3. --judge-dump              blind A/B judge inputs → out/judge/<fixture>.<variant>.md (+ key.json, not for the judge)
 *   4. a judge writes            out/judge/<fixture>.<variant>.verdict.json  (JUDGE_SCHEMA)
 *   5. --score                   out/results.json + out/results.md
 *
 * Use a personal or test key, never a production one. Nothing here touches the app's database.
 * Model: claude-opus-5-5, as the app (services/labs/statsReportPrompt.ts REPORT_MODEL).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { formatRoast, parseRoast } from '../../services/labs/roastPrompt';
import { JUDGE_SCHEMA, JUDGE_SYSTEM, type Variant, judgeUser, loadFixtures, roastRequest } from './lib';

const MODEL = 'claude-opus-5-5';
const OUT = join(__dirname, 'out');
const arg = (name: string, dflt: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : dflt;
};
const variants = arg('variants', 'old,new-spicy,new-savage').split(',') as Variant[];
/** What the new prompt is compared against: the pre-Dec-24 prompt, or e.g. prev-savage. */
const baseline = arg('baseline', 'old') as Variant;
const length = arg('length', 'long') as 'short' | 'long';

async function claude(key: string, system: string, user: string, schema: object, effort: 'low' | 'medium' | 'high') {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 12000,
      system,
      output_config: { effort, format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: user }],
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const msg = (await res.json()) as { content?: { type: string; text?: string }[] };
  return msg.content?.find((b) => b.type === 'text')?.text ?? '';
}

function asText(raw: string, language: 'en' | 'es'): string {
  const parsed = parseRoast(raw);
  return parsed ? formatRoast(parsed, language) : raw;
}

async function main() {
  const fixtures = loadFixtures();
  mkdirSync(join(OUT, 'prompts'), { recursive: true });
  if (process.argv.includes('--dump')) {
    for (const fx of fixtures) {
      for (const v of variants) {
        const r = roastRequest(fx, v, length);
        writeFileSync(join(OUT, 'prompts', `${fx.file.replace('.json', '')}.${v}.md`), `# SYSTEM\n\n${r.system}\n\n# USER\n\n${r.user}\n`);
      }
    }
    console.log(`wrote ${fixtures.length * variants.length} prompts to ${join(OUT, 'prompts')}`);
    return;
  }
  if (process.argv.includes('--judge-dump')) return judgeDump(fixtures);
  if (process.argv.includes('--score')) return score();
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    console.error('Set ANTHROPIC_API_KEY (a personal or test key), or pass --dump to write the prompts only.');
    process.exit(1);
  }
  const results: Record<string, unknown>[] = [];
  for (const fx of fixtures) {
    const texts: Partial<Record<Variant, string>> = {};
    for (const v of variants) {
      const r = roastRequest(fx, v, length);
      texts[v] = asText(await claude(key, r.system, r.user, r.schema, r.effort), fx.language);
      writeFileSync(join(OUT, `${fx.file.replace('.json', '')}.${v}.txt`), texts[v]!);
    }
    for (const v of variants.filter((x) => x !== baseline)) {
      // Blind: the order is random, the judge never sees which prompt wrote which.
      const flip = Math.random() < 0.5;
      const [a, b] = flip ? [texts[v]!, texts[baseline]!] : [texts[baseline]!, texts[v]!];
      const verdict = JSON.parse(await claude(key, JUDGE_SYSTEM, judgeUser(fx, a, b), JUDGE_SCHEMA, 'high'));
      const newSide = flip ? 'A' : 'B';
      results.push({
        fixture: fx.file,
        variant: v,
        new: verdict[newSide],
        old: verdict[newSide === 'A' ? 'B' : 'A'],
        winner: verdict.winner === 'tie' ? 'tie' : verdict.winner === newSide ? v : 'old',
        why: verdict.why,
      });
      console.log(fx.file, v, '→', results.at(-1)!.winner);
    }
  }
  writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2));
}

function judgeDump(fixtures: ReturnType<typeof loadFixtures>) {
  const dir = join(OUT, 'judge');
  mkdirSync(dir, { recursive: true });
  const key: Record<string, { A: Variant; B: Variant }> = {};
  for (const fx of fixtures) {
    const base = fx.file.replace('.json', '');
    const read = (v: Variant) => {
      const f = join(OUT, `${base}.${v}.json`);
      return existsSync(f) ? asText(readFileSync(f, 'utf8'), fx.language) : null;
    };
    const old = read(baseline);
    for (const v of variants.filter((x) => x !== baseline)) {
      const mine = read(v);
      if (!old || !mine) continue;
      const flip = Math.random() < 0.5;
      key[`${base}.${v}`] = flip ? { A: v, B: baseline } : { A: baseline, B: v };
      const [a, b] = flip ? [mine, old] : [old, mine];
      writeFileSync(join(dir, `${base}.${v}.md`), `# SYSTEM\n\n${JUDGE_SYSTEM}\n\n# USER\n\n${judgeUser(fx, a, b)}\n`);
    }
  }
  writeFileSync(join(dir, 'key.json'), JSON.stringify(key, null, 2));
  console.log(`wrote ${Object.keys(key).length} judge inputs to ${dir}`);
}

function score() {
  const dir = join(OUT, 'judge');
  const key = JSON.parse(readFileSync(join(dir, 'key.json'), 'utf8')) as Record<string, { A: Variant; B: Variant }>;
  const results = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.verdict.json'))) {
    const id = f.replace('.verdict.json', '');
    const k = key[id];
    if (!k) continue;
    const v = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const newSide = k.A === baseline ? 'B' : 'A';
    const oldSide = newSide === 'A' ? 'B' : 'A';
    results.push({
      id,
      variant: k[newSide],
      new: v[newSide],
      old: v[oldSide],
      winner: v.winner === 'tie' ? 'tie' : v.winner === newSide ? 'new' : 'old',
      why: v.why,
    });
  }
  writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  const avg = (xs: number[]) => (xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)).toFixed(1);
  const share = (cs: { total: number; fitting: number; retelling: number }[]) => {
    const sum = (k: 'total' | 'fitting' | 'retelling') => cs.reduce((a, c) => a + (c?.[k] ?? 0), 0);
    return `${Math.round((100 * sum('fitting')) / Math.max(1, sum('total')))}% of sentences fitting, ${Math.round((100 * sum('retelling')) / Math.max(1, sum('total')))}% retelling`;
  };
  const rows = results.map(
    (r) =>
      `| ${r.id} | ${r.old.funny}/${r.old.images}/${r.old.specific}/${r.old.faithful}/${r.old.limits} | ${r.new.funny}/${r.new.images}/${r.new.specific}/${r.new.faithful}/${r.new.limits} | ${r.winner} |`,
  );
  const md = [
    '| match · variant | old funny/images/specific/faithful/limits | new funny/images/specific/faithful/limits | winner |',
    '|---|---|---|---|',
    ...rows,
    '',
    `Averages — old: funny ${avg(results.map((r) => r.old.funny))}, images ${avg(results.map((r) => r.old.images))} (${share(results.map((r) => r.old.counts))}), specific ${avg(results.map((r) => r.old.specific))}, faithful ${avg(results.map((r) => r.old.faithful))}; ` +
      `new: funny ${avg(results.map((r) => r.new.funny))}, images ${avg(results.map((r) => r.new.images))} (${share(results.map((r) => r.new.counts))}), specific ${avg(results.map((r) => r.new.specific))}, faithful ${avg(results.map((r) => r.new.faithful))}. ` +
      `New wins ${results.filter((r) => r.winner === 'new').length} of ${results.length}.`,
  ].join('\n');
  writeFileSync(join(OUT, 'results.md'), md + '\n');
  console.log(md);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
