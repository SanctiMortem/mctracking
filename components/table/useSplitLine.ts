/** The split table's line and its large opponent as the board keeps them (the rules are splitLayout.ts). */
import { useCallback, useRef, useState } from 'react';

import type { TableState } from '@/game';

import { holdLine, type LineState, type Moment, nextLine, nextShown, releaseLine, type Shown, type ShownCause, shownCause } from './splitLayout';

export function useSplitLine(moment: Moment, auto: number) {
  const [kept, setLine] = useState<LineState | null>(null);
  const line = nextLine(kept, moment, auto);
  if (line !== kept) setLine(line);
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const hold = useCallback((share: number) => setLine((l) => (l ? holdLine(l, share) : l)), []);
  const release = useCallback(() => setLine((l) => (l ? releaseLine(l, autoRef.current) : l)), []);
  return { share: line.share, hold, release };
}

export function useShownOpponent(state: TableState, on: Parameters<typeof shownCause>[2]) {
  const [kept, setShown] = useState<Shown | null>(null);
  const cause: ShownCause = shownCause(state, kept?.seat ?? null, on);
  const shown = nextShown(state, kept, cause);
  if (shown !== kept) setShown(shown);
  /** Tapped: large until something else takes over. */
  const show = useCallback((seat: number) => setShown((s) => (s && s.seat !== seat ? { ...s, seat } : s)), []);
  return { seat: shown?.seat ?? null, show };
}
