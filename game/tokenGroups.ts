/**
 * Identical tokens shown as one card with a count (display only: the table keeps each token as
 * its own object). Identical = same definition, controller, tapped state, face, counters, and
 * nothing attached to or from them.
 */
import type { SeatId, TableState } from './types';

function keyOf(state: TableState, iid: string, hosts: Set<string>): string | null {
  // (A token something is attached to, or attached itself, stands alone.)
  const c = state.cards[iid];
  if (!c || !c.isToken || c.attachedTo || hosts.has(iid)) return null;
  const counters = Object.entries(c.counters).filter(([, n]) => n).sort().map(([k, n]) => `${k}:${n}`).join(',');
  return [c.defId, c.copyOf ?? '', c.controller, c.tapped ? 1 : 0, c.faceDown ? 1 : 0, c.faceIndex, counters].join('|');
}

/** For one seat's battlefield: leader iid → every token in its group (leader first), for groups of 2 or more. */
export function tokenGroups(state: TableState, seat: SeatId, zone: 'battlefield' | 'phased' = 'battlefield'): Map<string, string[]> {
  // `phased`: the seat's phased-out permanents (702.26), grouped among themselves the same way.
  const ids = state.players[seat]?.zones[zone] ?? [];
  const hosts = new Set(ids.flatMap((id) => (state.cards[id]?.attachedTo ? [state.cards[id].attachedTo!] : [])));
  const byKey = new Map<string, string[]>();
  for (const id of ids) {
    const k = keyOf(state, id, hosts);
    if (!k) continue;
    const g = byKey.get(k);
    if (g) g.push(id); else byKey.set(k, [id]);
  }
  const out = new Map<string, string[]>();
  for (const g of byKey.values()) if (g.length > 1) out.set(g[0], g);
  return out;
}

/** The group a token belongs to (itself alone when it has no twins). */
export function groupOf(state: TableState, iid: string): string[] {
  const c = state.cards[iid];
  if (!c) return [iid];
  const owner = state.players.find((p) => p.zones.battlefield.includes(iid))?.seat;
  if (owner === undefined) return [iid];
  for (const g of tokenGroups(state, owner).values()) if (g.includes(iid)) return g;
  return [iid];
}

/**
 * The identical tokens among `ids` (any seats): leader → the group (leader first), every id once; a card
 * with no twin among them is its own group of one. For questions that offer a pile as one choice.
 */
export function twinsAmong(state: TableState, ids: string[]): Map<string, string[]> {
  const hosts = new Set(Object.values(state.cards).flatMap((c) => (c.attachedTo ? [c.attachedTo] : [])));
  const byKey = new Map<string, string[]>();
  const out = new Map<string, string[]>();
  for (const id of ids) {
    const k = keyOf(state, id, hosts);
    if (!k) { out.set(id, [id]); continue; }
    const g = byKey.get(k);
    if (g) g.push(id);
    else { const fresh = [id]; byKey.set(k, fresh); out.set(id, fresh); }
  }
  return out;
}
