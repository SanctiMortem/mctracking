/**
 * Dungeons (309) for venturing: rooms, their text and where each leads, from the
 * Scryfall card text in rules.db. Writes rules/data/dungeons.json.
 *
 *   npx tsx rules/scripts/build-dungeons.ts path/to/rules.db
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const NAMES = ['Lost Mine of Phandelver', 'Dungeon of the Mad Mage', 'Tomb of Annihilation', 'Undercity'];

export interface DungeonRoom { name: string; text: string; leadsTo: string[] }
export interface Dungeon { name: string; rooms: DungeonRoom[]; /** Only "venture into Undercity" enters it (the initiative). */ undercityOnly?: true }

function parse(name: string, text: string): Dungeon {
  const rooms: DungeonRoom[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^(.+?) — (.+?)(?: \(Leads to: (.+)\))?$/);
    if (!m) continue;
    rooms.push({ name: m[1], text: m[2], leadsTo: m[3] ? m[3].split(', ') : [] });
  }
  return { name, rooms, ...(name === 'Undercity' ? { undercityOnly: true as const } : {}) };
}

const db = new DatabaseSync(process.argv[2] ?? path.join(__dirname, '..', 'data', 'generated', 'rules.db'), { readOnly: true });
const out: Dungeon[] = [];
for (const name of NAMES) {
  const row = db.prepare("SELECT oracle_text, faces FROM cards WHERE name = ? OR name LIKE ? || ' // %'").get(name, name) as { oracle_text: string | null; faces: string | null } | undefined;
  if (!row) throw new Error(`${name} not in the database`);
  const text = row.oracle_text || (JSON.parse(row.faces ?? '[]') as { name: string; oracle_text: string }[]).find((f) => f.name === name)?.oracle_text || '';
  out.push(parse(name, text));
}
fs.writeFileSync(path.join(__dirname, '..', 'data', 'dungeons.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(out.map((d) => `${d.name}: ${d.rooms.length} rooms`).join('\n'));
