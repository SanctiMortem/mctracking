/**
 * LABS — "what do the rules say?" for the rules debates of a recap, on the phone with the user's own
 * Claude key (docs/ROAST_ACCURACY_DEC24.md, part C). Three steps, so nothing is answered from memory:
 *
 *   1. plan    Claude names the cards and rules words each debate is about (no verdict).
 *   2. look up our server returns the matching Comprehensive Rules and the cards' Oracle text and
 *              rulings (POST /api/rules/lookup).
 *   3. decide  Claude reads only those excerpts and gives the verdict with rule numbers.
 *
 * Then `checkRuling` drops every rule number that was not in the excerpts. A verdict left with neither
 * a rule nor a card's own text, or with low confidence, is stored as "could not confirm with the rules".
 *
 * The prompts, parsers and `checkDebates` are pure (the network is passed in): scripts/roast-eval/rules.ts
 * and the tests run the same code.
 */
import type { NarrationRulesDebate, RulesRuling } from '@/db/schema';
import type { ReportLanguage } from '@/services/labs/statsReportPrompt';
import {
  type LookupAnswer,
  type LookupItem,
  type LookupResult,
  MAX_DEBATES,
  parseLookupItems,
  sanitizeRuling,
  unconfirmed,
} from '@/services/rulesCheck/types';

const list = { type: 'array', items: { type: 'string' } } as const;

export const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['debate', 'cards', 'terms', 'rules'],
        properties: { debate: { type: 'integer' }, cards: list, terms: list, rules: list },
      },
    },
  },
} as const;

export const PLAN_SYSTEM_PROMPT = `You prepare a rules lookup for debates from a Magic: The Gathering Commander game. You do not answer the debates. For each debate, say what to look up in the Comprehensive Rules:
- "debate": its number.
- "cards": the English names of the cards the debate depends on, at most 5. Only cards the input names or clearly means.
- "terms": 3 to 8 short search phrases in the exact English vocabulary of the Comprehensive Rules ("state-based actions", "commander zone change", "assign lethal damage", "hexproof", "illegal target", "resolve last in first out"), whatever language the debate is in. Cover each side's claim.
- "rules": up to 8 Comprehensive Rules numbers you think are relevant, as search hints ("903.9a"). Each is looked up; wrong ones are ignored.
Return one item per debate.`;

export const VERDICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rulings'],
  properties: {
    rulings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['debate', 'explanation', 'should', 'verdict', 'rules', 'cards', 'confidence'],
        properties: {
          debate: { type: 'integer' },
          explanation: { type: 'string' },
          should: { type: 'string' },
          verdict: { type: 'string', enum: ['table_right', 'table_wrong', 'unsettled', 'unconfirmed'] },
          rules: list,
          cards: list,
          confidence: { type: 'number' },
        },
      },
    },
  },
} as const;

export function verdictSystemPrompt(language: ReportLanguage): string {
  return `You are a Magic: The Gathering judge reviewing rules debates from a finished Commander game. For each debate you get what was asked, what was argued, what the table agreed on, and excerpts from the current Comprehensive Rules and from the cards' Oracle text and rulings.

Decide only from the excerpts:
- The excerpts are the only authority. If they contradict what you remember, they win. If they do not settle the question, or the debate is missing a fact the answer depends on, the verdict is "unconfirmed". Never fill the gap from memory.
- Work the situation through step by step before deciding: the order of the stack, who controls what, what each card's Oracle text really says, when targets are checked, when state-based actions happen.
- "rules": the numbers of the excerpts that decide it, most important first, at most 4, exactly as given ("702.19b"). Never write a number that is not in this debate's excerpts, in any field.
- "cards": names of cards whose Oracle text or rulings you relied on. Give at least one rule number whenever an excerpt supports the answer, even if the card text alone would do.

Fields:
- "verdict": "table_right" when what the table agreed on is what the rules say; "table_wrong" when it is not, also when only part of it is wrong in a way that changes the game; "unsettled" when the table did not agree on anything but the rules do settle it; "unconfirmed" as above. Judge what the table agreed on, not who argued loudest.
- "should": one sentence, at most 30 words: what should have happened in this game. Empty when unconfirmed.
- "explanation": two to four plain sentences a casual player understands: why, naming who had it right or wrong when the input says who argued what. Do not repeat the rule numbers here.
- "confidence": 0 to 1, that the excerpts support the verdict.

Paraphrase the rules; never copy more than ten words in a row from an excerpt. No profanity, nothing about the people beyond what they argued. Write in ${language === 'es' ? 'Spanish (Mexico), using the words Mexican players use; keep card names and keywords such as hexproof, trample and deathtouch in English; in "should" write "debió…" when the table got it wrong and the simple past when it got it right' : 'English'}. Return one ruling per debate.`;
}

export interface CheckInput {
  debates: NarrationRulesDebate[];
  /** "What happened" lines, for context. */
  plays: string[];
  language: ReportLanguage;
}

function debateText(d: NarrationRulesDebate, i: number): string {
  return [`## Debate ${i + 1}`, `Question: ${d.question}`, d.argued ? `Argued: ${d.argued}` : null, `The table agreed: ${d.outcome}`]
    .filter(Boolean)
    .join('\n');
}

const playsText = (plays: string[]) => (plays.length ? `\n\n# What happened in the game (for context)\n${plays.map((p) => `- ${p}`).join('\n')}` : '');

export function buildPlanMessage(input: CheckInput): string {
  return `${input.debates.map(debateText).join('\n\n')}${playsText(input.plays)}`;
}

export function buildVerdictMessage(input: CheckInput, found: LookupResult): string {
  const parts = input.debates.map((d, i) => {
    const a: LookupAnswer = found.items[i] ?? { rules: [], cards: [] };
    return [
      debateText(d, i),
      '### Rule excerpts',
      a.rules.length ? a.rules.map((r) => `${r.id} ${r.text}`).join('\n') : '(nothing found)',
      '### Cards',
      a.cards.length
        ? a.cards.map((c) => `${c.name} — ${c.type}\n${c.oracle}${c.rulings.map((x) => `\nRuling: ${x}`).join('')}`).join('\n\n')
        : '(none found)',
    ].join('\n');
  });
  return `Comprehensive Rules edition: ${found.edition ?? 'unknown'}\n\n${parts.join('\n\n')}${playsText(input.plays)}`;
}

/** The planner's JSON → one lookup per debate, in order (empty when it skipped one). */
export function parsePlan(text: string, count: number): LookupItem[] | null {
  try {
    const items = (JSON.parse(text) as { items?: unknown }).items;
    if (!Array.isArray(items)) return null;
    return Array.from({ length: count }, (_, i) => parseLookupItems([items.find((x: any) => x?.debate === i + 1)])[0]);
  } catch {
    return null;
  }
}

/** Keeps only citations that were really in the excerpts; anything else cannot be confirmed. */
export function checkRuling(raw: unknown, found: LookupAnswer, edition: string | null): RulesRuling {
  if (!raw || typeof raw !== 'object') return unconfirmed(edition);
  const r = raw as Record<string, unknown>;
  const given = new Set(found.rules.map((x) => x.id));
  const cardNames = new Map(found.cards.map((c) => [c.name.toLowerCase(), c.name]));
  const pick = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()) : []);
  // A number written into the text that is not in the excerpts means the model went to its memory.
  const inText = [...`${r.should} ${r.explanation}`.matchAll(/\b\d{3}\.\d+[a-z]*/g)].map((m) => m[0]);
  if (inText.some((id) => !given.has(id))) return unconfirmed(edition);
  return (
    sanitizeRuling({
      ...r,
      rules: [...new Set(pick(r.rules).map((x) => x.replace(/\.$/, '')))].filter((id) => given.has(id)),
      cards: pick(r.cards).map((c) => cardNames.get(c.toLowerCase())).filter(Boolean),
      edition,
    }) ?? unconfirmed(edition)
  );
}

export function parseRulings(text: string, count: number, found: LookupResult): RulesRuling[] | null {
  try {
    const rulings = (JSON.parse(text) as { rulings?: unknown }).rulings;
    if (!Array.isArray(rulings)) return null;
    return Array.from({ length: count }, (_, i) =>
      checkRuling(rulings.find((x: any) => x?.debate === i + 1), found.items[i] ?? { rules: [], cards: [] }, found.edition),
    );
  } catch {
    return null;
  }
}

export interface CheckDeps {
  /** One Claude call; returns the answer's text. Throws on any failure. */
  ask: (req: { system: string; user: string; schema: object; effort: 'low' | 'medium' | 'high'; maxTokens: number }) => Promise<string>;
  lookup: (items: LookupItem[]) => Promise<LookupResult>;
}

/** One ruling per debate, in order. Null when Claude answered in a form we cannot read. */
export async function checkDebates(input: CheckInput, deps: CheckDeps): Promise<RulesRuling[] | null> {
  const all = { ...input, debates: input.debates.slice(0, MAX_DEBATES) };
  const n = all.debates.length;
  if (!n) return [];
  const plan = parsePlan(
    await deps.ask({ system: PLAN_SYSTEM_PROMPT, user: buildPlanMessage(all), schema: PLAN_SCHEMA, effort: 'low', maxTokens: 6000 }),
    n,
  );
  if (!plan) return null;
  const found = await deps.lookup(plan);
  return parseRulings(
    await deps.ask({
      system: verdictSystemPrompt(input.language),
      user: buildVerdictMessage(all, found),
      schema: VERDICT_SCHEMA,
      effort: 'high',
      maxTokens: 16000,
    }),
    n,
    found,
  );
}
