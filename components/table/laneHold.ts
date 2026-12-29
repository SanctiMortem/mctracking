/**
 * The place of a card that died or left while the combat lane is open, kept empty until the live show has told it
 * (BoardShow.tsx): nobody closes up into it, so what is shown of it lies exactly where it stood and over nobody. Then the
 * others close up as they always did. Without the show nothing is held.
 */
import { useSyncExternalStore } from 'react';

import type { TableState } from '@/game';

import type { StageFight, StageInput } from './stageLayout';

type Input = Omit<StageInput, 'width' | 'height' | 'line'>;
/** One such place: the card's key, whose id the show tells it by, and where among the others it was. */
export interface HeldPlace { key: string; iids: string[]; at: { in: 'pictures'; seat: number; i: number } | { in: 'fight'; seat: number | null; group: string; g: number; i: number; /** As it was: who stood in front of it took room too. */ was: StageFight } | { in: 'blockers'; of: string; i: number } | { in: 'others'; key: string; i: number } }

const fightsOf = (o: Input) => [...o.parts.flatMap((p) => p.groups.flatMap((g) => g.fights)), ...(o.foes ?? [])];

export function placeIn(o: Input, key: string): HeldPlace['at'] | null {
  for (const p of o.parts) {
    const i = p.pictures.indexOf(key);
    if (i >= 0) return { in: 'pictures', seat: p.seat, i };
    for (const [g, x] of p.groups.entries()) { const f = x.fights.findIndex((q) => q.key === key); if (f >= 0) return { in: 'fight', seat: p.seat, group: x.key, g, i: f, was: x.fights[f] }; }
  }
  const foe = (o.foes ?? []).findIndex((q) => q.key === key);
  if (foe >= 0) return { in: 'fight', seat: null, group: '', g: 0, i: foe, was: o.foes![foe] };
  for (const q of fightsOf(o)) { const i = q.blockers.indexOf(key); if (i >= 0) return { in: 'blockers', of: q.key, i }; }
  for (const q of o.others ?? []) { const i = q.ids.indexOf(key); if (i >= 0) return { in: 'others', key: q.key, i }; }
  return null;
}

const into = <T,>(list: readonly T[], i: number, x: T): T[] => [...list.slice(0, i), x, ...list.slice(i)];

/** The lane with those places still in it. (Attackers first: a blocker's place is under its attacker's.) */
export function withHeld<I extends Input>(input: I, held: readonly HeldPlace[]): I {
  let o: I = input;
  const dead = new Set(held.map((h) => h.key));
  const order = (h: HeldPlace) => (h.at.in === 'fight' ? h.at.g * 1000 : 1e6) + h.at.i;
  for (const { key, at } of [...held].sort((a, b) => order(a) - order(b))) {
    if (placeIn(o, key)) continue;
    if (at.in === 'pictures') o = { ...o, parts: o.parts.map((p) => (p.seat === at.seat ? { ...p, pictures: into(p.pictures, at.i, key) } : p)) };
    else if (at.in === 'others') o = { ...o, others: o.others?.map((q) => (q.key === at.key ? { ...q, ids: into(q.ids, at.i, key) } : q)) };
    else if (at.in === 'fight') {
      // (Those in front of it may stand elsewhere now, so only their room is kept.)
      const mine: StageFight = { ...at.was, blockers: at.was.blockers.map((b) => (dead.has(b) ? b : b.startsWith('~') ? b : `~${b}`)) };
      if (at.seat === null) { if (o.foes) o = { ...o, foes: into(o.foes, at.i, mine) }; }
      else o = { ...o, parts: o.parts.map((p) => (p.seat !== at.seat ? p : { ...p, groups: p.groups.some((g) => g.key === at.group) ? p.groups.map((g) => (g.key === at.group ? { ...g, fights: into(g.fights, at.i, mine) } : g)) : into(p.groups, at.g, { key: at.group, fights: [mine] }) })) };
    } else {
      const add = (q: StageFight): StageFight => (q.key === at.of ? { ...q, blockers: into(q.blockers, at.i, key) } : q);
      o = { ...o, parts: o.parts.map((p) => ({ ...p, groups: p.groups.map((g) => ({ ...g, fights: g.fights.map(add) })) })), foes: o.foes?.map(add) };
    }
  }
  return o;
}

/** What the show is telling or will tell, and of which table that was said. */
let telling: { state: TableState | null; ids: ReadonlySet<string> } = { state: null, ids: new Set() };
const tell = new Set<() => void>();
const listen = (f: () => void) => { tell.add(f); return () => { tell.delete(f); }; };
export const onTelling = listen;
/** The show has not seen this table yet, or it tells of one of these. */
export const tellsOf = (state: TableState, ids: readonly string[]): boolean => telling.state !== state || ids.some((x) => telling.ids.has(x));
/** It is telling something now, whether or not a card left for it. */
let busy = false;
export const isTelling = (): boolean => busy;
export function setTelling(state: TableState, ids: ReadonlySet<string>, now = ids.size > 0): void { telling = { state, ids }; busy = now; for (const f of [...tell]) f(); }
/** Of these places, the ones to keep: all of them until the show has seen this table, then those it still tells. (Heard only by a lane that holds one.) */
export function useStillTold(state: TableState, held: readonly HeldPlace[]): readonly HeldPlace[] {
  const keep = (h: HeldPlace) => tellsOf(state, h.iids);
  const keys = useSyncExternalStore(listen, () => held.filter(keep).map((h) => h.key).join(' '));
  if (!held.length) return held;
  const on = new Set(keys.split(' '));
  return held.every((h) => on.has(h.key)) ? held : held.filter((h) => on.has(h.key));
}
