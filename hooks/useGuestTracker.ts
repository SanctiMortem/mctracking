/**
 * useGuestTracker — in-memory state manager for SCR-019 Guest Tracker.
 *
 * Zero API calls. State lives in memory; CasualMatch keeps the game in play on the phone.
 * Supports unlimited undo via a local event history array.
 *
 * PLAT-004 (EPIC-05)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { EventType } from '@/services/matchEvents';
import { flushChanges } from '@/services/undoGroups';
import type { UndoPreviewEvent } from '@/services/undoLabel';

const COMMIT_DEBOUNCE_MS = 600;

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export interface GuestParticipation {
  id: string;
  name: string;
  lifeTotal: number;
  poisonCounters: number;
  /** Key = other participation id (used as commander source). */
  commanderDamage: Record<string, number>;
}

export interface GuestEvent {
  id: string;
  participationId: string;
  eventType: EventType;
  delta: number;
  commanderIdSource?: string;
  isUndone: boolean;
  /** Changes of one burst share it and are undone together. */
  burstId?: string;
}

export interface UseGuestTrackerReturn {
  participations: GuestParticipation[];
  /** True if any non-undone event exists — used for confirm-before-exit dialog. */
  isDirty: boolean;
  events: GuestEvent[];
  /** Start a game: one player per name, an empty name becoming P1..PN. */
  init: (names: readonly string[], startingLife: number) => void;
  /** Carry on a game kept on the phone. */
  restore: (participations: GuestParticipation[], events: GuestEvent[]) => void;
  /** Apply a state change in-memory. Signature matches useTracker.recordEvent for component reuse. */
  recordEvent: (input: {
    participationId: string;
    eventType: EventType;
    delta: number;
    commanderIdSource?: string;
  }) => Promise<void>;
  /** Apply a life delta instantly; log entry batched per 600ms burst. */
  applyLifeChange: (participationId: string, delta: number) => void;
  /** Apply a poison delta instantly; log entry batched per 600ms burst. */
  applyPoisonChange: (participationId: string, delta: number) => void;
  /** Apply commander damage instantly (reduces life + increments source); batched per 600ms burst. */
  applyCommanderDamage: (
    participationId: string,
    commanderIdSource: string,
    delta: number,
  ) => void;
  /** Undo the last burst of taps (or event). */
  undoLastEvent: () => Promise<void>;
  /** What the next Undo takes back, for its button. Empty = nothing. */
  nextUndo: UndoPreviewEvent[];
}

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

let _counter = 0;
function localId(): string {
  return `g-${Date.now()}-${++_counter}`;
}

function buildParticipation(name: string, index: number, startingLife: number): GuestParticipation {
  return {
    id: localId(),
    name: name.trim() || `P${index + 1}`,
    lifeTotal: startingLife,
    poisonCounters: 0,
    commanderDamage: {},
  };
}

// ─────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────

export function useGuestTracker(): UseGuestTrackerReturn {
  const [participations, setParticipations] = useState<GuestParticipation[]>([]);
  const [events, setEvents] = useState<GuestEvent[]>([]);

  // Kept in a ref written in the same breath, so Undo right after a tap sees it.
  const eventsRef = useRef<GuestEvent[]>([]);
  const updateEvents = useCallback((fn: (prev: GuestEvent[]) => GuestEvent[]) => {
    eventsRef.current = fn(eventsRef.current);
    setEvents(eventsRef.current);
  }, []);

  // ── Batched per-tap apply (parity with useTracker) ──────────────────
  type PendingCommit = {
    life: number;
    poison: number;
    cmdDamage: Map<string, number>;
    timer: ReturnType<typeof setTimeout> | null;
    /** Order of the last tap: the newest burst is the one Undo takes back. */
    order: number;
  };
  const pendingRef = useRef<Map<string, PendingCommit>>(new Map());

  const init = useCallback((names: readonly string[], startingLife: number) => {
    // Taps of the last game still being counted must not land in the new one's log.
    for (const p of pendingRef.current.values()) if (p.timer) clearTimeout(p.timer);
    pendingRef.current.clear();
    setParticipations(names.slice(0, 4).map((name, i) => buildParticipation(name, i, startingLife)));
    updateEvents(() => []);
  }, [updateEvents]);

  const restore = useCallback((saved: GuestParticipation[], log: GuestEvent[]) => {
    setParticipations(saved);
    updateEvents(() => log);
  }, [updateEvents]);

  const recordEvent = useCallback(async (input: {
    participationId: string;
    eventType: EventType;
    delta: number;
    commanderIdSource?: string;
  }) => {
    const { participationId, eventType, delta, commanderIdSource } = input;

    setParticipations((parts) =>
      parts.map((p) => {
        if (p.id !== participationId) return p;
        if (eventType === 'life_change') {
          return { ...p, lifeTotal: p.lifeTotal + delta };
        }
        if (eventType === 'poison_change') {
          return { ...p, poisonCounters: Math.max(0, p.poisonCounters + delta) };
        }
        if (eventType === 'commander_damage' && commanderIdSource) {
          const current = p.commanderDamage[commanderIdSource] ?? 0;
          return {
            ...p,
            commanderDamage: {
              ...p.commanderDamage,
              [commanderIdSource]: Math.max(0, current + delta),
            },
          };
        }
        return p;
      }),
    );

    updateEvents((prev) => [
      ...prev,
      {
        id: localId(),
        participationId,
        eventType,
        delta,
        commanderIdSource,
        isUndone: false,
      },
    ]);
  }, [updateEvents]);

  const tapOrderRef = useRef(0);

  const getPending = useCallback((pid: string): PendingCommit => {
    let p = pendingRef.current.get(pid);
    if (!p) {
      p = { life: 0, poison: 0, cmdDamage: new Map(), timer: null, order: 0 };
      pendingRef.current.set(pid, p);
    }
    return p;
  }, []);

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
    // One log entry per counter type; the burst is undone as a whole.
    const burstId = localId();
    updateEvents((prev) => [
      ...prev,
      ...changes.map((c) => ({ id: localId(), participationId: pid, ...c, burstId, isUndone: false })),
    ]);
  }, [updateEvents]);

  const undoLastEvent = useCallback(async () => {
    [...pendingRef.current.entries()]
      .sort(([, a], [, b]) => a.order - b.order)
      .forEach(([pid]) => flushPending(pid));
    const last = [...eventsRef.current].reverse().find((e) => !e.isUndone);
    if (!last) return;
    const group = last.burstId
      ? eventsRef.current.filter((e) => e.burstId === last.burstId && !e.isUndone)
      : [last];

    setParticipations((parts) =>
      parts.map((p) => {
        if (p.id !== last.participationId) return p;
        const next = { ...p, commanderDamage: { ...p.commanderDamage } };
        for (const e of group) {
          if (e.eventType === 'life_change') next.lifeTotal -= e.delta;
          if (e.eventType === 'poison_change') {
            next.poisonCounters = Math.max(0, next.poisonCounters - e.delta);
          }
          if (e.eventType === 'commander_damage' && e.commanderIdSource) {
            const current = next.commanderDamage[e.commanderIdSource] ?? 0;
            next.commanderDamage[e.commanderIdSource] = Math.max(0, current - e.delta);
            // Damage entered in the panel also took life (recordEvent does not).
            if (e.burstId) next.lifeTotal += e.delta;
          }
        }
        return next;
      }),
    );

    const ids = new Set(group.map((e) => e.id));
    updateEvents((evts) => evts.map((e) => (ids.has(e.id) ? { ...e, isUndone: true } : e)));
  }, [flushPending, updateEvents]);

  const scheduleCommit = useCallback(
    (pid: string) => {
      const p = getPending(pid);
      p.order = ++tapOrderRef.current;
      if (p.timer) clearTimeout(p.timer);
      p.timer = setTimeout(() => flushPending(pid), COMMIT_DEBOUNCE_MS);
    },
    [getPending, flushPending],
  );

  const applyLifeChange = useCallback(
    (pid: string, delta: number) => {
      if (delta === 0) return;
      setParticipations((parts) =>
        parts.map((p) =>
          p.id === pid ? { ...p, lifeTotal: p.lifeTotal + delta } : p,
        ),
      );
      const pend = getPending(pid);
      pend.life += delta;
      scheduleCommit(pid);
    },
    [getPending, scheduleCommit],
  );

  const applyPoisonChange = useCallback(
    (pid: string, delta: number) => {
      if (delta === 0) return;
      let appliedDelta = delta;
      setParticipations((parts) =>
        parts.map((p) => {
          if (p.id !== pid) return p;
          const next = Math.max(0, p.poisonCounters + delta);
          appliedDelta = next - p.poisonCounters;
          return { ...p, poisonCounters: next };
        }),
      );
      queueMicrotask(() => {
        if (appliedDelta === 0) return;
        const pend = getPending(pid);
        pend.poison += appliedDelta;
        scheduleCommit(pid);
      });
    },
    [getPending, scheduleCommit],
  );

  const applyCommanderDamage = useCallback(
    (pid: string, commanderIdSource: string, delta: number) => {
      if (delta === 0) return;
      // The panel never asks for less than minus the running total, so this
      // is what gets applied and logged.
      setParticipations((parts) =>
        parts.map((p) => {
          if (p.id !== pid) return p;
          const current = p.commanderDamage[commanderIdSource] ?? 0;
          const nextCmd = Math.max(0, current + delta);
          const appliedCmdDelta = nextCmd - current;
          return {
            ...p,
            commanderDamage: { ...p.commanderDamage, [commanderIdSource]: nextCmd },
            // Only reduce life by the actual applied delta (prevents negative-damage underflow).
            lifeTotal: p.lifeTotal - appliedCmdDelta,
          };
        }),
      );
      const pend = getPending(pid);
      pend.cmdDamage.set(
        commanderIdSource,
        (pend.cmdDamage.get(commanderIdSource) ?? 0) + delta,
      );
      scheduleCommit(pid);
    },
    [getPending, scheduleCommit],
  );

  // Flush on unmount so the last burst makes it into the log.
  useEffect(() => {
    const map = pendingRef.current;
    return () => {
      for (const pid of map.keys()) flushPending(pid);
    };
  }, [flushPending]);

  // Taps still accumulating come first: Undo flushes them and takes them back.
  const nextUndo = ((): UndoPreviewEvent[] => {
    let last: { pid: string; pend: PendingCommit } | null = null;
    for (const [pid, pend] of pendingRef.current) {
      if (flushChanges(pend).length > 0 && (!last || pend.order > last.pend.order)) last = { pid, pend };
    }
    if (last) {
      const { pid, pend } = last;
      return flushChanges(pend).map((c) => ({ participationId: pid, ...c }));
    }
    const newest = [...events].reverse().find((e) => !e.isUndone);
    if (!newest) return [];
    return newest.burstId ? events.filter((e) => e.burstId === newest.burstId && !e.isUndone) : [newest];
  })();

  const isDirty = useMemo(() => events.some((e) => !e.isUndone), [events]);

  return {
    participations,
    events,
    isDirty,
    init,
    restore,
    recordEvent,
    applyLifeChange,
    applyPoisonChange,
    applyCommanderDamage,
    undoLastEvent,
    nextUndo,
  };
}
