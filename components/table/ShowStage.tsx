/**
 * The live show's story, drawn (showPlaces.ts says where): the table dims, the spell comes from its caster to its one place,
 * the cards it is about are lit where they stand, the words lie on a plate. It stays while the game waits for you, tells the
 * result from the same picture, and goes back the way it came. All of it is this layer's own: the table is not drawn for it
 * (docs/PERFORMANCE.md), and at most four things move, each by transform and opacity on the native driver: the spell, the lit
 * cards (one clock), the plate, the lines (one clock).
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { shownDef } from '@/game/faceDown';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard, CARD_RATIO } from './BoardCard';
import { aimWords, Glow, Mark, momentWords, type Places, type Shown, type Stood } from './BoardShow';
import { COMBAT_EASE } from './combatTimes';
import { arrive, strike } from './laneHold';
import type { PtView } from './pt';
import { tableStyles, useTableColors } from './Sheet';
import { measured, playerBox } from './showSpots';
import { cameWords, type Lit, type Stage, stageOf, willOf } from './showPlaces';
import { DIM, SHOW } from './showTimes';
import { BlowLines } from './stageBlow';

const EASE = Easing.bezier(...COMBAT_EASE);
/** The board follows its cards as they come and go (TableCamera FLY_MS): the first picture waits for it. */
const SETTLE_MS = 300;
/** Two lines of words end evenly: no word alone on the second. */
const WHOLE = { textBreakStrategy: 'balanced', lineBreakStrategyIOS: 'push-out' } as const;

export interface Told {
  key: string;
  /** What it was opened with: the stop, or a result nobody was stopped for. */
  open: Shown;
  result: Shown | null;
  /** On its way back to where it came from. */
  leaving: boolean;
  /** Under a finger: it waits, and comes back where it is. */
  hidden: boolean;
  /** Goes up when the finger has left: the board may have moved. */
  again: number;
}

export function ShowStage({ told, places, gone, tableRef, bottom, ptFor, onDone, onFaded, onAway }: {
  told: Told;
  places: Places;
  gone: Map<string, Stood>;
  tableRef: RefObject<View | null>;
  /** What the event line covers of the table: not dimmed. */
  bottom: number;
  ptFor?: (iid: string) => PtView | null;
  /** The result was told, or could not be. */
  onDone: () => void;
  /** On its way back, and out of sight. */
  onFaded: () => void;
  /** It is back where it came from. */
  onAway: () => void;
}) {
  const styles = useThemedStyles(createStyles), T = useTableColors(), calm = useReduceMotion();
  const root = useRef<View>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [landed, setLanded] = useState(false), [beat, setBeat] = useState(-1);
  const value = (n = 0) => new Animated.Value(n);
  const [v] = useState(() => ({ go: value(), fade: value(), dim: value(), words: value(), land: value(), fly: value(), here: value(1), lift: value() }));
  const { open, result, leaving, hidden, again } = told;
  const now = useRef({ places, gone, bottom, onDone, onFaded, onAway, ptFor });
  now.current = { places, gone, bottom, onDone, onFaded, onAway, ptFor };
  const spoken = useMemo(() => (open.aim ? aimWords(open.aim, open.after) : null), [open]);
  const ended = useMemo(() => { if (!result) return null; const w = momentWords(result.moment, result), came = cameWords(result); return came ? { ...w, rest: came } : w; }, [result]);
  const will = useMemo(() => willOf(open), [open]);
  /** The numbers on its box before it happened; the new ones only once it lands. */
  const pts = useRef(new Map<string, PtView | null>());
  const run = (to: Animated.Value, toValue: number, duration: number, easing = Easing.linear, delay = 0) => Animated.timing(to, { toValue, duration: calm ? SHOW.still : duration, easing, delay: calm ? 0 : delay, useNativeDriver: true }).start();

  const look = async (s: Shown, before: Stage | null) => {
    const { moment: m } = s, seats = [...new Set([0, ...s.after.players.map((p) => p.seat)])];
    const [r, t, ...boxes] = await Promise.all([measured(root.current), measured(tableRef.current), ...seats.map(playerBox)]);
    return r && t ? stageOf({ ...s, moment: m }, now.current.places, now.current.gone, { root: r, table: t, boxes: new Map(seats.map((x, i) => [x, boxes[i]])), bottom: now.current.bottom }, before) : null;
  };

  // Words of two lines: spell and plate go up together, so the plate stays off the gold line. (Not down again: one place.)
  const lifted = useRef(0), tall = useRef(0);
  const lift = (height: number, at = stage) => {
    tall.current = height;
    const by = at && at.plate.foot !== null ? at.plate.y + height - at.plate.foot : 0;
    if (by <= lifted.current) return;
    lifted.current = by;
    if (up && !calm) run(v.lift, -by, SHOW.words); else v.lift.setValue(-by);
  };

  /** One clock for the whole of it: when it began. (Each step waits for a drawing or a measurement: added up they made it 0.2 s longer than it says.) */
  const [began] = useState(() => Date.now());

  // In: from its caster, with the dim. (A table still being laid out can't be measured yet: tried again.)
  const [up, setUp] = useState(false);
  useEffect(() => {
    let live = true, timer: ReturnType<typeof setTimeout>;
    const start = (tries: number) => { timer = setTimeout(() => {
      void look(open, null).then((s) => {
        if (!live) return;
        if (!s) { if (tries > 0) start(tries - 1); else if (told.result) now.current.onDone(); else now.current.onAway(); return; }
        for (const k of s.lit) pts.current.set(k.iid, now.current.ptFor?.(k.iid) ?? null);
        setStage(s);
        if (calm) v.go.setValue(1); else run(v.go, 1, SHOW.go, EASE);
        run(v.fade, 1, SHOW.fade); run(v.dim, 1, SHOW.dim); run(v.words, 1, SHOW.words);
        // (A result nobody was stopped for: it arrives first, then it happens.)
        timer = setTimeout(() => { if (live) setUp(true); }, calm ? SHOW.still : SHOW.go);
      });
    }, SETTLE_MS); };
    start(8);
    return () => { live = false; clearTimeout(timer); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A finger hides all of it at once; after it, the same picture where the board is now, with no second travel.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (hidden) { v.here.stopAnimation(); v.here.setValue(0); return; }
    let live = true;
    void look(open, null).then((s) => { if (!live) return; if (s) { setStage(s); lifted.current = 0; v.lift.setValue(0); lift(tall.current, s); } run(v.here, 1, SHOW.back); });
    return () => { live = false; };
  }, [hidden, again]); // eslint-disable-line react-hooks/exhaustive-deps

  // The result, from the same picture: the words change, the line goes, what happened to the card shows, and it is held.
  const has = !!result, ready = up && !!stage;
  useEffect(() => {
    if (!result || !ready) return;
    let live = true;
    const land = calm ? 0 : SHOW.land, ends = (told.open === result ? began + SETTLE_MS + (calm ? SHOW.still : SHOW.go) : Date.now()) + land + SHOW.hold - SHOW.frames;
    const timers: ReturnType<typeof setTimeout>[] = [], wait = (ms: number, f: () => void) => { timers.push(setTimeout(() => { if (live) f(); }, ms)); };
    void look(result, stage).then((s) => {
      if (!live) return;
      if (s) { setStage(s.source ? s : { ...s, lines: s.lines.map((l) => ({ ...l, y1: l.y1 - lifted.current })) }); if (s.lines.length && !calm) setBeat((n) => n + 1); }
      // (Nothing true to say of it: the sentence goes as it hits.)
      if (!words) run(v.words, 0, SHOW.words);
      wait(land, () => {
        setLanded(true);
        strike([...result.moment.dies, ...result.moment.leaves]);
        run(v.land, 1, SHOW.words);
        run(v.fly, 1, SHOW.go, EASE);
        // (The hand takes it as it arrives.)
        if (s) wait(calm ? 0 : SHOW.take, () => arrive(s.lit.filter((k) => k.fate === 'hand').map((k) => k.iid)));
        wait(Math.min(SHOW.hold, Math.max(SHOW.leastHold, ends - Date.now())), () => now.current.onDone());
      });
    });
    return () => { live = false; timers.forEach(clearTimeout); };
  }, [has, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back the way it came; then the rows may close up.
  useEffect(() => {
    if (!leaving) return;
    if (!calm) run(v.go, 0, SHOW.go, EASE);
    run(v.fade, 0, SHOW.fade); run(v.dim, 0, SHOW.dim); run(v.words, 0, SHOW.words);
    // (The line under the table goes down in what is left of it, not after it: the whole ends together.)
    const f = setTimeout(() => now.current.onFaded(), calm ? 0 : SHOW.fade), t = setTimeout(() => now.current.onAway(), calm ? SHOW.still : SHOW.away);
    return () => { clearTimeout(f); clearTimeout(t); };
  }, [leaving]); // eslint-disable-line react-hooks/exhaustive-deps

  const harm = will?.tone === 'bad', dies = !!spoken?.dies || will?.word === 'destroy' || will?.word === 'sacrifice';
  /** It would be left with no toughness. */
  const shrunk = (iid: string) => { const p = pts.current.get(iid); return !!will?.shrinks?.toughness && !!p && p.toughness - p.damage <= will.shrinks.toughness; };
  const markOf = (iid: string) => (dies || shrunk(iid) ? 'dies' as const : harm ? null : will?.tone === 'good' ? 'good' as const : 'aim' as const);
  const card = (k: Lit, source: boolean) => {
    const s = k.from === 'before' && result ? result.before : (result ?? open).after, c = s.cards[k.iid] ?? open.after.cards[k.iid];
    const lost = landed && k.fate !== 'here', dead = landed && k.fate === 'dead';
    const width = k.box.width, height = width * CARD_RATIO, left = k.box.x, top = k.box.y + (k.box.height - height) / 2;
    const px = Math.max(10, width * 0.55), py = Math.max(8, height * 0.34);
    const bad = !source && (harm || k.fate === 'dead');
    const pt = source ? now.current.ptFor?.(k.iid) ?? null : landed && k.fate === 'here' ? now.current.ptFor?.(k.iid) ?? null : pts.current.get(k.iid) ?? null;
    const scale = calm ? k.grow : v.go.interpolate({ inputRange: [0, 1], outputRange: [1, k.grow] });
    const fly = k.to && !calm ? [{ translateX: v.fly.interpolate({ inputRange: [0, 1], outputRange: [0, k.to.x - left - width / 2] }) }, { translateY: v.fly.interpolate({ inputRange: [0, 1], outputRange: [0, k.to.y - top - height / 2] }) }] : [];
    // (What went to a hand is gone when it arrives; what died stays, pale, with its skull.)
    const pale = k.fate === 'dead' || k.fate === 'gone' ? v.land.interpolate({ inputRange: [0, 1], outputRange: [1, 0.42] }) : k.fate === 'hand' ? v.fly.interpolate({ inputRange: [0, 0.95, 1], outputRange: [1, 1, 0] }) : 1;
    const shown = lost && dead ? 'dies' as const : source || (landed && k.fate === 'here') ? null : markOf(k.iid);
    return (
      <Animated.View key={k.iid} testID={`show-${source ? 'did' : dead ? 'dead' : lost ? 'left' : 'hit'}-${k.iid}`} style={[styles.at, { left, top, width, height, opacity: v.fade, transform: [...fly, { scale }] }]}>
        <Animated.View style={[styles.at, { left: -px, right: -px, top: -py, bottom: -py, opacity: source ? 1 : pale }]}><Glow color={source ? T.muted : bad ? T.danger : T.priority} /></Animated.View>
        <Animated.View style={{ opacity: pale }}>
          <View style={c?.tapped && !k.lane ? styles.turned : undefined}>
            <BoardCard def={shownDef(s, c)} card={c && { ...c, tapped: false }} width={width} pt={pt} />
            {bad ? <View style={[styles.edge, { borderRadius: width * 0.05 + 1 }]} testID={`show-edge-${k.iid}`} /> : null}
          </View>
        </Animated.View>
        {shown ? <Mark kind={shown} size={width < 34 ? 11 : 15} color={shown === 'dies' ? T.danger : shown === 'good' ? T.online : T.text} edge={T.bg} /> : null}
      </Animated.View>
    );
  };
  const spell = stage?.spell ? (open.after.cards[stage.spell] ? open.after : open.before) : null;
  // (What came of it can't be said: the stop's sentence has gone by then, it would no longer be true.)
  const words = ended?.rest || (ended && result?.moment.life.length) ? ended : null;
  return (
    <View ref={root} collapsable={false} style={styles.root} pointerEvents="none" testID="board-show">
      {stage ? (
        <Animated.View style={[styles.root, { opacity: v.here }]} testID="show-stage">
          <Animated.View testID="show-dim" style={[styles.at, styles.dim, { left: stage.dim.x, top: stage.dim.y, width: stage.dim.width, height: Math.max(0, stage.dim.height - bottom), opacity: v.dim.interpolate({ inputRange: [0, 1], outputRange: [0, DIM] }) }]} />
          {stage.source ? card(stage.source, true) : null}
          {stage.lit.map((k) => card(k, false))}
          <BlowLines paths={stage.lines} beat={beat} color={T.accent} light={T.text} />
          {stage.nums.map((n) => (
            <Animated.View key={n.key} style={[styles.at, styles.numAt, { left: n.x - 40, top: n.y - 12, opacity: v.land }]} testID={`show-${n.key}`}>
              <Text style={[styles.num, { color: n.n < 0 ? T.danger : T.online }]} maxFontSizeMultiplier={1.2}>{n.n < 0 ? `−${-n.n}` : `+${n.n}`}</Text>
            </Animated.View>
          ))}
          <Animated.View style={[styles.root, { transform: [{ translateY: v.lift }] }]} testID="show-lift">
          {spell && stage.spell ? (
            <Animated.View testID={`show-spell-${stage.spell}`} style={[styles.at, styles.spell, { left: stage.spot.x, top: stage.spot.y, width: stage.spot.width, height: stage.spot.height, opacity: v.fade, transform: calm ? [] : [
              { translateX: v.go.interpolate({ inputRange: [0, 1], outputRange: [stage.home.x - stage.spot.x - stage.spot.width / 2, 0] }) },
              { translateY: v.go.interpolate({ inputRange: [0, 1], outputRange: [stage.home.y - stage.spot.y - stage.spot.height / 2, 0] }) },
              { scale: v.go.interpolate({ inputRange: [0, 1], outputRange: [SHOW.from / stage.spot.width, 1] }) },
            ] }]}>
              <BoardCard def={shownDef(spell, spell.cards[stage.spell])} card={{ ...spell.cards[stage.spell], tapped: false }} width={stage.spot.width} pt={null} />
              <View style={styles.gold} />
            </Animated.View>
          ) : null}
          {words || (spoken && !(result && landed)) ? (
            <Animated.View onLayout={(e) => lift(e.nativeEvent.layout.height)} style={[styles.at, styles.plateAt, { top: stage.plate.y, left: stage.plate.left, width: stage.plate.width, opacity: v.words }]}>
              <View style={styles.plate}>
                {words ? <Text style={styles.say} {...WHOLE} numberOfLines={2} maxFontSizeMultiplier={1.3} accessibilityLiveRegion="polite" testID="show-words"><Text style={styles.name}>{words.name}</Text>{words.name && words.rest ? ' ' : ''}{words.rest}</Text>
                  : <Text style={styles.say} {...WHOLE} numberOfLines={2} maxFontSizeMultiplier={1.3} accessibilityLiveRegion="polite" testID="show-aim">{spoken!.text.split('*').map((part, i) => (i % 2 ? <Text key={i} style={styles.name}>{part}</Text> : part))}</Text>}
              </View>
            </Animated.View>
          ) : null}
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  root: { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0 },
  at: { position: 'absolute' as const },
  dim: { backgroundColor: T.bg },
  spell: { borderRadius: SHOW.corner, backgroundColor: T.bg, shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 11, shadowOffset: { width: 0, height: 10 }, elevation: 12 },
  gold: { ...StyleSheet.absoluteFillObject, margin: -1, borderRadius: SHOW.corner + 1, borderWidth: 1, borderColor: T.turn, opacity: 0.55 },
  // The subtle red edge of what is harmed.
  edge: { ...StyleSheet.absoluteFillObject, margin: -1, borderWidth: 1, borderColor: T.danger, opacity: 0.55 },
  turned: { transform: [{ rotate: '90deg' as const }] },
  numAt: { width: 80, alignItems: 'center' as const },
  num: { fontFamily: T.fontNumber, fontSize: 15, lineHeight: 20, textAlign: 'center' as const, textShadowColor: T.bg, textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
  plateAt: { alignItems: 'center' as const },
  plate: { backgroundColor: T.raised, borderWidth: 1, borderColor: T.line, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 13, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 8, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  say: { fontFamily: T.fontNumber, color: T.muted, fontSize: 13, lineHeight: 17, textAlign: 'center' as const },
  name: { fontFamily: T.fontTitle, color: T.text },
}));
