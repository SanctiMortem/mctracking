/**
 * Virtual table — cards another player revealed (701.20: "reveal your hand", "reveal the top three cards").
 * The engine makes them public for one step only (RulesSnapshot `revealed`, game/view.ts); before, the play
 * feed showed them three at a time for 2.5 s and kept six, so a revealed hand of seven lost cards. Now one
 * reveal is one entry by the feed ("Ana revealed 7 cards"), until you dismiss it or its step is over; a tap opens a sheet
 * with every card (tap one to read it). The phone keeps its own copy of what was shown (as a person would
 * remember it); the log line opens the sheet again until the next reveal.
 */
import { Feather } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { CardDef, CardInstance, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { snapshotOf } from '@/rules/engine/live';

import { BoardCard } from './BoardCard';
import { ManaText } from './ManaText';
import { useOutside } from './outside';
import { Sheet, tableStyles, useTableColors } from './Sheet';
import { tw } from './words';

export interface Reveal {
  /** The engine's reveal number (`revealed.n`): the same reveal on every phone. */
  n: number;
  seat: number;
  who: string;
  cards: { iid: string; card: CardInstance; def: CardDef | undefined }[];
  /** The log lines of the step that revealed them: seq in (from, to]. */
  seqFrom: number;
  seqTo: number;
}

/**
 * A new reveal between two states (seat 0 is this phone), or null. The revealer's own phone gets it too (701.20:
 * revealed to all players): "reveal until a creature card" shows its owner the whole run as well.
 */
export function revealBetween(before: TableState, after: TableState): Reveal | null {
  const shown = snapshotOf(after)?.revealed;
  if (!shown || shown.n === snapshotOf(before)?.revealed?.n) return null;
  const cards = shown.iids.flatMap((iid) => {
    const card = after.cards[iid];
    return card && !card.faceDown ? [{ iid, card, def: shownDef(after, card) }] : [];
  });
  if (!cards.length) return null;
  return { n: shown.n, seat: shown.seat, who: after.players[shown.seat]?.name ?? tw('status.aPlayer'), cards, seqFrom: before.seq, seqTo: after.seq };
}

/** A reveal's notice stays at least this long, and longer for many cards. */
export const REVEAL_MIN_MS = 8000;
const REVEAL_CARD_MS = 2000;

/** The latest reveal (by anyone, this phone's own too), kept for the log; its notice until dismissed or its step is over; the sheet's open state. */
export function useReveals(state: TableState, on: boolean) {
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [open, setOpen] = useState(false);
  /** Its notice went by itself (or was dismissed); the cards stay a tap away in the game log. */
  const [gone, setGone] = useState(false);
  const shownAt = useRef({ at: 0, step: '' });
  const step = `${state.turn}|${state.activeSeat}|${state.step ?? ''}`;
  const prev = useRef(state);
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!on || before === state) return;
    const r = revealBetween(before, state);
    if (r) { setReveal(r); setOpen(false); setGone(false); shownAt.current = { at: Date.now(), step }; }
    // Undone: those cards were never shown now, and a later log line may take the same number.
    else if (reveal && state.seq < reveal.seqTo) setReveal(null);
  }, [state, on]); // eslint-disable-line react-hooks/exhaustive-deps
  // Once the step it was made in is over it stops standing over the board, after time enough to read it.
  const over = !!reveal && !gone && !open && shownAt.current.step !== step;
  useEffect(() => {
    if (!over || !reveal) return;
    const read = Math.max(REVEAL_MIN_MS, reveal.cards.length * REVEAL_CARD_MS);
    const t = setTimeout(() => setGone(true), Math.max(0, shownAt.current.at + read - Date.now()));
    return () => clearTimeout(t);
  }, [over, reveal]);
  const dismiss = useCallback(() => { setGone(true); setOpen(false); }, []);
  return { reveal, /** The notice by the feed: null once it went. */ notice: gone ? null : reveal, open, setOpen, dismiss };
}

function title(r: Reveal): string {
  const mine = r.seat === 0;
  return r.cards.length === 1 ? tw(mine ? 'reveal.oneMine' : 'reveal.one', { who: r.who, name: r.cards[0].def?.name ?? tw('status.aCard') }) : tw(mine ? 'reveal.manyMine' : 'reveal.many', { who: r.who, n: r.cards.length });
}

/** The entry by the play feed: stays until dismissed; a tap opens the sheet. */
export const RevealEntry = memo(function RevealEntry({ reveal, onOpen, onDismiss }: { reveal: Reveal; onOpen: () => void; onDismiss: () => void }) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const t = title(reveal);
  // A tap elsewhere folds it to an eye and a number: the cards stay a tap away until dismissed.
  const [folded, setFolded] = useState(false);
  useEffect(() => setFolded(false), [reveal.n]);
  const outside = useOutside('reveal', !folded, () => setFolded(true));
  if (folded) {
    return (
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${t}. ${tw('reveal.open')}`} style={[styles.entry, styles.entryMain]} testID="reveal-folded">
        <Feather name="eye" size={16} color={T.accent} />
        <Text style={styles.entryText}>{reveal.cards.length}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.entry} testID="reveal-entry" {...outside}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${t}. ${tw('reveal.open')}`} style={styles.entryMain}>
        <Feather name="eye" size={16} color={T.accent} />
        <Text style={styles.entryText} numberOfLines={3}>{t}</Text>
      </Pressable>
      <Pressable onPress={onDismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel={tw('reveal.dismiss')} style={styles.entryClose} testID="reveal-dismiss">
        <Feather name="x" size={14} color={T.muted} />
      </Pressable>
    </View>
  );
});

/** Every card of the reveal; a tap on one shows it large with its words. */
export function RevealSheet({ reveal, visible, onClose, onDismiss }: { reveal: Reveal | null; visible: boolean; onClose: () => void; onDismiss: () => void }) {
  const styles = useThemedStyles(createStyles);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [reveal?.n]);
  if (!reveal) return null;
  const picked = reveal.cards.find((c) => c.iid === pick);
  return (
    <Sheet visible={visible} title={title(reveal)} subtitle={tw('reveal.sub')} onClose={onClose}>
      {picked ? (
        <View style={styles.big}>
          <BoardCard def={picked.def} card={picked.card} width={220} large />
          {picked.def?.oracleText ? <ManaText style={styles.oracle}>{picked.def.oracleText}</ManaText> : null}
        </View>
      ) : null}
      <View style={styles.grid}>
        {reveal.cards.map((c) => (
          <Pressable key={c.iid} onPress={() => setPick(pick === c.iid ? null : c.iid)} accessibilityRole="button" accessibilityLabel={c.def?.name ?? tw('status.aCard')} testID={`revealed-${c.iid}`} style={styles.cell}>
            <BoardCard def={c.def} card={c.card} width={72} selected={pick === c.iid} />
            <Text style={styles.name} numberOfLines={2}>{c.def?.name ?? ''}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={onDismiss} accessibilityRole="button" style={styles.done} testID="reveal-done">
        <Text style={styles.doneText}>{tw('reveal.done')}</Text>
      </Pressable>
    </Sheet>
  );
}

const createStyles = tableStyles((T) => ({
  entry: { flexDirection: 'row' as const, alignItems: 'center' as const, borderRadius: 10, backgroundColor: T.panel, borderWidth: 1, borderColor: T.accent, maxWidth: 220, minHeight: 44 },
  entryMain: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 8, paddingVertical: 6, flexShrink: 1 },
  entryText: { fontFamily: T.fontMedium, color: T.text, fontSize: 12, flexShrink: 1 },
  entryClose: { width: 32, minHeight: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  big: { alignItems: 'center' as const, gap: 6, marginBottom: 8 },
  oracle: { fontFamily: T.font, color: T.text, fontSize: 14, lineHeight: 20 },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8, justifyContent: 'center' as const },
  cell: { width: 80, alignItems: 'center' as const, gap: 2 },
  name: { fontFamily: T.fontMedium, color: T.text, fontSize: 10, textAlign: 'center' as const },
  done: { marginTop: 10, minHeight: 44, borderRadius: 10, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  doneText: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
}));
