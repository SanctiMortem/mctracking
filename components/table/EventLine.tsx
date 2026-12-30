/**
 * The one line above the buttons (Gabo, 2026-12-25, option B): what is happening, who did it and what you can do.
 * A small card, a title, a detail and one button. It took the place of four things that floated over the cards: the
 * violet call bar, the red attack box, the stack card and the "Ana played…" notices. The words are eventWords.ts.
 *
 * It takes no room of its own (Gabo, 2026-12-25: "it shouldn't stay there forever, you just lose space"): it slides up over
 * the foot of the table when there is something to say and goes when there isn't. The table keeps its size, so no board
 * moves; the hand and the round buttons ride up with it (`onHeight`), so it never covers your hand (while it is up, the hand can stand over your bottom row).
 * What waits for you, or is going on, stays; news (a play, a result, what the others did since your last turn) goes by itself.
 *
 * A tap shows the card (the attack, once blocks are known: the combat). The button opens the log, or the whole stack
 * when more than one thing is on it.
 */
import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, Pressable, Text, useWindowDimensions, Vibration, View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';

import { BoardCard } from './BoardCard';
import { combatTable } from './combatTable';
import { drawnSoFar, drewUnseen, type Gone, itemName, tableEvent, type TableEvent } from './eventWords';
import { Foot, LINE_MOVE_MS, useSlide } from './foot';
import { isTelling, onTelling } from './laneHold';
import { fitsLines } from './lineFit';
import { ManaText } from './ManaText';
import { Z } from './layers';
import type { Play } from './PlayFeed';
import { isCalled, stackPeek, targetWords } from './RulesPanel';
import { leftWords } from './stackInfo';
import type { Recap } from './turnRecap';
import { tw } from './words';

const SEAT = 0;
/** Another player's play: how long it is the news, and how long when more wait behind it. */
/** The title's line and two under it (styles.title, styles.detail). */
const TWO_LINES = 18 + 2 * 15;
/** What the words don't have of the line's width: its edges, the picture, the button and the gaps (styles.line, main, button). */
const BESIDE_WORDS = 20 + 40 + 8 + 80;
const PLAY_MS = 3500;
const PLAY_SOON_MS = 1400;
const GONE_MS = 1300;
/** Countered, fizzled, removed: long enough to read by whom and why (A-10). */
const STOPPED_MS = 3500;
/** A trigger of yours drew you a card in the same tap that set it off. */
const DREW_MS = 3000;
/** A combat's result, and what the others did since your last turn (two lines to read, or three). */
const RESULT_MS = 5000;
const RECAP_MS = 9000;
const RECAP_MORE_MS = 2000;
/** Between one thing and the next (a pass, a step) it waits this long before going, so it doesn't blink. */
const LINGER_MS = 700;
/** Your own spell with nobody to answer it is usually gone by now: no line for that. */
const SOON_MS = 500;
const BEFORE = new Set(['untap', 'upkeep', 'draw', 'main1']);

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What just left the stack, for a moment. */
export function useGone(state: TableState, rules: RulesControls | undefined): Gone | null {
  const stack = rules?.snap.stack;
  const items = stack?.items;
  const history = stack?.history;
  const top = items?.length ? items[items.length - 1] : undefined;
  const [gone, setGone] = useState<(Gone & { ms: number }) | null>(null);
  const prevTop = useRef<{ id: string; text: string; iid: string | null; mine: boolean } | null>(null);
  const seen = useRef(history?.length ?? 0);
  const drawn = useRef(drawnSoFar(rules));
  useEffect(() => {
    const prev = prevTop.current;
    const now = drawnSoFar(rules), n = now.n - (drawn.current.turn === now.turn ? drawn.current.n : 0);
    const drew = drewUnseen(state, (history ?? []).slice(seen.current).filter((h) => h.item.id !== prev?.id), n);
    prevTop.current = top ? { id: top.id, text: itemName(state, top), iid: top.source.iid, mine: top.controller === SEAT } : null;
    if (!prev || !items || !history || prev.id === top?.id || items.some((i) => i.id === prev.id)) { if (drew) setGone({ ...drew, ms: DREW_MS }); return; }
    const h = [...history].reverse().find((x) => x.item.id === prev.id);
    const odd = !!h && h.outcome !== 'resolved';
    // What matters is whether something was stopped: a countered spell under the counterspell leaves with it (UX-09).
    const stopped = odd ? h : history.slice(seen.current).find((x) => x.outcome !== 'resolved' && x.item.id !== prev.id);
    if (stopped) setGone({ text: itemName(state, stopped.item), outcome: capital(leftWords(state, stopped, SEAT)), iid: stopped.item.source.iid, stopped: true, ms: STOPPED_MS });
    else if (drew) setGone({ ...drew, ms: DREW_MS });
    else setGone({ text: prev.text, outcome: capital(h ? leftWords(state, h, SEAT) : tw('stackInfo.resolved')), iid: prev.iid, stopped: false, mine: prev.mine, ms: GONE_MS });
  }, [top, items, history]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { seen.current = history?.length ?? 0; }, [history]);
  useEffect(() => { drawn.current = drawnSoFar(rules); }, [rules?.snap.overlay.memory]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its own timer (UX-10): any new state within the second must not keep the message for turns.
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => setGone(null), gone.ms);
    return () => clearTimeout(t);
  }, [gone]);
  return gone;
}

/**
 * What the line shows now: what holds, as long as it does; news once, for its time (the clock runs only while it is the one
 * on show, so an upkeep trigger over it costs it nothing); then a breath, and nothing.
 */
export function useLine(event: TableEvent | null): { event: TableEvent | null; /** On its way out: what it said no longer holds. */ going: boolean } {
  const [read, setRead] = useState<ReadonlySet<string>>(() => new Set());
  const key = event && !event.hold ? event.key ?? event.title : null;
  const news = key !== null && !read.has(key);
  const ms = event?.kind === 'recap' ? RECAP_MS + (event.detail.length > 90 ? RECAP_MORE_MS : 0) : RESULT_MS;
  const spent = useRef<{ key: string; ms: number } | null>(null);
  useEffect(() => {
    if (!news || key === null) return;
    const had = spent.current?.key === key ? spent.current.ms : 0;
    const from = Date.now();
    const t = setTimeout(() => setRead((r) => new Set([...[...r].slice(-8), key])), Math.max(0, ms - had));
    return () => { clearTimeout(t); spent.current = { key, ms: had + Date.now() - from }; };
  }, [news, key, ms]);

  const live = event && (event.hold || news) ? event : null;
  // Your own spell on its way: only if it is still there in a moment (or the line is up already).
  const [waited, setWaited] = useState(false);
  const soon = !!live?.soon;
  useEffect(() => {
    if (!soon) { setWaited(false); return; }
    const t = setTimeout(() => setWaited(true), SOON_MS);
    return () => clearTimeout(t);
  }, [soon]);

  const last = useRef<TableEvent | null>(null);
  const [, drawAgain] = useState(0);
  const now = live && (!soon || waited || last.current) ? live : null;
  if (now) last.current = now;
  const over = !now && !!last.current;
  useEffect(() => {
    if (!over) return;
    const t = setTimeout(() => { last.current = null; drawAgain((n) => n + 1); }, LINGER_MS);
    return () => clearTimeout(t);
  }, [over]);
  return now ? { event: now, going: false } : { event: last.current, going: true };
}

export const EventLine = memo(function EventLine({ state, rules, why, passing, plays, recap, after, onHeight, onPlayDone, onStack, onLog, onCard, onCombat, onFlag }: {
  state: TableState;
  /** The combat lane's words stood here until this very drawing: the line takes their place, with no empty strip between. */
  after?: boolean;
  /** The rules engine's controls; without it the line only tells what the others play. */
  rules?: RulesControls;
  /** Why the game stopped for you, while the live show tells what for. */
  why?: string;
  /** "Pass this turn" is on. */
  passing?: boolean;
  plays: Play[];
  /** What the others did since your last turn (turnRecap.ts). */
  recap?: Recap | null;
  /** How much of the table's foot it covers now (0: nothing): the hand goes up by this much. */
  onHeight?: (height: number) => void;
  onPlayDone: (id: string) => void;
  /** Open the whole stack (its Remove buttons, what the engine left to you, the history). */
  onStack: () => void;
  /** The log; `from`: only from that turn on. */
  onLog: (from?: number) => void;
  /** Read a card large. */
  onCard: (iid: string) => void;
  /** A long press on the line: "this was wrong" (ReportSheet.tsx). */
  onFlag?: () => void;
  /** Open the combat's rows (`earlier`: an earlier turn's, which starts closed on every screen). */
  onCombat: (earlier: boolean) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const { fontScale } = useWindowDimensions();
  /** The line's own width (sideways it is not the screen's). */
  const [lineW, setLineW] = useState(width);
  const fits = (s: string) => fitsLines(s, lineW - BESIDE_WORDS, 12 * (fontScale || 1));
  const gone = useGone(state, rules);
  // You have begun: what came before your turn is old.
  const [begunIn, setBegunIn] = useState('');
  const turnKey = `${state.turn}|${state.activeSeat}`;
  const hand = state.players[SEAT]?.zones.hand.length ?? 0;
  const handWas = useRef({ turnKey, hand });
  useEffect(() => {
    const was = handWas.current;
    handWas.current = { turnKey, hand };
    // A card left your hand, or your turn is past its first main phase.
    if (state.activeSeat === SEAT && ((was.turnKey === turnKey && hand < was.hand) || (state.step && !BEFORE.has(state.step)))) setBegunIn(turnKey);
  }, [turnKey, hand, state.activeSeat, state.step]);
  const said = tableEvent(state, rules, { play: plays[0] ?? null, gone, recap: begunIn === turnKey ? null : recap, passing, why, fits });
  const { event, going } = useLine(said);
  // A play waits its turn while something more important is on the line.
  const now = said?.kind === 'play' && plays.length ? plays[0] : null;
  const soon = plays.length > 1;
  useEffect(() => {
    if (!now) return;
    const t = setTimeout(() => onPlayDone(now.id), soon ? PLAY_SOON_MS : PLAY_MS);
    return () => clearTimeout(t);
  }, [now?.id, soon, onPlayDone]); // eslint-disable-line react-hooks/exhaustive-deps

  const called = !!rules && !passing && isCalled(state, rules.snap);
  const callKey = rules ? `${state.turn}|${state.step}|${rules.snap.stack.seq}` : '';
  useEffect(() => {
    if (called && Platform.OS === 'android') Vibration.vibrate(15); // a light tick (iOS needs expo-haptics: a native build)
  }, [called, callKey]);
  // Down it goes, then off the screen: nothing unseen stays over the table.
  const [box, setBox] = useState(0);
  const drawn = useRef<TableEvent | null>(null);
  if (event) drawn.current = event;
  // While the live show tells a result the line stays where it is, and goes down after it (heard only when that is what keeps it).
  const sayingNow = useRef(event);
  sayingNow.current = event;
  const kept = useSyncExternalStore(onTelling, () => !sayingNow.current && !!drawn.current && isTelling());
  const up = !!event || kept;
  const [, drawAgain] = useState(0);
  useEffect(() => {
    if (up || !drawn.current) return;
    const t = setTimeout(() => { drawn.current = null; setBox(0); drawAgain((n) => n + 1); }, LINE_MOVE_MS);
    return () => clearTimeout(t);
  }, [up]);
  const height = up ? box : 0;
  useEffect(() => { onHeight?.(height); }, [height, onHeight]);
  useEffect(() => () => onHeight?.(0), [onHeight]);
  const move = useSlide(up, box || 80, after);
  const shown = event ?? drawn.current;
  if (!shown) return null;
  return (
    <Foot style={[styles.over, move]} pointerEvents={up ? 'box-none' : 'none'} onLayout={(e) => { setBox(Math.round(e.nativeEvent.layout.height)); if (e.nativeEvent.layout.width) setLineW(Math.round(e.nativeEvent.layout.width)); }}>
      <Line event={shown} going={going || !up} state={state} rules={rules} width={width} recap={recap} onStack={onStack} onLog={onLog} onCard={onCard} onCombat={onCombat} onFlag={onFlag} />
    </Foot>
  );
});

/** The line itself: a card, a title, a detail and one button. */
function Line({ event, going, state, rules, width, recap, onStack, onLog, onCard, onCombat, onFlag }: {
  event: TableEvent; going: boolean; state: TableState; rules?: RulesControls; width: number; recap?: Recap | null;
  onStack: () => void; onLog: (from?: number) => void; onCard: (iid: string) => void; onCombat: (earlier: boolean) => void; onFlag?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  // What is on the stack, and what left it: as high with one line under the title as with two, so nothing over it moves meanwhile.
  const { fontScale } = useWindowDimensions(), high = event.kind === 'stack' || event.kind === 'gone' ? { minHeight: TWO_LINES * (fontScale || 1) } : undefined;
  const n = rules?.snap.stack.items.length ?? 0;
  const top = n ? rules!.snap.stack.items[n - 1] : null;
  const rows = (event.kind === 'attack' || event.kind === 'combat') && rules ? combatTable(state, rules.catalog.behaviourOf, SEAT) : null;
  const { iid } = event;
  // You were attacked in it: its rows are one tap away, for as long as the recap is up (and then from the log).
  const fought = event.kind === 'recap' && rules ? combatTable(state, rules.catalog.behaviourOf, SEAT)?.earlier : false;
  const tap: (() => void) | undefined = event.kind === 'ask' ? rules!.reopenPrompt
    : event.kind === 'recap' ? () => onLog(recap?.from)
    : event.kind === 'stack' ? !top || going ? undefined : () => {
      const who = top!.controller === SEAT ? tw('stackTop.you') : state.players[top!.controller]?.name ?? '';
      const aim = targetWords(state, top!.targets, top!.division);
      rules!.showPeek(stackPeek(state, rules!, top!, `${top!.text} (${who})${aim ? ` ${aim}` : ''}`));
    }
    : rows ? () => onCombat(!!rows.earlier)
    : iid ? () => onCard(iid)
    : undefined;
  const does = event.kind === 'ask' ? '' : event.kind === 'recap' ? tw('recap.open') : rows ? tw('event.showCombat') : tap ? tw('event.showCard') : '';
  const card = iid ? state.cards[iid] : undefined;
  // (Going: it no longer waits for you.)
  const tone = going ? null : event.tone === 'act' ? styles.act : event.tone === 'attack' ? styles.attack : null;
  const toneText = going ? null : event.tone === 'act' ? styles.actText : event.tone === 'attack' ? styles.attackText : null;
  // Several attackers: each name opens its own card, so the line isn't one big button.
  const names = !rows && event.names ? event.names : null;
  const label = [event.title, event.detail, does].filter(Boolean).map((s) => (/[.?!]$/.test(s) ? s : `${s}.`)).join(' ');
  const picture = card ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><BoardCard def={shownDef(state, card)} card={card} width={30} /></View> : null;
  return (
    <View style={[styles.line, tone]} testID="event-line" accessibilityLiveRegion="polite">
      {names ? (
        <View style={styles.main} testID={`event-${event.kind}`}>
          {picture}
          <View style={styles.words}>
            <ManaText style={[styles.title, toneText]} numberOfLines={1}>{event.title}</ManaText>
            <View style={styles.names}>
              <Text style={styles.detail}>{names.before}</Text>
              {names.cards.map((a, i) => (
                <Pressable key={a.iid} onPress={() => onCard(a.iid)} hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }} accessibilityRole="button" accessibilityLabel={tw('ask.see', { name: a.name })} testID={`event-attacker-${a.iid}`} style={styles.name}>
                  <Text style={styles.detail} numberOfLines={1}><Text style={styles.nameText}>{a.name}</Text>{i < names.cards.length - 1 ? ',\u00a0' : ''}</Text>
                </Pressable>
              ))}
              {names.after ? <Text style={styles.detail}>{names.after}</Text> : null}
            </View>
          </View>
        </View>
      ) : <Pressable
        onPress={tap}
        onLongPress={onFlag}
        delayLongPress={450}
        disabled={!tap && !onFlag}
        accessibilityRole={tap ? 'button' : 'text'}
        accessibilityLabel={label}
        accessibilityHint={onFlag ? tw('report.flagLine') : undefined}
        testID={event.kind === 'ask' ? 'call-answer' : event.kind === 'stack' ? 'event-stack-item' : `event-${event.kind}`}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        {/* A picture of what the words name: hidden from a screen reader, which has the words. */}
        {picture}
        <View style={[styles.words, high]}>
          <ManaText style={[styles.title, toneText]} numberOfLines={event.detail ? 1 : 2}>{event.title}</ManaText>
          {event.detail ? <ManaText style={styles.detail} numberOfLines={event.kind === 'recap' ? 3 : 2}>{event.detail}</ManaText> : null}
        </View>
      </Pressable>}
      {/* From the first item on: a lone wrong one is taken off, or aimed elsewhere, from there. */}
      {n > 0 ? (
        <Pressable onPress={onStack} accessibilityRole="button" accessibilityLabel={tw('bar.stackOpen', { n })} testID="event-stack" style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.buttonText} maxFontSizeMultiplier={1.3}>{tw('event.stack', { n })}</Text>
        </Pressable>
      ) : fought ? (
        <Pressable onPress={() => onCombat(true)} accessibilityRole="button" accessibilityLabel={tw('event.showCombat')} testID="event-fight" style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.buttonText} maxFontSizeMultiplier={1.3}>{tw('recap.combatOpen')}</Text>
        </Pressable>
      ) : width >= 340 || event.kind !== 'ask' ? (
        <Pressable onPress={() => onLog(event.kind === 'recap' ? recap?.from : undefined)} accessibilityRole="button" accessibilityLabel={tw('event.logOpen')} testID="event-log" style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.buttonText} maxFontSizeMultiplier={1.3}>{tw('event.log')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  over: { position: 'absolute' as const, left: 0, right: 0, bottom: 0, zIndex: Z.eventLine },
  line: { minHeight: 58, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: t.colors.background.surface, borderTopWidth: 2, borderTopColor: t.colors.border.subtle },
  act: { borderTopColor: t.colors.priority },
  attack: { borderTopColor: t.colors.status.error },
  main: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10 },
  words: { flex: 1, minWidth: 0 },
  title: { color: t.colors.text.primary, fontSize: 14, lineHeight: 18, fontWeight: '700' as const },
  actText: { color: t.colors.priority },
  attackText: { color: t.colors.status.error },
  detail: { color: t.colors.text.secondary, fontSize: 12, lineHeight: 15 },
  names: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, maxHeight: 30, overflow: 'hidden' as const },
  name: { maxWidth: '100%' as const },
  nameText: { color: t.colors.text.primary, textDecorationLine: 'underline' as const },
  button: { minHeight: 44, minWidth: 44, justifyContent: 'center' as const, paddingHorizontal: 10, borderRadius: 8, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.subtle },
  buttonText: { color: t.colors.text.primary, fontSize: 13, fontWeight: '600' as const },
  pressed: { opacity: 0.7 },
});
