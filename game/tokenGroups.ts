/**
 * Identical tokens shown as one card with a count (display only: the table keeps each token as
 * its own object). Identical = same definition, controller, tapped state, face, counters, and
 * nothing attached to or from them; and, for what the boards draw, nothing about one of them alone that its numbers or
 * marks show: the damage on it, what an effect gives only it. A pile shows its first card's numbers for all of it.
 */
import type { SeatId, TableState } from './types';

interface Shown { damage?: Record<string, number>; pumps?: { iid: string }[]; effects?: { iid: string }[] }
const shownOf = new WeakMap<object, Map<string, string>>();
/** What is true of one permanent alone now, by its id (worked out once for each state of the rules). */
function apartNow(state: TableState): Map<string, string> | undefined {
  const o = (state.rules as { overlay?: Shown } | undefined)?.overlay;
  if (!o) return undefined;
  let m = shownOf.get(o);
  if (m) return m;
  const said = new Map<string, string[]>();
  const add = (iid: string, s: string) => { const l = said.get(iid); if (l) l.push(s); else said.set(iid, [s]); };
  for (const [iid, n] of Object.entries(o.damage ?? {})) if (n) add(iid, `d${n}`);
  // (Who made it and when is left out: the same spell on all of them keeps them together.)
  for (const x of [...(o.pumps ?? []), ...(o.effects ?? [])]) if (x.iid && state.cards[x.iid]?.isToken) add(x.iid, JSON.stringify({ ...x, iid: 0, seq: 0, by: 0, turn: 0, source: 0, sourceSeq: 0 }));
  m = new Map([...said].map(([iid, l]) => [iid, l.sort().join()]));
  shownOf.set(o, m);
  return m;
}

/** What sets this token apart from its twins now (the damage on it, an effect of its own), as one word to compare; '' for nothing. */
export const tokenApart = (state: TableState, iid: string): string => (state.cards[iid]?.isToken ? apartNow(state)?.get(iid) ?? '' : '');

function keyOf(state: TableState, iid: string, hosts: Set<string>, apart?: Map<string, string>): string | null {
  // (A token something is attached to, or attached itself, stands alone.)
  const c = state.cards[iid];
  if (!c || !c.isToken || c.attachedTo || hosts.has(iid)) return null;
  const counters = Object.entries(c.counters).filter(([, n]) => n).sort().map(([k, n]) => `${k}:${n}`).join(',');
  return [c.defId, c.copyOf ?? '', c.controller, c.tapped ? 1 : 0, c.faceDown ? 1 : 0, c.faceIndex, counters, apart?.get(iid) ?? ''].join('|');
}

/** For one seat's battlefield: leader iid → every token in its group (leader first), for groups of 2 or more. */
export function tokenGroups(state: TableState, seat: SeatId, zone: 'battlefield' | 'phased' = 'battlefield'): Map<string, string[]> {
  // `phased`: the seat's phased-out permanents (702.26), grouped among themselves the same way.
  const ids = state.players[seat]?.zones[zone] ?? [];
  const hosts = new Set(ids.flatMap((id) => (state.cards[id]?.attachedTo ? [state.cards[id].attachedTo!] : [])));
  const byKey = new Map<string, string[]>(), apart = apartNow(state);
  for (const id of ids) {
    const k = keyOf(state, id, hosts, apart);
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
 * with no twin among them is its own group of one. For questions that offer a pile as one choice. `shown`: as the boards
 * draw them (a hurt one apart); without it, as the engine asks about them, on every version of it.
 */
export function twinsAmong(state: TableState, ids: string[], shown = false): Map<string, string[]> {
  const hosts = new Set(Object.values(state.cards).flatMap((c) => (c.attachedTo ? [c.attachedTo] : [])));
  const byKey = new Map<string, string[]>();
  const out = new Map<string, string[]>(), apart = shown ? apartNow(state) : undefined;
  for (const id of ids) {
    const k = keyOf(state, id, hosts, apart);
    if (!k) { out.set(id, [id]); continue; }
    const g = byKey.get(k);
    if (g) g.push(id);
    else { const fresh = [id]; byKey.set(k, fresh); out.set(id, fresh); }
  }
  return out;
}
