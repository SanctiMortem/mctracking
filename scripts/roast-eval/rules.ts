/**
 * Offline check of the rules verdicts (docs/ROAST_ACCURACY_DEC24.md part C): the app's own plan →
 * lookup → verdict code on debates with known answers (rules-cases.json).
 *
 *   ANTHROPIC_API_KEY=… npx tsx scripts/roast-eval/rules.ts     calls the API (personal or test key only)
 *   --dump     out/rules/<lang>.plan.md            hand it to a stand-in, save <lang>.plan.json
 *   --lookup   reads the plans → out/rules/<lang>.verdict.md    then save <lang>.verdict.json
 *   --score    reads the verdicts, checks them as the app does, compares with the known answers
 *
 * Rules and cards come from local files (RULES_DATA = a folder like rules/data/generated).
 */
import { createReadStream, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

import type { NarrationRulesDebate, RulesRuling } from '../../db/schema';
import { parseComprehensiveRules } from '../../rules/cr/parse';
import {
  PLAN_SCHEMA, PLAN_SYSTEM_PROMPT, VERDICT_SCHEMA, buildPlanMessage, buildVerdictMessage, checkDebates, parsePlan, parseRulings, verdictSystemPrompt,
} from '../../services/labs/rulesCheck';
import { REPORT_MODEL } from '../../services/labs/statsReportPrompt';
import { buildRulesIndex, lookupRules } from '../../services/rulesCheck/lookup';
import type { CardExcerpt, LookupItem, LookupResult } from '../../services/rulesCheck/types';

interface Case { id: string; language: 'en' | 'es'; expect: RulesRuling['verdict']; answer: string; question: string; argued: string | null; outcome: string }
const CASES = JSON.parse(readFileSync(join(__dirname, 'rules-cases.json'), 'utf8')) as Case[];
const OUT = join(__dirname, 'out', 'rules');
const DATA = process.env.RULES_DATA ?? join(__dirname, '../../rules/data/generated');
const LANGS = ['es', 'en'] as const;

const inputOf = (lang: 'en' | 'es') => ({
  language: lang,
  plays: [],
  debates: CASES.filter((c) => c.language === lang).map((c): NarrationRulesDebate => ({ question: c.question, outcome: c.outcome, ...(c.argued ? { argued: c.argued } : {}) })),
});

async function rows(prefix: string, each: (r: any) => void) {
  const file = readdirSync(DATA).filter((f) => f.startsWith(prefix)).sort().at(-1)!;
  for await (const line of createInterface({ input: createReadStream(join(DATA, file)).pipe(createGunzip()) })) if (line) each(JSON.parse(line));
}

async function localLookup(items: LookupItem[]): Promise<LookupResult> {
  const idx = buildRulesIndex(parseComprehensiveRules(readFileSync(join(DATA, 'comprehensive-rules.txt'), 'utf8')));
  const want = new Set(items.flatMap((i) => i.cards.map((c) => c.toLowerCase())));
  const cards = new Map<string, CardExcerpt & { keywords: string[] }>();
  const byOracle = new Map<string, CardExcerpt>();
  await rows('oracle-cards-', (c) => {
    if (!want.has(c.name.toLowerCase()) || !c.oracle_text) return;
    const card = { name: c.name, type: c.type_line, oracle: c.oracle_text, rulings: [] as string[], keywords: c.keywords ?? [] };
    cards.set(c.name.toLowerCase(), card);
    byOracle.set(c.oracle_id, card);
  });
  await rows('rulings-', (r) => byOracle.get(r.oracle_id)?.rulings.push(r.comment));
  return { edition: idx.edition, items: items.map((i) => lookupRules(idx, i, i.cards.map((c) => cards.get(c.toLowerCase())!).filter(Boolean))) };
}

/** Longest run of words copied from an excerpt. */
function copied(text: string, excerpts: string[]): number {
  const w = (s: string) => s.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
  const t = w(text);
  const hay = excerpts.map((e) => ` ${w(e).join(' ')} `);
  let best = 0;
  for (let i = 0; i < t.length; i++) while (i + best < t.length && hay.some((h) => h.includes(` ${t.slice(i, i + best + 1).join(' ')} `))) best++;
  return best;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const has = (f: string) => process.argv.includes(f);
  const key = process.env.ANTHROPIC_API_KEY;
  if (!has('--dump') && !has('--lookup') && !has('--score') && !key) throw new Error('Set ANTHROPIC_API_KEY (a personal or test key), or pass --dump / --lookup / --score.');
  for (const lang of LANGS) {
    const input = inputOf(lang);
    const n = input.debates.length;
    const file = (x: string) => join(OUT, `${lang}.${x}`);
    if (has('--dump')) {
      writeFileSync(file('plan.md'), `# SYSTEM\n\n${PLAN_SYSTEM_PROMPT}\n\n# ANSWER SCHEMA\n\n${JSON.stringify(PLAN_SCHEMA)}\n\n# USER\n\n${buildPlanMessage(input)}\n`);
      continue;
    }
    let found: LookupResult;
    let rulings: RulesRuling[] | null;
    if (has('--lookup') || has('--score')) {
      const plan = parsePlan(readFileSync(file('plan.json'), 'utf8'), n);
      if (!plan) throw new Error(`${lang}: plan not readable`);
      found = await localLookup(plan);
      if (has('--lookup')) {
        const user = buildVerdictMessage(input, found);
        writeFileSync(file('verdict.md'), `# SYSTEM\n\n${verdictSystemPrompt(lang)}\n\n# ANSWER SCHEMA\n\n${JSON.stringify(VERDICT_SCHEMA)}\n\n# USER\n\n${user}\n`);
        console.log(lang, `${user.length} characters`, found.items.map((i) => `${i.rules.length} rules, ${i.cards.length} cards`).join(' | '));
        continue;
      }
      rulings = parseRulings(readFileSync(file('verdict.json'), 'utf8'), n, found);
    } else {
      found = { edition: null, items: [] };
      rulings = await checkDebates(input, {
        lookup: async (items) => (found = await localLookup(items)),
        ask: async (r) => {
          const res = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': key!, 'anthropic-version': '2026-10-21' },
            body: JSON.stringify({
              model: REPORT_MODEL, max_tokens: r.maxTokens, system: r.system, messages: [{ role: 'user', content: r.user }],
              output_config: { effort: r.effort, format: { type: 'json_schema', schema: r.schema } },
            }),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return ((await res.json()) as { content: { type: string; text?: string }[] }).content.find((b) => b.type === 'text')?.text ?? '';
        },
      });
    }
    if (!rulings) throw new Error(`${lang}: verdicts not readable`);
    const cases = CASES.filter((c) => c.language === lang);
    const report = cases.map((c, i) => ({ id: c.id, expected: c.expect, known_answer: c.answer, ok: rulings![i].verdict === c.expect, question: c.question, outcome: c.outcome, ruling: rulings![i] }));
    writeFileSync(file('result.json'), JSON.stringify(report, null, 1));
    report.forEach((r, i) =>
      console.log(r.ok ? 'ok  ' : 'MISS', r.id, r.ruling.verdict, r.ruling.rules.join(', '), `| longest copied run ${copied(`${r.ruling.should} ${r.ruling.explanation}`, [...found.items[i].rules.map((x) => x.text), ...found.items[i].cards.flatMap((x) => [x.oracle, ...x.rulings])])} words`),
    );
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
