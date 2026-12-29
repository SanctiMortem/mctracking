/**
 * A board's rows hold still while the live show tells what just left them (the owner's show, 2026-12-29: nothing closes up
 * under what is shown). The table is drawn once, by the news itself, with everything where it lay; when the show has told it
 * (laneHold.ts `setTelling`) that one board is drawn again, closed up. Nothing else hears of it.
 */
import { useRef, useSyncExternalStore } from 'react';

import type { TableState } from '@/game';
import { tokenGroups } from '@/game/tokenGroups';

import { type Field, keptPlaces } from './fieldLayout';
import { onTelling, tellsOf } from './laneHold';

export interface HeldRows {
  /** The cards that left, whose places are kept. */
  ids: readonly string[];
  /** The rows as they lay, without them; null: this board is not drawn large, or somebody new came to it. */
  field: Field | null;
  /** The small board's pictures in the order they had. */
  order: readonly string[];
}
export type HeldBoards = ReadonlyMap<number, HeldRows>;
const NONE: HeldBoards = new Map();

/** Still kept for this table: until the show has seen it, then for as long as it tells of one of them. */
export const stillHeld = (state: TableState, h: HeldRows | undefined): h is HeldRows => !!h && tellsOf(state, h.ids);
/** The same, heard by the board that keeps them (and by no other). */
export const useHeld = (state: TableState, held: HeldBoards | undefined, seats: readonly number[]): string =>
  useSyncExternalStore(onTelling, () => (held?.size ? seats.filter((s) => stillHeld(state, held.get(s))).join() : ''));

/** `on`: the live show is on, and the table isn't standing still or closing up for another reason. `order`: how a small board had its pictures (OpponentGlance.tsx), asked only when one of them left. */
export function useHeldRows(state: TableState, fields: Map<number, Field>, on: boolean, order: (state: TableState, seat: number) => string[]): HeldBoards {
  const last = useRef({ state, fields, order, held: NONE });
  const was = last.current;
  if (was.state !== state || was.fields !== fields || (!on && was.held.size)) {
    let held = NONE;
    // (The same table laid out anew, a turned phone: the old places mean nothing on it.)
    if (on && was.state !== state && state.seq > was.state.seq && state.turn === was.state.turn && was.state.players.length === state.players.length) {
      const next = new Map<number, HeldRows>();
      for (const p of state.players) {
        const h = was.held.get(p.seat), kept = stillHeld(was.state, h) ? h : undefined, here = new Set(p.zones.battlefield);
        const left = was.state.players[p.seat].zones.battlefield.filter((x) => !here.has(x));
        const ids = [...(kept?.ids ?? []), ...left].filter((x) => !here.has(x));
        if (!ids.length) continue;
        const fresh = fields.get(p.seat), lay = kept?.field ?? was.fields.get(p.seat);
        const heads = new Map([...tokenGroups(was.state, p.seat).values()].flatMap((g) => g.map((id): [string, string] => [id, g[0]])));
        next.set(p.seat, { ids, field: fresh && lay ? keptPlaces(fresh, lay, heads) : null, order: kept?.order ?? was.order(was.state, p.seat) });
      }
      if (next.size) held = next;
    }
    last.current = { state, fields, order, held };
  } else was.order = order;
  return last.current.held;
}
