/**
 * A board's rows hold still while the live show tells what just left them (the owner's show, 2026-12-29: nothing closes up
 * under what is shown). The table is drawn once, by the news itself, with everything where it lay; when the show has told it
 * (laneHold.ts `setTelling`) that one board is drawn again, closed up. Nothing else hears of it.
 * What left is drawn in its place too until the show's copy covers it (`ghosts`; laneHold.ts `pictured`).
 */
import { useRef, useSyncExternalStore } from 'react';

import type { TableState } from '@/game';
import { tokenGroups } from '@/game/tokenGroups';

import { attachmentsByHost } from './attachments';
import { type Field, keptPlaces, type Spot } from './fieldLayout';
import { onTelling, pictured, tellsOf } from './laneHold';
import { CARD_W } from './tableSizes';

export interface HeldRows {
  /** The cards that left, whose places are kept. */
  ids: readonly string[];
  /** The rows as they lay, without them; null: this board is not drawn large, or somebody new came to it. */
  field: Field | null;
  /** The small board's pictures in the order they had. */
  order: readonly string[];
  /** Of `ids`, those with a picture of their own (the first of a pile that is gone whole): it stays for now. */
  ghosts: readonly string[];
  /** The large board back to front as it lay, those among them. */
  draw: readonly string[];
}
/** How far a card's attached ones look out from behind it, each its own step: the one at `i` of `n`. Yours up, the others' down. */
export const peekOf = (seat: number, i: number, n: number): number => (seat === 0 ? -1 : 1) * (n - i) * CARD_W * 0.3;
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
        const piles = tokenGroups(was.state, p.seat), heads = new Map([...piles.values()].flatMap((g) => g.map((id): [string, string] => [id, g[0]])));
        // (A pile some of whom are still there is still drawn; one of it that is gone never was, unless it was the first.)
        const ghosts = [...(kept?.ghosts ?? []).filter((x) => !here.has(x) && pictured(was.state, x)), ...left.filter((x) => (heads.get(x) ?? x) === x && !piles.get(x)?.some((y) => here.has(y)))];
        // What was on a creature that is gone and is still there stays where it looked out from behind it.
        const fallen = new Map<string, Spot>(), under = new Map<string, string>();
        if (lay) for (const [host, on] of attachmentsByHost(was.state, left)) { const s = lay.spots.get(host); if (s) on.forEach((x, i) => { if (here.has(x)) { fallen.set(x, { x: s.x, y: s.y + peekOf(p.seat, i, on.length) }); under.set(x, host); } }); }
        const field = fresh && lay ? keptPlaces(fresh, lay, heads, fallen) : null, lain = new Map((kept?.draw.length ? kept.draw : lay?.order ?? []).map((id, i) => [id, i]));
        const depth = (id: string) => lain.get(id) ?? (under.has(id) ? (lain.get(under.get(id)!) ?? 0) - 0.5 : lain.get(heads.get(id) ?? '') ?? 0);
        const draw = field ? [...field.order, ...ghosts.filter((x) => lain.has(x))].sort((a, b) => depth(a) - depth(b)) : [];
        next.set(p.seat, { ids, field, order: kept?.order ?? was.order(was.state, p.seat), ghosts, draw });
      }
      if (next.size) held = next;
    }
    last.current = { state, fields, order, held };
  } else was.order = order;
  return last.current.held;
}
