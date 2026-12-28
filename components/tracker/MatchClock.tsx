import { type ReactElement, useEffect, useRef, useState } from 'react';

/**
 * Match wall clock. Derived from `matches.created_at` rather than counted up
 * from zero, so the header shows the true age of the match on every device
 * that opens it — not the age of this screen's mount. Timestamp-derived also
 * means it stays correct across app backgrounding, where JS interval throttling
 * would otherwise lose seconds.
 *
 * Returns "--:--" until the match loads, since we have no start time yet and
 * showing "00:00" for a two-hour-old match is worse than showing nothing.
 */
function useMatchTimer(startedAt: string | Date | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    intervalRef.current = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const startMs = startedAt ? new Date(startedAt).getTime() : NaN;
  if (!Number.isFinite(startMs)) return '--:--';
  const elapsed = Math.max(0, Math.floor((now - startMs) / 1000));

  const hours = Math.floor(elapsed / 3600);
  const minutes = Math.floor((elapsed % 3600) / 60);
  const seconds = elapsed % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** The match's clock, drawn by `children`: only this is drawn again each second, not the whole tracker. */
export function MatchClock({ startedAt, children }: { startedAt: string | Date | null | undefined; children: (time: string) => ReactElement }) {
  return children(useMatchTimer(startedAt));
}
