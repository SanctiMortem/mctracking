/**
 * Virtual table: which printed token shows a token the rules engine made (no network here, so it's tested
 * on its own; the fetching is `findTokenArt` in services/scryfall.ts).
 *
 * Order of preference:
 *   1. a token the creating card itself links to on Scryfall (`all_parts`, component "token") with the same name;
 *   2. any printed token with the same name, power/toughness and colours;
 *   then, within each, the one whose rules text matches the token's keywords best.
 * A default is only picked when name, power/toughness and colours all fit: a wrong 1/1 on a 3/3 would mislead.
 */

/** A printed token from Scryfall (same shape as the "Create a token" sheet's results). */
export interface TokenPrint {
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

/** What the table knows about a token it made. */
export interface TokenArtQuery {
  name: string;
  power?: string | null;
  toughness?: string | null;
  /** W U B R G; empty = colourless. Absent: not known, not checked. */
  colors?: string[];
  /** Keywords it was made with ("flying"), lower case. */
  keywords?: string[];
  /** Card types ("creature", "artifact"), lower case. */
  types?: string[];
  /** The card whose spell or ability made it. */
  from?: string | null;
  /** "Change art…": every print with the name, not just the default (costs a search on Scryfall). */
  choices?: boolean;
}

export interface TokenArtResult {
  /** Every printed token worth showing in "Change art…": the ones that fit first. */
  choices: TokenPrint[];
  /** The picture to use without asking, or null when nothing fits well enough. */
  best: TokenPrint | null;
}

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const isNumber = (v: string | null | undefined) => v != null && /^\d+$/.test(v);

/** Same name: exact, ignoring case and punctuation ("Human Soldier" = "Human Soldier"). */
export function sameName(a: string, b: string): boolean {
  const clean = (s: string) => norm(s).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ');
  return clean(a) === clean(b);
}

/**
 * Power/toughness fit. A token without them (Treasure) needs a print without them. A print showing "*" or
 * 0/0 is how cards print "X/X" tokens: it fits a sized token when it's the creating card's own token.
 */
function ptFits(q: TokenArtQuery, c: TokenPrint, related: boolean): boolean {
  const has = q.power != null || q.toughness != null;
  if (!has) return c.power == null && c.toughness == null;
  if (norm(c.power) === norm(q.power ?? '0') && norm(c.toughness) === norm(q.toughness ?? '0')) return true;
  if (!related) return false;
  // Side by side: "an X/1 Horror" is printed */1.
  const side = (printed: string | null, want: string | null | undefined) => norm(printed) === norm(want ?? '0') || printed == null || !isNumber(printed) || printed === '0';
  return side(c.power, q.power) && side(c.toughness, q.toughness);
}

function colorsFit(q: TokenArtQuery, c: TokenPrint): boolean {
  if (!q.colors) return true;
  return [...q.colors].sort().join('') === [...c.colors].sort().join('');
}

/** How well a print matches beyond the must-haves: keywords in its rules text, its types. */
function closeness(q: TokenArtQuery, c: TokenPrint): number {
  const text = norm(c.oracleText);
  let score = 0;
  for (const k of q.keywords ?? []) score += text.includes(norm(k)) ? 10 : -20;
  // A vanilla token wants a print without rules text.
  if (!(q.keywords ?? []).length && text && (q.power != null || q.toughness != null)) score -= 5;
  const tl = norm(c.typeLine);
  for (const t of q.types ?? []) if (tl.includes(norm(t))) score += 2;
  return score;
}

/** Whether `c` is good enough to show without asking. */
export function tokenFits(q: TokenArtQuery, c: TokenPrint, related = false): boolean {
  return !!c.imageNormal && sameName(q.name, c.name) && ptFits(q, c, related) && colorsFit(q, c);
}

/**
 * Rank the creating card's linked tokens (`related`) and a search by name (`searched`) for `q`.
 * Linked tokens that fit come first, then searched ones that fit, then the rest with the same name.
 */
export function rankTokenArt(q: TokenArtQuery, related: TokenPrint[], searched: TokenPrint[]): TokenArtResult {
  const seen = new Set<string>();
  const all: { c: TokenPrint; related: boolean }[] = [];
  for (const c of related) if (!seen.has(c.scryfallId)) { seen.add(c.scryfallId); all.push({ c, related: true }); }
  for (const c of searched) if (!seen.has(c.scryfallId)) { seen.add(c.scryfallId); all.push({ c, related: false }); }
  const scored = all
    .filter((x) => !!x.c.imageNormal && sameName(q.name, x.c.name))
    .map((x, i) => {
      const fits = tokenFits(q, x.c, x.related);
      return { ...x, i, fits, score: (fits ? 1000 : 0) + (x.related ? 100 : 0) + closeness(q, x.c) };
    })
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const best = scored.find((x) => x.fits)?.c ?? null;
  return { choices: scored.map((x) => x.c), best };
}

/** The query for a token def at the table (its name, size, colours, keywords, types, maker). */
export function tokenArtQuery(def: {
  id: string; name: string; typeLine: string | null; power?: string | null; toughness?: string | null; colors: string[]; madeBy?: string;
}): TokenArtQuery {
  const kw = def.id.startsWith('token:custom:') ? def.id.match(/:kw=([^:]+)/)?.[1] : undefined;
  const main = (def.typeLine ?? '').split(/\s+[—-]\s+/)[0];
  const types = main.split(/\s+/).map(norm).filter((t) => t && t !== 'token' && t !== 'legendary');
  return {
    name: def.name,
    power: def.power ?? null,
    toughness: def.toughness ?? null,
    colors: def.colors ?? [],
    ...(kw ? { keywords: kw.split('|') } : {}),
    ...(types.length ? { types } : {}),
    ...(def.madeBy ? { from: def.madeBy } : {}),
  };
}

/** Query string for GET /api/table/token-art (and back). */
export function tokenArtParams(q: TokenArtQuery): string {
  const p = new URLSearchParams();
  p.set('name', q.name);
  if (q.power != null) p.set('power', q.power);
  if (q.toughness != null) p.set('toughness', q.toughness);
  if (q.colors) p.set('colors', q.colors.join(''));
  if (q.keywords?.length) p.set('keywords', q.keywords.join('|'));
  if (q.types?.length) p.set('types', q.types.join('|'));
  if (q.from) p.set('from', q.from);
  if (q.choices) p.set('choices', '1');
  return p.toString();
}

export function tokenArtQueryOf(params: URLSearchParams): TokenArtQuery | null {
  const name = (params.get('name') ?? '').trim().slice(0, 80);
  if (name.length < 2) return null;
  const list = (k: string) => (params.get(k) ?? '').split('|').map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 12);
  const colors = params.get('colors');
  return {
    name,
    power: params.get('power'),
    toughness: params.get('toughness'),
    ...(colors !== null ? { colors: colors.toUpperCase().replace(/[^WUBRG]/g, '').split('').filter(Boolean) } : {}),
    ...(params.get('keywords') ? { keywords: list('keywords') } : {}),
    ...(params.get('types') ? { types: list('types') } : {}),
    ...(params.get('from') ? { from: (params.get('from') ?? '').slice(0, 150) } : {}),
    ...(params.get('choices') === '1' ? { choices: true } : {}),
  };
}
