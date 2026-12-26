/**
 * The dossiers of the clause pass (docs/ENGINE_CLAUSE_PASS.md): each deck card's text cut into clauses, beside its record,
 * the engine's own words for it and what a player saw when it was played. They hold card text: write them outside the repository.
 *
 *   npx tsx rules/scripts/clauses/dossier.ts --out <dir> [--batches 30] [--todo] [--only "Card|Card"]
 *
 * --todo: only cards the ledger doesn't cover, or whose text or record changed since they were compared.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Ability, Condition, Effect, ObjectSpec } from '../../behaviour/types';
import { effectsWords, conditionWords } from '../../stack/words';
import { baseOf } from '../../engine/catalog';
import RECORDS from '../../data/records.json';
import { behaviourFor, type CouncilRecords } from '../../engine/catalog';
import { COVERAGE } from '../census/report';
import type { CardReport, CensusCard } from '../census/lab';
import { appDecks, defOf, oracleCards } from '../judge-sim/decks';
import { readLedger, stale } from './ledger';
import { clausesOf, facesOf } from './split';
import { traceOf } from './trace';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };

export function deckCards(): CensusCard[] {
  const by = oracleCards(), out = new Map<string, CensusCard>();
  for (const d of appDecks()) for (const n of [...d.cards, ...d.commanders]) {
    const c = by.get(n);
    if (!c) throw new Error(`${n} is not in the card file`);
    if (out.has(c.oracle_id)) continue;
    const def = { ...defOf(c), oracleId: c.oracle_id };
    const behaviour = behaviourFor(def, RECORDS as unknown as CouncilRecords);
    out.set(c.oracle_id, { def, behaviour, source: !behaviour ? 'none' : behaviour.source === 'council' ? 'council' : 'reader' });
  }
  return [...out.values()].sort((a, b) => (a.def.name < b.def.name ? -1 : 1));
}

/** The record as it is written (keywords not spelled out). */
export const writtenFaces = (c: CensusCard) => (RECORDS as unknown as CouncilRecords)[c.def.oracleId!]?.faces ?? baseOf(c.def, {})?.faces ?? [];

function says(a: Ability): string {
  try {
    const cond = 'condition' in a && a.condition ? ` [if ${conditionWords(a.condition as Condition)}]` : '';
    return 'effects' in a && a.effects?.length ? `${effectsWords(a.effects as Effect[])}${cond}` : '';
  } catch (e) { return `(no words: ${(e as Error).message})`; }
}

export function dossierOf(c: CensusCard, route?: string[]): string {
  const { def } = c, out: string[] = [];
  out.push(`## ${def.name}  [${c.source}]`);
  facesOf(def).forEach((f, i) => out.push(`face ${i}: ${f.name} — ${f.typeLine}${i === 0 ? ` ${def.manaCost ?? ''}${def.power != null ? ` ${def.power}/${def.toughness}` : ''}${def.loyalty ? ` loyalty ${def.loyalty}` : ''}` : def.faces?.[i] ? ` ${def.faces[i].manaCost ?? ''}${def.faces[i].power != null ? ` ${def.faces[i].power}/${def.faces[i].toughness}` : ''}${def.faces[i].loyalty ? ` loyalty ${def.faces[i].loyalty}` : ''}` : ''}`));
  out.push('CLAUSES');
  for (const x of clausesOf(def)) out.push(`${x.id} (${x.kind}${x.choices.length ? `; ${x.choices.join(', ')}` : ''}) ${x.text}`);
  out.push('RECORD');
  writtenFaces(c).forEach((f, i) => f.abilities.forEach((a, j) => { out.push(`${i}.${j} ${JSON.stringify(a)}`); const w = says(a); if (w) out.push(`    says: ${w}`); }));
  const t = traceOf(c, route);
  if (t.length) out.push('PLAYED', ...(t.length > 70 ? [...t.slice(0, 70), `… ${t.length - 70} more lines`] : t));
  return `${out.join('\n')}\n`;
}

/** The same work in three processes (the most this machine is given), every third card each. */
async function shared(cards: CensusCard[], routes: Map<string, string[] | undefined>): Promise<string[]> {
  const part = opt('part');
  if (part) { const [k, file] = part.split('@'); fs.writeFileSync(file, JSON.stringify(cards.map((c, i) => (i % 3 === Number(k) ? dossierOf(c, routes.get(c.def.id)) : null)))); return []; }
  if (cards.length < 30) return cards.map((c) => dossierOf(c, routes.get(c.def.id)));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dossier-')), files = [0, 1, 2].map((k) => path.join(tmp, `${k}.json`));
  await Promise.all(files.map((f, k) => new Promise<void>((ok, no) => spawn(process.execPath, [...process.execArgv, __filename, ...args, '--part', `${k}@${f}`], { stdio: 'inherit' }).on('exit', (code) => (code ? no(new Error(`part ${k} failed`)) : ok())))));
  const parts = files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as (string | null)[]);
  fs.rmSync(tmp, { recursive: true });
  return cards.map((_, i) => parts[i % 3][i]!);
}

async function main() {
  const dir = opt('out');
  if (!dir) throw new Error('--out <dir> (outside the repository: the dossiers hold card text)');
  const routes = new Map((JSON.parse(fs.readFileSync(COVERAGE, 'utf8')) as CardReport[]).map((r) => [r.id, r.route]));
  const only = opt('only')?.split('|').map((s) => s.trim().toLowerCase()), ledger = readLedger();
  const cards = deckCards().filter((c) => (!only || only.some((o) => c.def.name.toLowerCase().includes(o))) && (!args.includes('--todo') || stale(ledger.get(c.def.oracleId!), c)));
  fs.mkdirSync(dir, { recursive: true });
  const texts = await shared(cards, routes);
  if (opt('part')) return;
  // Batches of about the same length, cards in order.
  const n = Math.min(Number(opt('batches') ?? 30), cards.length), per = texts.reduce((a, x) => a + x.length, 0) / n;
  let k = 1, size = 0, now: string[] = [];
  const flush = () => { if (now.length) fs.writeFileSync(path.join(dir, `batch-${String(k++).padStart(2, '0')}.md`), now.join('\n')); now = []; };
  for (const x of texts) { now.push(x); size += x.length; if (size >= per * k) flush(); }
  flush();
  console.log(`${cards.length} cards, ${texts.reduce((a, x) => a + x.length, 0)} characters → ${dir}`);
}
if (process.argv[1]?.endsWith('dossier.ts')) void main();
