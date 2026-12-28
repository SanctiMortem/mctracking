/**
 * Conditions ("if you control five or more Mountains", "if an opponent controls
 * more lands than you", "if you gained life this turn") evaluated on the table.
 * Used for intervening "if" clauses (603.4) when a trigger would trigger and
 * again on resolution, and for "if" effects.
 *
 * null = the engine can't tell (a condition still in words, a fact it doesn't
 * track): callers ask the players instead of guessing.
 */
import { commanderColours, hasCommander } from './identity';
import type { CastInfo, SeatId, TableState } from '@/game/types';
import { STARTING_LIFE } from '@/game/core';
import type { Amount, Condition, Effect, ObjectSpec, Who } from '../behaviour/types';
import { currentPT, type RulesOverlay } from '../state/overlay';
import type { TriggerContext } from '../stack/stack';
import { castsThisTurn, keptOfLastTurn, matches, type GameEvent, type TurnMemory } from '../stack/triggers';
import { howCast, chosenOf, differentObjects, eventsOfObject, hostOf, onceKey, seqOf, sourceWas, whatLeft, type LastKnown } from '../state/lastKnown';
import { compare, creatureTypes, defIdOf, fitsObject, hasType, objInfo, singly, statOf, type ObjInfo } from './objects';

export interface CondEnv {
  table: TableState;
  overlay?: RulesOverlay;
  /** Whose point of view ("you"). */
  controller: SeatId;
  sourceIid?: string | null;
  context?: TriggerContext;
  memory?: TurnMemory;
  /** Characteristics of a permanent now (layers); default: printed values, counters and pumps. */
  infoOf?: ((iid: string) => ObjInfo | null) & { /** Cards off the battlefield that are every creature type (702.73a, or an effect says so). */ everyType?: ReadonlySet<string> };
  /** How the spell being resolved was cast (for a permanent, the overlay's record is used). */
  cast?: CastInfo;
  /** How the permanent another one's rule is about was cast as it enters (null: it wasn't cast), for `manaSpentFrom`. */
  enteringCast?: CastInfo | null;
  /** The colour chosen as the ability resolves ("choose a color … your devotion to that color"): W U B R G. */
  chosenColor?: string;
}

const COLOR_LETTER: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', w: 'W', u: 'U', b: 'B', r: 'R', g: 'G' };

/**
 * 700.5: devotion to colours: the mana symbols of those colours in the mana costs of the permanents
 * `seat` controls; a hybrid symbol counts once if it has any of them ({G/W} for green and white: 1).
 */
export function devotion(env: CondEnv, seat: SeatId, colors: string[]): number {
  const want = new Set(colors.map((c) => COLOR_LETTER[c.toLowerCase()] ?? c.toUpperCase()));
  let n = 0;
  for (const iid of env.table.players.flatMap((p) => p.zones.battlefield)) {
    const card = env.table.cards[iid];
    if (!card || card.controller !== seat || card.faceDown) continue;
    // (700.5 with 709.5, 712.8e: a Room's locked half and a card with its back face up have no mana cost of their front.)
    const cost = objInfo(env.table, iid)?.manaCost ?? '';
    for (const m of cost.matchAll(/\{([^}]+)\}/g)) if (m[1].toUpperCase().split('/').some((x: string) => want.has(x))) n++;
  }
  return n;
}

/** How the object a condition is about was cast: the spell itself, or the permanent it became. undefined = not known. */
function castInfo(env: CondEnv): CastInfo | undefined {
  return env.cast ?? (env.sourceIid ? howCast(env.overlay, env.table, env.sourceIid, thisWas(env)) ?? undefined : undefined);
}

function info(env: CondEnv, iid: string): ObjInfo | null {
  if (env.infoOf) return env.infoOf(iid);
  const c = env.table.cards[iid];
  const o = c ? objInfo(env.table, iid, { pt: currentPT(c, env.table.defs[defIdOf(c)], env.overlay) }) : null;
  if (!o || !env.overlay) return o;
  // In combat or not is known from the combat itself ("as long as this creature is attacking").
  const atk = env.overlay.combat?.attackers.find((a) => a.iid === iid);
  return { ...o, attacking: !!atk, blocking: !!env.overlay.combat?.blockers?.[iid], ...(atk ? { attackingSeat: atk.defender } : {}) };
}

/** "Defending player" for a static or an amount of an attacking creature (506.4): the player its source attacks, or whose planeswalker it attacks. */
const defenderOf = (env: CondEnv): SeatId | undefined => env.context?.player ?? env.overlay?.combat?.attackers.find((a) => a.iid === env.sourceIid)?.defender;

const live = (env: CondEnv) => env.table.players.filter((p) => !p.lost).map((p) => p.seat);

/** The ability's own source, and the object it is about, as they last were once they have left (608.2h). */
const thisWas = (env: CondEnv): LastKnown | undefined => sourceWas(env.table, env.context, env.sourceIid);
const thatWas = (env: CondEnv): LastKnown | undefined => whatLeft(env.table, env.context, env.context?.iid);
/** A designation a permanent keeps until it leaves (701.60, 702.112b, 702.171b, 701.43): "it" (the object the ability is about, else its source) or "this". null: there is no such object. */
function designation(env: CondEnv, key: string, which: 'it' | 'this'): string | undefined | null {
  const it = which === 'it' ? env.context?.iid : undefined, iid = it ?? env.sourceIid;
  const was = it ? thatWas(env) : thisWas(env);
  if (!iid || (!was?.was && !env.table.cards[iid])) return null;
  return chosenOf(env.table, iid, was)?.[key];
}
/** The turn's events as they concern this ability's own source and the object it is about (400.7). */
const byThis = new WeakMap<object, { self: boolean; that: boolean }>();
function eventsAbout(te: object, events: readonly GameEvent[], env: CondEnv): readonly GameEvent[] {
  let speaks = byThis.get(te);
  if (!speaks) { const j = JSON.stringify(te); speaks = { self: j.includes('"quantifier":"this"'), that: j.includes('"quantifier":"that"') }; byThis.set(te, speaks); }
  if (speaks.self) events = eventsOfObject(events, env.sourceIid, thisWas(env));
  return speaks.that ? eventsOfObject(events, env.context?.iid, thatWas(env)) : events;
}

/** Players a `Who` names here; `pick` stands in for "an opponent" when trying each one. */
function seatsOf(w: Who | undefined, env: CondEnv, pick?: SeatId): SeatId[] | null {
  switch (w ?? 'you') {
    case 'you': return [env.controller];
    case 'any_opponent': return pick !== undefined ? [pick] : null;
    case 'each_opponent': return live(env).filter((s) => s !== env.controller);
    case 'each_player': return live(env);
    case 'each_other_player': return live(env).filter((s) => s !== env.controller);
    case 'that_player': case 'defending_player': case 'attacking_player': return env.context?.player !== undefined ? [env.context.player] : null;
    // The player chosen for the source, or the one its Aura is attached to (remembered on the card).
    case 'chosen_player': case 'enchanted_player': {
      const v = chosenOf(env.table, env.sourceIid, thisWas(env))?.player;
      return v !== undefined && !Number.isNaN(Number(v)) ? [Number(v)] : null;
    }
    case 'its_controller': case 'its_owner': {
      // (Gone: whoever last controlled it, 608.2h. The card in the graveyard is its owner's, and a token's is nowhere.)
      const was = whatLeft(env.table, env.context, env.context?.iid), last = w === 'its_owner' ? was?.owner : was?.controller;
      if (last !== undefined) return [last];
      const c = env.context?.iid ? env.table.cards[env.context.iid] : undefined;
      return c ? [w === 'its_owner' ? c.owner : c.controller] : null;
    }
    default: return null;
  }
}

const PARTY = ['cleric', 'rogue', 'warrior', 'wizard'];
const SUPER = new Set(['legendary', 'basic', 'snow', 'world', 'token']);
/** The table's step names for the steps a condition names. */
const CONDITION_STEP: Record<string, string> = { combat: 'beginning_of_combat', end_combat: 'end_of_combat' };

/**
 * 700.8: a player's party: up to one each of Cleric, Rogue, Warrior and Wizard among the creatures
 * they control; a creature with several of those types fills one place (the best assignment counts).
 */
export function partySize(env: CondEnv, seat: SeatId): number {
  const fills: number[][] = [];
  for (const iid of env.table.players.flatMap((p) => p.zones.battlefield)) {
    const o = info(env, iid);
    if (!o || o.controller !== seat || !hasType(o.typeLine.split(/ — | - /)[0], 'creature')) continue;
    const all = (o.keywords ?? []).includes('changeling') || o.allCreatureTypes === true;
    const can = PARTY.flatMap((t, k) => (all || hasType(o.typeLine, t) ? [k] : []));
    if (can.length) fills.push(can);
  }
  // A small matching: each class takes a creature, moving earlier picks when that frees one.
  const taken: number[] = [-1, -1, -1, -1];
  const place = (c: number, seen: Set<number>): boolean => {
    for (const k of fills[c]) {
      if (seen.has(k)) continue;
      seen.add(k);
      if (taken[k] < 0 || place(taken[k], seen)) { taken[k] = c; return true; }
    }
    return false;
  };
  let n = 0;
  for (let c = 0; c < fills.length && n < 4; c++) if (place(c, new Set())) n++;
  return n;
}

const turnEvents = (env: CondEnv) => (env.memory && env.memory.turn === env.table.turn ? env.memory.events : []);

/** Cards in a zone other than the battlefield that fit `spec` ("creature cards in your graveyard"); null entries can't be judged. */
function offBattlefield(spec: ObjectSpec, env: CondEnv, pick?: SeatId): (ObjInfo | null)[] {
  const zone = spec.zone as 'graveyard' | 'hand' | 'exile' | 'library' | 'command';
  const out: (ObjInfo | null)[] = [];
  for (const p of env.table.players) {
    // "in your graveyard" / "in an opponent's graveyard": whose zone it is (cards there have an owner, not a controller).
    const whose = spec.controller ?? spec.owner;
    if (typeof whose === 'object' && p.seat !== whose.seat) continue;
    if (whose === 'you' && p.seat !== env.controller) continue;
    if (whose === 'opponent' && p.seat === env.controller) continue;
    if (whose === 'any_opponent' && p.seat !== pick) continue;
    if (whose === 'that_player' && p.seat !== env.context?.player) continue;
    for (const iid of p.zones[zone] ?? []) {
      if (env.overlay?.spells?.includes(iid)) continue; // on the stack, not in the zone it was cast from (601.2a)
      const card = objInfo(env.table, iid);
      const seen = card && env.infoOf?.everyType?.has(iid) ? { ...card, allCreatureTypes: true } : card;
      if (!seen) continue; // a card this phone can't see
      // 603.7c, 607.2a: "those cards still exiled" in a delayed trigger: only the cards its effect was about.
      if (spec.quantifier === 'that' && env.context?.iids && !env.context.iids.includes(iid)) continue;
      // "cards exiled with this" (607.2a): the links the engine keeps.
      // (702.75a: the card a permanent's hideaway hid is exiled with it too.)
      const o = zone === 'exile' && spec.exiledWith && env.overlay ? { ...seen, exiledWith: [...(env.overlay.exiledWith?.[iid] ? [env.overlay.exiledWith[iid]] : []), ...Object.entries(env.overlay.hidden ?? {}).filter(([, x]) => x === iid).map(([src]) => src)] } : seen;
      const m = fitsObject({ ...spec, quantifier: singly(spec), zone: undefined, controller: undefined, owner: undefined, noun: spec.noun === 'card' ? undefined : spec.noun, count: undefined }, o, { controller: env.controller, sourceIid: env.sourceIid, thatIid: env.context?.iid, thatPlayer: env.context?.player });
      if (m === true) out.push(o); else if (m === null) out.push(null);
    }
  }
  return out;
}

/** Count permanents on the battlefield that fit `spec` (null if any can't be checked). */
function count(spec: ObjectSpec, env: CondEnv, pick?: SeatId): number | null {
  if (spec.zone && spec.zone !== 'battlefield' && spec.zone !== 'stack') {
    if (spec.controller === 'any_opponent' && pick === undefined) return null;
    const objs = offBattlefield(spec, env, pick);
    return objs.includes(null) ? null : objs.length;
  }
  let n = 0;
  const defending = spec.controller === 'defending_player';
  const controller = spec.controller === 'any_opponent' ? pick : defending ? defenderOf(env) : undefined;
  if (spec.controller === 'any_opponent' && pick === undefined) return null;
  // (Not attacking anyone: there is no defending player, so nothing to count.)
  if (defending && controller === undefined) return 0;
  const s: ObjectSpec = controller !== undefined ? { ...spec, controller: undefined } : spec;
  for (const iid of env.table.players.flatMap((p) => p.zones.battlefield)) {
    const o = info(env, iid);
    if (!o) continue;
    if (controller !== undefined && o.controller !== controller) continue;
    // "another creature" doesn't count the source itself.
    const m = fitsObject({ ...s, quantifier: s.quantifier === 'this' || s.quantifier === 'that' || s.quantifier === 'enchanted' || s.quantifier === 'equipped' ? s.quantifier : singly(s) }, o, {
      // "If this is attached to a creature you control": attached to nothing, there is no enchanted creature (303.4).
      attachedTo: env.sourceIid ? hostOf(env.table, env.overlay, env.sourceIid, thisWas(env)) : undefined,
      controller: env.controller, sourceIid: env.sourceIid, thatIid: env.context?.iid, thatPlayer: env.context?.player,
      // "creatures with power greater than this creature's power": the number is worked out here.
      amount: (a) => (JSON.stringify(a) === JSON.stringify({ countOf: spec }) ? null : evalAmount(a, env, pick)),
    });
    if (m === null) return null;
    if (m) n++;
  }
  return n;
}

function lifeThisTurn(env: CondEnv, seat: SeatId, sign: 1 | -1): number | null {
  if (!env.memory || env.memory.turn !== env.table.turn) return env.memory ? 0 : null;
  return env.memory.events.reduce((t, e) => (e.kind === 'life' && e.seat === seat && Math.sign(e.delta) === sign ? t + Math.abs(e.delta) : t), 0);
}

/** 608.2h, 400.7: the object the ability is about isn't on the battlefield, or its card is back there as a new object. */
const hasLeft = (env: CondEnv, iid: string) => env.context?.returned === iid || !env.table.players.some((p) => p.zones.battlefield.includes(iid));

export function evalAmount(a: Amount, env: CondEnv, pick?: SeatId): number | null {
  if (typeof a === 'number') return a;
  const each = (spec: ObjectSpec) => env.table.players.flatMap((p) => p.zones.battlefield).flatMap((iid) => {
    const o = info(env, iid);
    if (!o) return [];
    const m = fitsObject({ ...spec, quantifier: spec.quantifier === 'this' || spec.quantifier === 'that' ? spec.quantifier : singly(spec) }, o, { controller: env.controller, sourceIid: env.sourceIid, thatIid: env.context?.iid, thatPlayer: env.context?.player });
    return m === true ? [o] : m === null ? [null] : [];
  });
  // X: the value chosen as the spell was cast (107.3), for the spell or the permanent it became.
  if (a === 'X') return castInfo(env)?.x ?? null;
  if (typeof a !== 'object') return null;
  // ("Its controller", of each object looked at: known only one object at a time, rules/engine/objects.ts.)
  if ('countOf' in a && a.countOf.controller === 'its_controller') return null;
  if ('countOf' in a) return count(a.countOf, env, pick);
  // "for each mana from a Treasure spent to cast them": the mana the engine saw pay for it, by where it came from.
  if ('manaSpentFrom' in a) {
    const ci = env.enteringCast;
    if (ci === undefined) return null;
    if (ci === null) return 0; // not cast: no mana was spent on it
    if (!ci.manaFrom) return ci.free || ci.manaSpent === 0 ? 0 : null;
    const fit = ci.manaFrom.map((typeLine) => fitsObject({ ...a.manaSpentFrom, quantifier: 'a', controller: undefined, noun: undefined }, { controller: env.controller, typeLine }, { controller: env.controller }));
    if (fit.every((x) => x === false)) return 0;
    if (ci.manaFromSpent === undefined || !ci.manaFromCounts) return null;
    if (fit.every((x) => x === true)) return ci.manaFromSpent;
    // Mixed sources: known when all the mana they made went into it.
    return !fit.includes(null) && ci.manaFromCounts.reduce((x, y) => x + y, 0) === ci.manaFromSpent ? ci.manaFromCounts.reduce((n, k, i) => n + (fit[i] ? k : 0), 0) : null;
  }
  if ('devotion' in a) {
    const colors = a.devotion === 'chosen_color' ? (env.chosenColor ? [env.chosenColor] : null) : a.devotion;
    return colors ? devotion(env, env.controller, colors) : null;
  }
  if ('countPlayers' in a) {
    const seats = a.countPlayers === 'opponents' ? live(env).filter((s) => s !== env.controller) : live(env);
    if (a.where === undefined) return seats.length;
    // "each opponent who lost life this turn": the condition, with each of them as "that player".
    let n = 0;
    for (const seat of seats) {
      const r = evalCondition(a.where, { ...env, context: { ...(env.context ?? {}), player: seat } });
      if (r === null) return null;
      if (r) n++;
    }
    return n;
  }
  // "for each card type they share with cards exiled with this": the object the ability is about against those cards.
  if ('sharedCardTypes' in a) {
    // ("Whenever a player casts a spell, if it shares …": the spell as it was cast, the half or face it is.)
    const iid = env.context?.iid ?? env.context?.castIid;
    // (A permanent as it is now, 613.1d.)
    const card = iid ? env.infoOf?.(iid) ?? objInfo(env.table, iid) : null;
    const mine = card && env.context?.iid === undefined && env.context?.spell?.typeLine ? { ...card, typeLine: env.context.spell.typeLine } : card;
    if (!mine) return null;
    const spec = a.sharedCardTypes.with;
    const zone = spec.zone ?? (spec.exiledWith ? 'exile' : 'battlefield');
    let others: (ObjInfo | null)[];
    if (spec.exiledWith) {
      // The cards this permanent's abilities exiled (the links the engine keeps).
      const o = env.overlay;
      const linked = new Set([...Object.entries(o?.hidden ?? {}).filter(([src]) => src === env.sourceIid).map(([, x]) => x), ...(o?.delayed ?? []).filter((d) => d.source === env.sourceIid).flatMap((d) => d.objects), ...Object.entries(o?.exiledWith ?? {}).filter(([, src]) => src === env.sourceIid).map(([x]) => x)]);
      others = env.table.players.flatMap((p) => p.zones.exile).filter((x) => linked.has(x) || (!!env.sourceIid && env.table.cards[x]?.chosen?.exiledWith === env.sourceIid)).map((x) => objInfo(env.table, x));
    } else others = zone !== 'battlefield' ? offBattlefield({ ...spec, zone: zone as never }, env, pick) : each(spec);
    if (others.includes(null)) return null;
    const cardTypes = (o: ObjInfo) => o.typeLine.split(/ — | - /)[0].toLowerCase().split(/\s+/).filter((t) => t && !SUPER.has(t));
    const theirs = new Set((others as ObjInfo[]).flatMap(cardTypes));
    return cardTypes(mine).filter((t) => theirs.has(t)).length;
  }
  if ('ref' in a) {
    const who = typeof a.of === 'string' ? seatsOf(a.of, env, pick) : a.of === undefined ? [env.controller] : null;
    const one = who && who.length === 1 ? who[0] : null;
    // "The life your opponents lost this turn", "cards in all players' hands": of several players, the total.
    // (Life lost or gained by one who has left the game since still happened this turn; their hand is gone, 800.4a.)
    if (who && (who.length !== 1 || ((a.of === 'each_opponent' || a.of === 'each_player' || a.of === 'each_other_player') && a.ref !== 'cards_in_hand')) && (a.ref === 'life_lost_this_turn' || a.ref === 'life_gained_this_turn' || a.ref === 'cards_in_hand')) {
      const seats = a.ref === 'cards_in_hand' ? who : env.table.players.map((p) => p.seat).filter((s) => a.of === 'each_player' || s !== env.controller);
      const all = seats.map((s) => evalAmount({ ...a, of: 'you' }, { ...env, controller: s }));
      return all.some((n) => n === null) ? null : all.reduce<number>((n, x) => n + x!, 0);
    }
    switch (a.ref) {
      // The goldfish (solo table, seat -1) keeps its life beside the table.
      case 'life_total': return one === null ? null : one < 0 ? env.overlay?.goldfish?.life ?? null : env.table.players[one]?.life ?? null;
      // 702.105a (dethrone): the most life any player still in the game has.
      case 'greatest_life_total': return Math.max(...live(env).map((s) => env.table.players[s].life), ...(env.overlay?.goldfish ? [env.overlay.goldfish.life] : []));
      case 'cards_in_hand': return one === null ? null : env.table.players[one]?.zones.hand.filter((x) => !env.overlay?.spells?.includes(x)).length ?? 0; // (601.2a: a spell on the stack isn't in the hand)
      // 903.4: how many colours are in the colour identity of that player's commanders (War Room).
      case 'commander_identity_colors': return one === null || !hasCommander(env.table, one) ? null : commanderColours(env.table, one).length; // (903.4f: undefined with no commander)
      // 103.4 / 903.7: the life total players start with (this table plays Commander).
      case 'starting_life_total': return STARTING_LIFE;
      // 106.4: mana in that player's pool now (the live engine keeps the count beside the table).
      case 'unspent_mana': return one === null ? null : env.overlay?.unspent?.[String(one)] ?? 0;
      case 'life_gained_this_turn': return one === null ? null : lifeThisTurn(env, one, 1);
      case 'life_lost_this_turn': return one === null ? null : lifeThisTurn(env, one, -1);
      case 'that_much': case 'mana_produced': return env.context?.amount ?? null;
      case 'commander_casts': {
        // "for each time it's been cast from the command zone": that commander's own count.
        if (typeof a.of === 'object' && a.of.quantifier === 'that') {
          const c = env.context?.iid ? env.table.cards[env.context.iid] : undefined;
          return c ? env.table.players[c.owner]?.commanderCasts?.[c.defId] ?? 0 : null;
        }
        return one === null ? null : Object.values(env.table.players[one].commanderCasts).reduce((x, y) => x + y, 0);
      }
      // "For each creature sacrificed this way" on the spell's own cast trigger: what its additional cost took.
      case 'sacrificed_this_way': return castInfo(env)?.sacrificed ?? null;
      case 'times_kicked': { const ci = castInfo(env); return ci ? ci.kicked ?? 0 : null; }
      case 'mana_spent_to_cast': {
        // "If … no mana was spent to cast them": a trigger about several objects adds up what was spent on each.
        const them = typeof a.of === 'object' && a.of.quantifier === 'that' && !env.context?.iid ? env.context?.iids : undefined;
        if (them?.length) {
          const each = them.map((iid) => evalAmount(a, { ...env, context: { ...env.context, iid, iids: undefined } }));
          return each.some((n) => n === null) ? null : each.reduce<number>((n, x) => n + x!, 0);
        }
        // "… if no mana was spent to cast it", of the spell that set this off: what the engine saw paid for it.
        if (typeof a.of === 'object' && a.of.quantifier === 'that' && !env.context?.iid && env.context?.spell) return env.context.spell.manaSpent ?? null;
        const of = typeof a.of === 'object' && a.of.quantifier === 'that' ? env.context?.iid : env.sourceIid;
        const known = of ? howCast(env.overlay, env.table, of, of === env.sourceIid ? thisWas(env) : whatLeft(env.table, env.context, of)) : null;
        const ci = of === env.sourceIid ? castInfo(env) : known;
        // A permanent that wasn't cast (put onto the battlefield) had no mana spent to cast it.
        // (Its own ability too: one put onto the battlefield or returned from a graveyard wasn't cast at all, so 0, not unknown.)
        // (Of one that left, as it was: 608.2h.)
        if (!ci) return known === null ? null : 0;
        return ci.manaSpent ?? (ci.free ? 0 : null);
      }
      // "The chosen number": what this permanent remembers from as it entered (614.12).
      case 'number_chosen': { const n = chosenOf(env.table, env.sourceIid, thisWas(env))?.number; return n === undefined ? null : Number(n); }
      case 'spells_cast_this_turn': return one === null || !env.memory ? null : castsThisTurn(env.memory, env.table.turn, one).length;
      case 'party_size': return one === null ? null : partySize(env, one);
      // "the number of opponents you attacked this turn": the players your attacks were declared against.
      case 'opponents_attacked_this_turn':
        if (one === null || !env.memory) return null;
        return new Set(turnEvents(env).flatMap((e) => (e.kind === 'attack_declared' && e.seat === one ? e.defenders : []))).size;
      // 702.121a (melee): the players attacked with a creature in this combat's declaration (the latest one this turn).
      case 'opponents_attacked_this_combat': {
        if (one === null || !env.memory) return null;
        const last = turnEvents(env).filter((e) => e.kind === 'attack_declared' && e.seat === one).pop();
        return last && last.kind === 'attack_declared' ? (last.players ?? last.defenders).length : 0;
      }
      // How many times an ability of this card has resolved this turn, this time included (the live table counts them).
      case 'times_resolved_this_turn':
        if (!env.memory || !env.sourceIid) return null;
        return env.memory.turn === env.table.turn ? env.memory.seen[onceKey('res', env.overlay, env.sourceIid, undefined, seqOf(thisWas(env)))] ?? 0 : 0;
      // "the number of colours among …".
      case 'colors_among': {
        if (typeof a.of !== 'object') return null;
        const objs = a.of.zone && a.of.zone !== 'battlefield' ? offBattlefield(a.of, env, pick) : each(a.of);
        return objs.includes(null) ? null : new Set((objs as ObjInfo[]).flatMap((o) => o.colors ?? [])).size;
      }
      default: return null;
    }
  }
  if ('stat' in a && 'of' in a) {
    const iid = a.of.quantifier === 'this' ? env.sourceIid : a.of.quantifier === 'that' ? env.context?.iid : null;
    if (!iid) return null;
    // 113.7a: so did the ability's own source.
    const self = a.of.quantifier === 'this' ? statOf(thisWas(env) as ObjInfo | undefined, a.stat) : undefined;
    if (self !== undefined) return self;
    // 608.2h: the object the ability is about left the battlefield: what it last was there.
    if (a.of.quantifier === 'that' && env.context?.lki && hasLeft(env, iid)) {
      const v = a.stat === 'mana_value' ? env.context.lki.manaValue : env.context.lki[a.stat];
      if (v !== undefined) return v;
    }
    // (One that was there when the ability triggered and left since: as this turn last saw it leave.)
    if (a.of.quantifier === 'that' && a.of.noun === undefined && hasLeft(env, iid) && env.memory?.turn === env.table.turn) {
      const gone = [...env.memory.events].reverse().find((ev) => ev.kind === 'leaves' && ev.obj.iid === iid);
      const v = gone?.kind === 'leaves' ? statOf(gone.obj, a.stat) : undefined;
      if (v !== undefined) return v;
    }
    // A card that isn't on the battlefield has its printed values (mana value of a card in a graveyard).
    const o = env.table.players.some((p) => p.zones.battlefield.includes(iid)) ? info(env, iid) : objInfo(env.table, iid);
    return statOf(o, a.stat) ?? null;
  }
  if ('aggregate' in a) {
    // "The total power of those creatures" on a "one or more … die" trigger: each of them as it last was on the
    // battlefield (608.2h), the ones still there as they are now.
    const ids = a.among.quantifier === 'that' ? env.context?.iids ?? (env.context?.iid ? [env.context.iid] : null) : null;
    if (ids) {
      const onField = (iid: string) => env.table.players.some((p) => p.zones.battlefield.includes(iid));
      const key = a.stat === 'mana_value' ? 'manaValue' : a.stat;
      // (Its last-known information first: one that died and came back since is a new object, 400.7 — Ojer Kaslem
      // returned as a land has no power, the creature that died had.)
      const vals = ids.map((iid) => {
        const l = env.context?.lkis?.[iid] ?? (iid === env.context?.iid ? env.context?.lki : undefined);
        if (l) return (l as Record<string, number | undefined>)[key];
        if (onField(iid)) { const o = info(env, iid); return statOf(o, a.stat); }
        return undefined;
      });
      if (vals.some((v) => v === undefined)) return null;
      const nums = vals as number[];
      return a.aggregate === 'greatest' ? (nums.length ? Math.max(...nums) : 0) : nums.reduce((x, y) => x + y, 0);
    }
    const objs = a.among.zone && a.among.zone !== 'battlefield' ? offBattlefield(a.among, env, pick) : each(a.among);
    if (objs.includes(null)) return null;
    const vals = (objs as ObjInfo[]).map((o) => statOf(o, a.stat));
    if (vals.some((v) => v === undefined)) return null;
    const nums = vals as number[];
    return a.aggregate === 'greatest' ? (nums.length ? Math.max(...nums) : 0) : nums.reduce((x, y) => x + y, 0);
  }
  if ('counters' in a && 'on' in a) {
    // Counters a player has (122.1: poison, energy, experience…).
    if (typeof a.on === 'string') {
      const who = seatsOf(a.on, env, pick);
      if (!who) return null;
      let n = 0;
      for (const seat of who) {
        const p = env.table.players[seat];
        if (!p) { if (a.counters === 'poison' && env.overlay?.goldfish) { n += env.overlay.goldfish.poison ?? 0; continue; } return null; }
        n += a.counters === 'poison' ? p.poison : p.counters?.[a.counters] ?? 0;
      }
      return n;
    }
    // "for each counter on equipped / enchanted creature": what this is attached to.
    const host = (a.on.quantifier === 'equipped' || a.on.quantifier === 'enchanted') && env.sourceIid ? hostOf(env.table, env.overlay, env.sourceIid, thisWas(env)) : null;
    const iid = a.on.quantifier === 'this' ? env.sourceIid : a.on.quantifier === 'that' ? env.context?.iid : host;
    // "each counter on it", whatever the kind.
    const count = (cs: Record<string, number>) => (a.counters === 'any' ? Object.values(cs).reduce((x, y) => x + Math.max(0, y), 0) : cs[a.counters] ?? 0);
    // "The number of +1/+1 counters on lands you control": on all of them together (122.1).
    if (a.on.quantifier === 'each') {
      const objs = each(a.on);
      return objs.includes(null) ? null : (objs as ObjInfo[]).reduce((n, o) => n + count((o.iid && env.table.cards[o.iid]?.counters) || {}), 0);
    }
    // It left the battlefield: the counters it had as it last was there (608.2h).
    const was = a.on.quantifier === 'this' ? thisWas(env) : a.on.quantifier === 'that' ? thatWas(env) : undefined;
    if (was && (was.counters || was.was)) return count(was.counters ?? {});
    // Counters are on the card itself: read them there (the layers aren't needed, and may be what is asking).
    const cs = iid ? env.table.cards[iid]?.counters : undefined;
    // (A token that left has ceased to be, 111.7: nothing noted on it as it left is no counters.)
    return cs ? count(cs) : iid && iid === env.context?.iid && env.context.lki ? 0 : null;
  }
  if ('distinct' in a) {
    const objs = a.among.zone && a.among.zone !== 'battlefield' ? offBattlefield(a.among, env, pick) : each(a.among);
    if (objs.includes(null)) return null;
    const key = (o: ObjInfo) => (a.distinct === 'name' ? o.name : a.distinct === 'power' ? o.power : a.distinct === 'color' ? undefined : o.typeLine.split(' — ')[0]);
    if (a.distinct === 'color') return new Set((objs as ObjInfo[]).flatMap((o) => o.colors ?? [])).size;
    if (a.distinct === 'card_type') return new Set((objs as ObjInfo[]).flatMap((o) => o.typeLine.split(' — ')[0].split(' ').filter((t) => !['Legendary', 'Basic', 'Snow', 'World'].includes(t) && (!a.among.anyTypes || a.among.anyTypes.includes(t.toLowerCase()))))).size;
    return new Set((objs as ObjInfo[]).filter((o) => a.distinct !== 'power' || !o.noPt).map(key)).size;
  }
  // (Its number is put in its place as the spell is cast: `fixAsCast`, rules/engine/live.ts.)
  if ('asCast' in a) return null;
  if ('multiply' in a) { const v = evalAmount(a.multiply, env, pick); return v === null ? null : (a.round === 'up' ? Math.ceil : Math.floor)(v * a.by); }
  if ('sum' in a) { const vs = a.sum.map((x) => evalAmount(x, env, pick)); return vs.some((v) => v === null) ? null : (vs as number[]).reduce((x, y) => x + y, 0); }
  if ('thisTurn' in a) {
    if (!env.memory) return null;
    const evs = eventsAbout(a.thisTurn, turnEvents(env), env);
    const hits = evs.filter((e) => matches(a.thisTurn, e, { iid: env.sourceIid ?? '', controller: env.controller }) === true);
    // "If you attacked with three or more creatures this turn": each of them once, however many times it attacked.
    if (a.different) return differentObjects(evs, hits);
    if (!a.total) return hits.length;
    // "the total mana value of spells you cast this turn": add up that stat of the objects involved.
    let sum = 0;
    for (const e of hits) {
      // "Sources you controlled dealt 4 or more damage this turn": the damage of those events, added up.
      if (a.total === 'damage') { sum += e.kind === 'damage' ? e.amount : 0; continue; }
      const o = e.kind === 'damage' ? e.source : 'obj' in e ? e.obj : undefined;
      const v = statOf(o, a.total === 'mana_value' ? 'mana_value' : 'power');
      if (v === undefined) return null;
      sum += v;
    }
    return sum;
  }
  return null;
}

/** Does any of the opponents make this true? Tries each one in place of "an opponent". */
function usesAnyOpponent(x: unknown): boolean {
  return JSON.stringify(x).includes('"any_opponent"');
}

/** A condition left in words: the few plain ones the table can answer; null for the rest (the player says). */
function evalWords(text: string, env: CondEnv): boolean | null {
  // 724.1, 725.1: who is the monarch or has the initiative is on the table for everyone to see.
  const crown = text.match(/^(?:if )?(you|an opponent|a player|no one|there)(?:['’]re| are| is|['’]s)?( not|n['’]t)? (?:the |no )?(monarch|(?:have |has )?the initiative)$/i);
  if (crown) {
    const holder = env.table[/monarch/i.test(crown[3]) ? 'monarch' : 'initiative'], who = crown[1].toLowerCase();
    const is = who === 'you' ? holder === env.controller : who === 'an opponent' ? holder !== undefined && holder !== env.controller : who === 'a player' ? holder !== undefined : holder === undefined;
    return crown[2] ? !is : is;
  }
  const t = text.trim().toLowerCase().replace(/\.$/, '');
  const onField = (iid: string | null | undefined) => !!iid && env.table.players.some((p) => p.zones.battlefield.includes(iid));
  // "this is on the battlefield" / "it's still on the battlefield" (the reader's "this" is the card itself).
  if (/^(this|this \w+|it)( is|'s)( still)? on the battlefield$/.test(t)) return env.sourceIid ? onField(env.sourceIid) : null;
  if (/^(this|this \w+|it)( is|'s)( still)? in (your|a|its owner's) graveyard$/.test(t)) return env.sourceIid ? env.table.players.some((p) => p.zones.graveyard.includes(env.sourceIid!)) : null;
  if (/^it's your turn$/.test(t)) return env.table.activeSeat === env.controller;
  if (/^it's not your turn$/.test(t)) return env.table.activeSeat !== env.controller;
  return null;
}

export function evalCondition(c: Condition, env: CondEnv): boolean | null {
  if (typeof c === 'string') return evalWords(c, env);
  if (usesAnyOpponent(c) && c.kind !== 'and' && c.kind !== 'or' && c.kind !== 'not') {
    let unsure = false;
    for (const pick of live(env).filter((s) => s !== env.controller)) {
      const r = evalOne(c, env, pick);
      if (r) return true;
      if (r === null) unsure = true;
    }
    return unsure ? null : false;
  }
  return evalOne(c, env);
}

function evalOne(c: Exclude<Condition, string>, env: CondEnv, pick?: SeatId): boolean | null {
  switch (c.kind) {
    case 'and': {
      let unsure = false;
      for (const x of c.of) { const r = evalCondition(x, env); if (r === false) return false; if (r === null) unsure = true; }
      return unsure ? null : true;
    }
    case 'or': {
      let unsure = false;
      for (const x of c.of) { const r = evalCondition(x, env); if (r === true) return true; if (r === null) unsure = true; }
      return unsure ? null : false;
    }
    case 'not': { const r = evalCondition(c.of, env); return r === null ? null : !r; }
    case 'controls': {
      const who = seatsOf(c.who, env, pick);
      if (!who || who.length !== 1) return null;
      const n = count({ ...c.what, controller: undefined }, { ...env, controller: who[0] });
      if (n === null) return null;
      // Count only that player's permanents.
      const mine = count({ ...c.what, controller: 'you' }, { ...env, controller: who[0] });
      if (mine === null) return null;
      if (c.atLeast !== undefined) return mine >= c.atLeast;
      if (c.exactly !== undefined) return mine === c.exactly;
      if (c.fewerThan !== undefined) return mine < c.fewerThan;
      return mine > 0;
    }
    case 'compare': {
      const l = evalAmount(c.left, env, pick), r = evalAmount(c.right, env, pick);
      return l === null || r === null ? null : compare(l, c.op, r);
    }
    case 'turn': {
      const active = env.table.activeSeat;
      // ("If it isn't that player's turn": the player the ability is about.)
      if (c.whose === 'that_player') return env.context?.player === undefined ? null : active === env.context.player;
      return c.whose === 'your' ? active === env.controller : active !== env.controller;
    }
    // "during the declare attackers step", "during your upkeep".
    case 'step': {
      const now = env.table.step;
      if (now === undefined) return null;
      if (c.whose === 'your' && env.table.activeSeat !== env.controller) return false;
      if (c.whose === 'opponent' && env.table.activeSeat === env.controller) return false;
      return now === (CONDITION_STEP[c.step] ?? c.step);
    }
    // "if mana from a Treasure was spent to cast it": the spell the ability is about, else this (a permanent that was cast).
    case 'mana_spent_from': {
      // "Whenever you cast a spell, if mana from … was spent to cast it" (603.4): that spell, as it was paid for (601.2h).
      const cast = env.context?.castIid !== undefined && env.context.castIid !== env.sourceIid ? env.context.spell : undefined;
      if (cast) {
        if (!cast.manaFrom) return null; // (paid by hand: only the player knows)
        const each = cast.manaFrom.map((typeLine) => fitsObject({ ...c.what, quantifier: 'a', controller: undefined, noun: undefined }, { controller: env.controller, typeLine }, { controller: env.controller }));
        if (!each.some((x) => x === true)) return each.some((x) => x === null) ? null : false;
        return cast.manaFromUnsure && !each.every((x) => x === true) ? null : true;
      }
      const about = env.context?.iid && env.context.iid !== env.sourceIid ? env.context.iid : undefined;
      const fromMemory = about ? [...turnEvents(env)].reverse().find((e) => e.kind === 'cast' && e.iid === about) : undefined;
      const ci = about ? (fromMemory && fromMemory.kind === 'cast' ? fromMemory.info : howCast(env.overlay, env.table, about, whatLeft(env.table, env.context, about))) : castInfo(env);
      if (!ci) return about ? (ci === null ? null : false) : notCast(env);
      if (ci.free || ci.manaSpent === 0) return false;
      if (!ci.manaFrom) return null;
      const each = ci.manaFrom.map((typeLine) => fitsObject({ ...c.what, quantifier: 'a', controller: undefined, noun: undefined }, { controller: env.controller, typeLine }, { controller: env.controller }));
      if (!each.some((x) => x === true)) return each.some((x) => x === null) ? null : false;
      return ci.manaFromUnsure && !each.every((x) => x === true) ? null : true;
    }
    // How it was cast: bargained (702.166), with a gift promised (702.174).
    // (Asked as it was cast when the card has the keyword; otherwise unknown, and the player says.)
    case 'bargained': { const ci = castInfo(env); return ci ? ci.bargained ?? null : notCast(env); }
    case 'gift_promised': { const ci = castInfo(env); return ci ? (ci.gift === undefined ? null : ci.gift !== null) : notCast(env); }
    // 702.171b: saddled until end of turn (the engine notes it on the Mount as its saddle ability resolves).
    case 'saddled': { const v = designation(env, 'saddled', 'this'); return v === null ? null : v === String(env.table.turn); }
    // 701.43: "if this hasn't been exerted this turn" (the engine notes the turn a permanent was exerted).
    case 'not_exerted_this_turn': { const v = designation(env, 'exerted', 'this'); return v === null ? null : v !== String(env.table.turn); }
    case 'your_main_phase':
      return env.table.step === undefined ? null : env.table.activeSeat === env.controller && (env.table.step === 'main1' || env.table.step === 'main2');
    case 'first_combat_this_turn':
      if (!env.memory) return null;
      return turnEvents(env).filter((e) => e.kind === 'step' && e.step === 'beginning_of_combat').length <= 1;
    // "during your combat" / "if it's your combat phase".
    case 'your_combat':
      if (env.table.step === undefined) return null;
      return env.table.activeSeat === env.controller && ['beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat'].includes(env.table.step);
    // 700.8: a full party is one each of Cleric, Rogue, Warrior and Wizard.
    case 'full_party': return partySize(env, env.controller) === 4;
    // "Only before attackers are declared": a step of the turn before the declare attackers step (508.1).
    case 'before_attackers':
      if (env.table.step === undefined) return null;
      return ['untap', 'upkeep', 'draw', 'main1', 'beginning_of_combat'].includes(env.table.step) && !(env.memory && env.memory.turn === env.table.turn && env.memory.events.some((e) => e.kind === 'attack_declared'));
    case 'during_combat':
      if (env.table.step === undefined) return null;
      return ['beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat'].includes(env.table.step);
    // "If you had a creature enter under your control last turn": the turn before this one, from the engine's memory of it.
    case 'last_turn': {
      if (!env.memory) return null;
      const last = env.memory.turn === env.table.turn ? env.memory.last : { turn: env.memory.turn, events: env.memory.events };
      if (!last || last.turn !== env.table.turn - 1) return env.table.turn <= 1 || !!last ? false : null;
      if (last === env.memory.last && !keptOfLastTurn(c.event)) return null;
      let unsure = false;
      // (What entered then with this one's id was another object when this one entered since, 400.7.)
      const since = env.sourceIid ? (thisWas(env)?.was?.entered ?? env.overlay?.entered?.[env.sourceIid])?.turn : undefined;
      for (const e of last.events) {
        if (since !== undefined && since > last.turn && 'obj' in e && e.obj?.iid === env.sourceIid) continue;
        const m = matches(c.event, e, { iid: env.sourceIid ?? '', controller: env.controller });
        if (m) return true;
        if (m === null) unsure = true;
      }
      return unsure ? null : false;
    }
    // "as long as this is attached to a creature" (an Equipment or Aura).
    case 'attached': {
      const was = thisWas(env);
      return was?.was || (env.sourceIid && env.table.cards[env.sourceIid]) ? !!hostOf(env.table, env.overlay, env.sourceIid, was) : null;
    }
    // 702.131c: the city's blessing, once a player has it, for the rest of the game (the engine gives it:
    // rules/engine/keywordAbilities.ts `ascended`); ten permanents now is a sure yes even before that.
    case 'city_blessing':
      if (env.overlay?.cityBlessing?.[String(env.controller)]) return true;
      if (env.table.players.flatMap((p) => p.zones.battlefield).filter((iid) => env.table.cards[iid]?.controller === env.controller).length >= 10) return true;
      return env.overlay ? false : null;
    case 'ring_tempted': return env.overlay ? (env.overlay.ringTempted?.[String(env.controller)] ?? 0) >= c.atLeast : null; // 701.54c
    // 701.60: suspected is a designation the permanent remembers.
    case 'suspected': case 'renowned': { const v = designation(env, c.kind, 'it'); return v === null ? null : !!v; }
    // 702.112b: renowned, until it leaves the battlefield (kept as `chosen.renowned`, which a zone change clears).
    // 720.3b, 701.64b: designations of the permanent the ability is on (never of what the trigger is about).
    case 'solved': case 'harnessed': { const v = designation(env, c.kind, 'this'); return v === null ? null : !!v; }
    // 701.37b: monstrous, until it leaves the battlefield.
    case 'monstrous': {
      const iid = env.context?.iid ?? env.sourceIid, was = env.context?.iid ? thatWas(env) : thisWas(env);
      return was?.was ? !!was.monstrous : iid ? !!env.table.cards[iid]?.monstrous : null;
    }
    case 'foretold': { const ci = castInfo(env); return ci ? ci.alt === 'foretell' : notCast(env); }
    // 702.138b: it escaped when the spell that became it was cast from a graveyard with an escape ability.
    case 'escaped': { const ci = castInfo(env); return ci ? ci.alt === 'escape' : notCast(env); }
    case 'that_is': {
      // (Only the resolution that moved it knows: rules/stack/resolve.ts.)
      if (c.justMoved) return null;
      // "If that spell is a …" on a cast trigger (608.2h): the spell that caused it to trigger, as it was cast, wherever it is now.
      if (c.what.quantifier === 'that' && c.what.noun === 'spell' && env.context?.spell) return fitsObject({ ...c.what, quantifier: 'a', zone: undefined, noun: undefined }, env.context.spell, { controller: env.controller, sourceIid: env.sourceIid, thatPlayer: env.context.player });
      const iid = c.what.quantifier === 'this' ? env.sourceIid : env.context?.iid;
      const card = iid ? env.table.cards[iid] : undefined;
      // "if it's a creature card" about a face-down card (708.2, 701.40b): what the hidden card really is.
      // Only the answer leaves here, never its name or text.
      const o = !iid ? null : card?.faceDown && c.what.noun === 'card'
        ? objInfo({ ...env.table, cards: { [iid]: { ...card, faceDown: false } } } as TableState, iid)
        : env.table.players.some((p) => p.zones.battlefield.includes(iid)) ? info(env, iid) : objInfo(env.table, iid);
      // "if it had counters on it" about something that left the battlefield: as it last existed there (603.10a, 608.2h).
      const lki = c.what.quantifier === 'this' ? thisWas(env) : thatWas(env);
      // (Back in a hand or library the card has a new id: only what it was is known.)
      // (A token is gone altogether: what the ability kept of its types and colours, 608.2h.)
      const owner = lki?.controller ?? env.context?.player ?? (lki?.typeLine !== undefined ? env.controller : undefined);
      const seen = o ?? (lki && owner !== undefined ? { name: '', controller: owner, owner, typeLine: '' } : null);
      if (!seen) return null;
      // (All of what it was; for one known only in part, that part. "If it's a creature card" is about the card it became, where it is.)
      const asCard = c.what.noun === 'card' && o && !lki?.isToken ? { typeLine: o.typeLine, colors: o.colors, name: o.name, manaValue: o.manaValue } : {};
      const was: ObjInfo = lki ? { ...seen, ...(lki.was ? { noPt: undefined, goaded: undefined, suspected: undefined, ringBearer: undefined, renowned: undefined, monstrous: undefined, isToken: false, faceDown: false, enteredThisTurn: lki.was.entered?.turn === env.table.turn } : {}), ...lki, counters: lki.counters ?? {}, ...asCard } : seen;
      return fitsObject({ ...c.what, quantifier: 'a', zone: undefined, noun: c.what.noun === 'card' ? undefined : c.what.noun }, was, { controller: env.controller, sourceIid: env.sourceIid, thatIid: env.context?.iid, thatPlayer: env.context?.player,
        // "A card that shares a creature type with this": this as it is now (or its card), 205.3m.
        creatureTypesOf: (which) => { const me = which === 'this' && env.sourceIid ? info(env, env.sourceIid) ?? objInfo(env.table, env.sourceIid) : null; return me ? [creatureTypes(me)] : null; } });
    }
    case 'this_turn': {
      if (!c.event || !env.memory) return null;
      const evs = eventsAbout(c.event, turnEvents(env), env);
      let unsure = false;
      for (const e of evs) {
        const m = matches(c.event, e, { iid: env.sourceIid ?? '', controller: env.controller, ...(env.context?.iid ? { thatIid: env.context.iid } : {}) });
        if (m) return true;
        if (m === null) unsure = true;
      }
      return unsure ? null : false;
    }
    // How it was cast (601.2), when the table recorded it; otherwise the players say.
    case 'kicked': { const ci = castInfo(env); return ci ? (ci.kicked ?? 0) > 0 : null; }
    case 'cast_from_graveyard': { const ci = castInfo(env); return ci ? (ci.from ?? 'hand') === 'graveyard' : notCast(env); }
    case 'cast_from_exile': { const ci = castInfo(env); return ci ? (ci.from ?? 'hand') === 'exile' : notCast(env); }
    // (Only the resolution that discarded knows: rules/stack/resolve.ts.)
    case 'discarded_this_way': return null;
    case 'cast_from_hand': { const ci = castInfo(env); return ci ? (ci.from ?? 'hand') === 'hand' : notCast(env); }
    case 'was_cast': return castInfo(env) ? true : notCast(env);
    // 702.148a: cast for its cleave cost.
    case 'cleave_paid': { const ci = castInfo(env); return ci ? ci.alt === 'cleave' : notCast(env); }
    // 118.9: cast for the card's own printed alternative cost (noted as it was cast).
    case 'alt_cost_paid': { const ci = castInfo(env); return ci ? !!ci.ownAlt : notCast(env); }
    // Cast through the card's own permission to be cast from where it was (noted as it was cast).
    case 'cast_this_way': { const ci = castInfo(env); return ci ? !!ci.ownPermission : notCast(env); }
    // 702.30a: it came under your control since your last upkeep began (one the engine never saw enter: long ago).
    case 'new_since_last_upkeep': {
      const iid = env.sourceIid, o = env.overlay;
      if (!iid || !o) return null;
      const since = Math.max(o.entered?.[iid]?.turn ?? -1, o.controlSince?.[iid] ?? -1);
      if (since < 0) return false;
      const last = o.turnStarts?.[String(env.controller)];
      const before = env.table.activeSeat === env.controller && last === env.table.turn ? o.turnStartsBefore?.[String(env.controller)] : last;
      return before === undefined || since >= before;
    }
    case 'text': return evalWords(c.text, env);
    default:
      // Facts the table doesn't record (exerted, suspected, saddled, a gift promised, bargained, cleave paid,
      // a condition in words): unknown, and the caller asks the player — never taken as true.
      return null;
  }
}

/**
 * A permanent the engine saw enter without being cast (put onto the battlefield, a token): false for
 * "if you cast it" questions. null when the engine has no record of how it got there.
 */
function notCast(env: CondEnv): false | null {
  const iid = env.sourceIid;
  if (!iid || env.cast) return null;
  const card = env.table.cards[iid];
  if (card?.isToken) return false;
  const was = thisWas(env);
  if (was?.was?.entered && !was.faceDown) return was.was.cast ? null : false;
  return env.overlay?.entered?.[iid] && env.table.players.some((p) => p.zones.battlefield.includes(iid)) ? false : null;
}

/** Effects that leave the number of permanents, cards and counters as it is: after any other, a number counted now may not be the one a later part finds. */
const KEEPS_COUNTS = new Set<string>(['choose', 'gain_life', 'lose_life', 'damage', 'scry', 'shuffle', 'reveal', 'look_at', 'grant', 'tap', 'untap', 'add_mana', 'prevent', 'set_life']);

/** Where an effect's X stands for the number itself. */
const X_IN = new Set(['amount', 'count', 'countAmount', 'times', 'multiply', 'value', 'power', 'toughness']);
/**
 * For the words a question shows (never for the rules): every amount inside `x` the engine can work out now
 * replaced by its number ("mana value less than its mana value" → "less than 5", "deal damage equal to its
 * power" → "deal 7 damage"). Amounts it can't work out stay as they are.
 */
export function withKnownAmounts<T>(x: T, env: CondEnv & { /** "That" is something not chosen yet (the target being asked for): an amount about it isn't known (608.2h). */ noThat?: boolean; /** Only the numbers that can't change before it resolves: about something that has left (608.2h), the X paid, "that much". */ settled?: boolean; /** What this effect or ability does before this part: what those parts can change isn't known yet (608.2c). */ before?: readonly Effect[] }): T {
  const isAmount = (o: Record<string, unknown>) => 'countOf' in o || ('counters' in o && 'on' in o) || ('stat' in o && 'of' in o) || 'aggregate' in o || 'devotion' in o || 'countPlayers' in o;
  // The X paid or chosen for this spell or ability (107.3), when it is known.
  // (Or for the one that set this one off: "pay {X}. When you do, … X damage", 107.3e, 603.12.)
  const paidX = env.cast?.x ?? env.context?.x;
  const walk = (v: unknown, depth: number): unknown => {
    if (!v || typeof v !== 'object' || depth > 12) return v;
    // "That many": the number the trigger is about, until an earlier part made another one.
    if ((v as { ref?: unknown }).ref === 'that_much' && typeof env.context?.amount === 'number' && !env.before?.length) return env.context.amount;
    if (Array.isArray(v)) return v.map((y) => walk(y, depth + 1));
    const o = v as Record<string, unknown>;
    if (isAmount(o)) {
      // "Create a Food token, then earthbend X, where X is twice the number of Foods you control": not today's number.
      if (env.before?.some((e) => !KEEPS_COUNTS.has(e.kind)) && ('countOf' in o || 'aggregate' in o || 'devotion' in o || 'counters' in o)) return v;
      if (env.settled && !(env.context?.lki && !('countOf' in o) && !('aggregate' in o) && !('devotion' in o) && JSON.stringify(o).includes('"quantifier":"that"'))) return v;
      if (env.noThat && JSON.stringify(o).includes('"quantifier":"that"')) return v;
      try { const n = evalAmount(o as never, env); if (typeof n === 'number') return n; } catch { /* words only */ }
      return v;
    }
    const out: Record<string, unknown> = {};
    // (What a token or a creature gains is an ability of its own: its numbers are its own to count, whenever it is asked.)
    for (const [k, y] of Object.entries(o)) out[k] = k === 'abilities' ? y : y === 'X' && paidX !== undefined && X_IN.has(k) ? paidX : walk(y, depth + 1);
    // "Twice the number of Vehicles you control", "that plus one", once the number inside is known: the number itself.
    if (typeof out.multiply === 'number' && typeof out.by === 'number') return out.round === 'down' ? Math.floor(out.multiply * out.by) : out.round === 'up' ? Math.ceil(out.multiply * out.by) : out.multiply * out.by;
    if (Array.isArray(out.sum) && out.sum.length && out.sum.every((y) => typeof y === 'number')) return (out.sum as number[]).reduce((m, y) => m + y, 0);
    return out;
  };
  return walk(x, 0) as T;
}
