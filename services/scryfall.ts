/**
 * Scryfall API client.
 *
 * Two operations:
 *   - autocomplete(q) → string[]  // name suggestions for the input
 *   - findCommander(name) → ScryfallCommander | null  // legal commander lookup
 *
 * Scryfall requires a descriptive User-Agent and requests courteous pacing
 * (~50–100ms between calls). We respect that via small in-memory caches + a
 * soft rate limiter for back-to-back calls.
 *
 * Endpoint docs:
 *   https://scryfall.com/docs/api/cards/autocomplete
 *   https://scryfall.com/docs/api/cards/search
 */

import { rankTokenArt, type TokenArtQuery, type TokenArtResult } from './tokenArt';

const SCRYFALL_BASE = 'https://api.scryfall.com';
const USER_AGENT = 'MTGSliverTracker/1.0 (+mailto:support@aboutagency.com)';
const ACCEPT = 'application/json';

// Small LRU caches keyed by lowercased input
const MAX_CACHE = 128;
const autocompleteCache = new Map<string, string[]>();
const commanderCache = new Map<string, ScryfallCommander | null>();

export interface ScryfallCommander {
  /** Scryfall card UUID — stable, use as our scryfall_id */
  id: string;
  /** Canonical card name */
  name: string;
  /** Array of 'W' | 'U' | 'B' | 'R' | 'G'; [] = colorless */
  colorIdentity: string[];
  /** image_uris.art_crop (falls back to card_faces[0].image_uris.art_crop for DFCs) */
  artCrop: string | null;
  /** True when the card is a legendary creature that has Partner ability */
  hasPartner: boolean;
}

function lruSet<K, V>(cache: Map<K, V>, key: K, value: V) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  if (cache.size > MAX_CACHE) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
}

async function scryfallFetch(path: string, init?: RequestInit, retried = false): Promise<Response> {
  const res = await fetch(`${SCRYFALL_BASE}${path}`, {
    ...init,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: ACCEPT,
      ...(init?.headers ?? {}),
    },
  });
  // Too many requests: Scryfall asks clients to slow down. Wait a second and try once more.
  if (res.status === 429 && !retried) {
    const after = Number(res.headers.get('Retry-After'));
    await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 5) * 1000 : 1500);
    return scryfallFetch(path, init, true);
  }
  return res;
}

/**
 * Autocomplete a partial card name, scoped to legal commanders only.
 *
 * Uses /cards/search with the `is:commander` filter — Scryfall's authoritative
 * answer for "can this card be a commander?" This covers legendary creatures,
 * Backgrounds, planeswalkers with "can be your commander" text, and newer cases
 * like Spacecraft (e.g. Inspirit, Flagship Vessel) that the previous type_line
 * heuristic rejected.
 *
 * We also warm the commanderCache with full card data, so the subsequent
 * findCommander() call after the user picks a suggestion is a cache hit.
 */
export async function autocomplete(q: string): Promise<string[]> {
  const key = q.trim().toLowerCase();
  if (key.length < 2) return [];
  const cached = autocompleteCache.get(key);
  if (cached) return cached;

  try {
    const query = `is:commander name:"${key.replace(/"/g, '\\"')}"`;
    const res = await scryfallFetch(
      `/cards/search?q=${encodeURIComponent(query)}&unique=cards&order=name`,
    );
    if (!res.ok) {
      lruSet(autocompleteCache, key, []);
      return [];
    }
    const data = (await res.json()) as { data?: ScryfallCard[] };
    const cards = Array.isArray(data.data) ? data.data : [];

    // Warm the commander cache so the next findCommander() is instant.
    for (const card of cards) {
      const nameKey = card.name.toLowerCase();
      if (!commanderCache.has(nameKey)) {
        lruSet(commanderCache, nameKey, cardToCommander(card));
      }
    }

    const names = cards.slice(0, 15).map((c) => c.name);
    lruSet(autocompleteCache, key, names);
    return names;
  } catch {
    return [];
  }
}

/**
 * Find the full commander record by exact name, validated by Scryfall's
 * `is:commander` filter (single source of truth).
 *
 * The previous version used a type_line heuristic that rejected non-creature
 * commanders introduced after the rule was added (e.g. legendary Spacecraft).
 */
export async function findCommander(name: string): Promise<ScryfallCommander | null> {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  if (commanderCache.has(key)) return commanderCache.get(key) ?? null;

  try {
    const query = `is:commander !"${name.replace(/"/g, '\\"')}"`;
    const res = await scryfallFetch(
      `/cards/search?q=${encodeURIComponent(query)}&unique=cards`,
    );
    if (!res.ok) {
      lruSet(commanderCache, key, null);
      return null;
    }
    const data = (await res.json()) as { data?: ScryfallCard[] };
    const card = data.data?.[0];
    if (!card) {
      lruSet(commanderCache, key, null);
      return null;
    }

    const result = cardToCommander(card);
    lruSet(commanderCache, key, result);
    return result;
  } catch {
    return null;
  }
}

function cardToCommander(card: ScryfallCard): ScryfallCommander {
  const oracle = card.oracle_text ?? '';
  const hasPartner =
    /\bpartner\b/i.test(oracle) ||
    /\bpartner with\b/i.test(oracle) ||
    /\bfriends forever\b/i.test(oracle) ||
    /\bdoctor's companion\b/i.test(oracle) ||
    /\bchoose a background\b/i.test(oracle);

  return {
    id: card.id,
    name: card.name,
    colorIdentity: Array.isArray(card.color_identity) ? card.color_identity : [],
    artCrop: extractArtCrop(card),
    hasPartner,
  };
}

function extractArtCrop(card: ScryfallCard): string | null {
  if (card.image_uris?.art_crop) return card.image_uris.art_crop;
  const face = card.card_faces?.[0];
  if (face?.image_uris?.art_crop) return face.image_uris.art_crop;
  return null;
}

// ─────────────────────────────────────────────
// Decklist resolution (DECK-003)
// ─────────────────────────────────────────────

/** Card data we cache in the `cards` table. */
export interface ScryfallCardData {
  scryfallId: string;
  oracleId: string | null;
  /** Full canonical name ("Front // Back" for multi-faced cards). */
  name: string;
  /** Lowercased front-face name. */
  nameKey: string;
  oracleText: string | null;
  typeLine: string | null;
  /** Mana value (Scryfall `cmc`). */
  cmc: number | null;
  colors: string[];
  colorIdentity: string[];
  imageUrl: string | null;
}

/** Scryfall's hard cap on identifiers per /cards/collection request. */
const COLLECTION_BATCH = 75;
/** Courtesy gap between consecutive Scryfall requests. */
const REQUEST_GAP_MS = 100;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function toCardData(card: ScryfallCard): ScryfallCardData {
  const faces = card.card_faces ?? [];
  const front = faces[0];
  const oracleText =
    card.oracle_text ??
    (faces.length > 0
      ? faces.map((f) => f.oracle_text ?? '').filter(Boolean).join('\n//\n')
      : null);
  return {
    scryfallId: card.id,
    oracleId: card.oracle_id ?? null,
    name: card.name,
    nameKey: (front?.name ?? card.name).toLowerCase(),
    oracleText: oracleText || null,
    typeLine: card.type_line ?? front?.type_line ?? null,
    cmc: typeof card.cmc === 'number' ? card.cmc : null,
    colors: card.colors ?? front?.colors ?? [],
    colorIdentity: Array.isArray(card.color_identity) ? card.color_identity : [],
    imageUrl: card.image_uris?.normal ?? front?.image_uris?.normal ?? null,
  };
}

/**
 * Resolve exact card names in batches of 75 via POST /cards/collection.
 * Returns every card Scryfall found; the caller matches them back to its
 * inputs by name (the response order is not tied to the request order once
 * some names are missing). Throws if Scryfall is unreachable or errors, so an
 * outage is not mistaken for "none of these cards exist".
 */
export async function fetchCardsByNames(names: string[]): Promise<ScryfallCardData[]> {
  const out: ScryfallCardData[] = [];
  for (let i = 0; i < names.length; i += COLLECTION_BATCH) {
    if (i > 0) await sleep(REQUEST_GAP_MS);
    const batch = names.slice(i, i + COLLECTION_BATCH);
    const res = await scryfallFetch('/cards/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) }),
    });
    if (!res.ok) throw new Error(`Scryfall /cards/collection failed: HTTP ${res.status}`);
    const data = (await res.json()) as { data?: ScryfallCard[] };
    for (const card of data.data ?? []) out.push(toCardData(card));
  }
  return out;
}

/**
 * Typo-tolerant single lookup via /cards/named?fuzzy=. Returns null when
 * Scryfall has no confident match (404) or the name is ambiguous.
 */
export async function fetchCardFuzzy(name: string): Promise<ScryfallCardData | null> {
  await sleep(REQUEST_GAP_MS);
  try {
    const res = await scryfallFetch(`/cards/named?fuzzy=${encodeURIComponent(name)}`);
    if (!res.ok) return null;
    return toCardData((await res.json()) as ScryfallCard);
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────
// Scryfall card response shape (subset we use)
// ─────────────────────────────────────────────
interface ScryfallImageUris {
  art_crop?: string;
  normal?: string;
  small?: string;
}
interface ScryfallCardFace {
  name?: string;
  type_line?: string;
  oracle_text?: string;
  colors?: string[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  mana_cost?: string;
  image_uris?: ScryfallImageUris;
}
interface ScryfallCard {
  id: string;
  oracle_id?: string;
  name: string;
  colors?: string[];
  type_line?: string;
  cmc?: number;
  oracle_text?: string;
  color_identity?: string[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  mana_cost?: string;
  image_uris?: ScryfallImageUris;
  card_faces?: ScryfallCardFace[];
  /** Cards and tokens this one is linked to (a card's tokens: component "token"). */
  all_parts?: { id: string; component: string; name: string }[];
  set?: string;
  set_name?: string;
  released_at?: string;
  border_color?: string;
  frame?: string;
  frame_effects?: string[];
  full_art?: boolean;
  digital?: boolean;
  lang?: string;
}

// ─────────────────────────────────────────────
// Virtual table (docs/VIRTUAL_TABLE_PLAN.md, Phase 1)
// ─────────────────────────────────────────────

/** One face of a card that has its own image (transform, modal double-faced…). */
export interface ScryfallFaceData {
  name: string;
  typeLine: string | null;
  oracleText: string | null;
  imageNormal: string | null;
  imageSmall: string | null;
  /** For the rules engine: a back face's own power, toughness, loyalty and mana cost (712.8). */
  power?: string | null;
  toughness?: string | null;
  loyalty?: string | null;
  /** The face's own mana cost, when it has one (the rules engine's pay sheet for a back face). */
  manaCost?: string | null;
  /** The face's own colours (its mana cost or colour indicator): a back face is not the front's colour (712.6). */
  colors?: string[];
}

/**
 * Faces of the given cards, by Scryfall id, for cards whose faces each have
 * an image (they can be turned over). Split cards and adventures share one
 * image and are left out. Throws if Scryfall is unreachable.
 */
export async function fetchCardFacesByIds(
  scryfallIds: string[],
): Promise<Map<string, ScryfallFaceData[]>> {
  const out = new Map<string, ScryfallFaceData[]>();
  for (let i = 0; i < scryfallIds.length; i += COLLECTION_BATCH) {
    if (i > 0) await sleep(REQUEST_GAP_MS);
    const batch = scryfallIds.slice(i, i + COLLECTION_BATCH);
    const res = await scryfallFetch('/cards/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: batch.map((id) => ({ id })) }),
    });
    if (!res.ok) throw new Error(`Scryfall /cards/collection failed: HTTP ${res.status}`);
    const data = (await res.json()) as { data?: ScryfallCard[] };
    for (const card of data.data ?? []) {
      const faces = card.card_faces ?? [];
      if (faces.length < 2 || !faces.every((f) => f.image_uris?.normal)) continue;
      out.set(
        card.id,
        faces.map((f) => ({
          name: f.name ?? card.name,
          typeLine: f.type_line ?? null,
          oracleText: f.oracle_text ?? null,
          imageNormal: f.image_uris?.normal ?? null,
          imageSmall: f.image_uris?.small ?? null,
          power: f.power ?? null,
          toughness: f.toughness ?? null,
          loyalty: f.loyalty ?? null,
          ...(f.mana_cost ? { manaCost: f.mana_cost } : {}),
          ...(f.colors ? { colors: f.colors } : {}),
        })),
      );
    }
  }
  return out;
}

/** What the rules engine needs printed on a card: its mana cost and, for a creature or planeswalker, power / toughness / loyalty. */
export interface ScryfallRulesFields {
  /** '' for a card with no mana cost (a land): never null, so a filled row can be told from one never fetched. */
  manaCost: string;
  power: string | null;
  toughness: string | null;
  loyalty: string | null;
}

/**
 * Printed mana cost, power, toughness and loyalty of the given cards, by Scryfall id (the front
 * face's for a card with two). Throws if Scryfall is unreachable.
 */
export async function fetchRulesFieldsByIds(scryfallIds: string[]): Promise<Map<string, ScryfallRulesFields>> {
  const out = new Map<string, ScryfallRulesFields>();
  for (let i = 0; i < scryfallIds.length; i += COLLECTION_BATCH) {
    if (i > 0) await sleep(REQUEST_GAP_MS);
    const batch = scryfallIds.slice(i, i + COLLECTION_BATCH);
    const res = await scryfallFetch('/cards/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: batch.map((id) => ({ id })) }),
    });
    if (!res.ok) throw new Error(`Scryfall /cards/collection failed: HTTP ${res.status}`);
    const data = (await res.json()) as { data?: ScryfallCard[] };
    for (const card of data.data ?? []) {
      const front = card.card_faces?.[0];
      out.set(card.id, {
        manaCost: card.mana_cost ?? front?.mana_cost ?? '',
        power: card.power ?? front?.power ?? null,
        toughness: card.toughness ?? front?.toughness ?? null,
        loyalty: card.loyalty ?? front?.loyalty ?? null,
      });
    }
  }
  return out;
}

/** A token found on Scryfall, ready to put on the table. */
export interface ScryfallTokenData {
  scryfallId: string;
  name: string;
  typeLine: string | null;
  oracleText: string | null;
  power: string | null;
  toughness: string | null;
  colors: string[];
  imageNormal: string | null;
  imageSmall: string | null;
}

const MAX_TOKEN_RESULTS = 30;

function toTokenData(card: ScryfallCard): ScryfallTokenData {
  const front = card.card_faces?.[0];
  return {
    scryfallId: card.id,
    name: card.name,
    typeLine: card.type_line ?? front?.type_line ?? null,
    oracleText: card.oracle_text ?? front?.oracle_text ?? null,
    power: card.power ?? front?.power ?? null,
    toughness: card.toughness ?? front?.toughness ?? null,
    colors: card.colors ?? front?.colors ?? [],
    imageNormal: card.image_uris?.normal ?? front?.image_uris?.normal ?? null,
    imageSmall: card.image_uris?.small ?? front?.image_uris?.small ?? null,
  };
}

/**
 * Tokens whose name matches `q` (one result per distinct token; `everyArt`: one per art, for "Change art…").
 * Empty on no match.
 */
const tokenSearchCache = new Map<string, ScryfallTokenData[]>();

export async function searchTokens(q: string, opts: { everyArt?: boolean } = {}): Promise<ScryfallTokenData[]> {
  const term = q.trim().replace(/["\\]/g, '');
  if (term.length < 2) return [];
  const cacheKey = `${opts.everyArt ? 'art' : 'one'}|${term.toLowerCase()}`;
  const hit = tokenSearchCache.get(cacheKey);
  if (hit) return hit;
  const query = encodeURIComponent(`t:token name:"${term}"`);
  const res = await scryfallFetch(
    `/cards/search?q=${query}&unique=art&include_extras=true&order=name`,
  );
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Scryfall /cards/search failed: HTTP ${res.status}`);
  const data = (await res.json()) as { data?: ScryfallCard[] };
  const seen = new Set<string>();
  const out: ScryfallTokenData[] = [];
  for (const card of data.data ?? []) {
    const t = toTokenData(card);
    // Many printings of the same token: keep one per name + stats + rules (or one per art).
    const key = opts.everyArt ? card.id : `${t.name}|${t.power}/${t.toughness}|${t.colors.join('')}|${t.oracleText ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= (opts.everyArt ? MAX_TOKEN_ART_RESULTS : MAX_TOKEN_RESULTS)) break;
  }
  lruSet(tokenSearchCache, cacheKey, out);
  return out;
}

const MAX_TOKEN_ART_RESULTS = 60;

/** The tokens a card links to on Scryfall (`all_parts`, component "token"). Empty when it has none or isn't found. */
export async function relatedTokens(cardName: string): Promise<ScryfallTokenData[]> {
  const name = cardName.split(' // ')[0].trim();
  if (name.length < 2) return [];
  const res = await scryfallFetch(`/cards/named?exact=${encodeURIComponent(name)}`);
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Scryfall /cards/named failed: HTTP ${res.status}`);
  const card = (await res.json()) as ScryfallCard;
  const ids = [...new Set((card.all_parts ?? []).filter((p) => p.component === 'token').map((p) => p.id))].slice(0, COLLECTION_BATCH);
  if (!ids.length) return [];
  await sleep(REQUEST_GAP_MS);
  const got = await scryfallFetch('/cards/collection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifiers: ids.map((id) => ({ id })) }),
  });
  if (!got.ok) throw new Error(`Scryfall /cards/collection failed: HTTP ${got.status}`);
  const data = (await got.json()) as { data?: ScryfallCard[] };
  return (data.data ?? []).map(toTokenData);
}

const tokenArtCache = new Map<string, TokenArtResult>();

/**
 * The printed token to show for a token the rules engine made, and the other prints to choose from
 * (services/tokenArt.ts ranks them). Cached while the server runs: tokens don't change.
 */
export async function findTokenArt(q: TokenArtQuery, opts: { choices?: boolean } = {}): Promise<TokenArtResult> {
  const key = `${opts.choices ? 'all' : 'best'}|${JSON.stringify(q)}`;
  const hit = tokenArtCache.get(key);
  if (hit) return hit;
  // The creating card's own tokens first; if it isn't found, the search by name still answers.
  const related = q.from ? await relatedTokens(q.from).catch(() => [] as ScryfallTokenData[]) : [];
  const own = rankTokenArt(q, related, []);
  // Only the default is wanted and the card's own token fits: no search (Scryfall limits searches hard).
  if (own.best && !opts.choices) {
    lruSet(tokenArtCache, key, own);
    return own;
  }
  if (q.from) await sleep(REQUEST_GAP_MS);
  const searched = await searchTokens(q.name, { everyArt: true });
  const result = rankTokenArt(q, related, searched);
  lruSet(tokenArtCache, key, result);
  return result;
}

// ─────────────────────────────────────────────
// Printings of one card (choosing a deck card's art)
// ─────────────────────────────────────────────

/** One printing of a card, for the art picker. `kind`: what sets its frame apart, when something does. */
export interface CardPrinting {
  scryfallId: string;
  set: string;
  setName: string;
  year: number | null;
  kind: 'borderless' | 'showcase' | 'extended' | 'retro' | 'full' | null;
  imageNormal: string;
}

export const MAX_PRINTINGS = 90;
const printingsCache = new Map<string, CardPrinting[]>();

/**
 * Every paper printing of the card with exactly this name that has one picture, newest first. Asked only when a
 * picker is opened, and kept in memory. Two-faced cards (a picture per face) are left out: [] for them.
 */
export async function cardPrintings(name: string): Promise<CardPrinting[]> {
  const term = name.trim().replace(/["\\]/g, '');
  if (!term) return [];
  const key = term.toLowerCase();
  const hit = printingsCache.get(key);
  if (hit) return hit;
  const res = await scryfallFetch(`/cards/search?q=${encodeURIComponent(`!"${term}" game:paper`)}&unique=prints&order=released&dir=desc`);
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Scryfall /cards/search failed: HTTP ${res.status}`);
  const data = (await res.json()) as { data?: ScryfallCard[] };
  const out: CardPrinting[] = [];
  for (const c of data.data ?? []) {
    const image = c.image_uris?.normal;
    if (!image || c.digital || (c.lang && c.lang !== 'en')) continue;
    const effects = c.frame_effects ?? [];
    out.push({
      scryfallId: c.id,
      set: (c.set ?? '').toUpperCase(),
      setName: c.set_name ?? '',
      year: c.released_at ? Number(c.released_at.slice(0, 4)) || null : null,
      kind: c.border_color === 'borderless' ? 'borderless' : effects.includes('showcase') ? 'showcase' : effects.includes('extendedart') ? 'extended' : c.frame === '1993' || c.frame === '1997' ? 'retro' : c.full_art ? 'full' : null,
      imageNormal: image,
    });
    if (out.length >= MAX_PRINTINGS) break;
  }
  lruSet(printingsCache, key, out);
  return out;
}

