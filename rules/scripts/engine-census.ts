/**
 * Engine coverage census: every distinct card of the app's decks, every ability of it, seen working or not
 * (rules/scripts/census/lab.ts). Runs in up to three processes at once.
 *
 *   npx tsx rules/scripts/engine-census.ts --write                    # every deck card; writes docs/ENGINE_COVERAGE.md and rules/data/census/
 *   npx tsx rules/scripts/engine-census.ts --json out.json           # every deck card, to a file
 *   npx tsx rules/scripts/engine-census.ts --json out.json --stubs   # … from the committed cards (no card text), as the guard runs it
 *   npx tsx rules/scripts/engine-census.ts --again out.json --json out.json  # only the ones that weren't full
 *   npx tsx rules/scripts/engine-census.ts --only "Rancor|Sun Titan"  # some cards, printed in full
 */
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import RECORDS from '../data/records.json';
import { baseOf as readingOf, behaviourFor, type CouncilRecords } from '../engine/catalog';
import { CENSUS_DIR, DECK_CARDS, censusCard, committed, type DeckFile } from './census/deckFile';
import { COVERAGE, countOf, deckRows, reasonsOf, writeReport, type Before } from './census/report';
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

/** The decks by the oracle ids of their cards. */
const baseOf = (def: CensusCard['def']) => readingOf(def, {});
function deckIds() {
  const by = oracleCards();
  return appDecks().map((d) => ({ commanders: d.commanders, cards: [...new Set([...d.cards, ...d.commanders].map((n) => by.get(n)!.oracle_id))] }));
}
const readAt = () => (JSON.parse(fs.readFileSync(process.env.APP_DECKS ?? path.join(__dirname, '..', 'data', 'generated', 'app-decks.json'), 'utf8')) as { readAt: string }).readAt;

/** Keep these results as the "before" column (`--before out.json --label "25 Dec, 8560ddc2"`). */
function keepBefore(reports: CardReport[], label: string) {
  const by = new Map(reports.map((r) => [r.id, r]));
  const before: Before = { when: label, cards: reports.length, counts: countOf(reports), decks: deckRows(deckIds(), by).map(({ commanders, cards, full }) => ({ commanders, cards, full })), notFull: reports.filter((r) => r.cls !== 'full').map((r) => ({ name: r.name, cls: r.cls, why: reasonsOf(r).join('; ').slice(0, 300) })) };
  fs.writeFileSync(path.join(CENSUS_DIR, 'before.json'), JSON.stringify(before, null, 1));
}

/** The committed cards, the results by card, and the document. */
function write(all: Map<string, CensusCard>, reports: CardReport[]) {
  const cards = [...all.values()].sort((a, b) => a.def.id.localeCompare(b.def.id)).map((c) => committed(c, baseOf(c.def)));
  const file: DeckFile = { readAt: readAt(), cards };
  fs.writeFileSync(DECK_CARDS, `{"readAt":${JSON.stringify(file.readAt)},"cards":[\n${cards.map((c) => JSON.stringify(c)).join(',\n')}\n]}\n`);
  fs.writeFileSync(COVERAGE, `[\n${reports.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
  writeReport(file.readAt, deckIds(), reports);
}

const ORDER = ['full', 'by_hand', 'refused', 'unseen', 'unread', 'crash'] as const;

async function main() {
  if (args.includes('--worker')) {
    process.on('message', (c: CensusCard) => {
      let r: CardReport;
      const began = Date.now();
      try { r = runCard(c); } catch (e) { r = { name: c.def.name, id: c.def.id, source: c.source, cls: 'crash', abilities: [], notes: [`the lab itself failed: ${(e as Error).message}`], steps: 0 }; }
      process.send!({ ...r, ms: Date.now() - began });
    });
    process.send!('ready');
    return;
  }
  if (opt('before')) { keepBefore(JSON.parse(fs.readFileSync(opt('before')!, 'utf8')) as CardReport[], opt('label') ?? ''); return; }
  const all = args.includes('--stubs') ? new Map((JSON.parse(fs.readFileSync(DECK_CARDS, 'utf8')) as DeckFile).cards.map((c) => [c.def.id, censusCard(c)])) : deckCards();
  let cards = [...all.values()].sort((a, b) => a.def.name.localeCompare(b.def.name));
  const only = opt('only')?.split('|').map((s) => s.trim().toLowerCase());
  if (only) { for (const c of cards.filter((x) => only.some((o) => x.def.name.toLowerCase().includes(o)))) console.log(show(runCard(c))); return; }
  // `--again earlier.json`: only the cards that weren't full there; the rest is taken over as it stood.
  const earlier = opt('again') ? (JSON.parse(fs.readFileSync(opt('again')!, 'utf8')) as CardReport[]).filter((r) => r.cls === 'full' && all.has(r.id)) : [];
  const known = new Set(earlier.map((r) => r.id));
  cards = cards.filter((c) => !known.has(c.def.id));
  const out = opt('json') ?? 'census.json', started = Date.now();
  let done = 0;
  const fresh = await runAll(cards, Number(opt('jobs') ?? 3), (r) => { if (r.ms! > 15000) console.log(`slow: ${r.name}, ${Math.round(r.ms! / 1000)} s`); delete r.ms; if (++done % 100 === 0) console.log(`${done}/${cards.length} (${Math.round((Date.now() - started) / 1000)} s)`); });
  const reports = [...earlier, ...fresh].sort((a, b) => a.name.localeCompare(b.name));
  if (opt('json')) fs.writeFileSync(out, JSON.stringify(reports, null, 1));
  if (args.includes('--write')) write(all, reports);
  console.log(`${reports.length} cards: ${ORDER.map((c) => `${reports.filter((r) => r.cls === c).length} ${c}`).join(', ')}`);
}
void main();
