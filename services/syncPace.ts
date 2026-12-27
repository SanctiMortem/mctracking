/**
 * How long an open tracker waits before asking the server again.
 *
 * Every device with the match open asks, and the screen is kept awake, so a
 * phone left on a match used to ask every 4 seconds for as long as it had
 * battery. While something is happening the pace stays quick; the longer
 * nothing changes the slower it gets, and anything done here or seen from
 * another phone brings it back.
 */
const MINUTE = 60_000;

export const SYNC_POLL_MS = 4000;

const STEPS: { quietFor: number; wait: number }[] = [
  // An hour without a single change is a forgotten phone. Ten minutes lets the
  // database go to sleep (it does after five without a question).
  { quietFor: 60 * MINUTE, wait: 10 * MINUTE },
  { quietFor: 15 * MINUTE, wait: 30_000 },
  { quietFor: 3 * MINUTE, wait: 10_000 },
];

/** `quietMs`: time since the last change seen or made on this device. */
export function syncWait(quietMs: number): number {
  return STEPS.find((s) => quietMs >= s.quietFor)?.wait ?? SYNC_POLL_MS;
}
