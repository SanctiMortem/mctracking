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
import Animated, {
  type SharedValue,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const MAX_SCALE = 2.2;

/** The table's pan and double-tap, for cards on the table to block. */
const CameraGestures = createContext<GestureType[]>([]);
export function useCameraGestures(): GestureType[] {
  return useContext(CameraGestures);
}
const FLY_MS = 280;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Camera {
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  scale: SharedValue<number>;
  vw: SharedValue<number>;
  vh: SharedValue<number>;
  minScale: SharedValue<number>;
  /** The player has moved the camera; until then a resize re-fits their board. */
  touched: SharedValue<boolean>;
  /** Move so `box` (world units) fills the view. */
  fit: (box: Box, animated?: boolean) => void;
  /** A point in the view (not the window) → world units. */
  toWorld: (x: number, y: number) => { x: number; y: number };
  zoomBy: (factor: number) => void;
}

function clampWorklet(v: number, lo: number, hi: number) {
  'worklet';
  return Math.min(Math.max(v, lo), Math.max(lo, hi));
}

export function useCamera(world: { width: number; height: number }): Camera {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(0.25);
  const vw = useSharedValue(0);
  const vh = useSharedValue(0);
  const minScale = useSharedValue(0.05);
  const touched = useSharedValue(false);
  const worldRef = useRef(world);
  worldRef.current = world;

  const fit = useCallback(
    (box: Box, animated = true) => {
      if (vw.value <= 0 || vh.value <= 0) return;
      if (animated) touched.value = true;
      const s = Math.min(MAX_SCALE, vw.value / box.width, vh.value / box.height);
      const x = vw.value / 2 - (box.x + box.width / 2) * s;
      const y = vh.value / 2 - (box.y + box.height / 2) * s;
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
    [scale, tx, ty, vw, vh, touched],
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
      const s0 = scale.value;
      const s = clampWorklet(s0 * factor, minScale.value, MAX_SCALE);
      // Instant: a second press mid-animation would read a half-way value.
      scale.value = s;
      tx.value = cx - ((cx - tx.value) * s) / s0;
      ty.value = cy - ((cy - ty.value) * s) / s0;
    },
    [scale, tx, ty, vw, vh, minScale, touched],
  );

  return useMemo(
    () => ({ tx, ty, scale, vw, vh, minScale, touched, fit, toWorld, zoomBy }),
    [tx, ty, scale, vw, vh, minScale, touched, fit, toWorld, zoomBy],
  );
}

interface ViewportProps {
  camera: Camera;
  world: { width: number; height: number };
  /** Where double-tapping while zoomed in goes back to (your mat). */
  home: Box;
  /** The view's ref, so the drag layer can treat the whole table as a drop zone. */
  viewRef?: (view: View | null) => void;
  onLayout?: () => void;
  children: ReactNode;
  overlay?: ReactNode;
}

export function TableViewport({ camera, world, home, viewRef, onLayout, children, overlay }: ViewportProps) {
  const { tx, ty, scale, vw, vh, minScale, touched, fit } = camera;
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

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      if (width <= 0 || height <= 0) return;
      const oldW = vw.value;
      const oldH = vh.value;
      vw.value = width;
      vh.value = height;
      // Zoomed all the way out, the whole table fits with room to spare.
      minScale.value = Math.min(width / ww, height / wh) * 0.8;
      if (!touched.value) {
        // Not moved by the player yet: always show their board, whatever
        // size the view settles at (first layouts can be transient).
        fit(homeRef.current, false);
      } else if (oldW > 0 && oldH > 0 && (oldW !== width || oldH !== height)) {
        // The view changed size (rotation, split view, a bar appearing): keep the same spot in the
        // middle, and zoom with whichever side shrank most, so what was in view stays in view.
        const s0 = scale.value;
        const s = Math.min(MAX_SCALE, s0 * Math.min(width / oldW, height / oldH));
        const cx = (oldW / 2 - tx.value) / s0;
        const cy = (oldH / 2 - ty.value) / s0;
        scale.value = s;
        tx.value = width / 2 - cx * s;
        ty.value = height / 2 - cy * s;
      }
      onLayout?.();
    },
    [vw, vh, minScale, ww, wh, fit, onLayout, scale, tx, ty, touched],
  );

  // Keep part of the table on screen, however far it is dragged.
  const clampPan = useCallback(() => {
    'worklet';
    const s = scale.value;
    const keepX = vw.value * 0.4;
    const keepY = vh.value * 0.4;
    tx.value = clampWorklet(tx.value, keepX - ww * s, vw.value - keepX);
    ty.value = clampWorklet(ty.value, keepY - wh * s, vh.value - keepY);
  }, [scale, tx, ty, vw, vh, ww, wh]);

  const { gesture, blockable } = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(12)
      .maxPointers(1)
      .onStart(() => {
        touched.value = true;
        startX.value = tx.value;
        startY.value = ty.value;
      })
      .onUpdate((e) => {
        tx.value = startX.value + e.translationX;
        ty.value = startY.value + e.translationY;
        clampPan();
      });

    const pinch = Gesture.Pinch()
      .onStart((e) => {
        touched.value = true;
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
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((e, success) => {
        if (!success) return;
        touched.value = true;
        const h = homeSV.value;
        const homeScale = Math.min(MAX_SCALE, vw.value / h.width, vh.value / h.height);
        if (scale.value > homeScale * 1.3) {
          runOnJS(fit)(h);
          return;
        }
        // Zoom in 2.5× on the tapped spot.
        const s0 = scale.value;
        const s = clampWorklet(s0 * 2.5, minScale.value, MAX_SCALE);
        const wx = (e.x - tx.value) / s0;
        const wy = (e.y - ty.value) / s0;
        scale.value = withTiming(s, { duration: FLY_MS });
        tx.value = withTiming(vw.value / 2 - wx * s, { duration: FLY_MS });
        ty.value = withTiming(vh.value / 2 - wy * s, { duration: FLY_MS });
      });

    return {
      gesture: Gesture.Race(doubleTap, Gesture.Simultaneous(pan, pinch)),
      blockable: [pan, doubleTap] as GestureType[],
    };
  }, [tx, ty, scale, vw, vh, minScale, clampPan, fit, homeSV, startX, startY, startS, startWX, startWY]);

  // Mouse wheel / trackpad zoom on web, centred on the pointer.
  const webRef = useRef<View | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = webRef.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched.value = true;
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
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [scale, tx, ty, minScale, clampPan]);

  const setRef = useCallback(
    (view: View | null) => {
      webRef.current = view;
      viewRef?.(view);
    },
    [viewRef],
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
            <CameraGestures.Provider value={blockable}>{children}</CameraGestures.Provider>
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
