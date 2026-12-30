/**
 * Virtual table — the rules engine's part of the board (Labs "Rules engine", docs/STACK_DESIGN.md §5):
 *
 *   RulesBar        the step line: the step, who has priority, Mana, the stack badge, Undo
 *   TurnButtons     the bottom bar's two buttons: End turn / Hold, and the big Next step / Pass / Resolve / Answer
 *   StackSheet      the stack, top first, with Remove; what the engine left to you; recent history
 *   ManaSheet       float mana at any time: every mana source you control, tap one into the pool
 *   QuestionPrompt  the choice a card gives you (may, pay, choose, scry, search, look at the top…)
 *
 * Plain lists in the app theme, no animation.
 */
import { choiceGroups, whereOf } from './choiceGroups';
import { GroupTitle, groupWords, inTurnOrder, ShownInQuestion, shownNow } from './reveals';
import { twinsAmong } from '@/game/tokenGroups';
import { askedCard, contextLine, promptContext } from './promptContext';
import { Feather } from '@expo/vector-icons';

import { faceDownLand, viewerName, shownDef } from '@/game/faceDown';
import { memo, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/contexts/ThemeContext';
import type { SeatId, Step, TableState } from '@/game';
import { makesWords, type FloatSource, type RulesControls } from '@/hooks/useRulesEngine';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { Answer, Question } from '@/rules/stack/resolve';
import { addPool, asSnow, costTotal, MANA_KEYS, payFromPool, poolOf, poolTotal, snowTotal, sourcesCover, type ManaKey, type ManaPool, type ManaSource, type SnowPool, USED_UP_RANK } from '@/rules/engine/mana';
import { canAct } from '@/rules/engine/autopass';
import { skipsAsks } from '@/rules/engine/asks';
import { blocksToCome, passLevelOf, refusedDeclaration, snapshotOf } from '@/rules/engine/live';
import { manaStrings } from '@/rules/engine/manaBoost';
import { withGrantedAbilities } from '@/rules/engine/statics';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { AppTheme } from '@/styles/themes/types';
import { BoardCard, otherSide } from './BoardCard';
import { ptOf, type PtEngine, ptText } from './pt';
import { CostPips, manaName, Pip, PoolPips, SourcePips } from './ManaPips';
import type { SpendAsk } from '@/rules/engine/manaLeft';
import { canTap, poolOfWay, spendTotal, spentAnswer, surelySpent, tapped, unitsOf, willHave } from './spendMana';
import { likeHand } from './handOrder';
import { type HandOrder, useHandOrderChoice } from './handOrderChoice';
import { manaAmountWords } from './manaAmount';
import { manaWords } from './logWords';
import { emptyTap, KeyboardScroll, useOutsideTap } from './KeyboardRoom';
import { ManaText } from './ManaText';
import { offeredOf, oneMoreOf } from './pilePick';
import { draftAmounts, draftKeyOf, drafts, setDraftAmounts } from './questionDraft';
import { bothClosed, SectionLabel } from './Sheet';
import { passAction, type PassTurn } from './usePassTurn';
import { poolStays, tiedLabel, tiedOf } from './tiedMana';
import { counterWords, twn } from './stateWords';
import { hintWords } from './actionWords';
import { castWays, wayLabel } from './focusActions';
import { spanish, tw, twHas } from './words';
import { Z } from './layers';
import { StackDetails } from './StackDetails';
import { itemDefId, leftWords, stackChoiceName, stackInfo, stackInfoLine, stackTargetName } from './stackInfo';
import type { RulesSnapshot } from '@/rules/engine/live';
import { peekCardWidth, peekSheetHeight } from './peekSize';
import { PeekStatus } from './PeekStatus';
import { LinkedCards } from './LinkedCards';
import { faceDownTitle, seenName, seesFace, withoutName } from './linked';
import { creatureNow, type CreatureNow, creatureWords, isLandNow, stateWords } from './creatureNow';
import { type Ask, costInWords, doingWords, noneWords, optionWords } from './askData';
import { askKind, askSub, askWords, plainWords } from './askWords';
import { whyWords } from './refusalWords';
import { combatWaits } from './laneWords';
import { nextStepSub, stepName } from './steps';

const SEAT = 0;

/** (Solo: this phone holds the computer's real face-down cards; their names never show, 708.5.) */
const nameOf = (state: TableState, iid: string) => (state.cards[iid]?.faceDown ? seenName(state, iid, SEAT) : viewerName(state, iid));

/** Why the engine says no: as it wrote it in English, in the table's own words in Spanish. */
function noWords(why: string): string {
  if (!spanish()) return /^Choose your (blocks|attackers) first/.test(why) ? hintWords(why)! : why;
  const sick = why.match(/has summoning sickness\b.*(\{[TQ]\})/);
  return sick ? tw('whyNot.sick', { t: sick[1] }) : hintWords(why) ?? why;
}

// ─── Bar ──────────────────────────────────────────────────────────────────────

/** The table waits on this phone for someone else's spell, ability or turn (not a question: those have their own prompt; not your own spell). */
export function isCalled(state: TableState, snap: RulesControls['snap']): boolean {
  const live = state.players.filter((p) => !p.lost).length > 1;
  const t = whoActs(state, snap);
  if (!(live && t.mine && t.kind === 'priority')) return false;
  // Someone else's spell or ability on top, or someone else's turn: your own spell isn't a call to respond.
  const top = snap.stack.items[snap.stack.items.length - 1];
  return top ? top.controller !== SEAT : state.activeSeat !== SEAT;
}

/**
 * The step line, just above the hand: the step in full, what the table waits for, floating mana,
 * then Mana, Stack and Undo. The turn's two buttons are TurnButtons, in the bottom bar.
 */
export function RulesBar({ state, rules, onStack, undo, stacked, onlyUndo }: { state: TableState; rules: RulesControls; onStack: () => void; undo?: { can: boolean; onPress: () => void }; /** Landscape: the words above, the buttons under them, in the right column. */ stacked?: boolean; /** Mana and Stack live elsewhere (the rail, the stack card): only Undo here. */ onlyUndo?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const { snap } = rules;
  const items = snap.stack.items.length;
  const asking = snap.pending?.seat === SEAT;
  const step = state.step ? stepName(state.step) : '—';
  const myPriority = snap.stack.priority === SEAT;
  // At a table: whose tap the game is waiting for (passing priority, 117.3d).
  const waitingFor = snap.stack.priority === null ? tw('rulesBar.empty') : tw('rulesBar.waitPass', { name: state.players[snap.stack.priority]?.name ?? tw('status.aPlayer') });
  // "Hold my next priority" (a raised hand): mine, and the other players' (public, like "hold on" in paper).
  const holds = [...(snap.holds ?? []), ...(snap.holdAll ?? []), ...(snap.holdCould ?? []), ...Object.keys(snap.holdEnd ?? {}).map(Number)];
  const nextMine = nextHeld(snap);
  const endMine = snap.holdEnd?.[String(SEAT)];
  const holdAllMine = (snap.holdAll ?? []).includes(SEAT);
  const othersHolding = [...new Set(holds.filter((x) => x !== SEAT))].map((x) => state.players[x]?.name).filter(Boolean) as string[];
  // Solo: the goldfish the engine attacks (life, poison, the most commander damage it took from one commander).
  const fish = snap.overlay.goldfish;
  // Floating mana (106.4): a helper; it empties every step.
  const mana = manaAmountWords(snap.pool?.[String(SEAT)]);
  const stays = poolStays(state, snap, rules.catalog?.behaviourOf, SEAT);
  // …and the mana kept apart from it (106.6): only for some things, or staying longer; its own pips with a few words.
  const tied = tiedOf(snap, SEAT);
  const fishCmdr = Math.max(0, ...Object.values(snap.overlay.commanderDamage?.[-1] ?? {}));
  // This phone must act (answer, or it holds priority): the line takes the priority colour.
  const mine = asking || (!snap.pending && myPriority);
  const words = (
    // Stacked (the landscape right column): not flex 1, which in a column of no set height is 0 high — the step
    // was invisible on tablets and phones in landscape (Gabo, iPad, 2026-12-12: "I can't find what phase I am in").
    <View style={stacked ? styles.barTextStacked : styles.barText} testID="step-words">
      <Text style={styles.step} numberOfLines={2}>{tw('label.step', { n: state.turn, step })}</Text>
      <Text style={[styles.sub, mine && { color: theme.colors.priority }]} numberOfLines={2}>
        {asking ? tw('rulesBar.asking')
          : snap.pending ? tw('rulesBar.waitAnswer', { name: state.players[snap.pending.seat]?.name ?? tw('status.aPlayer') })
          : items ? `${tw('rulesBar.onStack', { n: items })} · ${myPriority ? tw('rulesBar.yourPriority') : waitingFor}`
          : myPriority ? tw('label.yourPriority') : waitingFor}
        {holdAllMine ? ` · ${tw('hold.youAll')}` : (snap.holdCould ?? []).includes(SEAT) ? ` · ${tw('hold.youCould')}` : ''}
        {nextMine && !myPriority ? ` · ${tw('hold.you')}` : ''}
        {endMine ? ` · ${tw(endMine === 'once' ? 'hold.youEndOnce' : 'hold.youEnd')}` : ''}
        {othersHolding.length ? ` · ${tw('hold.others', { names: othersHolding.join(', ') })}` : ''}
        {fish ? ` · ${tw('players.goldfish', { life: fish.life })}${fish.poison ? ` (${tw('players.poison', { n: fish.poison })})` : ''}${fishCmdr ? ` · ${tw('rulesBar.cmdr', { n: fishCmdr })}` : ''}` : ''}
      </Text>
      {mana || tied.length ? (
        // The floating mana itself opens the Mana sheet.
        <Pressable style={styles.barPool} onPress={() => rules.openManaSheet(true)} accessibilityRole="button" accessibilityLabel={[mana ? tw('rulesBar.floating', { mana }) : '', stays && stays.kept !== 'none' ? stays.text : '', ...tied.map((t) => `${tw('mana.keptApart')}: ${manaAmountWords(t.mana)}, ${tiedLabel(t)}`)].filter(Boolean).join('; ')} hitSlop={6}>
          <PoolPips pool={snap.pool?.[String(SEAT)]} size={14} />
          {stays && stays.kept !== 'none' ? <Text style={styles.tiedText}>{tw(stays.kept === 'all' ? 'st2.keptShort' : 'st2.keptPart')}</Text> : null}
          {tied.map((t, i) => <TiedPips key={i} mana={t.mana} label={tiedLabel(t)} size={14} />)}
        </Pressable>
      ) : null}
    </View>
  );
  const buttons = (
    <>
      {onlyUndo ? null : <BarButton label={tw('card.mana')} onPress={() => rules.openManaSheet(true)} />}
      {onlyUndo ? null : <BarButton label={tw('rulesBar.stack', { n: items })} onPress={onStack} />}
      {undo ? (
        <Pressable onPress={undo.onPress} disabled={!undo.can} accessibilityRole="button" accessibilityLabel={tw('bar.undo')} style={({ pressed }) => [styles.undo, pressed && styles.pressed, !undo.can && styles.disabled]}>
          <Feather name="rotate-ccw" size={20} color={theme.colors.text.primary} />
        </Pressable>
      ) : null}
    </>
  );
  return stacked ? (
    <View style={styles.barStacked}>
      {words}
      <View style={styles.barRow}>{buttons}</View>
    </View>
  ) : (
    <View style={styles.bar}>
      {words}
      {buttons}
    </View>
  );
}

/**
 * The turn's two buttons, bottom right, by the thumb. The big one always does the next thing:
 * Answer (a question waits), Resolve (your own spell or ability), Pass (someone else's, or their
 * turn), Next step. It takes the priority colour when the table waits on this phone. The small one
 * is End turn; solo with a pile of triggers it resolves them all. At a table the big one has a small
 * chevron segment showing the pass setting (Auto, Targeted, Hold 1, Hold all): a tap pops the four
 * settings up above it, the way the zones button pops the piles (AUTO_PASS_DESIGN §9).
 */
export function TurnButtons({ state, rules, small = true, quiet, compact, stacked, setting: withSetting = true, settingIcon, passTurn }: { /** A hand card is lifted beside it (a tablet: nothing hides): the big button is not gold. */ quiet?: boolean; /** Room for the pass setting's icon only. */ settingIcon?: boolean; /** "Pass this turn", in End turn's place on an opponent's turn (usePassTurn). */ passTurn?: PassTurn; /** Room for the pass setting. */ setting?: boolean; /** The landscape column: the big button across, End turn and the pass setting side by side above it. */ stacked?: boolean; state: TableState; rules: RulesControls; /** The small button too (End turn, All); it gives way to a lifted card's buttons in portrait. */ small?: boolean; /** A narrow phone in portrait: tighter buttons and an icon for the pass setting, so the bar fits. */ compact?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // At a table, only the active player moves the turn on; the others pass priority.
  const table = state.players.length > 1;
  const notMyTurn = table && state.activeSeat !== SEAT;
  const { snap } = rules;
  const items = snap.stack.items.length;
  const asking = snap.pending?.seat === SEAT;
  const myPriority = snap.stack.priority === SEAT;
  const blocked = !myPriority || !!snap.pending;
  const called = isCalled(state, snap);
  const theirs = items > 0 && snap.stack.items[items - 1].controller !== SEAT;
  // One priority each: Hold every priority stays on.
  const holdAll = !!snap.holdAll?.includes(SEAT);
  const pass = () => rules.act(passAction(holdAll));
  // Two or more on the stack at a table with the auto-pass: the big button resolves the top item only and
  // stops for you again (117.3b: your priority comes back before the next one, so you can act in between,
  // as with Scion of the Ur-Dragon's two activations); the small one lets the whole stack go ("All").
  const oneByOne = resolveOneByOne(state, snap);
  const passOne = () => rules.act(passAction(holdAll, true));
  // Everyone else (or you) lost: there is no next step to offer.
  const over = !!state.players[SEAT]?.lost || (table && state.players.every((p) => p.seat === SEAT || p.lost));
  const endTurn = () => {
    // In the end step or cleanup, or with nothing left you could do, it just goes; else it asks once.
    const late = state.step === 'end' || state.step === 'cleanup';
    if (late || !canAct({ table: state, overlay: snap.overlay }, rules.catalog.behaviourOf, SEAT)) rules.act({ kind: 'advance', seat: SEAT, until: 'next_turn' });
    else setConfirmEnd(true);
  };
  const smallButton = !small ? null : passTurn?.offered ? (
        <TurnButton compact={compact} stacked={stacked} active={passTurn.on} label={tw(passTurn.on ? 'bar.passingTurn' : 'bar.passTurn')} a11y={tw(passTurn.on ? 'bar.passingTurnA11y' : 'bar.passTurnA11y')} onPress={passTurn.toggle} disabled={!passTurn.on && (!!asking || over)} />
      ) : oneByOne && !holdAll ? ( // (Holding every priority, he is stopped before each item: there is no "All".)
        <TurnButton compact={compact} stacked={stacked} label={tw('bar.all', { n: items })} a11y={tw('bar.allA11y', { n: items })} onPress={pass} disabled={blocked} />
      ) : !table && items > 1 ? (
        // Solo, a pile of triggers (Shalai and Hallar on every counter): resolve them all in one go, stopping at a question.
        <TurnButton compact={compact} stacked={stacked} label={tw('bar.all', { n: items })} onPress={() => rules.act({ kind: 'resolve_all', seat: SEAT })} disabled={blocked} />
      ) : (
        <TurnButton compact={compact} stacked={stacked} label={tw('bar.endTurn')} onPress={endTurn} disabled={notMyTurn || !!items || !!snap.pending || over} />
      );
  // A card is lifted from the hand (small is off): its Cast is the gold button, so this one steps back.
  const plain = !small && !stacked;
  // In another player's combat the Pass says where it leads too ("to blocks", "deal damage"): the stop before blocks looked like the blocks.
  const combatStop = !!snap.overlay.combat?.attackers.length && (state.step === 'declare_attackers' || state.step === 'declare_blockers');
  const waits = over ? null : combatWaits(state, snap);
  // Attacked, and this pass is the last thing before blocks: whether it leads to yours, or to none.
  const come = combatStop && state.step === 'declare_attackers' && !blocked && notMyTurn && snap.overlay.combat!.attackers.some((a) => a.defender === SEAT) ? blocksToCome(state, rules.catalog.behaviourOf, SEAT) : undefined;
  const bigButton = asking ? (
        <TurnButton big compact={compact} stacked={stacked} primary label={tw('bar.answer')} onPress={rules.reopenPrompt ?? (() => rules.showPrompt(true))} />
      ) : items ? (
        <TurnButton big compact={compact} stacked={stacked} primary={!quiet} called={called} label={theirs ? tw('bar.pass') : tw('bar.resolve')} a11y={oneByOne ? tw(theirs ? 'bar.passOneA11y' : 'bar.resolveOneA11y') : undefined} onPress={oneByOne ? passOne : pass} disabled={blocked} />
      ) : waits ? (
        // In a combat, and it is somebody else's move: said on the button itself, not a Pass that does nothing.
        <TurnButton big compact={compact} stacked={stacked} label={tw('stage.waits', { name: waits })} onPress={pass} disabled />
      ) : (
        <TurnButton big compact={compact} stacked={stacked} primary={!plain && !quiet} called={called} label={notMyTurn ? tw('bar.pass') : tw('bar.nextStep')} sub={notMyTurn && !combatStop ? undefined : nextStepSub(state.step, { table: state, overlay: snap.overlay }, come)} onPress={pass} disabled={blocked || over} />
      );
  // With a lifted card's buttons in the bar there is no room for the setting too (UX-06: "N…").
  const setting = table && !plain && withSetting ? <PassSetting rules={rules} iconOnly={settingIcon} compact={compact} stacked={stacked} resting={!!passTurn?.on || (state.activeSeat === SEAT && snap.endingTurn === state.turn)} ending={state.activeSeat === SEAT && snap.endingTurn === state.turn} /> : null;
  const confirm = (
      <Panel visible={confirmEnd} title={tw('endTurn.title')} subtitle={tw('endTurn.sub', { step: state.step ? stepName(state.step) : '' })} onClose={() => setConfirmEnd(false)}>
        <Row primary label={tw('endTurn.yes')} onPress={() => { setConfirmEnd(false); rules.act({ kind: 'advance', seat: SEAT, until: 'next_turn' }); }} />
        <Row label={tw('endTurn.no')} onPress={() => setConfirmEnd(false)} />
      </Panel>
  );
  return stacked ? (
    <View style={styles.turnStacked}>
      <View style={styles.turnStackedRow}>{smallButton}{setting}</View>
      {bigButton}
      {confirm}
    </View>
  ) : (
    <View style={[styles.turn, compact && styles.turnCompact]}>
      {smallButton}
      {bigButton}
      {setting}
      {confirm}
    </View>
  );
}

/**
 * The bottom bar resolves one item per tap (`pass` with `one`) when this phone holds priority at a table with
 * the auto-pass and two or more items are on the stack: without it the table would pass for you after the top
 * item resolved and let the rest go. Solo and older table games already resolve one per pass.
 */
export function resolveOneByOne(state: TableState, snap: RulesControls['snap']): boolean {
  return state.players.length > 1 && snap.flow === 'auto' && snap.stack.items.length > 1 && snap.stack.priority === SEAT && !snap.pending;
}

/** The standing choices, one at a time. "Hold next priority" (`nextHeld`) and "Hold before the turn ends" go on top of any of them. */
type PassMode = 'respond' | 'casts' | 'targeted' | 'could' | 'all';
/** The modes that are a raised hand, not a pass level. */
const isHold = (m: PassMode): m is 'could' | 'all' => m === 'could' || m === 'all';
/** "Hold next priority (once)" is waiting for its stop. */
const nextHeld = (snap: RulesControls['snap']): boolean => !!snap.holds?.includes(SEAT);

/** This seat's standing choice as one word: a standing hold first, else the pass level. */
export function passMode(snap: RulesControls['snap'], seat: SeatId = SEAT): PassMode {
  if ((snap.holdAll ?? []).includes(seat)) return 'all';
  if ((snap.holdCould ?? []).includes(seat)) return 'could';
  const level = passLevelOf(snap, seat);
  return level === 'computer' ? 'respond' : level; // (the computer's own level is never a person's)
}

/**
 * The pass setting, joined to the big Pass button: its face says what is on; a tap pops the settings up
 * above it with the current one marked. "Until something targets me" needs the table's auto-pass.
 */
/** The pass setting as an icon, for a narrow bar (its name stays in the accessibility label and the pop-up). */
const PASS_ICON: Record<PassMode | 'next', React.ComponentProps<typeof Feather>['name']> = { respond: 'zap', casts: 'fast-forward', targeted: 'crosshair', next: 'pause', could: 'help-circle', all: 'pause-circle' };

/** Wide enough that the ten options stand on a 390 × 844 phone without scrolling, in Spanish too (at 260 they were 720 to 780 tall). */
const PASS_POP_W = 340;

function PassSetting({ rules, compact, iconOnly, stacked, resting, ending }: { /** Its icon alone: a narrow phone in a combat has no room for the name (it stays in the accessibility label). */ iconOnly?: boolean; /** Their own End turn is running: it goes past "Hold before the turn ends" too. */ ending?: boolean; /** "Pass this turn" or End turn is running: Hold every priority (or when I could answer) is on, and counts again after this turn. */ resting?: boolean; rules: RulesControls; compact?: boolean; stacked?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const { snap } = rules;
  const mode = passMode(snap);
  const next = nextHeld(snap);
  const end = snap.holdEnd?.[String(SEAT)];
  const paused = !!resting && isHold(mode);
  const flow = snap.flow === 'auto';
  const level = passLevelOf(snap, SEAT);
  const choose = (m: PassMode) => {
    setOpen(false);
    if (m === mode) return;
    if (isHold(m)) { rules.act({ kind: 'hold', seat: SEAT, mode: m }); return; }
    // A level: the standing hold comes down (a Hold next stays), then the level is set.
    if (isHold(mode)) rules.act({ kind: 'hold', seat: SEAT, on: false, mode });
    if (m !== level) rules.act({ kind: 'pass_level', seat: SEAT, level: m });
  };
  // "Stop when I could respond" reads the hand: only against the computer (rules.local), where nobody learns it from the wait.
  // (Hold when I could answer picks among the stops the table's auto-pass would skip: without it there is nothing to add.)
  const standing: PassMode[] = !flow ? ['all', 'casts'] : ['targeted', 'could', ...(rules.local || level === 'respond' ? ['respond' as const] : []), 'all', 'casts'];
  const chooseNext = () => { setOpen(false); rules.act({ kind: 'hold', seat: SEAT, mode: 'next', ...(next ? { on: false } : {}) }); };
  /** What is on, in words: the one stop first, the standing choice, the end of the turn. */
  const said = [next ? tw('pass.next') : '', tw(`pass.${mode}`), paused ? tw('pass.allPausedHint') : '', end ? tw(end === 'once' ? 'pass.endOnceA11y' : 'pass.endAlwaysA11y') : ''].filter(Boolean).join('. ');
  const face = next ? 'next' : mode;
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  return (
    <View style={stacked && styles.fill}>
      {/* Its own layer (a Modal), anchored bottom right by the button: inside the bar it was clipped by the
          right column's turn area (overflow hidden, 2026-12-12) and drew nothing on the iPad. */}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} supportedOrientations={['portrait', 'landscape']}>
        <Pressable style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} onPress={() => setOpen(false)} accessibilityLabel={tw('common.close')} />
        <View style={[styles.passPop, { width: Math.min(PASS_POP_W, winW - insets.left - insets.right - 16), right: insets.right + 8, bottom: insets.bottom + 72, maxHeight: winH - insets.top - insets.bottom - 72 - 8 }]} testID="pass-pop">
          <View style={styles.passPopHead}>
            <Text style={[styles.passPopTitle, styles.fill]}>{tw('pass.title')}</Text>
            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel={tw('common.close')} testID="pass-pop-close" style={styles.passPopClose}><Text style={styles.close}>✕</Text></Pressable>
          </View>
          {/* Taller than a small phone in Spanish: the options scroll under the title. */}
          <ScrollView style={styles.scroller} contentContainerStyle={styles.passPopList}>
          {/* A row says what it does only while it is on (a screen reader always reads it): with a hint under each the list scrolled at 375 x 812. */}
          <SectionLabel>{tw('pass.onceHead')}</SectionLabel>
          <PassRow box on={next} label={tw('pass.next')} hint={next ? tw('pass.nextHint') : undefined} full={tw('pass.nextHint')} onPress={chooseNext} />
          {/* Apart from the standing choice below, whatever is picked there. It stays open: the check shows what was set. */}
          <View style={styles.passCaption}>
            <View style={{ flex: 1 }}>
              <Text style={styles.passRowText}>{tw('pass.end')}</Text>
              <Text style={styles.hint}>{tw(end && ending ? 'pass.endPausedHint' : 'pass.endHint')}</Text>
            </View>
          </View>
          {/* Side by side, so that every row can be 44 tall and nothing scrolls at 375 x 812. */}
          <View style={styles.passPair}>
          {(['once', 'always'] as const).map((when) => (
            <PassRow key={when} half box on={end === when} label={tw(when === 'once' ? 'pass.endOnce' : 'pass.endAlways')} full={tw(when === 'once' ? 'pass.endOnceHint' : 'pass.endAlwaysHint')} a11y={tw(when === 'once' ? 'pass.endOnceA11y' : 'pass.endAlwaysA11y')}
              onPress={() => rules.act({ kind: 'hold_end', seat: SEAT, when: end === when ? 'off' : when })} />
          ))}
          </View>
          {end ? <Text style={[styles.hint, styles.passPairHint]}>{tw(end === 'once' ? 'pass.endOnceHint' : 'pass.endAlwaysHint')}</Text> : null}
          {/* The standing choice, one of these. */}
          <SectionLabel>{tw('pass.alwaysHead')}</SectionLabel>
          {standing.map((m) => {
            const on = m === mode, full = tw(`pass.${m}Hint`);
            const now = !on ? null : paused ? tw('pass.allPausedHint') : m === 'casts' ? tw('pass.castsWarn') : null;
            return <PassRow key={m} on={on} label={tw(`pass.${m}`)} hint={on ? now ?? full : undefined} full={now ? `${now}. ${full}` : full} warn={on && m === 'casts'} onPress={() => choose(m)} />;
          })}
          <SectionLabel>{tw('pass.asksHead')}</SectionLabel>
          {/* What to do with a question nothing in the hand can answer (rules/engine/asks.ts). */}
          <View style={styles.passCaption}>
            <View style={{ flex: 1 }}>
              <Text style={styles.passRowText}>{tw('pass.asks')}</Text>
            </View>
          </View>
          {([false, true] as const).map((skip) => (
            <PassRow key={String(skip)} on={skipsAsks(snap, SEAT) === skip} label={tw(skip ? 'pass.asksSkip' : 'pass.asksAlways')} hint={skipsAsks(snap, SEAT) === skip ? tw(skip ? 'pass.asksSkipHint' : 'pass.asksAlwaysHint') : undefined} full={tw(skip ? 'pass.asksSkipHint' : 'pass.asksAlwaysHint')} a11y={`${tw('pass.asks')}: ${tw(skip ? 'pass.asksSkip' : 'pass.asksAlways')}`}
              onPress={() => { if (skipsAsks(snap, SEAT) !== skip) rules.act({ kind: 'ask_setting', seat: SEAT, skip }); }} />
          ))}
          </ScrollView>
        </View>
      </Modal>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={tw('pass.a11y', { mode: said })} testID="pass-setting"
        style={({ pressed }) => [styles.passSeg, compact && styles.passSegCompact, iconOnly && styles.passSegIcon, stacked && styles.passSegStacked, (next || isHold(mode)) && styles.passSegHold, open && styles.passSegOpen, pressed && styles.pressed]}>
        {/* The setting's name is on the button (Gabo: only an arrow showed), its icon above it when compact; in a combat on a narrow phone, a bolt alone whatever is set: a setting's own icon can be the recentre button's, right above it. */}
        <View style={styles.passSegIcons}>
          {compact || iconOnly ? <Feather name={iconOnly ? 'zap' : PASS_ICON[face]} size={iconOnly ? 18 : 13} color={theme.colors.text.primary} testID="pass-setting-icon" /> : <Feather name="chevron-up" size={14} color={theme.colors.text.primary} />}
          {end ? <Feather name="sunset" size={12} color={theme.colors.priority} /> : null}
        </View>
        {iconOnly ? null : <Text style={[styles.passSegText, compact && styles.passSegTextCompact]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75} testID="pass-setting-name">{tw(paused && !next ? `pass.face.${mode}Paused` : `pass.face.${face}`)}</Text>}
      </Pressable>
    </View>
  );
}

/** One line of the pass settings: a round mark for one of the list, a box for what goes on top of it. */
function PassRow({ on, box, half, label, hint, full = hint, warn, a11y, onPress }: { on: boolean; box?: boolean; /** Two of them share the line. */ half?: boolean; label: string; /** Under the label. */ hint?: string; /** Read out by a screen reader, also when it isn't shown. */ full?: string; warn?: boolean; a11y?: string; onPress: () => void }) {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={a11y ?? label} accessibilityHint={full}
      style={({ pressed }) => [styles.passRow, half && styles.fill, on && styles.passRowOn, pressed && styles.pressed]}>
      <Feather name={on ? (box ? 'check-square' : 'check') : box ? 'square' : 'circle'} size={14} color={on ? theme.colors.accent.primary : theme.colors.text.muted} />
      <View style={{ flex: 1 }}>
        <Text style={styles.passRowText}>{label}</Text>
        {hint ? <Text style={[styles.hint, warn && { color: theme.colors.status.warning }]}>{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Mana, beside More: the Mana sheet; floating mana shows on it as pips (106.4), kept-apart mana too (106.6). */
export function ManaButton({ rules, state, tall }: { rules: RulesControls; /** For whether the floating mana is kept as steps end. */ state?: TableState; /** The landscape rail: as tall as the piles. */ tall?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const { snap } = rules;
  const pool = poolOf(snap, SEAT);
  const mana = manaAmountWords(pool);
  const tied = tiedOf(snap, SEAT);
  const stays = state ? poolStays(state, snap, rules.catalog?.behaviourOf, SEAT) : null;
  const a11y = [mana ? tw('rulesBar.floating', { mana }) : tw('card.mana'), stays && stays.kept !== 'none' ? stays.text : '', ...tied.map((t) => `${tw('mana.keptApart')}: ${manaAmountWords(t.mana)}, ${tiedLabel(t)}`)].filter(Boolean).join('; ');
  return (
    <Pressable onPress={() => rules.openManaSheet(true)} accessibilityRole="button" accessibilityLabel={a11y} testID="mana-button"
      style={({ pressed }) => [styles.manaBtn, tall && styles.manaBtnTall, pressed && styles.pressed]}>
      {mana || tied.length ? (
        <View style={styles.manaPips}>
          <PoolPips pool={pool} size={13} />
          {stays && stays.kept !== 'none' ? <Text style={styles.tiedText} maxFontSizeMultiplier={1.2} testID="mana-kept">{tw(stays.kept === 'all' ? 'st2.keptShort' : 'st2.keptPart')}</Text> : null}
          {tied.map((t, i) => <TiedPips key={i} mana={t.mana} label={tiedLabel(t)} size={13} />)}
        </View>
      ) : <Text style={styles.btnText}>{tw('card.mana')}</Text>}
    </Pressable>
  );
}

/** One of the bottom bar's two turn buttons (also the by-hand Next turn / Draw with the engine off). */
export function TurnButton({ gives, tight, label, sub, onPress, big, primary, called, disabled, a11y, active, compact, stacked, roomy }: { /** The narrowest phones, with other buttons beside it: narrower than `compact`. */ tight?: boolean; /** Long words go on two lines before the button runs off the screen ("Siguiente turno"). */ gives?: boolean; /** A narrow bar with room to spare: a long word is not cut ("bloquear"). */ roomy?: boolean; label: string; /** A few words under the label: where Next step goes. */ sub?: string; /** The landscape column: fills its row. */ stacked?: boolean; onPress: () => void; big?: boolean; /** Narrow bar: tighter, and the label shrinks to fit rather than being cut. */ compact?: boolean; primary?: boolean; /** The table waits on this phone: the priority colour. */ called?: boolean; disabled?: boolean; a11y?: string; active?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y ?? label} accessibilityState={active !== undefined ? { selected: active, disabled: !!disabled } : { disabled: !!disabled }} accessibilityHint={sub}
      style={({ pressed }) => [styles.turnBtn, big && styles.turnBtnBig, compact && (big ? styles.turnBtnBigCompact : styles.turnBtnCompact), roomy && compact && !stacked && styles.turnBtnRoomy, tight && styles.turnBtnBigTight, gives && styles.turnBtnGives, stacked && (big ? styles.turnBtnBigStacked : styles.turnBtnStacked), (primary || active) && styles.btnPrimary, called && styles.turnBtnCalled, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={[styles.turnBtnText, big && styles.turnBtnTextBig, compact && (big ? styles.turnBtnTextBigCompact : styles.turnBtnTextCompact), (primary || active) && styles.btnTextPrimary, called && styles.turnBtnTextCalled]} numberOfLines={big && sub ? 1 : 2} maxFontSizeMultiplier={1.3} adjustsFontSizeToFit={compact} minimumFontScale={0.85}>{label}</Text>
      {big && sub ? <Text style={[styles.turnBtnSub, (primary || active) && styles.btnTextPrimary, called && styles.turnBtnTextCalled]} numberOfLines={compact ? 2 : 1} maxFontSizeMultiplier={1.2} adjustsFontSizeToFit minimumFontScale={0.85}>{sub}</Text> : null}
    </Pressable>
  );
}

function BarButton({ label, onPress, primary, disabled, a11y, active }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean; a11y?: string; active?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y ?? label} accessibilityState={active !== undefined ? { selected: active } : undefined}
      style={({ pressed }) => [styles.btn, (primary || active) && styles.btnPrimary, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={[styles.btnText, (primary || active) && styles.btnTextPrimary]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** Mana kept apart from the pool: its pips in a thin frame, with what is special about it ("only for Dragon spells"). */
export function TiedPips({ mana, label, size = 16, dim }: { mana: ManaPool; label: string; size?: number; dim?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.tied, dim && styles.disabled]} accessibilityLabel={`${manaAmountWords(mana)}: ${label}`} testID="tied-mana">
      <PoolPips pool={mana} size={size} countStyle={styles.tiedText} />
      <Text style={[styles.tiedText, { minWidth: 72 }]} numberOfLines={2}>{label}</Text>
    </View>
  );
}

// ─── A plain themed sheet ─────────────────────────────────────────────────────

/**
 * The sheet's main button, kept under the scrolling content instead of at its end (UX-04: Confirm left the
 * screen once a card was picked). Outside a Panel (tests, a body drawn alone) it is drawn in place.
 */
const FooterSlot = createContext<((node: React.ReactNode) => void) | null>(null);
function PanelFooter({ children }: { children: React.ReactNode }) {
  const put = useContext(FooterSlot);
  useLayoutEffect(() => { put?.(children); }); // each render: the button's label follows the picks
  useLayoutEffect(() => () => put?.(null), [put]);
  return put ? null : <>{children}</>;
}

/** Taps are ignored for a moment as a sheet comes up: the second half of a double tap landed on its rows (UX-07). */
const SHEET_GUARD_MS = 300;

/** Letters a panel's title may have at its full size, and the lines it may take. */
const LONG_TITLE = 60;
const TITLE_LINES = 5;

function Panel({ visible, title, subtitle, onClose, children, onShow, minimise, maxHeight, about }: { /** In place of four fifths of the screen. */ maxHeight?: number; /** What it is about: another one is read from the top. */ about?: string; visible: boolean; title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; onShow?: () => void; /** A question: closing only sets it aside ("Table"), the bar's Answer brings it back as it was. */ minimise?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [footer, setFooter] = useState<React.ReactNode>(null);
  // A question's words are never cut: a long title is smaller, and one too long for the header is whole in the body.
  const { width: winW } = useWindowDimensions();
  const small = title.length > LONG_TITLE;
  const over = title.length > ((Math.min(winW, 640) - (minimise ? 120 : 80)) / 8.5) * TITLE_LINES * 0.85;
  const beside = useOutsideTap(onClose);
  // (The button under it, put there just after the sheet is drawn, doesn't draw the content again.)
  const body = useMemo(() => (
    <KeyboardScroll key={about} style={styles.scroller} contentContainerStyle={styles.body}>{over ? <ManaText style={styles.promptAboutText} testID="panel-title-whole">{title}</ManaText> : null}{children}</KeyboardScroll>
  ), [styles, over, title, children, about]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onShow={onShow} supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView behavior="padding" style={styles.wrap} testID="keyboard-room">
        <Pressable style={styles.scrim} onPress={beside} accessibilityLabel={tw('common.close')} />
        <View style={[styles.panel, { paddingBottom: insets.bottom + 12 }, maxHeight ? { maxHeight } : null]} {...emptyTap}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <ManaText style={[styles.title, small && styles.titleSmall]} numberOfLines={over ? 2 : TITLE_LINES}>{title}</ManaText>
              {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
            </View>
            {minimise ? (
              <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={tw('ask.tableA11y')} testID="prompt-minimise" style={styles.minimise}>
                <Text style={styles.minimiseText}>{tw('ask.table')}</Text>
              </Pressable>
            ) : <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tw('common.close')} style={styles.closeBtn}><Text style={styles.close}>✕</Text></Pressable>}
          </View>
          <FooterSlot.Provider value={setFooter}>
            {body}
          </FooterSlot.Provider>
          {footer ? <View style={styles.footer} testID="panel-footer">{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface PicturedCard { def: ReturnType<typeof shownDef>; card: TableState['cards'][string]; hidden: boolean }
/** The card with this id for a row's picture, or undefined (a player, a token made a moment ago, a card this phone doesn't know). */
function cardIn(state: TableState, id: string): PicturedCard | undefined {
  const card = state.cards[id], def = card ? shownDef(state, card) : undefined;
  // (A face-down permanent someone else controls keeps its back.)
  return card && def ? { card, def, hidden: card.faceDown && card.controller !== SEAT } : undefined;
}

const bigWidth = (winH: number) => Math.round(Math.max(130, Math.min(230, winH * 0.21)));

/** The small picture of the card a row is about; a tap shows it large (over the row's words) and a second tap puts it back. */
function RowPicture({ card, label }: { card?: PicturedCard; label: string }) {
  const styles = useThemedStyles(createStyles);
  const { height } = useWindowDimensions();
  const [big, setBig] = useState(false);
  if (!card) return null;
  const name = card.hidden ? label : card.def?.name ?? label;
  return (
    <Pressable onPress={() => setBig(!big)} hitSlop={4} accessibilityRole="button" accessibilityLabel={tw(big ? 'choice.putBackA11y' : 'choice.seeA11y', { name })} testID={`row-card-${card.card.iid}`}>
      <BoardCard def={card.def} card={card.card} width={big ? bigWidth(height) : 52} large={big} peek={!card.hidden} />
    </Pressable>
  );
}

function Row({ card, ...row }: RowProps & { /** Its picture beside the words. */ card?: PicturedCard }) {
  const styles = useThemedStyles(createStyles);
  return card ? <View style={styles.pictureRow}><RowPicture card={card} label={row.label} /><View style={styles.pictureRowText}><WordsRow {...row} /></View></View> : <WordsRow {...row} />;
}

interface RowProps { /** Not in the first moment after it appears: the rows a double tap would hit. */ guard?: boolean; label: string; hint?: string; onPress?: () => void; selected?: boolean; danger?: boolean; primary?: boolean; disabled?: boolean }
function WordsRow({ label, hint, onPress, selected, danger, primary, disabled, guard }: RowProps) {
  const styles = useThemedStyles(createStyles);
  // (A row that casts for free or pauses the rules sat where the thumb had just pressed Cast.)
  const born = useRef(Date.now());
  const press = guard && onPress ? () => { if (Date.now() - born.current >= SHEET_GUARD_MS) onPress(); } : onPress;
  return (
    <Pressable onPress={press} disabled={disabled || !onPress} accessibilityRole="button" accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed }) => [styles.row, selected && styles.rowSelected, primary && styles.btnPrimary, pressed && styles.pressed, disabled && styles.disabled]}>
      <ManaText style={[styles.rowText, label.length === 1 && styles.rowSign, danger && styles.danger, primary && styles.btnTextPrimary]}>{label}</ManaText>
      {hint ? <ManaText style={[styles.hint, selected && styles.hintOn, primary && styles.btnTextPrimary]}>{hint}</ManaText> : null}
    </Pressable>
  );
}

// ─── Stack ────────────────────────────────────────────────────────────────────

/** "→ Grizzly Bears, Ana": what an item targets, in words. */
export function targetWords(state: TableState, targets: Record<string, { iid?: string; seat?: SeatId; stackId?: string }[]>, /** 601.2d: how its damage or counters are divided among them, as announced. */ division?: Record<string, number[]>): string {
  // A target on the stack (a counterspell's): the spell's name and whose it is, not "a spell" (A-10).
  const snap = state.rules as unknown as RulesSnapshot | undefined;
  const shares = Object.entries(targets).flatMap(([slot, ts]) => ts.map((_, k) => (division?.[slot]?.length === ts.length ? ` (${division[slot][k]})` : '')));
  const names = Object.values(targets).flat().map((t) => ('iid' in t && t.iid ? nameOf(state, t.iid) : 'seat' in t && t.seat !== undefined ? (t.seat === SEAT ? tw('stackInfo.you') : t.seat === -1 ? tw('stackSheet.goldfish') : state.players[t.seat]?.name ?? tw('status.aPlayer')) : 'stackId' in t && t.stackId ? stackTargetName(state, snap?.stack ? snap : undefined, t.stackId, SEAT) : tw('stackInfo.aSpell')));
  names.forEach((n, k) => { names[k] = `${n}${shares[k]}`; });
  return names.length ? `→ ${names.join(', ')}` : '';
}

/**
 * What a tap on a stack item shows, large: the spell's card, or the ability's source with that ability's
 * words. Every item opens: one with no card at the table (a copy, an ability whose source has left) shows
 * its name and what it does.
 */
export function stackPeek(state: TableState, rules: RulesControls, it: RulesControls['snap']['stack']['items'][number], caption: string): { iid: string; caption: string; ability?: string; name: string } {
  const iid = it.source.iid && state.cards[it.source.iid] ? it.source.iid : '';
  // How it was cast, the modes chosen, the card that gave the ability (A-02, A-18): in the caption too.
  let info: ReturnType<typeof stackInfo> | null = null;
  try { info = stackInfo(state, rules.snap, rules.catalog.behaviourOf, it); } catch { info = null; }
  const line = info ? stackInfoLine(info) : '';
  const own = it.kind !== 'spell' && it.ability && iid ? rules.abilitiesOf(iid, itemDefId(state, rules.catalog.behaviourOf, it)).find((a) => a.index === it.ability!.index)?.label : undefined;
  // A given ability isn't in the source's own text: its words come from what it does.
  const ability = own ?? (it.kind !== 'spell' ? info?.words ?? undefined : undefined);
  return { iid, caption: line ? `${caption} · ${line}` : caption, name: it.source.name, ...(ability ? { ability } : !iid || it.copy ? { ability: it.text } : {}) };
}

/** The card behind a stack item: the spell itself, or the ability's source with that ability's words. */
export function CardPeek({ state, rules, lines, onHost }: { state: TableState; rules: Pick<RulesControls, 'peek' | 'showPeek'>; /** Its status now (P/T, keywords, what it remembers), as the card details show it. */ lines?: (iid: string) => string[]; /** Open the permanent a linked card is under / exiled with. */ onHost?: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const p = rules.peek;
  // Reading the other side of a double-faced card: only here, nothing changes in the game.
  const [turned, setTurned] = useState(false);
  useEffect(() => setTurned(!!p?.turned), [p?.iid, p?.turned]);
  if (!p) return null;
  const card = p.iid ? state.cards[p.iid] : undefined;
  const def = card ? shownDef(state, card) : undefined;
  // Never a face this phone may not see (a face-down card of another player's, in solo the computer's too).
  const sees = !card || seesFace(state, card.iid, SEAT);
  // On the battlefield its size, counters and what is on it are public all the same (708.2); its own name stays out of them.
  const onField = !!card && state.players.some((x) => x.zones.battlefield.includes(card.iid));
  const back = card && sees ? otherSide(def, card.faceIndex) : null;
  const side = turned && back !== null ? back : null;
  const now = card ? lines?.(card.iid) ?? [] : [];
  const title = sees ? (side !== null ? def?.faces?.[side]?.name : undefined) ?? def?.name ?? p.name ?? tw('stackSheet.card') : card && onField ? faceDownTitle(state, card.iid) : tw('linked.faceDownCardTitle');
  const subtitle = card && !sees ? withoutName(state, card.iid, SEAT, p.caption ?? '') || undefined : p.caption;
  const room = { ...win, top: insets.top, bottom: insets.bottom, title, caption: subtitle };
  const width = peekCardWidth(room);
  return (
    <Panel visible title={title} subtitle={subtitle} maxHeight={peekSheetHeight(room)} about={p.iid} onClose={() => rules.showPeek(null)}>
      <View style={styles.peekCard}>{card && def ? (sees ? <BoardCard def={def} card={side !== null ? { ...card, faceIndex: side } : card} width={width} large full peek /> : <BoardCard def={undefined} card={{ ...card, faceDown: true }} width={width} />) : null}</View>
      {p.ability && sees ? <ManaText style={styles.peekAbility}>{p.ability}</ManaText> : null}
      {back !== null ? <Row label={tw(turned ? 'sc.thisSide' : 'sc.otherSide')} onPress={() => setTurned((v) => !v)} /> : null}
      {card && (sees || onField) ? <PeekStatus state={state} iid={card.iid} lines={sees ? now : now.map((l) => withoutName(state, card.iid, SEAT, l))} onOpen={(x) => rules.showPeek({ iid: x })} onHost={onHost} /> : null}
      {sees && (side !== null ? def?.faces?.[side]?.oracleText : def?.oracleText) ? <ManaText style={styles.note}>{(side !== null ? def?.faces?.[side]?.oracleText : def?.oracleText) ?? ''}</ManaText> : null}
    </Panel>
  );
}

/** What the engine could not check about an item, in the app's language where it is one it says often. */
function caveatWords(c: string): string {
  if (c === 'only the first time each turn') return tw('stackSheet.firstEach');
  if (c === 'only once each turn') return tw('stackSheet.onceEach');
  return c.startsWith('only if: ') ? tw('stackSheet.onlyIf', { what: c.slice(9) }) : c;
}

export const StackSheet = memo(function StackSheet({ visible, state, rules, onClose, onFix }: { visible: boolean; state: TableState; rules: RulesControls; onClose: () => void; /** "By hand…" on an item (targets, controller) or 'new' (an item with no card): ByHandSheet.tsx. */ onFix?: (id: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const { snap } = rules;
  const items = [...snap.stack.items].reverse();
  const history = snap.stack.history.slice(-6).reverse();
  return (
    <Panel visible={visible} title={tw('byHand.stack')} subtitle={tw(items.length ? 'stackSheet.topFirst' : 'stackSheet.none')} onClose={onClose}>
      {items.map((it, k) => (
        <View key={it.id} style={[styles.item, k === 0 && styles.itemTop]}>
          <Pressable style={styles.itemHead} onPress={() => rules.showPeek(stackPeek(state, rules, it, `${tw(it.kind === 'spell' ? 'ctx.spell' : it.kind === 'triggered' ? 'stackSheet.trigger' : 'stackSheet.ability')} · ${state.players[it.controller]?.name ?? ''}`))}
            accessibilityRole="button" accessibilityLabel={tw('stackSheet.showCard', { what: it.text })}>
            {it.source.iid && state.cards[it.source.iid] ? <BoardCard def={shownDef(state, state.cards[it.source.iid])} card={state.cards[it.source.iid]} width={44} /> : null}
            <View style={{ flex: 1 }}>
              <ManaText style={styles.rowText}>{it.text}</ManaText>
              {targetWords(state, it.targets, it.division) ? <Text style={styles.hint}>{targetWords(state, it.targets, it.division)}</Text> : null}
              <StackDetails state={state} rules={rules} item={it} />
            </View>
          </Pressable>
          <Text style={styles.hint}>
            {[twHas(`stackSheet.kind.${it.kind}`) ? tw(`stackSheet.kind.${it.kind}`) : it.kind, state.players[it.controller]?.name, it.edited ? tw('stackSheet.edited') : null, ...(it.caveats ?? []).map(caveatWords)].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.rowPair}>
            {items.length > 1 ? (
              <>
                <Row label={tw('sheets.moveUp')} disabled={k === 0} onPress={() => rules.act({ kind: 'fix', seat: SEAT, event: { type: 'fix_move', seat: SEAT, id: it.id, to: items.length - k, reason: 'moved up by hand' } })} />
                <Row label={tw('stackSheet.moveDown')} disabled={k === items.length - 1} onPress={() => rules.act({ kind: 'fix', seat: SEAT, event: { type: 'fix_move', seat: SEAT, id: it.id, to: items.length - k - 2, reason: 'moved down by hand' } })} />
              </>
            ) : null}
            <Row label={tw('stackSheet.remove')} hint={tw('stackSheet.removeHint')} danger onPress={() => rules.act({ kind: 'fix', seat: SEAT, event: { type: 'fix_remove', seat: SEAT, id: it.id, reason: 'removed by hand' } })} />
            {onFix ? <Row label={tw('byHand.stackFix')} hint={tw('byHand.stackFixHint')} onPress={() => onFix(it.id)} /> : null}
          </View>
        </View>
      ))}
      {onFix ? <Row label={tw('byHand.stackAdd')} onPress={() => onFix('new')} /> : null}
      {snap.notes.length ? (
        <>
          <Text style={styles.section}>{tw('stackSheet.leftToYou')}</Text>
          {snap.notes.slice(-8).reverse().map((n, i) => <ManaText key={i} style={styles.note}>{n}</ManaText>)}
        </>
      ) : null}
      {history.length ? (
        <>
          <Text style={styles.section}>{tw('stackSheet.history')}</Text>
          {/* Why it left: who countered it and with what, why it fizzled (A-10). */}
          {history.map((h) => <Text key={h.item.id} style={styles.note} testID={`stack-history-${h.item.id}`}>{`${h.item.text} — ${leftWords(state, h, SEAT)}`}</Text>)}
        </>
      ) : null}
    </Panel>
  );
}, bothClosed);

// ─── Long-press: just tap, or use a {T} ability ───────────────────────────────

export function TapPicker({ state, rules, onJustTap }: { state: TableState; rules: RulesControls; onJustTap: (iid: string) => void }) {
  const iid = rules.tapPicker;
  if (!iid || !state.cards[iid]) return null;
  const close = () => rules.pickTap(null);
  const list = rules.tapAbilities(iid);
  return (
    <Panel visible title={tw('stackSheet.tap', { name: nameOf(state, iid) })} subtitle={tw('stackSheet.tapSub')} onClose={close}>
      <Row label={tw('card.justTap')} hint={tw('stackSheet.noAbility')} onPress={() => { onJustTap(iid); close(); }} />
      {list.map((a) => (
        <Row key={`${a.face}-${a.index}`} primary={!a.disabled} disabled={!!a.disabled} label={a.label} hint={a.disabled ? noWords(a.disabled) : tw(a.mana ? 'stackSheet.tapMana' : 'stackSheet.tapCost')}
          onPress={() => { close(); if (a.mana && !a.cost) rules.act({ kind: 'activate', seat: SEAT, iid, index: a.index, face: a.face }); else rules.castOrActivate({ kind: 'activate', iid, index: a.index, face: a.face }); }} />
      ))}
    </Panel>
  );
}

// ─── Paying mana (601.2g-h) ───────────────────────────────────────────────────

/** A line of what a cost adds up to, in the player's language ("+ 2 (commander tax)"); card names stay. */
export const costLine = (l: string) => l.replace('(commander tax)', () => `(${tw('sa.lineTax')})`).replace('(cast this way)', () => `(${tw('sa.lineWay')})`).replace(/: at least (\d+)\)$/, (_, n: string) => `: ${tw('sa.lineLeast', { n })})`);
/** "{2}{G}{G}" → "2 G G" for reading. */
const costWords = (cost: string) => cost.replace(/\{([^}]+)\}/g, ' $1').trim();

/** Sources grouped by what they make: "3 × Forest-green", "2 × Swamp-black", "1 × B/G" (a dual). */
const engineOf = (rules: RulesControls): PtEngine | undefined => (rules.catalog ? { overlay: rules.snap.overlay, behaviourOf: rules.catalog.behaviourOf } : undefined);

export interface PayGroup { key: string; sources: ManaSource[]; makes: ManaPool; options?: ManaKey[]; names: string[]; /** Creatures (a land that is one too, a mana dork), under their own heading. */ alive?: CreatureNow; /** Used up for their mana (Treasures). */ gone?: true; /** What their mana may only pay for, what it gives, how long it stays (106.6). */ strings?: string }

/** The strings on the mana this source would make, in words ('' for plain mana). */
function stringsOf(state: TableState, s: ManaSource, engine?: PtEngine): string {
  const c = state.cards[s.iid];
  if (!c || !engine) return '';
  const a = withGrantedAbilities({ table: state, overlay: engine.overlay }, engine.behaviourOf, s.iid, engine.behaviourOf(c.copyOf ?? c.defId))?.faces[c.faceIndex]?.abilities[s.index];
  const t = a?.kind === 'activated' ? manaStrings(a.effects) : null;
  return t ? tiedLabel(t) : '';
}

/**
 * Sources by what they make, in the one order mana is tapped in (`rank`, manaSources.ts tapReluctance), so the list and
 * what is picked for you agree. Creatures never share a group with plain lands, nor Treasures with a rock that stays, so a
 * tap on the usual group doesn't spend one.
 */
export function payGroups(state: TableState, sources: ManaSource[], engine?: PtEngine): PayGroup[] {
  const by = new Map<string, PayGroup>();
  for (const s of [...sources].sort((a, b) => a.rank - b.rank)) {
    const alive = creatureNow(state, s.iid, engine);
    const makes = s.options?.length ? `opt:${s.options.join('')}:${poolTotal(s.makes)}${poolTotal(s.makes) !== (s.makes.any ?? 0) ? `:${s.makes.any ?? 0}` : ''}` : `fix:${MANA_KEYS.map((k) => `${k}${s.makes[k] ?? 0}`).join('')}`;
    const gone = !alive && s.rank >= USED_UP_RANK;
    // Mana with strings attached ("only for artifact spells") never shares a group with plain mana of the same colour.
    const strings = stringsOf(state, s, engine);
    const key = [alive ? `${makes}|${nameOf(state, s.iid)}|${alive.key}` : gone ? `${makes}|gone` : makes, ...(strings ? [strings] : [])].join('|');
    const g = by.get(key) ?? { key, sources: [], makes: s.makes, ...(s.options?.length ? { options: s.options } : {}), names: [], ...(alive ? { alive } : {}), ...(gone ? { gone: true as const } : {}), ...(strings ? { strings } : {}) };
    g.sources.push(s);
    const n = nameOf(state, s.iid);
    if (!g.names.includes(n)) g.names.push(n);
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => a.sources[0].rank - b.sources[0].rank || Number(!!a.alive) - Number(!!b.alive));
}

/** The heading over a group that isn't of the kind of the one before it (the first plain lands need none). */
function groupHeading(g: PayGroup, before?: PayGroup): string | null {
  const kind = (x: PayGroup) => (x.alive ? 'creatures' : x.gone ? 'gone' : 'plain');
  if (before ? kind(g) === kind(before) : !g.alive) return null;
  return g.alive ? tw(before ? 'creatureNow.also' : 'creatureNow.creatures') : tw(g.gone ? 'creatureNow.usedUp' : 'manaSheet.other');
}

/** Lands of yours that are tapped already, by name: what the lists of sources can't offer, said rather than missing. */
export function tappedLands(state: TableState, engine?: PtEngine): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of state.players) for (const iid of p.zones.battlefield) {
    const c = state.cards[iid];
    if (!c?.tapped || c.controller !== SEAT || !isLandNow(state, iid, engine)) continue;
    out.set(nameOf(state, iid), (out.get(nameOf(state, iid)) ?? 0) + 1);
  }
  return out;
}

function TappedNote({ state, engine }: { state: TableState; engine?: PtEngine }) {
  const styles = useThemedStyles(createStyles);
  const tapped = [...tappedLands(state, engine)];
  return tapped.length ? (
    <View style={[styles.payGroup, styles.tappedNote]} testID="tapped-lands" accessible accessibilityLabel={`${tw('creatureNow.tapped')}: ${tapped.map(([n, k]) => `${n} ×${k}`).join(', ')}`}>
      <Text style={[styles.payNames, { flex: 1 }]} numberOfLines={2}>{tapped.map(([n, k]) => `${n} ×${k}`).join(', ')}</Text>
      <Text style={styles.payUsedText}>{tw('list.tapped')}</Text>
    </View>
  ) : null;
}

/**
 * The words of a source's row: they take the width that is left, and when that is less than `base` points (more with
 * larger system text) the row wraps, so the mana or the buttons beside them get a line of their own instead of
 * squeezing the words to a letter a line.
 */
function useRowWords(base: number) {
  const { fontScale } = useWindowDimensions();
  return { flexGrow: 1, flexShrink: 1, flexBasis: base * Math.min(Math.max(fontScale || 1, 1), 2) };
}

/** The mana a set of picked sources makes, with chosen colours in place of "any". */
export function pickedPool(sources: ManaSource[], picked: string[], colors: Record<string, ManaKey>): SnowPool {
  let pool: SnowPool = {};
  for (const iid of picked) {
    const s = sources.find((x) => x.iid === iid);
    if (!s) continue;
    const c = colors[iid];
    const made: ManaPool = c && s.makes.any ? { ...s.makes, any: undefined, [c]: (s.makes[c] ?? 0) + s.makes.any } : s.makes;
    pool = addPool(pool, s.snow ? asSnow(made) : made);
  }
  return pool;
}

const COLOUR_WORD: Partial<Record<ManaKey, string>> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };

/** The sources of a pay sheet, grouped by what they make: tap a group to use one more of it (a dual asks which colour), "used −" to use one less. */
function SourceGroups({ state, engine, sources, picked, need, setPicked, setColors, choosing, setChoosing }: {
  /** Mana still missing: a group offers to use as many as that takes in one tap (four Treasures). */ need: number;
  state: TableState; engine?: PtEngine; sources: ManaSource[]; picked: string[]; setPicked: React.Dispatch<React.SetStateAction<string[]>>; setColors: React.Dispatch<React.SetStateAction<Record<string, ManaKey>>>;
  /** The group whose colour is being asked. */ choosing: string | null; setChoosing: (key: string | null) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const words = useRowWords(80);
  const use = (g: PayGroup, color?: ManaKey) => {
    const next = g.sources.find((s) => !picked.includes(s.iid));
    if (!next) return;
    if (g.options?.length && !color) { setChoosing(g.key); return; }
    setChoosing(null);
    setPicked((p) => [...p, next.iid]);
    if (color) setColors((c) => ({ ...c, [next.iid]: color }));
  };
  // (Not for a dual: each of those asks its colour. "Any colour" pays whatever the cost still needs.)
  const several = (g: PayGroup) => (g.options?.length && g.options.length < 5 ? 0 : Math.min(g.sources.filter((s) => !picked.includes(s.iid)).length, Math.ceil(need / Math.max(1, poolTotal(g.makes)))));
  const useMany = (g: PayGroup, n: number) => { setChoosing(null); setPicked((p) => [...p, ...g.sources.filter((s) => !p.includes(s.iid)).slice(0, n).map((s) => s.iid)]); };
  const drop = (g: PayGroup) => {
    const last = [...picked].reverse().find((iid) => g.sources.some((s) => s.iid === iid));
    if (last) setPicked((p) => p.filter((x) => x !== last));
  };
  return (
    <>
      {payGroups(state, sources, engine).map((g, at, all) => {
        const used = g.sources.filter((s) => picked.includes(s.iid)).length;
        const left = g.sources.length - used;
        const many = several(g);
        return (
          <View key={g.key}>
            {groupHeading(g, all[at - 1]) ? <Text style={styles.manaSection}>{groupHeading(g, all[at - 1])}</Text> : null}
            {/* (Never `disabled`: the minus is inside it, and a browser sends no press to what is inside a disabled button.) */}
            <Pressable onPress={() => use(g)} accessibilityState={{ disabled: !left }} accessibilityRole="button" accessibilityLabel={`${tw('pay.groupA11y', { names: g.names.join(', '), left, total: g.sources.length })}${g.alive ? `, ${creatureWords(g.alive)}` : ''}${g.strings ? `, ${g.strings}` : ''}${used ? `, ${tw('pay.usedA11y', { n: used })}` : ''}`}
              style={({ pressed }) => [styles.payGroup, used > 0 && styles.rowSelected, pressed && styles.pressed, !left && !used && styles.disabled]}>
              <SourcePips makes={g.makes} options={g.options} size={24} countStyle={styles.manaLabel} />
              <Text style={styles.payCount}>{`× ${g.sources.length}`}</Text>
              <View style={words}>
                <Text style={[styles.payNames, used > 0 && styles.payNamesOn]} numberOfLines={1}>{g.names.join(', ')}</Text>
                {g.alive ? <Text style={[styles.hint, used > 0 && styles.hintOn]} numberOfLines={2}>{creatureWords(g.alive)}</Text> : null}
                {g.strings ? <Text style={[styles.hint, used > 0 && styles.hintOn]} numberOfLines={3}>{g.strings}</Text> : null}
              </View>
              {many > 1 || used ? (
                <View style={styles.payButtons}>
                  {many > 1 ? (
                    <Pressable onPress={() => useMany(g, many)} hitSlop={8} accessibilityRole="button" accessibilityLabel={tw('st2.useManyA11y', { n: many, name: g.names[0] })} style={styles.payUsed}>
                      <Text style={styles.payUsedText}>{tw('st2.useMany', { n: many })}</Text>
                    </Pressable>
                  ) : null}
                  {used ? (
                    <Pressable onPress={() => drop(g)} hitSlop={8} accessibilityRole="button" accessibilityLabel={tw('pay.lessA11y', { name: g.names[0] })} style={styles.payUsed}>
                      <Text style={styles.payUsedText}>{tw('pay.used', { n: used })}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </Pressable>
            {choosing === g.key ? (
              <View style={styles.payChoose}>
                <Text style={styles.hint}>{tw('pay.colour')}</Text>
                {g.options!.map((k) => (
                  <Pressable key={k} onPress={() => use(g, k)} accessibilityRole="button" accessibilityLabel={tw('pay.makeA11y', { colour: tw(`askq.w.${COLOUR_WORD[k] ?? 'colorless'}`) })} hitSlop={6}>
                    <Pip k={k} size={30} />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      <TappedNote state={state} engine={engine} />
    </>
  );
}

/** "{2}", "{2} + 2 life": all a payment asks for, in the app's language. */
const askedCost = (q: PayQuestion, x?: number) => {
  const also = q.mana?.also;
  const mana = (q.mana?.cost ?? q.costs).replace(/\{X\}/gi, x === undefined ? '{X}' : `{${x}}`);
  return also ? `${mana} + ${costInWords(also).words}` : mana;
};
type PayQuestion = Extract<Question, { kind: 'pay' }>;

/** "Pay {G} to draw a card?": a payment asked for while something resolves, and what it buys (or what happens without it), in the app's language. */
export function payTitle(q: PayQuestion): string {
  const no = q.buys?.ifNot;
  return no ? `${payFor(q)} ${tw('resolvePay.ifNot', { words: (no.data && doingWords(no.data)) || no.words })}` : payFor(q);
}
function payFor(q: PayQuestion): string {
  const cost = askedCost(q);
  const b = q.buys;
  if (!b) return tw('resolvePay.plain', { cost });
  const s = b.say;
  const n = s?.n ?? 1;
  const name = s?.name ?? '';
  if (b.pay) {
    if (s?.do === 'draw') return tw(n === 1 ? 'resolvePay.toDraw' : 'resolvePay.toDrawMany', { cost, n });
    if (s?.do === 'cast') return tw('resolvePay.toCast', { cost, name });
    if (s?.do === 'token') return tw('resolvePay.toToken', { cost, name });
    const does = b.data && doingWords(b.data);
    return does ? tw('resolvePay.toDo', { cost, words: does }) : tw('resolvePay.to', { cost, words: b.words });
  }
  if (s?.do === 'draw') return tw(n === 1 ? 'resolvePay.orDraw' : 'resolvePay.orDrawMany', { cost, n });
  if (s?.do === 'token') return s.by ? tw('resolvePay.orTheirToken', { cost, name, by: s.by }) : tw('resolvePay.orToken', { cost, name });
  if (s?.do === 'countered') return tw('resolvePay.orCountered', { cost, name });
  if (s?.do === 'sacrificed') return tw('resolvePay.orSacrificed', { cost, name });
  if (s?.do === 'lose_life') return tw('resolvePay.orLoseLife', { cost, n });
  return tw('resolvePay.or', { cost, words: (b.data && doingWords(b.data)) || b.words });
}

/** A question's line wherever it is drawn (its sheet, the call bar, the plain answers): one asking for mana says what the payment is for. */
export const questionTitle = (q: Question | undefined, text: string, me?: string, ask?: Ask) => (q?.kind === 'pay' && q.mana ? payTitle(q) : q?.kind === 'choose_option' && q.ask?.key === 'keepMana' && !q.spend ? tw('askq.keepManaOld', { card: String(q.ask.p?.card ?? '') }) : askWords(q?.text ?? text, me, q ? q.ask : ask));

/**
 * A cost asked for while a spell or ability resolves (118.12), inside the question: tap the sources (floating mana is
 * used first), choose X, or don't pay. All of it is paid or nothing is. "I paid another way" stays last, asks twice,
 * and tells everyone.
 */
function ResolvePay({ state, rules, q, answer, skip }: { state: TableState; rules: RulesControls; q: PayQuestion; answer: (a: Answer) => void; skip: () => void }) {
  const styles = useThemedStyles(createStyles);
  const [x, setX] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [colors, setColors] = useState<Record<string, ManaKey>>({});
  const [choosing, setChoosing] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const low = useWindowDimensions().height < 480;
  const { resolvePay, snap } = rules;
  // (`snap`: what is untapped and floating is read again after any step.)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ask = useMemo(() => resolvePay?.(q, x) ?? null, [resolvePay, snap, q, x]);
  useEffect(() => { setPicked(ask?.suggested ?? []); setColors({}); setChoosing(null); }, [ask]);
  if (!ask) return null;
  const pool = poolOf(snap, SEAT);
  const floating = poolTotal(pool) > 0;
  const chosen = ask.sources.filter((s) => picked.includes(s.iid)).map((s) => { const c = colors[s.iid]; return c && s.makes.any ? { ...s, options: [c] } : s; });
  const covers = [ask.parts, ...(ask.lifeParts ? [ask.lifeParts] : [])].some((parts) => sourcesCover(pool, parts, chosen));
  const paying = addPool(pool, pickedPool(ask.sources, picked, colors));
  const cost = askedCost(q, ask.x);
  const names = [...new Set(chosen.map((s) => nameOf(state, s.iid)))].map((n) => { const k = chosen.filter((s) => nameOf(state, s.iid) === n).length; return k > 1 ? `${n} ×${k}` : n; }).join(', ');
  const withX = ask.x !== undefined ? { x: ask.x } : {};
  const pay = () => answer({ sources: chosen.map((s) => ({ iid: s.iid, index: s.index, ...(colors[s.iid] ? { color: colors[s.iid] } : {}) })), ...withX });
  const others = rules.floatSources?.().some((f) => !f.disabled && f.iids.some((iid) => !ask.sources.some((s) => s.iid === iid && s.index === f.index)));
  const dont = <Row key="dont" primary={!covers} label={tw('resolvePay.dont')} onPress={() => answer(false)} />;
  return (
    <>
      {ask.x !== undefined ? (
        <View style={styles.payLine} accessibilityLabel={`X = ${ask.x}`}>
          <Text style={styles.payCount}>X</Text>
          <Row label="−" disabled={ask.x <= 0} onPress={() => setX((v) => Math.max(0, v - 1))} />
          <Text style={styles.payCount}>{ask.x}</Text>
          <Row label="+" onPress={() => setX((v) => v + 1)} />
        </View>
      ) : null}
      <View style={styles.payHead}>
        <CostPips cost={ask.x !== undefined ? ask.cost.replace(/\{X\}/gi, ask.x ? `{${ask.x}}` : '') || '{0}' : ask.cost} size={26} />
        {q.mana?.also ? <Text style={styles.hint}>{`+ ${cost.split(' + ').slice(1).join(' + ')}`}</Text> : null}
      </View>
      {floating ? (
        <View style={styles.payLine}>
          <Text style={styles.hint}>{tw('resolvePay.floating')}</Text>
          <PoolPips pool={pool} size={18} countStyle={styles.hint} />
        </View>
      ) : null}
      {(ask.tied ?? []).map((t, i) => (
        <View key={`tied-${i}`} style={styles.payLine}>
          <TiedPips mana={t.mana} label={t.label} size={18} dim={t.pays === 'no'} />
          <Text style={styles.hint}>{t.pays === 'yes' ? (t.used ? tw('mana.paysFirst', { n: t.used }) : tw('mana.notNeeded')) : t.pays === 'ask' ? tw('mana.willAsk') : tw('mana.cantPay')}</Text>
        </View>
      ))}
      {ask.suggested === null ? <Text style={styles.hint}>{tw(others ? 'resolvePay.makeFirst' : 'resolvePay.notEnough')}</Text> : null}
      <SourceGroups state={state} engine={engineOf(rules)} sources={ask.sources} picked={picked} need={covers ? 0 : costTotal(ask.parts) - poolTotal(paying)} setPicked={setPicked} setColors={setColors} choosing={choosing} setChoosing={setChoosing} />
      {poolTotal(paying) ? (
        <View style={styles.payLine}>
          <Text style={styles.hint}>{tw(covers ? 'resolvePay.paying' : 'resolvePay.short')}</Text>
          <PoolPips pool={paying} size={18} countStyle={styles.hint} />
        </View>
      ) : null}
      {/* Always on screen, as on the pay sheet: the list of sources scrolls above it (side by side on a phone on its side, to leave it room). */}
      <PanelFooter>
        <View style={low ? styles.footerRow : styles.footerStack}>
          <View style={low ? styles.footerWide : null}>
            {covers ? <Row primary label={names ? tw('resolvePay.payTapping', { cost, names }) : tw('resolvePay.pay', { cost })} onPress={pay} /> : <Row disabled label={tw('resolvePay.pay', { cost })} onPress={() => {}} />}
          </View>
          <View style={low ? styles.footerNarrow : null}>{dont}</View>
        </View>
      </PanelFooter>
      {others ? <Row label={tw('resolvePay.makeMana')} hint={tw('resolvePay.makeManaHint')} onPress={() => rules.openManaSheet(true)} /> : null}
      <Row guard label={tw('ask.byHand')} hint={tw('ask.byHandHint')} onPress={skip} />
      {sure ? (
        <>
          <ManaText style={styles.warn}>{tw('resolvePay.selfSure', { cost: askedMana(q, ask.x) })}</ManaText>
          <Row label={tw('resolvePay.selfYes')} onPress={() => answer({ self: true, ...withX })} />
          <Row label={tw('resolvePay.back')} onPress={() => setSure(false)} />
        </>
      ) : <Row label={tw('resolvePay.self')} hint={tw('resolvePay.selfHint')} onPress={() => setSure(true)} />}
    </>
  );
}
/** "convoke", "convoke or delve": the game's own words, as printed. */
const helpWords = (h: { keyword: string }[]) => h.map((x) => x.keyword).join(tw('passingOn.or'));
const askedMana = (q: PayQuestion, x?: number) => (q.mana?.cost ?? '').replace(/\{X\}/gi, x === undefined ? '{X}' : `{${x}}`);

/** "Pay 3 life", "Sacrifice a land": the yes of a payment question. */
const payWords = (costs: string) => { const c = costInWords(costs); return c.act ? `${c.words.charAt(0).toUpperCase()}${c.words.slice(1)}` : tw('ask.pay', { cost: c.words }); };

/**
 * The pay sheet: the cost as pips, your untapped sources grouped by what they make (tap a group to
 * use one more of it; a dual or any-colour source asks which colour), what you're paying as pips,
 * and the floating pool. Auto-pay picks the engine's suggestion; "I paid it myself" takes nothing.
 */
export function PaySheet({ state, rules, held }: { state: TableState; rules: RulesControls; /** Another sheet is still fading out: iOS would drop this one. */ held?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const ask = rules.payAsk;
  const [picked, setPicked] = useState<string[]>([]);
  const [colors, setColors] = useState<Record<string, ManaKey>>({});
  const [choosing, setChoosing] = useState<string | null>(null);
  const [confirmShort, setConfirmShort] = useState(false);
  useEffect(() => { setPicked(ask?.suggested ?? []); setColors({}); setChoosing(null); setConfirmShort(false); }, [ask]);
  // The ways to cast it, only for a cast opened to choose its way. Worked out when the sheet opens for a card and when the
  // game changes, not at every render (a tap on a mana source redraws the sheet). The rows are the card's own, so a way that
  // can't be done now says why.
  const wayOf = ask?.kind === 'cast' && ask.way ? ask.iid : null;
  const { cardActions } = rules;
  const ways = useMemo(() => (wayOf ? castWays(cardActions(wayOf)) : []), [wayOf, cardActions, state]);
  const { payableWays } = rules;
  // Mana abilities with a cost of their own (a filter land's {1}, a Signet's): used first, from here. (Read again when the sheet or the table changes, not at every tap on a source.)
  const { manaFirst } = rules;
  const first = useMemo(() => (ask ? manaFirst?.(ask) ?? [] : []), [ask, manaFirst, state]);
  const canPay = useMemo(() => (ways.length >= 2 ? payableWays?.(ways) ?? [] : []), [ways, payableWays]);
  if (!ask || held) return null;
  const floatingPool = poolOf(rules.snap, SEAT);
  const floating = poolTotal(floatingPool) > 0;
  const paying = addPool(floatingPool, pickedPool(ask.sources, picked, colors));
  const paid = poolTotal(paying);
  const short = paid < ask.total;
  const covers = payFromPool(paying, ask.parts) !== null;
  // {S} (107.4h): how much of what is being paid comes from snow sources.
  const snow = ask.parts.snow ? tw('pay.snow', { n: Math.min(snowTotal(paying), ask.parts.snow), of: ask.parts.snow }) : null;
  // (Your own card being turned up: its name, not "Face-down creature 1 (…)".)
  const name = ask.backFace?.name ?? (ask.kind === 'turn_up' ? state.defs[state.cards[ask.iid]?.defId]?.name : undefined) ?? nameOf(state, ask.iid);
  const kind = ask.kind === 'cast' ? 'Cast' : ask.kind === 'turn_up' ? 'TurnUp' : ask.kind === 'unlock' ? 'Unlock' : 'Activate';
  const autoPay = ask.suggested;
  // Life it takes: 2 for each Phyrexian symbol paid so (107.4f), and what the rest of its cost says. Said before anything is paid.
  const life = 2 * (ask.byLife ?? []).reduce((n, r) => n + r.count, 0) + (ask.life ?? 0), mine = state.players[SEAT]?.life ?? 0;
  // 702.51, 702.126, 702.66: what the mana leaves may be paid by tapping or exiling, asked as it is cast: that isn't paying too little.
  const helped = short && (ask.helps ?? []).reduce((n, h) => n + h.max, 0) >= ask.total - paid;
  // What the button does, in the words of what is happening: "anyway" is only for paying less than the rules ask.
  const confirm = picked.length ? tw(`pay.tap${kind}`, { n: picked.length }) : !ask.total && life ? twn(`pay.life${kind}`, life) : !ask.total ? tw(ask.free ? 'pay.freeCast' : (ask.tied ?? []).some((t) => t.used) ? `pay.floating${kind}` : `pay.nothing${kind}`)
    : floating && paid ? tw(`pay.floating${kind}`) : helped ? tw('pay.helpCast', { how: helpWords(ask.helps!) }) : tw(`pay.anyway${kind}`);
  // Too little for this way while another on the sheet can be paid: what to do is said, not "anyway".
  const elsewhere = short && !helped && canPay.some((w) => w !== ask.way);
  const go = () => rules.pay(ask, { sources: picked, colors });
  // (The plain way is told apart by the card's own cost, as the others are by theirs.)
  const printed = ways.length ? state.defs[state.cards[ask.iid]?.defId]?.manaCost ?? '' : '';
  const m = ask.modes;
  const modesTitle = !m ? '' : [m.min === m.max ? tw('pay.modes', { n: m.min }) : tw('pay.modesMany', { min: m.min, max: m.max }), m.entwine ? tw('pay.modesEntwine', { cost: m.entwine }) : ''].filter(Boolean).join(' ');
  // Paying waits for the choices that make the total: enough modes, and what emerge sacrifices.
  const waiting = m && m.picked.length < m.min ? tw('pay.chooseModes') : ask.choice && ask.choice.pick === undefined ? tw('pay.chooseCost') : ask.emerge && !ask.emerge.pick ? tw('pay.chooseSacrifice') : null;
  return (
    <Panel visible title={tw(ask.faceDown ? 'pay.titleFaceDown' : `pay.title${kind}`, { name })} subtitle={tw(floating ? 'pay.floatingFirst' : 'pay.sub')} onClose={rules.closePay}>
      {/* A card with two or more ways to cast it: they are chosen here, on the sheet Cast opens. */}
      {ways.length >= 2 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={tw('pay.ways')} testID="pay-ways">
          <Text style={styles.hint}>{tw('pay.ways')}</Text>
          {ways.map((w) => {
            const on = w.label === ask.way;
            return (
              <Row key={w.label} label={`${on ? '● ' : '○ '}${wayLabel(w)}${w.label === 'Cast' && printed ? ` ${printed}` : ''}`} hint={hintWords(w.disabled ?? w.hint)} disabled={!!w.disabled && !on} onPress={on ? () => {} : () => rules.castVia(w)} />
            );
          })}
        </View>
      ) : null}
      {ask.x !== undefined ? (
        <View style={styles.payLine} accessibilityLabel={tw('paySheet.xIs', { n: ask.x })}>
          <Text style={styles.payCount}>X</Text>
          <Row label="−" disabled={ask.x <= (ask.xMin ?? 0)} onPress={() => rules.setPayX(ask.x! - 1)} />
          <Text style={styles.payCount}>{ask.x}</Text>
          <Row label="+" onPress={() => rules.setPayX(ask.x! + 1)} />
          <Text style={styles.hint}>{tw('paySheet.total', { n: ask.total })}</Text>
        </View>
      ) : null}
      {/* 601.2b: optional additional costs, announced here so the total below includes them (kicker, squad, …). */}
      {(ask.extras ?? []).map((o) => (
        <View key={`extra-${o.key}`} style={styles.payLine} accessibilityLabel={twn('paySheet.paidTimes', o.count, { label: o.label })}>
          {o.max === 1 ? (
            <Row label={o.count ? `✓ ${o.label}` : o.label} hint={tw(o.count ? 'paySheet.paid' : o.other.length ? 'paySheet.tapToPayChoose' : 'paySheet.tapToPay')} onPress={() => rules.setPayExtra(o.key, o.count ? 0 : 1)} />
          ) : (
            <>
              <ManaText style={styles.payNames} numberOfLines={1}>{o.label}</ManaText>
              <Row label="−" disabled={o.count <= 0} onPress={() => rules.setPayExtra(o.key, o.count - 1)} />
              <Text style={styles.payCount}>{`× ${o.count}`}</Text>
              <Row label="+" disabled={o.count >= o.max} onPress={() => rules.setPayExtra(o.key, o.count + 1)} />
            </>
          )}
        </View>
      ))}
      {/* 601.2b before 601.2f: modes whose costs make the total (escalate, spree, tiered, entwine), chosen here first. */}
      {ask.modes ? (
        <View accessibilityLabel={modesTitle}>
          <ManaText style={styles.hint}>{modesTitle}</ManaText>
          {ask.modes.words.map((w, k) => {
            const on = ask.modes!.picked.includes(k);
            const c = ask.modes!.costs[k];
            // 700.2a: a mode with no legal target is greyed, with why, before anything is paid.
            const no = ask.modes!.unavailable?.[String(k)];
            return <Row key={`mode-${k}`} selected={on} label={`${on ? '☑' : '☐'} ${w}`} hint={no ? (no === 'no legal target' ? tw('pay.modeNoTarget') : tw('pay.modeUnavailable', { why: noWords(no) })) : c && c !== '{0}' && !w.includes(c) ? `+${c}` : undefined} disabled={!!no} onPress={() => rules.togglePayMode(k)} />;
          })}
        </View>
      ) : null}
      {/* 601.2b before 601.2f: "discard a card or pay {5}": which one is part of the total below. */}
      {ask.choice ? (
        <View accessibilityLabel={tw('pay.additional')}>
          <Text style={styles.hint}>{tw('pay.additional')}</Text>
          {ask.choice.options.map((o, k) => (
            <Row key={`choice-${k}`} label={`${ask.choice!.pick === k ? '✓ ' : ''}${spanish() ? costInWords(o.words).words : o.words}`} hint={o.mana ? `+${o.mana}` : undefined} onPress={() => rules.setPayChoice(k)} />
          ))}
        </View>
      ) : null}
      {/* 601.2c, 601.2f: "spells that target this cost {2} more": counted in here when it will be the target. */}
      {ask.ifTargets?.map((t, k) => {
        const more = [t.mana, ...t.other].filter(Boolean).join(', ');
        return t.mana ? <Row key={`target-${k}`} label={`${t.on ? '✓ ' : ''}${tw('pay.ifTargets', { name: t.name })}`} hint={`+${more}`} onPress={() => rules.togglePayTarget(k)} />
          : <ManaText key={`target-${k}`} style={styles.hint}>{`${tw('pay.ifTargets', { name: t.name })}: + ${more}`}</ManaText>;
      })}
      {/* 702.119c: emerge: what is sacrificed is chosen with the cost; its mana value comes off the total. */}
      {ask.emerge ? (
        <View accessibilityLabel={tw('pay.emerge')}>
          <Text style={styles.hint}>{tw('pay.emerge')}</Text>
          {ask.emerge.among.map((c) => (
            <Row key={`emerge-${c.iid}`} selected={ask.emerge!.pick === c.iid} label={`${ask.emerge!.pick === c.iid ? '✓ ' : ''}${c.name}`} hint={tw('pay.emergeOff', { n: c.manaValue })} onPress={() => rules.setPayEmerge(ask.emerge!.pick === c.iid ? null : c.iid)} />
          ))}
        </View>
      ) : null}
      <View style={styles.payHead}>
        {/* With X chosen, the pips show what's paid: {X}{G} at X=3 as {3}{G}. */}
        <CostPips cost={ask.x !== undefined ? ask.cost.replace(/\{X\}/gi, ask.x ? `{${ask.x}}` : '') || '{0}' : ask.cost} size={26} />
        {ask.lines.length > 1 ? <ManaText style={styles.hint} accessibilityLabel={tw('paySheet.addsUp')}>{ask.lines.map(costLine).join(' ')}</ManaText> : null}
      </View>
      {/* 107.4f: each Phyrexian symbol, with mana or with 2 life: chosen here with the rest of the payment. */}
      {(ask.byLife ?? []).map((r) => {
        const sym = `{${r.key}/P}`;
        return r.max === 1 ? <Row key={`life-${r.key}`} selected={!!r.count} label={`${r.count ? '✓ ' : ''}${tw('pay.withLife', { sym })}`} hint={r.count ? tw('pay.withMana', { sym: `{${r.key}}` }) : tw('pay.instead', { sym: `{${r.key}}` })} onPress={() => rules.setPayLife(r.key, r.count ? 0 : 1)} /> : (
          <View key={`life-${r.key}`} style={styles.payLine} accessibilityLabel={tw('pay.lifeTimes', { sym, n: r.count, of: r.max })}>
            <ManaText style={styles.rowText} numberOfLines={1}>{tw('pay.withLifeEach', { sym })}</ManaText>
            <Row label="−" disabled={r.count <= 0} onPress={() => rules.setPayLife(r.key, r.count - 1)} />
            <Text style={styles.payCount}>{`× ${r.count}`}</Text>
            <Row label="+" disabled={r.count >= r.max} onPress={() => rules.setPayLife(r.key, r.count + 1)} />
          </View>
        );
      })}
      {life ? <Text style={styles.hint} testID="pay-life">{twn('pay.lifeTotal', life, { from: mine, to: mine - life })}</Text> : null}
      {floating ? (
        <View style={styles.payLine}>
          <Text style={styles.hint}>{tw('pay.floating')}</Text>
          <PoolPips pool={floatingPool} size={18} countStyle={styles.hint} />
        </View>
      ) : null}
      {/* Mana kept apart (106.6): what pays first, what the engine will ask about, what can't pay for this. */}
      {(ask.tied ?? []).map((t, i) => (
        <View key={`tied-${i}`} style={styles.payLine}>
          <TiedPips mana={t.mana} label={t.label} size={18} dim={t.pays === 'no'} />
          <Text style={styles.hint}>{t.pays === 'yes' ? (t.used ? tw('mana.paysFirst', { n: t.used }) : tw('mana.notNeeded')) : t.pays === 'ask' ? tw('mana.willAsk') : tw('mana.cantPay')}</Text>
        </View>
      ))}
      {autoPay === null && !helped && !elsewhere ? <Text style={styles.hint}>{tw(first.some((f) => !f.unpaid) ? 'pay.makeFirst' : 'pay.cantCover')}</Text> : null}
      <SourceGroups state={state} engine={engineOf(rules)} sources={ask.sources} picked={picked} need={ask.total - paid} setPicked={setPicked} setColors={setColors} choosing={choosing} setChoosing={setChoosing} />
      {first.length ? <Text style={styles.manaSection}>{tw('resolvePay.makeMana')}</Text> : null}
      {first.map((f) => (
        <Row key={`first-${f.key}`} disabled={f.unpaid} label={`${tw(f.cost ? 'pay.firstCost' : 'pay.firstUse', { name: f.name, cost: f.cost ?? '' })}${f.iids.length > 1 ? ` ×${f.iids.length}` : ''}`}
          hint={`${manaWords(f.label)}${f.unpaid ? ` · ${tw('pay.firstUnpaid', { cost: f.cost ?? '' })}` : ''}`} onPress={() => rules.useFirst?.(ask, f)} />
      ))}
      {ask.total || poolTotal(paying) ? <View style={styles.payLine}>
        <Text style={styles.hint}>{covers ? tw('pay.paying') : short ? tw('pay.short', { n: paid, total: ask.total }) : tw('pay.wrongColours')}</Text>
        <PoolPips pool={paying} size={18} countStyle={styles.hint} />
      </View> : null}
      {snow ? <ManaText style={styles.hint}>{snow}</ManaText> : null}
      <PanelFooter>
      {waiting ? (
        <Row primary disabled label={waiting} onPress={() => {}} />
      ) : elsewhere ? (
        <Row primary disabled label={autoPay === null ? tw('pay.otherWay') : tw('pay.of', { n: paid, total: ask.total })} hint={autoPay === null ? tw('pay.otherWayWhy', { n: ask.total }) : tw('pay.orOtherWay')} onPress={() => {}} />
      ) : confirmShort ? (
        <>
          <Text style={styles.warn}>{tw('pay.shortAsk', { n: paid, total: ask.total })}</Text>
          <Row primary label={tw('common.continue')} hint={tw('pay.shortHint')} onPress={() => rules.pay(ask, { sources: picked, colors, short: { paid, expected: ask.total } })} />
        </>
      ) : (
        <Row primary label={confirm}
          hint={helped ? tw('pay.helpNext', { n: ask.total - paid, how: helpWords(ask.helps!) }) : short ? tw('pay.of', { n: paid, total: ask.total }) : undefined}
          onPress={() => (short && !helped ? setConfirmShort(true) : go())} />
      )}
      </PanelFooter>
      {autoPay && (autoPay.length !== picked.length || autoPay.some((x) => !picked.includes(x)) || Object.keys(colors).length) ? (
        <Row label={tw('pay.auto')} hint={tw('pay.autoHint')} onPress={() => { setPicked(autoPay); setColors({}); setChoosing(null); }} />
      ) : null}
      <Row guard label={tw('pay.byHand')} hint={tw('pay.byHandHint')} onPress={() => rules.pay(ask, { self: true })} />
    </Panel>
  );
}

// ─── Floating mana at any time (605: mana abilities) ─────────────────────────

/**
 * The Mana sheet: every mana source you control (lands, dorks, artifacts, Treasures), grouped like
 * the pay sheet, with what each makes now ("Elvish Archdruid · {G}×5"). Tap a row to activate one
 * of them: its mana goes into the floating pool (no stack). A source of several colours asks which;
 * a Treasure (sacrificed) asks to confirm. The pool empties between steps; casting spends from it.
 */
export function ManaSheet({ state, rules }: { state: TableState; rules: RulesControls }) {
  const styles = useThemedStyles(createStyles);
  const words = useRowWords(150);
  const open = rules.manaSheet;
  const [choosing, setChoosing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ key: string; color?: ManaKey } | null>(null);
  useEffect(() => { setChoosing(null); setConfirm(null); }, [open]);
  if (open === null) return null;
  const only = open === true ? undefined : open;
  const close = () => rules.openManaSheet(null);
  const rows = rules.floatSources(only);
  const pool = poolOf(rules.snap, SEAT);
  const stays = poolStays(state, rules.snap, rules.catalog?.behaviourOf, SEAT);
  const use = (src: FloatSource, color?: ManaKey, sure = false) => {
    if (src.options?.length && !color) { setChoosing(src.key); setConfirm(null); return; }
    if (src.sacrifice && !sure) { setConfirm({ key: src.key, ...(color ? { color } : {}) }); setChoosing(null); return; }
    setChoosing(null);
    setConfirm(null);
    rules.floatMana(src, color);
  };
  const sections = ['Lands', 'Creatures', 'Artifacts', 'Other'] as const;
  return (
    <Panel visible title={only ? `${tw('manaSheet.title')} · ${nameOf(state, only)}` : tw('manaSheet.title')} subtitle={tw(stays?.kept === 'all' ? 'st2.hintKept' : 'manaSheet.hint')} onClose={close}>
      <View style={styles.payLine} accessibilityLabel={`${tw('pay.floating')}: ${manaAmountWords(pool) || tw('manaSheet.none')}${stays ? `, ${stays.text}` : ''}`}>
        <Text style={styles.hint}>{tw('pay.floating')}</Text>
        {poolTotal(pool) ? <PoolPips pool={pool} size={18} countStyle={styles.hint} /> : <Text style={styles.hint}>{tw('manaSheet.none')}</Text>}
        {stays ? <ManaText style={[styles.hint, words]}>{stays.text}</ManaText> : null}
      </View>
      {tiedOf(rules.snap, SEAT).map((t, i) => (
        <View key={`tied-${i}`} style={styles.payLine}>
          <Text style={styles.hint}>{tw('mana.keptApart')}</Text>
          <TiedPips mana={t.mana} label={`${tiedLabel(t)} · ${t.source}`} size={18} />
        </View>
      ))}
      {!rows.length ? <Text style={styles.hint}>{only ? tw('manaSheet.cantNow') : tw('manaSheet.empty')}</Text> : null}
      {sections.map((sec) => {
        const list = rows.filter((r) => r.section === sec);
        if (!list.length) return null;
        return (
          <View key={sec}>
            {!only ? <Text style={styles.manaSection}>{tw(`manaSheet.${sec.toLowerCase()}`)}</Text> : null}
            {list.map((src, at) => {
              const alive = src.alive ? creatureNow(state, src.iids[0], engineOf(rules)) : null;
              const made = makesWords(src.makes);
              const amount = made === 'by hand' ? tw('paySheet.byHand') : made === 'nothing now' ? tw('paySheet.nothingNow') : made;
              const title = `${src.name}${src.iids.length > 1 ? ` ×${src.iids.length}` : ''}`;
              // Several mana are drawn once, by the pips beside the name (said in words to a screen reader).
              const several = !src.options?.length && poolTotal(src.makes ?? undefined) > 1;
              const label = `${title} · ${src.options?.length && src.makes ? tw(src.perColor ? 'manaSheet.upTo' : 'manaSheet.ofOne', { n: poolTotal(src.makes) }) : several ? manaAmountWords(src.makes!) : amount}`;
              return (
                <View key={src.key}>
                  {src.alive && !list[at - 1]?.alive ? <Text style={styles.hint}>{tw(at ? 'creatureNow.also' : 'creatureNow.creatures')}</Text> : null}
                  <Pressable onPress={() => use(src)} disabled={!!src.disabled || !src.makes} accessibilityRole="button"
                    accessibilityLabel={`${label}${alive ? `, ${creatureWords(alive)}` : ''}${src.disabled ? `: ${noWords(src.disabled)}` : ''}`}
                    style={({ pressed }) => [styles.payGroup, pressed && styles.pressed, (src.disabled || !src.makes) && styles.disabled]}>
                    {src.makes ? <SourcePips makes={src.options?.length ? { any: 1 } : src.makes} options={src.options} size={24} countStyle={styles.manaLabel} /> : null}
                    <View style={words}>
                      <ManaText style={styles.manaLabel} numberOfLines={2} accessibilityLabel={undefined}>{several ? title : label}</ManaText>
                      {alive ? <Text style={styles.hint}>{creatureWords(alive)}</Text> : null}
                      <ManaText style={styles.hint}>
                        {src.disabled ? noWords(src.disabled) : `${src.cost ? `${tw('manaSheet.pays', { cost: src.cost })} · ` : ''}${src.sacrifice ? `${tw('manaSheet.sacrificed')} · ` : ''}${manaWords(src.label)}`}
                      </ManaText>
                    </View>
                  </Pressable>
                  {choosing === src.key ? (
                    <View style={styles.payChoose}>
                      <Text style={styles.hint}>{tw('pay.colour')}</Text>
                      {src.options!.map((k) => (
                        <Pressable key={k} onPress={() => use(src, k)} accessibilityRole="button" accessibilityLabel={`${tw('pay.makeA11y', { colour: manaName(k) })}${src.perColor ? ` ×${src.perColor[k] ?? 0}` : ''}`} hitSlop={6} style={{ alignItems: 'center' }}>
                          <Pip k={k} size={30} />
                          {src.perColor ? <Text style={styles.hint}>{`×${src.perColor[k] ?? 0}`}</Text> : null}
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  {confirm?.key === src.key ? (
                    <Row primary label={tw('manaSheet.sacrifice', { name: src.name })} hint={tw('manaSheet.sacrificeHint')} onPress={() => use(src, confirm.color, true)} />
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })}
      {only ? null : <TappedNote state={state} engine={engineOf(rules)} />}
      {only ? <Row label={tw('manaSheet.all')} onPress={() => rules.openManaSheet(true)} /> : null}
      <Row label={tw('manaSheet.done')} onPress={close} />
    </Panel>
  );
}

// ─── Modify creatures by hand ────────────────────────────────────────────────

const COUNTER_KINDS = ['+1/+1', '-1/-1', 'flying', 'first strike', 'double strike', 'deathtouch', 'haste', 'hexproof', 'indestructible', 'lifelink', 'menace', 'reach', 'trample', 'vigilance'];
const KEYWORDS = ['flying', 'first strike', 'double strike', 'deathtouch', 'haste', 'hexproof', 'indestructible', 'lifelink', 'menace', 'reach', 'trample', 'vigilance'];

/**
 * "Modify creatures": counters on several creatures at once (ordinary counter events: "whenever you put
 * counters" triggers see them), or +X/+Y / keywords until end of turn or for as long as they stay (like an
 * Aura; not counters). All your creatures, all creatures, or the ones picked.
 */
export const ModifySheet = memo(function ModifySheet({ state, rules, visible, onClose, dispatch }: { state: TableState; rules: RulesControls; visible: boolean; onClose: () => void; dispatch: (e: import('@/game').TableEvent[]) => boolean }) {
  const styles = useThemedStyles(createStyles);
  const [which, setWhich] = useState<'mine' | 'all' | 'pick'>('mine');
  const [picked, setPicked] = useState<string[]>([]);
  const [mode, setMode] = useState<'counters' | 'pump' | 'keyword'>('counters');
  const [kind, setKind] = useState('+1/+1');
  const [n, setN] = useState(1);
  const [pt, setPt] = useState<[number, number]>([1, 1]);
  const [kw, setKw] = useState<string[]>([]);
  const [until, setUntil] = useState<'end_of_turn' | 'permanent'>('end_of_turn');
  useEffect(() => { if (visible) { setPicked([]); setKw([]); } }, [visible]);
  if (!visible) return null;
  const isCreature = (iid: string) => /\bCreature\b/.test((state.cards[iid]?.faceDown ? (faceDownLand(state, iid) ? 'Land' : 'Creature') : state.defs[state.cards[iid]?.defId]?.typeLine ?? '').split(' — ')[0]);
  const all = state.players.flatMap((p) => p.zones.battlefield).filter(isCreature);
  const mine = all.filter((iid) => state.cards[iid].controller === SEAT);
  const targets = which === 'mine' ? mine : which === 'all' ? all : picked;
  const apply = () => {
    if (!targets.length) return;
    // Through the engine's by-hand action: a table server allows counters on another player's creature there, with a log line (rules/engine/byHand.ts).
    if (mode === 'counters') rules.act({ kind: 'by_hand', seat: SEAT, events: targets.map((iid) => ({ type: 'counter' as const, seat: SEAT, iid, kind, delta: n })) });
    else rules.act({ kind: 'modify', seat: SEAT, iids: targets, ...(mode === 'pump' ? { power: pt[0], toughness: pt[1] } : { keywords: kw }), until });
    onClose();
  };
  const stepper = (label: string, v: number, set: (x: number) => void, min = -20) => (
    <View style={styles.stepper} accessibilityLabel={`${label} ${v}`}>
      <Text style={styles.hint}>{label}</Text>
      <Row label="−" disabled={v <= min} onPress={() => set(v - 1)} />
      <Text style={styles.stepperValue}>{v > 0 && min < 0 ? `+${v}` : v}</Text>
      <Row label="+" onPress={() => set(v + 1)} />
    </View>
  );
  const verb = mode === 'counters' ? tw('modify.put', { what: counterWords(n, kind) }) : mode === 'pump' ? `${pt[0] >= 0 ? '+' : ''}${pt[0]}/${pt[1] >= 0 ? '+' : ''}${pt[1]}` : kw.join(', ') || tw('modify.chooseKeywords');
  return (
    <Panel visible title={tw('modify.title')} subtitle={tw('modify.sub')} onClose={onClose}>
      <View style={styles.payLine}>
        <Row label={tw('modify.mine', { n: mine.length })} selected={which === 'mine'} onPress={() => setWhich('mine')} />
        <Row label={tw('modify.all', { n: all.length })} selected={which === 'all'} onPress={() => setWhich('all')} />
        <Row label={tw('modify.choose')} selected={which === 'pick'} onPress={() => setWhich('pick')} />
      </View>
      {which === 'pick' ? all.map((iid) => (
        <Row key={iid} label={nameOf(state, iid)} hint={state.cards[iid].controller === SEAT ? undefined : state.players[state.cards[iid].controller]?.name} selected={picked.includes(iid)} onPress={() => setPicked((p) => (p.includes(iid) ? p.filter((x) => x !== iid) : [...p, iid]))} />
      )) : null}
      <View style={styles.payLine}>
        <Row label={tw('card.counters')} selected={mode === 'counters'} onPress={() => setMode('counters')} />
        <Row label="+X/+Y" selected={mode === 'pump'} onPress={() => setMode('pump')} />
        <Row label={tw('modify.keyword')} selected={mode === 'keyword'} onPress={() => setMode('keyword')} />
      </View>
      {mode === 'counters' ? (
        <>
          <View style={styles.payLine}>{COUNTER_KINDS.map((k) => <Row key={k} label={k} selected={kind === k} onPress={() => setKind(k)} />)}</View>
          {stepper(tw('modify.howMany'), n, (x) => setN(Math.max(1, x)), 1)}
        </>
      ) : null}
      {mode === 'pump' ? (
        <>
          {stepper(tw('sheets.power'), pt[0], (x) => setPt([x, pt[1]]))}
          {stepper(tw('sheets.toughness'), pt[1], (x) => setPt([pt[0], x]))}
        </>
      ) : null}
      {mode === 'keyword' ? <View style={styles.payLine}>{KEYWORDS.map((k) => <Row key={k} label={k} selected={kw.includes(k)} onPress={() => setKw((a) => (a.includes(k) ? a.filter((x) => x !== k) : [...a, k]))} />)}</View> : null}
      {mode !== 'counters' ? (
        <View style={styles.payLine}>
          <Row label={tw('modify.untilEot')} selected={until === 'end_of_turn'} onPress={() => setUntil('end_of_turn')} />
          <Row label={tw('modify.stays')} selected={until === 'permanent'} onPress={() => setUntil('permanent')} />
        </View>
      ) : null}
      <Row primary label={`${verb} · ${twn('modify.creatures', targets.length)}`} disabled={!targets.length || (mode === 'keyword' && !kw.length)} onPress={apply} />
    </Panel>
  );
}, bothClosed);

// ─── How many of a group of identical tokens ─────────────────────────────────

export function CountPrompt({ rules }: { rules: RulesControls }) {
  const styles = useThemedStyles(createStyles);
  const ask = rules.countAsk;
  const [n, setN] = useState(1);
  // (What is given up starts at one, never at the whole pile: "All" is one tap away.)
  useEffect(() => setN(ask && !ask.gives && ask.what !== 'sacrifice' ? ask.max : 1), [ask]);
  if (!ask) return null;
  return (
    <Panel visible title={ask.what === 'sacrifice' ? tw('stackSheet.sacrificeAsk') : tw('stackSheet.activateAsk', { what: ask.label ?? '' })} subtitle={tw('whyNot.identical', { n: ask.max })} onClose={() => rules.askCount(null)}>
      <View style={styles.stepper}>
        <Row label="−" disabled={n <= 1} onPress={() => setN((x) => Math.max(1, x - 1))} />
        <Text style={styles.stepperValue} accessibilityLabel={tw('pay.of', { n, total: ask.max })}>{n}</Text>
        <Row label="+" disabled={n >= ask.max} onPress={() => setN((x) => Math.min(ask.max, x + 1))} />
        <Row label={tw('stackSheet.all')} disabled={n === ask.max} onPress={() => setN(ask.max)} />
      </View>
      <Row primary label={tw(ask.what === 'sacrifice' ? 'stackSheet.sacrificeN' : 'stackSheet.activateN', { n })} onPress={() => rules.doCount(ask, n)} />
    </Panel>
  );
}

// ─── Add a missed trigger or ability by hand ───────────────────────────────────────

export function AbilityPicker({ state, rules }: { state: TableState; rules: RulesControls }) {
  const styles = useThemedStyles(createStyles);
  const iid = rules.abilityPicker;
  const [text, setText] = useState('');
  useEffect(() => setText(''), [iid]);
  if (!iid || !state.cards[iid]) return null;
  const close = () => rules.pickAbility(null);
  const put = (a: { index?: number; face?: number; text?: string }) => { rules.act({ kind: 'put_ability', seat: SEAT, iid, ...a }); close(); };
  const list = rules.abilitiesOf(iid);
  return (
    <Panel visible title={tw('stackSheet.put', { name: nameOf(state, iid) })} subtitle={tw('stackSheet.putSub')} onClose={close}>
      {list.some((a) => a.kind === 'triggered') ? <Text style={styles.section}>{tw('stackSheet.triggered')}</Text> : null}
      {list.filter((a) => a.kind === 'triggered').map((a) => <Row key={`${a.face}-${a.index}`} label={a.label} hint={tw('stackSheet.triggeredHint')} onPress={() => put({ index: a.index, face: a.face })} />)}
      {list.some((a) => a.kind === 'activated') ? <Text style={styles.section}>{tw('stackSheet.activated')}</Text> : null}
      {list.filter((a) => a.kind === 'activated').map((a) => <Row key={`${a.face}-${a.index}`} label={a.label} hint={tw('stackSheet.activatedHint')} onPress={() => put({ index: a.index, face: a.face })} />)}
      <Text style={styles.section}>{tw(list.length ? 'stackSheet.somethingElse' : 'stackSheet.sayIt')}</Text>
      <TextInput style={styles.input} value={text} onChangeText={setText} placeholder={tw('stackSheet.example')} placeholderTextColor={styles.hint.color} accessibilityLabel={tw('stackSheet.whatItDoes')} />
      <Row primary label={tw('byHand.putIt')} hint={tw('stackSheet.youResolve')} disabled={!text.trim()} onPress={() => put({ text })} />
    </Panel>
  );
}

// ─── Questions ────────────────────────────────────────────────────────────────

/**
 * Choices that are cards, shown as cards (not names): a strip like the hand. Tap one and it comes up
 * large so it can be read, and is picked; tap it again (or the large card) and it goes back. Choices
 * that aren't cards (a player, something on the stack) stay as rows under the strip. Choices of several players are divided
 * by whose battlefield (or graveyard, …) they are on, a heading and a strip each (choiceGroups.ts).
 */
/** A choice's total against its limit ("6 or less", "4 or more"). */
const totalOk = (n: number, op: string, v: number) => (op === '<=' ? n <= v : op === '<' ? n < v : op === '>=' ? n >= v : op === '>' ? n > v : op === '==' ? n === v : n !== v);
const LIMIT_KEY: Record<string, string> = { '<=': 'most', '<': 'under', '>=': 'least', '>': 'above' };
const totalLimitWords = (op: string, v: number) => tw(`ask.limit.${LIMIT_KEY[op] ?? 'exact'}`, { n: v });

function CardChoices({ ids, state, picked, onToggle, label, hintOf, disabledOf, engine, countOf, whole }: {
  ids: string[];
  state: TableState;
  /** With the rules engine: a permanent's power and toughness as they are now (pumps, counters), as on the board. */
  engine?: PtEngine;
  picked: string[];
  /** Absent: the cards are only shown (nothing to pick). */
  onToggle?: (id: string) => void;
  label: (id: string) => string;
  hintOf?: (id: string) => string | undefined;
  disabledOf?: (id: string) => boolean;
  /** How many it stands for (a pile of identical tokens). */
  countOf?: (id: string) => number;
  /** Their order is what is asked: never divided. */
  whole?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const [focus, setFocus] = useState<string | null>(null);
  const defOf = (id: string) => { const c = state.cards[id]; return c ? shownDef(state, c) : undefined; };
  const cards = ids.filter((id) => !!defOf(id));
  const others = ids.filter((id) => !defOf(id));
  const asked = ids.join();
  const groups = useMemo(() => (whole ? null : choiceGroups(state, ids)), [state, asked, whole]); // eslint-disable-line react-hooks/exhaustive-deps
  // Cards the table still has in a hidden zone (exiled from libraries as this is asked): no place to say, but whose each is, unless all are yours.
  const mixed = cards.some((id) => state.cards[id].owner !== SEAT);
  const ownerOf = (id: string) => (!mixed || whereOf(state, id) ? '' : state.cards[id].owner === SEAT ? tw('where.card') : tw('where.cardOf', { name: state.players[state.cards[id].owner]?.name ?? tw('feed.someone') }));
  // A face-down permanent someone else controls keeps its back; everything else offered to you is yours to read.
  const mayRead = (id: string) => { const c = state.cards[id]; return !(c?.faceDown && c.controller !== SEAT && state.players.some((pl) => pl.zones.battlefield.includes(id))); };
  const press = (id: string) => {
    const can = !!onToggle && !disabledOf?.(id);
    if (can) { const was = picked.includes(id); onToggle!(id); setFocus(was ? null : id); }
    else setFocus((f) => (f === id ? null : id));
  };
  const onField = (id: string) => state.players.some((pl) => pl.zones.battlefield.includes(id));
  const ptNow = (id: string) => (onField(id) && mayRead(id) ? ptOf(state, id, engine) : undefined);
  // Tapped (it can still be picked), and a land that is a creature too: told apart from its plain copies.
  const now = (id: string) => stateWords(state, id, engine);
  const big = focus && cards.includes(focus) ? focus : null;
  // Room for the strip under it on any phone (230 pt wide pushed everything else off the screen).
  const { height: winH } = useWindowDimensions();
  const bigW = bigWidth(winH);
  const large = big ? (
    <Pressable onPress={() => press(big)} accessibilityRole="button" accessibilityLabel={tw('choice.putBackA11y', { name: label(big) })} style={styles.choiceBig}>
      <BoardCard def={defOf(big)} card={state.cards[big]} width={bigW} large peek={mayRead(big)} pt={ptNow(big)} />
      {/* The card's picture already has its words. */}
      {mayRead(big) && !defOf(big)?.imageNormal && defOf(big)?.oracleText ? <ManaText style={styles.note}>{defOf(big)!.oracleText!}</ManaText> : null}
      <Text style={styles.hint}>{picked.includes(big) ? tw('choice.picked') : hintOf?.(big) ?? tw('choice.putBack')}</Text>
    </Pressable>
  ) : null;
  const strip = (those: string[]) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choiceStrip}>
      {those.map((id) => {
        const on = picked.includes(id);
        return (
          <Pressable key={id} onPress={() => press(id)} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!disabledOf?.(id) }} accessibilityLabel={[label(id), ownerOf(id), now(id)].filter(Boolean).join(', ')}
            style={[styles.choice, on && styles.choiceOn, focus === id && !on && styles.choiceLook, disabledOf?.(id) && styles.disabled]}>
            <View style={state.cards[id].tapped && onField(id) ? styles.choiceTapped : undefined}>
              <BoardCard def={defOf(id)} card={state.cards[id]} width={96} peek={mayRead(id)} pt={ptNow(id)} />
            </View>
            <Text style={styles.choiceName} numberOfLines={2}>{label(id)}</Text>
            {now(id) ? <Text style={styles.choiceNow} numberOfLines={3} testID={`choice-now-${id}`}>{now(id)}</Text> : null}
            {/* Whose it is and where (Gabo: the target was on the computer's board, off-screen); under a heading, that says it. */}
            {groups ? null : <Text style={styles.hint} numberOfLines={2} testID={`choice-where-${id}`}>{whereOf(state, id) || ownerOf(id)}</Text>}
            {hintOf?.(id) ? <Text style={styles.hint} numberOfLines={1}>{hintOf(id)}</Text> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
  const row = (id: string) => <Row key={id} label={label(id)} hint={hintOf?.(id)} selected={picked.includes(id)} disabled={disabledOf?.(id)} onPress={onToggle ? () => onToggle(id) : undefined} />;
  if (groups) {
    return (
      <>
        {groups.map((g) => {
          const mine = g.ids.filter((id) => !!defOf(id)), rest = g.ids.filter((id) => !defOf(id));
          return (
            <View key={g.key} testID={`choice-group-${g.key}`}>
              {g.title ? <GroupTitle title={g.title} n={g.ids.reduce((n, id) => n + (countOf?.(id) ?? 1), 0)} /> : null}
              {/* Read large inside its own group, as with the shown cards: right over the strip it was tapped in. */}
              {big && mine.includes(big) ? large : null}
              {mine.length ? strip(mine) : null}
              {rest.length ? <View style={styles.choiceRows}>{rest.map(row)}</View> : null}
            </View>
          );
        })}
      </>
    );
  }
  return (
    <>
      {large}
      {cards.length ? strip(cards) : null}
      {others.map(row)}
    </>
  );
}


/** How long a question's sheet may take to appear before the plain list takes over (it never stays unanswerable). */
export const PROMPT_SHOW_MS = 1000;

const onBattlefield = (state: TableState, id: string) => state.players.some((p) => p.zones.battlefield.includes(id));

/** The cards on the table the pending question lets this phone pick (highlighted there), or null. */
export function tableChoices(snap: RulesControls['snap']): Set<string> | null {
  const q = snap.pending?.seat === SEAT ? (snap.private[String(SEAT)]?.question as Question | undefined) : undefined;
  return q?.kind === 'choose_objects' ? new Set(q.among) : null;
}
/** A tap on a card on the table while a question asks to pick among them: it goes into the question's picks (of a pile, one more each time). */
export function pickOnTable(snap: RulesControls['snap'], iid: string, state?: TableState): boolean {
  const q = snap.pending?.seat === SEAT ? (snap.private[String(SEAT)]?.question as Question | undefined) : undefined;
  const key = draftKeyOf(snap);
  if (!key || q?.kind !== 'choose_objects') return false;
  const pile = offeredOf(state, q.among, iid);
  if (!pile.length) return false;
  const d = drafts.get(key) ?? { picked: q.preset?.filter((x) => q.among.includes(x)) ?? [], away: [], num: '0' };
  const picked = q.distinct && pile.some((x) => d.picked.includes(x)) ? d.picked : oneMoreOf(pile, d.picked, q.max ?? Infinity);
  drafts.set(key, { ...d, picked });
  if (drafts.size > 8) drafts.delete(drafts.keys().next().value as string);
  return true;
}

export function QuestionPrompt({ state, rules, onTable, held, onBoard }: { state: TableState; rules: RulesControls; /** It is being answered on the table itself (useCombatPick): no sheet. */ onBoard?: boolean; /** Set the question aside and frame these cards on the table. */ onTable?: (iids: string[]) => void; /** A board sheet (card menu, zone browser, stack list) is closing: wait for it (A-14, sheetSettle.ts). */ held?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const pending = rules.snap.pending;
  const q = pending?.seat === SEAT ? (rules.snap.private[String(SEAT)]?.question as Question | undefined) : undefined;
  // Waits for every other engine sheet to be gone (rules.promptBlocked): iOS drops a Modal presented meanwhile.
  const visible = !!pending && pending.seat === SEAT && !rules.promptHidden && !rules.promptBlocked && !rules.peek && !held && !onBoard;
  const ctx = useMemo(() => (pending?.seat === SEAT ? promptContext(state, rules.snap, SEAT) : null), [state, rules.snap, pending]);
  // The plain list on the table is for a sheet that is NOT on screen, and the only sure sign of that is the
  // player pressing Answer (or the call bar) while the sheet counts as shown: a sheet on screen covers those.
  // The first such press mounts the sheet anew (reopenPrompt); a second one, the sheet having had
  // PROMPT_SHOW_MS to appear, brings the list. No timer: thinking it over never changes the question's form
  // (Gabo's iPad, 2026-12-12: a timer waiting for the Modal's onShow, which never came, replaced a working picker).
  const [presses, setPresses] = useState(0);
  const shownAt = useRef<number | null>(null);
  const firstNonce = useRef(rules.promptNonce);
  useEffect(() => { setPresses(0); }, [pending?.text]);
  useEffect(() => { shownAt.current = visible ? Date.now() : null; }, [visible]);
  useEffect(() => {
    if (rules.promptNonce === firstNonce.current) return;
    // Pressed while the sheet should have been up for a while: it isn't on screen.
    if (shownAt.current !== null && Date.now() - shownAt.current >= PROMPT_SHOW_MS) setPresses((n) => n + 1);
  }, [rules.promptNonce]);
  const { height: winH } = useWindowDimensions();
  if (pending?.seat !== SEAT) return null;
  const lost = presses >= 2;
  const me = state.players[SEAT]?.name;
  const answer = (a: Answer) => rules.act({ kind: 'answer', seat: SEAT, answer: a });
  const cancel = () => rules.act({ kind: 'cancel', seat: SEAT });
  // The ability's own line from the card, when it has one: the words made from its effects could stop half-way ("…, then becomes").
  // (In Spanish, the effects' own words when all of them have some: the card's line is English.)
  const own = ctx && !ctx.said && !ctx.grantedBy && ctx.item.kind !== 'spell' && ctx.item.ability && ctx.sourceIid ? rules.abilitiesOf?.(ctx.sourceIid, itemDefId(state, rules.catalog.behaviourOf, ctx.item)).find((x) => x.index === ctx.item.ability!.index && x.face === (ctx.item.ability!.face ?? x.face))?.label : undefined;
  // Nothing on the stack asks (a cost, as it enters, the command zone): the card itself is one tap away.
  const asked = ctx ? null : askedCard(state, rules.snap, SEAT);
  const about = ctx ? (
    // What is asking and what it does; a tap shows the source on top (the question comes back after).
    <Pressable onPress={ctx.sourceIid ? () => rules.showPeek({ iid: ctx.sourceIid!, caption: ctx.kind, ability: own ?? ctx.does }) : undefined} accessibilityRole={ctx.sourceIid ? 'button' : undefined} testID="prompt-context" style={styles.promptAbout}>
      <ManaText style={styles.promptAboutText}>{contextLine(own ? { ...ctx, does: plainWords(own) } : ctx)}</ManaText>
      {ctx.sourceIid ? <Text style={styles.hint}>{tw('ask.see', { name: ctx.source })}</Text> : null}
    </Pressable>
  ) : asked ? (
    <Pressable onPress={() => rules.showPeek({ iid: asked.iid })} accessibilityRole="button" testID="prompt-card" style={styles.promptAbout}>
      {q?.trig ? <ManaText style={styles.promptAboutText} testID="prompt-trig">{trigLine(q.trig)}</ManaText> : null}
      <Text style={styles.hint}>{tw('ask.see', { name: asked.name })}</Text>
    </Pressable>
  ) : q?.trig ? <ManaText style={styles.promptAboutText} testID="prompt-trig">{trigLine(q.trig)}</ManaText> : null;
  // Triggers can't be declined (603.3b), and closing this question only took back the pass or play they came from, which
  // asks it again: no Cancel. (A move by hand may still go without them.) "Keep this order" is the way out.
  // The same for whatever is asked as the game moves on by itself (a commander that died, 903.9): only what a player chose to do can be dropped.
  const movedOn = pending.kind === 'replay' && ['pass', 'advance', 'answer', 'start', 'resume'].includes(pending.action.kind);
  const mustOrder = movedOn || (q?.kind === 'order_items' && !q.top && !q.first && !q.newest && !(pending.kind === 'replay' && pending.action.kind === 'manual'));
  // 603.3d: a trigger's target has to be chosen: nothing to take back.
  const mustTarget = pending.kind === 'targets' && !pending.back;
  if (visible && lost) return <PlainAnswers mustAnswer={mustTarget || (mustOrder && pending.kind === 'replay')} mustTarget={mustTarget} state={state} q={q} text={questionTitle(q, pending.text, me, pending.ask)} about={about} answer={answer} cancel={cancel} replay={pending.kind === 'replay'} refused={refusedDeclaration(pending)} onSee={(iid) => rules.showPeek({ iid })} onAside={() => rules.showPrompt(false)} engine={{ overlay: rules.snap.overlay, behaviourOf: rules.catalog.behaviourOf }} />;
  // Waiting on this phone with nothing to ask (no question reached it): never a dead end, it can be dropped.
  if (!q) {
    return (
      <Panel key={rules.promptNonce} minimise visible={visible} title={pending.text ? askWords(pending.text, me, pending.ask) : tw('ask.waiting')} subtitle={tw('ask.nothing')} onClose={() => rules.showPrompt(false)}>
        {about}
        <Row guard label={tw('ask.byHand')} hint={tw('ask.byHandHint')} onPress={cancel} />
      </Panel>
    );
  }
  const takenBack = pending.kind === 'targets' && !!pending.back;
  // The cards everyone has been shown by now, as pictures (701.20a); in words where an older table server sends only their names.
  const shown = shownNow(state);
  const offered = new Set(q.kind === 'choose_objects' ? q.among : q.kind === 'dig' || q.kind === 'order_library' ? q.cards : q.kind === 'order_items' ? q.items.map((i) => i.id) : []);
  const pictured = (g: { seat: SeatId; how: string }) => !!shown?.groups.some((x) => x.seat === g.seat && (x.how === g.how || g.how !== 'milled'));
  /** What the player would know by now, though the table shows it only once this is done (608.2c). */
  const told = q ? (
    <>
      {shown ? <ShownInQuestion reveal={shown} not={offered} width={bigWidth(winH)} /> : null}
      {q.drawn?.length ? <Text style={styles.hint}>{tw('st2.drawnSoFar', { names: q.drawn.join(', ') })}</Text> : null}
      {/* By whose cards they are; an older table server sends only the two lists of names. */}
      {q.shownBy?.length ? inTurnOrder(state, q.shownBy).filter((g) => !pictured(g)).map((g) => <Text key={`${g.seat}${g.how}`} style={styles.hint} testID={`told-${g.how}-${g.seat}`}>{tw('st2.shownSoFar', { group: groupWords(g.how, g.seat, state.players[g.seat]?.name ?? tw('feed.someone')), names: g.names.join(', ') })}</Text>) : null}
      {!q.shownBy?.length && q.milled?.length ? <Text style={styles.hint}>{tw('st2.milledSoFar', { names: q.milled.join(', ') })}</Text> : null}
      {!q.shownBy?.length && q.revealed?.length ? <Text style={styles.hint}>{tw('st2.revealedSoFar', { names: q.revealed.join(', ') })}</Text> : null}
      {q.others?.length ? <Text style={styles.hint}>{tw('st2.othersSoFar', { list: q.others.map((o) => `${o.who}: ${o.chose ? o.chose.join(', ') || tw('st2.choseNone') : tw(o.yes ? 'common.yes' : 'common.no')}`).join('; ') })}</Text> : null}
      {q.untapped?.length ? <Text style={styles.hint}>{tw('st2.untappedNow')}</Text> : null}
    </>
  ) : null;
  // A cost to pay in mana: its own sheet, in this same panel (118.12, 608.2g).
  if (q.kind === 'pay' && q.mana && pending.kind === 'resolve' && rules.resolvePay) {
    return (
      <Panel key={rules.promptNonce} minimise visible={visible} title={payTitle(q)} subtitle={q.mana.source} onClose={() => rules.showPrompt(false)}>
        {about}
        {told}
        <ResolvePay key={pending.text} state={state} rules={rules} q={q} answer={answer} skip={cancel} />
      </Panel>
    );
  }
  return (
    <Panel key={rules.promptNonce} minimise visible={visible} title={questionTitle(q, q.text, me)} subtitle={askSub(q.text, pending?.kind, q.kind === 'order_items' && !q.top && !q.first && !q.newest)} onClose={() => rules.showPrompt(false)}>
      {about}
      {/* The cards linked to what is asking (the hideaway card its ability plays, the cards exiled with it): one tap shows each. */}
      {ctx?.sourceIid ? <LinkedCards state={state} host={ctx.sourceIid} viewer={SEAT} onOpen={(x) => rules.showPeek({ iid: x })} /> : null}
      {onTable && q.kind === 'choose_objects' && q.among.some((id) => onBattlefield(state, id)) ? (
        <Row label={tw('ask.onTable')} hint={tw('ask.onTableHint')} onPress={() => { rules.showPrompt(false); onTable(q.among.filter((id) => onBattlefield(state, id))); }} />
      ) : null}
      {told}
      <QuestionBody key={draftKeyOf(rules.snap) ?? pending?.text} q={q} state={state} answer={answer} engine={{ overlay: rules.snap.overlay, behaviourOf: rules.catalog.behaviourOf }} draftKey={draftKeyOf(rules.snap) ?? undefined} />
      {pending?.kind === 'replay' ? mustOrder ? (q && movedOn && autoWorthIt(q) ? <Row guard label={tw('ask.auto')} onPress={() => answer(defaultAnswer(q))} /> : null) : <Row label={tw('common.cancel')} hint={tw(pending.action.kind === 'manual' ? 'ask.cancelManual' : 'ask.cancelHint')} onPress={cancel} /> : (
        <>
          {/* Never trapped by a question: the engine picks, or leave it to the players. */}
          {autoWorthIt(q) ? <Row guard label={tw('ask.auto')} onPress={() => answer(defaultAnswer(q))} /> : null}
          {/* A spell still being cast: leaving its targets takes it back (601.2), with its mana. A trigger's target has to be chosen. */}
          {mustTarget
            ? <Text style={styles.hint} testID="must-target">{mustTargetWords(q)}</Text>
            : refusedDeclaration(pending) ? <Row guard label={tw('ask.declareAgain')} hint={tw('ask.declareAgainHint')} onPress={cancel} />
            : <Row guard label={tw(takenBack ? 'ask.cancelTargets' : 'ask.byHand')} hint={tw(takenBack ? 'ask.cancelTargetsHint' : 'ask.byHandHint')} onPress={cancel} />}
        </>
      )}
    </Panel>
  );
}

/**
 * "Choose for me" only where the plain answer is a fair one: for yes/no, attacks, blocks and looks at the top of
 * the library it answered No, attacked with nobody and sent every card away (UX-08) — one tap answers those anyway.
 */
export function autoWorthIt(q: Question): boolean {
  return !(q.kind === 'may' || q.kind === 'pay' || q.kind === 'order_library' || q.kind === 'search' || q.kind === 'dig' || askKind(q.text) !== 'other');
}

/** The answers as plain buttons, drawn on the table itself (no Modal): for a question whose sheet failed to appear. */
type PlainOption = { label: string; answer: Answer; iid?: string };
/** "3 of 14 · Bear: drains 1": which of the waiting triggers alike this is, what set it off and what it does. */
const trigLine = (t: NonNullable<Question['trig']>): string => [t.of > 1 ? tw('sa.trigNth', { n: t.n, of: t.of }) : '', t.about ? tw('sa.trigBy', { name: t.about }) : '', doingWords(t.does) ?? plainWords(t.does.en)].filter(Boolean).join(' · ');
/** "Result: 7": what choosing this effect first ends in (616.1). */
const resultWords = (r?: [number, number]): string => (!r ? '' : r[0] === r[1] ? tw('st2.result', { n: r[0] }) : tw('st2.resultRange', { min: r[0], max: r[1] }));

function plainOptions(state: TableState, q: Question | undefined, handOrder: HandOrder): PlainOption[] {
  if (!q) return [];
  const player = (id: string) => /^p-?\d+$/.test(id);
  const name = (id: string) => (player(id) ? (Number(id.slice(1)) === SEAT ? tw('mayPlay.you') : state.players[Number(id.slice(1))]?.name ?? id) : stackChoiceName(state, state.rules as never, id, SEAT) ?? q.calls?.[id] ?? nameOf(state, id));
  switch (q.kind) {
    case 'may': return [{ label: tw('common.yes'), answer: true }, { label: tw('common.no'), answer: false }];
    // A-15: kicker, ward, "pay or …": the same two answers as the sheet.
    // (With mana to pay, yes lets the engine pick the sources.)
    case 'pay': return [{ label: payWords(q.costs), answer: true }, { label: tw('ask.dontPay'), answer: false }];
    case 'choose_option': if (q.spend) { const s = q.spend; return s.ways.slice(0, 40).map((w) => { const a = poolOfWay(s, w); return { label: tw('choice.spend', { mana: a.map((k) => `{${k}}`).join('') }), answer: a }; }); }
      return q.options.map((o, i) => ({ label: [optionWords(o, q.optionAsks?.[i]), resultWords(q.optionResults?.[i])].filter(Boolean).join(' · '), answer: i }));
    case 'choose_objects': return [
      ...(q.min <= 1 && q.max >= 1 ? likeHand(state, SEAT, q.among, handOrder).map((id) => ({ label: name(id), answer: [id] as string[], ...(player(id) || !state.cards[id] ? {} : { iid: id }) })) : []),
      ...(q.min === 0 ? [{ label: tw('choice.none'), answer: [] as string[] }] : []),
    ];
    default: return [];
  }
}

/** One answer that is a card: its picture, name, type line and power/toughness; "See" shows it large. */
function PlainCardRow({ state, o, onPress, onSee, engine }: { state: TableState; o: PlainOption & { iid: string }; onPress: () => void; onSee: () => void; engine?: PtEngine }) {
  const styles = useThemedStyles(createStyles);
  const c = state.cards[o.iid];
  const def = c ? shownDef(state, c) : undefined;
  const pt = state.players.some((p) => p.zones.battlefield.includes(o.iid)) ? ptOf(state, o.iid, engine) : undefined;
  const owner = c ? (c.controller === SEAT ? tw('ctx.yours') : tw('ctx.theirs', { name: state.players[c.controller]?.name ?? '' })) : '';
  return (
    <View style={styles.plainCard}>
      <Pressable onPress={onPress} style={({ pressed }) => [styles.plainCardMain, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={tw('choice.choose', { name: o.label })} testID={`plain-card-${o.iid}`}>
        {def && c ? <BoardCard def={def} card={c} width={52} peek pt={pt} /> : null}
        <View style={styles.plainCardText}>
          <ManaText style={styles.plainCardName}>{o.label}</ManaText>
          {stateWords(state, o.iid, engine) ? <Text style={styles.choiceNow}>{stateWords(state, o.iid, engine)}</Text> : null}
          {def?.typeLine ? <Text style={styles.hint}>{def.typeLine}{pt ? ` · ${ptText(pt)}` : ''}</Text> : null}
          {owner ? <Text style={styles.hint}>{owner}</Text> : null}
        </View>
      </Pressable>
      <Pressable onPress={onSee} hitSlop={8} accessibilityRole="button" accessibilityLabel={tw('choice.seeA11y', { name: o.label })} style={styles.plainSee}>
        <Text style={styles.plainSeeText}>{tw('choice.see')}</Text>
      </Pressable>
    </View>
  );
}

/** Why a trigger's target question has no way out (603.3d). */
const mustTargetWords = (q: Question) => tw(q.kind === 'choose_objects' && !q.min ? 'ask.mustTargetNone' : 'ask.mustTarget');
function PlainAnswers({ mustAnswer, mustTarget, state, q, text, about, answer, cancel, replay, refused, onSee, onAside, engine }: { /** It can't be cancelled: "Choose for me" instead. */ mustAnswer?: boolean; /** …as the target of a triggered ability (603.3d): that is said. */ mustTarget?: boolean; state: TableState; q: Question | undefined; text: string; about: React.ReactNode; answer: (a: Answer) => void; cancel: () => void; replay: boolean; /** The last declaration wasn't allowed: giving it up asks it again. */ refused?: boolean; onSee: (iid: string) => void; /** Set it aside to look at the table; Answer brings it back. */ onAside: () => void; engine?: PtEngine }) {
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const handOrder = useHandOrderChoice();
  return (
    // Centred like the other sheets, inside the safe area, over a scrim; drawn on the table (no Modal).
    <View style={[styles.plainWrap, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]} testID="plain-answers">
      <Pressable style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} onPress={onAside} accessibilityLabel={tw('ask.tableA11y')} />
      <View style={styles.plainPanel}>
        <View style={styles.header}>
          <ManaText style={[styles.title, { flex: 1 }, text.length > LONG_TITLE && styles.titleSmall]}>{text}</ManaText>
          <Pressable onPress={onAside} hitSlop={12} accessibilityRole="button" accessibilityLabel={tw('ask.tableA11y')} testID="prompt-minimise" style={styles.minimise}>
            <Text style={styles.minimiseText}>{tw('ask.table')}</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          {about}
          {q ? <NoCast q={q} state={state} /> : null}
          {q?.kind === 'number' ? <PlainNumber answer={answer} max={q.max} min={q.min} /> : null}
          {plainOptions(state, q, handOrder).map((o, i) => (o.iid
            ? <PlainCardRow key={i} state={state} o={o as PlainOption & { iid: string }} onPress={() => answer(o.answer)} onSee={() => onSee(o.iid!)} engine={engine} />
            : <Row key={i} label={o.label} onPress={() => answer(o.answer)} />))}
          {q && (!replay || mustAnswer) ? <Row label={tw('ask.auto')} onPress={() => answer(defaultAnswer(q))} /> : null}
          {mustTarget && q ? <Text style={styles.hint} testID="must-target">{mustTargetWords(q)}</Text> : null}
          {mustAnswer ? null : <Row label={replay ? tw('common.cancel') : refused ? tw('ask.declareAgain') : tw('ask.byHand')} hint={replay ? undefined : tw(refused ? 'ask.declareAgainHint' : 'ask.byHandHint')} onPress={cancel} />}
        </ScrollView>
      </View>
    </View>
  );
}

/** A number on the table (A-15): − n + and OK, no keyboard needed. */
function PlainNumber({ answer, max = Infinity, min = 0 }: { answer: (a: Answer) => void; max?: number; min?: number }) {
  const styles = useThemedStyles(createStyles);
  const [n, setN] = useState(min);
  return (
    <>
      <View style={styles.stepper} testID="plain-number">
        <Pressable onPress={() => setN((v) => Math.max(min, v - 1))} disabled={n <= min} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('number.minus')} style={[styles.stepBtn, n <= min && styles.disabled]}><Text style={styles.btnText}>−</Text></Pressable>
        <Text style={styles.stepperValue} accessibilityLabel={tw('number.value', { n })}>{n}</Text>
        <Pressable onPress={() => setN((v) => Math.min(max, v + 1))} disabled={n >= max} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('number.plus')} style={[styles.stepBtn, n >= max && styles.disabled]}><Text style={styles.btnText}>+</Text></Pressable>
      </View>
      <Row primary label={tw('number.ok', { n })} onPress={() => answer(n)} />
    </>
  );
}

/** Where the rest of the cards looked at go: "bottom any order". */
const restWords = (rest: string) => (rest === 'top_any_order' ? tw('choice.restTop') : twHas(`askq.w.rest_${rest}`) ? tw(`askq.w.rest_${rest}`) : rest.replace(/_/g, ' '));
/** Where the ones taken go: the engine's word in English, the zone's name in Spanish. */
function digToWords(to: string): string {
  const key = to === 'library_top' ? 'zone.libraryTop' : `zone.${to}`;
  return spanish() && twHas(key) ? tw(key).toLowerCase() : to;
}

/** Cards whose order the player says by tapping them one after another; the ones not tapped follow as they were. */
function OrderCards({ ids, hint, state, label, engine, onDone, onBack }: { ids: string[]; hint: string; state: TableState; label: (id: string) => string; engine?: PtEngine; onDone: (order: string[]) => void; onBack?: () => void }) {
  const styles = useThemedStyles(createStyles);
  const [order, setOrder] = useState<string[]>([]);
  const left = ids.filter((id) => !order.includes(id));
  return (
    <>
      <ManaText style={styles.hint}>{hint}</ManaText>
      <CardChoices whole engine={engine} ids={ids} state={state} picked={order} label={label} onToggle={(id) => setOrder((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]))} hintOf={(id) => (order.includes(id) ? tw('sa.nth', { n: order.indexOf(id) + 1 }) : undefined)} />
      <PanelFooter>
        {onBack ? <Row label={tw('sa.back')} onPress={onBack} /> : null}
        <Row primary label={left.length ? tw(order.length ? 'ask.keepOrderRest' : 'ask.keepOrder') : tw('common.confirm')} onPress={() => onDone([...order, ...left])} />
      </PanelFooter>
    </>
  );
}

/** "You may cast it", and it can't be cast now (no legal target, 601.2c): said before the yes, for each such card. */
function NoCast({ q, state }: { q: Question; state: TableState }) {
  const styles = useThemedStyles(createStyles);
  return q.noCast ? <>{Object.entries(q.noCast).map(([iid, why]) => <ManaText key={iid} style={styles.warn}>{tw(q.kind === 'choose_objects' && q.inOrder ? 'st2.noCastYet' : 'st2.noCast', { name: nameOf(state, iid), why: hintWords(why) ?? why })}</ManaText>)}</> : null;
}

/** More floating than the cost takes: tap the mana to spend; what stays is written under it (spendMana.ts). */
function SpendMana({ spend, picked, setPicked, answer }: { spend: SpendAsk; picked: string[]; setPicked: (ids: string[]) => void; answer: (a: Answer) => void }) {
  const styles = useThemedStyles(createStyles);
  const done = spentAnswer(spend, picked), left = willHave(spend, picked);
  return (
    <>
      <Text style={styles.hint} testID="spend-count">{tw('choice.spendHint', { n: picked.length, of: spendTotal(spend, picked) })}</Text>
      <View style={styles.spendRow}>
        {unitsOf(spend).map(({ id, k }) => {
          const on = picked.includes(id), can = canTap(spend, picked, id);
          return (
            <Pressable key={id} testID={`spend-${id}`} onPress={() => setPicked(tapped(spend, picked, id))} disabled={!can} accessibilityRole="button" accessibilityLabel={tw(on ? 'choice.spentA11y' : 'choice.spendA11y', { mana: manaName(k) })} accessibilityState={{ selected: on, disabled: !can }}
              style={[styles.spendPip, on && styles.rowSelected]}>
              <Pip k={k} size={30} dim={!can} />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.spendLeft} testID="will-have">
        <Text style={styles.hint}>{tw(Object.keys(left).length ? 'choice.willHave' : 'choice.willHaveNone')}</Text>
        <PoolPips pool={left} size={18} />
      </View>
      <PanelFooter><Row primary label={tw('common.confirm')} disabled={!done} onPress={() => done && answer(done)} /></PanelFooter>
    </>
  );
}

export function QuestionBody({ q, state, answer, engine, draftKey }: { q: Question; state: TableState; answer: (a: Answer) => void; engine?: PtEngine; /** Keep the picks while the question is set aside (drafts). */ draftKey?: string }) {
  const styles = useThemedStyles(createStyles);
  const handOrder = useHandOrderChoice();
  const draft = draftKey ? drafts.get(draftKey) : undefined;
  // Creatures that must attack or block (508.1d, 509.1c) start picked; the player may still change it.
  const [picked, setPicked] = useState<string[]>(draft?.picked ?? (q.kind === 'choose_objects' ? q.preset?.filter((x) => q.among.includes(x)) : q.kind === 'choose_option' && q.spend ? surelySpent(q.spend) : undefined) ?? []);
  const [away, setAway] = useState<string[]>(draft?.away ?? []);
  const [num, setNum] = useState(draft?.num ?? '0');
  /** Which cards go where is said; their order is next (scry's top, the rest on the bottom). */
  const [ordering, setOrdering] = useState(false);
  useEffect(() => { if (draftKey) drafts.set(draftKey, { picked, away, num }); }, [draftKey, picked, away, num]);
  /** The pile of identical tokens whose "how many" is open. */
  const [pileOpen, setPileOpen] = useState<string | null>(null);
  const toggle = (id: string, max: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < max ? [...p, id] : max === 1 ? [id] : p));
  const label = useMemo(() => {
    return (id: string) => {
      if (id === 'p-1') return tw('status.goldfish');
      if (/^p\d+$/.test(id)) return Number(id.slice(1)) === SEAT ? tw('mayPlay.you') : state.players[Number(id.slice(1))]?.name ?? id;
      return stackChoiceName(state, state.rules as never, id, SEAT) ?? q.calls?.[id] ?? nameOf(state, id);
    };
  }, [state, q]);

  switch (q.kind) {
    case 'may':
      return (<><NoCast q={q} state={state} /><Row primary={!q.noCast} label={tw('common.yes')} onPress={() => answer(true)} /><Row label={tw('common.no')} onPress={() => answer(false)} /></>);
    case 'pay':
      return (<><Row primary label={payWords(q.costs)} onPress={() => answer(true)} /><Row label={tw('ask.dontPay')} onPress={() => answer(false)} /></>);
    case 'choose_option':
      if (q.spend) return <SpendMana spend={q.spend} picked={picked} setPicked={setPicked} answer={answer} />;
      return <OptionList names={q.names} options={q.options} asks={q.optionAsks} results={q.optionResults} state={state} answer={answer} />;
    case 'roll':
      return <RollBody sides={q.sides} then={q.then} answer={answer} />;
    case 'choose_modes': {
      const ids = q.options.map((_, i) => String(i));
      // 700.2d: the same mode may be chosen again: how many times each, one more or one less at a time.
      if (q.repeat) return (
        <>
          <Text style={styles.hint}>{`${q.min === q.max ? tw('ask.n', { n: q.max }) : tw('ask.range', { min: q.min, max: q.max })} · ${tw('ask.modesAgain')}`}</Text>
          {ids.map((id, i) => {
            const n = picked.filter((x) => x === id).length, no = q.unavailable?.[id];
            const why = no ? (no === 'no legal target' ? tw('pay.modeNoTarget') : tw('pay.modeUnavailable', { why: noWords(no) })) : undefined;
            return (
              <View key={id} testID={`mode-times-${id}`}>
                <Row label={q.options[i]} hint={why ?? (n ? tw('ask.modeTimes', { count: n }) : undefined)} disabled={!!no || picked.length >= q.max} selected={n > 0} onPress={() => setPicked([...picked, id])} />
                {n ? <Row label={tw('ask.modeLess')} onPress={() => { const at = picked.lastIndexOf(id); setPicked(picked.filter((_, k) => k !== at)); }} /> : null}
              </View>
            );
          })}
          <PanelFooter><Row primary label={tw('common.confirm')} disabled={picked.length < q.min} onPress={() => answer([...picked].sort())} /></PanelFooter>
        </>
      );
      return (
        <>
          <Text style={styles.hint}>{q.min === q.max ? tw('ask.n', { n: q.max }) : tw('ask.range', { min: q.min, max: q.max })}</Text>
          {/* 700.2a: a mode with no legal target is shown greyed, with why. */}
          {ids.map((id, i) => <Row key={id} label={q.options[i]} hint={q.unavailable?.[id] ? (q.unavailable[id] === 'no legal target' ? tw('pay.modeNoTarget') : tw('pay.modeUnavailable', { why: noWords(q.unavailable[id]) })) : undefined} disabled={!!q.unavailable?.[id]} selected={picked.includes(id)} onPress={() => toggle(id, q.max)} />)}
          <PanelFooter><Row primary label={tw('common.confirm')} disabled={picked.length < q.min} onPress={() => answer(ids.filter((id) => picked.includes(id)))} /></PanelFooter>
        </>
      );
    }
    case 'order_items': {
      // Tap them in the order they go on the stack: the last one tapped resolves first.
      const left = q.items.filter((i) => !picked.includes(i.id));
      return (
        <>
          <Text style={styles.hint}>{tw(q.top ? 'ask.orderTop' : q.first ? 'sa.firstHint' : q.newest ? 'ask.orderNewest' : 'ask.orderHint')}</Text>
          {q.items.map((i) => {
            const n = picked.indexOf(i.id);
            return <Row key={i.id} card={cardIn(state, i.iid ?? i.id)} label={i.label} hint={n >= 0 ? (q.top ? (n === 0 ? tw('choice.topCard') : tw('choice.fromTop', { n: n + 1 })) : q.first || q.newest ? tw('sa.nth', { n: n + 1 }) : `${tw('choice.nthOnStack', { n: n + 1 })}${n === q.items.length - 1 ? ` · ${tw('choice.resolvesFirst')}` : ''}`) : undefined} selected={n >= 0} onPress={() => setPicked((p) => (p.includes(i.id) ? p.filter((x) => x !== i.id) : [...p, i.id]))} />;
          })}
          <PanelFooter><Row primary label={left.length ? tw(picked.length ? 'ask.keepOrderRest' : 'ask.keepOrder') : tw('common.confirm')} onPress={() => answer([...picked, ...left.map((i) => i.id)])} /></PanelFooter>
        </>
      );
    }
    case 'number': {
      const max = q.max ?? Infinity;
      const n = Math.min(max, Math.max(0, parseInt(num, 10) || 0));
      return (
        <>
          {q.max !== undefined ? <Text style={styles.hint}>{tw('sa.upTo', { max: q.max })}</Text> : null}
          <View style={styles.stepper} testID="number-stepper">
            <Pressable onPress={() => setNum(String(n - 1))} disabled={n <= 0} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('number.minus')} style={[styles.stepBtn, n <= 0 && styles.disabled]}><Text style={styles.btnText}>−</Text></Pressable>
            <TextInput style={[styles.input, { flex: 1 }]} keyboardType="number-pad" value={num} onChangeText={setNum} accessibilityLabel={tw('byHand.mark.number')} />
            <Pressable onPress={() => setNum(String(n + 1))} disabled={n >= max} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('number.plus')} style={[styles.stepBtn, n >= max && styles.disabled]}><Text style={styles.btnText}>+</Text></Pressable>
          </View>
          <Row primary label={tw('common.ok')} onPress={() => answer(n)} />
        </>
      );
    }
    case 'choose_objects':
    case 'search': {
      const among = q.kind === 'search' ? [...q.among, ...q.unsure] : likeHand(state, SEAT, q.among, handOrder);
      const max = q.max;
      const min = q.kind === 'search' ? q.min ?? 0 : q.min;
      // Identical tokens (one pile on the board) stay one pile here: a tap picks one of them, the next tap one more.
      const piles = q.kind === 'choose_objects' ? twinsAmong(state, among, true) : null;
      const pileOf = (id: string) => piles?.get(id) ?? [id];
      const shown = piles ? [...piles.keys()] : among;
      const inPile = (id: string) => pileOf(id).filter((x) => picked.includes(x)).length;
      const setPile = (id: string, n: number) => setPicked((p) => { const g = pileOf(id); const rest = p.filter((x) => !g.includes(x)); return [...rest, ...g.slice(0, Math.max(0, Math.min(n, g.length, max - rest.length)))]; });
      const pile = max > 1 && pileOpen && piles?.has(pileOpen) ? pileOpen : null;
      const nextIn = (id: string) => pileOf(id).find((x) => !picked.includes(x)) ?? id;
      const tapPile = (id: string) => {
        if (max === 1) { setPicked(inPile(id) ? [] : [pileOf(id)[0]]); return; }
        setPileOpen(id);
        const next = nextIn(id);
        if (!over(next) && !twin(next)) setPicked((p) => oneMoreOf(pileOf(id), p, max));
      };
      // "1 of your 2 Saproling tokens": what is being picked out of piles, said again beside Confirm.
      const said = shown.filter((id) => inPile(id) > 0);
      const giving = q.kind === 'choose_objects' && q.gives === 'sacrifice';
      const partWords = (id: string) => (pileOf(id).length > 1 ? tw(state.cards[id]?.controller === SEAT ? 'ask.pilePartYours' : 'ask.pilePart', { n: inPile(id), total: pileOf(id).length, name: label(id) }) : label(id));
      // "Any number with total mana value 6 or less" / collect evidence: the running total, and what would break it.
      const total = q.total;
      const sum = total ? picked.reduce((n, id) => n + (total.of[id] ?? 0), 0) : 0;
      const capped = total && (total.op === '<=' || total.op === '<');
      const over = (id: string) => !!capped && !picked.includes(id) && (total!.of[id] ?? 0) > 0 && !totalOk(sum + (total!.of[id] ?? 0), total!.op, total!.value);
      const power = total?.stat === 'power';
      // "With different names", "at most one for each player": one like it is picked already.
      const twin = (id: string) => !!q.distinct && !picked.includes(id) && picked.some((x) => q.distinct!.of[x] !== undefined && q.distinct!.of[x] === q.distinct!.of[id]);
      const totalBad = !!total && picked.length > 0 && !totalOk(sum, total.op, total.value);
      // Shown greyed out, with why they can't be chosen (creatures that can't block).
      const left = (q.kind === 'choose_objects' && q.left) || {};
      // Required by a rule (must attack / must block): marked on each card, and why, above them.
      const forced = (q.kind === 'choose_objects' && q.forced) || {};
      return (
        <>
          {Object.keys(forced).length ? (
            <View testID="choice-forced">
              <Text style={styles.hint}>{tw('duty.presetHint')}</Text>
              {Object.entries(forced).map(([id, why]) => <Text key={id} style={styles.hint}>{`⚔ ${whyWords(plainWords(why))}`}</Text>)}
            </View>
          ) : null}
          <Text style={styles.hint}>{q.kind === 'choose_objects' && !among.length && !Object.keys(left).length ? tw('ask.nothingFits') : q.kind === 'choose_objects' && q.reveal ? tw('choice.reveal') : q.kind === 'choose_objects' && q.allOrNone ? tw('ask.allOrNone', { n: max }) : max === among.length && (total || max > 1) && min !== max ? (min > 0 ? tw('ask.atLeast', { n: min }) : tw('ask.any')) : min === max ? tw('ask.n', { n: max }) : min > 0 ? tw('ask.range', { min, max }) : tw('ask.upTo', { n: max })}</Text>
          {total ? <Text style={styles.hint} testID="choice-total">{tw(power ? 'ask.totalPower' : 'choice.totalMv', { n: sum, limit: totalLimitWords(total.op, total.value) })}</Text> : null}
          {total && totalBad ? <Text style={[styles.hint, styles.danger]} testID="choice-total-why">{tw(capped || (total.op === '==' && sum > total.value) ? 'st2.totalOver' : 'st2.totalShort')}</Text> : null}
          <CardChoices engine={engine} ids={[...shown, ...Object.keys(left)]} state={state} picked={shown.filter((id) => inPile(id) > 0)} countOf={(id) => pileOf(id).length}
            onToggle={(id) => (left[id] ? undefined : pileOf(id).length > 1 ? tapPile(id) : toggle(id, max))}
            label={(id) => (pileOf(id).length > 1 ? `${label(id)} ×${pileOf(id).length}` : label(id))}
            {...(capped || q.distinct || Object.keys(left).length ? { disabledOf: (id: string) => !!left[id] || (!inPile(id) && (over(id) || twin(id))) } : {})}
            hintOf={(id) => (q.kind === 'choose_objects' && q.inOrder && picked.includes(id) ? tw('sa.nth', { n: picked.indexOf(id) + 1 }) : left[id] ? whyWords(plainWords(left[id])) : forced[id] ? tw(picked.includes(id) ? 'duty.required' : 'duty.requiredOff') : pileOf(id).length > 1 ? tw(max > 1 ? 'ask.pileOf' : 'ask.pileChosen', { n: inPile(id), total: pileOf(id).length }) : twin(id) ? tw(q.distinct!.by === 'name' ? 'ask.sameName' : q.distinct!.by === 'mana_value' ? 'ask.sameManaValue' : 'ask.samePlayer') : total && total.of[id] !== undefined ? `${tw(power ? 'ask.power' : 'choice.mv', { n: total.of[id] ?? '?' })}${over(id) ? ` · ${tw('choice.over')}` : ''}${q.kind === 'search' && q.unsure.includes(id) ? ` · ${tw('choice.unsure')}` : ''}` : q.kind === 'search' && q.unsure.includes(id) ? tw('choice.unsure') : undefined)} />
          <NoCast q={q} state={state} />
          {pile ? (
            // The same "how many" stepper as Sacrifice some… / Activate ×N.
            <View style={styles.stepper} testID="pile-stepper">
              <Row label="−" disabled={inPile(pile) <= 0} onPress={() => setPile(pile, inPile(pile) - 1)} />
              <Text style={styles.stepperValue} accessibilityLabel={tw('pay.of', { n: inPile(pile), total: pileOf(pile).length })}>{inPile(pile)}</Text>
              <Row label="+" disabled={inPile(pile) >= pileOf(pile).length || picked.length >= max || over(nextIn(pile)) || twin(nextIn(pile))} onPress={() => setPile(pile, inPile(pile) + 1)} />
              <Row label={tw('stackSheet.all')} disabled={inPile(pile) >= pileOf(pile).length || picked.length >= max} onPress={() => setPile(pile, pileOf(pile).length)} />
            </View>
          ) : null}
          {said.some((id) => pileOf(id).length > 1) ? <Text style={styles.hint} testID="pile-said">{giving ? tw('ask.youSacrifice', { what: said.map(partWords).join(', ') }) : said.map(partWords).join(', ')}</Text> : null}
          {/* Gold only once something is picked: choosing nothing is allowed, never the obvious tap (UX-05). */}
          <PanelFooter>
            <Row primary={picked.length > 0} label={picked.length ? (q.kind === 'choose_objects' && q.reveal ? tw('ask.reveal', { name: label(picked[0]) }) : askKind(q.text) === 'attack' ? tw('ask.attackWith', { n: picked.length }) : askKind(q.text) === 'block' ? tw('ask.blockWith', { n: picked.length }) : tw('ask.confirmN', { n: picked.length }))
              : min > 0 ? tw('ask.n', { n: min })
              : askKind(q.text) === 'attack' ? tw('ask.noAttack') : askKind(q.text) === 'block' ? tw('ask.noBlock') : q.kind === 'choose_objects' && q.none ? noneWords(q.none) : tw(q.kind === 'search' ? 'ask.takeNone' : 'ask.none')} disabled={picked.length < min || totalBad || (q.kind === 'choose_objects' && !!q.allOrNone && picked.length > 0 && picked.length < max)} onPress={() => answer(picked)} />
          </PanelFooter>
        </>
      );
    }
    case 'order_library': {
      // Tap a card to send it away (bottom / graveyard); the rest stay on top in this order.
      const top = q.cards.filter((c) => !away.includes(c));
      // (701.22a: the ones kept go back on top in any order too.)
      if (ordering && top.length > 1) return <OrderCards ids={top} hint={tw('sa.orderTop')} state={state} label={label} engine={engine} onDone={(o) => { setOrdering(false); answer({ top: o, away }); }} onBack={() => setOrdering(false)} />;
      return (
        <>
          <Text style={styles.hint}>{tw(q.away === 'bottom' ? 'choice.awayBottom' : 'choice.awayGrave')}</Text>
          {q.away === 'bottom' && q.cards.length > 1 ? <Text style={styles.hint}>{tw('sa.bottomTapped')}</Text> : null}
          <CardChoices engine={engine} ids={q.cards} state={state} picked={away} onToggle={(id) => setAway((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))} label={label} hintOf={(id) => tw(away.includes(id) ? (q.away === 'bottom' ? 'choice.bottom' : 'mayPlay.zone.graveyard') : 'libraryTop.revealedLabel')} />
          <PanelFooter><Row primary label={tw(top.length > 1 ? 'sa.nextOrder' : 'common.done')} onPress={() => (top.length > 1 ? setOrdering(true) : answer({ top, away }))} /></PanelFooter>
        </>
      );
    }
    case 'divide':
      return <DivideBody q={q} state={state} answer={answer} draftKey={draftKey} />;
    case 'dig': {
      const rest = q.cards.filter((c) => !picked.includes(c));
      const ordered = q.rest === 'bottom_any_order' && rest.length > 1;
      if (ordered && (ordering || q.max === 0)) return <OrderCards ids={rest} hint={tw('sa.orderBottom')} state={state} label={label} engine={engine} onDone={(o) => { setOrdering(false); answer({ top: picked, away: o }); }} onBack={q.max === 0 ? undefined : () => setOrdering(false)} />;
      return (
        <>
          {/* Nothing to take (look at a hand, at the top card; order the rest): the cards are only shown. */}
          <Text style={styles.hint}>{q.to === 'cast' ? `${tw(q.max ? 'choice.castOne' : 'choice.castNone')} ${tw('choice.rest', { where: restWords(q.rest) })}` : q.max === 0 ? (q.rest === 'stay' ? tw('choice.onlyYou') : tw('choice.theyGo', { where: restWords(q.rest) })) : tw(q.min ? 'choice.takeRange' : 'choice.take', { min: q.min, max: q.max, to: digToWords(q.to), where: restWords(q.rest) })}</Text>
          <NoCast q={q} state={state} />
          <CardChoices engine={engine} ids={q.cards} state={state} picked={picked} label={label} {...(q.max === 0 ? {} : { onToggle: (id: string) => toggle(id, q.max), hintOf: (id: string) => (q.fit.includes(id) ? undefined : tw('choice.noFit')), disabledOf: (id: string) => !q.fit.includes(id) })} />
          <PanelFooter><Row primary label={q.to === 'cast' ? (picked.length ? tw('cast.castFace', { name: label(picked[0]) }) : tw('choice.dontCast')) : tw('common.done')} disabled={picked.length < q.min} onPress={() => (ordered ? setOrdering(true) : answer({ top: picked, away: rest }))} /></PanelFooter>
        </>
      );
    }
  }
}

/** Lists longer than this get a search box and show the likely answers first. */
const LONG_LIST = 12;
/** Rows drawn before searching (a creature-type question has about 300 options). */
const LIST_SHOWN = 40;

/**
 * The options of a "choose one" question, in the order to show them: for a long list (choose a
 * creature type, name a card) the ones found on your own cards first (their types and names), then
 * the rest as given; filtered by what's typed. Each keeps its index in the question: that's the answer.
 */
export function orderedOptions(options: string[], state: TableState, search: string): { option: string; index: number; mine: boolean }[] {
  const all = options.map((option, index) => ({ option, index, mine: false }));
  const q = search.trim().toLowerCase();
  if (options.length > LONG_LIST) {
    const words = new Set<string>();
    for (const c of Object.values(state.cards)) {
      if (c.owner !== SEAT) continue;
      const d = state.defs[c.defId];
      for (const tl of [d?.typeLine, ...(d?.faces ?? []).map((f) => f.typeLine)]) for (const w of (tl ?? '').split(/[^A-Za-z'-]+/)) if (w) words.add(w.toLowerCase());
      if (d?.name) words.add(d.name.toLowerCase());
    }
    for (const o of all) o.mine = words.has(o.option.toLowerCase());
  }
  const hits = q ? all.filter((o) => o.option.toLowerCase().includes(q)) : all;
  // Starts-with matches before the others; within that, yours first; otherwise the question's order.
  const rank = (o: { option: string; mine: boolean }) => (q && o.option.toLowerCase().startsWith(q) ? 0 : 2) + (o.mine ? 0 : 1);
  return [...hits].sort((a, b) => rank(a) - rank(b) || a.index - b.index);
}

/** "Choose one": plain rows; a long list (creature types) gets a search box, the types in your own deck first, and scrolls. */
export function OptionList({ names, options, asks, results, state, answer }: { /** Card names: one not on the list may be typed (201.4). */ names?: true; options: string[]; /** The number each one ends in ("which applies first?"). */ results?: [number, number][]; /** The same as data, where the engine sent it. */ asks?: (Ask | null)[]; state: TableState; answer: (a: Answer) => void }) {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const [search, setSearch] = useState('');
  const long = options.length > LONG_LIST || !!names;
  const typed = names ? search.trim() : '';
  const list = useMemo(() => orderedOptions(options, state, search), [options, state, search]);
  const shown = long ? list.slice(0, LIST_SHOWN) : list;
  return (
    <>
      {long ? (
        <TextInput style={styles.input} value={search} onChangeText={setSearch} placeholder={names ? tw('st2.typeName') : tw('choice.searchN', { n: options.length })} placeholderTextColor={theme.colors.text.muted}
          autoCorrect={false} autoCapitalize="none" accessibilityLabel={tw('choice.searchA11y')} testID="option-search" />
      ) : null}
      {shown.map((o) => <Row key={`${o.index}`} label={optionWords(o.option, asks?.[o.index])} hint={long && o.mine ? tw('choice.inDeck') : resultWords(results?.[o.index]) || undefined} onPress={() => answer(o.index)} />)}
      {typed && !options.some((o) => o.toLowerCase() === typed.toLowerCase()) ? <Row label={tw('st2.nameTyped', { name: typed })} onPress={() => answer([typed])} /> : null}
      {long && !list.length && !names ? <Text style={styles.hint}>{tw('choice.noMatch')}</Text> : null}
      {long && list.length > shown.length ? <Text style={styles.hint}>{tw('choice.moreFind', { n: list.length - shown.length })}</Text> : null}
    </>
  );
}

/**
 * Divide combat damage (510.1c, 702.19b): a − n + stepper per blocker (and the player, for a
 * trampler), starting from the engine's division; Confirm once it adds up. A trampler's player row
 * says what each blocker needs first; the engine checks it again and asks again if it's short.
 */
export function DivideBody({ q, state, answer, draftKey }: { q: Extract<Question, { kind: 'divide' }>; /** For the pictures of the permanents it is divided among. */ state?: TableState; answer: (a: Answer) => void; draftKey?: string }) {
  const styles = useThemedStyles(createStyles);
  const [amounts, setAmounts] = useState<number[]>(() => { const kept = draftAmounts(draftKey); return kept?.length === q.parts.length ? kept : q.preset; });
  useEffect(() => setDraftAmounts(draftKey, amounts), [draftKey, amounts]);
  const total = amounts.reduce((t, n) => t + n, 0);
  const left = q.total - total;
  const short = q.parts.some((p, i) => p.need !== undefined && amounts[i] < p.need);
  const past = q.parts.some((p, i) => p.past && amounts[i] > 0);
  // (Damage a creature has already: what tells one of several alike from the others.)
  const marked = (id: string) => (combat && state ? snapshotOf(state)?.overlay.damage[id] ?? 0 : 0);
  const bump = (i: number, d: number) => setAmounts((a) => a.map((n, k) => (k === i ? Math.max(0, n + d) : n)));
  // Combat damage (510.1c) may give a blocker nothing; dividing a spell's or ability's damage or counters
  // gives each one at least 1 (601.2d): the engine's question says which.
  const combat = !q.split && (q.parts.some((p) => p.need !== undefined || p.past) || !!q.plan || /combat|510\.1|702\.19/.test(q.text));
  // A pile of identical tokens split between players or attackers: any of them may get none.
  const each1 = !combat && !q.split && q.total >= q.parts.length;
  const missing = each1 && amounts.some((n) => n < 1);
  return (
    <>
      <Text style={styles.hint}>{left === 0 ? tw('choice.assigned', { n: q.total }) : left > 0 ? tw('choice.left', { n: left }) : tw('choice.tooMany', { n: -left })}</Text>
      {q.parts.map((p, i) => (
        <View key={p.id} style={styles.divideRow} accessibilityLabel={`${p.label}: ${amounts[i]}`}>
          <RowPicture card={state && cardIn(state, p.id)} label={p.label} />
          <View style={{ flex: 1 }}>
            <ManaText style={styles.divideLabel}>{p.label}</ManaText>
            {p.need !== undefined ? <Text style={styles.hint}>{tw('choice.lethal', { n: p.need })}{marked(p.id) ? ` · ${tw('st.damageMarked', { n: marked(p.id) })}` : ''}</Text> : p.past ? <Text style={styles.hint}>{tw('choice.past')}</Text> : null}
          </View>
          <Pressable onPress={() => bump(i, -1)} disabled={amounts[i] <= (each1 ? 1 : 0)} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('st.minus', { kind: p.label })} style={[styles.stepBtn, amounts[i] <= (each1 ? 1 : 0) && styles.disabled]}><Text style={styles.btnText}>−</Text></Pressable>
          <Text style={styles.divideNum}>{amounts[i]}</Text>
          <Pressable onPress={() => bump(i, 1)} disabled={left <= 0} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('st.plus', { kind: p.label })} style={[styles.stepBtn, left <= 0 && styles.disabled]}><Text style={styles.btnText}>+</Text></Pressable>
        </View>
      ))}
      {past && short ? <Text style={[styles.hint, styles.danger]}>{tw('choice.trample')}</Text> : null}
      {q.plan?.length ? <Text style={styles.hint}>{tw('choice.also', { what: q.plan.join(' · ') })}</Text> : null}
      {missing ? <Text style={[styles.hint, styles.danger]}>{tw('divide.each1')}</Text> : null}
      <Row primary label={tw(combat ? 'askq.opt.dealDamage' : q.split ? 'common.confirm' : 'divide.confirm')} disabled={left !== 0 || (past && short) || missing} onPress={() => { setDraftAmounts(draftKey, null); answer(amounts); }} />
    </>
  );
}

// ─── Who the table is waiting for ─────────────────────────────────────────────

export interface Turn {
  /** The seat the game waits on, or null (nothing to wait for). */
  seat: SeatId | null;
  kind: 'answer' | 'priority' | null;
  /** This phone (seat 0) must act. */
  mine: boolean;
}

/** Whose tap the table waits for: an answer to the engine's question first, else whoever holds priority. */
export function whoActs(state: TableState, snap: RulesControls['snap']): Turn {
  if (snap.pending) return { seat: snap.pending.seat, kind: 'answer', mine: snap.pending.seat === SEAT };
  const p = snap.stack.priority;
  if (p === null || p === undefined || !state.players[p]) return { seat: null, kind: null, mine: false };
  return { seat: p, kind: 'priority', mine: p === SEAT };
}


// ─── Rolling a die / flipping a coin ─────────────────────────────────────────

/** "1 → Heads" for a coin (2 sides), else the number. */
export const rollFace = (sides: number, n: number) => (sides === 2 ? (tw(n === 1 ? 'sheets.heads' : 'sheets.tails')) : String(n));

/**
 * Roll button → the die spins for a moment → the result stays on screen ("rolled 14 → 14 Treasure
 * tokens") until Continue sends it to the engine. The result is decided at the press.
 */
export function RollBody({ sides, then, answer }: { sides: number; then?: string; answer: (a: Answer) => void }) {
  const styles = useThemedStyles(createStyles);
  const [result, setResult] = useState<number | null>(null);
  const [face, setFace] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const coin = sides === 2;
  useEffect(() => {
    if (!rolling || result === null) return;
    let k = 0;
    const id = setInterval(() => {
      k += 1;
      if (k >= 10) { setFace(result); setRolling(false); clearInterval(id); }
      else setFace(1 + Math.floor(Math.random() * sides));
    }, 60);
    return () => clearInterval(id);
  }, [rolling, result, sides]);
  const roll = () => { setResult(1 + Math.floor(Math.random() * sides)); setRolling(true); };
  const done = result !== null && !rolling;
  return (
    <>
      <View style={styles.die} accessibilityLabel={done ? tw('choice.rolled', { n: rollFace(sides, result!) }) : coin ? tw('sheets.coin') : `d${sides}`}>
        <Text style={[styles.dieFace, rolling && styles.dieRolling]}>{face === null ? (coin ? '?' : `d${sides}`) : rollFace(sides, face)}</Text>
      </View>
      {done ? (
        <Text style={styles.rollResult}>{coin ? `${rollFace(sides, result!)}!` : `${tw('choice.rolled', { n: result! })}${then ? ` → ${result} ${then}` : ''}`}</Text>
      ) : null}
      {done
        ? <Row primary label={tw('common.continue')} onPress={() => answer(result!)} />
        : <Row primary label={coin ? tw('choice.flip') : tw('choice.roll', { n: sides })} disabled={rolling} onPress={roll} />}
    </>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const createStyles = (t: AppTheme) => ({
  bar: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingLeft: 12, paddingRight: 4, paddingVertical: 4, backgroundColor: t.colors.background.secondary, borderTopWidth: 1, borderTopColor: t.colors.border.strong },
  barText: { flex: 1, minWidth: 0 },
  barTextStacked: { flexGrow: 0, flexShrink: 0, minWidth: 0 },
  step: { color: t.colors.text.primary, fontSize: 14, fontWeight: '700' as const },
  sub: { color: t.colors.text.secondary, fontSize: 12 },
  barStacked: { gap: 4, paddingVertical: 4 },
  barRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6 },
  undo: { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  manaBtn: { minWidth: 52, maxWidth: 110, flexShrink: 1, minHeight: 44, paddingHorizontal: 8, borderRadius: 10, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.strong },
  manaBtnTall: { width: 48, minWidth: 48, paddingHorizontal: 2 },
  manaPips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 2, justifyContent: 'center' as const },
  turn: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, flexShrink: 0 },
  turnBtn: { minWidth: 54, maxWidth: 76, height: 52, paddingHorizontal: 6, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.strong },
  passSeg: { width: 58, paddingHorizontal: 3, height: 52, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 2, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.strong },
  passSegIcons: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 2 },
  passSegCompact: { width: 50, paddingHorizontal: 1 },
  passSegTextCompact: { fontSize: 11 },
  passSegIcon: { width: 44 },
  passSegStacked: { width: '100%' as const },
  fill: { flex: 1, minWidth: 0 },
  turnStacked: { gap: 6 },
  turnStackedRow: { flexDirection: 'row' as const, gap: 6 },
  turnBtnStacked: { flex: 1, minWidth: 0, maxWidth: undefined },
  turnBtnBigStacked: { alignSelf: 'stretch' as const, maxWidth: undefined, height: 58 },
  turnBtnSub: { color: t.colors.text.primary, fontSize: 11, fontWeight: '600' as const, textAlign: 'center' as const },
  // (It takes the free room before the bar's spacer does, and Mana gives way before it.)
  turnCompact: { flexShrink: 0, flexGrow: 100, justifyContent: 'flex-end' as const, minWidth: 0, gap: 4 },
  turnBtnCompact: { minWidth: 46, maxWidth: 56, paddingHorizontal: 3 },
  turnBtnRoomy: { maxWidth: 62 },
  turnBtnTextCompact: { fontSize: 11 },
  // The main button never gives way to its neighbours (UX-06: it read "N…").
  // From 84 it grows into the room there is, whatever it says: asking for its words' width, it pushed the bar off the screen.
  turnBtnBigCompact: { width: 84, minWidth: 84, maxWidth: 120, flexGrow: 1, flexShrink: 0, paddingHorizontal: 4 },
  turnBtnGives: { flexShrink: 1 },
  turnBtnBigTight: { width: 82, minWidth: 70, paddingHorizontal: 2 },
  turnBtnTextBigCompact: { fontSize: 15 },
  passSegHold: { borderColor: t.colors.priority },
  passSegOpen: { borderColor: t.colors.accent.primary },
  passSegText: { color: t.colors.text.primary, fontSize: 11, fontWeight: '600' as const, textAlign: 'center' as const },
  promptAbout: { padding: 8, borderRadius: 8, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.strong, gap: 2 },
  promptAboutText: { color: t.colors.text.primary, fontSize: 13 },
  plainWrap: { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center' as const, alignItems: 'center' as const, backgroundColor: t.colors.background.overlay, zIndex: Z.ghost - 1 },
  plainPanel: { width: '100%' as const, maxWidth: 560, maxHeight: '100%' as const, backgroundColor: t.colors.background.surface, borderRadius: 16, paddingTop: 12, borderWidth: 1, borderColor: t.colors.border.strong },
  plainCard: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, padding: 8, borderRadius: 10, backgroundColor: t.colors.background.elevated },
  plainCardMain: { flex: 1, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 },
  plainCardText: { flex: 1, gap: 2 },
  plainCardName: { color: t.colors.text.primary, fontSize: 16, fontWeight: '600' as const },
  plainSee: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: t.colors.border.strong },
  plainSeeText: { color: t.colors.text.primary, fontSize: 14 },
  minimise: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: t.colors.border.strong },
  minimiseText: { color: t.colors.text.primary, fontSize: 14, fontWeight: '600' as const },
  passPop: { position: 'absolute' as const, right: 0, bottom: 58, gap: 4, padding: 8, borderRadius: 12, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.strong, zIndex: Z.pop },
  passPopTitle: { color: t.colors.text.secondary, fontSize: 12, fontWeight: '600' as const, paddingHorizontal: 4 },
  passPopHead: { flexDirection: 'row' as const, alignItems: 'center' as const, flexShrink: 0 },
  passPopClose: { width: 44, height: 44, margin: -4, alignItems: 'center' as const, justifyContent: 'center' as const },
  // (The rows touch: each is a whole touch target.)
  passPopList: { gap: 0 },
  passRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, padding: 8, borderRadius: 10, minHeight: 44 },
  passCaption: { flexDirection: 'row' as const, padding: 8 },
  passPair: { flexDirection: 'row' as const, gap: 4 },
  passPairHint: { paddingHorizontal: 8, paddingBottom: 4 },
  passRowOn: { backgroundColor: t.colors.background.secondary },
  passRowText: { color: t.colors.text.primary, fontSize: 14, fontWeight: '600' as const },
  turnBtnBig: { minWidth: 104, maxWidth: 180, paddingHorizontal: 10, borderRadius: 14 },
  turnBtnCalled: { backgroundColor: t.colors.priority, borderColor: t.colors.priority },
  turnBtnText: { color: t.colors.text.primary, fontSize: 12, fontWeight: '600' as const, textAlign: 'center' as const },
  turnBtnTextBig: { fontSize: 17, fontWeight: '700' as const },
  turnBtnTextCalled: { color: t.colors.onPriority },
  btn: { minHeight: 44, paddingHorizontal: 10, borderRadius: 8, justifyContent: 'center' as const, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.default },
  btnPrimary: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  btnText: { color: t.colors.text.primary, fontSize: 13, fontWeight: '600' as const },
  btnTextPrimary: { color: t.colors.accent.onPrimary },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  wrap: { flex: 1, justifyContent: 'flex-end' as const, alignItems: 'center' as const },
  scrim: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.colors.background.overlay },
  panel: { width: '100%' as const, maxWidth: 640, maxHeight: '80%' as const, backgroundColor: t.colors.background.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 12 },
  header: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  title: { color: t.colors.text.primary, fontSize: 17, fontWeight: '700' as const, paddingBottom: 3 },
  titleSmall: { fontSize: 15, lineHeight: 19 },
  close: { color: t.colors.text.secondary, fontSize: 18 },
  closeBtn: { width: 44, height: 44, marginTop: -8, marginRight: -12, alignItems: 'center' as const, justifyContent: 'center' as const },
  scroller: { flexGrow: 0, flexShrink: 1 },
  footer: { paddingHorizontal: 16, paddingTop: 8, gap: 8, borderTopWidth: 1, borderTopColor: t.colors.border.strong },
  body: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  row: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, justifyContent: 'center' as const, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.subtle },
  rowSelected: { borderColor: t.colors.accent.primary, backgroundColor: t.colors.accent.primaryContainer },
  rowText: { color: t.colors.text.primary, fontSize: 15, fontWeight: '600' as const },
  rowSign: { textAlign: 'center' as const },
  hint: { color: t.colors.text.secondary, fontSize: 12 },
  danger: { color: t.colors.status.error },
  die: { alignSelf: 'center' as const, width: 96, height: 96, borderRadius: 16, marginVertical: 8, justifyContent: 'center' as const, alignItems: 'center' as const, backgroundColor: t.colors.background.elevated, borderWidth: 2, borderColor: t.colors.accent.primary },
  dieFace: { color: t.colors.text.primary, fontSize: 34, fontWeight: '800' as const },
  dieRolling: { color: t.colors.text.muted },
  rollResult: { color: t.colors.accent.primary, fontSize: 18, fontWeight: '700' as const, textAlign: 'center' as const },
  stepper: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  stepperValue: { color: t.colors.text.primary, fontSize: 28, fontWeight: '800' as const, minWidth: 48, textAlign: 'center' as const },
  barPool: { marginTop: 2, alignSelf: 'flex-start' as const, flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: 6 },
  tied: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, borderWidth: 1, borderColor: t.colors.accent.primary, backgroundColor: t.colors.background.elevated, maxWidth: 260 },
  tiedText: { color: t.colors.text.secondary, fontSize: 11, flexShrink: 1 },
  manaSection: { color: t.colors.text.secondary, fontSize: 12, fontWeight: '700' as const, textTransform: 'uppercase' as const, letterSpacing: 0.6, marginTop: 6, marginBottom: 4 },
  manaLabel: { color: t.colors.text.primary, fontSize: 14, fontWeight: '600' as const },
  footerRow: { flexDirection: 'row' as const, gap: 8 },
  footerStack: { gap: 8 },
  footerWide: { flex: 2 },
  footerNarrow: { flex: 1 },
  payHead: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, flexWrap: 'wrap' as const },
  payLine: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, flexWrap: 'wrap' as const },
  payGroup: { minHeight: 48, flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, alignContent: 'center' as const, gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.subtle },
  payCount: { color: t.colors.text.primary, fontSize: 15, fontWeight: '700' as const },
  tappedNote: { opacity: 0.55 },
  payNames: { color: t.colors.text.secondary, fontSize: 12 },
  payButtons: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8, marginLeft: 'auto' as const },
  payUsed: { minHeight: 36, minWidth: 76, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 8, borderRadius: 12, borderWidth: 1, borderColor: t.colors.accent.primary, backgroundColor: t.colors.background.surface },
  payNamesOn: { color: t.colors.text.primary },
  hintOn: { color: t.colors.text.primary },
  payUsedText: { color: t.colors.text.primary, fontSize: 12, fontWeight: '700' as const },
  payChoose: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingVertical: 6, paddingHorizontal: 12 },
  warn: { color: t.colors.status.warning, fontSize: 14, fontWeight: '700' as const },
  itemHead: { flexDirection: 'row' as const, gap: 10, alignItems: 'center' as const },
  itemTop: { borderLeftWidth: 3, borderLeftColor: t.colors.priority, paddingLeft: 8 },
  peekCard: { alignItems: 'center' as const },
  /** Players, spells: the room between rows that the sheet itself gives, and the strip's own under a heading. */
  choiceRows: { gap: 8, paddingVertical: 6 },
  choiceStrip: { gap: 8, paddingVertical: 6, paddingHorizontal: 2 },
  choice: { width: 104, alignItems: 'center' as const, gap: 3, padding: 4, borderRadius: 10, borderWidth: 2, borderColor: 'transparent' },
  choiceOn: { borderColor: t.colors.accent.primary, backgroundColor: t.colors.background.surface, transform: [{ translateY: -6 }] },
  choiceLook: { borderColor: t.colors.border?.default ?? t.colors.text.muted },
  choiceTapped: { opacity: 0.55 },
  choiceNow: { color: t.colors.accent.primary, fontSize: 12, fontWeight: '600' as const },
  choiceName: { color: t.colors.text.primary, fontSize: 11, textAlign: 'center' as const },
  choiceBig: { alignItems: 'center' as const, gap: 6, paddingVertical: 6 },
  peekAbility: { color: t.colors.text.primary, fontSize: 15, fontWeight: '600' as const },
  // A row with its card's picture beside it.
  pictureRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  pictureRowText: { flex: 1, minWidth: 0 },
  divideRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingVertical: 4 },
  divideLabel: { color: t.colors.text.primary, fontSize: 14, fontWeight: '600' as const },
  divideNum: { color: t.colors.text.primary, fontSize: 18, fontWeight: '800' as const, minWidth: 28, textAlign: 'center' as const },
  spendRow: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  spendPip: { width: 44, height: 44, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.default },
  spendLeft: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: 6, minHeight: 22 },
  stepBtn: { width: 36, height: 36, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.default },
  rowPair: { flexDirection: 'row' as const, gap: 6, flexWrap: 'wrap' as const },
  item: { gap: 4, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.colors.border.subtle },
  section: { color: t.colors.text.secondary, fontSize: 13, fontWeight: '700' as const, marginTop: 8 },
  note: { color: t.colors.text.secondary, fontSize: 13 },
  input: { minHeight: 44, borderRadius: 8, borderWidth: 1, borderColor: t.colors.border.default, color: t.colors.text.primary, paddingHorizontal: 12, fontSize: 16 },
});
