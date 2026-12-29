/**
 * One seeded game between computers for the stability gate (rules/scripts/stability.ts): played as the phone plays
 * against the computer, every step timed and looked at. Pure: no files.
 *
 * What ends or fails a game: a stall (nobody can move), the engine stuck, an exception (in the engine, or in the
 * computer's decision, which the driver would have covered up), an action of the computer the engine refused, hidden
 * information in what a seat is sent, chance that isn't from the seed. The clock never cuts a step here (BUDGET.ms):
 * the pauses for work done (BUDGET.work) stay as on the phone, and how long a step took is judged by the budgets.
 */
import { startEvents } from '@/game/actions';
import { apply, createTable } from '@/game/core';
import type { TableDeck, TableEvent, TableState } from '@/game/types';
import { fingerprint, hashText } from '@/components/table/soloLogFormat';
import { aiStep, faults, waitingOn } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { rngOf, type Opponent } from '@/rules/ai/types';
import { BUDGET, workDone } from '@/rules/engine/budget';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { LeakCheck } from './leaks';

export interface StepTime {
  /** Milliseconds: the computer deciding, and the engine. */
  decide: number; engine: number;
  /** Permanents on the battlefield, tokens among them, things on the stack. */
  permanents: number; tokens: number; stack: number;
  /** The engine's own measure of its work (rules/engine/budget.ts). */
  work: number;
  turn: number; step: string; what: string;
}

export interface GameResult {
  seed: number;
  decks: string[];
  end: 'win' | 'turn_limit' | 'stall' | 'engine_stuck' | 'exception' | 'step_limit';
  turns: number;
  steps: number;
  problems: { kind: 'stall' | 'engine_stuck' | 'exception' | 'refused' | 'leak' | 'random' | 'step_limit' | 'window' | 'invariant'; at: number; turn: number; what: string }[];
  /** The table after each step, in a few characters. */
  chain: string[];
  /** Everything there was to know about the table at the end. */
  final: string;
  times: StepTime[];
  maxPermanents: number;
}

export interface GameOptions { seed: number; maxTurns: number; maxSteps?: number; /** Check what every seat is sent. */ leaks?: boolean; trace?: (line: string) => void; /** Told every step: the table before it, its events, the table after, its number. */ onStep?: (before: TableState, events: TableEvent[], after: TableState, at: number, action: RulesAction | null) => void }

/** Milliseconds of work: the smaller of clock and processor time (another program holding the machine, or V8's own helpers, is not the engine's doing). */
function stopwatch(): () => number {
  const wall = performance.now();
  const cpu = process.cpuUsage();
  return () => { const c = process.cpuUsage(cpu); return Math.min(performance.now() - wall, (c.user + c.system) / 1000); };
}

/** Permanents on the battlefield at which a game is over for the gate. */
export const TOO_BIG = 1000;

export function playGame(decks: TableDeck[], names: string[], behaviourOf: BehaviourOf, o: GameOptions): GameResult {
  const wasMs = BUDGET.ms;
  BUDGET.ms = 3_600_000;
  const out: GameResult = { seed: o.seed, decks: names, end: 'step_limit', turns: 0, steps: 0, problems: [], chain: [], final: '', times: [], maxPermanents: 0 };
  const problem = (kind: GameResult['problems'][number]['kind'], what: string) => { if (out.problems.length < 50) out.problems.push({ kind, at: out.steps, turn: t.turn, what }); };
  const realRandom = Math.random;
  const loose = rngOf(o.seed ^ 0x5bd1e995);
  Math.random = () => { problem('random', (new Error().stack ?? '').split('\n').slice(2, 4).map((l) => l.trim()).join(' < ')); return loose(); };
  const rng = rngOf(o.seed);
  let t: TableState = createTable(decks.map((deck, i) => ({ name: `Seat ${'ABCD'[i]}`, deck })));
  // Three or more: as a shared table keeps it (new ids on the way to a hand or library).
  if (decks.length > 2) t.hiddenIds = true;
  for (const e of startEvents(t, rng)) t = apply(t, e);
  let deciding = 0;
  const players: Opponent[] = decks.map((_, i) => {
    const ai = new AiPlayer(i, behaviourOf, { rng: rngOf(o.seed * 31 + i) });
    const decide = ai.decide.bind(ai);
    ai.decide = (view) => { const w = stopwatch(); try { return decide(view); } finally { deciding += w(); } };
    return ai;
  });
  const leaks = o.leaks ? new LeakCheck(t) : null;
  let window = 0, windowKey = '', low = Infinity, high = 0;
  /** `apply`, each step's tables kept while every seat's view of them is checked. */
  const put = (events: TableEvent[], action: RulesAction | null) => {
    const before = t;
    const mids = new Map<TableEvent, TableState>();
    for (const e of events) { t = apply(t, e); mids.set(e, t); }
    if (leaks) for (const l of leaks.withApply((_, e) => mids.get(e)!).step(before, events, t)) problem('leak', `${l}${process.env.EVENTS ? ` ${JSON.stringify(events.filter((e) => e.type !== 'rules')).slice(0, 1500)}` : ''}`);
    o.onStep?.(before, events, t, out.steps, action);
    out.chain.push(fingerprint(t));
  };
  try {
    const maxSteps = o.maxSteps ?? 20000;
    for (; ; out.steps++) {
      if (out.steps >= maxSteps) { problem('step_limit', `${maxSteps} steps`); break; }
      if (t.players.filter((p) => !p.lost).length <= 1) { out.end = 'win'; break; }
      if (t.turn > o.maxTurns) { out.end = 'turn_limit'; break; }
      if (t.phase === 'playing' && !t.rules) {
        const r = rulesStep(t, { kind: 'start', flow: 'auto' }, behaviourOf, rng);
        if (r.error) { out.end = 'exception'; problem('exception', `start refused: ${r.error}`); break; }
        put(r.events, { kind: 'start', flow: 'auto' });
        continue;
      }
      const s = snapshotOf(t);
      if (s?.stuck) { out.end = 'engine_stuck'; problem('engine_stuck', s.stuck.what); break; }
      const seat = waitingOn(t);
      if (seat === null) { out.end = 'stall'; problem('stall', `nobody to move in ${t.step ?? t.phase}`); break; }
      // (A board nobody would play on, and each move on it takes a second: the game counts as played to its limit.)
      if (t.players.reduce((n, p) => n + p.zones.battlefield.length, 0) > TOO_BIG) { out.end = 'turn_limit'; out.maxPermanents = TOO_BIG; break; }
      const threw = faults.count;
      deciding = 0;
      const w = stopwatch();
      const step = aiStep(t, seat, players[seat], behaviourOf, rng);
      const ms = w();
      const field = t.players.flatMap((p) => p.zones.battlefield);
      out.maxPermanents = Math.max(out.maxPermanents, field.length);
      out.times.push({ decide: deciding, engine: Math.max(0, ms - deciding), permanents: field.length, tokens: field.filter((i) => t.cards[i]?.isToken).length, stack: s?.stack.items.length ?? 0, work: workDone(), turn: t.turn, step: t.step ?? t.phase, what: `${step?.action?.kind ?? 'none'}: ${step?.why ?? ''}`.slice(0, 160) });
      if (faults.count !== threw) problem('exception', `the computer's decision threw: ${faults.last.slice(0, 400)}`);
      if (!step) { out.end = 'stall'; problem('stall', `seat ${seat} had no accepted move in ${t.step} (${s?.pending ? `asked: ${s.pending.text}` : `priority ${s?.stack.priority}`})`); break; }
      for (const r of step.refusals) problem('refused', `seat ${seat} (${names[seat]}) in ${t.step}: ${JSON.stringify(r.action).slice(0, 200)}${'iid' in r.action ? ` = ${t.defs[t.cards[(r.action as { iid: string }).iid]?.defId]?.name}` : ''}: ${r.error}${s?.pending ? ` [asked: ${s.pending.text.slice(0, 160)}]` : ''}`);
      o.trace?.(`${out.steps} T${t.turn} ${t.step ?? '-'} seat ${seat}: ${step.action?.kind ?? 'events'} — ${step.why}${step.text ? ` [${step.text}]` : ''} | ${field.length} permanents | ${Math.round(deciding)}+${Math.round(ms - deciding)} ms`);
      put(step.events, step.action);
      const key = `${t.turn}|${t.step}|${t.phase}`;
      // (A pile that runs down isn't a game going in circles: a stack smaller than it ever was in this step counts as leaving. Five lands for a
      // creature that doubles with each make several hundred triggers, and every one of them resolves.)
      const deep = snapshotOf(t)?.stack.items.length ?? 0;
      if (key !== windowKey || deep < low) high = 0;
      if (key !== windowKey) low = Infinity;
      window = key === windowKey && deep >= low ? window + 1 : 0;
      low = Math.min(low, deep); high = Math.max(high, deep);
      windowKey = key;
      if (window > 1500 + 3 * high) { out.end = 'stall'; problem('window', `${window} moves without leaving ${t.step}: ${step.why}`); break; }
    }
  } catch (e) {
    out.end = 'exception';
    problem('exception', (e as Error).stack?.split('\n').slice(0, 6).join(' | ') ?? String(e));
  } finally {
    Math.random = realRandom;
    BUDGET.ms = wasMs;
  }
  if (out.end !== 'win') for (const l of leaks?.end() ?? []) problem('leak', l);
  out.turns = t.turn;
  out.final = hashText(JSON.stringify(t));
  return out;
}
