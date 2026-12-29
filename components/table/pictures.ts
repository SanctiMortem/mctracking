/**
 * The table's pictures, across every card drawn: which have come (React Native can't say what it has kept), whether any
 * is still arriving, and the ones asked for ahead of time.
 *
 * What is asked for ahead says something to whoever watches this phone's traffic. So: only cards everybody at the table
 * sees, and this player's own deck in the order of the names. Never a hand, never another player's library or face-down
 * card, never an order (400.2).
 */
import { useEffect, useMemo } from 'react';
import { AppState, Image, Platform } from 'react-native';

import { imageSource } from '@/components/ui/imageSource';
import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';

import { forgetRoads, noneComes, roadCame, type Way } from './pictureRoads';

/**
 * Pictures that came while the app runs, the system's way: kept by the system since, so asking again costs no download.
 * (Those that came the other way lie in a file: pictureRoads.ts.)
 */
const here = new Set<string>();
export const hasCome = (uri: string | null | undefined) => !!uri && here.has(uri);

/** When any picture last came, or some of one did. The system loads a few at a time: one that waits its turn is not stuck. */
let heardAt = 0;
export const heard = () => { heardAt = Date.now(); };
export const lastHeard = () => heardAt;
export function came(uri: string, way: Way = 'system') {
  if (way === 'system') here.add(uri);
  heard();
  roadCame(way);
}

/** Pictures on the screen that are still on their way: those go first. */
let wanted = 0;
export function wanting(): () => void {
  wanted++;
  let done = false;
  return () => { if (done) return; done = true; wanted--; if (!wanted) pump(); };
}

// ─── Ahead of time ────────────────────────────────────────────────────────────

const AT_ONCE = 2;
let queue: string[] = [];
let running = 0;
/** Asked for ahead once already, come or not: the card itself asks again when it is drawn. */
const asked = new Set<string>();

/** Into the system's cache. (On Android the plain way can't carry the name Scryfall's host wants.) */
function fetchAhead(uri: string): Promise<unknown> {
  const { headers } = imageSource(uri);
  return Platform.OS === 'android' && headers ? Image.getSizeWithHeaders(uri, headers) : Image.prefetch(uri);
}

function pump() {
  while (running < AT_ONCE && !wanted && !noneComes() && queue.length && AppState.currentState !== 'background') {
    const uri = queue.shift()!;
    if (here.has(uri) || asked.has(uri)) continue;
    asked.add(uri);
    running++;
    Promise.resolve().then(() => fetchAhead(uri)).then(() => { here.add(uri); }, () => {}).then(() => { running--; pump(); });
  }
}

/** The public cards worth having early: every commander, spells on the stack, cards just revealed, what lies on the battlefields. */
export function publicPictures(state: TableState): string[] {
  const out = new Set<string>();
  const add = (iid: string | null | undefined) => {
    const c = iid ? state.cards[iid] : undefined;
    if (!c || c.faceDown) return;
    const def = shownDef(state, c), uri = def?.faces?.[c.faceIndex ?? 0]?.imageSmall ?? def?.imageSmall;
    if (uri) out.add(uri);
  };
  const rules = state.rules as { stack?: { items?: { kind: string; source: { iid: string | null } }[] }; revealed?: { iids?: string[] } } | undefined;
  for (const i of rules?.stack?.items ?? []) if (i.kind === 'spell') add(i.source.iid);
  rules?.revealed?.iids?.forEach(add);
  for (const p of state.players) { p.zones.command.forEach(add); p.zones.battlefield.forEach(add); }
  return [...out];
}

/** A deck's small pictures by card name, each once: the order says nothing about the library's. */
export function deckPictures(cards: { name: string; small: string | null }[]): string[] {
  return [...new Set([...cards].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).flatMap((c) => (c.small ? [c.small] : [])))];
}

/** The small size of a Scryfall picture (as services/tableDeck.ts writes it on the server). */
export const smallOf = (normal: string | null) => normal?.replace('/normal/', '/small/') ?? null;

/** Its large size (672 x 936 against 488 x 680), for a card read nearly full screen. Never asked for ahead. */
export const largeOf = (normal: string | null) => (normal?.includes('/normal/') ? normal.replace('/normal/', '/large/') : null);

/** Asks for the table's public pictures and this player's own deck ahead of time, a few at a time, while the app is open and nothing on the screen waits. */
export function usePicturesAhead(state: TableState, own?: string[]) {
  const open = useMemo(() => publicPictures(state), [state]);
  const key = open.join('|');
  useEffect(() => {
    queue = [...open, ...(own ?? [])].filter((u) => !here.has(u) && !asked.has(u));
    pump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, own]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') pump(); });
    return () => { sub.remove(); queue = []; };
  }, []);
}

/** For tests: as when the app starts. */
export function forgetPictures() {
  here.clear(); asked.clear(); queue = []; running = 0; wanted = 0; heardAt = 0;
  forgetRoads();
}
