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
import { lastsListed } from '../stack/durations';
import { isBattle, protectorsFor } from './battles';
import { keywordEntryEvents } from './keywordAbilities';
import { FACE_DOWN_COPY_DEF, faceDownTypeLine, publicName } from '@/game/faceDown';
import { apply } from '@/game/core';
import type { CardDef, CastInfo, SeatId, TableEvent, TableState } from '@/game/types';
import type { Amount, CardBehaviour, Condition, Effect, ObjectSpec, ReplacementEffect, TokenSpec, Who } from '../behaviour/types';
import type { Continuous, OverlayEvent } from '../state/overlay';
import { applyOverlay } from '../state/overlay';
import { choiceOptions, optionSaid, type Answer, type Question } from '../stack/resolve';
import { asksAnyway } from './asks';
import { charsFor, type Chars } from './characteristics';
import { evalAmount, evalCondition } from './conditions';
import { cardFront } from './halves';
import { cardsIn, defIdOf, fitsObject, objInfo, singly, type ObjInfo, groupWords } from './objects';
import { drawInsteadOf, drawQuestion, insteadEvents, revealTo, type DrawInstead } from './drawInstead';
import { defaultRng, shuffled, type Rng } from '@/game/actions';
import { replaceDestruction } from './destruction';
import { tableIf, type BehaviourOf, type EngineView } from './run';
import { stepOf as instructionOf } from '../stack/parts';
import { discardToEnter, plainToken } from './replaceTable';
import { liveReplacements, liveStatics, standingReplacements, covers, switchedOn, type ActiveReplacement } from './statics';
import { enchantSpec } from './catalog';
import { tick } from './budget';
import { mattersFor } from '../stack/matters';
import { specWords } from '../stack/words';
import { askKey, eventOf, colourAsk, word, type Ask } from '../stack/ask';
import type { ShieldCounters } from './shieldCounters';
import { permanentQualities, playerQualities, qualityHit, qualityWords, sourceOf } from './protection';
import { predefinedTokenDef, tokenTypeLine } from './tokens';
import { eventsForMinted } from './minted';
import { mergeCopyExceptions } from './copyExceptions';
import { customTokenDef } from '@/game/actions';
import { cantPayLife, countersBarred, drawCap, playerCant, playerCountersBarred, permanentCant, exertEndsFor, ruleSource, untapStep } from './restrictions';

/** What a player may do instead of each draw, when that is the one effect replacing it: a resolution asks it draw by draw. */
export function drawInstead(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): DrawInstead | null {
  const mine = liveReplacements(view, behaviourOf).filter((r) => r.effect.kind === 'instead' && 'on' in r.effect.event && r.effect.event.on === 'draws' && whoCovers((r.effect.event as { who?: string }).who, seat, r.controller));
  const r = mine.length === 1 ? mine[0] : null;
  if (r?.effect.kind !== 'instead' || r.controller !== seat || (r.effect.event as { exceptFirstInDrawStep?: boolean }).exceptFirstInDrawStep || drawCap(view, behaviourOf, seat) || dredgers(view.table, behaviourOf, seat).length) return null;
  return drawInsteadOf(nameOf(view.table, r.sourceIid), r.effect.effects, !!r.effect.optional);
}

/** 702.52a: the cards with dredge in this player's graveyard, with at least that many cards in the library to mill (702.52b). */
function dredgers(table: TableState, behaviourOf: BehaviourOf, seat: SeatId): { iid: string; n: number }[] {
  const zones = table.players[seat]?.zones;
  return (zones?.graveyard ?? []).flatMap((iid) => {
    const c = table.cards[iid];
    const k = c && behaviourOf(defIdOf(c))?.faces[0]?.abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'dredge');
    const n = k?.kind === 'keyword' ? Number(k.param) : 0;
    return n > 0 && zones!.library.length >= n ? [{ iid, n }] : [];
  });
}

export interface ReplaceCtx {
  /** The rules overlay as the instructions of this resolution up to number `n` leave it, when later ones change it (608.2c). */
  overlayAt?: (n: number) => import('../state/overlay').RulesOverlay;
  view: EngineView;
  behaviourOf: BehaviourOf;
  /** Rules-overlay events a replacement produced (a Clone's copy exceptions), for the caller to apply. */
  overlayOut?: OverlayEvent[];
  /** Ask a player (order of replacement effects, the commander's zone, "pay 2 life?"). */
  choose?: (q: Question) => Answer;
  /** 615.12: this damage can't be prevented. */
  unpreventable?: boolean;
  /** What the engine assumed or left to the players. */
  notes: string[];
  /** Only looking ahead (608.2c) with nobody to ask: a commander goes to the hand or library it is sent to; its owner is asked once it really happens (903.9b). */
  commandersGo?: boolean;
  /** Cards each seat drew in the events worked out before these ones ("can't draw more than one card each turn"). */
  drawnHere?: Map<SeatId, number>;
  /** The step's random source (cards put on the bottom in a random order). */
  rng?: Rng;
  /** Libraries to shuffle once these events have happened ("shuffle it into its owner's library instead"). */
  shuffles?: SeatId[];
  /** How the permanents entering now were cast (X for "enters with X +1/+1 counters"). */
  castOf?: Record<string, CastInfo>;
  /** Permanents entering now that weren't cast (returned from a graveyard, exile or a library): X is 0 for them (107.3m). */
  notCast?: string[];
  /** Permanents entering now with loyalty counters besides their own ("with an additional loyalty counter on it", 306.5b). */
  extraLoyalty?: string[];
  /** Tokens entering now that are copies of Aura spells: what each enters attached to (the copy's target, 707.10f, 303.4a). */
  attachTo?: Record<string, string>;
  /** Everything entering at the same time: a "can't" rule of one of these doesn't exist yet as the others enter (614.17a). */
  entering?: string[];
  /** Damage each numbered prevention shield has prevented so far in this batch of damage (615.7), by the shield's `seq`. */
  shieldUsed?: Record<number, number>;
  /**
   * One-shot shields used by the damage worked out with this context ("the next time a source of your
   * choice would deal damage to you, prevent it"): the caller ends each (`effect_used`) and deals what it reflects.
   */
  used?: UsedShield[];
  /** The shield counters (122.1c) on a permanent as this damage would be dealt; without it they do nothing here. */
  shieldCounters?: (iid: string) => ShieldCounters;
  /**
   * 615.7: what each numbered shield may prevent of the damage worked out now, by `seq`, when the shielded player
   * split the shield between sources dealing damage at the same time (combat damage).
   */
  shieldCap?: Record<number, number>;
  /** Orders chosen earlier in this same batch of events (the overlay hears them only afterwards). */
  remembered?: Record<string, { set: string; order: string[] }>;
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
/** 616.1: the words for effects a player chooses between: the card each comes from, and whose it is when two of them share a name. */
const sourceLabels = (t: TableState, rs: { sourceIid: string; controller: SeatId }[]) => rs.map((r) => {
  const name = nameOf(t, r.sourceIid), alike = rs.filter((x) => nameOf(t, x.sourceIid) === name);
  return `${name}${alike.length > 1 ? ` (${t.players[r.controller]?.name})` : ''}`;
});

/** Seats a replacement's `who` covers, from its controller's point of view. */
function whoCovers(who: string | undefined, seat: SeatId, controller: SeatId): boolean {
  if (who === undefined || who === 'any') return true;
  if (who === 'you') return seat === controller;
  if (who === 'opponent') return seat !== controller;
  return false;
}

/**
 * One replacement or prevention effect on a number. `gain`: what it takes off matters beyond the result (a shield
 * that is used up: -1, the less the better; one that does something for each 1 prevented: +1); `used` hears how
 * much it took off, once the order is settled.
 */
type Step = { label: string; apply: (n: number) => number; gain?: 1 | -1; used?: (prevented: number) => void; /** The permanent the effect comes from (for the remembered order). */ id?: string };

function stepOf(r: ActiveReplacement & { effect: Extract<ReplacementEffect, { kind: 'multiply' }> }, t: TableState): Step {
  const e = r.effect;
  const label = `${nameOf(t, r.sourceIid)} (${e.plus !== undefined ? `+${e.plus}` : `×${e.factor ?? 2}`})`;
  return {
    label,
    id: r.sourceIid,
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
function ordered(n: number, steps: Step[], seat: SeatId, what: string, prefer: 'max' | 'min', ctx: ReplaceCtx, /** The kind of event, when the order chosen is remembered for the same effects (counters). */ memo?: string): number {
  let left = steps;
  let v = n;
  const done = (order: Step[]) => order.reduce((x, s) => { const y = s.apply(x); if (x > y) s.used?.(x - y); return y; }, v);
  // The order a player chose for these same effects (the same source permanents) on this kind of event is
  // reused for the rest of the game; a different set of effects is asked about again.
  const ids = steps.map((s) => s.id);
  const key = memo && steps.length > 1 && ids.every((x): x is string => !!x) && new Set(ids).size === ids.length ? `${memo}|${seat}` : null;
  const set = key ? [...(ids as string[])].sort().join(',') : '';
  const known = key ? ctx.remembered?.[key] ?? ctx.view.overlay.orderChoice?.[key] : undefined;
  if (known && known.set === set) return done(known.order.flatMap((x) => steps.filter((s) => s.id === x)));
  const picked: Step[] = [];
  let asked = false;
  const remember = (rest: Step[]) => {
    if (!key || !asked) return;
    const order = [...picked, ...rest];
    const entry = { set, order: order.map((s) => s.id as string) };
    (ctx.remembered ??= {})[key] = entry;
    ctx.overlayOut?.push({ type: 'order_choice', key, ...entry });
    if (ctx.overlayOut) ctx.notes.push(`${ctx.view.table.players[seat]?.name}: ${order.map((s) => s.label).join(' then ')} — that order is remembered for these effects for the rest of the game (the engine asks again when the effects change)`);
  };
  while (left.length) {
    const orders = permutations(left, 24);
    // What an order gives: the number, and how much each shield that counts what it prevents took off.
    const runs = orders.map((o) => { let x = v, gain = 0; const took = o.map((s) => { const y = s.apply(x); const d = x - y; x = y; if (s.gain) gain += s.gain * d; return s.gain ? `${left.indexOf(s)}:${d}` : ''; }); return { x, gain, key: `${x}|${took.sort().join(',')}` }; });
    if (new Set(runs.map((r) => r.key)).size <= 1) { remember(orders[0]); return done(orders[0]); }
    // The order they'd most likely want goes first (the plain answer; the only one when there's nobody to ask).
    const goal = prefer === 'max' ? Math.max(...runs.map((r) => r.x)) : Math.min(...runs.map((r) => r.x));
    const top = Math.max(...runs.filter((r) => r.x === goal).map((r) => r.gain));
    const best = orders[runs.findIndex((r) => r.x === goal && r.gain === top)];
    const who = ctx.view.table.players[seat]?.name;
    // (Nobody to ask: no chooser, or the one affected isn't a player at a phone, as the solo table's goldfish.)
    if (!ctx.choose || !ctx.view.table.players[seat] || ctx.view.table.players[seat].lost) {
      ctx.notes.push(`${best.map((s) => s.label).join(' then ')}: the order best for ${who} (616.1)`);
      return done(best);
    }
    // 616.1: the affected player chooses which applies first; then what still applies is looked at again (616.1f).
    const options = [best[0], ...left.filter((s) => s !== best[0])].filter((s, i, all) => all.findIndex((o) => o.label === s.label) === i);
    // What each answer ends in (every order was tried above, up to four effects), for the player to read beside it.
    const results = left.length <= 4 ? options.map((s): [number, number] => { const xs = runs.flatMap((r, k) => (orders[k][0].label === s.label ? [r.x] : [])); return [Math.min(...xs), Math.max(...xs)]; }) : null;
    const a = ctx.choose({ kind: 'choose_option', seat, options: options.map((s) => s.label), text: `${who}: ${what} — several effects change it; which applies first? (616.1)`, ask: askKey('severalReplace', { what: eventOf(what) }), ...(results ? { optionResults: results } : {}) });
    const pick = options[typeof a === 'number' ? a : 0] ?? options[0];
    asked = true;
    picked.push(pick);
    v = done([pick]);
    left = left.filter((s) => s !== pick);
  }
  remember([]);
  return v;
}

/**
 * The rest of a replacement effect, for what the events here can't say (614.6): done right after the event it changed,
 * outside the stack, by the effect's controller (as what follows a prevention, 615.5). Nobody to do it: said.
 */
function afterwards(ctx: ReplaceCtx, r: ActiveReplacement, effects: Effect[], about: { amount: number; iid?: string; seat?: SeatId }, what = 'what it replaces did not happen') {
  if (!effects.length) return;
  const sourceName = nameOf(ctx.view.table, r.sourceIid);
  if (ctx.overlayOut) ctx.overlayOut.push({ type: 'then_add', then: { effects, instead: true, controller: r.controller, source: r.sourceIid || null, sourceName, ...about } });
  else ctx.notes.push(`${sourceName}: ${what}; do the rest of that effect by hand (${effects.map((y) => y.kind.replace(/_/g, ' ')).join(', ')})`);
}

type Counted = 'gains_life' | 'loses_life' | 'mills';
const AS_EFFECT: Record<Counted, Effect['kind']> = { gains_life: 'gain_life', loses_life: 'lose_life', mills: 'mill' };
/**
 * A player gaining life, losing life or milling, as the replacement effects in play change it (614.1a): "that much plus
 * 1", "twice that many", "loses that much life instead", or something else altogether (null: it doesn't happen). Each
 * applies once (614.5), what still applies is looked at again after each (616.1f), and the order is that player's to
 * choose whenever it matters (616.1).
 */
export function replaceNumber(on: Counted, seat: SeatId, n: number, reps: ActiveReplacement[], ctx: ReplaceCtx, view = ctx.view): { on: Counted; n: number } | null {
  const { table, overlay } = view;
  const who = table.players[seat]?.name ?? 'that player';
  let left = reps;
  /** `step`: more or less of the same; `to`: another of these events; neither: something else. */
  interface One { r: ActiveReplacement; label: string; step?: Step; to?: { on: Counted; of: (n: number) => number | null } }
  const read = (r: ActiveReplacement): One[] => {
    const e = r.effect, label = nameOf(table, r.sourceIid);
    if (e.kind === 'multiply') {
      if (e.what !== (on === 'gains_life' ? 'life_gain' : on === 'loses_life' ? 'life_loss' : null) || !whoCovers(e.who ?? 'you', seat, r.controller)) return [];
      if (e.during && (e.during === 'your_turn') !== (table.activeSeat === r.controller)) return [];
      const step = stepOf(r as TokenChange, table);
      return [{ r, label: step.label, step }];
    }
    if (e.kind !== 'instead' || !('on' in e.event) || e.event.on !== on || !whoCovers(e.event.who, seat, r.controller)) return [];
    const x = e.effects.length === 1 ? e.effects[0] : null;
    const same = x && (Object.keys(AS_EFFECT) as Counted[]).find((k) => AS_EFFECT[k] === x.kind);
    const theirs = x && 'who' in x && (x.who === 'that_player' || (x.who === 'you' && r.controller === seat));
    const of = (k: number) => (x && 'amount' in x ? evalAmount(x.amount as Amount, { table, overlay, controller: r.controller, sourceIid: r.sourceIid, context: { amount: k, player: seat }, infoOf: charsFor(view, ctx.behaviourOf) }) : null);
    if (!same || !theirs || of(1) === null) return [{ r, label }];
    return [{ r, label, ...(same === on && !e.optional ? { step: { label, id: r.sourceIid, apply: (k: number) => (k > 0 ? of(k) ?? k : k) } } : { to: { on: same, of } }) }];
  };
  for (;;) {
    tick('replacement effects');
    const all = n > 0 ? left.flatMap(read) : [];
    if (!all.length) return { on, n };
    const what = on === 'mills' ? `milling ${n} card${n === 1 ? '' : 's'}` : `${n} life`;
    if (all.every((x) => x.step)) {
      const got = ordered(n, all.map((x) => x.step!), seat, what, on === 'gains_life' ? 'max' : 'min', ctx, on === 'mills' ? 'mill' : undefined);
      if (on === 'mills' && got !== n) ctx.notes.push(`${all.map((x) => x.label).join(', ')}: ${who} mills ${got} instead of ${n} (614.1a)`);
      return { on, n: got };
    }
    // (The ones that change what happens first: the plain answer for the player it happens to.)
    const options = [...all.filter((x) => !x.step), ...all.filter((x) => x.step)];
    let pick = options[0];
    if (options.length > 1) {
      const a = ctx.choose?.({ kind: 'choose_option', seat, options: options.map((x) => x.label), text: `${who}: ${what} — several effects change it; which applies first? (616.1)`, ask: askKey('severalReplace', { what: eventOf(what) }) });
      if (typeof a === 'number' && options[a]) pick = options[a];
      else ctx.notes.push(`${options.map((x) => x.label).join(', ')}: each would change ${who}'s ${what}; ${pick.label} was applied first — ${who} chooses (616.1)`);
    }
    left = left.filter((r) => r !== pick.r);
    const e = pick.r.effect;
    if (e.kind === 'instead' && e.optional) {
      const a = ctx.choose?.({ kind: 'may', seat: pick.r.controller, text: `${table.players[pick.r.controller]?.name}: ${who}, ${what} — ${pick.label}: replace that? (614.1a)`, ask: askKey('numberMay', { player: who, what: eventOf(what), source: pick.label }) });
      if (a === undefined) ctx.notes.push(`${pick.label}: ${table.players[pick.r.controller]?.name} may replace ${who}'s ${what}; do it by hand`);
      if (a !== true) continue;
    }
    if (pick.step) n = pick.step.apply(n);
    else if (pick.to) {
      const k = Math.max(0, pick.to.of(n) ?? n);
      ctx.notes.push(`${pick.label}: ${who} ${{ gains_life: 'gains', loses_life: 'loses', mills: 'mills' }[pick.to.on]} ${k}${pick.to.on === 'mills' ? '' : ' life'} instead (${what}; 614.1a)`);
      n = k;
      on = pick.to.on;
    } else {
      ctx.notes.push(`${pick.label}: replaces ${who}'s ${what} (614.6)`);
      if (e.kind === 'instead') afterwards(ctx, pick.r, e.effects, { amount: n, seat });
      return null;
    }
  }
}

/** How many cards this player mills when told to mill `n` (701.17c: "the cards milled this way" are all of them), or null when something else happens instead. */
export function millCount(seat: SeatId, n: number, ctx: ReplaceCtx): number | null {
  const reps = liveReplacements(ctx.view, ctx.behaviourOf).filter((r) => r.effect.kind === 'instead' && 'on' in r.effect.event && r.effect.event.on === 'mills');
  if (!reps.length || n <= 0) return n;
  // (Something else than milling some number: left to the event itself, which asks and does it.)
  if (reps.some((r) => r.effect.kind === 'instead' && (r.effect.optional || r.effect.effects.length !== 1 || r.effect.effects[0].kind !== 'mill'))) return null;
  const got = replaceNumber('mills', seat, n, reps, ctx);
  return got?.on === 'mills' ? got.n : null;
}

const multiplies = (rs: ActiveReplacement[], what: string) =>
  rs.filter((r): r is ActiveReplacement & { effect: Extract<ReplacementEffect, { kind: 'multiply' }> } => r.effect.kind === 'multiply' && r.effect.what === what);

function tokenInfo(def: CardDef, seat: SeatId): ObjInfo {
  return { name: def.name, controller: seat, owner: seat, typeLine: def.typeLine ?? '', isToken: true };
}

type TokenChange = ActiveReplacement & { effect: Extract<ReplacementEffect, { kind: 'multiply' }> };

const COLOR_LETTER: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };

/**
 * The card definition of a token a record describes (111.4, 111.10): a predefined one (Treasure, Food…)
 * from its own rules, any other from the record's own size, colours, types, keywords and abilities —
 * nothing taken from another token. Null for one the engine doesn't make itself (a copy, a computed size,
 * counters or attacking: the creation says more than what the token is).
 */
function tokenDefOf(t: TokenSpec): CardDef | null {
  if (!plainToken(t)) return null;
  const pre = !t.power && predefinedTokenDef(t.name);
  return pre || customTokenDef({
    name: t.name, power: t.power ?? null, toughness: t.toughness ?? null,
    ...(t.abilities?.length ? { abilities: t.abilities } : {}),
    colors: (t.colors ?? []).map((c) => COLOR_LETTER[c] ?? '').filter(Boolean),
    typeLine: tokenTypeLine(t),
    ...(t.keywords?.length ? { keywords: t.keywords } : {}),
  });
}

type TokenInstead = ActiveReplacement & { effect: Extract<ReplacementEffect, { kind: 'instead' }> };
/** One replacement effect on a creation of tokens: a doubler, "plus an additional [token]", or "[other tokens] instead". */
type TokenStep = { kind: 'change'; r: TokenChange } | { kind: 'instead'; r: TokenInstead; /** Which tokens it replaces. */ what?: ObjectSpec; /** One the engine leaves to the players: said when it would apply. */ byHand?: boolean; makes: { def: CardDef; amount: (total: number) => number }[] };
type InsteadStep = Extract<TokenStep, { kind: 'instead' }>;

/** "If you would create a [token], instead create …" effects that apply to tokens `seat` would create: what each makes (`byHand` for one the engine can't do itself). */
function insteadSteps(reps: ActiveReplacement[], seat: SeatId): InsteadStep[] {
  const out: InsteadStep[] = [];
  for (const r of reps) {
    const x = r.effect;
    if (x.kind !== 'instead' || !('on' in x.event) || x.event.on !== 'token_created') continue;
    if (!whoCovers(x.event.who, seat, r.controller)) continue;
    const per = x.event.what?.quantifier === 'a';
    const makes: { def: CardDef; amount: (total: number) => number }[] = [];
    for (const y of x.effects) {
      const def = y.kind === 'create_token' ? tokenDefOf(y.token) : null;
      if (y.kind !== 'create_token' || !def) { makes.length = 0; break; }
      const a = y.amount;
      // "That many" (Divine Visitation); "instead create one of each" for "a token": that many of each (one for each token replaced).
      if (typeof a === 'object' && 'ref' in a && a.ref === 'that_much') makes.push({ def, amount: (n) => n });
      else if (typeof a === 'number') makes.push({ def, amount: (n) => (per ? a * n : a) });
      else { makes.length = 0; break; }
    }
    out.push({ kind: 'instead', r: r as TokenInstead, ...(x.event.what ? { what: x.event.what } : {}), ...(makes.length ? {} : { byHand: true }), makes });
  }
  return out;
}

/**
 * Tokens being created and the replacement effects that change them (614.1a): doublers, "those tokens plus an
 * additional [token]", and "[other tokens] are created instead". One creation is one event: each effect applies
 * to it once (614.5), and after each one the others are looked at again against what would now be created
 * (616.1f), so an effect about artifact tokens sees a Food another one added, and a Food another one added is
 * replaced by an effect about Food. When the order changes the result the player creating the tokens chooses
 * it (616.1). The extra tokens are their own events right after the original ones (created with them; the
 * first tokens keep their ids).
 */
function plusTokens(ev: Extract<TableEvent, { type: 'token_create' }>, rs: TokenChange[], ctx: ReplaceCtx, insteads: InsteadStep[] = []): Extract<TableEvent, { type: 'token_create' }>[] {
  const { table } = ctx.view;
  /** `orig`: created the way the effect says (tapped): the original tokens, what replaced them, and the additional ones too (rulings on the "plus an additional token" cards). */
  type Group = { def: CardDef; count: number; orig: boolean };
  const fitsSpec = (spec: ObjectSpec | string | undefined, r: ActiveReplacement, g: Group) => !spec || typeof spec === 'string'
    || fitsObject({ ...spec, quantifier: 'a', noun: undefined }, tokenInfo(g.def, ev.seat), { controller: r.controller, sourceIid: r.sourceIid }) === true;
  const fits = (s: TokenStep, g: Group) => fitsSpec(s.kind === 'change' ? s.r.effect.filter : s.what, s.r, g);
  /** The extra token's definition (111.4, 111.10), or null when it isn't a fixed kind of token. */
  const extra = new Map<TokenChange, CardDef>();
  const live: TokenStep[] = [...insteads.filter((s) => !s.byHand), ...rs.filter((r) => {
    const t = r.effect.also;
    if (!t) return true;
    const def = tokenDefOf(t);
    if (!def) { ctx.notes.push(`${nameOf(table, r.sourceIid)}: create its additional ${t.name} token by hand`); return false; }
    const src = table.cards[r.sourceIid];
    extra.set(r, def.madeBy || def.imageNormal || !src || src.faceDown ? def : { ...def, madeBy: nameOf(table, r.sourceIid) });
    return true;
  }).map((r): TokenStep => ({ kind: 'change', r }))];
  const label = (s: TokenStep) => (s.kind === 'instead' ? `${nameOf(table, s.r.sourceIid)} (${s.makes.map((m) => m.def.name).join(', ')} instead)` : s.r.effect.also ? `${nameOf(table, s.r.sourceIid)} (+1 ${s.r.effect.also.name})` : stepOf(s.r, table).label);
  const madeBy = ev.def.madeBy;
  /** Tokens of the same kind made the same way are one group, where the first of them is. */
  const merge = (gs: Group[]): Group[] => gs.reduce<Group[]>((acc, g) => {
    const same = acc.findIndex((x) => x.def.id === g.def.id && x.orig === g.orig);
    return same >= 0 ? acc.map((x, i) => (i === same ? { ...x, count: x.count + g.count } : x)) : [...acc, g];
  }, []);
  /** Apply the effects in this order of preference: each time, the first one not yet applied that applies now. */
  const run = (order: TokenStep[]): { groups: Group[]; applied: TokenStep[] } => {
    let groups: Group[] = [{ def: ev.def, count: ev.count, orig: true }];
    const left = [...order];
    const applied: TokenStep[] = [];
    for (;;) {
      const k = left.findIndex((s) => groups.some((g) => g.count > 0 && fits(s, g)));
      if (k < 0) break;
      const [s] = left.splice(k, 1);
      applied.push(s);
      if (s.kind === 'instead') {
        // Every token it is about is replaced, all at once (614.5); the others stay as they were.
        const hit = groups.filter((g) => g.count > 0 && fits(s, g));
        // (Those created tapped and an addition that isn't: what replaces each keeps that, when it's so many for each.)
        const sum = (gs: Group[]) => gs.reduce((n, g) => n + g.count, 0);
        const perToken = s.makes.every((m) => m.amount(2) === 2 * m.amount(1));
        const parts = perToken ? [hit.filter((g) => g.orig), hit.filter((g) => !g.orig)].filter((p) => p.length) : [hit];
        const made = parts.flatMap((p) => s.makes.map((m) => ({ def: madeBy && !m.def.madeBy ? { ...m.def, madeBy } : m.def, count: m.amount(sum(p)), orig: p.some((g) => g.orig) })));
        // In the place of the first of them (the original event keeps its place and ids when it is one).
        const at = groups.findIndex((g) => hit.includes(g));
        groups = merge([...groups.slice(0, at), ...made, ...groups.slice(at + 1).filter((g) => !hit.includes(g))]);
        continue;
      }
      const def = extra.get(s.r);
      if (def) groups = merge([...groups, { def, count: 1, orig: true }]);
      else { const st = stepOf(s.r, table); groups = groups.map((g) => (fits(s, g) ? { ...g, count: st.apply(g.count) } : g)); }
    }
    return { groups, applied };
  };
  /** One entry for each kind of token, however it came to be made (tapped or not matters only when these are created tapped). */
  const kinds = (gs: Group[]) => merge(gs.filter((g) => g.count > 0).map((g) => ({ ...g, orig: g.orig || !ev.tapped })));
  const words = (gs: Group[]) => merge(gs.filter((g) => g.count > 0).map((g) => ({ ...g, orig: true }))).map((g) => `${g.count} ${g.def.name}`).join(', ');
  const key = (gs: Group[]) => kinds(gs).map((g) => `${g.def.id}${g.orig ? '' : '*'}=${g.count}`).sort().join(';');
  const outcomes: { groups: Group[]; applied: TokenStep[] }[] = [];
  for (const o of permutations(live, 24)) { const r = run(o); if (!outcomes.some((x) => key(x.groups) === key(r.groups))) outcomes.push(r); }
  // The one with the most tokens first: the plain answer (and the one taken when there's nobody to ask).
  const total = (o: { groups: Group[] }) => o.groups.reduce((n, g) => n + g.count, 0);
  outcomes.sort((x, y) => total(y) - total(x));
  let pick = outcomes[0];
  if (outcomes.length > 1) {
    // 616.1: the order matters: the player who would create the tokens chooses.
    const options = outcomes.map((o) => `${o.applied.map(label).join(' then ')}: ${words(o.groups)}`);
    const a = ctx.choose?.({ kind: 'choose_option', seat: ev.seat, options, text: `${table.players[ev.seat]?.name}: ${words([{ def: ev.def, count: ev.count, orig: true }])} token${ev.count === 1 ? '' : 's'} would be created — apply the replacement effects in which order? (616.1)`, ask: askKey('tokensOrder', { tokens: words([{ def: ev.def, count: ev.count, orig: true }]), n: ev.count }) });
    if (typeof a === 'number' && outcomes[a]) pick = outcomes[a];
    else ctx.notes.push(`${pick.applied.map(label).join(' then ')}: the order with the most tokens for ${table.players[ev.seat]?.name} (616.1)`);
  }
  for (const s of insteads) if (s.byHand && [{ def: ev.def, count: ev.count, orig: true }, ...pick.groups].some((g) => fits(s, g))) ctx.notes.push(`${nameOf(table, s.r.sourceIid)}: replace the tokens by hand`);
  // (None of a kind: no event — the table makes at least one token for each.)
  return pick.groups.filter((g) => g.count > 0).map((g, i) => (i === 0 && g.orig ? { ...ev, def: g.def, count: g.count } : { type: 'token_create' as const, seat: ev.seat, def: g.def, count: g.count, ...(g.orig && ev.tapped ? { tapped: true } : {}) }));
}

/**
 * 608.2c, 608.2h: a resolution's events so far with the tokens and the counters in them as the replacement effects in
 * play would make them (doublers, "plus an additional token", "that many plus one", "instead"), for its later
 * instructions that count or measure ("+X/+0, where X is the number of artifacts you control", "life equal to its power"). An order that is the player's to choose (616.1) is asked with `choose`:
 * the caller gives the same answer when the events happen, so the count and the tokens agree.
 *
 * The resolution knows its tokens by the ids it expects (minted.ts), so those stay: what a replacement adds is
 * created after everything else, and what was done to a token is done to the ones added for it too.
 */
export function eventsAsReplaced(events: TableEvent[], overlayEvents: OverlayEvent[], view: EngineView, behaviourOf: BehaviourOf, choose?: ReplaceCtx['choose']): { events: TableEvent[]; overlayEvents: OverlayEvent[]; /** The tokens a replacement effect added, each with the one of the resolution's own it goes with. */ twins?: Map<string, string> } {
  const makes = (e: TableEvent) => e.type === 'token_create' || e.type === 'copy';
  /** Counters being put on a permanent or a player (122.1, 614.16), life gained or lost (614.1a: "twice that much"). */
  const puts = (e: TableEvent): e is Extract<TableEvent, { type: 'counter' | 'poison' | 'player_counter' | 'life' }> => (e.type === 'life' && e.delta !== 0 && !!view.table.players[e.seat]) || (e.type === 'counter' && (e.delta > 0 || !!e.double)) || ((e.type === 'poison' || e.type === 'player_counter') && e.delta > 0);
  /** Cards going somewhere, cards drawn or milled, permanents untapped: where they really end up, how many there really are (614.6). */
  const goes = (e: TableEvent) => e.type === 'move' || e.type === 'mill' || e.type === 'draw' || (e.type === 'tap' && !e.tapped);
  if (!events.some((e) => makes(e) || puts(e) || goes(e))) return { events, overlayEvents };
  // 701.19, 702.89a: what is regenerated or saved by an umbra isn't destroyed: it is still there for what follows.
  if (events.some((e) => e.type === 'move' && e.destroy)) {
    const kept = replaceDestruction(events, { table: view.table, overlay: overlayEvents.reduce(applyOverlay, view.overlay) }, [], behaviourOf, choose);
    events = kept.events;
    if (kept.overlayEvents.length) overlayEvents = [...overlayEvents, ...kept.overlayEvents];
  }
  const ctx: ReplaceCtx = { view, behaviourOf, notes: [], commandersGo: !choose, drawnHere: new Map(), ...(choose ? { choose } : {}) };
  // As `replaceEvents` does: each instruction meets the board the ones before it left (608.2c, 614.4). (The instruction
  // being carried out now has no number yet.)
  const before: TableEvent[] = [];
  let step = events.length ? instructionOf(events[0]) : undefined, moved = false, libraries = false;
  const each = (e: TableEvent): TableEvent[] => (e.type === 'token_create' ? Array.from({ length: Math.max(1, e.count) }, () => ({ ...e, count: 1 })) : makes(e) ? [e] : []);
  const soFar = () => tableIf(view.table, before, view.overlay, view.overlay.memory, behaviourOf);
  let next = view.table.nextIid;
  const added: { e: TableEvent; of: string }[] = [];
  const first: TableEvent[] = [];
  for (let k = 0; k < events.length; k++) {
    const e = events[k];
    if (instructionOf(e) !== step) {
      step = instructionOf(e);
      if (moved) { ctx.view = { ...view, table: soFar() }; libraries = false; }
      moved = false;
    }
    if (goes(e)) {
      let to = k + 1;
      while (to < events.length && goes(events[to]) && instructionOf(events[to]) === step) to++;
      if (libraries && events.slice(k, to).some((x) => x.type === 'mill' || x.type === 'draw')) {
        const now = soFar();
        ctx.view = { ...ctx.view, table: { ...ctx.view.table, players: ctx.view.table.players.map((p, n) => ({ ...p, zones: { ...p.zones, library: now.players[n].zones.library } })) } };
        libraries = false;
      }
      const got = replaceEvents(events.slice(k, to), ctx);
      moved ||= got.some((x) => changesBoard(x, view.table) || changesBoard(x, ctx.view.table));
      libraries ||= got.some((x) => x.type === 'mill' || x.type === 'draw' || x.type === 'move');
      before.push(...got);
      first.push(...got);
      k = to - 1;
    } else if (puts(e)) {
      // (Doubling: as many as are there by now, 701.10e.)
      if (e.type === 'life') {
        // (119.7-8: a life total that can't change that way doesn't.)
        const got = replaceEvents([e], ctx).filter((x) => x.type !== 'life' || !playerCant(ctx.view, behaviourOf, x.seat, ['life_change', x.delta > 0 ? 'gain_life' : 'lose_life']));
        before.push(...got); first.push(...got); continue;
      }
      const { double, ...put } = e as Extract<TableEvent, { type: 'counter' }>;
      const put2 = double ? { ...put, delta: before.reduce((n, x) => n + (x.type === 'counter' && x.iid === put.iid && x.kind === put.kind ? x.delta : 0), view.table.cards[put.iid]?.counters[put.kind] ?? 0) } : e;
      const got = replaceEvents([put2], ctx);
      before.push(...got);
      first.push(...got);
    } else if (!makes(e)) { moved ||= changesBoard(e, view.table); before.push(e); first.push(e); }
    else {
      const ids = each(e).map(() => `c${next++}`);
      const made = replaceEvents([e], ctx).flatMap(each);
      moved = true;
      before.push(...made);
      // (As many as expected or more, nearly always; fewer leave the ids after them to be a little off.)
      made.slice(ids.length).forEach((x, n) => added.push({ e: x, of: ids[n % ids.length] }));
      first.push(...made.slice(0, ids.length));
    }
  }
  if (!added.length) return { events: first, overlayEvents };
  const more = new Map<string, string[]>();
  for (const x of added) more.set(x.of, [...(more.get(x.of) ?? []), `c${next++}`]);
  const too = first.filter((e) => !makes(e)).flatMap((e) => (('iid' in e && typeof e.iid === 'string' && more.has(e.iid)) ? eventsForMinted(e, more)
    : 'iids' in e && e.iids?.some((x) => more.has(x)) ? [{ ...e, iids: e.iids.flatMap((x) => more.get(x) ?? []) } as TableEvent] : []));
  const both = new Map([...more].map(([id, xs]) => [id, [id, ...xs]]));
  return { events: [...first, ...added.map((x) => x.e), ...too], overlayEvents: overlayEvents.flatMap((e) => eventsForMinted(e, both)), twins: new Map([...more].flatMap(([id, xs]) => xs.map((x): [string, string] => [x, id]))) };
}

/** Whether something in play changes life gained or lost ("twice that much instead"): only then a resolution has to work out what its own life changes came to. */
export function lifeReplaced(view: EngineView, behaviourOf: BehaviourOf): boolean {
  const reps = liveReplacements(view, behaviourOf);
  return reps.some((r) => (r.effect.kind === 'multiply' ? r.effect.what === 'life_gain' || r.effect.what === 'life_loss' : r.effect.kind === 'instead' && 'on' in r.effect.event && (r.effect.event.on === 'gains_life' || r.effect.event.on === 'loses_life')));
}

/** Could this event change which permanents are on the battlefield, or who controls them? */
const changesBoard = (e: TableEvent, t: TableState): boolean => e.type === 'token_create' || e.type === 'copy' || e.type === 'control' || e.type === 'transform' || cardsIn(e).length > 0
  || (e.type === 'move' && (e.iids.some((x) => t.players.some((p) => p.zones.battlefield.includes(x)))));

/** Rewrite proposed table events through the replacement effects in play. `origins`: filled with, for each event returned, the number of the proposed event it came from. */
export function replaceEvents(events: TableEvent[], ctx: ReplaceCtx, origins?: number[]): TableEvent[] {
  tick('replacement effects');
  const { table } = ctx.view;
  let reps = liveReplacements(ctx.view, ctx.behaviourOf);
  let chars = charsFor(ctx.view, ctx.behaviourOf);
  const out: TableEvent[] = [];
  /**
   * 608.2c, 614.4: a replacement effect has to be there when its event would happen. The instructions of one resolution
   * happen in order, so the ones after "destroy all creatures" meet the board without those creatures ("Create a
   * Treasure for each creature destroyed this way": a token doubler that died to it doubles nothing), and the ones
   * after something entered meet it too. The events of ONE instruction happen together: they all see the board before it.
   */
  let now: EngineView = ctx.view;
  let seen = 0, step = events.length ? instructionOf(events[0]) : undefined;
  /** 608.2c: what a later instruction does beside the table ("then it becomes a creature") isn't there yet for an earlier one. */
  const overlayFor = (n: number | undefined) => (n === undefined ? undefined : ctx.overlayAt?.(n)) ?? ctx.view.overlay;
  if (overlayFor(step) !== ctx.view.overlay) {
    now = { ...ctx.view, overlay: overlayFor(step) };
    reps = liveReplacements(now, ctx.behaviourOf);
    chars = charsFor(now, ctx.behaviourOf);
  }
  const nextInstruction = (e: TableEvent) => {
    // (608.2n: the spell's own card goes to the graveyard as the last step, after every instruction.)
    const n = e.type === 'move' && e.resolved && !e.cast && e.to !== 'battlefield' ? Infinity : instructionOf(e);
    if (n === undefined || n === step) return;
    step = n;
    const over = overlayFor(n), moved = out.slice(seen).some((x) => changesBoard(x, now.table));
    if (!moved && over === now.overlay) return;
    // (On from the board before the last instruction: a long loop isn't worked out from the start at every pass.)
    const board = moved ? tableIf(now.table, out.slice(seen), over, over.memory, ctx.behaviourOf) : now.table;
    if (moved) seen = out.length;
    now = { ...ctx.view, overlay: over, table: board };
    reps = liveReplacements(now, ctx.behaviourOf);
    chars = charsFor(now, ctx.behaviourOf);
  };
  /** Cards each seat draws in this batch so far (for "can't draw more than one card each turn"). */
  const drawnHere = ctx.drawnHere ?? new Map<SeatId, number>();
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

  /** The table with what this batch did so far, for a counter on something that only just came: on from the last time it was asked for. */
  const grown = new Map<EngineView['overlay'], { table: TableState; upTo: number }>();
  const tableSoFar = (overlay: EngineView['overlay']): TableState => {
    const had = grown.get(overlay) ?? { table, upTo: 0 };
    const t = out.length > had.upTo ? tableIf(had.table, out.slice(had.upTo), overlay, overlay.memory, ctx.behaviourOf) : had.table;
    grown.set(overlay, { table: t, upTo: out.length });
    return t;
  };

  /** 614.17: counters a rule kept from being put, by that rule: said once at the end, whatever the number of permanents. */
  const notPut = new Map<string, { names: Set<string>; kinds: Set<string>; by: string }>();
  const barCounters = (e: Extract<TableEvent, { type: 'counter' }>): boolean => {
    // What it is as the counters would be put (614.17d): entering in this very batch, or just become a copy, as it then is; gone from the battlefield, no permanent.
    let then: TableState | null = null;
    const as = (): ObjInfo | null => {
      const went = out.reduce<TableEvent | null>((l, x) => ((x.type === 'move' && x.iids.includes(e.iid)) || cardsIn(x).includes(e.iid) ? x : l), null);
      if (went?.type === 'move' && went.to !== 'battlefield') return null;
      const copied = out.some((x) => x.type === 'become_copy' && x.iid === e.iid);
      if (!went && !copied && chars(e.iid)) return chars(e.iid);
      then = tableSoFar(now.overlay);
      return charsFor({ ...ctx.view, overlay: now.overlay, table: then }, ctx.behaviourOf)(e.iid);
    };
    const rule = countersBarred(now, ctx.behaviourOf, e.iid, e.kind, { as, ...(ctx.entering ? { entering: ctx.entering } : {}) });
    if (!rule) return false;
    const key = `${rule.sourceIid}|${rule.effect.kind === 'cant' ? rule.effect.counter ?? '' : ''}`;
    const said = notPut.get(key) ?? { names: new Set<string>(), kinds: new Set<string>(), by: ruleSource(now, rule) };
    said.names.add(nameOf(then ?? table, e.iid));
    said.kinds.add(e.kind);
    notPut.set(key, said);
    return true;
  };

  /** The last event of a token creation that got an additional token ("those tokens plus …"), to tell a second one right after it. */
  let plusJust: TableEvent | null = null;
  /**
   * 701.10e: doubling puts as many counters as are there now: the ones put earlier in this very resolution count as
   * they were really put (Hardened Scales had made that one counter two). The replacements then apply to that number.
   */
  const doubled = ({ double: _, ...put }: Extract<TableEvent, { type: 'counter' }>): TableEvent =>
    ({ ...put, delta: out.reduce((n, x) => n + (x.type === 'counter' && x.iid === put.iid && x.kind === put.kind ? x.delta : 0), table.cards[put.iid]?.counters[put.kind] ?? 0) });
  /** Whether a card is in its owner's hand as this event would happen: what this batch did before counts (searched for or drawn, then discarded). */
  const inHand = (iid: string): boolean => {
    const touched = out.some((x) => (x.type === 'move' ? x.iids.includes(iid) : x.type === 'search_library' ? x.found.some((f) => f.iid === iid) : x.type === 'draw'));
    const t = touched ? tableIf(table, out, now.overlay, now.overlay.memory, ctx.behaviourOf) : table;
    return !!t.players[t.cards[iid]?.owner]?.zones.hand.includes(iid);
  };
  /** A player's library as this event finds it: an earlier one of these may have milled, drawn or put cards there (608.2c). */
  const libraryOf = (seat: SeatId): string[] => ((out.some((x) => x.type === 'mill' || x.type === 'draw' || x.type === 'move' || x.type === 'search_library' || x.type === 'shuffle')
    ? tableIf(table, out, now.overlay, now.overlay.memory, ctx.behaviourOf) : table).players[seat]?.zones.library ?? []);
  for (const [at, event] of events.entries()) {
    nextInstruction(event);
    const e = event.type === 'counter' && event.double ? doubled(event) : event;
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
        // It is the EXERTING player's untap step that ends it, whoever controls the permanent by then.
        for (const iid of table.players.flatMap((p) => [...p.zones.battlefield, ...(p.zones.phased ?? [])])) if (table.cards[iid] && exertEndsFor(table.cards[iid], e.seat)) out.push({ type: 'choose', seat: e.seat, iid, key: 'exerted', value: null }, ...(table.cards[iid].chosen?.exertedBy !== undefined ? [{ type: 'choose' as const, seat: e.seat, iid, key: 'exertedBy', value: null }] : []));
        break;
      }
      case 'tap': {
        if (e.tapped || !e.iids.some((iid) => (table.cards[iid]?.counters.stun ?? 0) > 0)) { out.push(e); break; }
        out.push(...untapOrUnstun(e.seat, e.iids));
        break;
      }
      case 'token_create': {
        if (e.emblem) { out.push(e); break; } // 114.1: an emblem is not a token
        if (e.notCreated) { out.push(e); break; } // 111.13: a spell copy becoming a token isn't "created": no doublers, no "instead"
        // "Instead" (Divine Visitation, Academy Manufactor), "those tokens plus an additional [token]" (614.1a) and
        // doublers: worked out together, each looked at again after every other (616.1f), in the order the player picks.
        const changers = multiplies(reps, 'tokens').filter((r) => whoCovers(r.effect.who, e.seat, r.controller));
        const insteads = insteadSteps(reps, e.seat);
        if (changers.some((r) => r.effect.also) || insteads.some((s) => !s.byHand)) {
          const made = plusTokens(e, changers, ctx, insteads);
          // 614.5: once for each creation. Two kinds made together by one effect reach the engine as two creations in a row.
          const last = out[out.length - 1];
          if (changers.some((r) => r.effect.also) && made.length > 1 && plusJust && last === plusJust && last.seat === e.seat) ctx.notes.push(`${changers.filter((r) => r.effect.also).map((r) => nameOf(table, r.sourceIid)).join(', ')}: a token was added for each kind of token created; if one effect created those kinds at the same time, only one is added (614.5): remove the other by hand`);
          out.push(...made);
          plusJust = made.length > 1 && changers.some((r) => r.effect.also) ? out[out.length - 1] : null;
          break;
        }
        for (const s of insteads) if (s.byHand && (!s.what || fitsObject({ ...s.what, quantifier: 'a', noun: undefined }, tokenInfo(e.def, e.seat), { controller: s.r.controller, sourceIid: s.r.sourceIid }))) ctx.notes.push(`${nameOf(table, s.r.sourceIid)}: replace the tokens by hand`);
        const rs = changers.filter((r) => !r.effect.filter || typeof r.effect.filter === 'string' || fitsObject({ ...r.effect.filter, quantifier: 'a', noun: undefined }, tokenInfo(e.def, e.seat), { controller: r.controller, sourceIid: r.sourceIid }) === true);
        out.push({ ...e, count: ordered(e.count, rs.map((r) => stepOf(r, now.table)), e.seat, `${e.count} ${e.def.name} token(s)`, 'max', ctx) });
        break;
      }
      case 'copy': {
        // A token copy made as the table's own copy (707.8, a transformed permanent) is a token being created too (614.1a, "plus an additional token").
        // Populate (701.36a) makes one this way too. So doublers, "plus an additional token" and "instead" effects
        // apply as to any created token: worked out as that creation, each copy of the original then being the table's copy.
        const from = table.cards[e.iid];
        const fromDef = from ? (from.faceDown ? FACE_DOWN_COPY_DEF : table.defs[defIdOf(from)]) : undefined;
        if (!fromDef) { out.push(e); break; }
        for (const m of replaceEvents([{ type: 'token_create', seat: e.seat, def: fromDef, count: 1 }], { ...ctx, view: now })) {
          if (m.type === 'token_create' && m.def.id === fromDef.id && m.seat === e.seat) { for (let k = 0; k < m.count; k++) out.push(e); }
          else out.push(m);
        }
        break;
      }
      case 'counter': {
        if (e.delta <= 0) { out.push(e); break; }
        // "Can't have -1/-1 counters put on it", "counters can't be put on creatures": they aren't put (614.17), whatever
        // would put them: an effect, proliferate, damage from infect or wither, entering with them.
        if (barCounters(e)) break;
        // 122.1j: a counter with a rule of its own that the engine doesn't run: said, never silent.
        if (e.kind === 'hone') ctx.notes.push(`${nameOf(table, e.iid)} got a hone counter: the creature it is attached to gets +1/+0 for each one — the engine doesn't count it, keep it in mind (122.1j)`);
        // 122.6a, 614.12: counters it enters with, in the same event that puts it there: judged as it will be on the battlefield, those counters on it.
        const entering = !chars(e.iid) && out.some((x) => x.type === 'token_create' || x.type === 'copy' || cardsIn(x).includes(e.iid));
        const target = entering ? charsFor({ ...ctx.view, table: tableIf(tableSoFar(ctx.view.overlay), [e], ctx.view.overlay, ctx.view.overlay.memory, ctx.behaviourOf) }, ctx.behaviourOf)(e.iid) : chars(e.iid);
        const steps = multiplies(reps, 'counters')
          .filter((r) => !r.effect.counter || r.effect.counter === e.kind)
          // "If an effect would put counters": not the ones put as a cost (a loyalty ability's +N, 606.4) or by a turn-based action (a Saga's, 715.3c, 703.4f).
          .filter((r) => !((e.cost || e.turnBased) && r.effect.effectOnly))
          .filter((r) => {
            if (!target) return false;
            // "… on you" (counters a player gets: poison, energy) is not about permanents.
            if ((r.effect as { to?: unknown }).to !== undefined && !r.effect.filter) return false;
            const f = r.effect.filter;
            if (f && typeof f !== 'string') return covers(f, target, r) === true;
            // "If you / an opponent would put counters on a permanent or player": who puts them, whoever controls the permanent.
            return whoCovers(r.effect.who ?? 'you', e.seat, r.controller);
          })
          .map((r) => stepOf(r, now.table));
        const owner = target?.controller ?? e.seat;
        // (Counters nobody wants more of: fewer is the plain choice.)
        out.push({ ...e, delta: ordered(e.delta, steps, owner, `${e.delta} ${e.kind} counter(s) on ${nameOf(table, e.iid)}`, e.kind === '-1/-1' || e.kind === 'stun' ? 'min' : 'max', ctx, `counters:${e.kind}`) });
        break;
      }
      case 'poison': case 'player_counter': {
        // Counters on a player (122.1): "if you would put counters on a permanent or player" (by who gives them, when the
        // engine knows), "if you would get counters" (`to`: who gets them).
        if (e.delta <= 0) { out.push(e); break; }
        const kind = e.type === 'poison' ? 'poison' : e.kind;
        // "Players can't get counters" (614.17): nothing is given, so nothing can replace it (614.17c).
        const none = playerCountersBarred(now, ctx.behaviourOf, e.seat, kind);
        if (none) { ctx.notes.push(`${table.players[e.seat]?.name ?? 'the goldfish'} can't get ${kind} counters (${ruleSource(now, none)})`); break; }
        // 122.1i, 729.1: rad counters have a trigger of their own that the engine doesn't run: said, never silent.
        if (kind === 'rad') ctx.notes.push(`${table.players[e.seat]?.name ?? 'That player'} got rad counters: at the beginning of their precombat main phase they mill that many cards, and for each nonland card milled lose 1 life and remove one rad counter — the engine doesn't do it, do it by hand (729.1)`);
        const steps = multiplies(reps, 'counters')
          .filter((r) => (!r.effect.counter || r.effect.counter === kind) && !r.effect.filter)
          .filter((r) => {
            const to = (r.effect as { to?: unknown }).to;
            if (to !== undefined) return typeof to === 'string' && whoCovers(to as 'you' | 'opponent' | 'any', e.seat, r.controller);
            return e.by !== undefined && whoCovers(r.effect.who ?? 'you', e.by, r.controller);
          })
          .map((r) => stepOf(r, now.table));
        out.push({ ...e, delta: ordered(e.delta, steps, e.seat, `${e.delta} ${kind} counter(s)`, e.type === 'poison' ? 'min' : 'max', ctx, `player counters:${kind}`) });
        break;
      }
      case 'life': {
        if (!e.delta) { out.push(e); break; }
        const got = replaceNumber(e.delta > 0 ? 'gains_life' : 'loses_life', e.seat, Math.abs(e.delta), reps, ctx, now);
        if (got) out.push({ ...e, delta: got.on === 'gains_life' ? got.n : -got.n });
        break;
      }
      case 'move': {
        // "Can't be sacrificed": whatever told its controller to, it stays (a last check: costs and effects ask first).
        if (e.sacrifice) {
          const stuck = e.iids.filter((iid) => permanentCant(now, ctx.behaviourOf, iid, ['be_sacrificed']));
          if (stuck.length) {
            ctx.notes.push(`${stuck.map((iid) => nameOf(table, iid)).join(', ')} can't be sacrificed (${ruleSource(now, permanentCant(now, ctx.behaviourOf, stuck[0], ['be_sacrificed'])!)})`);
            const rest = e.iids.filter((iid) => !stuck.includes(iid));
            if (rest.length) out.push(...replaceEvents([{ ...e, iids: rest, ...(e.positions ? { positions: rest.map((iid) => e.positions![e.iids.indexOf(iid)] ?? null) } : {}) }], ctx));
            break;
          }
        }
        const moved: TableEvent[] = [];
        const after: TableEvent[] = [];
        const first: TableEvent[] = [];
        for (const iid of e.iids) {
          // 701.9: a discard whose card ends up somewhere else is still a discard ("whenever you discard a card").
          const discarded = e.to === 'graveyard' && !e.resolved && !e.discarded && inHand(iid);
          // 702.35a: madness: discarded, it is exiled instead. When another effect would exile it too, the discarding player would choose (616.1). That choice
          // is skipped here, and may be skipped anywhere, only because one order gives the chooser everything the other does: with madness first
          // casting is still a "may", and a card not cast then meets the other effect on its way to the graveyard. A likely answer is not enough.
          const to = discarded && hasMadness(iid, ctx) ? 'exile' : destination(iid, e.to === 'battlefield' && !e.faceDown && !e.cast?.faceDown ? entersInstead(iid, ctx, first) : e.to, ctx, reps, after, e.asked, !!e.resolved);
          moved.push({ ...e, iids: [iid], to, ...(discarded && to !== 'graveyard' ? { discarded: true as const } : {}), ...(e.positions ? { positions: [e.positions[e.iids.indexOf(iid)]] } : {}), ...(to === 'library' ? {} : { where: undefined }), ...(to === 'library' && e.to !== 'library' ? { shuffled: true as const } : {}) });
        }
        // Keep one event when nothing changed, so the log reads the same.
        out.push(...first);
        if (moved.every((m) => m.type === 'move' && m.to === e.to)) out.push(e);
        // 401.4: the cards that do go to the library still go there together, in the order that was said (one by one they would lie the other
        // way round on top, and everybody could read how).
        else if (e.to === 'library' && e.iids.length > 1) {
          const goes = moved.flatMap((m) => (m.type === 'move' && m.to === 'library' ? m.iids : []));
          out.push(...moved.filter((m) => m.type === 'move' && m.to !== 'library'), ...(goes.length ? [{ ...e, iids: goes }] : []));
        } else out.push(...moved);
        out.push(...after);
        break;
      }
      case 'mill': {
        // "They mill that many plus four / twice that many instead" (614.1a): each once (614.5), in the order that player picks (616.1).
        const got = e.asked || e.count <= 0 ? { on: 'mills' as const, n: e.count } : replaceNumber('mills', e.seat, e.count, reps, ctx, now);
        if (!got) break;
        if (got.on !== 'mills') { out.push({ type: 'life', seat: e.seat, delta: got.on === 'gains_life' ? got.n : -got.n }); break; }
        const count = got.n;
        const lib = libraryOf(e.seat).slice(0, Math.max(0, count));
        const after: TableEvent[] = [];
        const dest = lib.map((iid) => destination(iid, 'graveyard', ctx, reps, after));
        if (dest.every((d) => d === 'graveyard')) { out.push(count === e.count ? e : { ...e, count }); break; }
        lib.forEach((iid, k) => out.push({ type: 'move', seat: e.seat, iids: [iid], to: dest[k] }));
        out.push(...after);
        break;
      }
      case 'draw': {
        const nameSeat = (seat: SeatId) => table.players[seat]?.name ?? 'A player';
        /** "Can't draw more than one card each turn" (101.2): how many more `seat` can draw. */
        const room = (seat: SeatId): number => {
          if (!drawCap(now, ctx.behaviourOf, seat)) return Infinity;
          const mem = ctx.view.overlay.memory?.turn === table.turn ? ctx.view.overlay.memory : undefined;
          return Math.max(0, 1 - (mem?.events ?? []).filter((m) => m.kind === 'draws' && m.seat === seat).length - (drawnHere.get(seat) ?? 0));
        };
        /** The rest of a draw a rule doesn't allow doesn't happen. */
        const capped = (seat: SeatId, n: number): number => {
          const allowed = Math.min(n, room(seat));
          if (allowed < n) ctx.notes.push(`${nameSeat(seat)} can't draw more than one card this turn (${ruleSource(now, drawCap(now, ctx.behaviourOf, seat)!)})`);
          return allowed;
        };
        // 903.9b: a draw puts the top card of the library into the hand (121.1), so a commander lying there may go to the
        // command zone instead; that draw is replaced (no other card is drawn for it). Only its owner is asked.
        const pushDraw = (d0: Extract<TableEvent, { type: 'draw' }>) => {
          const d = { ...d0, count: capped(d0.seat, d0.count) };
          if (d.count <= 0) return;
          drawnHere.set(d.seat, (drawnHere.get(d.seat) ?? 0) + d.count);
          const top = libraryOf(d.seat).slice(0, Math.max(0, d.count));
          if (ctx.commandersGo || !top.some((iid) => table.cards[iid]?.commander && table.cards[iid].owner === d.seat)) { out.push(d); return; }
          let run = 0;
          const parts: TableEvent[] = [];
          for (const iid of top) {
            if (table.cards[iid]?.commander && table.cards[iid].owner === d.seat && destination(iid, 'hand', ctx, reps) === 'command') { if (run) parts.push({ ...d, count: run }); run = 0; parts.push({ type: 'move', seat: d.seat, iids: [iid], to: 'command' }); }
            else run++;
          }
          run += d.count - top.length;
          if (run) parts.push({ ...d, count: run });
          out.push(...parts);
        };
        type DrawRep = ActiveReplacement & { effect: Extract<ReplacementEffect, { kind: 'instead' }> };
        const onDraws = (x: ActiveReplacement): x is DrawRep => x.effect.kind === 'instead' && 'on' in x.effect.event && x.effect.event.on === 'draws';
        const exceptFirst = (r: DrawRep) => !!(r.effect.event as { exceptFirstInDrawStep?: boolean }).exceptFirstInDrawStep;
        /** The effects that replace this seat's draws, without the ones already applied to them (614.5). */
        const replacing = (all: readonly ActiveReplacement[], seat: SeatId, done: DrawRep[]): DrawRep[] => all.filter((x): x is DrawRep => onDraws(x) && whoCovers((x.effect.event as { who?: string }).who, seat, x.controller) && !done.some((d) => d.sourceIid === x.sourceIid && d.effect === x.effect));
        const drewInDrawStep = (ctx.view.overlay.memory?.events ?? []).some((m) => m.kind === 'draws' && m.seat === e.seat && m.firstInDrawStep);
        const firstHere = table.step === 'draw' && e.seat === table.activeSeat && !drewInDrawStep;
        /** "Draw N instead": how many, and who draws them (the effect's "you" is its controller). */
        const plain = (r: DrawRep, seat: SeatId) => { const d = r.effect.effects.length === 1 ? r.effect.effects[0] : null; return d && d.kind === 'draw' && typeof d.amount === 'number' && (d.who === 'you' || d.who === 'that_player') && !r.effect.optional ? { n: d.amount, to: d.who === 'you' ? r.controller : seat } : null; };
        const looks = (r: DrawRep) => drawInsteadOf(nameOf(table, r.sourceIid), r.effect.effects, !!r.effect.optional);
        const boardNow = () => tableIf(table, out, ctx.view.overlay, ctx.view.overlay.memory, ctx.behaviourOf);
        /** One draw replaced by "reveal until you reveal a [kind] …": the card it found, if any. */
        const reveal = (src: string, seat: SeatId, { until, rest: under }: DrawInstead['ways'][number]): string | undefined => {
          const got = revealTo(table, seat, boardNow().players[seat]?.zones.library ?? [], until);
          if (got.unsure) { ctx.notes.push(`${src}: a revealed card can't be judged; that draw was replaced — reveal and put the cards by hand`); return undefined; }
          const away = got.revealed.filter((x) => x !== got.hit);
          const o = under === 'bottom_any_order' && away.length > 1 ? ctx.choose?.({ kind: 'dig', seat, cards: away, fit: [], min: 0, max: 0, to: 'none', rest: 'bottom_any_order', reveal: true, text: `${nameSeat(seat)}: order the rest for the bottom`, ask: askKey('orderBottom') }) : null;
          const said = o && typeof o === 'object' && 'away' in o ? o.away.filter((x) => away.includes(x)) : [];
          const order = under === 'bottom_random' ? shuffled(away, ctx.rng ?? defaultRng) : [...said, ...away.filter((x) => !said.includes(x))];
          out.push(...insteadEvents(seat, got.revealed, got.hit, order, under === 'bottom_random' && away.length > 1, got.hit && destination(got.hit, 'hand', ctx, reps) === 'command' ? 'command' : 'hand'));
          if (!got.hit) ctx.notes.push(`${src}: ${nameSeat(seat)} revealed the whole library and found ${specWords(until).replace(/^an? /, 'no ')}`);
          return got.hit;
        };
        /**
         * 121.2: one draw by itself, with everything that may replace it as the draws before it left the table (614.11a):
         * an effect with a condition ("while your library has no cards in it"), dredge (702.52a), "draw two instead" (each
         * of the two is then a draw of its own, 616.1g), and what does something else.
         */
        const one = (seat: SeatId, done: DrawRep[], first: boolean, left: number): void => {
          tick('replacement effects');
          const board = boardNow(), here = { ...ctx.view, overlay: now.overlay, table: board };
          if (room(seat) <= 0) { capped(seat, 1); return; }
          const rs = replacing(liveReplacements(here, ctx.behaviourOf), seat, done).filter((r) => !(first && exceptFirst(r)));
          const yard = e.asked ? [] : dredgers(board, ctx.behaviourOf, seat);
          const ways: { label: string; must: boolean; go: () => void }[] = [
            ...rs.map((r, k) => ({ label: sourceLabels(table, rs)[k], must: !r.effect.optional, go: () => {
              const p = plain(r, seat), l = looks(r);
              if (p) { for (let k = 0; k < p.n; k++) one(p.to, [...done, r], false, p.n - k); return; }
              if (l) {
                const { q, means } = drawQuestion({ ...l, optional: false }, seat, nameSeat(seat), 1), a = l.ways.length > 1 ? ctx.choose?.(q) : 0;
                reveal(l.source, seat, l.ways[(typeof a === 'number' ? means[a] : 0) as number] ?? l.ways[0]);
                return;
              }
              afterwards(ctx, r, r.effect.effects, { amount: 1, seat });
            } })),
            ...yard.map((d) => ({ label: `${nameOf(table, d.iid)} (dredge ${d.n})`, must: false, go: () => {
              out.push(...replaceEvents([{ type: 'mill', seat, count: d.n }], { ...ctx, view: here }), { type: 'move', seat, iids: [d.iid], to: destination(d.iid, 'hand', ctx, reps) });
              ctx.notes.push(`${nameSeat(seat)} dredged ${nameOf(table, d.iid)}: ${d.n} cards milled instead of a draw (702.52a)`);
            } })),
          ];
          const draw = () => pushDraw({ ...e, seat, count: 1 });
          if (!ways.length) return draw();
          const must = ways.some((w) => w.must);
          if (ways.length === 1 && must) return ways[0].go();
          const more = left > 1 ? ` (${left} still to draw)` : '';
          if (ways.length === 1) {
            const a = ctx.choose?.({ kind: 'may', seat, text: `${nameSeat(seat)}: you would draw a card${more} — ${ways[0].label} instead?`, ask: askKey(left > 1 ? 'drawOrThisOf' : 'drawOrThis', { what: ways[0].label, n: left }) });
            if (a === undefined) ctx.notes.push(`${ways[0].label}: ${nameSeat(seat)} could have used it instead of drawing — do that by hand`);
            return a === true ? ways[0].go() : draw();
          }
          // 616.1: the player who would draw chooses; with nothing that must apply, "draw it" is one of the choices.
          const options = [...(must ? [] : ['Draw a card']), ...ways.map((w) => w.label)];
          const a = ctx.choose?.({ kind: 'choose_option', seat, options, ...(must ? {} : { optionAsks: [askKey('opt.drawCard'), ...ways.map(() => null)] }), text: `${nameSeat(seat)}: you would draw a card${more} — several effects replace that; which applies first? (616.1)`, ask: askKey('drawOrder', { n: 1 }) });
          const k = (typeof a === 'number' && options[a] !== undefined ? a : 0) - (must ? 0 : 1);
          if (a === undefined) ctx.notes.push(`${ways.map((w) => w.label).join(', ')}: each may replace ${nameSeat(seat)}'s draw; ${k < 0 ? 'the card was drawn' : `${ways[k].label} was applied first`} — ${nameSeat(seat)} chooses (616.1)`);
          return k < 0 ? draw() : ways[k].go();
        };
        /** `count` draws of `seat`; `applied`: the effects these draws already come from. */
        const draws = (seat: SeatId, count: number, applied: DrawRep[]): void => {
          count = capped(seat, count);
          if (count <= 0) return;
          let rest = replacing(reps, seat, applied);
          const first = firstHere && seat === e.seat && !applied.length;
          // Draw by draw, when what may replace one depends on the ones before it, or does something else than draw.
          if ((ctx.choose || !rest.length) && (rest.some((r) => !plain(r, seat) && !looks(r)) || dredgers(table, ctx.behaviourOf, seat).length || replacing(standingReplacements(now, ctx.behaviourOf).filter((r) => r.holds !== undefined), seat, applied).length)) {
            for (let k = 0; k < count; k++) one(seat, applied, first && k === 0, count - k);
            return;
          }
          if (!rest.length) { pushDraw({ ...e, seat, count }); return; }
          const done = [...applied];
          // "If you would draw a card (except the first one in your draw step), draw two instead."; "if an opponent
          // would draw a card, instead you draw a card". Each applies once (614.5).
          while (rest.length && count > 0) {
            tick('replacement effects');
            let pick = rest[0];
            // 616.1: when the order matters (not only "draw N instead" for the same player), the player drawing chooses.
            if (rest.length > 1 && rest.some((r) => plain(r, seat)?.to !== seat)) {
              const options = sourceLabels(table, rest);
              const a = ctx.choose?.({ kind: 'choose_option', seat, options, text: `${nameSeat(seat)}: you would draw ${count} card${count === 1 ? '' : 's'} — several effects replace that; which applies first? (616.1)`, ask: askKey('drawOrder', { n: count }) });
              if (typeof a === 'number' && rest[a]) pick = rest[a];
              else ctx.notes.push(`${options.join(', ')}: each replaces ${nameSeat(seat)}'s draw; ${options[0]} was applied first — ${nameSeat(seat)} chooses (616.1)`);
            }
            rest = rest.filter((r) => r !== pick);
            done.push(pick);
            const exempt = exceptFirst(pick) && first ? 1 : 0;
            const p = plain(pick, seat), d = looks(pick), src = nameOf(table, pick.sourceIid);
            if (p && p.to === seat) count = exempt + (count - exempt) * p.n;
            else if (p) {
              // Another player draws instead (614.6): the one who would have drawn doesn't, even from an empty library (614.11).
              // What replaces that player's draws, and hasn't applied yet, still may (616.1f).
              if ((count - exempt) * p.n > 0) draws(p.to, (count - exempt) * p.n, done);
              count = exempt;
            } else if (count > exempt && d && ctx.choose) {
              // 121.2, 614.11a: one draw at a time, each replaced (or not) before the next.
              if (e.asked) continue;
              const others = rest.length > 0;
              let kept = 0;
              /** What was drawn or found so far, by name: said with each question (the hand on the table doesn't show it yet). */
              const so: string[] = [];
              const next = () => { const x = (boardNow().players[seat]?.zones.library ?? [])[kept]; if (x) so.push(nameOf(table, x)); };
              if (exempt) { next(); if (others) kept = exempt; else pushDraw({ ...e, seat, count: exempt }); }
              for (let left = count - exempt; left > 0; left--) {
                tick('replacement effects');
                const { q, means } = drawQuestion(d, seat, nameSeat(seat), left);
                const a = ctx.choose(so.length ? { ...q, drawn: [...so] } : q), way = typeof a === 'number' ? means[a] : undefined;
                const plainly = way === undefined || way === 'draw' ? 1 : way === 'all' ? left : 0;
                // (With another replacement effect still to apply, the draws kept go on to it together.)
                if (plainly === 1) next();
                if (plainly) { if (others) kept += plainly; else pushDraw({ ...e, seat, count: plainly }); if (way === 'all') break; continue; }
                const hit = reveal(src, seat, d.ways[way as number]);
                if (hit) so.push(nameOf(table, hit));
              }
              count = kept;
            } else if (count > exempt) ctx.notes.push(`${src}: replace the draw by hand`);
          }
          if (count > 0) pushDraw({ ...e, seat, count });
        };
        draws(e.seat, e.count, []);
        break;
      }
      default:
        out.push(e);
    }
    if (origins) while (origins.length < out.length) origins.push(at);
  }
  for (const { names, kinds, by } of notPut.values()) ctx.notes.push(`${[...names].join(', ')} can't have ${[...kinds].join(', ')} counters put on ${names.size > 1 ? 'them' : 'it'} (${by})`);
  return out;
}

/**
 * 614.1a, 614.12: a card's own "if this would enter the battlefield, you may discard a land card instead; if you do,
 * put it onto the battlefield; if you don't, put it into its owner's graveyard" (Mox Diamond's shape). Its controller is
 * asked as it would enter; the discard goes in `first`. Where it goes: 'battlefield' or 'graveyard'.
 */
function entersInstead(iid: string, ctx: ReplaceCtx, first: TableEvent[]): 'battlefield' | 'graveyard' {
  const { table } = ctx.view;
  const card = table.cards[iid];
  if (!card || table.players.some((p) => p.zones.battlefield.includes(iid))) return 'battlefield';
  const abilities = ctx.behaviourOf(defIdOf(card))?.faces[card.faceIndex]?.abilities ?? [];
  for (const a of abilities) {
    if (a.kind !== 'replacement' || a.condition !== undefined || a.effect.kind !== 'instead' || !('on' in a.effect.event) || a.effect.event.on !== 'enters' || a.effect.event.what?.quantifier !== 'this') continue;
    const name = nameOf(table, iid);
    const seat = card.chosen?.castBy !== undefined ? Number(card.chosen.castBy) : card.controller;
    const who = table.players[seat]?.name;
    const pay = discardToEnter(a.effect);
    if (!pay) {
      ctx.notes.push(`${name}: what it says happens instead of entering the battlefield is not done by the engine — do it by hand (614.1a)`);
      return 'battlefield';
    }
    const spec = (pay.what ?? { quantifier: 'a', noun: 'card' }) as ObjectSpec;
    const among = (table.players[seat]?.zones.hand ?? []).filter((x) => {
      const o = x !== iid ? objInfo(table, x) : null;
      return !!o && fitsObject({ ...spec, quantifier: 'a', noun: undefined, zone: undefined, controller: undefined }, o, { controller: seat, sourceIid: iid }) === true;
    });
    const a2 = among.length ? ctx.choose?.({ kind: 'choose_objects', seat, among, min: 0, max: 1, gives: 'discard', none: `Don't discard (${name} goes to the graveyard)`, text: `${who}: ${name} would enter the battlefield — discard ${revealWords(spec, true)} so it does? If you don't, it goes to the graveyard instead (614.1a)`, ask: askKey('discardToEnter', { card: name, what: { en: revealWords(spec, true), spec: { ...spec, quantifier: 'a', zone: undefined, controller: undefined } } }) }) : [];
    if (a2 === undefined) { ctx.notes.push(`${name}: it entered; ${who} must discard ${revealWords(spec, true)} for it, or put it into the graveyard instead — do that by hand (614.1a)`); return 'battlefield'; }
    const pick = (a2 as string[]).find((x) => among.includes(x));
    if (pick) { first.push({ type: 'move', seat, iids: [pick], to: 'graveyard' }); return 'battlefield'; }
    ctx.notes.push(`${name}: no ${revealWords(spec)} was discarded, so it is put into the graveyard instead of entering (614.1a)`);
    return 'graveyard';
  }
  return 'battlefield';
}

/** Where a card that would move to `to` actually goes (graveyard "exile instead", the commander's choice). */
const hasMadness = (iid: string, ctx: ReplaceCtx) => {
  const c = ctx.view.table.cards[iid];
  return !c.isToken && !!ctx.behaviourOf(defIdOf(c))?.faces[c.faceIndex]?.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'madness');
};

function destination(iid: string, to: Extract<TableEvent, { type: 'move' }>['to'], ctx: ReplaceCtx, reps: ActiveReplacement[], after?: TableEvent[], asked = false, /** A spell leaving the stack (the table kept its card where it was cast from). */ offStack = false, /** "You may exile it instead": the ones that player said no to. */ declined: ActiveReplacement[] = []): typeof to {
  const { table } = ctx.view;
  const card = table.cards[iid];
  if (!card) return to;
  // 903.9b: a commander that would go to a hand or library may go to the command zone instead.
  // (Leaving the command zone for the hand — Command Beacon — the choice would change nothing: not asked. A spell cast
  // from there is on the stack, not in it: asked.)
  if (!asked && !ctx.commandersGo && card.commander && (to === 'hand' || to === 'library') && (offStack || !table.players[card.owner]?.zones.command.includes(iid))) {
    const a = ctx.choose?.({ kind: 'may', seat: card.owner, text: `${table.players[card.owner]?.name}: put ${nameOf(table, iid)} in the command zone instead? (903.9b)`, ask: askKey('commandInstead', { card: nameOf(table, iid) }) });
    if (a === undefined) ctx.notes.push(`${nameOf(table, iid)}: its owner may put it in the command zone instead (903.9b); assumed yes`);
    if (a !== false) return 'command';
  }
  const fromBattlefield = table.players.some((p) => p.zones.battlefield.includes(iid));
  const effects = fromBattlefield ? (ctx.view.overlay.effects ?? []).filter((x) => 'iid' in x && x.iid === iid) : [];
  // "If it would leave the battlefield, exile it instead of putting it anywhere else" (unearth, 702.84a; 614.1a).
  const leaves = to !== 'exile' && to !== 'battlefield' ? effects.find((x) => x.kind === 'exile_if_leaves') : undefined;
  if (leaves && to !== 'graveyard') {
    ctx.notes.push(`${nameOf(table, iid)} would leave the battlefield: it's exiled instead`);
    return 'exile';
  }
  if (to !== 'graveyard') return to;
  const chars = fromBattlefield ? charsFor(ctx.view, ctx.behaviourOf)(iid) : null;
  const d = table.defs[defIdOf(card)];
  // (A spell cast by a player who doesn't own the card is controlled by its caster until it leaves the stack.)
  const obj: ObjInfo = chars ?? { iid, name: cardFront(d).name, controller: card.chosen?.castBy !== undefined ? Number(card.chosen.castBy) : card.owner, owner: card.owner, typeLine: cardFront(d).typeLine, isToken: card.isToken };
  /**
   * Everything that would replace this move (616.1): an effect a spell put on it, a finality counter, the "… instead" of a
   * permanent or of the card itself. One is applied, the others then have nothing to replace (616.1f). `rest`: what an
   * "exile it instead" does besides; none for one the engine leaves by hand. `library`: shuffled into its owner's library instead.
   */
  const exiles: { name: string; ask?: Ask; r?: ActiveReplacement; rest?: Effect[]; library?: true; note?: string }[] = [];
  const from = (x: { source?: string | null; sourceName?: string }) => x.sourceName ?? (x.source && table.cards[x.source] ? nameOf(table, x.source) : null);
  const put = (x: (typeof effects)[number] | undefined, note?: string) => {
    if (!x) return;
    const by = from(x as { source?: string | null; sourceName?: string });
    exiles.push({ name: by ?? 'Exile it instead', ...(by ? {} : { ask: askKey('opt.exileInstead') }), rest: [], ...(note ? { note } : {}) });
  };
  put(leaves, `${nameOf(table, iid)} would leave the battlefield: it's exiled instead`);
  // "If it would die this turn, exile it instead" (614.6): a one-shot replacement a resolved spell put on this object (700.4: dies).
  if (/\b(creature|planeswalker)\b/i.test(obj.typeLine)) put(effects.find((x) => x.kind === 'exile_if_dies'), `${nameOf(table, iid)} would die: it's exiled instead`);
  // The same (614.1a), put on a creature by an effect that says it of that creature alone.
  if (/\bcreature\b/i.test(obj.typeLine.split(' — ')[0])) put(effects.find((x) => x.kind === 'exile_instead'));
  // 122.1h: a finality counter: exiled instead of going to a graveyard from the battlefield.
  if (fromBattlefield && (card.counters.finality ?? 0) > 0) exiles.push({ name: 'Finality counter (exile it)', ask: askKey('opt.finality'), rest: [], note: `${nameOf(table, iid)} has a finality counter: it's exiled instead (122.1h)` });
  // "If this would be put into a graveyard from anywhere": from a hand, a library or the stack too, where only the card's own
  // text says so (113.6). On the battlefield it is among `reps`, unless it has lost its abilities or is face down.
  const holds = (when: Condition | undefined): boolean => {
    const ok = when === undefined || evalCondition(when, { table, overlay: ctx.view.overlay, controller: obj.controller, sourceIid: iid, memory: ctx.view.overlay.memory, infoOf: charsFor(ctx.view, ctx.behaviourOf) });
    if (ok === null) ctx.notes.push(`${nameOf(table, iid)}: it may go somewhere else instead; the engine can't tell whether its condition holds — do it by hand (614.1a)`);
    return ok === true;
  };
  const own: ActiveReplacement[] = fromBattlefield || card.isToken ? [] : (ctx.behaviourOf(defIdOf(card))?.faces[card.faceIndex]?.abilities ?? [])
    .flatMap((a) => (a.kind === 'replacement' && a.effect.kind === 'instead' && 'on' in a.effect.event && a.effect.event.on === 'put_into_graveyard' && (a.effect.event as { what: ObjectSpec }).what.quantifier === 'this' && holds(a.condition)
      ? [{ sourceIid: iid, controller: obj.controller, effect: a.effect, timestamp: 0 }] : []));
  for (const r of [...reps, ...own]) {
    const x = r.effect;
    if (x.kind !== 'instead' || !('on' in x.event) || declined.some((d) => d.sourceIid === r.sourceIid && d.effect === x)) continue;
    const ev = x.event;
    let applies = false;
    if (ev.on === 'put_into_graveyard') {
      const from = ev.from ?? 'anywhere';
      if (from === 'battlefield' && !fromBattlefield) continue;
      if (from === 'not_battlefield' && fromBattlefield) continue;
      // 108.2: "if a card would be put into …" (Dauthi Voidwalker) is about cards only, never a token.
      if ((ev.what as { noun?: string }).noun === 'card' && card.isToken) continue;
      applies = fitsObject({ ...ev.what, quantifier: ev.what.quantifier === 'this' ? 'this' : 'a', noun: undefined }, obj, { controller: r.controller, sourceIid: r.sourceIid }) === true;
    } else if (ev.on === 'dies') {
      applies = fromBattlefield && /\bcreature\b/i.test(obj.typeLine) && fitsObject({ ...ev.what, quantifier: ev.what.quantifier === 'this' ? 'this' : 'a' }, obj, { controller: r.controller, sourceIid: r.sourceIid }) === true;
    }
    if (!applies) continue;
    const first = x.effects[0];
    // ("If THIS would be put into a graveyard from anywhere, exile it instead": the card speaks of itself.)
    if (first?.kind === 'exile' && (first.what.quantifier === 'that' || (first.what.quantifier === 'this' && r.sourceIid === iid))) {
      exiles.push({ name: nameOf(table, r.sourceIid), r, rest: x.effects.slice(1) });
      continue;
    }
    // "… reveal it and shuffle it into its owner's library instead" (Darksteel Colossus): it never gets to the graveyard, so it never died (614.6, 700.4).
    const [main, ...others] = x.effects.filter((y) => y.kind !== 'reveal');
    if (main?.kind === 'shuffle' && !others.length && !main.zones && main.what && (main.what.quantifier === 'that' || (main.what.quantifier === 'this' && r.sourceIid === iid))) {
      exiles.push({ name: nameOf(table, r.sourceIid), r, rest: [], library: true });
      continue;
    }
    exiles.push({ name: nameOf(table, r.sourceIid), r });
  }
  if (!exiles.length) return to;
  // What each would do beyond the exile: with a counter, "exiled with" its source (who may play it later).
  const srcKeeps = (r: ActiveReplacement) => !!table.cards[r.sourceIid] && !card.isToken && JSON.stringify(ctx.behaviourOf(defIdOf(table.cards[r.sourceIid]))?.faces ?? '').includes('"exiledWith"');
  const outcome = (x: (typeof exiles)[number]) => (!x.r ? '' : x.library ? 'library' : !x.rest || x.rest.length || srcKeeps(x.r) ? x.r.sourceIid : '');
  // When they'd do different things, the card's controller (its owner when it has none) chooses which one applies
  // (616.1, 616.1e); the plain choice is the first the engine can do itself.
  let pick = exiles.find((x) => x.rest) ?? exiles[0];
  if (new Set(exiles.map(outcome)).size > 1) {
    // (Two of the same card: whose each one is tells them apart; two of one player's do the same.)
    const same = (x: (typeof exiles)[number], y: (typeof exiles)[number]) => x.name === y.name;
    const each = exiles.filter((x, i) => exiles.findIndex((y) => same(x, y) && x.r?.controller === y.r?.controller) === i);
    const options = each.map((x) => `${x.name}${x.r && each.some((y) => y !== x && same(x, y)) ? ` (${table.players[x.r.controller]?.name})` : ''}`);
    const a = options.length < 2 ? 0 : ctx.choose?.({ kind: 'choose_option', seat: obj.controller, options, ...(each.some((x) => x.ask) ? { optionAsks: each.map((x) => x.ask ?? null) } : {}), text: `${table.players[obj.controller]?.name}: ${nameOf(table, iid)} would go to the graveyard — several effects replace that; which one applies? (616.1)`, ask: askKey('graveyardOrder', { card: nameOf(table, iid) }) });
    if (typeof a === 'number' && each[a]) pick = each[a];
    else ctx.notes.push(`${options.join(', ')}: each would replace ${nameOf(table, iid)} going to the graveyard; ${pick.name} was applied — its ${chars ? 'controller' : 'owner'} chooses (616.1)`);
  }
  if (!pick.r) { if (pick.note) ctx.notes.push(pick.note); return 'exile'; }
  const { r: chosen } = pick;
  if (chosen.effect.kind === 'instead' && chosen.effect.optional && pick.rest) {
    const src = nameOf(table, chosen.sourceIid);
    const a = ctx.choose?.({ kind: 'may', seat: chosen.controller, text: `${table.players[chosen.controller]?.name}: ${nameOf(table, iid)} would go to the graveyard — ${src}: replace that? (614.1a)`, ask: askKey('graveyardMay', { card: nameOf(table, iid), source: src }) });
    if (a === undefined) ctx.notes.push(`${src}: ${table.players[chosen.controller]?.name} may replace ${nameOf(table, iid)} going to the graveyard; do it by hand`);
    if (a !== true) return destination(iid, to, ctx, reps, after, asked, offStack, [...declined, chosen]);
  }
  if (!pick.rest) {
    ctx.notes.push(`${nameOf(table, chosen.sourceIid)}: replaces ${nameOf(table, iid)} going to the graveyard; do it by hand`);
    return to;
  }
  if (pick.library) {
    ctx.notes.push(`${nameOf(table, iid)} is revealed and shuffled into its owner's library instead of going to the graveyard (614.6)`);
    // (Then what is still there to replace is looked at again, 616.1f: "if it would leave the battlefield, exile it instead".
    // The library is shuffled even when the owner puts a commander in the command zone.)
    const at = destination(iid, 'library', ctx, reps, after);
    if (at !== 'exile') ctx.shuffles?.push(card.owner);
    return at;
  }
  // "Exile it instead … with a void counter on it" (Dauthi Voidwalker, 614.1a): the counter comes with it.
  const later: Effect[] = [];
  for (const y of pick.rest) {
    if (y.kind === 'add_counters' && (y.what as { quantifier?: string }).quantifier === 'that' && typeof y.amount === 'number') after?.push({ type: 'counter', seat: card.owner, iid, kind: y.counter, delta: y.amount });
    // "… exile it instead and you gain 2 life" (614.1a, 614.6): the life is part of the replaced event, for the effect's controller.
    else if ((y.kind === 'gain_life' || y.kind === 'lose_life') && y.who === 'you' && typeof y.amount === 'number' && after) after.push(...replaceEvents([{ type: 'life', seat: chosen.controller, delta: y.kind === 'gain_life' ? y.amount : -y.amount }], ctx));
    // "… and create a 2/2 black Zombie creature token" (614.6): in the same event, for the effect's controller.
    else if (y.kind === 'create_token' && y.who === 'you' && typeof y.amount === 'number' && tokenDefOf(y.token) && after) after.push(...replaceEvents([{ type: 'token_create', seat: chosen.controller, def: tokenDefOf(y.token)!, count: y.amount, ...(y.token.tapped ? { tapped: true } : {}) }], ctx));
    else later.push(y);
  }
  // Every other instruction of it: done right after, by the effect's controller ("that card" is the exiled one).
  afterwards(ctx, chosen, later, { amount: 1, iid }, `${nameOf(table, iid)} was exiled instead`);
  // 607.2a: "cards exiled with this", when its text speaks of them: the card remembers what exiled it.
  if (srcKeeps(chosen)) after?.push({ type: 'choose', seat: card.owner, iid, key: 'exiledWith', value: chosen.sourceIid });
  return 'exile';
}

/**
 * How permanents that just entered do so: tapped ("enters tapped", "unless
 * you control …", "you may pay 2 life"), untapped (Spelunking), with counters.
 * Returned as events to apply before anything triggers.
 */
export function entryEvents(entered: string[], ctx: ReplaceCtx): TableEvent[] {
  const { table, overlay } = ctx.view;
  const reps = liveReplacements(ctx.view, ctx.behaviourOf);
  const chars = charsFor(ctx.view, ctx.behaviourOf);
  // The table as it was just before these permanents entered (worked out only when a rule needs it).
  let before: ReturnType<typeof charsFor> | null = null;
  const charsBefore = () => (before ??= charsFor({ ...ctx.view, table: { ...table, players: table.players.map((p) => ({ ...p, zones: { ...p.zones, battlefield: p.zones.battlefield.filter((x) => !entered.includes(x)) } })) } }, ctx.behaviourOf));
  const out: TableEvent[] = [];
  /** Life each seat already pays for permanents entering in this batch (614.12b: together it must be payable). */
  const lifePaid = new Map<SeatId, number>();
  for (const iid of entered) {
    const c = table.cards[iid];
    const printedMe = chars(iid);
    if (!c || !printedMe) continue;
    /** What is entering, as it will be on the battlefield (614.12): the copied object once it enters as a copy. */
    let me = printedMe;
    let tapped = false;
    /** The permanent whose "… enter untapped" covers this one (614.1d), when there is one. */
    let untappedBy: string | null = null;
    let copied: { defId: string; face: number } | null = null;
    // 306.5b / 122.6: a planeswalker enters with loyalty counters equal to its printed loyalty
    // (the starting loyalty of the face that's up; a copy's own, 707.2).
    if (/\bplaneswalker\b/i.test(me.typeLine) && (c.counters.loyalty === undefined || ctx.extraLoyalty?.includes(iid))) {
      const d = table.defs[defIdOf(c)];
      // The back face's loyalty isn't in the card data the app keeps: the card's record has it (712.12).
      const start = Number((d?.faces?.[c.faceIndex] as { loyalty?: string | null } | undefined)?.loyalty ?? ctx.behaviourOf(defIdOf(c))?.faces[c.faceIndex]?.loyalty ?? (c.faceIndex ? undefined : d?.loyalty));
      if (Number.isFinite(start) && start > 0) out.push({ type: 'counter', seat: c.controller, iid, kind: 'loyalty', delta: start });
      else ctx.notes.push(`${nameOf(table, iid)}: put its starting loyalty counters on it by hand (306.5b)`);
    }
    // 310.4b, 310.9a: a battle enters with its defense in counters, and its controller chooses who protects it.
    const battleEntry = (iid: string, typeLine: string, defId: string, face: number) => {
      const start = ctx.behaviourOf(defId)?.faces[face]?.defense;
      if (c.counters.defense === undefined) {
        if (start) out.push({ type: 'counter', seat: c.controller, iid, kind: 'defense', delta: start });
        else ctx.notes.push(`${nameOf(table, iid)}: put its defense counters on it by hand (310.4b)`);
      }
      const among = protectorsFor(table, c.controller, typeLine);
      const a = among.length > 1 ? ctx.choose?.({ kind: 'choose_objects', seat: c.controller, among: among.map((s) => `p${s}`), min: 1, max: 1, text: `${table.players[c.controller]?.name}: ${nameOf(table, iid)} enters — choose the opponent who protects it`, ask: askKey('entersProtector', { card: nameOf(table, iid) }) }) : [`p${among[0]}`];
      const pick = Array.isArray(a) && typeof a[0] === 'string' ? Number(a[0].slice(1)) : NaN;
      if (among.length) out.push({ type: 'choose', seat: c.controller, iid, key: 'protector', value: String(among.includes(pick) ? pick : among[0]) });
    };
    if (isBattle(me.typeLine) && !c.faceDown) battleEntry(iid, me.typeLine, defIdOf(c), c.faceIndex);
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
    const todo = [...own, ...others];
    /**
     * 616.1, 616.1e: it would enter tapped, and something says it enters untapped: whichever is applied last counts, and
     * its controller chooses. Asked once; the answer is remembered for the same permanent (as every order of replacements).
     */
    let settled: boolean | undefined;
    const staysUntapped = (): boolean => {
      if (settled !== undefined) return settled;
      const by = others.find((r) => r.effect.kind === 'enters_untapped' && !entered.includes(r.sourceIid) && covers(r.effect.what, me, r) === true);
      if (!by) return (settled = false);
      const key = `enters untapped|${c.controller}`;
      const known = ctx.remembered?.[key] ?? overlay.orderChoice?.[key];
      if (known?.set === by.sourceIid) settled = known.order[0] !== 'tapped';
      else {
        const a = table.players[c.controller] && !table.players[c.controller].lost ? ctx.choose?.({
          kind: 'choose_option', seat: c.controller, options: ['It enters untapped', 'It enters tapped'], optionAsks: [askKey('opt.entersUntapped'), askKey('opt.entersTapped')],
          text: `${table.players[c.controller]?.name}: ${nameOf(table, iid)} would enter tapped, and ${nameOf(table, by.sourceIid)} has it enter untapped — which do you apply last? (616.1)`, ask: askKey('tappedOrUntapped', { card: nameOf(table, iid), by: nameOf(table, by.sourceIid) }),
        }) : undefined;
        settled = a !== 1;
        if (a !== undefined) {
          const entry = { set: by.sourceIid, order: [settled ? 'untapped' : 'tapped'] };
          (ctx.remembered ??= {})[key] = entry;
          ctx.overlayOut?.push({ type: 'order_choice', key, ...entry });
        }
      }
      if (settled) untappedBy = by.sourceIid;
      return settled;
    };
    for (const r of todo) {
      const e = r.effect;
      // 614.12: a general effect ("permanents enter tapped") doesn't apply to its own source, nor to what enters at the same time as it.
      if ((e.kind === 'enters_tapped' || e.kind === 'enters_untapped' || e.kind === 'enters_with_counters') && e.what && e.what.quantifier !== 'this' && entered.includes(r.sourceIid)) continue;
      if (e.kind === 'enters_tapped') {
        if (e.what ? covers(e.what, me, r) !== true : r.sourceIid !== iid) continue;
        // (Already made to enter untapped by another permanent: nothing to pay or reveal for.)
        if (untappedBy) continue;
        if (e.unless !== undefined) {
          const ok = evalCondition(e.unless, { table, overlay, controller: c.controller, sourceIid: iid, memory: overlay.memory, infoOf: chars });
          if (ok === true) continue;
          if (ok === null) { ctx.notes.push(`${nameOf(table, iid)}: enters tapped unless ${typeof e.unless === 'string' ? e.unless : 'a condition'} — check it`); }
        }
        if (staysUntapped()) continue;
        if (e.unlessPays?.length) {
          // "As this enters, you may reveal a Forest or Swamp card from your hand" (614.12, 701.20):
          // decided as it enters, not on the stack. Only fitting cards can be picked; none is fine.
          const shown = e.unlessPays.find((x) => x.kind === 'reveal');
          if (shown && shown.kind === 'reveal') {
            const r = revealFromHand(table, c.controller, iid, shown.what, c.tapped ? `as ${nameOf(table, iid)} enters (it enters tapped either way)` : `so ${nameOf(table, iid)} enters untapped`, "Don't reveal (it enters tapped)", { key: c.tapped ? 'revealTappedAnyway' : 'revealToEnter', card: nameOf(table, iid) }, ctx);
            // Said the same way whether or not the hand had one: the hand stays hidden.
            if (r === 'none') ctx.notes.push(`${nameOf(table, iid)}: nothing revealed, so it entered tapped`);
            else if (r === 'unasked') ctx.notes.push(`${nameOf(table, iid)}: entered tapped; its controller could have revealed ${revealWords(shown.what, true)}`);
            else if (r.length) { out.push({ type: 'reveal', seat: c.controller, iids: r }); continue; }
          }
          const life = e.unlessPays.find((x) => x.kind === 'pay_life');
          if (!life && shown) { tapped = true; continue; }
          const cost = life && life.kind === 'pay_life' ? `${life.amount} life` : 'the cost';
          // 119.4, 119.8, 614.17b: a payment of life that can't be made isn't offered.
          const no = life && life.kind === 'pay_life' && typeof life.amount === 'number' ? cantPayLife(ctx.view, ctx.behaviourOf, c.controller, life.amount + (lifePaid.get(c.controller) ?? 0)) : null;
          if (no) { ctx.notes.push(`${nameOf(table, iid)}: entered tapped — ${table.players[c.controller]?.name} can't pay ${cost}: ${no}`); tapped = true; continue; }
          const a = ctx.choose?.({ kind: 'pay', seat: c.controller, costs: cost, text: c.tapped ? `${table.players[c.controller]?.name}: pay ${cost} as ${nameOf(table, iid)} enters? It enters tapped either way` : `${table.players[c.controller]?.name}: pay ${cost} to have ${nameOf(table, iid)} enter untapped?`, ask: askKey(c.tapped ? 'enterTappedAnyway' : 'enterUntapped', { cost: { cost }, card: nameOf(table, iid) }) });
          if (a === true && life && life.kind === 'pay_life' && typeof life.amount === 'number') { lifePaid.set(c.controller, (lifePaid.get(c.controller) ?? 0) + life.amount); out.push({ type: 'life', seat: c.controller, delta: -life.amount }); continue; }
          if (a === undefined) ctx.notes.push(`${nameOf(table, iid)}: entered tapped; its controller could have paid instead`);
        }
        tapped = true;
      }
      // 723.3a: "enters prepared": the designation (its controller may cast a copy of its prepare spell, 723.3c).
      if (e.kind === 'enters_prepared' && r.sourceIid === iid) out.push({ type: 'choose', seat: c.controller, iid, key: 'prepared', value: '1' });
      // 616.1f: the other entry effects that still apply are applied too ("enters with counters" from another permanent).
      if (e.kind === 'enters_untapped' && settled !== false && covers(e.what, me, r) === true) { tapped = false; untappedBy ??= r.sourceIid; continue; }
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
        // 614.12: the number is fixed before the permanent is on the battlefield, so what the entering permanents'
        // own static abilities do to others (a lord raising that toughness) isn't counted yet.
        const n = typeof e.amount === 'number' ? e.amount : evalAmount(e.amount, e.what && r.sourceIid !== iid
          ? { table, overlay, controller: r.controller, sourceIid: r.sourceIid, context: { iid, player: c.controller }, memory: overlay.memory, infoOf: charsBefore(), enteringCast: me.isToken ? null : ctx.castOf?.[iid] ?? null }
          : { table, overlay, controller: c.controller, sourceIid: iid, memory: overlay.memory, infoOf: chars, ...(ctx.castOf?.[iid] ? { cast: copied && ctx.castOf[iid].x === undefined ? { ...ctx.castOf[iid], x: 0 } : ctx.castOf[iid] } : ctx.notCast?.includes(iid) ? { cast: { x: 0 } } : {}) });
        if (n === null) ctx.notes.push(`${nameOf(table, iid)}: enters with ${typeof e.amount === 'object' && 'manaSpentFrom' in e.amount ? `extra ${e.counter} counters, one for each mana ${groupWords({ ...e.amount.manaSpentFrom, quantifier: 'a' })} made that was spent to cast it (${nameOf(table, r.sourceIid)}): the engine can't tell how many` : `${JSON.stringify(e.amount)} ${e.counter} counters`} — add them by hand`);
        else if (n > 0) out.push({ type: 'counter', seat: c.controller, iid, kind: e.counter, delta: n });
      }
      if (e.kind === 'as_enters_emblem' && r.sourceIid === iid) {
        // 614.1c, 114.1: the emblem is there as the permanent is: nothing goes on the stack.
        const def = { ...customTokenDef({ name: `${nameOf(table, iid)} emblem`, typeLine: 'Emblem', abilities: e.abilities }), power: null, toughness: null };
        out.push({ type: 'token_create', seat: c.controller, def, count: 1, emblem: true });
      }
      if (e.kind === 'as_enters_choose' && r.sourceIid === iid) {
        // 614.12: chosen as it enters; the permanent remembers it ("the chosen type").
        const who = table.players[c.controller]?.name;
        const what = e.choice.replace(/_/g, ' ');
        // (… and what it is for: the abilities of this permanent that look at it.)
        const mine = ctx.behaviourOf(defIdOf(c))?.faces[c.faceIndex]?.abilities;
        const choose = ctx.choose && ((q: Question) => ctx.choose!(mattersFor(q, mine, e.choice === 'number' ? 'number' : e.choice === 'player' || e.choice === 'opponent' ? 'player' : 'value')));
        if (e.choice === 'number') {
          const a = choose?.({ kind: 'number', seat: c.controller, text: `${who}: ${nameOf(table, iid)} enters — choose a number${e.max !== undefined ? ` (0 to ${e.max})` : ''}`, ...(e.max !== undefined ? { max: e.max } : {}), ask: askKey('entersNumber', { card: nameOf(table, iid) }) });
          if (typeof a !== 'number') ctx.notes.push(`${nameOf(table, iid)}: as it enters, choose a number`);
          else out.push({ type: 'choose', seat: c.controller, iid, key: 'number', value: String(a) });
        } else if (e.choice === 'player' || e.choice === 'opponent') {
          const among = table.players.filter((p) => !p.lost && (e.choice === 'player' || p.seat !== c.controller)).map((p) => p.seat);
          // "Choose two players": that many (all of them when there are no more than that), remembered together.
          if ((e.count ?? 1) > 1) {
            const n = Math.min(e.count!, among.length);
            const a = among.length > n ? choose?.({ kind: 'choose_objects', seat: c.controller, among: among.map((s) => `p${s}`), min: n, max: n, text: `${who}: ${nameOf(table, iid)} enters — choose ${n} players`, ask: askKey('entersPlayers', { card: nameOf(table, iid), x: n }) }) : among.map((s) => `p${s}`);
            const picks = Array.isArray(a) ? [...new Set((a as unknown[]).flatMap((x) => (typeof x === 'string' && /^p\d+$/.test(x) && among.includes(Number(x.slice(1))) ? [Number(x.slice(1))] : [])))] : [];
            if (picks.length !== n) ctx.notes.push(`${nameOf(table, iid)}: as it enters, choose ${n} players`);
            else out.push({ type: 'choose', seat: c.controller, iid, key: 'players', value: picks.join(',') });
            continue;
          }
          const a = among.length > 1 ? choose?.({ kind: 'choose_objects', seat: c.controller, among: among.map((s) => `p${s}`), min: 1, max: 1, text: `${who}: ${nameOf(table, iid)} enters — choose ${e.choice === 'opponent' ? 'an opponent' : 'a player'}`, ask: askKey(e.choice === 'opponent' ? 'entersOpponent' : 'entersPlayer', { card: nameOf(table, iid) }) }) : among.map((s) => `p${s}`);
          const pick = Array.isArray(a) && typeof a[0] === 'string' ? Number(a[0].slice(1)) : undefined;
          if (pick === undefined || !among.includes(pick)) { if (among.length) ctx.notes.push(`${nameOf(table, iid)}: as it enters, choose ${e.choice === 'opponent' ? 'an opponent' : 'a player'}`); }
          else out.push({ type: 'choose', seat: c.controller, iid, key: 'player', value: String(pick) });
        } else {
          // "Choose Mardu or Jeskai", "your choice of a 3/3 with flying, …": the card's own options.
          const options = (e.choice === 'option' ? e.options ?? [] : choiceOptions(table, e.choice, c.controller)).filter((o) => !(e.exclude ?? []).some((x) => x.toLowerCase() === o.toLowerCase()));
          const a = options.length ? choose?.({ kind: 'choose_option', seat: c.controller, options, ...(e.choice === 'card_name' ? { names: true as const } : {}), text: `${who}: ${nameOf(table, iid)} enters — choose ${e.choice === 'option' ? 'one' : `a ${what}`}`, ask: askKey(e.choice === 'option' ? 'entersOne' : e.choice === 'color' ? 'entersColour' : e.choice === 'creature_type' ? 'entersType' : 'entersWord', { card: nameOf(table, iid), ...(['option', 'color', 'creature_type'].includes(e.choice) ? {} : { what: word(`a_${e.choice}`) }) }), optionAsks: e.choice === 'color' ? options.map(colourAsk) : undefined }) : undefined;
          const said = optionSaid(options, a);
          if (!said) ctx.notes.push(`${nameOf(table, iid)}: as it enters, choose ${e.choice === 'option' ? `one of ${options.join(', ')}` : `a ${what}`}`);
          else out.push({ type: 'choose', seat: c.controller, iid, key: e.choice === 'card_name' ? 'name' : e.choice, value: said });
        }
      }
      if (e.kind === 'enters_as_copy' && r.sourceIid === iid) {
        // Clone (707.2, 614.1c): as it enters, its controller chooses what it copies; it enters as that.
        // A number the description compares with ("mana value up to the mana spent to cast this") is worked out for
        // the entering card; when the engine can't know it (paid by hand), everything else that fits is offered, with a word.
        const seen = { controller: r.controller, sourceIid: r.sourceIid, amount: (a: Amount) => evalAmount(a, { table, overlay, controller: c.controller, sourceIid: iid, memory: overlay.memory, infoOf: chars, ...(ctx.castOf?.[iid] ? { cast: ctx.castOf[iid] } : ctx.notCast?.includes(iid) ? { cast: { x: 0, manaSpent: 0 } } : {}) }) };
        let unsureCopy = false;
        const among = table.players.flatMap((p) => p.zones.battlefield).filter((x) => x !== iid && !entered.includes(x)).filter((x) => {
          const o = chars(x);
          if (!o) return false;
          const m = covers({ ...e.of, zone: undefined }, o, r) ?? fitsObject({ ...e.of, zone: undefined, quantifier: 'a' }, o, seen);
          if (m !== null || !e.of.stat) return m === true;
          if (fitsObject({ ...e.of, zone: undefined, quantifier: 'a', stat: undefined }, o, seen) !== true) return false;
          unsureCopy = true;
          return true;
        });
        if (unsureCopy) ctx.notes.push(`${nameOf(table, iid)}: the engine doesn't know the number its text limits the copy by — choose only what it may copy`);
        // Nothing it may copy: there is no choice to make (608.2d); it enters as itself.
        if (!among.length) { ctx.notes.push(`${nameOf(table, iid)}: there is nothing it could copy, so it enters as itself`); continue; }
        const a = ctx.choose?.({ kind: 'choose_objects', seat: c.controller, among, min: e.optional ? 0 : Math.min(1, among.length), max: 1, text: `${table.players[c.controller]?.name}: ${nameOf(table, iid)} enters as a copy of which permanent${lastsListed(e.duration ?? '') ? `, ${lastsListed(e.duration!)}` : ''}?${e.optional ? ` (choose none: it enters as ${nameOf(table, iid)})` : ''}`, ask: askKey(e.optional ? (e.duration === 'end_of_turn' ? 'entersCopyMayTurn' : 'entersCopyMay') : 'entersCopy', { card: nameOf(table, iid) }) });
        if (a === undefined) { ctx.notes.push(`${nameOf(table, iid)}: choose what it enters as a copy of`); continue; }
        const pick = (a as string[]).find((x) => among.includes(x));
        if (!pick) continue;
        const target = table.cards[pick];
        // 707.2 / 708.2: a copy of a face-down permanent is what that is while face down: a 2/2 creature with
        // no name, subtypes, abilities or mana cost. The hidden card is never copied (nobody learns what it is).
        if (target.faceDown) ctx.notes.push(`${nameOf(table, iid)} entered as a copy of a face-down creature: a 2/2 creature with no name${Object.keys(e.exceptions ?? {}).length ? ', and no abilities but the ones its own text adds' : ' or abilities'} (707.2, 708.2)`);
        const set = target.faceDown ? faceDownTypeLine(ctx.view.overlay.effects, pick) : null;
        if (set) ctx.notes.push(`${nameOf(table, iid)}: by hand, it is ${set} too: the face-down permanent it copies is that (707.2, 708.2a)`);
        // 707.8: of a double-faced permanent, the face that is up.
        const becomes: TableEvent = { type: 'become_copy', seat: c.controller, iid, of: target.faceDown ? FACE_DOWN_COPY_DEF.id : defIdOf(target), ...(!target.faceDown && table.defs[defIdOf(target)]?.faces?.length ? { face: target.faceIndex } : {}) };
        out.push(becomes);
        copied = { defId: target.faceDown ? FACE_DOWN_COPY_DEF.id : defIdOf(target), face: target.faceDown ? 0 : target.faceIndex };
        // 614.12, 707.5 (the copy effect first, 616.1c): it enters as that object, so the copied card's own "enters tapped",
        // "enters with counters" and "as this enters, choose" apply to it, and a Saga's or planeswalker's first counters.
        // The copied object's own "except" values come along (707.3; a face-down one shows none, 708.2), then this effect's own: part of what it enters as (707.9).
        const inherited = target.faceDown ? undefined : overlay.copyExceptions?.[pick];
        const ex = mergeCopyExceptions(inherited, e.exceptions);
        const as = { table: apply(table, becomes), overlay: Object.keys(ex).length ? { ...overlay, copyExceptions: { ...overlay.copyExceptions, [iid]: ex } } : overlay };
        me = charsFor(as, ctx.behaviourOf)(iid) ?? me;
        // (Not an ability of a Class level it hasn't, of a locked door, or of a side nobody chose for it.)
        todo.splice(todo.indexOf(r) + 1, 0, ...[...(target.faceDown ? [] : ctx.behaviourOf(defIdOf(target))?.faces[target.faceIndex]?.abilities ?? []).filter((a) => switchedOn(a, as.table.cards[iid])), ...(ex.abilities ?? [])].flatMap((a) => (a.kind === 'replacement' && a.effect.kind !== 'enters_as_copy' ? [{ ...r, effect: a.effect }] : [])));
        if (/\bsaga\b/i.test(me.typeLine) && !/\bsaga\b/i.test(printedMe.typeLine)) out.push({ type: 'counter', seat: c.controller, iid, kind: 'lore', delta: 1 });
        const model = target.faceDown ? undefined : table.defs[defIdOf(target)], loyal = Number(target.faceIndex ? model?.faces?.[target.faceIndex]?.loyalty : model?.loyalty);
        if (/\bplaneswalker\b/i.test(me.typeLine) && !/\bplaneswalker\b/i.test(printedMe.typeLine) && loyal > 0) out.push({ type: 'counter', seat: c.controller, iid, kind: 'loyalty', delta: loyal });
        // 310.4b, 310.12a: so do a battle's defense counters and the choice of its protector.
        if (isBattle(me.typeLine) && !isBattle(printedMe.typeLine)) battleEntry(iid, me.typeLine, defIdOf(target), target.faceIndex);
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
    // (707.5: a permanent that entered as a copy of an Aura is that Aura as it enters.)
    const aura = !c.attachedTo ? enchantSpec(ctx.behaviourOf(copied?.defId ?? defIdOf(c)), copied?.face ?? c.faceIndex) : null;
    const onto = ctx.attachTo?.[iid];
    if (onto && table.players.some((p) => p.zones.battlefield.includes(onto))) out.push({ type: 'attach', seat: c.controller, iid, to: onto });
    else if (aura) {
      // (A legal object, 702.16c: not one with protection from the Aura; "nothing" is no choice while one exists.
      // With none at all the Aura never got here: aurasStayPut, 303.4g.)
      const among = auraHosts(ctx.view, ctx.behaviourOf, iid, c.controller, aura, chars, entered);
      if (among.length) {
        const a = ctx.choose?.({ kind: 'choose_objects', seat: c.controller, among, min: 1, max: 1, text: `${table.players[c.controller]?.name}: ${nameOf(table, iid)} enters; attach it to … (303.4f)`, ask: askKey('entersAttach', { card: nameOf(table, iid) }) });
        if (a === undefined) ctx.notes.push(`${nameOf(table, iid)}: attach it to what it enchants (303.4f)`);
        const pick = ((a as string[] | undefined) ?? []).find((x) => among.includes(x)) ?? (a !== undefined ? among[0] : undefined);
        if (pick) out.push({ type: 'attach', seat: c.controller, iid, to: pick });
      }
    }
    if (tapped && !c.tapped) out.push({ type: 'tap', seat: c.controller, iids: [iid], tapped: true, enters: true });
    // 614.1d, 614.12: "[objects] enter untapped" changes how it enters whatever would have it enter tapped: its own
    // text (above), or the spell or ability that put it there ("onto the battlefield tapped", 110.5b).
    else if (untappedBy && c.tapped) { out.push({ type: 'tap', seat: c.controller, iids: [iid], tapped: false }); ctx.notes.push(`${nameOf(table, iid)} enters untapped (${nameOf(table, untappedBy)})`); }
  }
  return out;
}

/**
 * 303.4f, 702.16c: the permanents an Aura that enters without being cast may be attached to: what its "enchant …"
 * describes, without those that have protection from one of the Aura's qualities (hexproof and shroud don't
 * matter: nothing is targeted), and without the permanents entering together with it (`not`).
 */
export function auraHosts(view: EngineView, behaviourOf: BehaviourOf, iid: string, controller: SeatId, spec: ObjectSpec, chars: ReturnType<typeof charsFor>, not: string[] = [], /** Also those the engine can't tell about. */ unsure = false): string[] {
  const info = chars(iid) ?? objInfo(view.table, iid);
  const me = sourceOf({ colors: info?.colors, typeLine: info?.typeLine ?? '', controller, manaValue: info?.manaValue });
  return view.table.players.flatMap((p) => p.zones.battlefield).filter((x) => {
    const o = x !== iid && !not.includes(x) ? chars(x) : null;
    const fits = o ? covers({ ...spec, quantifier: 'a', zone: undefined }, o, { controller, sourceIid: iid }) : false;
    if (!o || !(fits === true || (unsure && fits === null))) return false;
    return !qualityHit(permanentQualities(view, o.keywords ?? [], x, 'protection', { behaviourOf, chars }), me, o.controller);
  });
}

/**
 * 303.4g: an Aura that would enter the battlefield without being attached by its spell or by the effect that puts
 * it there, while nothing exists that it can enchant, stays in the zone it is in (a spell leaving the stack is put
 * into its owner's graveyard instead). It never enters, so nothing triggers.
 */
export function aurasStayPut(events: TableEvent[], view: EngineView, behaviourOf: BehaviourOf, notes: string[]): TableEvent[] {
  if (!events.some((e) => cardsIn(e).length)) return events;
  const { table } = view;
  // Attached by the spell (303.4b) or the effect (303.4i), transformed as it enters, or on a player: not this rule's.
  const told = new Set(events.flatMap((e) => ((e.type === 'attach' && e.to) || e.type === 'transform' || (e.type === 'choose' && e.key === 'player') ? [e.iid] : [])));
  let chars: ReturnType<typeof charsFor> | null = null;
  return events.flatMap((e): TableEvent[] => {
    if ((e.type !== 'move' && e.type !== 'search_library') || (e.type === 'move' && (e.faceDown || e.cast?.faceDown))) return [e];
    const stay = cardsIn(e).filter((iid) => {
      const c = table.cards[iid];
      if (!c || c.faceDown || told.has(iid) || table.players.some((p) => p.zones.battlefield.includes(iid))) return false;
      const d = table.defs[defIdOf(c)];
      if (!/\bAura\b/.test((d?.faces?.[c.faceIndex]?.typeLine ?? d?.typeLine ?? '').split(' — ')[1] ?? '')) return false;
      const spec = enchantSpec(behaviourOf(defIdOf(c)), c.faceIndex);
      if (!spec || (spec.zone && spec.zone !== 'battlefield') || spec.noun === 'card') return false;
      return !auraHosts(view, behaviourOf, iid, e.seat, spec, (chars ??= charsFor(view, behaviourOf)), [], true).length;
    });
    if (!stay.length) return [e];
    if (e.type === 'search_library') {
      // (Found all the same: it was looked for and it is in the library still, 303.4g.)
      for (const iid of stay) notes.push(`${e.reveal ? nameOf(table, iid) : 'An Aura'}: there is nothing it can enchant, so it stays where it is instead of entering the battlefield (303.4g)`);
      return [{ ...e, found: e.found.filter((f) => !stay.includes(f.iid)) }];
    }
    const out: TableEvent[] = [];
    const rest = e.iids.filter((iid) => !stay.includes(iid));
    if (rest.length) out.push({ ...e, iids: rest, ...(e.positions ? { positions: e.iids.flatMap((iid, i) => (stay.includes(iid) ? [] : [e.positions![i] ?? null])) } : {}) });
    for (const iid of stay) {
      // (A card in a hand or library isn't named: it stays hidden.)
      const open = !!e.resolved || table.players.some((p) => p.zones.graveyard.includes(iid) || p.zones.exile.includes(iid) || p.zones.command.includes(iid));
      notes.push(`${open ? nameOf(table, iid) : 'An Aura'}: there is nothing it can enchant, so it ${e.resolved ? "is put into its owner's graveyard" : 'stays where it is'} instead of entering the battlefield (303.4g)`);
      if (e.resolved) out.push({ type: 'move', seat: table.cards[iid].owner, iids: [iid], to: 'graveyard', resolved: true });
    }
    return out;
  });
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
export function revealFromHand(table: TableState, seat: SeatId, self: string, spec: ObjectSpec, why: string, none: string, about: { key: string; card: string }, ctx: Pick<ReplaceCtx, 'choose'>, /** A cost: what can't be paid isn't begun (118.3), so there is nothing to ask. */ cost = false): string[] | 'none' | 'unasked' {
  const among = (table.players[seat]?.zones.hand ?? []).filter((x) => {
    if (x === self) return false;
    const o = objInfo(table, x);
    return !!o && fitsObject({ ...spec, quantifier: 'a', count: undefined, zone: undefined, controller: undefined, owner: undefined, noun: spec.noun === 'card' ? undefined : spec.noun }, o, { controller: seat, sourceIid: self }) === true;
  });
  if (!among.length && !(!cost && (table.players[seat]?.zones.hand ?? []).some((x) => x !== self) && asksAnyway(table, [seat]))) return 'none';
  const a = ctx.choose?.({ kind: 'choose_objects', seat, among, min: 0, max: 1, none, reveal: true, text: `${table.players[seat]?.name}: reveal ${revealWords(spec, true)} from your hand ${why}?`, ask: askKey(about.key, { what: { en: revealWords(spec, true), spec: { ...spec, quantifier: 'a', zone: undefined, controller: undefined, owner: undefined, count: undefined } }, card: about.card }) });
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
  const reps = liveReplacements(ctx.view, ctx.behaviourOf);
  const chars = charsFor(ctx.view, ctx.behaviourOf);
  const victim = 'seat' in to ? null : chars(to.iid);
  const affected = 'seat' in to ? to.seat : victim?.controller ?? source.controller;
  const persp = (r: { controller: SeatId; sourceIid: string }) => ({ controller: r.controller, sourceIid: r.sourceIid });
  const toMatches = (spec: ObjectSpec | Who | undefined, r: ActiveReplacement): boolean => {
    if (spec === undefined) return true;
    if (typeof spec === 'string') return 'seat' in to && whoCovers(spec === 'each_opponent' ? 'opponent' : spec, to.seat, r.controller);
    if ('seat' in to) return !!spec.orPlayer && whoCovers(spec.orPlayer === 'that_player' ? 'any' : spec.orPlayer, to.seat, r.controller);
    return !!victim && fitsObject({ ...spec, quantifier: singly(spec), orPlayer: undefined }, victim, persp(r)) === true;
  };
  const steps: Step[] = [];
  /**
   * Prevention that needs to know how much it prevented: a shield with a number ("prevent the next 3
   * damage", 615.7: used up as it prevents) and "for each 1 damage prevented this way, …" (615.5).
   * Each is one more effect for the affected player to order (616.1); it hears what it prevented once the order is settled.
   */
  const shield = (p: { all: boolean; seq?: number; left?: number; then?: Effect[]; controller: SeatId; source: string | null; sourceName: string }): Step => ({
    label: `${p.sourceName} (prevent ${p.all ? 'all' : `the next ${p.left ?? 0}`})`,
    apply: (n) => (n <= 0 ? n : p.all ? 0 : n - Math.min(n, p.left ?? 0)),
    gain: p.then?.length ? 1 : -1,
    used: (prevented) => {
      if (!p.all && p.seq !== undefined) {
        (ctx.shieldUsed ??= {})[p.seq] = (ctx.shieldUsed[p.seq] ?? 0) + prevented;
        ctx.overlayOut?.push({ type: 'prevent_used', seq: p.seq, amount: prevented });
      }
      // 615.5: the rest of the prevention effect happens right after, with the amount it prevented.
      if (p.then?.length) {
        if (ctx.overlayOut) ctx.overlayOut.push({ type: 'then_add', then: { effects: p.then, amount: prevented, controller: p.controller, source: p.source, sourceName: p.sourceName, ...('seat' in to ? { seat: to.seat } : { iid: to.iid }) } });
        else ctx.notes.push(`${p.sourceName}: ${prevented} damage was prevented — do what it says for that by hand`);
      }
    },
  });
  for (const r of multiplies(reps, 'damage')) {
    const e = r.effect;
    // Whose sources: as the words say ("a source you control" names its controller; with none named, any source, 614.1a).
    if (!whoCovers(e.who ?? 'any', source.controller, r.controller)) continue;
    const srcSpec = e.source ?? (e.filter && typeof e.filter !== 'string' ? e.filter : undefined);
    // 614.1: "damage equipped / enchanted creature would deal": only the permanent this is attached to (nothing while unattached).
    const worn = srcSpec?.quantifier === 'equipped' || srcSpec?.quantifier === 'enchanted';
    if (srcSpec && fitsObject({ ...srcSpec, quantifier: worn ? srcSpec.quantifier : singly(srcSpec), noun: undefined }, source as ObjInfo, worn ? { ...persp(r), attachedTo: table.cards[r.sourceIid]?.attachedTo ?? null } : persp(r)) !== true) continue;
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
    if (e.plusAmount !== undefined) {
      // "That much damage plus X, where X is this creature's power" (614.1a): X as it is now (never less than nothing, 107.1b).
      const more = evalAmount(e.plusAmount, { table, overlay, controller: r.controller, sourceIid: r.sourceIid, infoOf: chars });
      if (more === null) ctx.notes.push(`${nameOf(table, r.sourceIid)}: add its extra damage by hand`);
      else if (more > 0) steps.push({ label: `${nameOf(table, r.sourceIid)} (+${more})`, id: r.sourceIid, apply: (n) => (n > 0 ? n + more : n) });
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
  const unpreventable = !!ctx.unpreventable || liveStatics(ctx.view, ctx.behaviourOf).some((s) => s.effect.kind === 'cant' && ((combat && s.effect.action === 'have_combat_damage_prevented')
    // "Damage can't be prevented this turn" (615.12): combat or not, from any source (or the sources it names).
    || s.effect.action === 'have_damage_prevented')
    && (!s.effect.what || covers(s.effect.what, source as ObjInfo, s) === true));
  const prevents = unpreventable ? [] : [
    ...reps.filter((r) => r.effect.kind === 'prevent').map((r) => ({ r, e: r.effect as Extract<ReplacementEffect, { kind: 'prevent' }> })),
  ];
  for (const { r, e } of prevents) {
    if ((e.combatOnly && !combat) || (e.noncombatOnly && combat)) continue;
    if (e.damageFrom && fitsObject({ ...e.damageFrom, quantifier: singly(e.damageFrom) }, source as ObjInfo, persp(r)) !== true) continue;
    if (e.damageTo !== undefined && !toMatches(e.damageTo, r)) continue;
    // "Prevent half that damage, rounded up": what is left is the other half.
    if (e.half) { const part = e.half === 'up' ? Math.ceil : Math.floor; steps.push({ label: `${nameOf(table, r.sourceIid)} (prevent half, rounded ${e.half})`, apply: (n) => (n <= 0 ? n : n - part(n / 2)) }); continue; }
    // "… for each 1 damage prevented this way": applied last, so what it prevents is known (see below).
    // "Prevent 1 of that damage" (615.1): that much comes off each such damage; it isn't used up.
    if (typeof e.amount === 'number' && e.then?.length) { steps.push(shield({ all: false, left: e.amount, then: e.then, controller: r.controller, source: r.sourceIid, sourceName: nameOf(table, r.sourceIid) })); continue; }
    if (typeof e.amount === 'number') { const k = e.amount; steps.push({ label: `${nameOf(table, r.sourceIid)} (prevent ${k})`, apply: (n) => Math.max(0, n - k) }); continue; }
    if (e.then?.length) { steps.push(shield({ all: true, then: e.then, controller: r.controller, source: r.sourceIid, sourceName: nameOf(table, r.sourceIid) })); continue; }
    steps.push({ label: `${nameOf(table, r.sourceIid)} (prevent all)`, apply: () => 0 });
  }
  // 702.16e: damage from a source with the quality a permanent or player has protection from is prevented
  // (prevention: "can't be prevented" damage gets through, 615.12).
  let shielded = false;
  if (!unpreventable) {
    const src = sourceOf(source as ObjInfo);
    const hit = 'seat' in to
      ? qualityHit(playerQualities(ctx.view, ctx.behaviourOf, to.seat), src, to.seat)
      : victim ? qualityHit(permanentQualities(ctx.view, victim.keywords, to.iid, 'protection', { behaviourOf: ctx.behaviourOf, chars }), src, victim.controller) : null;
    if (hit) {
      // One more prevention effect (616.1): another one the affected player would rather apply first ("… and you
      // gain that much life") may take the damage; then protection has nothing left to prevent.
      const whom = 'seat' in to ? table.players[to.seat]?.name ?? 'that player' : nameOf(table, to.iid);
      shielded = true;
      steps.push({ label: `protection from ${qualityWords(hit)}`, apply: () => 0, used: (prevented) => { ctx.notes.push(`${whom} has protection from ${qualityWords(hit)}: ${prevented} damage from ${(source as ObjInfo).name || 'that source'} is prevented (702.16e)`); } });
    }
  }
  for (const x of unpreventable ? [] : overlay.effects ?? []) {
    if (x.kind !== 'prevent' || !preventFits(x, source, to, combat, affected)) continue;
    if (x.once) {
      // "The next time …": one event only. What it prevents is the damage as the effects ordered before it leave it (616.1).
      if (!ctx.used || ctx.used.some((u) => u.seq === x.seq)) { if (!ctx.used && !shielded) ctx.notes.push('A "next time" prevention shield applies here: prevent that damage by hand'); continue; }
      const used = ctx.used;
      steps.push({ label: `${x.sourceName ?? x.reflect ?? 'A prevention effect'} (prevent it this once)`, apply: () => 0, gain: x.reflect ? 1 : -1, used: (prevented) => { used.push({ seq: x.seq, amount: prevented, by: x.by ?? affected, ...(x.reflect ? { reflect: { name: x.reflect, toSeat: source.controller } } : {}) }); } });
      continue;
    }
    const all = x.amount === 'all' || x.amount === undefined;
    if (all && !x.then?.length) { steps.push({ label: 'a prevention effect', apply: () => 0 }); continue; }
    const cap = ctx.shieldCap?.[x.seq];
    steps.push(shield({ all, seq: x.seq, ...(all ? {} : { left: Math.max(0, Math.min((x.amount as number) - (ctx.shieldUsed?.[x.seq] ?? 0), cap ?? Infinity)) }), ...(x.then?.length ? { then: x.then } : {}), controller: x.by ?? affected, source: x.source ?? null, sourceName: x.sourceName ?? (x.source ? nameOf(table, x.source) : 'A prevention effect') }));
  }
  // 122.1c: a shield counter prevents all of it and comes off; when the damage can't be prevented it comes off all the same (615.12).
  const counters = 'iid' in to && victim ? ctx.shieldCounters?.(to.iid) : undefined;
  if (counters && 'iid' in to && (counters.spent || counters.left > 0)) {
    const { iid } = to, by = (source as ObjInfo).name || 'that source';
    if (unpreventable) { if (!counters.spent) { counters.spend(affected); ctx.notes.push(`${nameOf(table, iid)}: a shield counter was removed, but the damage from ${by} can't be prevented (122.1c, 615.12)`); } }
    else steps.push({ label: 'a shield counter (prevent all, remove it)', apply: () => 0, ...(counters.spent ? {} : { gain: -1 }), used: (prevented) => {
      if (!counters.spent) counters.spend(affected);
      ctx.notes.push(`${nameOf(table, iid)}: ${prevented} damage from ${by} is prevented by a shield counter${counters.spent ? '' : ', which was removed'} (122.1c)`);
    } });
  }
  return ordered(amount, steps, affected, `${amount} damage to ${'seat' in to ? table.players[to.seat]?.name : nameOf(table, to.iid)}`, 'min', ctx);
}

/** Whether a prevention effect a resolved spell set up covers this damage (its kind, whom it is dealt to, its source). */
function preventFits(x: PreventEffect, source: Chars | ObjInfo, to: DamageTarget, combat: boolean, affected: SeatId): boolean {
  if ((x.combatOnly && !combat) || (x.noncombatOnly && combat)) return false;
  if (x.toSeat !== undefined && !('seat' in to && to.seat === x.toSeat)) return false;
  if (x.toIid !== undefined && !('iid' in to && to.iid === x.toIid)) return false;
  if (x.fromIid !== undefined && (source as ObjInfo).iid !== x.fromIid) return false;
  if (x.fromSpec && fitsObject({ ...x.fromSpec, quantifier: singly(x.fromSpec) }, source as ObjInfo, { controller: x.by ?? affected, sourceIid: x.source ?? null }) !== true) return false;
  return true;
}

/**
 * The shields with a number ("prevent the next 3 damage", 615.7) that would prevent damage from `source` to `to`:
 * their `seq`, how much is left of each, and what each is called.
 */
export function numberedShields(view: EngineView, source: Chars | ObjInfo, to: DamageTarget, combat: boolean, affected: SeatId, used: Record<number, number> = {}): { seq: number; left: number; name: string }[] {
  return (view.overlay.effects ?? []).flatMap((x) => (x.kind === 'prevent' && !x.once && typeof x.amount === 'number' && preventFits(x, source, to, combat, affected)
    ? [{ seq: x.seq, left: Math.max(0, x.amount - (used[x.seq] ?? 0)), name: x.sourceName ?? (x.source ? nameOf(view.table, x.source) : 'A prevention effect') }] : []));
}

/** A one-shot prevention effect from a resolving spell ("prevent all combat damage that would be dealt this turn"). */
export type PreventEffect = Extract<Continuous, { kind: 'prevent' }>;

/** For callers that don't import behaviour types. */
export type { CardBehaviour, Effect };
