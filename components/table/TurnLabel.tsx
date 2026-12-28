/**
 * Virtual table — whose turn it is and who must act, said in words on the table's top-right corner
 * (Gabo picked this over the glow on the mats, which smeared as the table zoomed): one pill for the
 * turn and step ("Your turn 6 · Main 1" in gold, "Ana's turn 6 · Main 1" plain), a violet one when the
 * table waits on somebody else ("Ana to act"), and any raised hands. Drawn on the screen, not on the mat, so
 * it stays sharp at any zoom. Solo shows the step alone.
 */
import { memo } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import type { Step, TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { snapshotOf } from '@/rules/engine/live';
import { phasesAfter } from '@/rules/engine/turn';
import type { RulesOverlay } from '@/rules/state/overlay';

import { askWords } from './askWords';
import { stepAfter, stepName } from './steps';
import { tableStyles } from './Sheet';
import { turnMarks } from './turnMarks';
import { tw } from './words';
import { Z } from './layers';
import { ComingUpPill } from './ComingUp';

const SEAT = 0;

/** "next: Attackers": the step after this one (untap and cleanup are never stopped in); after End, the turn ends. */
function nextStepWord(table: TableState, step: Step, overlay: RulesOverlay): string {
  // (Additional combat phases still to come: the turn goes back into combat, 500.8.)
  const after = step === 'end_of_combat' || step === 'main2' ? phasesAfter(step === 'main2' ? 'main2' : 'combat', overlay, [])() : stepAfter(step, { table, overlay });
  return after ? tw('label.next', { step: stepName(after) }) : tw('label.nextTurn');
}

/** Every seat with a hand raised, for one priority, for all of them, where they could answer, or before the turn ends (public). */
const raisedHands = (snap: ReturnType<typeof snapshotOf>) => [...new Set([...(snap?.holds ?? []), ...(snap?.holdAll ?? []), ...(snap?.holdCould ?? []), ...Object.keys(snap?.holdEnd ?? {}).map(Number)])];

/** The words of the two pills (null: none), for a table game seen from seat 0. */
export function turnLabelWords(state: TableState): { turn: string | null; acting: string | null; step: string | null } {
  const snap = snapshotOf(state);
  const name = (seat: number) => state.players[seat]?.name ?? '';
  // The turn and step, with the rules engine on (it knows the step); raised hands ("hold my next priority") after it.
  const hands = raisedHands(snap).filter((s) => s !== SEAT).map(name).filter(Boolean);
  // …and where Next step goes from here (only when it would move: an empty stack, nothing asked).
  const next = snap && state.step && !snap.stack.items.length && !snap.pending ? nextStepWord(state, state.step, snap.overlay) : '';
  const step = snap && state.step && state.phase === 'playing'
    ? [tw('label.step', { n: state.turn, step: stepName(state.step) }), next, hands.length ? `✋ ${hands.join(', ')}` : ''].filter(Boolean).join(' · ')
    : null;
  if (state.players.length < 2) return { turn: null, acting: null, step };
  const { turn, acting } = turnMarks(state);
  return {
    step,
    turn: turn === null ? null : turn === SEAT ? tw('label.yourTurn') : tw('label.theirTurn', { name: name(turn) }),
    acting: acting === null ? null : acting === SEAT ? tw('label.yourPriority') : tw('label.toAct', { name: name(acting) }),
  };
}

/** Somebody else is being asked something: "Ana is choosing: Sacrifice a creature". (The engine's public words: they never name a hidden card.) */
export function choosingWords(state: TableState): string | null {
  const p = snapshotOf(state)?.pending;
  const name = p && p.seat !== SEAT ? state.players[p.seat]?.name : undefined;
  if (!p || !name || !p.text) return null;
  const own = askWords(p.text, name, p.ask);
  return tw('sp.choosing', { name, what: own.startsWith(`${name}: `) ? own.slice(name.length + 2) : own });
}

/** This is an extra turn (500.7). */
const extraTurn = (state: TableState) => snapshotOf(state)?.overlay.orderFrom !== undefined;

/**
 * What is drawn: one line, "Your turn 3 · Main 1" (UX-02: three pills took 158 x 94 pt over the opponent's cards).
 * Where Next step goes is on the button itself, and "Your priority" is the bar's; only someone ELSE to act keeps a pill.
 */
function drawnWords(state: TableState, words: ReturnType<typeof turnLabelWords>, lane?: boolean): { line: string | null; mine: boolean; acting: string | null; hands: string | null } {
  const snap = snapshotOf(state);
  const hands = raisedHands(snap).filter((s) => s !== SEAT).map((s) => state.players[s]?.name).filter(Boolean).join(', ');
  const solo = state.players.length < 2;
  const mine = !solo && turnMarks(state).turn === SEAT;
  const step = words.step && state.step ? stepName(state.step) : null;
  // (With the combat lane open its track names the step, and says it better: two names for one moment were a riddle.)
  const said = !step ? words.turn
    : lane && !solo && words.turn ? (mine ? tw('label.yourTurnOnly', { n: state.turn }) : tw('label.theirTurnOnly', { name: state.players[state.activeSeat]?.name ?? '', n: state.turn }))
    : solo || !words.turn ? tw('label.step', { n: state.turn, step })
    : mine ? tw('label.yourTurnN', { n: state.turn, step }) : tw('label.theirTurnN', { name: state.players[state.activeSeat]?.name ?? '', n: state.turn, step });
  const line = said && extraTurn(state) ? `${said} · ${tw('sp.extraTurn')}` : said;
  return { line, mine, acting: !solo && turnMarks(state).acting === SEAT ? null : choosingWords(state) ?? words.acting, hands: hands ? `✋ ${hands}` : null };
}

export const TurnLabel = memo(function TurnLabel({ state, noActing, lane, onComingUp }: { state: TableState; /** The combat lane is open: one low pill, clear of the names under it. */ lane?: boolean; /** Who must act is said elsewhere (the small boards of a table of three or four stand where this pill goes). */ noActing?: boolean; /** Delayed triggers waiting (603.7): a pill under the step that opens the "Coming up" list. */ onComingUp?: () => void }) {
  const styles = useThemedStyles(createStyles);
  // It keeps to the right part of the top.
  const { width: winW } = useWindowDimensions();
  const all = turnLabelWords(state);
  const words = all;
  const full = drawnWords(state, words, lane);
  const drawn = noActing ? { ...full, acting: null, ...(lane ? { hands: null } : {}) } : full;
  const pill = onComingUp && !lane ? <ComingUpPill state={state} onPress={onComingUp} /> : null;
  if (!words.turn && !words.acting && !words.step) return pill ? <View style={styles.wrap} pointerEvents="box-none">{pill}</View> : null;
  return (
    <View style={[styles.wrap, lane && styles.wrapLane, { maxWidth: Math.min(300, Math.round((winW - 24) * 0.62)) }]} pointerEvents="box-none">
    <View style={styles.inner} pointerEvents="none" testID="turn-label" accessibilityRole="text" accessibilityLabel={[words.turn, choosingWords(state) ?? words.acting, lane ? drawn.line : words.step].filter(Boolean).join(', ')}>
      {drawn.line ? <Text style={[styles.pill, lane && styles.pillLane, drawn.mine ? styles.turn : styles.step]} numberOfLines={1} maxFontSizeMultiplier={lane ? 1 : 1.3}>{drawn.line}</Text> : null}
      {drawn.acting ? <Text style={[styles.pill, styles.acting]} numberOfLines={snapshotOf(state)?.overlay.combat ? 1 : 2} maxFontSizeMultiplier={1.3}>{drawn.acting}</Text> : null}
      {drawn.hands ? <Text style={[styles.pill, styles.step]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{drawn.hands}</Text> : null}
    </View>
    {pill}
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  wrap: { position: 'absolute' as const, top: 8, right: 8, alignItems: 'flex-end' as const, gap: 4, zIndex: Z.turnLabel, maxWidth: 240 },
  inner: { alignItems: 'flex-end' as const, gap: 4 },
  pill: { fontFamily: T.fontMedium, fontSize: 13, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' as const },
  wrapLane: { top: 5 },
  pillLane: { fontSize: 12, lineHeight: 16, paddingVertical: 3 },
  turn: { backgroundColor: T.turn, color: T.onAccent, borderWidth: 1, borderColor: T.turn },
  acting: { backgroundColor: T.priority, color: T.onPriority },
  step: { backgroundColor: T.panel, color: T.text, borderWidth: 1, borderColor: T.line },
}));
