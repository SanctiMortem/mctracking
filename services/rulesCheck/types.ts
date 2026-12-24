/**
 * "What do the rules say?" for each rules debate of a recap (docs/ROAST_ACCURACY_DEC24.md, part C).
 * Shared by the phone (services/labs/rulesCheck.ts), the lookup route and the narration routes. Pure.
 */
import type { NarrationRulesDebate, RulesRuling } from '@/db/schema';

export const RULING_VERDICTS = ['table_right', 'table_wrong', 'unsettled', 'unconfirmed'] as const;

/** What to look up for one debate. `rules` are only hints for the search: a wrong number finds nothing. */
export interface LookupItem {
  cards: string[];
  terms: string[];
  rules: string[];
}

export interface RuleExcerpt {
  /** "702.19b" */
  id: string;
  text: string;
}

export interface CardExcerpt {
  name: string;
  type: string;
  oracle: string;
  rulings: string[];
}

export interface LookupAnswer {
  rules: RuleExcerpt[];
  cards: CardExcerpt[];
}

export interface LookupResult {
  /** Edition of the Comprehensive Rules the excerpts come from, "2026-11-06". */
  edition: string | null;
  items: LookupAnswer[];
}

export const RULE_ID = /^\d{3}\.\d+[a-z]*$/;
export const MAX_DEBATES = 12;
export const MIN_RULING_CONFIDENCE = 0.7;

const strings = (v: unknown, max: number, len: number) =>
  (Array.isArray(v) ? v : [])
    .filter((s): s is string => typeof s === 'string' && !!s.trim())
    .map((s) => s.trim().slice(0, len))
    .slice(0, max);

export function parseLookupItems(v: unknown): LookupItem[] {
  return (Array.isArray(v) ? v : []).slice(0, MAX_DEBATES).map((i: any) => ({
    cards: strings(i?.cards, 5, 150),
    terms: strings(i?.terms, 8, 80),
    rules: strings(i?.rules, 8, 12).map((r) => r.replace(/\.$/, '')),
  }));
}

/** "Could not confirm with the rules": never carries a rule number. */
export const unconfirmed = (edition: string | null): RulesRuling => ({
  verdict: 'unconfirmed',
  should: '',
  explanation: '',
  rules: [],
  cards: [],
  confidence: 0,
  edition,
});

/** Cleans a ruling a phone sends or a row holds. A verdict that cites no rule and no card becomes "unconfirmed". */
export function sanitizeRuling(v: unknown): RulesRuling | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  if (!RULING_VERDICTS.includes(r.verdict as RulesRuling['verdict'])) return undefined;
  const edition = typeof r.edition === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.edition) ? r.edition : null;
  const rules = strings(r.rules, 6, 12).filter((id) => RULE_ID.test(id));
  const cards = strings(r.cards, 4, 150);
  const should = typeof r.should === 'string' ? r.should.trim().slice(0, 400) : '';
  const confidence = typeof r.confidence === 'number' ? Math.max(0, Math.min(1, r.confidence)) : 0;
  if (r.verdict === 'unconfirmed' || !should || confidence < MIN_RULING_CONFIDENCE || rules.length + cards.length === 0) return unconfirmed(edition);
  return {
    verdict: r.verdict as RulesRuling['verdict'],
    should,
    explanation: typeof r.explanation === 'string' ? r.explanation.trim().slice(0, 1200) : '',
    rules,
    cards,
    confidence,
    edition,
  };
}

/** The same debate with every text run through `f` (name scrubbing, quote removal). Keeps the ruling. */
export function mapDebateText(d: NarrationRulesDebate, f: (s: string) => string): NarrationRulesDebate {
  return {
    ...d,
    question: f(d.question),
    outcome: f(d.outcome),
    ...(d.argued ? { argued: f(d.argued) } : {}),
    ...(d.ruling ? { ruling: { ...d.ruling, should: f(d.ruling.should), explanation: f(d.ruling.explanation) } } : {}),
  };
}

/** Puts the rulings a phone sent on the debates they answer: same position AND same question. Null when none fits. */
export function applyRulings(debates: NarrationRulesDebate[], sent: unknown): NarrationRulesDebate[] | null {
  const list = (Array.isArray(sent) ? sent : []).slice(0, MAX_DEBATES) as { id?: unknown; question?: unknown; ruling?: unknown }[];
  let saved = 0;
  const out = debates.map((d, i) => {
    const ruling = sanitizeRuling(list.find((r) => r && r.id === String(i) && r.question === d.question)?.ruling);
    if (!ruling) return d;
    saved++;
    return { ...d, ruling };
  });
  return saved ? out : null;
}
