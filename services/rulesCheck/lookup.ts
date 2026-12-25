/**
 * Finds the Comprehensive Rules and the cards that matter for a debate. Pure: the parsed rules and the
 * cards come in, excerpts go out (services/rulesCheck/source.ts fetches them; the evaluation reads
 * local files).
 *
 * In order of trust, until the size budget is used:
 *   1. the rules that define each idea the debate turns on (concepts.ts);
 *   2. rule numbers the planner suggested, when they exist, with their sub-rules;
 *   3. the glossary entry of each term and the rules it points at;
 *   4. a word search (BM25) over every rule, per term and for all terms together;
 *   5. the keyword abilities printed on the cards.
 */
import type { ComprehensiveRules, CrRule } from '@/rules/cr/parse';
import { CONCEPTS, type Concept, type ConceptId } from '@/services/rulesCheck/concepts';
import { type CardExcerpt, type LookupAnswer, type LookupItem, type RuleExcerpt, cardNames } from '@/services/rulesCheck/types';

/** About 5,500 tokens of rules per debate, over half of it kept for the ideas it turns on. */
const MAX_CHARS = 22_000;
const CONCEPT_CHARS = 12_000;
const MAX_CANDIDATES = 10;
const STOP = new Set('a an and are as at be by can could do does for from has have if in into is it its of on or other that the their them then there these this those to under was were when which while will with would you your'.split(' '));

/** Lower-case words with a light plural / verb ending cut ("creatures" → "creature", "assigned" → "assign"). */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => w.replace(/'s$/, '').replace(/ies$/, 'y').replace(/(?<=[a-z]{3})(?:ing|ed)$/, '').replace(/(?<=[a-z]{2}[^s])s$/, '').replace(/(?<=[a-z]{3})e$/, ''));
}

export interface RulesIndex {
  edition: string | null;
  byId: Map<string, CrRule>;
  children: Map<string, CrRule[]>;
  glossary: Map<string, { term: string; text: string; refs: string[] }>;
  docs: { rule: CrRule; tf: Map<string, number>; len: number }[];
  df: Map<string, number>;
  avgLen: number;
}

export function buildRulesIndex(cr: ComprehensiveRules): RulesIndex {
  const children = new Map<string, CrRule[]>();
  const title = new Map(cr.sections.map((s) => [s.id, s.title]));
  const byId = new Map(cr.rules.map((r) => [r.id, r]));
  const df = new Map<string, number>();
  const docs = cr.rules.map((rule) => {
    if (rule.parent) children.set(rule.parent, [...(children.get(rule.parent) ?? []), rule]);
    // The section title and the parent's first words place a bare sub-rule ("702.19b" is about trample).
    const parent = rule.parent ? (byId.get(rule.parent)?.text ?? '').slice(0, 80) : '';
    const all = words(`${title.get(rule.section) ?? ''} ${parent} ${rule.text} ${rule.examples.join(' ')}`);
    const tf = new Map<string, number>();
    for (const w of all) tf.set(w, (tf.get(w) ?? 0) + 1);
    for (const w of tf.keys()) df.set(w, (df.get(w) ?? 0) + 1);
    return { rule, tf, len: all.length };
  });
  return {
    edition: cr.effectiveDate,
    byId,
    children,
    glossary: new Map(cr.glossary.map((g) => [g.term.toLowerCase(), g])),
    docs,
    df,
    avgLen: docs.reduce((n, d) => n + d.len, 0) / Math.max(1, docs.length),
  };
}

export function searchRules(idx: RulesIndex, query: string, limit: number): CrRule[] {
  const q = [...new Set(words(query))].filter((w) => idx.df.has(w));
  if (!q.length) return [];
  const scored: { rule: CrRule; s: number }[] = [];
  for (const d of idx.docs) {
    let s = 0;
    for (const w of q) {
      const tf = d.tf.get(w);
      if (!tf) continue;
      const df = idx.df.get(w)!;
      s += Math.log(1 + (idx.docs.length - df + 0.5) / (df + 0.5)) * ((tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * d.len) / idx.avgLen)));
    }
    if (s > 0) scored.push({ rule: d.rule, s });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.rule);
}

const ruleText = (r: CrRule) => (r.examples.length ? `${r.text}\nExample: ${r.examples[0]}` : r.text);

/** A rule number or a section → that rule with its sub-rules; a sub-rule brings its parent. */
function family(idx: RulesIndex, id: string): CrRule[] {
  const r = idx.byId.get(id);
  if (!r) return [];
  if (r.parent) return [r, ...(idx.byId.get(r.parent) ? [idx.byId.get(r.parent)!] : []), ...(idx.children.get(r.parent) ?? [])];
  return [r, ...(idx.children.get(id) ?? [])];
}

/** The rules that define an idea, in the map's order. */
export function conceptRules(idx: RulesIndex, id: ConceptId): CrRule[] {
  const c: Concept = CONCEPTS[id];
  const out = new Map<string, CrRule>();
  for (const ref of c.rules) {
    const n = ref.replace('*', '');
    for (const r of ref.endsWith('*') ? family(idx, n) : [idx.byId.get(n)]) if (r) out.set(r.id, r);
  }
  for (const g of c.glossary ?? []) for (const ref of idx.glossary.get(g)?.refs ?? []) for (const r of family(idx, ref)) out.set(r.id, r);
  return [...out.values()];
}

/**
 * Cards of the decks whose text does what the debate is about ("cost less", "pay life equal to…"),
 * for when nobody named them. The ones played in this game first, lands last.
 */
export function candidateCards(item: LookupItem, deckCards: CardExcerpt[], seen: string[]): CardExcerpt[] {
  const named = new Set(item.cards.map((c) => c.toLowerCase()));
  const played = new Set(seen.map((c) => c.toLowerCase()));
  const is = (set: Set<string>, c: CardExcerpt) => cardNames(c.name).some((n) => set.has(n));
  const rank = (c: CardExcerpt) => (is(played, c) ? 0 : /\bLand\b/.test(c.type) ? 2 : 1);
  const pools = item.concepts
    .map((id) => (CONCEPTS[id] as Concept).cards)
    .filter((re): re is RegExp => !!re)
    .map((re) => deckCards.filter((c) => !is(named, c) && re.test(c.oracle.toLowerCase())).sort((a, b) => rank(a) - rank(b)));
  // One from each idea in turn, so many cards of one kind do not push out the only one of another.
  const out = new Map<string, CardExcerpt>();
  for (let i = 0; out.size < MAX_CANDIDATES && pools.some((p) => i < p.length); i++) {
    for (const p of pools) if (p[i] && out.size < MAX_CANDIDATES) out.set(p[i].name, { ...p[i], rulings: [] });
  }
  return [...out.values()];
}

export function lookupRules(
  idx: RulesIndex,
  item: LookupItem,
  cards: (CardExcerpt & { keywords?: string[] })[],
  table: { deckCards: CardExcerpt[]; seen: string[] } = { deckCards: [], seen: [] },
): LookupAnswer {
  const out = new Map<string, RuleExcerpt>();
  let used = 0;
  const add = (rules: CrRule[], share: number, cap = MAX_CHARS) => {
    let left = Math.min(share, cap - used);
    for (const r of rules) {
      if (out.has(r.id)) continue;
      const text = ruleText(r);
      if (text.length > left) continue;
      out.set(r.id, { id: r.id, text });
      left -= text.length;
      used += text.length;
    }
  };
  const glossary = new Map<string, string>();
  const glossaryRules = (term: string) => {
    const g = idx.glossary.get(term.toLowerCase().trim());
    if (!g) return [];
    if (glossary.size < 8) glossary.set(g.term, g.text.slice(0, 500));
    return g.refs.flatMap((id) => family(idx, id));
  };

  for (const id of item.concepts) add(conceptRules(idx, id), 3500, CONCEPT_CHARS);
  for (const id of item.rules) add(family(idx, id), 3000);
  for (const t of item.terms) add(glossaryRules(t), 2500);
  add(searchRules(idx, item.terms.join(' '), 8), 5000);
  for (const t of item.terms) add(searchRules(idx, t, 3), 1500);
  for (const k of new Set(cards.flatMap((c) => c.keywords ?? []))) add(glossaryRules(k), 1500);
  return {
    rules: [...out.values()],
    cards: cards.map(({ name, type, oracle, rulings, cost, manaValue }) => ({ name, type, oracle, rulings, cost, manaValue })),
    glossary: [...glossary].map(([term, text]) => ({ term, text })),
    candidates: candidateCards({ ...item, cards: [...item.cards, ...cards.map((c) => c.name)] }, table.deckCards, table.seen),
  };
}
