/**
 * Where the lookup gets its text, on the server only.
 *
 * Comprehensive Rules: Wizards' published TXT (about 1 MB), downloaded the first time a debate is
 * checked and kept in memory while the function instance lives. It is deliberately NOT in the repo or
 * the bundle: the text is Wizards' (rules/scripts/fetch-comprehensive-rules.ts, docs/ENGINE_HANDOFF.md)
 * and this way the app always checks against the current edition. If it cannot be downloaded the check
 * fails and says so; nothing is answered from memory.
 *
 * Cards: Oracle text and rulings from Scryfall. Only card names leave the server. The rest of the decks
 * at the table come from our own card cache (deckCards.ts).
 */
import { parseComprehensiveRules } from '@/rules/cr/parse';
import { cachedCards } from '@/services/rulesCheck/deckCards';
import { type RulesIndex, buildRulesIndex, lookupRules } from '@/services/rulesCheck/lookup';
import { type CardExcerpt, type LookupItem, type LookupResult, type TableCards, cardNames } from '@/services/rulesCheck/types';

const RULES_PAGE = 'https://magic.wizards.com/en/rules';
/** Used when the rules page cannot be read or its layout changes. */
const KNOWN_EDITION = 'https://media.wizards.com/2026/downloads/MagicCompRules%2020261106.txt';
const HEADERS = { 'User-Agent': 'MTGSliverTracker/1.0 (+mailto:support@aboutagency.com)' };
const TIMEOUT_MS = 10_000;
/** Look for a newer edition once a day on a long-lived instance. */
const MAX_AGE_MS = 24 * 3600_000;
const MAX_CARDS = 20;
/** Cards fetched at the same time; each is two calls, Scryfall allows about ten a second. */
const PARALLEL = 3;
const MAX_RULINGS = 12;

type Card = CardExcerpt & { keywords: string[] };

const get = (url: string, accept: string) =>
  fetch(url, { headers: { ...HEADERS, Accept: accept }, signal: AbortSignal.timeout(TIMEOUT_MS) });

/** Newest rules TXT linked from the rules page (file names end in YYYYMMDD). Exported for tests. */
export function newestRulesUrl(html: string): string | null {
  const links = [...html.matchAll(/https:\/\/media\.wizards\.com\/[^"'<>]+?(\d{8})\.txt/g)].sort((a, b) => a[1].localeCompare(b[1]));
  return links.length ? links[links.length - 1][0].replace(/ /g, '%20') : null;
}

let cached: { at: number; index: Promise<RulesIndex> } | null = null;

async function download(): Promise<RulesIndex> {
  let url: string | null = null;
  try {
    const page = await get(RULES_PAGE, 'text/html');
    if (page.ok) url = newestRulesUrl(await page.text());
  } catch {
    // Fall back to the edition we know.
  }
  const res = await get(url ?? KNOWN_EDITION, 'text/plain');
  if (!res.ok) throw new Error(`rules download: ${res.status}`);
  return buildRulesIndex(parseComprehensiveRules(await res.text()));
}

export function loadRules(now = Date.now()): Promise<RulesIndex> {
  if (cached && now - cached.at < MAX_AGE_MS) return cached.index;
  const entry = { at: now, index: download() };
  cached = entry;
  // A failed download is not remembered: the next check tries again.
  entry.index.catch(() => {
    if (cached === entry) cached = null;
  });
  return entry.index;
}

const cardCache = new Map<string, Card | null>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function loadCard(name: string): Promise<Card | null> {
  const key = name.toLowerCase();
  if (cardCache.has(key)) return cardCache.get(key)!;
  try {
    const res = await get(`https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(name)}`, 'application/json');
    if (res.status === 404) {
      cardCache.set(key, null);
      return null;
    }
    if (!res.ok) return null;
    const c = (await res.json()) as {
      id: string; name: string; type_line?: string; oracle_text?: string; keywords?: string[]; mana_cost?: string; cmc?: number;
      card_faces?: { name: string; type_line?: string; oracle_text?: string; mana_cost?: string }[];
    };
    await sleep(100);
    const rulingsRes = await get(`https://api.scryfall.com/cards/${encodeURIComponent(c.id)}/rulings`, 'application/json');
    const rulings = rulingsRes.ok ? ((await rulingsRes.json()) as { data?: { comment: string }[] }).data ?? [] : [];
    const card: Card = {
      name: c.name,
      type: c.type_line ?? '',
      oracle: c.oracle_text ?? (c.card_faces ?? []).map((f) => `${f.name} — ${f.type_line ?? ''}\n${f.oracle_text ?? ''}`).join('\n//\n'),
      rulings: rulings.slice(0, MAX_RULINGS).map((r) => r.comment.slice(0, 600)),
      keywords: c.keywords ?? [],
      cost: c.mana_cost ?? (c.card_faces?.map((f) => f.mana_cost).filter(Boolean).join(' // ') || null),
      manaValue: c.cmc ?? null,
    };
    if (cardCache.size > 300) cardCache.clear();
    cardCache.set(key, card);
    return card;
  } catch {
    // The rules alone may still settle it.
    return null;
  }
}

/** Throws when the rules cannot be loaded: the caller answers 503 and nothing is stored. */
export async function lookupDebates(items: LookupItem[], table: TableCards = { decks: [], seen: [] }): Promise<LookupResult> {
  const [index, deckCards] = await Promise.all([loadRules(), cachedCards(table.decks)]);
  const names = [...new Set(items.flatMap((i) => i.cards.map((c) => c.toLowerCase())))].slice(0, MAX_CARDS);
  const cards = new Map<string, Card | null>();
  for (let i = 0; i < names.length; i += PARALLEL) {
    const batch = names.slice(i, i + PARALLEL);
    const known = batch.every((n) => cardCache.has(n));
    const got = await Promise.all(batch.map(loadCard));
    batch.forEach((n, j) => cards.set(n, got[j]));
    if (!known) await sleep(250);
  }
  // Scryfall down or busy: the text we already have for the decks, without rulings.
  const cached = new Map(deckCards.flatMap((c) => cardNames(c.name).map((n) => [n, c] as const)));
  const find = (name: string) => cards.get(name.toLowerCase()) ?? cached.get(name.toLowerCase());
  return {
    edition: index.edition,
    items: items.map((i) => ({
      ...lookupRules(index, i, i.cards.map(find).filter((c): c is Card | CardExcerpt => !!c), { deckCards, seen: table.seen }),
      notFound: i.cards.filter((c) => !find(c)),
    })),
  };
}
