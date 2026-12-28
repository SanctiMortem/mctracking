/**
 * Virtual table — dragging cards between zones.
 *
 * The finger moves a "ghost" copy of the card drawn above the whole board;
 * the card itself stays where it is (dimmed) until the drop. Positions are
 * updated on the UI thread by Reanimated, so a drag never re-renders the
 * board. Zones register their on-screen rectangle; the drop goes to the zone
 * under the finger.
 */
import {
  createContext,
  memo,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
} from 'react-native-reanimated';

import type { CardDef, CardInstance } from '@/game';

import { BoardHeld } from './padlock';
import { BoardCard, CARD_RATIO } from './BoardCard';
import { DraggedCard } from './dragged';
import { FINGERS_FRESH_MS, useCameraFingers, useCameraGestures, useCameraMoves } from './TableCamera';
import { clampScroll, HAND_DOWN_PX, HAND_SLOP_PX, handStart, HOLD_MOVE_PX, MOVE_PX, SLIP_PX } from './dragIntent';
import { CARRY_LIFT, CARRY_SCALE } from './combatTimes';
import { useMark } from './outside';
import { noteCardTouch } from './touchWatch';
import { Z } from './layers';
import { useTableColors } from './Sheet';

export type DropZone = 'battlefield' | 'hand' | 'library' | 'graveyard' | 'exile' | 'command';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Drop {
  iid: string;
  zone: DropZone | null;
  /** Finger position in window coordinates. */
  x: number;
  y: number;
  /** The zone's rectangle in window coordinates. */
  rect: Rect | null;
  /**
   * Not a card being moved: a line drawn from it (attack with it, block with it; the board is held then, boardLock.ts).
   * Where it ends is for the table to read; the card stays where it is.
   */
  aim?: boolean;
  /** An aim that carried the card itself (an attacker sent on the combat lane): where its picture was when it was let go, in window coordinates. */
  carried?: Rect;
}

/**
 * In a combat a drag from one of your creatures is an aim. Choosing blocks it draws a line, the card stays; choosing
 * attackers the card itself goes under the finger, a little larger, from where it lies (`boxOf`, window coordinates).
 */
export interface Carry { /** Not now (another step of the combat, or a creature that can't): it is answered, and nothing moves. */ not?: (iid: string) => boolean; /** A line is drawn, from the middle of the card, which is edged meanwhile. */ line?: boolean; boxOf: (iid: string, table: Rect) => Rect | null; draw: (iid: string, width: number) => ReactNode; /** Nothing is left where it was taken (not one of a pile). */ whole: (iid: string) => boolean }

interface DragContextValue {
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  draggingId: SharedValue<string>;
  /** What is under way is a line drawn from a card (an aim), not a card on the move: nothing that waits for a dropped card should open. */
  aimingLine: SharedValue<boolean>;
  /** The aim under way carries the card. */
  carrying: SharedValue<boolean>;
  /** The card's own place is empty meanwhile (it is the one under the finger). */
  lifted: SharedValue<string>;
  /** Where the battlefield starts in the window: a finger's place on it is the drag's minus this. */
  tableX: SharedValue<number>;
  tableY: SharedValue<number>;
  begin: (iid: string, width: number, aim?: { x: number; y: number }) => void;
  end: (iid: string, x: number, y: number) => void;
  cancel: () => void;
  registerZone: (zone: DropZone, view: View | null) => void;
  measureZone: (zone: DropZone) => void;
  rectOf: (zone: DropZone) => Rect | null;
}

const DragContext = createContext<DragContextValue | null>(null);

export function useDrag(): DragContextValue {
  const ctx = useContext(DragContext);
  if (!ctx) throw new Error('useDrag outside DragProvider');
  return ctx;
}

/** Order matters: piles sit on top of the battlefield, so they win. */
const ZONE_PRIORITY: DropZone[] = ['library', 'graveyard', 'exile', 'command', 'hand', 'battlefield'];

function inside(r: Rect, x: number, y: number) {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

interface ProviderProps {
  children: ReactNode;
  lookup: (iid: string) => { def: CardDef | undefined; card: CardInstance | undefined };
  onDrop: (drop: Drop) => void;
  /** Aims carry the card (see Carry); without it they draw a line. */
  carry?: Carry | null;
  /** A finger just started to drag something. */
  onBegin?: () => void;
}

export function DragProvider({ children, lookup, onDrop, carry, onBegin }: ProviderProps) {
  const thread = useTableColors().accent;
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const draggingId = useSharedValue('');
  const aimingLine = useSharedValue(false);
  const carrying = useSharedValue(false);
  const lifted = useSharedValue('');
  const tableX = useSharedValue(0);
  const tableY = useSharedValue(0);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const rootRef = useRef<View>(null);
  const zones = useRef(new Map<DropZone, View>());
  const rects = useRef(new Map<DropZone, Rect>());
  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  const stopped = useRef(false);
  const carryRef = useRef(carry);
  carryRef.current = carry;
  const onBeginRef = useRef(onBegin);
  onBeginRef.current = onBegin;

  const [ghost, setGhost] = useState<{ iid: string; width: number; aim?: { x: number; y: number }; /** The card carried: how far the finger is from its corner. */ carry?: { dx: number; dy: number }; /** The card a line comes from. */ of?: Rect } | null>(null);
  const ghostRef = useRef(ghost);
  ghostRef.current = ghost;
  // (What is being dragged, for the drop: a card, or a line drawn from one.)
  const aiming = useRef(false);

  const measureZone = useCallback((zone: DropZone) => {
    const view = zones.current.get(zone);
    view?.measureInWindow((x, y, width, height) => {
      if (width <= 0 || height <= 0) return;
      rects.current.set(zone, { x, y, width, height });
      if (zone === 'battlefield') { tableX.value = x; tableY.value = y; }
    });
  }, [tableX, tableY]);

  const measureAll = useCallback(() => {
    for (const zone of zones.current.keys()) measureZone(zone);
    rootRef.current?.measureInWindow((x, y) => {
      originX.value = x;
      originY.value = y;
    });
  }, [measureZone, originX, originY]);

  const registerZone = useCallback(
    (zone: DropZone, view: View | null) => {
      if (view) zones.current.set(zone, view);
      else {
        zones.current.delete(zone);
        rects.current.delete(zone);
      }
    },
    [],
  );

  const begin = useCallback(
    (iid: string, width: number, aim?: { x: number; y: number }) => {
      measureAll();
      aiming.current = !!aim;
      onBeginRef.current?.();
      if (aim && carryRef.current?.not?.(iid)) {
        draggingId.value = '';
        carrying.value = false;
        stopped.current = true;
        return;
      }
      stopped.current = false;
      const c = aim ? carryRef.current : null, table = rects.current.get('battlefield'), box = table ? c?.boxOf(iid, table) : null;
      carrying.value = !!box && !c!.line;
      if (box && c!.line) setGhost({ iid, width, aim: { x: box.x + box.width / 2, y: box.y + box.height / 2 }, of: box });
      else if (box && aim) {
        if (c!.whole(iid)) lifted.value = iid;
        setGhost({ iid, width: box.width * CARRY_SCALE, aim, carry: { dx: aim.x - box.x + (box.width * (CARRY_SCALE - 1)) / 2, dy: aim.y - box.y + CARRY_LIFT } });
      } else setGhost({ iid, width, ...(aim ? { aim } : {}) });
    },
    [measureAll, carrying, lifted, draggingId],
  );

  const cancel = useCallback(() => {
    draggingId.value = '';
    lifted.value = '';
    setGhost(null);
  }, [draggingId, lifted]);

  const end = useCallback(
    (iid: string, x: number, y: number) => {
      draggingId.value = '';
      lifted.value = '';
      if (stopped.current) { stopped.current = false; return; }
      const g = ghostRef.current;
      setGhost(null);
      let zone: DropZone | null = null;
      for (const z of ZONE_PRIORITY) {
        const r = rects.current.get(z);
        if (r && inside(r, x, y)) {
          zone = z;
          break;
        }
      }
      onDropRef.current({ iid, zone, x, y, rect: zone ? rects.current.get(zone) ?? null : null, ...(aiming.current ? { aim: true } : {}), ...(g?.carry ? { carried: { x: x - g.carry.dx, y: y - g.carry.dy, width: g.width, height: g.width * CARD_RATIO } } : {}) });
    },
    [draggingId, lifted],
  );

  const rectOf = useCallback((zone: DropZone) => rects.current.get(zone) ?? null, []);

  const value = useMemo<DragContextValue>(
    () => ({ dragX, dragY, draggingId, aimingLine, carrying, lifted, tableX, tableY, begin, end, cancel, registerZone, measureZone, rectOf }),
    [dragX, dragY, draggingId, aimingLine, carrying, lifted, tableX, tableY, begin, end, cancel, registerZone, measureZone, rectOf],
  );

  const carried = ghost?.carry;
  const ghostWidth = ghost ? (carried ? ghost.width : Math.max(ghost.width, 64)) : 0;
  const offX = carried ? carried.dx : ghostWidth / 2;
  const offY = carried ? carried.dy : (ghostWidth * CARD_RATIO) / 2;
  const ghostOpacity = carried ? 1 : 0.92;
  const ghostStyle = useAnimatedStyle(() => ({
    opacity: draggingId.value ? ghostOpacity : 0,
    transform: [{ translateX: dragX.value - originX.value - offX }, { translateY: dragY.value - originY.value - offY }],
  }), [offX, offY, ghostOpacity]);

  const ghostData = ghost ? lookupRef.current(ghost.iid) : null;
  // The line of an aim: one thin view from where the finger came down to where it is, turned and stretched (transform
  // only, on the UI thread), and a small point under the finger.
  const fromX = ghost?.aim?.x ?? 0;
  const fromY = ghost?.aim?.y ?? 0;
  const threadStyle = useAnimatedStyle(() => {
    const dx = dragX.value - fromX;
    const dy = dragY.value - fromY;
    return {
      opacity: draggingId.value ? 1 : 0,
      transform: [{ translateX: fromX - originX.value + dx / 2 - 0.5 }, { translateY: fromY - originY.value + dy / 2 - 1 }, { rotate: `${Math.atan2(dy, dx)}rad` }, { scaleX: Math.max(1, Math.sqrt(dx * dx + dy * dy)) }],
    };
  }, [fromX, fromY]);
  const of = ghost?.of;
  const ofX = of?.x ?? 0, ofY = of?.y ?? 0;
  const ofStyle = useAnimatedStyle(() => ({ transform: [{ translateX: ofX - originX.value - 2 }, { translateY: ofY - originY.value - 2 }] }), [ofX, ofY]);
  const tipStyle = useAnimatedStyle(() => ({ opacity: draggingId.value ? 1 : 0, transform: [{ translateX: dragX.value - originX.value - 4 }, { translateY: dragY.value - originY.value - 4 }] }));

  return (
    <DragContext.Provider value={value}>
      <View ref={rootRef} style={styles.root} onLayout={measureAll}>
        {/* (A line drawn from a card is no card on the move: the piles to drop one on stay away.) */}
        <DraggedCard.Provider value={ghost && !ghost.aim ? ghost.iid : null}>{children}</DraggedCard.Provider>
        {ghost?.aim && !carried ? (
          <>
            {of ? <Animated.View pointerEvents="none" testID="aim-from" style={[styles.from, { width: of.width + 4, height: of.height + 4, borderColor: thread }, ofStyle]} /> : null}
            <Animated.View pointerEvents="none" testID="aim-thread" style={[styles.thread, { backgroundColor: thread }, threadStyle]} />
            <Animated.View pointerEvents="none" style={[styles.tip, { backgroundColor: thread }, tipStyle]} />
          </>
        ) : (
          <Animated.View pointerEvents="none" style={[styles.ghost, carried && styles.carried, ghostStyle]} testID={carried ? 'carried-card' : undefined}>
            {ghost && carried ? carryRef.current?.draw(ghost.iid, ghostWidth) : ghost && ghostData ? (
              <BoardCard def={ghostData.def} card={ghostData.card} width={ghostWidth} peek />
            ) : null}
          </Animated.View>
        )}
      </View>
    </DragContext.Provider>
  );
}

interface DraggableProps {
  iid: string;
  width: number;
  children: ReactNode;
  onTap?: (iid: string) => void;
  onLongPress?: (iid: string) => void;
  draggable?: boolean;
  /** A card of your battlefield: while the board is locked (boardLock.ts) a drag of it moves the view instead. */
  lockable?: boolean;
  /** The card can't be moved now, but a line may be drawn from it (to attack with it, to block with it): a drag aims. */
  aim?: boolean;
  /**
   * The open hand: this card's gesture also scrolls the hand (handStart decides scroll or drag, once).
   * There is no scroll view to compete with the drag.
   */
  handScroll?: HandScroll;
}

/** The open hand's scroll position (HandFan), moved by its cards' gestures and by its own track. */
export interface HandScroll {
  offset: SharedValue<number>;
  max: SharedValue<number>;
  /** The track's own pan (swipes that start beside the cards): a card's gesture goes first. */
  track: GestureType | null;
}

const MODE_NONE = 0;
const MODE_DRAG = 1;
const MODE_SCROLL = 2;

/** Tap, long-press and drag for one card. */
export const DraggableCard = memo(function DraggableCard({
  iid,
  width,
  children,
  onTap,
  onLongPress,
  draggable = true,
  lockable = false,
  aim = false,
  handScroll,
}: DraggableProps) {
  const { dragX, dragY, draggingId, aimingLine, lifted, begin, end, cancel } = useDrag();
  const boardHeld = useContext(BoardHeld);
  const held = lockable && draggable ? boardHeld : null;
  // Any card on the boards: its hold waits for the finger to lift while the board is locked. (Not one a line is drawn from.)
  const quiet = lockable && !aim ? boardHeld : null;
  const later = useSharedValue(false);
  const onCard = useMark('card');
  // On the table, touching a card is about the card, not moving the table.
  const cameraGestures = useCameraGestures();
  const cameraMoves = useCameraMoves();
  // Every finger on the table, as its pinch counts them (a second finger may land off this card).
  const tableFingers = useCameraFingers();
  // Where and when the first finger came down (for dragIntent).
  const downX = useSharedValue(0);
  const downY = useSharedValue(0);
  const downAt = useSharedValue(0);
  // A drag under way that a second finger cut short: it snaps back, it never drops.
  const cut = useSharedValue(false);
  // The open hand: what this touch turned out to be (drag the card or scroll the hand), and since when
  // the finger first moved (-1: still).
  const mode = useSharedValue(MODE_NONE);
  const movedAt = useSharedValue(-1);
  const scrollFrom = useSharedValue(0);

  const gesture = useMemo(() => {
    // The table's finger count, when fresh (dragIntent): a stale count never blocks a card.
    const otherFingers = () => {
      'worklet';
      if (!tableFingers) return 0;
      return Date.now() - tableFingers.at.value < FINGERS_FRESH_MS ? tableFingers.n.value : 0;
    };
    // A second finger means a pinch: the card's tap, menu and drag all give way (dragIntent).
    const tap = Gesture.Tap()
      // Past the long press's 350 ms: a press between the two did nothing at all.
      .maxDuration(400)
      // A finger that travelled is a swipe or a drag, never a tap. A card that can't be dragged has no drag to
      // mistake it for: there a slipped tap is still a tap. (Nor one the lock may hold: when it doesn't, the drag starts
      // at MOVE_PX and ends the tap by itself.)
      .maxDistance((draggable && !held) || aim || handScroll ? 12 : SLIP_PX)
      .onTouchesDown((e, m) => {
        if (e.numberOfTouches > 1 || otherFingers() > 1) m.fail();
      })
      .onTouchesMove((_e, m) => {
        if (otherFingers() > 1) m.fail();
      })
      .onEnd((_e, success) => {
        if (success && onTap) runOnJS(onTap)(iid);
      });
    const long = Gesture.LongPress()
      .minDuration(350)
      .onTouchesDown((e, m) => {
        if (e.numberOfTouches > 1 || otherFingers() > 1) m.fail();
      })
      .onTouchesMove((_e, m) => {
        if (otherFingers() > 1) m.fail();
      })
      .onStart(() => {
        // The board is locked: a thumb rests before it moves the view, so the hold counts only once it lifts without moving.
        later.value = !!quiet?.value;
        if (later.value) return;
        if (tableFingers) tableFingers.stay.value = true;
        if (onLongPress) runOnJS(onLongPress)(iid);
      })
      .onEnd((_e, success) => {
        if (success && later.value && onLongPress) runOnJS(onLongPress)(iid);
      });
    // The drag starts by its declared distances, never by `manualActivation`: on iOS the library puts a hidden
    // recognizer beside every manual gesture, and when that one is swapped or cancelled under a finger (any
    // redraw of the card does it in our version, 2.30.1; gesture-handler #4520, #2885) every button in the app
    // stops answering while drags still work (Gabo, 2026-12-24: "can't tap on Cast, or on hide hand").
    // One chain from Gesture.Pan() to the last callback: only that way are they made to run on the UI thread. Split in two
    // statements they ran in JS, where a phone ignores `fail` and `end` (a browser doesn't): a locked card was dragged all
    // the same (Gabo, 2026-12-28). gestureThread.test.ts watches every gesture of the app for it.
    // (Its values one by one: `track` is a gesture, and can't go there.)
    const scrolls = !!handScroll, offset = handScroll?.offset, max = handScroll?.max;
    const pan = Gesture.Pan()
      .onTouchesDown((e, m) => {
        // The board is locked: this finger is the view's.
        if (held?.value) { if (e.numberOfTouches === 1) runOnJS(noteCardTouch)(); m.fail(); return; }
        if (e.numberOfTouches > 1 || otherFingers() > 1) {
          if (draggingId.value === iid) {
            // Under way: the card goes back and the table's pinch takes over.
            cut.value = true;
            draggingId.value = '';
            runOnJS(cancel)();
            m.end();
          } else if (mode.value === MODE_NONE) m.fail();
          return;
        }
        cut.value = false;
        mode.value = MODE_NONE;
        movedAt.value = -1;
        // A finger on the hand stops it gliding, as a scroll view would.
        if (offset) cancelAnimation(offset);
        const f = e.allTouches[0];
        downX.value = f.absoluteX;
        downY.value = f.absoluteY;
        downAt.value = Date.now();
        runOnJS(noteCardTouch)();
      })
      .onTouchesMove((e, m) => {
        const pointers = Math.max(e.numberOfTouches, otherFingers());
        if (pointers > 1) {
          if (draggingId.value === iid) {
            // A second finger elsewhere on the table while dragging: the card goes back, the pinch takes over.
            cut.value = true;
            draggingId.value = '';
            runOnJS(cancel)();
            m.end();
          } else if (mode.value === MODE_NONE) m.fail();
          return;
        }
        // The open hand: how long the finger stayed still before it moved (a hold means a drag).
        if (!scrolls || movedAt.value >= 0) return;
        const f = e.allTouches[0];
        const dx = f.absoluteX - downX.value;
        const dy = f.absoluteY - downY.value;
        if (Math.sqrt(dx * dx + dy * dy) >= HOLD_MOVE_PX) movedAt.value = Date.now();
      })
      .onStart((e) => {
        if (held?.value) return;
        if (offset) {
          // Decided once; afterwards the finger only moves what it started moving.
          const stillMs = (movedAt.value < 0 ? Date.now() : movedAt.value) - downAt.value;
          const h = handStart({ stillMs, dx: e.absoluteX - downX.value, dy: e.absoluteY - downY.value });
          if (h === 'scroll' || !draggable) {
            mode.value = MODE_SCROLL;
            scrollFrom.value = offset.value + e.translationX;
            return;
          }
        }
        mode.value = MODE_DRAG;
        dragX.value = e.absoluteX;
        dragY.value = e.absoluteY;
        aimingLine.value = aim && !draggable;
        draggingId.value = iid;
        if (aim && !draggable) runOnJS(begin)(iid, width, { x: downX.value, y: downY.value });
        else runOnJS(begin)(iid, width);
      })
      .onUpdate((e) => {
        if (mode.value === MODE_SCROLL && offset && max) {
          offset.value = clampScroll(scrollFrom.value - e.translationX, max.value);
          return;
        }
        if (cut.value || mode.value !== MODE_DRAG) return;
        dragX.value = e.absoluteX;
        dragY.value = e.absoluteY;
      })
      .onEnd((e, success) => {
        if (mode.value === MODE_SCROLL && offset && max) {
          offset.value = withDecay({ velocity: -e.velocityX, clamp: [0, Math.max(0, max.value)] });
          return;
        }
        // Only a drag that finished drops the card; one a second finger cut short snaps back (onFinalize).
        if (success && !cut.value && mode.value === MODE_DRAG) runOnJS(end)(iid, e.absoluteX, e.absoluteY);
      })
      .onFinalize((_e, success) => {
        if (!success && draggingId.value === iid) runOnJS(cancel)();
        mode.value = MODE_NONE;
      });
    pan.enabled(draggable || aim || scrolls);
    if (scrolls) pan.activeOffsetX([-HAND_SLOP_PX, HAND_SLOP_PX]).activeOffsetY(-HAND_SLOP_PX).failOffsetY(HAND_DOWN_PX);
    else pan.minDistance(MOVE_PX);
    if (cameraGestures.length) {
      for (const g of [pan, tap]) g.blocksExternalGesture(...cameraGestures);
      // A hold that turns into a move is the view's while the board is locked, so the two may run together; when it isn't,
      // the hold tells the view to stay (`stay`).
      long.blocksExternalGesture(...cameraGestures.filter((g) => !cameraMoves.includes(g)));
      if (cameraMoves.length) long.simultaneousWithExternalGesture(...cameraMoves);
    }
    // The hand's own track waits for the card: a swipe that starts on a card is the card's to decide.
    if (handScroll?.track) pan.blocksExternalGesture(handScroll.track);
    return Gesture.Race(pan, Gesture.Exclusive(long, tap));
  }, [iid, width, draggable, held, quiet, later, aim, handScroll, onTap, onLongPress, dragX, dragY, draggingId, aimingLine, begin, end, cancel, cameraGestures, cameraMoves, downX, downY, downAt, cut, tableFingers, mode, movedAt, scrollFrom]);

  // (A card being moved fades where it lay; one a line is drawn from stays as it is; one carried onto the lane is under the finger.)
  const style = useAnimatedStyle(() => ({ opacity: lifted.value === iid ? 0 : draggingId.value === iid && !(aim && !draggable) ? 0.3 : 1 }), [iid, aim, draggable]);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={style} onTouchStart={onCard}>{children}</Animated.View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  ghost: { position: 'absolute', left: 0, top: 0, zIndex: Z.ghost },
  carried: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 10, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
  thread: { position: 'absolute', left: 0, top: 0, width: 1, height: 2, zIndex: Z.ghost },
  from: { position: 'absolute', left: 0, top: 0, borderWidth: 1.5, borderRadius: 5, zIndex: Z.ghost },
  tip: { position: 'absolute', left: 0, top: 0, width: 8, height: 8, borderRadius: 4, zIndex: Z.ghost },
});
