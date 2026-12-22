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

/** The seats that may look at face-down `iid` because they control the permanent it is hidden under. */
export function hideawayLookers(state: TableState, iid: string): SeatId[] {
  return hideawayHosts(state, iid).map((h) => state.cards[h]?.controller).filter((s): s is SeatId => s !== undefined);
}
