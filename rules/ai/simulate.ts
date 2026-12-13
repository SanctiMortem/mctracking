/**
 * A whole game between computer seats, headless, the way the phone runs a game against the
 * computer (everything local: `rulesStep` on the whole table, the table's auto-pass on). Used by
 * the simulation test and `rules/scripts/ai-sim.ts`. Pure: no files, no network.
 */
import { apply, createTable } from '@/game/core';
import { startEvents } from '@/game/actions';
import type { SeatId, TableDeck, TableState } from '@/game/types';
import { rulesStep, snapshotOf } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { aiStep, waitingOn } from './driver';
import { AiPlayer } from './player';
import { rngOf, type Opponent, type Weights } from './types';
import type { GamePlan } from './plan';

export interface SimResult {
  winner: SeatId | null;
  /** How it ended: a winner, the turn limit, the engine stuck, no move accepted (a stall), an exception. */
  end: 'win' | 'turn_limit' | 'engine_stuck' | 'stall' | 'exception' | 'step_limit';
  turns: number;
  steps: number;
  refusals: number;
  /** Most AI steps in a row without the turn or step changing. */
  longestWindow: number;
  /** The slowest computer step (deciding plus the engine), in ms, and where. */
  slowestMs: number;
  slowest?: string;
  detail?: string;
  lost: { seat: SeatId; reason: string }[];
}

export interface SimOptions {
  seed: number;
  maxTurns?: number;
  maxSteps?: number;
  weights?: Weights;
  /** Smart AI: a game plan per seat (null: the default opponent). */
  plans?: (GamePlan | null)[];
  names?: string[];
  /** Each step in words (debugging). */
  trace?: (line: string) => void;
}

export function simulateGame(decks: TableDeck[], behaviourOf: BehaviourOf, opts: SimOptions): SimResult {
  const rng = rngOf(opts.seed);
  const names = opts.names ?? decks.map((_, i) => `Computer ${i + 1}`);
  const maxTurns = opts.maxTurns ?? 40;
  const maxSteps = opts.maxSteps ?? 20000;
  let t: TableState = createTable(decks.map((deck, i) => ({ name: names[i], deck })));
  for (const e of startEvents(t, rng)) t = apply(t, e);
  const players: Opponent[] = decks.map((_, i) => new AiPlayer(i, behaviourOf, { weights: opts.weights, rng: rngOf(opts.seed * 31 + i), plan: opts.plans?.[i] ?? null }));
  let steps = 0, refusals = 0, longestWindow = 0, window = 0, windowKey = '', slowestMs = 0, slowest = '';
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const done = (end: SimResult['end'], detail?: string): SimResult => {
    const alive = t.players.filter((p) => !p.lost);
    return { winner: alive.length === 1 && t.players.length > 1 ? alive[0].seat : null, end, turns: t.turn, steps, refusals, longestWindow, slowestMs: Math.round(slowestMs), slowest, detail, lost: t.players.filter((p) => p.lost).map((p) => ({ seat: p.seat, reason: String(p.lost) })) };
  };
  try {
    for (; steps < maxSteps; steps++) {
      if (t.players.filter((p) => !p.lost).length <= 1) return done('win');
      if (t.turn > maxTurns) return done('turn_limit');
      // The phone switches the engine on once every hand is kept (useRulesEngine), with the table's auto-pass.
      if (t.phase === 'playing' && !t.rules) {
        const r = rulesStep(t, { kind: 'start', flow: 'auto' }, behaviourOf, rng);
        if (r.error) return done('exception', `start refused: ${r.error}`);
        for (const e of r.events) t = apply(t, e);
        continue;
      }
      const s = snapshotOf(t);
      if (s?.stuck) return done('engine_stuck', s.stuck.what);
      const seat = waitingOn(t);
      if (seat === null) return done('stall', `nobody to move at turn ${t.turn} ${t.step}`);
      const t0 = now();
      const step = aiStep(t, seat, players[seat], behaviourOf, rng);
      const ms = now() - t0;
      if (ms > slowestMs) { slowestMs = ms; slowest = `turn ${t.turn} ${t.step}: ${step?.why ?? 'no move'}`; }
      if (!step) return done('stall', `seat ${seat} had no accepted move at turn ${t.turn} ${t.step} (${s?.pending ? `asked: ${s.pending.text}` : `priority ${s?.stack.priority}`})`);
      refusals += step.refused;
      opts.trace?.(`T${t.turn} ${t.step ?? '-'} seat ${seat}: ${step.action?.kind ?? 'events'} — ${step.why}${step.text ? ` [${step.text}]` : ''}${step.refused ? ` (${step.refused} refused)` : ''} | life ${t.players.map((p) => p.life).join('/')}`);
      for (const e of step.events) t = apply(t, e);
      const key = `${t.turn}|${t.step}|${t.phase}`;
      window = key === windowKey ? window + 1 : 0;
      windowKey = key;
      longestWindow = Math.max(longestWindow, window);
      if (window > 400) return done('stall', `400 moves without leaving turn ${t.turn} ${t.step}: ${step.why}`);
    }
    return done('step_limit');
  } catch (e) {
    return done('exception', (e as Error).stack?.split('\n').slice(0, 4).join(' | ') ?? String(e));
  }
}
