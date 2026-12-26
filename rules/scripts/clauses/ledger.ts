/**
 * The ledger of the clause pass (docs/ENGINE_CLAUSE_PASS.md): one line per deck card, one verdict per clause. No card text.
 *
 *   npx tsx rules/scripts/clauses/ledger.ts check          # every deck card and clause covered, nothing out of date
 *   npx tsx rules/scripts/clauses/ledger.ts count          # clauses per class
 *   npx tsx rules/scripts/clauses/ledger.ts seal [name…]   # after repairing a record: the entry stands for the repaired one
 *   npx tsx rules/scripts/clauses/ledger.ts take <file…>   # file the judges' answers (format: README.md)
 */
import fs from 'node:fs';
import path from 'node:path';
import type { CensusCard } from '../census/lab';
import { clausesOf, recordMark, textMark, type ClauseKind } from './split';

export const LEDGER = path.join(__dirname, '..', '..', 'data', 'clauses', 'ledger.jsonl');

/** match; a wrong result; a choice taken away; misleading text; by hand on purpose; left open with a reason (docs/ENGINE_CLAUSE_PASS.md). */
export type Verdict = 'match' | 'wrong' | 'choice' | 'text' | 'hand' | 'open';
export interface ClauseEntry {
  i: string; kind: ClauseKind;
  /** As it was found when it was first compared, and as it stands. */
  found: Verdict; now: Verdict;
  /** What does it: abilities of the record (`face.index`) or a part of the engine. */
  by: string;
  /** Own words, only where it differed or needed a closer look. */
  note?: string;
  /** The root cause it was filed under. */
  cause?: string;
}
export interface CardEntry { id: string; name: string; text: string; record: string; clauses: ClauseEntry[] }

export function readLedger(file = LEDGER): Map<string, CardEntry> {
  if (!fs.existsSync(file)) return new Map();
  return new Map(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as CardEntry).map((c) => [c.id, c]));
}
export function writeLedger(all: Map<string, CardEntry>, file = LEDGER) {
  fs.writeFileSync(file, [...all.values()].sort((a, b) => (a.name < b.name ? -1 : 1)).map((c) => JSON.stringify(c)).join('\n') + '\n');
}
/** Why a card has to be compared (again), or null. */
export function stale(e: CardEntry | undefined, c: CensusCard, faces?: unknown): string | null {
  if (!e) return 'never compared';
  if (e.text !== textMark(c.def)) return 'its text changed';
  if (e.record !== recordMark(faces ?? marked(c))) return 'its record changed';
  return null;
}
/** The behaviour the engine runs (a change of the reader or of a keyword's meaning counts too). */
export const marked = (c: CensusCard) => c.behaviour?.faces ?? [];

const CLASS: Record<string, Verdict> = { m: 'match', w: 'wrong', c: 'choice', t: 'text', h: 'hand' };
/** "0.1b m 0.1" or "0.1b c 0.1 | the player isn't asked which" under "## Card". */
export function parseJudged(text: string): Map<string, Map<string, { v: Verdict; by: string; note?: string }>> {
  const out = new Map<string, Map<string, { v: Verdict; by: string; note?: string }>>();
  let card = '';
  for (const raw of text.split('\n')) {
    const l = raw.trim(), h = l.match(/^## (.+)$/), m = l.match(/^(\d+\.\d+[a-z]?) ([mwcth]) ([^|]*)(?:\| ?(.*))?$/);
    if (h) { card = h[1].replace(/\s+\[\w+\]$/, ''); out.set(card, new Map()); } else if (m && card) out.get(card)!.set(m[1], { v: CLASS[m[2]], by: m[3].trim(), ...(m[4] ? { note: m[4].trim() } : {}) });
    else if (l) throw new Error(`can't read "${l}" (${card})`);
  }
  return out;
}

async function main() {
  const [cmd, ...files] = process.argv.slice(2);
  const { deckCards } = await import('./dossier');
  const cards = deckCards(), ledger = readLedger();
  if (cmd === 'take') {
    const byName = new Map(cards.map((c) => [c.def.name, c]));
    let bad = 0;
    for (const f of files) for (const [name, got] of parseJudged(fs.readFileSync(f, 'utf8'))) {
      const c = byName.get(name);
      if (!c) { console.log(`${f}: no deck card "${name}"`); bad++; continue; }
      const want = clausesOf(c.def), missing = want.filter((x) => !got.has(x.id)), extra = [...got.keys()].filter((k) => !want.some((x) => x.id === k));
      if (missing.length || extra.length) { console.log(`${f}: ${name}: missing ${missing.map((x) => x.id).join(' ') || '-'}, unknown ${extra.join(' ') || '-'}`); bad++; continue; }
      ledger.set(c.def.oracleId!, { id: c.def.oracleId!, name, text: textMark(c.def), record: recordMark(marked(c)), clauses: want.map((x) => { const g = got.get(x.id)!; return { i: x.id, kind: x.kind, found: g.v, now: g.v, by: g.by, ...(g.note ? { note: g.note } : {}) }; }) });
    }
    writeLedger(ledger);
    console.log(`${ledger.size} of ${cards.length} cards in the ledger${bad ? `; ${bad} refused` : ''}`);
    if (bad) process.exitCode = 1;
    return;
  }
  // A repair of the pass itself changed the record: its card is marked with the record as it stands, once its own test or scene was seen to pass.
  if (cmd === 'seal') {
    const again = cards.filter((c) => { const e = ledger.get(c.def.oracleId!); return e && stale(e, c) === 'its record changed' && (!files.length || files.includes(c.def.name)); });
    for (const c of again) ledger.set(c.def.oracleId!, { ...ledger.get(c.def.oracleId!)!, record: recordMark(marked(c)) });
    writeLedger(ledger);
    console.log(`${again.length} records marked: ${again.map((c) => c.def.name).join('; ')}`);
    return;
  }
  const todo = cards.flatMap((c) => { const w = stale(ledger.get(c.def.oracleId!), c); return w ? [`${c.def.name}: ${w}`] : []; });
  const ids = new Set(cards.map((c) => c.def.oracleId)), all = [...ledger.values()].filter((e) => ids.has(e.id)).flatMap((e) => e.clauses);
  const count = (k: 'found' | 'now') => (['match', 'wrong', 'choice', 'text', 'hand', 'open'] as const).map((v) => `${v} ${all.filter((x) => x[k] === v).length}`).join(', ');
  console.log(`${cards.length} cards, ${ledger.size} in the ledger, ${all.length} clauses\n  as found: ${count('found')}\n  now:      ${count('now')}`);
  if (cmd === 'check') { for (const l of todo) console.log(`  ${l}`); if (todo.length) process.exitCode = 1; }
}
if (process.argv[1]?.endsWith('ledger.ts')) void main();
