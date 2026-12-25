/**
 * "What do the rules say?" for each rules debate of a recap (docs/ROAST_ACCURACY_DEC24.md, part C).
 * Shared by the phone (services/labs/rulesCheck.ts), the lookup route and the narration routes. Pure.
 */
import type { NarrationRulesDebate, RulesRuling } from '@/db/schema';
import { type ConceptId, isConcept } from '@/services/rulesCheck/concepts';

export const RULING_VERDICTS = ['table_right', 'table_wrong', 'unsettled', 'unconfirmed'] as const;

/** The names a card goes by, lower case: "A // B" is also "A" and "B". */
export const cardNames = (name: string): string[] => [...new Set([name, ...name.split(' // ')].map((n) => n.trim().toLowerCase()))];

/** What to look up for one debate. `rules` are only hints for the search: a wrong number finds nothing. */
export interface LookupItem {
  cards: string[];
  terms: string[];
  rules: string[];
  /** Ideas the debate turns on (services/rulesCheck/concepts.ts). */
  concepts: ConceptId[];
}

/** The cards at the table: names only. */
export interface TableCards {
  /** Every card of every deck in the match. */
  decks: string[];
  /** The ones the recap says were played: likelier when nobody named the card. */
  seen: string[];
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
  /** "{3}{B}{B}{B}" */
  cost?: string | null;
  manaValue?: number | null;
}

export interface LookupAnswer {
  rules: RuleExcerpt[];
  cards: CardExcerpt[];
  /** Definitions from the rules glossary. */
  glossary?: { term: string; text: string }[];
  /** Cards of the decks whose text fits the debate, when nobody named the card. */
  candidates?: CardExcerpt[];
  /** Names asked for that are no card we could find. */
  notFound?: string[];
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
    cards: strings(i?.cards, 8, 150),
    terms: strings(i?.terms, 8, 80),
    rules: strings(i?.rules, 12, 12).map((r) => r.replace(/\.$/, '')),
    concepts: [...new Set((Array.isArray(i?.concepts) ? i.concepts : []).filter(isConcept) as ConceptId[])].slice(0, 16),
  }));
}

export function parseTableCards(v: any): TableCards {
  return { decks: [...new Set(strings(v?.decks, 900, 150))], seen: [...new Set(strings(v?.seen, 300, 150))] };
}

export const MAX_TOLD_CHARS = 200;

/** "Could not confirm with the rules": never carries a rule number; says what is missing when it is known. */
export function unconfirmed(edition: string | null, from: unknown = {}): RulesRuling {
  const r = (from && typeof from === 'object' ? from : {}) as Record<string, unknown>;
  const missing = typeof r.missing === 'string' ? r.missing.trim().slice(0, 300) : '';
  const ask = r.ask === 'card' || r.ask === 'fact' ? r.ask : undefined;
  const options = strings(r.options, 4, 150);
  const told = typeof r.told === 'string' ? r.told.trim().slice(0, MAX_TOLD_CHARS) : '';
  return {
    verdict: 'unconfirmed',
    should: '',
    explanation: '',
    rules: [],
    cards: [],
    confidence: 0,
    edition,
    ...(missing ? { missing } : {}),
    ...(ask ? { ask } : {}),
    ...(ask === 'card' && options.length ? { options } : {}),
    ...(told ? { told } : {}),
  };
}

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
  if (r.verdict === 'unconfirmed' || !should || confidence < MIN_RULING_CONFIDENCE || rules.length + cards.length === 0) return unconfirmed(edition, r);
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
    ...(d.ruling ? { ruling: { ...d.ruling, should: f(d.ruling.should), explanation: f(d.ruling.explanation), ...(d.ruling.missing ? { missing: f(d.ruling.missing) } : {}), ...(d.ruling.told ? { told: f(d.ruling.told) } : {}) } } : {}),
  };
}

/**
 * The rulings a phone sent, by the debate they answer: same id AND same question, so one written for
 * another version of the debate is ignored. Null when none fits. `checked_at` is stamped here.
 */
export function matchRulings(debates: ({ id: string } & NarrationRulesDebate)[], sent: unknown, now: string): Map<string, RulesRuling> | null {
  const list = (Array.isArray(sent) ? sent : []).slice(0, MAX_DEBATES) as { id?: unknown; question?: unknown; ruling?: unknown }[];
  const out = new Map<string, RulesRuling>();
  for (const d of debates) {
    const ruling = sanitizeRuling(list.find((r) => r && r.id === d.id && r.question === d.question)?.ruling);
    if (ruling) out.set(d.id, { ...ruling, checked_at: now });
  }
  return out.size ? out : null;
}
