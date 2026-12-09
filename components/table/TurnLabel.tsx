/**
 * Virtual table — whose turn it is and who must act, said in words on the table's top-right corner
 * (Gabo picked this over the glow on the mats, which smeared as the table zoomed): a gold pill for
 * the turn ("Your turn", "Ana's turn"), a violet one for who the table waits on ("Your priority",
 * "Ana to act"). Drawn on the screen, not on the mat, so it stays sharp at any zoom. Table games only:
 * solo, the step line says it.
 */
import { memo } from 'react';
import { Text, View } from 'react-native';

import type { TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { tableStyles } from './Sheet';
import { turnMarks } from './turnMarks';
import { tw } from './words';

const SEAT = 0;

/** The words of the two pills (null: none), for a table game seen from seat 0. */
export function turnLabelWords(state: TableState): { turn: string | null; acting: string | null } {
  if (state.players.length < 2) return { turn: null, acting: null };
  const { turn, acting } = turnMarks(state);
  const name = (seat: number) => state.players[seat]?.name ?? '';
  return {
    turn: turn === null ? null : turn === SEAT ? tw('label.yourTurn') : tw('label.theirTurn', { name: name(turn) }),
    acting: acting === null ? null : acting === SEAT ? tw('label.yourPriority') : tw('label.toAct', { name: name(acting) }),
  };
}

export const TurnLabel = memo(function TurnLabel({ state }: { state: TableState }) {
  const styles = useThemedStyles(createStyles);
  const words = turnLabelWords(state);
  if (!words.turn && !words.acting) return null;
  return (
    <View style={styles.wrap} pointerEvents="none" testID="turn-label" accessibilityRole="text" accessibilityLabel={[words.turn, words.acting].filter(Boolean).join(', ')}>
      {words.turn ? <Text style={[styles.pill, styles.turn]} numberOfLines={1}>{words.turn}</Text> : null}
      {words.acting ? <Text style={[styles.pill, styles.acting]} numberOfLines={1}>{words.acting}</Text> : null}
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  wrap: { position: 'absolute' as const, top: 8, right: 8, alignItems: 'flex-end' as const, gap: 4, zIndex: 22, maxWidth: 200 },
  pill: { fontFamily: T.fontMedium, fontSize: 13, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' as const },
  turn: { backgroundColor: T.turn, color: T.onAccent },
  acting: { backgroundColor: T.priority, color: T.onPriority },
}));
