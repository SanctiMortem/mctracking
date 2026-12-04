/**
 * Virtual table, Phase 2 — the other seats at a table game, as counts only:
 * life, poison, hand, library and battlefield sizes, whose turn it is and
 * who is connected. Their boards come in Phase 3.
 *
 * Reads the board's state, where this phone's own seat is seat 0 and the
 * server's seat `mySeat` sits at index 0's old place (see `swapSeats`).
 */
import { memo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { TableState } from '@/game';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { tableStyles } from './Sheet';

interface Props {
  state: TableState;
  /** This phone's seat at the server. */
  mySeat: number;
  /** Seats with a phone connected, in server numbering. */
  connected: number[];
}

/** Board index → server seat (the board swaps 0 and mySeat). */
const toServer = (i: number, mySeat: number) => (i === 0 ? mySeat : i === mySeat ? 0 : i);

export const OpponentStrip = memo(function OpponentStrip({ state, mySeat, connected }: Props) {
  const styles = useThemedStyles(createStyles);
  const others = state.players.filter((p) => p.seat !== 0);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.content}>
      {others.map((p) => {
        const online = connected.includes(toServer(p.seat, mySeat));
        const active = state.phase === 'playing' && state.activeSeat === p.seat;
        return (
          <View key={p.seat} style={[styles.chip, active && styles.active]} accessibilityLabel={`${p.name}, ${p.life} life, ${p.zones.hand.length} cards in hand`}>
            <View style={styles.nameRow}>
              <View style={[styles.dot, online ? styles.online : styles.offline]} />
              <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
              {active ? <Text style={styles.turn}>turn</Text> : null}
              {state.phase === 'mulligan' && p.kept ? <Text style={styles.turn}>kept</Text> : null}
            </View>
            <View style={styles.stats}>
              <Stat value={p.life} label="life" big />
              {p.poison > 0 ? <Stat value={p.poison} label="poison" /> : null}
              <Stat value={p.zones.hand.length} label="hand" />
              <Stat value={p.zones.library.length} label="library" />
              <Stat value={p.zones.battlefield.length} label="in play" />
              <Stat value={p.zones.graveyard.length} label="grave" />
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
});

function Stat({ value, label, big }: { value: number; label: string; big?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.stat}>
      <Text style={[styles.value, big && styles.big]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  strip: { flexGrow: 0, backgroundColor: T.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.line },
  content: { gap: 8, paddingHorizontal: 10, paddingVertical: 6 },
  chip: { backgroundColor: T.panel, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: T.line, minWidth: 180 },
  active: { borderColor: T.accent },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  online: { backgroundColor: T.online },
  offline: { backgroundColor: T.muted },
  name: { fontFamily: T.fontTitle, color: T.text, fontSize: 13, flexShrink: 1 },
  turn: { fontFamily: T.fontMedium, color: T.accent, fontSize: 11 },
  stats: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  stat: { alignItems: 'center' },
  value: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
  big: { fontSize: 18 },
  label: { fontFamily: T.font, color: T.muted, fontSize: 10 },
}));
