/**
 * Who may look at a card exiled face down under a permanent (hideaway, 702.75a): "The player who
 * controls the permanent that exiled this card may look at this card in the exile zone." That follows
 * the permanent's controller NOW: a player who takes control of a hideaway land may look.
 *
 * The player who exiled it keeps looking too (406.3: "a player instructed to look at a card and then
 * exile it face down … may continue to look at that card until it leaves the exile zone"); the view
 * already lets a face-down card's owner and controller look, so this only adds the permanent's
 * controller.
 *
 * 406.3 goes on: "once a player is allowed to look at a card exiled face down, that player may continue
 * to look at that card until it leaves the exile zone or is part of a pile of cards that are shuffled,
 * even if the instruction allowing the player to do so no longer applies." So a player who controlled
 * the hideaway permanent in between and lost it (it was stolen back, it left the battlefield) keeps the
 * look: the table remembers them on the exiled card (`CardInstance.lookers`, game/core.ts adds the old
 * controller when control changes or the permanent leaves), and forgets when the card leaves exile.
 *
 * Linked cards (607.2a) come from the rules overlay: `hidden` (the first hideaway card) and
 * `exiledWith` (a second hideaway instance on the same permanent is linked that way).
 */
import type { SeatId, TableState } from './types';

type Links = { hidden?: Record<string, string>; exiledWith?: Record<string, string> };

const linksOf = (state: TableState): Links | undefined => (state.rules as { overlay?: Links } | undefined)?.overlay;

const onBattlefield = (state: TableState, iid: string) => state.players.some((p) => p.zones.battlefield.includes(iid));

/** A permanent with hideaway ("Hideaway 4", "hideaway"): its linked face-down cards follow 702.75a. */
function hasHideaway(state: TableState, host: string): boolean {
  const c = state.cards[host];
  const d = c ? state.defs[c.copyOf ?? c.defId] ?? state.defs[c.defId] : undefined;
  const text = [d?.oracleText, ...(d?.faces ?? []).map((f) => f.oracleText)].filter(Boolean).join('\n');
  return /\bhideaway\b/i.test(text);
}

/** The permanents on the battlefield `iid` is hidden under (702.75a), the first hideaway card and any second one. */
export function hideawayHosts(state: TableState, iid: string): string[] {
  const o = linksOf(state);
  if (!o) return [];
  const hosts = Object.entries(o.hidden ?? {}).filter(([, x]) => x === iid).map(([h]) => h);
  const w = o.exiledWith?.[iid];
  if (w && !hosts.includes(w) && (o.hidden?.[w] !== undefined || hasHideaway(state, w))) hosts.push(w);
  return hosts.filter((h) => onBattlefield(state, h) && !state.cards[h]?.faceDown);
}

/** The seats that may look at face-down `iid`: those who control the permanent it is hidden under, and those who did (406.3). */
export function hideawayLookers(state: TableState, iid: string): SeatId[] {
  const now = hideawayHosts(state, iid).map((h) => state.cards[h]?.controller).filter((s): s is SeatId => s !== undefined);
  return [...new Set([...now, ...(state.cards[iid]?.lookers ?? [])])];
}

/** The face-down cards hidden under permanent `host` by hideaway (702.75a), wherever `host` is now. */
export function hiddenUnder(state: TableState, host: string): string[] {
  const o = linksOf(state);
  if (!o || state.cards[host]?.faceDown) return [];
  const out = new Set<string>();
  const first = o.hidden?.[host];
  if (first) out.add(first);
  const hideaway = o.hidden?.[host] !== undefined || hasHideaway(state, host);
  if (hideaway) for (const [x, by] of Object.entries(o.exiledWith ?? {})) if (by === host) out.add(x);
  return [...out].filter((x) => state.cards[x]?.faceDown && state.players.some((p) => p.zones.exile.includes(x)));
}
