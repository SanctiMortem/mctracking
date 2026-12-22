/**
 * Cards linked to a permanent (607.2a) as the board shows them: the card hidden under a hideaway
 * permanent (702.75a), the cards "exiled with" it (O-Ring style, imprint, a second hideaway, a
 * Bag-style collection), and, from the other side, the permanent an exiled card is linked to.
 *
 * Pure functions of the table as this phone holds it. A face-down card's face is shown only to a
 * seat the view lets see it (`seesFace`); everyone else reads "a face-down card", never its name and
 * never "Face-down creature N" (it isn't a creature in exile).
 */
import type { SeatId, TableState } from '@/game';
import { canSee, HIDDEN_DEF_ID } from '@/game/view';

import { tw } from './words';

export interface LinkedCard {
  iid: string;
  /** 'hidden': the hideaway card under it; 'exiled': exiled with it (607.2a). */
  kind: 'hidden' | 'exiled';
}

type Links = { hidden?: Record<string, string>; exiledWith?: Record<string, string> };
const linksOf = (state: TableState): Links => ((state.rules as { overlay?: Links } | undefined)?.overlay ?? {});

/** The cards linked to permanent `host`: the hidden one first, then the ones exiled with it (only cards this phone knows). */
export function linkedCards(state: TableState, host: string): LinkedCard[] {
  const o = linksOf(state);
  const out: LinkedCard[] = [];
  const h = o.hidden?.[host];
  if (h && state.cards[h]) out.push({ iid: h, kind: 'hidden' });
  for (const [x, by] of Object.entries(o.exiledWith ?? {})) if (by === host && state.cards[x] && x !== h) out.push({ iid: x, kind: 'exiled' });
  return out;
}

/** The permanent exiled card `iid` is linked to, and how (hidden under it, or exiled with it). */
export function linkHolder(state: TableState, iid: string): { host: string; kind: LinkedCard['kind'] } | null {
  const o = linksOf(state);
  const hiddenBy = Object.entries(o.hidden ?? {}).find(([, x]) => x === iid)?.[0];
  if (hiddenBy && state.cards[hiddenBy]) return { host: hiddenBy, kind: 'hidden' };
  const by = o.exiledWith?.[iid];
  return by && state.cards[by] ? { host: by, kind: 'exiled' } : null;
}

/** Whether `viewer` may see the face of card `iid` (face up, or face down with the view's leave to look). */
export function seesFace(state: TableState, iid: string, viewer: SeatId): boolean {
  const c = state.cards[iid];
  if (!c || c.defId === HIDDEN_DEF_ID) return false;
  if (!c.faceDown) return true;
  return canSee(state, iid, viewer);
}

/** The card's name for `viewer`, or "a face-down card" when they may not look at it. */
export function linkedName(state: TableState, iid: string, viewer: SeatId): string {
  if (!seesFace(state, iid, viewer)) return tw('linked.faceDownCard');
  const c = state.cards[iid];
  return state.defs[c.copyOf ?? c.defId]?.name ?? state.defs[c.defId]?.name ?? tw('status.aCard');
}

/** The permanent's name (it is on the battlefield, face up or a face-down 2/2). */
export function hostName(state: TableState, host: string, viewer: SeatId): string {
  const c = state.cards[host];
  if (!c) return tw('status.aCard');
  if (c.faceDown && !seesFace(state, host, viewer)) return tw('linked.faceDownPermanent');
  return state.defs[c.copyOf ?? c.defId]?.name ?? state.defs[c.defId]?.name ?? tw('status.aCard');
}

/** The hideaway card under `host` that `viewer` may look at now (702.75a: they control `host`), if any. */
export function lookUnder(state: TableState, host: string, viewer: SeatId): string | null {
  const c = state.cards[host];
  if (!c || c.controller !== viewer) return null;
  const hidden = linkedCards(state, host).find((l) => l.kind === 'hidden' || state.cards[l.iid]?.faceDown);
  return hidden && seesFace(state, hidden.iid, viewer) ? hidden.iid : null;
}
