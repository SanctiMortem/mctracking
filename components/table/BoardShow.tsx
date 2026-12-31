/**
 * "Show what happens" (docs/design/table-recap/BUILD_PLAN.md, part 1): the board acts out what just happened. The table
 * dims, the card that did it is drawn larger over its own place, arrows go to who or what it hit, each with its number;
 * what died has a skull where it stood. moments.ts says what, showSpots.ts where.
 *
 * It is a picture over the screen: every touch goes through it to the table, and ends it. It never holds the game back,
 * and stays away while something waits for this player or is open (`hold`).
 *
 * What is shown when is showRule.ts: the thing the game stopped this player for is shown before it happens, then its
 * result; what goes by without them is one picture when the turn ends.
 *
 * The look is "Left in the light" with small marks (Gabo's pick, 2026-12-27, design board docs/design/turn-and-show, S2
 * with S3's marks). A spell, and whatever the game stopped this player for, is told as one story from the stop to its
 * result: the table dims, and what it is about is left in the light (ShowStage.tsx; Gabo, 2026-12-29). A result nobody was
 * stopped for and a turn's recap (Act, here) dim nothing: what died shows as a pale ghost where it stood, on a faint red
 * pool, with a small mark.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { Animated, Easing, PixelRatio, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop as GradientStop } from 'react-native-svg';

import type { TableState } from '@/game';
import { shownDef, viewerName } from '@/game/faceDown';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard, CARD_RATIO } from './BoardCard';
import { BowArrows, OnLanding, useBowClock } from './bowArrows';
import { type BowArrow, arrowOf, bowOf, BOWS, placeNumbers, startOf } from './bowPaths';
import { freeLine, keepPictures, setTelling, strike } from './laneHold';
import { words } from './laneNames';
import { clearOf } from './laneSpots';
import { Z } from './layers';
import type { PtView } from './pt';
import { enqueue, type Moment, momentsBetween, plain, staysFor } from './moments';
import { livesNow, type ShowMode, type Stop, turnChanges, willDo } from './showRule';
import { ShowStage, type Told } from './ShowStage';
import { SHOW } from './showTimes';
import { tableStyles, useTableColors } from './Sheet';
import { arrow, measured, playerBox, quill } from './showSpots';
import { SKULL } from './skull';
import type { Box } from './tableLayout';
import { tw, twHas } from './words';

/** A card's place; `lane`: in the combat lane, in this side of it, which is good for as long as that is open. */
export type Stood = Box & { lane?: { x: number; width: number } };
/** Where the table is drawn now: a card's place and a player's board, in points from the table's corner. */
export interface Places {
  /** Where it is drawn: in the combat lane while it stands there (`lane`), else on its board. */
  card: (iid: string) => Stood | null;
  board: (seat: number) => Box | null;
  /** The middle of the words' strip, from the table's top. */
  strip: number;
  /** The combat lane is open; and every card in sight now. */
  lane?: () => boolean;
  all?: () => Box[];
}

export interface Shown {
  moment: Moment; before: TableState; after: TableState;
  /** The recap for a player who came back (useAwayRecap.ts): where the cards stood, and what to do once it was seen to the end. */
  gone?: Map<string, Stood>;
  end?: () => void;
  /** Not a result: what the game stopped this player for, before it happens. It stays until the stop is over. */
  aim?: Stop;
  /** …and it has no target: what it will hit is only marked. */
  swept?: boolean;
}

/** The board follows its cards as they come and go (TableCamera FLY_MS): the arrows wait for it. */
const SETTLE_MS = 300;
const DRAW_MS = 380;
const MAX_ARROWS = 8;
const CAST_W = 76;
/** A card whose own place is not known: as wide as its board's cards, within these. */
const PLACED_LEAST = 42, PLACED_MOST = 120;
/** The words keep clear of the hand at the table's foot. */
const HAND_ROOM = 118;

/** The stop as a picture: the item, what it is aimed at. */
export function aimOf(stop: Stop, state: TableState): Shown {
  const { item } = stop;
  const on = new Set(state.players.flatMap((p) => p.zones.battlefield));
  const all = Object.values(item.targets).flat();
  const src = item.source.iid && state.cards[item.source.iid] ? item.source.iid : null;
  // No target, and it says "each creature" and no more: those are marked (no arrows: there may be twenty).
  const w = all.length ? null : willDo(item);
  const kind = w?.whole && w.each && w.each !== 'opponent' && w.each !== 'player' ? w.each : null;
  const swept = kind ? [...on].filter((i) => i !== src && (kind === 'permanent' || new RegExp(`\\b${kind}\\b`, 'i').test((shownDef(state, state.cards[i])?.typeLine ?? '').split(' — ')[0]))) : [];
  const name = src ? viewerName(state, src, item.source.name).split(' // ')[state.cards[src]?.faceIndex ?? 0] ?? item.source.name : item.source.name;
  const moment: Moment = {
    id: `aim:${item.id}`, kind: item.kind === 'spell' ? 'spell' : item.kind === 'triggered' ? 'triggered' : 'activated', items: [item.id],
    sources: src ? [{ iid: src, gone: !on.has(src) }] : [], name, by: item.controller, times: 1, life: [], hits: [], dies: [], leaves: [],
    aims: swept.length ? swept : [...new Set(all.flatMap((t) => ('iid' in t && t.iid && on.has(t.iid) && t.iid !== src ? [t.iid] : [])))],
    aimsAt: [...new Set(all.flatMap((t) => ('seat' in t && typeof t.seat === 'number' ? [t.seat] : [])))],
  };
  return { moment, before: state, after: state, aim: stop, ...(swept.length ? { swept: true } : {}) };
}

const sameBoard = (a: Box | null, b: Box | null) => !!a && !!b && Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2 && Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2;

/** A turn as this phone saw it: how the table stood as it began, whether something went by unshown, the items this player was stopped for, what was acted out. */
const newTurn = (start: TableState) => ({ start, missed: false, seen: new Set<string>(), life: new Map<number, number>(), gone: new Set<string>() });

/** The damage on each creature that the newest fight in the show says itself: the numbers on the arrows it draws (`drawnHits`, the same choice sceneOf draws from). */
export function saidBy(q: readonly Shown[], places: Places, gone: Map<string, Stood>): Map<string, number> {
  const said = new Map<string, number>(), s = [...q].reverse().find((x) => x.moment.kind === 'combat');
  if (!s?.moment.strikes?.length) return said;
  // (Only whether each has a place counts here, not where: the screen need not be measured. A player is taken to have one.)
  const { from, spot } = standing(s, places, s.gone ?? gone, NOWHERE);
  for (const h of drawnHits(s.moment, from, (i) => !!spot(i), () => true)) if (h.iid) said.set(h.iid, (said.get(h.iid) ?? 0) + h.n);
  return said;
}

/** After a touch the board may have moved: the stop's picture comes back, measured again, once it rests this long. */
const REST_MS = 900;

/** The cards gone from the table that these are about. */
const toldBy = (q: readonly Shown[]) => new Set(q.flatMap(({ moment: m }) => [...m.dies, ...m.leaves]));

/**
 * What is on, kept beside the table and not in it: the show's own layer (BoardShow) hears of a change, the table is not
 * drawn again when it enters, moves on or leaves (docs/PERFORMANCE.md). `subscribe` and `now` for the few who need to know.
 */
class ShowQueue {
  items: readonly Shown[] = [];
  /** A finger is, or just was, on the table: the stop's picture waits. */
  touched = false;
  /** Goes up each time that picture comes back: it is measured again. */
  again = 0;
  /** The table it is told of. */
  state: TableState;
  private n = 0;
  private heard = new Set<() => void>();
  /** Was this player stopped for it, this turn? */
  seen: (item: string) => boolean = () => false;
  /** Those that had their one moment to keep the pictures of what they tell of: as they come, and only at the front. What waits behind another would leave a dead card standing for seconds. */
  private met = new WeakSet<Shown>();
  constructor(state: TableState) { this.state = state; }
  subscribe = (f: () => void) => { this.heard.add(f); return () => { this.heard.delete(f); }; };
  version = () => this.n;
  get now(): Shown | null { return this.items[0] ?? null; }
  left = () => this.items.length;
  tell() { this.n++; for (const f of [...this.heard]) f(); }
  // (Shown, or cut short by a touch: the lane closes up its place.)
  set(to: (q: readonly Shown[]) => readonly Shown[]) {
    const next = to(this.items);
    if (next === this.items) return;
    const other = next[0] !== this.items[0];
    this.items = next;
    // (ShowStage's: its copies stand where those cards lay. Act draws a pale ghost, which nothing should lie under.)
    if (other) { const f = next[0]; keepPictures(f && !this.met.has(f) && (f.moment.kind === 'spell' || f.moment.items.some(this.seen)) ? [...f.moment.dies, ...f.moment.leaves] : []); }
    for (const x of next) this.met.add(x);
    setTelling(this.state, toldBy(next), next.length > 0, other);
    this.tell();
  }
}
export type ShowNews = Pick<ShowQueue, 'subscribe' | 'now'>;

export function useBoardShow(state: TableState, places: Places, { on, hold, mode = on ? 'all' : 'off', stop: stopped = null, quiet = false, lane = false }: {
  on: boolean; hold: boolean;
  /** What is acted out (showRule.ts). Without it: everything, as `on` says. */
  mode?: ShowMode;
  /** What the game stopped this player for now. */
  stop?: Stop | null;
  /** Catching up after being away: none of it is news here (the away recap tells it). */
  quiet?: boolean;
  /** The combat lane shows the damage itself (blowClock.ts): it is not told a second time. */
  lane?: boolean;
}) {
  const [store] = useState(() => new ShowQueue(state));
  const setQueue = useCallback((to: (q: readonly Shown[]) => readonly Shown[]) => store.set(to), [store]);
  /** Where the cards that left stood: what died is shown there, and what still triggers after it. */
  const gone = useRef(new Map<string, Stood>());
  const last = useRef({ state, places });
  const turn = useRef(newTurn(state));
  /** The turn's recap, kept back by something open. */
  const kept = useRef<Shown | null>(null);
  const stop = useCallback(() => setQueue((q) => (q.length ? [] : q)), [setQueue]);
  const live = mode !== 'off';
  const seenId = stopped && !hold && live ? stopped.item.id : null;
  if (seenId) turn.current.seen.add(seenId);
  store.seen = (id) => turn.current.seen.has(id);
  useEffect(() => {
    const was = last.current;
    last.current = { state, places };
    store.state = state;
    if (was.state === state) return;
    // Undone, or another game: what it was showing never happened.
    if (state.seq <= was.state.seq) { setTelling(state, new Set()); gone.current.clear(); kept.current = null; turn.current = newTurn(state); stop(); return; }
    if (!live) { turn.current = newTurn(state); return; }
    const here = new Set(state.players.flatMap((p) => p.zones.battlefield));
    const left = new Map<string, Stood>();
    for (const iid of was.state.players.flatMap((p) => p.zones.battlefield)) {
      if (here.has(iid)) continue;
      const at = was.places.card(iid);
      if (at) left.set(iid, at);
    }
    const t = turn.current;
    const over = state.turn !== was.state.turn;
    const fresh = quiet ? [] : momentsBetween(was.state, state, { stopped: t.seen }).filter((x) => !lane || x.kind !== 'combat').map((moment) => ({ moment, before: was.state, after: state }));
    const now = hold ? [] : fresh.filter((x) => livesNow(x.moment, was.state, { mode, seen: t.seen }));
    if (fresh.some((x) => !now.includes(x) && !plain(x.moment))) t.missed = true;
    // What was acted out is not told again as the turn ends.
    for (const { moment: m } of now) { for (const l of m.life) t.life.set(l.seat, (t.life.get(l.seat) ?? 0) + l.n); for (const i of [...m.dies, ...m.leaves]) t.gone.add(i); }
    let recap: Shown | null = null;
    if (over || quiet) {
      const sum = over && !quiet && mode === 'stops' && t.missed ? turnChanges(t.start, state, t) : null;
      // (Where a card stood is good only while its player's board is still drawn there: the large board is the active player's. In the combat lane: not once the turn is over.)
      const still = ([iid, b]: [string, Stood]) => { if (b.lane) return false; const r = places.board(t.start.cards[iid]?.controller ?? -1); return !!r && b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width && b.y + b.height / 2 >= r.y && b.y + b.height / 2 <= r.y + r.height && sameBoard(was.places.board(t.start.cards[iid]?.controller ?? -1), r); };
      if (sum) recap = { moment: sum, before: t.start, after: state, gone: new Map([...gone.current, ...left].filter(still)) };
      turn.current = newTurn(state);
      gone.current.clear();
      kept.current = null;
    }
    for (const [iid, at] of left) gone.current.set(iid, at);
    // (A recap is seen to its end: it finishes with the table as it is.)
    if (now.length) setQueue((q) => (q[0]?.gone ? q : enqueue([...q], now)));
    if (recap && hold) kept.current = recap;
    else if (recap) { const r = recap; setQueue((q) => [...q.filter((x) => !x.gone).slice(0, 2), r]); }
    setTelling(state, toldBy(store.items), store.items.length > 0);
  });
  useEffect(() => { if (hold || !live) stop(); }, [hold, live, stop]);
  useEffect(() => {
    const r = kept.current;
    if (hold || !r) return;
    kept.current = null;
    if (r.after.turn === state.turn) setQueue((q) => [...q, r]);
  }, [hold, state.turn, setQueue]);
  const done = useCallback((id: string) => setQueue((q) => (q[0]?.moment.id === id ? q.slice(1) : q)), [setQueue]);
  /** Plays these now, whatever was on. */
  const play = useCallback((items: Shown[]) => setQueue(() => items), [setQueue]);
  /** What the fight in it says of each creature: the number that floats up from the card is not said twice (combatLook.tsx). */
  const said = useCallback(() => saidBy(store.items, last.current.places, gone.current), [store]);
  // The stop's picture: gone under a finger (the board may be moving), back once it rests.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touch = useCallback(() => { stop(); if (timer.current) clearTimeout(timer.current); timer.current = null; if (!store.touched) { store.touched = true; store.tell(); } }, [stop, store]);
  const rest = useCallback(() => {
    if (!store.touched) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; store.touched = false; store.again++; store.tell(); }, REST_MS);
  }, [store]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const aim = useMemo(() => (stopped && live && !hold ? aimOf(stopped, state) : null), [stopped?.item.id, stopped?.why, live, hold, state]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    store, done, stop, play, touch, rest, said,
    // (Read where they are drawn, in the show's layer: the table does not hear of them.)
    get now() { return store.now; },
    get gone() { return store.now?.gone ?? gone.current; },
    get aim() { return store.now || store.touched ? null : aim; },
    get aimKey() { return store.again; },
    get touched() { return store.touched; },
    hold: hold || !live,
    /** This player was stopped for it, this turn. */
    seen: (id: string) => turn.current.seen.has(id),
  };
}

/** The strip's words: whose, and what came of it (the numbers are on the board). */
export function momentWords(m: Moment, s: { before: TableState; after: TableState }): { name: string; rest: string } {
  const who = m.by === null ? '' : m.by === 0 ? tw('show.you') : s.after.players[m.by]?.name ?? '';
  const card = (iid: string) => viewerName(s.after.cards[iid] ? s.after : s.before, iid).split(' // ')[0];
  const dead = m.dies.length === 1 ? tw('show.dies', { name: card(m.dies[0]) }) : m.dies.length ? tw('show.die', { n: m.dies.length }) : '';
  const left = m.leaves.length === 1 ? tw('show.leaves', { name: card(m.leaves[0]) }) : m.leaves.length ? tw('show.leave', { n: m.leaves.length }) : '';
  const what = [dead, left].filter(Boolean).join(', ');
  if (m.kind === 'away' || m.kind === 'turn') {
    const gone = [...m.dies, ...m.leaves];
    const yours = gone.filter((i) => s.before.cards[i]?.controller === 0), mine = yours.map(card), names = mine.slice(0, 2).join(', ');
    const bits = [
      ...(m.out ?? []).map((p) => (p === 0 ? tw('show.youOut') : tw('show.out', { name: s.after.players[p]?.name ?? '' }))),
      mine.length ? tw('show.youLost', { names: mine.length > 2 ? tw('event.andMore', { names, n: mine.length - 2 }) : names }) : '',
      // The others': how many died, how many left some other way.
      ...[m.dies, m.leaves].map((list, k) => {
        const theirs = list.filter((i) => !yours.includes(i));
        return theirs.length === 1 ? tw(k ? 'show.leaves' : 'show.dies', { name: card(theirs[0]) }) : theirs.length ? tw(k ? 'show.leave' : 'show.die', { n: theirs.length }) : '';
      }),
      m.arrives?.length ? tw('show.new', { n: m.arrives.length }) : '',
    ];
    const name = m.kind === 'away' ? tw('show.away') : m.turnOf === 0 ? tw('show.turnYours') : tw('show.turnOf', { name: s.after.players[m.turnOf ?? -1]?.name ?? '' });
    // Nothing to say in words (only life moved, and the numbers by each life say that): no "Ana's turn:" standing alone.
    const rest = bits.filter(Boolean).join(' · ');
    return rest ? { name, rest } : { name: '', rest: '' };
  }
  if (m.kind === 'deaths') return { name: '', rest: dead };
  if (m.kind === 'combat') {
    // Who hit whom, for how much: "Beto hits you for 12".
    const by = m.by === null ? '' : m.by === 0 ? tw('show.youCap') : s.after.players[m.by]?.name ?? '';
    // (A card of yours hits as any card does; with no card named it is you: "You hit Caro for 3".)
    const hurt = m.life.filter((l) => l.n < 0 && l.seat !== m.by).slice(0, 2).map((l) => {
      const who = l.seat === 0 ? tw('show.you') : s.after.players[l.seat]?.name ?? '';
      return m.by === 0 && !m.name ? tw('show.youHitFor', { who, n: -l.n }) : tw('show.hitsFor', { who, n: -l.n });
    }).join(', ');
    const name = m.name ? (by && m.by !== 0 ? `${m.name} (${by})` : m.name) : by || tw('show.combat');
    return { name, rest: [hurt, what].filter(Boolean).join(' · ') };
  }
  return { name: `${m.name}${m.times > 1 ? ` ×${m.times}` : ''}${who ? ` (${who})` : ''}`, rest: what || (m.kind === 'triggered' ? tw('show.triggers') : '') };
}

/**
 * A stop's words: one sentence of what is about to happen ("Beto's *Vindicate* will destroy your *Atarka*": the parts
 * between stars are set bold), and why the game stopped. `will`: what it does in a word, for a screen reader's short form.
 */
export function aimWords(stop: Stop, state: TableState): { text: string; why: string; will: string; tone: 'bad' | 'good' | 'aim'; /** It would die of it. */ dies: boolean } {
  const { item } = stop;
  const who = item.controller === 0 ? tw('show.you') : state.players[item.controller]?.name ?? '';
  const card = (iid: string) => viewerName(state, iid).split(' // ')[state.cards[iid]?.faceIndex ?? 0] ?? '';
  const w = willDo(item);
  const will = !w ? '' : w.word.startsWith('kw:') ? w.word.slice(3).replace(/^./, (c) => c.toUpperCase()) : w.n !== undefined ? tw(`show.will.${w.word}N`, { n: w.n }) : tw(`show.will.${w.word}`);
  const all = Object.values(item.targets).flat();
  const at = all.flatMap((t) => ('seat' in t && typeof t.seat === 'number' ? [t.seat === 0 ? tw('show.youObject') : state.players[t.seat]?.name ?? ''] : 'iid' in t && t.iid && state.cards[t.iid] ? [state.cards[t.iid].controller === 0 ? tw('show.yours', { name: card(t.iid) }) : `*${card(t.iid)}*`] : []));
  const target = at.length > 2 ? tw('event.andMore', { names: at.slice(0, 2).join(', '), n: at.length - 2 }) : at.length ? at.join(', ') : w?.each ? tw(`show.each.${w.each}`) : '';
  const src = (item.source.iid && state.cards[item.source.iid] ? card(item.source.iid) : '') || item.source.name;
  const key = w && !w.word.startsWith('kw:') ? `show.verb.${w.word}${w.n !== undefined ? 'N' : ''}` : '';
  const verb = target && w?.shrinks ? (w.shrinks.what ? tw('show.verb.shrink', { what: w.shrinks.what }) : tw('show.verb.targets')) : target && key && twHas(key) ? tw(key, { n: w?.n ?? 0 }) : target && at.length ? tw('show.verb.targets') : '';
  const after = verb && key && twHas(`show.after.${w!.word}`) ? tw(`show.after.${w!.word}`) : '';
  const text = verb ? tw('show.say', { who, name: src, verb, target, after }) : [tw('show.sayBare', { who, name: src }), will, !at.length && w?.each ? tw(`show.each.${w.each}`) : ''].filter(Boolean).join(' · ');
  return { text, will, tone: w?.tone ?? 'aim', dies: w?.word === 'destroy' || w?.word === 'sacrifice', why: tw(`show.why.${stop.why}`, { name: stop.iid ? card(stop.iid) : '' }) };
}

interface Look { key: string; iid: string; box: Box; /** It died of a hit that has an arrow: when the last one at it starts. */ falls?: number; as: 'did' | 'hit' | 'dead' | 'left' | 'ghost'; times?: number; from: 'before' | 'after' }
interface Line { key: string; path: ReturnType<typeof arrow>; tone: 'bad' | 'good' | 'aim' }
interface Num { key: string; n: number; x: number; y: number }
/** Life a card gave, as a spark and its trace (the owner's pick, 2026-12-27): from that card to the player (showSpots.ts `quill`). `order`: which one it is, for a small delay each. Damage is an arrow (bowPaths.ts; his pick, 2026-12-30). */
interface Stroke { key: string; path: ReturnType<typeof quill>; order: number }
/** How many of a player's cards went, where their board is drawn now (it was drawn elsewhere when they stood: no ghosts). */
interface Tally { key: string; seat: number; n: number; x: number; y: number }
interface Scene { dim: Box; looks: Look[]; lines: Line[]; arrows: BowArrow[]; strokes: Stroke[]; nums: Num[]; tallies: Tally[]; strip: { y: number; left: number; width: number } }

const mid = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** A card drawn larger over its own place, big enough to know it by. */
export function lifted(b: Box, by = 1.4): Box {
  const width = Math.min(120, Math.max(38, b.width * by));
  const c = mid(b);
  return { x: c.x - width / 2, y: c.y - (width * CARD_RATIO) / 2, width, height: width * CARD_RATIO };
}

/** Where things of a moment are, in points of `root`. */
export function placer(s: Shown, places: Places, stoodAt: Map<string, Stood>, at: { root: Box; table: Box; boxes: Map<number, Box | null> }) {
  const { moment: m } = s;
  const ox = at.table.x - at.root.x, oy = at.table.y - at.root.y;
  const out = (b: Box | null): Box | null => b && { ...b, x: b.x + ox, y: b.y + oy };
  const inside = (b: Box): Box => ({ ...b, x: Math.max(4, Math.min(b.x, at.root.width - b.width - 4)), y: Math.max(4, Math.min(b.y, at.root.height - b.height - 4)) });
  const life = at.boxes.get(0);
  /** Where a player's number lands: their box in the row, or their board when the box is scrolled out of sight. */
  const landing = (seat: number) => {
    const b = at.boxes.get(seat);
    // Sideways the boxes stand in a column beside the table: the number on the near edge, or it hangs between two of them.
    if (b && b.x >= at.table.x + at.table.width && b.x < at.root.x + at.root.width) { const x = b.x - at.root.x, y = b.y - at.root.y + b.height / 2; return { num: { x, y }, tip: { x: x - 22, y } }; }
    const beside = seat !== 0 && life && b && Math.abs(life.y - b.y) < b.height;
    if (b && b.x + b.width / 2 > at.root.x && b.x + b.width / 2 < (beside ? life.x : at.root.x + at.root.width)) {
      // Under the box: its name and life stay readable.
      const x = b.x - at.root.x + b.width / 2, y = b.y - at.root.y + b.height;
      return { num: { x, y: y + 13 }, tip: { x, y: y + 27 }, under: { from: x - b.width / 2 + 12, to: x + b.width / 2 - 12, y: y + 1 } };
    }
    const r = out(places.board(seat));
    if (!r) return null;
    const c = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    return { num: c, tip: { x: c.x - 22, y: c.y } };
  };
  /** How wide that board's cards are drawn now (one of them on the board itself, before one in the combat lane): a card shown in its middle is as large as they are. */
  const wide = new Map<number, number>();
  const widthOn = (seat: number): number => {
    let w = wide.get(seat);
    if (w === undefined) {
      let one: Stood | null = null;
      for (const iid of s.after.players.find((p) => p.seat === seat)?.zones.battlefield ?? []) { const b = places.card(iid); if (b && (!one || !b.lane)) one = b; if (one && !one.lane) break; }
      wide.set(seat, (w = Math.max(PLACED_LEAST, Math.min(PLACED_MOST, one?.width ?? PLACED_LEAST))));
    }
    return w;
  };
  /** Where a card it did something to stands. The small boards draw only creatures: the rest are shown in the middle of theirs. */
  const beside = new Map<number, number>();
  const stands = (iid: string, place: Box | null | undefined, t: TableState): Box | null => {
    if (place) return out(place);
    const seat = t.players.find((p) => p.zones.battlefield.includes(iid))?.seat;
    const r = seat === undefined ? null : out(places.board(seat));
    if (!r || seat === undefined) return null;
    // Side by side from the middle out, then the next row.
    const w = widthOn(seat), step = w + 4;
    const k = beside.get(seat) ?? 0, cols = Math.max(1, Math.floor((r.width - 8) / step)), c = k % cols;
    beside.set(seat, k + 1);
    const x = (c % 2 ? 1 : -1) * Math.ceil(c / 2) * step;
    return inside({ x: r.x + r.width / 2 - w / 2 + x, y: r.y + r.height / 2 - (w * CARD_RATIO) / 2 + Math.floor(k / cols) * w * (4 / 7), width: w, height: w * CARD_RATIO });
  };
  /** Where one that is gone stood. In the combat lane its place is held while this is told (laneHold.ts); where it could not be (the lane closed with it, one of a pile), just beside who lies there now; and a sum told after the lane has closed does not know the place any more. */
  const stood = (iid: string): Box | null => {
    const b = stoodAt.get(iid);
    if (!b?.lane) return b ?? null;
    return (m.kind === 'turn' || m.kind === 'away') && !places.lane?.() ? null : clearOf(b, places.all?.() ?? [], b.lane);
  };
  return { ox, oy, out, inside, landing, stands, stood };
}

/** The words' letters, a line of them, and how wide it may get (styles.say); the pool of shade they stand on looks out this far over and under them. */
const SAY = { font: 13.5, line: 18, most: 300, rows: 3, shade: 7, scale: 1.3 };
/** The room the words take, their shade included: worked out, never less than they are drawn (no view is measured for it). */
export function wordsBox(strip: Scene['strip'], says?: { text: string; scale: number }): Box | null {
  if (!says?.text) return null;
  const k = Math.min(SAY.scale, says.scale), most = Math.min(SAY.most, strip.width);
  let rows = 1, x = 0;
  for (const w of says.text.split(' ')) { const n = words(w) * SAY.font * k, gap = x ? words(' ') * SAY.font * k : 0; if (x && x + gap + n > most) { rows++; x = n; } else x += gap + n; }
  // (Of several lines the longest may end a word later than worked out here: as wide as it may be.)
  const width = rows > 1 ? most : Math.min(most, x), height = Math.min(SAY.rows, rows) * SAY.line * k;
  return { x: strip.left + (strip.width - width) / 2, y: strip.y - 17 - SAY.shade, width, height: height + 2 * SAY.shade };
}

type Measured = Parameters<typeof placer>[3];
/** For who only asks whether there is a place. */
const NOWHERE: Measured = { root: { x: 0, y: 0, width: 0, height: 0 }, table: { x: 0, y: 0, width: 0, height: 0 }, boxes: new Map() };

/** The cards of a moment and where each stands, in points of `root`; `spot`: where one is that damage comes from or goes to. */
function standing(s: Shown, places: Places, stood: Map<string, Stood>, at: Measured) {
  const { moment: m } = s;
  const { ox, oy, out, inside, landing, stands, stood: goneAt } = placer(s, places, stood, at), gone = { get: goneAt };
  /** A card that isn't on the board (a spell, one long gone): shown large by its player's board. */
  const aside = (seat: number | null): Box => {
    const r = out(places.board(seat ?? 0)) ?? { x: ox, y: oy, width: at.table.width, height: at.table.height };
    const h = CAST_W * CARD_RATIO;
    const x = r.width > CAST_W * 2 ? r.x + r.width / 2 - CAST_W / 2 : r.x - CAST_W - 8;
    return inside({ x, y: r.y + r.height / 2 - h / 2, width: CAST_W, height: h });
  };
  const looks: Look[] = [];
  const from = new Map<string, Box>();
  const known = (iid: string) => (s.after.cards[iid] ? 'after' as const : 'before' as const);
  let large = 0;
  for (const src of m.sources.slice(0, MAX_ARROWS)) {
    const place = out(src.gone ? gone.get(src.iid) : places.card(src.iid));
    // On a board but out of sight, one shown large stands for the lot: they would lie on each other.
    if (!place && large++) continue;
    const box = place ? inside(lifted(place)) : aside(m.by);
    from.set(src.iid, box);
    looks.push({ key: `s${src.iid}`, iid: src.iid, box, as: place && src.gone && m.kind !== 'spell' ? 'ghost' : 'did', from: src.gone ? known(src.iid) : 'after', ...(m.times > 1 && !looks.length ? { times: m.times } : {}) });
  }
  const start = [...from.values()][0] ?? null;
  const lines: Line[] = [];
  const add = (key: string, a: Box | null | undefined, to: { x: number; y: number }, tone: Line['tone']) => { if (a && lines.length < MAX_ARROWS) lines.push({ key, path: arrow(mid(a), to), tone }); };
  const sum = m.kind === 'turn' || m.kind === 'away';
  const went = new Map<number, number>();
  for (const iid of [...m.dies, ...m.leaves]) {
    if (from.has(iid)) continue;
    // A whole turn summed up: a card whose place is not known any more (its board is drawn elsewhere now) is counted, not drawn among the living.
    if (sum && !gone.get(iid)) { const seat = s.before.players.find((p) => p.zones.battlefield.includes(iid))?.seat; if (seat !== undefined) went.set(seat, (went.get(seat) ?? 0) + 1); continue; }
    const box = stands(iid, gone.get(iid), s.before);
    if (!box) continue;
    looks.unshift({ key: `d${iid}`, iid, box, as: m.dies.includes(iid) ? 'dead' : 'left', from: 'before' });
    if (m.dies.length + m.leaves.length <= 3) add(`d${iid}`, start, mid(box), 'bad');
  }
  for (const iid of m.aims.slice(0, 5)) {
    const place = stands(iid, places.card(iid), s.after);
    if (!place) continue;
    const box = lifted(place, 1.1);
    looks.unshift({ key: `a${iid}`, iid, box, as: 'hit', from: 'after' });
    add(`a${iid}`, start, mid(box), 'aim');
  }
  for (const iid of (m.arrives ?? []).slice(0, 12)) {
    const place = out(places.card(iid));
    if (place) looks.unshift({ key: `n${iid}`, iid, box: lifted(place, 1.1), as: 'hit', from: 'after' });
  }
  const spot = (iid: string) => from.get(iid) ?? looks.find((k) => k.iid === iid)?.box ?? out(places.card(iid)) ?? out(gone.get(iid));
  return { ox, oy, out, landing, gone, looks, from, start, lines, add, sum, went, spot };
}

/** One arrow of damage: `by` whom, at a creature or a player, and its number. */
interface Hit { key: string; by: string[]; iid?: string; seat?: number; n: number; /** One from the middle of them all. */ many?: boolean }
/**
 * Which damage gets an arrow and so has its number said: the one choice, for the scene that draws it and for `saidBy`.
 * Creature to creature, each way, as the game dealt it, then the hits on players. `from`: the sources that are shown;
 * `has`: that card has a place; `lands`: that player has one.
 */
function drawnHits(m: Moment, from: ReadonlyMap<string, Box>, has: (iid: string) => boolean, lands: (seat: number) => boolean): Hit[] {
  const hits: Hit[] = [];
  for (const x of m.strikes ?? []) {
    const key = `k${x.from}>${x.to}`, same = hits.find((h) => h.key === key);
    // (A creature that struck twice: one arrow, all it dealt.)
    if (same) same.n += x.n;
    else if (has(x.from) && has(x.to)) hits.push({ key, by: [x.from], iid: x.to, n: x.n });
  }
  for (const { seat, n } of m.life) {
    if (n >= 0 || !lands(seat)) continue;
    if (m.kind === 'combat') {
      const dealt = new Map<string, number>();
      for (const h of m.hits) if (h.seat === seat) dealt.set(h.iid, (dealt.get(h.iid) ?? 0) + (h.n ?? 0));
      const seen = [...dealt.keys()].filter((i) => from.has(i));
      // (Not said how much each dealt: together it is what they lost.)
      const some = [...dealt.values()].some((v) => !v);
      if (!seen.length) continue; // (only the number)
      // Many attackers on one player: one arrow from the middle of them, not a tangle.
      if (dealt.size > 2 || (some && dealt.size > 1)) hits.push({ key: `q${seat}:0`, by: seen, many: true, seat, n: some ? -n : [...dealt.values()].reduce((v, x) => v + x, 0) });
      else seen.forEach((i, k) => hits.push({ key: `q${seat}:${k}`, by: [i], seat, n: dealt.get(i) || -n }));
    } else if (m.kind !== 'life' && m.kind !== 'turn' && m.kind !== 'away' && from.size) hits.push({ key: `q${seat}:0`, by: [...from.keys()].slice(0, 1), seat, n: -n });
  }
  // More than there is room for: the largest, in the order they were.
  const kept = new Set([...hits].sort((a, b) => b.n - a.n).slice(0, BOWS.most));
  return hits.filter((h) => kept.has(h));
}

/** Everything the moment draws, in points of `root`. */
export function sceneOf(s: Shown, places: Places, stood: Map<string, Stood>, at: { root: Box; table: Box; boxes: Map<number, Box | null>; bottom: number; /** The words, and how much larger than usual the phone draws them. */ says?: { text: string; scale: number } }): Scene {
  const { moment: m } = s;
  const { ox, oy, out, landing, gone, looks, from, start, lines, add, sum, went, spot } = standing(s, places, stood, at);
  const strokes: Stroke[] = [], gains: { key: string; a: Box; tip: { x: number; y: number } }[] = [];
  for (const { seat, n } of m.life) {
    const l = landing(seat);
    if (!l) continue;
    if (m.kind === 'combat' && n < 0) [...new Set(m.hits.flatMap((h) => (h.seat === seat && from.has(h.iid) ? [h.iid] : [])))].forEach((i, k) => add(`l${seat}:${k}`, from.get(i), l.tip, 'bad'));
    else if (m.kind !== 'life' && !sum) {
      add(`l${seat}:0`, start, l.tip, n < 0 ? 'bad' : 'good');
      if (start && n >= 0) gains.push({ key: `q${seat}:0`, a: start, tip: l.tip });
    }
  }
  /** Where an arrow of damage starts and lands. */
  const placed = (h: Hit): { a: Box; to: Box | { x: number; y: number }; red: boolean } => {
    if (h.iid) return { a: spot(h.by[0])!, to: spot(h.iid)!, red: (s.before.cards[h.iid] ?? s.after.cards[h.iid])?.controller === 0 };
    const boxes = h.by.map((i) => from.get(i)!), l = landing(h.seat!)!;
    const a = h.many ? { x: boxes.reduce((v, b) => v + mid(b).x, 0) / boxes.length - 1, y: Math.min(...boxes.map((b) => b.y)) - 1, width: 2, height: 2 } : boxes[0];
    return { a, to: l.under ? { x: Math.max(l.under.from, Math.min(l.under.to, mid(a).x)), y: l.under.y } : l.tip, red: h.seat === 0 };
  };
  const drawn = drawnHits(m, from, (i) => !!spot(i), (seat) => !!landing(seat)).map((h) => ({ ...h, ...placed(h) }));
  const table = { x: ox, y: oy, width: at.table.width, height: at.table.height }, close = (a: Box, b: Box | null) => !!b && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
  const cards = drawn.length ? [...new Map((places.all?.() ?? []).map((b) => { const o = out(b)!; return [`${Math.round(o.x)} ${Math.round(o.y)}`, o]; })).values()] : [];
  const arrows = drawn.map((h, i) => {
    const own = [...h.by, ...(h.iid ? [h.iid] : [])], stand = own.flatMap((x) => [out(places.card(x)), out(gone.get(x))]);
    const board = cards.filter((c) => !stand.some((b) => close(c, b))), way = [...board, ...looks.filter((k) => !own.includes(k.iid)).map((k) => k.box)];
    return arrowOf(h.key, bowOf(h.a, h.to, way, table, !!h.iid && drawn.slice(0, i).some((x) => x.key === `k${h.iid}>${h.by[0]}`), board), { red: h.red, n: h.n, at: startOf(i, drawn.length) });
  });
  drawn.forEach((h, i) => { const k = h.iid && looks.find((x) => x.iid === h.iid && x.as === 'dead'); if (k) k.falls = arrows[i].at; });
  for (const g of gains.slice(0, BOWS.most - arrows.length)) strokes.push({ key: g.key, path: quill(g.a, g.tip), order: strokes.length });
  // A number by a player: what no arrow says.
  const nums: Num[] = m.life.flatMap(({ seat, n }) => {
    const l = landing(seat), left = n < 0 ? Math.min(0, n + drawn.reduce((v, h) => v + (h.seat === seat ? h.n : 0), 0)) : n;
    return l && left ? [{ key: `n${seat}`, n: left, ...l.num }] : [];
  });
  for (const seat of m.aimsAt) { const l = landing(seat); if (!l) continue; add(`p${seat}`, start, l.tip, 'aim'); }
  const tallies: Tally[] = [...went].flatMap(([seat, n]) => { const r = out(places.board(seat)); return r ? [{ key: `w${seat}`, seat, n, x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 44) }] : []; });
  // The words sit on the line between the boards, or at the nearest height where they cover none of the cards.
  const line = oy + places.strip, half = Math.min(150, at.table.width / 2 - 8), cx = ox + at.table.width / 2;
  const covered = (y: number) => looks.reduce((n, { box: b }) => n + Math.max(0, Math.min(b.x + b.width, cx + half) - Math.max(b.x, cx - half)) * Math.max(0, Math.min(b.y + b.height, y + 20) - Math.max(b.y, y - 20)), 0);
  const heights = Array.from({ length: 21 }, (_, i) => line + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 20).filter((y) => y > oy + 46 && y < oy + at.table.height - at.bottom - HAND_ROOM);
  // (…and near that line: far from it they would lie among your own cards or in the hand.)
  const cost = (h: number) => covered(h) + Math.abs(h - line) * 20;
  const y = heights.reduce((best, h) => (cost(h) < cost(best) ? h : best), heights[0] ?? line);
  const strip = { y, left: ox + 8, width: at.table.width - 16 };
  return { dim: table, looks, lines, arrows: placeNumbers(arrows, [wordsBox(strip, at.says) ?? []].flat()), strokes, nums, tallies, strip };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
export function BoardShow({ show, places, tableRef, bottom, ptFor }: {
  show: ReturnType<typeof useBoardShow>;
  places: Places;
  tableRef: RefObject<View | null>;
  /** What the event line covers of the table: not dimmed. */
  bottom: number;
  ptFor?: (iid: string) => PtView | null;
}) {
  useSyncExternalStore(show.store.subscribe, show.store.version);
  const { now, done, gone, aim, aimKey, touched, hold } = show;
  // A spell, and whatever the game stopped this player for, is one story to its result (ShowStage.tsx); all else as ever (Act).
  const [told, setTold] = useState<Told | null>(null);
  const keyOf = (x: Shown) => x.aim?.item.id ?? x.moment.items.find((id) => id === told?.key || show.seen(id)) ?? (x.moment.kind === 'spell' ? x.moment.items[0] ?? x.moment.id : null);
  const key = now ? keyOf(now) : null;
  const leave = () => setTold((t) => t && { ...t, leaving: true });
  useEffect(() => {
    const next = now ? (key ? now : null) : aim;
    if (told && !now && told.result) { setTold(null); return; } // (a touch: it ends at once)
    if (told?.leaving) return;
    if (!told) { if (next) setTold({ key: key ?? keyOf(next)!, open: next, result: now ? next : null, leaving: false, hidden: false, again: aimKey }); return; }
    if (now) { if (key !== told.key) leave(); else if (told.result !== now) setTold({ ...told, result: now, hidden: false }); return; }
    if (aim) { if (keyOf(aim) !== told.key) leave(); else if (told.hidden || told.again !== aimKey) setTold({ ...told, open: aim, hidden: false, again: aimKey }); return; }
    if (hold) setTold(null);
    else if (touched && !told.hidden) setTold({ ...told, hidden: true });
  });
  // You passed, and the others still think: it stays a moment, then goes back; its result brings it in again.
  const waits = !!told && !told.leaving && !told.result && !now && !aim && !touched && !hold;
  useEffect(() => {
    if (!waits) return;
    const t = setTimeout(leave, SHOW.linger);
    return () => clearTimeout(t);
  }, [waits, told?.key]);
  if (told) return <ShowStage key={told.key} told={told} places={places} gone={gone} tableRef={tableRef} bottom={bottom} ptFor={ptFor} onDone={leave} onFaded={() => { if (told.result && show.store.left() <= 1) freeLine(); }} onAway={() => { const r = told.result; if (r) { r.end?.(); done(r.moment.id); } setTold(null); }} />;
  if (!now || key) return null;
  return <Act key={now.moment.id} show={now} places={places} gone={gone} tableRef={tableRef} onDone={() => { now.end?.(); done(now.moment.id); }} />;
}

/** Not while the show is on: only this hears of it, what it holds is not drawn again. */
export function UnlessShown({ store, when, children }: { store: ShowNews; when: boolean; children: ReactNode }) {
  const on = useSyncExternalStore(store.subscribe, () => when && !!store.now);
  return on ? null : <>{children}</>;
}

function Act({ show, places, gone, tableRef, onDone }: { show: Shown; places: Places; gone: Map<string, Stood>; tableRef: RefObject<View | null>; onDone: () => void }) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const calm = useReduceMotion();
  const root = useRef<View>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const enter = useRef(new Animated.Value(0)).current;
  const draw = useRef(new Animated.Value(0)).current;
  const land = useRef(new Animated.Value(0)).current;
  const placesRef = useRef(places);
  placesRef.current = places;
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const { moment: m } = show;
  const told = useMemo(() => momentWords(m, show), [m, show]);
  const clock = useBowClock(scene?.arrows ?? null);

  useEffect(() => {
    let live = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number, f: () => void) => { timers.push(setTimeout(() => { if (live) f(); }, ms)); };
    const seats = [...new Set([0, ...m.life.map((l) => l.seat), ...m.aimsAt])];
    wait(SETTLE_MS, () => {
      void Promise.all([measured(root.current), measured(tableRef.current), ...seats.map(playerBox)]).then(([r, t, ...boxes]) => {
        if (!live) return;
        // (A table that is still being laid out can't be measured yet.)
        if (!r || !t) { doneRef.current(); return; }
        const sc = sceneOf(show, placesRef.current, gone, { root: r, table: t, boxes: new Map(seats.map((s, i) => [s, boxes[i]])), bottom: 0, says: { text: [told.name, told.rest].filter(Boolean).join(' '), scale: PixelRatio.getFontScale() } });
        setScene(sc);
        strike([...m.dies, ...m.leaves]);
        // (A spark takes about half a second to fly; several leave one after another.)
        const drawMs = sc.strokes.length ? 900 + Math.min(4, sc.strokes.length) * 130 : DRAW_MS;
        Animated.timing(enter, { toValue: 1, duration: calm ? 120 : 240, easing: calm ? Easing.linear : Easing.out(Easing.back(1.6)), useNativeDriver: true }).start();
        // (Not on the native driver: a line's dash is not a style.)
        if (sc.strokes.length) Animated.timing(draw, { toValue: 1, duration: calm ? 1 : drawMs, delay: calm ? 0 : 140, easing: Easing.linear, useNativeDriver: false }).start();
        Animated.timing(land, { toValue: 1, duration: calm ? 120 : 260, delay: calm ? 0 : 140 + drawMs * (sc.strokes.length ? 0.5 : 0.8), easing: calm ? Easing.linear : Easing.out(Easing.back(2)), useNativeDriver: true }).start();
        wait(staysFor(m), () => {
          Animated.timing(enter, { toValue: 0, duration: 160, useNativeDriver: true }).start();
          Animated.timing(land, { toValue: 0, duration: 120, useNativeDriver: true }).start();
          clock.leave(160);
          wait(170, () => { draw.setValue(0); doneRef.current(); });
        });
      });
    });
    return () => { live = false; timers.forEach(clearTimeout); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const opacity = enter.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' });
  const grow = calm ? 1 : enter.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  const landed = land.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' });
  const glowOf = (k: Look) => (k.as === 'dead' || k.as === 'left' ? { color: T.danger, strength: 0.28 } : { color: T.muted, strength: 0.6 });
  return (
    <View ref={root} collapsable={false} style={styles.root} pointerEvents="none" testID="board-show">
      {scene ? (
        <>
          {scene.looks.map((k) => {
            const g = glowOf(k), px = Math.max(10, k.box.width * 0.55), py = Math.max(8, k.box.height * 0.34), place = { left: k.box.x - px, top: k.box.y - py, width: k.box.width + px * 2, height: k.box.height + py * 2 };
            // (The red pool under one that dies of an arrow says it no sooner than its skull.)
            if (k.falls !== undefined) return <OnLanding key={`g${k.key}`} t={clock.t} out={clock.out} at={k.falls} from={0} to={g.strength} calm={calm} place={[styles.glow, place]}><Glow color={g.color} /></OnLanding>;
            return <Animated.View key={`g${k.key}`} style={[styles.glow, place, { opacity: Animated.multiply(opacity, g.strength), transform: [{ scale: grow }] }]}><Glow color={g.color} /></Animated.View>;
          })}
          {scene.looks.map((k) => {
            const t = show[k.from], c = t.cards[k.iid];
            const gone = k.as === 'dead' || k.as === 'left';
            const marked = gone ? (k.as === 'dead' ? 'dies' : 'aim') : null;
            const rise = k.as === 'did' || k.as === 'ghost' ? grow : 1;
            const face = <BoardCard def={shownDef(t, c)} card={c && { ...c, tapped: false }} width={k.box.width} pt={null} />;
            const mark = marked ? <Mark kind={marked} size={k.box.width < 34 ? 11 : 15} color={marked === 'dies' ? T.danger : T.text} edge={T.bg} /> : null;
            return (
              <Animated.View key={k.key} testID={`show-${k.as}-${k.iid}`} style={[styles.card, { left: k.box.x, top: k.box.y, width: k.box.width, height: k.box.height, opacity, transform: [{ scale: rise }] }]}>
                {k.falls !== undefined ? <OnLanding t={clock.t} at={k.falls} from={1} to={FADED} calm={calm}>{face}</OnLanding> : <View style={gone ? styles.faded : k.as === 'ghost' ? styles.pale : undefined}>{face}</View>}
                {k.falls !== undefined ? <OnLanding t={clock.t} at={k.falls} from={0} to={1} calm={calm} fill>{mark}</OnLanding> : mark}
                {k.times ? <Text style={styles.times} maxFontSizeMultiplier={1.2}>{`×${k.times}`}</Text> : null}
              </Animated.View>
            );
          })}
          {scene.arrows.length ? <Animated.View style={[styles.over, { opacity }]} pointerEvents="none" testID="show-arrows"><BowArrows arrows={scene.arrows} t={clock.t} calm={calm} /></Animated.View> : null}
          {scene.strokes.length ? (
            <Animated.View style={[styles.over, { opacity }]} pointerEvents="none">
            <Svg width="100%" height="100%" style={styles.over} pointerEvents="none" testID="show-strokes">
              {scene.strokes.map((q) => <Spark key={q.key} q={q} draw={draw} calm={calm} />)}
            </Svg>
            </Animated.View>
          ) : null}
          {scene.nums.map((n) => (
            <Animated.View key={n.key} style={[styles.numAt, { left: n.x - 40, top: n.y - 12, opacity: landed, transform: [{ translateY: calm ? 0 : land.interpolate({ inputRange: [0, 1], outputRange: [-3, 0] }) }] }]} testID={`show-${n.key}`}>
              <Text style={[styles.num, { color: n.n < 0 ? T.danger : T.online }]} maxFontSizeMultiplier={1.2}>{n.n < 0 ? `−${-n.n}` : `+${n.n}`}</Text>
            </Animated.View>
          ))}
          {scene.tallies.map((w) => (
            <Animated.View key={w.key} style={[styles.tally, { left: w.x - 30, top: w.y - 11, opacity: landed }]} testID={`show-${w.key}`} accessible accessibilityLabel={`${w.n}, ${tw('pick.dies')}`}>
              <Svg width={13} height={13} viewBox="0 0 16 16"><G fill={T.bg} stroke={T.bg} strokeWidth={2.4} strokeLinejoin="round"><Path d={SKULL} /></G><Path d={SKULL} fill={T.danger} /></Svg>
              <Text style={[styles.num, { color: T.danger }]} maxFontSizeMultiplier={1.2}>{w.n}</Text>
            </Animated.View>
          ))}
          <Animated.View style={[styles.stripAt, { left: scene.strip.left, width: scene.strip.width, top: scene.strip.y - 17, opacity, transform: [{ translateY: calm ? 0 : enter.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }]}>
            {told.name || told.rest ? <View style={styles.shade}><Glow color={T.bg} deep /></View> : null}
            {told.name || told.rest ? (
              <Text style={styles.say} numberOfLines={3} maxFontSizeMultiplier={1.3} accessibilityLiveRegion="polite" testID="show-words"><Text style={styles.sayName}>{told.name}</Text>{told.name && told.rest ? ' ' : ''}{told.rest}</Text>
            ) : null}
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

/** `clock` between two of its moments, and still outside them: what is drawn from it is sent to the screen only in between. */
export function useSpan(clock: Animated.Value, from: number, to: number): Animated.Value {
  const [span] = useState(() => new Animated.Value(from));
  useEffect(() => {
    let last = from;
    const id = clock.addListener(({ value }) => {
      const v = Math.max(from, Math.min(to, value));
      if (v !== last) span.setValue(last = v);
    });
    return () => clock.removeListener(id);
  }, [clock, from, to, span]);
  return span;
}

/** Life a card gave: the line, the spark that flies along it, and what it leaves where it lands. */
function Spark({ q, draw, calm }: { q: Stroke; draw: Animated.Value; calm: boolean }) {
  const T = useTableColors();
  const L = q.path.length, ink = T.online;
  // One after another, a little apart; each lands as its own flight ends.
  const from = Math.min(0.5, q.order * 0.12), to = Math.min(1, from + 0.5), P = q.path.points, last = P.length - 1;
  // Every part is moved by the app's own thread, one message each a frame: so each hears of the clock only while it changes.
  const line = useSpan(draw, from, to + 0.001), spark = useSpan(draw, from, to + 0.061), mark = useSpan(draw, to - 0.06, to), landed = useSpan(draw, to - 0.02, Math.min(1, to + 0.2) + 0.001);
  const steps = P.map((_, k) => from + ((to - from) * k) / last);
  const dash = calm ? 0 : line.interpolate({ inputRange: [0, from, to, 1].map((v, k) => v + k * 1e-4), outputRange: [L, L, 0, 0] });
  const there = calm ? 1 : mark.interpolate({ inputRange: [0, to - 0.06, to, 1], outputRange: [0, 0, 1, 1] });
  // The spark: where it is on the curve, and seen only while it flies.
  const cx = calm ? q.path.tip.x : spark.interpolate({ inputRange: steps, outputRange: P.map((v) => v.x), extrapolate: 'clamp' });
  const cy = calm ? q.path.tip.y : spark.interpolate({ inputRange: steps, outputRange: P.map((v) => v.y), extrapolate: 'clamp' });
  const flying = calm ? 0 : spark.interpolate({ inputRange: [from, from + 0.03, to - 0.02, to + 0.06].map((v, k) => v + k * 1e-4), outputRange: [0, 1, 1, 0], extrapolate: 'clamp' });
  // Where it lands a fine ring opens once.
  const ring = calm ? 0 : landed.interpolate({ inputRange: [0, to - 0.02, Math.min(1, to + 0.2), 1].map((v, k) => v + k * 1e-4), outputRange: [0, 2, 10, 10] });
  const ringOn = calm ? 0 : landed.interpolate({ inputRange: [0, to - 0.02, to, Math.min(1, to + 0.2), 1].map((v, k) => v + k * 1e-4), outputRange: [0, 0, 1, 0, 0] });
  const { x, y, angle } = q.path.tip, c = Math.cos(angle), sn = Math.sin(angle);
  return (
    <G testID={`show-${q.key}`}>
      {/* A soft dark line under it, so the hairline reads over any card. */}
      <AnimatedPath d={q.path.line} stroke={T.bg} strokeWidth={3} strokeOpacity={0.4} fill="none" strokeLinecap="round" strokeDasharray={[L, L]} strokeDashoffset={dash} />
      {/* The trace: faint where it began, clear where it ends… */}
      <AnimatedPath d={q.path.line} stroke={ink} strokeWidth={1} strokeOpacity={0.4} fill="none" strokeLinecap="round" strokeDasharray={[L, L]} strokeDashoffset={dash} />
      <AnimatedPath d={q.path.line} stroke={ink} strokeWidth={1} strokeOpacity={there} fill="none" strokeLinecap="round" strokeDasharray={[L * 0.5, L * 2]} strokeDashoffset={-(L / 1.08) * 0.5} />
      <Circle cx={q.path.start.x} cy={q.path.start.y} r={1.2} fill={ink} fillOpacity={0.7} />
      {/* …in a minute chevron: the still picture says which way. */}
      <AnimatedPath d={`M${x - c * 5 + sn * 3} ${y - sn * 5 - c * 3}L${x} ${y}L${x - c * 5 - sn * 3} ${y - sn * 5 + c * 3}`} stroke={ink} strokeWidth={1} strokeOpacity={there} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <AnimatedCircle cx={x} cy={y} r={ring} stroke={ink} strokeWidth={0.9} strokeOpacity={ringOn} fill="none" />
      {/* The spark itself, and its glow. */}
      <AnimatedCircle cx={cx} cy={cy} r={4.5} fill={ink} fillOpacity={Animated.multiply(flying, 0.22)} />
      <AnimatedCircle cx={cx} cy={cy} r={1.5} fill={T.text} fillOpacity={flying} />
    </G>
  );
}

/** A soft pool of light under a card: drawn once, then only faded and scaled. */
export function Glow({ color, deep }: { color: string; /** A pool of shade for words to stand on. */ deep?: boolean }) {
  const id = useId();
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
          <GradientStop offset="0" stopColor={color} stopOpacity={deep ? 0.85 : 0.62} />
          <GradientStop offset="0.58" stopColor={color} stopOpacity={deep ? 0.7 : 0.24} />
          <GradientStop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

/** The small mark on a card's top right corner, a little over the edge so less of the picture is covered: the shape itself, with a thin dark edge so it reads on any art. */
export function Mark({ kind, size, color, edge }: { kind: 'dies' | 'good' | 'aim'; size: number; color: string; edge: string }) {
  const shape = kind === 'dies'
    ? <Path d={SKULL} />
    : kind === 'good' ? <Path d="M6.9 2.5h2.2v4.4h4.4v2.2H9.1v4.4H6.9V9.1H2.5V6.900h4.400z" />
    : <Path d="M8 2.2 13.8 8 8 13.8 2.2 8z" />;
  return (
    <View style={{ position: 'absolute', right: -size * 0.3, top: -size * 0.3, width: size, height: size }} testID={`show-mark-${kind}`} {...(kind === 'dies' ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: tw('pick.dies') } : null)}>
      <Svg width={size} height={size} viewBox="0 0 16 16">
        <G fill={edge} stroke={edge} strokeWidth={2.4} strokeLinejoin="round">{shape}</G>
        <G fill={color}>{shape}</G>
      </Svg>
    </View>
  );
}

/** One that died or left, in the show. */
const FADED = 0.45;
const createStyles = tableStyles((T) => ({
  root: { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0, zIndex: Z.show },
  glow: { position: 'absolute' as const },
  card: { position: 'absolute' as const, borderRadius: 5 },
  faded: { opacity: FADED },
  pale: { opacity: 0.85 },
  times: { position: 'absolute' as const, alignSelf: 'center' as const, bottom: -9, fontFamily: T.fontMedium, fontSize: 12, lineHeight: 16, color: T.text, backgroundColor: T.panel, borderWidth: 1, borderColor: T.line, borderRadius: 9, paddingHorizontal: 6, overflow: 'hidden' as const },
  over: { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0 },
  numAt: { position: 'absolute' as const, width: 80, alignItems: 'center' as const },
  // A life change: a small serif number by the player's box, no pill.
  num: { fontFamily: T.fontNumber, fontSize: 15, lineHeight: 20, textAlign: 'center' as const, textShadowColor: T.bg, textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
  stripAt: { position: 'absolute' as const, alignItems: 'center' as const },
  shade: { position: 'absolute' as const, left: '8%' as const, right: '8%' as const, top: -7, bottom: -7 },
  tally: { position: 'absolute' as const, width: 60, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 3 },
  // The sentence: serif type on the table itself, no pill and no border.
  say: { fontFamily: T.fontNumber, color: T.text, fontSize: 13.5, lineHeight: 18, textAlign: 'center' as const, maxWidth: 300, textShadowColor: T.bg, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } },
  sayName: { fontFamily: T.fontTitle },
}));
