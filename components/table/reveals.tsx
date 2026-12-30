/**
 * Virtual table — cards another player revealed (701.20: "reveal your hand", "reveal the top three cards").
 * The engine makes them public for one step only (RulesSnapshot `revealed`, game/view.ts); before, the play
 * feed showed them three at a time for 2.5 s and kept six, so a revealed hand of seven lost cards. Now one
 * reveal is one entry by the feed ("Ana revealed 7 cards"), until you dismiss it or its step is over; a tap opens a sheet
 * with every card (tap one to read it). The phone keeps its own copy of what was shown (as a person would
 * remember it); the log line opens the sheet again until the next reveal. Cards of more than one player ("exile the top
 * card of each player's library") are one entry too, grouped in the sheet by whose they are (`shownBy`).
 * Under each card, where it went (onto the battlefield, back into the library …), the ones that went somewhere you use them
 * first. A question that holds the step back (the order of what entered triggered) carries the same cards above it
 * (`ShownInQuestion`); with no question, the sheet opens by itself on the phone of whoever's spell or ability moved them.
 */
import { Feather } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import type { ShownHow } from '@/rules/stack/ask';
import type { CardDef, CardInstance, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { snapshotOf } from '@/rules/engine/live';
import type { ShownTo } from '@/rules/engine/shown';

import { BoardCard } from './BoardCard';
import { ManaText } from './ManaText';
import { useOutside } from './outside';
import { Sheet, tableStyles, useTableColors } from './Sheet';
import { tw } from './words';

export interface Shown { iid: string; card: CardInstance; def: CardDef | undefined; /** Where it went, when it went anywhere. */ to?: ShownTo }
export interface RevealGroup { seat: number; who: string; how: ShownHow; cards: Shown[] }

export interface Reveal {
  /** The engine's reveal number (`revealed.n`): the same reveal on every phone. */
  n: number;
  seat: number;
  who: string;
  cards: Shown[];
  /** The same cards by whose they are: this phone's own first, then the others in turn order. */
  groups: RevealGroup[];
  /** This phone's player did it, and cards went somewhere: worth opening by itself. */
  mine?: boolean;
  /** The log lines of the step that revealed them: seq in (from, to]. */
  seqFrom: number;
  seqTo: number;
}

/** This phone's seat (0) first, then the others in turn order; players out of the game last. (The board swaps seat 0 and its own, so seat numbers aren't the order.) */
export function inTurnOrder<T extends { seat: number }>(state: TableState, groups: T[]): T[] {
  const seats = snapshotOf(state)?.stack.seats ?? [], me = seats.indexOf(0);
  const at = (seat: number) => { const i = seats.indexOf(seat); return seat === 0 ? -1 : i < 0 ? seats.length + seat : me < 0 ? i : (i - me + seats.length) % seats.length; };
  return [...groups].sort((a, b) => at(a.seat) - at(b.seat));
}

/** "You revealed", "Ana: exiled from their library": the heading of one player's cards. */
export const groupWords = (how: ShownHow, seat: number, who: string): string => tw(`reveal.group.${how}${seat === 0 ? 'Mine' : ''}`, { who });

const byOwner = (cards: Shown[]) => [...new Set(cards.map((c) => c.card.owner))].map((seat) => ({ seat, how: 'revealed' as const, cards: cards.filter((c) => c.card.owner === seat) }));

/**
 * A new reveal between two states (seat 0 is this phone), or null. The revealer's own phone gets it too (701.20:
 * revealed to all players): "reveal until a creature card" shows its owner the whole run as well.
 */
export function revealBetween(before: TableState, after: TableState): Reveal | null {
  const was = snapshotOf(before), now = snapshotOf(after);
  const n = (now?.shownBy ?? now?.revealed)?.n;
  if (n === undefined || n === (now?.shownBy ? was?.shownBy : was?.revealed)?.n) return null;
  const r = shownNow(after);
  return r && { ...r, seqFrom: before.seq };
}

/** Where cards go, the ones you'll look for first. */
const ORDER: (ShownTo | undefined)[] = ['battlefield', 'stack', 'hand', 'command', undefined, 'exile', 'graveyard', 'top', 'bottom', 'shuffled'];

/** What the table says everyone is being shown at this moment, or null. */
export function shownNow(after: TableState): Reveal | null {
  const now = snapshotOf(after);
  // An older table server sends one flat list (`revealed`): each card still says whose it is.
  const by = now?.shownBy, flat = by ? undefined : now?.revealed;
  const n = by?.n ?? flat?.n;
  if (n === undefined) return null;
  const read = (iids: string[], to: Record<string, ShownTo> = {}): Shown[] => iids.flatMap((iid) => {
    const card = after.cards[iid];
    return card && !card.faceDown ? [{ iid, card, def: shownDef(after, card), ...(to[iid] ? { to: to[iid] } : {}) }] : [];
  }).sort((a, b) => ORDER.indexOf(a.to) - ORDER.indexOf(b.to));
  const name = (seat: number) => after.players[seat]?.name ?? tw('status.aPlayer');
  const parts = by?.groups.map((g) => ({ seat: g.seat, how: g.how, cards: read(g.iids, g.to) }))
    ?? byOwner(read(flat!.iids));
  const groups = inTurnOrder(after, parts.filter((g) => g.cards.length)).map((g) => ({ ...g, who: name(g.seat) }));
  if (!groups.length) return null;
  const mine = by?.doer === 0 && groups.some((g) => g.cards.some((c) => c.to));
  return { n, seat: groups[0].seat, who: groups[0].who, cards: groups.flatMap((g) => g.cards), groups, ...(mine ? { mine } : {}), seqFrom: after.seq, seqTo: after.seq };
}

/** A reveal's notice stays at least this long, and longer for many cards. */
export const REVEAL_MIN_MS = 8000;
const REVEAL_CARD_MS = 2000;

/** Is this log line one that showed those cards? */
export const showsReveal = (r: Reveal | null, l: { seq: number; text: string }): boolean =>
  !!r && l.seq > r.seqFrom && l.seq <= r.seqTo && (/\breveal/i.test(l.text) || r.groups.some((g) => (g.how === 'exiled' && /→ exile\b/i.test(l.text)) || (g.how === 'milled' && /\bmilled\b/i.test(l.text))));

/**
 * The latest reveal (by anyone, this phone's own too), kept for the log; its notice until dismissed or its step is over; the sheet's open state.
 * `asking`: this phone is being asked something (its question shows the cards, so no sheet opens over it).
 */
export function useReveals(state: TableState, on: boolean, asking = false) {
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [open, setOpenNow] = useState(false);
  /** Its notice went by itself (or was dismissed); the cards stay a tap away in the game log. */
  const [gone, setGone] = useState(false);
  /** Its cards were looked at: in the sheet, or above a question. */
  const [seen, setSeen] = useState(false);
  /** Reveals that came while the sheet was open on another: each has its turn. */
  const next = useRef<Reveal[]>([]);
  const shownAt = useRef({ at: 0, step: '' });
  const step = `${state.turn}|${state.activeSeat}|${state.step ?? ''}`;
  const prev = useRef(state);
  const start = (r: Reveal, byItself: boolean) => {
    setReveal(r); setGone(false); setOpenNow(byItself); setSeen(byItself || asking);
    shownAt.current = { at: Date.now(), step };
  };
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!on || before === state) return;
    const r = revealBetween(before, state);
    const same = r ? null : shownNow(state);
    if (r) {
      if (open) next.current.push(r);
      else start(r, !!r.mine && !asking);
    }
    // The question that came with it is answered and the step is done: the same cards, now with where each of them went.
    else if (same && reveal && same.n === reveal.n) setReveal({ ...same, seqFrom: reveal.seqFrom });
    // Undone: those cards were never shown now, and a later log line may take the same number.
    else if (reveal && state.seq < reveal.seqTo) { setReveal(null); setOpenNow(false); next.current = []; }
  }, [state, on]); // eslint-disable-line react-hooks/exhaustive-deps
  // Once the step it was made in is over it stops standing over the board, after time enough to read it. (One that put
  // cards somewhere waits until somebody has looked: what happened to them is not on the table to be read later.)
  const over = !!reveal && !gone && !open && shownAt.current.step !== step && (seen || !reveal.cards.some((c) => c.to));
  useEffect(() => {
    if (!over || !reveal) return;
    const read = Math.max(REVEAL_MIN_MS, reveal.cards.length * REVEAL_CARD_MS);
    const t = setTimeout(() => setGone(true), Math.max(0, shownAt.current.at + read - Date.now()));
    return () => clearTimeout(t);
  }, [over, reveal]);
  const setOpen = useCallback((to: boolean) => {
    const after = to ? undefined : next.current.shift();
    if (after) { setReveal(after); setGone(false); setSeen(true); return; } // (the sheet stays, with the next one)
    setOpenNow(to);
    if (to) setSeen(true);
  }, []);
  const dismiss = useCallback(() => { if (!next.current.length) setGone(true); setOpen(false); }, [setOpen]);
  return { reveal, /** The notice by the feed: null once it went. */ notice: gone ? null : reveal, open, setOpen, dismiss };
}

function title(r: Reveal): string {
  const mine = r.seat === 0;
  const players = new Set(r.groups.map((g) => g.seat)).size, hows = new Set(r.groups.map((g) => g.how)), how = r.groups[0].how;
  if (players > 1) return tw(hows.size > 1 ? 'reveal.severalShown' : how === 'revealed' ? 'reveal.severalRevealed' : how === 'exiled' ? 'reveal.severalExiled' : 'reveal.severalMilled', { n: r.cards.length, p: players });
  if (hows.size > 1) return tw(mine ? 'reveal.manyMine' : 'reveal.many', { who: r.who, n: r.cards.length });
  if (how !== 'revealed') return `${groupWords(how, r.seat, r.who)} · ${r.cards.length === 1 ? r.cards[0].def?.name ?? tw('status.aCard') : r.cards.length}`;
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

/** Where a shown card went, in words; nothing for one that is where it was, or whose heading says it already. */
const toWords = (c: Shown, how: ShownHow) => (!c.to || (how === 'exiled' && c.to === 'exile') || (how === 'milled' && c.to === 'graveyard') ? '' : tw(`reveal.to.${c.to}`));

/** The heading of one player's cards, or of one place's, in anything that divides cards so ("Ana's battlefield · 3"). */
export function GroupTitle({ title, n }: { title: string; n: number }) {
  const styles = useThemedStyles(createStyles);
  return <Text style={styles.groupTitle} accessibilityRole="header">{`${title} · ${n}`}</Text>;
}

/** One shown card: its picture, name and where it went. */
function ShownCard({ c, how, on, onPress }: { c: Shown; how: ShownHow; on: boolean; onPress: () => void }) {
  const styles = useThemedStyles(createStyles);
  const to = toWords(c, how);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={[c.def?.name ?? tw('status.aCard'), to].filter(Boolean).join(', ')} testID={`revealed-${c.iid}`} style={styles.cell}>
      <BoardCard def={c.def} card={c.card} width={72} selected={on} />
      <Text style={styles.name} numberOfLines={3}>{c.def?.name ?? ''}</Text>
      {to ? <Text style={[styles.name, styles.to]} numberOfLines={3} testID={`revealed-to-${c.iid}`}>{to}</Text> : null}
    </Pressable>
  );
}

/**
 * The same cards above the question that holds the step back: one row to swipe for each player, so the answers stay on the screen
 * under it. `not`: the cards the question itself offers. A tap shows one large.
 */
export function ShownInQuestion({ reveal, not, width }: { reveal: Reveal; not: Set<string>; /** Of the large picture. */ width: number }) {
  const styles = useThemedStyles(createStyles);
  const [pick, setPick] = useState<string | null>(null);
  return (
    <>
      {reveal.groups.map((g) => {
        const cards = g.cards.filter((c) => !not.has(c.iid)), picked = cards.find((c) => c.iid === pick);
        return cards.length ? (
          <View key={`${g.seat}${g.how}`} testID={`question-shown-${g.how}-${g.seat}`}>
            <GroupTitle title={groupWords(g.how, g.seat, g.who)} n={cards.length} />
            {picked ? (
              <View style={styles.big}>
                <BoardCard def={picked.def} card={picked.card} width={width} large />
                {!picked.def?.imageNormal && picked.def?.oracleText ? <ManaText style={styles.oracle}>{picked.def.oracleText}</ManaText> : null}
              </View>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
              {cards.map((c) => <ShownCard key={c.iid} c={c} how={g.how} on={pick === c.iid} onPress={() => setPick(pick === c.iid ? null : c.iid)} />)}
            </ScrollView>
          </View>
        ) : null;
      })}
    </>
  );
}

/** Every card of the reveal; a tap on one shows it large with its words. */
export function RevealSheet({ reveal, visible, onClose, onDismiss }: { reveal: Reveal | null; visible: boolean; onClose: () => void; onDismiss: () => void }) {
  const styles = useThemedStyles(createStyles);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [reveal?.n]);
  if (!reveal) return null;
  return (
    <Sheet visible={visible} title={title(reveal)} subtitle={tw('reveal.sub')} onClose={onClose}>
      {reveal.groups.map((g) => {
        // Read large inside its own player's group: with four players the top of the sheet may be off the screen.
        const picked = g.cards.find((c) => c.iid === pick);
        return (
          <View key={`${g.seat}${g.how}`} style={styles.group} testID={`reveal-group-${g.how}-${g.seat}`}>
            {reveal.groups.length > 1 ? <GroupTitle title={groupWords(g.how, g.seat, g.who)} n={g.cards.length} /> : null}
            {picked ? (
              <View style={styles.big}>
                <BoardCard def={picked.def} card={picked.card} width={220} large />
                {picked.def?.oracleText ? <ManaText style={styles.oracle}>{picked.def.oracleText}</ManaText> : null}
              </View>
            ) : null}
            <View style={[styles.grid, reveal.groups.length > 1 && styles.gridLeft]}>
              {g.cards.map((c) => <ShownCard key={c.iid} c={c} how={g.how} on={pick === c.iid} onPress={() => setPick(pick === c.iid ? null : c.iid)} />)}
            </View>
          </View>
        );
      })}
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
  gridLeft: { justifyContent: 'flex-start' as const },
  group: { marginBottom: 10, gap: 6 },
  groupTitle: { fontFamily: T.fontMedium, color: T.text, fontSize: 14, lineHeight: 19 },
  cell: { width: 80, alignItems: 'center' as const, gap: 2 },
  name: { fontFamily: T.fontMedium, color: T.text, fontSize: 10, textAlign: 'center' as const },
  to: { fontFamily: T.font, color: T.muted },
  strip: { flexDirection: 'row' as const, gap: 8, paddingVertical: 6 },
  done: { marginTop: 10, minHeight: 44, borderRadius: 10, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  doneText: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
}));
