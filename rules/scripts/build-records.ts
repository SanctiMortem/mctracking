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
const file = path.join(__dirname, '..', 'data', 'records.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(`${Object.keys(out).length} records, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
