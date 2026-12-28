/**
 * Auto-pass, phase 1 (docs/AUTO_PASS_DESIGN.md §2.3, defaults only): could this player usefully
 * act now, as far as the catalog knows? It errs toward yes: a false yes costs one tap, a false no
 * costs a lost response. The engine passes for a player only when the answer is a sure no.
 *
 * A player can act when any of these holds:
 *   - a card in hand or in the command zone is an instant, has flash, or is given flash
 *   - a card in hand has an ability that works from the hand (cycling, channel, ninjutsu…)
 *   - a permanent they control has a non-mana activated ability without a sorcery-speed limit
 *     (and, when it costs {T}, the permanent is untapped)
 *   - a card in their graveyard has flashback or an ability that works from there
 *   - a face-down permanent they control can be turned face up (116.2b: any time they have priority)
 *   - a card they may play from exile (foretold, exiled "you may play it") or from the top of their
 *     library (a standing permission) is an instant or has flash; any half of a card counts
 *   - a card or ability the engine can't read could be any of the above
 * Mana isn't counted (pools aren't tracked): having the card is enough.
 */
import { loyaltyAnyTime } from './timing';
import type { SeatId } from '@/game/types';
import type { Ability, CardBehaviour } from '../behaviour/types';
import { hasFlash } from './timing';
import { abilitiesNow } from './abilitiesNow';
import { altCosts } from './altCosts';
import { charsFor, summoningSick } from './characteristics';
import { activatesAsThoughHaste, cantTurnFaceUp, exiledWithGrant, mayPlayFrom, mayPlayNow } from './restrictions';
import { faceUpCost } from './faceDown';
import { costTotal, parseCost, poolTotal, type ManaPool } from './mana';
import type { BehaviourOf, EngineView } from './run';
import { spellCost } from './costs';
import { liveStatics } from './statics';
import { isPrepared, prepareSpellOf } from './prepared';

const FROM_HAND = new Set(['cycling', 'channel', 'ninjutsu', 'commander ninjutsu', 'sneak', 'forecast', 'transfigure', 'bloodrush', 'plainscycling', 'islandcycling', 'swampcycling', 'mountaincycling', 'forestcycling', 'landcycling', 'basic landcycling', 'typecycling', 'wizardcycling', 'slivercycling']);
const FROM_GRAVEYARD = new Set(['flashback', 'jump-start', 'retrace', 'aftermath', 'scavenge', 'embalm', 'eternalize', 'encore', 'unearth', 'escape', 'disturb', 'beam me up']);

/** An ability the engine couldn't read that looks like "cost: effect" (it might be activatable). */
export const unreadActivated = (a: Ability) => a.kind === 'unparsed' && /^[^"“]*?:\s/.test(a.text) && !/^(When|Whenever|At)\b/.test(a.text);

function abilitiesOf(b: CardBehaviour | null, face: number): Ability[] {
  return b?.faces[face]?.abilities ?? b?.faces[0]?.abilities ?? [];
}

/** A way to cast this graveyard card that something gave it (702.138a escape, 702.34a flashback, 702.81a retrace …), or a permission to. */
const castFromYard = (view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): boolean =>
  altCosts(view, behaviourOf, seat, iid).some((a) => FROM_GRAVEYARD.has(a.alt)) || mayPlayNow(view, behaviourOf).some((m) => m.seat === seat && m.iids.includes(iid));

/**
 * `publicOnly`: only what every player can see (the table, graveyards, command zones): the hand is not
 * looked at, so a stop decided this way tells nobody what the hand holds (AUTO_PASS_DESIGN §5.1).
 */
export function canAct(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, opts: { publicOnly?: boolean } = {}): boolean {
  const { table } = view;
  const me = table.players[seat];
  if (!me || me.lost) return false;
  const bOf = (iid: string) => {
    const c = table.cards[iid];
    return c ? behaviourOf(c.copyOf ?? c.defId) : null;
  };
  // Every half or face of the card (an instant Adventure on a creature card, a split card's other half).
  const front = (iid: string) => (table.defs[table.cards[iid]?.defId]?.typeLine ?? '').split(' // ').map((h) => h.split(' — ')[0]).join(' ');
  const atInstantSpeed = (iid: string) => /\bInstant\b/.test(front(iid)) || hasFlash(view, behaviourOf, seat, iid);
  let charsMemo: ReturnType<typeof charsFor> | null = null;
  const chars = () => (charsMemo ??= charsFor(view, behaviourOf));

  for (const iid of [...(opts.publicOnly ? [] : me.zones.hand), ...me.zones.command]) {
    if (atInstantSpeed(iid)) return true;
    const abilities = abilitiesOf(bOf(iid), 0);
    if (abilities.some((a) => (a.kind === 'keyword' && FROM_HAND.has(a.name.toLowerCase())) || (a.kind === 'activated' && a.zone === 'hand'))) return true;
    // Commanders in the command zone count only for instant speed (above).
  }
  for (const iid of me.zones.graveyard) {
    if (/\bInstant\b/.test(front(iid)) && castFromYard(view, behaviourOf, seat, iid)) return true;
    const abilities = abilitiesOf(bOf(iid), 0);
    if (abilities.some((a) => (a.kind === 'keyword' && FROM_GRAVEYARD.has(a.name.toLowerCase())) || (a.kind === 'activated' && a.zone === 'graveyard' && a.timing !== 'sorcery'))) return true;
  }
  // Cards this player may play from exile: foretold (702.143a), "you may play that card" (an earlier effect or a
  // permanent's standing permission), a static "cast from exile"; and the top of the library under a permission.
  for (const p of table.players) {
    for (const iid of p.zones.exile) {
      const c = table.cards[iid];
      if (!c) continue;
      const foretold = p.seat === seat && c.faceDown && abilitiesOf(bOf(iid), 0).some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'foretell');
      const granted = mayPlayNow(view, behaviourOf).some((m) => m.seat === seat && m.iids.includes(iid)) || !!exiledWithGrant(view, behaviourOf, seat, iid) || (p.seat === seat && mayPlayFrom(view, behaviourOf, seat, iid, 'cast'));
      if ((foretold || granted) && atInstantSpeed(iid)) return true;
    }
  }
  const top = me.zones.library[0];
  if (top && table.cards[top] && mayPlayFrom(view, behaviourOf, seat, top, 'cast') && atInstantSpeed(top)) return true;
  for (const p of table.players) {
    for (const iid of p.zones.battlefield) {
      const c = table.cards[iid];
      if (!c || c.controller !== seat) continue;
      // 723.3c: prepared, with an instant to cast.
      if (isPrepared(c) && !c.faceDown && /^Instant\b/.test(prepareSpellOf(table.defs[c.copyOf ?? c.defId])?.typeLine ?? '')) return true;
      // 116.2b, 702.37e: a face-down permanent with a way to be turned face up.
      if (c.faceDown && faceUpCost(table, behaviourOf, iid, view.overlay.castOf?.[iid]?.faceDown) && !cantTurnFaceUp(view, behaviourOf, iid)) return true;
      for (const { ability: a } of abilitiesNow(view, behaviourOf, iid)) {
        if (unreadActivated(a)) return true;
        if (a.kind !== 'activated' || a.isManaAbility || a.timing === 'sorcery') continue;
        if ((a.zone ?? 'battlefield') !== 'battlefield') continue;
        if (a.costs.some((x) => x.kind === 'loyalty') && !loyaltyAnyTime(view, behaviourOf, seat, iid)) continue; // 606.3: sorcery speed, unless a static lifts it
        if (a.costs.some((x) => x.kind === 'tap') && c.tapped) continue;
        // 302.6: a summoning-sick creature can't pay {T} or {Q}.
        if (a.costs.some((x) => x.kind === 'tap' || x.kind === 'untap') && summoningSick(view, chars(), iid) && !activatesAsThoughHaste(view, behaviourOf, iid)) continue;
        return true;
      }
    }
  }
  return false;
}

/** Ways to cast a card for less mana than it says: its cost alone doesn't tell. */
const CHEAPER = new Set(['convoke', 'delve', 'affinity', 'improvise', 'evoke', 'emerge', 'offering', 'spectacle', 'surge', 'cleave', 'foretell', 'blitz', 'dash']);

/**
 * The computer's own question (pass level 'computer'): is there something at instant speed it could really do now?
 * Narrower than `canAct` (no stop is better than one with nothing in it: each costs an engine step on the phone):
 *   - a card in hand (or a commander) at instant speed it may have the mana for, or a card that can be cheaper than it says;
 *   - an instant with flashback and the like, a card it may play from exile or the top of its library, at instant speed;
 *   - an ability on the battlefield it has the mana for, sacrifice outlets that make mana included, while it has
 *     something to feed them.
 * Mana is counted as the most its untapped permanents could make, so it errs toward yes. What the computer never uses
 * (cycling, turning a card up, an ability the engine can't read) doesn't count.
 */
export function canRespond(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, snap: { pool?: Record<string, ManaPool> } = {}): boolean {
  const { table } = view;
  const me = table.players[seat];
  if (!me || me.lost) return false;
  const bOf = (iid: string) => { const c = table.cards[iid]; return c ? behaviourOf(c.copyOf ?? c.defId) : null; };
  const mine = table.players.flatMap((p) => p.zones.battlefield).filter((i) => table.cards[i]?.controller === seat);
  let charsMemo: ReturnType<typeof charsFor> | null = null;
  const chars = () => (charsMemo ??= charsFor(view, behaviourOf));
  let bound: number | null = null;
  const mana = () => {
    if (bound !== null) return bound;
    bound = poolTotal(snap.pool?.[String(seat)]);
    for (const i of mine) {
      const c = table.cards[i];
      if (c.tapped) continue;
      let most = 0;
      for (const { ability: a } of abilitiesNow(view, behaviourOf, i)) if (a.kind === 'activated' && a.isManaAbility) for (const e of a.effects) if (e.kind === 'add_mana') most = Math.max(most, typeof e.amount === 'number' ? e.amount : e.amount !== undefined ? 9 : e.choice ? 1 : Math.max(1, e.produces.reduce((n, p) => n + (p.match(/\{/g)?.length ?? 0), 0)));
      // (A land whose mana is given by something else, "lands you control have …".)
      bound += most || (/\bLand\b/.test(chars()(i)?.typeLine ?? '') ? 1 : 0);
    }
    return bound;
  };
  const front = (iid: string) => (table.defs[table.cards[iid]?.defId]?.typeLine ?? '').split(' // ').map((h) => h.split(' — ')[0]).join(' ');
  const quick = (iid: string) => /\bInstant\b/.test(front(iid)) || hasFlash(view, behaviourOf, seat, iid);
  // (The least of its halves: "Fire // Ice" is worth 4 together.)
  const payable = (iid: string) => {
    const def = table.defs[table.cards[iid]?.defId];
    const costs = (def?.manaCost ?? '').split(' // ').filter(Boolean).map((c) => costTotal(parseCost(c)));
    if (!costs.length || Math.min(...costs) <= mana()) return true;
    // 601.2f: something on the table makes it cost less ("creature spells with power 4 or greater cost {2} less").
    if (liveStatics(view, behaviourOf).some((s) => s.effect.kind === 'cost_change' && s.effect.delta.startsWith('-')) && (spellCost(view, behaviourOf, seat, iid)?.total ?? 0) <= mana()) return true;
    return abilitiesOf(bOf(iid), 0).some((a) => (a.kind === 'static' && a.zone === 'stack') || (a.kind === 'keyword' && CHEAPER.has(a.name.toLowerCase())));
  };
  for (const iid of [...me.zones.hand, ...me.zones.command]) if (table.cards[iid] && quick(iid) && payable(iid)) return true;
  for (const iid of me.zones.graveyard) if (/\bInstant\b/.test(front(iid)) && (abilitiesOf(bOf(iid), 0).some((a) => a.kind === 'keyword' && FROM_GRAVEYARD.has(a.name.toLowerCase())) || castFromYard(view, behaviourOf, seat, iid))) return true;
  for (const p of table.players) for (const iid of p.zones.exile) if (table.cards[iid] && (mayPlayNow(view, behaviourOf).some((m) => m.seat === seat && m.iids.includes(iid)) || !!exiledWithGrant(view, behaviourOf, seat, iid)) && quick(iid)) return true;
  const top = me.zones.library[0];
  if (top && table.cards[top] && mayPlayFrom(view, behaviourOf, seat, top, 'cast') && quick(top)) return true;
  for (const iid of mine) {
    const c = table.cards[iid];
    for (const { ability: a } of abilitiesNow(view, behaviourOf, iid)) {
      if (a.kind !== 'activated' || a.timing === 'sorcery' || (a.zone ?? 'battlefield') !== 'battlefield') continue;
      const taps = a.costs.some((x) => x.kind === 'tap');
      if (taps && c.tapped) continue;
      if (a.costs.some((x) => x.kind === 'loyalty') && !loyaltyAnyTime(view, behaviourOf, seat, iid)) continue;
      const feeds = a.costs.flatMap((x) => (x.kind === 'sacrifice' && x.what.quantifier !== 'this' ? [x.what] : []));
      if (a.isManaAbility && !feeds.length) continue;
      if (costTotal(parseCost(a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join(''))) > mana()) continue;
      const type = (w: { types?: string[]; anyTypes?: string[] }) => { const t = [...(w.types ?? []), ...(w.anyTypes ?? [])]; return (i: string) => !t.length || t.some((y) => new RegExp(`\\b${y}\\b`, 'i').test(chars()(i)?.typeLine ?? '')); };
      if (feeds.some((w) => !mine.some(type(w)))) continue;
      if (taps && summoningSick(view, chars(), iid) && !activatesAsThoughHaste(view, behaviourOf, iid)) continue;
      return true;
    }
  }
  return false;
}
