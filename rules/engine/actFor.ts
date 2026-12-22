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
 * phone (components/table/AwaySeatBar.tsx) shows the offer only to the host, after the same wait.
 */
import type { SeatId, TableState } from '@/game/types';
import type { Answer, Question } from '../stack/resolve';
import { defaultAnswer } from './sandbox';
import type { RulesAction, RulesSnapshot } from './live';

/** How long a seat must have been away before the host may act for it. */
export const ACT_FOR_WAIT_MS = 60_000;

/** What acting for the seat would do now: answer its question, take back its unfinished cast, pass its priority; null when nothing waits on it. */
export type ActForWhat = 'answer' | 'cancel' | 'pass';

export function actForWhat(snap: RulesSnapshot | null | undefined, seat: SeatId): ActForWhat | null {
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

/** Whether `actor` may act for `seat` now, or why not. `awaySince`: when the server last saw that seat leave (ms), if it is away. */
export function actForRefusal(state: TableState, actor: SeatId, seat: SeatId, awaySince: number | undefined, now: number, waitMs = ACT_FOR_WAIT_MS): string | null {
  if (actor !== 0) return 'Only the table host can act for a player who is away';
  if (seat === actor) return 'Act for yourself: answer or pass';
  const p = state.players[seat];
  if (!p || p.lost) return 'That player is not in the game';
  if (awaySince === undefined) return `${p.name} is at the table`;
  const left = awaySince + waitMs - now;
  if (left > 0) return `${p.name} has not been away long enough: wait ${Math.ceil(left / 1000)} s`;
  return null;
}

/** The note every phone reads: "Gabo (host) passed for Ana, who is away". */
export function actForNote(state: TableState, actor: SeatId, seat: SeatId, what: ActForWhat, question?: string): string {
  const host = state.players[actor]?.name ?? 'The host';
  const name = state.players[seat]?.name ?? 'a player';
  if (what === 'pass') return `${host} (host) passed priority for ${name}, who is away`;
  if (what === 'cancel') return `${host} (host) took back ${name}'s unfinished action: ${name} is away`;
  return `${host} (host) let the engine answer for ${name}, who is away${question ? ` ("${question}")` : ''}: the plain choice was taken; fix it by hand if it matters`;
}
