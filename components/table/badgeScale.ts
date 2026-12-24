/**
 * How much bigger a battlefield card's badges are drawn when the table is zoomed out (UX-16). They sit on the
 * card, so they shrink with it: on a phone's opening view a power/toughness box was 6 pt and a keyword icon 4.
 * In three steps, so a pinch doesn't redraw the cards at every frame.
 */
export const BADGE_STEPS = [1, 1.5, 2] as const;

/** `zoom`: the camera's scale (screen points per table point). */
export function badgeScale(zoom: number): number {
  'worklet';
  if (!(zoom > 0) || zoom >= 0.85) return 1;
  return zoom >= 0.6 ? 1.5 : 2;
}
