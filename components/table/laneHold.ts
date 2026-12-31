/**
 * The place of a card that died or left while the combat lane is open, kept empty until the live show has told it
 * (BoardShow.tsx): nobody closes up into it, so what is shown of it lies exactly where it stood and over nobody. Then the
 * others close up as they always did. Without the show nothing is held.
 */
import { useRef, useSyncExternalStore } from 'react';

import type { TableState } from '@/game';

import type { StageFight, StageInput } from './stageLayout';
import type { StageCardInfo, StageModel } from './stageModel';

type Input = Omit<StageInput, 'width' | 'height' | 'line'>;
/** One such place: the card's key, whose id the show tells it by, and where among the others it was. */
export interface HeldPlace { key: string; iids: string[]; /** The totals as they were while it lived, by their key: drawn until its death is seen (useSum). */ sums?: ReadonlyMap<string, number>; /** Those that blocked it, as they stood: they leave the lane as its death is seen, not before (useStaying). */ mates?: readonly StageCardInfo[]; at: { in: 'pictures'; seat: number; i: number } | { in: 'fight'; seat: number | null; group: string; g: number; i: number; /** As it was: who stood in front of it took room too. */ was: StageFight } | { in: 'blockers'; of: string; i: number } | { in: 'others'; key: string; i: number } }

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
export function withHeld<I extends Input>(input: I, held: readonly HeldPlace[], /** Of those who blocked it, who still stands there. */ stays?: ReadonlySet<string>): I {
  let o: I = input;
  const dead = new Set(held.map((h) => h.key));
  const order = (h: HeldPlace) => (h.at.in === 'fight' ? h.at.g * 1000 : 1e6) + h.at.i;
  for (const { key, at } of [...held].sort((a, b) => order(a) - order(b))) {
    if (placeIn(o, key)) continue;
    if (at.in === 'pictures') o = { ...o, parts: o.parts.map((p) => (p.seat === at.seat ? { ...p, pictures: into(p.pictures, at.i, key) } : p)) };
    else if (at.in === 'others') o = { ...o, others: o.others?.map((q) => (q.key === at.key ? { ...q, ids: into(q.ids, at.i, key) } : q)) };
    else if (at.in === 'fight') {
      // (Those in front of it may stand elsewhere now, so only their room is kept.)
      const mine: StageFight = { ...at.was, blockers: at.was.blockers.map((b) => (dead.has(b) || stays?.has(b) ? b : b.startsWith('~') ? b : `~${b}`)) };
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
/** What it told last is out of sight, with nothing to tell after it: the line under the table may go, while the show ends unseen. */
let lineFree = false;
export const isTelling = (): boolean => busy && !lineFree;
export function freeLine(): void { if (lineFree) return; lineFree = true; for (const f of [...tell]) f(); }
export function setTelling(state: TableState, ids: ReadonlySet<string>, now = ids.size > 0, /** Another one is told from here on. */ next = false): void { telling = { state, ids }; busy = now; if (!now || next) lineFree = false; if (!now) { arrived = new Set(); struck = new Set(); pictures = new Set(); } for (const f of [...tell]) f(); }
/** Of these places, the ones to keep: all of them until the show has seen this table, then those it still tells. (Heard only by a lane that holds one.) */
export function useStillTold(state: TableState, held: readonly HeldPlace[]): readonly HeldPlace[] {
  const keep = (h: HeldPlace) => tellsOf(state, h.iids);
  const keys = useSyncExternalStore(listen, () => held.filter(keep).map((h) => h.key).join(' '));
  if (!held.length) return held;
  const on = new Set(keys.split(' '));
  return held.every((h) => on.has(h.key)) ? held : held.filter((h) => on.has(h.key));
}

/**
 * The cards that are gone, and whose picture the table keeps drawing where it lay until the show's own copy covers it (Gabo,
 * 2026-12-30: a creature killed by a spell nobody was stopped for was away for 0.3 s and faded back in to be hit). Only the
 * picture: everything else of the table is as the news says. `covering`: what the show's copies cover now.
 */
let pictures: ReadonlySet<string> = new Set(), covering: ReadonlySet<string> = new Set();
/** Of what is told from here on, these keep their picture. (Said just before `setTelling`, which tells everybody.) */
export function keepPictures(ids: readonly string[]): void { pictures = new Set(ids.filter((x) => !covering.has(x))); }
/** The show's copies lie over these now (`gone`: and over all it tells of; one it does not draw goes with them): the table lets go of its own. */
export function cover(ids: readonly string[], gone: readonly string[] = []): void {
  covering = new Set([...covering, ...ids]);
  if (![...ids, ...gone].some((x) => pictures.has(x))) return;
  const off = new Set([...ids, ...gone]);
  pictures = new Set([...pictures].filter((x) => !off.has(x)));
  for (const f of [...tell]) f();
}
/** It covers nothing any more. (What the table let go of stays away.) */
export function uncover(): void { covering = new Set(); }
/** This card, gone from this table, is still drawn where it lay. */
export const pictured = (state: TableState, id: string): boolean => (telling.state !== state ? !covering.has(id) : pictures.has(id));
const never = () => () => {};
/** Its place, or small picture, is out of sight now. Heard by that one alone, and by none that is not a card gone (`of`: the table without it). */
export const usePictureGone = (of: TableState | undefined, id: string | undefined): boolean => useSyncExternalStore(of ? listen : never, () => !!of && !!id && !pictured(of, id));

/** The cards whose death, or leaving, has been seen. */
let struck: ReadonlySet<string> = new Set();
export function strike(ids: readonly string[]): void { if (!ids.length) return; struck = new Set([...struck, ...ids]); for (const f of [...tell]) f(); }
/** A total of the lane as it is to be drawn now: without the card that died only once its death was seen. Heard only by the number itself. */
export function useSum(state: TableState, held: readonly HeldPlace[], key: string, now: number): number {
  return useSyncExternalStore(listen, () => held.find((h) => h.sums && tellsOf(state, h.iids) && !h.iids.every((x) => struck.has(x)))?.sums?.get(key) ?? now);
}

/** The places whose death was not seen yet and that somebody blocked: those stay in the lane until then. (Heard only while there is one: the lane is drawn once more, as they leave.) */
export function useStaying(state: TableState, held: readonly HeldPlace[]): string {
  return useSyncExternalStore(listen, () => held.filter((h) => h.mates?.length && tellsOf(state, h.iids) && !h.iids.every((x) => struck.has(x))).map((h) => h.key).join(' '));
}
/** `stays`: the fights whose attacker died, unseen yet, with the cards still in front of it. */
export interface HeldModel extends StageModel { stays?: { key: string; blockers: string[] }[] }
/** The lane with the places still in it, and in front of those in `staying` whoever blocked them and is still on the table. */
export function heldModel(m: StageModel, held: readonly HeldPlace[], staying: string, here: (iid: string) => boolean): HeldModel {
  const on = new Set(staying.split(' ')), fights = new Set([...m.cards.values()].flatMap((c) => (c.role === 'picture' ? [] : c.iids)));
  const stays = held.flatMap((h) => { const mates = on.has(h.key) ? (h.mates ?? []).filter((c) => c.iids.every((x) => here(x) && !fights.has(x))) : []; return mates.length ? [{ key: h.key, mates }] : []; });
  if (!stays.length) return { ...m, input: withHeld(m.input, held) };
  // (They are no pictures of their player's yet.)
  const mates = stays.flatMap((x) => x.mates), busy = new Set(mates.flatMap((c) => c.iids)), cards = new Map(m.cards), now = new Map<string, string | null>();
  for (const [key, c] of m.cards) {
    if (!c.iids.some((x) => busy.has(x))) continue;
    const iids = c.iids.filter((x) => !busy.has(x));
    cards.delete(key); now.set(key, iids[0] ?? null);
    if (iids.length) cards.set(iids[0], { ...c, key: iids[0], iids });
  }
  for (const c of mates) cards.set(c.key, c);
  const input = { ...m.input, parts: m.input.parts.map((p) => (p.pictures.some((k) => now.has(k)) ? { ...p, pictures: p.pictures.flatMap((k) => (now.has(k) ? now.get(k) ?? [] : [k])) } : p)) };
  return { ...m, cards, input: withHeld(input, held, new Set(mates.map((c) => c.key))), stays: stays.map((x) => ({ key: x.key, blockers: x.mates.map((c) => c.key) })) };
}

/** The bounced cards whose picture has reached the hand. */
let arrived: ReadonlySet<string> = new Set();
export function arrive(ids: readonly string[]): void { if (!ids.length) return; arrived = new Set([...arrived, ...ids]); for (const f of [...tell]) f(); }

interface Coming { /** In the hand. */ id: string; /** As it was called on the table (a card has a new name in a hidden zone). */ was: string }
/** What came to your hand from the table between these two. */
function cameHome(before: TableState, after: TableState, seat: number): Coming[] {
  const old = before.players[seat]?.zones.hand, hand = after.players[seat]?.zones.hand;
  if (!old || !hand || old === hand || after.seq <= before.seq) return [];
  const had = new Set(old), fresh = hand.filter((x) => !had.has(x));
  if (!fresh.length) return [];
  const here = new Set(after.players.flatMap((p) => p.zones.battlefield));
  const left = before.players.flatMap((p) => p.zones.battlefield).filter((x) => !here.has(x) && before.cards[x]?.owner === seat);
  return fresh.flatMap((id) => { const k = left.findIndex((x) => x === id || before.cards[x].defId === after.cards[id]?.defId); return k < 0 ? [] : [{ id, was: left.splice(k, 1)[0] }]; });
}
/** The cards of your hand that are still on their way there: the live show carries them (ShowStage.tsx), the hand takes each as it arrives. */
export function useOnTheWay(state: TableState, seat: number, on: boolean): ReadonlySet<string> {
  const seen = useRef<{ state: TableState; coming: Coming[] }>({ state, coming: [] });
  const still = (c: Coming) => !arrived.has(c.was) && tellsOf(seen.current.state, [c.was]);
  if (seen.current.state !== state) {
    const { state: was, coming } = seen.current, kept = coming.filter((c) => !arrived.has(c.was) && telling.ids.has(c.was));
    seen.current = { state, coming: on ? [...kept, ...cameHome(was, state, seat)] : [] };
  }
  const ids = useSyncExternalStore(listen, () => seen.current.coming.filter(still).map((c) => c.id).join(' '));
  return new Set(ids ? ids.split(' ') : []);
}
