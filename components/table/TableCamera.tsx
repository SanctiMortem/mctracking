/**
 * Virtual table — the camera over the big table.
 *
 * Drag the empty table to move around, pinch (or the mouse wheel on web) to
 * zoom, double-tap to zoom in on a spot or back out to your mat. The world
 * moves on the UI thread with Reanimated, so panning never re-renders cards.
 *
 * Card gestures sit inside and win: each card blocks the table's pan and
 * double-tap (useCameraGestures), so touching a card always means the card.
 * Pinching works anywhere.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, type GestureType } from 'react-native-gesture-handler';
import { type Box, fitTo, type Glide, type Insets, type Intent, MAX_SCALE, refit, sharedWay, viewBox } from './cameraMath';
import { COMBAT_EASE, COMBAT_TIMES } from './combatTimes';
import { noteCardTouch } from './touchWatch';
import Animated, {
  type SharedValue,
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/** The table's pan and double-tap, for cards on the table to block. */
const CameraGestures = createContext<GestureType[]>([]);
export function useCameraGestures(): GestureType[] {
  return useContext(CameraGestures);
}
/** What moves the view, the pan and the pinch: a card's hold runs beside them. */
const CameraMoves = createContext<GestureType[]>([]);
export const useCameraMoves = (): GestureType[] => useContext(CameraMoves);
/**
 * Fingers on the table right now, as the table's pinch counts them (every finger, on a card or not): a card
 * reads it so a pinch that starts on a card zooms instead of dragging it, even when the second finger lands
 * elsewhere (dragIntent). `stay`: a card's hold did something, so this finger no longer moves the view. Null outside a camera.
 */
export interface Fingers { n: SharedValue<number>; at: SharedValue<number>; stay: SharedValue<boolean> }
const CameraFingers = createContext<Fingers | null>(null);
/** How many fingers a card should count from the table: 0 when the table's count is stale (over FINGERS_FRESH_MS). */
export const FINGERS_FRESH_MS = 700;
export function useCameraFingers(): Fingers | null {
  return useContext(CameraFingers);
}
const FLY_MS = 280;
const GLIDE_EASE = Easing.bezier(...COMBAT_EASE);

export interface Camera {
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  scale: SharedValue<number>;
  vw: SharedValue<number>;
  vh: SharedValue<number>;
  minScale: SharedValue<number>;
  /** The player has moved the camera; until then a resize re-fits their board. */
  touched: SharedValue<boolean>;
  /**
   * The part of the table (world units) the player chose to look at: set by fit, zoom buttons and
   * gestures, never by a resize. A resize (rotation, the hand opening, a banner) fits this same part
   * again, so the view always comes back to it.
   */
  intent: SharedValue<Intent | null>;
  /** The camera shows a player's whole board and stays with it as cards come and go; off once the player moves it. */
  follow: SharedValue<boolean>;
  /** Move so `box` (world units) fills the view. `size`: the view's size when it was only just set (on a phone, a shared value written in this same turn of JS still reads as before). */
  fit: (box: Box, animated?: boolean, extra?: Insets, follow?: boolean, size?: { width: number; height: number }) => void;
  /**
   * The rows changed places at the close of a combat: the cards (stageMotion Place) go there by `way`, and the view, if it
   * still follows its board, goes with them to `box`, all on this one clock.
   */
  glide: (box: Box) => void;
  /** A glide goes to its end, now. */
  settle: () => void;
  /** How far the cards of a glide are between their old places and their new ones (0 to 1). */
  way: SharedValue<number>;
  k: SharedValue<number>;
  gliding: SharedValue<Glide | null>;
  /** Until when (ms) a glide says itself how large the view is; a size heard late meanwhile waits here. */
  busy: { until: number; late: (() => void) | null };
  /** Show a part of the table the player chose before (the screen turned back to where they chose it). */
  look: (at: Intent) => void;
  /** A point in the view (not the window) → world units. */
  toWorld: (x: number, y: number) => { x: number; y: number };
  zoomBy: (factor: number) => void;
  /**
   * Something covers the bottom `covered` points of the view: move up just enough to keep `spot` (world units) in
   * sight above it; null puts the view back. What the camera was asked to show (`intent`) doesn't change.
   */
  keepAbove: (spot: Box | null, covered: number) => void;
}

function clampWorklet(v: number, lo: number, hi: number) {
  'worklet';
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

export function useCamera(world: { width: number; height: number }, insets?: Insets): Camera {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(0.25);
  const vw = useSharedValue(0);
  const vh = useSharedValue(0);
  const minScale = useSharedValue(0.05);
  const touched = useSharedValue(false);
  const intent = useSharedValue<Intent | null>(null);
  const follow = useSharedValue(true);
  const insetsRef = useRef(insets);
  insetsRef.current = insets;
  const worldRef = useRef(world);
  worldRef.current = world;
  const k = useSharedValue(1);
  const way = useSharedValue(1);
  const gliding = useSharedValue<Glide | null>(null);
  const busy = useRef<Camera['busy']>({ until: 0, late: null }).current;
  useAnimatedReaction(
    () => k.value,
    (now, before) => {
      if (before === null || now === before) return;
      const on = gliding.value, to = intent.value;
      // (Moved by hand on the way: the view is the player's, the cards go on.)
      if (on && to && follow.value && vw.value > 0 && vh.value > 0) {
        const s0 = fitTo(on.from, vw.value, vh.value, MAX_SCALE, on.from.inset).scale, s1 = fitTo(to, vw.value, vh.value, MAX_SCALE, to.inset).scale;
        refit({ tx, ty, scale, vw, vh, intent, glide: gliding, k, follow }, vw.value, vh.value);
        way.value = sharedWay(now, s0, s1);
      } else way.value = now;
      if (now >= 1) gliding.value = null;
    },
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const fit = useCallback(
    (box: Box, animated = true, extra?: Insets, stay = false, size?: { width: number; height: number }) => {
      const w = size?.width ?? vw.value;
      const h = size?.height ?? vh.value;
      if (w <= 0 || h <= 0) return;
      if (animated) touched.value = true;
      follow.value = stay;
      gliding.value = null;
      const inset = { ...insetsRef.current, ...extra };
      intent.value = { x: box.x, y: box.y, width: box.width, height: box.height, inset };
      const { scale: s, tx: x, ty: y } = fitTo(box, w, h, MAX_SCALE, inset);
      if (animated) {
        scale.value = withTiming(s, { duration: FLY_MS });
        tx.value = withTiming(x, { duration: FLY_MS });
        ty.value = withTiming(y, { duration: FLY_MS });
      } else {
        scale.value = s;
        tx.value = x;
        ty.value = y;
      }
    },
    [scale, tx, ty, vw, vh, touched, intent, follow, gliding],
  );

  const glide = useCallback((box: Box) => {
    const from = intent.value;
    if (!from || vw.value <= 0 || vh.value <= 0) {
      if (follow.value) fit(box, false, undefined, true);
      return;
    }
    if (follow.value) {
      touched.value = true;
      gliding.value = { from };
      intent.value = { x: box.x, y: box.y, width: box.width, height: box.height, inset: { ...insetsRef.current } };
    }
    way.value = 0;
    k.value = 0;
    k.value = withTiming(1, { duration: COMBAT_TIMES.close.cards, easing: GLIDE_EASE });
    // (The gold line may still be on its way a little longer: what the screen says of the view's size then is always late.)
    busy.until = Date.now() + COMBAT_TIMES.close.edge + 40;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { busy.until = 0; const f = busy.late; busy.late = null; f?.(); }, COMBAT_TIMES.close.edge + 40);
  }, [fit, intent, vw, vh, follow, touched, gliding, way, k, busy]);
  const settle = useCallback(() => { if (Date.now() < busy.until) k.value = 1; }, [k, busy]);

  const look = useCallback(
    (at: Intent) => {
      touched.value = true;
      follow.value = false;
      intent.value = at;
      if (vw.value <= 0 || vh.value <= 0) return;
      const to = fitTo(at, vw.value, vh.value, MAX_SCALE, at.inset);
      scale.value = to.scale;
      tx.value = to.tx;
      ty.value = to.ty;
    },
    [scale, tx, ty, vw, vh, touched, intent, follow],
  );

  const toWorld = useCallback(
    (x: number, y: number) => ({ x: (x - tx.value) / scale.value, y: (y - ty.value) / scale.value }),
    [scale, tx, ty],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const cx = vw.value / 2;
      const cy = vh.value / 2;
      touched.value = true;
      follow.value = false;
      const s0 = scale.value;
      const s = clampWorklet(s0 * factor, minScale.value, MAX_SCALE);
      // Instant: a second press mid-animation would read a half-way value.
      scale.value = s;
      tx.value = cx - ((cx - tx.value) * s) / s0;
      ty.value = cy - ((cy - ty.value) * s) / s0;
      intent.value = viewBox(tx.value, ty.value, s, vw.value, vh.value);
    },
    [scale, tx, ty, vw, vh, minScale, touched, intent, follow],
  );

  const keepAbove = useCallback(
    (spot: Box | null, covered: number) => {
      const box = intent.value;
      if (!box || vw.value <= 0 || vh.value <= 0) return;
      const { scale: s, ty: y } = fitTo(box, vw.value, vh.value, MAX_SCALE, box.inset);
      // (Never past its own top: in a short pane the card's upper part is what stays.)
      const over = spot ? Math.max(0, Math.min(y + spot.y * s - 6, y + (spot.y + spot.height) * s - (vh.value - covered - 10))) : 0;
      ty.value = withTiming(y - over, { duration: FLY_MS });
    },
    [ty, vw, vh, intent],
  );

  return useMemo(
    () => ({ tx, ty, scale, vw, vh, minScale, touched, intent, follow, fit, look, toWorld, zoomBy, keepAbove, glide, settle, way, k, gliding, busy }),
    [tx, ty, scale, vw, vh, minScale, touched, intent, follow, fit, look, toWorld, zoomBy, keepAbove, glide, settle, way, k, gliding, busy],
  );
}

interface ViewportProps {
  camera: Camera;
  world: { width: number; height: number };
  /** Where double-tapping while zoomed in goes back to (your mat). */
  home: Box;
  children: ReactNode;
  overlay?: ReactNode;
}

export function TableViewport({ camera, world, home, children, overlay }: ViewportProps) {
  const { tx, ty, scale, vw, vh, minScale, touched, intent, follow, fit, busy } = camera;
  const ww = world.width;
  const wh = world.height;
  const homeRef = useRef(home);
  homeRef.current = home;
  const homeSV = useSharedValue(home);
  useEffect(() => {
    homeSV.value = home;
  }, [home, homeSV]);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startS = useSharedValue(1);
  const startWX = useSharedValue(0);
  const startWY = useSharedValue(0);
  /** Fingers on the table (the pinch counts every one): cards read it (useCameraFingers). */
  const fingers = useSharedValue(0);
  /** When `fingers` was last set: a count not refreshed for a while is stale (a lost touch-up never blocks cards). */
  const fingersAt = useSharedValue(0);
  const stay = useSharedValue(false);

  const sized = useCallback(
    (width: number, height: number) => {
      if (width <= 0 || height <= 0) return;
      const oldW = vw.value;
      if (busy && Date.now() < busy.until && oldW === width) { busy.late = () => sizedRef.current(width, height); return; }
      const oldH = vh.value;
      vw.value = width;
      vh.value = height;
      // Zoomed all the way out, the whole table fits with room to spare.
      minScale.value = Math.min(width / ww, height / wh) * 0.8;
      if (!touched.value) {
        // Not moved by the player yet: always show their board, whatever
        // size the view settles at (first layouts can be transient).
        fit(homeRef.current, false, undefined, true, { width, height });
      } else if (oldW > 0 && oldH > 0 && (oldW !== width || oldH !== height)) {
        // The view changed size (rotation, the hand opening or closing, a bar appearing): show the
        // part of the table the player chose again, so shrinking and growing back lands where it was.
        const box: Intent = intent.value ?? viewBox(tx.value, ty.value, scale.value, oldW, oldH);
        if (!intent.value) intent.value = box;
        const to = fitTo(box, width, height, MAX_SCALE, box.inset);
        scale.value = to.scale;
        tx.value = to.tx;
        ty.value = to.ty;
      }
    },
    [vw, vh, minScale, ww, wh, fit, scale, tx, ty, touched, intent, busy],
  );
  const sizedRef = useRef(sized);
  sizedRef.current = sized;
  const handleLayout = useCallback((e: LayoutChangeEvent) => sized(e.nativeEvent.layout.width, e.nativeEvent.layout.height), [sized]);

  // Keep part of the table on screen, however far it is dragged.
  const clampPan = useCallback(() => {
    'worklet';
    const s = scale.value;
    const keepX = vw.value * 0.4;
    const keepY = vh.value * 0.4;
    tx.value = clampWorklet(tx.value, keepX - ww * s, vw.value - keepX);
    ty.value = clampWorklet(ty.value, keepY - wh * s, vh.value - keepY);
  }, [scale, tx, ty, vw, vh, ww, wh]);

  const { gesture, blockable, moves } = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(12)
      .maxPointers(1)
      .onStart(() => {
        if (stay.value) return;
        touched.value = true;
        follow.value = false;
        startX.value = tx.value;
        startY.value = ty.value;
      })
      .onUpdate((e) => {
        if (stay.value) return;
        tx.value = startX.value + e.translationX;
        ty.value = startY.value + e.translationY;
        clampPan();
      })
      .onEnd(() => {
        if (stay.value) return;
        intent.value = viewBox(tx.value, ty.value, scale.value, vw.value, vh.value);
      });

    const pinch = Gesture.Pinch()
      .onTouchesDown((e) => {
        fingers.value = e.numberOfTouches;
        fingersAt.value = Date.now();
        if (e.numberOfTouches === 1) { stay.value = false; runOnJS(noteCardTouch)(); }
      })
      .onTouchesMove((e) => {
        fingers.value = e.numberOfTouches;
        fingersAt.value = Date.now();
      })
      .onTouchesUp((e) => {
        fingers.value = Math.max(0, e.allTouches.length - e.changedTouches.length);
      })
      .onTouchesCancelled(() => {
        fingers.value = 0;
      })
      .onFinalize(() => {
        fingers.value = 0;
      })
      .onStart((e) => {
        touched.value = true;
        follow.value = false;
        startS.value = scale.value;
        // The world point under the fingers stays under the fingers.
        startWX.value = (e.focalX - tx.value) / scale.value;
        startWY.value = (e.focalY - ty.value) / scale.value;
      })
      .onUpdate((e) => {
        const s = clampWorklet(startS.value * e.scale, minScale.value, MAX_SCALE);
        scale.value = s;
        tx.value = e.focalX - startWX.value * s;
        ty.value = e.focalY - startWY.value * s;
        clampPan();
      })
      .onEnd(() => {
        intent.value = viewBox(tx.value, ty.value, scale.value, vw.value, vh.value);
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((e, success) => {
        if (!success) return;
        touched.value = true;
        const h = homeSV.value;
        const homeScale = Math.min(MAX_SCALE, vw.value / h.width, vh.value / h.height);
        if (scale.value > homeScale * 1.3) {
          runOnJS(fit)(h, true, undefined, true);
          return;
        }
        // Zoom in 2.5× on the tapped spot.
        follow.value = false;
        const s0 = scale.value;
        const s = clampWorklet(s0 * 2.5, minScale.value, MAX_SCALE);
        const wx = (e.x - tx.value) / s0;
        const wy = (e.y - ty.value) / s0;
        intent.value = { x: wx - vw.value / 2 / s, y: wy - vh.value / 2 / s, width: vw.value / s, height: vh.value / s };
        scale.value = withTiming(s, { duration: FLY_MS });
        tx.value = withTiming(vw.value / 2 - wx * s, { duration: FLY_MS });
        ty.value = withTiming(vh.value / 2 - wy * s, { duration: FLY_MS });
      });

    return {
      gesture: Gesture.Race(doubleTap, Gesture.Simultaneous(pan, pinch)),
      blockable: [pan, doubleTap] as GestureType[],
      moves: [pan, pinch] as GestureType[],
    };
  }, [tx, ty, scale, vw, vh, minScale, clampPan, fit, homeSV, startX, startY, startS, startWX, startWY, intent, follow, fingers, fingersAt, stay]);
  const fingersValue = useMemo(() => ({ n: fingers, at: fingersAt, stay }), [fingers, fingersAt, stay]);

  // Mouse wheel / trackpad zoom on web, centred on the pointer.
  const webRef = useRef<View | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = webRef.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched.value = true;
      follow.value = false;
      const r = node.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const s0 = scale.value;
        const s = clampWorklet(s0 * Math.exp(-e.deltaY * 0.0025), minScale.value, MAX_SCALE);
        scale.value = s;
        tx.value = px - ((px - tx.value) * s) / s0;
        ty.value = py - ((py - ty.value) * s) / s0;
      } else {
        tx.value -= e.deltaX;
      }
      clampPan();
      intent.value = viewBox(tx.value, ty.value, scale.value, vw.value, vh.value);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [scale, tx, ty, minScale, clampPan]);

  const setRef = useCallback(
    (view: View | null) => {
      webRef.current = view;
    },
    [],
  );

  // React Native scales around the centre; shift so it scales from the
  // top-left corner instead: screen = t + s · world.
  const worldStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value + ((scale.value - 1) * ww) / 2 },
      { translateY: ty.value + ((scale.value - 1) * wh) / 2 },
      { scale: scale.value },
    ],
  }));

  return (
    <View ref={setRef} style={styles.viewport} onLayout={handleLayout} collapsable={false}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill}>
          <Animated.View style={[styles.world, { width: ww, height: wh }, worldStyle]}>
            <CameraGestures.Provider value={blockable}><CameraMoves.Provider value={moves}><CameraFingers.Provider value={fingersValue}>{children}</CameraFingers.Provider></CameraMoves.Provider></CameraGestures.Provider>
          </Animated.View>
        </View>
      </GestureDetector>
      {overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, overflow: 'hidden' },
  world: { position: 'absolute', left: 0, top: 0 },
});
