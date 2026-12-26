/**
 * Read the decks people have added in the app, to decide which cards the
 * council works on next (docs/RULES_ENGINE_PLAN.md §6: demand first).
 *
 *   DATABASE_URL=… npx tsx rules/scripts/app-decks.ts
 *
 * READ ONLY: three SELECTs, nothing else. Writes
 * rules/data/generated/app-decks.json (gitignored — it is users' data):
 *   decks  every deck with a list: its commanders and card names (current version)
 *   cards  every distinct card across those decks, with how many decks use it
 */
import fs from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

/** APP_DECKS: write (and let the sims read) another file, so an export in use by other sessions isn't replaced. */
const OUT = process.env.APP_DECKS ?? path.join(__dirname, '..', 'data', 'generated', 'app-decks.json');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL (see memory: reference_neon_prod_db)');
  const sql = neon(url);

  const rows = (await sql`
    SELECT d.id AS deck_id, d.name AS deck_name, c1.name AS commander, c2.name AS commander2,
           COALESCE(ca.name, dc.raw_name) AS card, ca.oracle_id, dc.quantity
    FROM deck_cards dc
    JOIN deck_versions dv ON dv.id = dc.deck_version_id
    JOIN decks d ON d.id = dc.deck_id AND d.deleted_at IS NULL
    JOIN commanders c1 ON c1.id = d.commander_id
    LEFT JOIN commanders c2 ON c2.id = d.commander_id_2
    LEFT JOIN cards ca ON ca.id = dc.card_id
    WHERE dv.version_number = (SELECT MAX(version_number) FROM deck_versions x WHERE x.deck_id = dc.deck_id)
  `) as { deck_id: string; deck_name: string; commander: string; commander2: string | null; card: string; oracle_id: string | null; quantity: number }[];
  // Decks without a list still tell us which commanders are played.
  const commanders = (await sql`
    SELECT DISTINCT c.name FROM decks d JOIN commanders c ON c.id IN (d.commander_id, d.commander_id_2) WHERE d.deleted_at IS NULL
  `) as { name: string }[];

  const decks = new Map<string, { id: string; name: string; commanders: string[]; cards: string[] }>();
  const use = new Map<string, { name: string; oracleId: string | null; decks: Set<string> }>();
  for (const r of rows) {
    let d = decks.get(r.deck_id);
    if (!d) decks.set(r.deck_id, (d = { id: r.deck_id, name: r.deck_name, commanders: [r.commander, ...(r.commander2 ? [r.commander2] : [])], cards: [] }));
    for (let i = 0; i < r.quantity; i++) d.cards.push(r.card);
    const u = use.get(r.card) ?? { name: r.card, oracleId: r.oracle_id, decks: new Set<string>() };
    u.decks.add(r.deck_id);
    use.set(r.card, u);
  }
  for (const d of decks.values()) for (const c of d.commanders) if (!d.cards.includes(c)) d.cards.push(c);
  const cards = [...use.values()].map((u) => ({ name: u.name, oracleId: u.oracleId, decks: u.decks.size })).sort((a, b) => b.decks - a.decks || a.name.localeCompare(b.name));
  fs.writeFileSync(OUT, JSON.stringify({ readAt: new Date().toISOString(), decks: [...decks.values()], commanders: commanders.map((c) => c.name), cards }, null, 1));
  console.log(`${decks.size} decks with a list, ${cards.length} distinct cards, ${commanders.length} commanders across all decks → ${OUT}`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
