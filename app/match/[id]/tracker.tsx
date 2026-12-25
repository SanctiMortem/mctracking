/**
 * SCR-008: Match Tracker — live tracking screen.
 *
 * 3-Level Architecture:
 *   Level 1 — TrackerLayout (Grid): divides screen into 2/3/4 slots
 *   Level 2 — PlayerSection (Frame): immovable anchor, handles rotation
 *   Level 3 — PlayerDashboard (Object): scalable content with all widgets
 *
 * Per-player turn timers: tap a player's name to start their timer.
 * Tapping again stops it; tapping another player starts theirs.
 *
 * TRACK-003 (EPIC-03)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { CentreControls } from '@/components/tracker/CentreControls';
import { CentreDashboard } from '@/components/tracker/CentreDashboard';
import { CommanderDamagePanel } from '@/components/tracker/CommanderDamagePanel';
import { EventLogPanel } from '@/components/tracker/EventLogPanel';
import { FrameExperimentBoundary, FrameExperimentProvider } from '@/components/match/frameExperiment';
import { JoinLayoutPicker, type JoinLayoutPickerResult } from '@/components/match/JoinLayoutPicker';
import { HitDragLayer } from '@/components/tracker/HitDragLayer';
import { KilledByPanel } from '@/components/tracker/KilledByPanel';
import { LifeCounter } from '@/components/tracker/LifeCounter';
import { PlayerDashboard } from '@/components/tracker/PlayerDashboard';
import { PoisonCounter } from '@/components/tracker/PoisonCounter';
import { TrackerLayout } from '@/components/match/TrackerLayout';
import { TrackerMenu } from '@/components/tracker/TrackerMenu';
import { UnsavedStrip } from '@/components/tracker/UnsavedStrip';
import { RecordingControl } from '@/components/recording/RecordingControl';
import { RecordingStartBanner } from '@/components/recording/RecordingStartBanner';
import { useKilledBy } from '@/hooks/useKilledBy';
import { useRecorder } from '@/hooks/useRecorder';
import { useTracker } from '@/hooks/useTracker';
import { centreSpot, nameOnTop } from '@/services/centreSpot';
import { deadBefore, killerOptionsForDeath, type KillerParticipant } from '@/services/killedBy';
import { isFrameExperimentEnabled, isKilledByEnabled } from '@/services/labs/aiKeys';
import { loadMatchLayout, saveMatchLayout } from '@/services/matchLayout';
import { loadTrackerDesign, saveTrackerDesign, type TrackerDesign } from '@/services/trackerDesign';
import { cameBackIds, isComeback } from '@/services/comeback';
import { undoLabel } from '@/services/undoLabel';
import { clockwiseParticipationIds, nextAliveClockwise } from '@/services/clockwiseOrder';
import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { useTheme } from '@/contexts/ThemeContext';

// ─── Match Timer ────────────────────────────────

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

// ─── Per-Player Turn Timers ─────────────────────

function useTurnTimers(
  clockwiseOrder: string[],
  deadIds: ReadonlySet<string>,
  /**
   * Fires on every legitimate clockwise rotation. `incomingId` is the player
   * whose turn is starting (the canonical owner of the resulting turn_passed
   * event). `outgoingDurationSeconds` is the wall-time the previous active
   * player spent on the turn that just ended — null on the very first turn
   * of the match (no prior actor).
   */
  onTurnPassed?: (incomingId: string, outgoingDurationSeconds: number | null) => void,
  /**
   * The match's "Turn timers" option. false = no turns at all: toggling and
   * seeding are no-ops, and the per-second interval below is never created
   * (not merely hidden) — that is the battery win of turning timers off.
   */
  enabled: boolean = true,
) {
  // Elapsed seconds per player (persists across start/stop)
  const [elapsed, setElapsed] = useState<Record<string, number>>({});
  // Per-player turn counts. A turn only counts when the new active player is
  // the legitimate clockwise successor (skipping dead) of the last player
  // who legitimately took a turn.
  const [turnCounts, setTurnCounts] = useState<Record<string, number>>({});
  // Which player's timer is currently running (null = paused)
  const [activeId, setActiveId] = useState<string | null>(null);
  // Last player who took a *legitimate* turn. Out-of-order taps don't move it,
  // so the rotation can pick up where it left off once corrected.
  const lastCorrectActorRef = useRef<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onTurnPassedRef = useRef(onTurnPassed);
  onTurnPassedRef.current = onTurnPassed;
  const orderRef = useRef(clockwiseOrder);
  orderRef.current = clockwiseOrder;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const deadRef = useRef(deadIds);
  deadRef.current = deadIds;

  // Cumulative elapsed mirror — kept in a ref so `incrementTurn` (running
  // inside a setState callback) can read the latest values synchronously
  // when computing the outgoing player's just-ended turn duration.
  const elapsedRef = useRef<Record<string, number>>({});
  /**
   * Mirror of `turnCounts`, so `applyRemote` can compare how many turns this
   * device knows about against how many the server does. Turns only ever
   * climb, so that total is a reliable "who is further ahead" signal —
   * unlike wall clocks, which cannot tell a snapshot built before our write
   * from one built after it.
   */
  const turnCountsRef = useRef<Record<string, number>>({});
  // Snapshot of `elapsed[playerId]` at the moment that player's current turn
  // started. Diffed against `elapsed[playerId]` on the next legitimate
  // rotation to derive that turn's duration. Pauses don't tick `elapsed`, so
  // paused time is naturally excluded from the diff.
  const turnStartSnapshotRef = useRef<Record<string, number>>({});
  // Set by `hydrate`. The turn that was already in progress when this device
  // opened the match was never observed here, so its real duration is unknown.
  // The next rotation therefore reports `null` rather than a bogus 0, which
  // would otherwise land a 0-second turn in the stats and drag averages down.
  const resumedTurnUnmeasuredRef = useRef(false);
  /**
   * Who took each turn, oldest first, as far as this device knows. Undoing a
   * turn gives it back to the one before.
   */
  const actorsRef = useRef<string[]>([]);

  // Tick the active player's timer every second
  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (!enabled || !activeId) return;

    intervalRef.current = setInterval(() => {
      setElapsed((prev) => {
        const next = { ...prev, [activeId]: (prev[activeId] ?? 0) + 1 };
        elapsedRef.current = next;
        return next;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [activeId, enabled]);

  const incrementTurn = useCallback((id: string) => {
    const nextCounts = {
      ...turnCountsRef.current,
      [id]: (turnCountsRef.current[id] ?? 0) + 1,
    };
    turnCountsRef.current = nextCounts;
    setTurnCounts(nextCounts);
    // Compute the outgoing player's just-ended turn duration (null on the
    // very first turn — no prior actor — so no duration is recorded).
    const outgoing = lastCorrectActorRef.current;
    let outgoingDuration = outgoing
      ? Math.max(
          0,
          (elapsedRef.current[outgoing] ?? 0) - (turnStartSnapshotRef.current[outgoing] ?? 0),
        )
      : null;
    // First rotation after a resume — we never saw this turn start, so we
    // can't measure it. Report unknown instead of the 0 the diff would give.
    if (resumedTurnUnmeasuredRef.current) {
      outgoingDuration = null;
      resumedTurnUnmeasuredRef.current = false;
    }
    onTurnPassedRef.current?.(id, outgoingDuration);
    // Snapshot the incoming player's cumulative elapsed as their turn start.
    turnStartSnapshotRef.current[id] = elapsedRef.current[id] ?? 0;
    lastCorrectActorRef.current = id;
    actorsRef.current = [...actorsRef.current, id];
  }, []);

  const toggle = useCallback((id: string) => {
    if (!enabledRef.current) return;
    setActiveId((prev) => {
      // A dead player cannot take, pause or resume the turn.
      if (deadRef.current.has(id)) return prev;
      // Re-tap currently active player → pause; the timer stops but no
      // counters move. Tapping again resumes (handled by the next branch).
      if (prev === id) return null;
      // Resuming the same player who last took a legitimate turn → no count.
      if (prev === null && lastCorrectActorRef.current === id) return id;

      const last = lastCorrectActorRef.current;
      const order = orderRef.current;
      const dead = deadRef.current;

      // First activation of the match → that player owns turn 1.
      if (last === null) {
        incrementTurn(id);
        return id;
      }
      // Out-of-order tap → just hand the timer over, no count, rotation
      // pointer stays where it was so a corrective tap still works.
      const expected = nextAliveClockwise(last, order, dead);
      if (expected !== null && expected === id) {
        incrementTurn(id);
      }
      return id;
    });
  }, [incrementTurn]);

  // Force-set the starting player (used by the dice roll). Bypasses the
  // rotation check so the chosen player anchors a fresh sequence.
  const seedActivePlayer = useCallback((id: string) => {
    if (!enabledRef.current) return;
    incrementTurn(id);
    setActiveId(id);
  }, [incrementTurn]);

  /**
   * Restore turn state rebuilt from the server event log (resuming a match,
   * possibly on a different device). Completed turns replay exactly, because
   * `turn_duration_seconds` was measured with pauses already excluded.
   *
   * `activeId` is deliberately left null. A device that didn't watch the
   * current turn begin has no honest basis for a running clock — pauses aren't
   * events, so elapsing from the last turn_passed timestamp would over-count
   * every pause and show absurd numbers for a match reopened the next day.
   * The active player is still highlighted; one tap starts their clock.
   */
  const hydrate = useCallback((snapshot: {
    elapsed: Record<string, number>;
    turnCounts: Record<string, number>;
    /** Every turn taken so far, oldest first. */
    actors: string[];
  }) => {
    const lastActorId = snapshot.actors[snapshot.actors.length - 1] ?? null;
    actorsRef.current = snapshot.actors;
    setElapsed(snapshot.elapsed);
    elapsedRef.current = snapshot.elapsed;
    setTurnCounts(snapshot.turnCounts);
    turnCountsRef.current = snapshot.turnCounts;
    lastCorrectActorRef.current = lastActorId;
    // Snapshot == cumulative, so the in-flight turn measures from zero here.
    turnStartSnapshotRef.current = { ...snapshot.elapsed };
    if (lastActorId) resumedTurnUnmeasuredRef.current = true;
  }, []);

  /** The turn goes back to `previous` (null = nobody has started), whose clock carries on. */
  const rewindTo = useCallback((previous: string | null, startedAtSeconds: number | null) => {
    lastCorrectActorRef.current = previous;
    if (previous) {
      turnStartSnapshotRef.current[previous] = startedAtSeconds ?? elapsedRef.current[previous] ?? 0;
      resumedTurnUnmeasuredRef.current = startedAtSeconds === null;
    }
    // A paused table stays paused.
    setActiveId((prev) => (prev === null ? null : previous));
  }, []);

  /**
   * Undo of `incoming`'s turn. `outgoingSeconds` is what the undone event had
   * recorded for the player before: their turn is open again and still
   * includes it. The seconds `incoming` ran up by mistake are dropped.
   */
  const giveTurnBack = useCallback((incoming: string, outgoingSeconds: number | null) => {
    const actors = actorsRef.current;
    // Another phone's turn this one has not seen yet: the next poll settles it.
    if (actors[actors.length - 1] !== incoming) return;
    actorsRef.current = actors.slice(0, -1);
    const previous = actors[actors.length - 2] ?? null;
    const counts = {
      ...turnCountsRef.current,
      [incoming]: Math.max(0, (turnCountsRef.current[incoming] ?? 0) - 1),
    };
    turnCountsRef.current = counts;
    setTurnCounts(counts);
    if (incoming !== previous) {
      const kept = { ...elapsedRef.current, [incoming]: turnStartSnapshotRef.current[incoming] ?? 0 };
      elapsedRef.current = kept;
      setElapsed(kept);
    }
    rewindTo(
      previous,
      previous && outgoingSeconds !== null
        ? Math.max(0, (elapsedRef.current[previous] ?? 0) - outgoingSeconds)
        : null,
    );
  }, [rewindTo]);

  /**
   * Converge on the server's turn state (live sync). Only called for a
   * snapshot that covers every turn and undo of ours (`syncCovers`), so its
   * counts and whose turn it is are simply right, including when they went
   * back because another phone undid a turn.
   *
   * The server only knows COMPLETED turns' seconds; the running turn's exist
   * only on the device showing it, so elapsed merges by max.
   */
  const applyRemote = useCallback((remote: {
    elapsed: Record<string, number>;
    turnCounts: Record<string, number>;
    lastActorId: string | null;
    turnStartedAtMs: number | null;
  }) => {
    const total = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);
    const wentBack = total(remote.turnCounts) < total(turnCountsRef.current);
    const local = turnCountsRef.current;
    const ids = new Set([...Object.keys(local), ...Object.keys(remote.turnCounts)]);
    if ([...ids].some((pid) => (local[pid] ?? 0) !== (remote.turnCounts[pid] ?? 0))) {
      turnCountsRef.current = remote.turnCounts;
      setTurnCounts(remote.turnCounts);
    }

    setElapsed((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [pid, remoteSeconds] of Object.entries(remote.elapsed)) {
        if (remoteSeconds > (next[pid] ?? 0)) {
          next[pid] = remoteSeconds;
          changed = true;
        }
      }
      if (!changed) return prev;
      elapsedRef.current = next;
      return next;
    });

    const incoming = remote.lastActorId;
    if (incoming === lastCorrectActorRef.current) return;
    if (wentBack || incoming === null) {
      const at = incoming ? actorsRef.current.lastIndexOf(incoming) : -1;
      actorsRef.current = at >= 0 ? actorsRef.current.slice(0, at + 1) : incoming ? [incoming] : [];
      rewindTo(incoming, incoming ? remote.elapsed[incoming] ?? 0 : null);
      return;
    }

    // A turn started that this device didn't author. We're watching it happen,
    // so — unlike a cold resume — we legitimately know when it began and can
    // run the clock from there. This is what makes the "tick from the moment
    // you observe the turn start" rule hold for synced devices too.
    lastCorrectActorRef.current = incoming;
    actorsRef.current = [...actorsRef.current, incoming];
    const base = remote.elapsed[incoming] ?? 0;
    turnStartSnapshotRef.current[incoming] = base;
    const inFlight = remote.turnStartedAtMs
      ? Math.max(0, Math.floor((Date.now() - remote.turnStartedAtMs) / 1000))
      : 0;
    const candidate = base + inFlight;
    setElapsed((prev) => {
      // Elapsed is cumulative across turns, and a snapshot trailing our local
      // clock must never wind it backwards.
      if (candidate <= (prev[incoming] ?? 0)) return prev;
      const next = { ...prev, [incoming]: candidate };
      elapsedRef.current = next;
      return next;
    });
    setActiveId(incoming);
    // We observed this turn begin, so its duration IS measurable.
    resumedTurnUnmeasuredRef.current = false;
  }, [rewindTo]);

  /** Whose turn it is, running or paused. */
  const turnId = activeId ?? lastCorrectActorRef.current;

  /** Hand the turn to the next living player. */
  const pass = useCallback(() => {
    const last = lastCorrectActorRef.current;
    const next = last ? nextAliveClockwise(last, orderRef.current, deadRef.current) : null;
    if (next && next !== last) toggle(next);
  }, [toggle]);

  /** Seconds of the turn in progress. */
  const turnSeconds = turnId
    ? Math.max(0, (elapsed[turnId] ?? 0) - (turnStartSnapshotRef.current[turnId] ?? 0))
    : 0;

  return {
    elapsed, activeId, toggle, turnCounts,
    seedActivePlayer, hydrate, applyRemote, giveTurnBack,
    pass, turnId, turnSeconds,
  };
}

// ─── Screen ─────────────────────────────────────

export default function MatchTrackerScreen() {
  // Prevent device auto-lock (incl. Low Power Mode) while a match is live.
  // expo-keep-awake calls UIApplication.isIdleTimerDisabled on iOS and
  // FLAG_KEEP_SCREEN_ON on Android. Scoped to this screen only — releases on unmount.
  useKeepAwake();

  const { theme } = useTheme();

  const styles = useThemedStyles(createStyles);

  const { id, rotations: rotationsParam, playerOrder: playerOrderParam, layout: layoutParam, recordConsentedAt } = useLocalSearchParams<{ id: string; rotations?: string; playerOrder?: string; layout?: string; recordConsentedAt?: string }>();
  const router = useRouter();
  // M2 (R-C4): "Record for AI recap" was confirmed in setup — start recording now that the match exists.
  const recordStartAsked = useRef(false);
  useEffect(() => {
    if (!recordConsentedAt || !id || recordStartAsked.current) return;
    recordStartAsked.current = true;
    router.setParams({ recordConsentedAt: undefined } as never);
    router.push(`/match/${id}/record?consentedAt=${encodeURIComponent(recordConsentedAt)}` as never);
  }, [recordConsentedAt, id, router]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [logVisible, setLogVisible] = useState(false);
  // Mid-match layout editor — opens the JoinLayoutPicker in a modal
  // pre-filled with the device's current layout so the user can fix a
  // misconfigured seat arrangement without abandoning the match.
  const [layoutEditorVisible, setLayoutEditorVisible] = useState(false);

  // LABS — new player frames. `framesAvailable` is the Labs switch on this
  // device; `framesOn` starts from it and can be flipped for this match from
  // the Layout sheet, so a frame that looks wrong mid-game is one switch away
  // from the classic frames. Match state lives in this screen, above the
  // frames, so flipping it never touches life totals, turns or the log.
  const [framesAvailable, setFramesAvailable] = useState(false);
  const [framesOn, setFramesOn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    isFrameExperimentEnabled().then((on) => {
      if (cancelled) return;
      setFramesAvailable(on);
      setFramesOn(on);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // LABS — "Killed by". The switch on this device; read once when the
  // tracker opens. Off (the default) means no panel, no extra data asked of
  // the sync poll, and no request ever sent: the tracker is exactly as before.
  const [killedByOn, setKilledByOn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    isKilledByEnabled().then((on) => {
      if (!cancelled) setKilledByOn(on);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Parse rotation map from setup screen (playerId → degrees). If the URL
  // params are missing (user resumed after closing the app), we fall back to
  // the values in `storedLayout` below.
  const paramRotations: Record<string, number> | null = (() => {
    if (!rotationsParam) return null;
    try { return JSON.parse(decodeURIComponent(rotationsParam)); }
    catch { return null; }
  })();

  const paramPlayerOrder: string[] | null = (() => {
    if (!playerOrderParam) return null;
    try { return JSON.parse(decodeURIComponent(playerOrderParam)); }
    catch { return null; }
  })();

  const paramLayoutVariant: string | null = layoutParam
    ? decodeURIComponent(layoutParam)
    : null;

  // Hydrate from SecureStore when URL params are missing, and save back so
  // resuming keeps working after a reload.
  const [storedLayout, setStoredLayout] = useState<{
    rotations: Record<string, number>;
    playerOrder: string[];
    layoutVariant: string;
  } | null>(null);
  // `layoutLoadResolved` flips true after the SecureStore load completes
  // (or is skipped because URL params are present). Until then we can't
  // tell whether this device has a layout — so we suppress the picker.
  const [layoutLoadResolved, setLayoutLoadResolved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Prefer URL params (fresh from setup); write them through so next resume
    // can recover. Otherwise, load from SecureStore.
    if (paramRotations && paramPlayerOrder && paramLayoutVariant) {
      void saveMatchLayout(id, {
        rotations: paramRotations,
        playerOrder: paramPlayerOrder,
        layoutVariant: paramLayoutVariant,
      });
      setLayoutLoadResolved(true);
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      const loaded = await loadMatchLayout(id);
      if (cancelled) return;
      if (loaded) setStoredLayout(loaded);
      setLayoutLoadResolved(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, rotationsParam, playerOrderParam, layoutParam]);

  const {
    match,
    participations,
    events,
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
    unsavedCount,
    syncCovers,
    remoteSync,
    remoteSyncRequestedAtMs,
    initialDeathKillers,
  } = useTracker(id, { includeKillers: killedByOn });

  // Declared after useTracker so it can read the match's real start time.
  const timer = useMatchTimer(match?.createdAt);

  // ── Layout resolution — most specific source first ────────────────────────
  //  1. storedLayout — this device's own choice, from the join picker or the
  //     mid-match editor. Always wins, so a local correction is never undone.
  //  2. URL params   — fresh from setup, on the device that created the match.
  //  3. match.layout — the setup arrangement, persisted server-side. This is
  //     what lets a second device reproduce the table automatically instead of
  //     being asked to rebuild it from scratch.
  const serverLayout = match?.layout ?? null;
  const rotationMap: Record<string, number> =
    storedLayout?.rotations ?? paramRotations ?? serverLayout?.rotations ?? {};
  const playerOrder: string[] =
    storedLayout?.playerOrder ?? paramPlayerOrder ?? serverLayout?.playerOrder ?? [];
  const resolvedLayoutVariant: string | undefined =
    storedLayout?.layoutVariant ?? paramLayoutVariant ?? serverLayout?.layoutVariant ?? undefined;

  // Turn timers — initialized once participations load.
  // When a *legitimate* clockwise rotation happens, persist a turn_passed
  // marker for the incoming player (event ownership unchanged), and tag it
  // with the duration of the just-ended turn so per-player time stats can
  // pair consecutive turn_passed events to attribute the duration to the
  // outgoing player.
  const recordTurnPassed = useCallback(
    (participationId: string, outgoingDurationSeconds: number | null) => {
      void recordEvent({
        participationId,
        eventType: 'turn_passed',
        ...(outgoingDurationSeconds !== null
          ? { turnDurationSeconds: outgoingDurationSeconds }
          : {}),
      });
    },
    [recordEvent],
  );

  // Dead players — tracked as local state, only set via the Dead button.
  // Declared before useTurnTimers so the rotation can skip them.
  const [deadPlayerIds, setDeadPlayerIds] = useState<Set<string>>(new Set());

  // Clockwise participation order — derived from seat order + layout variant.
  // Sortedness comes from playerOrder (set during match setup); clockwise
  // sequencing then maps section indices to ids.
  const sortedParticipationIds = playerOrder.length > 0
    ? [...participations]
        .sort((a, b) => {
          const idxA = playerOrder.indexOf(a.playerId);
          const idxB = playerOrder.indexOf(b.playerId);
          return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
        })
        .map((p) => p.id)
    : participations.map((p) => p.id);
  const clockwiseIds = clockwiseParticipationIds(resolvedLayoutVariant, sortedParticipationIds);
  // "Turn timers" option chosen at setup. Missing (older server, or a match
  // created before the option) means on, exactly as before.
  const tracksTurns = match?.tracksTurns !== false;
  const turnTimers = useTurnTimers(clockwiseIds, deadPlayerIds, recordTurnPassed, tracksTurns);
  const { giveTurnBack } = turnTimers;

  // LABS — "Killed by". Reads the dead set and the sync snapshot; writes
  // nothing back into either. Its own state (who killed whom) lives beside
  // the tracker's, so turns, life totals, Undo and the event log never see it.
  const killedBy = useKilledBy({
    matchId: id,
    enabled: killedByOn,
    loading,
    initialDeathKillers,
    remoteSync,
    remoteSyncRequestedAtMs,
    deadIds: deadPlayerIds,
  });

  // Which design this phone shows. Classic unless the player chose otherwise.
  const [design, setDesign] = useState<TrackerDesign>('classic');
  useEffect(() => {
    let cancelled = false;
    loadTrackerDesign().then((d) => {
      if (!cancelled) setDesign(d);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const chooseDesign = useCallback((next: TrackerDesign) => {
    setDesign(next);
    void saveTrackerDesign(next);
  }, []);
  const [menuVisible, setMenuVisible] = useState(false);
  const [tableSize, setTableSize] = useState({ w: 0, h: 0 });
  const recorder = useRecorder();
  const recordingHere = recorder.matchId === id && recorder.phase !== 'idle';

  // Clear toast after 3s
  useEffect(() => {
    if (!toastError) return;
    const t = setTimeout(clearToastError, 3000);
    return () => clearTimeout(t);
  }, [toastError, clearToastError]);

  // Redirect if match is not in_progress
  const hasNavigatedRef = useRef(false);
  useEffect(() => {
    if (!match || hasNavigatedRef.current) return;
    if (match.status === 'completed') {
      hasNavigatedRef.current = true;
      router.replace(`/match/${id}/results`);
    } else if (match.status === 'abandoned') {
      hasNavigatedRef.current = true;
      router.back();
    }
  }, [match, id, router]);

  const handleCloseMatch = useCallback(() => {
    router.push(`/match/${id}/close`);
  }, [id, router]);

  const markDead = (pid: string) => {
    setDeadPlayerIds((prev) => new Set(prev).add(pid));
    const deathWrite = recordEvent({ participationId: pid, eventType: 'player_died' });
    // A killer tapped before this save comes back waits for it.
    killedBy.trackDeathWrite(pid, deathWrite);
  };
  const markDeadRef = useRef(markDead);
  markDeadRef.current = markDead;

  const handleRevive = (pid: string) => {
    setDeadPlayerIds((prev) => new Set([...prev].filter((d) => d !== pid)));
    revive(pid);
  };

  const handleUndo = useCallback(() => {
    for (const e of undoLastEvent()) {
      if (e.eventType === 'player_died') {
        setDeadPlayerIds((prev) => {
          const next = new Set(prev);
          next.delete(e.participationId);
          return next;
        });
      } else if (isComeback(e)) {
        // Taking a comeback back: the player is out again.
        markDeadRef.current(e.participationId);
      } else if (e.eventType === 'turn_passed') {
        giveTurnBack(e.participationId, e.turnDurationSeconds ?? null);
      }
    }
  }, [undoLastEvent, giveTurnBack]);

  const [hasRolled, setHasRolled] = useState(false);

  // ── Resume: rebuild turn state from the server event log ──────────────────
  // Runs once, the first time the match finishes loading. Everything below is
  // derived from events the server already returns, so a device that never saw
  // the match start comes up with the same turn counts, per-player time, dead
  // players and rotation pointer as the device that has been tracking it.
  //
  // Undone events are skipped throughout, so an undo performed before the
  // resume is honoured (a revived player is alive again, their turn uncounted).
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current || loading || participations.length === 0) return;
    hydratedRef.current = true;

    const dead = new Set<string>();
    const turnCounts: Record<string, number> = {};
    const elapsed: Record<string, number> = {};
    const actors: string[] = [];
    // Duration on a turn_passed event belongs to the OUTGOING player — the
    // participation on the *previous* non-undone turn_passed. Same pairing
    // rule as the read-only match detail screen (hooks/useMatchDetail.ts).
    let prevTurnPassedBy: string | null = null;

    for (const e of events) {
      if (e.isUndone) continue;
      if (e.eventType === 'player_died') {
        dead.add(e.participationId);
        continue;
      }
      if (isComeback(e)) dead.delete(e.participationId);
      if (e.eventType !== 'turn_passed') continue;

      turnCounts[e.participationId] = (turnCounts[e.participationId] ?? 0) + 1;
      if (prevTurnPassedBy && typeof e.turnDurationSeconds === 'number') {
        elapsed[prevTurnPassedBy] = (elapsed[prevTurnPassedBy] ?? 0) + e.turnDurationSeconds;
      }
      prevTurnPassedBy = e.participationId;
      actors.push(e.participationId);
    }

    if (dead.size > 0) setDeadPlayerIds(dead);
    // A turn has been taken, so the dice roll is spent — offering it again
    // would reseed the rotation onto a random player mid-match.
    if (actors.length > 0) setHasRolled(true);
    turnTimers.hydrate({ elapsed, turnCounts, actors });
    // `events` is intentionally not a dep: it grows on every local action and
    // this must run exactly once, off the initial load. hydratedRef guards it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, participations.length]);

  // ── Live sync: converge on the server's turn + death state ────────────────
  // Runs on every poll, but only after the initial hydrate — otherwise a poll
  // landing first would start this device's clock on a turn it never saw.
  useEffect(() => {
    if (!remoteSync || !hydratedRef.current) return;

    // A snapshot says nothing about turns or deaths while one of ours is still
    // on its way (or was answered after that poll left): adopting it would
    // undo on screen what was just entered.
    if (syncCovers('turn_passed')) {
      turnTimers.applyRemote({
        elapsed: remoteSync.elapsed,
        turnCounts: remoteSync.turnCounts,
        lastActorId: remoteSync.lastActorId,
        turnStartedAtMs: remoteSync.lastTurnPassedAt
          ? new Date(remoteSync.lastTurnPassedAt).getTime()
          : null,
      });
    }
    if (syncCovers('player_died')) {
      const nextDead = new Set(remoteSync.deadParticipationIds);
      setDeadPlayerIds((prev) => {
        if (prev.size === nextDead.size && [...prev].every((pid) => nextDead.has(pid))) return prev;
        return nextDead;
      });
    }
    // Once per snapshot: `turnTimers`' callbacks are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteSync]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={theme.colors.accent.primary} size="large" />
      </View>
    );
  }

  if (error || !match) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error ?? t('match.matchNotFound')}</Text>
      </View>
    );
  }

  // ── Layout-on-join picker ─────────────────────────────────────────────────
  // When a device joins an in-progress match via the active-match banner it
  // arrives at this screen WITHOUT URL params and WITHOUT a SecureStore
  // entry, so the previously-rendered tracker fell back to empty rotations
  // and a default layout. Show a picker so the joining player can pick
  // their own seat order + rotations + layout variant for THIS device. The
  // choice is saved per-device per-match so re-mounts skip the picker.
  const hasUsableLayout =
    (paramRotations && paramPlayerOrder && paramLayoutVariant) ||
    storedLayout !== null ||
    // Match was created with a seat arrangement — use it rather than asking
    // this device to describe a table it can already know about.
    serverLayout !== null;
  if (layoutLoadResolved && !hasUsableLayout && participations.length > 0) {
    const handlePickerConfirm = (result: JoinLayoutPickerResult) => {
      // Persist for this device, then drop straight into the tracker by
      // populating storedLayout — no remount or navigation roundtrip.
      void saveMatchLayout(id, result);
      setStoredLayout({
        rotations: result.rotations,
        playerOrder: result.playerOrder,
        layoutVariant: result.layoutVariant,
      });
    };
    return (
      <JoinLayoutPicker
        players={participations.map((p) => ({
          playerId: p.playerId,
          name: p.player.name,
        }))}
        onConfirm={handlePickerConfirm}
      />
    );
  }

  // Reuse the seat-sorted ids resolved before useTurnTimers to keep one
  // canonical order between the rotation engine and the rendered grid.
  const partById = new Map(participations.map((p) => [p.id, p]));
  const sortedParticipations = sortedParticipationIds
    .map((id) => partById.get(id))
    .filter((p): p is NonNullable<typeof p> => p !== undefined);

  // ── Random starting player (dice roll) ────────
  const handleRandomStart = () => {
    if (sortedParticipations.length < 2) return;
    const idx = Math.floor(Math.random() * sortedParticipations.length);
    const chosen = sortedParticipations[idx];
    // Seed the rotation: anchor on the dice-picked player, bypassing the
    // clockwise-successor check so the chosen seat owns turn 1.
    turnTimers.seedActivePlayer(chosen.id);
    setHasRolled(true);
    Alert.alert('🎲', t('match.randomStarterResult', { name: chosen.player.name }));
  };

  // "Killed by": every player with their commanders, in seat order (partners
  // as separate entries, like the commander-damage picker).
  const killerParticipants: KillerParticipant[] = killedBy.available
    ? sortedParticipations.map((other) => ({
        participationId: other.id,
        playerName: other.player.name,
        commanders: other.commander2
          ? [
              { id: other.commander.id, name: other.commander.name },
              { id: other.commander2.id, name: other.commander2.name },
            ]
          : [{ id: other.commander.id, name: other.commander.name }],
      }))
    : [];

  const centre = design === 'centre';
  // The poll knows about other phones too; this phone's log is ahead of it while a change is on its way.
  const cameBack =
    remoteSync?.cameBackParticipationIds && syncCovers('player_died')
      ? new Set(remoteSync.cameBackParticipationIds)
      : cameBackIds(events);

  // Build sections: Level 1 (Grid) gets Level 2 (Frame) wrapping Level 3 (Dashboard)
  const sections = sortedParticipations.map((p) => {
    const enemyCommanders = sortedParticipations
      .filter((other) => other.id !== p.id)
      .flatMap((other) => {
        const cmds = [{ id: other.commander.id, name: other.commander.name }];
        if (other.commander2) cmds.push({ id: other.commander2.id, name: other.commander2.name });
        return cmds;
      });

    // Sum all commander damage values for the trigger label
    // Commander damage is lethal at 21 from ONE commander — it does not add
    // up across commanders — so the footer shows the highest single total,
    // i.e. how close this player is to dying to commander damage.
    const cmdDamageTotal = Object.values(p.commanderDamage ?? {}).reduce(
      (max: number, v: unknown) => (typeof v === 'number' && v > max ? v : max),
      0,
    );

    const isDead = deadPlayerIds.has(p.id);
    // The same parts in either design.
    const shared = {
      playerName: p.player.name,
      artCrop: p.commander.artCrop ?? p.commander2?.artCrop ?? null,
      isDead,
      cameBack: cameBack.has(p.id),
      onMarkDead: () => markDead(p.id),
      onRevive: () => handleRevive(p.id),
      killedByPanel:
        killedBy.available && isDead ? (
          <KilledByPanel
            options={killerOptionsForDeath({
              deadParticipationId: p.id,
              participants: killerParticipants,
              deadBefore: deadBefore(killedBy.deathOrder, p.id),
              selection: killedBy.selections[p.id],
            })}
            selection={killedBy.selections[p.id]}
            onSelect={(next) => killedBy.select(p.id, next)}
          />
        ) : undefined,
      lifeCounter: (
        <LifeCounter
          lifeTotal={p.lifeTotal}
          participationId={p.id}
          onDelta={applyLifeChange}
          disabled={isDead}
          widthShare={centre ? 0.62 : 1}
        />
      ),
      poisonOverlay: (
        <PoisonCounter
          poisonCounters={p.poisonCounters}
          participationId={p.id}
          onDelta={applyPoisonChange}
        />
      ),
      cmdDamageOverlay: (
        <CommanderDamagePanel
          commanderDamage={p.commanderDamage}
          enemyCommanders={enemyCommanders}
          participationId={p.id}
          lifeTotal={p.lifeTotal}
          onDelta={applyCommanderDamage}
        />
      ),
      poisonCount: p.poisonCounters,
      cmdDamageTotal,
    };
    const isTurn = tracksTurns && turnTimers.turnId === p.id;
    // Also what a phone that joins shows: it knows whose turn it is, not for how long.
    const turnPaused = isTurn && !isDead && turnTimers.activeId === null;

    return {
      id: p.id,
      rotation: rotationMap[p.playerId] ?? 0,
      isActive: centre ? isTurn && !isDead : turnPaused || (tracksTurns && turnTimers.activeId === p.id),
      content: centre ? (
        <CentreDashboard
          {...shared}
          isTurn={isTurn}
          nameOnTop={nameOnTop(resolvedLayoutVariant, sortedParticipations.length)}
          onPressName={() => turnTimers.toggle(p.id)}
        />
      ) : (
        <PlayerDashboard
          {...shared}
          tracksTurns={tracksTurns}
          timerSeconds={turnTimers.elapsed[p.id] ?? 0}
          timerActive={turnTimers.activeId === p.id}
          turnPaused={turnPaused}
          turnCount={turnTimers.turnCounts[p.id] ?? 0}
          onToggleTimer={() => turnTimers.toggle(p.id)}
        />
      ),
    };
  });

  const commanderNames = new Map(
    participations.flatMap((p) =>
      [p.commander, p.commander2].flatMap((c) => (c ? [[c.id, c.name] as const] : [])),
    ),
  );
  const undoWhat = undoLabel(nextUndo, {
    player: (pid) => partById.get(pid)?.player.name,
    commander: (cid) => commanderNames.get(cid),
    t,
  });
  const undoText = undoWhat ? `↩ ${undoWhat}` : t('tracker.undoBtn');

  const hitPlayers = sortedParticipations.map((p) => ({
    id: p.id,
    name: p.player.name,
    life: p.lifeTotal,
    rotation: rotationMap[p.playerId] ?? 0,
    commanders: [p.commander, p.commander2].flatMap((c) => (c ? [{ id: c.id, name: c.name }] : [])),
    commanderDamage: p.commanderDamage,
  }));
  const handleSetLife = (pid: string, life: number) => {
    const now = partById.get(pid)?.lifeTotal;
    if (now !== undefined) applyLifeChange(pid, life - now);
  };
  const handleHit = (_attacker: string, victim: string, amount: number, commanderId: string | null) => {
    if (commanderId) applyCommanderDamage(victim, commanderId, amount);
    else applyLifeChange(victim, -amount);
  };

  // Back to Home: the match stays in progress and can be resumed.
  const leave = () => router.dismissAll();
  const recordingControl = <RecordingControl matchId={id} matchStatus={match?.status} />;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      {/* Header — explicit insets.top so it sits below the notch on
          fullScreenModal presentations where SafeAreaView's top inset
          doesn't reliably apply. */}
      {centre ? (
        // No bars in this design; a recording still shows the whole time.
        <View style={[styles.centreTop, { paddingTop: insets.top }]}>
          {recordingHere ? recordingControl : null}
        </View>
      ) : (
      <View style={[styles.header, { paddingTop: insets.top + spacing[2] }]}>
        <Pressable
          onPress={leave}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <Text style={styles.backBtnText}>✕</Text>
        </Pressable>
        <Text style={styles.timer}>{timer}</Text>
        <View style={styles.headerActions}>
          {/* M2: "Record" (when allowed) or the recording indicator, visible the whole time. */}
          {recordingControl}
          {/* The dice picks who takes turn 1 — meaningless without turns. */}
          {!hasRolled && tracksTurns && (
            <Pressable
              onPress={handleRandomStart}
              style={styles.diceBtn}
              accessibilityRole="button"
              accessibilityLabel={t('match.randomize')}
            >
              <Text style={styles.diceBtnText}>🎲</Text>
            </Pressable>
          )}
          <Pressable
            onPress={handleCloseMatch}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel={t('tracker.closeMatch')}
          >
            <Text style={styles.closeBtnText}>{t('tracker.closeBtn')}</Text>
          </Pressable>
        </View>
      </View>
      )}

      {/* Tracker layout (Level 1 → Level 2 → Level 3) */}
      {/* The provider is always mounted, so the async read of the Labs switch
          (and the in-match switch) never remounts the layout. The boundary
          falls back to the classic frames if the new ones throw. */}
      <View
        style={styles.layoutContainer}
        onLayout={(e) => setTableSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        <HitDragLayer players={hitPlayers} deadIds={deadPlayerIds} onHit={handleHit} onSetLife={handleSetLife}>
          <FrameExperimentProvider enabled={framesOn && !centre}>
            <FrameExperimentBoundary>
              <TrackerLayout sections={sections} layoutVariant={resolvedLayoutVariant} />
            </FrameExperimentBoundary>
          </FrameExperimentProvider>
          {centre && (
            <CentreControls
              spot={centreSpot(resolvedLayoutVariant, sortedParticipations.length)}
              size={tableSize}
              undoLabel={undoWhat}
              onUndo={handleUndo}
              onMenu={() => setMenuVisible(true)}
              pass={
                tracksTurns
                  ? {
                      started: turnTimers.turnId !== null,
                      paused: turnTimers.activeId === null,
                      turn: turnTimers.turnId ? turnTimers.turnCounts[turnTimers.turnId] ?? 0 : 0,
                      time: `${String(Math.floor(turnTimers.turnSeconds / 60)).padStart(2, '0')}:${String(turnTimers.turnSeconds % 60).padStart(2, '0')}`,
                      onPress: turnTimers.turnId !== null ? turnTimers.pass : handleRandomStart,
                    }
                  : undefined
              }
            />
          )}
        </HitDragLayer>
      </View>

      <UnsavedStrip count={unsavedCount} />

      {/* Toast error */}
      {toastError && (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toastError}</Text>
        </View>
      )}

      {/* Floating controls */}
      {!centre && (
      <View style={styles.floatingRow}>
        <Pressable
          onPress={handleUndo}
          disabled={!undoWhat}
          style={[styles.floatingBtn, styles.undoBtn, !undoWhat && styles.floatingBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel={undoWhat ? t('trackerPlus.undoNamed', { what: undoWhat }) : t('tracker.undoLastAction')}
        >
          <Text style={[styles.floatingBtnText, !undoWhat && styles.floatingBtnTextDisabled]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {undoText}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setLogVisible((v) => !v)}
          style={styles.floatingBtn}
          accessibilityRole="button"
          accessibilityLabel={t('tracker.toggleEventLog')}
        >
          <Text style={styles.floatingBtnText}>{t('tracker.logBtn')}</Text>
        </Pressable>

        <Pressable
          onPress={() => setLayoutEditorVisible(true)}
          style={styles.floatingBtn}
          accessibilityRole="button"
          accessibilityLabel={t('tracker.adjustLayoutLabel')}
        >
          <Text style={styles.floatingBtnText}>{t('tracker.layoutBtn')}</Text>
        </Pressable>
      </View>
      )}

      {centre && (
        <TrackerMenu
          visible={menuVisible}
          time={timer}
          onClose={() => setMenuVisible(false)}
          onLog={() => setLogVisible(true)}
          onLayout={() => setLayoutEditorVisible(true)}
          onLeave={leave}
          onFinish={handleCloseMatch}
          recording={recordingHere ? null : recordingControl}
        />
      )}

      {/* Event log panel */}
      {logVisible && (
        <EventLogPanel
          events={events}
          participations={participations}
          undoText={undoText}
          canUndo={!!undoWhat}
          onUndo={handleUndo}
          onClose={() => setLogVisible(false)}
        />
      )}

      {/* Mid-match layout editor — reuses JoinLayoutPicker pre-filled with
          the device's current layout. Local-only (per-device SecureStore),
          no API call, no effect on other phones in the pod. */}
      <Modal
        visible={layoutEditorVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLayoutEditorVisible(false)}
      >
        <JoinLayoutPicker
          players={participations.map((p) => ({
            playerId: p.playerId,
            name: p.player.name,
          }))}
          initialLayoutVariant={resolvedLayoutVariant}
          initialRotations={rotationMap}
          initialPlayerOrder={playerOrder}
          confirmLabel={t('tracker.saveLayout')}
          extraSection={
            <>
            <View style={styles.designBlock}>
              <Text style={styles.framesRowTitle}>{t('trackerPlus.design')}</Text>
              <View style={styles.designRow}>
                {(['classic', 'centre'] as const).map((d) => (
                  <Pressable
                    key={d}
                    onPress={() => chooseDesign(d)}
                    style={[styles.designBtn, design === d && styles.designBtnOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: design === d }}
                  >
                    <Text style={[styles.designBtnText, design === d && styles.designBtnTextOn]}>
                      {t(d === 'classic' ? 'trackerPlus.designClassic' : 'trackerPlus.designCentre')}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.framesRowHint}>{t('trackerPlus.designHint')}</Text>
            </View>
            {framesAvailable && !centre ? (
              <View style={styles.framesRow}>
                <View style={styles.framesRowText}>
                  <Text style={styles.framesRowTitle}>{t('tracker.newFrames')}</Text>
                  <Text style={styles.framesRowHint}>
                    {t('tracker.newFramesHint')}
                  </Text>
                </View>
                <Switch
                  value={framesOn}
                  onValueChange={setFramesOn}
                  trackColor={{ false: theme.colors.border.strong, true: theme.colors.accent.primary + '88' }}
                  thumbColor={framesOn ? theme.colors.accent.primary : theme.colors.text.muted}
                />
              </View>
            ) : null}
            </>
          }
          onCancel={() => setLayoutEditorVisible(false)}
          onConfirm={(result) => {
            // Persist for this device, then update local state so the
            // tracker re-renders with the new seat orientation. No remount
            // or navigation roundtrip required.
            void saveMatchLayout(id, result);
            setStoredLayout({
              rotations: result.rotations,
              playerOrder: result.playerOrder,
              layoutVariant: result.layoutVariant,
            });
            setLayoutEditorVisible(false);
          }}
        />
      </Modal>
      {/* M2 (R-A8): large notice for the first 5 seconds of a recording. */}
      {id ? <RecordingStartBanner matchId={id} /> : null}
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  screen: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
  },
  centered: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    color: t.colors.status.error,
    fontSize: t.typography.size['body-lg'],
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border.subtle,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: t.colors.background.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-md'],
  },
  timer: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.medium,
    fontVariant: ['tabular-nums'],
  },
  // The recording indicator shrinks first; the dice and Close Match never do.
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing[2],
    flexShrink: 1,
    minWidth: 0,
  },
  diceBtn: {
    flexShrink: 0,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
    backgroundColor: t.colors.accent.primary + '22',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '44',
  },
  diceBtnText: {
    fontSize: t.typography.size['body-lg'],
  },
  closeBtn: {
    flexShrink: 0,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
    backgroundColor: t.colors.status.error + '22',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: t.colors.status.error + '55',
  },
  closeBtnText: {
    color: t.colors.status.error,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },

  layoutContainer: {
    flex: 1,
  },

  toast: {
    position: 'absolute',
    bottom: 80,
    left: spacing[4],
    right: spacing[4],
    backgroundColor: t.colors.status.error,
    borderRadius: 8,
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
  },
  toastText: {
    color: '#fff',
    fontSize: t.typography.size['body-sm'],
    textAlign: 'center',
  },

  floatingRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing[2],
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[2],
    borderTopWidth: 1,
    borderTopColor: t.colors.border.subtle,
  },
  floatingBtn: {
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[4],
    backgroundColor: t.colors.background.elevated,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  floatingBtnDisabled: {
    opacity: 0.4,
  },
  floatingBtnText: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.medium,
  },
  floatingBtnTextDisabled: {
    color: t.colors.text.muted,
  },

  centreTop: {
    alignItems: 'flex-end',
    paddingHorizontal: spacing[3],
  },
  undoBtn: { flexShrink: 1, minWidth: 104 },

  // Design choice inside the Layout sheet.
  designBlock: {
    gap: spacing[2],
    marginTop: spacing[4],
    padding: spacing[4],
    backgroundColor: t.colors.background.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  designRow: { flexDirection: 'row', gap: spacing[2] },
  designBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  designBtnOn: { borderColor: t.colors.accent.primary, backgroundColor: t.colors.accent.primary + '22' },
  designBtnText: { color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'] },
  designBtnTextOn: { color: t.colors.accent.primary, fontWeight: t.typography.weight.semibold },

  // LABS — frame switch inside the Layout sheet.
  framesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    marginTop: spacing[4],
    padding: spacing[4],
    backgroundColor: t.colors.background.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  framesRowText: { flex: 1, gap: 2 },
  framesRowTitle: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },
  framesRowHint: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
  },
})
