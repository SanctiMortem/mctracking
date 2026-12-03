/**
 * undoGroups — the pure rules behind the tracker's Undo (client AND server).
 *
 * No imports with side effects: this file is bundled into the app and also
 * run by the API routes, and it is unit-tested on its own.
 *
 * THE RULES
 *
 * 1. One flush = one undo. Every event written by one debounce flush of one
 *    player (life + poison + each commander-damage source) carries the same
 *    `debounceGroupId` (BR-TRACK-09) and is undone together. A null group is a
 *    group of one: events written before migration 0018, by older app
 *    bundles, or one-shot events (player_died, turn_passed).
 *
 * 2. One ordering basis: the server's `created_at`, then `id`. It is the only
 *    clock every phone shares — a phone's own clock can be seconds or minutes
 *    off, which would make a match-wide Undo on one phone pick another phone's
 *    older action. The local log is always kept sorted on this key, so a
 *    resumed log (seeded from the server) and a live log (appended as writes
 *    come back) can never disagree about what is "last". All events of one
 *    group are inserted by one statement, so they share a `created_at`.
 *
 * 3. Undo names its target. The client picks the newest undoable group and
 *    sends its exact event ids; the server undoes exactly those, never
 *    re-deriving "the last event" itself (only the legacy, id-less request
 *    from older bundles still does that, with a deterministic tiebreak).
 */

// ─────────────────────────────────────────────
// Shapes
// ─────────────────────────────────────────────

export type UndoEventType =
  | 'life_change'
  | 'poison_change'
  | 'commander_damage'
  | 'player_died'
  | 'turn_passed';

/** The fields of a match event these rules need. */
export type OrderedEvent = {
  id: string;
  participationId: string;
  eventType: UndoEventType | string;
  delta: number;
  commanderIdSource?: string | null;
  isUndone: boolean;
  createdAt: string | Date;
  debounceGroupId?: string | null;
};

/** One change inside a debounce flush. */
export type FlushChange = {
  eventType: 'life_change' | 'poison_change' | 'commander_damage';
  delta: number;
  commanderIdSource?: string;
};

/** Counter state of one participation, as the tracker and the DB hold it. */
export type CounterState = {
  lifeTotal: number;
  poisonCounters: number;
  commanderDamage: Record<string, number>;
};

/** Net effect of a set of events on one participation's counters. */
export type CounterDelta = {
  life: number;
  poison: number;
  commanderDamage: Record<string, number>;
};

// ─────────────────────────────────────────────
// Ordering
// ─────────────────────────────────────────────

function toMs(value: string | Date): number {
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

/** created_at ascending, then id ascending. Total and deterministic. */
export function compareEventOrder(a: OrderedEvent, b: OrderedEvent): number {
  const d = toMs(a.createdAt) - toMs(b.createdAt);
  if (d !== 0) return d;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Merge `incoming` into `existing` and return the log in canonical order.
 * An event already present (same id) is replaced by the incoming copy, except
 * that an event known to be undone stays undone. Never mutates its inputs.
 */
export function mergeEvents<E extends OrderedEvent>(existing: E[], incoming: E[]): E[] {
  if (incoming.length === 0) return existing;
  const byId = new Map<string, E>();
  for (const e of existing) byId.set(e.id, e);
  for (const e of incoming) {
    const prev = byId.get(e.id);
    byId.set(e.id, prev && prev.isUndone && !e.isUndone ? { ...e, isUndone: true } : e);
  }
  return Array.from(byId.values()).sort(compareEventOrder);
}

/** Canonical order of a list (copy). */
export function sortEvents<E extends OrderedEvent>(events: E[]): E[] {
  return [...events].sort(compareEventOrder);
}

// ─────────────────────────────────────────────
// Groups
// ─────────────────────────────────────────────

/**
 * The undoable group `anchor` belongs to: every non-undone event of `events`
 * with the same non-null group id, in canonical order. A null group is a
 * group of one.
 */
export function groupOf<E extends OrderedEvent>(events: E[], anchor: E): E[] {
  const gid = anchor.debounceGroupId ?? null;
  if (!gid) return [anchor];
  const members = events.filter((e) => !e.isUndone && (e.debounceGroupId ?? null) === gid);
  if (!members.some((e) => e.id === anchor.id)) members.push(anchor);
  return sortEvents(members);
}

/**
 * The newest undoable group in `events` (any order), skipping events whose ids
 * are in `exclude`. Empty when there is nothing to undo.
 */
export function latestUndoableGroup<E extends OrderedEvent>(
  events: E[],
  exclude: ReadonlySet<string> = new Set(),
): E[] {
  const live = events.filter((e) => !e.isUndone && !exclude.has(e.id));
  if (live.length === 0) return [];
  const sorted = sortEvents(live);
  return groupOf(sorted, sorted[sorted.length - 1]);
}

/**
 * The server-side counterpart for the legacy (id-less) undo and the sync
 * poll: `newestFirst` is the newest non-undone events of a match, ordered
 * `created_at desc, id desc` (a small LIMIT is enough — one group is a handful
 * of rows written by one statement). Returns the first row plus every other
 * row of its group.
 */
export function newestGroupFromDescRows<E extends OrderedEvent>(newestFirst: E[]): E[] {
  if (newestFirst.length === 0) return [];
  const head = newestFirst[0];
  return groupOf(newestFirst, head);
}

export type UndoTarget<E extends OrderedEvent> = {
  /** The events to undo, in canonical order. */
  events: E[];
  /** Where it came from: this device's log, or the server's sync snapshot. */
  source: 'local' | 'remote';
};

/**
 * Pick what one press of Undo reverts, match-wide.
 *
 *  - `local`: this device's log (its own writes + the history it loaded).
 *  - `remote`: the newest undoable group the server reported in its last sync
 *    snapshot (may include other phones' writes this device never saw), or
 *    null when the server did not say.
 *  - `knownUndone`: ids this device already undid or was told are undone; a
 *    stale snapshot can still name them.
 *
 * Whichever group is newer on the shared (server) order wins. When the remote
 * group is one this device already has, the local copy is used.
 */
export function pickUndoTarget<E extends OrderedEvent>(
  local: E[],
  remote: E[] | null | undefined,
  knownUndone: ReadonlySet<string> = new Set(),
): UndoTarget<E> | null {
  const localGroup = latestUndoableGroup(local, knownUndone);
  const remoteGroup = (remote ?? []).filter((e) => !e.isUndone && !knownUndone.has(e.id));

  if (remoteGroup.length === 0) {
    return localGroup.length > 0 ? { events: localGroup, source: 'local' } : null;
  }
  const localIds = new Set(local.map((e) => e.id));
  const remoteIsKnownLocally = remoteGroup.every((e) => localIds.has(e.id));
  if (localGroup.length === 0) {
    if (remoteIsKnownLocally) {
      // Everything the server named is already in the log and undone/excluded
      // here — nothing left to do from this snapshot.
      return null;
    }
    return { events: sortEvents(remoteGroup), source: 'remote' };
  }
  if (remoteIsKnownLocally) return { events: localGroup, source: 'local' };

  const newestLocal = localGroup[localGroup.length - 1];
  const sortedRemote = sortEvents(remoteGroup);
  const newestRemote = sortedRemote[sortedRemote.length - 1];
  return compareEventOrder(newestRemote, newestLocal) > 0
    ? { events: sortedRemote, source: 'remote' }
    : { events: localGroup, source: 'local' };
}

// ─────────────────────────────────────────────
// Flushes
// ─────────────────────────────────────────────

/**
 * The changes one debounce flush writes, in a fixed order (life, poison,
 * commander damage by source id). Zero deltas are dropped.
 */
export function flushChanges(pending: {
  life: number;
  poison: number;
  cmdDamage: Map<string, number> | Record<string, number>;
}): FlushChange[] {
  const out: FlushChange[] = [];
  if (pending.life !== 0) out.push({ eventType: 'life_change', delta: pending.life });
  if (pending.poison !== 0) out.push({ eventType: 'poison_change', delta: pending.poison });
  const entries =
    pending.cmdDamage instanceof Map
      ? Array.from(pending.cmdDamage.entries())
      : Object.entries(pending.cmdDamage);
  entries
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .forEach(([commanderIdSource, delta]) =>
      out.push({ eventType: 'commander_damage', delta, commanderIdSource }),
    );
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/**
 * A random v4 UUID for a debounce group. Not security-sensitive (it only
 * groups a player's own events), so Math.random is fine where Hermes has no
 * crypto.getRandomValues.
 */
export function newGroupId(random: () => number = Math.random): string {
  const hex: string[] = [];
  for (let i = 0; i < 32; i++) hex.push(Math.floor(random() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

// ─────────────────────────────────────────────
// Counter arithmetic
// ─────────────────────────────────────────────

/**
 * Net counter effect of `events`, per participation. Commander damage both
 * raises the per-source tally and lowers life, as it does when written.
 * Marker events (player_died, turn_passed) have no counter effect.
 */
export function counterDeltas(
  events: Pick<OrderedEvent, 'participationId' | 'eventType' | 'delta' | 'commanderIdSource'>[],
): Map<string, CounterDelta> {
  const out = new Map<string, CounterDelta>();
  const get = (pid: string) => {
    let d = out.get(pid);
    if (!d) {
      d = { life: 0, poison: 0, commanderDamage: {} };
      out.set(pid, d);
    }
    return d;
  };
  for (const e of events) {
    if (e.eventType === 'life_change') {
      get(e.participationId).life += e.delta;
    } else if (e.eventType === 'poison_change') {
      get(e.participationId).poison += e.delta;
    } else if (e.eventType === 'commander_damage' && e.commanderIdSource) {
      const d = get(e.participationId);
      d.life -= e.delta;
      d.commanderDamage[e.commanderIdSource] = (d.commanderDamage[e.commanderIdSource] ?? 0) + e.delta;
    }
  }
  return out;
}

/** True when a delta changes nothing. */
export function isEmptyDelta(d: CounterDelta): boolean {
  return d.life === 0 && d.poison === 0 && Object.values(d.commanderDamage).every((v) => v === 0);
}

/**
 * Counters with `events` added (`sign` 1) or taken back out (`sign` -1).
 * Floors poison and per-source commander damage at 0, as the tap handlers do.
 */
export function shiftCounters<P extends CounterState & { id: string }>(
  participation: P,
  events: Pick<OrderedEvent, 'participationId' | 'eventType' | 'delta' | 'commanderIdSource'>[],
  sign: 1 | -1,
): P {
  const d = counterDeltas(events.filter((e) => e.participationId === participation.id)).get(
    participation.id,
  );
  if (!d || isEmptyDelta(d)) return participation;
  const commanderDamage = { ...participation.commanderDamage };
  for (const [src, v] of Object.entries(d.commanderDamage)) {
    commanderDamage[src] = Math.max(0, (commanderDamage[src] ?? 0) + sign * v);
  }
  return {
    ...participation,
    lifeTotal: participation.lifeTotal + sign * d.life,
    poisonCounters: Math.max(0, participation.poisonCounters + sign * d.poison),
    commanderDamage,
  };
}

/** Counters with `events` taken back out — what Undo shows optimistically. */
export function revertCounters<P extends CounterState & { id: string }>(
  participation: P,
  events: Pick<OrderedEvent, 'participationId' | 'eventType' | 'delta' | 'commanderIdSource'>[],
): P {
  return shiftCounters(participation, events, -1);
}
