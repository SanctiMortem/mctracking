/**
 * Coming back to a table game (docs/design/table-recap/BUILD_PLAN.md, part 2): notices this phone leaving (the app in the
 * background, the line down, the screen closed), and once it is back and has caught up, plays awayRecap.ts on the board.
 * If the player has something to do first, or cuts it short, a "Recap" button starts it instead.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type { TableState } from '@/game';

import { awayRecap } from './awayRecap';
import type { Places, Shown, Stood, useBoardShow } from './BoardShow';
import { loadBookmark, saveBookmark } from './tableBookmark';
import type { Box } from './tableLayout';

/** A table game as this phone visits it: which one, and whether the phone is there (useSharedTable `here`). */
export interface Visit { id: string; here: boolean; /** Since when it is not. */ leftAt?: number | null }

interface Left { state: TableState; at: number; cards: Map<string, { seat: number; box: Stood }>; boards: Map<number, Box | null> }
export interface Back { left: Left; awayMs: number }

/** What was sent while away comes in a burst: it is over when the table stood still this long (or after the longest wait). */
export const QUIET_MS = 700;
const LONGEST_MS = 2500;
/** The button is about now, not about an hour ago. */
export const OFFER_MS = 90_000;

/** Notices the leaving and the return. `catching`: nothing on the board is news yet. */
export function useVisit(state: TableState, places: Places, visit: Visit | undefined, seat: number): { catching: boolean; back: Back | null } {
  const now = useRef({ state, places, seat, leftAt: visit?.leftAt });
  now.current = { state, places, seat, leftAt: visit?.leftAt };
  const left = useRef<Left | null>(null);
  const [back, setBack] = useState<Back | null>(null);
  const [loaded, setLoaded] = useState(0);
  const id = visit?.id, here = visit?.here ?? true;
  // (In state, not read off `left`: the live show must know in the same drawing.)
  const [waiting, setWaiting] = useState(false);

  // Leaving: the board as it is, and where everything stands on it.
  useEffect(() => {
    if (!id || here) return;
    const { state: s, places: p, seat: sv } = now.current;
    if (left.current) return;
    const at = now.current.leftAt ?? Date.now();
    const cards: Left['cards'] = new Map();
    for (const pl of s.players) for (const iid of pl.zones.battlefield) { const box = p.card(iid); if (box) cards.set(iid, { seat: pl.seat, box }); }
    left.current = { state: s, at, cards, boards: new Map(s.players.map((x) => [x.seat, p.board(x.seat)])) };
    setWaiting(true);
    saveBookmark(id, { seat: sv, at, state: s });
  }, [id, here]);

  // The screen opened again: as it was left, maybe days ago. And closing it is leaving too.
  useEffect(() => {
    if (!id) return;
    let live = true;
    void loadBookmark(id, now.current.seat).then((b) => {
      if (!live || !b || left.current) return;
      left.current = { state: b.state, at: b.at, cards: new Map(), boards: new Map() };
      setWaiting(true);
      setLoaded((n) => n + 1);
    });
    return () => {
      live = false;
      if (!left.current) saveBookmark(id, { seat: now.current.seat, at: Date.now(), state: now.current.state });
    };
  }, [id]);

  const since = useRef(0);
  useEffect(() => {
    if (!here || !left.current) { since.current = 0; return; }
    since.current ||= Date.now();
    const returned = since.current;
    const t = setTimeout(() => {
      const l = left.current;
      left.current = null;
      since.current = 0;
      setWaiting(false);
      if (l) setBack({ left: l, awayMs: returned - l.at });
    }, Math.max(0, Math.min(QUIET_MS, returned + LONGEST_MS - Date.now())));
    return () => clearTimeout(t);
  }, [here, state, loaded]);

  return { catching: !here || waiting, back };
}

/** Plays it, or offers it. */
export function useAwayRecap(state: TableState, places: Places, back: Back | null, { on, hold, show, clearFeed }: {
  on: boolean; hold: boolean; show: ReturnType<typeof useBoardShow>; clearFeed: () => void;
}): { offer: (() => void) | null } {
  const [items, setItems] = useState<Shown[] | null>(null);
  const now = useRef({ state, places, on, hold });
  now.current = { state, places, on, hold };
  const { play } = show;
  useEffect(() => {
    if (!back) return;
    const { state: after, places: p } = now.current;
    const { left } = back;
    const moments = awayRecap(left.state, after, back.awayMs);
    if (!moments.length) { setItems(null); return; }
    // Old plays are not news: the line under the board goes on from now.
    clearFeed();
    if (!now.current.on) return;
    // A card is crossed out where it stood only if that board is still drawn in the same place.
    const same = (seat: number) => { const a = left.boards.get(seat), b = p.board(seat); return !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height; };
    const gone = new Map([...left.cards].filter(([, c]) => same(c.seat)).map(([iid, c]) => [iid, c.box]));
    const list: Shown[] = moments.map((moment) => ({ moment, before: left.state, after, gone }));
    list[list.length - 1].end = () => setItems(null);
    setItems(list);
    if (!now.current.hold) play(list);
  }, [back, play, clearFeed]);
  // Undone back to before it: it never happened. And after a while it is old.
  const upTo = items?.[0].after.seq ?? 0;
  useEffect(() => { if (items && state.seq < upTo) setItems(null); }, [items, state.seq, upTo]);
  useEffect(() => {
    if (!items) return;
    const t = setTimeout(() => setItems(null), OFFER_MS);
    return () => clearTimeout(t);
  }, [items]);
  const start = useCallback(() => { if (items) play(items); }, [items, play]);
  // (The table hears of the show only while there is something to offer.)
  const showing = useSyncExternalStore(show.store.subscribe, () => on && !!items && !!show.store.now);
  return { offer: on && items && !showing ? start : null };
}
