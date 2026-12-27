/**
 * "Show what happens" (docs/design/table-recap/BUILD_PLAN.md, part 1): the board acts out what just happened. The table
 * dims, the card that did it is drawn larger over its own place, arrows go to who or what it hit, the number lands at
 * the tip; what died is crossed out where it stood. moments.ts says what, showSpots.ts where.
 *
 * It is a picture over the screen: every touch goes through it to the table, and ends it. It never holds the game back,
 * and stays away while something waits for this player or is open (`hold`).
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
import { enqueue, type Moment, momentsBetween, staysFor } from './moments';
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
}

/** The board follows its cards as they come and go (TableCamera FLY_MS): the arrows wait for it. */
const SETTLE_MS = 300;
const DRAW_MS = 380;
const MAX_ARROWS = 8;
const CAST_W = 76;

export function useBoardShow(state: TableState, places: Places, { on, hold }: { on: boolean; hold: boolean }) {
  const [queue, setQueue] = useState<Shown[]>([]);
  /** Where the cards that left stood: what died is shown there, and what still triggers after it. */
  const gone = useRef(new Map<string, Box>());
  const last = useRef({ state, places });
  const stop = useCallback(() => setQueue((q) => (q.length ? [] : q)), []);
  useEffect(() => {
    const was = last.current;
    last.current = { state, places };
    if (was.state === state) return;
    // Undone, or another game: what it was showing never happened.
    if (state.seq <= was.state.seq) { gone.current.clear(); stop(); return; }
    if (!on) return;
    if (state.turn !== was.state.turn) gone.current.clear();
    const here = new Set(state.players.flatMap((p) => p.zones.battlefield));
    for (const iid of was.state.players.flatMap((p) => p.zones.battlefield)) {
      if (here.has(iid)) continue;
      const at = was.places.card(iid);
      if (at) gone.current.set(iid, at);
    }
    if (hold) return;
    const fresh = momentsBetween(was.state, state).map((moment) => ({ moment, before: was.state, after: state }));
    // (A recap is seen to its end: it finishes with the table as it is.)
    if (fresh.length) setQueue((q) => (q[0]?.gone ? q : enqueue(q, fresh)));
  });
  useEffect(() => { if (hold || !on) stop(); }, [hold, on, stop]);
  const now = queue[0] ?? null;
  const done = useCallback((id: string) => setQueue((q) => (q[0]?.moment.id === id ? q.slice(1) : q)), []);
  /** Plays these now, whatever was on. */
  const play = useCallback((items: Shown[]) => setQueue(items), []);
  return { now, more: queue.length > 1, done, stop, play, gone: now?.gone ?? gone.current };
}

/** The strip's words: whose, and what came of it (the numbers are on the board). */
export function momentWords(m: Moment, s: { before: TableState; after: TableState }): { name: string; rest: string } {
  const who = m.by === null ? '' : m.by === 0 ? tw('show.you') : s.after.players[m.by]?.name ?? '';
  const card = (iid: string) => viewerName(s.after.cards[iid] ? s.after : s.before, iid).split(' // ')[0];
  const dead = m.dies.length === 1 ? tw('show.dies', { name: card(m.dies[0]) }) : m.dies.length ? tw('show.die', { n: m.dies.length }) : '';
  const left = m.leaves.length === 1 ? tw('show.leaves', { name: card(m.leaves[0]) }) : m.leaves.length ? tw('show.leave', { n: m.leaves.length }) : '';
  const what = [dead, left].filter(Boolean).join(', ');
  if (m.kind === 'away') {
    const mine = [...m.dies, ...m.leaves].map(card), names = mine.slice(0, 2).join(', ');
    const bits = [
      ...(m.out ?? []).map((p) => (p === 0 ? tw('show.youOut') : tw('show.out', { name: s.after.players[p]?.name ?? '' }))),
      mine.length ? tw('show.youLost', { names: mine.length > 2 ? tw('event.andMore', { names, n: mine.length - 2 }) : names }) : '',
      m.arrives?.length ? tw('show.new', { n: m.arrives.length }) : '',
    ];
    return { name: tw('show.away'), rest: bits.filter(Boolean).join(' · ') };
  }
  if (m.kind === 'deaths') return { name: '', rest: dead };
  if (m.kind === 'combat') {
    const hit = m.hits[0]?.seat;
    const name = m.name || tw('show.combat');
    return { name, rest: what || (m.name && hit !== undefined ? (hit === 0 ? tw('show.hitsYou') : tw('show.hits', { who: s.after.players[hit]?.name ?? '' })) : '') };
  }
  return { name: `${m.name}${m.times > 1 ? ` ×${m.times}` : ''}${who ? ` (${who})` : ''}`, rest: what || (m.kind === 'triggered' ? tw('show.triggers') : '') };
}

interface Look { key: string; iid: string; box: Box; as: 'did' | 'hit' | 'dead' | 'left' | 'ghost'; times?: number; from: 'before' | 'after' }
interface Line { key: string; path: ReturnType<typeof arrow>; tone: 'bad' | 'good' | 'aim' }
interface Num { key: string; n: number; x: number; y: number }
interface Scene { dim: Box; looks: Look[]; lines: Line[]; nums: Num[]; strip: { y: number; left: number; width: number } }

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
      const x = b.x - at.root.x + b.width / 2, y = b.y - at.root.y + b.height;
      return { num: { x, y }, tip: { x, y: y + 14 } };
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
  const looks: Look[] = [];
  const from = new Map<string, Box>();
  const known = (iid: string) => (s.after.cards[iid] ? 'after' as const : 'before' as const);
  let large = 0;
  for (const src of m.sources.slice(0, MAX_ARROWS)) {
    const place = out(src.gone ? gone.get(src.iid) ?? null : places.card(src.iid));
    // On a board but out of sight, one shown large stands for the lot: they would lie on each other.
    if (!place && large++) continue;
    const box = place ? inside(lifted(place)) : aside(m.by);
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
  const nums: Num[] = [];
  for (const { seat, n } of m.life) {
    const l = landing(seat);
    if (!l) continue;
    nums.push({ key: `n${seat}`, n, ...l.num });
    const by = m.kind === 'combat' && n < 0 ? m.hits.filter((h) => h.seat === seat).map((h) => from.get(h.iid)).filter(Boolean) : m.kind === 'life' || m.kind === 'away' ? [] : [start];
    [...new Set(by)].forEach((a, i) => add(`l${seat}:${i}`, a, l.tip, n < 0 ? 'bad' : 'good'));
  }
  for (const seat of m.aimsAt) { const l = landing(seat); if (l) add(`p${seat}`, start, l.tip, 'aim'); }
  // The words sit on the line between the boards, or at the nearest height where they cover none of the cards.
  const line = oy + places.strip, half = Math.min(150, at.table.width / 2 - 8), cx = ox + at.table.width / 2;
  const covered = (y: number) => looks.reduce((n, { box: b }) => n + Math.max(0, Math.min(b.x + b.width, cx + half) - Math.max(b.x, cx - half)) * Math.max(0, Math.min(b.y + b.height, y + 20) - Math.max(b.y, y - 20)), 0);
  const heights = Array.from({ length: 21 }, (_, i) => line + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 20).filter((y) => y > oy + 30 && y < oy + at.table.height - at.bottom - 24);
  const y = heights.reduce((best, h) => (covered(h) < covered(best) ? h : best), heights[0] ?? line);
  return { dim: { x: ox, y: oy, width: at.table.width, height: at.table.height }, looks, lines, nums, strip: { y, left: ox + 8, width: at.table.width - 16 } };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

export function BoardShow({ show, places, tableRef, bottom }: {
  show: ReturnType<typeof useBoardShow>;
  places: Places;
  tableRef: RefObject<View | null>;
  /** What the event line covers of the table: not dimmed. */
  bottom: number;
}) {
  const { now, done, gone } = show;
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
  const words = useMemo(() => momentWords(m, show), [m, show]);

  useEffect(() => {
    let live = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number, f: () => void) => { timers.push(setTimeout(() => { if (live) f(); }, ms)); };
    const seats = [...new Set([0, ...m.life.map((l) => l.seat), ...m.aimsAt])];
    wait(SETTLE_MS, () => {
      void Promise.all([measured(root.current), measured(tableRef.current), ...seats.map(playerBox)]).then(([r, t, ...boxes]) => {
        if (!live) return;
        if (!r || !t) { doneRef.current(); return; }
        setScene(sceneOf(show, placesRef.current, gone, { root: r, table: t, boxes: new Map(seats.map((s, i) => [s, boxes[i]])), bottom }));
        Animated.timing(enter, { toValue: 1, duration: calm ? 120 : 240, easing: calm ? Easing.linear : Easing.out(Easing.back(1.6)), useNativeDriver: true }).start();
        // (Not on the native driver: a line's dash is not a style.)
        Animated.timing(draw, { toValue: 1, duration: calm ? 1 : DRAW_MS, delay: calm ? 0 : 140, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
        Animated.timing(land, { toValue: 1, duration: calm ? 120 : 260, delay: calm ? 0 : 140 + DRAW_MS * 0.8, easing: calm ? Easing.linear : Easing.out(Easing.back(2)), useNativeDriver: true }).start();
        wait(staysFor(m), () => {
          Animated.timing(enter, { toValue: 0, duration: 160, useNativeDriver: true }).start();
          Animated.timing(land, { toValue: 0, duration: 120, useNativeDriver: true }).start();
          draw.setValue(0);
          wait(170, () => doneRef.current());
        });
      });
    });
    return () => { live = false; timers.forEach(clearTimeout); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const opacity = enter.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' });
  const grow = calm ? 1 : enter.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  const pop = calm ? 1 : land.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] });
  const landed = land.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' });
  const tone = { bad: T.danger, good: T.online, aim: T.accent };
  return (
    <View ref={root} collapsable={false} style={styles.root} pointerEvents="none" testID="board-show">
      {scene ? (
        <>
          <Animated.View style={[styles.dim, { left: scene.dim.x, top: scene.dim.y, width: scene.dim.width, height: Math.max(0, scene.dim.height - bottom), opacity: enter.interpolate({ inputRange: [0, 1], outputRange: [0, 0.55], extrapolate: 'clamp' }) }]} />
          {scene.looks.map((k) => {
            const t = show[k.from], c = t.cards[k.iid];
            const crossed = k.as === 'dead';
            return (
              <Animated.View key={k.key} testID={`show-${k.as}-${k.iid}`} style={[styles.card, styles[k.as], { left: k.box.x, top: k.box.y, width: k.box.width, height: k.box.height, opacity, transform: [{ scale: k.as === 'did' || k.as === 'ghost' ? grow : 1 }] }]}>
                <View style={k.as === 'dead' || k.as === 'left' ? styles.faded : k.as === 'ghost' ? styles.pale : undefined}><BoardCard def={shownDef(t, c)} card={c && { ...c, tapped: false }} width={k.box.width} pt={null} /></View>
                {crossed ? <><View style={[styles.cross, { width: k.box.height, left: (k.box.width - k.box.height) / 2 }, styles.crossA]} /><View style={[styles.cross, { width: k.box.height, left: (k.box.width - k.box.height) / 2 }, styles.crossB]} /></> : null}
                {k.times ? <Text style={styles.times} maxFontSizeMultiplier={1.2}>{`×${k.times}`}</Text> : null}
              </Animated.View>
            );
          })}
          <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
            {scene.lines.map((l) => {
              const dash = { strokeDasharray: [l.path.length, l.path.length], strokeDashoffset: draw.interpolate({ inputRange: [0, 1], outputRange: [l.path.length, 0] }) as unknown as number };
              return [
                <AnimatedPath key={`${l.key}s`} d={l.path.line} fill="none" stroke={T.bg} strokeOpacity={0.65} strokeWidth={8} {...dash} />,
                <AnimatedPath key={l.key} d={l.path.line} fill="none" stroke={tone[l.tone]} strokeWidth={4} {...dash} />,
                <AnimatedPath key={`${l.key}h`} d={l.path.head} fill={tone[l.tone]} stroke={T.bg} strokeWidth={1.5} opacity={draw.interpolate({ inputRange: [0, 0.85, 1], outputRange: [0, 0, 1] }) as unknown as number} />,
              ];
            })}
          </Svg>
          {scene.nums.map((n) => (
            <Animated.View key={n.key} style={[styles.numAt, { left: n.x - 40, top: n.y - 13, opacity: landed, transform: [{ scale: pop }] }]} testID={`show-${n.key}`}>
              <Text style={[styles.num, { backgroundColor: n.n < 0 ? T.danger : T.online, color: T.bg }]} maxFontSizeMultiplier={1.2}>{n.n < 0 ? `−${-n.n}` : `+${n.n}`}</Text>
            </Animated.View>
          ))}
          <Animated.View style={[styles.stripAt, { left: scene.strip.left, width: scene.strip.width, top: scene.strip.y - 17, opacity }]}>
            <Text style={styles.strip} numberOfLines={2} maxFontSizeMultiplier={1.3} accessibilityLiveRegion="polite" testID="show-words"><Text style={styles.stripName}>{words.name}</Text>{words.name && words.rest ? ' ' : ''}{words.rest}</Text>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  root: { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0, zIndex: Z.show },
  dim: { position: 'absolute' as const, backgroundColor: T.bg },
  card: { position: 'absolute' as const, borderRadius: 5, borderWidth: 0 },
  did: { outlineWidth: 2, outlineColor: T.accent, outlineStyle: 'solid' as const },
  hit: { outlineWidth: 2, outlineColor: T.accent, outlineStyle: 'solid' as const },
  dead: { outlineWidth: 2, outlineColor: T.danger, outlineStyle: 'solid' as const },
  left: { outlineWidth: 2, outlineColor: T.danger, outlineStyle: 'dashed' as const },
  ghost: { outlineWidth: 2, outlineColor: T.accent, outlineStyle: 'dashed' as const, outlineOffset: 1 },
  faded: { opacity: 0.55 },
  pale: { opacity: 0.85 },
  cross: { position: 'absolute' as const, top: '50%' as const, height: 3, marginTop: -1.5, borderRadius: 2, backgroundColor: T.danger },
  crossA: { transform: [{ rotate: '54deg' as const }] },
  crossB: { transform: [{ rotate: '-54deg' as const }] },
  times: { position: 'absolute' as const, alignSelf: 'center' as const, bottom: -9, fontFamily: T.fontMedium, fontSize: 12, lineHeight: 16, color: T.onAccent, backgroundColor: T.accent, borderRadius: 8, paddingHorizontal: 6, overflow: 'hidden' as const },
  numAt: { position: 'absolute' as const, width: 80, alignItems: 'center' as const },
  num: { fontFamily: T.fontNumber, fontSize: 18, lineHeight: 25, paddingHorizontal: 10, borderRadius: 13, overflow: 'hidden' as const, textAlign: 'center' as const },
  stripAt: { position: 'absolute' as const, alignItems: 'center' as const },
  strip: { fontFamily: T.font, color: T.muted, fontSize: 13, lineHeight: 18, textAlign: 'center' as const, backgroundColor: T.raised, borderColor: T.accent, borderWidth: 1, borderRadius: 17, paddingHorizontal: 14, paddingVertical: 7, overflow: 'hidden' as const },
  stripName: { fontFamily: T.fontMedium, color: T.text },
}));
