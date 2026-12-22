/**
 * Build the local rules database: one SQLite file with every source in tables.
 *
 *   npx tsx rules/scripts/fetch-comprehensive-rules.ts
 *   npx tsx rules/scripts/build-card-data.ts
 *   npx tsx rules/scripts/build-rules-db.ts        # → rules/data/generated/rules.db
 *
 * Uses Node's built-in SQLite (node:sqlite, Node 22+), so no new dependency.
 * Local first: when the schema settles, the same tables move to Neon (or the
 * table server's own storage) — see docs/RULES_ENGINE_PLAN.md §5.
 *
 * Tables
 *   cards         one row per Oracle card (Scryfall oracle_id), Commander-legal or not
 *   card_names    every name and face name → oracle_id, lower-cased, for deck lookup
 *   rulings       Wizards' (and Scryfall's) rulings per card
 *   tags          Scryfall Tagger oracle tags; card_tags links them to cards
 *   cr_rules      the Comprehensive Rules, one row per numbered rule
 *   cr_glossary   glossary terms
 *   keywords      keyword catalogue with rule numbers
 *   behaviours    CardBehaviour JSON, versioned: (oracle_id, version) — never updated in place.
 *                 Version 1 is the reader's draft; council records committed under
 *                 rules/data/behaviours/ are loaded as versions 2+ (source 'council').
 *
 * Downloads Scryfall's rulings and oracle-tags bulk files (~6 MB each) into
 * rules/data/generated/ if today's copies aren't there.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
// eslint-disable-next-line import/no-unresolved
import { DatabaseSync } from 'node:sqlite';
import type { ComprehensiveRules } from '../cr/parse';
import { readCard } from '../behaviour/read';
import { loadCouncilFiles, recordProblems } from '../behaviour/store';
import { isComplete, looseEnds } from '../behaviour/types';
import { keywordMatcher } from '../oracle/analyze';
import { fetchJson, politeFetch } from './http';

const DATA = path.join(__dirname, '..', 'data');
const GEN = path.join(DATA, 'generated');
const DB_FILE = path.join(GEN, 'rules.db');

interface BulkList {
  data: { type: string; jsonl_download_uri?: string; download_uri?: string }[];
}

async function bulk(type: string, list: BulkList): Promise<string> {
  const entry = list.data.find((b) => b.type === type);
  const uri = entry?.jsonl_download_uri ?? entry?.download_uri;
  if (!uri) throw new Error(`No ${type} in /bulk-data`);
  const file = path.join(GEN, path.basename(new URL(uri).pathname));
  if (!fs.existsSync(file)) {
    console.log(`Downloading ${uri}`);
    fs.writeFileSync(file, Buffer.from(await (await politeFetch(uri, '*/*')).arrayBuffer()));
  }
  return file;
}

function jsonl<T>(file: string): T[] {
  return zlib
    .gunzipSync(fs.readFileSync(file))
    .toString('utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as T);
}

const SCHEMA = `
CREATE TABLE cards (
  oracle_id TEXT PRIMARY KEY, name TEXT NOT NULL, layout TEXT, mana_cost TEXT, type_line TEXT,
  oracle_text TEXT, power TEXT, toughness TEXT, loyalty TEXT, colors TEXT, color_identity TEXT,
  keywords TEXT, faces TEXT, commander_legal INTEGER NOT NULL, edhrec_rank INTEGER
);
CREATE TABLE card_names (name_lower TEXT PRIMARY KEY, oracle_id TEXT NOT NULL);
CREATE TABLE rulings (oracle_id TEXT NOT NULL, source TEXT, published_at TEXT, comment TEXT NOT NULL);
CREATE INDEX rulings_card ON rulings (oracle_id);
CREATE TABLE tags (tag_id TEXT PRIMARY KEY, label TEXT NOT NULL, description TEXT, parent_ids TEXT);
CREATE TABLE card_tags (oracle_id TEXT NOT NULL, tag_id TEXT NOT NULL, PRIMARY KEY (oracle_id, tag_id));
CREATE TABLE cr_rules (id TEXT PRIMARY KEY, section TEXT, parent TEXT, text TEXT, examples TEXT, refs TEXT);
CREATE TABLE cr_glossary (term TEXT PRIMARY KEY, text TEXT, refs TEXT);
CREATE TABLE keywords (name TEXT NOT NULL, kind TEXT NOT NULL, rule TEXT, commander_cards INTEGER, PRIMARY KEY (name, kind));
CREATE TABLE behaviours (
  oracle_id TEXT NOT NULL, version INTEGER NOT NULL, source TEXT NOT NULL, schema INTEGER NOT NULL,
  complete INTEGER NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT,
  PRIMARY KEY (oracle_id, version)
);
CREATE VIEW behaviours_latest AS
  SELECT b.* FROM behaviours b
  JOIN (SELECT oracle_id, MAX(version) v FROM behaviours GROUP BY oracle_id) m
    ON m.oracle_id = b.oracle_id AND m.v = b.version;
`;

interface ScryCard {
  oracle_id?: string;
  name: string;
  layout?: string;
  mana_cost?: string;
  type_line?: string;
  oracle_text?: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  colors?: string[];
  color_identity?: string[];
  keywords?: string[];
  card_faces?: { name: string; oracle_id?: string; mana_cost?: string; type_line?: string; oracle_text?: string; power?: string; toughness?: string; loyalty?: string }[];
  legalities?: Record<string, string>;
  edhrec_rank?: number;
}

async function main() {
  const t0 = Date.now();
  fs.mkdirSync(GEN, { recursive: true });
  const crFile = path.join(GEN, 'comprehensive-rules.json');
  if (!fs.existsSync(crFile)) throw new Error('Run rules/scripts/fetch-comprehensive-rules.ts first');
  const cr = JSON.parse(fs.readFileSync(crFile, 'utf8')) as ComprehensiveRules;
  const kw = JSON.parse(fs.readFileSync(path.join(DATA, 'keywords.json'), 'utf8')).keywords as {
    name: string; kind: string; rule: string | null; commanderCards: number | null;
  }[];

  // Offline, or Scryfall unreachable: rebuild from the newest bulk files already downloaded.
  const local = (prefix: string) => {
    const f = fs.readdirSync(GEN).filter((n) => n.startsWith(`${prefix}-`) && n.endsWith('.jsonl.gz')).sort().pop();
    if (!f) throw new Error(`Scryfall is unreachable and there is no local ${prefix} file`);
    return path.join(GEN, f);
  };
  let oracleFile: string, rulingsFile: string, tagsFile: string;
  try {
    const list = await fetchJson<BulkList>('https://api.scryfall.com/bulk-data');
    [oracleFile, rulingsFile, tagsFile] = [await bulk('oracle_cards', list), await bulk('rulings', list), await bulk('oracle_tags', list)];
  } catch (e) {
    console.warn(`Scryfall unreachable (${(e as Error).message}); using the bulk files already in data/generated/`);
    [oracleFile, rulingsFile, tagsFile] = [local('oracle-cards'), local('rulings'), local('oracle-tags')];
  }

  if (fs.existsSync(DB_FILE)) fs.rmSync(DB_FILE);
  const db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;');
  db.exec(SCHEMA);
  db.exec('BEGIN');

  // Cards and names.
  const cards = jsonl<ScryCard>(oracleFile).map((c) => ({
    ...c,
    // Reversible cards keep oracle_id on the faces only.
    oracle_id: c.oracle_id ?? c.card_faces?.[0]?.oracle_id,
  })).filter((c): c is ScryCard & { oracle_id: string } => !!c.oracle_id);
  const insCard = db.prepare('INSERT OR IGNORE INTO cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const insName = db.prepare('INSERT OR IGNORE INTO card_names VALUES (?,?)');
  for (const c of cards) {
    insCard.run(
      c.oracle_id, c.name, c.layout ?? null, c.mana_cost ?? null, c.type_line ?? null, c.oracle_text ?? null,
      c.power ?? null, c.toughness ?? null, c.loyalty ?? null, JSON.stringify(c.colors ?? []),
      JSON.stringify(c.color_identity ?? []), JSON.stringify(c.keywords ?? []),
      c.card_faces ? JSON.stringify(c.card_faces) : null, c.legalities?.commander === 'legal' ? 1 : 0, c.edhrec_rank ?? null,
    );
  }
  // Names for deck lookup. First come, first kept, so: full names of real cards, then their face
  // names, then everything else. Otherwise an art-series card or a token ("Storm-Kiln Artist //
  // Storm-Kiln Artist", no rules text) can claim a real card's name.
  const EXTRAS = new Set(['art_series', 'token', 'double_faced_token', 'emblem', 'planar', 'scheme', 'vanguard', 'front_card']);
  // (A theme-colour or art "card" printed with a land's name, type line "Card", layout front_card, is not that land: Savage Lands.)
  const extra = (c: ScryCard) => EXTRAS.has(c.layout ?? '') || /^Card( \/\/ Card)*$/.test(c.type_line ?? '');
  const real = cards.filter((c) => !extra(c));
  for (const c of real) insName.run(c.name.toLowerCase(), c.oracle_id);
  for (const c of real) for (const f of c.card_faces ?? []) insName.run(f.name.toLowerCase(), c.oracle_id);
  for (const c of cards) {
    if (!extra(c)) continue;
    insName.run(c.name.toLowerCase(), c.oracle_id);
    for (const f of c.card_faces ?? []) insName.run(f.name.toLowerCase(), c.oracle_id);
  }

  // Rulings.
  const insRuling = db.prepare('INSERT INTO rulings VALUES (?,?,?,?)');
  let rulings = 0;
  for (const r of jsonl<{ oracle_id: string; source: string; published_at: string; comment: string }>(rulingsFile)) {
    insRuling.run(r.oracle_id, r.source, r.published_at, r.comment);
    rulings++;
  }

  // Tags.
  const insTag = db.prepare('INSERT OR IGNORE INTO tags VALUES (?,?,?,?)');
  const insCardTag = db.prepare('INSERT OR IGNORE INTO card_tags VALUES (?,?)');
  const tags = jsonl<{ id: string; label: string; description?: string; parent_ids?: string[]; type: string; taggings: { oracle_id: string }[] }>(tagsFile);
  for (const t of tags) {
    if (t.type !== 'oracle') continue;
    insTag.run(t.id, t.label, t.description ?? null, JSON.stringify(t.parent_ids ?? []));
    for (const g of t.taggings) insCardTag.run(g.oracle_id, t.id);
  }

  // Rules and keywords.
  const insRule = db.prepare('INSERT INTO cr_rules VALUES (?,?,?,?,?,?)');
  for (const r of cr.rules) insRule.run(r.id, r.section, r.parent, r.text, JSON.stringify(r.examples), JSON.stringify(r.refs));
  const insGloss = db.prepare('INSERT OR IGNORE INTO cr_glossary VALUES (?,?,?)');
  for (const g of cr.glossary) insGloss.run(g.term, g.text, JSON.stringify(g.refs));
  const insKw = db.prepare('INSERT OR IGNORE INTO keywords VALUES (?,?,?,?)');
  for (const k of kw) insKw.run(k.name, k.kind, k.rule, k.commanderCards);

  // Behaviours: version 1 from the reader, for every card.
  const ctx = {
    keywords: keywordMatcher(kw.filter((k) => k.kind === 'ability').map((k) => k.name)),
    keywordRules: new Map(kw.filter((k) => k.rule).map((k) => [k.name.toLowerCase(), k.rule!])),
  };
  const insB = db.prepare('INSERT INTO behaviours VALUES (?,?,?,?,?,?,?,?)');
  const now = new Date().toISOString();
  let complete = 0;
  for (const c of cards) {
    const b = readCard(c, ctx);
    const ok = isComplete(b);
    if (ok) complete++;
    insB.run(b.oracleId, b.version, b.source, b.schema, ok ? 1 : 0, JSON.stringify(b.faces), now, 'reader');
  }

  // Council records (rules/data/behaviours/*.json): one more version per batch that covers the card.
  const known = new Set(cards.map((c) => c.oracle_id));
  const nextVersion = new Map<string, number>();
  let council = 0;
  for (const file of loadCouncilFiles()) {
    for (const [oracleId, rec] of Object.entries(file.records)) {
      if (!known.has(oracleId)) {
        console.warn(`${file.batch}: ${rec.name} (${oracleId}) is not in Scryfall's oracle cards; skipped`);
        continue;
      }
      const problems = recordProblems(rec);
      if (problems.length) throw new Error(`${file.batch}: ${rec.name}: ${problems.join('; ')}`);
      const version = nextVersion.get(oracleId) ?? 2;
      nextVersion.set(oracleId, version + 1);
      // `complete` stays strict: a council record with a detail left in words still asks the table to confirm it.
      insB.run(oracleId, version, 'council', 2, looseEnds(rec.faces).length ? 0 : 1, JSON.stringify(rec.faces), file.createdAt, `${file.by} (${file.batch})`);
      council++;
    }
  }
  const nowComplete = (db.prepare('SELECT COUNT(*) n FROM behaviours_latest WHERE complete = 1').get() as { n: number }).n;
  console.log(`council records loaded: ${council} (${nextVersion.size} cards); cards fully understood now: ${nowComplete}`);

  db.exec('COMMIT');
  db.close();
  const mb = (fs.statSync(DB_FILE).size / 1e6).toFixed(1);
  console.log(
    `${DB_FILE} (${mb} MB) in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${cards.length} cards, ${rulings} rulings, ` +
      `${tags.length} tags, ${cr.rules.length} rules; reader understood ${complete} cards completely`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
