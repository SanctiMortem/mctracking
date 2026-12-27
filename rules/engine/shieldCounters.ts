/**
 * Shield counters (122.1c): one or more of them make one prevention effect ("if damage would be dealt to this permanent,
 * prevent that damage and remove a shield counter from it") and one replacement effect ("if this permanent would be
 * destroyed as the result of an effect, instead remove a shield counter from it"; that half: rules/engine/destruction.ts).
 *
 * Damage dealt at the same time, by however many sources, is one event: it costs one counter. So whoever deals the damage
 * says where that event begins among what it has done so far, and the counters come off there.
 */
import type { SeatId, TableEvent } from '@/game/types';

export interface ShieldCounters {
  /** Counters left on it as this damage would be dealt. */
  left: number;
  /** One came off already for damage dealt at this same time: it is all prevented (or all of it can't be). */
  spent: boolean;
  spend: (controller: SeatId) => void;
}

/** The shield counters on permanents as `events` go: `had` when they began, the damage worked out now beginning at `from`. */
export function shieldCounters(events: TableEvent[], from: number, had: (iid: string) => number): (iid: string) => ShieldCounters {
  const off = (e: TableEvent, iid: string) => e.type === 'counter' && e.kind === 'shield' && e.iid === iid ? e.delta : 0;
  return (iid) => ({
    left: events.slice(0, from).reduce((n, e) => n + off(e, iid), had(iid)),
    spent: events.slice(from).some((e) => off(e, iid) < 0),
    spend: (controller) => { events.push({ type: 'counter', seat: controller, iid, kind: 'shield', delta: -1 }); },
  });
}
