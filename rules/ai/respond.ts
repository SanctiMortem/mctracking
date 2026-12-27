/**
 * Playing at instant speed: what the computer does with a spell on the stack, after blocks, and in the opponent's
 * end step. Pure: everything it reads comes in through `Board` (the table as its seat sees it, worked out by player.ts);
 * no card names, only the effects in the cards' records.
 *
 * The question is always "what happens to me if I do nothing, and what does this answer change?":
 *   - `outlook`: what a spell or ability on the stack would take from me and bring them (value scale of worth.ts);
 *   - `answersOf`: the things I could do now (instants, flash, abilities), sorted by what they are good for;
 *   - `respondToStack`: counter it, protect what it hits, turn it elsewhere, use what is lost anyway, kill the creature
 *     an Aura or a pump is meant for; the best of them, when it saves clearly more than it costs;
 *   - `inCombat`: after blocks (or none): a fog, removal or a trick when it changes the fight, and creatures that die
 *     anyway used first; before blocks: a creature with flash as an ambush blocker;
 *   - `atEndStep`: removal still in hand, with mana that would be wasted.
 */
import { defManaValue } from '@/rules/engine/halves';
import type { SeatId, TableState } from '@/game/types';
import type { Ability, CardBehaviour, Cost, Effect, ObjectSpec, Who } from '@/rules/behaviour/types';
import { summoningSick, type CharsOf } from '@/rules/engine/characteristics';
import { costTotal, parseCost } from '@/rules/engine/mana';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import { uncounterable } from '@/rules/engine/restrictions';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { hasFlash } from '@/rules/engine/timing';
import { stackItemFits, targetSlots } from '@/rules/stack/resolve';
import type { StackItem, Target } from '@/rules/stack/stack';
import { bestBlocks, exchange, lifeWorth, LETHAL, type Fighter } from './combat';
import { amountNow, attachPolarity, costProblem, polarity } from './useful';
import { answerGrade } from './threats';
import { fitting, flat, worthOf, type WorthCtx } from './worth';

type Pay = { sources: { iid: string; index: number }[] } | 'none' | null;
export interface Alt { alt: string; mana: string; label: string; costs: { kind: string }[] }

/** The table, and what the player knows how to work out from it. */
export interface Board {
  view: TableState;
  s: RulesSnapshot;
  ev: EngineView;
  seat: SeatId;
  chars: CharsOf;
  behaviourOf: BehaviourOf;
  /** Worth of effects from a seat's point of view. */
  cx: (seat: SeatId, source: string | null) => WorthCtx;
  value: (iid: string) => number;
  threat: (iid: string) => number;
  /** What it is worth to me to be rid of it (mine: `threat`). */
  prey: (iid: string) => number;
  fighter: (iid: string, at: SeatId | null) => Fighter;
  canBlock: (blocker: string, attacker: string) => boolean;
  /** What its controller gets when it dies, from these permanents' abilities only when given. */
  deathGain: (iid: string, sources?: string[]) => number;
  /** A permanent's abilities as they are now. */
  now: (iid: string) => CardBehaviour | null;
  payFor: (iid: string, alt?: Alt) => Pay;
  payAbility: (iid: string, mana: string) => Pay;
  alts: (iid: string) => Alt[];
  /** Can the engine take this now (timing)? */
  timely: (iid: string, ability?: { index: number; face: number }) => boolean;
  /** Ward it couldn't pay with this much mana spent. */
  warded: (iid: string, spent: number) => boolean;
  /** Refused or already used this turn. */
  spent: (key: string) => boolean;
  /** Answers it already gave (by the stack item or the target they were for). */
  given: Map<string, number>;
  /** Removal it would have cast in its own turn, and kept for this one. */
  waited?: Set<string>;
}

export interface Play { action: RulesAction; why: string; gain: number; /** What it answers: not answered again in the same way. */ marks: string[]; /** A permanent with flash: what its trigger is for (a stack item or a permanent), chosen once it has entered. */ aim?: string }

export type Good = 'counter' | 'redirect' | 'protect' | 'fog' | 'remove' | 'trick';
const TARGETS = new Set(['target', 'another_target', 'up_to_target', 'up_to_another_target', 'any_number_target']);
const ALL = new Set(['each', 'all', 'another_each']);
const spec = (x: unknown): ObjectSpec | null => (x && typeof x === 'object' && typeof (x as { quantifier?: unknown }).quantifier === 'string' ? (x as ObjectSpec) : null);
const onStack = (o: ObjectSpec | null) => !!o && (o.noun === 'spell' || o.noun === 'spell_or_ability' || o.noun === 'ability');
const SHIELDS = /^(hexproof|shroud|indestructible|protection from .*)$/i;
const EDGES = /^(double strike|first strike|deathtouch|lifelink|trample|indestructible)$/i;

/** What a list of effects is good for at instant speed (several, or none: it is for my own turn). */
export function goodFor(effects: Effect[]): Set<Good> {
  const out = new Set<Good>();
  const all = flat(effects).flatMap((e) => (e.kind === 'choose_modes' ? flat(e.modes.flat()) : [e]));
  all.forEach((e, i) => {
    const what = spec((e as { what?: unknown }).what);
    switch (e.kind) {
      case 'counter_spell': out.add('counter'); break;
      case 'change_targets': out.add('redirect'); break;
      case 'bounce': case 'exile':
        if (onStack(what)) out.add('counter');
        else if (what && what.quantifier !== 'this' && what.quantifier !== 'that' && (!what.zone || what.zone === 'battlefield')) {
          if (what.controller !== 'you') out.add('remove');
          // Out and back: it leaves the spell aimed at it with nothing.
          else if (e.kind === 'bounce' || all.slice(i + 1).some((x) => JSON.stringify(x).includes('"to":"battlefield"'))) out.add('protect');
        }
        break;
      case 'grant':
        if (e.removeAll || what?.controller === 'opponent') break;
        if (e.keywords.some((k) => SHIELDS.test(k))) out.add('protect');
        if (e.keywords.some((k) => EDGES.test(k))) out.add('trick');
        break;
      case 'regenerate': out.add('protect'); break;
      case 'phase_out': if (what?.controller !== 'opponent') out.add('protect'); break;
      case 'grant_player': if (e.keywords.some((k) => SHIELDS.test(k))) out.add('protect'); break;
      case 'prevent_damage': out.add('fog'); break;
      case 'pump': out.add(polarity(e) === 'harm' ? 'remove' : 'trick'); break;
      case 'destroy': case 'gain_control': case 'fight': if (what?.controller !== 'you') out.add('remove'); break;
      case 'damage': if (spec(e.to) || e.to === 'any_target') out.add('remove'); break;
      default:
    }
  });
  return out;
}

/** An instant that only answers something (a counterspell, a protection, a fog): no use on its own quiet turn. */
export function onlyAnswers(effects: Effect[]): boolean {
  const good = goodFor(effects);
  if (!good.size || good.has('remove')) return false;
  if (good.has('counter') || good.has('redirect') || good.has('fog')) return true;
  return good.has('protect') && !good.has('trick') && !flat(effects).some((e) => ['draw', 'create_token', 'search_library', 'return_from_graveyard', 'add_counters', 'choose_modes', 'untap'].includes(e.kind));
}

export interface InstantAnswer { iid: string; /** What to keep untapped for it (0 when it is free now). */ cost: number; mana: string; free: boolean; good: Good[] }
/**
 * The instant-speed cards in a hand, what each costs and what it is good for: for the main phase, which decides how much
 * mana to leave untapped for them. `freeNow`: can this card be cast for nothing as things are (altCosts)?
 */
export function instantAnswers(view: TableState, seat: SeatId, behaviourOf: BehaviourOf, freeNow: (iid: string) => boolean = () => false): InstantAnswer[] {
  return (view.players[seat]?.zones.hand ?? []).flatMap((iid) => {
    const c = view.cards[iid], def = c && view.defs[c.defId];
    if (!def || !/\bInstant\b/.test(front(def.typeLine))) return [];
    const good = [...goodFor(spellOf(behaviourOf(c.defId)))];
    if (!good.length) return [];
    const free = freeNow(iid);
    const mana = (def.manaCost ?? '').split(' // ')[0];
    return [{ iid, cost: free ? 0 : costTotal(parseCost(mana)), mana, free, good }];
  });
}

const front = (tl: string | null | undefined) => (tl ?? '').split(' // ')[0].split(' — ')[0];
const spellOf = (b: CardBehaviour | null): Effect[] => { const a = b?.faces[0]?.abilities.find((x) => x.kind === 'spell'); return a?.kind === 'spell' ? a.effects : []; };
const lifeLoss = (life: number, n: number) => (n >= life ? LETHAL : lifeWorth(life) - lifeWorth(life - n));
const mineIs = (b: Board, iid: string) => b.view.cards[iid]?.controller === b.seat;
const creature = (b: Board, iid: string) => /\bCreature\b/.test(b.chars(iid)?.typeLine ?? '');
const land = (b: Board, iid: string) => /\bLand\b/.test(b.chars(iid)?.typeLine ?? '');
const kws = (b: Board, iid: string) => b.chars(iid)?.keywords ?? [];
const left = (b: Board, iid: string) => (b.chars(iid)?.toughness ?? 0) - (b.s.overlay.damage?.[iid] ?? 0);
const field = (b: Board) => b.view.players.flatMap((p) => p.zones.battlefield).filter((i) => b.view.cards[i]);
const nameOf = (b: Board, iid: string) => b.view.defs[b.view.cards[iid]?.defId]?.name ?? iid;

// ── What a spell or ability on the stack will do ──

type How = 'destroy' | 'exile' | 'bounce' | 'damage' | 'shrink' | 'steal' | 'sacrifice' | 'turn off';
export interface Loss { iid: string; how: How; v: number; /** Aimed at it, not swept. */ aimed: boolean; noRegenerate?: boolean }
export interface Outlook {
  /** My permanents it takes, and what they are worth. */
  lost: Loss[];
  /** Life it costs me. */
  life: number;
  /** I lose the game to it. */
  kills: boolean;
  /** What it brings them besides, less what it takes from their own side. */
  brings: number;
  /** All of it on one scale: what stopping it is worth. */
  threat: number;
}

/** What a permanent is worth once it is on the battlefield, read from its record: its body, and what its abilities do. */
export function permanentWorth(b: Board, item: StackItem): number {
  const iid = item.source.iid;
  const card = iid ? b.view.cards[iid] : undefined;
  const def = card && b.view.defs[card.defId];
  if (!def) return 3;
  const abilities = b.behaviourOf(card.copyOf ?? card.defId)?.faces[0]?.abilities ?? [];
  const pt = /\bCreature\b/.test(front(def.typeLine)) ? (Number(def.power) || 0) + (Number(def.toughness) || 0) : 0;
  // A body can still be blocked or removed later; what makes mana is never worth a counterspell.
  let v = pt ? 0.55 * ((defManaValue(def) ?? 0) + pt) : 0.5 * (defManaValue(def) ?? 0);
  if (card.commander) v += 3;
  const cx = b.cx(item.controller, null);
  let more = 0;
  for (const a of abilities) {
    if (a.kind === 'triggered' || (a.kind === 'activated' && !a.isManaAbility)) {
      if (a.kind === 'triggered' && a.event.on === 'enters' && a.event.what.quantifier === 'this') continue; // (below)
      more += Math.min(9, Math.max(0, bringsOf(a.effects, cx)) * 0.7);
    } else if (a.kind === 'static' && ['pump_all', 'grant_all', 'cant', 'cost_change', 'play_from', 'free_cast'].includes(a.effect.kind)) more += 1.5;
  }
  if (abilities.some((a) => a.kind === 'activated' && a.isManaAbility)) v *= 0.4;
  return v + Math.min(14, more);
}

/** What effects bring their controller, apart from permanents they hit. (Cards drawn and lands found count less than the same threat on the table.) */
function bringsOf(effects: Effect[], cx: WorthCtx): number {
  return flat(effects).reduce((n, e) => {
    const k = (a: unknown, or = 1) => amountNow(a as never, cx) ?? or;
    const what = spec((e as { what?: unknown }).what);
    const isCreature = what?.types?.includes('creature') || what?.anyTypes?.includes('creature');
    switch (e.kind) {
      case 'draw': return n + 0.5 * worthOf([e], cx);
      case 'search_library': {
        const some = typeof what?.count === 'number' ? what.count : 1;
        if (e.to !== 'battlefield') return n + 1.5;
        return n + some * (what?.types?.includes('land') || what?.supertypes?.includes('basic') ? 0.8 : isCreature || !what?.types?.length ? 8 : 4);
      }
      case 'reveal_until': return n + (e.to === 'battlefield' ? 8 * k(e.count) : 2);
      case 'return_from_graveyard': return n + (e.to === 'battlefield' ? 6 : 2);
      case 'cast_free': return n + 5;
      case 'copy_spell': return n + 4;
      case 'extra_turn': return n + 16;
      case 'extra_combat': return n + 7;
      case 'scry': case 'surveil': case 'tap': case 'untap': case 'add_mana': return n + 0.3;
      case 'destroy': case 'exile': case 'bounce': case 'damage': case 'pump': case 'gain_control': case 'fight': case 'sacrifice': return n + Math.min(8, Math.max(0, worthOf([e], cx)));
      default: return n + Math.max(-6, Math.min(12, worthOf([e], cx)));
    }
  }, 0);
}

/** What the item does to me if it resolves as it is. */
export function outlook(b: Board, item: StackItem): Outlook {
  const them = item.controller;
  const cx = b.cx(them, item.source.iid);
  const lost = new Map<string, Loss>();
  let life = 0, brings = 0, kills = false, worse = 0;
  const targetsOf = (slot: string) => item.targets[slot] ?? [];
  let that: string[] = item.context?.iid ? [item.context.iid] : [];
  const shielded = (iid: string) => kws(b, iid).some((k) => /^(hexproof|shroud|protection from everything)$/i.test(k));

  const reach = (o: ObjectSpec | null, i: number): { iids: string[]; aimed: boolean } => {
    if (!o) return { iids: [], aimed: false };
    if (TARGETS.has(o.quantifier)) {
      const iids = targetsOf(`t${i}`).flatMap((t) => ('iid' in t && !t.gone ? [t.iid] : [])).filter((x) => b.chars(x) && !(mineIs(b, x) && shielded(x)));
      that = iids;
      return { iids, aimed: true };
    }
    if (o.quantifier === 'that') return { iids: that.filter((x) => b.chars(x)), aimed: true };
    if (o.quantifier === 'this') return { iids: item.source.iid && b.chars(item.source.iid) ? [item.source.iid] : [], aimed: false };
    const fit = fitting(o, cx);
    if (ALL.has(o.quantifier)) return { iids: fit, aimed: false };
    // Chosen as it resolves: the best of mine.
    return { iids: fit.filter((x) => mineIs(b, x)).sort((x, y) => b.value(y) - b.value(x)).slice(0, typeof o.count === 'number' ? o.count : 1), aimed: false };
  };
  const lose = (iid: string, how: How, share: number, aimed: boolean, noRegenerate?: boolean) => {
    const c = b.view.cards[iid];
    if (!c) return;
    if ((how === 'destroy' || how === 'damage') && kws(b, iid).includes('indestructible')) return;
    // (What its dying brings its controller is not lost.)
    const v = Math.max(0, b.threat(iid) * share - (how === 'destroy' || how === 'damage' || how === 'shrink' || how === 'sacrifice' ? b.deathGain(iid) : 0));
    if (c.controller !== b.seat) { worse += v; return; }
    const had = lost.get(iid);
    if (!had || had.v < v) lost.set(iid, { iid, how, v, aimed, ...(noRegenerate ? { noRegenerate } : {}) });
  };
  const seats = (who: Who | string | undefined, i: number): SeatId[] => {
    const live = b.view.players.filter((p) => !p.lost).map((p) => p.seat);
    const w = String(who ?? 'you');
    if (w === 'you') return [them];
    if (/^each_player/.test(w)) return live;
    if (/opponent/.test(w) && !/^target/.test(w)) return live.filter((x) => x !== them);
    if (/^target|^any_target/.test(w)) return [...targetsOf(`p${i}`), ...targetsOf(`t${i}`), ...Object.values(item.targets).flat()].flatMap((t) => ('seat' in t ? [t.seat] : [])).slice(0, 1);
    if (/_of_target|^its_/.test(w)) { const t = that[0] ?? Object.values(item.targets).flat().flatMap((x) => ('iid' in x ? [x.iid] : []))[0]; return t !== undefined && b.view.cards[t] ? [b.view.cards[t].controller] : []; }
    if (w === 'that_player' && item.context?.player !== undefined) return [item.context.player];
    return [];
  };

  const go = (e: Effect, i: number, share = 1): void => {
    const what = spec((e as { what?: unknown }).what);
    switch (e.kind) {
      case 'if': e.then.forEach((x) => go(x, i, share)); return;
      case 'may': [...e.effects, ...(e.ifDo ?? [])].forEach((x) => go(x, i, share)); return;
      case 'unless_pays': e.effects.forEach((x) => go(x, i, 0.6 * share)); return;
      case 'for_each': case 'repeat': case 'reflexive': e.effects.forEach((x) => go(x, i, share)); return;
      case 'choose_one': if (e.options[0]) e.options[0].forEach((x) => go(x, i, share)); return;
      case 'choose_modes': e.modes.forEach((m) => m.forEach((x) => go(x, i, share / e.modes.length))); return;
      case 'destroy': case 'exile': case 'bounce': case 'gain_control': case 'shuffle': case 'move': {
        if (e.kind === 'move' && (e.from ?? what?.zone ?? 'battlefield') !== 'battlefield') break;
        if (!what || (what.zone && what.zone !== 'battlefield') || what.noun === 'graveyard') break;
        if (onStack(what)) { for (const t of targetsOf(`t${i}`)) if ('stackId' in t) { const x = b.s.stack.items.find((y) => y.id === t.stackId); if (x?.controller === b.seat) brings += 0.7 * itemWorth(b, x) * share; } return; }
        const { iids, aimed } = reach(what, i);
        for (const x of iids) {
          const token = !!b.view.cards[x].isToken;
          if (e.kind === 'destroy') lose(x, 'destroy', share, aimed, e.noRegenerate);
          else if (e.kind === 'gain_control') lose(x, 'steal', 1.5 * share, aimed);
          else if (e.kind === 'bounce' && e.to === 'hand') lose(x, 'bounce', (token ? 1 : 0.5) * share, aimed);
          else lose(x, 'exile', 1.05 * share, aimed);
        }
        return;
      }
      case 'counter_spell': {
        for (const t of targetsOf(`t${i}`)) if ('stackId' in t) { const x = b.s.stack.items.find((y) => y.id === t.stackId); if (x?.controller === b.seat) brings += itemWorth(b, x) * share; }
        return;
      }
      case 'damage': {
        const n = amountNow(e.amount, cx) ?? item.cast?.x ?? 3;
        const o = spec(e.to);
        const r = o ? reach(o, i) : { iids: e.to === 'any_target' ? targetsOf(`t${i}`).concat(targetsOf(`p${i}`)).flatMap((t) => ('iid' in t && !t.gone ? [t.iid] : [])) : [], aimed: true };
        if (!o && e.to === 'any_target') that = r.iids;
        for (const x of r.iids) if (b.chars(x) && creature(b, x) && left(b, x) <= n && !(r.aimed && mineIs(b, x) && shielded(x))) lose(x, 'damage', share, r.aimed);
        const who = o ? (o.orPlayer ? targetsOf(`t${i}`).flatMap((t) => ('seat' in t ? [t.seat] : [])) : []) : seats(e.to as Who, i);
        for (const p of who) if (p === b.seat) life += n * share;
        return;
      }
      case 'lose_life': { const n = amountNow(e.amount, cx) ?? 2; for (const p of seats(e.who, i)) if (p === b.seat) life += n * share; else worse += 0.4 * n; return; }
      case 'pump': case 'add_counters': case 'becomes': {
        if (!what) break;
        const { iids, aimed } = reach(what, i);
        // Their whole team bigger on their own turn: what the attack does with it that it wouldn't without.
        if (e.kind === 'pump' && ALL.has(what.quantifier) && b.view.activeSeat === them && (amountNow(e.power, cx) ?? 0) > 0) { life += share * swelled(b, item, new Set(iids), amountNow(e.power, cx) ?? 0); return; }
        const t = e.kind === 'pump' ? amountNow(e.toughness, cx) : e.kind === 'add_counters' ? (/^-1\/-1$/.test(e.counter) ? -(amountNow(e.amount, cx) ?? 1) : null) : null;
        if (t !== null && t < 0) { for (const x of iids) if (creature(b, x) && left(b, x) <= -t) lose(x, 'shrink', share, aimed); return; }
        if (e.kind === 'becomes' && (e.loseAbilities || (typeof e.toughness === 'number' && e.toughness <= 0))) { for (const x of iids) lose(x, e.toughness === 0 ? 'shrink' : 'turn off', (e.toughness === 0 ? 1 : 0.5) * share, aimed); return; }
        break;
      }
      case 'fight': {
        const [p, q] = [targetsOf(`t${i}`), targetsOf(`u${i}`)].map((l) => l.flatMap((t) => ('iid' in t && !t.gone ? [t.iid] : []))[0]);
        const pair = [p, q].filter((x): x is string => !!x && !!b.chars(x));
        if (pair.length === 2) pair.forEach((x, k) => { const by = pair[1 - k]; if ((b.chars(by)?.power ?? 0) >= left(b, x) || kws(b, by).includes('deathtouch')) lose(x, 'damage', share, true); });
        return;
      }
      case 'sacrifice': {
        for (const p of seats(e.who, i)) {
          if (what?.quantifier === 'this') continue;
          const of = field(b).filter((x) => b.view.cards[x].controller === p && (!what || fitting({ ...what, quantifier: 'a', controller: 'any' }, cx).includes(x))).sort((x, y) => b.value(x) - b.value(y));
          for (const x of of.slice(0, typeof what?.count === 'number' ? what.count : what && ALL.has(what.quantifier) ? of.length : 1)) lose(x, 'sacrifice', share, false);
        }
        return;
      }
      case 'attach': {
        // An Aura: what it does to what it is put on.
        const iid = item.source.iid;
        const pol = iid ? attachPolarity(b.now(iid)?.faces[0]?.abilities as never) : null;
        const on = targetsOf(`t${i}`).flatMap((t) => ('iid' in t && b.chars(t.iid) ? [t.iid] : []))[0];
        if (on && pol === 'harm') lose(on, 'turn off', 0.7 * share, true);
        return;
      }
      case 'return_from_graveyard': {
        // What comes back is known: its worth on the table (in hand: a card).
        const back = Object.values(item.targets).flat().flatMap((t) => ('iid' in t && b.view.players.some((p) => p.zones.graveyard.includes(t.iid)) ? [t.iid] : []));
        if (e.to !== 'battlefield' || !back.length) break;
        brings += share * Math.min(30, back.reduce((n, x) => n + permanentWorth(b, { ...item, source: { ...item.source, iid: x } }), 0));
        return;
      }
      case 'win_game': if (seats(e.who, i).some((p) => p !== b.seat)) kills = true; return;
      case 'lose_game': if (seats(e.who, i).includes(b.seat)) kills = true; return;
      case 'phase_out': case 'target': case 'prevent_damage': case 'grant_player': case 'rule': return;
      case 'create_token': case 'draw': case 'gain_life': case 'discard': case 'mill': {
        const who = seats((e as { who?: Who }).who, i);
        const w = (e.kind === 'draw' ? 0.5 : 1) * Math.abs(worthOf([{ ...e, who: 'you' } as Effect], cx));
        const good = e.kind !== 'discard' && e.kind !== 'mill';
        for (const p of who) brings += (p === b.seat) === good ? -0.7 * w : w * share;
        return;
      }
      default:
    }
    brings += bringsOf([e], cx) * share;
  };
  item.effects.forEach((e, i) => go(e, i));

  if (item.kind === 'spell' && permanentSpell(b, item)) {
    brings += permanentWorth(b, item);
    const iid = item.source.iid!;
    for (const a of b.behaviourOf(b.view.cards[iid].copyOf ?? b.view.cards[iid].defId)?.faces[0]?.abilities ?? []) if (a.kind === 'triggered' && a.event.on === 'enters' && a.event.what.quantifier === 'this') brings += Math.max(0, Math.min(25, sweeping(a.effects) ? worthOf(a.effects, cx) : bringsOf(a.effects, cx)));
  }
  const all = [...lost.values()]; // (those that are worth nothing dead too: `cashIn` counts what their death pays)
  const me = b.view.players[b.seat];
  if (life >= me.life) kills = true;
  // "You can't lose life", a fog on an attack that would finish them: what my own attack loses by it.
  const spoils = b.view.activeSeat === b.seat ? spoilsAttack(b, item) : 0;
  const threat = kills ? LETHAL : all.reduce((n, x) => n + x.v, 0) + (life > 0 ? lifeLoss(me.life, life) : 0) + brings + spoils - 0.8 * worse;
  return { lost: all, life, kills, brings, threat };
}

/** The damage their attack this turn does me with this much more power on these creatures, less what it does without: all of it when that is what kills me. */
function swelled(b: Board, item: StackItem, team: Set<string>, more: number): number {
  const combat = b.s.overlay.combat, me = b.view.players[b.seat];
  if (combat ? !!combat.damageSteps : b.view.step === 'main2' || b.view.step === 'end') return 0;
  const them = item.controller;
  const at = combat?.attackers.length ? combat.attackers.filter((a) => a.defender === b.seat).map((a) => a.iid)
    : field(b).filter((i) => b.view.cards[i].controller === them && creature(b, i) && !b.view.cards[i].tapped && !kws(b, i).includes('defender') && !summoningSick(b.ev, b.chars, i));
  // (Before the attack it could go at somebody else: at whoever it finishes.)
  const rivals = b.view.players.filter((p) => !p.lost && p.seat !== them && p.seat !== b.seat);
  const mine = combat?.attackers.length || rivals.every((p) => p.life >= me.life) ? 1 : 0.4;
  const walls = field(b).filter((i) => mineIs(b, i) && creature(b, i) && !b.view.cards[i].tapped);
  const tramples = flat(item.effects).some((e) => e.kind === 'grant' && e.keywords.some((k) => /^trample$/i.test(k)));
  const hit = (by: number) => {
    const p = at.map((i) => Math.max(0, (b.chars(i)?.power ?? 0) + (team.has(i) ? by : 0))).sort((x, y) => y - x);
    return by && tramples ? p.reduce((n, x) => n + x, 0) - walls.reduce((n, i) => n + left(b, i), 0) : p.slice(walls.length).reduce((n, x) => n + x, 0);
  };
  const was = hit(0), now = hit(more);
  return now >= me.life && was < me.life && mine === 1 ? me.life : mine * Math.max(0, Math.min(now, me.life - 1) - was);
}

const sweeping = (effects: Effect[]) => flat(effects).some((e) => ALL.has(spec((e as { what?: unknown }).what)?.quantifier ?? '') && ['destroy', 'exile', 'bounce'].includes(e.kind));

function permanentSpell(b: Board, item: StackItem) {
  const c = item.source.iid ? b.view.cards[item.source.iid] : undefined;
  return !!c && /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(front(b.view.defs[c.defId]?.typeLine)) && !item.effects.some((e) => e.kind !== 'attach');
}

/** What a spell or ability of mine on the stack is worth to me. */
function itemWorth(b: Board, item: StackItem): number {
  if (item.kind === 'spell' && permanentSpell(b, item)) return permanentWorth(b, item) + 1;
  return Math.max(1, Math.min(40, worthOf(item.effects, b.cx(b.seat, item.source.iid))));
}

/** The damage my attack was about to do, when this item prevents it. */
function spoilsAttack(b: Board, item: StackItem): number {
  const stops = flat(item.effects).some((e) => (e.kind === 'prevent_damage' && !e.noncombatOnly) || (e.kind === 'grant_player' && e.keywords.some((k) => /protection from everything/i.test(k))));
  if (!stops || !b.s.overlay.combat?.attackers.length || b.s.overlay.combat.damageSteps) return 0;
  const f = fightNow(b);
  return f ? Math.max(0, f.score) : 0;
}

// ── What I could do ──

export interface Option {
  iid: string;
  kind: 'cast' | 'activate';
  index: number;
  face: number;
  modes?: number[];
  alt?: Alt;
  pay: Exclude<Pay, null>;
  effects: Effect[];
  good: Set<Good>;
  /** What using it costs me, on the value scale: the card, what it gives up. */
  price: number;
  costs: Cost[];
  /** Mana it takes. */
  mana: number;
  /** A permanent: the effects are what it does once it is there, so the cast itself has no targets. */
  enters?: boolean;
}

/** Everything I could do at instant speed now that is an answer to something, with its modes apart. */
export function answersOf(b: Board): Option[] {
  const out: Option[] = [];
  const me = b.view.players[b.seat];
  const push = (o: Omit<Option, 'good' | 'effects' | 'modes'>, effects: Effect[]) => {
    const modal = effects.find((e) => e.kind === 'choose_modes');
    if (modal?.kind === 'choose_modes') {
      if (modal.modeCosts || modal.min > 1) return;
      modal.modes.forEach((m, k) => { const all = effects.flatMap((e) => (e === modal ? m : [e])); const good = goodFor(all); if (good.size) out.push({ ...o, effects: all, good, modes: [k] }); });
      return;
    }
    const good = goodFor(effects);
    if (good.size) out.push({ ...o, effects, good });
  };
  // (A card that is a spell on the stack already is still listed in the zone it was cast from.)
  const cast = new Set(b.s.stack.items.filter((x) => x.kind === 'spell').map((x) => x.source.iid));
  for (const iid of [...me.zones.hand, ...me.zones.command]) {
    if (cast.has(iid)) continue;
    const c = b.view.cards[iid], def = c && b.view.defs[c.defId];
    if (!def || b.spent(`cast:${iid}`)) continue;
    const instant = /\bInstant\b/.test(front(def.typeLine));
    if (!instant || /\{X\}/.test((def.manaCost ?? '').split(' // ')[0])) continue;
    const ab = b.behaviourOf(c.copyOf ?? c.defId)?.faces[0]?.abilities.find((a) => a.kind === 'spell');
    if (ab?.kind !== 'spell' || !goodFor(ab.effects).size || JSON.stringify(ab).includes('"unparsed"')) continue;
    if (costProblem(ab.additionalCosts, b.cx(b.seat, iid))) continue;
    // Free when it can be, else its mana cost, else what another cost asks (life, a card from hand).
    let how: { alt?: Alt; pay: Exclude<Pay, null>; extra: number } | null = null;
    const alts = b.alts(iid).filter((a) => a.alt === 'other');
    const free = alts.find((a) => a.mana === '{0}' && !a.costs.length);
    if (free) how = { alt: free, pay: 'none', extra: -0.5 };
    if (!how) { const pay = b.payFor(iid); if (pay !== null) how = { pay, extra: 0 }; }
    if (!how) for (const a of alts) {
      if (a.costs.some((x) => !['pay_life', 'exile', 'discard'].includes(x.kind)) || costProblem(a.costs as Cost[], b.cx(b.seat, iid))) continue;
      const life = (a.costs as Cost[]).reduce((n, x) => n + (x.kind === 'pay_life' ? amountNow(x.amount, b.cx(b.seat, iid)) ?? 99 : 0), 0);
      const pay = life < me.life - 5 ? b.payFor(iid, a) : null;
      if (pay !== null) { how = { alt: a, pay, extra: (life ? lifeLoss(me.life, life) : 0) + 3 * a.costs.filter((x) => x.kind !== 'pay_life').length }; break; }
    }
    if (!how || !b.timely(iid)) continue;
    const mana = how.pay === 'none' ? 0 : defManaValue(def) ?? 0;
    // A card is worth about 3; a full hand spends it more easily.
    push({ iid, kind: 'cast', index: -1, face: 0, ...(how.alt ? { alt: how.alt } : {}), pay: how.pay, price: (me.zones.hand.length >= 6 ? 2 : 3) + how.extra + costWorth(b, ab.additionalCosts ?? [], iid), costs: ab.additionalCosts ?? [], mana }, ab.effects);
  }
  // A permanent with flash that counters or removes something as it enters (or a planeswalker with an ability that does):
  // the answer, and the permanent stays, so it costs little. Its targets are chosen once it is there.
  for (const iid of [...me.zones.hand, ...me.zones.command]) {
    const c = b.view.cards[iid], def = c && b.view.defs[c.defId];
    if (!def || b.spent(`cast:${iid}`) || !/\b(Creature|Artifact|Enchantment|Planeswalker)\b/.test(front(def.typeLine)) || /\{X\}/.test((def.manaCost ?? '').split(' // ')[0])) continue;
    const abilities = b.behaviourOf(c.copyOf ?? c.defId)?.faces[0]?.abilities ?? [];
    const does = abilities.flatMap((a): Effect[][] => (a.kind === 'triggered' && a.event.on === 'enters' && a.event.what.quantifier === 'this' && !a.condition ? [a.effects]
      : a.kind === 'activated' && /\bPlaneswalker\b/.test(front(def.typeLine)) && a.costs.every((x) => x.kind === 'loyalty' && typeof x.amount === 'number' && x.amount + (Number(def.loyalty) || 0) >= 0) ? [a.effects] : []))
      .filter((e) => { const g = goodFor(e); return (g.has('counter') || g.has('remove')) && !e.some((x) => x.kind === 'choose_modes') && !JSON.stringify(e).includes('"unparsed"'); });
    if (!does.length || !hasFlash(b.ev, b.behaviourOf, b.seat, iid) || !b.timely(iid)) continue;
    const pay = b.payFor(iid);
    if (pay === null) continue;
    for (const effects of does) out.push({ iid, kind: 'cast', index: -1, face: 0, pay, price: 1, costs: [], mana: pay === 'none' ? 0 : defManaValue(def) ?? 0, effects, good: new Set([...goodFor(effects)].filter((g) => g === 'counter' || g === 'remove')), enters: true });
  }
  for (const iid of field(b)) {
    if (!mineIs(b, iid) || b.view.cards[iid].faceDown) continue;
    const face = b.view.cards[iid].faceIndex ?? 0;
    (b.now(iid)?.faces[face]?.abilities ?? []).forEach((a, index) => {
      const pay = usable(b, iid, a, index, face);
      if (!pay || a.kind !== 'activated' || a.isManaAbility || !goodFor(a.effects).size) return;
      if (a.costs.some((x) => x.kind === 'sacrifice' && x.what.quantifier !== 'this')) return; // an outlet: used by `cashIn`
      push({ iid, kind: 'activate', index, face, pay, price: costWorth(b, a.costs, iid), costs: a.costs, mana: pay === 'none' ? 0 : pay.sources.length }, a.effects);
    });
  }
  return out;
}

/** The payment of an activated ability it could use right now, or null. */
function usable(b: Board, iid: string, a: Ability, index: number, face: number): Exclude<Pay, null> | null {
  if (a.kind !== 'activated' || a.timing === 'sorcery' || (a.zone ?? 'battlefield') !== 'battlefield' || b.spent(`act:${iid}:${index}`)) return null;
  if (a.costs.some((x) => x.kind === 'loyalty' && (typeof x.amount !== 'number' || (b.view.cards[iid].counters.loyalty ?? 0) + x.amount < 0))) return null;
  if (a.costs.some((x) => !['mana', 'tap', 'sacrifice', 'pay_life', 'loyalty'].includes(x.kind)) || JSON.stringify([a.costs, a.effects]).includes('"unparsed"')) return null;
  if (a.costs.some((x) => x.kind === 'tap') && (b.view.cards[iid].tapped || summoningSick(b.ev, b.chars, iid))) return null;
  if (a.costs.some((x) => x.kind === 'pay_life' && (typeof x.amount !== 'number' || x.amount >= b.view.players[b.seat].life - 5))) return null;
  const mana = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
  if (/\{X\}/.test(mana) || costProblem(a.costs, b.cx(b.seat, iid)) || !b.timely(iid, { index, face })) return null;
  return b.payAbility(iid, mana);
}

/** What these costs give up (mana apart). */
function costWorth(b: Board, costs: Cost[], source: string): number {
  return costs.reduce((n, c) => {
    if (c.kind === 'sacrifice') {
      if (c.what.quantifier === 'this') return n + leftover(b, source) - b.deathGain(source);
      const fodder = fitting({ ...c.what, controller: 'you' }, b.cx(b.seat, source)).map((i) => leftover(b, i)).sort((x, y) => x - y);
      return n + (fodder[0] ?? 0);
    }
    if (c.kind === 'pay_life') return n + (typeof c.amount === 'number' ? lifeLoss(b.view.players[b.seat].life, c.amount) : 3);
    if (c.kind === 'discard') return n + 3;
    return n;
  }, 0);
}

/** What a permanent still has to give, now that it is in play (what it did when it entered is done): its body, half its cost when it has abilities left, mana. */
export function leftover(b: Board, iid: string): number {
  const c = b.view.cards[iid], ch = b.chars(iid);
  if (!c) return 0;
  if (land(b, iid) && !creature(b, iid)) return 3.5;
  const own = b.now(iid)?.faces[c.faceIndex ?? 0]?.abilities ?? [];
  const lasting = !c.faceDown && own.some((a) => a.kind === 'static' || a.kind === 'activated' || (a.kind === 'triggered' && !((a.event.on === 'enters' || a.event.on === 'dies') && a.event.what.quantifier === 'this')));
  const body = creature(b, iid) ? (ch?.power ?? 0) + (ch?.toughness ?? 0) : 0;
  const v = body + (lasting ? 0.5 * (defManaValue(b.view.defs[c.defId]) ?? 0) : 0) + (c.commander ? 6 : 0);
  return c.isToken ? v * 0.6 : v;
}

const act = (b: Board, o: Option, targets: Record<string, Target[]>): RulesAction => (o.kind === 'cast'
  ? { kind: 'cast', seat: b.seat, iid: o.iid, ...(Object.keys(targets).length && !o.enters ? { targets } : {}), ...(o.modes ? { modes: o.modes } : {}), ...(o.alt ? { info: { alt: o.alt.alt } as never } : {}), ...(o.pay !== 'none' ? { pay: o.pay } : {}) }
  : { kind: 'activate', seat: b.seat, iid: o.iid, index: o.index, face: o.face, ...(Object.keys(targets).length ? { targets } : {}), ...(o.pay !== 'none' ? { pay: o.pay } : {}) });

const slotsOf = (effects: Effect[]) => { try { return targetSlots(effects); } catch { return null; } };

/** Can this option be aimed at that permanent of mine or theirs (by its description, and no shield of its own)? */
function canAim(b: Board, sp: ObjectSpec | undefined, iid: string, source: string): boolean {
  if (!sp || (sp.zone && sp.zone !== 'battlefield') || !fitting(sp, b.cx(b.seat, source)).includes(iid)) return false;
  const k = kws(b, iid);
  if (k.some((x) => /^(shroud|protection from everything)$/i.test(x))) return false;
  if (mineIs(b, iid)) return true;
  if (k.some((x) => /^hexproof$/i.test(x))) return false;
  const colours = b.view.defs[b.view.cards[source]?.defId]?.colors ?? [];
  const NAMES: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
  return !k.some((x) => colours.some((c) => x.toLowerCase() === `protection from ${NAMES[c] ?? c}` || x.toLowerCase() === `hexproof from ${NAMES[c] ?? c}`));
}

// ── Answers to what is on the stack ──

/** What a counterspell gives the other side for it (a token, Treasures, cards), counted for them. */
function gift(effects: Effect[], b: Board): number {
  return flat(effects).reduce((n, e) => {
    if (!/_of_target|^its_controller|^its_owner|^that_player/.test(String((e as { who?: unknown }).who))) return n;
    if (e.kind === 'create_token') { const t = e.token as { power?: unknown; toughness?: unknown }; const pt = Number(t.power) + Number(t.toughness); return n + (amountNow(e.amount, b.cx(b.seat, null)) ?? 1) * (Number.isFinite(pt) ? 0.6 * pt : 1.2); }
    return n + (e.kind === 'draw' ? 3 * (typeof e.amount === 'number' ? e.amount : 1) : e.kind === 'search_library' ? 1.5 : 0);
  }, 0);
}

function counters(b: Board, item: StackItem, o: Outlook, options: Option[]): Play[] {
  if (uncounterable(b.ev, b.behaviourOf, item as never)) return [];
  return options.filter((x) => x.good.has('counter')).flatMap((x): Play[] => {
    const slots = slotsOf(x.effects);
    const sl = slots?.find((y) => y.kind === 'object' && onStack(y.spec ?? null));
    if (!sl?.spec || slots!.some((y) => y !== sl && y.min > 0) || !stackItemFits(b.ev.table, item, sl.spec, b.seat)) return [];
    const e = x.effects[sl.effectIndex];
    // Put back in its owner's hand: it is cast again later.
    // (Exiled: gone, or at least until the permanent that did it leaves.)
    const share = flat([e]).some((y) => y.kind === 'counter_spell') ? 1 : flat([e]).some((y) => y.kind === 'exile') ? 0.9 : o.kills || o.lost.length > 1 ? 0.7 : 0.45;
    const soft = e.kind === 'unless_pays' ? 0.5 : 1;
    // The card is kept for something that matters: that is worth more than any card.
    const gain = o.threat * share * soft - gift(x.effects, b) - x.price - (x.kind === 'cast' ? 1.5 : 0);
    return [{ action: act(b, x, { [sl.slot]: [{ stackId: item.id }] }), gain, why: `counter ${item.source.name} with ${nameOf(b, x.iid)} (it is worth ${o.threat >= LETHAL ? 'the game' : o.threat.toFixed(0)} to stop)`, marks: [`stopped:${item.id}`], ...(x.enters ? { aim: item.id } : {}) }];
  });
}

/** Does this list of effects keep `loss` from happening, used on it (or on all of mine)? */
function saves(effects: Effect[], loss: Loss, item: StackItem | null, b: Board): boolean {
  const kills = loss.how === 'destroy' || loss.how === 'damage';
  return flat(effects).some((e, i, all) => {
    switch (e.kind) {
      case 'grant': return e.keywords.some((k) => (/^indestructible$/i.test(k) && kills) || (/^(hexproof|shroud)$/i.test(k) && loss.aimed) || (/^protection from/i.test(k) && loss.aimed && protects(k, item, b)));
      case 'regenerate': return kills && !loss.noRegenerate;
      case 'phase_out': return true;
      case 'pump': return (loss.how === 'damage' || loss.how === 'shrink') && typeof e.toughness === 'number' && e.toughness > 0 && outlives(b, item, loss.iid, e.toughness);
      case 'exile': case 'bounce': return loss.aimed || (e.kind === 'exile' && all.slice(i + 1).some((x) => x.kind === 'delayed')) || (e.kind === 'bounce' && loss.how !== 'bounce');
      default: return false;
    }
  });
}
function protects(k: string, item: StackItem | null, b: Board): boolean {
  if (/everything|the chosen color|each color/i.test(k)) return true;
  const colours = item?.source.iid ? b.view.defs[b.view.cards[item.source.iid]?.defId]?.colors ?? [] : [];
  const NAMES: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
  return colours.some((c) => k.toLowerCase().includes(NAMES[c] ?? c.toLowerCase()));
}
/** With this much more toughness, is the damage no longer enough? */
function outlives(b: Board, item: StackItem | null, iid: string, more: number): boolean {
  if (!item) return false;
  const n = Math.max(0, ...flat(item.effects).map((e) => (e.kind === 'damage' ? amountNow(e.amount, b.cx(item.controller, item.source.iid)) ?? 99 : e.kind === 'pump' && typeof e.toughness === 'number' ? -e.toughness : 0)));
  return left(b, iid) + more > n;
}

function protections(b: Board, item: StackItem, o: Outlook, options: Option[]): Play[] {
  const out: Play[] = [];
  const aimedOnce = Object.values(item.targets).flat().length === 1;
  for (const x of options) {
    if (!x.good.has('protect') && !x.good.has('trick') && !x.good.has('fog')) continue;
    // Me: a shield for the player, or a prevention of this damage.
    const me = flat(x.effects).some((e) => (e.kind === 'grant_player' && e.who === 'you') || (e.kind === 'prevent_damage' && !e.combatOnly && (e.to === undefined || e.to === 'you'))) && o.life > 0;
    const forMe = me ? (o.kills ? LETHAL : lifeLoss(b.view.players[b.seat].life, o.life)) : 0;
    const slots = (slotsOf(x.effects) ?? []).filter((sl) => sl.min > 0 || sl.kind === 'object');
    const reachAll = flat(x.effects).some((e) => ALL.has(spec((e as { what?: unknown }).what)?.quantifier ?? ''));
    const mass = (l: Loss) => flat(x.effects).some((e) => { const w = spec((e as { what?: unknown }).what); return !!w && ALL.has(w.quantifier) && w.controller !== 'opponent' && fitting(w, b.cx(b.seat, x.iid)).includes(l.iid) && saves([e], l, item, b); });
    if (!slots.length) {
      const kept = reachAll ? o.lost.filter(mass) : [];
      // Everything of mine out of the game for a turn, or the whole turn's life frozen: only for a lot.
      const dear = flat(x.effects).some((e) => e.kind === 'phase_out') ? 5 : 0;
      const gain = kept.reduce((n, l) => n + l.v, 0) + forMe - x.price - dear;
      if (kept.length || forMe) out.push({ action: act(b, x, {}), gain, why: `${nameOf(b, x.iid)} in response to ${item.source.name}: it saves ${kept.map((l) => nameOf(b, l.iid)).join(', ') || 'me'}`, marks: [`saved:${item.id}`] });
      continue;
    }
    if (slots.length !== 1 || slots[0].kind !== 'object') continue;
    const sl = slots[0];
    const worth = [...o.lost].filter((l) => canAim(b, sl.spec, l.iid, x.iid) && saves(x.effects, l, item, b)).sort((p, q) => q.v - p.v);
    if (!worth.length) continue;
    const picks = worth.slice(0, Math.max(1, sl.max));
    // 601.2c: "two target permanents" takes two: not with only one of them worth saving.
    if (picks.length < sl.min) continue;
    // Its only target gone, all of it does nothing (608.2b).
    const fizzles = aimedOnce && picks[0].aimed && flat(x.effects).some((e) => e.kind === 'phase_out' || e.kind === 'exile' || e.kind === 'bounce' || (e.kind === 'grant' && e.keywords.some((k) => !/^indestructible$/i.test(k) && SHIELDS.test(k))));
    const tempo = flat(x.effects).some((e) => e.kind === 'bounce') ? 0.5 : 1;
    const gain = picks.reduce((n, l) => n + l.v * tempo, 0) + (fizzles ? Math.max(0, o.brings) : 0) - x.price;
    out.push({ action: act(b, x, { [sl.slot]: picks.map((l) => ({ iid: l.iid })) }), gain, why: `${nameOf(b, x.iid)} on ${picks.map((l) => nameOf(b, l.iid)).join(', ')} in response to ${item.source.name}`, marks: [`saved:${item.id}`] });
  }
  return out;
}

/** The best new target of a spell or ability for me, among these ids ("p1" is a player), and what moving it there is worth. */
export function bestNewTarget(b: Board, item: StackItem, among: string[]): { id: string; gain: number } | null {
  const scored = among.map((id) => {
    const t: Target = /^p\d+$/.test(id) ? { seat: Number(id.slice(1)) } : b.s.stack.items.some((x) => x.id === id) ? { stackId: id } : { iid: id };
    const slot = Object.keys(item.targets).find((k) => item.targets[k].length) ?? 't0';
    const o = outlook(b, { ...item, targets: { ...item.targets, [slot]: [t] } });
    return { id, gain: -o.threat };
  }).sort((x, y) => y.gain - x.gain);
  return scored[0] ?? null;
}

function redirects(b: Board, item: StackItem, o: Outlook, options: Option[]): Play[] {
  const aimed = Object.values(item.targets).flat();
  if (aimed.length !== 1 || !('iid' in aimed[0] || 'seat' in aimed[0])) return [];
  const slot = slotsOf(item.effects)?.find((x) => item.targets[x.slot]?.length);
  if (!slot) return [];
  const now = 'iid' in aimed[0] ? aimed[0].iid : `p${aimed[0].seat}`;
  const cx = b.cx(b.seat, item.source.iid);
  const pool = [...(slot.kind !== 'object' || slot.spec?.orPlayer ? b.view.players.filter((p) => !p.lost).map((p) => `p${p.seat}`) : []),
    ...(slot.spec ? fitting(slot.spec, cx) : slot.kind !== 'player' ? field(b).filter((i) => creature(b, i)) : [])]
    .filter((id) => id !== now && (/^p/.test(id) || !kws(b, id).some((k) => /^(shroud|hexproof|protection from everything)$/i.test(k)) || false));
  const best = pool.length ? bestNewTarget(b, item, pool) : null;
  if (!best) return [];
  return options.filter((x) => x.good.has('redirect')).flatMap((x): Play[] => {
    const sl = slotsOf(x.effects)?.[0];
    if (!sl?.spec || !stackItemFits(b.ev.table, item, sl.spec, b.seat)) return [];
    return [{ action: act(b, x, { [sl.slot]: [{ stackId: item.id }] }), gain: o.threat + Math.max(-10, best.gain) - x.price, why: `turn ${item.source.name} away with ${nameOf(b, x.iid)}: at ${/^p\d+$/.test(best.id) ? b.view.players[Number(best.id.slice(1))]?.name : nameOf(b, best.id)}`, marks: [`stopped:${item.id}`] }];
  });
}

/** The outlets it could use now: "sacrifice a creature: …", mana abilities included. */
function outlets(b: Board): { iid: string; index: number; face: number; pay: Exclude<Pay, null>; what: ObjectSpec; effects: Effect[]; mana: boolean; price: number }[] {
  return field(b).filter((i) => mineIs(b, i) && !b.view.cards[i].faceDown).flatMap((iid) => {
    const face = b.view.cards[iid].faceIndex ?? 0;
    return (b.now(iid)?.faces[face]?.abilities ?? []).flatMap((a, index) => {
      if (a.kind !== 'activated') return [];
      const feeds = a.costs.flatMap((x) => (x.kind === 'sacrifice' && x.what.quantifier !== 'this' ? [x.what] : []));
      if (feeds.length !== 1 || (feeds[0].count !== undefined && feeds[0].count !== 1)) return [];
      const pay = usable(b, iid, a, index, face);
      return pay ? [{ iid, index, face, pay, what: feeds[0], effects: a.effects, mana: a.isManaAbility, price: a.costs.some((x) => x.kind === 'tap') && land(b, iid) ? 0.2 : 0 }] : [];
    });
  });
}
/** What an outlet's own effect brings now (mana: nothing on its own, it would only be lost). */
const outletWorth = (b: Board, x: ReturnType<typeof outlets>[number], fed: string) => (x.mana ? 0.1 : Math.max(0, worthOf(powered(x.effects, b.chars(fed)?.power ?? 0), b.cx(b.seat, x.iid)))) - x.price;
/** "Equal to the sacrificed creature's power": that number. */
const powered = (effects: Effect[], p: number): Effect[] => effects.map((e) => { const a = (e as { amount?: { stat?: string } }).amount; return a && typeof a === 'object' && a.stat === 'power' ? ({ ...e, amount: p } as Effect) : e; });

/**
 * What is lost anyway is used first: a creature about to be exiled, stolen or killed goes to a sacrifice outlet (what its
 * death brings still happens, and the spell finds nothing); and when what makes deaths pay (its source) is about to go,
 * the creatures worth less than that are used while it is still there.
 */
function cashIn(b: Board, item: StackItem | null, lost: Loss[]): Play[] {
  // Once a card and turn, and not many in all: one that comes back when it dies would be fed for ever.
  // (Nor with a table full of permanents: what is lost is little, and each death may set off dozens of triggers.)
  if (!lost.length || (b.given.get('fed') ?? 0) >= 12 || field(b).filter((i) => mineIs(b, i)).length > 60) return [];
  const ways = outlets(b);
  if (!ways.length) return [];
  const going = new Map(lost.map((l) => [l.iid, l]));
  // A sweep that kills: what would come back in time for it dies too, and all that die together still see each other die.
  const swept = lost.some((l) => !l.aimed && (l.how === 'destroy' || l.how === 'damage' || l.how === 'shrink'));
  const sources = lost.map((l) => l.iid);
  const out: Play[] = [];
  for (const iid of field(b)) {
    if (!mineIs(b, iid) || b.given.has(`feed:${iid}`)) continue;
    const l = going.get(iid);
    let gain: number;
    if (l) {
      const dies = l.how === 'destroy' || l.how === 'damage' || l.how === 'shrink' || l.how === 'sacrifice';
      if (l.how === 'turn off') continue;
      gain = dies ? (swept && b.deathGain(iid) > 5 ? -9 : 0) : b.deathGain(iid) - (l.how === 'bounce' && !b.view.cards[iid].isToken ? 0.5 * b.value(iid) : 0) + (l.how === 'steal' ? 0.5 * b.value(iid) : 0);
      // What makes the others' deaths pay isn't used before them.
      gain -= lost.reduce((n, x) => n + (x.iid === iid ? 0 : b.deathGain(x.iid, [iid])), 0);
    } else {
      if (swept) continue;
      const pays = b.deathGain(iid, sources.filter((x) => x !== iid));
      if (pays <= 0) continue;
      gain = pays - leftover(b, iid);
    }
    for (const x of ways) {
      if (x.iid === iid || !canFeed(b, x, iid)) continue;
      const g = gain + outletWorth(b, x, iid);
      const what = l ? 'it is lost anyway' : `while ${sources.map((y) => nameOf(b, y)).join(', ')} is still here`;
      out.push({ action: { kind: 'activate', seat: b.seat, iid: x.iid, index: x.index, face: x.face, ...(x.pay !== 'none' ? { pay: x.pay } : {}) }, gain: g, why: `sacrifice ${nameOf(b, iid)} to ${nameOf(b, x.iid)}${item ? ` in response to ${item.source.name}` : ''}: ${what}`, marks: [`feed:${iid}`, 'fed'] });
    }
  }
  return out;
}
const canFeed = (b: Board, x: { what: ObjectSpec; iid: string }, iid: string) => fitting({ ...x.what, controller: 'you' }, b.cx(b.seat, x.iid)).includes(iid) && !(x.what.quantifier === 'another' && x.iid === iid);

/** "If an opponent controls three or more creatures" as it resolves (603.4): fewer of them, and it does nothing. */
function breakCondition(b: Board, item: StackItem, o: Outlook): Play[] {
  const c = item.condition;
  if ((b.given.get('fed') ?? 0) >= 12) return [];
  if (!c || typeof c === 'string' || c.kind !== 'controls' || !c.atLeast || !/opponent/.test(String(c.who)) || o.threat < 6) return [];
  const have = fitting({ ...c.what, controller: 'any' }, b.cx(item.controller, item.source.iid)).filter((i) => mineIs(b, i));
  const need = have.length - c.atLeast + 1;
  if (need < 1) return [];
  const ways = outlets(b);
  const cheap = have.map((i) => ({ i, cost: leftover(b, i) - b.deathGain(i) })).sort((x, y) => x.cost - y.cost).filter((x) => ways.some((w) => canFeed(b, w, x.i))).slice(0, need);
  // (An outlet that taps does it once.)
  const often = ways.some((w) => !(b.now(w.iid)?.faces[w.face]?.abilities[w.index] as { costs?: Cost[] })?.costs?.some((k) => k.kind === 'tap'));
  if (cheap.length < need || (need > 1 && !often)) return [];
  const w = ways.find((x) => canFeed(b, x, cheap[0].i))!;
  return [{ action: { kind: 'activate', seat: b.seat, iid: w.iid, index: w.index, face: w.face, ...(w.pay !== 'none' ? { pay: w.pay } : {}) }, gain: Math.min(40, o.threat) - cheap.reduce((n, x) => n + Math.max(0, x.cost), 0), why: `sacrifice ${nameOf(b, cheap[0].i)}: with fewer than ${c.atLeast} ${item.source.name} does nothing`, marks: [`feed:${cheap[0].i}`, 'fed'] }];
}

/** Removal options with the best thing of theirs each would really take, and what that is worth. */
function removals(b: Board, options: Option[], worth: (iid: string) => number, only?: Set<string>): (Play & { grade: number; prey: number })[] {
  const out: (Play & { grade: number; prey: number })[] = [];
  for (const x of options) {
    if (!x.good.has('remove') || onlyShrinksForTurn(x.effects)) continue;
    const slots = slotsOf(x.effects);
    if (!slots) continue;
    const harm = slots.filter((sl) => polarity(x.effects[sl.effectIndex]) === 'harm' || x.effects[sl.effectIndex].kind === 'fight');
    if (!harm.length || slots.some((sl) => !harm.includes(sl) && sl.min > 0) || harm.length > 1 && x.effects[harm[0].effectIndex].kind !== 'fight') continue;
    const targets: Record<string, Target[]> = {};
    let mineFighter: string | null = null;
    const e = x.effects[harm[0].effectIndex];
    if (e.kind === 'fight') {
      mineFighter = field(b).filter((i) => mineIs(b, i) && canAim(b, harm[0].spec, i, x.iid)).sort((p, q) => (b.chars(q)?.power ?? 0) - (b.chars(p)?.power ?? 0) || left(b, q) - left(b, p))[0] ?? null;
      if (!mineFighter || harm.length !== 2) continue;
      targets[harm[0].slot] = [{ iid: mineFighter }];
    }
    const sl = harm[harm.length - 1];
    const n = flat([e]).reduce((m, y) => (y.kind === 'damage' ? Math.max(m, amountNow(y.amount, b.cx(b.seat, x.iid)) ?? 0) : m), -1);
    const kind = flat([e]).find((y) => polarity(y) === 'harm')?.kind;
    const pool = field(b).filter((i) => !mineIs(b, i) && (!only || only.has(i)) && !b.given.has(`aimed:${i}`) && (sl.spec ? canAim(b, sl.spec, i, x.iid) : canAim(b, { quantifier: 'a', types: ['creature'] }, i, x.iid)) && !b.warded(i, x.mana)).flatMap((i) => {
      const firm = kws(b, i).includes('indestructible');
      if ((kind === 'destroy' || n >= 0 || mineFighter) && firm) return [];
      if (n >= 0 && !(creature(b, i) && left(b, i) <= n)) return [];
      if (mineFighter && !((b.chars(mineFighter)?.power ?? 0) >= left(b, i))) return [];
      const share = kind === 'bounce' ? (b.view.cards[i].isToken ? 1 : 0.5) : 1;
      const back = mineFighter && (b.chars(i)?.power ?? 0) >= left(b, mineFighter) ? leftover(b, mineFighter) : 0;
      return [{ i, w: worth(i) * share - (kind === 'exile' || kind === 'bounce' ? 0 : b.deathGain(i)) - back }];
    }).sort((p, q) => q.w - p.w);
    // (601.2c: one that takes two or more takes that many, the best ones.)
    if (pool.length < Math.max(1, sl.min)) continue;
    targets[sl.slot] = pool.slice(0, Math.max(1, sl.min)).map((y) => ({ iid: y.i }));
    // (Life it costs me: "you lose life equal to its toughness".)
    const own = flat(x.effects).reduce((m, y) => m + (y.kind === 'lose_life' && y.who === 'you' ? (typeof y.amount === 'number' ? y.amount : b.chars(pool[0].i)?.toughness ?? 3) : 0), 0);
    if (own >= b.view.players[b.seat].life) continue;
    out.push({ action: act(b, x, targets), gain: pool[0].w - gift(x.effects, b) - x.price - (own ? lifeLoss(b.view.players[b.seat].life, own) : 0), why: `${nameOf(b, x.iid)} on ${nameOf(b, pool[0].i)}`, marks: x.enters ? [] : [`aimed:${pool[0].i}`], ...(x.enters ? { aim: pool[0].i } : {}), grade: answerGrade(x.effects), prey: pool[0].w });
  }
  return out;
}
/** "-2/-0 until end of turn" and the like: no removal. */
const onlyShrinksForTurn = (effects: Effect[]) => flat(effects).filter((e) => polarity(e) === 'harm').every((e) => e.kind === 'pump' && !(typeof e.toughness === 'number' && e.toughness < 0));

/** An Aura, a pump or a shield for a creature of theirs on the stack: kill the creature now, and both cards are gone. */
function inResponseToHelp(b: Board, item: StackItem, options: Option[]): Play[] {
  const on = new Set(Object.entries(item.targets).flatMap(([slot, ts]) => {
    const e = item.effects[Number(slot.slice(1))];
    const helps = e && (polarity(e) === 'help' || (e.kind === 'attach' && item.source.iid && attachPolarity(b.now(item.source.iid)?.faces[0]?.abilities as never) !== 'harm'));
    return helps ? ts.flatMap((t) => ('iid' in t && b.view.cards[t.iid]?.controller === item.controller ? [t.iid] : [])) : [];
  }));
  if (!on.size) return [];
  const def = item.source.iid ? b.view.defs[b.view.cards[item.source.iid]?.defId] : undefined;
  const card = item.kind === 'spell' ? 2 + 0.5 * (defManaValue(def) ?? 1) : 0;
  // A shield on the way: it can't be aimed at any more afterwards.
  const shield = /"(hexproof|shroud|protection[^"]*)"/i.test(JSON.stringify([item.effects, item.source.iid ? b.now(item.source.iid)?.faces[0]?.abilities : null]));
  return removals(b, options, (i) => b.prey(i) + card, on).map((p) => ({ ...p, gain: p.gain - (shield || card ? 0.5 : 3), why: `${p.why} in response to ${item.source.name}` }));
}

/** The best answer to the opponent's spell or ability on top of the stack (under answers of mine), or null: let it resolve. */
export function respondToStack(b: Board, /** What the item on top does, when it is worked out already. */ known?: Outlook): Play | null {
  const items = b.s.stack.items;
  let k = items.length - 1;
  while (k >= 0 && items[k].controller === b.seat) k--;
  const item = items[k];
  if (!item || item.kind === 'manual') return null;
  const above = items.slice(k + 1);
  // Never against itself: an answer of mine to it is already on the way.
  if (above.some((x) => Object.values(x.targets).flat().some((t) => 'stackId' in t && t.stackId === item.id))) return null;
  if (above.some((x) => x.kind === 'spell')) return null;
  const o = known && !above.length ? known : outlook(b, item);
  const done = (kind: string) => b.given.get(`${kind}:${item.id}`) ?? 0;
  const matters = o.threat > 3 || o.lost.length > 0;
  // (What it could do is worked out only when there is something to answer.)
  const helped = Object.values(item.targets).flat().some((t) => 'iid' in t && b.view.cards[t.iid]?.controller === item.controller);
  const options = above.length || !(matters || helped) ? [] : answersOf(b);
  const plays: Play[] = [];
  if (matters) {
    if (done('stopped') < 2) plays.push(...counters(b, item, o, options).filter((p) => p.gain >= 2), ...redirects(b, item, o, options).filter((p) => p.gain >= 2));
    if (done('saved') < 2) plays.push(...protections(b, item, o, options).filter((p) => p.gain >= 2));
    if (!done('saved') || above.length) plays.push(...cashIn(b, item, o.lost).filter((p) => p.gain >= 0.2));
    plays.push(...breakCondition(b, item, o).filter((p) => p.gain >= 2));
  }
  plays.push(...inResponseToHelp(b, item, options).filter((p) => p.gain >= 2));
  return best(plays);
}

const best = (plays: Play[]): Play | null => plays.sort((x, y) => y.gain - x.gain)[0] ?? null;

// ── Combat ──

/** This combat's fights as they stand, from the attacking side: what it brings them (LETHAL: it kills). */
function fightNow(b: Board, change: { without?: string; as?: (f: Fighter) => Fighter } = {}): { score: number; lethal: boolean; dying: string[]; dmg: number } | null {
  const combat = b.s.overlay.combat;
  if (!combat?.attackers.length) return null;
  const at = combat.attackers[0].defender;
  const attackers = combat.attackers.filter((a) => a.defender === at && a.planeswalker === undefined && b.chars(a.iid));
  const f = (i: string, d: SeatId | null) => (change.as ?? ((x) => x))(b.fighter(i, d));
  let dmg = 0, poison = 0, cmd = false, score = 0;
  const dying: string[] = [];
  for (const a of attackers) {
    if (a.iid === change.without) continue;
    const me = f(a.iid, at);
    const bs = a.blockedBy.filter((x) => b.chars(x) && x !== change.without).map((x) => f(x, null));
    // (Blocked by something that is gone: still blocked, 509.1h; trample goes through.)
    const x = bs.length || !a.blocked ? exchange(me, bs) : { through: me.trample ? me.p : 0, attackerDies: false, blockersDie: [], dealt: 0, back: 0 };
    if (x.attackerDies) { score -= (me.fleeting ? 0.3 : 1) * me.value - (me.onDeath ?? 0); dying.push(a.iid); }
    for (const y of x.blockersDie) { score += y.value - (y.onDeath ?? 0); dying.push(y.id); }
    if (me.infect) poison += x.through; else dmg += x.through;
    if (x.through > 0) { score += me.onHit ?? 0; poison += me.poison ?? 0; if (me.cmd !== undefined && me.cmd + x.through >= 21) cmd = true; }
  }
  const p = b.view.players[at];
  if (!p) return null;
  const lethal = dmg >= p.life || cmd || (poison > 0 && (p.poison ?? 0) + poison >= 10);
  return { score: lethal ? LETHAL : score + (dmg ? lifeLoss(p.life, dmg) : 0) + 1.5 * poison, lethal, dying, dmg };
}

/** After blocks (or no blocks), before damage: what changes this fight for the better, on either side of it. */
export function inCombat(b: Board): Play | null {
  const combat = b.s.overlay.combat;
  if (!combat?.attackers.length || combat.damageSteps) return null;
  const mine = combat.attackingSeat === b.seat;
  const now = fightNow(b);
  if (!now) return null;
  const side = mine ? 1 : -1;
  const plays: Play[] = [];
  const options = answersOf(b);
  const change = (c: Parameters<typeof fightNow>[1]) => { const f = fightNow(b, c)!; return (f.score - now.score) * side; };
  const inFight = [...new Set(combat.attackers.flatMap((a) => [a.iid, ...a.blockedBy]))].filter((i) => b.chars(i));
  for (const x of options) {
    const all = flat(x.effects);
    // A fog (or a shield for the player) when the damage is theirs to deal.
    if (!mine) {
      const shieldMe = all.some((e) => e.kind === 'grant_player' && e.who === 'you' && e.keywords.some((k) => /protection from everything/i.test(k)));
      if (x.good.has('fog') && all.some((e) => e.kind === 'prevent_damage' && e.amount === 'all' && !e.next && !e.noncombatOnly) || shieldMe) {
        if (!b.given.has(`fog:${b.view.turn}`)) plays.push({ action: act(b, x, {}), gain: now.score - x.price - (all.some((e) => e.kind === 'phase_out') ? 5 : 0), why: `${nameOf(b, x.iid)}: this attack would ${now.lethal ? 'kill me' : `deal ${now.dmg}`}`, marks: [`fog:${b.view.turn}`] });
        continue;
      }
    }
    // Tricks and shields for the fight: a pump, a keyword.
    if (x.good.has('trick') || x.good.has('protect')) {
      const slots = slotsOf(x.effects) ?? [];
      const as = (on: (i: string) => boolean) => (f: Fighter): Fighter => (on(f.id) ? all.reduce((y, e) => boosted(y, e, b, x.iid), { ...f }) : f);
      if (!slots.length) {
        const w = all.map((e) => spec((e as { what?: unknown }).what)).find((o) => o && ALL.has(o.quantifier));
        if (!w || b.given.has(`trick:${b.view.turn}:${x.iid}`)) continue;
        const reached = new Set(fitting(w, b.cx(b.seat, x.iid)));
        plays.push({ action: act(b, x, {}), gain: change({ as: as((i) => reached.has(i)) }) - x.price, why: `${nameOf(b, x.iid)} wins the fight`, marks: [`trick:${b.view.turn}:${x.iid}`] });
      } else if (slots.length === 1 && slots[0].kind === 'object' && slots[0].min <= 1) {
        for (const i of inFight) {
          if (!mineIs(b, i) || b.given.has(`trick:${b.view.turn}:${i}`) || !canAim(b, slots[0].spec, i, x.iid)) continue;
          plays.push({ action: act(b, x, { [slots[0].slot]: [{ iid: i }] }), gain: change({ as: as((k) => k === i) }) - x.price, why: `${nameOf(b, x.iid)} on ${nameOf(b, i)}: it wins the fight`, marks: [`trick:${b.view.turn}:${i}`] });
        }
      }
    }
  }
  // Removal on a creature in the fight: what it is worth, and what the fight is worth without it.
  const theirs = new Set(inFight.filter((i) => !mineIs(b, i)));
  if (theirs.size) plays.push(...removals(b, options, (i) => (now.dying.includes(i) ? 0 : b.prey(i)) + change({ without: i }) - (now.dying.includes(i) ? 3 : 0), theirs).map((p) => ({ ...p, why: `${p.why} in combat` })));
  const out = plays.filter((p) => p.gain >= 2.5);
  // Creatures of mine that die in this fight without taking anything with them are used first (a blocked attacker stays blocked).
  const doomed = now.dying.filter((i) => mineIs(b, i));
  if (doomed.length && !out.length) out.push(...cashIn(b, null, doomed.filter((i) => change({ without: i }) >= -0.1 - b.value(i)  && uselessIn(b, i)).map((iid) => ({ iid, how: 'damage' as const, v: b.value(iid), aimed: true }))).filter((p) => p.gain >= 0.6 && p.marks.some((m) => m.startsWith('feed:') && doomed.includes(m.slice(5)))));
  return best(out);
}

/** Its own fight kills nothing (so it loses nothing by leaving), and no trampler gets past because it left. */
function uselessIn(b: Board, iid: string): boolean {
  const combat = b.s.overlay.combat!;
  const pair = combat.attackers.find((a) => a.iid === iid || a.blockedBy.includes(iid));
  if (!pair) return false;
  const x = exchange(b.fighter(pair.iid, pair.defender), pair.blockedBy.filter((i) => b.chars(i)).map((i) => b.fighter(i, null)));
  return pair.iid === iid ? !x.blockersDie.length && !x.through : !x.attackerDies && !kws(b, pair.iid).includes('trample');
}

/** A fighter with one of these effects on it. */
function boosted(f: Fighter, e: Effect, b: Board, source: string): Fighter {
  if (e.kind === 'pump') return { ...f, p: f.p + (amountNow(e.power, b.cx(b.seat, source)) ?? 0), t: f.t + (amountNow(e.toughness, b.cx(b.seat, source)) ?? 0) };
  if (e.kind === 'add_counters' && /^\+1\/\+1$/.test(e.counter)) { const n = amountNow(e.amount, b.cx(b.seat, source)) ?? 1; return { ...f, p: f.p + n, t: f.t + n }; }
  if (e.kind !== 'grant') return f;
  const has = (k: string) => e.keywords.some((x) => x.toLowerCase() === k);
  return { ...f, first: f.first || has('first strike'), double: f.double || has('double strike'), deathtouch: f.deathtouch || has('deathtouch'), lifelink: f.lifelink || has('lifelink'), trample: f.trample || has('trample'), indestructible: f.indestructible || has('indestructible') };
}

/** Attacked, before blocks: a creature with flash whose block makes this combat clearly better (or is all that keeps it alive). */
export function ambush(b: Board): Play | null {
  const combat = b.s.overlay.combat;
  if (!combat?.attackers.length || combat.attackingSeat === b.seat) return null;
  const me = b.view.players[b.seat];
  const flash = me.zones.hand.filter((i) => { const d = b.view.defs[b.view.cards[i]?.defId]; return d && /\bCreature\b/.test(front(d.typeLine)) && !/\{X\}/.test(d.manaCost ?? '') && !b.spent(`cast:${i}`) && hasFlash(b.ev, b.behaviourOf, b.seat, i); });
  if (!flash.length) return null;
  const swinging = combat.attackers.filter((a) => a.defender === b.seat && b.chars(a.iid)).map((a) => b.fighter(a.iid, b.seat));
  if (!swinging.length) return null;
  const foe = b.view.cards[swinging[0].id].controller;
  const home = field(b).filter((i) => mineIs(b, i) && creature(b, i) && !b.view.cards[i].tapped).map((i) => b.fighter(i, foe));
  const run = (extra: Fighter[]) => bestBlocks(swinging, [...home, ...extra], { life: me.life, poison: me.poison }, { life: b.view.players[foe]?.life ?? 40 }, (x, a) => (x.fleeting === undefined && flash.includes(x.id) ? !kws(b, a.id).some((k) => /^(flying|shadow|unblockable|fear|intimidate|horsemanship)$/i.test(k)) || (kws(b, a.id).includes('flying') && has(b, x.id, /^(flying|reach)$/i)) : b.canBlock(x.id, a.id)));
  const without = run([]).score;
  const plays = flash.flatMap((i): Play[] => {
    const pay = b.payFor(i);
    if (pay === null || !b.timely(i)) return [];
    const d = b.view.defs[b.view.cards[i].defId];
    const f: Fighter = { id: i, p: Number(d.power) || 0, t: Number(d.toughness) || 0, value: (defManaValue(d) ?? 0) + (Number(d.power) || 0) + (Number(d.toughness) || 0), deathtouch: has(b, i, /^deathtouch$/i), first: has(b, i, /^first strike$/i), double: has(b, i, /^double strike$/i), lifelink: has(b, i, /^lifelink$/i), indestructible: has(b, i, /^indestructible$/i) };
    const gain = without - run([f]).score;
    return [{ action: { kind: 'cast', seat: b.seat, iid: i, ...(pay !== 'none' ? { pay } : {}) }, gain, why: `${nameOf(b, i)} with flash, to block`, marks: [] }];
  });
  return best(plays.filter((p) => p.gain >= 2));
}
const has = (b: Board, iid: string, k: RegExp) => (b.behaviourOf(b.view.cards[iid].defId)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'keyword' && k.test(a.name));

/** The opponent's end step: removal that is worth its card now (the mana comes back before I need it). */
export function atEndStep(b: Board): Play | null {
  const me = b.view.players[b.seat];
  const eager = me.zones.hand.length >= 6 ? 2 : 4;
  // (A spell that takes anything is kept for something that matters, as in its own turn: badRemoval in player.ts.)
  const least = me.life <= 12 ? 5 : me.zones.hand.length >= 7 ? 7 : 9;
  return best(removals(b, answersOf(b).filter((x) => !x.good.has('counter')), (i) => (land(b, i) && !creature(b, i) ? 0 : b.prey(i))).filter((p) => (p.action.kind === 'cast' && b.waited?.has(p.action.iid) && p.gain >= 1) || p.gain >= eager && (p.grade < 2.5 || p.action.kind !== 'cast' || p.prey >= least)).map((p) => ({ ...p, why: `${p.why} at the end of their turn` })));
}
