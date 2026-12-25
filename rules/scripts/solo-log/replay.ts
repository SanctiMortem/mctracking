/**
 * Replays the log of a solo game against the computer (components/table/soloLogFormat.ts): the starting table, then
 * every action through the engine as it is now, checking each step against what the phone recorded. Where they part
 * (the engine or a card's record changed since; in a log from before 25 December 2026, also a slow phone that stopped
 * a step a fast computer finishes: such a step has its events in the log now), it says so
 * and goes on; the next exact table in the log brings the game back to what happened. Pure: no files.
 */
import { apply } from '@/game/core';
import type { CardDef, TableState } from '@/game/types';
import { bare, diff, diffPaths, fingerprint, hashText, startOf, patched, type LogEntry, type SoloLog } from '@/components/table/soloLogFormat';
import { rulesStep } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { rngOf } from '@/rules/ai/types';

/** The cards of the log by seat, for `buildCatalog`. */
export function cardsOf(log: SoloLog): { seat: number; defs: CardDef[] }[] {
  const start = startOf(log.header);
  return start.players.map((p) => {
    const ids = new Set(Object.values(start.cards).filter((c) => c.owner === p.seat && !c.defId.startsWith('token:')).map((c) => c.defId));
    return { seat: p.seat, defs: [...ids].map((id) => start.defs[id]).filter(Boolean) };
  });
}

/** Cards whose record is not what the phone had when it played. */
export function changedCards(log: SoloLog, behaviourOf: BehaviourOf): string[] {
  const start = startOf(log.header);
  const out = new Set<string>();
  for (const e of log.entries) for (const [id, h] of Object.entries(e.cards ?? {})) if (hashText(JSON.stringify(behaviourOf(id) ?? null)) !== h) out.add(start.defs[id]?.name ?? id);
  return [...out].sort();
}

export interface Difference {
  /** Position in the log (0 = the first entry), its turn and step. */
  at: number; turn: number; step: string;
  what: string;
  /** The position where the log's own table put the game back on course; absent: not before the end. */
  backAt?: number;
}

export interface Replayed {
  state: TableState;
  /** The entry the replay stopped before (all of them: `entries.length`). */
  at: number;
  differences: Difference[];
  /** The table at `at` is known to be the phone's. */
  exact: boolean;
}

export interface ReplayOptions {
  /** Stop before this entry. */
  until?: number;
  /** Told each entry with the table before it. */
  onEntry?: (e: LogEntry, i: number, before: TableState) => void;
}

export function replayLog(log: SoloLog, behaviourOf: BehaviourOf, opts: ReplayOptions = {}): Replayed {
  const start = startOf(log.header);
  let state = start;
  let base: TableState = start;
  let past: TableState[] = [];
  const differences: Difference[] = [];
  /** The difference the replay is carrying (reported once, until a key puts it right). */
  let off: Difference | null = null;
  const differs = (e: LogEntry, i: number, what: string) => {
    if (off) return;
    off = { at: i, turn: e.t ?? state.turn, step: e.st ?? '', what };
    differences.push(off);
  };
  const until = Math.min(opts.until ?? Infinity, log.entries.length);
  let i = 0;
  for (; i < until; i++) {
    const e = log.entries[i];
    opts.onEntry?.(e, i, state);
    const before = state;
    if (e.k === 'ev' || e.k === 'do') {
      try {
        let events = e.ev ?? [];
        // (With its events: the phone's clock cut the step short, so the action done again would go further.)
        if (e.k === 'do' && !e.ev) {
          const r = rulesStep(state, e.a!, behaviourOf, rngOf(e.seed ?? 0));
          if (r.error) throw new Error(`the engine now refuses it: ${r.error}`);
          events = r.events;
        }
        state = events.reduce(apply, state);
      } catch (err) { differs(e, i, (err as Error).message); }
      past = [...past.slice(-299), before];
    } else if (e.k === 'undo') {
      const prev = past[past.length - 1];
      if (prev) { state = prev; past = past.slice(0, -1); } else if (!e.key) differs(e, i, 'nothing to undo');
    } else if (e.k === 'resume' || e.k === 'cut') past = [];
    const jump = e.k === 'resume' || e.k === 'cut' || (e.k === 'undo' && before === state);
    if (e.fp && !jump && fingerprint(state) !== e.fp) differs(e, i, 'the table came out different');
    if (e.key) {
      const exact = patched(e.key.from === 'start' ? start : base, e.key.diff) as TableState;
      base = exact;
      const d = jump ? null : diff(exact, bare(state));
      if (d) differs(e, i, `something out of sight came out different: ${diffPaths(d).join(', ')}`);
      if (d || off || jump) state = exact;
      if (off) { (off as Difference).backAt = i; off = null; }
    }
  }
  return { state, at: i, differences, exact: !off };
}

/** The entry to stop before: the `step`th line of turn `turn` (from 1), or the first one in the step of that name. */
export function findEntry(log: SoloLog, turn: number | null, step: string | null): number {
  if (turn === null) return log.entries.length;
  const inTurn = log.entries.flatMap((e, i) => (e.t === turn && (e.k === 'do' || e.k === 'ev') ? [i] : []));
  if (!inTurn.length) throw new Error(`Nothing in the log at turn ${turn} (it has turns ${log.entries.map((e) => e.t).filter((t): t is number => t !== undefined).reduce((r, t) => [Math.min(r[0], t), Math.max(r[1], t)], [Infinity, 0]).join(' to ')})`);
  if (step === null) return inTurn[0];
  const n = Number(step);
  const i = Number.isInteger(n) ? inTurn[n - 1] : inTurn.find((x) => log.entries[x].st === step);
  if (i === undefined) throw new Error(`Turn ${turn} has ${inTurn.length} lines, in: ${[...new Set(inTurn.map((x) => log.entries[x].st))].join(', ')}`);
  return i;
}
