/**
 * The log of one solo game against the computer: what it looks like. Pure (no files, no React), so the phone writes
 * it (soloLog.ts) and a script on a computer replays it (rules/scripts/solo-log/replay.ts).
 *
 * One JSON object per line. The first is the header: the decks as they sat down (or, for a game whose beginning
 * wasn't recorded, the table as it stood). Then one line per thing that happened, in order:
 *
 *   ev    table events applied as they are (the deal, mulligans, moves the engine wasn't asked about)
 *   do    an action the rules engine took, with the seed of its shuffles and dice when it used any
 *   no    an action refused, with the words the player read
 *   undo  the player took the last step back
 *   note  something worth knowing (the computer threw, the watchdog, …)
 *   cards a fingerprint of what the phone knew about each card (its rules record)
 *   resume / cut   the table carries on from here (the app was reopened; the log's older part was dropped)
 *
 * The starting table plus the actions rebuild the game. To notice (and get over) an engine that has changed since,
 * each line carries a short fingerprint of the table after it, and a `key` now and then: the exact table, as the
 * difference from the last key (or from the start).
 *
 * It holds BOTH players' hands and libraries: only for a game that lives whole on this phone. Never a table game's.
 */
import { createTable } from '@/game/core';
import type { CardDef, SeatId, TableDeck, TableEvent, TableState } from '@/game/types';
import type { Considered, StayedHome } from '@/rules/ai/types';
import type { GamePlan } from '@/rules/ai/plan';
import type { RulesAction } from '@/rules/engine/live';

export const LOG_KIND = 'sliver-solo-log';
export const LOG_VERSION = 1;

export interface LogHeader {
  kind: typeof LOG_KIND;
  v: typeof LOG_VERSION;
  id: string;
  startedAt: string;
  /** The app that played it: version, runtime, over-the-air update id. */
  app: Record<string, string>;
  seats: { name: string; deck: TableDeck }[];
  /** The beginning wasn't recorded (a game saved before there were logs): the table the log starts from. */
  table?: TableState;
  /** The computer's Smart AI plan, when it plays one. */
  plan?: GamePlan | null;
}

/** Who did it: the player or the computer. */
export type Who = 'you' | 'ai';

/** `from` 'start': the difference from the header's table; 'last': from the key before it in the log. */
export interface Key { from: 'start' | 'last'; diff: Patch | null }

export interface LogEntry {
  k: 'ev' | 'do' | 'no' | 'undo' | 'note' | 'cards' | 'resume' | 'cut';
  /** Seconds since the log began. */
  at?: number;
  /** Turn and step it happened in. */
  t?: number;
  st?: string;
  by?: Who;
  /** do, no: the action. */
  a?: RulesAction;
  /** ev: the events. do: only when the phone's clock cut the step short (its action, done again, would go further). */
  ev?: TableEvent[];
  /** Seed of the shuffles and dice this step made (rngOf), when it made any. */
  seed?: number;
  /** Milliseconds the phone took: the engine's step, and for the computer deciding too. */
  ms?: number;
  /** The computer's reason; a note's words. */
  why?: string;
  /** What the computer weighed. */
  considered?: Considered[];
  /** The creatures it left at home in an attack, or held until main 2, and why. */
  stayedHome?: StayedHome[];
  /** Actions of the computer the engine refused on the way to this one. */
  refusals?: { action: RulesAction; error: string }[];
  /** no: the engine's words. */
  error?: string;
  /** What the engine said after it (left to the players, automatic passing paused…). */
  said?: string[];
  /** The engine gave up on this step. */
  stuck?: string;
  /** Fingerprint of the table after it. */
  fp?: string;
  key?: Key;
  /** cards: what the phone knew of each card, by def id. */
  cards?: Record<string, string>;
}

// ─── Fingerprints ─────────────────────────────────────────────────────────────

/** FNV-1a, 32 bits, in base 36: short and quick, not secure. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

interface SnapLike {
  stack?: { priority?: number | null; items?: { text?: string }[] };
  pending?: { kind?: string; seat?: number; text?: string };
  stuck?: { what: string };
  recent?: string[];
}
export const snapLike = (s: TableState) => s.rules as unknown as SnapLike | undefined;

/** The table in a few characters: zones in order, life, what's on the battlefield, and who the engine waits on. */
export function fingerprint(s: TableState): string {
  const parts: string[] = [`${s.seq}|${s.turn}|${s.step ?? s.phase}|${s.activeSeat}|${s.nextIid}`];
  for (const p of s.players) {
    parts.push(`${p.life},${p.poison},${p.lost ?? ''},${p.kept},${p.toBottom}`);
    for (const z of Object.keys(p.zones).sort()) parts.push(`${z}:${(p.zones as Record<string, string[] | undefined>)[z]?.join(',') ?? ''}`);
    for (const iid of p.zones.battlefield) {
      const c = s.cards[iid];
      if (!c) continue;
      const counters = Object.keys(c.counters).filter((k) => c.counters[k]).sort().map((k) => `${k}${c.counters[k]}`).join('.');
      parts.push(`${iid}${c.tapped ? 't' : ''}${c.faceDown ? 'd' : ''}${c.faceIndex}${c.controller}${c.attachedTo ?? ''}${counters}`);
    }
  }
  const r = snapLike(s);
  if (r) parts.push(`${r.stack?.priority ?? '-'}|${r.stack?.items?.map((i) => i.text ?? '').join('/') ?? ''}|${r.pending ? `${r.pending.kind},${r.pending.seat},${r.pending.text}` : ''}|${r.stuck ? 'stuck' : ''}`);
  return hashText(parts.join(';'));
}

// ─── Without pictures ─────────────────────────────────────────────────────────

const bareDefs = new WeakMap<CardDef, CardDef>();
function bareDef(d: CardDef): CardDef {
  let b = bareDefs.get(d);
  if (!b) {
    b = { ...d, imageNormal: null, imageSmall: null, faces: d.faces ? d.faces.map((f) => ({ ...f, imageNormal: null, imageSmall: null })) : d.faces };
    bareDefs.set(d, b);
  }
  return b;
}
/** The table without its cards' picture addresses (long, and nothing to do with the game). */
export function bare(s: TableState): TableState {
  const defs: Record<string, CardDef> = {};
  for (const k of Object.keys(s.defs)) defs[k] = bareDef(s.defs[k]);
  return { ...s, defs };
}
export const bareDeck = (d: TableDeck): TableDeck => ({ deckId: '', name: d.name, commanders: d.commanders.map(bareDef), library: d.library.map((l) => ({ def: bareDef(l.def), quantity: l.quantity })) });

/** The table the log starts from. */
export const startOf = (h: LogHeader): TableState => h.table ?? createTable(h.seats.map((s) => ({ name: s.name, deck: s.deck })));

// ─── Differences between two tables ───────────────────────────────────────────

/** `=`: replaced. `{`: an object's changed keys, and the ones gone. `[`: a list, `del` items at `from` replaced by these. `#`: a list, changed in place. */
export type Patch =
  | ['=', unknown]
  | ['{', Record<string, Patch>, string[]?]
  | ['[', number, number, unknown[]]
  | ['#', Record<string, Patch>];

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Whether `diff` would find nothing, without making the difference (a list inside a list inside a list… was worked out three times at each level). */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  for (const k of Object.keys(b)) if (b[k] !== undefined && (a[k] === undefined || !same(a[k], b[k]))) return false;
  for (const k of Object.keys(a)) if (a[k] !== undefined && b[k] === undefined) return false;
  return true;
}

/** What turns `a` into `b`, or null when they are the same. A field set to undefined counts as absent (as in JSON). */
export function diff(a: unknown, b: unknown): Patch | null {
  if (a === b) return null;
  if (Array.isArray(a) && Array.isArray(b)) {
    let from = 0;
    while (from < a.length && from < b.length && same(a[from], b[from])) from++;
    let end = 0;
    while (end < a.length - from && end < b.length - from && same(a[a.length - 1 - end], b[b.length - 1 - end])) end++;
    const del = a.length - from - end;
    const add = b.length - from - end;
    if (!del && !add) return null;
    if (del === add && isObj(a[from]) && isObj(b[from])) {
      const at: Record<string, Patch> = {};
      for (let i = from; i < from + del; i++) { const d = diff(a[i], b[i]); if (d) at[i] = d; }
      return ['#', at];
    }
    return ['[', from, del, b.slice(from, from + add)];
  }
  if (isObj(a) && isObj(b)) {
    const set: Record<string, Patch> = {};
    const gone: string[] = [];
    let n = 0;
    for (const k of Object.keys(b)) {
      if (b[k] === undefined) continue;
      const d: Patch | null = a[k] === undefined ? ['=', b[k]] : diff(a[k], b[k]);
      if (d) { set[k] = d; n++; }
    }
    for (const k of Object.keys(a)) if (a[k] !== undefined && b[k] === undefined) gone.push(k);
    if (!n && !gone.length) return null;
    return gone.length ? ['{', set, gone] : ['{', set];
  }
  return ['=', b === undefined ? null : b];
}

/** `a` with the difference applied (a new object; `a` stays as it was). */
export function patched(a: unknown, p: Patch | null): unknown {
  if (!p) return a;
  switch (p[0]) {
    case '=': return p[1];
    case '[': { const list = a as unknown[]; return [...list.slice(0, p[1]), ...p[3], ...list.slice(p[1] + p[2])]; }
    case '#': { const out = [...(a as unknown[])]; for (const k of Object.keys(p[1])) out[Number(k)] = patched(out[Number(k)], p[1][k]); return out; }
    case '{': {
      const out = { ...(a as Record<string, unknown>) };
      for (const k of Object.keys(p[1])) out[k] = patched(out[k], p[1][k]);
      for (const k of p[2] ?? []) delete out[k];
      return out;
    }
  }
}

/** Where two tables differ, as paths ("players.1.life"), the first few. */
export function diffPaths(p: Patch | null, max = 6, path = ''): string[] {
  if (!p) return [];
  if (p[0] === '{' || p[0] === '#') {
    const out: string[] = [];
    for (const k of Object.keys(p[1])) { if (out.length >= max) break; out.push(...diffPaths(p[1][k], max - out.length, path ? `${path}.${k}` : k)); }
    if (p[0] === '{') for (const k of p[2] ?? []) if (out.length < max) out.push(`${path ? `${path}.` : ''}${k} (gone)`);
    return out;
  }
  return [path || 'everything'];
}

// ─── Text ─────────────────────────────────────────────────────────────────────

export const lineOf = (x: LogHeader | LogEntry) => `${JSON.stringify(x)}\n`;

export interface SoloLog { header: LogHeader; entries: LogEntry[]; /** Line numbers that couldn't be read (the phone stopped while writing one): left out. */ unreadable: number[] }

/** Read a log back. Throws, saying why, when it isn't one. */
export function parseLog(text: string): SoloLog {
  const lines = text.split('\n').filter((l) => l.trim());
  let header: LogHeader;
  try { header = JSON.parse(lines[0] ?? '') as LogHeader; } catch { throw new Error('Not a solo game log: the first line is not its header'); }
  if (header?.kind !== LOG_KIND) throw new Error('Not a solo game log');
  if (header.v !== LOG_VERSION) throw new Error(`A solo game log of version ${header.v}; this reads version ${LOG_VERSION}`);
  const entries: LogEntry[] = [];
  const unreadable: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    try { entries.push(JSON.parse(lines[i]) as LogEntry); } catch { unreadable.push(i + 1); }
  }
  return { header, entries, unreadable };
}

/** Which seat the computer plays. */
export const COMPUTER_SEAT: SeatId = 1;
