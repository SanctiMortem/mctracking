/**
 * What a card let go on the combat lane does to the picks (the approved board, scenes 2 and 4): sent at a player, moved to
 * another, joined to the pile already there, taken back home, or refused with a word. One creature per gesture, of a pile
 * too; how many go is then set in the bottom bar (`countAt`). Pure: the hook is useCombatPick.ts.
 */
import type { TableState } from '@/game';

import { type CombatAsk, countsOf, type Pairs, pileAmong, spreadPile } from './combatPick';

/** The part of a pile that stands at one player, or in front of one attacker. */
export interface LanePile { iid: string; at: string }
export interface LaneDrop {
  pairs: Pairs;
  /** Who moved, so its card settles from under the finger. */
  moved: string[];
  /** A pile now stands there: its count goes to the bottom bar. */
  pile: LanePile | null;
  refused?: boolean;
}

const at = (pairs: Pairs, iid: string, key: string) => !!pairs.get(iid)?.includes(key);
/** Those of the pile that stand there. */
export const standing = (state: TableState, ask: CombatAsk, pairs: Pairs, p: LanePile): string[] => pileAmong(state, ask, p.iid).filter((x) => at(pairs, x, p.at));

/**
 * `from`: where in the lane it was taken (null: from its row). `to`: whom or what it was let go at (several: attackers
 * drawn as one card, the first it can still take), null: on your side.
 */
export function dropOn(state: TableState, ask: CombatAsk, pairs: Pairs, iid: string, from: string | null, to: readonly string[] | null): LaneDrop {
  const all = pileAmong(state, ask, iid);
  const group = from ? all.filter((x) => at(pairs, x, from)) : [];
  if (!to) {
    // Home (one that blocks several keeps the others).
    const next = new Map(pairs);
    for (const x of group) { const rest = pairs.get(x)!.filter((k) => k !== from); if (rest.length) next.set(x, rest); else next.delete(x); }
    return { pairs: next, moved: group, pile: null };
  }
  const nothing: LaneDrop = { pairs, moved: [], pile: null };
  if (from && to.includes(from)) return { ...nothing, pile: all.length > 1 ? { iid, at: from } : null };
  if (ask.kind === 'attack') {
    const key = to[0], able = (x: string) => !!ask.options[x]?.includes(key);
    // (From the pile at home the last of it: the card drawn there stays the same card.)
    const go = from ? group.filter(able) : all.filter((x) => !pairs.has(x) && able(x)).slice(-1);
    if (!go.length) return { ...nothing, refused: true };
    const next = new Map(pairs);
    for (const x of go) next.set(x, [key]);
    return { pairs: next, moved: go, pile: all.length > 1 ? { iid: go[0], at: key } : null };
  }
  const legal = to.filter((k) => all.some((x) => ask.options[x]?.includes(k)));
  const taken = new Set([...pairs.values()].flat());
  const key = legal.find((k) => !taken.has(k)) ?? legal[0];
  if (!key) return { ...nothing, refused: true };
  const counts = countsOf(pairs, all), n = from ? group.length : 1;
  // (One that may block several more blocks this one too; else it moves.)
  if (from && !group.every((x) => pairs.get(x)!.length < (ask.room[x] ?? 1))) counts.set(from, 0);
  const next = spreadPile(ask, pairs, all, counts.set(key, (counts.get(key) ?? 0) + n));
  if (!next) return { ...nothing, refused: true };
  return { pairs: next, moved: all.filter((x) => at(next, x, key) && !at(pairs, x, key)), pile: all.length > 1 ? { iid: all.find((x) => at(next, x, key))!, at: key } : null };
}

/** How many of this pile stand there, how many the pile is, and how many could at most (the rest stands elsewhere, or can't go). */
export function pileThere(state: TableState, ask: CombatAsk, pairs: Pairs, p: LanePile): { n: number; of: number; most: number } {
  const all = pileAmong(state, ask, p.iid), n = standing(state, ask, pairs, p).length;
  const free = all.filter((x) => (ask.options[x] ?? []).includes(p.at) && !at(pairs, x, p.at) && (pairs.get(x)?.length ?? 0) < (ask.room[x] ?? 1)).length;
  return { n, of: all.length, most: n + free };
}

/** `n` of the pile there; the others stay where they are. None left: they are all home, or elsewhere. */
export function countAt(state: TableState, ask: CombatAsk, pairs: Pairs, p: LanePile, n: number): { pairs: Pairs; pile: LanePile | null } {
  const all = pileAmong(state, ask, p.iid), there = standing(state, ask, pairs, p);
  const want = Math.max(0, Math.min(n, pileThere(state, ask, pairs, p).most));
  let next: Pairs = pairs;
  if (ask.kind === 'attack') {
    const m = new Map(pairs);
    // (The card that stands there stays the same card: the last to come is the first to go.)
    for (const x of there.filter((y) => y !== p.iid).slice(0, Math.max(0, there.length - want))) m.delete(x);
    if (!want) for (const x of there) m.delete(x);
    if (want > there.length) for (const x of all.filter((y) => !pairs.has(y) && ask.options[y]?.includes(p.at)).slice(there.length - want)) m.set(x, [p.at]);
    next = m;
  } else next = spreadPile(ask, pairs, all, countsOf(pairs, all).set(p.at, want)) ?? pairs;
  const left = standing(state, ask, next, p);
  return { pairs: next, pile: left.length ? { iid: left.includes(p.iid) ? p.iid : left[0], at: p.at } : null };
}
