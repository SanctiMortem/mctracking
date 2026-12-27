/**
 * Virtual table — real pictures for tokens made without one (by the rules engine, or "make one" by hand).
 *
 * The engine step stays pure and offline: it makes the token with a plain def (and the name of the card that
 * made it, `madeBy`). Then the phone of the player who controls it looks the token up
 * (GET /api/table/token-art, services/tokenArt.ts) and sends `token_art`, which sets the picture on the def
 * for every phone. No picture found, or offline: the plain card stays, as before.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { CardDef, TableEvent, TableState } from '@/game/types';
import { tokenArtQuery, type TokenArtQuery, type TokenArtResult } from '@/services/tokenArt';

import { loadTokenArt, saveTokenArt, type KeptArt, type TokenArtMemory } from './tokenArtMemory';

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
 *
 * `deck`: where this player's choices are remembered on this phone (tokenArtMemory.ts `deckKey`). A kind chosen before
 * comes with that art at once, with no lookup; a kind that got a picture by itself is offered once (`offer`), so the
 * player can choose another.
 */
export function useTokenArt(state: TableState | null | undefined, dispatch: (e: TableEvent) => boolean, find: FindTokenArt | undefined, seat = 0, deck?: string) {
  const tried = useRef(new WeakSet<CardDef>());
  const chosenPlain = useRef(new Set<string>());
  const latest = useRef(state);
  latest.current = state;
  const memory = useRef<TokenArtMemory | null>(null);
  const [ready, setReady] = useState(!deck);
  const [offer, setOffer] = useState<{ defId: string; name: string } | null>(null);
  useEffect(() => {
    if (!deck) { memory.current = null; setReady(true); return; }
    let gone = false;
    setReady(false);
    void loadTokenArt(deck).then((m) => { if (!gone) { memory.current = m; setReady(true); } });
    return () => { gone = true; };
  }, [deck]);
  useEffect(() => {
    if (!state || !find || !ready || state.phase !== 'playing') return;
    for (const def of tokensWithoutArt(state, seat)) {
      if (tried.current.has(def) || chosenPlain.current.has(def.id)) continue;
      tried.current.add(def);
      const kept = memory.current?.art[def.id];
      if (kept) {
        // Chosen before with this deck: that art, or plain on purpose.
        if (kept.imageNormal) dispatch(tokenArtEvent(seat, def.id, kept));
        else chosenPlain.current.add(def.id);
        continue;
      }
      cachedTokenArt(find, tokenArtQuery(def))
        .then((r) => {
          const now = latest.current;
          // Still there, still without a picture (another phone may have set one meanwhile).
          if (!r.best || !now || !tokensWithoutArt(now, seat).some((d) => d.id === def.id)) return;
          dispatch(tokenArtEvent(seat, def.id, r.best));
          // The first time with this deck, and there is something to choose from: say so once.
          const m = memory.current;
          if (deck && m && !m.offered.includes(def.id) && r.choices.length > 1) {
            m.offered.push(def.id);
            saveTokenArt(deck, m);
            setOffer({ defId: def.id, name: def.name });
          }
        })
        .catch(() => { tried.current.delete(def); });
    }
  }, [state, find, dispatch, seat, ready, deck]);
  /** The player chose this art for the kind (null: back to what the app finds by itself): remembered with the deck. */
  const keep = useCallback((defId: string, art: KeptArt | null) => {
    const m = memory.current;
    if (!deck || !m) return;
    if (art) m.art[defId] = { imageNormal: art.imageNormal, imageSmall: art.imageSmall };
    else delete m.art[defId];
    if (!m.offered.includes(defId)) m.offered.push(defId);
    saveTokenArt(deck, m);
  }, [deck]);
  return {
    /** "Plain card" was picked for this kind: don't put a picture back on it. */
    keepPlain: (defId: string) => chosenPlain.current.add(defId),
    keep,
    /** A token kind that just got a picture by itself, the first time with this deck: its art can be chosen. */
    offer,
    clearOffer: useCallback(() => setOffer(null), []),
  };
}
