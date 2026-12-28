/**
 * How combat damage looks on the table (Labs "Combat damage display", Gabo 2026-12-12): 'calm' by default —
 * theme-gold frames, quiet badges and a damage number that floats up and fades on each card or player hit;
 * 'classic' — the red frames and badges from before. The combat table (CombatPanel) is the lasting record
 * in both. Hits come from the engine's dealt lines: only damage dealt while this table is open floats, once.
 */
import { createContext, memo, type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Text } from 'react-native';

import type { TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { snapshotOf } from '@/rules/engine/live';
import { GOLDFISH } from '@/rules/state/overlay';
import { getCombatDamageDisplay, type CombatDamageDisplay } from '@/services/labs/combatDisplay';

import { tableStyles } from './Sheet';

export const CombatLook = createContext<CombatDamageDisplay>('calm');
export const useCombatLook = () => useContext(CombatLook);

/** The Labs choice, read once when the table opens. */
export function useCombatLookSetting(): CombatDamageDisplay {
  const [look, setLook] = useState<CombatDamageDisplay>('calm');
  useEffect(() => {
    let live = true;
    getCombatDamageDisplay().then((l) => live && setLook(l)).catch(() => {});
    return () => { live = false; };
  }, []);
  return look;
}

/** What was just hit: a card's iid or `seat:N` → the damage and a key unique to that hit. */
export type Hits = Map<string, { n: number; key: string }>;
/** The hits of now, and who asked to be told: a card hears of its own only, not of every "−3" on the table. */
interface HitBoard { now: Hits; tell: Set<() => void>; listen: (f: () => void) => () => void }
function hitBoard(now: Hits): HitBoard {
  const tell = new Set<() => void>();
  return { now, tell, listen: (f) => { tell.add(f); return () => { tell.delete(f); }; } };
}
const HitBoards = createContext<HitBoard>(hitBoard(new Map()));
function HitsProvider({ value, children }: { value: Hits; children: ReactNode }) {
  const [board] = useState(() => hitBoard(value));
  // (Before the screen shows this draw: a number comes up, and goes, together with what else changed.)
  useLayoutEffect(() => {
    if (board.now === value) return;
    board.now = value;
    for (const f of [...board.tell]) f();
  }, [board, value]);
  return <HitBoards.Provider value={board}>{children}</HitBoards.Provider>;
}
export const DamageHits = { Provider: HitsProvider };
/** What just hit this card or `seat:N`; drawn again only when that changes. */
export function useHit(id: string): { n: number; key: string } | null {
  const board = useContext(HitBoards);
  return useSyncExternalStore(board.listen, () => board.now.get(id) ?? null);
}
/** Every hit of now (the players' row). */
export function useHits(): Hits {
  const board = useContext(HitBoards);
  return useSyncExternalStore(board.listen, () => board.now);
}

/** The hits in dealt lines past the first `from` (pure). */
export function hitsOf(state: TableState, from: number): { hits: Hits; count: number } {
  const snap = snapshotOf(state);
  const done = snap?.overlay.combat ?? snap?.overlay.lastCombat ?? null;
  const dealt = done?.dealt ?? [];
  const hits: Hits = new Map();
  dealt.slice(from).forEach((l, i) => {
    const id = 'seat' in l.to ? (l.to.seat === GOLDFISH ? null : `seat:${l.to.seat}`) : l.to.iid;
    if (!id || l.amount <= 0) return;
    const was = hits.get(id);
    hits.set(id, { n: (was?.n ?? 0) + l.amount, key: `${state.turn}:${done?.attackingSeat}:${from + i}` });
  });
  return { hits, count: dealt.length };
}

const FLOAT_MS = 1600;

/** Hits to float right now: new dealt lines since the table opened, cleared after the float. */
export function useDamageHits(state: TableState, on: boolean): Hits {
  const seen = useRef<{ id: string; count: number } | null>(null);
  const [hits, setHits] = useState<Hits>(new Map());
  const snap = snapshotOf(state);
  const done = snap?.overlay.combat ?? snap?.overlay.lastCombat ?? null;
  const count = done?.dealt?.length ?? 0;
  const id = done ? `${state.turn}:${done.attackingSeat}` : '';
  useEffect(() => {
    const was = seen.current;
    seen.current = { id, count };
    // The first look (the table just opened) floats nothing; a new combat counts from its first line.
    if (!on || !was) return;
    const from = was.id === id ? was.count : 0;
    if (count <= from) return;
    const next = hitsOf(state, from).hits;
    if (!next.size) return;
    setHits(next);
    const t = setTimeout(() => setHits(new Map()), FLOAT_MS + 100);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, count, on]);
  return hits;
}

/** "−3" rising and fading over what was hit. */
export const HitFloat = memo(function HitFloat({ n, size = 16 }: { n: number; size?: number }) {
  const styles = useThemedStyles(createStyles);
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: FLOAT_MS, useNativeDriver: true }).start();
  }, [t]);
  const opacity = t.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] });
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [4, -size * 1.4] });
  return (
    <Animated.View pointerEvents="none" style={[styles.float, { opacity, transform: [{ translateY }] }]} testID="hit-float">
      <Text style={[styles.floatText, { fontSize: size }]}>{`−${n}`}</Text>
    </Animated.View>
  );
});

const createStyles = tableStyles((T) => ({
  float: { position: 'absolute' as const, left: 0, right: 0, top: '30%' as const, alignItems: 'center' as const },
  floatText: { fontFamily: T.fontNumber, color: T.accent, textShadowColor: T.bg, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
}));
