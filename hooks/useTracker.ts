/**
 * useTracker — core state manager for SCR-008 Match Tracker.
 *
 * Loads the match on mount (GET /api/matches/:id).
 * Maintains an optimistic participation snapshot (life_total, poison_counters,
 * commander_damage) and a local event log for the current session.
 *
 * A tap shows at once and is batched for a moment; every write then goes
 * through the match's outbox (services/matchOutbox.ts), which keeps it on the
 * phone and retries until the server has it. What the server says about a
 * player, the turns or the deaths is ignored while this device still has an
 * unsent change of that kind.
 *
 * TRACK-003 (EPIC-03)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@clerk/clerk-expo';
import i18n from 'i18next';

import { apiFetch } from '@/services/api';
import { forgetAnswers } from '@/services/apiMemory';
import { errorText } from '@/services/errorText';
import { isComeback, QUIET_REVIVE_MS } from '@/services/comeback';
import type { UndoPreviewEvent } from '@/services/undoLabel';
import {
  isPermanentError,
  outboxFor,
  type MatchOutbox,
  type OutboxItem,
  type OutboxKind,
  type OutboxUndo,
  type OutboxWrite,
} from '@/services/matchOutbox';
import type { Match, MatchEvent, MatchResult } from '@/db/index';
import { SYNC_POLL_MS, syncWait } from '@/services/syncPace';
import type { MatchSyncState, MatchSyncUnchanged, ParticipationDetail } from '@/services/matches';
import type { EventType } from '@/services/matchEvents';
import type { DeathKillerEntry } from '@/services/killedBy';
import {
  compareEventOrder,
  flushChanges,
  mergeEvents,
  newGroupId,
  pickUndoTarget,
  shiftCounters,
  sortEvents,
} from '@/services/undoGroups';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

/** Live participation state (optimistic snapshot merged with API data). */
export type TrackerParticipation = ParticipationDetail & {
  lifeTotal: number;
  poisonCounters: number;
  commanderDamage: Record<string, number>;
};

/** Lightweight local event log entry (mirrors MatchEvent shape). */
export type LocalEvent = Pick<
  MatchEvent,
  | 'id'
  | 'participationId'
  | 'eventType'
  | 'delta'
  | 'commanderIdSource'
  | 'isUndone'
  | 'createdAt'
  // Needed to rebuild per-player elapsed time when resuming a match on a
  // device that never saw the turns happen. Only ever set on turn_passed.
  | 'turnDurationSeconds'
  // One debounce flush = one Undo (BR-TRACK-09). null = a group of one.
  | 'debounceGroupId'
>;

/**
 * Server event → log entry. `groupId` overrides the server's value: for this
 * device's own flushes the client-generated id is authoritative even if the
 * server could not store it (migration 0018 not applied yet).
 */
function toLocalEvent(e: MatchEvent, groupId?: string | null): LocalEvent {
  return {
    id: e.id,
    participationId: e.participationId,
    eventType: e.eventType,
    delta: e.delta,
    commanderIdSource: e.commanderIdSource,
    isUndone: e.isUndone,
    createdAt: e.createdAt,
    turnDurationSeconds: e.turnDurationSeconds,
    debounceGroupId: groupId !== undefined ? groupId : e.debounceGroupId ?? null,
  };
}

/** The answer to any write: the events it created, or (undo) the ones it reverted. */
type SendResult = { events: MatchEvent[] };

/** An unsent write as log entries, so the log, Undo and a reopened match include it. */
function unsentEvents(item: OutboxWrite): LocalEvent[] {
  const createdAt = new Date(item.at ?? Date.now()).toISOString() as unknown as Date;
  const changes: { eventType: EventType; delta: number; commanderIdSource?: string }[] =
    item.changes ??
    // A comeback reaches the log as a life change of 0 (services/comeback.ts).
    [{ eventType: item.eventType === 'player_revived' ? 'life_change' : item.eventType ?? 'turn_passed', delta: 0 }];
  return changes.map((c, i) => ({
    id: `unsent-${item.id}-${i}`,
    participationId: item.participationId,
    eventType: c.eventType,
    delta: c.delta,
    commanderIdSource: c.commanderIdSource ?? null,
    isUndone: false,
    createdAt,
    turnDurationSeconds: item.turnDurationSeconds ?? null,
    debounceGroupId: item.id,
  }));
}

export type UseTrackerReturn = {
  match: Match | null;
  participations: TrackerParticipation[];
  events: LocalEvent[];
  /**
   * Latest live snapshot from the server, or null before the first poll lands.
   * Life/poison/commander damage are already merged into `participations`;
   * this carries the turn, death and undo state for the tracker to apply.
   */
  remoteSync: MatchSyncState | null;
  /**
   * This device's clock (ms) when the poll that produced `remoteSync` was
   * SENT; 0 before the first poll. "Killed by" compares it with the moment
   * its own write came back, to tell a snapshot that cannot contain that
   * write from one that must — without trusting the server's clock.
   */
  remoteSyncRequestedAtMs: number;
  /**
   * "Killed by": each dead player's selection as of the initial load, in the
   * order they died. null = the server cannot store killers yet; undefined =
   * not loaded, or a server that predates the feature.
   */
  initialDeathKillers: DeathKillerEntry[] | null | undefined;
  loading: boolean;
  error: string | null;
  toastError: string | null;
  clearToastError: () => void;
  /**
   * Changes made here that the server still does not have after retrying;
   * 0 while everything is saved or simply on its way. They keep being sent.
   */
  unsavedCount: number;
  /**
   * Whether `remoteSync` may speak for the turns or the deaths: false while a
   * change of that kind made here is unsent, or was answered after that poll left.
   */
  syncCovers: (kind: OutboxKind) => boolean;
  /**
   * Record a turn or a death. Resolves once the server has answered, however
   * long that takes; the change itself is safe on the phone from the start.
   */
  recordEvent: (input: {
    participationId: string;
    eventType: OutboxKind;
    turnDurationSeconds?: number;
  }) => Promise<void>;
  /**
   * Bring a dead player back. Right after the death it is a slip of the finger
   * and simply takes the death back; later the log keeps it as a comeback.
   */
  revive: (participationId: string) => void;
  /**
   * Apply a life delta to a participation. Immediately updates local state
   * (no visual lag) and debounces a batched POST /api/match-events for the
   * accumulated delta since the last commit.
   */
  applyLifeChange: (participationId: string, delta: number) => void;
  /** Apply a poison counter delta (same batching semantics as applyLifeChange). */
  applyPoisonChange: (participationId: string, delta: number) => void;
  /**
   * Apply commander damage from `commanderIdSource` to a participation.
   * Immediately subtracts from life total AND increments the per-commander
   * damage map (atomic visual update). Server commit is debounced.
   */
  applyCommanderDamage: (
    participationId: string,
    commanderIdSource: string,
    delta: number,
  ) => void;
  /**
   * Undo the newest action of the match (match-wide): one whole debounce
   * flush, or one event. Returns the events it took back (empty = nothing).
   */
  undoLastEvent: () => LocalEvent[];
  /** What the next Undo takes back, for its button. Empty = nothing to undo. */
  nextUndo: UndoPreviewEvent[];
};

const COMMIT_DEBOUNCE_MS = 600;

function sameCommanderDamage(a: Record<string, number>, b: Record<string, number>): boolean {
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  return aKeys.every((k) => a[k] === b[k]);
}

/** A poll built before our undo landed can still name what we just took back. */
function withoutCancelled(target: LocalEvent[] | null, cancelled: ReadonlySet<string>): LocalEvent[] | null {
  return target?.some((e) => e.debounceGroupId && cancelled.has(e.debounceGroupId)) ? null : target;
}

// ─────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────

export type UseTrackerOptions = {
  /**
   * Labs "Killed by": ask the sync poll for each dead player's killer
   * selection. Off by default, so a device without the switch polls exactly
   * as before.
   */
  includeKillers?: boolean;
};

export function useTracker(matchId: string, options: UseTrackerOptions = {}): UseTrackerReturn {
  const { getToken } = useAuth();

  // Ref-held: the Labs switch is read asynchronously after mount, and
  // flipping it must not restart the poll loop.
  const includeKillersRef = useRef(false);
  includeKillersRef.current = options.includeKillers === true;

  const [match, setMatch] = useState<Match | null>(null);
  const [participations, setParticipations] = useState<TrackerParticipation[]>([]);
  const [events, setEventsState] = useState<LocalEvent[]>([]);
  // The log is also kept in a ref, updated synchronously, so Undo can read
  // what a just-settled write appended without waiting for a render.
  // Always in canonical order (services/undoGroups.ts `compareEventOrder`).
  const eventsRef = useRef<LocalEvent[]>([]);
  const updateEvents = useCallback((fn: (prev: LocalEvent[]) => LocalEvent[]) => {
    eventsRef.current = fn(eventsRef.current);
    setEventsState(eventsRef.current);
  }, []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);
  const [initialDeathKillers, setInitialDeathKillers] =
    useState<DeathKillerEntry[] | null | undefined>(undefined);

  // Also kept in a ref written in the same breath, so two taps in one frame
  // each see the other's result (clamping at 0 depends on it).
  const participationsRef = useRef<TrackerParticipation[]>([]);
  const updateParticipations = useCallback(
    (fn: (prev: TrackerParticipation[]) => TrackerParticipation[]) => {
      participationsRef.current = fn(participationsRef.current);
      setParticipations(participationsRef.current);
    },
    [],
  );

  // ── Per-participation accumulators for debounced server commits ──
  // Deltas already on screen but not yet handed to the outbox. One debounce
  // timer per participation turns a burst of taps into one write.
  type PendingCommit = {
    life: number;
    poison: number;
    cmdDamage: Map<string, number>;
    timer: ReturnType<typeof setTimeout> | null;
    /** Order of the last tap, so bursts are written in the order they ended. */
    order: number;
  };
  const pendingRef = useRef<Map<string, PendingCommit>>(new Map());
  const tapOrderRef = useRef(0);

  // ── Pace of the live sync (services/syncPace.ts) ──
  /** When something last changed: done here, or seen in a poll. */
  const lastChangeRef = useRef(Date.now());
  /** Set by the poll loop: ask again soon if it had slowed down. */
  const hurrySyncRef = useRef<() => void>(() => {});
  const somethingHappened = useCallback(() => {
    lastChangeRef.current = Date.now();
    hurrySyncRef.current();
  }, []);

  const box = useMemo(() => outboxFor<SendResult>(matchId), [matchId]);
  // Re-render when the queue changes (unsaved count, log, the Undo label).
  const [boxVersion, setBoxVersion] = useState(0);
  useEffect(() => box.subscribe(() => {
    setBoxVersion((v) => v + 1);
    somethingHappened();
  }), [box, somethingHappened]);

  /** Ids this device undid, or learned were undone — a stale snapshot may still name them. */
  const knownUndoneRef = useRef<Set<string>>(new Set());
  /** Writes undone here before the server confirmed them: their events are not targets either. */
  const cancelledWritesRef = useRef<Set<string>>(new Set());

  /** The server's newest undoable group, from the latest sync poll. */
  const [remoteUndoTarget, setRemoteUndoTarget] = useState<LocalEvent[] | null>(null);

  const markUndone = useCallback((ids: ReadonlySet<string>) => {
    ids.forEach((id) => knownUndoneRef.current.add(id));
    updateEvents((evts) =>
      evts.some((e) => ids.has(e.id) && !e.isUndone)
        ? evts.map((e) => (ids.has(e.id) ? { ...e, isUndone: true } : e))
        : evts,
    );
  }, [updateEvents]);

  /** Deaths of this player in the log that still count. */
  const liveDeaths = useCallback(
    (pid: string) =>
      eventsRef.current
        .filter((e) => e.participationId === pid && e.eventType === 'player_died' && !e.isUndone)
        .map((e) => e.id),
    [],
  );
  /** When this phone marked each player dead (its own clock). */
  const deathTapRef = useRef<Map<string, number>>(new Map());

  const shift = useCallback((evs: LocalEvent[], sign: 1 | -1) => {
    updateParticipations((parts) => parts.map((p) => shiftCounters(p, evs, sign)));
  }, [updateParticipations]);

  // ── Load match on mount ────────────────────
  // CRITICAL: `getToken` from Clerk is an unstable reference — it re-creates
  // on every render. If we depend on it here, this effect re-runs after every
  // setParticipations, refetching from the server and overwriting optimistic
  // state with stale values the instant the user stops tapping. That's the
  // HP "snapback". Ref-hold getToken so the load only runs when matchId
  // changes. See the matching guard on line ~430 for the flush cleanup.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  // How the outbox sends one item. The queue outlives this screen, so these
  // only touch refs and state setters.
  const connectOutbox = useCallback((target: MatchOutbox<SendResult>) => {
    const send = async (item: OutboxItem): Promise<SendResult> => {
      const token = (await getTokenRef.current()) ?? undefined;
      if (item.kind === 'undo') {
        const res = await apiFetch<{ success: true; data: { undone?: MatchEvent[] } }>(
          `/api/match-events/undo?match_id=${matchId}`,
          'POST',
          { event_ids: item.eventIds },
          token,
        );
        return { events: res.data.undone ?? [] };
      }
      const res = await apiFetch<{ success: true; data: MatchEvent | MatchEvent[] }>(
        '/api/match-events',
        'POST',
        {
          match_id: matchId,
          participation_id: item.participationId,
          debounce_group_id: item.id,
          ...(item.changes
            ? {
                changes: item.changes.map((c) => ({
                  event_type: c.eventType,
                  delta: c.delta,
                  ...(c.commanderIdSource ? { commander_id_source: c.commanderIdSource } : {}),
                })),
              }
            : {
                event_type: item.eventType,
                delta: 0,
                ...(typeof item.turnDurationSeconds === 'number'
                  ? { turn_duration_seconds: item.turnDurationSeconds }
                  : {}),
              }),
        },
        token,
      );
      return { events: Array.isArray(res.data) ? res.data : [res.data] };
    };
    target.setHandlers({
      send,
      eventIdsOf: (result) => result.events.map((e) => e.id),
      onSent: (item, result) => {
        // Merge, not append: the log stays in canonical order whatever order
        // the answers come back in. The client's id is the group's id.
        if (item.kind === 'write') {
          updateEvents((prev) => mergeEvents(prev, result.events.map((e) => toLocalEvent(e, item.id))));
          // The server took the death back with it; it may only just have entered this log.
          if (item.eventType === 'player_revived') markUndone(new Set(liveDeaths(item.participationId)));
        }
        // An undo another phone got to first needs nothing: the next poll
        // brings the true counters.
      },
      onRejected: (_item, e) => {
        // The match ended: the poll moves this screen on by itself.
        if ((e as { code?: string }).code === 'MATCH_NOT_IN_PROGRESS') return;
        setToastError(errorText(e, i18n.t, { fallback: i18n.t('errors.lastChange') }));
      },
    });
  }, [matchId, updateEvents, markUndone, liveDeaths]);

  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | null = null;

    async function load() {
      try {
        // Changes left unsent when the app closed. They start going out now,
        // and are shown on top of what the server returns below.
        await box.restore();
        if (cancelled) return;
        connectOutbox(box);
        const token = await getTokenRef.current();
        const res = await apiFetch<{
          success: true;
          data: {
            match: Match;
            participations: ParticipationDetail[];
            result: MatchResult | null;
            events: MatchEvent[];
            // Absent on a server that predates "Killed by".
            deathKillers?: DeathKillerEntry[] | null;
          };
        }>(`/api/matches/${matchId}`, 'GET', undefined, token ?? undefined);

        if (cancelled) return;

        // Cast commanderDamage to typed Record
        const trackerParticipations: TrackerParticipation[] = res.data.participations.map((p) => ({
          ...p,
          lifeTotal: p.lifeTotal,
          poisonCounters: p.poisonCounters,
          commanderDamage: (p.commanderDamage as Record<string, number>) ?? {},
        }));

        setMatch(res.data.match);
        setError(null);
        setInitialDeathKillers(res.data.deathKillers);
        // Seed the log with the match's full server-side history (ordered by
        // created_at). Previously this was dropped and `events` started empty,
        // which meant a resumed match had no undo history and the tracker had
        // no way to rebuild turn counts, elapsed time, or who was dead.
        // Sorted on the same key the live log uses, so a resumed log and a
        // live one never disagree about which action is newest.
        const loaded = sortEvents((res.data.events ?? []).map((e) => toLocalEvent(e)));
        updateEvents(() => loaded);

        // Put this phone's unsent changes back on top of the server's state.
        const idsByGroup = new Map<string, string[]>();
        for (const e of loaded) {
          if (!e.debounceGroupId) continue;
          idsByGroup.set(e.debounceGroupId, [...(idsByGroup.get(e.debounceGroupId) ?? []), e.id]);
        }
        box.reconcile(idsByGroup);
        updateParticipations(() => trackerParticipations);
        for (const item of box.all) {
          if (item.kind === 'write') {
            if (item.cancelled) cancelledWritesRef.current.add(item.id);
            else {
              shift(unsentEvents(item), 1);
              if (item.eventType === 'player_revived') markUndone(new Set(liveDeaths(item.participationId)));
            }
          } else {
            const ids = new Set(item.eventIds);
            shift(eventsRef.current.filter((e) => ids.has(e.id) && !e.isUndone), -1);
            markUndone(ids);
          }
        }
        setLoading(false);
      } catch (e) {
        if (cancelled) return;
        setError(errorText(e, i18n.t, { notFound: i18n.t('match.matchNotFound') }));
        setLoading(false);
        // No signal: keep trying, so the match opens by itself when it returns.
        if (!isPermanentError(e)) retry = setTimeout(load, SYNC_POLL_MS);
      } finally {
        if (!cancelled) box.start();
      }
    }

    load();
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
    };
    // Everything else here is stable for a given match.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  // ── Batched per-tap apply + debounced commit ──────────────────────────
  // The counters call these on EVERY tap. State updates synchronously, so the
  // displayed number never has to be coordinated with a second value. One
  // flush is ONE write carrying life, poison and each commander-damage source
  // under one group id, so one Undo reverts the whole flush (BR-TRACK-09).

  const getPending = useCallback((pid: string): PendingCommit => {
    let p = pendingRef.current.get(pid);
    if (!p) {
      p = { life: 0, poison: 0, cmdDamage: new Map(), timer: null, order: 0 };
      pendingRef.current.set(pid, p);
    }
    return p;
  }, []);

  /** Hand one participation's accumulated deltas to the outbox. */
  const flushPending = useCallback((pid: string) => {
    const p = pendingRef.current.get(pid);
    if (!p) return;
    if (p.timer) {
      clearTimeout(p.timer);
      p.timer = null;
    }
    const changes = flushChanges(p);
    p.life = 0;
    p.poison = 0;
    p.cmdDamage.clear();
    if (changes.length === 0) return;
    const item: OutboxWrite = {
      kind: 'write', id: newGroupId(), participationId: pid, changes, at: Date.now(),
    };
    void box.add(item);
  }, [box]);

  const flushAll = useCallback(() => {
    [...pendingRef.current.entries()]
      .sort(([, a], [, b]) => a.order - b.order)
      .forEach(([pid]) => flushPending(pid));
  }, [flushPending]);

  // ── recordEvent ────────────────────────────
  const recordEvent = useCallback((input: {
    participationId: string;
    eventType: OutboxKind;
    /** Only on 'turn_passed'. Seconds the outgoing player spent on the turn. */
    turnDurationSeconds?: number;
  }): Promise<void> => {
    // Taps made just before belong before it in the log.
    flushAll();
    if (input.eventType === 'player_died') deathTapRef.current.set(input.participationId, Date.now());
    const item: OutboxWrite = {
      kind: 'write', id: newGroupId(), at: Date.now(), ...input,
    };
    return box.add(item);
  }, [box, flushAll]);

  const revive = useCallback((pid: string) => {
    flushAll();
    const slip = Date.now() - (deathTapRef.current.get(pid) ?? 0) < QUIET_REVIVE_MS;
    const unsent = box.all.find(
      (i): i is OutboxWrite =>
        i.kind === 'write' && !i.cancelled && i.eventType === 'player_died' && i.participationId === pid,
    );
    const ids = liveDeaths(pid);
    if (slip && unsent) {
      cancelledWritesRef.current.add(unsent.id);
      box.cancel(unsent.id);
      return;
    }
    markUndone(new Set(ids));
    if (slip && ids.length > 0) {
      void box.add({ kind: 'undo', id: newGroupId(), eventIds: ids, participationIds: [pid], types: ['player_died'] });
      return;
    }
    void box.add({
      kind: 'write', id: newGroupId(), participationId: pid, eventType: 'player_revived', at: Date.now(),
    });
  }, [box, flushAll, liveDeaths, markUndone]);

  const scheduleCommit = useCallback(
    (pid: string) => {
      const p = getPending(pid);
      p.order = ++tapOrderRef.current;
      if (p.timer) clearTimeout(p.timer);
      p.timer = setTimeout(() => flushPending(pid), COMMIT_DEBOUNCE_MS);
      somethingHappened();
    },
    [getPending, flushPending, somethingHappened],
  );

  const applyLifeChange = useCallback(
    (pid: string, delta: number) => {
      if (delta === 0) return;
      getPending(pid).life += delta;
      scheduleCommit(pid);
      updateParticipations((parts) =>
        parts.map((p) => (p.id === pid ? { ...p, lifeTotal: p.lifeTotal + delta } : p)),
      );
    },
    [getPending, scheduleCommit, updateParticipations],
  );

  const applyPoisonChange = useCallback(
    (pid: string, delta: number) => {
      const current = participationsRef.current.find((p) => p.id === pid)?.poisonCounters ?? 0;
      const applied = Math.max(0, current + delta) - current;
      if (applied === 0) return;
      getPending(pid).poison += applied;
      scheduleCommit(pid);
      updateParticipations((parts) =>
        parts.map((p) => (p.id === pid ? { ...p, poisonCounters: p.poisonCounters + applied } : p)),
      );
    },
    [getPending, scheduleCommit, updateParticipations],
  );

  // Damage also takes life; lowering a past total (a correction) gives it
  // back, never past 0 damage.
  const applyCommanderDamage = useCallback(
    (pid: string, commanderIdSource: string, delta: number) => {
      const current =
        participationsRef.current.find((p) => p.id === pid)?.commanderDamage[commanderIdSource] ?? 0;
      const applied = Math.max(0, current + delta) - current;
      if (applied === 0) return;
      const pend = getPending(pid);
      pend.cmdDamage.set(commanderIdSource, (pend.cmdDamage.get(commanderIdSource) ?? 0) + applied);
      scheduleCommit(pid);
      updateParticipations((parts) =>
        parts.map((p) =>
          p.id === pid
            ? {
                ...p,
                lifeTotal: p.lifeTotal - applied,
                commanderDamage: { ...p.commanderDamage, [commanderIdSource]: current + applied },
              }
            : p,
        ),
      );
    },
    [getPending, scheduleCommit, updateParticipations],
  );

  // Leaving the tracker hands the last burst of taps to the outbox.
  useEffect(() => () => flushAll(), [flushAll]);

  // ── undoLastEvent ──────────────────────────
  // Match-wide rewind of the newest action: this phone's newest unsent change
  // if there is one, else the newer of its newest group and the server's from
  // the last poll (services/undoGroups.ts). It takes effect on screen at once;
  // the server is told by exact event id through the outbox, so no signal is
  // needed and another phone undoing the same thing first does no harm.
  const undoLastEvent = useCallback((): LocalEvent[] => {
    flushAll();
    const unsent = box.newestWrite();
    if (unsent) {
      const evs = unsentEvents(unsent);
      cancelledWritesRef.current.add(unsent.id);
      shift(evs, -1);
      box.cancel(unsent.id);
      return evs;
    }
    const target = pickUndoTarget(
      eventsRef.current,
      withoutCancelled(remoteUndoTarget, cancelledWritesRef.current),
      knownUndoneRef.current,
    );
    if (!target) return [];
    const group = target.events;
    shift(group, -1);
    markUndone(new Set(group.map((e) => e.id)));
    const item: OutboxUndo = {
      kind: 'undo',
      id: newGroupId(),
      eventIds: group.map((e) => e.id),
      participationIds: Array.from(new Set(group.map((e) => e.participationId))),
      types: Array.from(new Set(group.map((e) => e.eventType))),
    };
    void box.add(item);
    return group;
  }, [box, flushAll, shift, markUndone, remoteUndoTarget]);

  // ── Live sync ──────────────────────────────
  // Every device with this match open polls a compact server-derived snapshot
  // and converges on it. See services/matches.ts `getMatchSyncState`.
  // The snapshot and the moment its request was sent are one piece of state,
  // so a consumer can never see one without the other.
  const [syncSnapshot, setSyncSnapshot] =
    useState<{ data: MatchSyncState; requestedAtMs: number } | null>(null);
  const remoteSync = syncSnapshot?.data ?? null;
  const remoteSyncRequestedAtMs = syncSnapshot?.requestedAtMs ?? 0;

  /**
   * Adopt the server's counter snapshot, except for a player with a change of
   * ours the snapshot may not contain: taps still accumulating, a write or an
   * undo not answered, or answered after this poll was sent. All times are
   * this device's own clock.
   */
  const applyRemoteParticipations = useCallback((
    remote: MatchSyncState['participations'],
    requestedAtMs: number,
  ) => {
    const byId = new Map(remote.map((r) => [r.id, r]));
    updateParticipations((parts) => {
      let changed = false;
      const next = parts.map((p) => {
        const pend = pendingRef.current.get(p.id);
        if (pend && (pend.timer || flushChanges(pend).length > 0)) return p;
        if (!box.covers(p.id, requestedAtMs)) return p;
        const r = byId.get(p.id);
        if (!r) return p;
        const rCmd = (r.commanderDamage as Record<string, number>) ?? {};
        if (
          p.lifeTotal === r.lifeTotal &&
          p.poisonCounters === r.poisonCounters &&
          sameCommanderDamage(p.commanderDamage, rCmd)
        ) {
          return p;
        }
        changed = true;
        return { ...p, lifeTotal: r.lifeTotal, poisonCounters: r.poisonCounters, commanderDamage: rCmd };
      });
      // Keep array identity when nothing moved, so a quiet poll doesn't
      // re-render every player frame twice a second.
      return changed ? next : parts;
    });
  }, [box, updateParticipations]);

  const syncCovers = useCallback(
    (kind: OutboxKind) => box.covers(kind, remoteSyncRequestedAtMs),
    [box, remoteSyncRequestedAtMs],
  );

  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let wait = SYNC_POLL_MS;
    /** The last full state, and what to ask for: "anything since this one?" */
    let known: { data: MatchSyncState; query: string } | null = null;
    lastChangeRef.current = Date.now();

    const schedule = () => {
      if (cancelled) return;
      wait = syncWait(Date.now() - lastChangeRef.current);
      timer = setTimeout(poll, wait);
    };
    // Only a waiting, slowed-down timer is replaced: at full pace, or with a
    // request on its way, the next poll is soon enough.
    hurrySyncRef.current = () => {
      if (cancelled || !timer || wait <= SYNC_POLL_MS) return;
      clearTimeout(timer);
      schedule();
    };

    async function poll() {
      timer = null;
      if (cancelled) return;
      // Nobody is looking at a backgrounded app, and iOS throttles the timer
      // anyway — skip the query and pick up on the next foreground tick.
      if (AppState.currentState !== 'active') {
        schedule();
        return;
      }
      try {
        const token = await getTokenRef.current();
        const requestedAtMs = Date.now();
        const query = includeKillersRef.current ? '?killers=1' : '';
        const since =
          known?.data.version && known.query === query ? `${query ? '&' : '?'}since=${known.data.version}` : '';
        const res = await apiFetch<{ success: true; data: MatchSyncState | MatchSyncUnchanged }>(
          `/api/matches/${matchId}/sync${query}${since}`,
          'GET',
          undefined,
          token ?? undefined,
        );
        if (cancelled) return;
        // "Nothing changed" still says what the state is NOW, so it goes through
        // everything below like a full answer: what this phone could not adopt
        // last time (a change of its own was on the way) it may adopt this time.
        let state: MatchSyncState;
        if ('unchanged' in res.data) {
          if (!known) return schedule();
          state = { ...known.data, syncedAt: res.data.syncedAt };
        } else {
          state = res.data;
          // An older server sends no version: every answer counts as a change.
          if (!state.version || state.version !== known?.data.version) lastChangeRef.current = Date.now();
        }
        known = { data: state, query };
        applyRemoteParticipations(state.participations, requestedAtMs);
        // Absent on a server that predates grouped Undo: keep local-only picking.
        const target = state.undoTarget ? state.undoTarget.map((e) => toLocalEvent(e)) : null;
        setRemoteUndoTarget(target);
        // Anything newer here than the server's newest was undone on another
        // phone: Undo must not offer it again.
        if (box.quietSince(requestedAtMs) && (target || state.undoableEventCount === 0)) {
          const newest = target ? sortEvents(target)[target.length - 1] : null;
          const gone = eventsRef.current.filter(
            (e) => !e.isUndone && (!newest || compareEventOrder(e, newest) > 0),
          );
          if (gone.length > 0) markUndone(new Set(gone.map((e) => e.id)));
        }
        // An answer means there is signal: send what is waiting now.
        box.kick();
        setSyncSnapshot({ data: state, requestedAtMs });
        // Another device closed the match — mirror the status so the tracker's
        // existing redirect effect moves this screen to the results screen.
        if (state.status !== 'in_progress') {
          const { status } = state;
          setMatch((m) => (m && m.status !== status ? { ...m, status } : m));
          // Home and the stats must show it: another phone may have closed it.
          forgetAnswers();
          // A finished match does not start again: stop asking (once this
          // screen has loaded, so it cannot miss the end).
          if (participationsRef.current.length > 0) return;
        }
      } catch (e) {
        // The match is gone (deleted), or not ours to see any more.
        if ((e as { status?: unknown } | null)?.status === 404) return;
        // Best-effort. A dropped poll just means this device is briefly stale;
        // the user did nothing wrong, so it must not raise a toast.
      }
      schedule();
    }

    schedule();
    return () => {
      cancelled = true;
      hurrySyncRef.current = () => {};
      if (timer) clearTimeout(timer);
    };
  }, [matchId, box, applyRemoteParticipations, markUndone]);

  // Back in the app: try the unsent changes at once, and sync at full pace.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      box.kick();
      somethingHappened();
    });
    return () => sub.remove();
  }, [box, somethingHappened]);

  const clearToastError = useCallback(() => setToastError(null), []);

  const allEvents = useMemo(
    () => [
      ...events,
      ...box.all.flatMap((i) => (i.kind === 'write' && !i.cancelled ? unsentEvents(i) : [])),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, box, boxVersion],
  );

  // What Undo would take back right now, in the same order `undoLastEvent`
  // looks. Taps still accumulating live in a ref, and each one re-renders.
  const nextUndo = ((): UndoPreviewEvent[] => {
    let last: { pid: string; pend: PendingCommit } | null = null;
    for (const [pid, pend] of pendingRef.current) {
      if (flushChanges(pend).length > 0 && (!last || pend.order > last.pend.order)) last = { pid, pend };
    }
    if (last) {
      const { pid, pend } = last;
      return flushChanges(pend).map((c) => ({ participationId: pid, ...c }));
    }
    const unsent = box.newestWrite();
    if (unsent) return unsentEvents(unsent);
    const remote = withoutCancelled(remoteUndoTarget, cancelledWritesRef.current);
    return pickUndoTarget(events, remote, knownUndoneRef.current)?.events ?? [];
  })();

  return {
    match,
    participations,
    events: allEvents,
    unsavedCount: box.stuck ? box.unsentCount : 0,
    remoteSync,
    remoteSyncRequestedAtMs,
    syncCovers,
    initialDeathKillers,
    loading,
    error,
    toastError,
    clearToastError,
    recordEvent,
    applyLifeChange,
    applyPoisonChange,
    applyCommanderDamage,
    revive,
    undoLastEvent,
    nextUndo,
  };
}
