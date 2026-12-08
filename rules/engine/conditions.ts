/**
 * Conditions ("if you control five or more Mountains", "if an opponent controls
 * more lands than you", "if you gained life this turn") evaluated on the table.
 * Used for intervening "if" clauses (603.4) when a trigger would trigger and
 * again on resolution, and for "if" effects.
 *
 * null = the engine can't tell (a condition still in words, a fact it doesn't
 * track): callers ask the players instead of guessing.
 */
import type { CastInfo, SeatId, TableState } from '@/game/types';
import type { Amount, Condition, ObjectSpec, Who } from '../behaviour/types';
import { currentPT, type RulesOverlay } from '../state/overlay';
import type { TriggerContext } from '../stack/stack';
import { castsThisTurn, matches, type TurnMemory } from '../stack/triggers';
import { compare, fitsObject, objInfo, type ObjInfo } from './objects';

export interface CondEnv {
  table: TableState;
  overlay?: RulesOverlay;
  /** Whose point of view ("you"). */
  controller: SeatId;
  sourceIid?: string | null;
  context?: TriggerContext;
  memory?: TurnMemory;
  /** Characteristics of a permanent now (layers); default: printed values, counters and pumps. */
  infoOf?: (iid: string) => ObjInfo | null;
  /** How the spell being resolved was cast (for a permanent, the overlay's record is used). */
  cast?: CastInfo;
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
    const def = env.table.defs[card.copyOf ?? card.defId] ?? env.table.defs[card.defId];
    const cost = def?.manaCost ?? '';
    for (const m of cost.matchAll(/\{([^}]+)\}/g)) if (m[1].toUpperCase().split('/').some((x: string) => want.has(x))) n++;
  }
  return n;
}

/** How the object a condition is about was cast: the spell itself, or the permanent it became. undefined = not known. */
function castInfo(env: CondEnv): CastInfo | undefined {
  return env.cast ?? (env.sourceIid ? env.overlay?.castOf?.[env.sourceIid] : undefined);
}

function info(env: CondEnv, iid: string): ObjInfo | null {
  if (env.infoOf) return env.infoOf(iid);
  const c = env.table.cards[iid];
  return c ? objInfo(env.table, iid, { pt: currentPT(c, env.table.defs[c.defId], env.overlay) }) : null;
}

const live = (env: CondEnv) => env.table.players.filter((p) => !p.lost).map((p) => p.seat);

/** Players a `Who` names here; `pick` stands in for "an opponent" when trying each one. */
function seatsOf(w: Who | undefined, env: CondEnv, pick?: SeatId): SeatId[] | null {
  switch (w ?? 'you') {
    case 'you': return [env.controller];
    case 'any_opponent': return pick !== undefined ? [pick] : null;
    case 'each_opponent': return live(env).filter((s) => s !== env.controller);
    case 'each_player': return live(env);
    case 'that_player': return env.context?.player !== undefined ? [env.context.player] : null;
    default: return null;
  }
}

/** Count permanents on the battlefield that fit `spec` (null if any can't be checked). */
function count(spec: ObjectSpec, env: CondEnv, pick?: SeatId): number | null {
  let n = 0;
  const controller = spec.controller === 'any_opponent' ? pick : undefined;
  if (spec.controller === 'any_opponent' && pick === undefined) return null;
  const s: ObjectSpec = controller !== undefined ? { ...spec, controller: undefined } : spec;
  for (const iid of env.table.players.flatMap((p) => p.zones.battlefield)) {
    const o = info(env, iid);
    if (!o) continue;
    if (controller !== undefined && o.controller !== controller) continue;
    // "another creature" doesn't count the source itself.
    const m = fitsObject({ ...s, quantifier: s.quantifier === 'this' || s.quantifier === 'that' || s.quantifier === 'another' ? s.quantifier : 'a' }, o, {
      controller: env.controller, sourceIid: env.sourceIid, thatIid: env.context?.iid, thatPlayer: env.context?.player,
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

export function evalAmount(a: Amount, env: CondEnv, pick?: SeatId): number | null {
  if (typeof a === 'number') return a;
  // X: the value chosen as the spell was cast (107.3), for the spell or the permanent it became.
  if (a === 'X') return castInfo(env)?.x ?? null;
  if (typeof a !== 'object') return null;
  if ('countOf' in a) return count(a.countOf, env, pick);
  if ('devotion' in a) {
    const colors = a.devotion === 'chosen_color' ? (env.chosenColor ? [env.chosenColor] : null) : a.devotion;
    return colors ? devotion(env, env.controller, colors) : null;
  }
  if ('countPlayers' in a) return a.countPlayers === 'opponents' ? live(env).length - 1 : live(env).length;
  if ('ref' in a) {
    const who = typeof a.of === 'string' ? seatsOf(a.of, env, pick) : a.of === undefined ? [env.controller] : null;
    const one = who && who.length === 1 ? who[0] : null;
    switch (a.ref) {
      // The goldfish (solo table, seat -1) keeps its life beside the table.
      case 'life_total': return one === null ? null : one < 0 ? env.overlay?.goldfish?.life ?? null : env.table.players[one]?.life ?? null;
      // 702.105a (dethrone): the most life any player still in the game has.
      case 'greatest_life_total': return Math.max(...live(env).map((s) => env.table.players[s].life), ...(env.overlay?.goldfish ? [env.overlay.goldfish.life] : []));
      case 'cards_in_hand': return one === null ? null : env.table.players[one]?.zones.hand.length ?? 0;
      case 'life_gained_this_turn': return one === null ? null : lifeThisTurn(env, one, 1);
      case 'life_lost_this_turn': return one === null ? null : lifeThisTurn(env, one, -1);
      case 'that_much': return env.context?.amount ?? null;
      case 'commander_casts': return one === null ? null : Object.values(env.table.players[one].commanderCasts).reduce((x, y) => x + y, 0);
      case 'times_kicked': { const ci = castInfo(env); return ci ? ci.kicked ?? 0 : null; }
      case 'mana_spent_to_cast': {
        const of = typeof a.of === 'object' && a.of.quantifier === 'that' ? env.context?.iid : env.sourceIid;
        const ci = of === env.sourceIid ? castInfo(env) : of ? env.overlay?.castOf?.[of] : undefined;
        // A permanent that wasn't cast (put onto the battlefield) had no mana spent to cast it.
        if (!ci) return of && of !== env.sourceIid && env.table.players.some((p) => p.zones.battlefield.includes(of)) ? 0 : null;
        return ci.manaSpent ?? (ci.free ? 0 : null);
      }
      case 'spells_cast_this_turn': return one === null || !env.memory ? null : castsThisTurn(env.memory, env.table.turn, one).length;
      default: return null;
    }
  }
  if ('stat' in a && 'of' in a && (a.stat === 'power' || a.stat === 'toughness')) {
    const iid = a.of.quantifier === 'this' ? env.sourceIid : a.of.quantifier === 'that' ? env.context?.iid : null;
    const o = iid ? info(env, iid) : null;
    return o?.[a.stat] ?? null;
  }
  const each = (spec: ObjectSpec) => env.table.players.flatMap((p) => p.zones.battlefield).flatMap((iid) => {
    const o = info(env, iid);
    if (!o) return [];
    const m = fitsObject({ ...spec, quantifier: spec.quantifier === 'this' || spec.quantifier === 'that' ? spec.quantifier : 'a' }, o, { controller: env.controller, sourceIid: env.sourceIid, thatIid: env.context?.iid, thatPlayer: env.context?.player });
    return m === true ? [o] : m === null ? [null] : [];
  });
  if ('aggregate' in a) {
    const objs = each(a.among);
    if (objs.includes(null)) return null;
    const vals = (objs as ObjInfo[]).map((o) => (a.stat === 'power' ? o.power : a.stat === 'toughness' ? o.toughness : o.manaValue));
    if (vals.some((v) => v === undefined)) return null;
    const nums = vals as number[];
    return a.aggregate === 'greatest' ? (nums.length ? Math.max(...nums) : 0) : nums.reduce((x, y) => x + y, 0);
  }
  if ('counters' in a && 'on' in a) {
    const iid = a.on.quantifier === 'this' ? env.sourceIid : a.on.quantifier === 'that' ? env.context?.iid : null;
    const o = iid ? info(env, iid) : null;
    return o?.counters ? o.counters[a.counters] ?? 0 : null;
  }
  if ('distinct' in a) {
    const objs = each(a.among);
    if (objs.includes(null)) return null;
    const key = (o: ObjInfo) => (a.distinct === 'name' ? o.name : a.distinct === 'power' ? o.power : a.distinct === 'color' ? undefined : o.typeLine.split(' — ')[0]);
    if (a.distinct === 'color') return new Set((objs as ObjInfo[]).flatMap((o) => o.colors ?? [])).size;
    if (a.distinct === 'card_type') return new Set((objs as ObjInfo[]).flatMap((o) => o.typeLine.split(' — ')[0].split(' ').filter((t) => !['Legendary', 'Basic', 'Snow', 'World'].includes(t)))).size;
    return new Set((objs as ObjInfo[]).map(key)).size;
  }
  if ('multiply' in a) { const v = evalAmount(a.multiply, env, pick); return v === null ? null : (a.round === 'up' ? Math.ceil : Math.floor)(v * a.by); }
  if ('sum' in a) { const vs = a.sum.map((x) => evalAmount(x, env, pick)); return vs.some((v) => v === null) ? null : (vs as number[]).reduce((x, y) => x + y, 0); }
  if ('thisTurn' in a && !a.total) {
    if (!env.memory) return null;
    return env.memory.events.filter((e) => matches(a.thisTurn, e, { iid: env.sourceIid ?? '', controller: env.controller }) === true).length;
  }
  return null;
}

/** Does any of the opponents make this true? Tries each one in place of "an opponent". */
function usesAnyOpponent(x: unknown): boolean {
  return JSON.stringify(x).includes('"any_opponent"');
}

export function evalCondition(c: Condition, env: CondEnv): boolean | null {
  if (typeof c === 'string') return null;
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
      return c.whose === 'your' ? active === env.controller : active !== env.controller;
    }
    case 'your_main_phase':
      return env.table.step === undefined ? null : env.table.activeSeat === env.controller && (env.table.step === 'main1' || env.table.step === 'main2');
    case 'first_combat_this_turn':
      if (!env.memory) return null;
      return env.memory.events.filter((e) => e.kind === 'step' && e.step === 'beginning_of_combat').length <= 1;
    case 'that_is': {
      const iid = c.what.quantifier === 'this' ? env.sourceIid : env.context?.iid;
      const o = iid ? info(env, iid) : null;
      if (!o) return null;
      return fitsObject({ ...c.what, quantifier: 'a' }, o, { controller: env.controller, sourceIid: env.sourceIid, thatIid: env.context?.iid, thatPlayer: env.context?.player });
    }
    case 'this_turn': {
      if (!c.event || !env.memory) return null;
      const evs = env.memory.turn === env.table.turn ? env.memory.events : [];
      let unsure = false;
      for (const e of evs) {
        const m = matches(c.event, e, { iid: env.sourceIid ?? '', controller: env.controller });
        if (m) return true;
        if (m === null) unsure = true;
      }
      return unsure ? null : false;
    }
    // How it was cast (601.2), when the table recorded it; otherwise the players say.
    case 'kicked': { const ci = castInfo(env); return ci ? (ci.kicked ?? 0) > 0 : null; }
    case 'cast_from_graveyard': { const ci = castInfo(env); return ci ? (ci.from ?? 'hand') === 'graveyard' : null; }
    case 'cast_from_hand': { const ci = castInfo(env); return ci ? (ci.from ?? 'hand') === 'hand' : null; }
    case 'was_cast': return castInfo(env) ? true : null;
    // 702.148a: cast for its cleave cost.
    // 702.143: cast for its foretell cost.
    case 'foretold': { const ci = castInfo(env); return ci ? ci.alt === 'foretell' : null; }
    case 'cleave_paid': { const ci = castInfo(env); return ci ? ci.alt === 'cleave' : null; }
    // "only if this permanent is attached to a creature" (reconfigure, 702.151a).
    // 702.131c: the city's blessing, once a player has it (the engine gives it: rules/engine/keywordAbilities.ts `ascended`).
    case 'city_blessing': return env.overlay ? !!env.overlay.cityBlessing?.[String(env.controller)] : null;
    case 'attached': return env.sourceIid ? !!env.table.cards[env.sourceIid]?.attachedTo : null;
    default:
      // Facts the table doesn't record yet (exerted, the city's blessing…).
      return null;
  }
}
