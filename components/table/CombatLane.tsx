/**
 * The combat lane on screen (Gabo's pick, 2026-12-27, docs/design/combat): the band the gold line opens into, between
 * the two boards (SplitPanes gives it its room). Choosing attackers it holds a place for everybody you may attack;
 * in a combat, each attacker with its blockers under it and what still gets through. What stands in it is worked out
 * in laneModel.ts; the taps go back to the pick (useCombatPick).
 *
 * Cheap on purpose (Gabo: "a smooth app that responds FAST"): it fades in once (opacity and a few points of slide, on
 * the native thread), nothing loops, nothing animates layout; every card is its own memo, so a pick draws the cards
 * that changed and the totals.
 */
import { memo, useEffect, useRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard, CARD_RATIO } from './BoardCard';
import type { DividePart } from './damageAsk';
import type { LaneCard, LaneFight, LaneGroup, LanePlace } from './laneModel';
import { cardName } from './combatMarks';

import type { PtView } from './pt';
import { tableStyles } from './Sheet';
import { tw } from './words';

interface Props {
  state: TableState;
  height: number;
  /** Choosing attackers: the places. */
  places?: LanePlace[] | null;
  /** A combat: the fights, by whom is attacked. */
  groups?: LaneGroup[] | null;
  /** The place the next creatures go to (lit). */
  to?: string;
  /** Creatures lifted and not sent yet: the places say "send them here". */
  lifted?: number;
  ptFor?: (iid: string) => PtView | null;
  /** A tap on a place: send what is lifted there. */
  onPlace?: (key: string) => void;
  onAll?: (key: string) => void;
  /** A tap on a card in the lane: bring it home, pick this attacker, take this blocker off (the caller knows which). */
  onCard: (iid: string) => void;
  /** A long press on a card: read it. */
  onRead?: (iid: string) => void;
  /** Combat damage being divided (useDamageAsk): by attacker, its parts and what each has now. A tap on a part gives it one more. */
  dividing?: ReadonlyMap<string, { parts: DividePart[]; amounts: number[] }> | null;
  onPart?: (attacker: string, part: number) => void;
  /** Where things stand in the lane, for a line drawn onto it (GoldfishTable reads their boxes when the finger lifts): `place:<key>` and `card:<iid>`. */
  spots?: { current: Map<string, View> };
}

const One = memo(function One({ state, card, width, pt, onCard, onRead, label, faint, spots }: { state: TableState; card: LaneCard; width: number; pt?: PtView | null; onCard: (iid: string) => void; onRead?: (iid: string) => void; label: string; faint?: boolean; spots?: Props['spots'] }) {
  const styles = useThemedStyles(createStyles);
  // (A pile: the tap is one of it, the last sent.)
  const iid = card.iids[card.iids.length - 1];
  const c = state.cards[card.iids[0]];
  if (!c) return null;
  return (
    <Pressable ref={spots ? (v) => { if (v) spots.current.set(`card:${iid}`, v as unknown as View); else spots.current.delete(`card:${iid}`); } : undefined} onPress={() => onCard(iid)} onLongPress={onRead ? () => onRead(card.iids[0]) : undefined} accessibilityRole="button" accessibilityLabel={label} testID={`lane-card-${card.key}`} hitSlop={4} style={({ pressed }) => [faint && styles.faint, pressed && styles.pressed]}>
      <BoardCard def={shownDef(state, c)} card={c} width={width} pt={pt} />
      {card.iids.length > 1 ? <View style={styles.count} pointerEvents="none"><Text style={styles.countText}>×{card.iids.length}</Text></View> : null}
    </Pressable>
  );
});

const Place = memo(function Place({ state, place, lit, asks, width, ptFor, onPlace, onAll, onCard, onRead, spots }: { spots?: Props['spots']; state: TableState; place: LanePlace; lit: boolean; asks: boolean; width: number; ptFor?: Props['ptFor']; onPlace?: Props['onPlace']; onAll?: Props['onAll']; onCard: Props['onCard']; onRead?: Props['onRead'] }) {
  const styles = useThemedStyles(createStyles);
  const pw = place.planeswalker ? state.cards[place.planeswalker] : null;
  return (
    <Pressable ref={spots ? (v) => { if (v) spots.current.set(`place:${place.key}`, v as unknown as View); else spots.current.delete(`place:${place.key}`); } : undefined} onPress={() => onPlace?.(place.key)} accessibilityRole="button" accessibilityState={{ selected: lit }} accessibilityLabel={`${tw('pick.placeA11y', { name: place.name, n: place.count, total: place.total })}${place.tax ? `. ${place.tax}` : ''}`} testID={`lane-place-${place.key}`}
      style={({ pressed }) => [styles.place, { flexGrow: 1 + place.cards.length }, pw && styles.placeSmall, lit && styles.placeLit, pressed && styles.pressed]}>
      <View style={styles.head}>
        <Text style={[styles.name, (lit || asks) && styles.nameLit]} numberOfLines={1}>{place.name}</Text>
        {place.count ? <Text style={styles.total}>{place.total}</Text> : null}
      </View>
      {place.more > 0 && onAll ? (
        <Pressable onPress={() => onAll(place.key)} accessibilityRole="button" accessibilityLabel={`${tw('pick.allHere')}: ${place.name}`} testID={`lane-all-${place.key}`} hitSlop={{ top: 6, bottom: 8, left: 8, right: 8 }} style={({ pressed }) => pressed && styles.pressed}>
          <Text style={styles.all} numberOfLines={1}>{tw('pick.allHere')}</Text>
        </Pressable>
      ) : <View style={styles.allGap} />}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards} keyboardShouldPersistTaps="always">
        {pw ? <View style={styles.pw} pointerEvents="none"><BoardCard def={shownDef(state, pw)} card={pw} width={width * 0.8} /></View> : null}
        {place.cards.map((c) => <One key={c.key} state={state} card={c} width={width} pt={ptFor?.(c.iids[0])} onCard={onCard} onRead={onRead} label={tw('pick.homeA11y', { name: cardName(state, c.iids[0]) })} />)}
      </ScrollView>
    </Pressable>
  );
});

const Fight = memo(function Fight({ state, fight, width, under, ptFor, onCard, onRead, spots, divide, onPart }: { spots?: Props['spots']; divide?: { parts: DividePart[]; amounts: number[] }; onPart?: Props['onPart']; state: TableState; fight: LaneFight; width: number; under: number; ptFor?: Props['ptFor']; onCard: Props['onCard']; onRead?: Props['onRead'] }) {
  const styles = useThemedStyles(createStyles);
  const name = cardName(state, fight.attacker.iids[0]);
  return (
    <View style={styles.fight} testID={`lane-fight-${fight.attacker.key}`}>
      <One state={state} card={fight.attacker} width={width} pt={ptFor?.(fight.attacker.iids[0])} onCard={onCard} onRead={onRead} label={name} spots={spots} />
      <View style={[styles.under, { height: under * CARD_RATIO }]}>
        {divide ? divide.parts.map((part, k) => {
          // Its damage, being divided: a number on each blocker and in the place of what lies past them; a tap is one more there.
          const b = fight.blockers.find((x) => x.iids.includes(part.id));
          const c = b ? state.cards[b.iids[0]] : null;
          const n = divide.amounts[k] ?? 0;
          const kills = part.need !== undefined && n >= part.need;
          return (
            <Pressable key={part.id} onPress={() => onPart?.(fight.attacker.iids[0], k)} accessibilityRole="button" accessibilityLabel={`${part.label}: ${n}${kills ? `, ${tw('pick.dies')}` : ''}`} testID={`lane-part-${fight.attacker.key}-${k}`} hitSlop={4} style={({ pressed }) => [styles.part, k ? styles.partNext : null, pressed && styles.pressed]}>
              {/* The number stands beside its card, never on it (the card's own numbers stay readable). */}
              <Text style={[styles.amountText, !n && styles.throughNone]} testID={`lane-amount-${fight.attacker.key}-${k}`}>{n}{kills ? <Ionicons name="skull" size={17} color={StyleSheet.flatten(n ? styles.amountText : styles.throughNone).color} accessibilityLabel={tw('pick.dies')} testID={`lane-dies-${fight.attacker.key}-${k}`} /> : null}</Text>
              {c ? <BoardCard def={shownDef(state, c)} card={c} width={under} pt={ptFor?.(c.iid)} /> : <View style={[styles.slot, { width: under, height: under * CARD_RATIO }]}><Text style={styles.past} numberOfLines={1}>{tw('pick.dividePast')}</Text></View>}
            </Pressable>
          );
        }) : fight.blockers.length ? fight.blockers.map((b, i) => (
          <View key={b.key} style={i ? { marginLeft: fight.blockers.length > 2 ? -under * 0.35 : 2 } : undefined}>
            <One state={state} card={b} width={under} pt={ptFor?.(b.iids[0])} onCard={onCard} onRead={onRead} label={cardName(state, b.iids[0])} />
          </View>
        )) : (
          // Nobody under it: the empty place of a blocker, with what gets through written in it (or that it is blocked still).
          <View style={[styles.slot, { width: under, height: under * CARD_RATIO }]}>
            {fight.blocked ? <Text style={styles.blocked} numberOfLines={2}>{tw('pick.laneBlocked')}</Text>
              : fight.through !== null ? <Text style={[styles.through, !fight.through && styles.throughNone]} testID={`lane-through-${fight.attacker.key}`}>{fight.through}</Text> : null}
          </View>
        )}
      </View>
    </View>
  );
});

export const CombatLane = memo(function CombatLane({ state, height, places, groups, to, lifted = 0, ptFor, onPlace, onAll, onCard, onRead, spots, dividing, onPart }: Props) {
  const styles = useThemedStyles(createStyles);
  // It arrives once: a fade and a few points of slide, on the native thread.
  const seen = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(seen, { toValue: 1, duration: 160, useNativeDriver: true }).start(); }, [seen]);
  const arrive = { opacity: seen, transform: [{ translateY: seen.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] };
  if (places) {
    // One row: the names, then the cards. Their width follows the band's height.
    const width = Math.max(30, Math.min(46, Math.floor((height - 61) / CARD_RATIO)));
    return (
      <Animated.View style={[styles.lane, styles.row, arrive]} accessibilityLabel={tw('pick.laneA11y')} testID="combat-lane">
        {places.map((p) => <Place key={p.key} state={state} place={p} lit={lifted ? false : to === p.key && places.length > 1} asks={lifted > 0} width={width} ptFor={ptFor} onPlace={onPlace} onAll={onAll} onCard={onCard} onRead={onRead} spots={spots} />)}
      </Animated.View>
    );
  }
  if (!groups?.length) return null;
  // Two rows: the attackers, and under each its blockers or what gets through.
  const room = height - 43;
  const width = Math.max(30, Math.min(46, Math.floor((room * 0.58) / CARD_RATIO)));
  const under = Math.max(24, Math.min(36, Math.floor((room * 0.42) / CARD_RATIO)));
  return (
    <Animated.View style={[styles.lane, arrive]} accessibilityLabel={tw('pick.laneA11y')} testID="combat-lane">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.groups} keyboardShouldPersistTaps="always">
        {groups.map((g) => (
          <View key={g.key} style={styles.group} testID={`lane-group-${g.key}`}>
            <View style={styles.head}>
              <Text style={[styles.name, g.you && styles.nameLit]} numberOfLines={1}>{g.you ? tw('pick.atYou') : tw('pick.atName', { name: g.name })}</Text>
              {g.total !== null ? <Text style={styles.total} testID={`lane-total-${g.key}`}>{g.total}</Text> : null}
            </View>
            <View style={styles.fights}>
              {g.fights.map((f) => <Fight key={f.attacker.key} state={state} fight={f} width={width} under={under} ptFor={ptFor} onCard={onCard} onRead={onRead} spots={spots} divide={dividing?.get(f.attacker.iids[0])} onPart={onPart} />)}
            </View>
          </View>
        ))}
      </ScrollView>
    </Animated.View>
  );
});

const createStyles = tableStyles((T) => ({
  // (The foot stays clear: the gold line's handle sits on the lane's near edge.)
  lane: { flex: 1, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 13 },
  row: { flexDirection: 'row' as const, gap: 6 },
  place: { flexBasis: 0, minWidth: 64, paddingHorizontal: 4, paddingTop: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'transparent' },
  placeSmall: { flexGrow: 0, flexBasis: 'auto' as const, minWidth: 56 },
  // Where the next ones go: a hairline of gold under its name, never a box.
  placeLit: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: T.accent },
  head: { flexDirection: 'row' as const, alignItems: 'baseline' as const, gap: 6, height: 20 },
  name: { fontFamily: T.fontTitle, color: T.muted, fontSize: 12, flexShrink: 1 },
  nameLit: { color: T.accent },
  total: { fontFamily: T.fontNumber, color: T.text, fontSize: 15 },
  all: { fontFamily: T.fontMedium, color: T.accent, fontSize: 11, height: 16 },
  allGap: { height: 16 },
  cards: { gap: 5, alignItems: 'flex-start' as const, paddingTop: 2, paddingRight: 6 },
  pw: { opacity: 0.85, marginRight: 2 },
  groups: { gap: 14, paddingRight: 8 },
  group: { minWidth: 64 },
  fights: { flexDirection: 'row' as const, gap: 8, alignItems: 'flex-start' as const },
  fight: { alignItems: 'center' as const, gap: 3 },
  under: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, minWidth: 30 },
  slot: { borderRadius: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: T.line, alignItems: 'center' as const, justifyContent: 'center' as const },
  part: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 3 },
  partNext: { marginLeft: 8 },
  past: { fontFamily: T.font, color: T.muted, fontSize: 9 },
  amountText: { fontFamily: T.fontNumber, color: T.text, fontSize: 17, minWidth: 14, textAlign: 'right' as const },
  through: { fontFamily: T.fontNumber, color: T.text, fontSize: 17 },
  throughNone: { color: T.muted },
  blocked: { fontFamily: T.font, color: T.muted, fontSize: 8, textAlign: 'center' as const },
  count: { position: 'absolute' as const, right: 1, top: 1, minWidth: 18, height: 15, borderRadius: 8, paddingHorizontal: 3, backgroundColor: T.accent, alignItems: 'center' as const, justifyContent: 'center' as const },
  countText: { fontFamily: T.fontMedium, color: T.onAccent, fontSize: 10 },
  faint: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
}));
