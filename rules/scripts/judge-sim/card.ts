/**
 * Judge simulation helper: a card's Oracle text, type and the engine's behaviour record for it,
 * read at run time from the local Scryfall bulk file and records.json (nothing committed).
 *
 *   npx tsx rules/scripts/judge-sim/card.ts "Lightning Greaves" "Rancor"
 */
import RECORDS from '../../data/records.json';
import { behaviourFor, type CouncilRecords } from '../../engine/catalog';
import { defOf, oracleCards } from './decks';

const by = oracleCards();
for (const n of process.argv.slice(2)) {
  const c = by.get(n);
  if (!c) { console.log(`## ${n}: not found`); continue; }
  const d = defOf(c);
  const b = behaviourFor(d, RECORDS as unknown as CouncilRecords);
  console.log(`## ${d.name}  ${d.manaCost ?? ''}  — ${d.typeLine}${d.power != null ? `  ${d.power}/${d.toughness}` : ''}`);
  console.log(d.oracleText);
  console.log(`record (${b?.source ?? 'none'}): ${JSON.stringify(b?.faces.map((f) => f.abilities))}`);
  console.log();
}
