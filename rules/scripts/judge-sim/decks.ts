/**
 * Judge simulation: the four decks, as the table builds them (services/tableDeck.ts shape).
 *
 * Deck lists come from the app's own decks (`rules/scripts/app-decks.ts`, a read-only export of
 * prod `deck_cards`, gitignored as users' data); card definitions from the Scryfall oracle bulk
 * file in `rules/data/generated/` (gitignored, downloaded by build-rules-db.ts). Nothing here is
 * committed card text: it is read at run time from the local files.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { CardDef, CardFace, TableDeck } from '@/game/types';

// (RULES_GENERATED: for a script bundled into one file elsewhere, rules/scripts/stability/bundle.ts.)
const GEN = process.env.RULES_GENERATED ?? path.join(__dirname, '..', '..', 'data', 'generated');

interface ScryCard {
  oracle_id: string;
  name: string;
  type_line?: string;
  oracle_text?: string;
  mana_cost?: string;
  cmc?: number;
  power?: string;
  toughness?: string;
  loyalty?: string;
  colors?: string[];
  layout?: string;
  card_faces?: { name: string; type_line?: string; oracle_text?: string; mana_cost?: string; power?: string; toughness?: string; loyalty?: string; colors?: string[] }[];
}

export interface AppDeck { id: string; name: string; commanders: string[]; cards: string[] }

/** The four decks of the default game: Gabo's Kaalia plus three (by commander name) that cover the mechanics asked for. */
export const DEFAULT_DECKS = ['Kaalia', 'Skullbriar', 'Goro-Goro', 'Beorn'];

function newest(prefix: string): string {
  const files = fs.existsSync(GEN) ? fs.readdirSync(GEN).filter((f) => f.startsWith(prefix)).sort() : [];
  if (!files.length) throw new Error(`No ${prefix}* in ${GEN}. Run rules/scripts/build-rules-db.ts (Scryfall bulk) first.`);
  return path.join(GEN, files[files.length - 1]);
}

const SKIP_LAYOUTS = new Set(['art_series', 'token', 'double_faced_token', 'emblem', 'vanguard', 'scheme', 'planar', 'augment', 'host', 'front_card']);

let cache: Map<string, ScryCard> | null = null;
export function oracleCards(): Map<string, ScryCard> {
  if (cache) return cache;
  // ORACLE_CARDS: a smaller file of the same shape, one card per line (`slim-cards.ts`): many simulations at once then
  // take a fraction of the memory.
  const small = process.env.ORACLE_CARDS;
  const text = small ? fs.readFileSync(small, 'utf8') : zlib.gunzipSync(fs.readFileSync(newest('oracle-cards-'))).toString('utf8');
  const by = new Map<string, ScryCard>();
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const c = JSON.parse(line) as ScryCard;
    // Art cards, tokens and the like share names with real cards ("Island // Island"): skip them.
    if (SKIP_LAYOUTS.has(c.layout ?? '')) continue;
    if (!by.has(c.name)) by.set(c.name, c);
    // Double-faced cards are listed in decks by their front name too.
    const front = c.name.split(' // ')[0];
    if (!by.has(front)) by.set(front, c);
  }
  cache = by;
  return by;
}

export function appDecks(): AppDeck[] {
  // APP_DECKS: another export to read (a fresh one being compared with the last).
  const file = process.env.APP_DECKS ?? path.join(GEN, 'app-decks.json');
  if (!fs.existsSync(file)) throw new Error(`No ${file}. Run: DATABASE_URL=<prod, read-only> npx tsx rules/scripts/app-decks.ts`);
  return (JSON.parse(fs.readFileSync(file, 'utf8')) as { decks: AppDeck[] }).decks;
}

/** A card as the table knows it (oracle id is the key of its council record). */
export function defOf(c: ScryCard): CardDef {
  const faces: CardFace[] | null = c.card_faces?.length && c.layout !== 'split' && c.layout !== 'adventure'
    ? c.card_faces.map((f) => ({ name: f.name, typeLine: f.type_line ?? null, oracleText: f.oracle_text ?? null, imageNormal: null, imageSmall: null, power: f.power ?? null, toughness: f.toughness ?? null, loyalty: f.loyalty ?? null, manaCost: f.mana_cost ?? null, ...(f.colors ? { colors: f.colors } : {}) }))
    : null;
  const front = c.card_faces?.[0];
  return {
    id: c.oracle_id,
    name: c.name,
    typeLine: c.type_line ?? front?.type_line ?? null,
    oracleText: c.oracle_text ?? (c.card_faces ? c.card_faces.map((f) => f.oracle_text ?? '').join('\n//\n') : null),
    imageNormal: null,
    imageSmall: null,
    faces,
    manaCost: c.mana_cost ?? front?.mana_cost ?? null,
    manaValue: c.cmc ?? null,
    power: c.power ?? front?.power ?? null,
    toughness: c.toughness ?? front?.toughness ?? null,
    loyalty: c.loyalty ?? front?.loyalty ?? null,
    oracleId: c.oracle_id,
    colors: c.colors ?? front?.colors ?? [],
  };
}

export interface SimDeck { deck: TableDeck; missing: string[]; owner: string }

/** A deck from the app as a table deck: commanders in the command zone, the rest in the library. */
export function tableDeckOf(d: AppDeck): SimDeck {
  const by = oracleCards();
  const missing: string[] = [];
  const counts = new Map<string, number>();
  const rest = [...d.cards];
  for (const c of d.commanders) { const i = rest.indexOf(c); if (i >= 0) rest.splice(i, 1); }
  for (const n of rest) counts.set(n, (counts.get(n) ?? 0) + 1);
  const library: TableDeck['library'] = [];
  for (const [name, quantity] of counts) {
    const c = by.get(name);
    if (!c) { missing.push(name); continue; }
    library.push({ def: defOf(c), quantity });
  }
  const commanders = d.commanders.flatMap((n) => { const c = by.get(n); if (!c) { missing.push(n); return []; } return [defOf(c)]; });
  return { deck: { deckId: d.id, name: d.name, library, commanders }, missing, owner: d.commanders.join(' + ') };
}
