/**
 * The council's card records, compact, for the app (no checks or notes): the latest record per
 * oracle id, as `{ [oracleId]: { name, faces } }`. Writes rules/data/records.json, which the
 * /api/rules/records route serves to tables. Rerun after a council batch.
 *
 *   npx tsx rules/scripts/build-records.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadCouncilFiles } from '../behaviour/store';

const out: Record<string, { name: string; faces: unknown }> = {};
for (const f of loadCouncilFiles()) for (const [id, r] of Object.entries(f.records)) out[id] = { name: r.name, faces: r.faces };
// Reviewed drafts of cards still on the blocked list (rules/data/partial/*.json, `{ drafts: { [oracleId]: { name, faces } } }`):
// complete but for the one piece the vocabulary can't say yet, which stays an `unparsed` piece (the table
// says "by hand" for it, and the blocked list keeps the card's "not fully known" note). Used only while
// the card has no complete record: better than the reader's unchecked draft.
const partialDir = path.join(__dirname, '..', 'data', 'partial');
let partial = 0;
if (fs.existsSync(partialDir)) for (const f of fs.readdirSync(partialDir).filter((x) => x.endsWith('.json')).sort()) {
  const drafts = (JSON.parse(fs.readFileSync(path.join(partialDir, f), 'utf8')) as { drafts: Record<string, { name: string; faces: unknown }> }).drafts;
  for (const [id, r] of Object.entries(drafts)) if (!out[id]) { out[id] = { name: r.name, faces: r.faces }; partial++; }
}
const file = path.join(__dirname, '..', 'data', 'records.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(`${Object.keys(out).length} records (${partial} of them reviewed drafts of blocked cards), ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
