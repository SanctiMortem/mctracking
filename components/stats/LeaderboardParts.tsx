/**
 * The Stats page as a leaderboard (the owner's pick of 2026-12-27, "the podium, reborn", decks first): its parts.
 *
 *   Headline        the pod's numbers in one band
 *   LensSwitch      Decks · Players · Commanders
 *   Podium          the best three on dark steps capped in gold, silver and bronze (PodiumMetal.tsx), the crown on first
 *   ChaseRow        a ranking row filled as far as its win rate
 *   FactCard/Pager  "Did you know": a big number and one sentence (didYouKnow.ts). A pager holds the facts about one thing
 *                   (decks, players, the games), one card across the page, swiped by hand, never by itself
 *   RaceChart       win rates as bars
 *   VsExpectedChart players' wins above or below what was expected, either side of a line
 *   Medallions      the top players in a row
 *   BoldTiles       Leaderboards and Matchup
 *
 * No colour identity anywhere (the owner: "the color identity is no bueno"). Bars grow once as the page opens, unless the
 * phone asks for less motion. Everything is drawn from what the page already loads.
 */
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Image, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, Text, View } from 'react-native';

import { PlayerAvatar } from '@/components/pod/PlayerAvatar';
import { imageSource } from '@/components/ui/imageSource';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import type { Fact } from './didYouKnow';
import { BRONZE, Crown, FRAME, FrameMetal, metalOf, RIM, SILVER, STEP_H, StepMetal } from './PodiumMetal';

export const medalColor = (rank: number, gold: string) => (rank === 1 ? gold : rank === 2 ? SILVER : rank === 3 ? BRONZE : gold);

/** 0 → 1 once, as the page opens (1 at once with reduced motion). */
function useGrow(delay = 0) {
  const calm = useReduceMotion();
  const v = useRef(new Animated.Value(calm ? 1 : 0)).current;
  useEffect(() => {
    if (calm) { v.setValue(1); return; }
    const a = Animated.timing(v, { toValue: 1, duration: 650, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [calm, delay, v]);
  return v;
}

// ─── Headline ──────────────────────────────────────────────────────────

export function Headline({ items }: { items: { value: string; label: string }[] }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.headline} testID="stats-headline">
      {items.map((it, i) => (
        <View key={it.label} style={[styles.headCell, i > 0 && styles.headCellLine, it.value.length > 5 && styles.headCellWide]}>
          <Text style={styles.headValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{it.value}</Text>
          <Text style={styles.headLabel} numberOfLines={1}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

// ─── Lens switch ───────────────────────────────────────────────────────

export function LensSwitch<K extends string>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.lens} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.lensTab, on && styles.lensTabOn]} testID={`lens-${o.key}`}>
            <Text style={[styles.lensText, on && styles.lensTextOn]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ─── Podium ────────────────────────────────────────────────────────────

export interface PodiumEntry {
  id: string;
  name: string;
  /** Under the name: a deck's owner or commander, a player's most played commander. */
  sub?: string | null;
  /** Commander art; without it a player's initial stands there. */
  art?: string | null;
  pct: number | null;
  /** "6 of 12 won". */
  record: string;
}

function PodiumColumn({ entry, rank, onPress }: { entry: PodiumEntry | undefined; rank: 1 | 2 | 3; onPress?: (id: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const rise = useGrow(rank === 1 ? 120 : rank === 2 ? 0 : 60);
  const first = rank === 1, column = first ? styles.podColFirst : styles.podCol;
  if (!entry) return <View style={column} />;
  const frame = FRAME[rank], height = STEP_H[rank];
  return (
    <Pressable onPress={() => onPress?.(entry.id)} accessibilityRole="button" accessibilityLabel={`${rank}. ${entry.name}, ${entry.pct ?? '—'}%, ${entry.record}`} style={({ pressed }) => [column, pressed && styles.pressed]} testID={`podium-${rank}`}>
      {first ? <Crown /> : <View style={styles.crownGap} />}
      <View style={[styles.podFrame, first && styles.podBloom, frame]}>
        {entry.art ? <Image source={imageSource(entry.art)} style={styles.podArt} resizeMode="cover" /> : <View style={styles.podAvatar}><PlayerAvatar name={entry.name} size={Math.round(frame.width * 0.56)} /></View>}
        <FrameMetal place={rank} />
      </View>
      <Text style={[styles.podName, first && styles.podNameFirst, !entry.sub && styles.podNameAlone]} numberOfLines={2}>{entry.name}</Text>
      {entry.sub ? <Text style={styles.podSub} numberOfLines={1}>{entry.sub}</Text> : null}
      <Animated.View style={[styles.podStep, { height, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] }]}>
        <StepMetal place={rank} />
        <Text style={[styles.podPct, first && styles.podPctFirst, styles[`metal${rank}`]]} numberOfLines={1}>{entry.pct === null ? '—' : `${Math.round(entry.pct)}%`}</Text>
        <Text style={styles.podRecord} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{entry.record}</Text>
      </Animated.View>
    </Pressable>
  );
}

/** `entries`: best first. Drawn second, first, third. */
export function Podium({ entries, onPress }: { entries: PodiumEntry[]; onPress?: (id: string) => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.podium} testID="stats-podium">
      <PodiumColumn entry={entries[1]} rank={2} onPress={onPress} />
      <PodiumColumn entry={entries[0]} rank={1} onPress={onPress} />
      <PodiumColumn entry={entries[2]} rank={3} onPress={onPress} />
    </View>
  );
}

// ─── Chase row ─────────────────────────────────────────────────────────

export function ChaseRow({ rank, name, sub, art, avatar, pct, record, dim, onPress }: {
  rank: number | null;
  name: string;
  sub?: string | null;
  art?: string | null;
  /** A player: their initial instead of art. */
  avatar?: boolean;
  pct: number | null;
  record: string;
  /** Unranked: its number is not a place. */
  dim?: boolean;
  onPress?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const grow = useGrow(Math.min(400, (rank ?? 6) * 40));
  const medal = rank && rank <= 3 ? medalColor(rank, styles.gold.color as string) : null;
  const share = Math.max(0, Math.min(1, (pct ?? 0) / 100));
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${rank ?? ''} ${name}, ${pct ?? '—'}%, ${record}`} style={({ pressed }) => [styles.chase, pressed && styles.pressed]} testID="chase-row">
      {/* The row itself is the bar: filled from the left as far as the win rate. */}
      <Animated.View pointerEvents="none" style={[styles.chaseFill, medal ? { backgroundColor: medal, opacity: 0.16 } : null, { width: `${share * 100}%`, transform: [{ scaleX: grow }] }]} />
      <Text style={[styles.chaseRank, medal ? { color: medal } : null]}>{rank ?? '–'}</Text>
      {avatar ? <PlayerAvatar name={name} size={36} /> : (
        <View style={styles.chaseArt}>{art ? <Image source={imageSource(art)} style={styles.fill} resizeMode="cover" /> : null}</View>
      )}
      <View style={styles.chaseWords}>
        <Text style={styles.chaseName} numberOfLines={1}>{name}</Text>
        {sub ? <Text style={styles.chaseSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <View style={styles.chaseNums}>
        <Text style={[styles.chasePct, dim && styles.dim, medal ? { color: medal } : null]}>{pct === null ? '—' : `${Math.round(pct)}%`}</Text>
        <Text style={styles.chaseRecord}>{record}</Text>
      </View>
    </Pressable>
  );
}

// ─── Did you know ──────────────────────────────────────────────────────

/** Gold for what the page crowns; every other fact is plain: a number and a sentence, no traffic lights. */
const toneColor = (t: AppTheme, tone: Fact['tone']) => (tone === 'gold' ? t.colors.accent.primary : t.colors.text.primary);

/** One fact across the page. */
export const FactCard = memo(function FactCard({ fact, label, width }: { fact: Fact; label: string; width?: number }) {
  const styles = useThemedStyles(createStyles);
  const value = useThemedStyles((t: AppTheme) => ({ c: { color: toneColor(t, fact.tone) } })).c.color as string;
  return (
    <View style={[styles.fact, width ? { width } : null]} testID="fact-card" accessible accessibilityLabel={`${label} ${fact.value}. ${fact.name ?? ''} ${fact.text}`}>
      <Text style={[styles.factValue, { color: value }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{fact.value}</Text>
      <View style={styles.factWords}>
        <Text style={styles.factLabel}>{label}</Text>
        <Text style={styles.factText} numberOfLines={3}>{fact.name ? <Text style={styles.factName}>{fact.name} </Text> : null}{fact.text}</Text>
      </View>
    </View>
  );
});

const FACT_GAP = 8;
const PIPS_UP_TO = 6;

/**
 * The facts about one thing, under the section they talk about: one card across the page, the next a swipe away. It never
 * turns by itself. Only the card on screen and its neighbour are drawn (the old strip drew every fact at once).
 */
export const FactPager = memo(function FactPager({ facts, label, about, hint, testID }: { facts: Fact[]; label: string; /** "About the decks", read aloud. */ about: string; hint: string; testID: string }) {
  const styles = useThemedStyles(createStyles);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => { const w = Math.round(e.nativeEvent.layout.width); setWidth((p) => (Math.abs(p - w) < 1 ? p : w)); }, []);
  const onEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    const i = Math.max(0, Math.min(facts.length - 1, Math.round(e.nativeEvent.contentOffset.x / (width + FACT_GAP))));
    setAt((p) => (p === i ? p : i));
  }, [width, facts.length]);
  const renderItem = useCallback(({ item }: { item: Fact }) => <FactCard fact={item} label={label} width={width} />, [label, width]);
  const getItemLayout = useCallback((_: unknown, index: number) => ({ length: width + FACT_GAP, offset: (width + FACT_GAP) * index, index }), [width]);
  if (!facts.length) return null;
  const shown = Math.min(at, facts.length - 1);
  return (
    <View testID={testID} onLayout={onLayout} accessibilityLabel={about}>
      {facts.length === 1 || !width ? <FactCard fact={facts[0]} label={label} /> : (
        <FlatList
          horizontal data={facts} keyExtractor={factKey} renderItem={renderItem} getItemLayout={getItemLayout}
          style={styles.pagerOuter} contentContainerStyle={styles.pager} ItemSeparatorComponent={FactGap}
          snapToInterval={width + FACT_GAP} snapToAlignment="start" decelerationRate="fast" disableIntervalMomentum
          showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onEnd} onScrollEndDrag={onEnd}
          initialNumToRender={2} maxToRenderPerBatch={2} windowSize={3} accessibilityHint={hint}
        />
      )}
      {facts.length > 1 ? (
        <View style={styles.pagerFoot}>
          <View style={styles.pips}>{facts.length <= PIPS_UP_TO ? facts.map((f, i) => <View key={f.key} style={[styles.pip, i === shown && styles.pipOn]} />) : null}</View>
          <Text style={styles.pagerCount} testID={`${testID}-count`}>{`${shown + 1} / ${facts.length}`}</Text>
        </View>
      ) : null}
    </View>
  );
});
const factKey = (f: Fact) => f.key;
function FactGap() { return <View style={{ width: FACT_GAP }} />; }

// ─── Charts ────────────────────────────────────────────────────────────

function RaceBar({ label, pct, rank, max }: { label: string; pct: number; rank: number; max: number }) {
  const styles = useThemedStyles(createStyles);
  const grow = useGrow(rank * 50);
  const color = medalColor(rank, styles.gold.color as string);
  return (
    <View style={styles.raceRow}>
      <Text style={styles.raceLabel} numberOfLines={1}>{label}</Text>
      <View style={styles.raceTrack}>
        <Animated.View style={[styles.raceBar, { width: `${Math.max(2, (pct / max) * 100)}%`, backgroundColor: rank <= 3 ? color : (styles.barRest.backgroundColor as string), transform: [{ scaleX: grow }] }]} />
      </View>
      <Text style={[styles.racePct, rank === 1 && styles.gold]}>{`${Math.round(pct)}%`}</Text>
    </View>
  );
}

/** Win rates as bars, best first. The scale ends at the next ten above the best. */
export const RaceChart = memo(function RaceChart({ title, note, rows }: { title: string; note: string; rows: { key: string; label: string; pct: number }[] }) {
  const styles = useThemedStyles(createStyles);
  if (rows.length < 2) return null;
  const max = Math.max(10, Math.ceil(Math.max(...rows.map((r) => r.pct)) / 10) * 10);
  return (
    <View style={styles.chart} testID="race-chart">
      <View style={styles.chartHead}><Text style={styles.chartTitle}>{title}</Text><Text style={styles.chartNote}>{note}</Text></View>
      {rows.map((r, i) => <RaceBar key={r.key} label={r.label} pct={r.pct} rank={i + 1} max={max} />)}
    </View>
  );
});

const VS_H = 46;
function VsColumn({ name, n, max, order }: { name: string; n: number; max: number; order: number }) {
  const styles = useThemedStyles(createStyles);
  const grow = useGrow(order * 50);
  const h = Math.max(2, (Math.abs(n) / max) * VS_H);
  const up = n >= 0;
  return (
    <View style={styles.vsCol}>
      <View style={styles.vsHalf}>
        {up ? <><Text style={[styles.vsNum, styles.good]}>{`+${Math.abs(n).toFixed(1)}`}</Text><Animated.View style={[styles.vsBar, styles.goodBg, { height: h, transform: [{ translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [h / 2, 0] }) }, { scaleY: grow }] }]} /></> : null}
      </View>
      <View style={styles.vsLine} />
      <View style={[styles.vsHalf, styles.vsDown]}>
        {!up ? <><Animated.View style={[styles.vsBar, styles.badBg, { height: h, transform: [{ translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [-h / 2, 0] }) }, { scaleY: grow }] }]} /><Text style={[styles.vsNum, styles.bad]}>{`−${Math.abs(n).toFixed(1)}`}</Text></> : null}
      </View>
      <Text style={styles.vsName} numberOfLines={1}>{name}</Text>
    </View>
  );
}

/** Players' wins above (green) or below (red) what their pods' sizes would give, either side of a line. */
export const VsExpectedChart = memo(function VsExpectedChart({ title, note, rows }: { title: string; note: string; rows: { key: string; name: string; n: number }[] }) {
  const styles = useThemedStyles(createStyles);
  if (rows.length < 2) return null;
  const max = Math.max(0.5, ...rows.map((r) => Math.abs(r.n)));
  return (
    <View style={styles.chart} testID="vs-chart">
      <View style={styles.chartHead}><Text style={styles.chartTitle}>{title}</Text><Text style={styles.chartNote}>{note}</Text></View>
      <View style={styles.vsRow}>{rows.slice(0, 8).map((r, i) => <VsColumn key={r.key} name={r.name} n={r.n} max={max} order={i} />)}</View>
    </View>
  );
});

// ─── Players, in a row ─────────────────────────────────────────────────

export function Medallions({ players, onPress }: { players: { id: string; name: string; pct: number | null; rank: number }[]; onPress?: (id: string) => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.medals} testID="player-medallions">
      {players.map((p) => {
        const medal = p.rank <= 3 ? medalColor(p.rank, styles.gold.color as string) : null;
        return (
          <Pressable key={p.id} onPress={() => onPress?.(p.id)} accessibilityRole="button" accessibilityLabel={`${p.rank}. ${p.name}, ${p.pct ?? '—'}%`} style={({ pressed }) => [styles.medal, pressed && styles.pressed]}>
            <View>
              <PlayerAvatar name={p.name} size={42} />
              <View style={[styles.medalBadge, medal ? { backgroundColor: medal } : null]}><Text style={[styles.medalBadgeText, !medal && styles.medalBadgeRest]}>{p.rank}</Text></View>
            </View>
            <Text style={styles.medalName} numberOfLines={1}>{p.name}</Text>
            <Text style={[styles.medalPct, medal ? { color: medal } : null]}>{p.pct === null ? '—' : `${Math.round(p.pct)}%`}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ─── Tiles ─────────────────────────────────────────────────────────────

export function BoldTiles({ tiles }: { tiles: { key: string; title: string; sub: string; gold?: boolean; onPress: () => void }[] }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.tiles}>
      {tiles.map((x) => (
        <Pressable key={x.key} onPress={x.onPress} accessibilityRole="button" accessibilityLabel={`${x.title}. ${x.sub}`} style={({ pressed }) => [styles.bold, x.gold && styles.boldGold, pressed && styles.pressed]} testID={`tile-${x.key}`}>
          <Text style={[styles.boldTitle, x.gold && styles.boldOnGold]} numberOfLines={1}>{x.title}</Text>
          <Text style={[styles.boldSub, x.gold && styles.boldOnGold]} numberOfLines={2}>{x.sub}</Text>
          <Text style={[styles.boldArrow, x.gold && styles.boldOnGold]}>›</Text>
        </Pressable>
      ))}
    </View>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => {
  const serif = t.typography.fontFamily.headline;
  const body = t.typography.fontFamily.body;
  const medium = t.typography.fontFamily.bodyMedium;
  return {
    fill: { width: '100%' as const, height: '100%' as const },
    pressed: { opacity: 0.75 },
    gold: { color: t.colors.accent.primary },
    good: { color: t.colors.status.success },
    bad: { color: t.colors.status.error },
    goodBg: { backgroundColor: t.colors.status.success },
    badBg: { backgroundColor: t.colors.status.error },
    dim: { color: t.colors.text.muted },
    barRest: { backgroundColor: t.colors.text.secondary },

    headline: { flexDirection: 'row' as const, backgroundColor: t.colors.background.surface, borderRadius: 8, paddingVertical: spacing[2] },
    headCell: { flex: 1, alignItems: 'center' as const, paddingHorizontal: 4 },
    headCellLine: { borderLeftWidth: 1, borderLeftColor: t.colors.border.default },
    // (A long value, the time played, gets more of the band.)
    headCellWide: { flex: 1.7 },
    headValue: { fontFamily: serif, fontSize: 20, lineHeight: 26, color: t.colors.text.primary },
    headLabel: { fontFamily: body, fontSize: 11, lineHeight: 14, color: t.colors.text.muted },

    lens: { flexDirection: 'row' as const, backgroundColor: t.colors.background.surface, borderRadius: 8, padding: 3, gap: 3 },
    lensTab: { flex: 1, minHeight: 40, borderRadius: 6, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 4 },
    lensTabOn: { backgroundColor: t.colors.accent.primary },
    lensText: { fontFamily: medium, fontSize: 13, color: t.colors.text.muted },
    lensTextOn: { color: t.colors.accent.onPrimary },

    // (Clipped at its bottom edge: the steps rise from under it. The space on top is the room of the first frame's bloom.)
    podium: { flexDirection: 'row' as const, alignItems: 'flex-end' as const, paddingTop: 12, overflow: 'hidden' as const, width: '100%' as const, maxWidth: 480, alignSelf: 'center' as const },
    podCol: { flex: 1, minWidth: 0, alignItems: 'center' as const, justifyContent: 'flex-end' as const },
    podColFirst: { flex: 1.3, minWidth: 0, alignItems: 'center' as const, justifyContent: 'flex-end' as const },
    crownGap: { height: 20 },
    // (The picture reaches half a point under the rim, so no line shows between the two.)
    podFrame: { borderRadius: 9, padding: RIM - 0.5, marginTop: 3 },
    // (A CSS blur: `shadowRadius: 7` spreads twice as wide. 52: a strength of 0.32.)
    podBloom: { boxShadow: `0 0 7px ${metalOf(t, 1).metal}52` },
    metal1: { color: metalOf(t, 1).metal }, metal2: { color: SILVER }, metal3: { color: BRONZE },
    podArt: { width: '100%' as const, height: '100%' as const, borderRadius: 7, backgroundColor: t.colors.background.elevated },
    podAvatar: { flex: 1, borderRadius: 7, backgroundColor: t.colors.background.elevated, alignItems: 'center' as const, justifyContent: 'center' as const },
    podName: { fontFamily: serif, fontSize: 13, lineHeight: 16, color: t.colors.text.primary, textAlign: 'center' as const, marginTop: 8, minHeight: 32, paddingHorizontal: 3 },
    podNameFirst: { fontSize: 15, lineHeight: 18, minHeight: 36 },
    podNameAlone: { marginBottom: 8 },
    podSub: { fontFamily: body, fontSize: 11, lineHeight: 14, color: t.colors.text.muted, textAlign: 'center' as const, marginBottom: 8, paddingHorizontal: 3, maxWidth: '100%' as const },
    podStep: { alignSelf: 'stretch' as const, alignItems: 'center' as const, justifyContent: 'center' as const },
    podPct: { fontFamily: t.typography.fontFamily.display, fontSize: 26, lineHeight: 30 },
    podPctFirst: { fontSize: 38, lineHeight: 42 },
    podRecord: { fontFamily: body, fontSize: 11, lineHeight: 14, color: t.colors.text.muted, maxWidth: '100%' as const },

    chase: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: t.colors.background.surface, borderRadius: 8, overflow: 'hidden' as const, marginTop: 6 },
    chaseFill: { position: 'absolute' as const, left: 0, top: 0, bottom: 0, backgroundColor: t.colors.accent.primary, opacity: 0.1, transformOrigin: 'left' as const },
    chaseRank: { width: 20, textAlign: 'center' as const, fontFamily: serif, fontSize: 15, color: t.colors.text.muted },
    chaseArt: { width: 46, height: 38, borderRadius: 4, overflow: 'hidden' as const, backgroundColor: t.colors.background.elevated },
    chaseWords: { flex: 1, minWidth: 0 },
    chaseName: { fontFamily: medium, fontSize: 15, lineHeight: 20, color: t.colors.text.primary },
    chaseSub: { fontFamily: body, fontSize: 12, lineHeight: 16, color: t.colors.text.muted },
    chaseNums: { alignItems: 'flex-end' as const },
    chasePct: { fontFamily: serif, fontSize: 20, lineHeight: 24, color: t.colors.text.primary },
    chaseRecord: { fontFamily: body, fontSize: 11, lineHeight: 14, color: t.colors.text.muted },

    // (As tall as a fact of three lines, whatever it says: swiping to a longer one must not move the page under it.)
    fact: { minHeight: 90, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, backgroundColor: t.colors.background.surface, borderRadius: 8, borderWidth: 1, borderColor: t.colors.border.default, paddingVertical: 10, paddingHorizontal: 12 },
    factValue: { fontFamily: serif, fontSize: 30, lineHeight: 36, minWidth: 56, maxWidth: 120, textAlign: 'center' as const },
    factWords: { flex: 1 },
    factLabel: { fontFamily: medium, fontSize: 11, lineHeight: 14, color: t.colors.accent.primary },
    factText: { fontFamily: body, fontSize: 13, lineHeight: 18, color: t.colors.text.primary },
    factName: { fontFamily: medium, color: t.colors.text.primary },
    // (The row of cards runs to the screen's edges, so the next card shows a sliver.)
    pagerOuter: { marginHorizontal: -spacing[4], flexGrow: 0 },
    pager: { paddingHorizontal: spacing[4] },
    pagerFoot: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const, marginTop: 6, minHeight: 14 },
    pips: { flexDirection: 'row' as const, gap: 5 },
    pip: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: t.colors.border.strong },
    pipOn: { backgroundColor: t.colors.accent.primary },
    pagerCount: { fontFamily: medium, fontSize: 11, lineHeight: 14, color: t.colors.text.muted },

    chart: { backgroundColor: t.colors.background.surface, borderRadius: 8, padding: 12, gap: 5 },
    chartHead: { flexDirection: 'row' as const, alignItems: 'baseline' as const, justifyContent: 'space-between' as const, gap: 8, marginBottom: 4 },
    chartTitle: { fontFamily: serif, fontSize: 15, color: t.colors.text.primary },
    chartNote: { fontFamily: body, fontSize: 11, color: t.colors.text.muted, flexShrink: 1, textAlign: 'right' as const },
    raceRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, minHeight: 18 },
    raceLabel: { width: 104, fontFamily: body, fontSize: 12, color: t.colors.text.secondary },
    raceTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: t.colors.background.elevated, overflow: 'hidden' as const },
    raceBar: { height: 8, borderRadius: 4, transformOrigin: 'left' as const },
    racePct: { width: 36, textAlign: 'right' as const, fontFamily: medium, fontSize: 12, color: t.colors.text.primary },
    vsRow: { flexDirection: 'row' as const, gap: 4 },
    vsCol: { flex: 1, alignItems: 'center' as const },
    vsHalf: { height: VS_H + 16, alignItems: 'center' as const, justifyContent: 'flex-end' as const, alignSelf: 'stretch' as const },
    vsDown: { justifyContent: 'flex-start' as const },
    vsLine: { alignSelf: 'stretch' as const, height: 1, backgroundColor: t.colors.border.strong },
    vsBar: { width: 14, borderRadius: 2 },
    vsNum: { fontFamily: medium, fontSize: 10, lineHeight: 14 },
    vsName: { fontFamily: body, fontSize: 10, color: t.colors.text.muted, marginTop: 2, maxWidth: '100%' as const },

    medals: { flexDirection: 'row' as const, backgroundColor: t.colors.background.surface, borderRadius: 8, paddingVertical: 12, paddingHorizontal: 4 },
    medal: { flex: 1, alignItems: 'center' as const, gap: 3, minHeight: 44 },
    medalBadge: { position: 'absolute' as const, top: -4, right: -6, minWidth: 16, height: 16, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: t.colors.background.elevated },
    medalBadgeText: { fontFamily: medium, fontSize: 10, color: '#14161b' },
    medalBadgeRest: { color: t.colors.text.secondary },
    medalName: { fontFamily: body, fontSize: 12, color: t.colors.text.primary, maxWidth: '100%' as const },
    medalPct: { fontFamily: serif, fontSize: 15, color: t.colors.text.primary },

    tiles: { flexDirection: 'row' as const, gap: 8 },
    bold: { flex: 1, minHeight: 76, borderRadius: 10, padding: 12, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.strong, justifyContent: 'center' as const },
    boldGold: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
    boldTitle: { fontFamily: serif, fontSize: 17, lineHeight: 22, color: t.colors.text.primary },
    boldSub: { fontFamily: body, fontSize: 12, lineHeight: 16, color: t.colors.text.secondary, paddingRight: 14 },
    boldOnGold: { color: t.colors.accent.onPrimary },
    boldArrow: { position: 'absolute' as const, right: 10, top: 8, fontSize: 18, color: t.colors.text.muted },
  };
};
