/**
 * How much bigger a battlefield card's badges are drawn when the table is zoomed out (UX-16). They sit on the
 * card, so they shrink with it: on a phone's opening view a power/toughness box was 6 pt and a keyword icon 4.
 * In three steps (1, 1.5, 2), so a pinch doesn't redraw the cards at every frame.
 * `zoom`: the camera's scale (screen points per table point).
 */
export function badgeScale(zoom: number): number {
  'worklet';
  if (!(zoom > 0) || zoom >= 0.85) return 1;
  return zoom >= 0.6 ? 1.5 : 2;
}

/** A line 1.5 points thick on the screen, on a board drawn at this zoom. In steps a few percent apart, so a pinch doesn't draw it at every frame. */
export function edgeFor(zoom: number): number {
  'worklet';
  if (!(zoom > 0)) return 1.5;
  return 1.5 / Math.pow(2, Math.round(Math.log2(zoom) * 4) / 4);
}
