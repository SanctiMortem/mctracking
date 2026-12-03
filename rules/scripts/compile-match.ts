/**
 * Compile a match from deck lists against the local rules database, and time it.
 *
 *   npx tsx rules/scripts/compile-match.ts deck1.txt deck2.txt deck3.txt deck4.txt
 *   npx tsx rules/scripts/compile-match.ts --sample      # 4 made-up decks from popular Commander cards
 *   npx tsx rules/scripts/compile-match.ts --app         # every deck people added in the app (after app-decks.ts)
 *
 * Deck list format: one card per line, "1 Sol Ring" or "Sol Ring" (Moxfield /
 * Archidekt plain-text export). Lines that aren't cards ("Commander", blank) are skipped.
 *
 * Prints load and compile times, coverage, and the cards still to confirm;
 * writes the full index to rules/data/generated/match-index.json.
 */
import fs from 'node:fs';
import path from 'node:path';
// eslint-disable-next-line import/no-unresolved
import { DatabaseSync } from 'node:sqlite';
import type { CardBehaviour } from '../behaviour/types';
import { compileMatch, type MatchCard } from '../match/compile';

const GEN = path.join(__dirname, '..', 'data', 'generated');

function parseDeck(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim().replace(/\s+\([A-Z0-9]+\)\s+\S+.*$/, '').replace(/\s+\*[A-Z]\*$/, ''))
    .filter((l) => l && !/^(commander|deck|sideboard|maybeboard|\/\/)/i.test(l))
    .flatMap((l) => {
      const m = l.match(/^(\d+)x?\s+(.+)$/);
      return m ? Array(Number(m[1])).fill(m[2]) : [l];
    });
}

function sampleDecks(db: DatabaseSync): string[][] {
  const pool = db
    .prepare(`SELECT name FROM cards WHERE commander_legal = 1 AND edhrec_rank IS NOT NULL AND type_line NOT LIKE '%Basic Land%' ORDER BY edhrec_rank LIMIT 3000`)
    .all() as { name: string }[];
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  return [0, 1, 2, 3].map(() => {
    const picked = new Set<string>();
    while (picked.size < 63) picked.add(pool[Math.floor(rnd() * pool.length)].name);
    return [...picked, ...Array(37).fill('Forest')];
  });
}

function main() {
  const dbFile = path.join(GEN, 'rules.db');
  if (!fs.existsSync(dbFile)) throw new Error('Run rules/scripts/build-rules-db.ts first');
  const db = new DatabaseSync(dbFile, { readOnly: true });

  const appFile = path.join(GEN, 'app-decks.json');
  const decks = process.argv.includes('--sample')
    ? sampleDecks(db)
    : process.argv.includes('--app')
      ? (JSON.parse(fs.readFileSync(appFile, 'utf8')) as { decks: { cards: string[] }[] }).decks.map((d) => d.cards.map((c) => c.split(' // ')[0]))
      : process.argv.slice(2).map((f) => parseDeck(fs.readFileSync(f, 'utf8')));
  if (!decks.length) throw new Error('Give deck list files, --sample, or --app (after rules/scripts/app-decks.ts)');

  const t0 = performance.now();
  const byName = db.prepare('SELECT oracle_id FROM card_names WHERE name_lower = ?');
  const card = db.prepare('SELECT name, type_line FROM cards WHERE oracle_id = ?');
  const beh = db.prepare('SELECT json, source, version FROM behaviours_latest WHERE oracle_id = ?');
  const rul = db.prepare('SELECT comment FROM rulings WHERE oracle_id = ?');
  const tag = db.prepare('SELECT t.label FROM card_tags ct JOIN tags t ON t.tag_id = ct.tag_id WHERE ct.oracle_id = ?');

  const missing: string[] = [];
  const cards: MatchCard[] = [];
  const cache = new Map<string, Omit<MatchCard, 'seat'>>();
  decks.forEach((names, seat) => {
    for (const name of names) {
      const id = (byName.get(name.toLowerCase()) as { oracle_id: string } | undefined)?.oracle_id;
      if (!id) {
        missing.push(name);
        continue;
      }
      let entry = cache.get(id);
      if (!entry) {
        const c = card.get(id) as { name: string; type_line: string };
        const b = beh.get(id) as { json: string; source: string; version: number };
        const behaviour: CardBehaviour = {
          oracleId: id, name: c.name, faces: JSON.parse(b.json), source: b.source as CardBehaviour['source'], version: b.version, schema: 1,
        };
        entry = {
          behaviour,
          typeLine: c.type_line ?? '',
          rulings: (rul.all(id) as { comment: string }[]).map((r) => r.comment),
          tags: (tag.all(id) as { label: string }[]).map((r) => r.label),
        };
        cache.set(id, entry);
      }
      cards.push({ ...entry, seat });
    }
  });
  const t1 = performance.now();
  const index = compileMatch(cards);
  const t2 = performance.now();

  fs.writeFileSync(path.join(GEN, 'match-index.json'), JSON.stringify(index, null, 1));
  const rulingCount = Object.values(index.rulings).reduce((n, r) => n + r.length, 0);
  console.log(`${decks.length} decks, ${index.cards} cards (${index.uniqueCards} distinct per seat)`);
  console.log(`load from SQLite: ${(t1 - t0).toFixed(0)} ms · compile: ${(t2 - t1).toFixed(0)} ms`);
  const council = new Set(cards.filter((c) => c.behaviour.source === 'council').map((c) => c.behaviour.oracleId)).size;
  console.log(`fully understood: ${(index.complete * 100).toFixed(1)}% · abilities to confirm: ${index.toConfirm.length} · cards with a council record: ${council}`);
  console.log(`interactions found: ${index.interactions.length} · rulings loaded: ${rulingCount} · keywords: ${Object.keys(index.keywords).length}`);
  if (missing.length) console.log(`not found (check spelling): ${[...new Set(missing)].join(', ')}`);
  console.log('\nSample interactions:');
  for (const i of index.interactions.slice(0, 8)) console.log(`  seat ${i.source.seat} → seat ${i.listener.seat}: ${i.why}`);
  console.log('\nSample abilities to confirm:');
  for (const c of index.toConfirm.slice(0, 8)) console.log(`  ${c.name}: ${c.text}`);
}

main();
