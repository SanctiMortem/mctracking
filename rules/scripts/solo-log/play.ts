/**
 * A whole game against the computer, headless, keeping the phone's own debug log (components/table/soloLog.ts): the
 * computer's player sits in both seats, seat 0's moves recorded as the player's. For tests of the log and to measure it.
 */
import { startEvents } from '@/game/actions';
import { apply, createTable } from '@/game/core';
import type { TableDeck, TableEvent, TableState } from '@/game/types';
import { SoloRecorder, type Intent } from '@/components/table/soloLog';
import { aiStep, waitingOn } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { rngOf } from '@/rules/ai/types';
import { rulesStep, snapshotOf } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';

export interface PlayOptions {
  seed: number;
  maxTurns: number;
  /** Take back the last two moves every this many moves. */
  undoEvery?: number;
  /** Close and reopen the game (as from a save) once, after this many moves. */
  resumeAt?: number;
  /** Write the log every this many moves (the phone: every 1.5 s). */
  flushEvery?: number;
  maxChars?: number;
}

export function playLogged(decks: [TableDeck, TableDeck], behaviourOf: BehaviourOf, o: PlayOptions): { state: TableState; log: SoloRecorder; moves: number; flushMs: number[] } {
  const seats = [{ name: 'You', deck: decks[0] }, { name: 'Computer', deck: decks[1] }];
  const initial = createTable(seats);
  const events = startEvents(initial, rngOf(o.seed));
  let t = events.reduce(apply, initial);
  // The dice of every step from the seed too: the same game each time.
  const random = rngOf(o.seed * 31 + 7);
  let log = new SoloRecorder({ game: { seats, state: t, events } }, o.maxChars, random);
  log.knows(behaviourOf, null);
  const players = [0, 1].map((i) => new AiPlayer(i, behaviourOf, { rng: rngOf(o.seed * 31 + i) }));
  let past: TableState[] = [];
  const flushMs: number[] = [];
  const flush = () => { const from = performance.now(); log.flush(); flushMs.push(performance.now() - from); };
  const put = (ev: TableEvent[], i: Intent) => {
    const before = t;
    log.intent(i);
    t = ev.reduce(apply, before);
    log.applied(before, t, ev);
    past.push(before);
  };
  let moves = 0;
  for (; moves < 20000 && t.turn <= o.maxTurns && t.players.every((p) => !p.lost); moves++) {
    if (o.resumeAt === moves) {
      log.close();
      t = JSON.parse(JSON.stringify(t)) as TableState;
      past = [];
      log = new SoloRecorder({ resume: { id: log.id, state: t } }, o.maxChars, random);
      log.knows(behaviourOf, null);
    }
    if (o.undoEvery && moves % o.undoEvery === o.undoEvery - 1) for (let k = 0; k < 2 && past.length; k++) { t = past.pop()!; log.undone(t); }
    if (moves % (o.flushEvery ?? 4) === 0) flush();
    const dice = log.dice();
    if (t.phase === 'playing' && !t.rules) {
      const action = { kind: 'start', flow: 'auto' } as const;
      const r = rulesStep(t, action, behaviourOf, dice?.rng);
      if (r.error) throw new Error(r.error);
      put(r.events, { by: 'you', action, dice });
      continue;
    }
    if (snapshotOf(t)?.stuck) break;
    const seat = waitingOn(t);
    if (seat === null) break;
    const from = performance.now();
    let step = aiStep(t, seat, players[seat], behaviourOf, dice?.rng);
    if (!step) break;
    // As hooks/useAiOpponent.ts: tries refused after rolling moved the dice on.
    let own = dice;
    if (step.refused && step.action && dice?.used) { own = log.dice(); step = { ...step, events: rulesStep(t, step.action, behaviourOf, own?.rng).events }; }
    put(step.events, { by: seat === 1 ? 'ai' : 'you', action: step.action, dice: own, ms: performance.now() - from, ...(seat === 1 ? { step } : {}) });
  }
  flush();
  return { state: t, log, moves, flushMs };
}
