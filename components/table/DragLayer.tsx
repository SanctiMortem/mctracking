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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import type { CardDef, CardInstance } from '@/game';

import { BoardCard, CARD_RATIO } from './BoardCard';
import { useCameraGestures } from './TableCamera';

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
}

interface DragContextValue {
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  draggingId: SharedValue<string>;
  begin: (iid: string, width: number) => void;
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
}

export function DragProvider({ children, lookup, onDrop }: ProviderProps) {
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const draggingId = useSharedValue('');
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const rootRef = useRef<View>(null);
  const zones = useRef(new Map<DropZone, View>());
  const rects = useRef(new Map<DropZone, Rect>());
  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  const [ghost, setGhost] = useState<{ iid: string; width: number } | null>(null);

  const measureZone = useCallback((zone: DropZone) => {
    const view = zones.current.get(zone);
    view?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) rects.current.set(zone, { x, y, width, height });
    });
  }, []);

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
    (iid: string, width: number) => {
      measureAll();
      setGhost({ iid, width });
    },
    [measureAll],
  );

  const cancel = useCallback(() => {
    draggingId.value = '';
    setGhost(null);
  }, [draggingId]);

  const end = useCallback(
    (iid: string, x: number, y: number) => {
      draggingId.value = '';
      setGhost(null);
      let zone: DropZone | null = null;
      for (const z of ZONE_PRIORITY) {
        const r = rects.current.get(z);
        if (r && inside(r, x, y)) {
          zone = z;
          break;
        }
      }
      onDropRef.current({ iid, zone, x, y, rect: zone ? rects.current.get(zone) ?? null : null });
    },
    [draggingId],
  );

  const rectOf = useCallback((zone: DropZone) => rects.current.get(zone) ?? null, []);

  const value = useMemo<DragContextValue>(
    () => ({ dragX, dragY, draggingId, begin, end, cancel, registerZone, measureZone, rectOf }),
    [dragX, dragY, draggingId, begin, end, cancel, registerZone, measureZone, rectOf],
  );

  const ghostWidth = ghost ? Math.max(ghost.width, 64) : 0;
  const ghostStyle = useAnimatedStyle(() => ({
    opacity: draggingId.value ? 0.92 : 0,
    transform: [
      { translateX: dragX.value - originX.value - ghostWidth / 2 },
      { translateY: dragY.value - originY.value - (ghostWidth * CARD_RATIO) / 2 },
    ],
  }));

  const ghostData = ghost ? lookupRef.current(ghost.iid) : null;

  return (
    <DragContext.Provider value={value}>
      <View ref={rootRef} style={styles.root} onLayout={measureAll}>
        {children}
        <Animated.View pointerEvents="none" style={[styles.ghost, ghostStyle]}>
          {ghost && ghostData ? (
            <BoardCard def={ghostData.def} card={ghostData.card} width={ghostWidth} peek />
          ) : null}
        </Animated.View>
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
  /** Start a drag only on an upward move, so sideways swipes can scroll (the zoomed hand). */
  dragUpOnly?: boolean;
}

/** Tap, long-press and drag for one card. */
export const DraggableCard = memo(function DraggableCard({
  iid,
  width,
  children,
  onTap,
  onLongPress,
  draggable = true,
  dragUpOnly = false,
}: DraggableProps) {
  const { dragX, dragY, draggingId, begin, end, cancel } = useDrag();
  // On the table, touching a card is about the card, not moving the table.
  const cameraGestures = useCameraGestures();

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDuration(300)
      .onEnd((_e, success) => {
        if (success && onTap) runOnJS(onTap)(iid);
      });
    const long = Gesture.LongPress()
      .minDuration(350)
      .onStart(() => {
        if (onLongPress) runOnJS(onLongPress)(iid);
      });
    const base = Gesture.Pan().enabled(draggable).maxPointers(1);
    const pan = (dragUpOnly ? base.activeOffsetY(-10).failOffsetX([-24, 24]) : base.minDistance(6))
      .onStart((e) => {
        dragX.value = e.absoluteX;
        dragY.value = e.absoluteY;
        draggingId.value = iid;
        runOnJS(begin)(iid, width);
      })
      .onUpdate((e) => {
        dragX.value = e.absoluteX;
        dragY.value = e.absoluteY;
      })
      .onEnd((e) => {
        runOnJS(end)(iid, e.absoluteX, e.absoluteY);
      })
      .onFinalize((_e, success) => {
        if (!success && draggingId.value === iid) runOnJS(cancel)();
      });
    if (cameraGestures.length) {
      for (const g of [pan, long, tap]) g.blocksExternalGesture(...cameraGestures);
    }
    return Gesture.Race(pan, Gesture.Exclusive(long, tap));
  }, [iid, width, draggable, dragUpOnly, onTap, onLongPress, dragX, dragY, draggingId, begin, end, cancel, cameraGestures]);

  const style = useAnimatedStyle(() => ({ opacity: draggingId.value === iid ? 0.3 : 1 }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={style}>{children}</Animated.View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  ghost: { position: 'absolute', left: 0, top: 0, zIndex: 1000 },
});
