/**
 * The one line above the buttons (Gabo, 2026-12-25, option B): what is happening, who did it and what you can do.
 * A small card, a title, a detail and one button. It took the place of four things that floated over the cards: the
 * violet call bar, the red attack box, the stack card and the "Ana played…" notices. The words are eventWords.ts.
 *
 * It is in flow at the foot of the table, between your hand and the buttons, never over the table: the split
 * table's draggable line can't reach it, and nothing sits on a card. On a phone held upright (and a tablet) it keeps
 * its place all game, so no board moves as things come and go; on a short screen it shows only with something to say.
 *
 * A tap shows the card (the attack, once blocks are known: the combat). The button opens the log, or the whole stack
 * when more than one thing is on it.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, useWindowDimensions, Vibration, View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';

import { BoardCard } from './BoardCard';
import { combatTable } from './combatTable';
import { type Gone, itemName, tableEvent } from './eventWords';
import { ManaText } from './ManaText';
import type { Play } from './PlayFeed';
import { isCalled, stackPeek, targetWords } from './RulesPanel';
import { leftWords } from './stackInfo';
import { tw } from './words';

const SEAT = 0;
/** Another player's play: how long it is the news, and how long when more wait behind it. */
const PLAY_MS = 2500;
const PLAY_SOON_MS = 1400;
const GONE_MS = 1300;
/** Countered, fizzled, removed: long enough to read by whom and why (A-10). */
const STOPPED_MS = 3500;
/** Shorter than this, the line comes and goes: the table needs the room more than it needs to stand still. */
const STEADY_H = 620;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What just left the stack, for a moment. */
export function useGone(state: TableState, rules: RulesControls | undefined): Gone | null {
  const stack = rules?.snap.stack;
  const items = stack?.items;
  const history = stack?.history;
  const top = items?.length ? items[items.length - 1] : undefined;
  const [gone, setGone] = useState<(Gone & { ms: number }) | null>(null);
  const prevTop = useRef<{ id: string; text: string; iid: string | null } | null>(null);
  const seen = useRef(history?.length ?? 0);
  useEffect(() => {
    const prev = prevTop.current;
    prevTop.current = top ? { id: top.id, text: itemName(state, top), iid: top.source.iid } : null;
    if (!prev || !items || !history || prev.id === top?.id || items.some((i) => i.id === prev.id)) return;
    const h = [...history].reverse().find((x) => x.item.id === prev.id);
    const odd = !!h && h.outcome !== 'resolved';
    // What matters is whether something was stopped: a countered spell under the counterspell leaves with it (UX-09).
    const stopped = odd ? h : history.slice(seen.current).find((x) => x.outcome !== 'resolved' && x.item.id !== prev.id);
    if (stopped) setGone({ text: itemName(state, stopped.item), outcome: capital(leftWords(state, stopped, SEAT)), iid: stopped.item.source.iid, stopped: true, ms: STOPPED_MS });
    else setGone({ text: prev.text, outcome: capital(h ? leftWords(state, h, SEAT) : tw('stackInfo.resolved')), iid: prev.iid, stopped: false, ms: GONE_MS });
  }, [top, items, history]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { seen.current = history?.length ?? 0; }, [history]);
  // Its own timer (UX-10): any new state within the second must not keep the message for turns.
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => setGone(null), gone.ms);
    return () => clearTimeout(t);
  }, [gone]);
  return gone;
}

export const EventLine = memo(function EventLine({ state, rules, passing, plays, onPlayDone, onStack, onLog, onCard, onCombat }: {
  state: TableState;
  /** The rules engine's controls; without it the line only tells what the others play. */
  rules?: RulesControls;
  /** "Pass this turn" is on. */
  passing?: boolean;
  plays: Play[];
  onPlayDone: (id: string) => void;
  /** Open the whole stack (its Remove buttons, what the engine left to you, the history). */
  onStack: () => void;
  onLog: () => void;
  /** Read a card large. */
  onCard: (iid: string) => void;
  /** Open the combat's rows (`earlier`: an earlier turn's, which starts closed on every screen). */
  onCombat: (earlier: boolean) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { width, height } = useWindowDimensions();
  const gone = useGone(state, rules);
  // The last play stays the news of that turn once its moment is over.
  const [last, setLast] = useState<{ play: Play; turn: number; seat: number } | null>(null);
  const play = plays[0] ?? (last && last.turn === state.turn && last.seat === state.activeSeat && state.activeSeat !== SEAT ? last.play : null);
  const event = tableEvent(state, rules, { play, gone, steady: height >= STEADY_H, passing });
  // A play waits its turn while something more important is on the line.
  const now = event?.kind === 'play' && plays.length ? plays[0] : null;
  const soon = plays.length > 1;
  useEffect(() => {
    if (!now) return;
    setLast({ play: now, turn: state.turn, seat: state.activeSeat });
    const t = setTimeout(() => onPlayDone(now.id), soon ? PLAY_SOON_MS : PLAY_MS);
    return () => clearTimeout(t);
  }, [now?.id, soon, onPlayDone]); // eslint-disable-line react-hooks/exhaustive-deps

  const called = !!rules && !passing && isCalled(state, rules.snap);
  const callKey = rules ? `${state.turn}|${state.step}|${rules.snap.stack.seq}` : '';
  useEffect(() => {
    if (called && Platform.OS === 'android') Vibration.vibrate(15); // a light tick (iOS needs expo-haptics: a native build)
  }, [called, callKey]);
  if (!event) return null;

  const n = rules?.snap.stack.items.length ?? 0;
  const top = n ? rules!.snap.stack.items[n - 1] : null;
  const rows = (event.kind === 'attack' || event.kind === 'combat') && rules ? combatTable(state, rules.catalog.behaviourOf, SEAT) : null;
  const { iid } = event;
  const tap: (() => void) | undefined = event.kind === 'ask' ? rules!.reopenPrompt
    : event.kind === 'stack' ? () => {
      const who = top!.controller === SEAT ? tw('stackTop.you') : state.players[top!.controller]?.name ?? '';
      const aim = targetWords(state, top!.targets, top!.division);
      rules!.showPeek(stackPeek(state, rules!, top!, `${top!.text} (${who})${aim ? ` ${aim}` : ''}`));
    }
    : rows ? () => onCombat(!!rows.earlier)
    : iid ? () => onCard(iid)
    : undefined;
  const does = event.kind === 'ask' ? '' : rows ? tw('event.showCombat') : tap ? tw('event.showCard') : '';
  const card = iid ? state.cards[iid] : undefined;
  const tone = event.tone === 'act' ? styles.act : event.tone === 'attack' ? styles.attack : null;
  const toneText = event.tone === 'act' ? styles.actText : event.tone === 'attack' ? styles.attackText : null;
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
        disabled={!tap}
        accessibilityRole={tap ? 'button' : 'text'}
        accessibilityLabel={label}
        testID={event.kind === 'ask' ? 'call-answer' : event.kind === 'stack' ? 'event-stack-item' : `event-${event.kind}`}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        {/* A picture of what the words name: hidden from a screen reader, which has the words. */}
        {picture}
        <View style={styles.words}>
          <ManaText style={[styles.title, toneText]} numberOfLines={event.detail ? 1 : 2}>{event.title}</ManaText>
          {event.detail ? <ManaText style={styles.detail} numberOfLines={2}>{event.detail}</ManaText> : null}
        </View>
      </Pressable>}
      {n > 1 ? (
        <Pressable onPress={onStack} accessibilityRole="button" accessibilityLabel={tw('bar.stackOpen', { n })} testID="event-stack" style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.buttonText} maxFontSizeMultiplier={1.3}>{tw('event.stack', { n })}</Text>
        </Pressable>
      ) : width >= 340 || event.kind !== 'ask' ? (
        <Pressable onPress={onLog} accessibilityRole="button" accessibilityLabel={tw('event.logOpen')} testID="event-log" style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Text style={styles.buttonText} maxFontSizeMultiplier={1.3}>{tw('event.log')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const createStyles = (t: AppTheme) => ({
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
