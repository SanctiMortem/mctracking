/**
 * Keyword catalogue (docs/RULES_ENGINE_PLAN.md §5.3).
 *
 * Joins Scryfall's keyword lists (api.scryfall.com/catalog/keyword-abilities,
 * keyword-actions, ability-words) with the Comprehensive Rules, where each
 * keyword ability has its own rule in 702 and each keyword action in 701
 * ("702.19. Trample"). Ability words (landfall, morbid…) have no rules
 * meaning (rule 207.2c), so they get no rule number.
 *
 * The catalogue is the first checklist for any engine work: which keywords
 * exist, where their rules are, and (with the oracle bulk file) how many
 * Commander-legal cards use each one.
 */
import type { ComprehensiveRules } from '../cr/parse';

export type KeywordKind = 'ability' | 'action' | 'ability_word';

export interface KeywordEntry {
  name: string;
  kind: KeywordKind;
  /** "702.19" for Trample; null for ability words and for names with no rule of their own. */
  rule: string | null;
  /** Commander-legal cards whose Scryfall `keywords` list has it; null when not counted. */
  commanderCards: number | null;
}

export interface ScryfallCatalogs {
  abilities: string[];
  actions: string[];
  abilityWords: string[];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[!.]+$/, '')
    .trim();

/**
 * Keyword name → rule number, from the titles of 701.x and 702.x
 * (701.1 and 702.1 are introductions, not keywords). Some rules cover a
 * family under one title ("702.14. Landwalk"); Scryfall lists the members
 * ("Forestwalk"), so those are matched by suffix.
 */
export function keywordRuleIndex(cr: ComprehensiveRules): Map<string, string> {
  const index = new Map<string, string>();
  for (const r of cr.rules) {
    if (r.parent !== null || (r.section !== '701' && r.section !== '702')) continue;
    if (r.id === '701.1' || r.id === '702.1') continue;
    // Titles are short ("Trample", "Partner"); a long text means it isn't a title.
    if (r.text.length > 60 || r.text.includes('\n')) continue;
    index.set(norm(r.text), r.id);
  }
  return index;
}

/**
 * Names Scryfall lists that live inside another rule. Checked by hand against
 * the 2026-11-06 rules. Digital-only (Alchemy) keywords such as Seek, Conjure,
 * Specialize and Intensity have no rule at all and stay null.
 */
const ALIASES: Record<string, string> = {
  daybound: 'daybound and nightbound',
  nightbound: 'daybound and nightbound',
  tap: 'tap and untap',
  untap: 'tap and untap',
  'choose a background': 'partner',
  'friends forever': 'partner',
  'double agenda': 'hidden agenda',
};

function ruleFor(name: string, kind: KeywordKind, index: Map<string, string>): string | null {
  if (kind === 'ability_word') return null;
  let n = norm(name);
  n = ALIASES[n] ?? (kind === 'ability' && /walk$/.test(n) ? 'landwalk' : n);
  const exact = index.get(n);
  if (exact) return exact;
  const wanted = kind === 'action' ? '701.' : '702.';
  // Family rules: "Forestwalk"/"Legendary landwalk" → Landwalk, "Partner with" → Partner,
  // "Typecycling" variants → Cycling.
  for (const [title, id] of index) {
    if (!id.startsWith(wanted)) continue;
    if (n.endsWith(title) || n.startsWith(`${title} `)) return id;
  }
  return null;
}

export function buildKeywordCatalogue(
  catalogs: ScryfallCatalogs,
  cr: ComprehensiveRules | null,
  counts: Map<string, number> | null = null,
): KeywordEntry[] {
  const index = cr ? keywordRuleIndex(cr) : new Map<string, string>();
  const entries: KeywordEntry[] = [];
  const add = (names: string[], kind: KeywordKind) => {
    for (const name of names) {
      entries.push({
        name,
        kind,
        rule: ruleFor(name, kind, index),
        commanderCards: counts ? counts.get(norm(name)) ?? 0 : null,
      });
    }
  };
  add(catalogs.abilities, 'ability');
  add(catalogs.actions, 'action');
  add(catalogs.abilityWords, 'ability_word');
  const order: Record<KeywordKind, number> = { ability: 0, action: 1, ability_word: 2 };
  return entries.sort(
    (a, b) =>
      order[a.kind] - order[b.kind] ||
      (b.commanderCards ?? 0) - (a.commanderCards ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

/** Count Commander-legal cards per keyword, from Scryfall card objects. */
export function countKeywords(
  cards: Iterable<{ keywords?: string[]; legalities?: Record<string, string> }>,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of cards) {
    if (c.legalities?.commander !== 'legal') continue;
    for (const k of new Set((c.keywords ?? []).map(norm))) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}
