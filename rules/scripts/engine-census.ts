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

/** Work out these cards, `n` processes at a time, one card handed out as soon as one is done (the slow ones don't pile up). */
async function runAll(cards: CensusCard[], n: number, onDone: (r: CardReport) => void): Promise<CardReport[]> {
  const out: CardReport[] = [], queue = [...cards];
  await Promise.all(Array.from({ length: n }, () => new Promise<void>((ok, no) => {
    const p = fork(__filename, ['--worker'], { execArgv: process.execArgv, stdio: 'inherit' });
    const next = () => { const c = queue.shift(); if (c) p.send(c); else { p.disconnect(); ok(); } };
    p.on('message', (r: CardReport | 'ready') => { if (r !== 'ready') { out.push(r); onDone(r); } next(); });
    p.on('exit', (code) => (code ? no(new Error('a census process failed')) : ok()));
  })));
  return out;
}

const ORDER = ['full', 'by_hand', 'refused', 'unseen', 'unread', 'crash'] as const;

async function main() {
  if (args.includes('--worker')) {
    process.on('message', (c: CensusCard) => {
      let r: CardReport;
      try { r = runCard(c); } catch (e) { r = { name: c.def.name, id: c.def.id, source: c.source, cls: 'crash', abilities: [], notes: [`the lab itself failed: ${(e as Error).message}`], steps: 0 }; }
      process.send!(r);
    });
    process.send!('ready');
    return;
  }
  const all = deckCards();
  let cards = [...all.values()].sort((a, b) => a.def.name.localeCompare(b.def.name));
  const only = opt('only')?.split('|').map((s) => s.trim().toLowerCase());
  if (only) { for (const c of cards.filter((x) => only.some((o) => x.def.name.toLowerCase().includes(o)))) console.log(show(runCard(c))); return; }
  // `--again earlier.json`: only the cards that weren't full there; the rest is taken over as it stood.
  const earlier = opt('again') ? (JSON.parse(fs.readFileSync(opt('again')!, 'utf8')) as CardReport[]).filter((r) => r.cls === 'full' && all.has(r.id)) : [];
  const known = new Set(earlier.map((r) => r.id));
  cards = cards.filter((c) => !known.has(c.def.id));
  const out = opt('json') ?? 'census.json', started = Date.now();
  let done = 0;
  const fresh = await runAll(cards, Number(opt('jobs') ?? 3), () => { if (++done % 100 === 0) console.log(`${done}/${cards.length} (${Math.round((Date.now() - started) / 1000)} s)`); });
  const reports = [...earlier, ...fresh].sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(out, JSON.stringify(reports, null, 1));
  console.log(`${reports.length} cards: ${ORDER.map((c) => `${reports.filter((r) => r.cls === c).length} ${c}`).join(', ')}`);
}
void main();
