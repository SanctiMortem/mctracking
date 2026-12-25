/**
 * HitDragLayer — drag from your frame to another player's to hit them.
 *
 * Wraps the frames of any live tracker. Each frame is a `HitCell` with its own
 * pan, so other players can keep tapping while one drags, and a tap or a hold
 * on a life total works as before (the pan needs 24 points of movement). While
 * dragging, an arrow follows the finger and the frame under it lights up;
 * letting go on a living opponent opens the number pad, anywhere else nothing.
 *
 * It also shows the pad that sets a life total by number (hold the total to
 * open it, `useLifePad`), for the same reason: a frame is too small for it.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { arrowPaths, targetAt, type HitPlayer, type Rect } from '@/services/hitDrag';
import { hitTipSeen, loadHitDragEnabled, markHitTipSeen } from '@/services/trackerDesign';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { HitPad } from './HitPad';
import { LifePad } from './LifePad';

type Point = { x: number; y: number };

interface CellHandlers {
  register: (id: string, view: View | null) => void;
  setBlocked: (id: string, blocked: boolean) => void;
  begin: (id: string, at: Point) => void;
  move: (at: Point) => void;
  end: (id: string) => void;
  cancel: (id: string) => void;
}

const LayerContext = createContext<CellHandlers | null>(null);
const LifePadContext = createContext<((id: string) => void) | null>(null);
const CellContext = createContext<((blocked: boolean) => void) | null>(null);

/** Opens the number pad for a player's life total; null where there is none. */
export const useLifePad = () => useContext(LifePadContext);

/** While `blocked`, no hit starts from this frame (an open overlay scrolls instead). */
export function useBlockHitDrag(blocked: boolean) {
  const setBlocked = useContext(CellContext);
  useEffect(() => {
    if (!setBlocked || !blocked) return;
    setBlocked(true);
    return () => setBlocked(false);
  }, [setBlocked, blocked]);
}

export function HitCell({ id, flex, children }: { id: string; flex: number; children: React.ReactNode }) {
  const layer = useContext(LayerContext);
  const layerRef = useRef(layer);
  layerRef.current = layer;
  const active = layer !== null;

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(active)
        .maxPointers(1)
        .minDistance(24)
        .runOnJS(true)
        .onStart((e) => layerRef.current?.begin(id, { x: e.x, y: e.y }))
        .onUpdate((e) => layerRef.current?.move({ x: e.x, y: e.y }))
        .onEnd(() => layerRef.current?.end(id))
        .onFinalize(() => layerRef.current?.cancel(id)),
    [id, active],
  );
  const setBlocked = useCallback((b: boolean) => layerRef.current?.setBlocked(id, b), [id]);
  const ref = useCallback((view: View | null) => layerRef.current?.register(id, view), [id]);

  return (
    <CellContext.Provider value={setBlocked}>
      <GestureDetector gesture={pan}>
        <View ref={ref} collapsable={false} style={{ flex, minWidth: 0, minHeight: 0 }}>
          {children}
        </View>
      </GestureDetector>
    </CellContext.Provider>
  );
}

export interface HitDragLayerProps {
  players: HitPlayer[];
  deadIds: ReadonlySet<string>;
  /** `commanderId` null = ordinary damage. */
  onHit: (attackerId: string, victimId: string, amount: number, commanderId: string | null) => void;
  /** A life total typed in. */
  onSetLife: (id: string, life: number) => void;
  children: React.ReactNode;
}

type Drag = { from: string; start: Point; at: Point; over: string | null; overRect: Rect | null };

export function HitDragLayer({ players, deadIds, onHit, onSetLife, children }: HitDragLayerProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);

  const containerRef = useRef<View>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const viewsRef = useRef(new Map<string, View>());
  const rectsRef = useRef(new Map<string, Rect>());
  const blockedRef = useRef(new Set<string>());
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [pad, setPad] = useState<{ from: string; to: string } | null>(null);
  const [lifePadFor, setLifePadFor] = useState<string | null>(null);
  const deadRef = useRef(deadIds);
  deadRef.current = deadIds;

  const [dragOn, setDragOn] = useState(true);
  useEffect(() => {
    let cancelled = false;
    loadHitDragEnabled().then((on) => {
      if (!cancelled) setDragOn(on);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [tip, setTip] = useState(false);
  useEffect(() => {
    let cancelled = false;
    hitTipSeen().then((seen) => {
      if (!cancelled) setTip(!seen);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const dismissTip = useCallback(() => {
    setTip(false);
    void markHitTipSeen();
  }, []);

  const measure = useCallback(() => {
    containerRef.current?.measureInWindow((cx, cy) => {
      for (const [id, view] of viewsRef.current) {
        view.measureInWindow((x, y, w, h) => rectsRef.current.set(id, { x: x - cx, y: y - cy, w, h }));
      }
    });
  }, []);

  const handlers = useMemo<CellHandlers>(() => {
    const set = (next: Drag | null) => {
      dragRef.current = next;
      setDrag(next);
    };
    /** A point in the attacker's frame → a point in this layer. */
    const place = (from: string, p: Point): Point => {
      const r = rectsRef.current.get(from);
      return { x: (r?.x ?? 0) + p.x, y: (r?.y ?? 0) + p.y };
    };
    return {
      register: (id, view) => {
        if (view) viewsRef.current.set(id, view);
        else {
          viewsRef.current.delete(id);
          rectsRef.current.delete(id);
        }
      },
      setBlocked: (id, blocked) => {
        if (blocked) blockedRef.current.add(id);
        else blockedRef.current.delete(id);
      },
      begin: (id, p) => {
        if (dragRef.current || deadRef.current.has(id) || blockedRef.current.has(id)) return;
        measure();
        const at = place(id, p);
        set({ from: id, start: at, at, over: null, overRect: null });
      },
      move: (p) => {
        const d = dragRef.current;
        if (!d) return;
        const at = place(d.from, p);
        const over = targetAt(rectsRef.current, at, d.from, deadRef.current);
        set({ ...d, at, over, overRect: over ? rectsRef.current.get(over) ?? null : null });
      },
      end: (id) => {
        const d = dragRef.current;
        if (d?.from === id && d.over) setPad({ from: d.from, to: d.over });
      },
      cancel: (id) => {
        if (dragRef.current?.from === id) set(null);
      },
    };
  }, [measure]);

  const byId = (id: string | undefined) => players.find((p) => p.id === id);
  const attacker = byId(pad?.from);
  const victim = byId(pad?.to);
  const paths = drag ? arrowPaths(drag.start, drag.at) : null;
  const canHit = dragOn && players.length > 1;
  const lifePlayer = byId(lifePadFor ?? undefined);

  return (
    <LayerContext.Provider value={canHit ? handlers : null}>
      <View
        ref={containerRef}
        collapsable={false}
        style={styles.fill}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          setSize({ w: width, h: height });
          measure();
        }}
      >
        <LifePadContext.Provider value={setLifePadFor}>{children}</LifePadContext.Provider>

        {drag && paths && (
          <View style={styles.overlay} pointerEvents="none">
            {drag.overRect && (
              <View
                style={[
                  styles.target,
                  { left: drag.overRect.x, top: drag.overRect.y, width: drag.overRect.w, height: drag.overRect.h },
                ]}
              />
            )}
            <Svg width={size.w} height={size.h} style={styles.overlay}>
              <Path d={paths.line} stroke={theme.colors.background.primary} strokeWidth={14} fill="none" strokeLinecap="round" opacity={0.6} />
              <Path d={paths.line} stroke={theme.colors.accent.primary} strokeWidth={8} fill="none" strokeLinecap="round" />
              <Path d={paths.head} fill={theme.colors.accent.primary} />
            </Svg>
          </View>
        )}

        {canHit && tip && !drag && !pad && (
          <Pressable onPress={dismissTip} style={styles.tip} accessibilityRole="button">
            <Text style={styles.tipText}>{t('trackerPlus.hitTip')}</Text>
            <Text style={styles.tipOk}>{t('trackerPlus.gotIt')}</Text>
          </Pressable>
        )}

        {attacker && victim && !deadIds.has(victim.id) && (
          <HitPad
            attacker={attacker}
            victim={victim}
            bounds={size}
            onCancel={() => setPad(null)}
            onHit={(amount, commanderId) => {
              setPad(null);
              if (tip) dismissTip();
              onHit(attacker.id, victim.id, amount, commanderId);
            }}
          />
        )}

        {lifePlayer && !deadIds.has(lifePlayer.id) && (
          <LifePad
            key={lifePlayer.id}
            player={lifePlayer}
            bounds={size}
            onCancel={() => setLifePadFor(null)}
            onSet={(life) => {
              setLifePadFor(null);
              onSetLife(lifePlayer.id, life);
            }}
          />
        )}
      </View>
    </LayerContext.Provider>
  );
}

const createStyles = (t: AppTheme) => ({
  fill: { flex: 1 },
  overlay: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 },
  target: {
    position: 'absolute' as const,
    borderWidth: 3,
    borderColor: t.colors.accent.primary,
    borderRadius: 8,
    backgroundColor: t.colors.accent.primary + '22',
  },
  tip: {
    position: 'absolute' as const,
    left: spacing[3],
    right: spacing[3],
    bottom: spacing[3],
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[4],
    borderRadius: 10,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '88',
    backgroundColor: t.colors.background.elevated,
  },
  tipText: {
    flex: 1,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
  },
  tipOk: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
});
