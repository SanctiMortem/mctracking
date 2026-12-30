/**
 * How combat damage looks on the table (Labs "Combat damage display", Gabo 2026-12-12): 'calm' by default —
 * theme-gold frames, quiet badges and a damage number that floats up and fades on each card or player hit;
 * 'classic' — the red frames and badges from before. The combat table (CombatPanel) is the lasting record
 * in both. Hits come from the engine's dealt lines: only damage dealt while this table is open floats, once.
 */
import { createContext, memo, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Text } from 'react-native';

import type { TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { snapshotOf } from '@/rules/engine/live';
import { GOLDFISH } from '@/rules/state/overlay';
import { getCombatDamageDisplay, type CombatDamageDisplay } from '@/services/labs/combatDisplay';
import type { BoardShowMode } from '@/services/labs/boardShow';

import { tableStyles } from './Sheet';
import { createTold } from './told';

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
/** The hits of now: a card hears of its own only, not of every "−3" on the table. */
export const DamageHits = createTold<Hits>(new Map());
/** What just hit this card or `seat:N`; drawn again only when that changes. */
export const useHit = (id: string): { n: number; key: string } | null => DamageHits.useTold((hits) => hits.get(id) ?? null);
/** Every hit of now (the players' row). */
export const useHits = (): Hits => DamageHits.useTold((hits) => hits);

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

/**
 * The numbers over the table. It keeps them itself, so when they come and when they go what was hit is drawn, not the
 * table inside. `show`: what the live show says itself (a player's damage) is not said twice; `said`: nor a creature's,
 * when the show has all of it. (Asked as the hits are drawn: by then the show has heard of the same step.)
 */
export function FloatingHits({ state, on, show, said, children }: { state: TableState; on: boolean; show: BoardShowMode; said: () => ReadonlyMap<string, number>; children: ReactNode }) {
  const all = useDamageHits(state, on);
  const hits = useMemo(() => {
    if (show === 'off' || !all.size) return all;
    const told = said();
    return new Map([...all].filter(([k, h]) => (k.startsWith('seat:') ? show !== 'all' && k !== 'seat:0' : told.get(k) !== h.n)));
  }, [all, show, said]);
  return <DamageHits.Provider value={hits}>{children}</DamageHits.Provider>;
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
