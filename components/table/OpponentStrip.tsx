/**
 * Virtual table, Phase 2 — the other seats at a table game, as counts only:
 * life, poison, hand, library and battlefield sizes, whose turn it is and
 * who is connected. Their boards come in Phase 3.
 *
 * Reads the board's state, where this phone's own seat is seat 0 and the
 * server's seat `mySeat` sits at index 0's old place (see `swapSeats`).
 */
import { memo, useState } from 'react';
import { EdgeGlow } from './EdgeGlow';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { TableEvent, TableState } from '@/game';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { commanderDamageLines, CommanderDamageSteppers } from './CommanderDamage';
import { Sheet, tableStyles, useTableColors } from './Sheet';
import { snapshotOf } from '@/rules/engine/live';
import { turnMarks } from './turnMarks';
import { combatLines } from './combatMarks';
import { poolText, poolTotal } from '@/rules/engine/mana';
import { tiedLabel, tiedOf } from './tiedMana';
import { tw } from './words';
import { PlayerBadges } from './PlayerBadges';

interface Props {
  state: TableState;
  /** This phone's seat at the server. */
  mySeat: number;
  /** Seats with a phone connected, in server numbering. */
  connected: number[];
  /** The board's dispatch: the ⚔ button opens that player's commander damage steppers. */
  dispatch?: (e: TableEvent) => unknown;
  /** Look at that player's board (a tap on their card). */
  onWatch?: (seat: number) => void;
  /** Open that player's graveyard or exile (public, read-only). */
  onZone?: (seat: number, zone: 'graveyard' | 'exile') => void;
  /** Only this player's card (their details, opened from the players row). */
  only?: number;
}

/** Board index → server seat (the board swaps 0 and mySeat). */
const toServer = (i: number, mySeat: number) => (i === 0 ? mySeat : i === mySeat ? 0 : i);

export const OpponentStrip = memo(function OpponentStrip({ state, mySeat, connected, dispatch, onWatch, onZone, only }: Props) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const marks = turnMarks(state);
  const others = state.players.filter((p) => p.seat !== 0 && (only === undefined || p.seat === only));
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
        // Mana kept apart from their pool (106.6: only for some things, or staying longer): public too.
        const tied = tiedOf(snapshotOf(state), p.seat);
        const tiedCount = tied.reduce((n, t) => n + poolTotal(t.mana), 0);
        // Combat (engine on): what they attack with, or block with, in red.
        const fight = combatLines(state, p.seat);
        return (
          <Pressable key={p.seat} onPress={onWatch ? () => onWatch(p.seat) : undefined} disabled={!onWatch} style={styles.chip} accessibilityRole={onWatch ? 'button' : undefined} accessibilityLabel={`${p.name}, ${p.life} life, ${p.zones.hand.length} cards in hand${cmdr.length ? `, ${cmdr.join(', ')}` : ''}${active ? ', their turn' : ''}${marks.acting === p.seat ? ', to act' : ''}. Show their board`}>
            {active ? <EdgeGlow color={T.turn} width={10} rings={10} radius={8} strength={0.5} /> : null}
            {marks.acting === p.seat ? <EdgeGlow color={T.priority} width={8} rings={8} radius={8} inset={active ? 4 : 0} strength={0.45} /> : null}
            <View style={styles.nameRow}>
              <View style={[styles.dot, online ? styles.online : styles.offline]} />
              <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
              {active ? <Text style={styles.turn}>turn</Text> : null}
              {marks.acting === p.seat ? <Text style={styles.toAct}>to act</Text> : null}
              {dispatch ? (
                <Pressable onPress={() => setOpen(p.seat)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${p.name}: commander damage`} style={styles.cmdrBtn}>
                  <Text style={styles.cmdrBtnText}>⚔</Text>
                </Pressable>
              ) : null}
              {state.phase === 'mulligan' && p.kept ? <Text style={styles.turn}>kept</Text> : null}
            </View>
            <View style={styles.stats}>
              <Stat value={p.life} label="life" big />
              {p.poison > 0 ? <Stat value={p.poison} label="poison" /> : null}
              <Stat value={p.zones.hand.length} label="hand" />
              <Stat value={p.zones.library.length} label="library" />
              <Stat value={p.zones.battlefield.length} label="in play" />
              {p.zones.phased?.length ? <Stat value={p.zones.phased.length} label="phased" /> : null}
              <Stat value={p.zones.graveyard.length} label="grave" onPress={onZone ? () => onZone(p.seat, 'graveyard') : undefined} a11y={`${p.name}'s graveyard`} />
              <Stat value={p.zones.exile.length} label="exile" onPress={onZone ? () => onZone(p.seat, 'exile') : undefined} a11y={`${p.name}'s exile`} />
            </View>
            <PlayerBadges state={state} seat={p.seat} compact />
            {floating ? <Text style={styles.floating} numberOfLines={1}>{`◇ ${floating} floating`}</Text> : null}
            {tiedCount ? <Text style={styles.floating} numberOfLines={2} accessibilityLabel={`${p.name}: ${tied.map((t) => `${poolText(t.mana)}, ${tiedLabel(t)}`).join('; ')}`}>{`◇ ${tw('mana.keptApartCount', { n: tiedCount })} · ${tiedLabel(tied[0])}${tied.length > 1 ? ' …' : ''}`}</Text> : null}
            {fight.attacking ? <Text style={styles.fight} numberOfLines={2}>{`⚔ ${fight.attacking}`}</Text> : null}
            {fight.blocking ? <Text style={styles.fight} numberOfLines={2}>{`🛡 ${fight.blocking}`}</Text> : null}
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

function Stat({ value, label, big, onPress, a11y }: { value: number; label: string; big?: boolean; onPress?: () => void; a11y?: string }) {
  const styles = useThemedStyles(createStyles);
  const body = (
    <>
      <Text style={[styles.value, big && styles.big, onPress && styles.link]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={a11y} style={styles.stat}>{body}</Pressable>
  ) : <View style={styles.stat}>{body}</View>;
}

const createStyles = tableStyles((T) => ({
  strip: { flexGrow: 0, backgroundColor: T.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.line },
  content: { gap: 8, paddingHorizontal: 10, paddingVertical: 6 },
  chip: { backgroundColor: T.panel, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: T.line, minWidth: 180 },
  toAct: { fontFamily: T.fontMedium, color: T.onPriority, backgroundColor: T.priority, fontSize: 11, paddingHorizontal: 5, borderRadius: 6, overflow: 'hidden' },
  cmdrBtn: { marginLeft: 'auto', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: T.raised },
  cmdrBtnText: { color: T.text, fontSize: 13 },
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
  link: { textDecorationLine: 'underline' },
  cmdr: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12, marginTop: 2 },
  fight: { fontFamily: T.fontMedium, color: T.danger, fontSize: 12, marginTop: 2, maxWidth: 260 },
  floating: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12, marginTop: 2 },
}));
