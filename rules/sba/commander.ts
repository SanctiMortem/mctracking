/**
 * Commander state-based actions as PROPOSALS (docs/RULES_ENGINE_PLAN.md §6).
 *
 * The table is manual: players move their own cards, like paper. This module
 * only looks at a `TableState` and says "by the rules, this should happen
 * now", with the rule number and, where the current event types can express
 * it, the events that would do it. It never changes the state; a caller
 * (the board UI, or the table server) decides whether to show a hint, ask
 * the players, or apply the events.
 *
 * Checked (rule 704.5 / 704.6, Comprehensive Rules 2026-11-06):
 *   704.5a  0 or less life                       → player loses
 *   704.5c  10 or more poison counters           → player loses
 *   704.6c  21+ combat damage from one commander → player loses (needs a ledger, see below)
 *   704.5f  creature with toughness 0 or less    → owner's graveyard (only when toughness is known)
 *   704.5i  planeswalker with 0 loyalty          → owner's graveyard (needs `previous`, see below)
 *   704.5k  world rule                           → all but the newest world permanent go (needs the overlay's entry order)
 *   704.5j  legend rule                          → controller keeps one (a choice, so no events)
 *   704.5q  +1/+1 and -1/-1 counters annihilate  → remove N of each
 *   704.6d  commander in graveyard or exile      → owner MAY put it in the command zone
 *
 * What `TableState` can't tell us yet (each is a gap for a real engine):
 *   - Commander damage by source: not in TableState. Pass `commanderDamage`
 *     (the tracker already records it in `match_events`).
 *   - Who has already lost: no `eliminated` flag and no concede event. Pass `eliminated`.
 *   - Which cards are commanders: not marked on the card. Derived from the
 *     command zone plus `commanderCasts`; pass `commanderDefIds` to be exact.
 *   - Toughness of real cards: `CardDef.power/toughness` is only filled for
 *     tokens today (Phase 2 adds them to `cards`), and no continuous effects
 *     (anthems, -X/-X until end of turn) are known, so 704.5f uses printed
 *     toughness plus counters and is skipped when that isn't a plain number.
 *   - Zero loyalty: `game/core` deletes a counter when it reaches 0, so a
 *     planeswalker at 0 loyalty looks like one with no counters placed yet.
 *     704.5i fires only when `previous` shows it had loyalty.
 *   - Damage marked on creatures (704.5g/h), "drew from an empty library"
 *     (704.5b): no damage and no failed-draw record in the state.
 *   - Copies of spells, world rule, sagas, battles, roles, speed (704.5e,k,s–aa): not modelled.
 * Tokens outside the battlefield (704.5d) never happen: `game/core` deletes them as they leave.
 */
import { currentPT, type RulesOverlay } from '../state/overlay';
import type { CardDef, CardInstance, SeatId, TableEvent, TableState } from '@/game/types';
import { permanentQualities, qualityHit, qualityWords } from '../engine/protection';
import { faceDownName, publicName } from '@/game/faceDown';
import { defManaValue, ownTypeLine } from '../engine/halves';
import { CAME_OFF } from '../engine/onPlayer';

/** Commander identity across zone changes: the owner's seat plus the card definition. */
export type CommanderKey = `${number}:${string}`;

export function commanderKey(owner: SeatId, defId: string): CommanderKey {
  return `${owner}:${defId}`;
}

/** Combat damage each player has taken from each commander, over the whole game. */
export type CommanderDamageLedger = Record<SeatId, Record<CommanderKey, number>>;

export interface SbaOptions {
  commanderDamage?: CommanderDamageLedger;
  /** Seats that have already lost or conceded; they get no proposals. */
  eliminated?: SeatId[];
  /** Commander card definitions per seat; derived from the state when omitted. */
  commanderDefIds?: Record<SeatId, string[]>;
  /**
   * The state at the previous check. With it, 704.6d only proposes commanders
   * that reached the graveyard or exile since then (as the rule says); without
   * it, every commander sitting there is proposed.
   */
  previous?: TableState;
  /** Damage and power/toughness changes the rules engine tracks (rules/state/overlay.ts). */
  overlay?: RulesOverlay;
  /** Keywords a permanent has now; indestructible stops 704.5g/h (not 704.5f). */
  keywordsOf?: (iid: string) => string[];
  /** Toughness now, after layers (rules/engine/characteristics.ts). */
  toughnessOf?: (iid: string) => number | null;
  /** Type line now, after layers (a non-legendary token copy of a legend, 707.9b); printed when omitted. */
  typeLineOf?: (iid: string) => string | null;
  /** Colours and mana value now, after copies, faces and layers (702.16c: protection from a colour an Aura was given); printed when omitted. */
  qualityOf?: (iid: string) => { colors: string[]; manaValue?: number } | null;
  /** Name now, after copy and renaming effects (201.2a: the legend rule compares current names); printed when omitted. */
  nameOf?: (iid: string) => string | null | undefined;
  /** Check 704.5m (an Aura attached to nothing goes to the graveyard): the rules engine attaches Auras. */
  auras?: boolean;
  /**
   * Why an Aura or Equipment can no longer be attached to its host (303.4c: the host stopped being what
   * the Aura can enchant; 301.5c: the equipped permanent isn't a creature), or null while it's legal.
   */
  attachmentIllegal?: (iid: string, host: string) => string | null;
  /** The same for an Aura on a player (303.4), who isn't a permanent: why it can't stay on them, and what becomes of it. */
  offPlayer?: (iid: string, seat: SeatId) => { why: string; to: 'graveyard' | 'unattach'; rule: string } | null;
  /** "The legend rule doesn't apply to …": permanents 704.5j leaves alone. */
  legendRuleOff?: (iid: string) => boolean;
}

interface Base {
  /** Comprehensive Rules number, e.g. "704.5a". */
  rule: string;
  /** Plain-language reason, for a hint or a log line. */
  reason: string;
  /** Events that would carry it out with today's TableEvent types; null when there's no such event or it needs a choice. */
  events: TableEvent[] | null;
  /** True when a player may decline (704.6d). */
  optional: boolean;
}

export type SbaProposal =
  | (Base & { kind: 'player_loses'; seat: SeatId; cause: 'life' | 'poison' | 'commander_damage' | 'empty_library'; commander?: CommanderKey })
  | (Base & { kind: 'to_graveyard'; iid: string; owner: SeatId; cause: 'zero_toughness' | 'zero_loyalty' | 'lethal_damage' | 'deathtouch' | 'unattached_aura' | 'world_rule' })
  /** 704.5n: an Equipment or Fortification attached to something it can't be attached to becomes unattached. */
  | (Base & { kind: 'unattach'; iid: string })
  | (Base & { kind: 'legend_rule'; controller: SeatId; name: string; iids: string[] })
  | (Base & { kind: 'annihilate_counters'; iid: string; amount: number })
  | (Base & { kind: 'commander_to_command_zone'; iid: string; owner: SeatId; from: 'graveyard' | 'exile' });

export const POISON_LIMIT = 10;
export const COMMANDER_DAMAGE_LIMIT = 21;

// ─── Card characteristics as the table knows them ─────────────────────────────

/**
 * What the permanent is for the checks: the face currently up (faces[faceIndex] when the card has
 * faces). Face down it's a 2/2 creature with no name and no types (708.2a) — still a creature, so
 * 704.5f/g/h apply to it — and it's named only "Face-down creature N" (708: nobody else reads what it is).
 */
function visible(state: TableState, card: CardInstance, def: CardDef): { name: string; typeLine: string } {
  if (card.faceDown) return { name: faceDownName(state, card.iid) ?? 'A face-down creature', typeLine: 'Creature' };
  const face = def.faces?.[card.faceIndex];
  return { name: publicName(state, card.iid, def.name), typeLine: face?.typeLine ?? ownTypeLine(def) };
}

/** A pattern per card type asked for (every permanent is asked about several of them at each check). */
const typeWords = new Map<string, RegExp>();
function isType(typeLine: string, type: string): boolean {
  // Only the part before the dash holds card types and supertypes.
  let word = typeWords.get(type);
  if (!word) { word = new RegExp(`\\b${type}\\b`); typeWords.set(type, word); }
  return word.test(typeLine.split(/ — | - /)[0]);
}

/** Printed toughness plus +1/+1 and -1/-1 counters; null when unknown or not a plain number ("*", "1+*"). */
export function knownToughness(card: CardInstance, def: CardDef): number | null {
  // 708.2a: face down it's a 2/2, whatever the card is.
  if (card.faceDown) return 2 + (card.counters['+1/+1'] ?? 0) - (card.counters['-1/-1'] ?? 0);
  // Back faces carry their own P/T, which CardFace doesn't store yet.
  if (card.faceIndex !== 0 || def.toughness == null || !/^-?\d+$/.test(def.toughness.trim())) return null;
  return Number(def.toughness) + (card.counters['+1/+1'] ?? 0) - (card.counters['-1/-1'] ?? 0);
}

/**
 * Commander definitions per seat: the cards it owns in the command zone plus
 * any it has cast from there. A commander moved out by hand without being
 * cast, while no copy is left in the command zone, is missed — pass
 * `commanderDefIds` when you know them.
 */
export function deriveCommanderDefIds(state: TableState): Record<SeatId, string[]> {
  const out: Record<SeatId, string[]> = {};
  // (Looked up once for all players: with hundreds of tokens this list is most of the check.)
  const marked: TableState['cards'][string][] = [];
  for (const iid in state.cards) { const c = state.cards[iid]; if (c.commander && !c.isToken) marked.push(c); }
  for (const p of state.players) {
    const ids = new Set(Object.keys(p.commanderCasts));
    for (const iid of p.zones.command) {
      const c = state.cards[iid];
      if (c && c.owner === p.seat && !c.isToken) ids.add(c.defId);
    }
    // The cards the table marked as commanders when it was made, wherever they are now (a commander
    // spell that was countered never reached the battlefield and isn't in the command zone any more).
    for (const c of marked) if (c.owner === p.seat) ids.add(c.defId);
    out[p.seat] = [...ids];
  }
  return out;
}

// ─── The check ────────────────────────────────────────────────────────────────

export function checkCommanderStateBasedActions(state: TableState, options: SbaOptions = {}): SbaProposal[] {
  const out: SbaProposal[] = [];
  const gone = new Set(options.eliminated ?? []);
  const live = state.players.filter((p) => !gone.has(p.seat) && !p.lost);
  // A player who loses for two reasons at once (0 life and 10 poison) still leaves the game once.
  const losing = new Set<SeatId>();
  const loses = (seat: SeatId, reason: 'life' | 'poison' | 'commander_damage' | 'empty_library'): TableEvent[] => {
    if (losing.has(seat)) return [];
    losing.add(seat);
    return [{ type: 'player_lost', seat, reason }];
  };

  // Players: 704.5a, 704.5c, 704.6c. One proposal per cause, all checked at once (704.3).
  for (const p of live) {
    if (p.life <= 0) {
      out.push({
        kind: 'player_loses', seat: p.seat, cause: 'life', rule: '704.5a',
        reason: `${p.name} has ${p.life} life`, events: loses(p.seat, 'life'), optional: false,
      });
    }
    if (p.poison >= POISON_LIMIT) {
      out.push({
        kind: 'player_loses', seat: p.seat, cause: 'poison', rule: '704.5c',
        reason: `${p.name} has ${p.poison} poison counters`, events: loses(p.seat, 'poison'), optional: false,
      });
    }
    const taken = options.commanderDamage?.[p.seat] ?? {};
    for (const [key, amount] of Object.entries(taken) as [CommanderKey, number][]) {
      if (amount < COMMANDER_DAMAGE_LIMIT) continue;
      const [ownerSeat, defId] = splitKey(key);
      const commanderName = state.defs[defId]?.name ?? 'a commander';
      const ownerName = state.players[ownerSeat]?.name;
      out.push({
        kind: 'player_loses', seat: p.seat, cause: 'commander_damage', commander: key, rule: '704.6c',
        reason: `${p.name} has taken ${amount} combat damage from ${commanderName}${ownerName ? ` (${ownerName})` : ''}`,
        events: loses(p.seat, 'commander_damage'), optional: false,
      });
    }
    // 704.5b: tried to draw from an empty library since the last check.
    const failed = p.failedDraws ?? 0;
    if (failed > (options.previous?.players[p.seat]?.failedDraws ?? 0)) {
      out.push({
        kind: 'player_loses', seat: p.seat, cause: 'empty_library', rule: '704.5b',
        reason: `${p.name} tried to draw from an empty library`, events: loses(p.seat, 'empty_library'), optional: false,
      });
    }
  }

  const onField = new Set(state.players.flatMap((p) => p.zones.battlefield));
  // Permanents on the battlefield of players still in the game.
  const legends = new Map<string, string[]>();
  const worlds: string[] = [];
  const roles = new Map<string, string[]>();
  for (const p of live) {
    for (const iid of p.zones.battlefield) {
      const card = state.cards[iid];
      const def = card && state.defs[card.copyOf ?? card.defId];
      if (!card || !def) continue;
      const face = visible(state, card, def);
      // What it is now, after layers: every check below asks that, not the printed line (a planeswalker that is a land, an Aura that isn't one).
      const typeLine = options.typeLineOf?.(iid) ?? face.typeLine;
      // (702.103f: one that is bestowed comes off and is a creature again; it doesn't go to the graveyard.)
      const isAura = /\bAura\b/.test(typeLine.split(' — ')[1] ?? '') && !card.chosen?.bestowed;

      // 704.5q happens even to face-down permanents.
      const plus = card.counters['+1/+1'] ?? 0;
      const minus = card.counters['-1/-1'] ?? 0;
      if (plus > 0 && minus > 0) {
        const n = Math.min(plus, minus);
        out.push({
          kind: 'annihilate_counters', iid, amount: n, rule: '704.5q',
          reason: `${face.name} has both +1/+1 and -1/-1 counters`,
          events: [
            { type: 'counter', seat: card.controller, iid, kind: '+1/+1', delta: -n },
            { type: 'counter', seat: card.controller, iid, kind: '-1/-1', delta: -n },
          ],
          optional: false,
        });
      }
      // 702.103f: a bestowed Aura that is unattached, or whose creature is gone, stops being bestowed: it stays, a creature again.
      if (options.auras && card.chosen?.bestowed && (!card.attachedTo || !onField.has(card.attachedTo))) {
        out.push({
          kind: 'unattach', iid, rule: '702.103f', reason: `${face.name} is no longer bestowed: it is a creature again`,
          events: [...(card.attachedTo ? [{ type: 'attach' as const, seat: card.controller, iid, to: null }] : []), { type: 'choose', seat: card.controller, iid, key: 'bestowed', value: null }],
          optional: false,
        });
      }
      // 704.5m: an Aura attached to nothing (or to something no longer on the battlefield).
      // (An Aura attached to a player, 303.4: remembered as its chosen player; it stays while that player is in the game.)
      const onPlayer = !card.attachedTo && card.chosen?.player !== undefined && !!state.players[Number(card.chosen.player)] && !state.players[Number(card.chosen.player)].lost;
      if (options.auras && !onPlayer && isAura && (!card.attachedTo || !onField.has(card.attachedTo))) {
        out.push({
          kind: 'to_graveyard', iid, owner: card.owner, cause: 'unattached_aura', rule: '704.5m',
          reason: `${face.name} isn't attached to anything`,
          events: [{ type: 'move', seat: card.owner, iids: [iid], to: 'graveyard' }],
          optional: false,
        });
      }

      // The same for one on a player: protection the player has (702.16c), what it enchants (303.4c), an Aura no longer (704.5p).
      const off = options.auras && onPlayer ? options.offPlayer?.(iid, Number(card.chosen!.player)) : null;
      if (off) {
        const reason = `${face.name} can't stay attached: ${off.why}`;
        if (off.to === 'graveyard') out.push({ kind: 'to_graveyard', iid, owner: card.owner, cause: 'unattached_aura', rule: off.rule, reason, events: [{ type: 'move', seat: card.owner, iids: [iid], to: 'graveyard' }], optional: false });
        else out.push({ kind: 'unattach', iid, rule: off.rule, reason, events: [{ type: 'choose', seat: card.controller, iid, key: 'player', value: null }, { type: 'choose', seat: card.controller, iid, key: CAME_OFF, value: '1' }], optional: false });
      }

      // 702.16c-d, 704.5m-n: an Aura, Equipment or Fortification attached to a permanent that has protection
      // from one of its qualities: the Aura goes to the graveyard, the others become unattached and stay.
      if (options.auras && card.attachedTo && onField.has(card.attachedTo) && options.keywordsOf) {
        const host = state.cards[card.attachedTo];
        const kws = options.keywordsOf(card.attachedTo);
        const hit = host && kws.some((k) => k.startsWith('protection from'))
          ? qualityHit(permanentQualities({ table: state, overlay: options.overlay }, kws, card.attachedTo, 'protection'), { colors: card.faceDown ? [] : def.colors ?? [], manaValue: card.faceDown ? 0 : defManaValue(def), ...(options.qualityOf?.(iid) ?? {}), typeLine, controller: card.controller }, host.controller)
          : null;
        if (hit) {
          const hostName = publicName(state, card.attachedTo, 'that permanent');
          const reason = `${hostName} has protection from ${qualityWords(hit)}: ${face.name} can't be attached to it`;
          if (isAura) {
            out.push({ kind: 'to_graveyard', iid, owner: card.owner, cause: 'unattached_aura', rule: '704.5m', reason, events: [{ type: 'move', seat: card.owner, iids: [iid], to: 'graveyard' }], optional: false });
          } else {
            out.push({ kind: 'unattach', iid, rule: '704.5n', reason, events: [{ type: 'attach', seat: card.controller, iid, to: null }], optional: false });
          }
        }
      }

      // 704.5m / 704.5n: attached to something it can't be attached to any more ("enchant creature you
      // control" on a creature someone took; Equipment on a permanent that stopped being a creature).
      if (options.auras && options.attachmentIllegal && card.attachedTo && onField.has(card.attachedTo) && !out.some((p) => 'iid' in p && p.iid === iid && (p.kind === 'to_graveyard' || p.kind === 'unattach'))) {
        const why = options.attachmentIllegal(iid, card.attachedTo);
        if (why) {
          const reason = `${face.name} can't stay attached: ${why}`;
          if (isAura) out.push({ kind: 'to_graveyard', iid, owner: card.owner, cause: 'unattached_aura', rule: '704.5m', reason, events: [{ type: 'move', seat: card.owner, iids: [iid], to: 'graveyard' }], optional: false });
          else out.push({ kind: 'unattach', iid, rule: '704.5n', reason, events: [{ type: 'attach', seat: card.controller, iid, to: null }], optional: false });
        }
      }

      // 704.5f-h look at what it is NOW: a land or artifact that became a creature (a crewed Vehicle, an
      // animated Treasure) dies of lethal damage; a creature card that isn't a creature at the moment doesn't.
      if (isType(typeLine, 'Creature')) {
        const t = options.toughnessOf ? options.toughnessOf(iid) : options.overlay && !card.faceDown ? (currentPT(card, def, options.overlay)?.toughness ?? null) : knownToughness(card, def);
        const dmg = options.overlay?.damage[iid] ?? 0;
        const indestructible = (options.keywordsOf?.(iid) ?? []).includes('indestructible');
        const toGraveyard = (cause: 'zero_toughness' | 'lethal_damage' | 'deathtouch', rule: string, reason: string) => out.push({
          kind: 'to_graveyard', iid, owner: card.owner, cause, rule, reason,
          // 704.5g/h destroy the creature (regeneration can replace that); 704.5f just puts it there.
          events: [{ type: 'move', seat: card.owner, iids: [iid], to: 'graveyard', ...(cause === 'zero_toughness' ? {} : { destroy: true }) }],
          optional: false,
        });
        if (t !== null && t <= 0) toGraveyard('zero_toughness', '704.5f', `${face.name} has toughness ${t}`);
        else if (t !== null && dmg > 0 && dmg >= t && !indestructible) {
          toGraveyard('lethal_damage', '704.5g', `${face.name} has ${dmg} damage marked and toughness ${t}`);
        } else if (options.overlay?.deathtouch[iid] && !indestructible) {
          toGraveyard('deathtouch', '704.5h', `${face.name} was dealt damage by a source with deathtouch`);
        }
      }
      // game/core deletes a counter that reaches 0, so "0 loyalty" looks like "no loyalty
      // counters yet" (a planeswalker just put onto the battlefield by hand). Only a drop
      // since the previous check tells them apart.
      const loyaltyBefore = options.previous?.cards[iid]?.counters.loyalty ?? 0;
      // With the engine on (a step is set), counters stay at 0, so 0 loyalty is visible directly.
      const zeroLoyalty = state.step !== undefined
        ? card.counters.loyalty !== undefined && card.counters.loyalty <= 0
        : (card.counters.loyalty ?? 0) <= 0 && loyaltyBefore > 0;
      if (isType(typeLine, 'Planeswalker') && zeroLoyalty) {
        out.push({
          kind: 'to_graveyard', iid, owner: card.owner, cause: 'zero_loyalty', rule: '704.5i',
          reason: `${face.name} has 0 loyalty`,
          events: [{ type: 'move', seat: card.owner, iids: [iid], to: 'graveyard' }],
          optional: false,
        });
      }
      if (isType(typeLine, 'World')) worlds.push(iid);
      if (options.auras && card.attachedTo && /\bRole\b/.test(typeLine.split(' — ')[1] ?? '')) {
        const k = `${card.attachedTo}\u0000${card.controller}`;
        roles.set(k, [...(roles.get(k) ?? []), iid]);
      }
      if (isType(typeLine, 'Legendary') && !options.legendRuleOff?.(iid)) {
        const k = `${card.controller}\u0000${(card.faceDown ? null : options.nameOf?.(iid)) ?? face.name}`;
        legends.set(k, [...(legends.get(k) ?? []), iid]);
      }
    }
  }
  // 704.5k: two or more permanents with the supertype world: all but the one that has been a world
  // permanent for the shortest time go to their owners' graveyards (a tie for shortest: all of them).
  if (worlds.length > 1) {
    // (Permanents that entered in one event share its number, `at`: that is the tie.)
    // One with no entry number was on the table before the engine was watching: older than any that has one.
    const since = (iid: string) => { const n = options.overlay?.entered?.[iid]; return n === undefined ? -1 : n.at ?? n.seq; };
    if (worlds.some((iid) => since(iid) >= 0)) {
      const newest = Math.max(...worlds.map((iid) => since(iid)));
      const keep = worlds.filter((iid) => since(iid) === newest);
      for (const iid of worlds) {
        if (keep.length === 1 && iid === keep[0]) continue;
        const card = state.cards[iid];
        out.push({
          kind: 'to_graveyard', iid, owner: card.owner, cause: 'world_rule', rule: '704.5k',
          reason: `${publicName(state, iid, 'A permanent')}: only the newest world permanent stays`,
          events: [{ type: 'move', seat: card.owner, iids: [iid], to: 'graveyard' }], optional: false,
        });
      }
    }
  }
  // 704.5z: several Roles of one player on one permanent: only the newest stays.
  for (const iids of roles.values()) {
    if (iids.length < 2) continue;
    const at = (iid: string) => options.overlay?.entered?.[iid]?.seq ?? -1;
    const newest = Math.max(...iids.map(at));
    if (iids.filter((iid) => at(iid) === newest).length !== 1) continue;
    for (const iid of iids) {
      if (at(iid) === newest || out.some((p) => p.kind === 'to_graveyard' && p.iid === iid)) continue;
      const card = state.cards[iid];
      out.push({ kind: 'to_graveyard', iid, owner: card.owner, cause: 'unattached_aura', rule: '704.5z', reason: `${state.defs[card.copyOf ?? card.defId]?.name ?? 'A Role'}: a newer Role of the same player is on that permanent`, events: [{ type: 'move', seat: card.owner, iids: [iid], to: 'graveyard' }], optional: false });
    }
  }
  for (const [k, iids] of legends) {
    if (iids.length < 2) continue;
    const [seat, name] = k.split('\u0000');
    const controller = Number(seat);
    out.push({
      kind: 'legend_rule', controller, name, iids, rule: '704.5j',
      reason: `${state.players[controller]?.name ?? 'A player'} controls ${iids.length} legendary permanents named ${name}; they keep one`,
      events: null, optional: false,
    });
  }

  // 704.6d: commanders in a graveyard or exile may go to the command zone.
  const commanders = options.commanderDefIds ?? deriveCommanderDefIds(state);
  for (const p of live) {
    const mine = new Set(commanders[p.seat] ?? []);
    for (const zone of ['graveyard', 'exile'] as const) {
      for (const iid of p.zones[zone]) {
        const card = state.cards[iid];
        if (!card || card.owner !== p.seat || !mine.has(card.defId)) continue;
        if (options.previous && options.previous.players[p.seat]?.zones[zone].includes(iid)) continue;
        const name = state.defs[card.defId]?.name ?? 'Commander';
        out.push({
          kind: 'commander_to_command_zone', iid, owner: p.seat, from: zone, rule: '704.6d',
          reason: `${name} is in ${p.name}'s ${zone}; ${p.name} may return it to the command zone`,
          events: [{ type: 'move', seat: p.seat, iids: [iid], to: 'command' }],
          optional: true,
        });
      }
    }
  }

  return out;
}

function splitKey(key: CommanderKey): [SeatId, string] {
  const i = key.indexOf(':');
  return [Number(key.slice(0, i)), key.slice(i + 1)];
}
