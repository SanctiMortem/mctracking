/**
 * Engine coverage census: every distinct card of the app's decks, every ability of it, seen working or not
 * (rules/scripts/census/lab.ts). Runs in up to three processes at once.
 *
 *   npx tsx rules/scripts/engine-census.ts --json out.json           # every deck card
 *   npx tsx rules/scripts/engine-census.ts --only "Rancor|Sun Titan"  # some cards, printed in full
 */
import { fork } from 'node:child_process';
import fs from 'node:fs';
import RECORDS from '../data/records.json';
import { behaviourFor, type CouncilRecords } from '../engine/catalog';
import { runCard, type CardReport, type CensusCard } from './census/lab';
import { appDecks, defOf, oracleCards } from './judge-sim/decks';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };

/** Every distinct card, by oracle id (a deck may list a double-faced card by its front name). */
export function deckCards(): Map<string, CensusCard> {
  const by = oracleCards(), out = new Map<string, CensusCard>();
  for (const d of appDecks()) for (const n of [...d.cards, ...d.commanders]) {
    const c = by.get(n);
    if (!c) throw new Error(`${n} is not in the card file`);
    const def = { ...defOf(c), oracleId: c.oracle_id };
    if (out.has(def.id)) continue;
    const behaviour = behaviourFor(def, RECORDS as unknown as CouncilRecords);
    out.set(def.id, { def, behaviour, source: !behaviour ? 'none' : behaviour.source === 'council' ? 'council' : 'reader' });
  }
  return out;
}

const show = (r: CardReport) => `${r.name} [${r.source}] ${r.cls} (${r.steps} steps)${r.notes.map((n) => `\n  note ${n}`).join('')}${r.abilities.map((a) => `\n  ${a.key} ${a.what} — ${a.cls}${a.seen ? ` @ ${a.seen}` : ''}${a.why ? `: ${a.why}` : ''}${a.notReached ? ` [not reached: ${a.notReached.join(', ')}]` : ''}`).join('')}`;

async function main() {
  const shard = opt('shard');
  const cards = [...deckCards().values()].sort((a, b) => a.def.name.localeCompare(b.def.name));
  const only = opt('only')?.split('|').map((s) => s.trim().toLowerCase());
  if (only) { for (const c of cards.filter((x) => only.some((o) => x.def.name.toLowerCase().includes(o)))) console.log(show(runCard(c))); return; }
  if (shard) {
    const [i, n] = shard.split('/').map(Number);
    fs.writeFileSync(opt('json')!, JSON.stringify(cards.filter((_, k) => k % n === i).map(runCard)));
    return;
  }
  const n = Number(opt('jobs') ?? 3), out = opt('json') ?? 'census.json';
  await Promise.all(Array.from({ length: n }, (_, i) => new Promise<void>((ok, no) => {
    const p = fork(__filename, ['--shard', `${i}/${n}`, '--json', `${out}.${i}`], { execArgv: process.execArgv, stdio: 'inherit' });
    p.on('exit', (code) => (code ? no(new Error(`shard ${i} failed`)) : ok()));
  })));
  const reports = Array.from({ length: n }, (_, i) => { const f = `${out}.${i}`; const r = JSON.parse(fs.readFileSync(f, 'utf8')) as CardReport[]; fs.unlinkSync(f); return r; }).flat().sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(out, JSON.stringify(reports, null, 1));
  const count = (c: string) => reports.filter((r) => r.cls === c).length;
  console.log(`${reports.length} cards: ${['full', 'by_hand', 'refused', 'unseen', 'unread', 'crash'].map((c) => `${count(c)} ${c}`).join(', ')}`);
}
void main();
