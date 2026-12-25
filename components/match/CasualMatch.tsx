/**
 * CasualMatch — shared in-memory setup + tracker flow.
 *
 * Two phases (setup → tracking). Owns its own state and never touches the API,
 * so it works identically for the unauthenticated guest screen (SCR-019) and
 * the authenticated "casual / untracked match" route (/match/casual).
 *
 * The game in play is kept on the phone (services/casualSave.ts), so closing
 * the app or leaving does not lose it; the setup offers to go on with it.
 *
 * The host decides what "exit" means via the `onExit` callback (e.g. go back
 * to the guest home phase, or to the tabs Home for an account user). Only
 * a phone that could not keep the game asks before leaving (BR-AUTH-01).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  BackHandler,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeepAwake } from 'expo-keep-awake';
import { useTranslation } from 'react-i18next';

import { CommanderDamagePanel } from '@/components/tracker/CommanderDamagePanel';
import { HitDragLayer } from '@/components/tracker/HitDragLayer';
import { LifeCounter } from '@/components/tracker/LifeCounter';
import { PlayerDashboard } from '@/components/tracker/PlayerDashboard';
import { PoisonCounter } from '@/components/tracker/PoisonCounter';
import { TrackerLayout } from '@/components/match/TrackerLayout';
import { FrameExperimentBoundary } from '@/components/match/frameExperiment';
import { LifePicker } from '@/components/match/LifePicker';
import { LayoutPreview } from '@/components/match/LayoutPreview';
import { useGuestTracker } from '@/hooks/useGuestTracker';
import { DEFAULT_SLOT_ROTATIONS, LAYOUT_VARIANTS } from '@/hooks/useMatchSetup';
import {
  type CasualSetupChoice,
  type CasualTable,
  clearCasual,
  loadCasual,
  type SavedCasual,
  saveCasual,
} from '@/services/casualSave';
import { QUIET_REVIVE_MS } from '@/services/comeback';
import { undoLabel } from '@/services/undoLabel';
import { spacing } from '@/styles/tokens';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { GoldFill, useGoldGlow } from '@/components/ui/GoldFinish';
import type { AppTheme } from '@/styles/themes/types';

// ─── Constants ───────────────────────────────────────────────────────────────

const PLAYER_COUNT_OPTIONS = [1, 2, 3, 4] as const;
type PlayerCount = (typeof PLAYER_COUNT_OPTIONS)[number];


// ─── Setup Phase ─────────────────────────────────────────────────────────────

interface SetupProps {
  onStart: (choice: CasualSetupChoice) => void;
  /** The game kept on this phone, and what going on with it does. */
  saved: SavedCasual | null;
  onResume: () => void;
  onBack: () => void;
}

function defaultRotationsFor(variant: string): number[] {
  return [...(DEFAULT_SLOT_ROTATIONS[variant] ?? [])];
}

function CasualSetup({ onStart, saved, onResume, onBack }: SetupProps) {
  const { theme } = useTheme();
  const goldGlow = useGoldGlow();
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const [count, setCount] = useState<PlayerCount>(4);
  const [startingLife, setStartingLife] = useState(40);
  const [names, setNames] = useState(['', '', '', '']);
  const [tracksTurns, setTracksTurns] = useState(true);

  const initialVariant = LAYOUT_VARIANTS[4]?.[0] ?? '';
  const [layoutVariant, setLayoutVariant] = useState<string>(initialVariant);
  const [slotRotations, setSlotRotations] = useState<number[]>(() =>
    defaultRotationsFor(initialVariant),
  );

  const previewPlayers = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: `slot-${i}`,
        name: names[i].trim() || `P${i + 1}`,
      })),
    [count, names],
  );

  const rotationsById = useMemo(() => {
    const map: Record<string, number> = {};
    previewPlayers.forEach((p, i) => {
      map[p.id] = slotRotations[i] ?? 0;
    });
    return map;
  }, [previewPlayers, slotRotations]);

  function handleCountChange(n: PlayerCount) {
    setCount(n);
    const nextVariant = LAYOUT_VARIANTS[n]?.[0] ?? '';
    setLayoutVariant(nextVariant);
    setSlotRotations(defaultRotationsFor(nextVariant));
  }

  const handleLayoutChange = useCallback((variant: string) => {
    setLayoutVariant(variant);
    setSlotRotations(defaultRotationsFor(variant));
  }, []);

  const handleRotate = useCallback((playerId: string, degrees: number) => {
    const idx = Number.parseInt(playerId.replace('slot-', ''), 10);
    if (Number.isNaN(idx)) return;
    setSlotRotations((prev) => {
      const next = [...prev];
      next[idx] = degrees;
      return next;
    });
  }, []);

  const handleReorder = useCallback(
    (reordered: { id: string; name: string }[]) => {
      // Move the rotation attached to each slot so the seat's orientation stays put.
      setSlotRotations((prev) => {
        const next = [...prev];
        reordered.forEach((p, newIdx) => {
          const oldIdx = Number.parseInt(p.id.replace('slot-', ''), 10);
          if (!Number.isNaN(oldIdx)) next[newIdx] = prev[oldIdx] ?? 0;
        });
        return next;
      });
      // The names move with their players.
      setNames((prev) => {
        const next = [...prev];
        reordered.forEach((p, newIdx) => {
          const oldIdx = Number.parseInt(p.id.replace('slot-', ''), 10);
          if (!Number.isNaN(oldIdx)) next[newIdx] = prev[oldIdx] ?? '';
        });
        return next;
      });
    },
    [],
  );

  function handleStart() {
    onStart({ names: names.slice(0, count), startingLife, layoutVariant, slotRotations, tracksTurns });
  }

  return (
    <SafeAreaView style={styles.root} edges={['left', 'right', 'bottom']}>
      <View style={[styles.setupHeader, { paddingTop: insets.top + spacing[2] }]}>
        <Pressable
          onPress={onBack}
          style={({ pressed }) => [styles.cancelBtn, pressed && { opacity: 0.5 }]}
          hitSlop={16}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        >
          <Text style={styles.cancelText}>✕</Text>
        </Pressable>
        <Text style={styles.setupTitle}>{t('guest.newMatch')}</Text>
        <View style={styles.cancelBtn} />
      </View>

      <ScrollView
        style={styles.setupScroll}
        contentContainerStyle={styles.setupContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {saved && (
          <Pressable onPress={onResume} style={styles.resume} accessibilityRole="button">
            <View style={styles.resumeText}>
              <Text style={styles.resumeTitle}>{t('guest.resume')}</Text>
              <Text style={styles.resumeWho} numberOfLines={2}>
                {saved.participations.map((p) => `${p.name} ${p.lifeTotal}`).join(' · ')}
              </Text>
            </View>
            <Text style={styles.resumeTitle}>›</Text>
          </Pressable>
        )}
        <Text style={styles.sectionLabel}>{t('guest.players')}</Text>
        <View style={styles.pickerRow}>
          {PLAYER_COUNT_OPTIONS.map((n) => {
            const selected = count === n;
            return (
              <Pressable
                key={n}
                onPress={() => handleCountChange(n)}
                style={[styles.pickerChip, selected && styles.pickerChipSelected]}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={t('guest.nPlayers', { count: n })}
              >
                <Text style={[styles.pickerChipText, selected && styles.pickerChipTextSelected]}>
                  {n}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionLabel, styles.namesLabel]}>{t('guest.namesOptional')}</Text>
        <View style={styles.names}>
          {names.slice(0, count).map((name, i) => (
            <TextInput
              key={i}
              value={name}
              onChangeText={(text) => setNames((prev) => prev.map((n, j) => (j === i ? text : n)))}
              placeholder={t('guest.playerN', { n: i + 1 })}
              placeholderTextColor={theme.colors.text.tertiary}
              maxLength={20}
              autoCapitalize="words"
              autoCorrect={false}
              style={styles.nameInput}
              accessibilityLabel={t('guest.playerN', { n: i + 1 })}
            />
          ))}
        </View>

        <View style={styles.divider} />
        <Text style={styles.sectionLabel}>{t('guest.startingHp')}</Text>
        <LifePicker value={startingLife} onChange={setStartingLife} />

        <View style={styles.divider} />
        <Text style={styles.sectionLabel}>{t('match.turnTimersSection')}</Text>
        <View style={styles.pickerRow}>
          {([true, false] as const).map((value) => {
            const selected = tracksTurns === value;
            return (
              <Pressable
                key={String(value)}
                onPress={() => setTracksTurns(value)}
                style={[styles.pickerChip, selected && styles.pickerChipSelected]}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${t('match.turnTimersSection')}: ${t(value ? 'match.turnTimersOn' : 'match.turnTimersOff')}`}
              >
                <Text style={[styles.pickerChipText, selected && styles.pickerChipTextSelected]}>
                  {t(value ? 'match.turnTimersOn' : 'match.turnTimersOff')}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.divider} />
        <Text style={styles.sectionLabel}>{t('guest.layout')}</Text>
        <LayoutPreview
          players={previewPlayers}
          rotations={rotationsById}
          layoutVariant={layoutVariant}
          onReorder={handleReorder}
          onRotate={handleRotate}
          onLayoutChange={handleLayoutChange}
        />

        <View style={styles.scrollSpacer} />
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={handleStart}
          style={[styles.submitBtn, goldGlow]}
          accessibilityRole="button"
          accessibilityLabel={t('guest.startTrackerLabel')}
        >
          <Text style={styles.submitBtnText}>{t('guest.startTracking')}</Text>
          <GoldFill borderRadius={theme.radius.xl} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

// ─── Per-player turn timer (memory-only, mirrors useTurnTimers) ──────────────

// `enabled` false ("Turn timers: Off") keeps activeId null for good, so the
// per-second interval below is never created — not merely hidden.
function useCasualTurnTimers(initial: CasualTable | null, enabled: boolean) {
  const [elapsed, setElapsed] = useState<Record<string, number>>(initial?.elapsed ?? {});
  const [turnCounts, setTurnCounts] = useState<Record<string, number>>(initial?.turnCounts ?? {});
  // Whose turn it is, also while the clock is stopped.
  const [turnId, setTurnId] = useState<string | null>(initial?.turnId ?? null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const lastNonNullActiveIdRef = useRef<string | null>(initial?.turnId ?? null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (!enabled || !activeId) return;
    intervalRef.current = setInterval(() => {
      setElapsed((prev) => ({ ...prev, [activeId]: (prev[activeId] ?? 0) + 1 }));
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [activeId, enabled]);

  const toggle = useCallback((id: string) => {
    if (!enabled) return;
    setActiveId((prev) => {
      if (prev === id) return null;
      if (lastNonNullActiveIdRef.current !== id) {
        setTurnCounts((counts) => ({ ...counts, [id]: (counts[id] ?? 0) + 1 }));
        lastNonNullActiveIdRef.current = id;
        setTurnId(id);
      }
      return id;
    });
  }, [enabled]);

  return { elapsed, activeId, turnId, toggle, turnCounts };
}

// ─── Tracking Phase ──────────────────────────────────────────────────────────

interface TrackerProps {
  participations: ReturnType<typeof useGuestTracker>['participations'];
  layoutVariant: string;
  slotRotations: number[];
  /** "Turn timers" option from setup. Off = pure life tracker. */
  tracksTurns: boolean;
  applyLifeChange: ReturnType<typeof useGuestTracker>['applyLifeChange'];
  applyPoisonChange: ReturnType<typeof useGuestTracker>['applyPoisonChange'];
  applyCommanderDamage: ReturnType<typeof useGuestTracker>['applyCommanderDamage'];
  undoLastEvent: ReturnType<typeof useGuestTracker>['undoLastEvent'];
  nextUndo: ReturnType<typeof useGuestTracker>['nextUndo'];
  startingLife: number;
  /** The rest of a resumed game; null for a new one. */
  initial: CasualTable | null;
  /** Anything but the running clock changed, or the app is going to the background. */
  onTable: (table: CasualTable) => void;
  onPlayAgain: () => void;
  onExit: () => void;
}

function CasualTrackerView({
  participations,
  layoutVariant,
  slotRotations,
  tracksTurns,
  applyLifeChange,
  applyPoisonChange,
  applyCommanderDamage,
  undoLastEvent,
  nextUndo,
  startingLife,
  initial,
  onTable,
  onPlayAgain,
  onExit,
}: TrackerProps) {
  // Keep the device awake while the casual / guest tracker is live. Mounted
  // only in the 'tracking' phase, so this releases automatically when the
  // user exits back to setup / home.
  useKeepAwake();

  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const turnTimers = useCasualTurnTimers(initial, tracksTurns);
  const [deadIds, setDeadIds] = useState<Set<string>>(() => new Set(initial?.deadIds));
  const [cameBack, setCameBack] = useState<Set<string>>(() => new Set(initial?.cameBackIds));
  const diedAtRef = useRef(new Map<string, number>());

  const { elapsed, turnCounts, turnId } = turnTimers;
  const table: CasualTable = { deadIds: [...deadIds], cameBackIds: [...cameBack], elapsed, turnCounts, turnId };
  const tableRef = useRef(table);
  tableRef.current = table;
  useEffect(() => {
    onTable(tableRef.current);
  }, [onTable, deadIds, cameBack, turnCounts, turnId]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') onTable(tableRef.current);
    });
    return () => sub.remove();
  }, [onTable]);

  const revive = (id: string) => {
    setDeadIds((prev) => new Set([...prev].filter((d) => d !== id)));
    // Right after the tap it was a mistake; later, a comeback.
    if (Date.now() - (diedAtRef.current.get(id) ?? 0) >= QUIET_REVIVE_MS) {
      setCameBack((prev) => new Set(prev).add(id));
    }
  };

  const alive = participations.filter((p) => !deadIds.has(p.id));
  const winner = participations.length > 1 && alive.length === 1 ? alive[0] : null;
  const playAgain = () => {
    if (winner || (!undoWhat && deadIds.size === 0)) {
      onPlayAgain();
      return;
    }
    Alert.alert(t('guest.playAgain'), t('guest.playAgainAsk', { life: startingLife }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('guest.playAgain'), style: 'destructive', onPress: onPlayAgain },
    ]);
  };

  const sections = participations.map((p, idx) => {
    const enemyCommanders = participations
      .filter((other) => other.id !== p.id)
      .map((other) => ({ id: other.id, name: other.name }));

    // Commander damage is lethal at 21 from ONE commander — it does not add
    // up across commanders — so the footer shows the highest single total,
    // i.e. how close this player is to dying to commander damage.
    const cmdDamageTotal = Object.values(p.commanderDamage ?? {}).reduce(
      (max, v) => (typeof v === 'number' && v > max ? v : max),
      0,
    );

    const turnPaused = turnTimers.activeId === null && turnTimers.turnId === p.id && !deadIds.has(p.id);

    return {
      id: p.id,
      rotation: slotRotations[idx] ?? 0,
      isActive: tracksTurns && (turnTimers.activeId === p.id || turnPaused),
      content: (
        <PlayerDashboard
          playerName={p.name}
          tracksTurns={tracksTurns}
          artCrop={null}
          timerSeconds={turnTimers.elapsed[p.id] ?? 0}
          timerActive={turnTimers.activeId === p.id}
          turnPaused={turnPaused}
          cameBack={cameBack.has(p.id)}
          turnCount={turnTimers.turnCounts[p.id] ?? 0}
          onToggleTimer={() => {
            // A dead player cannot take the turn.
            if (!deadIds.has(p.id)) turnTimers.toggle(p.id);
          }}
          isDead={deadIds.has(p.id)}
          onMarkDead={() => {
            diedAtRef.current.set(p.id, Date.now());
            setDeadIds((prev) => new Set(prev).add(p.id));
          }}
          onRevive={() => revive(p.id)}
          lifeCounter={
            <LifeCounter
              lifeTotal={p.lifeTotal}
              participationId={p.id}
              onDelta={applyLifeChange}
              disabled={deadIds.has(p.id)}
            />
          }
          poisonOverlay={
            <PoisonCounter
              poisonCounters={p.poisonCounters}
              participationId={p.id}
              onDelta={applyPoisonChange}
            />
          }
          cmdDamageOverlay={
            <CommanderDamagePanel
              commanderDamage={p.commanderDamage}
              enemyCommanders={enemyCommanders}
              participationId={p.id}
              lifeTotal={p.lifeTotal}
              onDelta={applyCommanderDamage}
            />
          }
          poisonCount={p.poisonCounters}
          cmdDamageTotal={cmdDamageTotal}
        />
      ),
    };
  });

  const nameOf = (id: string) => participations.find((p) => p.id === id)?.name;
  const undoWhat = undoLabel(nextUndo, { player: nameOf, commander: nameOf, t });
  const hitPlayers = participations.map((p, idx) => ({
    id: p.id,
    name: p.name,
    life: p.lifeTotal,
    rotation: slotRotations[idx] ?? 0,
    commanders: [{ id: p.id, name: t('trackerPlus.theirCommander') }],
    commanderDamage: p.commanderDamage,
  }));

  return (
    <SafeAreaView style={styles.root} edges={['left', 'right', 'bottom']}>
      <View style={[styles.trackerHeader, { paddingTop: insets.top + spacing[1] }]}>
        <Pressable
          onPress={onExit}
          style={({ pressed }) => [styles.exitBtn, pressed && { opacity: 0.5 }]}
          hitSlop={16}
          accessibilityRole="button"
          accessibilityLabel={t('guest.exitLabel')}
        >
          <Text style={styles.exitText}>✕</Text>
        </Pressable>
        <Pressable onPress={playAgain} style={styles.againBtn} hitSlop={8} accessibilityRole="button">
          <Text style={styles.againText} numberOfLines={1}>↻ {t('guest.playAgain')}</Text>
        </Pressable>
        <Pressable
          onPress={undoLastEvent}
          disabled={!undoWhat}
          style={[styles.undoBtn, !undoWhat && { opacity: 0.4 }]}
          accessibilityRole="button"
          accessibilityLabel={undoWhat ? t('trackerPlus.undoNamed', { what: undoWhat }) : t('tracker.undoLastAction')}
        >
          <Text style={styles.undoText} numberOfLines={1}>{undoWhat ? `↩ ${undoWhat}` : '↩'}</Text>
        </Pressable>
      </View>

      {winner && (
        <View style={styles.winner}>
          <Text style={styles.winnerText} numberOfLines={1}>🏆 {t('guest.wins', { name: winner.name })}</Text>
          <Pressable onPress={onPlayAgain} style={styles.winnerBtn} accessibilityRole="button">
            <Text style={styles.winnerBtnText}>{t('guest.playAgain')}</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.trackerBody}>
        <HitDragLayer
          players={hitPlayers}
          deadIds={deadIds}
          onHit={(_attacker, victim, amount, commanderId) => {
            if (commanderId) applyCommanderDamage(victim, commanderId, amount);
            else applyLifeChange(victim, -amount);
          }}
          onSetLife={(id, life) => {
            const now = participations.find((p) => p.id === id)?.lifeTotal;
            if (now !== undefined) applyLifeChange(id, life - now);
          }}
        >
          <FrameExperimentBoundary>
            <TrackerLayout sections={sections} layoutVariant={layoutVariant} />
          </FrameExperimentBoundary>
        </HitDragLayer>
      </View>
    </SafeAreaView>
  );
}

// ─── Public component ────────────────────────────────────────────────────────

export interface CasualMatchProps {
  /** Called when the user closes the screen (from setup back button or
   *  tracker ✕ after confirming discard). The host route picks the
   *  destination — guest home phase, signed-in tabs Home, etc. */
  onExit: () => void;
  /** Go straight on with the game kept on this phone. */
  resume?: boolean;
}

export function CasualMatch({ onExit, resume = false }: CasualMatchProps) {
  const { t } = useTranslation();
  const {
    participations,
    events,
    isDirty,
    init,
    restore,
    applyLifeChange,
    applyPoisonChange,
    applyCommanderDamage,
    undoLastEvent,
    nextUndo,
  } = useGuestTracker();

  const [phase, setPhase] = useState<'loading' | 'setup' | 'tracking'>(resume ? 'loading' : 'setup');
  const [setup, setSetup] = useState<CasualSetupChoice | null>(null);
  const [initial, setInitial] = useState<CasualTable | null>(null);
  /** Changes with every game, so the tracker starts clean. */
  const [game, setGame] = useState(0);
  const [saved, setSaved] = useState<SavedCasual | null>(null);
  const [table, setTable] = useState<CasualTable | null>(null);
  const keptRef = useRef(false);

  const start = useCallback(
    (choice: CasualSetupChoice) => {
      init(choice.names, choice.startingLife);
      setSetup(choice);
      setInitial(null);
      setTable(null);
      setGame((g) => g + 1);
      setPhase('tracking');
    },
    [init],
  );

  const goOn = useCallback(
    (kept: SavedCasual) => {
      restore(kept.participations, kept.events);
      setSetup(kept.setup);
      setInitial(kept.table);
      setTable(kept.table);
      setGame((g) => g + 1);
      setPhase('tracking');
    },
    [restore],
  );

  useEffect(() => {
    let cancelled = false;
    loadCasual().then((kept) => {
      if (cancelled) return;
      setSaved(kept);
      if (!resume) return;
      if (kept) goOn(kept);
      else setPhase('setup');
    });
    return () => {
      cancelled = true;
    };
  }, [resume, goOn]);

  // Keep the game as it goes. A finished one is not offered again.
  const finished = !!table && participations.length > 1 && participations.length - table.deadIds.length <= 1;
  useEffect(() => {
    if (phase !== 'tracking' || !setup || !table) return;
    if (finished) {
      clearCasual();
      return;
    }
    if (isDirty || table.turnId || table.deadIds.length > 0) {
      keptRef.current = saveCasual({ setup, participations, events, table });
    }
  }, [phase, setup, participations, events, table, isDirty, finished]);

  const handleTrackerExit = useCallback(() => {
    if (!isDirty || keptRef.current || finished) {
      onExit();
      return;
    }
    Alert.alert(t('guest.exitTitle'), t('guest.exitAsk'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('guest.discard'), style: 'destructive', onPress: onExit },
    ]);
  }, [isDirty, finished, onExit, t]);

  // Android hardware back. In setup we exit straight to the host's onExit;
  // in tracking we re-use handleTrackerExit so the user gets the discard
  // confirmation if there's unsaved state.
  useEffect(() => {
    const handler = () => {
      if (phase === 'tracking') {
        handleTrackerExit();
      } else {
        onExit();
      }
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', handler);
    return () => sub.remove();
  }, [phase, onExit, handleTrackerExit]);

  if (phase === 'loading') return null;
  if (phase === 'setup' || !setup) {
    return <CasualSetup onStart={start} saved={saved} onResume={() => saved && goOn(saved)} onBack={onExit} />;
  }

  return (
    <CasualTrackerView
      key={game}
      participations={participations}
      layoutVariant={setup.layoutVariant}
      slotRotations={setup.slotRotations}
      tracksTurns={setup.tracksTurns}
      startingLife={setup.startingLife}
      initial={initial}
      onTable={setTable}
      onPlayAgain={() => start(setup)}
      applyLifeChange={applyLifeChange}
      applyPoisonChange={applyPoisonChange}
      applyCommanderDamage={applyCommanderDamage}
      undoLastEvent={undoLastEvent}
      nextUndo={nextUndo}
      onExit={handleTrackerExit}
    />
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const FOOTER_HEIGHT = 88;

const createStyles = (t: AppTheme) => ({
  root: {
    flex: 1,
    backgroundColor: t.colors.background.primary,
  },
  setupHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border.subtle,
  },
  setupTitle: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
    letterSpacing: t.typography.letterSpacing.wide,
    textTransform: 'uppercase' as const,
  },
  cancelBtn: {
    width: 36,
    height: 36,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  cancelText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.semibold,
  },
  setupScroll: {
    flex: 1,
  },
  setupContent: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[4],
  },
  scrollSpacer: {
    height: FOOTER_HEIGHT + spacing[4],
  },
  sectionLabel: {
    color: t.colors.text.tertiary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
    marginBottom: spacing[3],
  },
  divider: {
    height: 1,
    backgroundColor: t.colors.border.subtle,
    marginVertical: spacing[6],
  },
  pickerRow: {
    flexDirection: 'row' as const,
    gap: spacing[2],
    marginBottom: spacing[2],
  },
  pickerChip: {
    flex: 1,
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border?.default ?? '#2A2A45',
    paddingVertical: spacing[3],
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    minHeight: 52,
  },
  pickerChipSelected: {
    backgroundColor: t.colors.accent.primary,
    borderColor: t.colors.accent.primary,
  },
  pickerChipText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.semibold,
  },
  pickerChipTextSelected: {
    color: t.colors.accent.onPrimary,
  },
  footer: {
    position: 'absolute' as const,
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing[4],
    paddingBottom: spacing[8],
    paddingTop: spacing[3],
    backgroundColor: t.colors.background.primary,
    borderTopWidth: 1,
    borderTopColor: t.colors.border.subtle,
  },
  submitBtn: {
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.xl,
    height: 52,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  submitBtnText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 0.5,
  },
  trackerHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border.subtle,
  },
  againBtn: { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: spacing[3] },
  againText: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  winner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    backgroundColor: t.colors.background.elevated,
  },
  winnerText: {
    flex: 1,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  winnerBtn: {
    minHeight: 44,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[4],
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.accent.primary,
  },
  winnerBtnText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.bold,
  },
  resume: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    marginBottom: spacing[6],
    padding: spacing[4],
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.accent.primary,
    backgroundColor: t.colors.background.surface,
  },
  resumeText: { flex: 1, gap: 2 },
  resumeTitle: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  resumeWho: { color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'] },
  namesLabel: { marginTop: spacing[4] },
  names: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing[2] },
  nameInput: {
    flexGrow: 1,
    flexBasis: '45%' as const,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: spacing[3],
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.surface,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
  },
  exitBtn: {
    width: 36,
    height: 36,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  exitText: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['heading-md'],
  },
  undoBtn: {
    minWidth: 44,
    maxWidth: 170,
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  undoText: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-sm'],
  },
  trackerBody: {
    flex: 1,
  },
});
