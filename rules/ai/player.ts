/**
 * The built-in computer opponent: picks among the actions the rules engine offers, the way the
 * phone's own rules hook does (hooks/useRulesEngine.ts): Play land, Cast / Activate with the pay
 * step done by the engine (sources suggested by `suggestSources`, then the pool pays), Pass, and
 * an answer to every question. Grown from the judge simulation's player
 * (rules/scripts/judge-sim/player.ts), made deterministic and weighted (weights.ts).
 *
 * It sees only what its seat sees (`viewFor(state, seat)`), never the other hands or the library
 * order. It plays sound basics, not clever ones:
 *   - a land each turn (one that adds a colour it lacks first);
 *   - spells on curve: the highest-impact card it can pay for, the commander and ramp first;
 *     removal at the opponents' best permanent; a board wipe only when well behind;
 *   - no tricks held up: it doesn't respond to spells (the engine's auto-pass passes for it);
 *   - attacks that are lethal or favourable, keeping blockers home when the swing back would kill;
 *   - blocks that prevent lethal, survive, or trade well;
 *   - targets by threat: the most valuable permanent, the player with the lowest life;
 *   - abilities the engine can't read (left by hand) are never used;
 *   - nothing is paid for that would do nothing now (rules/ai/useful.ts): an ability, a spell, a "you may" or
 *     an "unless you pay" whose every effect has nothing to act on;
 *   - a land that taps for mana uses its other {T} abilities only once nothing is left to cast (see withPriority).
 * Every question gets a legal answer; the driver falls back to the engine's plain answer if not.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import type { SeatId, TableState } from '@/game/types';
import { isPlaceholder } from '@/game/view';
import { charsFor, summoningSick, type CharsOf } from '@/rules/engine/characteristics';
import { blockRestriction, combatDamageOf } from '@/rules/engine/combat';
import { altCosts } from '@/rules/engine/altCosts';
import { spellCost } from '@/rules/engine/costs';
import { activationProblem, landsLeft, timingProblem } from '@/rules/engine/timing';
import { exiledWithGrant } from '@/rules/engine/restrictions';
import { toxicValue } from '@/rules/engine/keywordAbilities';
import { costTotal, manaFromEffects, parseCost, payFromPool, poolTotal, sourcesCover, suggestSources, type ManaKey, type ManaSource } from '@/rules/engine/mana';
import { targetCheck, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { abilityMana, manaYields, yieldColours } from '@/rules/engine/manaBoost';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { targetSlots, type Answer, type Question } from '@/rules/stack/resolve';
import type { Opponent, Rng, Weights } from './types';
import { NORMAL } from './weights';
import { faceUpCost } from '@/rules/engine/faceDown';
import { pickWithinTotal } from '@/rules/engine/sandbox';
import { normName, type GamePlan, type TargetKind } from './plan';
import { turnMeta } from '@/rules/state/overlay';
import { attachPolarity, costProblem, ownLifeLoss, polarity, targetSideProblem, usefulNow, type UsefulCtx } from './useful';
import type { Cost } from '@/rules/behaviour/types';

/** Alternative costs that cast a card from its owner's graveyard. */
const FROM_YARD = new Set(['flashback', 'escape', 'retrace', 'disturb', 'jump-start']);

const HARMFUL = new Set(['destroy', 'exile', 'damage', 'bounce', 'counter_spell', 'tap', 'gain_control', 'sacrifice', 'remove_counters', 'lose_life', 'discard', 'mill', 'phase_out']);

const frontType = (tl: string | null | undefined) => (tl ?? '').split(' — ')[0];
const isLandLine = (tl: string | null | undefined) => /\bLand\b/.test(frontType(tl));

export function snapOf(view: TableState): RulesSnapshot | null {
  const r = view.rules as unknown as RulesSnapshot | undefined;
  return r && r.v === 1 ? r : null;
}

/** The view with other players' hidden cards (placeholder ids) left out of their zones: the engine helpers can't read placeholders. */
export function withoutPlaceholders(view: TableState): TableState {
  if (!view.players.some((p) => Object.values(p.zones).some((z) => z.some(isPlaceholder)))) return view;
  return { ...view, players: view.players.map((p) => ({ ...p, zones: Object.fromEntries(Object.entries(p.zones).map(([k, z]) => [k, z.filter((i) => !isPlaceholder(i))])) as typeof p.zones })) };
}

/** Anything the engine can't read in these abilities or effects: the opponent leaves such cards alone. */
export function hasUnread(x: unknown): boolean {
  return JSON.stringify(x ?? null).includes('"unparsed"');
}

/** Does a spell need a spell or ability on the stack as a target (a required target slot that can only be one)? */
export function needsStackTarget(effects: Effect[]): boolean {
  const stacky = (sp: unknown): boolean => {
    const o = sp as { noun?: string; anyOf?: unknown[] } | undefined;
    if (!o) return false;
    if (o.anyOf?.length) return o.anyOf.every(stacky);
    return o.noun === 'spell' || o.noun === 'ability' || o.noun === 'spell_or_ability';
  };
  try { return targetSlots(effects).some((t) => t.kind === 'object' && (t.min ?? 1) > 0 && stacky(t.spec)); } catch { return false; }
}

/** The refusal key of an action (what not to try again this turn). */
export function refusalKey(a: RulesAction): string {
  return a.kind === 'cast' ? `cast:${a.iid}` : a.kind === 'activate' ? `act:${a.iid}:${a.index}` : a.kind === 'play_land' ? `land:${a.iid}` : a.kind;
}

export interface AiOptions {
  weights?: Weights;
  /** LABS "Smart AI": the deck's game plan (plan.ts), already checked against the deck. */
  plan?: GamePlan | null;
  /** Only used when `weights.randomness` or `weights.skipDevelop` is above 0, and for die rolls. */
  rng?: Rng;
}


/** "Search for a card …; this becomes a copy of that card" (Scion of the Ur-Dragon): a search followed by a copy of what was found. */
export function copiesFound(effects: unknown): boolean {
  const j = JSON.stringify(effects ?? []);
  return j.includes('"search_library"') && /"copyOf":\{"quantifier":"that"/.test(j);
}

export class AiPlayer implements Opponent {
  readonly weights: Weights;
  private readonly rng: Rng;
  /** Blocks planned when the block question came (blocker → attacker), for "blocks which attacker?". */
  private plannedBlocks = new Map<string, string>();
  /** Cards and abilities the engine refused this turn: not tried again until next turn. */
  private refused = new Set<string>();
  /** Abilities already activated this turn (once each, so nothing loops). */
  private activated = new Set<string>();
  private turnSeen = -1;
  /** Decisions in the current priority window, against the cap. */
  private windowKey = '';
  private windowCount = 0;
  /** This turn's draw on "skip developing" (easy level). */
  private skipThisTurn = false;
  private lastWhy = '';
  private pendingX = 0;
  /** The creature it chose to give up to a Birthing Pod-style ability it just activated (picked when the cost asks). */
  private podSac: string | null = null;

  readonly plan: GamePlan | null;
  constructor(readonly seat: SeatId, readonly behaviourOf: BehaviourOf, opts: AiOptions = {}) {
    const w = opts.weights ?? NORMAL;
    this.plan = opts.plan ?? null;
    // The plan's attack posture moves the combat dials (the rest of the weights stay).
    const posture = this.plan?.attack;
    this.weights = posture === 'aggressive' ? { ...w, tradeRatio: w.tradeRatio * 1.5, safetyLife: 0, chumpLife: Math.max(2, w.chumpLife - 2) }
      : posture === 'defensive' ? { ...w, tradeRatio: w.tradeRatio * 0.7, safetyLife: w.safetyLife + 6, chumpLife: w.chumpLife + 2 }
      : w;
    this.rng = opts.rng ?? Math.random;
  }

  // ── The plan (Smart AI): lookups by card name ──

  private cardName(view: TableState, iid: string) { return view.defs[view.cards[iid]?.defId]?.name ?? ''; }
  private planCard(view: TableState, iid: string) {
    const n = normName(this.cardName(view, iid));
    return this.plan?.cards.find((c) => normName(c.name) === n) ?? null;
  }
  private planRules(view: TableState, iid: string, kind: 'cast_before' | 'only_with' | 'hold_for_response') {
    const n = normName(this.cardName(view, iid));
    return (this.plan?.rules ?? []).filter((r) => r.kind === kind && normName(r.card) === n);
  }
  /** A face-up permanent with this name under my control. */
  private haveOut(view: TableState, name: string) {
    const n = normName(name);
    return view.players.flatMap((p) => p.zones.battlefield).some((i) => view.cards[i]?.controller === this.seat && !view.cards[i]?.faceDown && normName(this.cardName(view, i)) === n);
  }
  /** The plan's way to cast this card that it can use now (its "needs" card out), or null. */
  private planWay(view: TableState, iid: string, way: string) {
    const n = normName(this.cardName(view, iid));
    return (this.plan?.ways ?? []).find((w) => w.way === way && normName(w.card) === n && (!w.needs || this.haveOut(view, w.needs))) ?? null;
  }
  /** Score from the plan for casting this card now (0 without a plan); null: the plan says not now. */
  private planScore(view: TableState, iid: string): number | null {
    if (!this.plan) return 0;
    // Held for a response: never cast on its own turn.
    if (this.planRules(view, iid, 'hold_for_response').length) return null;
    // "Do not cast A unless B is on the battlefield".
    if (this.planRules(view, iid, 'only_with').some((r) => r.other && !this.haveOut(view, r.other))) return null;
    const pc = this.planCard(view, iid);
    let score = pc ? (pc.priority - 5) * 2 : 0;
    // "Cast X before Y": this card waits while an X that comes first is still in hand.
    const me = view.players[this.seat];
    const waitsFor = (this.plan.rules ?? []).filter((r) => r.kind === 'cast_before' && r.other && normName(r.other) === normName(this.cardName(view, iid)));
    if (waitsFor.some((r) => me.zones.hand.some((h) => normName(this.cardName(view, h)) === normName(r.card)) && !this.haveOut(view, r.card))) score -= 12;
    // …and the card that comes first gets a push.
    if (this.planRules(view, iid, 'cast_before').length) score += 3;
    return score;
  }
  /** Extra worth as a removal target, by the plan's order of what to remove first. */
  private targetBonus(view: TableState, chars: CharsOf, iid: string): number {
    const order = this.plan?.targets ?? [];
    if (!order.length) return 0;
    const c = view.cards[iid];
    const tl = chars(iid)?.typeLine ?? view.defs[c?.defId ?? '']?.typeLine ?? '';
    const kinds: TargetKind[] = [];
    if (c?.commander) kinds.push('commander');
    for (const k of ['creature', 'planeswalker', 'artifact', 'enchantment', 'land'] as const) if (new RegExp(`\\b${k}\\b`, 'i').test(tl)) kinds.push(k);
    const best = Math.min(...kinds.map((k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; }));
    return best === 99 ? 0 : (order.length - best) * 3;
  }

  get why() { return this.lastWhy; }

  noteRefusal(key: string, turn: number) {
    this.newTurn(turn);
    // A question dropped mid-cast: the cast (or activation) that asked it is what failed.
    if (key === 'cancelled') { if (this.lastTry) this.refused.add(this.lastTry); return; }
    this.refused.add(key);
  }
  /** The last cast or activation it chose (a dropped question takes it back). */
  private lastTry = '';

  private newTurn(turn: number) {
    if (turn === this.turnSeen) return;
    this.turnSeen = turn;
    this.refused.clear();
    this.activated.clear();
    this.skipThisTurn = this.weights.skipDevelop > 0 && this.rng() < this.weights.skipDevelop;
  }

  /** A small random nudge, only when the weights ask for one. */
  private jitter(scale: number) {
    return this.weights.randomness > 0 ? this.rng() * scale * this.weights.randomness * 10 : 0;
  }

  /** Worked out once per table seen (deciding asks the same things many times). */
  private memo: { view: TableState; ev: EngineView; chars?: CharsOf; dmg?: (iid: string) => number; sources: Map<string, ManaSource[]>; specific?: Map<string, ManaSource[]>; blocks?: Map<string, boolean> } | null = null;
  private memoFor(view: TableState) {
    if (this.memo?.view !== view) this.memo = { view, ev: { table: withoutPlaceholders(view), overlay: snapOf(view)!.overlay }, sources: new Map() };
    return this.memo;
  }

  private ev(view: TableState): EngineView {
    return this.memoFor(view).ev;
  }

  private charsOf(view: TableState): CharsOf {
    const m = this.memoFor(view);
    return (m.chars ??= charsFor(m.ev, this.behaviourOf));
  }

  /**
   * The combat damage each creature would deal, as the engine's damage step works it out (its
   * toughness under Arcades, Doran or High Alert; none under "assigns no combat damage"): the
   * computer's combat maths never read printed power or a keyword for it.
   */
  private combatMaths(view: TableState): (iid: string) => number {
    const m = this.memoFor(view);
    return (m.dmg ??= combatDamageOf(m.ev, this.behaviourOf, this.charsOf(view)));
  }

  private nameOf(view: TableState, iid: string) {
    return view.defs[view.cards[iid]?.defId]?.name ?? (isPlaceholder(iid) ? 'a hidden card' : iid);
  }

  private bOf(view: TableState, iid: string): CardBehaviour | null {
    const c = view.cards[iid];
    return c ? this.behaviourOf(c.copyOf ?? c.defId) : null;
  }

  /** How much a permanent matters (to kill theirs, or to keep ours). */
  value(view: TableState, chars: CharsOf, iid: string): number {
    const c = view.cards[iid];
    if (!c) return 0;
    const ch = chars(iid);
    const def = view.defs[c.defId];
    let v = def?.manaValue ?? 0;
    if (/\bCreature\b/.test(ch?.typeLine ?? def?.typeLine ?? '')) v += (ch?.power ?? 0) + (ch?.toughness ?? 0);
    if (isLandLine(def?.typeLine)) v = 0.5;
    if (c.isToken) v *= 0.6;
    if (c.commander) v += 8;
    return v;
  }

  // ── Mana: the phone's pay step (useRulesEngine.manaSources / castOrActivate) ──

  manaSources(view: TableState, exclude?: string): ManaSource[] {
    const m = this.memoFor(view);
    const hit = m.sources.get(exclude ?? '');
    if (hit) return hit;
    const ev = m.ev;
    const chars = this.charsOf(view);
    const out: ManaSource[] = [];
    m.sources.set(exclude ?? '', out);
    m.specific ??= new Map();
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || c.tapped || iid === exclude || c.faceDown) continue;
      if (summoningSick(ev, chars, iid)) continue;
      // A land it made a creature this turn is kept to attack: never tapped for mana.
      if (isLandLine(view.defs[c.defId]?.typeLine) && !/\bCreature\b/.test(view.defs[c.defId]?.typeLine ?? '') && this.isCreature(chars, iid)) continue;
      const b = this.behaviourOf(c.copyOf ?? c.defId);
      // Every {T} mana ability of the permanent (a painland's {C} and its coloured one, a talisman's): one source
      // for the permanent, making any of their colours; the pay step then picks the harmless ability that will do.
      const mine: ManaSource[] = [];
      (b?.faces[c.faceIndex]?.abilities ?? []).forEach((a, index) => {
        if (a.kind !== 'activated' || !a.isManaAbility || !a.costs.some((x) => x.kind === 'tap')) return;
        if (a.costs.some((x) => x.kind !== 'tap' && !(x.kind === 'sacrifice' && x.what.quantifier === 'this'))) return;
        if (activationProblem(ev, this.behaviourOf, this.seat, iid, c.faceIndex, index, a, b?.name)) return;
        const makes = abilityMana(ev, this.behaviourOf, this.seat, iid, a.effects);
        if (!makes || !poolTotal(makes)) return;
        const tl = view.defs[c.defId]?.typeLine ?? '';
        const options = yieldColours(manaYields(ev, this.behaviourOf, this.seat, iid, a.effects));
        // A land with a {T} ability of its own besides mana (a utility land) is tapped for mana after the plain lands.
        const utility = /\bLand\b/.test(tl) && this.hasTapUtility(b, c.faceIndex);
        const harmless = a.effects.every((e) => e.kind === 'add_mana');
        mine.push({ iid, index, makes, ...(options.length ? { options } : {}), rank: (/\bLand\b/.test(tl) ? (utility ? 0.5 : 0) : c.isToken || a.costs.some((x) => x.kind === 'sacrifice') ? 2 : 1) + (harmless ? 0 : 0.25) });
      });
      if (!mine.length) continue;
      mine.sort((x, y) => x.rank - y.rank || x.index - y.index);
      m.specific!.set(iid, mine);
      if (mine.length === 1 || !mine.every((x) => poolTotal(x.makes) === 1)) { out.push([...mine].sort((x, y) => poolTotal(y.makes) - poolTotal(x.makes) || x.rank - y.rank)[0]); continue; }
      const colours = [...new Set(mine.flatMap((x) => (x.options?.length ? x.options : (Object.keys(x.makes) as ManaKey[]).filter((k) => k !== 'any'))))];
      out.push(colours.length <= 1 ? mine[0] : { iid, index: mine[0].index, makes: { any: 1 }, options: colours, rank: mine[0].rank });
    }
    return out;
  }

  /**
   * For each permanent the payment taps, the mana ability to use: the first that still pays the cost with the others
   * (harmless before one that deals damage, as `manaSources` ordered them).
   */
  private whichAbility(view: TableState, pool: Parameters<typeof suggestSources>[0], parts: Parameters<typeof suggestSources>[1], got: ManaSource[]): { iid: string; index: number }[] {
    const spec = this.memoFor(view).specific;
    const chosen = [...got];
    for (let i = 0; i < chosen.length; i++) {
      const alts = spec?.get(chosen[i].iid);
      if (!alts || alts.length < 2) continue;
      const fit = alts.find((a) => sourcesCover(pool, parts, chosen.map((x, j) => (j === i ? a : x))));
      if (fit) chosen[i] = fit;
    }
    return chosen.map((g) => ({ iid: g.iid, index: g.index }));
  }

  /** The payment for casting `iid`: sources to tap, null when it can't be paid, 'none' when nothing is to pay. */
  payFor(view: TableState, iid: string, x = 0, alt?: { mana: string; label: string; alt?: string }): { sources: { iid: string; index: number }[] } | 'none' | null {
    const s = snapOf(view)!;
    const sc = spellCost(this.ev(view), this.behaviourOf, this.seat, iid, x, alt ?? null);
    if (!sc || !costTotal(sc.parts)) return 'none';
    if (payFromPool(s.pool?.[String(this.seat)], sc.parts)) return 'none';
    const got = suggestSources(s.pool?.[String(this.seat)], sc.parts, this.manaSources(view));
    return got ? { sources: this.whichAbility(view, s.pool?.[String(this.seat)], sc.parts, got) } : null;
  }

  payForAbility(view: TableState, iid: string, mana: string, x = 0): { sources: { iid: string; index: number }[] } | 'none' | null {
    const s = snapOf(view)!;
    const parts = parseCost(mana, x);
    if (!costTotal(parts) || payFromPool(s.pool?.[String(this.seat)], parts)) return 'none';
    const got = suggestSources(s.pool?.[String(this.seat)], parts, this.manaSources(view, iid));
    return got ? { sources: this.whichAbility(view, s.pool?.[String(this.seat)], parts, got) } : null;
  }

  // ── Deciding ──

  decide(view: TableState): RulesAction | null {
    const s = snapOf(view);
    if (!s) return null;
    this.newTurn(view.turn);
    if (s.pending) {
      if (s.pending.seat !== this.seat) return null;
      const q = s.private[String(this.seat)]?.question;
      if (!q) { this.lastWhy = 'asked, but no question is shown to me: cancel'; return { kind: 'cancel', seat: this.seat }; }
      return { kind: 'answer', seat: this.seat, answer: this.answer(view, q, s) };
    }
    if (s.stack.priority !== this.seat) return null;
    // The hard cap: this many actions in one priority window and it simply passes.
    const key = `${view.turn}|${view.step}|${s.stack.items.length}`;
    if (key !== this.windowKey) { this.windowKey = key; this.windowCount = 0; }
    if (this.windowCount >= this.weights.maxActionsPerWindow) { this.lastWhy = 'action cap reached: pass'; return { kind: 'pass', seat: this.seat }; }
    const act = this.withPriority(view, s);
    if (act) {
      this.windowCount++;
      if (act.kind === 'cast' || act.kind === 'activate') this.lastTry = refusalKey(act);
      return act;
    }
    this.lastWhy = 'nothing worth doing: pass';
    return { kind: 'pass', seat: this.seat };
  }

  private withPriority(view: TableState, s: RulesSnapshot): RulesAction | null {
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const chars = this.charsOf(view);
    const mine = view.activeSeat === this.seat;
    const main = view.step === 'main1' || view.step === 'main2';
    if (s.stack.items.length) return this.planResponse(view, s); // responses only with a plan's held counterspell
    // Ninjutsu (702.49a): after blocks, swap an unblocked attacker for a better Ninja it can pay for.
    if (mine && (view.step === 'declare_blockers' || view.step === 'combat_damage')) {
      const nj = this.ninjutsu(view, s, chars);
      if (nj) return nj;
    }
    // After blocks on its own turn: an attacker that can become a copy of a card it searches for (Scion of the Ur-Dragon).
    if (mine && view.step === 'declare_blockers') return this.combatCopy(view, s, chars);
    if (!mine || !main) return null;

    // 1. The land drop.
    if (landsLeft(ev, this.behaviourOf, this.seat) > 0) {
      const lands = me.zones.hand.filter((iid) => isLandLine(view.defs[view.cards[iid]?.defId]?.typeLine) && !this.refused.has(`land:${iid}`));
      if (lands.length) {
        const have = new Set(this.manaSources(view).flatMap((m) => Object.keys(m.makes)));
        const pick = lands.find((l) => (this.bOf(view, l)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility && Object.keys(manaFromEffects(a.effects) ?? {}).some((k) => !have.has(k)))) ?? lands[0];
        this.lastWhy = `land drop: ${this.nameOf(view, pick)}`;
        return { kind: 'play_land', seat: this.seat, iid: pick };
      }
      const granted = this.grantedLand(view, s);
      if (granted) return granted;
    }
    // 2. Equip before combat.
    const eq = this.activations(view, s, chars, true);
    if (eq) return eq;
    // 3. Abilities of lands and other noncreature permanents (fetch lands first: mana before spells). A permanent
    //    that taps for mana keeps its other {T} abilities (Oran-Rief's counters) for step 5: its mana may be wanted
    //    for a spell first; once nothing is left to cast, step 5 uses them (main 1 or main 2).
    const early = this.activations(view, s, chars, false, 'noncreature', true);
    if (early) return early;
    // 4. The best spell it can pay for.
    const cast = this.bestCast(view, s, chars);
    if (cast) return cast;
    // 4a. A land or other permanent that makes itself a creature: in main 1 after the spells, when it can attack now
    //     and would (activations' 'animate' pass).
    if (view.step === 'main1') {
      const anim = this.activations(view, s, chars, false, 'animate');
      if (anim) return anim;
    }
    // 4b. With a plan: turn a face-down creature face up when it can pay (any time it has priority, 702.37e).
    const up = this.faceUp(view);
    if (up) return up;
    // 5. Creatures' abilities: those that tap the creature in main 2 only (creatures are kept for combat); the others any main phase.
    const other = this.activations(view, s, chars, false, view.step === 'main2' ? undefined : 'untapped_creatures');
    if (other) return other;
    return null;
  }

  /**
   * Ninjutsu (702.49a): with an unblocked attacker of its own, the computer swaps in a Ninja from its hand (or a
   * commander ninjutsu card from the command zone) when it can pay for it and the Ninja is worth more in this combat:
   * more power, or a combat-damage trigger of its own. It returns its least valuable unblocked attacker, never a
   * commander and never a token worth keeping. Once per card and turn (the activation cap stops loops).
   */
  private ninjaBack: string | null = null;
  private ninjutsu(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const combat = s.overlay.combat;
    const me = view.players[this.seat];
    if (!combat || !me) return null;
    const unblocked = combat.attackers.filter((a) => !a.blocked && view.cards[a.iid]?.controller === this.seat && me.zones.battlefield.includes(a.iid) && !view.cards[a.iid].commander);
    if (!unblocked.length) return null;
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const power = (iid: string) => chars(iid)?.power ?? 0;
    const keep = (iid: string) => this.value(view, chars, iid) + (view.cards[iid].isToken && power(iid) >= 3 ? 4 : 0);
    const back = [...unblocked].sort((a, b) => keep(a.iid) - keep(b.iid))[0];
    let best: { action: RulesAction; gain: number; name: string } | null = null;
    for (const zone of ['hand', 'command'] as const) {
      for (const iid of me.zones[zone]) {
        const c = view.cards[iid];
        if (!c) continue;
        const b = this.bOf(view, iid);
        const abilities = b?.faces[0]?.abilities ?? [];
        const index = abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && (a.zone ?? 'hand') === zone);
        const a = abilities[index];
        if (!a || a.kind !== 'activated') continue;
        const key = `act:${iid}:${index}`;
        if (this.activated.has(key) || this.refused.has(key)) continue;
        if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: 0 })) continue;
        const mana = a.costs.filter((x): x is Extract<typeof x, { kind: 'mana' }> => x.kind === 'mana').map((x) => x.mana).join('');
        const pay = this.payForAbility(view, iid, mana);
        if (pay === null) continue;
        const def = view.defs[c.defId];
        const ninjaPower = Number(def?.power) || 0;
        const onHit = abilities.some((x) => x.kind === 'triggered' && (x.event as { on?: string }).on === 'deals_combat_damage_to_player');
        // Combat damage is about to be (or was just) dealt: a Ninja that comes in after the regular damage deals none.
        if (view.step === 'combat_damage' && !(combat.damageSteps === 1 && combat.struckFirst.length)) continue;
        const gain = ninjaPower - power(back.iid) + (onHit ? 3 : 0) + (zone === 'command' ? 1 : 0);
        if (gain <= 0) continue;
        if (!best || gain > best.gain) best = { action: { kind: 'activate', seat: this.seat, iid, index, face: 0, ...(pay !== 'none' ? { pay } : {}) }, gain, name: def?.name ?? 'a Ninja' };
      }
    }
    if (!best || best.action.kind !== 'activate') return null;
    this.activated.add(`act:${best.action.iid}:${best.action.index}`);
    this.ninjaBack = back.iid;
    this.lastWhy = `ninjutsu: ${best.name} in for ${this.nameOf(view, back.iid)}`;
    return best.action;
  }

  /** A card with ninjutsu, and a creature of its own that can attack this turn (untapped, not summoning sick). */
  private holdForNinjutsu(view: TableState, chars: CharsOf, iid: string, ours: string[]): boolean {
    const ninja = (this.bOf(view, iid)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && (a.zone ?? 'hand') === 'hand');
    if (!ninja) return false;
    const ev = this.ev(view);
    return ours.some((x) => !view.cards[x]?.tapped && !summoningSick(ev, chars, x) && (chars(x)?.power ?? 0) > 0);
  }

  /** The effect by which an ability makes its own source a creature ("becomes a 2/2 creature until end of turn"), or null. */
  private selfAnimation(effects: Effect[]): Extract<Effect, { kind: 'becomes' }> | null {
    const e = effects.find((x): x is Extract<Effect, { kind: 'becomes' }> => x.kind === 'becomes' && x.what.quantifier === 'this'
      && ([...(x.addTypes ?? []), ...(x.setTypes ?? [])].some((t) => /creature/i.test(t)) || x.power !== undefined));
    return e ?? null;
  }

  /**
   * Animate `iid` now? Only when, as the creature it becomes, it can attack this turn (untapped, under my control
   * since the turn began or hasty) and the attack rule would send it: no untapped opposing creature that can block it
   * kills it without dying, and it has power.
   */
  private animateToAttack(view: TableState, chars: CharsOf, iid: string, e: Extract<Effect, { kind: 'becomes' }>): boolean {
    const c = view.cards[iid];
    if (!c || c.tapped || view.activeSeat !== this.seat) return false;
    const ev = this.ev(view);
    if (turnMeta(ev.table, ev.overlay, iid).sick && !(e.keywords ?? []).some((k) => /haste/i.test(k))) return false;
    const p = typeof e.power === 'number' ? e.power : 0, t = typeof e.toughness === 'number' ? e.toughness : 0;
    if (p <= 0) return false;
    const flying = (e.keywords ?? []).some((k) => /flying/i.test(k));
    const blockers = this.opponentsCreatures(view, chars).filter((b) => !view.cards[b]?.tapped && (!flying || this.kw(chars, b, 'flying') || this.kw(chars, b, 'reach')));
    return !blockers.some((b) => (chars(b)?.power ?? 0) >= t && (chars(b)?.toughness ?? 0) > p);
  }

  /** Combat-free damage from these effects, when it is a known number aimed at objects (the most of them). */
  private damageAmount(effects: Effect[]): number | null {
    let n: number | null = null;
    for (const e of effects) if (e.kind === 'damage' && typeof e.amount === 'number' && typeof e.to !== 'string') n = Math.max(n ?? 0, e.amount);
    return n;
  }

  /**
   * Would a damage spell or a fight kill something of theirs? Known damage: some creature of theirs with that much
   * toughness or less (damage marked counted). A fight: one of mine with the power to kill one of theirs. Unknown: yes.
   */
  private killsSomething(view: TableState, chars: CharsOf, effects: Effect[], theirs: string[], ours: string[]): boolean {
    const dmgOn = (i: string) => (snapOf(view)?.overlay.damage?.[i] ?? 0);
    const left = (i: string) => this.T(chars, i) - dmgOn(i);
    const kinds = this.kinds(effects);
    if (kinds.includes('fight')) return ours.some((m) => theirs.some((t) => this.P(chars, m) >= left(t) || this.kw(chars, m, 'deathtouch')));
    const n = this.damageAmount(effects);
    if (n === null) return true;
    const pws = view.players.filter((p) => p.seat !== this.seat).flatMap((p) => p.zones.battlefield).filter((i) => /\bPlaneswalker\b/.test(chars(i)?.typeLine ?? ''));
    return pws.length > 0 || theirs.some((t) => left(t) <= n);
  }

  /** Does one of these effects search a library for a land card (a fetch land, Cultivate)? */
  private findsLand(effects: unknown): boolean {
    let yes = false;
    const walk = (e: unknown) => {
      if (yes || !e || typeof e !== 'object') return;
      if (Array.isArray(e)) { e.forEach(walk); return; }
      const o = e as { kind?: string; what?: { types?: string[]; anyTypes?: string[]; subtypes?: string[] } };
      if (o.kind === 'search_library' && (o.what?.types?.includes('land') || o.what?.anyTypes?.includes('land') || (o.what?.subtypes ?? []).some((t) => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].includes(t)))) { yes = true; return; }
      for (const v of Object.values(e as object)) walk(v);
    };
    walk(effects);
    return yes;
  }

  /** Has this face an activated ability with a {T} cost that isn't a mana ability (a utility land's)? */
  private hasTapUtility(b: CardBehaviour | null, face: number): boolean {
    return (b?.faces[face]?.abilities ?? []).some((a) => a.kind === 'activated' && !a.isManaAbility && a.costs.some((x) => x.kind === 'tap') && (a.zone ?? 'battlefield') === 'battlefield');
  }

  /** Why these effects would do nothing now (rules/ai/useful.ts), seen from `seat`; null when they may do something. */
  private uctx(view: TableState, sourceIid: string | null, costs?: Cost[], seat: SeatId = this.seat): UsefulCtx {
    const m = this.memoFor(view);
    return { view, ev: m.ev, chars: this.charsOf(view), seat, sourceIid, ...(costs ? { costs } : {}) };
  }

  private sideProblem(view: TableState, effects: Effect[], sourceIid: string): string | null {
    // Never lose the game by its own hand: life it would lose at or above its life total, ending its own turn.
    if (ownLifeLoss(effects, this.uctx(view, sourceIid)) >= view.players[this.seat].life) return 'it would lose the game';
    if (view.activeSeat === this.seat && JSON.stringify(effects).includes('"kind":"end_turn"')) return 'it would end my own turn';
    try { return targetSideProblem(targetSlots(effects), effects, this.uctx(view, sourceIid)); } catch { return null; }
  }

  private idle(view: TableState, effects: Effect[], sourceIid: string | null, costs?: Cost[], seat: SeatId = this.seat): string | null {
    const r = usefulNow(effects, this.uctx(view, sourceIid, costs, seat));
    return r.useful ? null : r.why;
  }

  /**
   * The resolving item's first effect, when it is a "you may …" or an "unless … pays" being asked now: the effects
   * that hang on the answer, judged before the resolution changed anything (only the first effect: what earlier
   * effects of the item did isn't on the table yet). Null: not judged.
   */
  private askedAbout(s: RulesSnapshot, kind: 'may' | 'unless_pays'): { effects: Effect[]; source: string | null; controller: SeatId } | null {
    const p = s.pending;
    if (!p || p.kind !== 'resolve' || p.answers.length) return null;
    const item = s.stack.items.find((i) => i.id === p.itemId);
    const first = item?.effects[0];
    if (!item || !first || first.kind !== kind) return null;
    if (first.kind === 'may') {
      if (first.ifNot?.length || item.effects.slice(1).some((e) => JSON.stringify(e).includes('"kind":"may"'))) return null;
      return { effects: [...first.effects.filter((e) => e.kind !== 'pay'), ...(first.ifDo ?? [])], source: item.source.iid, controller: item.controller };
    }
    if (first.kind === 'unless_pays') return { effects: first.effects, source: item.source.iid, controller: item.controller };
    return null;
  }

  private spellEffects(view: TableState, iid: string): Effect[] {
    const b = this.bOf(view, iid);
    const sp = b?.faces[0]?.abilities.find((a) => a.kind === 'spell');
    return sp && sp.kind === 'spell' ? sp.effects : [];
  }

  private kinds(effects: unknown): string[] {
    const out: string[] = [];
    const walk = (e: unknown) => {
      if (!e || typeof e !== 'object') return;
      if (Array.isArray(e)) { e.forEach(walk); return; }
      const k = (e as { kind?: unknown }).kind;
      if (typeof k === 'string') out.push(k);
      for (const v of Object.values(e as object)) if (v && typeof v === 'object') walk(v);
    };
    walk(effects);
    return out;
  }

  private isWipe(effects: Effect[]): boolean {
    return /"quantifier":"(all|each)"/.test(JSON.stringify(effects)) && this.kinds(effects).some((k) => k === 'destroy' || k === 'exile' || k === 'damage' || k === 'bounce');
  }

  private isCreature(chars: CharsOf, iid: string) {
    return /\bCreature\b/.test(chars(iid)?.typeLine ?? '');
  }

  opponentsCreatures(view: TableState, chars: CharsOf) {
    return view.players.filter((p) => p.seat !== this.seat && !p.lost).flatMap((p) => p.zones.battlefield).filter((iid) => view.cards[iid] && view.cards[iid].controller !== this.seat && this.isCreature(chars, iid));
  }

  myCreatures(view: TableState, chars: CharsOf) {
    return view.players.flatMap((p) => p.zones.battlefield).filter((iid) => view.cards[iid]?.controller === this.seat && this.isCreature(chars, iid));
  }

  private bestCast(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const w = this.weights;
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const cands: { iid: string; score: number; why: string; x?: number; alt?: { alt: string; mana: string; label: string }; faceDown?: 'morph' | 'megamorph' | 'disguise' }[] = [];
    const landCount = me.zones.battlefield.filter((i) => isLandLine(view.defs[view.cards[i]?.defId]?.typeLine)).length;
    // Cards an effect lets it cast from elsewhere: another player's exile (Ragavan-like), its own impulse draws, and
    // cards "exiled with" a permanent of its that lets it play them. One that is only allowed this turn is used now or lost.
    // (A card plotted this turn waits for a later turn, 702.170d: not tried now.)
    const grants = (s.overlay.mayPlay ?? []).filter((m) => m.seat === this.seat && !(m.plotted && (m.turn ?? 0) >= view.turn));
    const expiring = new Set(grants.filter((m) => m.until === 'end_of_turn').flatMap((m) => m.iids));
    // "Without paying its mana cost" (a plotted card, a free grant): nothing to pay for it.
    const freeGrant = new Set(grants.filter((m) => m.free).flatMap((m) => m.iids));
    const exiledWith = view.players.flatMap((p) => p.zones.exile).filter((i) => view.cards[i] && !isPlaceholder(i) && !!exiledWithGrant(ev, this.behaviourOf, this.seat, i));
    const grantedIids = [...grants.flatMap((m) => m.iids), ...exiledWith].filter((i) => view.cards[i] && !isPlaceholder(i));
    const yard = me.zones.graveyard.filter((i) => this.altsOf(view, i).some((a) => FROM_YARD.has(a.alt)));
    const theirs = this.opponentsCreatures(view, chars);
    const ours = this.myCreatures(view, chars);
    for (const iid of [...new Set([...me.zones.hand, ...me.zones.command, ...grantedIids, ...yard])]) {
      const c = view.cards[iid];
      const def = c && view.defs[c.defId];
      if (!def || isLandLine(def.typeLine) || this.refused.has(`cast:${iid}`)) continue;
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' })) continue;
      const permanent = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(frontType(def.typeLine));
      const effects = this.spellEffects(view, iid);
      // Additional costs it can't pay (sacrifice a creature with none): the engine would refuse the cast.
      const spellAb = this.bOf(view, iid)?.faces[0]?.abilities.find((a) => a.kind === 'spell');
      if (spellAb?.kind === 'spell' && costProblem(spellAb.additionalCosts, this.uctx(view, iid))) continue;
      // A spell the engine can't read would leave its effect to the human: not cast. A permanent still has its body.
      if (!permanent && (!effects.length || hasUnread(effects))) continue;
      if (permanent && this.skipThisTurn) continue;
      // A Ninja is kept for combat in main 1 while a creature of its own can attack (it comes in by ninjutsu instead).
      if (view.step === 'main1' && me.zones.hand.includes(iid) && this.holdForNinjutsu(view, chars, iid, ours)) continue;
      const inYard = yard.includes(iid);
      // Alternative costs: the ones that cast a card from the graveyard (the plain cost otherwise); with a plan,
      // also overload and dash where the plan says so (when it can pay, else the plain cost).
      const planAlt = !inYard && this.plan ? this.altsOf(view, iid).find((a) => (a.alt === 'overload' || a.alt === 'dash') && this.planWay(view, iid, a.alt) && !a.costs.length && this.payForAbility(view, iid, a.mana) !== null) : undefined;
      // Blitz (702.152a: haste, a card when it dies, sacrificed at the next end step): when the plain cost is out of
      // reach this turn, or when its hasty swing alone is lethal to an opponent.
      const blitz = !inYard && !planAlt && /\bCreature\b/.test(frontType(def.typeLine)) && me.zones.hand.concat(me.zones.command).includes(iid)
        ? this.altsOf(view, iid).find((a) => a.alt === 'blitz' && !a.costs.length && this.payFor(view, iid, 0, a) !== null) : undefined;
      const lethalNow = (Number(def.power) || 0) >= Math.min(...view.players.filter((p) => p.seat !== this.seat && !p.lost).map((p) => p.life));
      const blitzPick = blitz && (lethalNow || this.payFor(view, iid) === null) ? blitz : undefined;
      const altPick = inYard ? this.altsOf(view, iid).find((a) => FROM_YARD.has(a.alt) && a.costs.every((x) => ['tap_other', 'pay_life', 'sacrifice', 'discard', 'exile'].includes(x.kind))) : planAlt ?? blitzPick;
      if (inYard && !altPick) continue;
      const kinds = this.kinds(effects);
      // The plan (Smart AI): its priorities and sequencing; null = not now.
      const fromPlan = this.planScore(view, iid);
      // Face down for {3} (morph, megamorph, disguise) when the plan relies on it (Yarus out, say).
      if (this.planWay(view, iid, 'face_down') && me.zones.hand.includes(iid)) {
        const how = faceUpCost(view, this.behaviourOf, iid)?.how;
        if ((how === 'morph' || how === 'megamorph' || how === 'disguise') && !this.refused.has(`cast:${iid}`) && this.payForAbility(view, iid, '{3}') !== null) {
          cands.push({ iid, score: 3 * w.manaValue + 4 * w.body + (this.planCard(view, iid)?.priority ?? 5) + 8, why: 'the plan: cast it face down', faceDown: how });
        }
      }
      if (fromPlan === null) continue;
      let score = (def.manaValue ?? 0) * w.manaValue + (c.commander ? w.commander : 0) + fromPlan + (expiring.has(iid) ? 6 : 0);
      let why = permanent ? 'develop the board' : 'spell';
      if (expiring.has(iid)) why = `${why}, from exile before the permission ends`;
      if (/\bCreature\b/.test(frontType(def.typeLine))) score += (Number(def.power) || 0) * w.body + (Number(def.toughness) || 0) * w.body;
      if (!permanent) {
        if (kinds.includes('counter_spell')) continue; // only useful as a response, which it doesn't make
        // A spell that must target a spell or ability (bounce / redirect / copy one): nothing on the stack, no legal target (601.2c).
        if (!snapOf(view)?.stack.items.length && needsStackTarget(effects)) continue;
        // 601.2c: a required target with no legal choice now (Vendetta with no nonblack creature, Vandalblast with no
        // artifact of theirs): the engine would refuse the cast. (An alternative cost without targets is weighed below.)
        const spellIndex = this.bOf(view, iid)?.faces[0]?.abilities.findIndex((a) => a.kind === 'spell') ?? -1;
        if (spellIndex >= 0 && !planAlt && targetCheck(view, this.behaviourOf, this.seat, iid, 0, spellIndex).problem) continue;
        // Every effect has nothing to act on now ("put a counter on each creature you control" with none): not cast.
        if (this.idle(view, effects, iid)) continue;
        // Removal with only my own things to hit, help with only theirs: not cast.
        if (!planAlt && this.sideProblem(view, effects, iid)) continue;
        if (this.isWipe(effects)) {
          if (theirs.length < ours.length + w.wipeMargin) continue;
          score += 5; why = `board wipe: they have ${theirs.length} creatures, I have ${ours.length}`;
        } else if (kinds.some((k) => HARMFUL.has(k) || k === 'fight')) {
          const aimed = view.players.filter((p) => p.seat !== this.seat).some((p) => p.zones.battlefield.some((x) => view.cards[x] && !isLandLine(view.defs[view.cards[x].defId]?.typeLine)));
          // Damage is kept for creatures (burn at a 40-life face early is wasted); "each opponent loses / discards / mills" goes.
          const burnsPlayers = !kinds.includes('damage') && (kinds.includes('lose_life') || kinds.includes('discard') || kinds.includes('mill'));
          if (!aimed && !burnsPlayers) continue;
          if (kinds.includes('fight') && !ours.length) continue;
          // Damage or a fight that kills nothing of theirs is not worth a card.
          if (!burnsPlayers && !this.killsSomething(view, chars, effects, theirs, ours)) continue;
          score += w.removal;
          why = aimed ? 'removal on their best permanent' : 'at an opponent';
        } else if (kinds.includes('pump') || kinds.includes('grant')) {
          if (/\bInstant\b/.test(frontType(def.typeLine))) continue; // tricks need a response window
          if (!ours.length) continue;
        }
      } else if (/\b(Aura|Equipment)\b/.test(def.typeLine ?? '') && !ours.length) continue;
      if (landCount < w.rampUntil && (this.findsLand(effects) || kinds.includes('add_mana') || (this.bOf(view, iid)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility))) { score += w.ramp; why = `${why}, mana first`; }
      if (altPick) {
        if ((altPick.alt === 'blitz' ? this.payFor(view, iid, 0, altPick) : this.payForAbility(view, iid, altPick.mana === '{0}' ? '' : altPick.mana)) === null) continue;
        cands.push({ iid, score: score + (planAlt ? 4 : 0) + (blitzPick && lethalNow ? 20 : 0) + this.jitter(5), why: `${why}, ${altPick.label}`, alt: altPick });
        continue;
      }
      let x: number | undefined;
      if (/\{X\}/.test(def.manaCost ?? '')) {
        x = this.bestX(view, iid);
        if (x < 2) continue;
        score += x;
      } else if (!freeGrant.has(iid) && this.payFor(view, iid) === null) continue;
      cands.push({ iid, score: score + this.jitter(5), why, x });
    }
    cands.sort((a, b) => b.score - a.score);
    const best = cands[0];
    if (!best) return null;
    if (best.faceDown) {
      const pay = this.payForAbility(view, best.iid, '{3}');
      this.lastWhy = `cast ${this.nameOf(view, best.iid)} face down (${best.why})`;
      return { kind: 'cast', seat: this.seat, iid: best.iid, info: { faceDown: best.faceDown } as never, ...(pay && pay !== 'none' ? { pay } : {}) };
    }
    if (best.alt) {
      // (Blitz: the cost as the engine counts it, with "blitz costs cost {1} less" changes.)
      const pay = best.alt.alt === 'blitz' ? this.payFor(view, best.iid, 0, best.alt) : this.payForAbility(view, best.iid, best.alt.mana === '{0}' ? '' : best.alt.mana);
      this.lastWhy = `cast ${this.nameOf(view, best.iid)} (${best.why})`;
      return { kind: 'cast', seat: this.seat, iid: best.iid, info: { alt: best.alt.alt } as never, ...(pay && pay !== 'none' ? { pay } : {}) };
    }
    const pay = freeGrant.has(best.iid) ? 'none' : this.payFor(view, best.iid, best.x ?? 0);
    if (best.x !== undefined) this.pendingX = best.x;
    this.lastWhy = `cast ${this.nameOf(view, best.iid)}${best.x !== undefined ? ` with X=${best.x}` : ''} (${best.why})`;
    return { kind: 'cast', seat: this.seat, iid: best.iid, ...(best.x !== undefined ? { info: { x: best.x } } : {}), ...(pay && pay !== 'none' ? { pay } : {}) };
  }

  private altsOf(view: TableState, iid: string): { alt: string; mana: string; label: string; costs: { kind: string }[] }[] {
    try { return altCosts(this.ev(view), this.behaviourOf, this.seat, iid) as never; } catch { return []; }
  }

  /** With a plan: a face-down creature of mine turned face up, when its cost is mana it can pay. */
  private faceUp(view: TableState): RulesAction | null {
    if (!this.plan) return null;
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || !c.faceDown || this.refused.has(`up:${iid}`)) continue;
      const cost = faceUpCost(view, this.behaviourOf, iid, snapOf(view)?.overlay.castOf?.[iid]?.faceDown);
      if (!cost || !/^(\{[^}]+\})+$/.test(cost.cost)) continue; // a mana cost only (not "reveal…", not "pay life")
      const pay = this.payForAbility(view, iid, cost.cost);
      if (pay === null) continue;
      this.refused.add(`up:${iid}`); // once a turn
      this.lastWhy = `turn ${this.nameOf(view, iid)} face up for ${cost.cost} (the plan)`;
      return { kind: 'turn_face_up', seat: this.seat, iid, ...(pay !== 'none' ? { pay } : {}) } as RulesAction;
    }
    return null;
  }

  /** With a plan's held counterspell: counter an opponent's spell on top of the stack, when it can pay. */
  private planResponse(view: TableState, s: RulesSnapshot): RulesAction | null {
    if (!this.plan) return null;
    const top = s.stack.items[s.stack.items.length - 1];
    if (!top || top.controller === this.seat || top.kind !== 'spell') return null;
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    for (const iid of me.zones.hand) {
      if (!this.planRules(view, iid, 'hold_for_response').length || this.refused.has(`cast:${iid}`)) continue;
      if (!this.kinds(this.spellEffects(view, iid)).includes('counter_spell')) continue;
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' })) continue;
      const pay = this.payFor(view, iid);
      if (pay === null) continue;
      this.lastWhy = `counter ${top.source.name} with ${this.nameOf(view, iid)} (held for it, the plan)`;
      return { kind: 'cast', seat: this.seat, iid, targets: { t0: [{ stackId: top.id }] } as never, ...(pay !== 'none' ? { pay } : {}) };
    }
    return null;
  }

  private grantedLand(view: TableState, s: RulesSnapshot): RulesAction | null {
    for (const m of s.overlay.mayPlay ?? []) {
      if (m.seat !== this.seat || m.mode !== 'play') continue;
      for (const iid of m.iids) {
        if (!view.cards[iid] || isPlaceholder(iid) || this.refused.has(`land:${iid}`)) continue;
        if (!isLandLine(view.defs[view.cards[iid].defId]?.typeLine)) continue;
        this.lastWhy = `land drop from where an effect lets me play it: ${this.nameOf(view, iid)}`;
        return { kind: 'play_land', seat: this.seat, iid };
      }
    }
    return null;
  }

  private available(view: TableState, exclude?: string): number {
    return this.manaSources(view, exclude).reduce((n, m) => n + poolTotal(m.makes), 0) + poolTotal(snapOf(view)?.pool?.[String(this.seat)]);
  }

  /** The pay sheet's X: the largest X the untapped sources and the pool pay, colours included. */
  private bestX(view: TableState, iid: string): number {
    const def = view.defs[view.cards[iid]?.defId];
    let x = Math.max(0, this.available(view) - (def?.manaValue ?? 0));
    while (x > 0 && this.payFor(view, iid, x) === null) x--;
    return x;
  }

  /** Activated abilities worth using: equip in main 1; others once a turn. Never one the engine can't read. */
  private activations(view: TableState, s: RulesSnapshot, chars: CharsOf, equipOnly: boolean, only?: 'noncreature' | 'untapped_creatures' | 'animate', /** Leave the {T} abilities of mana sources for after casting. */ deferManaTaps = false): RulesAction | null {
    const landCount = view.players[this.seat].zones.battlefield.filter((i) => isLandLine(view.defs[view.cards[i]?.defId]?.typeLine)).length;
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const creatures = this.myCreatures(view, chars);
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || c.faceDown) continue;
      const b = this.bOf(view, iid);
      const abilities = b?.faces[c.faceIndex]?.abilities ?? [];
      for (let index = 0; index < abilities.length; index++) {
        const a = abilities[index];
        const key = `act:${iid}:${index}`;
        if (this.activated.has(key) || this.refused.has(key)) continue;
        // Equip is filed as a keyword ability (702.6).
        if (equipOnly && a.kind === 'keyword' && a.name.toLowerCase() === 'equip' && creatures.length && !(c.attachedTo && creatures.includes(c.attachedTo))) {
          if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: c.faceIndex })) continue;
          const pay = this.payForAbility(view, iid, a.param ?? '');
          if (pay === null) continue;
          this.activated.add(key);
          this.lastWhy = `equip ${this.nameOf(view, iid)}`;
          return { kind: 'activate', seat: this.seat, iid, index, face: c.faceIndex, ...(pay !== 'none' ? { pay } : {}) };
        }
        if (a.kind !== 'activated' || a.isManaAbility) continue;
        if ((a.zone ?? 'battlefield') !== 'battlefield') continue;
        // "Becomes a copy of the card it finds" is kept for combat, once the blocks are known (combatCopy).
        if (copiesFound(a.effects)) continue;
        if (hasUnread(a.effects) || hasUnread(a.costs)) continue; // by hand: left alone
        const kindsA = this.kinds(a.effects);
        const isEquip = kindsA.includes('attach') && /\bEquipment\b/.test(view.defs[c.defId]?.typeLine ?? '');
        if (equipOnly !== isEquip) continue;
        if (isEquip && (!creatures.length || (c.attachedTo && creatures.includes(c.attachedTo)))) continue;
        const isCreature = this.isCreature(chars, iid);
        // "This becomes a creature until end of turn": only in the 'animate' pass, and only to attack now.
        const animates = this.selfAnimation(a.effects);
        if ((only === 'animate') !== !!animates) continue;
        if (animates && (isCreature || !this.animateToAttack(view, chars, iid, animates))) continue;
        if (only === 'noncreature' && isCreature) continue;
        if (only === 'untapped_creatures' && isCreature && a.costs.some((x) => x.kind === 'tap')) continue;
        const selfSac = a.costs.some((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this');
        const isLand = isLandLine(view.defs[c.defId]?.typeLine);
        // A land that sacrifices itself: only to fetch another, while lands are still wanted.
        if (selfSac && isLand && !(this.findsLand(a.effects) && landCount < 9)) continue;
        // A small life payment (a fetch land's 1 life) for a land search, at a safe life total.
        const life = view.players[this.seat].life;
        const lifeOk = (x: (typeof a.costs)[number]) => x.kind === 'pay_life' && typeof x.amount === 'number' && x.amount <= 2 && life - x.amount > 10 && this.findsLand(a.effects);
        // Costs that give up something (another permanent, cards, life): not by the computer, except one
        // 0-power token (an Egg, a fodder token) fed to an outlet whose effect does something.
        const fodderOk = (x: (typeof a.costs)[number]) => x.kind === 'sacrifice' && x.what.quantifier !== 'this' && !!a.effects.length && this.fodderFor(view, chars, x.what as never, iid) !== null;
        if (a.costs.filter((x) => x.kind === 'sacrifice' && x.what.quantifier !== 'this').length > 1) continue;
        // Birthing Pod class: "sacrifice a creature: search for a creature with mana value 1 more" — its cheapest
        // non-commander creature, only when what it can find costs strictly more (once a turn, as every ability).
        const podSac = !a.costs.some(fodderOk) ? this.podSacrifice(view, chars, a, iid) : null;
        const podOk = (x: (typeof a.costs)[number]) => podSac !== null && x.kind === 'sacrifice' && x.what.quantifier !== 'this';
        if (a.costs.some((x) => !['mana', 'tap', 'loyalty'].includes(x.kind) && !(x.kind === 'sacrifice' && x.what.quantifier === 'this') && !fodderOk(x) && !podOk(x) && !lifeOk(x))) continue;
        if (selfSac && isCreature) continue;
        if (kindsA.includes('explore') && !creatures.length) continue;
        if (a.costs.some((x) => x.kind === 'tap') && (c.tapped || summoningSick(ev, chars, iid))) continue;
        if (a.costs.some((x) => x.kind === 'loyalty' && typeof x.amount === 'number' && x.amount < 0 && (c.counters.loyalty ?? 0) + x.amount < 0)) continue;
        if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: c.faceIndex })) continue;
        // 602.2b: a required target with no legal choice (Pendelhaven with no 1/1): the engine would refuse it.
        if (targetCheck(view, this.behaviourOf, this.seat, iid, c.faceIndex, index).problem) continue;
        if (kindsA.some((k) => HARMFUL.has(k)) && !this.opponentsCreatures(view, chars).length && !kindsA.includes('damage')) continue;
        // Nothing for it to act on now (no green creature entered this turn for Oran-Rief): not activated.
        if (this.idle(view, a.effects, iid, a.costs)) continue;
        if (this.sideProblem(view, a.effects, iid)) continue;
        // A mana source's other {T} ability waits until nothing is left to cast (its mana may pay for a spell).
        if (deferManaTaps && a.costs.some((x) => x.kind === 'tap') && this.manaSources(view).some((m) => m.iid === iid)) continue;
        const mana = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
        // Before the spells, mana goes only to abilities that make mana, find a land or draw cards; the rest wait
        // until nothing is left to cast (step 5).
        if (deferManaTaps && costTotal(parseCost(mana)) > 0 && !this.findsLand(a.effects) && !kindsA.includes('draw') && !kindsA.includes('add_mana')) continue;
        let x: number | undefined;
        if (/\{X\}/.test(mana)) {
          const base = parseCost(mana);
          x = Math.max(1, this.available(view, iid) - (base.generic + Object.values(base.colored).reduce((n, v) => n + (v ?? 0), 0)));
          while (x > 1 && this.payForAbility(view, iid, mana, x) === null) x--;
        }
        const pay = this.payForAbility(view, iid, mana, x ?? 0);
        if (pay === null) continue;
        this.activated.add(key);
        if (x !== undefined) this.pendingX = x;
        this.podSac = podSac;
        this.lastWhy = `activate ${this.nameOf(view, iid)}${isEquip ? ' (equip)' : ''}${x !== undefined ? ` with X=${x}` : ''}${podSac ? `, giving up ${this.nameOf(view, podSac)}` : ''}`;
        return { kind: 'activate', seat: this.seat, iid, index, face: c.faceIndex, ...(x !== undefined ? { x } : {}), ...(pay !== 'none' ? { pay } : {}) };
      }
    }
    return null;
  }

  /** The card the computer wants its next copy-search to find, by the creature that searches (combatCopy). */
  private copyWish: { iid: string; turn: number; blockedBy: string[]; defender: SeatId } | null = null;

  /**
   * Scion of the Ur-Dragon's line: after blocks, an attacker with "search for a card, this becomes a copy of it"
   * activates it when some card it can find hits harder (or wins its fight) than it does now: the biggest hit
   * unblocked (lethal by life, poison or commander damage first, double strike counted, a combat-damage trigger
   * as a bonus), or a body that kills its blockers and survives. The search itself then picks that card (copyPick).
   */
  private combatCopy(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const combat = s.overlay.combat;
    if (!combat || combat.attackingSeat !== this.seat) return null;
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const library = view.players[this.seat].zones.library.filter((i) => view.cards[i] && !isPlaceholder(i));
    for (const at of combat.attackers) {
      const c = view.cards[at.iid];
      if (!c || c.controller !== this.seat || c.faceDown) continue;
      const abilities = this.bOf(view, at.iid)?.faces[c.faceIndex]?.abilities ?? [];
      for (let index = 0; index < abilities.length; index++) {
        const a = abilities[index];
        if (a.kind !== 'activated' || a.isManaAbility || !copiesFound(a.effects)) continue;
        const key = `act:${at.iid}:${index}`;
        if (this.activated.has(key) || this.refused.has(key)) continue;
        if (a.costs.some((x) => x.kind !== 'mana')) continue;
        if (timingProblem(ev, timing, this.behaviourOf, this.seat, at.iid, { kind: 'activate', index, face: c.faceIndex })) continue;
        const wish = { iid: at.iid, turn: view.turn, blockedBy: at.blockedBy, defender: at.defender };
        const now = this.copyWorth(view, chars, at.iid, null, wish);
        // The library is hidden from a view; the search shows what is there. Without the cards, guess from the deck it saw.
        const known = library.filter((i) => view.defs[view.cards[i].defId]);
        const best = known.length ? Math.max(...known.map((i) => this.copyWorth(view, chars, at.iid, view.cards[i].defId, wish))) : now + 1;
        if (best <= now) continue;
        const pay = this.payForAbility(view, at.iid, a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join(''));
        if (pay === null) continue;
        this.activated.add(key);
        this.copyWish = wish;
        this.lastWhy = `${this.nameOf(view, at.iid)} becomes a copy of something bigger after blocks`;
        return { kind: 'activate', seat: this.seat, iid: at.iid, index, face: c.faceIndex, ...(pay !== 'none' ? { pay } : {}) };
      }
    }
    return null;
  }

  /**
   * How good it is for the attacker `iid` to deal its combat damage as `defId` (null: as it is now): the damage it
   * deals, lethal first (life, poison, 21 commander damage), double strike and a combat-damage trigger counted; blocked,
   * whether it kills its blockers and survives.
   */
  private copyWorth(view: TableState, chars: CharsOf, iid: string, defId: string | null, wish: { blockedBy: string[]; defender: SeatId }): number {
    const ch = chars(iid);
    const card = view.cards[iid];
    if (!ch || !card) return 0;
    const b = defId ? this.behaviourOf(defId) : this.bOf(view, iid);
    const def = defId ? view.defs[defId] : null;
    if (defId && (!def || !/\bCreature\b/.test(def.typeLine ?? '') || !b)) return -1;
    const kws = new Set([...(ch.keywords ?? []).filter(() => !defId), ...(b?.faces[0]?.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [a.name.toLowerCase()] : []))]);
    // Granted keywords (Atarka's double strike) stay on the object through a copy effect (707.2, 613.1a vs 613.1f).
    for (const k of ch.keywords ?? []) if (!defId || ['double strike', 'first strike', 'trample'].includes(k)) kws.add(k);
    const mod = (ch.power ?? 0) - Number(view.defs[card.copyOf ?? card.defId]?.power ?? ch.power ?? 0);
    const tmod = (ch.toughness ?? 0) - Number(view.defs[card.copyOf ?? card.defId]?.toughness ?? ch.toughness ?? 0);
    const power = defId ? Number(def!.power ?? 0) + (Number.isFinite(mod) ? mod : 0) : ch.power ?? 0;
    const tough = defId ? Number(def!.toughness ?? 0) + (Number.isFinite(tmod) ? tmod : 0) : ch.toughness ?? 0;
    const hits = power * (kws.has('double strike') ? 2 : 1);
    const trigger = (b?.faces[0]?.abilities ?? []).some((a) => a.kind === 'triggered' && /deals_combat_damage/.test(JSON.stringify(a.event))) ? 3 : 0;
    if (!wish.blockedBy.length) {
      const them = view.players[wish.defender];
      if (!them) return hits;
      const infect = kws.has('infect');
      const lethal = infect ? (them.poison ?? 0) + hits >= 10 : them.life <= hits;
      const cmdr = card.commander && Object.entries(them.commanderDamage ?? {}).some(([k, n]) => k.endsWith(card.defId) && n + hits >= 21);
      return (lethal || cmdr ? 1000 : 0) + (infect ? hits * ((them.poison ?? 0) > 0 ? 1.5 : 0.8) : hits) + trigger + (kws.has('lifelink') ? hits / 2 : 0);
    }
    const dmg = this.combatMaths(view);
    const theirPower = wish.blockedBy.reduce((n, x) => n + dmg(x), 0);
    const theirTough = wish.blockedBy.reduce((n, x) => n + (chars(x)?.toughness ?? 0), 0);
    return (power >= theirTough || kws.has('deathtouch') ? 5 : 0) + (tough > theirPower || kws.has('indestructible') ? 5 : -5) + (kws.has('trample') ? Math.max(0, power - theirTough) : 0);
  }

  /** The search of the copy ability combatCopy activated: the card that is worth most to become. Null: not that search. */
  private copyPick(view: TableState, s: RulesSnapshot, chars: CharsOf, among: string[]): string | null {
    const w = this.copyWish;
    if (!w || w.turn !== view.turn || s.pending?.kind !== 'resolve') return null;
    const item = s.stack.items.find((i) => i.id === (s.pending as { itemId?: string }).itemId);
    if (!item || item.source.iid !== w.iid || !copiesFound(item.effects)) return null;
    const ranked = among.filter((i) => view.cards[i]).map((i) => [i, this.copyWorth(view, chars, w.iid, view.cards[i].defId, w)] as const).sort((x, y) => y[1] - x[1]);
    return ranked[0]?.[0] ?? null;
  }

  /**
   * Birthing Pod and its class: an ability whose cost sacrifices "a creature" and whose only effect searches the
   * library for a creature card put onto the battlefield with mana value "the sacrificed one's + N" (N ≥ 1, `==`
   * or `<=`). The creature to give up: the cheapest by mana value of its non-commander creatures (the least worth
   * on a tie), never the source; only while its library has cards. Null: leave the ability alone.
   */
  private podSacrifice(view: TableState, chars: CharsOf, a: { costs: { kind: string; what?: unknown }[]; effects: unknown[] }, source: string): string | null {
    const sacs = a.costs.filter((x) => x.kind === 'sacrifice' && (x.what as { quantifier?: string } | undefined)?.quantifier !== 'this');
    if (sacs.length !== 1 || a.effects.length !== 1) return null;
    const what = sacs[0].what as { quantifier?: string; count?: unknown; types?: string[] } & Record<string, unknown>;
    if (what.quantifier !== 'a' || (what.count !== undefined && what.count !== 1) || !(what.types ?? []).includes('creature')) return null;
    if (Object.keys(what).some((k) => !['quantifier', 'count', 'types', 'controller', 'noun'].includes(k))) return null;
    const e = a.effects[0] as { kind?: string; to?: string; what?: { types?: string[]; stat?: { stat?: string; op?: string; value?: unknown } } };
    if (e.kind !== 'search_library' || e.to !== 'battlefield' || !(e.what?.types ?? []).includes('creature')) return null;
    const st = e.what?.stat;
    if (st?.stat !== 'mana_value' || (st.op !== '==' && st.op !== '<=')) return null;
    const sum = (st.value as { sum?: unknown[] } | undefined)?.sum;
    if (!Array.isArray(sum) || sum.length !== 2) return null;
    const n = sum.find((v) => typeof v === 'number') as number | undefined;
    const ofThat = sum.find((v) => typeof v === 'object' && v !== null && (v as { stat?: string; of?: { quantifier?: string } }).stat === 'mana_value' && (v as { of?: { quantifier?: string } }).of?.quantifier === 'that');
    if (n === undefined || n < 1 || !ofThat) return null;
    // Something to find: its library isn't empty (what is in it is hidden from it too).
    if (!view.players[this.seat].zones.library.length) return null;
    const mine = view.players[this.seat].zones.battlefield.filter((iid) => {
      const c = view.cards[iid];
      return c && iid !== source && c.controller === this.seat && !c.faceDown && !c.commander && this.isCreature(chars, iid);
    });
    if (!mine.length) return null;
    const mv = (iid: string) => view.defs[view.cards[iid].copyOf ?? view.cards[iid].defId]?.manaValue ?? 0;
    return [...mine].sort((x, y) => mv(x) - mv(y) || this.value(view, chars, x) - this.value(view, chars, y))[0];
  }

  /**
   * A token of mine with power 0 that a sacrifice cost of `spec` ("sacrifice a creature", "sacrifice another
   * artifact") can take: the plain fodder, nothing else. Null when there is none, or the cost asks for more.
   */
  private fodderFor(view: TableState, chars: CharsOf, spec: { quantifier: string; count?: unknown; types?: string[] } & Record<string, unknown>, source: string): string | null {
    if (!['a', 'another'].includes(spec.quantifier) || (spec.count !== undefined && spec.count !== 1)) return null;
    if (Object.keys(spec).some((k) => !['quantifier', 'count', 'types', 'controller', 'noun'].includes(k))) return null;
    for (const iid of view.players[this.seat].zones.battlefield) {
      const c = view.cards[iid];
      const ch = chars(iid);
      if (!c || !c.isToken || c.controller !== this.seat || iid === source || !ch || (ch.power ?? 0) !== 0) continue;
      if ((spec.types ?? []).every((t) => new RegExp(`\\b${t}\\b`, 'i').test(ch.typeLine ?? ''))) return iid;
    }
    return null;
  }

  // ── Answering ──

  private slotHarmful(s: RulesSnapshot, view?: TableState): boolean | null {
    const p = s.pending;
    if (!p || p.kind !== 'targets') return null;
    const item = s.stack.items.find((i) => i.id === p.itemId);
    if (!item) return null;
    const slot = targetSlots(item.effects).find((x) => x.slot === p.slot);
    const e = slot ? item.effects[slot.effectIndex] : undefined;
    if (!e) return null;
    if (e.kind === 'fight') return slot!.slot.endsWith('b') || (JSON.stringify(e.b).includes('target') && !JSON.stringify(e.a).includes('target'));
    // One reading of help and harm (rules/ai/useful.ts polarity), inside "if", "may", modes and the like.
    const pol = polarity(e);
    if (pol) return pol === 'harm';
    // An Aura or Equipment: what its statics do to the object it is put on ("enchanted creature can't attack").
    if (e.kind === 'attach') return view && item.source.iid ? attachPolarity(this.bOf(view, item.source.iid)?.faces[0]?.abilities as never) === 'harm' : false;
    return HARMFUL.has(e.kind);
  }

  answer(view: TableState, q: Question, s: RulesSnapshot): Answer {
    const ev = this.ev(view);
    const chars = this.charsOf(view);
    const me = view.players[this.seat];
    const val = (iid: string) => this.value(view, chars, iid);
    // A player in the list ("any target"): `p<seat>` is that player, so the computer never counts itself as theirs.
    const ctl = (iid: string) => (/^p\d+$/.test(iid) ? Number(iid.slice(1)) : view.cards[iid]?.controller);
    const set = (w: string) => { this.lastWhy = w; };
    switch (q.kind) {
      case 'may': {
        // "You may [pay …]. If you do, …" where what follows would do nothing now: no.
        const about = this.askedAbout(s, 'may');
        const idle = about && about.controller === this.seat && about.effects.length ? this.idle(view, about.effects, about.source) : null;
        if (idle) { set(`no (${idle})`); return false; }
        set('yes'); return true;
      }
      case 'pay': {
        // "… unless you pay": what happens if it isn't paid does nothing now: nothing to pay for.
        const unless = this.askedAbout(s, 'unless_pays');
        const idle = unless && unless.effects.length ? this.idle(view, unless.effects, unless.source, undefined, unless.controller) : null;
        if (idle) { set(`don't pay ${q.costs} (${idle})`); return false; }
        const life = /life/i.test(q.costs);
        // "Pay {X}" with nothing to pay X from is a "no" (X = 0 would do nothing); otherwise X is what it has.
        if (/\{X\}/.test(q.costs)) {
          const have = this.available(view);
          if (have <= 0) { set(`don't pay ${q.costs} (no mana for X)`); return false; }
          this.pendingX = Math.max(this.pendingX, have);
        }
        const mana = (q.costs.match(/\{[^}]+\}/g) ?? []).filter((m) => m !== '{X}').join('');
        const afford = !mana || (() => { try { return this.payForAbility(view, '', mana) !== null; } catch { return false; } })();
        const ok = life ? me.life > 14 : afford;
        set(`${ok ? 'pay' : "don't pay"} ${q.costs}`);
        return ok;
      }
      case 'number': {
        const x = /\bX\b/.test(q.text) ? this.pendingX : 1;
        set(`number ${x}`);
        return x;
      }
      case 'roll': { const r = 1 + Math.floor(this.rng() * q.sides); set(`rolled ${r}`); return r; }
      case 'choose_modes': {
        const open = q.options.map((_, i) => String(i)).filter((i) => !q.unavailable?.[i]);
        const n = Math.min(open.length, Math.max(q.min, 1));
        const pick = open.slice(0, Math.max(n, q.min));
        set(`modes: ${pick.map((i) => q.options[Number(i)]).join(' + ') || 'none'}`);
        return pick;
      }
      case 'order_items': set('in the order offered'); return q.items.map((i) => i.id);
      case 'divide': set("the engine's division"); return q.preset;
      case 'order_library': {
        const lands = me.zones.battlefield.filter((i) => isLandLine(view.defs[view.cards[i]?.defId]?.typeLine)).length;
        const keep = q.cards.filter((iid) => (lands < 6 ? true : !isLandLine(view.defs[view.cards[iid]?.defId]?.typeLine)));
        set(`keep ${keep.length} on top`);
        return { top: keep, away: q.cards.filter((c) => !keep.includes(c)) };
      }
      case 'dig': {
        const top = [...q.fit].sort((a, b) => val(b) - val(a)).slice(0, Math.max(q.min, q.max));
        set(`take ${top.map((t) => this.nameOf(view, t)).join(', ') || 'nothing'}`);
        return { top, away: q.cards.filter((c) => !top.includes(c)) };
      }
      case 'search': {
        const copy = q.max === 1 ? this.copyPick(view, s, chars, [...new Set([...q.among, ...q.unsure])]) : null;
        if (copy) { set(`become ${this.nameOf(view, copy)}`); return [copy]; }
        const isLand = (i: string) => isLandLine(view.defs[view.cards[i]?.defId]?.typeLine);
        const lands = me.zones.battlefield.filter(isLand).length;
        // (`among` holds the unsure cards too.)
        const ranked = [...new Set([...q.among, ...q.unsure])].sort((a, b) => (lands < 5 ? Number(isLand(b)) - Number(isLand(a)) : 0) || (view.defs[view.cards[b]?.defId]?.manaValue ?? 0) - (view.defs[view.cards[a]?.defId]?.manaValue ?? 0));
        // A limit on the total mana value (Protean Hulk): the best creatures that fit; worth by card, the biggest first.
        const pick = q.total ? pickWithinTotal(ranked, q.total, q.max, (i) => val(i) + (view.defs[view.cards[i]?.defId]?.manaValue ?? 0)) : ranked.slice(0, Math.max(q.max, q.min ?? 0));
        set(`find ${pick.map((t) => this.nameOf(view, t)).join(', ') || 'nothing'}`);
        return pick;
      }
      case 'choose_option': return this.option(view, q, chars);
      case 'choose_objects': {
        if (!q.among.length) { set('nothing to choose'); return []; }
        // Players ("target which player?"): itself for something helpful, else the opponent with the lowest life.
        if (q.among.every((a) => /^p\d+$/.test(a))) {
          const helpful = /draw|gain|create|search|untap/i.test(s.pending?.text ?? q.text) && !/opponent/i.test(q.text);
          const opps = q.among.filter((a) => a !== `p${this.seat}`);
          const pick = helpful && q.among.includes(`p${this.seat}`) ? `p${this.seat}` : [...opps].sort((a, b) => (view.players[Number(a.slice(1))]?.life ?? 0) - (view.players[Number(b.slice(1))]?.life ?? 0))[0] ?? q.among[0];
          set(`player ${view.players[Number(pick.slice(1))]?.name}`);
          if (q.max === 0) return [];
          // "Which players (up to two)" and the like: as many as asked, the chosen one first.
          return [pick, ...q.among.filter((a) => a !== pick && a !== `p${this.seat}`), ...q.among.filter((a) => a === `p${this.seat}` && a !== pick)].slice(0, Math.max(1, q.min));
        }
        // Creatures a requirement binds (508.1d, 509.1c) come picked already in the question: always in its answer.
        const forced = (picked: string[]) => [...new Set([...(q.preset ?? []).filter((x) => q.among.includes(x)), ...picked])];
        if (/attack .*with which creatures/i.test(q.text)) return forced(this.attackers(view, q, chars));
        // The ninjutsu it chose: return the attacker it planned to.
        if (/ninjutsu for .* return which unblocked attacker/i.test(q.text) && this.ninjaBack && q.among.includes(this.ninjaBack)) { set(`return ${this.nameOf(view, this.ninjaBack)} (ninjutsu)`); return [this.ninjaBack]; }
        if (/block with which creatures/i.test(q.text)) return forced(this.blockers(view, q, s, chars));
        const harmful = this.slotHarmful(s, view);
        if (harmful !== null) {
          const theirs = q.among.filter((i) => ctl(i) !== this.seat);
          const ours = q.among.filter((i) => ctl(i) === this.seat);
          // Help goes to an opponent's object only when the question requires a choice.
          const pool = harmful ? (theirs.length ? theirs : ours) : (ours.length ? ours : q.min > 0 ? theirs : []);
          // Known damage: the most valuable target it kills first (a 3-damage spell takes the 3/3, not the 7/7).
          const item = s.pending?.kind === 'targets' ? s.stack.items.find((i) => i.id === (s.pending as { itemId: string }).itemId) : undefined;
          const dmg = harmful && item ? this.damageAmount(item.effects) : null;
          const killable = (i: string) => dmg !== null && view.cards[i] && this.T(chars, i) - (s.overlay.damage?.[i] ?? 0) <= dmg;
          // "Destroy" does nothing to an indestructible permanent (702.12b): the last choice.
          const destroys = !!item && JSON.stringify(item.effects).includes('"kind":"destroy"');
          const futile = (i: string) => destroys && !!view.cards[i] && this.kw(chars, i, 'indestructible');
          const tv = (i: string) => val(i) + (harmful && ctl(i) !== this.seat ? this.targetBonus(view, chars, i) + (killable(i) ? 100 : 0) - (futile(i) ? 200 : 0) : 0);
          const sorted = [...pool].sort((a, b) => harmful && ctl(a) === this.seat ? val(a) - val(b) : tv(b) - tv(a));
          const n = Math.max(q.min, Math.min(q.max, harmful ? 3 : 1, sorted.length));
          const pick = harmful && !theirs.length && q.min === 0 ? [] : sorted.slice(0, n);
          set(`target ${pick.map((p) => `${this.nameOf(view, p)}${ctl(p) === this.seat ? ' (mine)' : ''}`).join(', ') || 'none'} — ${harmful ? 'removal' : 'help'}`);
          return pick;
        }
        // Costs and "you choose" lists: give up the least, take the most.
        const losing = /sacrifice|discard|exile|destroy|put .* bottom|return .* to .* hand/i.test(q.text);
        // The creature it planned to give up to a Birthing Pod-style ability: that one.
        if (losing && this.podSac && q.among.includes(this.podSac) && q.min <= 1 && q.max >= 1 && /sacrific/i.test(q.text)) {
          const pick = this.podSac;
          this.podSac = null;
          set(`give up ${this.nameOf(view, pick)} (the cheapest, for a better creature)`);
          return [pick];
        }
        // A discard keeps what it needs: lands while it is short of them, spells it can cast soon (PC-30).
        const discarding = losing && /discard/i.test(q.text) && q.among.every((i) => me.zones.hand.includes(i));
        const lands = me.zones.battlefield.filter((i) => isLandLine(view.defs[view.cards[i]?.defId]?.typeLine)).length;
        const landsInHand = me.zones.hand.filter((i) => isLandLine(view.defs[view.cards[i]?.defId]?.typeLine)).length;
        const keepWorth = (i: string) => {
          const d = view.defs[view.cards[i]?.defId];
          if (isLandLine(d?.typeLine)) return lands + landsInHand <= 5 ? 20 : lands >= 7 ? 0 : 4;
          const mv = d?.manaValue ?? 0;
          return mv <= lands + 1 ? 6 + mv : 2 - (mv - lands) * 0.1;
        };
        const worth = discarding ? keepWorth : val;
        const sorted = [...q.among].sort((a, b) => (losing ? worth(a) - worth(b) : worth(b) - worth(a)));
        const n = losing ? q.min : Math.max(q.min, q.max === Infinity ? q.among.length : Math.min(q.max, q.among.length));
        const pick = sorted.slice(0, n);
        set(`${losing ? 'give up' : 'choose'} ${pick.map((p) => this.nameOf(view, p)).join(', ') || 'none'}`);
        return pick;
      }
    }
  }

  private option(view: TableState, q: Extract<Question, { kind: 'choose_option' }>, chars: CharsOf): Answer {
    const text = q.text;
    if (/attack whom|attacks whom/i.test(text)) {
      // The opponent with the lowest life and fewest blockers (never split the attack).
      const opts = q.options.map((o, i) => ({ o, i })).filter((x) => !/Split/.test(x.o));
      const seatOf = (label: string) => view.players.find((p) => label.endsWith(p.name))?.seat;
      const scored = opts.map((x) => {
        const seat = seatOf(x.o);
        const p = seat !== undefined ? view.players[seat] : null;
        const blockers = p ? p.zones.battlefield.filter((i) => view.cards[i]?.controller === p.seat && !view.cards[i].tapped && this.isCreature(chars, i)).length : 9;
        return { ...x, score: (p?.life ?? 99) + blockers * 4 };
      }).sort((a, b) => a.score - b.score);
      const pick = scored[0]?.i ?? 0;
      this.lastWhy = `attack ${q.options[pick]}`;
      return pick;
    }
    if (/blocks which attacker/i.test(text)) {
      const blocker = [...this.plannedBlocks.keys()].find((b) => text.includes(this.nameOf(view, b)));
      const want = blocker ? this.plannedBlocks.get(blocker) : undefined;
      const wantName = want ? this.nameOf(view, want) : '';
      const k = Math.max(0, q.options.findIndex((o) => wantName && o.startsWith(wantName)));
      if (blocker) this.plannedBlocks.delete(blocker);
      this.lastWhy = `block ${q.options[k]}`;
      return k;
    }
    const COLOURS: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    if (q.options.length >= 2 && q.options.every((o) => COLOURS[o.toLowerCase()])) {
      const mine = [...view.players[this.seat].zones.hand, ...view.players[this.seat].zones.battlefield].flatMap((i) => view.defs[view.cards[i]?.defId]?.colors ?? []);
      const k = q.options.map((o, i) => ({ i, n: mine.filter((c) => c === COLOURS[o.toLowerCase()]).length })).sort((a, b) => b.n - a.n)[0].i;
      this.lastWhy = `colour ${q.options[k]} (most of my cards)`;
      return k;
    }
    if (/creature type/i.test(text)) {
      const types = this.myCreatures(view, chars).flatMap((i) => (chars(i)?.typeLine ?? '').split(' — ')[1]?.split(' ') ?? []);
      const k = q.options.map((o, i) => ({ i, n: types.filter((t) => t === o).length })).sort((a, b) => b.n - a.n)[0];
      if (k && k.n > 0) { this.lastWhy = `creature type ${q.options[k.i]} (most of my creatures)`; return k.i; }
    }
    const k = this.weights.randomness > 0 && q.options.length > 1 && this.rng() < this.weights.randomness ? Math.floor(this.rng() * q.options.length) : 0;
    this.lastWhy = `option "${q.options[k]}"`;
    return k;
  }

  // ── Combat ──

  /** The damage it deals in combat (combatMaths for the table being decided on; power otherwise). */
  private P(chars: CharsOf, i: string) { return this.memo?.chars === chars && this.memo.dmg ? this.memo.dmg(i) : chars(i)?.power ?? 0; }
  private T(chars: CharsOf, i: string) { return chars(i)?.toughness ?? 0; }
  private kw(chars: CharsOf, i: string, k: string) { return chars(i)?.keywords.includes(k) ?? false; }

  /**
   * Can `b` block `a`, the two alone (509.1a-b)? The engine's own pair check (evasion keywords, "can't be blocked
   * by creatures with power 2 or less", "can't block", menace aside), on the real combat or, while planning an
   * attack, on one where `a` attacks `b`'s controller. Memoised per table seen.
   */
  private canBlock(chars: CharsOf, b: string, a: string) {
    const m = this.memo;
    const old = () => !(this.kw(chars, a, 'flying') && !this.kw(chars, b, 'flying') && !this.kw(chars, b, 'reach')) && !(this.kw(chars, a, 'shadow') && !this.kw(chars, b, 'shadow')) && !this.kw(chars, a, 'unblockable');
    if (!m || m.chars !== chars) return old();
    const key = `${b}|${a}`;
    m.blocks ??= new Map();
    const hit = m.blocks.get(key);
    if (hit !== undefined) return hit;
    let ok: boolean;
    try {
      const t = m.ev.table;
      const real = m.ev.overlay.combat;
      const defender = t.cards[b]?.controller ?? 0;
      const combat = real?.attackers.some((x) => x.iid === a) ? real
        : { attackingSeat: t.cards[a]?.controller ?? 0, attackers: [{ iid: a, defender, blockedBy: [], blocked: false }], blockers: {}, struckFirst: [], damageSteps: 0 };
      // (Tapped now is the caller's to judge: the pair check sees it untapped.)
      const untapped = t.cards[b]?.tapped ? { ...t, cards: { ...t.cards, [b]: { ...t.cards[b], tapped: false } } } : t;
      ok = blockRestriction({ table: untapped, overlay: { ...m.ev.overlay, combat } }, this.behaviourOf, b, a, untapped === t ? chars : undefined) === null;
    } catch { ok = old(); }
    m.blocks.set(key, ok);
    return ok;
  }

  /** Commander damage `a` has dealt to `seat` so far (903.10a), or null when `a` isn't a commander. */
  private cmdSoFar(view: TableState, a: string, seat: SeatId): number | null {
    const c = view.cards[a];
    if (!c?.commander) return null;
    return view.players[seat]?.commanderDamage?.[`${c.owner}:${c.defId}`] ?? 0;
  }

  /**
   * Poison counters `a` gives the player it hits with combat damage: infect (its damage, 702.90b), toxic N (702.164c),
   * and its controller's triggers "whenever a creature you control [with deathtouch] deals combat damage to a player,
   * that player gets N poison counters" (Fynn, the Fangbearer).
   */
  private poisonOf(view: TableState, chars: CharsOf, a: string): number {
    const c = chars(a);
    if (!c) return 0;
    let n = (c.keywords.includes('infect') ? this.P(chars, a) : 0) + toxicValue(view, { iid: a, keywords: c.keywords });
    const owner = view.cards[a]?.controller;
    for (const p of view.players[owner ?? -1]?.zones.battlefield ?? []) {
      for (const ab of this.bOf(view, p)?.faces[view.cards[p]?.faceIndex ?? 0]?.abilities ?? []) {
        if (ab.kind !== 'triggered' || ab.event.on !== 'deals_combat_damage_to_player') continue;
        const what = ab.event.what as { quantifier?: string; hasKeyword?: string } | undefined;
        if (what?.quantifier === 'this' ? p !== a : what?.hasKeyword && !c.keywords.includes(what.hasKeyword.toLowerCase())) continue;
        for (const e of ab.effects) if (e.kind === 'add_counters' && e.counter === 'poison' && typeof e.amount === 'number') n += e.amount;
      }
    }
    return n;
  }

  /** Does `x` kill `y` in a fight between them? */
  private kills(chars: CharsOf, x: string, y: string) {
    return this.P(chars, x) > 0 && (this.P(chars, x) >= this.T(chars, y) || this.kw(chars, x, 'deathtouch'));
  }

  /**
   * Which creatures attack. All of them when the attack is lethal even if every blocker blocks the
   * biggest attackers it can. Otherwise each attacks only when no blocker can kill it, or every
   * blocker that can is a fair trade; and creatures stay home while the opponents' swing back would
   * be lethal without them.
   */
  attackers(view: TableState, q: Extract<Question, { kind: 'choose_objects' }>, chars: CharsOf): string[] {
    // The candidates are the engine's legal attackers (a wall under Arcades among them); their damage is the engine's too.
    this.combatMaths(view);
    const me = view.players[this.seat];
    const w = this.weights;
    const P = (i: string) => this.P(chars, i);
    const val = (i: string) => this.value(view, chars, i);
    // Small creatures that tap for mana or an ability do more at home.
    const utility = (iid: string) => P(iid) <= 1 && !isLandLine(view.defs[view.cards[iid]?.defId]?.typeLine) && (this.bOf(view, iid)?.faces[view.cards[iid]?.faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.costs.some((x) => x.kind === 'tap'));
    const cands = q.among.filter((iid) => P(iid) > 0 && !utility(iid)).sort((a, b) => P(b) - P(a));
    if (!cands.length) { this.lastWhy = 'attack with nobody (no attacker worth sending)'; return []; }
    const opps = view.players.filter((p) => p.seat !== this.seat && !p.lost);
    const poisonPer = new Map(cands.map((i) => [i, this.poisonOf(view, chars, i)]));
    const poisons = [...poisonPer.values()].some((n) => n > 0);
    // A poison deck goes for the player closest to ten poison counters (704.5c); otherwise the lowest life.
    const target = [...opps].sort((a, b) => (poisons ? (b.poison ?? 0) - (a.poison ?? 0) : 0) || a.life - b.life)[0];
    if (!target) return [];
    const theirs = this.opponentsCreatures(view, chars);
    const blockers = theirs.filter((b) => view.cards[b]?.controller === target.seat && !view.cards[b]?.tapped);

    // Lethal through the best blocks: each blocker stops the biggest attacker it can block. Life damage and poison
    // counters both count (infect damage is poison, not life); trample with deathtouch needs only 1 on a blocker (702.2c).
    const hit = (a: string, n: number) => (this.kw(chars, a, 'infect') ? { dmg: 0, poison: n > 0 ? (poisonPer.get(a) ?? 0) - P(a) + n : 0 } : { dmg: n, poison: n > 0 ? poisonPer.get(a) ?? 0 : 0 });
    let cmdLethal = false;
    const reach = (list: string[]) => {
      const free = new Set(blockers);
      let dmg = 0, poison = 0;
      cmdLethal = false;
      const add = (x: { dmg: number; poison: number }, a?: string) => {
        dmg += x.dmg; poison += x.poison;
        // 903.10a: 21 combat damage from one commander.
        const so = a ? this.cmdSoFar(view, a, target.seat) : null;
        if (so !== null && x.dmg > 0 && so + x.dmg >= 21) cmdLethal = true;
      };
      for (const a of list) {
        const b = [...free].find((x) => this.canBlock(chars, x, a));
        const menace = this.kw(chars, a, 'menace');
        if (b && (!menace || free.size >= 2)) {
          free.delete(b);
          if (menace) { const b2 = [...free].find((x) => x !== b && this.canBlock(chars, x, a)); if (b2) free.delete(b2); }
          if (this.kw(chars, a, 'trample')) add(hit(a, Math.max(0, P(a) - (this.kw(chars, a, 'deathtouch') ? 1 : this.T(chars, b)))), a);
          continue;
        }
        add(hit(a, P(a)), a);
      }
      return { dmg, poison };
    };
    const through = (list: string[]) => reach(list).dmg;
    const all = reach(cands);
    if (all.dmg >= target.life || (all.poison > 0 && (target.poison ?? 0) + all.poison >= 10) || cmdLethal) {
      this.lastWhy = cmdLethal && all.dmg < target.life ? `all in: 21 commander damage through the best blocks with ${cands.map((i) => this.nameOf(view, i)).join(', ')}`
        : all.dmg >= target.life
        ? `all in: lethal through the best blocks (${all.dmg} ≥ ${target.life}) with ${cands.map((i) => this.nameOf(view, i)).join(', ')}`
        : `all in: ten poison through the best blocks (${target.poison ?? 0} + ${all.poison}) with ${cands.map((i) => this.nameOf(view, i)).join(', ')}`;
      return cands;
    }

    const good = cands.filter((a) => {
      const able = blockers.filter((b) => this.canBlock(chars, b, a) && !(this.kw(chars, a, 'menace') && blockers.length < 2));
      const killers = able.filter((b) => this.kills(chars, b, a));
      if (!killers.length) {
        // Two blockers that kill it together (their damage adds up), unless it takes one worth as much with it.
        if (this.kw(chars, a, 'indestructible')) return true;
        const pair = able.length >= 2 && [...able].sort((x, y) => P(y) - P(x)).slice(0, 2).reduce((n, b) => n + P(b), 0) >= this.T(chars, a);
        return !pair || able.some((b) => this.kills(chars, a, b) && val(a) <= val(b) * w.tradeRatio);
      }
      // Every block that kills it loses the blocker too, and that blocker is worth about as much.
      return killers.every((b) => this.kills(chars, a, b) && val(a) <= val(b) * w.tradeRatio);
    });
    // Judged as a set: each blocker stops one attacker at most. With more than twice as many attackers as they have
    // blockers, the wide attack goes (what gets through is real damage), the swing-back guard below still applies.
    const wide = good.length < cands.length && cands.length >= 2 * blockers.length + 1 && through(cands) >= Math.min(target.life, 4);

    // The swing back: their creatures (all untap) against my life, minus what stays home to block.
    const vigilant = (i: string) => this.kw(chars, i, 'vigilance');
    const home = (attacking: string[]) => this.myCreatures(view, chars).filter((i) => !attacking.includes(i) || vigilant(i));
    // Each creature at home stops one of theirs it can block (flying needs flying or reach); trample gets past it.
    const crackBack = (attacking: string[]) => {
      const free = home(attacking);
      let n = 0;
      for (const t of [...theirs].sort((a, b) => P(b) - P(a))) {
        const b = free.find((x) => this.canBlock(chars, x, t));
        if (!b) { n += P(t); continue; }
        free.splice(free.indexOf(b), 1);
        if (this.kw(chars, t, 'trample')) n += Math.max(0, P(t) - this.T(chars, b));
      }
      return n;
    };
    const out = [...(wide ? cands : good)];
    while (out.length && me.life - crackBack(out) <= w.safetyLife) {
      // Keep the toughest attacker home (it blocks best).
      const keep = [...out].filter((i) => !vigilant(i)).sort((a, b) => this.T(chars, b) - this.T(chars, a))[0];
      if (!keep) break;
      out.splice(out.indexOf(keep), 1);
    }
    this.lastWhy = out.length
      ? `attack with ${out.map((i) => `${this.nameOf(view, i)} ${P(i)}/${this.T(chars, i)}`).join(', ')}`
      : `no attack (${good.length ? 'kept home against the swing back' : 'every attack loses a creature for nothing'})`;
    return out;
  }

  /**
   * Blocks: a blocker that survives, or one that kills the attacker and is worth no more; two that
   * kill it together; and chump blocks once the damage coming through would leave it at
   * `chumpLife` or less (always when it would be lethal).
   */
  blockers(view: TableState, q: Extract<Question, { kind: 'choose_objects' }>, s: RulesSnapshot, chars: CharsOf): string[] {
    const combat = s.overlay.combat;
    this.combatMaths(view);
    const me = view.players[this.seat];
    const attackers = (combat?.attackers ?? []).filter((a) => a.defender === this.seat && view.cards[a.iid]).map((a) => a.iid);
    const P = (i: string) => this.P(chars, i);
    const T = (i: string) => this.T(chars, i);
    const kw = (i: string, k: string) => this.kw(chars, i, k);
    const val = (i: string) => this.value(view, chars, i);
    const incoming = attackers.reduce((n, a) => n + P(a), 0);
    const free = new Set(q.among);
    const plan = new Map<string, string>();
    let left = incoming;
    const block = (b: string, a: string) => { plan.set(b, a); free.delete(b); };
    for (const a of [...attackers].sort((x, y) => P(y) - P(x))) {
      const able = [...free].filter((b) => this.canBlock(chars, b, a)).sort((x, y) => val(x) - val(y));
      const survive = able.find((b) => T(b) > P(a) && !kw(a, 'deathtouch'));
      const kill = able.find((b) => this.kills(chars, b, a) && val(b) <= val(a));
      const pair = able.length >= 2 && (kw(a, 'menace') || !(survive ?? kill)) ? (() => {
        for (let i = 0; i < able.length; i++) for (let j = i + 1; j < able.length; j++) {
          if (P(able[i]) + P(able[j]) >= T(a) && val(able[i]) + val(able[j]) <= val(a) * 2 + 2) return [able[i], able[j]];
        }
        return null;
      })() : null;
      if (pair) { for (const b of pair) block(b, a); if (!kw(a, 'trample')) left -= P(a); continue; }
      if (kw(a, 'menace')) continue;
      const b = survive ?? kill;
      if (!b) continue;
      block(b, a);
      left -= kw(a, 'trample') ? Math.min(P(a), T(b)) : P(a);
    }
    // 903.10a: a commander whose damage would reach 21 is chumped first, whatever the life total.
    for (const a of attackers.filter((x) => ![...plan.values()].includes(x))) {
      const so = this.cmdSoFar(view, a, this.seat);
      if (so === null || so + P(a) < 21 || kw(a, 'menace')) continue;
      const b = [...free].filter((x) => this.canBlock(chars, x, a)).sort((x, y) => val(x) - val(y))[0];
      if (!b) continue;
      block(b, a);
      left -= kw(a, 'trample') ? Math.min(P(a), T(b)) : P(a);
    }
    // Chump blocks: the biggest unblocked attackers first, with the least valuable creatures.
    const unblocked = attackers.filter((a) => ![...plan.values()].includes(a)).sort((x, y) => P(y) - P(x));
    for (const a of unblocked) {
      if (me.life - left > this.weights.chumpLife) break;
      if (kw(a, 'menace')) continue;
      const b = [...free].filter((x) => this.canBlock(chars, x, a)).sort((x, y) => val(x) - val(y))[0];
      if (!b) continue;
      block(b, a);
      left -= kw(a, 'trample') ? Math.min(P(a), T(b)) : P(a);
    }
    // Poison (704.5c): chump the attackers that would bring this player to ten poison counters, most poison first.
    const poisonIn = (a: string) => this.poisonOf(view, chars, a);
    let poisonLeft = attackers.filter((a) => ![...plan.values()].includes(a) || kw(a, 'trample')).reduce((n, a) => n + poisonIn(a), 0);
    for (const a of attackers.filter((x) => ![...plan.values()].includes(x) && poisonIn(x) > 0).sort((x, y) => poisonIn(y) - poisonIn(x))) {
      if ((me.poison ?? 0) + poisonLeft < 10) break;
      if (kw(a, 'menace')) continue;
      const b = [...free].filter((x) => this.canBlock(chars, x, a)).sort((x, y) => val(x) - val(y))[0];
      if (!b) continue;
      block(b, a);
      if (!kw(a, 'trample')) poisonLeft -= poisonIn(a);
    }
    this.plannedBlocks = plan;
    this.lastWhy = plan.size ? `block: ${[...plan].map(([b, a]) => `${this.nameOf(view, b)} → ${this.nameOf(view, a)}`).join(', ')} (incoming ${incoming}, life ${me.life})` : `no blocks (incoming ${incoming}, life ${me.life})`;
    return [...plan.keys()];
  }
}
