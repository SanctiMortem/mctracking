/**
 * Virtual table — real pictures for tokens made without one (by the rules engine, or "make one" by hand).
 *
 * The engine step stays pure and offline: it makes the token with a plain def (and the name of the card that
 * made it, `madeBy`). Then the phone of the player who controls it looks the token up
 * (GET /api/table/token-art, services/tokenArt.ts) and sends `token_art`, which sets the picture on the def
 * for every phone. No picture found, or offline: the plain card stays, as before.
 */
import { useEffect, useRef } from 'react';

import type { CardDef, TableEvent, TableState } from '@/game/types';
import { tokenArtQuery, type TokenArtQuery, type TokenArtResult } from '@/services/tokenArt';

export type FindTokenArt = (q: TokenArtQuery) => Promise<TokenArtResult>;

/** A token kind that can have a picture: a token def (not a copy of a card, not an emblem, not a face-down copy). */
export function artable(def: CardDef | undefined): def is CardDef {
  return !!def && def.id.startsWith('token:') && !/^Emblem\b/.test(def.typeLine ?? '') && def.name !== '' && !def.id.startsWith('token:face-down');
}

/** Token defs `seat` controls face up on its battlefield that have no picture yet. */
export function tokensWithoutArt(state: TableState, seat: number): CardDef[] {
  const out = new Map<string, CardDef>();
  for (const iid of state.players[seat]?.zones.battlefield ?? []) {
    const c = state.cards[iid];
    if (!c?.isToken || c.faceDown || c.copyOf || c.controller !== seat) continue;
    const def = state.defs[c.defId];
    if (artable(def) && !def.imageNormal) out.set(def.id, def);
  }
  return [...out.values()];
}

/** One answer per token kind while the app runs (and one request at a time for the same kind). */
const answers = new Map<string, Promise<TokenArtResult>>();
const failedAt = new Map<string, number>();
const RETRY_AFTER_MS = 60_000;

export function cachedTokenArt(find: FindTokenArt, q: TokenArtQuery, now = Date.now()): Promise<TokenArtResult> {
  const key = JSON.stringify(q);
  let p = answers.get(key);
  if (!p) {
    // Offline or Scryfall down: wait a minute before asking again for this kind.
    if (now - (failedAt.get(key) ?? -Infinity) < RETRY_AFTER_MS) return Promise.reject(new Error('Token art: trying again later'));
    p = find(q);
    answers.set(key, p);
    p.catch(() => { answers.delete(key); failedAt.set(key, Date.now()); });
  }
  return p;
}

/** The event that gives `def` the picture of `print` (or takes it away: null). */
export function tokenArtEvent(seat: number, defId: string, print: { imageNormal: string | null; imageSmall: string | null } | null): TableEvent {
  return { type: 'token_art', seat, defId, imageNormal: print?.imageNormal ?? null, imageSmall: print?.imageSmall ?? print?.imageNormal ?? null };
}

/**
 * Looks up and sets the picture of each token kind this phone's seat (0) controls that has none. Each def is
 * tried once per def object: a "Plain card" choice (images set to null) makes a new def object, so it's
 * remembered by id too and never overridden.
 */
export function useTokenArt(state: TableState | null | undefined, dispatch: (e: TableEvent) => boolean, find: FindTokenArt | undefined, seat = 0) {
  const tried = useRef(new WeakSet<CardDef>());
  const chosenPlain = useRef(new Set<string>());
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    if (!state || !find || state.phase !== 'playing') return;
    for (const def of tokensWithoutArt(state, seat)) {
      if (tried.current.has(def) || chosenPlain.current.has(def.id)) continue;
      tried.current.add(def);
      cachedTokenArt(find, tokenArtQuery(def))
        .then((r) => {
          const now = latest.current;
          // Still there, still without a picture (another phone may have set one meanwhile).
          if (!r.best || !now || !tokensWithoutArt(now, seat).some((d) => d.id === def.id)) return;
          dispatch(tokenArtEvent(seat, def.id, r.best));
        })
        .catch(() => { tried.current.delete(def); });
    }
  }, [state, find, dispatch, seat]);
  return {
    /** "Plain card" was picked for this kind: don't put a picture back on it. */
    keepPlain: (defId: string) => chosenPlain.current.add(defId),
  };
}
