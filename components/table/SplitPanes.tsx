/**
 * The split table's two panes and the line between them (splitLayout.ts has the rules). The finger moves the line on
 * the UI thread: the panes and both cameras follow it there, and React hears only where it was left, so a drag draws
 * no card again.
 *
 * The handle's gesture is a plain pan with a distance, like every other on this table: never `manualActivation`
 * (DragLayer.tsx: it left every button in the app dead on iOS).
 */
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { type ComposedGesture, Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { LanePadlock } from './CombatStage';
import { COMBAT_EASE, COMBAT_TIMES } from './combatTimes';
import { Z } from './layers';
import { tableStyles } from './Sheet';
import { type BoardLock, useLocked } from './padlock';
import { lineEnds } from './stageClock';
import { SLIP_PX } from './dragIntent';
import { type Axis, clampLine } from './splitLayout';
import { refit } from './cameraMath';
import type { Camera } from './TableCamera';
import { tw } from './words';

const MOVE_MS = 260;
/** The line opening and closing keeps step with the lane's own edge (stageMotion.tsx). */
const LANE_EASE = Easing.bezier(...COMBAT_EASE);
/** A screen reader's swipe on the handle moves the line this much of the table. */
const A11Y_STEP = 0.1;

export function SplitPanes({ axis, size, share, theirs, mine, cameras, onHold, onAuto, locked: fast, fixed, lock, lane, light }: {
  axis: Axis;
  /** The table's size in points. */
  size: { width: number; height: number };
  /** Their part of it. */
  share: number;
  theirs: ReactNode;
  mine: ReactNode;
  cameras: { theirs: Camera; mine: Camera };
  /** Dragged and let go: their part now. */
  onHold: (share: number) => void;
  /** Double tap: back to where the table would put it. */
  onAuto: () => void;
  /** Cards can't be moved now whatever the padlock says (boardLock.ts). The line itself still drags. */
  locked?: boolean;
  /** Why it can't be opened now ("Held during combat"): what a tap on it says. */
  fixed?: string | null;
  /** The padlock: a tap on the handle closes or opens it, and only the handle is drawn. */
  lock?: BoardLock;
  /**
   * The combat lane (CombatStage), upright tables only: it lies over their half, which only fades under it, so opening it
   * measures nothing again. `line`: where the gold line stands meanwhile, in points (the lane's near edge; it can't be
   * dragged). `veiled`: their board is out of sight.
   */
  lane?: { open: boolean; veiled: boolean; line: number; /** "Whole table": their board is shown in the room above the folded lane, this high. */ above?: number; /** The same, until the lane closes: the small boards' height. */ room?: number; node: ReactNode } | null;
  /** What falls from the line onto your side (TurnSignal): inside your pane, so it goes where the line goes, under the finger too. */
  light?: ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  const across = axis === 'x';
  const span = Math.max(0, across ? size.width : size.height);
  const other = across ? size.height : size.width;
  const open = !!lane?.open && !across;
  const veiled = !!lane?.veiled && !across;
  const at = open ? lane!.line : clampLine(share * span, span);
  const pos = useSharedValue(at);
  const above = open && !veiled ? lane!.above ?? 0 : 0;
  const cap = useSharedValue(above);
  // The room above the folded lane: taken at once as it folds, given back once their board is out of sight again, so the
  // cards on it never change size on the way out. (The lane closing meanwhile: it goes down with the line.)
  const capped = useRef(above);
  useEffect(() => {
    const was = capped.current;
    capped.current = above;
    if (above > 0) { cap.value = above; return; }
    if (!was) return;
    if (!open) cap.value = withTiming(at, { duration: COMBAT_TIMES.close.edge, easing: LANE_EASE });
    const t = setTimeout(() => { cap.value = 0; }, open ? COMBAT_TIMES.settle.fade : COMBAT_TIMES.close.edge);
    return () => { clearTimeout(t); cap.value = above; };
  }, [above, cap]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = useSharedValue(at);
  /** Where the finger came down. */
  const down = useSharedValue(0);
  const held = useSharedValue(false);
  const seen = useSharedValue(veiled ? 0 : 1);
  // Their board goes and comes back with the lane; held up to look at the whole table, faster.
  const wasOpen = useRef(open);
  useEffect(() => {
    const now = wasOpen.current === open ? COMBAT_TIMES.settle : open ? COMBAT_TIMES.open : COMBAT_TIMES.close;
    wasOpen.current = open;
    seen.value = withTiming(veiled ? 0 : 1, { duration: now.fade });
  }, [veiled, open, seen]);

  // A new place from the rules glides there; a new size of the table (a banner, a rotation) is simply taken.
  const last = useMemo(() => ({ span, other, axis, open, until: 0 }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // (The lane opening or closing always glides, also when the table's height changes with it or on the way.)
    const now = Date.now(), turned = last.open !== open, laning = turned || now < last.until;
    const same = last.other === other && last.axis === axis && (last.span === span || laning);
    Object.assign(last, { span, other, axis, open });
    if (held.value) return;
    if (turned) last.until = now + (open ? COMBAT_TIMES.open : COMBAT_TIMES.close).edge;
    pos.value = !same ? at : laning ? withTiming(at, { duration: Math.max(1, last.until - now), easing: LANE_EASE }) : withTiming(at, { duration: open ? COMBAT_TIMES.grow.edge : MOVE_MS });
  }, [at, span, other, axis, last, pos, held, open]);
  useEffect(() => {
    // (A finger came down while the lane opens or closes: the line and their board are where they were going, as the cards are.)
    const end = () => {
      if (Date.now() >= last.until || held.value) return;
      last.until = 0;
      pos.value = at;
      seen.value = veiled ? 0 : 1;
      if (!open) cap.value = 0;
    };
    lineEnds.add(end);
    return () => { lineEnds.delete(end); };
  }, [at, last, pos, held, seen, veiled, open, cap]);

  const { tx: ax, ty: ay, scale: as, vw: aw, vh: ah, intent: ai } = cameras.theirs;
  const { tx: bx, ty: by, scale: bs, vw: bw, vh: bh, intent: bi, gliding: bg, k: bk, follow: bf } = cameras.mine;
  useAnimatedReaction(
    () => pos.value,
    (now, before) => {
      if (before === null || now === before || span <= 0) return;
      refit({ tx: bx, ty: by, scale: bs, vw: bw, vh: bh, intent: bi, glide: bg, k: bk, follow: bf }, across ? span - now : other, across ? other : span - now);
    },
    [span, other, across],
  );
  useAnimatedReaction(
    () => (cap.value > 0 && !across ? Math.min(cap.value, pos.value) : pos.value),
    (now, before) => {
      if (before === null || now === before || span <= 0) return;
      refit({ tx: ax, ty: ay, scale: as, vw: aw, vh: ah, intent: ai }, across ? now : other, across ? other : now);
    },
    [span, other, across],
  );

  // A tap on the padlock while the combat holds it: the word beside it, for a moment.
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), COMBAT_TIMES.refusal);
    return () => clearTimeout(t);
  }, [said]);
  const now = useRef({ fixed, lock });
  now.current = { fixed, lock };
  const turn = useCallback(() => { if (now.current.fixed) setSaid(now.current.fixed); else now.current.lock?.turn(); }, []);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(!open)
      // (Past a slipped tap, which is still a tap. The gesture counts its translation from there on, so the line is
      // measured from where the finger came down: it catches up at once, instead of staying that far behind.)
      .minDistance(SLIP_PX)
      .maxPointers(1)
      .onBegin((e) => { down.value = across ? e.absoluteX : e.absoluteY; })
      .onStart(() => { from.value = pos.value; held.value = true; })
      .onUpdate((e) => { pos.value = clampLine(from.value + (across ? down.value - e.absoluteX : e.absoluteY - down.value), span); })
      .onEnd((_e, success) => { if (success && span > 0) runOnJS(onHold)(pos.value / span); })
      // Taken away half-way (a call, a second finger): it goes back.
      .onFinalize((_e, success) => { held.value = false; if (!success) pos.value = withTiming(at, { duration: MOVE_MS }); });
    const twice = Gesture.Tap().enabled(!open).numberOfTaps(2).maxDistance(SLIP_PX).onEnd((_e, success) => { if (success) runOnJS(onAuto)(); });
    // (Answered at once, not after waiting for a second tap: two taps lock and open it again, and send the line back.)
    const once = Gesture.Tap().maxDistance(SLIP_PX).onEnd((_e, success) => { if (success) runOnJS(turn)(); });
    return Gesture.Race(pan, Gesture.Simultaneous(twice, once));
  }, [across, span, at, pos, from, down, held, onHold, onAuto, open, turn]);

  // Both directions named each time: what an animated style leaves out stays as it last was, so a table that went side
  // by side and back kept the other direction's width.
  const theirStyle = useAnimatedStyle(() => (across ? { width: pos.value, height: 'auto' as const, opacity: 1 } : { width: 'auto' as const, height: cap.value > 0 ? Math.min(cap.value, pos.value) : pos.value, opacity: seen.value }));
  const mineStyle = useAnimatedStyle(() => (across ? { right: pos.value, top: 0 } : { right: 0, top: pos.value }), [across]);
  const lineStyle = useAnimatedStyle(() => (across ? { right: pos.value - 1, top: 0 } : { right: 0, top: pos.value - 1 }), [across]);
  const step = useCallback((d: number) => { if (span > 0 && !open) onHold(clampLine((share + d) * span, span) / span); }, [share, span, open, onHold]);
  return (
    <View style={StyleSheet.absoluteFill} testID="split-table">
      <Animated.View style={[styles.pane, across ? styles.theirsX : styles.theirsY, theirStyle]} pointerEvents={veiled ? 'none' : 'auto'} accessibilityElementsHidden={veiled} importantForAccessibility={veiled ? 'no-hide-descendants' : 'auto'} testID="pane-theirs">{theirs}</Animated.View>
      <Animated.View style={[styles.pane, styles.mine, mineStyle]} testID="pane-mine">{mine}{light}</Animated.View>
      {lane && !across ? lane.node : null}
      <Animated.View style={[styles.line, across ? styles.lineX : styles.lineY, lineStyle]} pointerEvents="box-none" testID="split-line">
        <Handle gesture={gesture} across={across} open={open} held={!!fast} fixed={fixed ?? null} lock={lock} share={share} onAuto={onAuto} onTurn={turn} step={step} />
        {said ? <View style={[styles.said, across && styles.saidX]} pointerEvents="none"><Text style={styles.saidText} numberOfLines={1} accessibilityLiveRegion="polite" testID="split-said">{said}</Text></View> : null}
      </Animated.View>
    </View>
  );
}

/**
 * The handle on the gold line: its padlock closed or open. The only thing drawn when it turns; and not drawn when anything
 * else on the table is (a card selected, a land played), so every prop here stays the same object until it means another thing.
 */
const Handle = memo(function Handle({ gesture, across, open, held, fixed, lock, share, onAuto, onTurn: turn, step }: { gesture: ComposedGesture; across: boolean; open: boolean; held: boolean; fixed: string | null; lock?: BoardLock; share: number; onAuto: () => void; onTurn: () => void; step: (d: number) => void }) {
  const styles = useThemedStyles(createStyles);
  const shut = useLocked(lock), locked = held || !!shut;
  return (
    <GestureDetector gesture={gesture}>
      <View
        // (With the lane open there is nothing to grab: a small padlock says the line and the cards stay, and takes no more room than that from the cards beside it.)
        style={[styles.grab, across && styles.grabX, open && styles.grabOpen]}
        testID="split-handle"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={locked ? `${tw('split.handle')}. ${fixed ?? tw('split.locked')}` : tw('split.handle')}
        accessibilityHint={tw(lock ? 'split.handleHint' : 'split.handleHintLine')}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }, ...(lock ? [{ name: 'lock', label: tw(locked ? 'split.open' : 'split.lock') }] : []), { name: 'auto', label: tw('split.auto') }]}
        // (Its double tap is a finger's tap: the lock. Without a lock there is only the line to send back.)
        onAccessibilityAction={({ nativeEvent: { actionName: a } }) => (a === 'lock' || (a === 'activate' && lock) ? turn() : a === 'auto' || a === 'activate' ? onAuto() : step(a === 'increment' ? A11Y_STEP : -A11Y_STEP))}
      >
        {open ? <LanePadlock /> : <View style={[styles.handle, across && styles.handleX, !!lock && !locked && styles.handleOpen]}>
          {locked ? <Feather name="lock" size={11} color={styles.rib.backgroundColor} testID="split-locked" /> : lock ? <Feather name="unlock" size={11} color={styles.handle.backgroundColor} testID="split-open" /> : (
            <>
              <View style={[styles.rib, across && styles.ribX]} />
              <View style={[styles.rib, across && styles.ribX]} />
            </>
          )}
        </View>}
      </View>
    </GestureDetector>
  );
});

const createStyles = tableStyles((T) => ({
  pane: { position: 'absolute' as const, overflow: 'hidden' as const },
  theirsY: { left: 0, right: 0, top: 0 },
  theirsX: { right: 0, top: 0, bottom: 0 },
  mine: { left: 0, right: 0, top: 0, bottom: 0 },
  line: { position: 'absolute' as const, backgroundColor: T.accent, alignItems: 'center' as const, justifyContent: 'center' as const, zIndex: Z.splitLine },
  lineY: { left: 0, right: 0, height: 2 },
  lineX: { top: 0, bottom: 0, width: 2 },
  // The finger's room is larger than the handle, and stays in the middle: the cards beside it keep their taps. (48: a tap
  // may slip 24 points any way.)
  grab: { width: 84, height: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
  grabX: { width: 48, height: 84 },
  handle: { width: 44, height: 18, borderRadius: 9, backgroundColor: T.accent, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 3 },
  handleX: { width: 18, height: 44, flexDirection: 'row' as const },
  // The board is open: the same handle, hollow (the approved board's figure of the lock).
  handleOpen: { backgroundColor: T.bg, borderWidth: 1, borderColor: T.accent },
  grabOpen: { width: 44, height: 24 },
  said: { position: 'absolute' as const, top: 12, alignSelf: 'center' as const, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7, borderWidth: 1, borderColor: T.accent, backgroundColor: T.bg },
  saidX: { top: undefined, right: 14 },
  saidText: { fontFamily: T.fontMedium, color: T.text, fontSize: 11.5, lineHeight: 15 },
  rib: { width: 16, height: 2, borderRadius: 1, backgroundColor: T.onAccent },
  ribX: { width: 2, height: 16 },
}));
