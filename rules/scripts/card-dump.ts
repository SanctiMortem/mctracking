/**
 * Card dump: each app-deck card's printed text beside what the engine reads from it (its council
 * record, else the reader's draft), for reviewing readings against the text.
 *
 *   npx tsx rules/scripts/card-dump.ts --out <dir> [--chunks 10] [--only "name,name"]
 *
 * Writes <dir>/cards-NN.md. The output holds Wizards' card text: keep it out of the repository.
 */
import fs from 'node:fs';
import path from 'node:path';
import RECORDS from '../data/records.json';
import { behaviourFor, type CouncilRecords } from '../engine/catalog';
import { appDecks, defOf, oracleCards } from './judge-sim/decks';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const OUT = opt('out');
if (!OUT) throw new Error('--out <dir> (outside the repository: the dump holds card text)');
const CHUNKS = Number(opt('chunks') ?? '10');
const ONLY = opt('only')?.split(',').map((s) => s.trim().toLowerCase());

const by = oracleCards();
const names = new Map<string, number>();
for (const d of appDecks()) for (const c of new Set([...d.cards, ...d.commanders])) names.set(c, (names.get(c) ?? 0) + 1);
const basics = new Set(['Forest', 'Island', 'Swamp', 'Mountain', 'Plains', 'Wastes']);
const list = [...names.keys()].filter((n) => !basics.has(n) && by.has(n) && (!ONLY || ONLY.some((o) => n.toLowerCase().includes(o)))).sort();
fs.mkdirSync(OUT, { recursive: true });
const per = Math.ceil(list.length / CHUNKS);
for (let k = 0; k < CHUNKS; k++) {
  const lines: string[] = [];
  for (const name of list.slice(k * per, (k + 1) * per)) {
    const c = by.get(name)!;
    const def = defOf(c);
    const b = behaviourFor(def, RECORDS as unknown as CouncilRecords);
    lines.push(`### ${def.name}  [${!b ? 'no behaviour' : b.source}] (in ${names.get(name)} deck${names.get(name) === 1 ? '' : 's'})`);
    lines.push(`${def.manaCost ?? ''} · ${def.typeLine ?? ''}${def.power != null ? ` · ${def.power}/${def.toughness}` : ''}${def.loyalty ? ` · loyalty ${def.loyalty}` : ''}`);
    lines.push('TEXT:', ...(def.faces?.length ? def.faces.map((f) => `[${f.name} — ${f.typeLine}] ${f.oracleText ?? ''}`) : [def.oracleText ?? '']));
    lines.push('READING:', ...(b ? b.faces.map((f, i) => `face ${i} ${f.name}: ${JSON.stringify(f.abilities)}`) : ['(none)']), '');
  }
  if (lines.length) fs.writeFileSync(path.join(OUT, `cards-${String(k + 1).padStart(2, '0')}.md`), lines.join('\n'));
}
console.log(`${list.length} cards → ${OUT} (${CHUNKS} files)`);
