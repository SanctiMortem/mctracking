/** Over-the-air updates: when to look for one, when it may apply by itself, and what the bar shows. No native imports. */

export const CHECK_EVERY_MS = 30 * 60 * 1000;
export const QUIET_WINDOW_MS = 3000;

/** This module loads with the app's first screen, so its load time stands for the launch. */
const launchedAt = Date.now();
let touched = false;

/** The person touched the screen: from now on nothing restarts without asking. */
export function noteTouch(): void {
  touched = true;
}

export const launchState = () => ({ launchedAt, touched });

export function shouldCheck(now: number, lastCheck: number | null): boolean {
  return lastCheck === null || now - lastCheck >= CHECK_EVERY_MS;
}

/**
 * The bar only shows on the five tabs. Everywhere else (a live match, the table, sign-in, a form)
 * it could cover a control or invite a restart that loses something.
 */
export function barAllowed(segments: readonly string[]): boolean {
  return segments[0] === '(tabs)';
}

const IN_PLAY = ['match', 'guest', 'table'];

/** Restart without asking: only right after a cold launch, before the first touch, and never twice in a row. */
export function canApplyQuietly(s: {
  now: number;
  launchedAt: number;
  touched: boolean;
  restartCount: number;
  segments: readonly string[];
}): boolean {
  return (
    !s.touched &&
    s.restartCount === 0 &&
    s.now - s.launchedAt <= QUIET_WINDOW_MS &&
    !IN_PLAY.includes(s.segments[0])
  );
}

export type BarView = { kind: 'hidden' } | { kind: 'downloading'; progress: number | null } | { kind: 'ready' };

export function barView(s: {
  allowed: boolean;
  isDownloading: boolean;
  isUpdatePending: boolean;
  downloadProgress?: number;
  /** The downloaded update, and the one the person said "Later" to. */
  readyId: string;
  dismissedId: string | null;
}): BarView {
  if (!s.allowed) return { kind: 'hidden' };
  if (s.isDownloading) {
    const p = s.downloadProgress;
    return { kind: 'downloading', progress: typeof p === 'number' ? Math.min(1, Math.max(0, p)) : null };
  }
  return s.isUpdatePending && s.readyId !== s.dismissedId ? { kind: 'ready' } : { kind: 'hidden' };
}
