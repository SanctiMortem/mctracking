/**
 * What the rules engine tracks next to the table, without touching game/:
 * damage marked on permanents (120.3e, removed at cleanup 514.2) and power/
 * toughness changes with a duration (613.4c). `game/core` keeps zones, counters,
 * tapping and life; this keeps the rest, event-sourced the same way.
 *
 * A permanent that leaves the battlefield is a new object (400.7), so its
 * entries are dropped by `pruneOverlay` after each table change.
 */
import type { CardDef, CardInstance, SeatId, TableState } from '@/game/types';
import type { Duration } from '../behaviour/types';
import type { TurnMemory } from '../stack/triggers';

export interface Pump {
  iid: string;
  power: number;
  toughness: number;
  until: Duration;
  /** Who controlled the effect, for "until your next turn" (611.2b). */
  by?: SeatId;
  /** Turn it was made, for "until the end of your next turn". */
  turn?: number;
  /** Event number that made it, so "last applied" order is kept (613.7). */
  seq: number;
}

export interface RulesOverlay {
  /** Damage marked on each permanent this turn. */
  damage: Record<string, number>;
  /** Permanents dealt damage by a source with deathtouch since the last check (704.5h). */
  deathtouch: Record<string, true>;
  pumps: Pump[];
  /** What happened this turn (rules/stack/triggers.ts), for once-each-turn and "this turn" conditions. */
  memory?: TurnMemory;
  seq: number;
}

export type OverlayEvent =
  | { type: 'damage'; iid: string; amount: number; deathtouch?: boolean }
  | { type: 'pump'; iid: string; power: number; toughness: number; until: Duration; by?: SeatId; turn?: number }
  /** Cleanup step (514.2) of `seat`'s turn `turn`: damage is removed and "until end of turn" effects end. */
  | { type: 'cleanup'; seat?: SeatId; turn?: number }
  /** End of combat step (511.3): "this combat" effects end. */
  | { type: 'end_combat' }
  /** `seat`'s turn began: their "until your next turn" effects end (611.2b). */
  | { type: 'turn_started'; seat?: SeatId }
  /** Replace the turn's memory. */
  | { type: 'memory'; memory: TurnMemory };

export function emptyOverlay(): RulesOverlay {
  return { damage: {}, deathtouch: {}, pumps: [], seq: 0 };
}

export function applyOverlay(o: RulesOverlay, e: OverlayEvent): RulesOverlay {
  const seq = o.seq + 1;
  switch (e.type) {
    case 'damage':
      if (e.amount <= 0) return { ...o, seq };
      return {
        ...o, seq,
        damage: { ...o.damage, [e.iid]: (o.damage[e.iid] ?? 0) + e.amount },
        deathtouch: e.deathtouch ? { ...o.deathtouch, [e.iid]: true } : o.deathtouch,
      };
    case 'pump':
      return { ...o, seq, pumps: [...o.pumps, { iid: e.iid, power: e.power, toughness: e.toughness, until: e.until, by: e.by, turn: e.turn, seq }] };
    case 'cleanup':
      return {
        ...o, seq, damage: {}, deathtouch: {},
        pumps: o.pumps.filter((p) => {
          if (p.until === 'end_of_turn' || p.until === 'this_combat') return false;
          // "until the end of your next turn": ends at the cleanup of a later turn of the same player.
          if (p.until === 'until_end_of_your_next_turn') return !(e.seat !== undefined && e.seat === p.by && (e.turn ?? 0) > (p.turn ?? 0));
          return true;
        }),
      };
    case 'memory':
      return { ...o, seq, memory: e.memory };
    case 'end_combat':
      return { ...o, seq, pumps: o.pumps.filter((p) => p.until !== 'this_combat') };
    case 'turn_started':
      return { ...o, seq, pumps: o.pumps.filter((p) => !(p.until === 'until_your_next_turn' && (e.seat === undefined || p.by === undefined || p.by === e.seat))) };
  }
}

/** Drop entries for objects no longer on the battlefield (they became new objects, 400.7). */
export function pruneOverlay(o: RulesOverlay, table: TableState): RulesOverlay {
  const here = new Set(table.players.flatMap((p) => p.zones.battlefield));
  const keep = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => here.has(k)));
  return { ...o, damage: keep(o.damage), deathtouch: keep(o.deathtouch), pumps: o.pumps.filter((p) => here.has(p.iid)) };
}

function printed(v: string | null | undefined): number | null {
  return v != null && /^-?\d+$/.test(v.trim()) ? Number(v) : null;
}

/**
 * Power and toughness now: printed value, then counters (613.4c), then
 * pumps. Null when the printed value isn't a plain number ("*", back faces).
 */
export function currentPT(card: CardInstance, def: CardDef, o?: RulesOverlay): { power: number; toughness: number } | null {
  if (card.faceIndex !== 0) return null;
  const p = printed(def.power), t = printed(def.toughness);
  if (p === null || t === null) return null;
  const c = (card.counters['+1/+1'] ?? 0) - (card.counters['-1/-1'] ?? 0);
  let power = p + c, toughness = t + c;
  for (const x of o?.pumps ?? []) if (x.iid === card.iid) { power += x.power; toughness += x.toughness; }
  return { power, toughness };
}
