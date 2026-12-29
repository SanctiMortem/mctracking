/**
 * Back at the table (docs/design/table-recap/BUILD_PLAN.md, part 2): what to play for a player who was away. The few moments that
 * mattered most, in order, then everything that changed at once: each life total, what you lost, what is new.
 *
 * Pure, and written from this seat's own two views. After more than a turn nobody wrote down what did what, so only the
 * change is told: never a guess.
 */
import type { SeatId, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';

import { type Moment, momentsBetween, plain } from './moments';

const SEAT = 0;
/** A look at another app is not an absence. */
export const AWAY_MS = 8000;
const MOST = 4;

const field = (t: TableState) => new Set(t.players.flatMap((p) => p.zones.battlefield));

/** Everything that changed, as one moment; null: nothing worth telling. */
export function changedSince(before: TableState, after: TableState): Moment | null {
  const on = field(after), had = field(before);
  // (Out of the game: everything went, and that is said in two words.)
  const lost = after.players[SEAT].lost && !before.players[SEAT].lost ? [] : [...had].filter((i) => !on.has(i) && (before.cards[i]?.controller === SEAT || before.cards[i]?.owner === SEAT));
  // (Any graveyard: one you had taken goes to its owner's, 400.3; and yours is told though somebody else had it.)
  const buried = new Set(after.players.flatMap((p) => p.zones.graveyard));
  const m: Moment = {
    id: `${after.seq}:away`, kind: 'away', sources: [], items: [], name: '', by: null, times: 1, hits: [], aims: [], aimsAt: [],
    life: after.players.map((p) => ({ seat: p.seat, n: p.life - before.players[p.seat].life })).filter((l) => l.n),
    dies: lost.filter((i) => buried.has(i)), leaves: lost.filter((i) => !buried.has(i)),
    // (Lands come every turn; a card of yours that only came back is yours to know.)
    arrives: [...on].filter((i) => {
      const c = after.cards[i];
      return !had.has(i) && !!c && c.controller !== SEAT && (c.faceDown || !/\bLand\b/.test((shownDef(after, c)?.typeLine ?? '').split(' — ')[0]));
    }),
    out: after.players.filter((p) => p.lost && !before.players[p.seat].lost).map((p) => p.seat as SeatId),
  };
  return m.life.length || lost.length || m.arrives!.length || m.out!.length ? m : null;
}

/** How much it matters to the player who missed it. */
const weight = (m: Moment, before: TableState) => {
  const mine = new Set(before.players[SEAT].zones.battlefield);
  const lost = [...m.dies, ...m.leaves].filter((i) => mine.has(i)).length;
  const hurt = m.life.find((l) => l.seat === SEAT)?.n ?? 0;
  return (m.dies.length + m.leaves.length >= 3 ? 100 : 0) + lost * 20 + Math.abs(hurt) * 5 + m.dies.length * 4 + m.leaves.length * 4 + m.life.reduce((n, l) => n + Math.abs(l.n), 0) + (m.aimsAt.includes(SEAT) || m.aims.some((i) => mine.has(i)) ? 10 : 0);
};

export function awayRecap(before: TableState, after: TableState, awayMs: number): Moment[] {
  if (awayMs < AWAY_MS || after.seq <= before.seq || before.phase !== 'playing' || after.phase !== 'playing') return [];
  if (after.turn < before.turn || before.players.length !== after.players.length || after.players.length < 2) return [];
  const all = momentsBetween(before, after, { long: true }).filter((m) => !plain(m));
  const best = new Set([...all].sort((a, b) => weight(b, before) - weight(a, before)).slice(0, MOST));
  const told = all.filter((m) => best.has(m));
  const sum = changedSince(before, after);
  if (!sum) return told;
  // What was played adds up to all of it: once is enough.
  const said = (seat: number) => told.reduce((n, m) => n + (m.life.find((l) => l.seat === seat)?.n ?? 0), 0);
  if (told.length && !sum.arrives!.length && !sum.out!.length
    && after.players.every((p) => said(p.seat) === (sum.life.find((l) => l.seat === p.seat)?.n ?? 0))
    && [...sum.dies, ...sum.leaves].every((i) => told.some((m) => m.dies.includes(i) || m.leaves.includes(i)))) return told;
  return [...told, sum];
}
