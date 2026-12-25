/**
 * Virtual table — another player's zones down the left edge of the table, while you look at their
 * board (a tap on their chip in the players row). Their library (count only: it is hidden), their
 * graveyard and exile (tap to look through them) and their commanders, wherever they are (tap to read).
 * Gone again when you go back to your own board.
 */
import { Feather } from '@expo/vector-icons';
import { memo, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';

import type { TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { snapshotOf } from '@/rules/engine/live';

import { BoardCard, CardBack, CARD_RATIO } from './BoardCard';
import { commandersOf } from './OpponentStrip';
import { LibraryTopCard, shownTop } from './libraryTop';
import { tableStyles, useTableColors } from './Sheet';
import { tw } from './words';
import { Z } from './layers';

const CARD_FULL_W = 40;
/** On a short phone (iPhone SE) the rail ran under your own commander: smaller cards, and higher up. */
const CARD_SHORT_W = 26;
const SHORT_H = 640;
/** Four or five items at full size, under the name. */
const ROOM_FULL = 420;

export const ZoneRail = memo(function ZoneRail({ state, seat, onZone, onCommander, room }: {
  state: TableState;
  seat: number;
  onZone: (seat: number, zone: 'graveyard' | 'exile') => void;
  /** Read a card of theirs large: a commander, or their revealed top card. */
  onCommander: (seat: number, iid: string) => void;
  /** The height of the board it stands beside (the split table): smaller cards where they don't fit, and a scroll. */
  room?: number;
}) {
  const styles = useThemedStyles(createStyles);
  const winH = useWindowDimensions().height;
  const short = winH < SHORT_H || (room !== undefined && room < ROOM_FULL);
  const W = short ? CARD_SHORT_W : CARD_FULL_W;
  // The stack card and its tab are above it on the left.
  const stackUp = !!snapshotOf(state)?.stack.items.length;
  const p = state.players[seat];
  if (!p) return null;
  const topOf = (zone: 'graveyard' | 'exile') => {
    const ids = p.zones[zone];
    const id = ids.length ? ids[ids.length - 1] : null;
    return id && state.cards[id] ? <BoardCard def={state.defs[state.cards[id].defId]} card={state.cards[id]} width={W} /> : null;
  };
  const cmdrs = commandersOf(state, seat).slice(0, 2);
  const revealed = shownTop(state, seat);
  const top = room !== undefined ? (stackUp ? Math.min(104, room * 0.4) : 40) : short ? (stackUp ? 104 : 44) : stackUp ? 184 : 120;
  return (
    <View style={[styles.rail, { top }, room !== undefined && { maxHeight: Math.max(60, room - top - 8) }]} testID={`zone-rail-${seat}`} accessibilityLabel={tw('rail.label', { name: p.name })}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.items, short && styles.itemsShort]}>
      {revealed ? (
        // 401.5: they play with the top card revealed: everyone sees it; a tap reads it.
        <Item w={W} label={tw('bar.library')} count={p.zones.library.length} a11y={tw('libraryTop.theirs', { name: p.name, card: state.defs[state.cards[revealed.iid].defId]?.name ?? '' })} onPress={() => onCommander(seat, revealed.iid)}>
          <LibraryTopCard state={state} top={revealed} width={W} />
        </Item>
      ) : (
        <Item w={W} label={tw('bar.library')} count={p.zones.library.length} a11y={tw('rail.library', { name: p.name, n: p.zones.library.length })}>
          {p.zones.library.length ? <CardBack width={W} /> : null}
        </Item>
      )}
      <Item w={W} label={tw('bar.graveyard')} count={p.zones.graveyard.length} icon="trash-2" a11y={tw('rail.graveyard', { name: p.name, n: p.zones.graveyard.length })} onPress={() => onZone(seat, 'graveyard')}>
        {topOf('graveyard')}
      </Item>
      <Item w={W} label={tw('bar.exile')} count={p.zones.exile.length} icon="slash" a11y={tw('rail.exile', { name: p.name, n: p.zones.exile.length })} onPress={() => onZone(seat, 'exile')}>
        {topOf('exile')}
      </Item>
      {cmdrs.map((iid) => (
        <Item w={W} key={iid} label={tw('bar.commander')} gold a11y={tw('rail.commander', { name: p.name, card: state.defs[state.cards[iid].defId]?.name ?? '' })} onPress={() => onCommander(seat, iid)}>
          <BoardCard def={state.defs[state.cards[iid].defId]} card={state.cards[iid]} width={W} />
        </Item>
      ))}
      </ScrollView>
    </View>
  );
});

function Item({ w: W, label, count, icon, gold, a11y, onPress, children }: { w: number; label: string; count?: number; icon?: keyof typeof Feather.glyphMap; gold?: boolean; a11y: string; onPress?: () => void; children: ReactNode }) {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  const body = (
    <>
      <View style={[styles.slot, { width: W, height: Math.round(W * CARD_RATIO) }, gold && styles.gold]}>
        {children ?? (icon ? <Feather name={icon} size={16} color={T.muted} /> : null)}
        {count ? <View style={styles.count}><Text style={styles.countText}>{count}</Text></View> : null}
      </View>
      <Text style={[styles.label, gold && { color: T.accent }]} numberOfLines={1}>{label}</Text>
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>{body}</Pressable>
  ) : <View style={styles.item} accessibilityLabel={a11y}>{body}</View>;
}

const createStyles = tableStyles((T) => ({
  // Below the stack card's place (top left), above the combat list's (bottom left).
  rail: { position: 'absolute' as const, left: 0, width: 60, backgroundColor: T.panel, borderWidth: 1, borderLeftWidth: 0, borderColor: T.line, borderTopRightRadius: 12, borderBottomRightRadius: 12, zIndex: Z.rail },
  items: { paddingVertical: 6, gap: 4, alignItems: 'center' as const },
  itemsShort: { gap: 0 },
  item: { width: 58, minHeight: 44, alignItems: 'center' as const, gap: 1, paddingVertical: 2 },
  slot: { borderRadius: 4, borderWidth: 1, borderStyle: 'dashed' as const, borderColor: T.line, alignItems: 'center' as const, justifyContent: 'center' as const, overflow: 'visible' as const },
  gold: { borderStyle: 'solid' as const, borderColor: T.accent },
  count: { position: 'absolute' as const, top: -6, right: -9, minWidth: 18, height: 16, paddingHorizontal: 3, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  countText: { fontFamily: T.fontMedium, color: T.text, fontSize: 10 },
  label: { fontFamily: T.fontMedium, color: T.muted, fontSize: 9 },
  pressed: { opacity: 0.6 },
}));
