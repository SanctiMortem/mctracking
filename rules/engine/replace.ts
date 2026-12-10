/**
 * Replacement effects (rule 614-616): proposed events are rewritten before
 * they happen.
 *
 *   replaceEvents(...)   tokens, counters, life gained/lost, cards going to a
 *                        graveyard ("exile it instead"), the commander's
 *                        zone-change choice (903.9b), extra draws
 *   entryEvents(...)     how a permanent enters: tapped (with "unless …" and
 *                        "you may pay 2 life"), untapped, with counters
 *   modifyDamage(...)    damage prevention and doubling/plus, as the affected
 *                        player orders them (616.1)
 *
 * When two or more replacement effects apply and their order changes the
 * result, the affected player (or the controller of the affected object)
 * chooses the order (616.1). `choose` asks them; without it the engine takes
 * the order that's best for that player and says so in `notes`.
 * Anything it can't do exactly is left as a note for the players.
 */
import { keywordEntryEvents } from './keywordAbilities';
import { FACE_DOWN_COPY_DEF, publicName } from '@/game/faceDown';
import type { CardDef, CastInfo, SeatId, TableEvent, TableState } from '@/game/types';
import type { Amount, CardBehaviour, Effect, ObjectSpec, ReplacementEffect, Who } from '../behaviour/types';
import type { Continuous, OverlayEvent } from '../state/overlay';
import { choiceOptions, type Answer, type Question } from '../stack/resolve';
import { charsFor, type Chars } from './characteristics';
import { evalAmount, evalCondition } from './conditions';
import { defIdOf, fitsObject, objInfo, type ObjInfo } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { activeReplacements, activeStatics, covers, type ActiveReplacement } from './statics';
import { enchantSpec } from './catalog';
import { tick } from './budget';
import { permanentQualities, playerQualities, qualityHit, qualityWords, sourceOf } from './protection';
import { predefinedTokenDef } from './tokens';
import { customTokenDef } from '@/game/actions';
import { countersBarred, drawCap, permanentCant, ruleSource, untapStep } from './restrictions';

export interface ReplaceCtx {
  view: EngineView;
  behaviourOf: BehaviourOf;
  /** Rules-overlay events a replacement produced (a Clone's copy exceptions), for the caller to apply. */
  overlayOut?: OverlayEvent[];
  /** Ask a player (order of replacement effects, the commander's zone, "pay 2 life?"). */
  choose?: (q: Question) => Answer;
  /** What the engine assumed or left to the players. */
  notes: string[];
  /** How the permanents entering now were cast (X for "enters with X +1/+1 counters"). */
  castOf?: Record<string, CastInfo>;
  /** Permanents entering now that weren't cast (returned from a graveyard, exile or a library): X is 0 for them (107.3m). */
  notCast?: string[];
  /** Damage each numbered prevention shield has prevented so far in this batch of damage (615.7), by the shield's `seq`. */
  shieldUsed?: Record<number, number>;
  /**
   * One-shot shields used by the damage worked out with this context ("the next time a source of your
   * choice would deal damage to you, prevent it"): the caller ends each (`effect_used`) and deals what it reflects.
   */
  used?: UsedShield[];
}

/** A one-shot prevention shield that just prevented damage. */
export interface UsedShield {
  seq: number;
  /** How much it prevented. */
  amount: number;
  /** Whose shield it was (the one who deals damage back). */
  by: SeatId;
  /** "… deals that much damage to that source's controller": the card dealing it, and to whom. */
  reflect?: { name: string; toSeat: SeatId };
}

const nameOf = (t: TableState, iid: string) => publicName(t, iid);

/** Seats a replacement's `who` covers, from its controller's point of view. */
function whoCovers(who: string | undefined, seat: SeatId, controller: SeatId): boolean {
  if (who === undefined || who === 'any') return true;
  if (who === 'you') return seat === controller;
  if (who === 'opponent') return seat !== controller;
  return false;
}

type Step = { label: string; apply: (n: number) => number };

function stepOf(r: ActiveReplacement & { effect: Extract<ReplacementEffect, { kind: 'multiply' }> }, t: TableState): Step {
  const e = r.effect;
  const label = `${nameOf(t, r.sourceIid)} (${e.plus !== undefined ? `+${e.plus}` : `×${e.factor ?? 2}`})`;
  return {
    label,
    apply: (n) => {
      if (n <= 0) return n;
      if (e.plus !== undefined) return n + e.plus;
      const v = n * (e.factor ?? 2);
      return e.round === 'up' ? Math.ceil(v) : Math.floor(v);
    },
  };
}

/** The orders of `xs`, at most `max` of them (never all n! for many effects). */
function permutations<T>(xs: T[], max = 24): T[][] {
  const out: T[][] = [];
  const go = (rest: T[], acc: T[]) => {
    if (out.length >= max) return;
    if (!rest.length) { out.push(acc); return; }
    rest.forEach((x, i) => go([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x]));
  };
  go(xs, []);
  return out;
}

/**
 * Apply modifying replacements in an order (616.1): the affected player
 * chooses. `prefer` says what they'd pick by default (more tokens/counters,
 * less damage to themselves).
 */
function ordered(n: number, steps: Step[], seat: SeatId, what: string, prefer: 'max' | 'min', ctx: ReplaceCtx): number {
  if (!steps.length) return n;
  const orders = permutations(steps, 24);
  const results = orders.map((o) => o.reduce((v, s) => s.apply(v), n));
  if (new Set(results).size <= 1) return results[0];
  const labels = orders.map((o) => o.map((s) => s.label).join(' then '));
  // 616.1: the affected player orders them. Asked on every counter or token (Hardened Scales with
  // Branching Evolution: thousands of times in a game), so the engine applies the order that's best
  // for them, as they'd choose, and says so once; they can fix it by hand on the rare time they wouldn't.
  void what;
  const best = prefer === 'max' ? Math.max(...results) : Math.min(...results);
  ctx.notes.push(`${labels[results.indexOf(best)]}: the order best for ${ctx.view.table.players[seat]?.name} (616.1)`);
  return best;
}

const multiplies = (rs: ActiveReplacement[], what: string) =>
  rs.filter((r): r is ActiveReplacement & { effect: Extract<ReplacementEffect, { kind: 'multiply' }> } => r.effect.kind === 'multiply' && r.effect.what === what);

function tokenInfo(def: CardDef, seat: SeatId): ObjInfo {
  return { name: def.name, controller: seat, owner: seat, typeLine: def.typeLine ?? '', isToken: true };
}

type TokenChange = ActiveReplacement & { effect: Extract<ReplacementEffect, { kind: 'multiply' }> };

/**
 * "If one or more tokens would be created under your control, those tokens plus an additional
 * [token] are created instead" (614.1a), beside any doublers. One creation is one event: each
 * effect applies to it once (614.5), and after each one the others are looked at again against
 * what would now be created (616.1f), so an effect about artifact tokens sees a Food another one
 * added. Additions alone come out the same in any order; with a doubler the order changes the
 * result and the player creating the tokens chooses it (616.1). The extra tokens are their own
 * events right after the original ones (created with them; the first tokens keep their ids).
 */
function plusTokens(ev: Extract<TableEvent, { type: 'token_create' }>, rs: TokenChange[], ctx: ReplaceCtx): Extract<TableEvent, { type: 'token_create' }>[] {
  const { table } = ctx.view;
  type Group = { def: CardDef; count: number };
  const fits = (r: TokenChange, g: Group) => !r.effect.filter || typeof r.effect.filter === 'string'
    || fitsObject({ ...r.effect.filter, quantifier: 'a', noun: undefined }, tokenInfo(g.def, ev.seat), { controller: r.controller, sourceIid: r.sourceIid }) === true;
  const COLOR: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
  /** The extra token's definition (111.4, 111.10), or null when it isn't a fixed kind of token. */
  const extra = new Map<TokenChange, CardDef>();
  const live = rs.filter((r) => {
    const t = r.effect.also;
    if (!t) return true;
    if (t.copyOf || t.sizeAmount !== undefined || t.counters?.length || t.attacking) { ctx.notes.push(`${nameOf(table, r.sourceIid)}: create its additional ${t.name} token by hand`); return false; }
    const pre = !t.power && predefinedTokenDef(t.name);
    const def = pre || customTokenDef({
      name: t.name, power: t.power ?? null, toughness: t.toughness ?? null,
      ...(t.abilities?.length ? { abilities: t.abilities } : {}),
      colors: (t.colors ?? []).map((c) => COLOR[c] ?? '').filter(Boolean),
      typeLine: `Token ${t.types.filter((x) => x !== t.name).map((x) => x[0].toUpperCase() + x.slice(1)).join(' ')} — ${t.name}`,
      ...(t.keywords?.length ? { keywords: t.keywords } : {}),
    });
    const src = table.cards[r.sourceIid];
    extra.set(r, def.madeBy || def.imageNormal || !src || src.faceDown ? def : { ...def, madeBy: nameOf(table, r.sourceIid) });
    return true;
  });
  const label = (r: TokenChange) => (r.effect.also ? `${nameOf(table, r.sourceIid)} (+1 ${r.effect.also.name})` : stepOf(r, table).label);
  /** Apply the effects in this order of preference: each time, the first one not yet applied that applies now. */
  const run = (order: TokenChange[]): { groups: Group[]; applied: TokenChange[] } => {
    let groups: Group[] = [{ def: ev.def, count: ev.count }];
    const left = [...order];
    const applied: TokenChange[] = [];
    for (;;) {
      const k = left.findIndex((r) => groups.some((g) => fits(r, g)));
      if (k < 0) break;
      const [r] = left.splice(k, 1);
      applied.push(r);
      const def = extra.get(r);
      if (def) {
        const same = groups.findIndex((g, i) => i > 0 && g.def.id === def.id);
        groups = same > 0 ? groups.map((g, i) => (i === same ? { ...g, count: g.count + 1 } : g)) : [...groups, { def, count: 1 }];
      } else { const st = stepOf(r, table); groups = groups.map((g) => (fits(r, g) ? { ...g, count: st.apply(g.count) } : g)); }
    }
    return { groups, applied };
  };
  const words = (gs: Group[]) => gs.map((g) => `${g.count} ${g.def.name}`).join(', ');
  const key = (gs: Group[]) => gs.map((g) => `${g.def.id}=${g.count}`).sort().join(';');
  const outcomes: { groups: Group[]; applied: TokenChange[] }[] = [];
  for (const o of permutations(live, 24)) { const r = run(o); if (!outcomes.some((x) => key(x.groups) === key(r.groups))) outcomes.push(r); }
  let pick = outcomes[0];
  if (outcomes.length > 1) {
    // 616.1: the order matters (an addition and a doubler): the player who would create the tokens chooses.
    const options = outcomes.map((o) => `${o.applied.map(label).join(' then ')}: ${words(o.groups)}`);
    const a = ctx.choose?.({ kind: 'choose_option', seat: ev.seat, options, text: `${table.players[ev.seat]?.name}: ${words([{ def: ev.def, count: ev.count }])} token${ev.count === 1 ? '' : 's'} would be created — apply the replacement effects in which order? (616.1)` });
    if (typeof a === 'number' && outcomes[a]) pick = outcomes[a];
    else {
      const total = (o: { groups: Group[] }) => o.groups.reduce((n, g) => n + g.count, 0);
      pick = outcomes.reduce((best, o) => (total(o) > total(best) ? o : best), outcomes[0]);
      ctx.notes.push(`${pick.applied.map(label).join(' then ')}: the order with the most tokens for ${table.players[ev.seat]?.name} (616.1)`);
    }
  }
  return pick.groups.map((g, i) => (i === 0 ? { ...ev, count: g.count } : { type: 'token_create' as const, seat: ev.seat, def: g.def, count: g.count }));
}

/** Rewrite proposed table events through the replacement effects in play. */
export function replaceEvents(events: TableEvent[], ctx: ReplaceCtx): TableEvent[] {
  tick('replacement effects');
  const { table } = ctx.view;
  const reps = activeReplacements(ctx.view, ctx.behaviourOf);
  const chars = charsFor(ctx.view, ctx.behaviourOf);
  const out: TableEvent[] = [];
  /** Cards each seat draws in this batch so far (for "can't draw more than one card each turn"). */
  const drawnHere = new Map<SeatId, number>();
  /** 122.1d: stun counters this batch already took off (a permanent untapped twice at once loses two). */
  const unstunned = new Map<string, number>();
  /** Untap these, except that a stun counter comes off instead (122.1d). */
  const untapOrUnstun = (seat: SeatId, iids: string[]): TableEvent[] => {
    const stunned = iids.filter((iid) => table.cards[iid]?.tapped && (table.cards[iid].counters.stun ?? 0) - (unstunned.get(iid) ?? 0) > 0);
    if (!stunned.length) return iids.length ? [{ type: 'tap', seat, iids, tapped: false }] : [];
    for (const iid of stunned) unstunned.set(iid, (unstunned.get(iid) ?? 0) + 1);
    ctx.notes.push(`${stunned.map((iid) => nameOf(table, iid)).join(', ')}: a stun counter comes off instead of untapping (122.1d)`);
    const free = iids.filter((iid) => !stunned.includes(iid));
    return [...(free.length ? [{ type: 'tap' as const, seat, iids: free, tapped: false }] : []), ...stunned.map((iid): TableEvent => ({ type: 'counter', seat, iid, kind: 'stun', delta: -1 }))];
  };

  /** The last event of a token creation that got an additional token ("those tokens plus …"), to tell a second one right after it. */
  let plusJust: TableEvent | null = null;
  for (const e of events) {
    switch (e.type) {
      case 'untap_all': {
        // 502.3: everything of the active player untaps, except what "doesn't untap during its
        // controller's untap step" and what has a stun counter (one comes off instead).
        const plan = untapStep(ctx.view, ctx.behaviourOf, e.seat);
        if (!plan) { out.push(e); break; }
        const by = new Map<string, string[]>();
        for (const x of plan.stays) by.set(x.why, [...(by.get(x.why) ?? []), nameOf(table, x.iid)]);
        for (const [why, names] of by) ctx.notes.push(`${names.join(', ')} ${names.length > 1 ? "don't" : "doesn't"} untap (${why})`);
        out.push(...untapOrUnstun(e.seat, plan.untap));
        // 701.43a: that was the exerted permanent's "next untap step": the note comes off (tapped or not).
        for (const iid of table.players.flatMap((p) => p.zones.battlefield)) if (table.cards[iid]?.controller === e.seat && table.cards[iid].chosen?.exerted !== undefined) out.push({ type: 'choose', seat: e.seat, iid, key: 'exerted', value: null });
        break;
      }
      case 'tap': {
        if (e.tapped || !e.iids.some((iid) => (table.cards[iid]?.counters.stun ?? 0) > 0)) { out.push(e); break; }
        out.push(...untapOrUnstun(e.seat, e.iids));
        break;
      }
      case 'token_create': {
        if (e.emblem) { out.push(e); break; } // 114.1: an emblem is not a token
        // "Instead" (Divine Visitation): tokens of one kind become another.
        let ev = e;
        for (const r of reps) {
          const x = r.effect;
          if (x.kind !== 'instead' || !('on' in x.event) || x.event.on !== 'token_created') continue;
          if (!whoCovers(x.event.who, e.seat, r.controller)) continue;
          if (x.event.what && !fitsObject({ ...x.event.what, quantifier: 'a', noun: undefined }, tokenInfo(e.def, e.seat), { controller: r.controller, sourceIid: r.sourceIid })) continue;
          const make = x.effects.length === 1 && x.effects[0].kind === 'create_token' ? x.effects[0] : null;
          if (!make || make.token.copyOf) { ctx.notes.push(`${nameOf(table, r.sourceIid)}: replace the tokens by hand`); continue; }
          ev = { ...ev, def: { ...e.def, id: `token:${make.token.name}:${make.token.power ?? ''}/${make.token.toughness ?? ''}`, name: make.token.name, power: make.token.power ?? null, toughness: make.token.toughness ?? null, typeLine: `Token ${make.token.types.filter((t) => t !== make.token.name).map((t) => t[0].toUpperCase() + t.slice(1)).join(' ')} — ${make.token.name}` } };
        }
        // "Those tokens plus an additional [token]" (614.1a): worked out with the doublers, in the order the player picks.
        const changers = multiplies(reps, 'tokens').filter((r) => whoCovers(r.effect.who, ev.seat, r.controller));
        if (changers.some((r) => r.effect.also)) {
          const made = plusTokens(ev, changers, ctx);
          // 614.5: once for each creation. Two kinds made together by one effect reach the engine as two creations in a row.
          const last = out[out.length - 1];
          if (made.length > 1 && plusJust && last === plusJust && last.seat === ev.seat) ctx.notes.push(`${changers.filter((r) => r.effect.also).map((r) => nameOf(table, r.sourceIid)).join(', ')}: a token was added for each kind of token created; if one effect created those kinds at the same time, only one is added (614.5): remove the other by hand`);
          out.push(...made);
          plusJust = made.length > 1 ? out[out.length - 1] : null;
          break;
        }
        const steps = multiplies(reps, 'tokens')
          .filter((r) => whoCovers(r.effect.who, ev.seat, r.controller))
          .filter((r) => !r.effect.filter || typeof r.effect.filter === 'string' || fitsObject({ ...r.effect.filter, quantifier: 'a', noun: undefined }, tokenInfo(ev.def, ev.seat), { controller: r.controller, sourceIid: r.sourceIid }) === true)
          .map((r) => stepOf(r, table));
        out.push({ ...ev, count: ordered(ev.count, steps, ev.seat, `${ev.count} ${ev.def.name} token(s)`, 'max', ctx) });
        break;
      }
      case 'copy': {
        // A token copy made as the table's own copy (707.8, a transformed permanent) is a token being created too (614.1a, "plus an additional token").
        const from = table.cards[e.iid];
        const fromDef = from ? (from.faceDown ? FACE_DOWN_COPY_DEF : table.defs[defIdOf(from)]) : undefined;
        const changers = fromDef ? multiplies(reps, 'tokens').filter((r) => whoCovers(r.effect.who, e.seat, r.controller)) : [];
        if (!fromDef || !changers.some((r) => r.effect.also)) { out.push(e); break; }
        const made = plusTokens({ type: 'token_create', seat: e.seat, def: fromDef, count: 1 }, changers, ctx);
        for (let k = 0; k < Math.max(1, made[0].count); k++) out.push(e);
        out.push(...made.slice(1));
        break;
      }
      case 'counter': {
        if (e.delta <= 0) { out.push(e); break; }
        // "Can't have -1/-1 counters put on it": the counters aren't put (614.17).
        const barred = countersBarred(ctx.view, ctx.behaviourOf, e.iid, e.kind);
        if (barred) { ctx.notes.push(`${nameOf(table, e.iid)} can't have ${e.kind} counters put on it (${ruleSource(ctx.view, barred)})`); break; }
        const target = chars(e.iid);
        const steps = multiplies(reps, 'counters')
          .filter((r) => !r.effect.counter || r.effect.counter === e.kind)
          // "If an effect would put counters": not the ones put as a cost (a loyalty ability's +N, 606.4).
          .filter((r) => !(e.cost && r.effect.effectOnly))
          .filter((r) => {
            if (!target) return false;
            // "… on you" (counters a player gets: poison, energy) is not about permanents.
            if ((r.effect as { to?: unknown }).to !== undefined && !r.effect.filter) return false;
            const f = r.effect.filter;
            if (f && typeof f !== 'string') return covers(f, target, r) === true;
            // "If you / an opponent would put counters on a permanent or player": who puts them, whoever controls the permanent.
            return whoCovers(r.effect.who ?? 'you', e.seat, r.controller);
          })
          .map((r) => stepOf(r, table));
        const owner = target?.controller ?? e.seat;
        out.push({ ...e, delta: ordered(e.delta, steps, owner, `${e.delta} ${e.kind} counter(s) on ${nameOf(table, e.iid)}`, 'max', ctx) });
        break;
      }
      case 'poison': case 'player_counter': {
        // Counters on a player (122.1): "if you would put counters on a permanent or player" (by who gives them, when the
        // engine knows), "if you would get counters" (`to`: who gets them).
        if (e.delta <= 0) { out.push(e); break; }
        const kind = e.type === 'poison' ? 'poison' : e.kind;
        const steps = multiplies(reps, 'counters')
          .filter((r) => (!r.effect.counter || r.effect.counter === kind) && !r.effect.filter)
          .filter((r) => {
            const to = (r.effect as { to?: unknown }).to;
            if (to !== undefined) return typeof to === 'string' && whoCovers(to as 'you' | 'opponent' | 'any', e.seat, r.controller);
            return e.by !== undefined && whoCovers(r.effect.who ?? 'you', e.by, r.controller);
          })
          .map((r) => stepOf(r, table));
        out.push({ ...e, delta: ordered(e.delta, steps, e.seat, `${e.delta} ${kind} counter(s)`, e.type === 'poison' ? 'min' : 'max', ctx) });
        break;
      }
      case 'life': {
        const what = e.delta > 0 ? 'life_gain' : 'life_loss';
        const steps = multiplies(reps, what)
          .filter((r) => whoCovers(r.effect.who ?? 'you', e.seat, r.controller))
          .filter((r) => !r.effect.during || (r.effect.during === 'your_turn' ? table.activeSeat === r.controller : table.activeSeat !== r.controller))
          .map((r) => stepOf(r, table));
        const n = ordered(Math.abs(e.delta), steps, e.seat, `${Math.abs(e.delta)} life`, e.delta > 0 ? 'max' : 'min', ctx);
        out.push({ ...e, delta: e.delta > 0 ? n : -n });
        break;
      }
      case 'move': {
        // "Can't be sacrificed": whatever told its controller to, it stays (a last check: costs and effects ask first).
        if (e.sacrifice) {
          const stuck = e.iids.filter((iid) => permanentCant(ctx.view, ctx.behaviourOf, iid, ['be_sacrificed']));
          if (stuck.length) {
            ctx.notes.push(`${stuck.map((iid) => nameOf(table, iid)).join(', ')} can't be sacrificed (${ruleSource(ctx.view, permanentCant(ctx.view, ctx.behaviourOf, stuck[0], ['be_sacrificed'])!)})`);
            const rest = e.iids.filter((iid) => !stuck.includes(iid));
            if (rest.length) out.push(...replaceEvents([{ ...e, iids: rest, ...(e.positions ? { positions: rest.map((iid) => e.positions![e.iids.indexOf(iid)] ?? null) } : {}) }], ctx));
            break;
          }
        }
        const moved: TableEvent[] = [];
        const after: TableEvent[] = [];
        for (const iid of e.iids) {
          const to = destination(iid, e.to, ctx, reps, after);
          moved.push({ ...e, iids: [iid], to, ...(e.positions ? { positions: [e.positions[e.iids.indexOf(iid)]] } : {}), ...(to === 'library' ? {} : { where: undefined }) });
        }
        // Keep one event when nothing changed, so the log reads the same.
        if (moved.every((m) => m.type === 'move' && m.to === e.to)) out.push(e);
        else out.push(...moved);
        out.push(...after);
        break;
      }
      case 'mill': {
        const lib = (table.players[e.seat]?.zones.library ?? []).slice(0, Math.max(0, e.count));
        const dest = lib.map((iid) => destination(iid, 'graveyard', ctx, reps));
        if (dest.every((d) => d === 'graveyard')) { out.push(e); break; }
        lib.forEach((iid, k) => out.push({ type: 'move', seat: e.seat, iids: [iid], to: dest[k] }));
        break;
      }
      case 'draw': {
        // "Can't draw more than one card each turn" (101.2: the rest of the draw doesn't happen).
        const cap = e.count > 0 ? drawCap(ctx.view, ctx.behaviourOf, e.seat) : null;
        if (cap) {
          const mem = ctx.view.overlay.memory?.turn === table.turn ? ctx.view.overlay.memory : undefined;
          const before = (mem?.events ?? []).filter((m) => m.kind === 'draws' && m.seat === e.seat).length + (drawnHere.get(e.seat) ?? 0);
          const allowed = Math.max(0, Math.min(e.count, 1 - before));
          drawnHere.set(e.seat, (drawnHere.get(e.seat) ?? 0) + allowed);
          if (allowed < e.count) ctx.notes.push(`${table.players[e.seat]?.name} can't draw more than one card this turn (${ruleSource(ctx.view, cap)})`);
          if (allowed > 0) out.push({ ...e, count: allowed });
          break;
        }
        // "If you would draw a card (except the first one in your draw step), draw two instead."
        const r = reps.find((x) => x.effect.kind === 'instead' && 'on' in x.effect.event && x.effect.event.on === 'draws' && whoCovers(x.effect.event.who, e.seat, x.controller));
        if (!r || r.effect.kind !== 'instead') { out.push(e); break; }
        const ev = r.effect.event as Extract<ReplacementEffect, { kind: 'instead' }>['event'] & { exceptFirstInDrawStep?: boolean };
        const instead = r.effect.effects.length === 1 && r.effect.effects[0].kind === 'draw' && typeof r.effect.effects[0].amount === 'number' ? r.effect.effects[0].amount : null;
        if (instead === null) { ctx.notes.push(`${nameOf(table, r.sourceIid)}: replace the draw by hand`); out.push(e); break; }
        const drewInDrawStep = (ctx.view.overlay.memory?.events ?? []).some((m) => m.kind === 'draws' && m.seat === e.seat && m.firstInDrawStep);
        let count = 0;
        for (let k = 0; k < e.count; k++) {
          tick('replacement effects');
          const exempt = ev.exceptFirstInDrawStep && table.step === 'draw' && e.seat === table.activeSeat && k === 0 && !drewInDrawStep;
          count += exempt ? 1 : instead;
        }
        out.push({ ...e, count });
        break;
      }
      default:
        out.push(e);
    }
  }
  return out;
}

/** Where a card that would move to `to` actually goes (graveyard "exile instead", the commander's choice). */
function destination(iid: string, to: Extract<TableEvent, { type: 'move' }>['to'], ctx: ReplaceCtx, reps: ActiveReplacement[], after?: TableEvent[]): typeof to {
  const { table } = ctx.view;
  const card = table.cards[iid];
  if (!card) return to;
  // 903.9b: a commander that would go to a hand or library may go to the command zone instead.
  // (Leaving the command zone for the hand — Command Beacon — the choice would change nothing: not asked.)
  if (card.commander && (to === 'hand' || to === 'library') && !table.players[card.owner]?.zones.command.includes(iid)) {
    const a = ctx.choose?.({ kind: 'may', seat: card.owner, text: `${table.players[card.owner]?.name}: put ${nameOf(table, iid)} in the command zone instead? (903.9b)` });
    if (a === undefined) ctx.notes.push(`${nameOf(table, iid)}: its owner may put it in the command zone instead (903.9b); assumed yes`);
    if (a !== false) return 'command';
  }
  const fromBattlefield = table.players.some((p) => p.zones.battlefield.includes(iid));
  // "If it would leave the battlefield, exile it instead of putting it anywhere else" (unearth, 702.84a; 614.1a).
  if (fromBattlefield && to !== 'exile' && to !== 'battlefield' && ctx.view.overlay.effects?.some((x) => x.kind === 'exile_if_leaves' && x.iid === iid)) {
    ctx.notes.push(`${nameOf(table, iid)} would leave the battlefield: it's exiled instead`);
    return 'exile';
  }
  if (to !== 'graveyard') return to;
  const chars = fromBattlefield ? charsFor(ctx.view, ctx.behaviourOf)(iid) : null;
  const d = table.defs[defIdOf(card)];
  // (A spell cast by a player who doesn't own the card is controlled by its caster until it leaves the stack.)
  const obj: ObjInfo = chars ?? { iid, name: d?.name, controller: card.chosen?.castBy !== undefined ? Number(card.chosen.castBy) : card.owner, owner: card.owner, typeLine: d?.typeLine ?? '', isToken: card.isToken };
  // "If it would die this turn, exile it instead" (614.6): a one-shot replacement a resolved spell put on this object (700.4: dies).
  if (fromBattlefield && /\b(creature|planeswalker)\b/i.test(obj.typeLine) && (ctx.view.overlay.effects ?? []).some((x) => x.kind === 'exile_if_dies' && x.iid === iid)) {
    ctx.notes.push(`${nameOf(table, iid)} would die: it's exiled instead`);
    return 'exile';
  }
  // "If it would die this turn, exile it instead" (614.1a): an effect a spell or ability put on this creature.
  if (fromBattlefield && /\bcreature\b/i.test(obj.typeLine.split(' — ')[0]) && ctx.view.overlay.effects?.some((x) => x.kind === 'exile_instead' && x.iid === iid)) return 'exile';
  for (const r of reps) {
    const x = r.effect;
    if (x.kind !== 'instead' || !('on' in x.event)) continue;
    const ev = x.event;
    let applies = false;
    if (ev.on === 'put_into_graveyard') {
      const from = ev.from ?? 'anywhere';
      if (from === 'battlefield' && !fromBattlefield) continue;
      if (from === 'not_battlefield' && fromBattlefield) continue;
      applies = fitsObject({ ...ev.what, quantifier: ev.what.quantifier === 'this' ? 'this' : 'a', noun: undefined }, obj, { controller: r.controller, sourceIid: r.sourceIid }) === true;
    } else if (ev.on === 'dies') {
      applies = fromBattlefield && /\bcreature\b/i.test(obj.typeLine) && fitsObject({ ...ev.what, quantifier: ev.what.quantifier === 'this' ? 'this' : 'a' }, obj, { controller: r.controller, sourceIid: r.sourceIid }) === true;
    }
    if (!applies) continue;
    const first = x.effects[0];
    // ("If THIS would be put into a graveyard from anywhere, exile it instead": the card speaks of itself.)
    if (first?.kind === 'exile' && (first.what.quantifier === 'that' || (first.what.quantifier === 'this' && r.sourceIid === iid))) {
      // "Exile it instead … with a void counter on it" (Dauthi Voidwalker, 614.1a): the counter comes with it.
      const rest = x.effects.slice(1);
      for (const y of rest) {
        if (y.kind === 'add_counters' && (y.what as { quantifier?: string }).quantifier === 'that' && typeof y.amount === 'number') after?.push({ type: 'counter', seat: card.owner, iid, kind: y.counter, delta: y.amount });
        else ctx.notes.push(`${nameOf(table, r.sourceIid)}: also ${y.kind.replace(/_/g, ' ')}`);
      }
      // 607.2a: "cards exiled with this", when its text speaks of them: the card remembers what exiled it.
      const srcCard = table.cards[r.sourceIid];
      if (srcCard && !card.isToken && JSON.stringify(ctx.behaviourOf(defIdOf(srcCard))?.faces ?? '').includes('"exiledWith"')) after?.push({ type: 'choose', seat: card.owner, iid, key: 'exiledWith', value: r.sourceIid });
      return 'exile';
    }
    ctx.notes.push(`${nameOf(table, r.sourceIid)}: replaces ${nameOf(table, iid)} going to the graveyard; do it by hand`);
  }
  return to;
}

/**
 * How permanents that just entered do so: tapped ("enters tapped", "unless
 * you control …", "you may pay 2 life"), untapped (Spelunking), with counters.
 * Returned as events to apply before anything triggers.
 */
export function entryEvents(entered: string[], ctx: ReplaceCtx): TableEvent[] {
  const { table, overlay } = ctx.view;
  const reps = activeReplacements(ctx.view, ctx.behaviourOf);
  const chars = charsFor(ctx.view, ctx.behaviourOf);
  const out: TableEvent[] = [];
  for (const iid of entered) {
    const c = table.cards[iid];
    const me = chars(iid);
    if (!c || !me) continue;
    let tapped = false;
    // 306.5b / 122.6: a planeswalker enters with loyalty counters equal to its printed loyalty
    // (the starting loyalty of the face that's up; a copy's own, 707.2).
    if (/\bplaneswalker\b/i.test(me.typeLine) && c.counters.loyalty === undefined) {
      const d = table.defs[defIdOf(c)];
      // The back face's loyalty isn't in the card data the app keeps: the card's record has it (712.12).
      const start = Number((d?.faces?.[c.faceIndex] as { loyalty?: string | null } | undefined)?.loyalty ?? ctx.behaviourOf(defIdOf(c))?.faces[c.faceIndex]?.loyalty ?? (c.faceIndex ? undefined : d?.loyalty));
      if (Number.isFinite(start) && start > 0) out.push({ type: 'counter', seat: c.controller, iid, kind: 'loyalty', delta: start });
      else ctx.notes.push(`${nameOf(table, iid)}: put its starting loyalty counters on it by hand (306.5b)`);
    }
    // Keywords that change how a permanent enters (riot, 702.136a): rules/engine/keywordAbilities.ts.
    out.push(...keywordEntryEvents(iid, me, { ...ctx, entering: entered }));
    // 106.6: counters the mana spent on the spell says it enters with ("for each time it's been cast from the command zone").
    for (const w of ctx.castOf?.[iid]?.entersWith ?? []) {
      const n = evalAmount(w.amount as Amount, { table, overlay, controller: c.controller, sourceIid: iid, memory: overlay.memory, infoOf: chars, context: { iid }, cast: ctx.castOf![iid] });
      if (n === null) ctx.notes.push(`${nameOf(table, iid)}: the mana spent on it gives it extra ${w.counter} counters as it enters — add them by hand`);
      else if (n > 0) out.push({ type: 'counter', seat: c.controller, iid, kind: w.counter, delta: n });
    }
    const own = reps.filter((r) => r.sourceIid === iid);
    const others = reps.filter((r) => r.sourceIid !== iid);
    for (const r of [...own, ...others]) {
      const e = r.effect;
      if (e.kind === 'enters_tapped') {
        if (e.what ? covers(e.what, me, r) !== true : r.sourceIid !== iid) continue;
        if (e.unless !== undefined) {
          const ok = evalCondition(e.unless, { table, overlay, controller: c.controller, sourceIid: iid, memory: overlay.memory, infoOf: chars });
          if (ok === true) continue;
          if (ok === null) { ctx.notes.push(`${nameOf(table, iid)}: enters tapped unless ${typeof e.unless === 'string' ? e.unless : 'a condition'} — check it`); }
        }
        if (e.unlessPays?.length) {
          // "As this enters, you may reveal a Forest or Swamp card from your hand" (614.12, 701.20):
          // decided as it enters, not on the stack. Only fitting cards can be picked; none is fine.
          const shown = e.unlessPays.find((x) => x.kind === 'reveal');
          if (shown && shown.kind === 'reveal') {
            const r = revealFromHand(table, c.controller, iid, shown.what, `so ${nameOf(table, iid)} enters untapped`, "Don't reveal (it enters tapped)", ctx);
            // Said the same way whether or not the hand had one: the hand stays hidden.
            if (r === 'none') ctx.notes.push(`${nameOf(table, iid)}: nothing revealed, so it entered tapped`);
            else if (r === 'unasked') ctx.notes.push(`${nameOf(table, iid)}: entered tapped; its controller could have revealed ${revealWords(shown.what, true)}`);
            else if (r.length) { out.push({ type: 'reveal', seat: c.controller, iids: r }); continue; }
          }
          const life = e.unlessPays.find((x) => x.kind === 'pay_life');
          if (!life && shown) { tapped = true; continue; }
          const cost = life && life.kind === 'pay_life' ? `${life.amount} life` : 'the cost';
          const a = ctx.choose?.({ kind: 'pay', seat: c.controller, costs: cost, text: `${table.players[c.controller]?.name}: pay ${cost} to have ${nameOf(table, iid)} enter untapped?` });
          if (a === true && life && life.kind === 'pay_life' && typeof life.amount === 'number') { out.push({ type: 'life', seat: c.controller, delta: -life.amount }); continue; }
          if (a === undefined) ctx.notes.push(`${nameOf(table, iid)}: entered tapped; its controller could have paid instead`);
        }
        tapped = true;
      }
      // 723.3a: "enters prepared": the designation (its controller may cast a copy of its prepare spell, 723.3c).
      if (e.kind === 'enters_prepared' && r.sourceIid === iid) out.push({ type: 'choose', seat: c.controller, iid, key: 'prepared', value: '1' });
      if (e.kind === 'enters_untapped' && covers(e.what, me, r) === true) { tapped = false; break; }
      if (e.kind === 'enters_with_counters' && (e.what ? covers(e.what, me, r) === true : r.sourceIid === iid)) {
        // 614.12: "… if you cast it from your hand", "if you do": judged as it enters, from the spell it was
        // (a permanent that wasn't cast — put onto the battlefield, a token — gets nothing).
        if (e.condition !== undefined) {
          const ci = ctx.castOf?.[iid];
          const aboutCast = typeof e.condition === 'object' && ['cast_from_hand', 'cast_from_graveyard', 'was_cast', 'cast_this_way', 'alt_cost_paid', 'kicked'].includes(e.condition.kind);
          const ok = !ci && aboutCast && ctx.castOf ? false : evalCondition(e.condition, { table, overlay, controller: c.controller, sourceIid: iid, memory: overlay.memory, infoOf: chars, ...(ci ? { cast: ci } : {}) });
          if (ok === false) continue;
          if (ok === null) { ctx.notes.push(`${nameOf(table, iid)}: enters with ${e.counter} counters only if its condition holds — check it and add them by hand`); continue; }
        }
        // Another permanent's rule ("each other creature you control enters with counters equal to THIS creature's
        // toughness"): "this" is the permanent that says so, "that" the one entering.
        const n = typeof e.amount === 'number' ? e.amount : evalAmount(e.amount, e.what && r.sourceIid !== iid
          ? { table, overlay, controller: r.controller, sourceIid: r.sourceIid, context: { iid, player: c.controller }, memory: overlay.memory, infoOf: chars }
          : { table, overlay, controller: c.controller, sourceIid: iid, memory: overlay.memory, infoOf: chars, ...(ctx.castOf?.[iid] ? { cast: ctx.castOf[iid] } : ctx.notCast?.includes(iid) ? { cast: { x: 0 } } : {}) });
        if (n === null) ctx.notes.push(`${nameOf(table, iid)}: enters with ${JSON.stringify(e.amount)} ${e.counter} counters — add them by hand`);
        else if (n > 0) out.push({ type: 'counter', seat: c.controller, iid, kind: e.counter, delta: n });
      }
      if (e.kind === 'as_enters_choose' && r.sourceIid === iid) {
        // 614.12: chosen as it enters; the permanent remembers it ("the chosen type").
        const who = table.players[c.controller]?.name;
        const what = e.choice.replace(/_/g, ' ');
        if (e.choice === 'number') {
          const a = ctx.choose?.({ kind: 'number', seat: c.controller, text: `${who}: ${nameOf(table, iid)} enters — choose a number` });
          if (typeof a !== 'number') ctx.notes.push(`${nameOf(table, iid)}: as it enters, choose a number`);
          else out.push({ type: 'choose', seat: c.controller, iid, key: 'number', value: String(a) });
        } else if (e.choice === 'player' || e.choice === 'opponent') {
          const among = table.players.filter((p) => !p.lost && (e.choice === 'player' || p.seat !== c.controller)).map((p) => p.seat);
          // "Choose two players": that many (all of them when there are no more than that), remembered together.
          if ((e.count ?? 1) > 1) {
            const n = Math.min(e.count!, among.length);
            const a = among.length > n ? ctx.choose?.({ kind: 'choose_objects', seat: c.controller, among: among.map((s) => `p${s}`), min: n, max: n, text: `${who}: ${nameOf(table, iid)} enters — choose ${n} players` }) : among.map((s) => `p${s}`);
            const picks = Array.isArray(a) ? [...new Set((a as unknown[]).flatMap((x) => (typeof x === 'string' && /^p\d+$/.test(x) && among.includes(Number(x.slice(1))) ? [Number(x.slice(1))] : [])))] : [];
            if (picks.length !== n) ctx.notes.push(`${nameOf(table, iid)}: as it enters, choose ${n} players`);
            else out.push({ type: 'choose', seat: c.controller, iid, key: 'players', value: picks.join(',') });
            continue;
          }
          const a = among.length > 1 ? ctx.choose?.({ kind: 'choose_objects', seat: c.controller, among: among.map((s) => `p${s}`), min: 1, max: 1, text: `${who}: ${nameOf(table, iid)} enters — choose ${e.choice === 'opponent' ? 'an opponent' : 'a player'}` }) : among.map((s) => `p${s}`);
          const pick = Array.isArray(a) && typeof a[0] === 'string' ? Number(a[0].slice(1)) : undefined;
          if (pick === undefined || !among.includes(pick)) { if (among.length) ctx.notes.push(`${nameOf(table, iid)}: as it enters, choose ${e.choice === 'opponent' ? 'an opponent' : 'a player'}`); }
          else out.push({ type: 'choose', seat: c.controller, iid, key: 'player', value: String(pick) });
        } else {
          // "Choose Mardu or Jeskai", "your choice of a 3/3 with flying, …": the card's own options.
          const options = (e.choice === 'option' ? e.options ?? [] : choiceOptions(table, e.choice)).filter((o) => !(e.exclude ?? []).some((x) => x.toLowerCase() === o.toLowerCase()));
          const a = options.length ? ctx.choose?.({ kind: 'choose_option', seat: c.controller, options, text: `${who}: ${nameOf(table, iid)} enters — choose ${e.choice === 'option' ? 'one' : `a ${what}`}` }) : undefined;
          if (typeof a !== 'number' || !options[a]) ctx.notes.push(`${nameOf(table, iid)}: as it enters, choose ${e.choice === 'option' ? `one of ${options.join(', ')}` : `a ${what}`}`);
          else out.push({ type: 'choose', seat: c.controller, iid, key: e.choice === 'card_name' ? 'name' : e.choice, value: options[a] });
        }
      }
      if (e.kind === 'enters_as_copy' && r.sourceIid === iid) {
        // Clone (707.2, 614.1c): as it enters, its controller chooses what it copies; it enters as that.
        const among = table.players.flatMap((p) => p.zones.battlefield).filter((x) => x !== iid && !entered.includes(x)).filter((x) => {
          const o = chars(x);
          return o && covers({ ...e.of, zone: undefined }, o, r) === true;
        });
        const a = ctx.choose?.({ kind: 'choose_objects', seat: c.controller, among, min: e.optional ? 0 : Math.min(1, among.length), max: 1, text: `${table.players[c.controller]?.name}: ${nameOf(table, iid)} enters as a copy of …` });
        if (a === undefined) { ctx.notes.push(`${nameOf(table, iid)}: choose what it enters as a copy of`); continue; }
        const pick = (a as string[]).find((x) => among.includes(x));
        if (!pick) continue;
        const target = table.cards[pick];
        if (target.faceDown) {
          // 707.2 / 708.2: a copy of a face-down permanent is what that is while face down: a 2/2 creature with
          // no name, types or abilities. The hidden card is never copied (nobody learns what it is).
          ctx.overlayOut?.push({ type: 'effect', effect: { kind: 'becomes', iid, power: 2, toughness: 2, setTypes: ['creature'], colors: [], loseAbilities: true, until: 'permanent', by: c.controller, turn: table.turn, source: null } });
          ctx.notes.push(`${nameOf(table, iid)} entered as a copy of a face-down creature: a 2/2 creature with no name or abilities (707.2, 708.2)`);
          continue;
        }
        out.push({ type: 'become_copy', seat: c.controller, iid, of: defIdOf(target) });
        // The copied object's own "except" values come along (707.3), then this effect's own.
        const inherited = overlay.copyExceptions?.[pick];
        const ex = { ...(inherited ?? {}), ...(e.exceptions ?? {}) };
        if (Object.keys(ex).length) ctx.overlayOut?.push({ type: 'copy_exceptions', iid, exceptions: ex });
        if (e.except && !e.exceptions) ctx.notes.push(`${nameOf(table, iid)}: copy "except ${e.except}" — apply that by hand`);
        // "… until end of turn": the engine turns it back when the time is over (rules/engine/turn.ts).
        if (e.duration === 'end_of_turn' && ctx.overlayOut) ctx.overlayOut.push({ type: 'effect', effect: { kind: 'copy', iid, was: null, until: e.duration, by: c.controller, turn: table.turn, source: iid } });
        else if (e.duration && e.duration !== 'permanent') ctx.notes.push(`${nameOf(table, iid)}: a copy that ends ${e.duration.replace(/_/g, ' ')} — undo it then`);
      }
    }
    // 303.4f: an Aura put onto the battlefield without being cast: its controller chooses what it
    // enchants as it enters (not a target: hexproof doesn't stop it). With nothing legal it stays
    // unattached, and 704.5m puts it into the graveyard.
    const aura = !c.attachedTo ? enchantSpec(ctx.behaviourOf(defIdOf(c)), c.faceIndex) : null;
    if (aura) {
      const among = table.players.flatMap((p) => p.zones.battlefield).filter((x) => {
        const o = x !== iid ? chars(x) : null;
        return !!o && covers({ ...aura, quantifier: 'a', zone: undefined }, o, { controller: c.controller, sourceIid: iid }) === true;
      });
      if (among.length) {
        const a = ctx.choose?.({ kind: 'choose_objects', seat: c.controller, among, min: 0, max: 1, none: 'Attach it to nothing (it goes to the graveyard)', text: `${table.players[c.controller]?.name}: ${nameOf(table, iid)} enters; attach it to … (303.4f)` });
        if (a === undefined) ctx.notes.push(`${nameOf(table, iid)}: attach it to what it enchants (303.4f)`);
        const pick = ((a as string[] | undefined) ?? []).find((x) => among.includes(x));
        if (pick) out.push({ type: 'attach', seat: c.controller, iid, to: pick });
      }
    }
    if (tapped && !c.tapped) out.push({ type: 'tap', seat: c.controller, iids: [iid], tapped: true });
  }
  return out;
}

/** "Forest or Swamp card", "Elf card", "green card": what a "reveal a … card from your hand" asks for. */
export function revealWords(spec: ObjectSpec, article = false): string {
  const words = [...(spec.colors ?? []), (spec.subtypes ?? []).join(' or '), (spec.supertypes ?? []).join(' '), (spec.types ?? spec.anyTypes ?? []).join(' or ')].filter(Boolean).join(' ');
  const w = `${words ? `${words} ` : ''}card`;
  return article ? `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}` : w;
}

/**
 * A choice to reveal a card from hand (701.20): the cards of `seat`'s hand that fit `spec` (only
 * those can be picked), and none is allowed. The picked card stays in hand; the caller makes the
 * 'reveal' event, which every phone sees for that moment. 'none': nothing fits; 'unasked': no one to ask.
 */
export function revealFromHand(table: TableState, seat: SeatId, self: string, spec: ObjectSpec, why: string, none: string, ctx: Pick<ReplaceCtx, 'choose'>): string[] | 'none' | 'unasked' {
  const among = (table.players[seat]?.zones.hand ?? []).filter((x) => {
    if (x === self) return false;
    const o = objInfo(table, x);
    return !!o && fitsObject({ ...spec, quantifier: 'a', count: undefined, zone: undefined, controller: undefined, owner: undefined, noun: spec.noun === 'card' ? undefined : spec.noun }, o, { controller: seat, sourceIid: self }) === true;
  });
  if (!among.length) return 'none';
  const a = ctx.choose?.({ kind: 'choose_objects', seat, among, min: 0, max: 1, none, reveal: true, text: `${table.players[seat]?.name}: reveal ${revealWords(spec, true)} from your hand ${why}?` });
  if (a === undefined) return 'unasked';
  return (a as string[]).filter((x) => among.includes(x)).slice(0, 1);
}

export type DamageTarget = { seat: SeatId } | { iid: string };

/**
 * The damage that's actually dealt after prevention and "deals that much plus
 * 2 / twice that much" effects. The affected player (or controller of the
 * affected object) orders them (616.1); by default, the order that hurts them
 * least.
 */
export function modifyDamage(source: Chars | ObjInfo, to: DamageTarget, amount: number, combat: boolean, ctx: ReplaceCtx): number {
  if (amount <= 0) return 0;
  const { table, overlay } = ctx.view;
  const reps = activeReplacements(ctx.view, ctx.behaviourOf);
  const chars = charsFor(ctx.view, ctx.behaviourOf);
  const victim = 'seat' in to ? null : chars(to.iid);
  const affected = 'seat' in to ? to.seat : victim?.controller ?? source.controller;
  const persp = (r: { controller: SeatId; sourceIid: string }) => ({ controller: r.controller, sourceIid: r.sourceIid });
  const toMatches = (spec: ObjectSpec | Who | undefined, r: ActiveReplacement): boolean => {
    if (spec === undefined) return true;
    if (typeof spec === 'string') return 'seat' in to && whoCovers(spec === 'each_opponent' ? 'opponent' : spec, to.seat, r.controller);
    if ('seat' in to) return !!spec.orPlayer && whoCovers(spec.orPlayer === 'that_player' ? 'any' : spec.orPlayer, to.seat, r.controller);
    return !!victim && fitsObject({ ...spec, quantifier: 'a', orPlayer: undefined }, victim, persp(r)) === true;
  };
  const steps: Step[] = [];
  /**
   * Prevention that needs to know how much it prevented: a shield with a number ("prevent the next 3
   * damage", 615.7: used up as it prevents) and "for each 1 damage prevented this way, …" (615.5).
   * Applied after the doubling and other shields, in the order they were made.
   */
  const after: { all: boolean; seq?: number; left?: number; then?: Effect[]; controller: SeatId; source: string | null; sourceName: string }[] = [];
  for (const r of multiplies(reps, 'damage')) {
    const e = r.effect;
    if (!whoCovers(e.who ?? 'you', source.controller, r.controller)) continue;
    const srcSpec = e.source ?? (e.filter && typeof e.filter !== 'string' ? e.filter : undefined);
    // 614.1: "damage equipped / enchanted creature would deal": only the permanent this is attached to (nothing while unattached).
    const worn = srcSpec?.quantifier === 'equipped' || srcSpec?.quantifier === 'enchanted';
    if (srcSpec && fitsObject({ ...srcSpec, quantifier: worn ? srcSpec.quantifier : 'a', noun: undefined }, source as ObjInfo, worn ? { ...persp(r), attachedTo: table.cards[r.sourceIid]?.attachedTo ?? null } : persp(r)) !== true) continue;
    if (e.noncombatOnly && combat) continue;
    if (e.during && (e.during === 'your_turn') !== (table.activeSeat === r.controller)) continue;
    if (!toMatches(e.to, r)) continue;
    if (e.atLeast !== undefined) {
      // "Would deal an amount of damage less than X: it deals X instead" (a floor, not a multiple).
      const floor = evalAmount(e.atLeast, { table, overlay, controller: r.controller, sourceIid: r.sourceIid, infoOf: chars });
      if (floor === null) ctx.notes.push(`${nameOf(table, r.sourceIid)}: raise that damage to its minimum by hand`);
      else steps.push({ label: `${nameOf(table, r.sourceIid)} (at least ${floor})`, apply: (n) => (n > 0 && n < floor ? floor : n) });
      continue;
    }
    steps.push(stepOf(r, table));
  }
  // "Until your next turn, damage dealt to that player or a permanent they control is doubled" (a resolved ability's effect).
  for (const pe of overlay.playerEffects ?? []) {
    if (!pe.damageFactor) continue;
    if (!('seat' in to ? to.seat === pe.seat : !!pe.damagePermanentsToo && victim?.controller === pe.seat)) continue;
    steps.push({ label: `${pe.source ?? 'an effect'} (×${pe.damageFactor})`, apply: (n) => (n <= 0 ? n : n * pe.damageFactor!) });
  }
  // "Combat damage that would be dealt by creatures you control can't be prevented" (Questing Beast, 615.12).
  const unpreventable = activeStatics(ctx.view, ctx.behaviourOf).some((s) => s.effect.kind === 'cant' && ((combat && s.effect.action === 'have_combat_damage_prevented')
    // "Damage can't be prevented this turn" (615.12): combat or not, from any source (or the sources it names).
    || s.effect.action === 'have_damage_prevented')
    && (!s.effect.what || covers(s.effect.what, source as ObjInfo, s) === true));
  const prevents = unpreventable ? [] : [
    ...reps.filter((r) => r.effect.kind === 'prevent').map((r) => ({ r, e: r.effect as Extract<ReplacementEffect, { kind: 'prevent' }> })),
  ];
  for (const { r, e } of prevents) {
    if ((e.combatOnly && !combat) || (e.noncombatOnly && combat)) continue;
    if (e.damageFrom && fitsObject({ ...e.damageFrom, quantifier: 'a' }, source as ObjInfo, persp(r)) !== true) continue;
    if (e.damageTo !== undefined && !toMatches(e.damageTo, r)) continue;
    // "Prevent half that damage, rounded up": what is left is the other half.
    if (e.half) { const part = e.half === 'up' ? Math.ceil : Math.floor; steps.push({ label: `${nameOf(table, r.sourceIid)} (prevent half, rounded ${e.half})`, apply: (n) => (n <= 0 ? n : n - part(n / 2)) }); continue; }
    // "… for each 1 damage prevented this way": applied last, so what it prevents is known (see below).
    // "Prevent 1 of that damage" (615.1): that much comes off each such damage; it isn't used up.
    if (typeof e.amount === 'number' && !e.then?.length) { const k = e.amount; steps.push({ label: `${nameOf(table, r.sourceIid)} (prevent ${k})`, apply: (n) => Math.max(0, n - k) }); continue; }
    if (e.then?.length) { after.push({ all: true, then: e.then, controller: r.controller, source: r.sourceIid, sourceName: nameOf(table, r.sourceIid) }); continue; }
    steps.push({ label: `${nameOf(table, r.sourceIid)} (prevent all)`, apply: () => 0 });
  }
  // 702.16e: damage from a source with the quality a permanent or player has protection from is prevented
  // (prevention: "can't be prevented" damage gets through, 615.12).
  if (!unpreventable) {
    const src = sourceOf(source as ObjInfo);
    const hit = 'seat' in to
      ? qualityHit(playerQualities(ctx.view, ctx.behaviourOf, to.seat), src, to.seat)
      : victim ? qualityHit(permanentQualities(ctx.view, victim.keywords, to.iid, 'protection', { behaviourOf: ctx.behaviourOf, chars }), src, victim.controller) : null;
    if (hit) {
      const whom = 'seat' in to ? table.players[to.seat]?.name ?? 'that player' : nameOf(table, to.iid);
      ctx.notes.push(`${whom} has protection from ${qualityWords(hit)}: ${amount} damage from ${(source as ObjInfo).name || 'that source'} is prevented (702.16e)`);
      return 0;
    }
  }
  for (const x of unpreventable ? [] : overlay.effects ?? []) {
    if (x.kind !== 'prevent') continue;
    if ((x.combatOnly && !combat) || (x.noncombatOnly && combat)) continue;
    if (x.toSeat !== undefined && !('seat' in to && to.seat === x.toSeat)) continue;
    if (x.toIid !== undefined && !('iid' in to && to.iid === x.toIid)) continue;
    if (x.fromIid !== undefined && (source as ObjInfo).iid !== x.fromIid) continue;
    if (x.fromSpec && fitsObject({ ...x.fromSpec, quantifier: 'a' }, source as ObjInfo, { controller: x.by ?? affected, sourceIid: x.source ?? null }) !== true) continue;
    if (x.once) {
      // "The next time …": one event only. What it prevents is the damage as the other effects leave it.
      if (!ctx.used || ctx.used.some((u) => u.seq === x.seq)) { if (!ctx.used) ctx.notes.push('A "next time" prevention shield applies here: prevent that damage by hand'); continue; }
      const before = ordered(amount, steps, affected, '', 'min', { ...ctx, notes: [] });
      if (before <= 0) continue;
      ctx.used.push({ seq: x.seq, amount: before, by: x.by ?? affected, ...(x.reflect ? { reflect: { name: x.reflect, toSeat: source.controller } } : {}) });
      return 0;
    }
    const all = x.amount === 'all' || x.amount === undefined;
    if (all && !x.then?.length) { steps.push({ label: 'a prevention effect', apply: () => 0 }); continue; }
    after.push({ all, seq: x.seq, ...(all ? {} : { left: Math.max(0, (x.amount as number) - (ctx.shieldUsed?.[x.seq] ?? 0)) }), ...(x.then?.length ? { then: x.then } : {}), controller: x.by ?? affected, source: x.source ?? null, sourceName: x.sourceName ?? (x.source ? nameOf(table, x.source) : 'A prevention effect') });
  }
  let n = ordered(amount, steps, affected, `${amount} damage to ${'seat' in to ? table.players[to.seat]?.name : nameOf(table, to.iid)}`, 'min', ctx);
  for (const p of after) {
    if (n <= 0) break;
    const prevented = p.all ? n : Math.min(n, p.left ?? 0);
    if (prevented <= 0) continue;
    n -= prevented;
    if (!p.all && p.seq !== undefined) {
      (ctx.shieldUsed ??= {})[p.seq] = (ctx.shieldUsed[p.seq] ?? 0) + prevented;
      ctx.overlayOut?.push({ type: 'prevent_used', seq: p.seq, amount: prevented });
    }
    // 615.5: the rest of the prevention effect happens right after, with the amount it prevented.
    if (p.then?.length) {
      if (ctx.overlayOut) ctx.overlayOut.push({ type: 'then_add', then: { effects: p.then, amount: prevented, controller: p.controller, source: p.source, sourceName: p.sourceName, ...('seat' in to ? { seat: to.seat } : { iid: to.iid }) } });
      else ctx.notes.push(`${p.sourceName}: ${prevented} damage was prevented — do what it says for that by hand`);
    }
  }
  return n;
}

/** A one-shot prevention effect from a resolving spell ("prevent all combat damage that would be dealt this turn"). */
export type PreventEffect = Extract<Continuous, { kind: 'prevent' }>;

/** For callers that don't import behaviour types. */
export type { CardBehaviour, Effect };
