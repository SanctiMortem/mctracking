/**
 * Cards a player may play from somewhere other than their hand, as the rules engine allows it: "exile the top card
 * of that player's library; until end of turn, you may cast that card" (Ragavan), impulse draws, "you may play
 * cards exiled with this", and permissions given by hand. The table lists them by the hand (they sit in another
 * player's exile, where nobody would look) and labels the card itself in exile: who may play it, until when.
 */
import type { SeatId, TableState, ZoneId } from '@/game';
import { altCosts } from '@/rules/engine/altCosts';
import type { Condition } from '@/rules/behaviour/types';
import { conditionWords } from '@/rules/stack/words';
import { exiledWithGrant, playFrom } from '@/rules/engine/restrictions';
import { preparedHost } from '@/rules/engine/prepared';
import type { BehaviourOf } from '@/rules/engine/run';
import type { MayPlay } from '@/rules/state/overlay';
import { conditionEs } from './askSpanish';
import { twn } from './stateWords';
import { spanish, tw } from './words';

export interface Elsewhere {
  iid: string;
  /** The zone it is in and whose zone that is. */
  zone: ZoneId;
  holder: SeatId;
  /** Who may play it. */
  seat: SeatId;
  mode: 'play' | 'cast';
  until: string;
  free?: boolean;
  byHand?: boolean;
  /** The permanent the permission lasts with ("while you control this"), when it has one. */
  source?: string;
  /**
   * Not a grant but the card's own way (public, 702.143 / 715.4): foretold (face down in its owner's exile,
   * cast for its foretell cost from the turn after: `fromTurn`), or on an adventure (its owner may cast the
   * permanent from exile).
   */
  kind?: 'foretold' | 'adventure' | 'plotted' | 'warped' | 'prepared';
  fromTurn?: number;
  /** What the permission asks for or allows besides (see `MayPlay`): "{2}" more, any mana, one of these cards, life instead of mana. */
  extra?: string;
  cost?: string;
  anyManaType?: boolean | 'color';
  limit?: number;
  lifeForCost?: boolean;
  /** Only while this holds. */
  when?: Condition;
}

type Terms = Pick<MayPlay, 'extra' | 'anyManaType' | 'limit' | 'lifeForCost' | 'when'>;
/** "only if a token you control attacked this turn": what a permission waits for. */
export const onlyIfText = (c: Condition): string => tw('sc.onlyIf', { cond: (spanish() ? conditionEs(c) : null) ?? conditionWords(c) });
/** "costs {2} more · with mana of any type · only one of these cards": the terms of a permission, '' when it has none. */
export const termsText = (g: Terms): string => [
  g.extra ? tw('sc.costsMore', { cost: g.extra }) : '', g.lifeForCost ? tw('sc.forLife') : '', g.anyManaType ? tw(g.anyManaType === 'color' ? 'sc.anyColor' : 'sc.anyMana') : '', g.limit !== undefined ? twn('sc.limit', g.limit) : '', g.when !== undefined ? onlyIfText(g.when) : '',
].filter(Boolean).join(' · ');

/** "Foretold" / "On an adventure": the card's own permission to be cast from its owner's exile (public). */
function ownWay(state: TableState, iid: string, at: { zone: ZoneId; holder: SeatId }): Elsewhere | null {
  const card = state.cards[iid];
  // 723.3c: the copy of a prepared permanent's prepare spell: whoever controls that permanent casts it.
  const host = preparedHost(card);
  if (host && at.zone === 'exile' && state.cards[host]) return { iid, ...at, seat: state.cards[host].controller, mode: 'cast', until: 'permanent', kind: 'prepared', source: host };
  if (!card || at.zone !== 'exile' || at.holder !== card.owner) return null;
  const turn = Number(card.chosen?.foretoldTurn);
  if (card.faceDown && card.chosen?.foretoldTurn !== undefined && Number.isFinite(turn)) {
    return { iid, ...at, seat: card.owner, mode: 'cast', until: 'permanent', kind: 'foretold', fromTurn: turn + 1 };
  }
  const away = (state.rules as { adventures?: unknown } | undefined)?.adventures;
  if (Array.isArray(away) && away.includes(iid) && !card.faceDown) {
    const land = /\bLand\b/.test((state.defs[card.defId]?.typeLine ?? '').split(' — ')[0]);
    return { iid, ...at, seat: card.owner, mode: land ? 'play' : 'cast', until: 'permanent', kind: 'adventure' };
  }
  return null;
}

const grantsOf = (state: TableState): MayPlay[] => {
  const g = (state.rules as { overlay?: { mayPlay?: MayPlay[] } } | undefined)?.overlay?.mayPlay;
  return Array.isArray(g) ? g : [];
};

function whereIs(state: TableState, iid: string): { zone: ZoneId; holder: SeatId } | null {
  for (const p of state.players) for (const z of Object.keys(p.zones) as ZoneId[]) if (p.zones[z]?.includes(iid)) return { zone: z, holder: p.seat };
  return null;
}

/**
 * Every permission the engine knows for this card (any seat): the overlay's grants, and "cards exiled with this"
 * statics for `seat` when a catalog is given. Cards on the battlefield or in a hand are never listed.
 */
export function permissionsFor(state: TableState, iid: string, behaviourOf?: BehaviourOf, seats?: SeatId[]): Elsewhere[] {
  const at = whereIs(state, iid);
  if (!at || at.zone === 'battlefield' || at.zone === 'hand') return [];
  const out: Elsewhere[] = grantsOf(state).filter((g) => g.iids?.includes(iid)).map((g) => ({
    iid, ...at, seat: g.seat, mode: g.mode, until: String(g.until), ...(g.free ? { free: true } : {}), ...(g.byHand ? { byHand: true } : {}), ...(g.source ? { source: g.source } : {}),
    // 702.170d: plotted (public: it lies face up in its owner's exile): cast free from the turn after.
    ...(g.plotted ? { kind: 'plotted' as const, fromTurn: (g.turn ?? 0) + 1 } : {}),
    // 702.185a: exiled by its warp ability: castable once that turn has ended.
    ...(g.warped ? { kind: 'warped' as const, fromTurn: (g.turn ?? 0) + 1 } : {}),
    ...(g.extra ? { extra: g.extra } : {}), ...(g.cost ? { cost: g.cost } : {}), ...(g.anyManaType ? { anyManaType: g.anyManaType } : {}), ...(g.limit !== undefined ? { limit: g.limit } : {}), ...(g.lifeForCost ? { lifeForCost: true } : {}), ...(g.when !== undefined ? { when: g.when } : {}),
  }));
  const own = ownWay(state, iid, at);
  if (own && !out.some((e) => e.seat === own.seat)) out.push(own);
  if (behaviourOf && at.zone === 'exile') {
    const overlay = (state.rules as { overlay?: unknown } | undefined)?.overlay;
    for (const seat of seats ?? state.players.map((p) => p.seat)) {
      if (out.some((e) => e.seat === seat) || !overlay) continue;
      const g = exiledWithGrant({ table: state, overlay: overlay as never }, behaviourOf, seat, iid);
      if (g) out.push({ iid, ...at, seat, mode: g.mode, until: 'permanent', ...(g.lifeForCost ? { lifeForCost: true } : {}) });
    }
  }
  return out;
}

/**
 * The cards `seat` may play from elsewhere: exile (anyone's), graveyards, the command zone. Not its own hand, not the
 * battlefield, not a library (the top of your own library has its own button on the library sheet).
 */
export function playableElsewhere(state: TableState, seat: SeatId, behaviourOf?: BehaviourOf): Elsewhere[] {
  const seen = new Set<string>();
  const out: Elsewhere[] = [];
  const add = (iid: string) => {
    if (seen.has(iid) || !state.cards[iid]) return;
    seen.add(iid);
    const mine = permissionsFor(state, iid, behaviourOf, [seat]).find((e) => e.seat === seat);
    if (mine && mine.zone !== 'library' && !(mine.zone === 'command' && state.cards[iid].owner === seat && !mine.byHand)) out.push(mine);
  };
  // (Warped this turn: castable only on a later turn, 702.185a — not offered yet. A card plotted this turn is shown,
  // like a foretold one, with "from next turn": 702.170d.)
  for (const g of grantsOf(state)) if (g.seat === seat && g.warped && (g.turn ?? 0) >= state.turn) for (const iid of g.iids ?? []) seen.add(iid);
  for (const g of grantsOf(state)) if (g.seat === seat) for (const iid of g.iids ?? []) add(iid);
  // Foretold and on-an-adventure cards in your own exile (their own permission, no grant).
  for (const iid of state.players[seat]?.zones.exile ?? []) add(iid);
  if (behaviourOf) for (const p of state.players) for (const iid of p.zones.exile) add(iid);
  return out;
}

/** "this turn", "until the end of your next turn", "while Keeper stays" … (for the player who may play it). */
export function untilText(state: TableState, e: Pick<Elsewhere, 'until' | 'source' | 'seat' | 'kind' | 'fromTurn'>, viewer?: SeatId): string {
  if (e.kind === 'adventure') return tw('mayPlay.onAdventure');
  if (e.kind === 'prepared') return tw('mayPlay.prepared', { name: state.defs[state.cards[e.source!]?.defId]?.name.split(' // ')[0] ?? tw('status.aCard') });
  if (e.kind === 'foretold') return (e.fromTurn ?? 0) > state.turn ? tw('mayPlay.foretoldLater') : tw('mayPlay.foretold');
  if (e.kind === 'plotted') return (e.fromTurn ?? 0) > state.turn ? tw('mayPlay.plottedLater') : tw('mayPlay.plotted');
  if (e.kind === 'warped' && (e.fromTurn ?? 0) > state.turn) return tw('sc.laterTurn');
  const src = e.source ? state.defs[state.cards[e.source]?.defId]?.name ?? tw('status.aCard') : tw('status.aCard');
  const own = `mayPlay.untilYou.${e.until}`;
  if (viewer !== undefined && e.seat === viewer) { const w = tw(own, { name: src }); if (w !== own) return w; }
  const key = `mayPlay.until.${e.until}`;
  const w = tw(key, { name: src });
  return w === key ? e.until.replace(/_/g, ' ') : w;
}

/** "Ana's exile", "your graveyard". */
export function whereText(state: TableState, e: Pick<Elsewhere, 'zone' | 'holder'>, viewer: SeatId): string {
  const zone = tw(`mayPlay.zone.${e.zone}`);
  return e.holder === viewer ? tw('mayPlay.yours', { zone }) : tw('mayPlay.theirs', { name: state.players[e.holder]?.name ?? tw('status.aPlayer'), zone });
}

/** The label on the card where it lies: "Gabo may cast · this turn" (you: "You may cast"). */
export function permissionLabel(state: TableState, e: Elsewhere, viewer: SeatId): string {
  const who = e.seat === viewer ? tw('mayPlay.you') : state.players[e.seat]?.name ?? tw('status.aPlayer');
  return [tw(e.mode === 'play' ? 'mayPlay.whoPlays' : 'mayPlay.whoCasts', { who }), untilText(state, e, viewer), e.free ? tw('mayPlay.free') : e.cost ? tw('st.forCost', { cost: e.cost }) : '', termsText(e), e.byHand ? tw('mayPlay.byHand') : ''].filter(Boolean).join(' · ');
}

/**
 * Your graveyard cards the engine knows you may cast or play from there: flashback, escape, retrace, disturb,
 * jump-start, abilities that work from the graveyard (unearth, embalm, eternalize),
 * and "you may play lands / cast … from your graveyard" statics. Shown as a count on the graveyard pile.
 */
export function graveyardCastables(state: TableState, seat: SeatId, behaviourOf: BehaviourOf): string[] {
  const overlay = (state.rules as { overlay?: unknown } | undefined)?.overlay;
  if (!overlay) return [];
  const view = { table: state, overlay: overlay as never };
  return (state.players[seat]?.zones.graveyard ?? []).filter((iid) => {
    const card = state.cards[iid];
    if (!card) return false;
    const b = behaviourOf(card.copyOf ?? card.defId);
    if (b?.faces[0]?.abilities.some((a) => a.kind === 'activated' && a.zone === 'graveyard')) return true;
    if (altCosts(view, behaviourOf, seat, iid).some((a) => ['flashback', 'escape', 'retrace', 'disturb', 'jump-start', 'beam me up'].includes(a.alt))) return true;
    // (A modal double-faced card may be a land on one face and a spell on the other.)
    return !!playFrom(view, behaviourOf, seat, iid, 'land') || !!playFrom(view, behaviourOf, seat, iid, 'cast');
  });
}
