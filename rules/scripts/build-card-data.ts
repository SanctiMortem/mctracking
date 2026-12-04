/**
 * Build the keyword catalogue and the oracle-text coverage report.
 *
 *   npx tsx rules/scripts/fetch-comprehensive-rules.ts   # first: rule numbers come from it
 *   npx tsx rules/scripts/build-card-data.ts
 *
 * Calls Scryfall three times (keyword catalogs) plus once for the bulk-data
 * list, then downloads the Oracle Cards bulk file (~25 MB gzipped JSONL, one
 * object per card) into rules/data/generated/ unless today's copy is already
 * there. No per-card API calls.
 *
 * Writes (committed — small, aggregate data):
 *   rules/data/keywords.json         every keyword ability / action / ability word,
 *                                     its rule number, and how many Commander-legal cards use it
 *   rules/data/oracle-coverage.json  how oracle text splits into ability shapes, for all
 *                                     Commander-legal cards and for the 500 most-played (EDHREC rank)
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import type { ComprehensiveRules } from '../cr/parse';
import { buildKeywordCatalogue, countKeywords } from '../keywords/catalogue';
import { cardShape, coverage, keywordMatcher, type OracleCard } from '../oracle/analyze';
import { fetchJson, politeFetch } from './http';

const DATA = path.join(__dirname, '..', 'data');
const GEN = path.join(DATA, 'generated');

interface Catalog {
  data: string[];
}
interface BulkList {
  data: { type: string; updated_at: string; jsonl_download_uri?: string; download_uri?: string }[];
}

async function oracleBulkFile(): Promise<string> {
  const list = await fetchJson<BulkList>('https://api.scryfall.com/bulk-data');
  const entry = list.data.find((b) => b.type === 'oracle_cards');
  const uri = entry?.jsonl_download_uri ?? entry?.download_uri;
  if (!entry || !uri) throw new Error('No oracle_cards entry in /bulk-data');
  const file = path.join(GEN, path.basename(new URL(uri).pathname));
  if (!fs.existsSync(file)) {
    console.log(`Downloading ${uri}`);
    const res = await politeFetch(uri, '*/*');
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return file;
}

async function* readCards(file: string): AsyncGenerator<OracleCard> {
  let stream: Readable = fs.createReadStream(file);
  if (file.endsWith('.gz')) stream = stream.pipe(zlib.createGunzip());
  if (file.endsWith('.jsonl') || file.endsWith('.jsonl.gz')) {
    for await (const line of readline.createInterface({ input: stream, crlfDelay: Infinity })) {
      if (line.trim()) yield JSON.parse(line) as OracleCard;
    }
  } else {
    // Older bulk files are one JSON array.
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(c as Buffer);
    yield* JSON.parse(Buffer.concat(chunks).toString('utf8')) as OracleCard[];
  }
}

async function main() {
  fs.mkdirSync(GEN, { recursive: true });
  const crFile = path.join(GEN, 'comprehensive-rules.json');
  const cr: ComprehensiveRules | null = fs.existsSync(crFile) ? JSON.parse(fs.readFileSync(crFile, 'utf8')) : null;
  if (!cr) console.warn('No comprehensive-rules.json yet: keywords get no rule numbers. Run fetch-comprehensive-rules.ts first.');

  const [abilities, actions, abilityWords] = await Promise.all(
    ['keyword-abilities', 'keyword-actions', 'ability-words'].map(
      async (c) => (await fetchJson<Catalog>(`https://api.scryfall.com/catalog/${c}`)).data,
    ),
  );

  const bulk = await oracleBulkFile();
  const cards: OracleCard[] = [];
  for await (const c of readCards(bulk)) {
    if (c.legalities?.commander === 'legal') cards.push(c);
  }

  const catalogue = buildKeywordCatalogue({ abilities, actions, abilityWords }, cr, countKeywords(cards));
  fs.writeFileSync(
    path.join(DATA, 'keywords.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString().slice(0, 10),
        sources: {
          scryfall: 'api.scryfall.com/catalog/{keyword-abilities,keyword-actions,ability-words} + oracle_cards bulk',
          comprehensiveRules: cr?.effectiveDate ?? null,
        },
        keywords: catalogue,
      },
      null,
      1,
    ) + '\n',
  );

  const kw = keywordMatcher(abilities);
  const all = cards.map((c) => cardShape(c, kw));
  const top = cards
    .filter((c) => c.edhrec_rank != null)
    .sort((a, b) => a.edhrec_rank! - b.edhrec_rank!)
    .slice(0, 500)
    .map((c) => cardShape(c, kw));
  const report = {
    generatedAt: new Date().toISOString().slice(0, 10),
    bulkFile: path.basename(bulk),
    note: 'Heuristic line classification (rules/oracle/analyze.ts). Templates replace the card name, numbers and mana symbols. "Top N templates" are ranked over all Commander-legal cards in both reports.',
    commanderLegal: coverage(all),
    edhrecTop500: { ...coverage(top, all), cardNames: top.map((s) => s.name) },
  };
  fs.writeFileSync(path.join(DATA, 'oracle-coverage.json'), JSON.stringify(report, null, 1) + '\n');

  const missing = catalogue.filter((k) => k.kind !== 'ability_word' && !k.rule).map((k) => k.name);
  console.log(`${catalogue.length} keywords (${missing.length} without a rule number: ${missing.join(', ')})`);
  console.log(`${cards.length} Commander-legal cards analysed → rules/data/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
