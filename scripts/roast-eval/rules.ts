/**
 * Offline check of the rules verdicts (docs/ROAST_ACCURACY_DEC24.md part C and §11): the app's own
 * plan → lookup → verdict → "look again" code on debates with known answers (rules-cases.json).
 *
 *   ANTHROPIC_API_KEY=… npx tsx scripts/roast-eval/rules.ts     calls the API (personal or test key only)
 *   --step     no API: answers are read from <dir>/<group>.<n>.json. The first one that is missing is
 *              written as a prompt (<group>.<n>.md); a stand-in answers it and --step runs again.
 *   --score    with --step: compare finished groups with the known answers (kept apart so a stand-in never sees them)
 *   --groups=a,b  only these groups ("vague-es")
 *   --thin     the first look-up finds nothing, to exercise "look again"
 *   --out=dir  where the files go (default out/rules)
 *
 * Rules and cards come from local files (RULES_DATA = a folder like rules/data/generated).
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

import type { NarrationRulesDebate, RulesRuling } from '../../db/schema';
import { parseComprehensiveRules } from '../../rules/cr/parse';
import { type CheckInput, checkDebates } from '../../services/labs/rulesCheck';
import { REPORT_MODEL } from '../../services/labs/statsReportPrompt';
import { buildRulesIndex, lookupRules } from '../../services/rulesCheck/lookup';
import { type CardExcerpt, type LookupItem, type LookupResult, type TableCards, cardNames, unconfirmed } from '../../services/rulesCheck/types';

interface Case { id: string; group: string; told?: string; language: 'en' | 'es'; expect: RulesRuling['verdict']; answer: string; question: string; argued: string | null; outcome: string }
type Deck = { player: string; commanders: string[]; decklist: string[] };
const FILE = JSON.parse(readFileSync(join(__dirname, 'rules-cases.json'), 'utf8')) as { matches: Record<string, { plays: string[]; decks: Deck[] }>; cases: Case[] };
const CASES = FILE.cases;
const OUT = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? join(__dirname, 'out', 'rules');
const DATA = process.env.RULES_DATA ?? join(__dirname, '../../rules/data/generated');
/** One group = the debates of one recap: "named-es", "citadel-es". */
const GROUPS = [...new Set(CASES.map((c) => `${c.group}-${c.language}`))];
const casesOf = (g: string) => CASES.filter((c) => `${c.group}-${c.language}` === g);

function inputOf(g: string): CheckInput {
  const cases = casesOf(g);
  const match = FILE.matches[cases[0].group];
  const plays = match?.plays ?? [];
  return {
    language: cases[0].language,
    plays,
    decks: match?.decks ?? [],
    seen: (match?.decks ?? []).flatMap((d) => [...d.commanders, ...d.decklist]).filter((c) => plays.some((p) => p.includes(c))),
    debates: cases.map((c): NarrationRulesDebate => ({
      question: c.question,
      outcome: c.outcome,
      ...(c.argued ? { argued: c.argued } : {}),
      ...(c.told ? { ruling: unconfirmed(null, { ask: 'card', told: c.told }) } : {}),
    })),
  };
}

async function rows(prefix: string, each: (r: any) => void) {
  const file = readdirSync(DATA).filter((f) => f.startsWith(prefix)).sort().at(-1)!;
  for await (const line of createInterface({ input: createReadStream(join(DATA, file)).pipe(createGunzip()) })) if (line) each(JSON.parse(line));
}

type Card = CardExcerpt & { keywords: string[] };
let local: Promise<{ idx: ReturnType<typeof buildRulesIndex>; cards: Map<string, Card> }> | null = null;

/** The rules, and every card with its rulings. */
async function load() {
  const idx = buildRulesIndex(parseComprehensiveRules(readFileSync(join(DATA, 'comprehensive-rules.txt'), 'utf8')));
  const cards = new Map<string, Card>();
  const byOracle = new Map<string, Card>();
  await rows('oracle-cards-', (c) => {
    const oracle: string = c.oracle_text ?? (c.card_faces ?? []).map((f: any) => `${f.name} — ${f.type_line ?? ''}\n${f.oracle_text ?? ''}`).join('\n//\n');
    if (!oracle || c.layout === 'art_series' || c.layout === 'token') return;
    const card: Card = { name: c.name, type: c.type_line, oracle, rulings: [], keywords: c.keywords ?? [], cost: c.mana_cost ?? c.card_faces?.[0]?.mana_cost, manaValue: c.cmc };
    for (const n of cardNames(c.name)) if (n === c.name.toLowerCase() || !cards.has(n)) cards.set(n, card);
    byOracle.set(c.oracle_id, card);
  });
  await rows('rulings-', (r) => byOracle.get(r.oracle_id)?.rulings.push(r.comment));
  return { idx, cards };
}

async function localLookup(items: LookupItem[], table: TableCards): Promise<LookupResult> {
  const { idx, cards } = await (local ??= load());
  const get = (names: string[]) => names.map((n) => cards.get(n.toLowerCase())).filter((c): c is Card => !!c);
  return {
    edition: idx.edition,
    items: items.map((i) => ({
      ...lookupRules(idx, i, get(i.cards), { deckCards: get(table.decks), seen: table.seen }),
      notFound: i.cards.filter((c) => !cards.has(c.toLowerCase())),
    })),
  };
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

/** --step: the next prompt was written; nothing to score yet. */
class Waiting extends Error {}

async function askApi(key: string, r: AskRequest): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' },
    body: JSON.stringify({
      model: REPORT_MODEL, max_tokens: r.maxTokens, system: r.system, messages: [{ role: 'user', content: r.user }],
      output_config: { effort: r.effort, format: { type: 'json_schema', schema: r.schema } },
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as { content: { type: string; text?: string }[] }).content.find((b) => b.type === 'text')?.text ?? '';
}

type AskRequest = { system: string; user: string; schema: object; effort: string; maxTokens: number };

async function main() {
  mkdirSync(OUT, { recursive: true });
  const step = process.argv.includes('--step');
  const key = process.env.ANTHROPIC_API_KEY;
  if (!step && !key) throw new Error('Set ANTHROPIC_API_KEY (a personal or test key), or pass --step.');
  const report: unknown[] = [];
  let right = 0;
  let settled = 0;
  let settleable = 0;
  const only = process.argv.find((a) => a.startsWith('--groups='))?.slice(9).split(',');
  const score = !step || process.argv.includes('--score');
  for (const g of GROUPS.filter((x) => !only || only.includes(x))) {
    const cases = casesOf(g);
    const excerpts: string[] = [];
    let asked = 0;
    let looks = 0;
    let rulings: RulesRuling[] | null;
    try {
      rulings = await checkDebates(inputOf(g), {
        lookup: async (items, table) => {
          const found = await localLookup(items, table);
          if (process.argv.includes('--thin') && !looks++) found.items = items.map(() => ({ rules: [], cards: [] }));
          for (const i of found.items) excerpts.push(...i.rules.map((x) => x.text), ...[...i.cards, ...(i.candidates ?? [])].flatMap((x) => [x.oracle, ...x.rulings]));
          return found;
        },
        ask: async (r) => {
          const file = join(OUT, `${g}.${++asked}`);
          if (existsSync(`${file}.json`)) return readFileSync(`${file}.json`, 'utf8');
          writeFileSync(`${file}.md`, `# SYSTEM\n\n${r.system}\n\n# ANSWER SCHEMA\n\n${JSON.stringify(r.schema)}\n\n# USER\n\n${r.user}\n`);
          if (step) throw new Waiting(`${g}.${asked}.md (${r.user.length} characters)`);
          const answer = await askApi(key!, r);
          writeFileSync(`${file}.json`, answer);
          return answer;
        },
      });
    } catch (e) {
      // checkDebates keeps going when an extra round fails, so only the first two answers stop here.
      if (!(e instanceof Waiting)) throw e;
      console.log('waiting', e.message);
      continue;
    }
    if (step && existsSync(join(OUT, `${g}.${asked}.md`)) && !existsSync(join(OUT, `${g}.${asked}.json`))) {
      console.log('waiting', `${g}.${asked}.md (another look)`);
      continue;
    }
    if (!rulings) {
      console.log('unreadable', `${g}.${asked}.json is not the JSON asked for`);
      continue;
    }
    if (!score) {
      console.log('finished', g);
      continue;
    }
    cases.forEach((c, i) => {
      const r = rulings![i];
      const ok = r.verdict === c.expect;
      right += ok ? 1 : 0;
      if (c.expect !== 'unconfirmed') {
        settleable++;
        if (r.verdict !== 'unconfirmed') settled++;
      }
      report.push({ id: c.id, expected: c.expect, known_answer: c.answer, ok, calls: asked, question: c.question, outcome: c.outcome, ruling: r });
      console.log(ok ? 'ok  ' : 'MISS', c.id, r.verdict, r.rules.join(', '), r.cards.join(', '), r.missing ? `| missing (${r.ask ?? '-'}): ${r.missing} [${(r.options ?? []).join('; ')}]` : '', `| calls ${asked}, copied ${copied(`${r.should} ${r.explanation}`, excerpts)} words`);
    });
  }
  if (!score) return;
  writeFileSync(join(OUT, 'result.json'), JSON.stringify(report, null, 1));
  console.log(`${right} of ${report.length} as expected; confirmed ${settled} of the ${settleable} the rules can settle`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
