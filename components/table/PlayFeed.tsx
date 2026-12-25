/**
 * Virtual table games: what the other players just did, as a card sliding in from the side for
 * about 2.5 s — "Ana cast", "Ana played", "Ana's trigger", "Ana: a token". It fades on its own,
 * doesn't block the board (only the card itself takes a tap: it opens the card large), and plays
 * in a row queue up (up to three at once). Only public things: a face-down card shows as
 * "Ana played a face-down card". Cards another player revealed are one entry, first, kept until
 * dismissed ("Ana revealed 7 cards": reveals.tsx). Seat 0 is this phone; solo shows nothing.
 */
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, useWindowDimensions, View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { snapshotOf } from '@/rules/engine/live';

import { ManaText } from './ManaText';
import { BoardCard } from './BoardCard';
import { tableStyles } from './Sheet';
import { tw } from './words';
import { Z } from './layers';
import { stackCardWidth } from './tableLayout';
import { RevealEntry, type Reveal } from './reveals';

export interface Play {
  id: string;
  /** The card to show (null: a hidden or unknown card, words only). */
  iid: string | null;
  caption: string;
}

const SHOW_MS = 2500;
const MAX_SHOWN = 3;
/** On a phone: fewer at once, the rest wait their turn (UX-02: three rows covered a third of the table). */
const MAX_PHONE = 2;

/** What the other seats did between two states: spells and abilities onto the stack, cards onto the battlefield. */
export function playsBetween(before: TableState, after: TableState, opts: { skipStack?: boolean } = {}): Play[] {
  const out: Play[] = [];
  const name = (seat: number) => after.players[seat]?.name ?? tw('feed.someone');
  const prev = snapshotOf(before)?.stack.items ?? [];
  const seen = new Set(prev.map((i) => i.id));
  const spellCards = new Set(prev.flatMap((i) => (i.kind === 'spell' && i.source.iid ? [i.source.iid] : [])));
  // (With the rules engine on, the stack's top is on display already: StackTop.)
  for (const it of opts.skipStack ? [] : snapshotOf(after)?.stack.items ?? []) {
    if (seen.has(it.id) || it.controller === 0) continue;
    const who = name(it.controller);
    const caption = tw(it.kind === 'spell' ? 'feed.cast' : it.kind === 'triggered' ? 'feed.trigger' : 'feed.activated', { who, name: it.source.name });
    out.push({ id: `s:${it.id}`, iid: it.source.iid && after.cards[it.source.iid] && !after.cards[it.source.iid].faceDown ? it.source.iid : null, caption });
  }
  // (A card another player revealed, 701.20, is one entry kept until dismissed: reveals.tsx.)
  const was = new Set(before.players.flatMap((p) => p.zones.battlefield));
  for (const p of after.players) {
    for (const iid of p.zones.battlefield) {
      const c = after.cards[iid];
      if (was.has(iid) || !c || c.controller === 0 || spellCards.has(iid)) continue; // a spell resolving was shown when cast
      const who = name(c.controller);
      if (c.faceDown) { out.push({ id: `b:${iid}`, iid: null, caption: tw('feed.faceDown', { who }) }); continue; }
      const def = shownDef(after, c);
      const land = /\bLand\b/.test((def?.typeLine ?? '').split(' — ')[0]);
      out.push({ id: `b:${iid}`, iid, caption: tw(c.isToken ? 'feed.token' : land ? 'feed.land' : 'feed.entered', { who, name: def?.name ?? '?' }) });
    }
  }
  return out;
}

/** The plays queue: new ones join, each leaves after its time. */
export function usePlayFeed(state: TableState, on: boolean, skipStack = false): [Play[], (id: string) => void] {
  const [shown, setShown] = useState<Play[]>([]);
  const prev = useRef(state);
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!on || before === state || state.players.length < 2) return;
    const fresh = playsBetween(before, state, { skipStack });
    if (fresh.length) setShown((s) => [...s, ...fresh].slice(-MAX_SHOWN * 2));
  }, [state, on, skipStack]);
  const drop = useCallback((id: string) => setShown((s) => s.filter((p) => p.id !== id)), []);
  return [shown, drop];
}

export function PlayFeed({ state, plays, onDone, onOpen, reveal, onReveal, onDismissReveal }: {
  state: TableState; plays: Play[]; onDone: (id: string) => void; onOpen: (iid: string) => void;
  /** Cards another player revealed: one entry, first (reveals.tsx). */
  reveal?: Reveal | null; onReveal?: () => void; onDismissReveal?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  if (!plays.length && !reveal) return null;
  return (
    // While the stack's card is up on a phone, the feed keeps to the room beside it.
    <View style={[styles.feed, width < 600 && !!snapshotOf(state)?.stack?.items.length && { maxWidth: width - stackCardWidth(width) - 24 }]} pointerEvents="box-none">
      {reveal && onReveal && onDismissReveal ? <RevealEntry reveal={reveal} onOpen={onReveal} onDismiss={onDismissReveal} /> : null}
      {plays.slice(0, width < 600 ? MAX_PHONE : MAX_SHOWN).map((p) => <PlayCard key={p.id} play={p} state={state} onDone={onDone} onOpen={onOpen} />)}
    </View>
  );
}

const PlayCard = memo(function PlayCard({ play, state, onDone, onOpen }: { play: Play; state: TableState; onDone: (id: string) => void; onOpen: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      Animated.timing(fade, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => onDone(play.id));
    }, SHOW_MS);
    return () => clearTimeout(t);
  }, [fade, onDone, play.id]);
  const card = play.iid ? state.cards[play.iid] : undefined;
  const translateX = fade.interpolate({ inputRange: [0, 1], outputRange: [40, 0] });
  return (
    <Animated.View style={[styles.item, { opacity: fade, transform: [{ translateX }] }]}>
      <Pressable onPress={() => play.iid && onOpen(play.iid)} disabled={!play.iid} accessibilityRole="button" accessibilityLabel={play.caption} style={styles.press}>
        {card ? <BoardCard def={shownDef(state, card)} card={card} width={36} /> : null}
        <ManaText style={styles.caption} numberOfLines={2} maxFontSizeMultiplier={1.4}>{play.caption}</ManaText>
      </Pressable>
    </Animated.View>
  );
});

const createStyles = tableStyles((T) => ({
  // Under the turn pill, on the far side: your creatures are nearer the bottom and the stack card is on the left.
  feed: { position: 'absolute' as const, right: 8, top: 76, alignItems: 'flex-end' as const, gap: 6, zIndex: Z.feed },
  item: { borderRadius: 10, backgroundColor: T.panel, borderWidth: 1, borderColor: T.accent, padding: 4, paddingRight: 8, maxWidth: 170 },
  press: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  caption: { fontFamily: T.fontMedium, color: T.text, fontSize: 12, flexShrink: 1 },
}));
