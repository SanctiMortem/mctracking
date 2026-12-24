/**
 * Virtual table — whose turn it is and who must act, said in words on the table's top-right corner
 * (Gabo picked this over the glow on the mats, which smeared as the table zoomed): a gold pill for
 * the turn ("Your turn", "Ana's turn"), a violet one for who the table waits on ("Your priority",
 * "Ana to act"), and under them, plain, the turn and step ("Turn 6 · Main 1", Gabo's option B: the
 * step line under the table is gone), with any raised hands. Drawn on the screen, not on the mat, so
 * it stays sharp at any zoom. Solo shows the step alone.
 */
import { memo } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { STEPS, type Step, type TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { snapshotOf } from '@/rules/engine/live';
import { afterPhase } from '@/rules/engine/turn';
import type { RulesOverlay } from '@/rules/state/overlay';

import { STEP_LABEL } from './RulesPanel';
import { tableStyles } from './Sheet';
import { turnMarks } from './turnMarks';
import { tw } from './words';
import { Z } from './layers';
import { ComingUpPill } from './ComingUp';

const SEAT = 0;

/** "next: Attackers": the step after this one (untap and cleanup are never stopped in); after End, the turn ends. */
function nextStepWord(step: Step, overlay?: RulesOverlay): string {
  const i = STEPS.indexOf(step);
  // (Additional combat phases still to come: the turn goes back into combat, 500.8.)
  const after = step === 'end_of_combat' || step === 'main2' ? afterPhase(step === 'main2' ? 'main2' : 'combat', overlay).step : STEPS.slice(i + 1).find((s) => s !== 'cleanup' && s !== 'untap');
  return after ? tw('label.next', { step: STEP_LABEL[after] }) : tw('label.nextTurn');
}

/** The words of the two pills (null: none), for a table game seen from seat 0. */
export function turnLabelWords(state: TableState): { turn: string | null; acting: string | null; step: string | null } {
  const snap = snapshotOf(state);
  const name = (seat: number) => state.players[seat]?.name ?? '';
  // The turn and step, with the rules engine on (it knows the step); raised hands ("hold my next priority") after it.
  const hands = (snap?.holds ?? []).filter((s) => s !== SEAT).map(name).filter(Boolean);
  // …and where Next step goes from here (only when it would move: an empty stack, nothing asked).
  const next = snap && state.step && !snap.stack.items.length && !snap.pending ? nextStepWord(state.step, snap.overlay) : '';
  const step = snap && state.step && state.phase === 'playing'
    ? [tw('label.step', { n: state.turn, step: STEP_LABEL[state.step] }), next, hands.length ? `✋ ${hands.join(', ')}` : ''].filter(Boolean).join(' · ')
    : null;
  if (state.players.length < 2) return { turn: null, acting: null, step };
  const { turn, acting } = turnMarks(state);
  return {
    step,
    turn: turn === null ? null : turn === SEAT ? tw('label.yourTurn') : tw('label.theirTurn', { name: name(turn) }),
    acting: acting === null ? null : acting === SEAT ? tw('label.yourPriority') : tw('label.toAct', { name: name(acting) }),
  };
}

export const TurnLabel = memo(function TurnLabel({ state, noStep, onComingUp }: { state: TableState; /** Leave the step out (no caller does now: Gabo on the iPad couldn't find the step in landscape). */ noStep?: boolean; /** Delayed triggers waiting (603.7): a pill under the step that opens the "Coming up" list. */ onComingUp?: () => void }) {
  const styles = useThemedStyles(createStyles);
  // On a phone it keeps to the right part of the top, clear of the stack card on the left.
  const { width: winW } = useWindowDimensions();
  const all = turnLabelWords(state);
  const words = noStep ? { ...all, step: null } : all;
  const pill = onComingUp ? <ComingUpPill state={state} onPress={onComingUp} /> : null;
  if (!words.turn && !words.acting && !words.step) return pill ? <View style={styles.wrap} pointerEvents="box-none">{pill}</View> : null;
  return (
    <View style={[styles.wrap, { maxWidth: Math.min(240, Math.round((winW - 24) * 0.45)) }]} pointerEvents="box-none">
    <View style={styles.inner} pointerEvents="none" testID="turn-label" accessibilityRole="text" accessibilityLabel={[words.turn, words.acting, words.step].filter(Boolean).join(', ')}>
      {words.turn ? <Text style={[styles.pill, styles.turn]} numberOfLines={1}>{words.turn}</Text> : null}
      {words.acting ? <Text style={[styles.pill, styles.acting]} numberOfLines={1}>{words.acting}</Text> : null}
      {words.step ? <Text style={[styles.pill, styles.step]} numberOfLines={2}>{words.step}</Text> : null}
    </View>
    {pill}
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  wrap: { position: 'absolute' as const, top: 8, right: 8, alignItems: 'flex-end' as const, gap: 4, zIndex: Z.turnLabel, maxWidth: 240 },
  inner: { alignItems: 'flex-end' as const, gap: 4 },
  pill: { fontFamily: T.fontMedium, fontSize: 13, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' as const },
  turn: { backgroundColor: T.turn, color: T.onAccent },
  acting: { backgroundColor: T.priority, color: T.onPriority },
  step: { backgroundColor: T.panel, color: T.text, borderWidth: 1, borderColor: T.line },
}));
