/**
 * Alternative costs a spell can be cast with (118.9): overload (702.96: "target" becomes "each"),
 * dash (702.109: haste, back to hand at the next end step), and a card's own "you may … rather
 * than pay this spell's mana cost" (Deflecting Swat free with a commander, Sephara's {W} and four
 * tapped flyers). The phone offers each one that's possible now; the engine charges it instead of
 * the mana cost. Only one alternative cost at a time (118.9a).
 */
import type { CastInfo, SeatId } from '@/game/types';
import type { Cost, Effect, ObjectSpec } from '../behaviour/types';
import { evalCondition } from './conditions';
import { keywordCost } from './keywordAbilities';
import type { BehaviourOf, EngineView } from './run';
import { exiledWithGrant, freeCast, grantedAltCosts, mayPlayNow, playFrom, tableRules } from './restrictions';
import { liveStatics } from './statics';
import { publicName } from '@/game/faceDown';
import { cardFront } from './halves';
import { fitsObject, hasType, objInfo } from './objects';
import { charsFor } from './characteristics';
import { castsThisTurn } from '../stack/triggers';
import { conditionWords, specWords } from '../stack/words';

export interface AltCost {
  alt: NonNullable<CastInfo['alt']>;
  /** The cost is "its mana cost": cast as one half or face, that one's (709.3b, 716.3a; rules/engine/costs.ts). */
  ofManaCost?: boolean;
  /** "Overload {2}{W}{W}", "Dash {1}{R}", "Without paying its mana cost". */
  label: string;
  /** The mana it costs instead ("{2}{W}{W}"), '{0}' when free. */
  mana: string;
  /** Other costs it adds ("tap four untapped creatures you control with flying"). */
  costs: Cost[];
  /** The card's own printed alternative cost (not a keyword's, not another permanent's permission). */
  own?: boolean;
  /** 702.119a-b: emerge: the kind of permanent sacrificed ("creature"; "artifact" for "emerge from artifact"). */
  emergeFrom?: string;
}

export const describeCost = (c: Cost): string => {
  if (c.kind === 'behold') return `behold ${specWords(c.what)}${c.exile ? ' and exile it' : ''}`;
  if (c.kind === 'tap_other') return `tap ${typeof c.what.count === 'number' ? c.what.count : 'a'} untapped ${c.what.hasKeyword ? `${c.what.hasKeyword} ` : ''}creature${c.what.count === 1 ? '' : 's'}`;
  if (c.kind === 'pay_life') return `pay ${c.amount} life`;
  if (c.kind === 'sacrifice') return `sacrifice ${typeof c.what.count === 'number' && c.what.count > 1 ? c.what.count : 'a'} ${(c.what.types ?? ['permanent']).join(' ')}${typeof c.what.count === 'number' && c.what.count > 1 ? 's' : ''}`;
  if (c.kind === 'discard') return 'discard a card';
  // 701.59a: collect evidence N.
  if (c.kind === 'exile' && c.what.quantifier === 'any_number' && c.what.totalManaValue && typeof c.what.totalManaValue.value === 'number') return `exile cards from your ${c.what.zone ?? 'graveyard'} with total mana value ${c.what.totalManaValue.value} or greater`;
  if (c.kind === 'exile' && c.what.zone === 'hand') return `exile ${typeof c.what.count === 'number' && c.what.count > 1 ? c.what.count : 'a'} ${[...(c.what.colors ?? []), ...(c.what.types ?? [])].join(' ')} card${typeof c.what.count === 'number' && c.what.count > 1 ? 's' : ''} from your hand`.replace(/ {2,}/g, ' ');
  if (c.kind === 'exile') return `exile ${typeof c.what.count === 'number' ? c.what.count : 'a'} other card${c.what.count === 1 ? '' : 's'} from your ${c.what.zone ?? 'graveyard'}`;
  return c.kind.replace(/_/g, ' ');
};

const MANA = /^(\{[^}]+\})+$/;

/** The ways of casting the engine charges and remembers (CastInfo.alt): the phone sends the name back. */
export const ALT_KINDS = ['overload', 'dash', 'other', 'flashback', 'retrace', 'warp', 'impending', 'cleave', 'disturb', 'foretell', 'escape', 'bestow', 'evoke', 'miracle', 'prototype', 'sneak', 'blitz', 'spectacle', 'surge', 'emerge', 'jump-start', 'beam me up'] as const;

/** 702.119a: "Emerge [cost]", or 702.119b "Emerge from [quality] [cost]": what is sacrificed, and the cost. */
export function emergeOf(param: string | undefined): { from: string; mana: string } | null {
  const m = (param ?? '').trim().replace(/\.$/, '').match(/^(?:from (?:an? )?([A-Za-z-]+)\s*[—-]?\s*)?((?:\{[^}]+\})+)$/i);
  return m ? { from: (m[1] ?? 'creature').toLowerCase(), mana: m[2] } : null;
}

/**
 * 702.119a-c: what `seat` could sacrifice for emerge (a creature, or the "emerge from" quality), each with its mana
 * value: what comes off the total (generic mana only). One a "can't be sacrificed" rule protects is left out.
 */
export function emergeChoices(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, from = 'creature'): { iid: string; manaValue: number }[] {
  const chars = charsFor(view, behaviourOf);
  const rules = tableRules(view, behaviourOf);
  return (view.table.players[seat]?.zones.battlefield ?? []).flatMap((iid) => {
    const o = chars(iid) ?? objInfo(view.table, iid);
    if (!o || o.controller !== seat || !hasType(o.typeLine, from) || rules.cantSacrifice(iid)) return [];
    return [{ iid, manaValue: o.manaValue ?? 0 }];
  });
}

/** 702.137a spectacle: an opponent of `seat` lost life this turn. 702.117a surge: `seat` cast another spell this turn (a teammate's never applies here: no teams). */
function lostLifeThisTurn(view: EngineView, seat: SeatId): boolean {
  const m = view.overlay.memory;
  return !!m && m.turn === view.table.turn && m.events.some((e) => e.kind === 'life' && e.seat !== seat && e.delta < 0);
}
const castThisTurn = (view: EngineView, seat: SeatId): boolean => castsThisTurn(view.overlay.memory, view.table.turn, seat).length > 0;

/** 702.103b: what a spell cast bestowed targets: it is an Aura with enchant creature. */
export const BESTOW_TARGET: ObjectSpec = { quantifier: 'target', types: ['creature'] };

/** "You may cast this card from your graveyard using its bestow ability": the card says so itself. */
export function bestowFromGraveyard(behaviourOf: BehaviourOf, defId: string): boolean {
  return !!behaviourOf(defId)?.faces[0].abilities.some((a) => a.kind === 'static' && a.effect.kind === 'play_from' && a.effect.using === 'bestow' && a.effect.zone === 'graveyard');
}

/** 702.34a, 702.127c, 702.146: cast this way, the card is exiled if it would leave the stack (resolving as a non-permanent, or countered). */
export const exiledAfter = (cast: CastInfo | undefined): boolean => cast?.alt === 'flashback' || cast?.alt === 'aftermath' || cast?.alt === 'jump-start' || cast?.alt === 'beam me up' || !!cast?.exileAfter;

/** The number of time counters an impending permanent enters with (702.176a), from its keyword. */
export function impendingCounters(behaviourOf: BehaviourOf, defId: string): number {
  for (const a of behaviourOf(defId)?.faces[0].abilities ?? []) {
    const m = a.kind === 'keyword' && a.name.toLowerCase() === 'impending' ? (a.param ?? '').match(/^(\d+)/) : null;
    if (m) return Number(m[1]);
  }
  return 0;
}

/** 702.160a: a prototype card's second set of values, from its keyword ("Prototype {3}{R}{R} — 2/2"): mana cost, colours (from that cost, 202.2), power and toughness. */
export function prototypeOf(behaviourOf: BehaviourOf, defId: string): { mana: string; colors: string[]; power: number; toughness: number } | null {
  for (const a of behaviourOf(defId)?.faces[0].abilities ?? []) {
    const m = a.kind === 'keyword' && a.name.toLowerCase() === 'prototype' ? (a.param ?? '').match(/^((?:\{[^}]+\})+)\s*[—-]\s*(\d+)\/(\d+)$/) : null;
    if (m) return { mana: m[1], colors: Object.entries({ W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' }).flatMap(([c, n]) => (new RegExp(`\\{[^}]*${c}[^}]*\\}`).test(m[1]) ? [n] : [])), power: Number(m[2]), toughness: Number(m[3]) };
  }
  return null;
}

/** Ways of casting that are no alternative cost: they go together with one (702.81a, 702.133a, 702.160a). */
export const NOT_ALTERNATIVE: ReadonlySet<string> = new Set(['retrace', 'jump-start', 'prototype']);
/** Ways of casting that work from the graveyard or exile by themselves (702.34a, 702.138a, 702.143a …). */
/** Keywords a permanent gives cards in a graveyard "for its mana cost", with their names. */
const GRANTED_FROM_YARD: Record<string, string> = { escape: 'Escape', flashback: 'Flashback', 'beam me up': 'Beam me up' };
const FROM_AWAY: ReadonlySet<string> = new Set(['flashback', 'escape', 'retrace', 'disturb', 'jump-start', 'foretell', 'aftermath', 'bestow', 'beam me up']);

/**
 * 601.3, 118.9: may `seat` cast this card from where it is, apart from its own flashback and the like? An alternative
 * cost says what is paid, never where from: "you may cast this spell without paying its mana cost" works in the hand
 * (or with something else letting it be cast from there), not in the graveyard.
 */
function castableThere(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): boolean {
  const { table } = view;
  const zones = table.players[seat]?.zones;
  if (!['graveyard', 'exile', 'library'].some((z) => table.players.some((p) => p.zones[z as 'exile'].includes(iid)))) return true;
  return mayPlayNow(view, behaviourOf).some((m) => m.seat === seat && m.iids.includes(iid))
    || !!exiledWithGrant(view, behaviourOf, seat, iid) || !!playFrom(view, behaviourOf, seat, iid, 'cast')
    || (!!zones?.exile.includes(iid) && !!(table.rules as { adventures?: string[] } | null | undefined)?.adventures?.includes(iid));
}

/** "Pay life equal to its mana value rather than pay its mana cost" (118.9): the permission this card would be cast with says so. */
export function paidWithLife(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): boolean {
  const grant = mayPlayNow(view, behaviourOf).find((m) => m.seat === seat && m.iids.includes(iid)) ?? exiledWithGrant(view, behaviourOf, seat, iid);
  return !!grant?.lifeForCost;
}

/** Every permission to cast it from exile is one to cast it without paying its mana cost (a plotted card, 702.170d). */
function castOnlyFree(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): boolean {
  if (!view.table.players.some((p) => p.zones.exile.includes(iid))) return false;
  const grants = mayPlayNow(view, behaviourOf).filter((m) => m.seat === seat && m.iids.includes(iid));
  return grants.length > 0 && grants.every((m) => m.free) && !exiledWithGrant(view, behaviourOf, seat, iid);
}

/**
 * The alternative costs `seat` could cast this card with right now. `allowed`: something lets it be cast from where it
 * is that the engine doesn't see (the player's word, already asked for).
 */
export function altCosts(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, o: { allowed?: boolean } = {}): AltCost[] {
  const all = everyAltCost(view, behaviourOf, seat, iid);
  if (!all.length) return all;
  // 118.9a: a cost in life that isn't a choice leaves no room for another alternative cost.
  if (paidWithLife(view, behaviourOf, seat, iid)) return all.filter((a) => NOT_ALTERNATIVE.has(a.alt));
  // 118.9a, 702.170d: a permission to cast it without paying its mana cost, and nothing else that lets it be cast from
  // there: that already is the alternative cost.
  if (castOnlyFree(view, behaviourOf, seat, iid)) return all.filter((a) => NOT_ALTERNATIVE.has(a.alt) || FROM_AWAY.has(a.alt));
  return o.allowed || castableThere(view, behaviourOf, seat, iid) ? all : all.filter((a) => FROM_AWAY.has(a.alt));
}

function everyAltCost(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): AltCost[] {
  const card = view.table.cards[iid];
  const b = card ? behaviourOf(card.copyOf ?? card.defId) : null;
  if (!card) return [];
  // "Equal to its mana cost" off the battlefield: its front's, or its permanent half's (712.8a, 716.4).
  const ownCost = cardFront(view.table.defs[card.copyOf ?? card.defId]).manaCost ?? '';
  const out: AltCost[] = [];
  for (const a of b ? b.faces[card.faceIndex]?.abilities ?? b.faces[0].abilities : []) {
    if (a.kind === 'keyword') {
      const k = a.name.toLowerCase();
      const mana = a.param && MANA.test(a.param.trim()) ? a.param.trim() : null;
      const inYard = !!view.table.players[seat]?.zones.graveyard.includes(iid);
      const inHand = !!view.table.players[seat]?.zones.hand.includes(iid);
      const inCommand = !!view.table.players[seat]?.zones.command.includes(iid);
      // 702.152a: blitz, for this cost instead of the mana cost: haste, "when it dies, draw a card", sacrificed at the next end step.
      if (k === 'blitz' && (inHand || inCommand)) {
        const costs = mana ? [{ kind: 'mana' as const, mana }] : keywordCost(a);
        if (costs) {
          const rest = costs.filter((c) => c.kind !== 'mana');
          const m = costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || '{0}';
          out.push({ alt: 'blitz', label: `Blitz ${m}${rest.length ? ` and ${rest.map(describeCost).join(', ')}` : ''}`, mana: m, costs: rest });
        }
      }
      // 702.137a: spectacle, for this cost if an opponent lost life this turn.
      if (k === 'spectacle' && mana && (inHand || inCommand) && lostLifeThisTurn(view, seat)) out.push({ alt: 'spectacle', label: `Spectacle ${mana}`, mana, costs: [] });
      // 702.117a: surge, for this cost if you cast another spell this turn.
      if (k === 'surge' && mana && (inHand || inCommand) && castThisTurn(view, seat)) out.push({ alt: 'surge', label: `Surge ${mana}`, mana, costs: [] });
      // 702.119a: emerge, for this cost and by sacrificing a creature, whose mana value comes off the total (generic
      // mana only). Offered only with something to sacrifice; which one is chosen on the pay sheet (702.119c).
      const em = k === 'emerge' && (inHand || inCommand) ? emergeOf(a.param) : null;
      if (em && emergeChoices(view, behaviourOf, seat, em.from).length) out.push({ alt: 'emerge', label: `Emerge ${em.mana} (sacrifice a ${em.from}: its mana value comes off)`, mana: em.mana, costs: [], emergeFrom: em.from });
      // 702.133a: jump-start, cast from the graveyard for its mana cost by also discarding a card; exiled as it leaves the stack.
      if (k === 'jump-start' && inYard) out.push({ alt: 'jump-start', label: 'Jump-start (discard a card)', ofManaCost: true, mana: ownCost || '{0}', costs: [{ kind: 'discard', amount: 1, what: { quantifier: 'a', noun: 'card' } }] });
      // 702.196a: beam me up, an instant or sorcery cast from the graveyard for this cost and a creature returned to hand.
      if (k === 'beam me up' && inYard && mana && /\b(Instant|Sorcery)\b/.test(objInfo(view.table, iid)?.typeLine ?? '')) out.push({ alt: 'beam me up', label: `Beam me up ${mana}`, mana, costs: [{ kind: 'return_to_hand', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }] });
      if (k === 'overload' && mana) out.push({ alt: 'overload', label: `Overload ${mana}`, mana, costs: [] });
      if (k === 'dash' && mana) out.push({ alt: 'dash', label: `Dash ${mana}`, mana, costs: [] });
      // 702.34a: flashback, cast from the graveyard for this cost (mana, or the record's worded cost:
      // "Flashback—Sacrifice three creatures"); exiled as it leaves the stack.
      if (k === 'flashback' && inYard) {
        const costs = mana ? null : keywordCost(a);
        if (mana) out.push({ alt: 'flashback', label: `Flashback ${mana}`, mana, costs: [] });
        else if (costs) out.push({ alt: 'flashback', label: `Flashback (${costs.map(describeCost).join(', ')})`, mana: costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || '{0}', costs: costs.filter((c) => c.kind !== 'mana') });
      }
      // 702.138a: escape, cast from the graveyard for its escape cost (mana plus exiling other cards from it).
      if (k === 'escape' && inYard) {
        const costs = keywordCost(a);
        if (costs) out.push({ alt: 'escape', label: `Escape (${costs.map((c) => (c.kind === 'mana' ? c.mana : describeCost(c))).join(', ')})`, mana: costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || '{0}', costs: costs.filter((c) => c.kind !== 'mana') });
      }
      // 702.81a: retrace, cast from the graveyard for its mana cost by also discarding a land card.
      if (k === 'retrace' && inYard) out.push({ alt: 'retrace', label: 'Retrace (discard a land card)', ofManaCost: true, mana: ownCost || '{0}', costs: [{ kind: 'discard', amount: 1, what: { quantifier: 'a', noun: 'card', types: ['land'] } }] });
      // 702.185a: warp, from the hand; the permanent is exiled at the beginning of the next end step.
      if (k === 'warp' && mana && inHand) out.push({ alt: 'warp', label: `Warp ${mana}`, mana, costs: [] });
      // 702.176a: "Impending N—[cost]": it enters with N time counters and isn't a creature while it has one.
      const imp = k === 'impending' ? (a.param ?? '').match(/^(\d+)\s*[—-]\s*((?:\{[^}]+\})+)$/) : null;
      if (imp) out.push({ alt: 'impending', label: `Impending ${imp[1]} — ${imp[2]}`, mana: imp[2], costs: [] });
      // 702.148a: cleave: for this cost, the words in square brackets aren't there.
      if (k === 'cleave' && mana) out.push({ alt: 'cleave', label: `Cleave ${mana}`, mana, costs: [] });
      // 702.143a: foretold (exiled face down from the hand on an earlier turn): cast from exile for the foretell cost.
      if (k === 'foretell' && mana && card.faceDown && card.chosen?.foretoldTurn !== String(view.table.turn) && card.owner === seat && !!view.table.players[seat]?.zones.exile.includes(iid)) out.push({ alt: 'foretell', label: `Foretell ${mana} (on a later turn than it was foretold)`, mana, costs: [] });
      // 702.103a: bestow: cast as an Aura with enchant creature for this cost (mana, or the record's worded cost),
      // from the hand or command zone — from the graveyard only when the card itself says so.
      if (k === 'bestow' && (inHand || !!view.table.players[seat]?.zones.command.includes(iid) || (inYard && bestowFromGraveyard(behaviourOf, card.copyOf ?? card.defId)))) {
        const costs = mana ? [{ kind: 'mana' as const, mana }] : keywordCost(a);
        if (costs) {
          const rest = costs.filter((c) => c.kind !== 'mana');
          const m = costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || '{0}';
          out.push({ alt: 'bestow', label: `Bestow ${m}${rest.length ? ` and ${rest.map(describeCost).join(', ')}` : ''} (an Aura on target creature)`, mana: m, costs: rest });
        }
      }
      // 702.74a: evoke: cast for this cost (mana, or the record's worded cost); it is sacrificed when it enters.
      if (k === 'evoke' && !inYard) {
        const costs = mana ? [{ kind: 'mana' as const, mana }] : keywordCost(a);
        if (costs) {
          const rest = costs.filter((c) => c.kind !== 'mana');
          const m = costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || '{0}';
          out.push({ alt: 'evoke', label: `Evoke ${rest.length ? `(${[...(m === '{0}' ? [] : [m]), ...rest.map(describeCost)].join(', ')})` : m} (sacrificed when it enters)`, mana: m, costs: rest });
        }
      }
      // 702.160a: prototyped: its other mana cost, colour and size, on the stack and on the battlefield.
      const proto = k === 'prototype' && !inYard ? prototypeOf(behaviourOf, card.copyOf ?? card.defId) : null;
      if (proto) out.push({ alt: 'prototype', label: `Prototype ${proto.mana} (a ${proto.power}/${proto.toughness})`, mana: proto.mana, costs: [] });
      // 702.190a: sneak: in your declare blockers step, for this cost and returning an unblocked creature you control to its owner's hand.
      if (k === 'sneak' && mana && inHand && view.table.step === 'declare_blockers' && view.table.activeSeat === seat && !!view.overlay.combat?.attackers.some((x) => !x.blocked && view.table.cards[x.iid]?.controller === seat)) out.push({ alt: 'sneak', label: `Sneak ${mana} (return an unblocked attacker to its owner's hand; it enters tapped and attacking)`, mana, costs: [] });
      // 702.146a: disturb: cast transformed from the graveyard for this cost.
      if (k === 'disturb' && mana && inYard) out.push({ alt: 'disturb', label: `Disturb ${mana}`, mana, costs: [] });
    }
    if (a.kind === 'static' && a.effect.kind === 'alt_cost' && (a.zone ?? 'stack') === 'stack' && !a.effect.what) {
      const e = a.effect;
      if (e.condition !== undefined && evalCondition(e.condition, { table: view.table, overlay: view.overlay, controller: seat, sourceIid: iid, memory: view.overlay.memory, infoOf: charsFor(view, behaviourOf) }) !== true) continue;
      if (e.costs === 'free') { out.push({ alt: 'other', label: 'Without paying its mana cost', mana: '{0}', costs: [], own: true }); continue; }
      const mana = e.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || '{0}';
      const rest = e.costs.filter((c) => c.kind !== 'mana');
      out.push({ alt: 'other', label: `For ${mana}${rest.length ? ` and ${rest.map(describeCost).join(', ')}` : ''}`, mana, costs: rest, own: true });
    }
  }
  // "Each nonland card in your graveyard has escape. The escape cost is equal to the card's mana cost plus …"
  // (a permanent's static ability gives cards in its controller's graveyard a keyword to cast them with).
  if (view.table.players[seat]?.zones.graveyard.includes(iid) && ownCost) {
    const me = objInfo(view.table, iid);
    for (const s of liveStatics(view, behaviourOf)) {
      const e = s.effect;
      if (e.kind !== 'grant_all' || e.what.zone !== 'graveyard' || s.controller !== seat || !me) continue;
      // 702.81a: "permanent cards in your graveyard have retrace" (Six, an emblem of Wrenn and Six): as with printed retrace,
      // for its mana cost and discarding a land card besides. (110.4a: a permanent card is no instant or sorcery.)
      const retrace = e.keywords.some((k) => k.toLowerCase() === 'retrace');
      if (e.keywordCost !== 'its_mana_cost' && !retrace) continue;
      if (e.what.noun === 'permanent' && /\b(Instant|Sorcery)\b/.test(me.typeLine.split(' — ')[0])) continue;
      if (fitsObject({ ...e.what, quantifier: 'a', zone: undefined, controller: undefined, owner: undefined, noun: undefined }, me, { controller: seat, sourceIid: s.sourceIid }) !== true) continue;
      const from = publicName(view.table, s.sourceIid, 'an effect');
      const rest = e.keywordExtraCosts ?? [];
      for (const k of e.keywords.map((x) => x.toLowerCase())) {
        if (k === 'retrace' && !out.some((o) => o.alt === k)) out.push({ alt: k, label: `Retrace (discard a land card) (${from})`, ofManaCost: true, mana: ownCost, costs: [{ kind: 'discard', amount: 1, what: { quantifier: 'a', noun: 'card', types: ['land'] } }] });
        if (!GRANTED_FROM_YARD[k] || (k === 'beam me up' && !/\b(Instant|Sorcery)\b/.test(me.typeLine.split(' — ')[0])) || e.keywordCost !== 'its_mana_cost' || out.some((o) => o.alt === k)) continue;
        out.push({ alt: k as AltCost['alt'], label: `${GRANTED_FROM_YARD[k]} ${ownCost}${rest.length ? `, ${rest.map(describeCost).join(', ')}` : ''} (${from})`, ofManaCost: true, mana: ownCost, costs: rest });
      }
    }
  }
  // "[Some] cards in your hand have warp [cost]" (a permanent's static ability gives the keyword to cards in its
  // controller's hand, 113.6): each covered card may be cast for that cost, exactly as with printed warp
  // (702.185a). Judged on the card as it is in the hand (its types, its colours).
  if (view.table.players[seat]?.zones.hand.includes(iid)) {
    const me = objInfo(view.table, iid);
    for (const s of me ? liveStatics(view, behaviourOf) : []) {
      const e = s.effect;
      if (e.kind !== 'grant_all' || e.what.zone !== 'hand' || s.controller !== seat || !e.abilities?.length) continue;
      if (fitsObject({ ...e.what, quantifier: 'a', zone: undefined, controller: undefined, owner: undefined, noun: undefined }, me!, { controller: seat, sourceIid: s.sourceIid }) !== true) continue;
      const from = publicName(view.table, s.sourceIid, 'an effect');
      for (const a of e.abilities) {
        const mana = a.kind === 'keyword' && a.name.toLowerCase() === 'warp' && a.param && MANA.test(a.param.trim()) ? a.param.trim() : null;
        if (mana && !out.some((o) => o.alt === 'warp' && o.mana === mana)) out.push({ alt: 'warp', label: `Warp ${mana} (${from})`, mana, costs: [] });
      }
    }
  }
  // 702.152a with 601.3e: "each creature spell you cast with mana value 4 or greater has blitz; the blitz cost is equal to
  // its mana cost": the card in the hand (or command zone) is judged as the spell it would be.
  if (ownCost && (view.table.players[seat]?.zones.hand.includes(iid) || view.table.players[seat]?.zones.command.includes(iid))) {
    const me = objInfo(view.table, iid);
    for (const s of me ? liveStatics(view, behaviourOf) : []) {
      const e = s.effect;
      if (e.kind !== 'grant_all' || e.what.noun !== 'spell' || e.keywordCost !== 'its_mana_cost' || s.controller !== seat || !e.keywords.some((k) => k.toLowerCase() === 'blitz')) continue;
      if (fitsObject({ ...e.what, quantifier: 'a', zone: undefined, controller: undefined, owner: undefined, noun: undefined }, me!, { controller: seat, sourceIid: s.sourceIid }) !== true) continue;
      if (out.some((o) => o.alt === 'blitz' && o.mana === ownCost)) continue;
      const from = publicName(view.table, s.sourceIid, 'an effect');
      out.push({ alt: 'blitz', label: `Blitz ${ownCost} (${from})`, ofManaCost: true, mana: ownCost, costs: [] });
    }
  }
  // 118.9: "you may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast" (a permanent gives its controller's spells the cost).
  if (!view.table.players[seat]?.zones.battlefield.includes(iid)) for (const g of grantedAltCosts(view, behaviourOf, seat, iid)) {
    if (g.costs === 'free') continue;
    const mana = g.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || '{0}';
    const rest = g.costs.filter((c) => c.kind !== 'mana');
    out.push({ alt: 'other', label: `For ${mana}${rest.length ? ` and ${rest.map(describeCost).join(', ')}` : ''} (${g.source})`, mana, costs: rest });
  }
  // "You may cast spells from your hand without paying their mana costs" (a permanent's standing permission).
  const free = freeCast(view, behaviourOf, seat, iid);
  if (free) out.push({ alt: 'other', label: `Without paying its mana cost (${free.source}${free.oncePerTurn ? ', once each turn' : ''})`, mana: '{0}', costs: [] });
  return out;
}

/** 702.96b: an overloaded spell's "target" is "each" (it has no targets). */
export function overloaded(effects: Effect[]): Effect[] {
  const swap = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.map(swap);
    if (!o || typeof o !== 'object') return o;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) out[k] = v;
    const spec = out as Partial<ObjectSpec>;
    if (spec.quantifier === 'target' || spec.quantifier === 'up_to_target' || spec.quantifier === 'any_number_target') { spec.quantifier = 'each'; delete spec.count; delete spec.min; }
    for (const [k, v] of Object.entries(out)) if (v && typeof v === 'object') out[k] = swap(v);
    return out;
  };
  return swap(effects) as Effect[];
}

/**
 * Why `seat` can't cast this card with the way of casting `alt` right now, as a player would say it ("free only
 * while you control a commander", "only from your graveyard"); null when the engine can't say more.
 */
export function altCostWhyNot(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, alt: string): string | null {
  const card = view.table.cards[iid];
  const b = card ? behaviourOf(card.copyOf ?? card.defId) : null;
  if (!card || !b) return null;
  const zones = view.table.players[seat]?.zones;
  const abilities = b.faces[card.faceIndex]?.abilities ?? b.faces[0].abilities;
  if (alt === 'other') {
    const own = abilities.find((a) => a.kind === 'static' && a.effect.kind === 'alt_cost' && (a.zone ?? 'stack') === 'stack' && !a.effect.what);
    const e = own?.kind === 'static' && own.effect.kind === 'alt_cost' ? own.effect : undefined;
    if (e?.condition !== undefined) return `${e.costs === 'free' ? 'free' : 'that cost'} only while ${conditionWords(e.condition)}`;
    return null;
  }
  const kw = abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === alt);
  if (!kw) return `it has no ${alt}`;
  const fromYard = ['flashback', 'escape', 'retrace', 'disturb', 'jump-start', 'beam me up'];
  if (fromYard.includes(alt) && !zones?.graveyard.includes(iid)) return `${alt} works only from your graveyard`;
  if ((alt === 'warp' || alt === 'sneak') && !zones?.hand.includes(iid)) return `${alt} works only from your hand`;
  if (alt === 'blitz' && !zones?.hand.includes(iid) && !zones?.command.includes(iid)) return 'blitz works only from your hand or the command zone';
  if (alt === 'emerge' && !zones?.hand.includes(iid) && !zones?.command.includes(iid)) return 'emerge works only from your hand';
  if (alt === 'emerge') return `emerge needs a ${emergeOf(kw.kind === 'keyword' ? kw.param : undefined)?.from ?? 'creature'} of yours to sacrifice`;
  if (alt === 'spectacle') return 'spectacle only after an opponent lost life this turn';
  if (alt === 'surge') return 'surge only after you cast another spell this turn';
  if (alt === 'sneak') return 'sneak only in your declare blockers step, with an unblocked attacker to return';
  if (alt === 'foretell') return card.faceDown ? 'only on a later turn than the one it was foretold' : 'it has to be foretold first (exiled face down from your hand)';
  if (alt === 'miracle') return 'miracle is offered as you draw it, if it is the first card you draw in the turn (702.94a)';
  return null;
}
