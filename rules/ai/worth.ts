/**
 * "How good would this be for me now?" — a rough number for a list of effects, from the board as the computer's
 * seat sees it (never card names): what it destroys of theirs less what it destroys of mine, cards, tokens, mana,
 * life. The scale is that of the player's `value` (mana value plus power and toughness): a card is worth about 3.
 * Used to choose modes, the best of several abilities, X of a sweeper, and to weigh sweepers (rules/ai/player.ts).
 * It is only a ranking: what it can't judge counts a little (1), so nothing is ruled out for being unknown.
 */
import { defManaValue } from '@/rules/engine/halves';
import type { Amount, Effect, ObjectSpec, Who } from '@/rules/behaviour/types';
import { evalAmount, evalCondition } from '@/rules/engine/conditions';
import { fitsObject } from '@/rules/engine/objects';
import { amountNow, condEnv, doesNothing, holdsFor, seatsOf, type UsefulCtx } from './useful';

export interface WorthCtx extends UsefulCtx {
  /** What a permanent is worth (the player's own `value`). */
  value: (iid: string) => number;
  /** Can this creature of mine still attack this turn? (evasion and pumps until end of turn are worth nothing otherwise) */
  canAttack?: (iid: string) => boolean;
  /** A creature that could attack this turn if it had haste. */
  wantsHaste?: (iid: string) => boolean;
  /** Inside an "if" about the target: the permanents for which this part happens. */
  happensTo?: (iid: string) => boolean;
}

const isSpec = (x: unknown): x is ObjectSpec => !!x && typeof x === 'object' && typeof (x as { quantifier?: unknown }).quantifier === 'string';
const ALL = new Set(['all', 'each', 'another_each']);

/** The permanents that fit a description now (hidden zones and other zones: none; one it can't judge is left out). */
export function fitting(spec: ObjectSpec, cx: UsefulCtx): string[] {
  if (spec.zone && spec.zone !== 'battlefield') return [];
  if (spec.quantifier === 'this') return cx.sourceIid ? [cx.sourceIid] : [];
  if (spec.quantifier === 'that' || spec.quantifier === 'enchanted' || spec.quantifier === 'equipped') return [];
  const env = condEnv(cx);
  const s = { ...spec, quantifier: /another/.test(spec.quantifier) ? 'another' : 'a', count: undefined, min: undefined, countAmount: undefined, orPlayer: undefined } as ObjectSpec;
  const out: string[] = [];
  for (const iid of cx.ev.table.players.flatMap((p) => p.zones.battlefield)) {
    const o = cx.chars(iid);
    if (o && fitsObject(s, o, { controller: cx.seat, sourceIid: cx.sourceIid, amount: (a: Amount) => evalAmount(a, env) }) === true) out.push(iid);
  }
  return out;
}

/** The effects with X as the number chosen for it. */
export function withX(effects: Effect[], x: number): Effect[] {
  const walk = (v: unknown): unknown => {
    if (v === 'X') return x;
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(walk);
    return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, walk(y)]));
  };
  return walk(effects) as Effect[];
}

/** Every effect inside these, "if", "may" and the like opened (modes not: they are a choice). */
export function flat(effects: Effect[] | undefined): Effect[] {
  return (effects ?? []).flatMap((e): Effect[] => {
    switch (e.kind) {
      case 'if': return [...flat(e.then), ...flat(e.else)];
      case 'may': return [...flat(e.effects), ...flat(e.ifDo)];
      case 'unless_pays': case 'repeat': case 'reflexive': case 'for_each': return flat(e.effects);
      default: return [e];
    }
  });
}

const FLIES = 1;

/** What one effect does to a player, as that player would count it (cards, life, tokens). 0: nothing to a player. */
export function playerSwing(e: Effect, cx: UsefulCtx): number {
  const n = (a: Amount | undefined) => amountNow(a, cx) ?? 2;
  switch (e.kind) {
    case 'draw': return 3 * n(e.amount);
    case 'discard': return e.amount === 'hand' ? -5 : -2 * n(e.amount);
    case 'gain_life': return 0.4 * n(e.amount);
    case 'lose_life': return -0.5 * n(e.amount);
    case 'damage': return -0.5 * n(e.amount);
    case 'mill': return -0.3 * n(e.amount);
    case 'scry': case 'surveil': return 0.5;
    case 'create_token': {
      const t = e.token as { power?: unknown; toughness?: unknown };
      const pt = Number(t.power) + Number(t.toughness);
      return n(e.amount) * (Number.isFinite(pt) ? Math.max(1, 0.6 * pt) + FLIES : 2);
    }
    case 'search_library': return e.to === 'battlefield' || e.to === 'hand' ? 4 : 2;
    case 'dig': case 'reveal_until': return 3;
    case 'impulse': case 'cast_free': case 'may_play': return 3;
    case 'sacrifice': return -4;
    case 'add_mana': return amountNow(e.amount ?? 1, cx) ?? 1;
    case 'extra_turn': return 15;
    case 'extra_combat': return 3;
    case 'extra_land': return 1;
    case 'win_game': return 1000;
    case 'lose_game': return -1000;
    case 'exile': return isSpec(e.what) && e.what.noun === 'graveyard' ? -1 : 0;
    default: return 0;
  }
}

/** Players named by `who`, with the sign of what happens to them for me: mine +, an opponent's −. */
function forPlayers(e: Effect, who: Who | undefined, cx: WorthCtx): number {
  const swing = playerSwing(e, cx);
  if (/target|chosen/.test(String(who ?? 'you'))) return Math.abs(swing); // it picks the player it suits (playerWorth)
  if (who && /that_player|controller|owner/.test(String(who))) return -Math.abs(swing) * 0.5;
  const seats = seatsOf(who, cx);
  if (!seats) return 0;
  const loss = e.kind === 'lose_life' || e.kind === 'damage' ? amountNow(e.amount, cx) : null;
  return seats.reduce((n, s) => {
    if (loss !== null && loss >= (cx.view.players[s]?.life ?? 0)) return n + (s === cx.seat ? -1000 : 100);
    return n + (s === cx.seat ? swing : -swing);
  }, 0);
}

/** Does this much damage (or −N toughness) kill it? */
function dies(iid: string, n: number, cx: UsefulCtx, damage: boolean): boolean {
  const o = cx.chars(iid);
  if (!o || !/\bCreature\b/i.test(o.typeLine)) return false;
  if (damage && o.keywords?.includes('indestructible')) return false;
  return (o.toughness ?? 0) - (cx.ev.overlay.damage?.[iid] ?? 0) <= n;
}

/** How much these effects are worth to me now. */
export function worthOf(effects: Effect[], cx: WorthCtx): number {
  return effects.reduce((n, e) => n + worth1(e, cx), 0) + (massReturn(effects, cx) ?? 0);
}

/**
 * The creatures these effects bring back from the graveyards all at once: mine less theirs ("return all creature cards …",
 * or every graveyard exiled first and those cards put onto the battlefield after). Null: they do no such thing.
 */
export function massReturn(effects: Effect[], cx: UsefulCtx): number | null {
  const back = effects.find((e): e is Extract<Effect, { kind: 'return_from_graveyard' }> => e.kind === 'return_from_graveyard' && e.to === 'battlefield' && isSpec(e.what) && ALL.has(e.what.quantifier));
  const away = effects.findIndex((e) => e.kind === 'exile' && ALL.has(e.what.quantifier) && e.what.zone === 'graveyard');
  const then = away >= 0 && effects.slice(away + 1).some((e) => e.kind === 'move' && e.from === 'exile' && e.to === 'battlefield' && !!e.what.exiledWith);
  const spec = back?.what ?? (then ? (effects[away] as Extract<Effect, { kind: 'exile' }>).what : null);
  if (!spec || spec.stat || spec.subtypes?.length) return null;
  const whose = spec.controller ?? spec.owner;
  let n = 0;
  for (const p of cx.view.players) {
    if (p.lost || (whose === 'you' && p.seat !== cx.seat) || (whose === 'opponent' && p.seat === cx.seat)) continue;
    for (const i of p.zones.graveyard) {
      const d = cx.view.defs[cx.view.cards[i]?.defId];
      const line = (d?.typeLine ?? '').split(' // ')[0].toLowerCase();
      if (!d || (spec.types ?? []).some((t) => !line.includes(String(t).toLowerCase()))) continue;
      const worth = (defManaValue(d) ?? 0) + (Number(d.power) || 0) + (Number(d.toughness) || 0);
      n += p.seat === cx.seat || back?.underControlOf === 'you' ? worth : -worth;
    }
  }
  return n;
}

function worth1(e: Effect, cx: WorthCtx): number {
  if (doesNothing(e, cx)) return 0;
  const mineIs = (iid: string) => cx.view.cards[iid]?.controller === cx.seat;
  /** Harm: a sweep counts theirs less mine; one target counts the best of theirs (or my least, when only mine fit). */
  const harm = (spec: ObjectSpec, share: number, hits: (iid: string) => boolean = () => true): number => {
    const all = fitting(spec, cx).filter((i) => hits(i) && (!cx.happensTo || cx.happensTo(i)));
    const v = (iid: string) => cx.value(iid) * share;
    if (ALL.has(spec.quantifier)) return all.reduce((n, i) => n + (mineIs(i) ? -v(i) : v(i)), 0);
    const theirs = all.filter((i) => !mineIs(i)).map(v).sort((a, b) => b - a);
    const k = typeof spec.count === 'number' ? spec.count : 1;
    if (theirs.length) return theirs.slice(0, k).reduce((n, x) => n + x, 0);
    return all.length && !/up_to|any_number/.test(spec.quantifier) ? -Math.min(...all.map(v)) : 0;
  };
  /** Help: per permanent of mine it reaches. */
  const help = (spec: ObjectSpec, each: number, fits: (iid: string) => boolean = () => true): number => {
    if (spec.quantifier === 'this' || spec.quantifier === 'that' || spec.quantifier === 'enchanted' || spec.quantifier === 'equipped') return each;
    const all = fitting(spec, cx).filter((i) => fits(i) && (!cx.happensTo || cx.happensTo(i)));
    const mine = all.filter(mineIs).length;
    if (ALL.has(spec.quantifier)) return each * (mine - (all.length - mine));
    return Math.min(mine, typeof spec.count === 'number' ? spec.count : 1) * each;
  };
  const attacks = (iid: string) => (cx.canAttack ? cx.canAttack(iid) : true);
  switch (e.kind) {
    case 'if': {
      let holds: boolean | null = null;
      try { holds = evalCondition(e.condition, condEnv(cx)); } catch { /* not known: half */ }
      // "If its mana value is 2 or less, destroy target creature": worth what it does to the targets it works on.
      if (holds === null && cx.ev.table.players.some((p) => p.zones.battlefield.some((i) => holdsFor(e.condition, i, cx) !== null))) {
        const when = (yes: boolean): WorthCtx => ({ ...cx, happensTo: (i) => holdsFor(e.condition, i, cx) === yes && (!cx.happensTo || cx.happensTo(i)) });
        return Math.max(worthOf(e.then, when(true)), worthOf(e.else ?? [], when(false)));
      }
      return holds === true ? worthOf(e.then, cx) : holds === false ? worthOf(e.else ?? [], cx) : worthOf(e.then, cx) / 2;
    }
    case 'may': return Math.max(0, worthOf([...e.effects.filter((x) => x.kind !== 'pay'), ...(e.ifDo ?? [])], cx));
    case 'unless_pays': case 'reflexive': return worthOf(e.effects, cx);
    case 'repeat': return worthOf(e.effects, cx) * Math.max(1, amountNow(e.times, cx) ?? 1);
    case 'for_each': return worthOf(e.effects, cx);
    case 'choose_modes': return e.modes.map((m) => worthOf(m, cx)).sort((a, b) => b - a).slice(0, Math.max(1, e.min)).reduce((n, x) => n + x, 0);
    case 'choose_one': return Math.max(...e.options.map((m) => worthOf(m, cx)));
    case 'destroy': return harm(e.what, 1, (i) => !cx.chars(i)?.keywords?.includes('indestructible'));
    case 'exile': return e.what.noun === 'graveyard' ? 0.5 : e.what.zone && e.what.zone !== 'battlefield' ? 0.5 : harm(e.what, 1.05);
    case 'bounce': return harm(e.what, 0.5);
    case 'gain_control': return harm(e.what, 1.5);
    case 'shuffle': return e.what ? harm(e.what, 0.9) : 0;
    case 'tap': return harm(e.what, 0.15, (i) => !cx.view.cards[i]?.tapped);
    case 'damage': {
      const n = amountNow(e.amount, cx);
      if (isSpec(e.to)) return harm(e.to, 1, (i) => n === null || dies(i, n, cx, true));
      if (e.to === 'any_target' || e.to === 'target_player_or_planeswalker') {
        const low = Math.min(...cx.view.players.filter((p) => p.seat !== cx.seat && !p.lost).map((p) => p.life));
        if (n !== null && n >= low) return 100;
        const kill = e.to === 'any_target' ? cx.ev.table.players.flatMap((p) => p.zones.battlefield).filter((i) => !mineIs(i) && (n === null || dies(i, n, cx, true)) && /\bCreature\b/i.test(cx.chars(i)?.typeLine ?? '')) : [];
        return Math.max(0.5 * (n ?? 2), ...kill.map((i) => cx.value(i)));
      }
      return forPlayers(e, e.to as Who, cx);
    }
    case 'pump': {
      const p = amountNow(e.power, cx), t = amountNow(e.toughness, cx);
      if ((p ?? 0) < 0 || (t ?? 0) < 0) return harm(e.what, 1, (i) => t !== null && t < 0 && dies(i, -t, cx, false));
      return help(e.what, ((p ?? 1) + (t ?? 1)) * 0.4, attacks);
    }
    case 'add_counters': {
      if (!isSpec(e.what)) return forPlayers({ kind: 'gain_life', who: e.what, amount: 2 } as Effect, e.what, cx);
      const n = amountNow(e.amount, cx) ?? 1;
      if (/^-1\/-1$/.test(e.counter)) return harm(e.what, 1, (i) => dies(i, n, cx, false));
      if (/^(stun|bribery)$/.test(e.counter)) return harm(e.what, 0.4);
      return help(e.what, /^\+\d\/\+\d$/.test(e.counter) ? 1.5 * n : /charge/.test(e.counter) ? 0.2 : 1);
    }
    case 'grant': if (cx.wantsHaste && e.duration === 'end_of_turn' && e.keywords.length === 1 && /^haste$/i.test(e.keywords[0])) return help(e.what, 2, cx.wantsHaste);
      return e.removeAll || (e.remove?.length && !e.keywords.length) ? harm(e.what, 0.5) : help(e.what, 1, e.duration === 'end_of_turn' ? attacks : undefined);
    case 'untap': return help(e.what, 1, (i) => !!cx.view.cards[i]?.tapped);
    case 'becomes': return e.loseAbilities ? harm(e.what, 0.6) : e.power !== undefined || e.copyOf ? 1 : 0.2;
    case 'rule': {
      const r = e.rule as { kind?: string; action?: string; what?: ObjectSpec };
      if (r.kind === 'cant' && r.what && r.action === 'be_blocked') return help(r.what, 2, attacks);
      return r.kind === 'cant' && r.what ? harm(r.what, 0.2) : 0.5;
    }
    case 'fight': return harm(e.b, 0.7);
    case 'sacrifice': {
      const seats = seatsOf(e.who, cx);
      if (!seats) return 2;
      return seats.reduce((n, s) => {
        const of = fitting({ ...e.what, controller: undefined }, cx).filter((i) => cx.view.cards[i]?.controller === s).map((i) => Math.max(2.5, cx.value(i))).sort((a, b) => a - b);
        const k = typeof e.what.count === 'number' ? e.what.count : ALL.has(e.what.quantifier) ? of.length : 1;
        const lost = of.slice(0, k).reduce((m, x) => m + x, 0);
        return n + (s === cx.seat ? -lost : lost);
      }, 0);
    }
    case 'return_from_graveyard': return e.to === 'battlefield' && ALL.has(e.what.quantifier) && massReturn([e], cx) !== null ? 0 : 4; // (all of them: counted in worthOf)
    // ("Put a creature card from your hand onto the battlefield": anything at all, from a hand I don't see.)
    case 'move': return e.from === 'hand' && e.to === 'battlefield' && (cx.view.players[cx.seat]?.zones.hand.length ?? 0) > 0 && !cx.view.players[cx.seat].zones.hand.some((i) => cx.view.defs[cx.view.cards[i]?.defId]) ? 6 : e.from === 'hand' ? 0.5 : 1;
    case 'keyword_action': {
      if (e.name === 'goad') {
        const what = isSpec(e.what) ? e.what : null;
        const them = what ? (what.controller === 'that_player' ? fitting({ ...what, controller: 'opponent' }, cx) : fitting(what, cx)) : [];
        // A creature goaded already gains nothing; with one opponent it only has to attack me.
        const live = cx.view.players.filter((p) => !p.lost).length;
        return them.some((i) => !cx.chars(i)?.goaded) ? (live > 2 ? 2 : 0.3) : 0;
      }
      return e.name === 'investigate' || e.name === 'discover' ? 2 : 1;
    }
    case 'draw': case 'discard': case 'gain_life': case 'lose_life': case 'mill': case 'scry': case 'surveil': case 'create_token':
    case 'search_library': case 'dig': case 'reveal_until': case 'cast_free': case 'may_play': case 'add_mana': case 'extra_turn':
    case 'extra_land': case 'win_game': case 'lose_game': return forPlayers(e, (e as { who?: Who }).who, cx);
    case 'impulse': return forPlayers(e, e.who, cx);
    case 'extra_combat': return 3;
    default: return 1;
  }
}

/** What these effects do to the player they target, counted as that player: above 0 it is worth choosing oneself. */
export function targetPlayerSwing(effects: Effect[], cx: UsefulCtx): number {
  return flat(effects).reduce((n, e) => {
    const who = e.kind === 'damage' ? e.to : (e as { who?: unknown }).who;
    const graveyard = e.kind === 'exile' && e.what.noun === 'graveyard' && e.what.owner === 'target_player';
    return graveyard || (typeof who === 'string' && /^target_/.test(who)) ? n + playerSwing(e, cx) : n;
  }, 0);
}

/** Life the targeted player loses by these effects, as far as known. */
export function targetPlayerLoss(effects: Effect[], cx: UsefulCtx): number {
  return flat(effects).reduce((n, e) => ((e.kind === 'lose_life' && /^target_/.test(String(e.who))) || (e.kind === 'damage' && /^target_player/.test(String(e.to))) ? n + (amountNow(e.amount, cx) ?? 0) : n), 0);
}

/** Damage and life loss these effects can put on one opponent, whoever they pick; 0 when none or unknown. */
export function faceDamage(effects: Effect[], cx: UsefulCtx): number {
  return flat(effects).reduce((n, e) => {
    if (e.kind === 'lose_life' && /opponent|target_player|each_player/.test(String(e.who))) return n + (amountNow(e.amount, cx) ?? 0);
    if (e.kind === 'damage' && (isSpec(e.to) ? !!e.to.orPlayer : /any_target|target_player|opponent|each_player/.test(String(e.to)))) return n + (amountNow(e.amount, cx) ?? 0);
    return n;
  }, 0);
}

/** Does an ability's or a static's text use counters of this kind (counts them, removes them), other than by adding them? */
export function readsCounter(behaviour: unknown, kind: string): boolean {
  let yes = false;
  const walk = (v: unknown) => {
    if (yes || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(walk); return; }
    const o = v as Record<string, unknown>;
    if (o.kind !== 'add_counters' && (o.counter === kind || o.counters === kind || o.hasCounter === kind || o.whileCounter === kind)) { yes = true; return; }
    Object.values(o).forEach(walk);
  };
  walk(behaviour);
  return yes;
}

/** Counters that matter on any permanent that has them, without a card reading them. */
export const COUNTERS_THAT_ACT = /^([+-]\d\/[+-]\d|loyalty|stun|shield|finality|lore|time|level|defense|flying|trample|haste|menace|reach|deathtouch|lifelink|vigilance|hexproof|indestructible|first strike|double strike|.*strike|poison|energy|experience|rad|age|fade|bounty)$/i;

