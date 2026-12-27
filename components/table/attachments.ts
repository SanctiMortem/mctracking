/**
 * Auras and Equipment are drawn with what they are attached to, whoever controls either (301.5,
 * 303.4): your Pacifism on Ana's creature sits behind her creature on her side of the table, your
 * Equipment on a creature someone stole stays with that creature. The card itself stays in its
 * controller's battlefield zone (attaching moves nothing), so the board looks it up across every
 * player's battlefield.
 */
import type { SeatId, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';

import { tw } from './words';

/** Everything on any battlefield (phased-out cards too: they phase with their host, 702.26d). */
function everyPermanent(state: TableState): string[] {
  return state.players.flatMap((p) => [...p.zones.battlefield, ...(p.zones.phased ?? [])]);
}

/** Whether `iid` is on some player's battlefield (or phased out there). */
export function onSomeBattlefield(state: TableState, iid: string): boolean {
  return state.players.some((p) => p.zones.battlefield.includes(iid) || !!p.zones.phased?.includes(iid));
}

/**
 * The permanent an attachment is drawn with: the one at the end of the chain (an Aura on an Equipment that is itself on a
 * creature, 303.4, 301.5: all of them lie behind the creature). Itself when it is attached to nothing.
 */
export function rootHost(state: TableState, iid: string): string {
  let at = iid;
  for (let k = 0; k < 20; k++) { const up = state.cards[at]?.attachedTo; if (!up || !state.cards[up]) break; at = up; }
  return at;
}

/** The cards drawn with each of `hosts` (attached to it, or to something that is), from every player's battlefield, in table order. */
export function attachmentsByHost(state: TableState, hosts: Iterable<string>): Map<string, string[]> {
  const want = new Set(hosts);
  const m = new Map<string, string[]>();
  for (const id of everyPermanent(state)) {
    const host = state.cards[id]?.attachedTo && rootHost(state, id);
    if (host && want.has(host)) m.set(host, [...(m.get(host) ?? []), id]);
  }
  return m;
}

/** An attached card is drawn with its host; one whose host is gone from every battlefield is drawn on its own. */
export function drawnWithHost(state: TableState, iid: string): boolean {
  const host = state.cards[iid]?.attachedTo;
  return !!host && onSomeBattlefield(state, host);
}

const nameOf = (state: TableState, iid: string) => {
  const c = state.cards[iid];
  if (!c) return tw('status.aCard');
  return c.faceDown ? tw('linked.faceDownPermanent') : shownDef(state, c)?.name ?? tw('status.aCard');
};
const whose = (state: TableState, seat: SeatId, viewer: SeatId) => (seat === viewer ? tw('attach.yours') : tw('attach.theirs', { name: state.players[seat]?.name ?? tw('status.aPlayer') }));

/**
 * Lines for a permanent's details: what is attached to it ("Attached: Pacifism · Ana's") and, for an
 * attachment, what it is attached to ("On Grizzly Bears · Ana's").
 */
export function attachmentLines(state: TableState, iid: string, viewer: SeatId): string[] {
  const card = state.cards[iid];
  if (!card) return [];
  const out: string[] = [];
  for (const a of everyPermanent(state).filter((x) => state.cards[x]?.attachedTo === iid)) out.push(tw('attach.attached', { name: nameOf(state, a), whose: whose(state, state.cards[a].controller, viewer) }));
  if (card.attachedTo && state.cards[card.attachedTo]) out.push(tw('attach.on', { name: nameOf(state, card.attachedTo), whose: whose(state, state.cards[card.attachedTo].controller, viewer) }));
  return out;
}

/** Auras on a player (303.4 "enchant player", a Curse): the Aura and the player it enchants. */
export function aurasOnPlayers(state: TableState): { iid: string; seat: SeatId }[] {
  const out: { iid: string; seat: SeatId }[] = [];
  for (const p of state.players) {
    for (const iid of p.zones.battlefield) {
      const c = state.cards[iid];
      if (!c || c.attachedTo || c.faceDown) continue;
      const v = c.chosen?.player;
      if (v === undefined) continue;
      const d = shownDef(state, c);
      if (!/\bAura\b/.test(d?.typeLine ?? '')) continue;
      const seat = Number(v);
      if (state.players[seat]) out.push({ iid, seat });
    }
  }
  return out;
}
