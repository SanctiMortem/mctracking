/**
 * Virtual table — whose turn it is and who must act, said in words on the table's top-right corner
 * (Gabo picked this over the glow on the mats, which smeared as the table zoomed): a gold pill for
 * the turn ("Your turn", "Ana's turn"), a violet one for who the table waits on ("Your priority",
 * "Ana to act"), and under them, plain, the turn and step ("Turn 6 · Main 1", Gabo's option B: the
 * step line under the table is gone), with any raised hands. Drawn on the screen, not on the mat, so
 * it stays sharp at any zoom. Solo shows the step alone.
 */
import { memo } from 'react';
import { Text, View } from 'react-native';

import type { TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { snapshotOf } from '@/rules/engine/live';

import { STEP_LABEL } from './RulesPanel';
import { tableStyles } from './Sheet';
import { turnMarks } from './turnMarks';
import { tw } from './words';
import { Z } from './layers';

const SEAT = 0;

/** The words of the two pills (null: none), for a table game seen from seat 0. */
export function turnLabelWords(state: TableState): { turn: string | null; acting: string | null; step: string | null } {
  const snap = snapshotOf(state);
  const name = (seat: number) => state.players[seat]?.name ?? '';
  // The turn and step, with the rules engine on (it knows the step); raised hands ("hold my next priority") after it.
  const hands = (snap?.holds ?? []).filter((s) => s !== SEAT).map(name).filter(Boolean);
  const step = snap && state.step && state.phase === 'playing'
    ? [tw('label.step', { n: state.turn, step: STEP_LABEL[state.step] }), hands.length ? `✋ ${hands.join(', ')}` : ''].filter(Boolean).join(' · ')
    : null;
  if (state.players.length < 2) return { turn: null, acting: null, step };
  const { turn, acting } = turnMarks(state);
  return {
    step,
    turn: turn === null ? null : turn === SEAT ? tw('label.yourTurn') : tw('label.theirTurn', { name: name(turn) }),
    acting: acting === null ? null : acting === SEAT ? tw('label.yourPriority') : tw('label.toAct', { name: name(acting) }),
  };
}

export const TurnLabel = memo(function TurnLabel({ state, noStep }: { state: TableState; /** Landscape: the right column already says the step. */ noStep?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const all = turnLabelWords(state);
  const words = noStep ? { ...all, step: null } : all;
  if (!words.turn && !words.acting && !words.step) return null;
  return (
    <View style={styles.wrap} pointerEvents="none" testID="turn-label" accessibilityRole="text" accessibilityLabel={[words.turn, words.acting, words.step].filter(Boolean).join(', ')}>
      {words.turn ? <Text style={[styles.pill, styles.turn]} numberOfLines={1}>{words.turn}</Text> : null}
      {words.acting ? <Text style={[styles.pill, styles.acting]} numberOfLines={1}>{words.acting}</Text> : null}
      {words.step ? <Text style={[styles.pill, styles.step]} numberOfLines={1}>{words.step}</Text> : null}
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  wrap: { position: 'absolute' as const, top: 8, right: 8, alignItems: 'flex-end' as const, gap: 4, zIndex: Z.turnLabel, maxWidth: 200 },
  pill: { fontFamily: T.fontMedium, fontSize: 13, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' as const },
  turn: { backgroundColor: T.turn, color: T.onAccent },
  acting: { backgroundColor: T.priority, color: T.onPriority },
  step: { backgroundColor: T.panel, color: T.text, borderWidth: 1, borderColor: T.line },
}));
