/**
 * Where the centre-button tracker puts its controls: the point where the frames meet, as a share of
 * the table, and which way they line up along the seam. Matches the variants of TrackerLayout.
 */
export type CentreSpot = { y: number; direction: 'column' | 'row' };

export function centreSpot(variant: string | undefined, count: number): CentreSpot {
  if (count === 2) return { y: 1 / 2, direction: variant === '2p-side' ? 'column' : 'row' };
  if (count === 3) {
    if (variant === '3p-left1-right2') return { y: 1 / 2, direction: 'column' };
    return { y: variant === '3p-top2-bot1' ? 2 / 3 : 1 / 3, direction: 'row' };
  }
  return { y: 1 / 2, direction: 'column' };
}

/** The name sits at the reader's top only where the controls leave that edge free. */
export const nameOnTop = (variant: string | undefined, count: number) =>
  count === 4 && variant === '4p-grid';
