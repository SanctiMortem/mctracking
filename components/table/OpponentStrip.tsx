/**
 * Virtual table, Phase 2 — the other seats at a table game, as counts only:
 * life, poison, hand, library and battlefield sizes, whose turn it is and
 * who is connected. Their boards come in Phase 3.
 *
 * Reads the board's state, where this phone's own seat is seat 0 and the
 * server's seat `mySeat` sits at index 0's old place (see `swapSeats`).
 */
import { memo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { TableEvent, TableState } from '@/game';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { commanderDamageLines, CommanderDamageSteppers } from './CommanderDamage';
import { Sheet, tableStyles } from './Sheet';
import { snapshotOf } from '@/rules/engine/live';
import { poolTotal } from '@/rules/engine/mana';

interface Props {
  state: TableState;
  /** This phone's seat at the server. */
  mySeat: number;
  /** Seats with a phone connected, in server numbering. */
  connected: number[];
  /** The board's dispatch: tapping a player opens their commander damage steppers. */
  dispatch?: (e: TableEvent) => unknown;
}

/** Board index → server seat (the board swaps 0 and mySeat). */
const toServer = (i: number, mySeat: number) => (i === 0 ? mySeat : i === mySeat ? 0 : i);

export const OpponentStrip = memo(function OpponentStrip({ state, mySeat, connected, dispatch }: Props) {
  const styles = useThemedStyles(createStyles);
  const others = state.players.filter((p) => p.seat !== 0);
  const [open, setOpen] = useState<number | null>(null);
  const who = open === null ? null : state.players[open];
  return (
    <>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.content}>
      {others.map((p) => {
        const online = connected.includes(toServer(p.seat, mySeat));
        const active = state.phase === 'playing' && state.activeSeat === p.seat;
        const cmdr = commanderDamageLines(state, p.seat);
        // Floating mana is public (106.4): what they have left this step.
        const floating = poolTotal(snapshotOf(state)?.pool?.[String(p.seat)]);
        return (
          <Pressable key={p.seat} onPress={dispatch ? () => setOpen(p.seat) : undefined} disabled={!dispatch} style={[styles.chip, active && styles.active]} accessibilityRole={dispatch ? 'button' : undefined} accessibilityLabel={`${p.name}, ${p.life} life, ${p.zones.hand.length} cards in hand${cmdr.length ? `, ${cmdr.join(', ')}` : ''}`}>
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
            {floating ? <Text style={styles.floating} numberOfLines={1}>{`◇ ${floating} floating`}</Text> : null}
            {cmdr.map((line) => <Text key={line} style={styles.cmdr} numberOfLines={1}>{line}</Text>)}
          </Pressable>
        );
      })}
    </ScrollView>
    {dispatch && who ? (
      <Sheet visible title={`${who.name}: commander damage`} subtitle={`${who.life} life`} onClose={() => setOpen(null)}>
        <CommanderDamageSteppers state={state} seat={who.seat} actor={0} dispatch={dispatch} />
      </Sheet>
    ) : null}
    </>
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
  cmdr: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12, marginTop: 2 },
  floating: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12, marginTop: 2 },
}));
