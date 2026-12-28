/**
 * Virtual table — a player's badges: counters they have (energy, experience, rad…), the monarch,
 * the initiative, the city's blessing, emblems, steps they skip, effects on them, extra turns and
 * combats to come (components/table/playerStatus.ts). A row of small chips; a tap opens the
 * words behind them, and for your own seat steppers for your counters.
 */
import { memo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { TableEvent, TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { BehaviourOf } from '@/rules/engine/run';

import { ManaText } from './ManaText';
import { playerBadges } from './playerStatus';
import { bothClosed, SectionLabel, Sheet, SheetAction, tableStyles } from './Sheet';
import { tw } from './words';

/** Counter kinds offered to add when the player has none of them yet. */
const COMMON_COUNTERS = ['energy', 'experience', 'rad'];

interface Props {
  state: TableState;
  seat: number;
  /** Rules engine on: also what permanents in play do to this player (Grand Abolisher, Ghostly Prison). */
  behaviourOf?: BehaviourOf;
  /** Your own seat: counters can be changed by hand. */
  dispatch?: (e: TableEvent) => unknown;
  /** Open a card (an emblem). */
  onCard?: (iid: string) => void;
  /** Inside a player's chip on the opponent strip: no bar of its own. */
  compact?: boolean;
}

export const PlayerBadges = memo(function PlayerBadges({ state, seat, behaviourOf, dispatch, onCard, compact }: Props) {
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const badges = playerBadges(state, seat, behaviourOf);
  const player = state.players[seat];
  if (!player || !badges.length) return null;
  const chips = badges.map((b) => (
    <View key={b.key} style={styles.chip}>
      <ManaText style={styles.chipText} numberOfLines={1}>{b.chip}</ManaText>
    </View>
  ));
  const label = `${player.name}: ${badges.map((b) => b.line).join('; ')}`;
  return (
    <>
      <Pressable style={[styles.row, compact ? styles.inline : styles.bar]} hitSlop={compact ? 6 : 0} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label} testID={`badges-${seat}`}>
        {chips}
      </Pressable>
      <PlayerBadgeSheet visible={open} state={state} seat={seat} behaviourOf={behaviourOf} dispatch={dispatch} onCard={onCard} onClose={() => setOpen(false)} />
    </>
  );
});

/** The words behind a player's badges; for your own seat, − / + on each counter and common ones to add. */
export const PlayerBadgeSheet = memo(function PlayerBadgeSheet({ visible, state, seat, behaviourOf, dispatch, onCard, onClose }: Omit<Props, 'compact'> & { visible: boolean; onClose: () => void }) {
  const styles = useThemedStyles(createStyles);
  const player = state.players[seat];
  if (!player) return null;
  const badges = playerBadges(state, seat, behaviourOf);
  const bump = (kind: string, delta: number) => dispatch?.({ type: 'player_counter', seat, kind, delta });
  const missing = COMMON_COUNTERS.filter((k) => !player.counters?.[k]);
  return (
    <Sheet visible={visible} title={seat === 0 ? tw('st.sheetMine') : player.name} subtitle={`${tw('st.lifeLine', { n: player.life })}${player.poison ? ` · ${tw('st.poisonLine', { n: player.poison })}` : ''}`} onClose={onClose}>
      {badges.map((b) => (
        <View key={b.key} style={styles.line} accessibilityLabel={b.line}>
          <ManaText style={styles.lineChip}>{b.chip}</ManaText>
          <ManaText style={styles.lineText}>{b.line}</ManaText>
          {b.counter && dispatch ? (
            <>
              <Pressable onPress={() => bump(b.counter!, -1)} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('st.minus', { kind: b.counter })} style={styles.step}><Text style={styles.stepText}>−</Text></Pressable>
              <Pressable onPress={() => bump(b.counter!, 1)} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('st.plus', { kind: b.counter })} style={styles.step}><Text style={styles.stepText}>+</Text></Pressable>
            </>
          ) : null}
          {b.iid && onCard ? (
            <Pressable onPress={() => { onClose(); onCard(b.iid!); }} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw(b.key.startsWith('e:') ? 'st.showEmblem' : 'sp.showCard')} style={styles.step}><Text style={styles.stepText}>›</Text></Pressable>
          ) : null}
        </View>
      ))}
      {!badges.length ? <Text style={styles.lineText}>{tw(seat === 0 ? 'st.nothingYet' : 'st.nothing')}</Text> : null}
      {dispatch && missing.length ? (
        <>
          <SectionLabel>{tw('st.addCounter')}</SectionLabel>
          {missing.map((k) => <SheetAction key={k} label={`+1 ${k}`} onPress={() => bump(k, 1)} />)}
        </>
      ) : null}
    </Sheet>
  );
}, bothClosed);

const createStyles = tableStyles((T) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
  bar: { paddingHorizontal: 10, paddingVertical: 4, backgroundColor: T.bg },
  inline: { marginTop: 3 },
  chip: { backgroundColor: T.raised, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: T.line, maxWidth: 180 },
  chipText: { fontFamily: T.fontMedium, color: T.text, fontSize: 11 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.line },
  lineChip: { fontFamily: T.fontMedium, color: T.accent, fontSize: 14, minWidth: 44 },
  lineText: { fontFamily: T.font, color: T.text, fontSize: 14, flex: 1 },
  step: { minWidth: 36, height: 36, borderRadius: 8, backgroundColor: T.raised, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: T.fontMedium, color: T.text, fontSize: 18 },
}));
