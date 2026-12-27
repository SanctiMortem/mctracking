/**
 * Virtual table games: what the other players just did — "Ana cast", "Ana played", "Ana's trigger",
 * "Ana: a token" — one after the other on the line above the buttons (EventLine.tsx). Only public things: a face-down card shows as
 * "Ana played a face-down card". Cards another player revealed are one entry, first, kept until
 * dismissed ("Ana revealed 7 cards": reveals.tsx). Seat 0 is this phone; solo shows nothing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { snapshotOf } from '@/rules/engine/live';

import { tableStyles } from './Sheet';
import { tw } from './words';
import { Z } from './layers';
import { RevealEntry, type Reveal } from './reveals';

export interface Play {
  id: string;
  /** The card to show (null: a hidden or unknown card, words only). */
  iid: string | null;
  caption: string;
}

/** Older ones than this are dropped: the log has them. */
const MAX_WAITING = 6;

/** What the other seats did between two states: spells and abilities onto the stack, cards onto the battlefield. */
export function playsBetween(before: TableState, after: TableState, opts: { skipStack?: boolean } = {}): Play[] {
  const out: Play[] = [];
  const name = (seat: number) => after.players[seat]?.name ?? tw('feed.someone');
  const prev = snapshotOf(before)?.stack.items ?? [];
  const seen = new Set(prev.map((i) => i.id));
  const spellCards = new Set(prev.flatMap((i) => (i.kind === 'spell' && i.source.iid ? [i.source.iid] : [])));
  // (With the rules engine on, the stack's top is on the line already.)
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
export function usePlayFeed(state: TableState, on: boolean, skipStack = false): [Play[], (id: string) => void, () => void] {
  const [shown, setShown] = useState<Play[]>([]);
  const prev = useRef(state);
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!on || before === state || state.players.length < 2) return;
    // Their turn is over and it is yours: what they did is the recap's (turnRecap.ts), not a queue of old notices.
    if (state.activeSeat === 0 && before.activeSeat !== 0) { setShown([]); return; }
    const fresh = playsBetween(before, state, { skipStack });
    if (fresh.length) setShown((s) => [...s, ...fresh].slice(-MAX_WAITING));
  }, [state, on, skipStack]);
  const drop = useCallback((id: string) => setShown((s) => s.filter((p) => p.id !== id)), []);
  const clear = useCallback(() => setShown((s) => (s.length ? [] : s)), []);
  return [shown, drop, clear];
}

/** Cards another player revealed: one entry over the table, kept until dismissed (reveals.tsx). */
export function RevealNotice({ reveal, onReveal, onDismissReveal, right = 8 }: {
  reveal: Reveal | null; onReveal: () => void; onDismissReveal: () => void;
  /** Clear of the small boards of a table of three or four. */
  right?: number;
}) {
  const styles = useThemedStyles(createStyles);
  if (!reveal) return null;
  return (
    <View style={[styles.feed, { right }]} pointerEvents="box-none">
      <RevealEntry reveal={reveal} onOpen={onReveal} onDismiss={onDismissReveal} />
    </View>
  );
}

const createStyles = tableStyles(() => ({
  // Under the turn pill, on the far side: your creatures are nearer the bottom.
  feed: { position: 'absolute' as const, right: 8, top: 76, alignItems: 'flex-end' as const, gap: 6, zIndex: Z.feed },
}));
