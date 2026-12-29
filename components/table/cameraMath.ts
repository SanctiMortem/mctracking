/** The camera's sums (TableCamera.tsx): plain functions that also run on the UI thread. */

export const MAX_SCALE = 2.2;
/** A shared value, as far as the sums need it. */
type Num = { value: number };

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Screen points covered at the edges of the view (the turn pill, the closed hand): a fit keeps clear of them. */
export interface Insets {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

/** The insets never take more than this part of a view: on a very short one they give way. */
const INSET_MAX = 0.42;
const SIDE_MAX = 0.62;
/** What the insets leave free of a w × h view, and the part of them that is kept. */
export function freeView(w: number, h: number, inset?: Insets): { width: number; height: number; left: number; top: number } {
  'worklet';
  const down = (inset?.top ?? 0) + (inset?.bottom ?? 0);
  const across = (inset?.left ?? 0) + (inset?.right ?? 0);
  const k = down > h * INSET_MAX ? (h * INSET_MAX) / down : 1;
  const j = across > w * SIDE_MAX ? (w * SIDE_MAX) / across : 1;
  return { width: w - across * j, height: h - down * k, left: (inset?.left ?? 0) * j, top: (inset?.top ?? 0) * k };
}
/** What the camera was asked to show; `inset`: clear of what floats over the table (a fit, not a gesture). */
export type Intent = Box & { inset?: Insets };

/**
 * Where the camera must be for `box` (world units) to fill a w × h view, centred — or, with insets, centred in
 * what they leave free (freeView).
 */
export function fitTo(box: Box, w: number, h: number, maxScale = MAX_SCALE, inset?: Insets): { scale: number; tx: number; ty: number } {
  'worklet';
  const { width: fw, height: fh, left, top } = freeView(w, h, inset);
  const s = Math.min(maxScale, fw / box.width, fh / box.height);
  return { scale: s, tx: left + fw / 2 - (box.x + box.width / 2) * s, ty: top + fh / 2 - (box.y + box.height / 2) * s };
}

/** A camera on its way from the part it showed (`from`) to its `intent`: `k` goes from 0 to 1, already eased. */
export interface Glide { from: Intent }
/**
 * How far a card on the table is between its old place and its new one when the view is `k` of the way from scale `s0` to
 * `s1`: so that on the screen it goes in a straight line, evenly with `k`, as what walks home over the table does. (Were both
 * simply eased, a card that hardly moves on the screen would swing out and back while the view grows under it.)
 */
export function sharedWay(k: number, s0: number, s1: number): number {
  'worklet';
  const s = (1 - k) * s0 + k * s1;
  return s > 0 ? (k * s1) / s : k;
}

/** The view is w × h now: show the part the player chose again, on the UI thread (the split table's line moving, or `glide`). */
export function refit(c: { tx: Num; ty: Num; scale: Num; vw: Num; vh: Num; intent: { value: Intent | null }; glide?: { value: Glide | null }; k?: Num; follow?: { value: boolean } }, w: number, h: number): void {
  'worklet';
  if (w <= 0 || h <= 0) return;
  c.vw.value = w;
  c.vh.value = h;
  const box = c.intent.value;
  if (!box) return;
  const to = fitTo(box, w, h, MAX_SCALE, box.inset);
  const on = c.glide?.value, k = c.k ? c.k.value : 1;
  if (on && k < 1 && c.follow?.value) {
    const was = fitTo(on.from, w, h, MAX_SCALE, on.from.inset);
    c.scale.value = was.scale + (to.scale - was.scale) * k;
    c.tx.value = was.tx + (to.tx - was.tx) * k;
    c.ty.value = was.ty + (to.ty - was.ty) * k;
    return;
  }
  c.scale.value = to.scale;
  c.tx.value = to.tx;
  c.ty.value = to.ty;
}

/** What the view shows, in world units. */
export function viewBox(tx: number, ty: number, s: number, w: number, h: number): Box {
  'worklet';
  return { x: -tx / s, y: -ty / s, width: w / s, height: h / s };
}
