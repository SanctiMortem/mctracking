/**
 * The replay library: recorded games and scenes the engine must play again step by step to the very same table
 * (__tests__/fixtures/replay, docs/ENGINE_STABILITY.md). Each is a solo game log (components/table/soloLogFormat.ts),
 * two or four seats, compressed. This file reads and writes them; record.ts plays them, replay-library.ts is the command.
 *
 * What a card is and does is kept with the library, as it was the day it was recorded (`cards.json.gz`), so the library
 * tests the engine: a card's record can be corrected without a word from here. No card text is in it: `bones` keeps
 * only the few marks the engine looks for in a card's words.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { createTable } from '@/game/core';
import type { CardDef, TableState } from '@/game/types';
import { LOG_KIND, LOG_VERSION, type LogEntry, type SoloLog } from '@/components/table/soloLogFormat';
import { buildCatalog } from '@/rules/engine/catalog';
import { identityOf } from '@/rules/engine/identity';
import type { BehaviourOf } from '@/rules/engine/run';
import type { CardBehaviour } from '@/rules/behaviour/types';

export const LIBRARY = path.join(process.cwd(), '__tests__/fixtures/replay');

/** A card as the library keeps it. */
export interface KeptCard { def: CardDef; behaviour: CardBehaviour | null }
export type Cards = Record<string, KeptCard>;

/** A game as its file has it: the decks by card id. */
export interface GameHead { name: string; seed: number; about: string; seats: { name: string; commanders: string[]; library: [string, number][] }[]; /** A scene: the table it starts from, instead of decks. Its cards are in it. */ table?: TableState; behaviours?: Record<string, CardBehaviour> }
export interface Game { head: GameHead; entries: LogEntry[] }

/** The marks in a card's words that the engine reads itself (its record says the rest). Nothing else of the text is kept. */
export function bones(text: string | null | undefined): string | null {
  if (!text) return null;
  const half = (t: string) => {
    const out: string[] = [];
    let mode = 0;
    for (const line of t.split('\n')) {
      if (/^\s*[•●]/.test(line)) { out.push(`• mode ${++mode}`); continue; }
      const spree = line.match(/^\s*\+\s*((?:\{[^}]+\})+)/);
      if (spree) { out.push(`+ ${spree[1]} — mode ${++mode}`); continue; }
      const at = line.match(/^(\d+)\+ \|/);
      if (at) { out.push(`${at[1]}+ |`); continue; }
      if (/^station\b/i.test(line)) { const n = line.match(/creature at (\d+)\+/i); out.push(n ? `Station (creature at ${n[1]}+)` : 'Station'); continue; }
      for (const [re, word] of MARKS) { const m = line.match(re); if (m) out.push(word.replace('#', m[1] ?? '')); }
    }
    return [...new Set(out)].join('\n');
  };
  const parts = text.split(/\n\/\/\n/).map(half);
  return parts.some(Boolean) ? parts.join('\n//\n') : null;
}
const MARKS: [RegExp, string][] = [
  [/^flash\b/i, 'Flash'], [/^ascend\b/i, 'Ascend'], [/\btoxic (\d+)/i, 'Toxic #'], [/\bhideaway (\d+)/i, 'Hideaway #'], [/\bprepared\b/i, 'Prepared'],
  [/\bX can(?:'|’)t be 0\b/i, "X can't be 0"], [/any player may activate/i, 'Any player may activate'], [/from your hand: add\b/i, 'From your hand: Add'],
  [/activate the loyalty abilities of planeswalkers you control twice each turn/i, 'Activate the loyalty abilities of planeswalkers you control twice each turn'],
];

/** A card without its words and pictures. */
export function keptDef(d: CardDef): CardDef {
  return {
    ...d, oracleText: bones(d.oracleText), imageNormal: null, imageSmall: null,
    faces: d.faces?.map((f) => ({ ...f, oracleText: bones(f.oracleText), imageNormal: null, imageSmall: null })) ?? null,
    colorIdentity: d.colorIdentity ?? identityOf(d),
  };
}

const pack = (x: string) => zlib.gzipSync(Buffer.from(x, 'utf8'), { level: 9 });
const unpack = (file: string) => zlib.gunzipSync(fs.readFileSync(file)).toString('utf8');

export const readCards = (dir = LIBRARY): Cards => { const f = path.join(dir, 'cards.json.gz'); return fs.existsSync(f) ? JSON.parse(unpack(f)) as Cards : {}; };
export function writeCards(cards: Cards, dir = LIBRARY): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'cards.json.gz'), pack(JSON.stringify(Object.fromEntries(Object.entries(cards).sort(([a], [b]) => (a < b ? -1 : 1))))));
}
/** Files: one game each, or the hand-made scenes together. A line with `seats` begins a game. */
export const files = (dir = LIBRARY): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl.gz')).sort() : []);
export function readFile(file: string, dir = LIBRARY): Game[] {
  const out: Game[] = [];
  for (const l of unpack(path.join(dir, file)).split('\n')) {
    if (!l) continue;
    const x = JSON.parse(l) as GameHead | LogEntry;
    if ('seats' in x) out.push({ head: x, entries: [] }); else out[out.length - 1].entries.push(x);
  }
  return out;
}
export function writeFile(file: string, games: Game[], dir = LIBRARY): number {
  fs.mkdirSync(dir, { recursive: true });
  const data = pack(games.flatMap((g) => [g.head, ...g.entries]).map((x) => JSON.stringify(x)).join('\n'));
  fs.writeFileSync(path.join(dir, file), data);
  return data.length;
}
export const fileOf = (name: string) => `${name}.jsonl.gz`;

/** The table a game starts from. More than two seats: cards get new ids on their way to a hidden zone, as at a shared table. */
export function startTable(head: GameHead, cards: Cards): TableState {
  if (head.table) return head.table;
  const def = (id: string) => { const c = cards[id]; if (!c) throw new Error(`${head.name}: card ${id} isn't in cards.json.gz`); return c.def; };
  const t = createTable(head.seats.map((s) => ({ name: s.name, deck: { deckId: '', name: s.name, commanders: s.commanders.map(def), library: s.library.map(([id, quantity]) => ({ def: def(id), quantity })) } })));
  if (head.seats.length > 2) t.hiddenIds = true;
  return t;
}
/** As a log the replayer reads (rules/scripts/solo-log/replay.ts). */
export const logOf = (g: Game, cards: Cards): SoloLog => ({ header: { kind: LOG_KIND, v: LOG_VERSION, id: g.head.name, startedAt: '', app: {}, seats: [], table: startTable(g.head, cards) }, entries: g.entries, unreadable: [] });

const plain = buildCatalog([], {}).behaviourOf;
/** What the cards do, as the library keeps it (tokens as the engine itself knows them). */
export const behaviourOfGame = (g: Game, cards: Cards): BehaviourOf => (id) => g.head.behaviours?.[id] ?? (id in cards ? cards[id].behaviour : plain(id));
