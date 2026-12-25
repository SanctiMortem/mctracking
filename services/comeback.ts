/**
 * A player marked dead who comes back into the game later on ("back from the dead").
 *
 * There is no event type of its own for it: the server takes the death back and writes a life change
 * of 0, which no counter and no statistic reacts to. A death taken back within a few seconds is a
 * slip of the finger, not a comeback, and leaves nothing but the undone death.
 */
export const QUIET_REVIVE_MS = 10_000;

export function isComeback(e: { eventType: string; delta: number }): boolean {
  return e.eventType === 'life_change' && e.delta === 0;
}

/** Players with a comeback that still counts. */
export function cameBackIds(
  events: readonly { participationId: string; eventType: string; delta: number; isUndone: boolean }[],
): Set<string> {
  return new Set(events.filter((e) => !e.isUndone && isComeback(e)).map((e) => e.participationId));
}
