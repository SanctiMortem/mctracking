/**
 * One audited interaction, played alone on the engine as it is now (docs/ENGINE_ANSWER_KEY.md): the lines of its transcript,
 * each with the table as it stood when the line was written, every question as the engine asked it, and what was refused.
 * The lines of play are the round's own (rules/scripts/audit/rounds/), found by the item's id.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import { charsFor, type Chars } from '../../engine/characteristics';
import { snapshotOf, type RulesAction, type RulesSnapshot } from '../../engine/live';
import type { Question } from '../../stack/resolve';
import { stageWatch, type Stage } from '../audit/stage';
import { leansOnPause, withPause } from './damagePause';

export interface Line { text: string; t: TableState | null; stage: Stage | null }
export interface Asked { line: number; seat: SeatId; q: Question; t: TableState; stage: Stage; /** What was answered, in the transcript's words. */ answer?: string }
export interface Action { line: number; words: string; refused?: string }
/** One play as the engine made it: what the general facts read (general.ts). */
export interface PlayedStep { line: number; words: string; stage: Stage; before: TableState; action: RulesAction; events: TableEvent[]; after: TableState }
export interface OnStack { line: number; id: string; words: string }
export interface Trace {
  id: string; lines: Line[]; asked: Asked[]; actions: Action[]; steps: PlayedStep[];
  /** Every item that was ever on the stack, once, as it stood when first seen with its targets. */
  stacked: OnStack[];
  /** Script errors, crashes and stops of the engine: an item with one of these is not answered at all. */
  broken: string[];
  /** What the script wanted to pick and wasn't offered: often the very refusal a fact is about, else a scene that no longer sets up. */
  unready: string[];
}

const ROUNDS = path.join(__dirname, '..', 'audit', 'rounds');
const scenes = new Map<string, () => void>(), loaded = new Set<string>();
const files = () => fs.readdirSync(ROUNDS).filter((f) => /^r\d+-.*\.ts$/.test(f)).sort();
/** The script files of a round ("r6-a.ts" …). */
export const filesOf = (round: number) => files().filter((f) => f.startsWith(`r${round}-`));

function load(file: string): string[] {
  const got: string[] = [];
  if (loaded.has(file)) return got;
  loaded.add(file);
  const print = console.log;
  stageWatch.collect = (s) => { for (const [id, f] of Object.entries(s)) { scenes.set(id, f); got.push(id); } };
  console.log = () => {};
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  try { require(path.join(ROUNDS, file)); } finally { console.log = print; delete stageWatch.collect; }
  return got;
}
export const fileOf = (id: string) => { const r = filesOf(Number(id.match(/^R(\d+)[a-z]?-/)?.[1])); return r.find((f) => new RegExp(`['"]${id}['"]\\s*(\\(|:)`).test(fs.readFileSync(path.join(ROUNDS, f), 'utf8'))); };

export const snap = (l: { t: TableState | null }): RulesSnapshot | null => (l.t ? snapshotOf(l.t) : null);
export const nameIn = (t: TableState, iid: string) => t.defs[t.cards[iid]?.defId ?? '']?.name ?? iid;
/** A permanent's characteristics as they were at that line. */
export function charsAt(t: TableState, stage: Stage, iid: string): Chars | null {
  const s = snapshotOf(t);
  return s ? charsFor({ table: t, overlay: s.overlay }, stage.behaviourOf)(iid) : null;
}
const stackWords = (t: TableState, i: RulesSnapshot['stack']['items'][number], all: RulesSnapshot['stack']['items']) => {
  const ts = Object.values(i.targets ?? {}).flat() as unknown as Record<string, never>[];
  const aim = ts.map((x) => ('iid' in x ? nameIn(t, x.iid) : 'seat' in x ? t.players[x.seat]?.name : all.find((y) => y.id === x.stackId)?.source.name ?? '?'));
  return `${i.source.name} [${t.players[i.controller]?.name}]: ${i.kind}: ${i.text.replace(/ → .*$/, '')}${aim.length ? ` → ${aim.join(', ')}` : ''}`;
};
export const stackAt = (t: TableState): string[] => { const s = snapshotOf(t); return s ? s.stack.items.map((i) => stackWords(t, i, s.stack.items)) : []; };

const aims = (w: string) => (w.includes(' → ') ? w.split(' → ')[1].split(', ').length : 0);

/** `pause`: with the stop right before damage nobody divides, for the few scripts that lean on it (damagePause.ts). */
export function playItem(id: string, pause = leansOnPause(id)): Trace {
  if (!scenes.has(id)) { const f = fileOf(id); if (f) load(f); }
  const scene = scenes.get(id);
  if (!scene) throw new Error(`No line of play for ${id} in ${ROUNDS}`);
  const trace: Trace = { id, lines: [], asked: [], actions: [], steps: [], stacked: [], broken: [], unready: [] };
  const live = new Map<Stage, Map<string, OnStack>>(), known = new WeakMap<object, OnStack>(), print = console.log;
  let now: Stage | null = null, stages = 0;
  const keys = new Map<Stage, number>();
  stageWatch.on = (s) => { now = s; if (!keys.has(s)) keys.set(s, stages++); };
  stageWatch.step = (stage, before, action, events, after) => { trace.steps.push({ line: trace.lines.length, words: trace.actions[trace.actions.length - 1]?.words ?? 'start', stage, before, action, events, after }); };
  console.log = (...a: unknown[]) => {
    for (const text of a.map(String).join(' ').split('\n')) {
      const s = now, line = trace.lines.length;
      trace.lines.push({ text, t: s?.t ?? null, stage: s });
      // (An answer tried on purpose that the engine refuses, "a try: X = 5", ends with that question taken back: what the scene wants to see.)
      const refusedTry = () => {
        const was = trace.lines.map((l) => l.text), last = (r: RegExp) => was.map((l) => r.test(l)).lastIndexOf(true);
        return /^! STUCK/.test(text) && was.slice(-4).some((l) => /^\s+REFUSED: /.test(l)) && last(/^# runner: a try: /) > last(/^--- /);
      };
      if (/^! /.test(text) && !refusedTry()) trace.broken.push(text); else if (/^# SCRIPT:/.test(text)) trace.unready.push(text);
      if (/^> /.test(text)) trace.actions.push({ line, words: text.slice(2) });
      const no = text.match(/^ {2}REFUSED: (.*)/);
      if (no && trace.actions.length) trace.actions[trace.actions.length - 1].refused = no[1];
      if (!s) continue;
      if (/^ {2}\? /.test(text)) { const p = s.snap?.pending, q = s.question; if (p && q) trace.asked.push({ line, seat: p.seat, q, t: s.t, stage: s }); }
      const said = text.match(/^> .*?: answers(?: \(default\))?: (.*)$/), last = trace.asked[trace.asked.length - 1];
      if (said && last && last.answer === undefined) last.answer = said[1];
      const sn = snapshotOf(s.t);
      // (Ids are used again once the stack has been empty: an item that comes back is the same one only when the script put an old table back.)
      const items = sn?.stack.items ?? [], here = live.get(s) ?? new Map<string, OnStack>(), then = new Map<string, OnStack>();
      for (const i of items) {
        const words = stackWords(s.t, i, items);
        let o = here.get(i.id) ?? known.get(i);
        if (!o) { o = { line, id: `${keys.get(s)}:${i.id}`, words }; trace.stacked.push(o); }
        // (Targets are chosen after it is put there: the words with the most of them.)
        if (aims(words) > aims(o.words)) o.words = words;
        known.set(i, o); then.set(i.id, o);
      }
      live.set(s, then);
    }
  };
  const only = process.env.ONLY; delete process.env.ONLY;
  try { if (pause) withPause(scene); else scene(); } catch (e) { trace.broken.push(`! SCRIPT FAILED: ${(e as Error).message}`); } finally { console.log = print; delete stageWatch.on; delete stageWatch.step; if (only !== undefined) process.env.ONLY = only; }
  return trace;
}
export const textOf = (t: Trace) => t.lines.map((l) => l.text).join('\n');
