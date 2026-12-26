/**
 * One step of the computer's seat, pure: given the whole table (this phone holds it, the game is
 * local), what the computer does next as table events to apply, or null when it is not its move.
 *
 *   - mulligan phase: keep or mulligan, then the cards to the bottom (mulligan.ts);
 *   - asked a question, or holding priority: the opponent decides on ITS view (`viewFor`), the
 *     engine runs the action on the whole table (`rulesStep`), exactly as a phone's tap would;
 *   - its turn with nobody holding priority: it moves the turn on (the phone's Next).
 *
 * Refused or thrown, the action is noted and the plain choice is tried instead: for a question the
 * engine's default answer, then cancel; for anything else a pass, then cancel. So it never takes
 * an illegal action and never leaves the game waiting on it. The driver returns null only when even
 * those were refused (the engine then is stuck and says so on the table).
 */
import { apply } from '@/game/core';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import { viewFor } from '@/game/view';
import { publicName } from '@/game/faceDown';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { passLevelOf, rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import type { Question } from '@/rules/stack/resolve';
import type { GamePlan } from './plan';
import { mulliganStep } from './mulligan';
import { refusalKey } from './player';
import type { Considered, Opponent, Rng, StayedHome } from './types';

export interface AiStep {
  events: TableEvent[];
  /** The action the engine took (null for mulligan-phase events). */
  action: RulesAction | null;
  /** A public line for the game log ("Computer casts Llanowar Elves"), or null (passes, bookkeeping). */
  text: string | null;
  /** Why, in the opponent's words (tests, the simulation). */
  why: string;
  /** Worth watching (a land, a spell, an attack): the phone waits a little longer before it. */
  shown: boolean;
  /** Refused actions on the way to this one. */
  refused: number;
  /** What the opponent weighed in the decision taken, the play done marked `chosen` (its own data: never public text). */
  considered: readonly Considered[];
  /** The creatures it left at home in that attack, or held until main 2, each with the reason (its own data too). */
  stayedHome?: readonly StayedHome[];
  /** The actions refused on the way, with the engine's words. */
  refusals: { action: RulesAction; error: string }[];
}

const home = (ai: Opponent) => (ai.stayedHome?.length ? { stayedHome: ai.stayedHome } : {});
const ended = (t: TableState) => t.players.length > 1 && t.players.filter((p) => !p.lost).length <= 1;

/** Whose move the table waits on now (a seat), or null. */
export function waitingOn(state: TableState): SeatId | null {
  if (ended(state)) return null;
  if (state.phase === 'mulligan') {
    const p = state.players.find((x) => !x.lost && (!x.kept || x.toBottom > 0));
    return p ? p.seat : null;
  }
  const s = snapshotOf(state);
  if (!s || s.stuck) return null;
  if (s.pending) return s.pending.seat;
  if (s.stack.priority !== null) return s.stack.priority;
  return state.activeSeat;
}

/** Is it the computer's move now? */
export function aiToMove(state: TableState, seat: SeatId): boolean {
  if (ended(state) || state.players[seat]?.lost) return false;
  if (state.phase === 'mulligan') { const p = state.players[seat]; return !!p && (!p.kept || p.toBottom > 0); }
  const s = snapshotOf(state);
  if (!s || s.stuck) return false;
  if (s.pending) return s.pending.seat === seat;
  if (s.stack.priority !== null) return s.stack.priority === seat;
  return state.activeSeat === seat && !s.stack.items.length;
}

function cardWords(state: TableState, iid: string) {
  return publicName(state, iid, 'a card');
}

/** The public log line for an action the engine took (null: nothing worth a line). */
function lineFor(before: TableState, seat: SeatId, action: RulesAction, q: Question | undefined): string | null {
  const who = before.players[seat]?.name ?? 'The computer';
  switch (action.kind) {
    case 'play_land': return `${who} plays ${cardWords(before, action.iid)}`;
    case 'cast': return `${who} casts ${before.cards[action.iid]?.faceDown || action.info?.faceDown ? 'a face-down spell' : cardWords(before, action.iid)}`;
    case 'activate': return `${who} activates ${cardWords(before, action.iid)}`;
    case 'answer': {
      if (!q || q.kind !== 'choose_objects' || !Array.isArray(action.answer)) return null;
      const ids = action.answer as string[];
      const names = ids.map((i) => (/^p\d+$/.test(i) ? before.players[Number(i.slice(1))]?.name ?? i : cardWords(before, i)));
      if (/attack .*with which creatures/i.test(q.text)) return ids.length ? `${who} attacks with ${names.join(', ')}` : `${who} doesn't attack`;
      if (/block with which creatures/i.test(q.text)) return ids.length ? `${who} blocks with ${names.join(', ')}` : `${who} doesn't block`;
      return null;
    }
    default: return null;
  }
}

/** Run one rules action on the whole table; null when the engine refuses it or throws (noted in `refusals`). */
function tryRun(state: TableState, action: RulesAction, behaviourOf: BehaviourOf, rng?: Rng, refusals?: AiStep['refusals'], /** The first step that left the engine stuck, kept for when nothing else goes. */ jam?: { events?: TableEvent[]; action?: RulesAction }): TableEvent[] | null {
  try {
    const r = rulesStep(state, action, behaviourOf, rng);
    if (r.error || !r.events.length) { refusals?.push({ action, error: r.error || 'nothing happened' }); return null; }
    // Applied here once, so an event the table can't take is a refusal too, not a crash on the phone.
    const after = r.events.reduce(apply, state);
    // The engine gave up on it: nothing of it happens, and the game would stop there. Refused, while there is another choice.
    const stuck = jam ? snapshotOf(after)?.stuck : undefined;
    if (jam && stuck) { if (!jam.events) { jam.events = r.events; jam.action = action; } refusals?.push({ action, error: `the engine got stuck on ${stuck.what}` }); return null; }
    return r.events;
  } catch (e) {
    refusals?.push({ action, error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/** Decisions that threw (a bug in the computer: it then takes the plain choice). The scripts and tests look here. */
export const faults = { count: 0, last: '' };

/** The computer's next step at this table, or null when it isn't its move (or nothing it may do is accepted). */
export function aiStep(state: TableState, seat: SeatId, ai: Opponent, behaviourOf: BehaviourOf, rng?: Rng): AiStep | null {
  if (!aiToMove(state, seat)) return null;
  if (state.phase === 'mulligan') {
    const m = mulliganStep(state, seat, rng, (ai as { plan?: GamePlan | null }).plan, behaviourOf);
    return m ? { events: m.events, action: null, text: m.text, why: m.why, shown: true, refused: 0, considered: [], refusals: [] } : null;
  }
  const s = snapshotOf(state)!;
  const q = s.pending?.seat === seat ? s.private[String(seat)]?.question : undefined;
  // The first time it has a move: from now on the engine stops for it wherever it could do something (its own pass level).
  if (!s.pending && passLevelOf(s, seat) !== 'computer') {
    const act: RulesAction = { kind: 'pass_level', seat, level: 'computer' };
    const ev = tryRun(state, act, behaviourOf, rng);
    if (ev) return { events: ev, action: act, text: null, why: 'stop for me when I could respond', shown: false, refused: 0, considered: [], refusals: [] };
  }
  // Nobody holds priority on its turn: move the turn on.
  if (!s.pending && s.stack.priority === null) {
    const adv: RulesAction = { kind: 'advance', seat, until: 'next_turn' };
    const ev = tryRun(state, adv, behaviourOf, rng);
    return ev ? { events: ev, action: adv, text: null, why: 'nobody has priority on my turn: next', shown: false, refused: 0, considered: [], refusals: [] } : null;
  }
  let refused = 0;
  const refusals: AiStep['refusals'] = [];
  let decided: RulesAction | null = null;
  const decide = () => { try { return ai.decide(viewFor(state, seat)); } catch (e) { faults.count++; faults.last = (e as Error).stack ?? String(e); return null; } }; // a bug in the opponent never stops the game: the plain choice below
  decided = decide();
  // A refused cast, activation or land play: noted (not tried again this turn) and the computer decides again,
  // a few times, before falling back to a pass that would end its main phase. (The same action again: not retried.)
  const triedOnce = new Set<string>();
  const jam: { events?: TableEvent[]; action?: RulesAction } = {};
  for (let again = 0; again < 5 && decided && !q && (decided.kind === 'cast' || decided.kind === 'activate' || decided.kind === 'play_land'); again++) {
    const k = JSON.stringify(decided);
    if (triedOnce.has(k)) { decided = null; break; }
    triedOnce.add(k);
    const ev = tryRun(state, decided, behaviourOf, rng, refusals, jam);
    if (ev) return { events: ev, action: decided, text: lineFor(state, seat, decided, q), why: ai.why, shown: !!lineFor(state, seat, decided, q), refused, considered: ai.considered ?? [], ...home(ai), refusals };
    refused++;
    ai.noteRefusal(refusalKey(decided), state.turn);
    // Getting stuck can take the engine seconds: no other idea after one, just the plain choice.
    if (jam.events) { decided = null; break; }
    decided = decide();
    if (decided && triedOnce.has(JSON.stringify(decided))) decided = null;
  }
  const tries: { action: RulesAction; why: string }[] = [];
  if (decided) tries.push({ action: decided, why: ai.why });
  if (q) {
    tries.push({ action: { kind: 'answer', seat, answer: defaultAnswer(q, rng) }, why: 'the plain answer' });
    tries.push({ action: { kind: 'cancel', seat }, why: 'drop the question' });
  } else {
    tries.push({ action: { kind: 'pass', seat }, why: 'pass' });
    tries.push({ action: { kind: 'cancel', seat }, why: 'pass refused: cancel' });
    if (state.activeSeat === seat) tries.push({ action: { kind: 'advance', seat, until: 'next_turn' }, why: 'move the turn on' });
  }
  const seen = new Set<string>();
  for (const t of tries) {
    const k = JSON.stringify(t.action);
    if (seen.has(k)) continue;
    seen.add(k);
    const ev = tryRun(state, t.action, behaviourOf, rng, refusals, jam);
    if (ev) {
      // The question was dropped: the cast or activation that asked it doesn't happen; not tried again this turn.
      // (A plain choice in place of the one decided on: that one isn't what was done.)
      const weighed = ai.considered ?? [];
      const considered = t.action === decided ? weighed : [{ what: t.action.kind.replace(/_/g, ' '), why: t.why, chosen: true }, ...weighed.map((x) => { const { chosen: was, ...rest } = x; return was && refusals.length ? { ...rest, why: `refused: ${refusals[refusals.length - 1].error}` } : rest; })].slice(0, 5);
      if (t.action.kind === 'cancel') ai.noteRefusal('cancelled', state.turn);
      const text = lineFor(state, seat, t.action, q);
      return { events: ev, action: t.action, text, why: t.why, shown: !!text || t.action.kind === 'answer', refused, considered, ...(t.action === decided ? home(ai) : {}), refusals };
    }
    refused++;
    ai.noteRefusal(refusalKey(t.action), state.turn);
    // Passing itself gets stuck: there is nothing else to do here (dropping no question changes nothing, for ever).
    if (jam.events && t.action.kind === 'pass') break;
  }
  // Everything it may do gets the engine stuck: that is what happens, and the table says so ("Try again").
  if (jam.events) return { events: jam.events, action: jam.action!, text: null, why: 'the engine got stuck', shown: false, refused, considered: ai.considered ?? [], refusals };
  return null;
}

/**
 * The plain choices only, without asking the opponent and without the "is it my move" guard (the watchdog,
 * when the table has waited on the computer too long): the engine's default answer or drop the question;
 * else pass, cancel, move the turn on. Null when the engine accepts none of them.
 */
export function aiFallback(state: TableState, seat: SeatId, behaviourOf: BehaviourOf, rng?: Rng): AiStep | null {
  if (ended(state) || state.players[seat]?.lost) return null;
  if (state.phase === 'mulligan') {
    const m = mulliganStep(state, seat, rng, null, behaviourOf);
    return m ? { events: m.events, action: null, text: m.text, why: 'watchdog: mulligan', shown: false, refused: 0, considered: [], refusals: [] } : null;
  }
  const s = snapshotOf(state);
  if (!s) return null;
  const q = s.pending?.seat === seat ? s.private[String(seat)]?.question : undefined;
  const tries: RulesAction[] = q
    ? [{ kind: 'answer', seat, answer: defaultAnswer(q, rng) }, { kind: 'cancel', seat }]
    : [{ kind: 'pass', seat }, { kind: 'cancel', seat }, { kind: 'advance', seat, until: 'next_turn' }];
  let refused = 0;
  const refusals: AiStep['refusals'] = [];
  for (const action of tries) {
    const ev = tryRun(state, action, behaviourOf, rng, refusals);
    if (ev) return { events: ev, action, text: null, why: `watchdog: ${action.kind}`, shown: false, refused, considered: [], refusals };
    refused++;
  }
  return null;
}

/** Is the table waiting on the computer (its question, its priority, or its turn with nobody to act)? */
export function waitsOnComputer(state: TableState, seat: SeatId): boolean {
  if (ended(state) || state.players[seat]?.lost) return false;
  if (aiToMove(state, seat)) return true;
  const s = snapshotOf(state);
  // Its turn, nobody holding priority, but something left on the stack: nobody is asked to do anything.
  return !!s && !s.stuck && !s.pending && s.stack.priority === null && state.activeSeat === seat && state.phase !== 'mulligan';
}

/** One line for the log and for "Copy game state": who the table waits on, and why. */
export function stallReport(state: TableState, seat: SeatId, last: string | null): string {
  const s = snapshotOf(state);
  const top = s?.stack.items.length ? s.stack.items[s.stack.items.length - 1] : null;
  const q = s?.pending ? s.private[String(s.pending.seat)]?.question : undefined;
  return [
    `turn ${state.turn}`, `step ${state.step ?? state.phase}`, `active ${state.activeSeat}`,
    `waiting on ${waitingOn(state) ?? 'nobody'}`, `priority ${s?.stack.priority ?? 'none'}`,
    `pending ${s?.pending ? `${s.pending.kind}${q ? `/${q.kind}` : ''} for ${s.pending.seat}` : 'none'}`,
    `stack ${s?.stack.items.length ?? 0}${top ? ` (top: ${top.text})` : ''}`,
    `stuck ${s?.stuck ? s.stuck.what : 'no'}`, `computer ${seat}`, `last ai: ${last ?? 'none'}`,
  ].join(' · ');
}
