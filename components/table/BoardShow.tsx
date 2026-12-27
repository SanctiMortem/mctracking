/**
 * "Show what happens" (docs/design/table-recap/BUILD_PLAN.md, part 1): the board acts out what just happened. The table
 * dims, the card that did it is drawn larger over its own place, arrows go to who or what it hit, the number lands at
 * the tip; what died is crossed out where it stood. moments.ts says what, showSpots.ts where.
 *
 * It is a picture over the screen: every touch goes through it to the table, and ends it. It never holds the game back,
 * and stays away while something waits for this player or is open (`hold`).
 *
 * What is shown when is showRule.ts: the thing the game stopped this player for is drawn before it happens (violet, a
 * dashed arrow to what it is aimed at, what it will do in a word, and why the game stopped), then its result; what goes
 * by without them is one picture when the turn ends.
 *
 * The look is the table's own: thin lines, pills as the turn label's. Off-white for what acts, red for harm, green for
 * help; violet only for "the game waits for you". Gold is whose turn it is, and is not used here.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { TableState } from '@/game';
import { shownDef, viewerName } from '@/game/faceDown';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard, CARD_RATIO } from './BoardCard';
import { Z } from './layers';
import { enqueue, type Moment, momentsBetween, plain, staysFor } from './moments';
import { livesNow, type ShowMode, type Stop, turnChanges, willDo } from './showRule';
import { tableStyles, useTableColors } from './Sheet';
import { arrow, measured, playerBox } from './showSpots';
import type { Box } from './tableLayout';
import { tw } from './words';

/** Where the table is drawn now: a card's place and a player's board, in points from the table's corner. */
export interface Places {
  card: (iid: string) => Box | null;
  board: (seat: number) => Box | null;
  /** The middle of the words' strip, from the table's top. */
  strip: number;
}

export interface Shown {
  moment: Moment; before: TableState; after: TableState;
  /** The recap for a player who came back (useAwayRecap.ts): where the cards stood, and what to do once it was seen to the end. */
  gone?: Map<string, Box>;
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
const MAX_SWEPT = 16;

/** The stop as a picture: the item, what it is aimed at. */
export function aimOf(stop: Stop, state: TableState): Shown {
  const { item } = stop;
  const on = new Set(state.players.flatMap((p) => p.zones.battlefield));
  const all = Object.values(item.targets).flat();
  const src = item.source.iid && state.cards[item.source.iid] ? item.source.iid : null;
  // No target, and it says "each creature" and no more: those are marked (no arrows: there may be twenty).
  const w = all.length ? null : willDo(item);
  const kind = w?.whole && w.each && w.each !== 'opponent' && w.each !== 'player' ? w.each : null;
  const swept = kind ? [...on].filter((i) => i !== src && (kind === 'permanent' || new RegExp(`\\b${kind}\\b`, 'i').test((shownDef(state, state.cards[i])?.typeLine ?? '').split(' — ')[0]))).slice(0, MAX_SWEPT) : [];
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

/** After a touch the board may have moved: the stop's picture comes back, measured again, once it rests this long. */
const REST_MS = 900;

export function useBoardShow(state: TableState, places: Places, { on, hold, mode = on ? 'all' : 'off', stop: stopped = null, quiet = false }: {
  on: boolean; hold: boolean;
  /** What is acted out (showRule.ts). Without it: everything, as `on` says. */
  mode?: ShowMode;
  /** What the game stopped this player for now. */
  stop?: Stop | null;
  /** Catching up after being away: none of it is news here (the away recap tells it). */
  quiet?: boolean;
}) {
  const [queue, setQueue] = useState<Shown[]>([]);
  /** Where the cards that left stood: what died is shown there, and what still triggers after it. */
  const gone = useRef(new Map<string, Box>());
  const last = useRef({ state, places });
  const turn = useRef(newTurn(state));
  /** The turn's recap, kept back by something open. */
  const kept = useRef<Shown | null>(null);
  const stop = useCallback(() => setQueue((q) => (q.length ? [] : q)), []);
  const live = mode !== 'off';
  const seenId = stopped && !hold && live ? stopped.item.id : null;
  if (seenId) turn.current.seen.add(seenId);
  useEffect(() => {
    const was = last.current;
    last.current = { state, places };
    if (was.state === state) return;
    // Undone, or another game: what it was showing never happened.
    if (state.seq <= was.state.seq) { gone.current.clear(); kept.current = null; turn.current = newTurn(state); stop(); return; }
    if (!live) { turn.current = newTurn(state); return; }
    const here = new Set(state.players.flatMap((p) => p.zones.battlefield));
    const left = new Map<string, Box>();
    for (const iid of was.state.players.flatMap((p) => p.zones.battlefield)) {
      if (here.has(iid)) continue;
      const at = was.places.card(iid);
      if (at) left.set(iid, at);
    }
    const t = turn.current;
    const over = state.turn !== was.state.turn;
    const fresh = quiet ? [] : momentsBetween(was.state, state).map((moment) => ({ moment, before: was.state, after: state }));
    const now = hold ? [] : fresh.filter((x) => livesNow(x.moment, was.state, { mode, seen: t.seen }));
    if (fresh.some((x) => !now.includes(x) && !plain(x.moment))) t.missed = true;
    // What was acted out is not told again as the turn ends.
    for (const { moment: m } of now) { for (const l of m.life) t.life.set(l.seat, (t.life.get(l.seat) ?? 0) + l.n); for (const i of [...m.dies, ...m.leaves]) t.gone.add(i); }
    let recap: Shown | null = null;
    if (over || quiet) {
      const sum = over && !quiet && mode === 'stops' && t.missed ? turnChanges(t.start, state, t) : null;
      // (Where a card stood is good only while its player's board is still drawn there: the large board is the active player's.)
      const still = ([iid, b]: [string, Box]) => { const r = places.board(t.start.cards[iid]?.controller ?? -1); return !!r && b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width && b.y + b.height / 2 >= r.y && b.y + b.height / 2 <= r.y + r.height && sameBoard(was.places.board(t.start.cards[iid]?.controller ?? -1), r); };
      if (sum) recap = { moment: sum, before: t.start, after: state, gone: new Map([...gone.current, ...left].filter(still)) };
      turn.current = newTurn(state);
      gone.current.clear();
      kept.current = null;
    }
    for (const [iid, at] of left) gone.current.set(iid, at);
    // (A recap is seen to its end: it finishes with the table as it is.)
    if (now.length) setQueue((q) => (q[0]?.gone ? q : enqueue(q, now)));
    if (recap && hold) kept.current = recap;
    else if (recap) { const r = recap; setQueue((q) => [...q.filter((x) => !x.gone).slice(0, 2), r]); }
  });
  useEffect(() => { if (hold || !live) stop(); }, [hold, live, stop]);
  useEffect(() => {
    const r = kept.current;
    if (hold || !r) return;
    kept.current = null;
    if (r.after.turn === state.turn) setQueue((q) => [...q, r]);
  }, [hold, state.turn]);
  const now = queue[0] ?? null;
  const done = useCallback((id: string) => setQueue((q) => (q[0]?.moment.id === id ? q.slice(1) : q)), []);
  /** Plays these now, whatever was on. */
  const play = useCallback((items: Shown[]) => setQueue(items), []);
  // The stop's picture: gone under a finger (the board may be moving), back once it rests.
  const [touched, setTouched] = useState(false);
  const [again, setAgain] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touch = useCallback(() => { stop(); if (timer.current) clearTimeout(timer.current); timer.current = null; setTouched(true); }, [stop]);
  const rest = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; setTouched(false); setAgain((n) => n + 1); }, REST_MS);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const aim = useMemo(() => (stopped && live && !hold ? aimOf(stopped, state) : null), [stopped?.item.id, stopped?.why, live, hold, state]); // eslint-disable-line react-hooks/exhaustive-deps
  return { now, more: queue.length > 1, done, stop, play, gone: now?.gone ?? gone.current, aim: now || touched ? null : aim, aimKey: again, touch, rest };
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
    return { name, rest: bits.filter(Boolean).join(' · ') };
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

/** A stop's words: what it is and what it is aimed at, then why the game stopped. */
export function aimWords(stop: Stop, state: TableState): { name: string; rest: string; why: string; will: string } {
  const { item } = stop;
  const who = item.controller === 0 ? tw('show.you') : state.players[item.controller]?.name ?? '';
  const card = (iid: string) => viewerName(state, iid).split(' // ')[state.cards[iid]?.faceIndex ?? 0] ?? '';
  const w = willDo(item);
  const will = !w ? '' : w.word.startsWith('kw:') ? w.word.slice(3).replace(/^./, (c) => c.toUpperCase()) : w.n !== undefined ? tw(`show.will.${w.word}N`, { n: w.n }) : tw(`show.will.${w.word}`);
  const all = Object.values(item.targets).flat();
  const at = all.flatMap((t) => ('seat' in t && typeof t.seat === 'number' ? [t.seat === 0 ? tw('show.you') : state.players[t.seat]?.name ?? ''] : 'iid' in t && t.iid && state.cards[t.iid] ? [state.cards[t.iid].controller === 0 ? tw('show.yours', { name: card(t.iid) }) : card(t.iid)] : []));
  const aimed = at.length ? `→ ${at.length > 2 ? tw('event.andMore', { names: at.slice(0, 2).join(', '), n: at.length - 2 }) : at.join(', ')}` : '';
  const rest = aimed || [will, w?.each ? tw(`show.each.${w.each}`) : ''].filter(Boolean).join(' · ');
  const src = item.source.iid && state.cards[item.source.iid] ? card(item.source.iid) : item.source.name;
  return { name: `${src || item.source.name}${who ? ` (${who})` : ''}`, rest, will, why: tw(`show.why.${stop.why}`, { name: stop.iid ? card(stop.iid) : '' }) };
}

interface Look { key: string; iid: string; box: Box; as: 'did' | 'hit' | 'dead' | 'left' | 'ghost'; times?: number; from: 'before' | 'after' }
interface Line { key: string; path: ReturnType<typeof arrow>; tone: 'bad' | 'good' | 'aim' | 'wait' }
interface Num { key: string; n: number; x: number; y: number }
/** A word at an arrow's end: what it will do there. */
interface Chip { key: string; x: number; y: number }
interface Scene { dim: Box; looks: Look[]; lines: Line[]; nums: Num[]; chips: Chip[]; strip: { y: number; left: number; width: number } }

const mid = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** A card drawn larger over its own place, big enough to know it by. */
export function lifted(b: Box, by = 1.4): Box {
  const width = Math.min(120, Math.max(38, b.width * by));
  const c = mid(b);
  return { x: c.x - width / 2, y: c.y - (width * CARD_RATIO) / 2, width, height: width * CARD_RATIO };
}

/** Everything the moment draws, in points of `root`. */
export function sceneOf(s: Shown, places: Places, gone: Map<string, Box>, at: { root: Box; table: Box; boxes: Map<number, Box | null>; bottom: number }): Scene {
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
      return { num: { x, y: y + 13 }, tip: { x, y: y + 27 } };
    }
    const r = out(places.board(seat));
    if (!r) return null;
    const c = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    return { num: c, tip: { x: c.x - 22, y: c.y } };
  };
  /** A card that isn't on the board (a spell, one long gone): shown large by its player's board. */
  const aside = (seat: number | null): Box => {
    const r = out(places.board(seat ?? 0)) ?? { x: ox, y: oy, width: at.table.width, height: at.table.height };
    const h = CAST_W * CARD_RATIO;
    const x = r.width > CAST_W * 2 ? r.x + r.width / 2 - CAST_W / 2 : r.x - CAST_W - 8;
    return inside({ x, y: r.y + r.height / 2 - h / 2, width: CAST_W, height: h });
  };
  /** Where a card it did something to stands. The small boards draw only creatures: the rest are shown in the middle of theirs. */
  const beside = new Map<number, number>();
  const stands = (iid: string, place: Box | null | undefined, t: TableState): Box | null => {
    if (place) return out(place);
    const seat = t.players.find((p) => p.zones.battlefield.includes(iid))?.seat;
    const r = seat === undefined ? null : out(places.board(seat));
    if (!r || seat === undefined) return null;
    // Side by side from the middle out, then the next row.
    const k = beside.get(seat) ?? 0, cols = Math.max(1, Math.floor((r.width - 8) / 46)), c = k % cols;
    beside.set(seat, k + 1);
    const x = (c % 2 ? 1 : -1) * Math.ceil(c / 2) * 46;
    return inside({ x: r.x + r.width / 2 - 21 + x, y: r.y + r.height / 2 - 21 * CARD_RATIO + Math.floor(k / cols) * 24, width: 42, height: 42 * CARD_RATIO });
  };
  /** What waits for you and is not on the table (a spell): under its player's box in the row, so it is plainly theirs. */
  const under = (seat: number | null): Box | null => {
    const b = seat === null ? null : at.boxes.get(seat);
    if (!b || b.y + b.height > at.table.y + 8 || b.x + b.width / 2 < at.root.x || b.x + b.width / 2 > at.root.x + at.root.width) return null;
    const w = 58;
    return inside({ x: b.x - at.root.x + b.width / 2 - w / 2, y: b.y - at.root.y + b.height + 5, width: w, height: w * CARD_RATIO });
  };
  const looks: Look[] = [];
  const from = new Map<string, Box>();
  const known = (iid: string) => (s.after.cards[iid] ? 'after' as const : 'before' as const);
  let large = 0;
  for (const src of m.sources.slice(0, MAX_ARROWS)) {
    const place = out(src.gone ? gone.get(src.iid) ?? null : places.card(src.iid));
    // On a board but out of sight, one shown large stands for the lot: they would lie on each other.
    if (!place && large++) continue;
    const box = place ? inside(lifted(place)) : (s.aim && under(m.by)) || aside(m.by);
    from.set(src.iid, box);
    looks.push({ key: `s${src.iid}`, iid: src.iid, box, as: place && src.gone && m.kind !== 'spell' ? 'ghost' : 'did', from: src.gone ? known(src.iid) : 'after', ...(m.times > 1 && !looks.length ? { times: m.times } : {}) });
  }
  const start = [...from.values()][0] ?? null;
  const lines: Line[] = [];
  const add = (key: string, a: Box | null | undefined, to: { x: number; y: number }, tone: Line['tone']) => { if (a && lines.length < MAX_ARROWS) lines.push({ key, path: arrow(mid(a), to), tone }); };
  for (const iid of [...m.dies, ...m.leaves]) {
    if (from.has(iid)) continue;
    const box = stands(iid, gone.get(iid), s.before);
    if (!box) continue;
    looks.unshift({ key: `d${iid}`, iid, box, as: m.dies.includes(iid) ? 'dead' : 'left', from: 'before' });
    if (m.dies.length + m.leaves.length <= 3) add(`d${iid}`, start, mid(box), 'bad');
  }
  const chips: Chip[] = [];
  const toward = s.aim ? 'wait' as const : 'aim' as const;
  for (const iid of m.aims.slice(0, s.swept ? MAX_SWEPT : 5)) {
    const place = s.swept ? out(places.card(iid)) : stands(iid, places.card(iid), s.after);
    if (!place) continue;
    const box = lifted(place, s.swept ? 1 : 1.1);
    looks.unshift({ key: `a${iid}`, iid, box, as: 'hit', from: 'after' });
    if (s.swept) continue;
    add(`a${iid}`, start, mid(box), toward);
    if (s.aim) chips.push({ key: `c${iid}`, x: box.x + box.width / 2, y: Math.min(box.y + box.height + 12, oy + at.table.height - at.bottom - 12) });
  }
  for (const iid of (m.arrives ?? []).slice(0, 12)) {
    const place = out(places.card(iid));
    if (place) looks.unshift({ key: `n${iid}`, iid, box: lifted(place, 1.1), as: 'hit', from: 'after' });
  }
  const nums: Num[] = [];
  for (const { seat, n } of m.life) {
    const l = landing(seat);
    if (!l) continue;
    nums.push({ key: `n${seat}`, n, ...l.num });
    const hitters = m.kind === 'combat' && n < 0 ? [...new Set(m.hits.filter((h) => h.seat === seat).map((h) => from.get(h.iid)).filter((b): b is Box => !!b))] : [];
    // Many attackers on one player: one arrow from the middle of them, not a tangle.
    const together = hitters.length > 2 ? [{ x: hitters.reduce((v, b) => v + mid(b).x, 0) / hitters.length - 1, y: Math.min(...hitters.map((b) => b.y)), width: 2, height: 2 }] : hitters;
    const by = m.kind === 'combat' && n < 0 ? together : m.kind === 'life' || m.kind === 'away' || m.kind === 'turn' ? [] : [start];
    by.forEach((a, i) => add(`l${seat}:${i}`, a, l.tip, n < 0 ? 'bad' : 'good'));
  }
  for (const seat of m.aimsAt) { const l = landing(seat); if (!l) continue; add(`p${seat}`, start, l.tip, toward); if (s.aim) chips.push({ key: `c${seat}`, x: l.num.x, y: l.num.y }); }
  // The words sit on the line between the boards, or at the nearest height where they cover none of the cards.
  const line = oy + places.strip, half = Math.min(150, at.table.width / 2 - 8), cx = ox + at.table.width / 2;
  const covered = (y: number) => looks.reduce((n, { box: b }) => n + Math.max(0, Math.min(b.x + b.width, cx + half) - Math.max(b.x, cx - half)) * Math.max(0, Math.min(b.y + b.height, y + 20) - Math.max(b.y, y - 20)), 0);
  const heights = Array.from({ length: 21 }, (_, i) => line + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 20).filter((y) => y > oy + 30 && y < oy + at.table.height - at.bottom - 24);
  const y = heights.reduce((best, h) => (covered(h) < covered(best) ? h : best), heights[0] ?? line);
  return { dim: { x: ox, y: oy, width: at.table.width, height: at.table.height }, looks, lines, nums, chips, strip: { y, left: ox + 8, width: at.table.width - 16 } };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

export function BoardShow({ show, places, tableRef, bottom }: {
  show: ReturnType<typeof useBoardShow>;
  places: Places;
  tableRef: RefObject<View | null>;
  /** What the event line covers of the table: not dimmed. */
  bottom: number;
}) {
  const { now, done, gone, aim } = show;
  if (!now && aim) return <Act key={`${aim.moment.id}:${show.aimKey}`} show={aim} places={places} gone={gone} tableRef={tableRef} bottom={bottom} onDone={() => {}} />;
  if (!now) return null;
  return <Act key={now.moment.id} show={now} places={places} gone={gone} tableRef={tableRef} bottom={bottom} onDone={() => { now.end?.(); done(now.moment.id); }} />;
}

function Act({ show, places, gone, tableRef, bottom, onDone }: { show: Shown; places: Places; gone: Map<string, Box>; tableRef: RefObject<View | null>; bottom: number; onDone: () => void }) {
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
  const words = useMemo(() => (show.aim ? aimWords(show.aim, show.after) : { ...momentWords(m, show), why: '', will: '' }), [m, show]);
  const aim = !!show.aim;

  useEffect(() => {
    let live = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number, f: () => void) => { timers.push(setTimeout(() => { if (live) f(); }, ms)); };
    const seats = [...new Set([0, ...m.life.map((l) => l.seat), ...m.aimsAt, ...(aim && m.by !== null ? [m.by] : [])])];
    // (A table that is still being laid out can't be measured yet: what waits for the player is tried again, a result is let go.)
    const look = (tries: number) => wait(SETTLE_MS, () => {
      void Promise.all([measured(root.current), measured(tableRef.current), ...seats.map(playerBox)]).then(([r, t, ...boxes]) => {
        if (!live) return;
        if (!r || !t) { if (aim && tries > 0) look(tries - 1); else doneRef.current(); return; }
        setScene(sceneOf(show, placesRef.current, gone, { root: r, table: t, boxes: new Map(seats.map((s, i) => [s, boxes[i]])), bottom }));
        Animated.timing(enter, { toValue: 1, duration: calm ? 120 : 240, easing: calm ? Easing.linear : Easing.out(Easing.back(1.6)), useNativeDriver: true }).start();
        // (Not on the native driver: a line's dash is not a style.)
        Animated.timing(draw, { toValue: 1, duration: calm ? 1 : DRAW_MS, delay: calm ? 0 : 140, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
        Animated.timing(land, { toValue: 1, duration: calm ? 120 : 260, delay: calm ? 0 : 140 + DRAW_MS * 0.8, easing: calm ? Easing.linear : Easing.out(Easing.back(2)), useNativeDriver: true }).start();
        // (What is about to happen stays for as long as the game waits.)
        if (!aim) wait(staysFor(m), () => {
          Animated.timing(enter, { toValue: 0, duration: 160, useNativeDriver: true }).start();
          Animated.timing(land, { toValue: 0, duration: 120, useNativeDriver: true }).start();
          draw.setValue(0);
          wait(170, () => doneRef.current());
        });
      });
    });
    look(8);
    return () => { live = false; timers.forEach(clearTimeout); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const opacity = enter.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' });
  const grow = calm ? 1 : enter.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  const pop = calm ? 1 : land.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
  const landed = land.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' });
  const tone = { bad: T.danger, good: T.online, aim: T.text, wait: T.priority };
  return (
    <View ref={root} collapsable={false} style={styles.root} pointerEvents="none" testID="board-show">
      {scene ? (
        <>
          <Animated.View style={[styles.dim, aim && styles.noDim, { left: scene.dim.x, top: scene.dim.y, width: scene.dim.width, height: Math.max(0, scene.dim.height - bottom), opacity: enter.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55], extrapolate: 'clamp' }) }]} />
          {scene.looks.map((k) => {
            const t = show[k.from], c = t.cards[k.iid];
            const crossed = k.as === 'dead';
            return (
              <Animated.View key={k.key} testID={`show-${k.as}-${k.iid}`} style={[styles.card, styles[k.as], aim && styles.waits, { left: k.box.x, top: k.box.y, width: k.box.width, height: k.box.height, opacity, transform: [{ scale: k.as === 'did' || k.as === 'ghost' ? grow : 1 }] }]}>
                <View style={k.as === 'dead' || k.as === 'left' ? styles.faded : k.as === 'ghost' ? styles.pale : undefined}><BoardCard def={shownDef(t, c)} card={c && { ...c, tapped: false }} width={k.box.width} pt={null} /></View>
                {crossed ? <View style={styles.deadMark}><Text style={styles.deadText} maxFontSizeMultiplier={1}>✕</Text></View> : null}
                {k.times ? <Text style={styles.times} maxFontSizeMultiplier={1.2}>{`×${k.times}`}</Text> : null}
              </Animated.View>
            );
          })}
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
            {scene.lines.map((l) => {
              // About to happen: a dashed line, there at once. Happened: a line that is drawn from its cause to its end.
              const dash = aim ? { strokeDasharray: [7, 5], opacity: enter as unknown as number } : { strokeDasharray: [l.path.length, l.path.length], strokeDashoffset: draw.interpolate({ inputRange: [0, 1], outputRange: [l.path.length, 0] }) as unknown as number };
              return [
                <AnimatedPath key={`${l.key}s`} d={l.path.line} fill="none" stroke={T.bg} strokeOpacity={0.7} strokeWidth={5} strokeLinecap="round" {...dash} strokeDasharray={aim ? undefined : dash.strokeDasharray} />,
                <AnimatedPath key={l.key} d={l.path.line} fill="none" stroke={tone[l.tone]} strokeWidth={2} strokeLinecap="round" {...dash} />,
                <AnimatedPath key={`${l.key}h`} d={l.path.head} fill={tone[l.tone]} stroke={T.bg} strokeWidth={1} strokeLinejoin="round" opacity={(aim ? enter : draw.interpolate({ inputRange: [0, 0.85, 1], outputRange: [0, 0, 1] })) as unknown as number} />,
              ];
            })}
          </Svg>
          {scene.nums.map((n) => (
            <Animated.View key={n.key} style={[styles.numAt, { left: n.x - 40, top: n.y - 13, opacity: landed, transform: [{ scale: pop }] }]} testID={`show-${n.key}`}>
              <Text style={[styles.num, { borderColor: n.n < 0 ? T.danger : T.online, color: n.n < 0 ? T.danger : T.online }]} maxFontSizeMultiplier={1.2}>{n.n < 0 ? `−${-n.n}` : `+${n.n}`}</Text>
            </Animated.View>
          ))}
          {words.will ? scene.chips.map((c) => (
            <Animated.View key={c.key} style={[styles.numAt, { left: c.x - 60, width: 120, top: c.y - 11, opacity }]} testID={`show-${c.key}`}>
              <Text style={styles.chip} numberOfLines={1} maxFontSizeMultiplier={1.2}>{words.will}</Text>
            </Animated.View>
          )) : null}
          <Animated.View style={[styles.stripAt, { left: scene.strip.left, width: scene.strip.width, top: scene.strip.y - (aim ? 26 : 17), opacity }]}>
            <Text style={[styles.strip, aim && styles.stripWaits]} numberOfLines={3} maxFontSizeMultiplier={1.3} accessibilityLiveRegion="polite" testID={aim ? 'show-aim' : 'show-words'}><Text style={styles.stripName}>{words.name}</Text>{words.name && words.rest ? ' ' : ''}{words.rest}{words.why ? <Text style={styles.why}>{`\n${words.why}`}</Text> : null}</Text>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  root: { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0, zIndex: Z.show },
  dim: { position: 'absolute' as const, backgroundColor: T.bg },
  noDim: { display: 'none' as const },
  card: { position: 'absolute' as const, borderRadius: 5, borderWidth: 0 },
  // What acts, and what it is aimed at: off-white. (Gold is whose turn it is.)
  did: { outlineWidth: 1.5, outlineColor: T.text, outlineStyle: 'solid' as const, outlineOffset: 1 },
  hit: { outlineWidth: 1.5, outlineColor: T.text, outlineStyle: 'solid' as const, outlineOffset: 1 },
  dead: { outlineWidth: 1.5, outlineColor: T.danger, outlineStyle: 'solid' as const },
  left: { outlineWidth: 1.5, outlineColor: T.danger, outlineStyle: 'dashed' as const },
  ghost: { outlineWidth: 1.5, outlineColor: T.text, outlineStyle: 'dashed' as const, outlineOffset: 1 },
  // The game waits for you about this: violet, as everywhere.
  waits: { outlineColor: T.priority, outlineWidth: 2 },
  faded: { opacity: 0.4 },
  pale: { opacity: 0.85 },
  deadMark: { position: 'absolute' as const, right: -6, top: -6, width: 16, height: 16, borderRadius: 8, backgroundColor: T.panel, borderWidth: 1, borderColor: T.danger, alignItems: 'center' as const, justifyContent: 'center' as const },
  deadText: { fontFamily: T.fontMedium, fontSize: 9, lineHeight: 12, color: T.danger },
  times: { position: 'absolute' as const, alignSelf: 'center' as const, bottom: -9, fontFamily: T.fontMedium, fontSize: 12, lineHeight: 16, color: T.text, backgroundColor: T.panel, borderWidth: 1, borderColor: T.line, borderRadius: 9, paddingHorizontal: 6, overflow: 'hidden' as const },
  numAt: { position: 'absolute' as const, width: 80, alignItems: 'center' as const },
  num: { fontFamily: T.fontNumber, fontSize: 17, lineHeight: 24, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, backgroundColor: T.panel, overflow: 'hidden' as const, textAlign: 'center' as const },
  chip: { fontFamily: T.fontMedium, fontSize: 12, lineHeight: 16, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 11, backgroundColor: T.priority, color: T.onPriority, overflow: 'hidden' as const, textAlign: 'center' as const },
  stripAt: { position: 'absolute' as const, alignItems: 'center' as const },
  // (As the turn label's pills.)
  strip: { fontFamily: T.font, color: T.muted, fontSize: 13, lineHeight: 17, textAlign: 'center' as const, maxWidth: 310, backgroundColor: T.panel, borderColor: T.line, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5, overflow: 'hidden' as const },
  stripWaits: { borderColor: T.priority },
  stripName: { fontFamily: T.fontMedium, color: T.text },
  why: { fontFamily: T.fontMedium, color: T.priority, fontSize: 11 },
}));
