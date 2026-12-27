/**
 * A player who is away blocks the whole table (council audit 2026-12-22, A-11): the engine asks them a
 * question, or it is their priority, and their phone is closed. After a wait everyone can see, the table's
 * HOST (seat 0, and only the host) may move the game on for them, as the engine does for a player who left
 * (800.4g): pass their priority, or give the engine's plain answer (`defaultAnswer`, the Computer's safety
 * net); a cast of their own still waiting on a choice is taken back. Nothing of that seat's hidden cards
 * reaches the host: the host's phone sends only "act for Ana", the server works out the answer from the
 * question it holds, and the result is redacted for every phone as usual. Every use is said in words in
 * the engine's notes, for every phone.
 *
 * The table server (rules/engine/server.ts) checks the host, the seat and how long it has been away; the
 * phone (components/table/AwaySeatBar.tsx) shows the offer only to the host, after the same wait. When the host
 * is away themselves, the next player in seat order who is at the table stands in (`hostFrom`), or nobody could.
 */
import { apply, seatAfter } from '@/game/core';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { Answer, Question } from '../stack/resolve';
import { defaultAnswer } from './sandbox';
import { snapshotOf, type RulesAction, type RulesSnapshot } from './live';

/** How long a seat must have been away before the host may act for it. */
export const ACT_FOR_WAIT_MS = 60_000;

/** What acting for the seat would do now: answer its question, take back its unfinished cast, pass its priority, keep its hand (before turn 1), pass its turn (the engine off); null when nothing waits on it. */
export type ActForWhat = 'answer' | 'cancel' | 'pass' | 'keep' | 'turn';

/** `state`: for what waits on a seat without the engine (a hand to keep, the turn with the engine off or stopped). */
export function actForWhat(snap: RulesSnapshot | null | undefined, seat: SeatId, state?: TableState): ActForWhat | null {
  const p0 = state?.players[seat];
  if (state?.phase === 'mulligan') return p0 && !p0.lost && (!p0.kept || p0.toBottom > 0) ? 'keep' : null;
  if (state && (!snap || snap.stuck)) return p0 && !p0.lost && state.phase === 'playing' && state.activeSeat === seat ? 'turn' : null;
  if (!snap) return null;
  const p = snap.pending;
  if (p) {
    if (p.seat !== seat) return null;
    // Their own action was waiting for a choice (a spell being cast, its target): taken back, as for a player who left.
    const own = (p.kind === 'replay' && p.action.kind !== 'manual' && 'seat' in p.action && p.action.seat === seat) || (p.kind === 'targets' && !!p.back);
    return own ? 'cancel' : 'answer';
  }
  return snap.stack.priority === seat ? 'pass' : null;
}

/** The action the server runs in the away seat's name, or why not. `question`: the one the server holds for that seat. */
export function actForAction(snap: RulesSnapshot | null | undefined, seat: SeatId): { action: RulesAction; what: ActForWhat } | { error: string } {
  const what = actForWhat(snap, seat);
  if (!what || !snap) return { error: 'Nothing is waiting on that player' };
  if (what === 'pass') return { action: { kind: 'pass', seat }, what };
  if (what === 'cancel') return { action: { kind: 'cancel', seat }, what };
  const q = snap.private?.[String(seat)]?.question as Question | undefined;
  if (!q) return { error: 'There is no question to answer for that player' };
  let answer: Answer;
  try { answer = defaultAnswer(q); } catch { return { error: 'The engine has no plain answer to that question' }; }
  return { action: { kind: 'answer', seat, answer }, what };
}

/** The moves made for an away seat that the engine has no part in: its hand kept (what it owes goes to the bottom), its turn passed on. */
export function actForByHand(state: TableState, seat: SeatId): TableEvent[] | null {
  const what = actForWhat(snapshotOf(state), seat, state);
  const p = state.players[seat];
  if (what === 'turn') return [{ type: 'next_turn', seat: seatAfter(state, seat) }];
  if (what !== 'keep') return null;
  const events: TableEvent[] = p.kept ? [] : [{ type: 'keep', seat }];
  const now = events.reduce(apply, state).players[seat];
  const owed = now.zones.hand.slice(now.zones.hand.length - now.toBottom);
  return now.toBottom > 0 ? [...events, { type: 'move', seat, iids: owed, to: 'library', where: 'bottom' }] : events;
}

/**
 * From when (ms) this seat stands in for the host: once everybody still in the game who sits before it has been away
 * for the wait. The host (seat 0) always may: 0. Null: somebody before it is here. The first seat in line is the
 * only one whose moment counts, so there is one stand-in at a time.
 */
export function hostFrom(state: TableState, seat: SeatId, awaySince: (seat: SeatId) => number | undefined, waitMs = ACT_FOR_WAIT_MS): number | null {
  if (seat === 0) return 0;
  if (!state.players[seat] || state.players[seat].lost) return null;
  let from = 0;
  for (let s = 0; s < seat; s++) {
    // (A host who is out but still at the table keeps the job.)
    if (s > 0 && state.players[s].lost) continue;
    const at = awaySince(s);
    if (at === undefined) return null;
    from = Math.max(from, at + waitMs);
  }
  return from;
}

/** Whether `actor` may act for `seat` now, or why not. `awaySince`: when the server last saw that seat leave (ms), if it is away. */
export function actForRefusal(state: TableState, actor: SeatId, seat: SeatId, awaySince: number | undefined, now: number, waitMs = ACT_FOR_WAIT_MS, /** `actor` is the host, or stands in for them (hostFrom). */ host = actor === 0): string | null {
  if (!host) return 'Only the table host can act for a player who is away';
  if (seat === actor) return 'Act for yourself: answer or pass';
  const p = state.players[seat];
  if (!p || p.lost) return 'That player is not in the game';
  if (awaySince === undefined) return `${p.name} is at the table`;
  const left = awaySince + waitMs - now;
  if (left > 0) return `${p.name} has not been away long enough: wait ${Math.ceil(left / 1000)} s`;
  return null;
}

/** The table with only the absences still going on in `awayPass`: whoever is back (or left again since) has their raised hand count from now on. */
export function withoutEndedAbsences(state: TableState, awaySince: (seat: SeatId) => number | undefined): TableState {
  const snap = snapshotOf(state);
  if (!snap?.awayPass) return state;
  const still = Object.entries(snap.awayPass).filter(([seat, at]) => awaySince(Number(seat)) === at);
  if (still.length === Object.keys(snap.awayPass).length) return state;
  const { awayPass: _w, ...rest } = snap;
  void _w;
  return withSnap(state, still.length ? { ...rest, awayPass: Object.fromEntries(still) } : rest);
}

/**
 * The table as the host passes for an away seat: from here until they are back, their raised hand doesn't stop the
 * game (the host would have to pass for them at every priority). The hold itself stays, and a "Hold: Next" whose stop
 * they never saw is given back, as is a "Hold before the turn ends: once".
 */
export function goingOnWithout(state: TableState, seat: SeatId, since: number): TableState {
  const snap = snapshotOf(state);
  if (!snap) return state;
  const unseen = snap.handStop === seat && !(snap.holds ?? []).includes(seat);
  const { endStop, ...kept } = snap;
  const ended = (endStop ?? []).filter((x) => x !== seat);
  return withSnap(state, { ...kept, ...(ended.length ? { endStop: ended } : {}), ...(unseen ? { holds: [...(snap.holds ?? []), seat] } : {}), awayPass: { ...snap.awayPass, [String(seat)]: since } });
}

const withSnap = (state: TableState, snap: RulesSnapshot): TableState => ({ ...state, rules: snap as unknown as TableState['rules'] });

/** The note every phone reads: "Gabo (host) passed for Ana, who is away". */
export function actForNote(state: TableState, actor: SeatId, seat: SeatId, what: ActForWhat, question?: string, /** They asked to hold priority (public). */ holding = false): string {
  const host = `${state.players[actor]?.name ?? 'The host'}${actor === 0 ? ' (host)' : ''}`;
  const name = state.players[seat]?.name ?? 'a player';
  if (what === 'pass') return `${host} passed priority for ${name}, who is away${holding ? ': their hold is kept, and stops the game again once they are back' : ''}`;
  if (what === 'cancel') return `${host} took back ${name}'s unfinished action: ${name} is away`;
  return `${host} let the engine answer for ${name}, who is away${question ? ` ("${question}")` : ''}: the plain choice was taken; fix it by hand if it matters`;
}
