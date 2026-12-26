/**
 * Moving a commander by hand (Gabo, 2026-12-25: a commander ended up on top of his library by a move by hand and
 * nobody could find it): into a graveyard or a library it is asked first. Every way of moving a card by hand asks
 * here whether its move needs the question, so they all agree. Moves the rules engine makes don't come through
 * here: it asks its own command-zone question (903.9).
 *
 * Pure functions of the table as one seat holds it. A commander that seat can't see (face down, or somewhere in a
 * library) is never pointed out: the question itself would say what the card is.
 */
import { locate } from './core';
import type { SeatId, TableEvent, TableState, ZoneId } from './types';
import { canSee, HIDDEN_DEF_ID } from './view';

/** The zones a commander doesn't go to by hand without a question. */
export const ASK_BEFORE: readonly ZoneId[] = ['graveyard', 'library'];

export interface CommanderMove {
  iid: string;
  /** Whose commander it is: the zone it goes to is theirs. */
  owner: SeatId;
  from: ZoneId;
  to: ZoneId;
  where?: 'top' | 'bottom';
}

/** A commander whose face `seat` may see. (A card face down for this phone keeps its `commander` mark in the view.) */
function knownCommander(state: TableState, iid: string, seat: SeatId): boolean {
  const c = state.cards[iid];
  return !!c?.commander && c.defId !== HIDDEN_DEF_ID && (!c.faceDown || canSee(state, iid, seat));
}

/** The cards an event puts somewhere else. Milling names no cards: only a top card this seat already sees counts. */
function moved(state: TableState, e: TableEvent, seat: SeatId): { iids: string[]; to: ZoneId; where?: 'top' | 'bottom' } | null {
  if (e.type === 'move') return { iids: e.iids, to: e.to, ...(e.to === 'library' ? { where: e.where ?? 'top' } : {}) };
  if (e.type === 'mill') return { iids: (state.players[e.seat]?.zones.library ?? []).slice(0, Math.max(0, e.count)).filter((iid) => canSee(state, iid, seat)), to: 'graveyard' };
  return null;
}

/** The commanders these moves by hand would put where `seat` is asked first; empty: just do it. */
export function commandersToAsk(state: TableState, events: TableEvent[], seat: SeatId): CommanderMove[] {
  const out: CommanderMove[] = [];
  for (const e of events) {
    const m = moved(state, e, seat);
    if (!m || !ASK_BEFORE.includes(m.to)) continue;
    for (const iid of m.iids) {
      if (!knownCommander(state, iid, seat) || out.some((x) => x.iid === iid)) continue;
      const from = locate(state, iid)?.zone;
      // (Already there: put back on top after a look, it goes nowhere.)
      if (!from || from === m.to) continue;
      out.push({ iid, owner: state.cards[iid].owner, from, to: m.to, ...(m.where ? { where: m.where } : {}) });
    }
  }
  return out;
}

/** The same moves with those commanders in the command zone instead (903.9); every other card goes where it was sent. */
export function toCommandZoneInstead(state: TableState, events: TableEvent[], seat: SeatId): TableEvent[] {
  const asked = commandersToAsk(state, events, seat);
  // One in the command zone already stays there: no move.
  const go = asked.filter((x) => x.from !== 'command').map((x) => x.iid);
  const all = new Set(asked.map((x) => x.iid));
  const out: TableEvent[] = go.length ? [{ type: 'move', seat, iids: go, to: 'command' }] : [];
  for (const e of events) {
    if (e.type === 'move' && e.iids.some((iid) => all.has(iid))) {
      const keep = e.iids.map((_, i) => i).filter((i) => !all.has(e.iids[i]));
      if (keep.length) out.push({ ...e, iids: keep.map((i) => e.iids[i]), ...(e.positions ? { positions: keep.map((i) => e.positions![i]) } : {}) });
    } else if (e.type === 'mill') {
      const top = (state.players[e.seat]?.zones.library ?? []).slice(0, Math.max(0, e.count));
      const count = e.count - top.filter((iid) => all.has(iid)).length;
      if (count > 0) out.push({ ...e, count });
    } else out.push(e);
  }
  return out;
}
