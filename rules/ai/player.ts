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
 *   - a land that taps for mana uses its other {T} abilities only once nothing is left to cast (see withPriority);
 *   - modes, the best of several abilities, X and sweepers are chosen by what they would do to this board (worth.ts);
 *   - mana is paid so that the least of it is wasted, through Signets and filter lands when needed (pay.ts).
 * Every question gets a legal answer; the driver falls back to the engine's plain answer if not.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import type { SeatId, TableState } from '@/game/types';
import { isPlaceholder } from '@/game/view';
import { charsFor, summoningSick, type CharsOf } from '@/rules/engine/characteristics';
import { attackChoices, blockChoices, blockRestriction, combatDamageOf, mustBlockAttacker } from '@/rules/engine/combat';
import { altCosts } from '@/rules/engine/altCosts';
import { spellCost } from '@/rules/engine/costs';
import { activationProblem, landsLeft, timingProblem } from '@/rules/engine/timing';
import { evalCondition } from '@/rules/engine/conditions';
import { exiledWithGrant, playerCant, untapDuring } from '@/rules/engine/restrictions';
import { keywordCost } from '@/rules/engine/keywordAbilities';
import { toxicValue, withAllGranted } from '@/rules/engine/keywordAbilities';
import { addPool, costTotal, parseCost, payFromPool, poolTotal, sourcesCover, type CostParts, type ManaKey, type ManaPool, type ManaSource } from '@/rules/engine/mana';
import { choosePayment, type FilterSource } from './pay';
import { targetCheck, wardsOf, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { abilityMana, manaYields, yieldColours } from '@/rules/engine/manaBoost';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { targetSlots, type Answer, type ManaAsk, type Question } from '@/rules/stack/resolve';
import { afterTiedMana, autoPayment, strictSources, tapReluctance, usableSource } from '@/rules/engine/manaSources';
import type { Considered, Opponent, Rng, StayedHome, Weights } from './types';
import { NORMAL } from './weights';
import { isModalDfc } from '@/rules/engine/halves';
import { activeStatics, levelOf } from '@/rules/engine/statics';
import { faceUpCost } from '@/rules/engine/faceDown';
import { pickWithinTotal } from '@/rules/engine/sandbox';
import { normName, type GamePlan, type TargetKind } from './plan';
import { turnMeta } from '@/rules/state/overlay';
import { actsOn, attachPolarity, condEnv, costProblem, amountNow, ownLifeLoss, polarity, targetSideProblem, usefulNow, type UsefulCtx } from './useful';
import type { Cost, ObjectSpec } from '@/rules/behaviour/types';
import { COUNTERS_THAT_ACT, faceDamage, fitting, flat, readsCounter, targetPlayerLoss, targetPlayerSwing, withX, worthOf, type WorthCtx } from './worth';

/** Alternative costs that cast a card from its owner's graveyard. */
const FROM_YARD = new Set(['flashback', 'escape', 'retrace', 'disturb', 'jump-start']);

const HARMFUL = new Set(['destroy', 'exile', 'damage', 'bounce', 'counter_spell', 'tap', 'gain_control', 'sacrifice', 'remove_counters', 'lose_life', 'discard', 'mill', 'phase_out']);

/** The card types of the front face ("Artifact // Land" is an artifact until it is turned over). */
const frontType = (tl: string | null | undefined) => (tl ?? '').split(' // ')[0].split(' — ')[0];
const isLandLine = (tl: string | null | undefined) => /\bLand\b/.test(frontType(tl));
/**
 * What a question asks the player to do, in the engine's own words only: without the player's name in front, the
 * names of cards ("Exile the Weak — choose …" is not an exile), what follows from a yes or a no, or the notes in brackets.
 */
export function instruction(view: TableState, seat: SeatId, text: string): string {
  const who = view.players[seat]?.name ?? '';
  let t = who && text.startsWith(who) ? text.slice(who.length) : text;
  const names = new Set<string>();
  for (const d of Object.values(view.defs)) for (const n of [d.name, ...d.name.split(' // ')]) if (n && t.includes(n)) names.add(n);
  for (const n of [...names].sort((a, b) => b.length - a.length)) t = t.split(n).join('◆');
  return t.replace(/\bIf you (?:do|don't|don’t)\b[\s\S]*$/, '').replace(/\([^()]*\)/g, '').trim();
}
/** Is this card a land, by the face that is up (the front one anywhere but on the battlefield)? */
export function landCard(view: TableState, iid: string): boolean {
  const c = view.cards[iid];
  const def = c && view.defs[c.defId];
  if (!def) return false;
  const face = c.faceIndex ?? 0;
  return isLandLine(face ? def.faces?.[face]?.typeLine ?? (def.typeLine ?? '').split(' // ')[face] ?? def.typeLine : def.typeLine);
}
/** The faces this card in hand can be played as a land with (712.8a: a modal double-faced card either face, a transforming one its front only). */
export function landFaces(view: TableState, iid: string): number[] {
  const def = view.defs[view.cards[iid]?.defId ?? ''];
  if (!def) return [];
  if (def.faces?.length === 2 && isModalDfc(def)) return [0, 1].filter((k) => isLandLine(def.faces![k]?.typeLine));
  return isLandLine(def.typeLine) ? [0] : [];
}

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
  return a.kind === 'cast' ? `cast:${a.iid}` : a.kind === 'activate' ? `act:${a.iid}:${a.index}` : a.kind === 'play_land' ? `land:${a.iid}${a.face ? `:${a.face}` : ''}` : a.kind;
}

/** What each target of a spell or ability may be now (targetCheck). */
type LegalTargets = NonNullable<ReturnType<typeof targetCheck>['legal']>;

/** Paying life for mana stops when it would leave less than this. */
const SAFE_LIFE = 5;

export interface AiOptions {
  weights?: Weights;
  /** LABS "Smart AI": the deck's game plan (plan.ts), already checked against the deck. */
  plan?: GamePlan | null;
  /** Only used when `weights.randomness` or `weights.skipDevelop` is above 0, and for die rolls. */
  rng?: Rng;
}


/** The ninjutsu main 1 keeps mana for: the card, the sources to leave untapped, what the swap brings and costs. */
interface NinjaPlan { iid: string; keep: string[]; gain: number; cost: number }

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
  /** The plan's "not now": held for a response, or for a card that has to be out first ("do not cast A unless B is on the battlefield"). */
  private planHolds(view: TableState, iid: string): 'response' | 'only_with' | null {
    if (!this.plan) return null;
    if (this.planRules(view, iid, 'hold_for_response').length) return 'response';
    return this.planRules(view, iid, 'only_with').some((r) => r.other && !this.haveOut(view, r.other)) ? 'only_with' : null;
  }
  /** Set while the cards the plan holds are weighed too: nothing else can be cast (findCast). */
  private lettingGo = false;
  /**
   * With nothing else to cast, may a card the plan holds be cast after all? A plan is written before the game: it orders
   * the plays, it never leaves the mana unused turn after turn. Held for a response: removal, which the computer can't use
   * in response (protection and tricks stay held). Held for another card: its commander, and any permanent while its board
   * is nearly empty or that other card is neither in its hand nor in its command zone; a finisher only on a bare board.
   */
  private letsGo(view: TableState, iid: string, held: 'response' | 'only_with', permanent: boolean, removal: boolean): boolean {
    if (!this.lettingGo) return false;
    if (held === 'response') return permanent || removal;
    if (!permanent) return false;
    if (view.cards[iid]?.commander) return true;
    const me = view.players[this.seat];
    const out = me.zones.battlefield.filter((i) => view.cards[i] && !landCard(view, i) && !view.cards[i].isToken).length;
    if (this.planCard(view, iid)?.role === 'finisher') return out === 0;
    const near = [...me.zones.hand, ...me.zones.command].map((i) => normName(this.cardName(view, i)));
    return out < 3 || this.planRules(view, iid, 'only_with').every((r) => !r.other || this.haveOut(view, r.other) || !near.includes(normName(r.other)));
  }
  /** Score from the plan for casting this card now (0 without a plan). */
  private planScore(view: TableState, iid: string): number {
    if (!this.plan) return 0;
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
  /** Ward (702.21a) it can't pay with this much mana left (or this little life, or this small a hand): the spell would be countered. */
  private warded(view: TableState, chars: CharsOf, iid: string, spare: number): boolean {
    const kws = chars(iid)?.keywords ?? [];
    if (!kws.some((k) => /^ward\b/i.test(k))) return false;
    const me = view.players[this.seat];
    let mana = 0, life = 0, cards = 0;
    for (const w of wardsOf(view, this.behaviourOf, iid, kws)) for (const c of w.costs ?? []) {
      if (c.kind === 'mana') mana += costTotal(parseCost(c.mana));
      else if (c.kind === 'pay_life' && typeof c.amount === 'number') life += c.amount;
      else if (c.kind === 'discard') cards += typeof c.amount === 'number' ? c.amount : 1;
    }
    return mana > Math.max(0, spare) || (life > 0 && life >= me.life) || cards > me.zones.hand.length;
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

  // ── What it weighed (the decision log) ──

  /** By play (`cast:<iid>`, `act:<iid>:<index>`, a target's id…): what was noted about it in this decision. */
  private notes = new Map<string, { verb: string; iid: string | null; value?: number; why?: string }>();
  private notedOn: TableState | null = null;
  /** The play decided on: its key in `notes`, and its words when it isn't there. */
  private picked: { key: string; what: string; why: string } | null = null;
  private note(key: string, verb: string, iid: string | null, why?: string, value?: number) {
    // (A play that got a value stays with it: a later pass over the same permanent says less.)
    if (value === undefined && this.notes.get(key)?.value !== undefined) return;
    this.notes.set(key, { verb, iid, ...(value !== undefined ? { value } : {}), ...(why ? { why } : {}) });
  }
  /** The last decision: the chosen play first, then the best others, then those passed over with the reason; worked out only when read. */
  get considered(): readonly Considered[] {
    const view = this.notedOn, p = this.picked;
    if (!view || !p) return [];
    const words = (n: { verb: string; iid: string | null }) => `${n.verb}${n.iid === null ? '' : ` ${/^p\d+$/.test(n.iid) ? view.players[Number(n.iid.slice(1))]?.name ?? n.iid : this.nameOf(view, n.iid)}`}`;
    const round = (v: number) => Math.round(v * 10) / 10;
    const mine = this.notes.get(p.key);
    const out: Considered[] = [{ what: mine ? words(mine) : p.what, ...(mine?.value !== undefined ? { value: round(mine.value) } : {}), why: p.why, chosen: true }];
    const mv = (iid: string | null) => (iid ? view.defs[view.cards[iid]?.defId]?.manaValue ?? 0 : 0);
    const rank = (n: { value?: number; why?: string }) => (n.value !== undefined ? 0 : n.why === "can't pay" ? 2 : 1);
    const others = [...this.notes].filter(([k]) => k !== p.key).map(([, n]) => n).sort((a, b) => rank(a) - rank(b) || (b.value ?? 0) - (a.value ?? 0) || mv(b.iid) - mv(a.iid));
    const said = new Set(out.map((x) => x.what));
    for (const n of others) {
      if (out.length >= 5) break;
      const what = words(n);
      if (said.has(what)) continue; // copies of a card are one play
      said.add(what);
      out.push({ what, ...(n.value !== undefined ? { value: round(n.value) } : {}), ...(n.why ? { why: n.why } : {}) });
    }
    return out;
  }

  /** Creatures that stayed out of the attack just declared, or were kept in hand past main 1 on purpose; copies counted together. */
  get stayedHome(): readonly StayedHome[] {
    const view = this.notedOn;
    if (!view) return [];
    const by = new Map<string, { n: number; what: string; why: string }>();
    for (const [key, n] of this.notes) {
      if (!n.iid || !n.why) continue;
      const kept = key.startsWith('cast:') && /^(held for ninjutsu|waits for main 2)/.test(n.why);
      if (!key.startsWith('home:') && !kept) continue;
      const what = this.nameOf(view, n.iid), k = `${what}|${n.why}`;
      const had = by.get(k);
      if (had) had.n++; else by.set(k, { n: 1, what, why: n.why });
    }
    return [...by.values()].slice(0, 20).map((x) => ({ what: x.n > 1 ? `${x.what} ×${x.n}` : x.what, why: x.why }));
  }

  noteRefusal(key: string, turn: number) {
    this.newTurn(turn);
    this.memo = null; // what it chose for this table no longer stands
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
  private memo: { view: TableState; ev: EngineView; chars?: CharsOf; dmg?: (iid: string) => number; /** What each creature's {T} ability would do in main 2 (homeWork). */ work?: Map<string, number>; /** landKeep, per player. */ lands?: Map<SeatId, number>; sources: Map<string, ManaSource[]>; filters?: FilterSource[]; cast?: { action: RulesAction | null; why: string; notes?: Map<string, { verb: string; iid: string | null; value?: number; why?: string }> }; /** `now`: each permanent's abilities at the moment. */ now?: Map<string, CardBehaviour | null>; /** My creatures that untap before an opponent attacks. */ wakes?: Set<string>; /** Does any static on the table give abilities? */ gives?: boolean; /** Permanents an effect gave abilities to, or made something else. */ touched?: Set<string>; /** payFor's answers (nothing kept back). */ pays?: Map<string, { sources: { iid: string; index: number }[] } | 'none' | null>; /** Can the engine take this activation now (timing and targets), by key? */ legal?: Map<string, boolean>; /** Colours its permanents can make (missingColours). */ colours?: Set<ManaKey>; taxes?: Map<string, Map<SeatId, string | null>> | null; specific?: Map<string, ManaSource[]>; blocks?: Map<string, boolean> } | null = null;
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

  /**
   * A permanent's abilities as they are now, numbered as the engine numbers them: what other cards gave it, and
   * without those it lost (a land that became a Forest only taps for {G}).
   */
  private now(view: TableState, iid: string) {
    const m = this.memoFor(view);
    m.now ??= new Map();
    let b = m.now.get(iid);
    if (b === undefined) {
      const own = this.bOf(view, iid);
      // (The full reading only for a permanent something changed: it is the dear part of a decision.)
      m.gives ??= activeStatics(m.ev, this.behaviourOf).some((x) => (x.effect.kind === 'grant_all' || x.effect.kind === 'animate') && !!x.effect.abilities?.length);
      m.touched ??= new Set([...(m.ev.overlay.effects ?? []).flatMap((x) => (x.kind === 'grant' || x.kind === 'becomes' ? [x.iid] : [])), ...Object.keys(m.ev.overlay.copyExceptions ?? {})]);
      const ch = this.charsOf(view)(iid);
      const printed = JSON.stringify(own?.faces[view.cards[iid]?.faceIndex ?? 0]?.abilities.flatMap((x) => (x.kind === 'keyword' ? [x.name.toLowerCase()] : [])) ?? []);
      const same = !m.gives && !m.touched.has(iid) && !ch?.noAbilities && !ch?.keywords.some((k) => / /.test(k) && !printed.includes(k.split(' ')[0].toLowerCase()));
      b = same ? own : withAllGranted(m.ev, this.behaviourOf, iid, own);
      m.now.set(iid, b);
    }
    return b;
  }

  /** What a land that is a creature is worth to a player as a land, dying in combat or given up: more while they have few, or (its own) while its hand asks for more. */
  private landKeep(view: TableState, seat: SeatId): number {
    const m = this.memoFor(view);
    const known = (m.lands ??= new Map()).get(seat);
    if (known !== undefined) return known;
    const n = view.players.flatMap((p) => p.zones.battlefield).filter((i) => view.cards[i]?.controller === seat && landCard(view, i)).length;
    const short = seat === this.seat && view.players[seat].zones.hand.some((i) => view.cards[i] && !landCard(view, i) && (view.defs[view.cards[i].defId]?.manaValue ?? 0) > n);
    const worth = (n <= 4 ? 7 : n <= 6 ? 5.5 : n <= 8 ? 4 : 2.5) + (short ? 1 : 0);
    m.lands.set(seat, worth);
    return worth;
  }

  /** How much a permanent matters (to kill theirs, or to keep ours). */
  value(view: TableState, chars: CharsOf, iid: string): number {
    const c = view.cards[iid];
    if (!c) return 0;
    const ch = chars(iid);
    const def = view.defs[c.defId];
    let v = def?.manaValue ?? 0;
    if (/\bCreature\b/.test(ch?.typeLine ?? frontType(def?.typeLine))) v += (ch?.power ?? 0) + (ch?.toughness ?? 0);
    if (landCard(view, iid)) {
      const body = 2 + (ch?.power ?? 0) + (ch?.toughness ?? 0);
      const mine = c.controller === this.seat && this.isCreature(chars, iid) && view.players.some((p) => p.zones.battlefield.includes(iid));
      // One with a real body (PC-57) is risked as the creature it is, when that is less.
      v = this.pretend === iid ? body : mine ? ((ch?.power ?? 0) >= 2 ? Math.min(body, this.landKeep(view, this.seat)) : this.landKeep(view, this.seat)) : 0.5;
    }
    if (c.isToken) v *= 0.6;
    if (c.commander) v += 8;
    return v;
  }

  // ── Mana: the phone's pay step (useRulesEngine.manaSources / castOrActivate) ──

  manaSources(view: TableState, exclude?: string): ManaSource[] {
    const m = this.memoFor(view);
    const hit = m.sources.get(exclude ?? '');
    if (hit) return hit;
    // The whole list is worked out once; without one permanent it is the same list less that one.
    if (exclude) { const but = this.manaSources(view).filter((x) => x.iid !== exclude); m.sources.set(exclude, but); return but; }
    const ev = m.ev;
    const chars = this.charsOf(view);
    const out: ManaSource[] = [];
    m.sources.set(exclude ?? '', out);
    m.specific ??= new Map();
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || c.tapped || c.faceDown) continue;
      if (summoningSick(ev, chars, iid)) continue;
      // The order everybody's mana is tapped in (tapReluctance: a land that is a creature now, last of all), and besides:
      // before combat, a creature with power that can attack is tapped after the lands and rocks.
      const land = /\bLand\b/.test(chars(iid)?.typeLine ?? '');
      const fighter = !land && view.step === 'main1' && this.isCreature(chars, iid) && (chars(iid)?.power ?? 0) >= 2 && this.attackReady(view, chars, iid) ? 0.5 : 0;
      const b = this.now(view, iid);
      // Every {T} mana ability of the permanent (a painland's {C} and its coloured one, a talisman's): one source
      // for the permanent, making any of their colours; the pay step then picks the harmless ability that will do.
      const mine: ManaSource[] = [];
      (b?.faces[c.faceIndex]?.abilities ?? []).forEach((a, index) => {
        if (a.kind !== 'activated' || !a.isManaAbility || !a.costs.some((x) => x.kind === 'tap')) return;
        // (A little life for it, Mana Confluence's 1, is a price it pays while it isn't low.)
        const life = a.costs.reduce((n, x) => n + (x.kind === 'pay_life' ? (typeof x.amount === 'number' ? x.amount : 99) : 0), 0);
        if (life > 2 || (life > 0 && view.players[this.seat].life - life < SAFE_LIFE)) return;
        if (a.costs.some((x) => x.kind !== 'tap' && x.kind !== 'pay_life' && !(x.kind === 'sacrifice' && x.what.quantifier === 'this'))) return;
        if (activationProblem(ev, this.behaviourOf, this.seat, iid, c.faceIndex, index, a, b?.name)) return;
        const makes = abilityMana(ev, this.behaviourOf, this.seat, iid, a.effects);
        if (!makes || !poolTotal(makes)) return;
        const options = this.coloursOf(view, iid, a.effects);
        // (One that can make itself a creature is tapped after the mana rocks: untapped, it may attack once the spells are cast.)
        const mayFight = landCard(view, iid) && !!b?.faces[c.faceIndex]?.abilities.some((x) => x.kind === 'activated' && !!this.selfAnimation(x.effects));
        mine.push({ iid, index, makes, ...(options.length ? { options } : {}), rank: tapReluctance(ev, chars, iid, a, b!.faces[c.faceIndex].abilities) + (life ? 0.3 : 0) + (mayFight && !this.isCreature(chars, iid) ? 0.8 : 0) + fighter });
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

  /** The colours an undecided mana ability may make (one of several, or any combination of some); empty: any colour, or fixed mana. */
  private coloursOf(view: TableState, iid: string, effects: Effect[]): ManaKey[] {
    const ys = manaYields(this.ev(view), this.behaviourOf, this.seat, iid, effects);
    const one = yieldColours(ys);
    if (one.length) return one;
    const split = (ys ?? []).flatMap((y) => ('split' in y.made ? y.made.split.among : []));
    return split.length && split.length < 5 ? [...new Set(split)] : [];
  }

  /** Its untapped permanents whose {T} mana ability costs mana (Signets, filter lands) and makes more, or better, than it costs. */
  private filterSources(view: TableState): FilterSource[] {
    const m = this.memoFor(view);
    if (m.filters) return m.filters;
    const out: FilterSource[] = [];
    m.filters = out;
    const chars = this.charsOf(view);
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || c.tapped || c.faceDown) continue;
      const b = this.now(view, iid);
      (b?.faces[c.faceIndex]?.abilities ?? []).forEach((a, index) => {
        if (a.kind !== 'activated' || !a.isManaAbility || a.costs.length !== 2 || !a.costs.some((x) => x.kind === 'tap')) return;
        const cost = a.costs.find((x) => x.kind === 'mana');
        // (A colour chosen for all of it, or an amount that is counted, is asked as it's used: not paid with on its own.)
        if (cost?.kind !== 'mana' || costTotal(parseCost(cost.mana)) !== 1 || !a.effects.every((e) => e.kind === 'add_mana' && e.choice !== 'chosen_color')) return;
        if (summoningSick(m.ev, chars, iid) || activationProblem(m.ev, this.behaviourOf, this.seat, iid, c.faceIndex, index, a, b?.name)) return;
        const makes = abilityMana(m.ev, this.behaviourOf, this.seat, iid, a.effects);
        if (!makes || !poolTotal(makes)) return;
        const options = this.coloursOf(view, iid, a.effects);
        out.push({ iid, index, makes, mana: cost.mana, ...(options.length ? { options } : {}), rank: Math.max(1, tapReluctance(m.ev, chars, iid, a, b!.faces[c.faceIndex].abilities)) });
      });
    }
    return out;
  }

  /** The sources to tap for these parts (rules/ai/pay.ts): null when they can't be paid. */
  private pick(view: TableState, parts: CostParts, exclude?: string): { iid: string; index: number }[] | null {
    // More than everything it could tap for: no need to look for a way.
    if (costTotal(parts) > this.available(view)) return null;
    const pool = snapOf(view)!.pool?.[String(this.seat)];
    const all = this.manaSources(view, exclude);
    const sources = this.keepBack.size ? all.filter((x) => !this.keepBack.has(x.iid)) : all;
    const filters = this.filterSources(view).filter((f) => f.iid !== exclude && !this.keepBack.has(f.iid));
    const got = choosePayment(pool, parts, sources, filters);
    if (!got) return null;
    // (Through a filter the colours were matched as listed; otherwise each permanent uses its most harmless ability that will do.)
    return got.some((g) => filters.some((f) => f.iid === g.iid && f.index === g.index)) ? got.map((g) => ({ iid: g.iid, index: g.index })) : this.whichAbility(view, pool, parts, got);
  }
  /** Permanents not to tap for mana in the decision being made (animated lands about to attack, attackers whose tax is counted). */
  private keepBack = new Set<string>();

  /**
   * For each permanent the payment taps, the mana ability to use: the first that still pays the cost with the others
   * (harmless before one that deals damage, as `manaSources` ordered them).
   */
  private whichAbility(view: TableState, pool: ManaPool | undefined, parts: CostParts, got: ManaSource[]): { iid: string; index: number }[] {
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
    const m = this.memoFor(view);
    const key = `${iid}|${x}|${alt ? `${alt.alt}|${alt.label}|${alt.mana}` : ''}`;
    const known = this.keepBack.size ? undefined : m.pays?.get(key);
    if (known !== undefined) return known;
    const pay = this.payNow(view, iid, x, alt);
    if (!this.keepBack.size) (m.pays ??= new Map()).set(key, pay);
    return pay;
  }

  private payNow(view: TableState, iid: string, x: number, alt?: { mana: string; label: string; alt?: string }): { sources: { iid: string; index: number }[] } | 'none' | null {
    const s = snapOf(view)!;
    const now = spellCost(this.ev(view), this.behaviourOf, this.seat, iid, x, alt ?? null);
    // "Spells that target this cost {2} more": its targets come after this (601.2c), so it keeps enough for the dearest one.
    const tax = this.aims(view, iid) ? (now?.ifTargets ?? []).map((t) => t.mana).filter(Boolean).sort((a, b) => costTotal(parseCost(b)) - costTotal(parseCost(a)))[0] : undefined;
    const sc = tax ? spellCost(this.ev(view), this.behaviourOf, this.seat, iid, x, alt ?? null, [{ mana: tax, label: 'if it targets that' }]) : now;
    if (!sc || !costTotal(sc.parts)) return 'none';
    if (payFromPool(s.pool?.[String(this.seat)], sc.parts)) return 'none';
    const sources = this.pick(view, sc.parts);
    return sources ? { sources } : null;
  }

  /** Does casting this card choose a target? */
  private aims(view: TableState, iid: string): boolean {
    const c = view.cards[iid];
    return !!c && !!this.behaviourOf(c.copyOf ?? c.defId)?.faces[0]?.abilities.some((a) => (a.kind === 'spell' && targetSlots(a.effects).length > 0) || (a.kind === 'keyword' && a.name.toLowerCase() === 'enchant'));
  }

  payForAbility(view: TableState, iid: string, mana: string, x = 0): { sources: { iid: string; index: number }[] } | 'none' | null {
    const m = this.memoFor(view);
    const key = `ability|${iid}|${mana}|${x}`;
    const known = this.keepBack.size ? undefined : m.pays?.get(key);
    if (known !== undefined) return known;
    const pay = this.payAbilityNow(view, iid, mana, x);
    if (!this.keepBack.size) (m.pays ??= new Map()).set(key, pay);
    return pay;
  }

  private payAbilityNow(view: TableState, iid: string, mana: string, x: number): { sources: { iid: string; index: number }[] } | 'none' | null {
    const s = snapOf(view)!;
    const parts = parseCost(mana, x);
    if (!costTotal(parts) || payFromPool(s.pool?.[String(this.seat)], parts)) return 'none';
    const sources = this.pick(view, parts, iid);
    return sources ? { sources } : null;
  }

  // ── Deciding ──

  decide(view: TableState): RulesAction | null {
    this.notes = new Map(this.memo?.view === view ? this.memo.cast?.notes : undefined);
    this.notedOn = view;
    this.picked = null;
    this.keepBack = new Set();
    const act = this.decideNow(view);
    this.keepBack = new Set();
    if (act) {
      const key = act.kind === 'answer' ? `pick:${Array.isArray(act.answer) ? String(act.answer[0]) : ''}` : refusalKey(act);
      const what = act.kind === 'answer' ? 'answer' : act.kind === 'cast' ? `cast ${this.nameOf(view, act.iid)}` : act.kind === 'activate' ? `activate ${this.nameOf(view, act.iid)}`
        : act.kind === 'play_land' ? `play ${this.nameOf(view, act.iid)}` : act.kind.replace(/_/g, ' ');
      this.picked = { key, what, why: this.lastWhy };
    }
    return act;
  }

  private decideNow(view: TableState): RulesAction | null {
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
    if (landsLeft(ev, this.behaviourOf, this.seat) > 0 && !playerCant(ev, this.behaviourOf, this.seat, ['play_lands'])) {
      const lands = me.zones.hand.flatMap((iid) => landFaces(view, iid).map((face) => ({ iid, face }))).filter((l) => !this.refused.has(`land:${l.iid}${l.face ? `:${l.face}` : ''}`));
      // A spell with a land on its back is played as a land only when it is short of lands and holds no other.
      const real = lands.filter((l) => landCard(view, l.iid));
      const short = me.zones.battlefield.filter((i) => landCard(view, i)).length < 5;
      const pick = this.bestLand(view, real.length || !short ? real : lands);
      if (pick) {
        this.lastWhy = `land drop: ${view.defs[view.cards[pick.iid].defId]?.faces?.[pick.face]?.name ?? this.nameOf(view, pick.iid)}`;
        const mdfc = landFaces(view, pick.iid).length > 1 || pick.face > 0;
        return { kind: 'play_land', seat: this.seat, iid: pick.iid, ...(mdfc ? { face: pick.face } : {}) };
      }
      const granted = this.grantedLand(view, s);
      if (granted) return granted;
    }
    // 2. Abilities of lands and other noncreature permanents (fetch lands first: mana before spells). A permanent
    //    that taps for mana keeps its other {T} abilities (Oran-Rief's counters) for step 5: its mana may be wanted
    //    for a spell first; once nothing is left to cast, step 5 uses them (main 1 or main 2).
    // (With a Ninja to bring in during combat, the mana for it is left alone until main 2.)
    const nj = view.step === 'main1' ? this.ninjaPlan(view, chars) : null;
    // (Nor is a land it made a creature for this attack tapped for a spell.)
    // Nor one that is a creature already (earthbent) and is part of the attack it would make.
    const animated = view.step === 'main1' ? [...new Set([...me.zones.battlefield.filter((i) => this.madeToAttack.has(`${view.turn}|${i}`) && this.attackReady(view, chars, i)), ...this.landsToAttack(view, chars)])] : [];
    const base = [...(nj?.keep ?? []), ...animated];
    this.keepBack = new Set(base);
    const early = this.activations(view, s, chars, false, 'noncreature', true);
    if (early) return early;
    // (A land whose attack, once it is a creature, makes this combat lethal comes before any spell.)
    if (view.step === 'main1') {
      this.keepBack = new Set(this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i)));
      try {
        const anim = this.activations(view, s, chars, false, 'lethal');
        if (anim) { if (anim.kind === 'activate') this.madeToAttack.add(`${view.turn}|${anim.iid}`); return anim; }
      } finally { this.keepBack = new Set(base); }
    }
    // 3. The best spell it can pay for; 4. with none, Equipment, before combat.
    const cast = nj ? this.castBeside(view, s, chars, nj, animated) : this.bestCast(view, s, chars);
    // (With an attack to pay for, "creatures can't attack you unless …", a spell it can't afford besides waits for main 2.)
    if (cast && view.step === 'main1' && this.keepManaToAttack(view, chars, cast)) { if (cast.kind === 'cast') this.notes.set(`cast:${cast.iid}`, { verb: 'cast', iid: cast.iid, why: 'waits for main 2: mana kept to pay for the attack' }); return null; }
    if (cast) { if (!nj) this.lastWhy = this.memoFor(view).cast!.why; return cast; }
    const eq = this.activations(view, s, chars, true);
    if (eq) return eq;
    // From here on mana goes to abilities: a land that is a creature and can attack isn't tapped for them before combat.
    this.keepBack = new Set(view.step === 'main1' ? [...base, ...this.myCreatures(view, chars).filter((i) => landCard(view, i) && this.attackReady(view, chars, i))] : []);
    try { return this.afterCasting(view, s, chars); } finally { this.keepBack = new Set(); }
  }

  /** What is left of a main phase once nothing is to be cast: animating a land, turning cards up, the other abilities. */
  private afterCasting(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    // 4a. A land or other permanent that makes itself a creature: in main 1 after the spells, when it can attack now
    //     and would (activations' 'animate' pass).
    if (view.step === 'main1') {
      const anim = this.activations(view, s, chars, false, 'animate');
      if (anim) { if (anim.kind === 'activate') this.madeToAttack.add(`${view.turn}|${anim.iid}`); return anim; }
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
   * commander ninjutsu card from the command zone) when it can pay for it and the swap is worth it (`swapGain`), for the
   * attacker it does best without; never a commander. Once per card and turn (the activation cap stops loops).
   */
  private ninjaBack: string | null = null;
  private ninjutsu(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const combat = s.overlay.combat;
    const me = view.players[this.seat];
    if (!combat || !me) return null;
    // Combat damage is about to be (or was just) dealt: a Ninja that comes in after the regular damage deals none.
    if (view.step === 'combat_damage' && !(combat.damageSteps === 1 && combat.struckFirst.length)) return null;
    const unblocked = combat.attackers.filter((a) => !a.blocked && view.cards[a.iid]?.controller === this.seat && me.zones.battlefield.includes(a.iid));
    if (!unblocked.some((a) => !view.cards[a.iid].commander)) return null;
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    let best: { action: RulesAction & { kind: 'activate' }; gain: number; name: string; back: string } | null = null;
    for (const { iid, index, mana } of this.ninjas(view)) {
      const key = `act:${iid}:${index}`;
      if (this.activated.has(key) || this.refused.has(key)) continue;
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: 0 })) continue;
      const swaps = unblocked.filter((a) => !view.cards[a.iid].commander).map((a) => {
        const same = unblocked.filter((x) => x.defender === a.defender && !x.planeswalker).map((x) => x.iid);
        return { back: a.iid, gain: this.swapGain(view, chars, iid, a.iid, same, a.planeswalker ? null : a.defender) };
      }).sort((x, y) => y.gain - x.gain);
      const pay = this.payForAbility(view, iid, mana);
      const top = swaps[0];
      this.note(key, 'ninjutsu', iid, pay === null ? "can't pay" : top.gain <= 1 ? `giving up ${this.nameOf(view, top.back)} costs more than it brings` : `in for ${this.nameOf(view, top.back)}`, pay === null ? undefined : top.gain);
      if (pay === null || top.gain <= 1) continue;
      if (!best || top.gain > best.gain) best = { action: { kind: 'activate', seat: this.seat, iid, index, face: 0, ...(pay !== 'none' ? { pay } : {}) }, gain: top.gain, name: this.nameOf(view, iid), back: top.back };
    }
    if (!best) return null;
    this.activated.add(`act:${best.action.iid}:${best.action.index}`);
    this.ninjaBack = best.back;
    this.lastWhy = `ninjutsu: ${best.name} in for ${this.nameOf(view, best.back)}`;
    return best.action;
  }

  /** Its cards with ninjutsu where it works from (the hand; the command zone for commander ninjutsu), and what it costs. */
  private ninjas(view: TableState): { iid: string; index: number; mana: string }[] {
    const me = view.players[this.seat];
    return (['hand', 'command'] as const).flatMap((zone) => me.zones[zone].flatMap((iid) => {
      if (!view.cards[iid]) return [];
      const abilities = this.bOf(view, iid)?.faces[0]?.abilities ?? [];
      const index = abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && (a.zone ?? 'hand') === zone);
      const a = abilities[index];
      return a?.kind === 'activated' ? [{ iid, index, mana: a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('') }] : [];
    }));
  }

  /**
   * What swapping `ninja` in for the unblocked attacker `back` brings, on the scale of worth.ts: the damage more or less,
   * the combat-damage triggers it gains or loses (its own, the returned creature's, and those of its other permanents:
   * "creatures that entered this turn", "a Ninja you control"), part of the Ninja's body, less what is given up: a token
   * for good, a card only its recast (its enters trigger comes again). A swap that is lethal is worth everything, one
   * that undoes a lethal attack nothing. `unblocked`: all that will hit `defender` (null: a planeswalker, no triggers).
   */
  private swapGain(view: TableState, chars: CharsOf, ninja: string, back: string, unblocked: string[], defender: SeatId | null): number {
    const def = view.defs[view.cards[ninja].defId];
    let from: string | null = null;
    let power = Number(def?.power) || 0, tough = Number(def?.toughness) || 0;
    const own = this.bOf(view, ninja)?.faces[0]?.abilities ?? [];
    // "You may have this enter as a copy of a creature": the best one there (the one returned is gone by then).
    if (own.some((a) => a.kind === 'replacement' && a.effect.kind === 'enters_as_copy')) {
      from = view.players.flatMap((p) => p.zones.battlefield).filter((i) => i !== back && this.isCreature(chars, i) && !(/\bLegendary\b/.test(chars(i)?.typeLine ?? '') && view.cards[i].controller === this.seat))
        .sort((a, b) => this.P(chars, b) + this.T(chars, b) - this.P(chars, a) - this.T(chars, a))[0] ?? null;
      if (from) { power = this.P(chars, from); tough = this.T(chars, from); }
    }
    const P = (i: string) => (i === ninja ? power : this.P(chars, i));
    const after = [...unblocked.filter((i) => i !== back), ninja];
    let gain = 0.5 * (power - P(back)) + 0.25 * (power + tough);
    if (defender !== null) {
      const life = view.players[defender]?.life ?? 99;
      const hit = (who: string[]) => who.reduce((n, i) => n + Math.max(0, P(i)), 0);
      if (hit(unblocked) >= life) return hit(after) >= life ? 0 : -100;
      if (hit(after) >= life) return 100;
      gain += this.hitTriggers(view, chars, after, ninja, from, back) - this.hitTriggers(view, chars, unblocked, null, null);
    }
    const c = view.cards[back];
    if (c.isToken) return gain - 0.7 * (this.P(chars, back) + this.T(chars, back));
    const enters = (this.bOf(view, back)?.faces[c.faceIndex]?.abilities ?? []).filter((a) => a.kind === 'triggered' && a.event.on === 'enters' && (a.event as { what?: ObjectSpec }).what?.quantifier === 'this');
    const again = enters.reduce((n, a) => n + (a.kind === 'triggered' ? Math.max(0, Math.min(3, worthOf(a.effects, this.wctx(view, back)))) : 0), 0);
    return gain - 0.5 * (view.defs[c.defId]?.manaValue ?? 0) + again;
  }

  /** What "deals combat damage to a player" triggers bring when these creatures connect (`ninja`: in hand now, entering this turn, as a copy of `from`). */
  private hitTriggers(view: TableState, chars: CharsOf, hitters: string[], ninja: string | null, from: string | null, gone: string | null = null): number {
    const fits = (spec: ObjectSpec, i: string, source: string): boolean => {
      if (this.isCreature(chars, i) && this.P(chars, i) <= 0 && i !== ninja) return false;
      if (spec.quantifier === 'this') return i === source;
      if (spec.quantifier === 'equipped' || spec.quantifier === 'enchanted') return view.cards[source]?.attachedTo === i;
      if (spec.controller === 'opponent' || spec.is) return false;
      if (i !== ninja) { try { return fitting(spec, this.uctx(view, source)).includes(i); } catch { return false; } }
      const line = `${(from && chars(from)?.typeLine) || view.defs[view.cards[i].defId]?.typeLine || ''} Ninja`.toLowerCase().split(/[^a-z'-]+/);
      return (!spec.types?.length || spec.types.some((t) => line.includes(t.toLowerCase()))) && (!spec.subtypes?.length || spec.subtypes.some((t) => line.includes(t.toLowerCase()))) && !spec.hasKeyword;
    };
    let n = 0;
    const sources = [...view.players[this.seat].zones.battlefield.filter((i) => i !== gone), ...(ninja ? [ninja] : [])];
    for (const src of sources) {
      const card = view.cards[src === ninja && from ? from : src];
      for (const a of this.behaviourOf(card.defId)?.faces[card.faceIndex ?? 0]?.abilities ?? []) {
        if (a.kind !== 'triggered' || a.event.on !== 'deals_combat_damage_to_player') continue;
        const spec = (a.event as { what?: ObjectSpec }).what;
        if (!spec) continue;
        const times = hitters.filter((i) => fits(spec, i, src)).length;
        if (!times) continue;
        // (What it does to "that player" isn't known yet: at least 2. Several cards to play for free: each counts.)
        const free = flat(a.effects).reduce((m, e) => m + (e.kind === 'impulse' && e.free && typeof e.amount === 'number' ? 3 * (e.amount - 1) : 0), 0);
        n += Math.min(10, Math.max(2, worthOf(a.effects, this.wctx(view, src)) + free)) * (spec.quantifier === 'one_or_more' ? 1 : times);
      }
    }
    return n;
  }

  /**
   * Main 1 with a Ninja it can pay for and an attack in which one of its creatures will likely get through (nothing of
   * theirs can block it, or they are two blockers short): the mana sources to leave untapped for the ninjutsu.
   */
  private ninjaPlan(view: TableState, chars: CharsOf): NinjaPlan | null {
    const mine = this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i));
    if (!mine.length) return null;
    const able = this.ninjas(view).flatMap((n) => { const pay = this.payForAbility(view, n.iid, n.mana); return pay === null ? [] : [{ ...n, keep: pay === 'none' ? [] : pay.sources.map((x) => x.iid) }]; });
    if (!able.length) return null;
    const was = { at: this.attackAt, why: this.lastWhy };
    this.combatMaths(view);
    const go = this.attackers(view, { kind: 'choose_objects', seat: this.seat, among: mine, min: 0, max: mine.length, text: '' }, chars);
    const at = this.attackAt;
    this.attackAt = was.at; this.lastWhy = was.why;
    if (!go.length || at === null || at === undefined) return null;
    const walls = this.opponentsCreatures(view, chars).filter((b) => view.cards[b].controller === at && !view.cards[b].tapped);
    let through = go.filter((a) => !walls.some((b) => this.canBlock(chars, b, a)));
    if (!through.length && go.length >= walls.length + 2) through = [...go].sort((a, b) => this.value(view, chars, a) - this.value(view, chars, b)).slice(0, 1);
    let best: NinjaPlan | null = null;
    for (const n of able) for (const back of through) {
      if (view.cards[back].commander || n.keep.includes(back)) continue;
      const gain = this.swapGain(view, chars, n.iid, back, through, at);
      if (gain > 1 && (!best || gain > best.gain)) best = { iid: n.iid, keep: n.keep, gain, cost: costTotal(parseCost(n.mana)) };
    }
    return best;
  }

  /** The Ninja that comes in by ninjutsu this combat (a commander in the command zone too): not cast in main 1. */
  private ninjaWaits: string | null = null;

  /** The best spell that leaves the ninjutsu's mana alone; the best of all only when it is worth more than the swap and what it costs. */
  private castBeside(view: TableState, s: RulesSnapshot, chars: CharsOf, nj: NinjaPlan, animated: string[]): RulesAction | null {
    this.keepBack = new Set(animated);
    const any = this.bestCast(view, s, chars);
    const why = this.lastWhy;
    this.keepBack = new Set([...nj.keep, ...animated]);
    if (!any) return null;
    this.ninjaWaits = nj.iid;
    let beside: RulesAction | null;
    try { beside = this.findCast(view, s, chars); } finally { this.ninjaWaits = null; }
    const mv = (a: RulesAction | null) => (a?.kind === 'cast' ? (view.defs[view.cards[a.iid].defId]?.manaValue ?? 0) + (view.cards[a.iid].commander ? 4 : 0) : 0);
    if (any.kind === 'cast' && any.iid !== nj.iid && mv(any) - mv(beside) > nj.cost + nj.gain) { this.lastWhy = why; return any; }
    if (any.kind === 'cast' && any.iid !== nj.iid && !(beside?.kind === 'cast' && beside.iid === any.iid)) this.notes.set(`cast:${any.iid}`, { verb: 'cast', iid: any.iid, why: 'waits for main 2: mana kept for ninjutsu' });
    return beside;
  }

  /** The card an "as X enters" question is about: X of its own on the stack or among its cards. */
  private entering(view: TableState, s: RulesSnapshot, name: string): string | null {
    const top = [...s.stack.items].reverse().find((x) => x.controller === this.seat && x.source.name === name);
    return top?.source.iid ?? Object.keys(view.cards).find((i) => view.cards[i].owner === this.seat && this.nameOf(view, i) === name && !view.players[this.seat].zones.graveyard.includes(i)) ?? null;
  }

  /**
   * What to give up to devour N (702.82a), the least valuable first: enough to survive entering, then each one worth
   * less than the N +1/+1 counters it becomes; never the commander, and of its lands a third at most.
   */
  private toDevour(view: TableState, chars: CharsOf, among: string[], n: number, iid: string | null): string[] {
    const tough = Number(view.defs[view.cards[iid ?? '']?.defId]?.toughness ?? 1);
    const need = tough > 0 || n <= 0 ? 0 : Math.ceil((1 - tough) / n);
    const cost = (i: string) => this.threat(view, chars, i);
    const food = among.filter((i) => i !== iid && view.cards[i] && !view.cards[i].commander).sort((a, b) => cost(a) - cost(b));
    const lands = food.filter((i) => landCard(view, i));
    const spare = new Set([...food.filter((i) => !lands.includes(i)), ...lands.slice(0, Math.floor(lands.length / 3))]);
    const fit = food.filter((i) => spare.has(i));
    if (fit.length < need) return [];
    return fit.filter((i, k) => k < need || cost(i) < 1.2 * n);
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
   * since the turn began or hasty) and it is part of the attack that would be made with it on the board (attackOn's
   * own rules, the land counted as worth more than the creature it is: it is a land too).
   */
  private animateToAttack(view: TableState, chars: CharsOf, iid: string, e: Extract<Effect, { kind: 'becomes' }>, /** Only when the attack is lethal with it, and isn't without it. */ lethal = false): boolean {
    const c = view.cards[iid];
    if (!c || c.tapped || view.activeSeat !== this.seat) return false;
    const ev = this.ev(view);
    if (turnMeta(ev.table, ev.overlay, iid).sick && !(e.keywords ?? []).some((k) => /haste/i.test(k))) return false;
    const plus = (c.counters['+1/+1'] ?? 0) - (c.counters['-1/-1'] ?? 0);
    const p = (typeof e.power === 'number' ? e.power : 0) + plus, t = (typeof e.toughness === 'number' ? e.toughness : 0) + plus;
    if (p <= 0 || t <= 0 || this.attackTaxes(view, chars)) return false; // (its mana is what a tax on attacking would ask for)
    const now = chars(iid);
    if (!now) return false;
    const as = { ...now, typeLine: `Creature ${now.typeLine}`, power: p, toughness: t, keywords: [...now.keywords, ...(e.keywords ?? []).map((k) => k.toLowerCase())] };
    const board: CharsOf = (i) => (i === iid ? as : chars(i));
    const others = this.myCreatures(view, chars).filter((i) => i !== iid && this.attackReady(view, chars, i));
    const was = { at: this.attackAt, why: this.lastWhy };
    this.pretend = iid;
    try {
      const plan = (among: string[]) => this.attackers(view, { kind: 'choose_objects', seat: this.seat, among, min: 0, max: among.length, text: '' }, board);
      const goes = plan([iid, ...others]).includes(iid);
      if (!lethal || !goes) return goes;
      if (this.attackBest < 1000) return false;
      plan(others);
      return this.attackBest < 1000;
    } finally { this.pretend = null; this.attackAt = was.at; this.lastWhy = was.why; }
  }
  /**
   * Its lands made creatures for good with counters (earthbent), with 2 power or more, that the attack it would make this
   * turn takes. (Any other land that is a creature, every Forest a 1/1, is still worth more as the mana a spell needs.)
   */
  private landsToAttack(view: TableState, chars: CharsOf): string[] {
    const ready = this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i));
    const lands = ready.filter((i) => /\bLand\b/.test(chars(i)?.typeLine ?? '') && (view.cards[i].counters['+1/+1'] ?? 0) > 0 && (chars(i)?.power ?? 0) >= 2);
    if (!lands.length) return [];
    const was = { at: this.attackAt, why: this.lastWhy, best: this.attackBest };
    try {
      const go = this.attackers(view, { kind: 'choose_objects', seat: this.seat, among: ready, min: 0, max: ready.length, text: '' }, chars);
      return lands.filter((i) => go.includes(i));
    } finally { this.attackAt = was.at; this.lastWhy = was.why; this.attackBest = was.best; }
  }
  /** The permanents it made creatures to attack with (`turn|iid`). */
  private madeToAttack = new Set<string>();
  /** The land being weighed as an attacker before it is animated (animateToAttack). */
  private pretend: string | null = null;
  /** A creature only until the turn ends (an animated land): it never blocks in the turns to come. */
  private fleeting(view: TableState, iid: string): boolean {
    return this.pretend === iid || (landCard(view, iid) && (snapOf(view)?.overlay.effects ?? []).some((x) => x.kind === 'becomes' && x.iid === iid && x.until === 'end_of_turn'));
  }

  /** The most X this ability's mana cost can be paid with (at least 1). */
  private mostX(view: TableState, iid: string, mana: string): number {
    const base = parseCost(mana);
    let x = Math.max(1, this.available(view, iid) - (base.generic + Object.values(base.colored).reduce((n, v) => n + (v ?? 0), 0)));
    while (x > 1 && this.payForAbility(view, iid, mana, x) === null) x--;
    return x;
  }

  /** Damage from these effects to one thing they pick, when it is a known number (the most of them); null: none, or not known. */
  private damageAmount(effects: Effect[]): number | null {
    let n: number | null = null;
    for (const e of flat(effects)) if (e.kind === 'damage' && typeof e.amount === 'number' && (typeof e.to !== 'string' || e.to === 'any_target')) n = Math.max(n ?? 0, e.amount);
    return n;
  }

  /**
   * Would a damage spell or a fight kill something of theirs? Known damage: some creature of theirs that it may hit with
   * that much toughness or less (damage marked counted). A fight: one of mine with the power to kill one of theirs. Unknown: yes.
   */
  private killsSomething(view: TableState, chars: CharsOf, effects: Effect[], theirs: string[], ours: string[]): boolean {
    const left = (i: string) => this.T(chars, i) - (snapOf(view)?.overlay.damage?.[i] ?? 0);
    const kinds = this.kinds(effects);
    if (kinds.includes('fight')) return ours.some((m) => theirs.some((t) => this.P(chars, m) >= left(t) || this.kw(chars, m, 'deathtouch')));
    const n = this.damageAmount(effects);
    if (n === null) return true;
    const pws = view.players.filter((p) => p.seat !== this.seat).flatMap((p) => p.zones.battlefield).filter((i) => /\bPlaneswalker\b/.test(chars(i)?.typeLine ?? ''));
    return pws.length > 0 || theirs.some((t) => left(t) <= n);
  }

  /** An opponent these effects would finish off with damage or loss of life, or null. */
  private finishes(view: TableState, effects: Effect[], source: string | null): SeatId | null {
    const n = faceDamage(effects, this.uctx(view, source));
    return n > 0 ? view.players.find((p) => p.seat !== this.seat && !p.lost && p.life <= n)?.seat ?? null : null;
  }

  /** Something these effects do for it besides damage and fights (a card, a token, another permanent destroyed). */
  private otherGain(view: TableState, effects: Effect[], source: string, besidesRemoval = false): boolean {
    const rest = flat(effects).filter((e) => !['damage', 'fight', 'gain_life', 'scry', 'surveil', 'exile_if_dies'].includes(e.kind) && !(besidesRemoval && polarity(e) === 'harm'));
    // (A token counted by the damage itself, "for each excess damage", isn't one.)
    return worthOf(rest.filter((e) => !JSON.stringify(e).includes('"ref"')), this.wctx(view, source)) >= 2;
  }

  private wctx(view: TableState, source: string | null, costs?: Cost[]): WorthCtx {
    const chars = this.charsOf(view);
    return { ...this.uctx(view, source, costs), value: (i) => this.threat(view, chars, i), canAttack: (i) => view.step !== 'main2' && this.attackReady(view, chars, i), wantsHaste: (i) => view.step === 'main1' && !view.cards[i]?.tapped && (chars(i)?.power ?? 0) > 0 && !this.kw(chars, i, 'defender') && summoningSick(this.ev(view), chars, i) };
  }

  /** What a permanent is worth to its controller: `value`, and more for a nonland that makes mana. */
  private threat(view: TableState, chars: CharsOf, iid: string): number {
    const c = view.cards[iid];
    if (!c) return 0;
    const land = landCard(view, iid);
    const makes = !land && (this.bOf(view, iid)?.faces[c.faceIndex]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility && !a.costs.some((x) => x.kind === 'sacrifice'));
    // (A creature land of its own is already counted as the land it is.)
    return this.value(view, chars, iid) + (land && !(c.controller === this.seat && this.isCreature(chars, iid)) ? 2 : 0) + (makes ? 3 : 0);
  }

  /** A creature of mine that can attack this turn: untapped, not summoning sick, with damage to deal, no defender. */
  private attackReady(view: TableState, chars: CharsOf, iid: string): boolean {
    const c = view.cards[iid];
    return !!c && c.controller === this.seat && !c.tapped && this.isCreature(chars, iid) && (chars(iid)?.power ?? 0) > 0 && !this.kw(chars, iid, 'defender') && !summoningSick(this.ev(view), chars, iid);
  }

  /** The modal part of these effects replaced by the modes it would choose (rules/ai/worth.ts); the rest as it is. */
  private withModes(view: TableState, effects: Effect[], source: string | null, x?: number): Effect[] {
    if (!effects.some((e) => e.kind === 'choose_modes')) return effects;
    return effects.flatMap((e) => (e.kind === 'choose_modes' ? this.bestModes(view, e, source, new Set(), e.min, e.max, x).flatMap((i) => e.modes[i]) : [e]));
  }

  /**
   * The modes to choose, best first counted: the required number, and more only when each does something good.
   * A mode whose only targets are the wrong side's counts as harm; one that can't be chosen isn't.
   */
  private bestModes(view: TableState, e: Extract<Effect, { kind: 'choose_modes' }>, source: string | null, closed: Set<number>, min: number, max: number, x?: number): number[] {
    const cx = this.wctx(view, source);
    const scored = e.modes.map((m, i) => ({ i, m: x === undefined ? m : withX(m, x) })).filter(({ i }) => !closed.has(i)).map(({ i, m }) => {
      let bad = false;
      try {
        const slots = targetSlots(m);
        // (No target at all for a required slot: the engine wouldn't let it be chosen; on the wrong side: the last resort.)
        if (slots.some((sl) => sl.kind === 'object' && sl.min > 0 && sl.spec && !sl.spec.zone && fitting(sl.spec, cx).length < 1)) return { i, score: -50 };
        bad = !!targetSideProblem(slots, m, cx);
      } catch { /* not judged */ }
      return { i, score: worthOf(m, cx) - (bad ? 10 : 0) };
    }).sort((a, b) => b.score - a.score || a.i - b.i);
    // Paid per mode (spree): only as many as it must.
    const most = e.modeCosts?.length ? min : max;
    return scored.filter((r, k) => k < Math.max(1, min) || (k < most && r.score > 0.5)).map((r) => r.i).sort((a, b) => a - b);
  }

  /** What happens as this permanent enters, from its own "when this enters" triggers. */
  private entersEffects(view: TableState, iid: string, face = 0): Effect[] {
    return (this.bOf(view, iid)?.faces[face]?.abilities ?? []).flatMap((a) => (a.kind === 'triggered' && a.event.on === 'enters' && a.event.what.quantifier === 'this' ? a.effects : []));
  }

  /** Counters nothing it controls has a use for ("put two charge counters on target artifact" with nothing that reads them). */
  private pointlessCounters(view: TableState, effects: Effect[]): boolean {
    return effects.length > 0 && effects.every((e) => e.kind === 'add_counters' && typeof e.what === 'object' && !COUNTERS_THAT_ACT.test(e.counter)
      && !view.players.flatMap((p) => p.zones.battlefield).some((i) => view.cards[i]?.controller === this.seat && readsCounter(this.bOf(view, i)?.faces, e.counter)));
  }

  /** Does one of these effects search a library for a land card (a fetch land, Cultivate)? */
  private findsLand(effects: unknown): boolean {
    let yes = false;
    const walk = (e: unknown) => {
      if (yes || !e || typeof e !== 'object') return;
      if (Array.isArray(e)) { e.forEach(walk); return; }
      const o = e as { kind?: string; who?: string; what?: { types?: string[]; anyTypes?: string[]; subtypes?: string[] } };
      // ("Its controller may search for a basic land": the land is theirs.)
      if (o.kind === 'search_library' && o.who && !['you', 'each_player'].includes(o.who)) return;
      if (o.kind === 'search_library' && (o.what?.types?.includes('land') || o.what?.anyTypes?.includes('land') || (o.what?.subtypes ?? []).some((t) => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].includes(t)))) { yes = true; return; }
      for (const v of Object.values(e as object)) walk(v);
    };
    walk(effects);
    return yes;
  }

  /** The colours a land (in hand or a library) would make, from all its {T} mana abilities, and whether it enters tapped. */
  private landInfo(view: TableState, iid: string, face = view.cards[iid]?.faceIndex ?? 0): { colours: ManaKey[]; makes: number; tapped: boolean; returnsLand: boolean; fetches: boolean } {
    const abilities = this.bOf(view, iid)?.faces[face]?.abilities ?? [];
    const colours = new Set<ManaKey>();
    let makes = 0;
    for (const a of abilities) {
      if (a.kind !== 'activated' || !a.isManaAbility) continue;
      let m: ManaPool | null = null, opts: ManaKey[] = [];
      try { m = abilityMana(this.ev(view), this.behaviourOf, this.seat, iid, a.effects); opts = this.coloursOf(view, iid, a.effects); } catch { /* not known */ }
      makes = Math.max(makes, poolTotal(m ?? {}));
      for (const k of opts.length ? opts : (Object.keys(m ?? {}) as ManaKey[]).flatMap((k): ManaKey[] => (k === 'any' ? ['W', 'U', 'B', 'R', 'G'] : [k]))) colours.add(k);
    }
    return {
      colours: [...colours], makes,
      tapped: abilities.some((a) => a.kind === 'replacement' && a.effect.kind === 'enters_tapped' && Object.keys(a.effect).every((k) => k === 'kind' || (a.effect as Record<string, unknown>)[k] === undefined) && (a as { condition?: unknown }).condition === undefined),
      returnsLand: this.entersEffects(view, iid, face).some((e) => e.kind === 'bounce' && e.what.controller === 'you' && !!e.what.types?.includes('land')),
      fetches: abilities.some((a) => a.kind === 'activated' && this.findsLand(a.effects)),
    };
  }

  /** Coloured mana its hand and commanders ask for that its lands and rocks can't make yet. */
  private missingColours(view: TableState): Set<ManaKey> {
    const me = view.players[this.seat];
    const have = new Set<ManaKey>();
    for (const i of view.players.flatMap((p) => p.zones.battlefield)) if (view.cards[i]?.controller === this.seat && (this.bOf(view, i)?.faces[view.cards[i].faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility)) for (const k of this.landInfo(view, i).colours) have.add(k);
    const need = new Set<ManaKey>();
    this.memoFor(view).colours = have;
    for (const i of [...me.zones.hand, ...me.zones.command]) for (const k of Object.keys(parseCost(view.defs[view.cards[i]?.defId]?.manaCost ?? '').colored) as ManaKey[]) if (!have.has(k)) need.add(k);
    return need;
  }

  /** How useful a land is to have: colours it lacks first, then more colours, then more mana. */
  private landWorth(view: TableState, iid: string, missing: Set<ManaKey>, face?: number): number {
    const l = this.landInfo(view, iid, face);
    const have = this.memoFor(view).colours;
    return l.colours.filter((k) => missing.has(k)).length * 3 + (have && l.colours.some((k) => k !== 'C' && !have.has(k)) ? 1 : 0) + l.colours.filter((k) => k !== 'C').length * 0.5 + l.makes * 0.5 + (l.fetches ? 2 + (missing.size ? 2 : 0) : 0);
  }

  /**
   * The land to play: one that lets it cast something more this turn; a colour it lacks; a land that enters tapped when
   * an untapped one would buy nothing now. Never one that returns a land to hand with no other land out (null: none).
   */
  private bestLand(view: TableState, lands: { iid: string; face: number }[]): { iid: string; face: number } | null {
    if (!lands.length) return null;
    const s = snapOf(view)!;
    const me = view.players[this.seat];
    const others = view.players.flatMap((p) => p.zones.battlefield).some((i) => view.cards[i]?.controller === this.seat && landCard(view, i));
    const able = lands.filter((l) => others || !this.landInfo(view, l.iid, l.face).returnsLand);
    if (!able.length) return null;
    // Copies of a land are one choice.
    const kinds = able.filter((l, i) => able.findIndex((y) => y.face === l.face && view.cards[y.iid]?.defId === view.cards[l.iid]?.defId) === i);
    if (kinds.length === 1) return kinds[0];
    const missing = this.missingColours(view);
    const sources = this.manaSources(view), filters = this.filterSources(view);
    const pool = s.pool?.[String(this.seat)];
    const costs = [...me.zones.hand, ...me.zones.command].flatMap((i) => {
      const d = view.defs[view.cards[i]?.defId];
      if (!d || landCard(view, i)) return [];
      try { const c = spellCost(this.ev(view), this.behaviourOf, this.seat, i, 0, null); return c ? [{ parts: c.parts, mv: costTotal(c.parts) }] : []; } catch { return []; }
    });
    const reach = (extra: ManaSource[]) => costs.reduce((n, c) => (c.mv > n && choosePayment(pool, c.parts, [...sources, ...extra], filters) ? c.mv : n), 0);
    const base = reach([]);
    const scored = kinds.map((l) => {
      const f = this.landInfo(view, l.iid, l.face);
      const src: ManaSource[] = f.tapped || !f.makes ? [] : [{ iid: l.iid, index: 0, makes: f.colours.length === 1 ? { [f.colours[0]]: f.makes } : { any: f.makes }, ...(f.colours.length > 1 ? { options: f.colours } : {}), rank: 0 }];
      return { l, tapped: f.tapped, gain: src.length ? reach(src) - base : 0, worth: this.landWorth(view, l.iid, missing, l.face) };
    });
    const any = scored.some((x) => x.gain > 0);
    const score = (x: (typeof scored)[number]) => x.gain * 5 + x.worth + (x.tapped && !any ? 2.5 : 0);
    return scored.sort((a, b) => score(b) - score(a))[0].l;
  }

  /** Why these effects would do nothing now (rules/ai/useful.ts), seen from `seat`; null when they may do something. */
  private uctx(view: TableState, sourceIid: string | null, costs?: Cost[], seat: SeatId = this.seat): UsefulCtx {
    const m = this.memoFor(view);
    return { view, ev: m.ev, chars: this.charsOf(view), seat, sourceIid, ...(costs ? { costs } : {}), landPlay: () => landsLeft(m.ev, this.behaviourOf, seat) > 0 && !playerCant(m.ev, this.behaviourOf, seat, ['play_lands']) };
  }

  private sideProblem(view: TableState, effects: Effect[], sourceIid: string): string | null {
    // Never lose the game by its own hand: life it would lose at or above its life total, ending its own turn.
    if (ownLifeLoss(effects, this.uctx(view, sourceIid)) >= view.players[this.seat].life) return 'it would lose the game';
    if (view.activeSeat === this.seat && JSON.stringify(effects).includes('"kind":"end_turn"')) return 'it would end my own turn';
    try { return targetSideProblem(targetSlots(effects), effects, this.uctx(view, sourceIid)); } catch { return null; }
  }

  /** The same, asked of what the engine lets it target now: a creature of theirs with shroud or hexproof is no target at all. */
  private wrongSide(view: TableState, effects: Effect[], legal: LegalTargets): string | null {
    const mine = (i: string) => (/^p\d+$/.test(i) ? i === `p${this.seat}` : view.cards[i]?.controller === this.seat);
    for (const l of legal) {
      if (l.min <= 0 || !l.among.length || !l.among.every((i) => /^p\d+$/.test(i) || view.players.some((p) => p.zones.battlefield.includes(i)))) continue;
      const e = effects[l.effectIndex] as (Effect & { what?: ObjectSpec; to?: ObjectSpec }) | undefined;
      const pol = e ? polarity(e) : null;
      if (pol === 'harm' && e?.what?.controller !== 'you' && e?.to?.controller !== 'you' && l.among.every(mine)) return 'its only legal targets are mine (harmful)';
      if (pol === 'help' && e?.what?.controller !== 'opponent' && !l.among.some(mine)) return 'its only legal targets are an opponent\u2019s (helpful)';
    }
    return null;
  }

  private idle(view: TableState, effects: Effect[], sourceIid: string | null, costs?: Cost[], seat: SeatId = this.seat): string | null {
    const r = usefulNow(effects, this.uctx(view, sourceIid, costs, seat));
    return !r.useful ? r.why : seat === this.seat && this.pointlessCounters(view, effects) ? 'nothing uses those counters' : null;
  }

  /** The "you may" being asked as something resolves (a "may" effect or an optional trigger) is harmful, and every target it was given is one of its own permanents: their name, or null. */
  private aimedAtOwn(view: TableState, s: RulesSnapshot): string | null {
    const p = s.pending;
    const item = p?.kind === 'resolve' ? s.stack.items.find((i) => i.id === p.itemId) : undefined;
    if (!item || p?.kind !== 'resolve' || p.answers.length || item.controller !== this.seat || !item.effects[0] || polarity(item.effects[0].kind === 'may' ? item.effects[0].effects[0] : item.effects[0]) !== 'harm') return null;
    const aims = Object.values(item.targets ?? {}).flat(), given = aims.flatMap((x) => ('iid' in x ? [x.iid] : []));
    if (!given.length || given.length < aims.length || !given.every((i) => view.cards[i]?.controller === this.seat)) return null;
    return given.map((i) => this.nameOf(view, i)).join(', ');
  }

  /** The "you may" questions answered yes this turn: the table each time, and which stack items asked. */
  private yeses = { turn: -1, seen: new Map<string, Set<string>>() };
  /**
   * 733.3: a loop with a choice in it ends with somebody choosing differently. The same "you may" asked again by a new
   * trigger, with nothing on the table changed but the stack, does no more than the last time: after three rounds, no.
   * (Or a hundred times in one turn, whatever it brings: the table has to go on.) Null: say yes, and remember it.
   */
  private goingRound(view: TableState, s: RulesSnapshot, text: string): string | null {
    const p = s.pending;
    if (p?.kind !== 'resolve') return null;
    if (this.yeses.turn !== view.turn) this.yeses = { turn: view.turn, seen: new Map() };
    const table = JSON.stringify(view.players.map((x) => [x.life, x.poison ?? 0, x.zones.hand.length, x.zones.library.length, x.zones.graveyard.length, x.zones.exile.length,
      x.zones.battlefield.map((i) => { const c = view.cards[i]; return `${c?.defId}|${c?.tapped ? 1 : 0}|${c?.faceDown ? 1 : 0}|${c?.controller}|${JSON.stringify(c?.counters ?? {})}`; }).sort()]));
    const times = (key: string) => { const ids = this.yeses.seen.get(key) ?? new Set<string>(); this.yeses.seen.set(key, ids); const before = ids.has(p.itemId) ? 0 : ids.size; ids.add(p.itemId); return before; };
    const same = times(`${text}|${table}`), all = times(text);
    return same >= 3 ? 'it goes round for ever and changes nothing' : all >= 100 ? 'a hundred times this turn is enough' : null;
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
    return this.sweeps(effects).length > 0;
  }
  /** The parts of these effects that hit every permanent of a sort: destroy, exile, damage, return, −N/−N "each". */
  private sweeps(effects: Effect[]): Extract<Effect, { what: ObjectSpec } | { to: unknown }>[] {
    return flat(effects).filter((e): e is never => {
      const what = e.kind === 'damage' ? e.to : ['destroy', 'exile', 'bounce'].includes(e.kind) || (e.kind === 'pump' && polarity(e) === 'harm') || (e.kind === 'pump' && /-\d|"by":-/.test(JSON.stringify(e.toughness))) ? (e as { what?: unknown }).what : null;
      const q = what && typeof what === 'object' ? (what as ObjectSpec) : null;
      return !!q && ['each', 'all', 'another_each'].includes(q.quantifier) && (!q.zone || q.zone === 'battlefield') && q.noun !== 'graveyard';
    });
  }
  /** How many permanents of theirs and of mine a sweep would take, and the worth of it to me (theirs less mine). */
  private sweepCount(view: TableState, chars: CharsOf, effects: Effect[], source: string): { theirs: number; mine: number; net: number } {
    const cx = this.wctx(view, source);
    const hit = new Set<string>();
    for (const e of this.sweeps(effects) as Effect[]) {
      const spec = (e.kind === 'damage' ? e.to : (e as { what: ObjectSpec }).what) as ObjectSpec;
      const n = e.kind === 'damage' && typeof e.amount === 'number' ? e.amount : e.kind === 'pump' ? -(amountNow(e.toughness, cx) ?? -99) : null;
      for (const i of fitting(spec, cx)) {
        if ((e.kind === 'destroy' || e.kind === 'damage') && this.kw(chars, i, 'indestructible')) continue;
        if (n !== null && this.isCreature(chars, i) && this.T(chars, i) - (snapOf(view)?.overlay.damage?.[i] ?? 0) > n) continue;
        hit.add(i);
      }
    }
    const mine = [...hit].filter((i) => view.cards[i]?.controller === this.seat);
    const theirs = [...hit].filter((i) => view.cards[i]?.controller !== this.seat);
    // Lands that are creatures count as lands on both sides.
    const sum = (xs: string[]) => xs.reduce((k, i) => k + (landCard(view, i) && this.isCreature(chars, i) ? Math.max(this.threat(view, chars, i), this.landKeep(view, view.cards[i].controller)) : this.threat(view, chars, i)), 0);
    return { theirs: theirs.length, mine: mine.length, net: sum(theirs) - sum(mine) };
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

  /** The best spell to cast now, worked out once per table seen. */
  private bestCast(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const m = this.memoFor(view);
    if (!m.cast) { this.lastWhy = ''; const action = this.findCast(view, s, chars); m.cast = { action, why: this.lastWhy, notes: new Map([...this.notes].filter(([k]) => k.startsWith('cast:'))) }; }
    if (m.cast.action) this.lastWhy = m.cast.why;
    return m.cast.action;
  }

  private findCast(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    let held = false;
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const w = this.weights;
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const cands: { iid: string; score: number; why: string; x?: number; alt?: { alt: string; mana: string; label: string }; faceDown?: 'morph' | 'megamorph' | 'disguise' }[] = [];
    const landCount = me.zones.battlefield.filter((i) => landCard(view, i)).length;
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
      if (!def || isLandLine(def.typeLine)) continue;
      const no = (why: string) => this.note(`cast:${iid}`, 'cast', iid, why);
      if (this.refused.has(`cast:${iid}`)) { no('refused earlier this turn'); continue; }
      const permanent = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(frontType(def.typeLine));
      const raw = this.spellEffects(view, iid);
      // Additional costs it can't pay (sacrifice a creature with none): the engine would refuse the cast.
      const spellAb = this.bOf(view, iid)?.faces[0]?.abilities.find((a) => a.kind === 'spell');
      if (spellAb?.kind === 'spell' && costProblem(spellAb.additionalCosts, this.uctx(view, iid))) { no("can't pay its additional cost"); continue; }
      // "As an additional cost, sacrifice a land: search for a land": a card spent to stand still.
      if (spellAb?.kind === 'spell' && spellAb.additionalCosts?.some((x) => x.kind === 'sacrifice' && x.what.types?.includes('land')) && this.findsLand(raw) && !raw.some((e) => e.kind === 'search_library' && ((e.what.count as number | undefined) ?? 1) !== 1)) { no('it would give up a land for a land'); continue; }
      // A spell the engine can't read would leave its effect to the human: not cast. A permanent still has its body.
      if (!permanent && (!raw.length || hasUnread(raw) || (spellAb?.kind === 'spell' && hasUnread(spellAb.additionalCosts)))) { no('by hand: the engine can\u2019t read it all'); continue; }
      // Champion (702.72a): with nothing to champion it is sacrificed as it enters.
      if (permanent && !this.canChampion(view, chars, iid, ours)) { no('nothing to champion'); continue; }
      // A 0/0 with devour and nothing it would give up: it dies as it enters.
      const eats = permanent && Number(def.toughness) <= 0 ? this.bOf(view, iid)?.faces[0]?.abilities.flatMap((a) => (a.kind === 'keyword' && /^devour$/i.test(a.name) ? [String(a.param ?? '').match(/^(?:([a-z]+) )?(\d+)$/i)] : []))[0] : undefined;
      if (eats && !this.toDevour(view, chars, me.zones.battlefield.filter((i) => new RegExp(`\\b${eats[1] ?? 'creature'}\\b`, 'i').test(chars(i)?.typeLine ?? '')), Number(eats[2]), iid).length) { no('nothing to devour: it would die'); continue; }
      if (permanent && this.skipThisTurn) { no('not developing this turn'); continue; }
      // A Ninja is kept for combat in main 1 while a creature of its own can attack (it comes in by ninjutsu instead).
      if (view.step === 'main1' && (iid === this.ninjaWaits || (me.zones.hand.includes(iid) && this.holdForNinjutsu(view, chars, iid, ours)))) { no('held for ninjutsu'); continue; }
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
      const altPick = inYard ? this.altsOf(view, iid).find((a) => FROM_YARD.has(a.alt) && a.costs.every((x) => ['tap_other', 'pay_life', 'sacrifice', 'discard', 'exile'].includes(x.kind)) && !costProblem(a.costs as Cost[], this.uctx(view, iid))) : planAlt ?? blitzPick;
      if (inYard && !altPick) continue;
      // What it can't pay for goes first: the checks below cost more.
      if (!altPick && !this.plan && !freeGrant.has(iid) && !/\{X\}/.test(def.manaCost ?? '') && this.payFor(view, iid) === null) { no("can't pay"); continue; }
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' })) { no('not now (timing)'); continue; }
      // X: the most it can pay, then no more than the effect has a use for. Modes: the ones it would choose now.
      let x: number | undefined;
      const enters = permanent ? this.entersEffects(view, iid) : [];
      if (!altPick && /\{X\}/.test(def.manaCost ?? '')) {
        x = this.bestX(view, iid);
        if (x < 2) { no('too little mana for X'); continue; }
        x = this.enoughX(view, chars, permanent ? enters : raw, iid, x);
      }
      const effects = this.withModes(view, x === undefined ? raw : withX(raw, x), iid);
      // What it does to others (what it gives up itself is a price, not an attack).
      const acting = flat(effects).filter((e) => polarity(e) === 'harm' || e.kind === 'fight' || !HARMFUL.has(e.kind));
      const kinds = this.kinds(permanent ? effects : acting);
      // The plan (Smart AI): its priorities and sequencing.
      const fromPlan = this.planScore(view, iid);
      // Face down for {3} (morph, megamorph, disguise) when the plan relies on it (Yarus out, say).
      if (this.planWay(view, iid, 'face_down') && me.zones.hand.includes(iid)) {
        const how = faceUpCost(view, this.behaviourOf, iid)?.how;
        if ((how === 'morph' || how === 'megamorph' || how === 'disguise') && !this.refused.has(`cast:${iid}`) && this.payForAbility(view, iid, '{3}') !== null) {
          cands.push({ iid, score: 3 * w.manaValue + 4 * w.body + (this.planCard(view, iid)?.priority ?? 5) + 8, why: 'the plan: cast it face down', faceDown: how });
        }
      }
      const holds = this.planHolds(view, iid);
      if (holds && !this.letsGo(view, iid, holds, permanent, kinds.some((k) => HARMFUL.has(k)) && !kinds.includes('counter_spell'))) { held = true; no('the plan says not now'); continue; }
      let score = (def.manaValue ?? 0) * w.manaValue + (c.commander ? w.commander : 0) + fromPlan + (expiring.has(iid) ? 6 : 0);
      let why = permanent ? 'develop the board' : 'spell';
      if (expiring.has(iid)) why = `${why}, from exile before the permission ends`;
      if (/\bCreature\b/.test(frontType(def.typeLine))) score += (Number(def.power) || 0) * w.body + (Number(def.toughness) || 0) * w.body;
      // A creature that would attack this very turn comes first: after combat that attack is lost.
      if (permanent && x === undefined && !altPick && view.step === 'main1' && /\bCreature\b/.test(frontType(def.typeLine)) && this.hasteOnEntry(view, iid) && (freeGrant.has(iid) || this.payFor(view, iid) !== null)) {
        const brings = this.wouldAttack(view, chars, iid);
        if (brings !== null) { score += 3 + Math.min(6, brings / 2); why = 'haste: it attacks this turn'; }
      }
      if (!permanent) {
        if (kinds.includes('counter_spell')) { no('kept for a spell to counter'); continue; } // only useful as a response, which it doesn't make
        // A spell that must target a spell or ability (bounce / redirect / copy one): nothing on the stack, no legal target (601.2c).
        if (!snapOf(view)?.stack.items.length && needsStackTarget(effects)) { no('nothing on the stack to target'); continue; }
        // 601.2c: a required target with no legal choice now (Vendetta with no nonblack creature, Vandalblast with no
        // artifact of theirs): the engine would refuse the cast. (An alternative cost without targets is weighed below.)
        const spellIndex = this.bOf(view, iid)?.faces[0]?.abilities.findIndex((a) => a.kind === 'spell') ?? -1;
        const aims = spellIndex >= 0 && !planAlt ? targetCheck(ev.table, this.behaviourOf, this.seat, iid, 0, spellIndex) : null;
        if (aims?.problem) { no('no legal target'); continue; }
        const wrong = aims?.legal ? this.wrongSide(view, this.spellEffects(view, iid), aims.legal) : null;
        if (wrong) { no(wrong); continue; }
        // Every effect has nothing to act on now ("put a counter on each creature you control" with none): not cast.
        const idle = this.idle(view, effects, iid);
        if (idle) { no(`would do nothing: ${idle}`); continue; }
        // Removal with only my own things to hit, help with only theirs: not cast.
        const side = planAlt ? null : this.sideProblem(view, effects, iid);
        if (side) { no(side); continue; }
        const finish = this.finishes(view, effects, iid);
        const problem = finish === null ? this.badRemoval(view, chars, effects, iid, landCount, aims?.legal) : null;
        // Worse than nothing for it all told (it gives up more than it gets).
        if (finish === null && worthOf(effects, this.wctx(view, iid)) < 0) { no('it costs more than it brings'); continue; }
        if (finish !== null) {
          score += 50; why = `it finishes ${view.players[finish]?.name}`;
        } else if (this.isWipe(effects)) {
          const n = this.sweepCount(view, chars, effects, iid);
          if (n.net <= 0 || (n.theirs < n.mine + w.wipeMargin && !(n.net >= 15 && n.theirs > n.mine))) { no(`the wipe takes ${n.theirs} of theirs, ${n.mine} of mine`); continue; }
          score += 5; why = `board wipe: it takes ${n.theirs} of theirs, ${n.mine} of mine`;
        } else if (kinds.some((k) => HARMFUL.has(k) || k === 'fight')) {
          const aimed = view.players.filter((p) => p.seat !== this.seat).some((p) => p.zones.battlefield.some((i) => view.cards[i] && !landCard(view, i)));
          // Damage that picks its target is kept for creatures (burn at a 40-life face early is wasted); "each opponent
          // loses / discards / mills / is dealt damage" goes.
          const burnsPlayers = acting.some((e) => ['lose_life', 'discard', 'mill'].includes(e.kind) || (e.kind === 'damage' && typeof e.to === 'string' && /opponent|each_player/.test(e.to)));
          if (!aimed && !burnsPlayers) { no('nothing of theirs to aim at'); continue; }
          if (kinds.includes('fight') && !ours.length) { no('no creature of mine to fight'); continue; }
          // Damage or a fight that kills nothing of theirs, or removal with nothing worth it to hit, is not worth a card
          // (unless the spell does something else for it as well).
          if (!burnsPlayers && (problem || !this.killsSomething(view, chars, effects, theirs, ours)) && !this.otherGain(view, effects, iid, !!problem)) { no(problem ?? 'it would kill nothing'); continue; }
          score += w.removal;
          why = aimed ? 'removal on their best permanent' : 'at an opponent';
        } else if (kinds.includes('pump') || kinds.includes('grant')) {
          if (/\bInstant\b/.test(frontType(def.typeLine))) { no('a trick: kept'); continue; } // tricks need a response window
          if (!ours.length) { no('no creature of mine to help'); continue; }
        }
      } else {
        // A harmful Aura needs a creature of theirs; a helpful one, or any Equipment (301.5c: +1/−1 too), one of mine.
        if (/\b(Aura|Equipment)\b/.test((def.typeLine ?? '').split(' // ')[0]) && !(!/\bEquipment\b/.test(def.typeLine ?? '') && attachPolarity(this.bOf(view, iid)?.faces[0]?.abilities as never) === 'harm' ? theirs : ours).length) { no('nothing to put it on'); continue; }
        if (enters.length) {
          // "When this enters, destroy / damage / −X/−X each …" is weighed like a board wipe: never when it costs me more than them.
          const now = x === undefined ? enters : withX(enters, x);
          if (this.isWipe(now)) {
            const n = this.sweepCount(view, chars, now, iid);
            if (n.mine > 0 && n.net <= 0) { no(`entering, it takes ${n.theirs} of theirs, ${n.mine} of mine`); continue; }
            score += Math.min(8, n.net / 2);
            if (n.theirs) why = `it takes ${n.theirs} of theirs, ${n.mine} of mine as it enters`;
          }
          // A removal trigger with only my own things to hit waits for something of theirs.
          if (/harmful|lose the game/.test(this.sideProblem(view, now, iid) ?? '')) { no('its trigger could only hit my own'); continue; }
        }
      }
      if (landCount < w.rampUntil && (this.findsLand(effects) || kinds.includes('add_mana') || (this.bOf(view, iid)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility))) { score += w.ramp; why = `${why}, mana first`; }
      if (altPick) {
        if ((altPick.alt === 'blitz' ? this.payFor(view, iid, 0, altPick) : this.payForAbility(view, iid, altPick.mana === '{0}' ? '' : altPick.mana)) === null) { no("can't pay"); continue; }
        cands.push({ iid, score: score + (planAlt ? 4 : 0) + (blitzPick && lethalNow ? 20 : 0) + this.jitter(5), why: `${why}, ${altPick.label}`, alt: altPick });
        continue;
      }
      if (x !== undefined) score += x;
      else if (!freeGrant.has(iid) && this.payFor(view, iid) === null) { no("can't pay"); continue; }
      cands.push({ iid, score: score + this.jitter(5), why, x });
    }
    cands.sort((a, b) => b.score - a.score);
    const best = cands[0];
    for (const c of [...cands].reverse()) this.note(`cast:${c.iid}`, 'cast', c.iid, c.why, c.score);
    if (!best && held && !this.lettingGo) {
      this.lettingGo = true;
      try {
        const act = this.findCast(view, s, chars);
        if (act?.kind === 'cast') this.lastWhy += ': the plan would hold it, but there is nothing else to cast';
        return act;
      } finally { this.lettingGo = false; }
    }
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

  /**
   * How much X to pay, up to `max`: a sweeper's X is the least that does the most good (their losses less mine), a
   * "deals X damage to target creature" the least that kills the best thing `max` can kill; anything else, all of it.
   */
  private enoughX(view: TableState, chars: CharsOf, effects: Effect[], iid: string, max: number): number {
    if (this.isWipe(withX(effects, max))) {
      let best = max, net = -Infinity;
      for (let x = 2; x <= max; x++) {
        const n = this.sweepCount(view, chars, withX(effects, x), iid).net;
        if (n > net) { net = n; best = x; }
      }
      return best;
    }
    const uses = (JSON.stringify(effects).match(/"X"/g) ?? []).length;
    const hits = effects.filter((e): e is Extract<Effect, { kind: 'damage' }> => e.kind === 'damage' && e.amount === 'X' && (typeof e.to === 'object' || e.to === 'any_target'));
    if (!uses || hits.length !== uses) return max;
    // (Lethal to a player with all of it: all of it.)
    if (this.finishes(view, withX(effects, max), iid) !== null) return max;
    const left = (i: string) => this.T(chars, i) - (snapOf(view)?.overlay.damage?.[i] ?? 0);
    const dead = hits.flatMap((e) => (typeof e.to === 'object' ? fitting(e.to as ObjectSpec, this.uctx(view, iid)) : this.opponentsCreatures(view, chars))).filter((i) => view.cards[i]?.controller !== this.seat && this.isCreature(chars, i) && left(i) <= max)
      .sort((a, b) => this.threat(view, chars, b) - this.threat(view, chars, a))[0];
    return dead ? Math.max(2, left(dead)) : max;
  }

  /**
   * Why a removal spell isn't worth its card now: nothing of theirs it would really remove, or only something so small
   * that a better target can be expected (a full hand, a long game or low life takes what there is). Null: go ahead.
   */
  private badRemoval(view: TableState, chars: CharsOf, effects: Effect[], iid: string, landCount: number, /** What its targets may be, as the engine sees it. */ legal?: LegalTargets): string | null {
    let slots: ReturnType<typeof targetSlots>;
    try { slots = targetSlots(effects).filter((sl) => sl.kind === 'object' && !!sl.spec && polarity(effects[sl.effectIndex]) === 'harm' && (!sl.spec.zone || sl.spec.zone === 'battlefield')); } catch { return null; }
    if (!slots.length) return null;
    const me = view.players[this.seat];
    let best = -1;
    // What is left for ward once the spell is paid (the card in hand; an ability's cost isn't known here).
    const def = view.defs[view.cards[iid]?.defId];
    const spare = this.available(view) - (view.cards[iid] && !view.players.some((p) => p.zones.battlefield.includes(iid)) ? def?.manaValue ?? 0 : 0);
    for (const sl of slots) {
      const e = effects[sl.effectIndex];
      const cx = this.uctx(view, iid);
      for (const i of fitting(sl.spec!, cx)) {
        if (view.cards[i]?.controller === this.seat || this.warded(view, chars, i, spare) || (legal && !legal.some((l) => l.effectIndex === sl.effectIndex && l.among.includes(i)))) continue;
        // "… if its mana value is 2 or less": what it does to this one (nothing harmful: no target for it).
        const acts = actsOn(e, i, cx);
        if (!acts.some((y) => polarity(y) === 'harm')) continue;
        const inside = flat(acts);
        const onlyDestroys = inside.some((y) => y.kind === 'destroy') && !inside.some((y) => ['exile', 'bounce', 'shuffle', 'sacrifice', 'gain_control'].includes(y.kind));
        const n = this.damageAmount(acts);
        if ((onlyDestroys || n !== null) && this.kw(chars, i, 'indestructible')) continue;
        if (n !== null && this.isCreature(chars, i) && this.T(chars, i) - (snapOf(view)?.overlay.damage?.[i] ?? 0) > n) continue;
        best = Math.max(best, this.threat(view, chars, i) + this.targetBonus(view, chars, i));
      }
    }
    if (best < 0) return 'nothing of theirs it would remove';
    // What its victim's controller gets for it (a 3/3 token).
    const gift = flat(effects).reduce((n, e) => n + (e.kind === 'create_token' && /target|that_player|controller|owner/.test(String(e.who)) ? 0.6 * ((Number((e.token as { power?: unknown }).power) || 0) + (Number((e.token as { toughness?: unknown }).toughness) || 0)) : 0), 0);
    const pressed = me.zones.hand.length >= 7 || landCount >= 8 || me.life <= 12;
    return best < (pressed ? 1 : 4) + gift ? 'only something small to remove' : null;
  }

  /** Has it a creature to champion for this card (true for a card without champion)? */
  private canChampion(view: TableState, chars: CharsOf, iid: string, ours: string[]): boolean {
    const a = this.bOf(view, iid)?.faces[0]?.abilities.find((x) => x.kind === 'keyword' && x.name === 'champion');
    const param = a?.kind === 'keyword' ? String(a.param ?? '') : '';
    if (!param) return true;
    const types = param.replace(/^an?\s+/i, '').split(/\s+or\s+(?:an?\s+)?/i).map((x) => x.toLowerCase());
    return ours.some((i) => i !== iid && types.some((t) => t === 'creature' || (chars(i)?.typeLine ?? '').toLowerCase().split(/[^a-z'-]+/).includes(t) || this.kw(chars, i, 'changeling')));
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
      if (!cost || cost.costs || !/^(\{[^}]+\})+$/.test(cost.cost)) continue; // a mana cost only (not "reveal…", not "pay life")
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
        if (!landCard(view, iid)) continue;
        this.lastWhy = `land drop from where an effect lets me play it: ${this.nameOf(view, iid)}`;
        return { kind: 'play_land', seat: this.seat, iid };
      }
    }
    return null;
  }

  private available(view: TableState, exclude?: string): number {
    const plain = this.manaSources(view, exclude);
    const n = plain.reduce((k, m) => k + poolTotal(m.makes), 0) + poolTotal(snapOf(view)?.pool?.[String(this.seat)]);
    // A Signet or filter land adds what it makes beyond its own cost, once something else pays that.
    const extra = this.filterSources(view).filter((f) => f.iid !== exclude && !plain.some((m) => m.iid === f.iid)).reduce((k, f) => k + Math.max(0, poolTotal(f.makes) - costTotal(parseCost(f.mana))), 0);
    return n > 0 ? n + extra : 0;
  }

  /** The pay sheet's X: the largest X the untapped sources and the pool pay, colours included. */
  private bestX(view: TableState, iid: string): number {
    const def = view.defs[view.cards[iid]?.defId];
    let x = Math.max(0, this.available(view) - (def?.manaValue ?? 0));
    while (x > 0 && this.payFor(view, iid, x) === null) x--;
    return x;
  }

  /** Activated abilities worth using: equip in main 1; others once a turn. Never one the engine can't read. */
  private activations(view: TableState, s: RulesSnapshot, chars: CharsOf, equipOnly: boolean, only?: 'noncreature' | 'untapped_creatures' | 'animate' | 'lethal', /** Leave the {T} abilities of mana sources for after casting. */ deferManaTaps = false): RulesAction | null {
    const landCount = view.players[this.seat].zones.battlefield.filter((i) => landCard(view, i)).length;
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const creatures = this.myCreatures(view, chars);
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || c.faceDown || (this.probe && this.probe.iid !== iid)) continue;
      const b = this.now(view, iid);
      const abilities = b?.faces[c.faceIndex]?.abilities ?? [];
      const ready: { index: number; key: string; pay: { sources: { iid: string; index: number }[] } | 'none'; x?: number; podSac: string | null; isEquip: boolean; effects: Effect[]; costs: Cost[]; mana: number }[] = [];
      for (let index = 0; index < abilities.length; index++) {
        const a = abilities[index];
        const key = `act:${iid}:${index}`;
        if (this.activated.has(key) || this.refused.has(key)) continue;
        // Equip is filed as a keyword ability (702.6).
        if (equipOnly && a.kind === 'keyword' && a.name.toLowerCase() === 'equip' && creatures.some((i) => this.wearer(view, chars, iid, i) >= 0) && !(c.attachedTo && creatures.includes(c.attachedTo))) {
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
        // 717.2: a Class goes up one level at a time, and an ability of a level works only from that level on.
        if ((a.level ?? 0) > levelOf(c) || a.effects.some((e) => e.kind === 'level_up' && e.to !== levelOf(c) + 1)) continue;
        // What it does to others: a card it discards or a land it gives up itself is a price.
        const kindsA = this.kinds(flat(a.effects).filter((e) => polarity(e) === 'harm' || e.kind === 'fight' || !HARMFUL.has(e.kind)));
        const isEquip = kindsA.includes('attach') && /\bEquipment\b/.test(view.defs[c.defId]?.typeLine ?? '');
        if (equipOnly !== isEquip) continue;
        if (isEquip && (!creatures.some((i) => this.wearer(view, chars, iid, i) >= 0) || (c.attachedTo && creatures.includes(c.attachedTo)))) continue;
        const isCreature = this.isCreature(chars, iid);
        // "This becomes a creature until end of turn": only in the 'animate' pass, and only to attack now.
        const animates = this.selfAnimation(a.effects);
        if ((only === 'animate' || only === 'lethal') !== !!animates) continue;
        if (animates) {
          const cost = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
          const x = /\{X\}/.test(cost) ? this.mostX(view, iid, cost) : 0;
          if (isCreature || this.payForAbility(view, iid, cost, x) === null || !this.animateToAttack(view, chars, iid, x ? withX([animates], x)[0] as typeof animates : animates, only === 'lethal')) { if (only === 'animate' && !isCreature) this.note(key, 'animate', iid, 'no good attack with it, or no mana for it'); continue; }
        }
        if (only === 'noncreature' && isCreature) continue;
        if (only === 'untapped_creatures' && isCreature && a.costs.some((x) => x.kind === 'tap')) continue;
        const selfSac = a.costs.some((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this');
        const isLand = landCard(view, iid);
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
        // A mana rock isn't cashed in while its mana is still wanted.
        if (selfSac && landCount < 7 && !this.findsLand(a.effects) && abilities.some((y) => y.kind === 'activated' && y.isManaAbility && !y.costs.some((z) => z.kind === 'sacrifice'))) continue;
        const mana = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
        // A mana source's other {T} ability waits until nothing is left to cast (its mana may pay for a spell).
        if (deferManaTaps && a.costs.some((x) => x.kind === 'tap') && this.manaSources(view).some((m) => m.iid === iid)) continue;
        // Mana it hasn't got: first, the checks below cost more.
        const plain = /\{X\}/.test(mana) ? null : this.payForAbility(view, iid, mana);
        if (!plain && !/\{X\}/.test(mana)) { this.note(key, 'activate', iid, "can't pay"); continue; }
        // "Can't be blocked", a pump or a keyword for the turn: only while a creature it helps can still attack.
        if (!this.helpsAttack(view, a.effects, iid)) continue;
        if (kindsA.includes('explore') && !creatures.length) continue;
        if (a.costs.some((x) => x.kind === 'tap') && (c.tapped || summoningSick(ev, chars, iid))) continue;
        if (a.costs.some((x) => x.kind === 'loyalty' && typeof x.amount === 'number' && x.amount < 0 && (c.counters.loyalty ?? 0) + x.amount < 0)) continue;
        if (kindsA.some((k) => HARMFUL.has(k)) && !this.opponentsCreatures(view, chars).length && !kindsA.includes('damage')) continue;
        // (The mana rule before the spells, below, as far as it needs no look at the hand.)
        if (deferManaTaps && !kindsA.includes('draw') && !kindsA.includes('add_mana') && costTotal(parseCost(mana)) > 0 && !this.findsLand(a.effects)) continue;
        // Nothing for it to act on now (no green creature entered this turn for Oran-Rief): not activated.
        const idle = this.idle(view, a.effects, iid, a.costs) ?? this.sideProblem(view, a.effects, iid);
        if (idle) { this.note(key, 'activate', iid, `would do nothing good: ${idle}`); continue; }
        // (After the cheaper checks.) Timing, and 602.2b: a required target with no legal choice (Pendelhaven with no 1/1): the engine would refuse it.
        const legal = (this.memoFor(view).legal ??= new Map());
        if (!legal.has(key)) {
          const aims = timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: c.faceIndex }) ? null : targetCheck(ev.table, this.behaviourOf, this.seat, iid, c.faceIndex, index);
          legal.set(key, !!aims && !aims.problem && !(aims.legal && this.wrongSide(view, a.effects, aims.legal)));
        }
        if (!legal.get(key)) continue;
        // Before the spells, mana goes only to abilities that make mana, find a land or draw cards; the rest wait
        // until nothing is left to cast (step 5).
        // (A card drawn for mana waits as well while something can be cast: the spell first, the card with what is left.)
        if (deferManaTaps && costTotal(parseCost(mana)) > 0 && !this.findsLand(a.effects) && !kindsA.includes('add_mana') && (!kindsA.includes('draw') || this.bestCast(view, s, chars))) continue;
        let x: number | undefined;
        if (/\{X\}/.test(mana)) {
          x = this.mostX(view, iid, mana);
        }
        const pay = x === undefined ? plain : this.payForAbility(view, iid, mana, x);
        if (pay === null) continue;
        ready.push({ index, key, pay, x, podSac, isEquip, effects: x === undefined ? a.effects : withX(a.effects, x), costs: a.costs, mana: costTotal(parseCost(mana, x ?? 0)) });
      }
      if (!ready.length) continue;
      // Several abilities of one permanent: the one worth most now, the cheaper on a tie; none that costs it more than it brings.
      const cx = this.wctx(view, iid);
      const weighed = ready.map((o) => ({ o, w: o.podSac || o.isEquip ? 5 : worthOf(o.effects, { ...cx, costs: o.costs }) }));
      for (const y of weighed) this.note(y.o.key, 'activate', iid, y.w > 0 ? undefined : 'it costs more than it brings', y.w);
      const best = weighed.filter((y) => y.w > 0).sort((p, q) => (q.w - q.o.mana * 0.05) - (p.w - p.o.mana * 0.05))[0]?.o;
      if (!best) continue;
      if (this.probe) { if (best.costs.some((x) => x.kind === 'tap')) this.probe.worth = weighed.find((y) => y.o === best)!.w - best.mana * 0.05; return null; }
      this.activated.add(best.key);
      if (best.x !== undefined) this.pendingX = best.x;
      this.podSac = best.podSac;
      this.lastWhy = `activate ${this.nameOf(view, iid)}${best.isEquip ? ' (equip)' : ''}${best.x !== undefined ? ` with X=${best.x}` : ''}${best.podSac ? `, giving up ${this.nameOf(view, best.podSac)}` : ''}`;
      return { kind: 'activate', seat: this.seat, iid, index: best.index, face: c.faceIndex, ...(best.x !== undefined ? { x: best.x } : {}), ...(best.pay !== 'none' ? { pay: best.pay } : {}) };
    }
    return null;
  }

  /** False when these effects only help a creature attack this turn and none they reach can attack any more. */
  private helpsAttack(view: TableState, effects: Effect[], iid: string): boolean {
    const all = flat(effects);
    const forNow = (e: Effect) => (e.kind === 'rule' && (e.rule as { action?: string }).action === 'be_blocked') || ((e.kind === 'pump' || e.kind === 'grant') && e.duration === 'end_of_turn' && polarity(e) !== 'harm');
    if (!all.length || !all.every(forNow)) return true;
    return worthOf(all, this.wctx(view, iid)) > 0;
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
    if (defId && (!def || !/\bCreature\b/.test(frontType(def.typeLine)) || !b)) return -1;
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

  /** The spell or ability whose targets or cost it is being asked about: on the stack, or still being announced. */
  private announced(view: TableState, s: RulesSnapshot): { iid: string | null; effects: Effect[]; x?: number } | null {
    const p = s.pending;
    if (p?.kind === 'targets') {
      const item = s.stack.items.find((i) => i.id === p.itemId);
      return item ? { iid: item.source.iid, effects: item.effects, x: item.cast?.x } : null;
    }
    const act = p?.kind === 'replay' ? p.action : null;
    if (act?.kind === 'cast') return { iid: act.iid, effects: this.withModes(view, this.spellEffects(view, act.iid), act.iid), x: act.info?.x };
    if (act?.kind !== 'activate') return null;
    const a = this.now(view, act.iid)?.faces[act.face ?? view.cards[act.iid]?.faceIndex ?? 0]?.abilities[act.index];
    return a?.kind === 'activated' ? { iid: act.iid, effects: a.effects, x: act.x } : null;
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

  /** `aim`: a target chosen before the spell or ability is on the stack says which effect it is for (601.2c). */
  private slotHarmful(s: RulesSnapshot, view: TableState, aim?: { effect: Effect; slot: string }): boolean | null {
    const p = s.pending;
    const item = this.announced(view, s);
    if (!p || (!item && !aim)) return null;
    const slot = aim ?? (p.kind === 'targets' ? targetSlots(item!.effects).find((x) => x.slot === p.slot) : undefined);
    const e = aim ? aim.effect : slot && 'effectIndex' in slot ? item!.effects[slot.effectIndex] : undefined;
    if (!e) return null;
    if (e.kind === 'fight') return slot!.slot.endsWith('b') || (JSON.stringify(e.b).includes('target') && !JSON.stringify(e.a).includes('target'));
    // One reading of help and harm (rules/ai/useful.ts polarity), inside "if", "may", modes and the like.
    const pol = polarity(e);
    if (pol) return pol === 'harm';
    // An Aura or Equipment: what its statics do to the object it is put on ("enchanted creature can't attack").
    if (e.kind === 'attach') return item?.iid ? attachPolarity(this.bOf(view, item.iid)?.faces[0]?.abilities as never) === 'harm' : false;
    return HARMFUL.has(e.kind);
  }

  /**
   * A mana cost asked for while something resolves (118.12): paid for real, from sources that are really there, or not
   * at all. {X}: as much as it has. On its own turn before its main phases are over, mana it needs for a card in its hand isn't
   * spent just to stop another player from getting a card or a token.
   */
  private payAsked(view: TableState, q: Extract<Question, { kind: 'pay' }>, ask: ManaAsk, s: RulesSnapshot, set: (w: string) => void): Answer {
    const me = view.players[this.seat];
    const key = String(this.seat);
    const o = { payFor: { kind: ask.spell ? 'spell' as const : 'resolution' as const, iid: ask.iid ?? '' }, exclude: ask.exclude, life: me.life > 14 ? ask.life : 0 };
    const have = { pool: s.pool?.[key], tied: s.tied?.[key] };
    const ev = this.ev(view);
    // Its own way of paying (rules/ai/pay.ts), from what the engine can tap for this one; else the engine's (life for Phyrexian mana).
    const usable = (g: { iid: string; index: number }) => !ask.exclude?.includes(g.iid) && !!usableSource(ev, this.behaviourOf, this.seat, g.iid, g.index, o.payFor);
    const pays = (x: number): { iid: string; index: number }[] | null => {
      try {
        const parts = parseCost(ask.cost, x);
        const left = afterTiedMana(ev, this.behaviourOf, this.seat, have.tied ?? [], parts, o.payFor).parts;
        const mine = choosePayment(have.pool, left, this.manaSources(view).filter(usable));
        const which = mine && this.whichAbility(view, have.pool, left, mine);
        return which && which.every(usable) ? which : autoPayment(ev, this.behaviourOf, this.seat, parts, have, o);
      } catch { return null; }
    };
    const no = (why: string) => { set(`don't pay ${q.costs}: ${why}`); return false; };
    if (/\blife\b/i.test(ask.also ?? '') && me.life <= 14) return no('it needs the life');
    let x = 0;
    let got = pays(0);
    if (!got) return no("it can't");
    if (/\{X\}/i.test(ask.cost)) {
      for (let next = pays(1); next && x < 40; next = pays(x + 1)) { x++; got = next; }
      if (!x) return no('X would be 0');
    }
    if (q.buys && !q.buys.pay && ['draw', 'token'].includes(q.buys.say?.do ?? '') && view.activeSeat === this.seat && !['main2', 'end', 'cleanup'].includes(view.step ?? '')) {
      const left = strictSources(ev, this.behaviourOf, this.seat).length - got.length;
      const wants = me.zones.hand.map((iid) => view.defs[view.cards[iid]?.defId]).filter((d) => d && !isLandLine(d.typeLine)).map((d) => d!.manaValue ?? 0);
      const could = Math.max(0, ...wants.filter((v) => v <= left + got!.length));
      if (could > left) return no('the mana is for a card in its hand');
    }
    set(`pay ${q.costs}${x ? ` with X ${x}` : ''}`);
    return { sources: got.map((g) => ({ iid: g.iid, index: g.index })), ...(/\{X\}/i.test(ask.cost) ? { x } : {}) };
  }

  answer(view: TableState, q: Question, s: RulesSnapshot): Answer {
    const ask = 'text' in q ? instruction(view, this.seat, q.text) : '';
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
        // Its own creatures aren't tapped for an effect on an opponent's turn, while they may have to block.
        if (about && about.controller === this.seat && view.activeSeat !== this.seat && about.effects.some((e) => e.kind === 'tap' && e.what.controller === 'you' && e.what.quantifier !== 'this')) { set('no (my creatures may have to block)'); return false; }
        // "(You then do it by hand)": nobody does it for the computer, and what it would replace is lost.
        const own = this.aimedAtOwn(view, s);
        if (own) { set(`no (it would hit my own ${own})`); return false; }
        const round = this.goingRound(view, s, q.text);
        if (round) { set(`no (${round})`); return false; }
        if (/\bby hand\b/i.test(q.text)) { set('no (the engine can\u2019t do it for me)'); return false; }
        set('yes'); return true;
      }
      case 'pay': {
        // "… unless you pay": what happens if it isn't paid does nothing now: nothing to pay for.
        const unless = this.askedAbout(s, 'unless_pays');
        const idle = unless && unless.effects.length ? this.idle(view, unless.effects, unless.source, undefined, unless.controller) : null;
        if (idle) { set(`don't pay ${q.costs} (${idle})`); return false; }
        // "You may pay …. If you do, …" where what it buys would do nothing now.
        const buys = this.askedAbout(s, 'may');
        const none = buys && buys.controller === this.seat && buys.effects.length ? this.idle(view, buys.effects, buys.source) : null;
        if (none) { set(`don't pay ${q.costs} (${none})`); return false; }
        if (q.mana) return this.payAsked(view, q, q.mana, s, set);
        // A kicker that isn't mana ("sacrifice a creature"): only with something small to give up. A yes it can't pay loses the spell.
        const kicked = / kick .+\?/.test(q.text) && this.lastTry.startsWith('cast:') ? this.lastTry.slice(5) : null;
        const kicker = kicked ? this.bOf(view, kicked)?.faces[0]?.abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'kicker') : undefined;
        const kc = kicker?.kind === 'keyword' ? keywordCost(kicker) ?? [] : [];
        if (kc.some((x) => x.kind !== 'mana')) {
          const cx = this.uctx(view, kicked);
          const small = (x: Cost) => x.kind !== 'sacrifice' || fitting({ ...x.what, controller: 'you' }, cx).some((i) => !view.cards[i].commander && val(i) <= 3);
          const why = costProblem(kc, cx) ?? (kc.every(small) ? null : 'nothing small enough to give up');
          if (why) { set(`don't kick it (${why})`); return false; }
        }
        if (/508\.1h/.test(q.text)) {
          // A tax on attacking: it names what it taps, so that it really pays (a plain yes is a person's word).
          const sources = q.tax ? this.taxPayment(view, q.tax.mana + q.costs, q.tax.attackers, q.tax.sources) : null;
          set(`${sources ? 'pay' : "don't pay"} ${q.costs}`);
          return sources ? { sources } : false;
        }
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
        const x = /\bX\b/.test(ask) ? this.pendingX : 1;
        set(`number ${x}`);
        return x;
      }
      case 'roll': { const r = 1 + Math.floor(this.rng() * q.sides); set(`rolled ${r}`); return r; }
      case 'choose_modes': {
        const open = q.options.map((_, i) => String(i)).filter((i) => !q.unavailable?.[i]);
        const modal = this.modalAsked(view, s, q.options.length);
        const pick = modal ? this.bestModes(view, modal.e, modal.source, new Set(Object.keys(q.unavailable ?? {}).map(Number)), q.min, q.max, modal.x).map(String) : open.slice(0, Math.max(Math.min(open.length, Math.max(q.min, 1)), q.min));
        set(`modes: ${pick.map((i) => q.options[Number(i)]).join(' + ') || 'none'}`);
        return pick;
      }
      case 'order_items': set('in the order offered'); return q.items.map((i) => i.id);
      case 'divide': {
        // "Three Goblins block — how many block each attacker?": as the blocks were planned.
        const mine = [...this.plannedBlocks].filter(([b, a]) => /how many block each attacker/.test(q.text) && q.text.includes(this.nameOf(view, b)) && q.parts.some((x) => x.id === a));
        if (mine.length && mine.length === q.total) {
          for (const [b] of mine) this.plannedBlocks.delete(b);
          set('the blocks as planned');
          return q.parts.map((x) => mine.filter(([, a]) => a === x.id).length);
        }
        // Its own damage divided among targets (601.2d): enough for each of theirs it can kill, cheapest first, the rest to the last one.
        if (!/ damage among its targets/.test(q.text)) { set("the engine's division"); return q.preset; }
        const out = q.parts.map(() => 1);
        let left = q.total - out.length;
        const need = q.parts.map((x, k) => { const c = ctl(x.id) !== this.seat && !/^p-?\d+$/.test(x.id) ? chars(x.id) : null; return { k, n: c?.toughness !== undefined ? Math.max(0, c.toughness - (s.overlay.damage?.[x.id] ?? 0) - 1) : null }; });
        for (const x of need.filter((y): y is { k: number; n: number } => y.n !== null).sort((a, b) => a.n - b.n)) if (x.n <= left) { out[x.k] += x.n; left -= x.n; }
        const rest = q.parts.findIndex((x) => /^p-?\d+$/.test(x.id) && ctl(x.id) !== this.seat);
        out[rest >= 0 ? rest : Math.max(0, q.parts.findIndex((x) => ctl(x.id) !== this.seat))] += left;
        set(`divide ${out.join(' + ')}`);
        return out;
      }
      case 'order_library': {
        const lands = me.zones.battlefield.filter((i) => landCard(view, i)).length;
        const keep = q.cards.filter((iid) => (lands < 6 ? true : !landCard(view, iid)));
        set(`keep ${keep.length} on top`);
        return { top: keep, away: q.cards.filter((c) => !keep.includes(c)) };
      }
      case 'dig': {
        const best = [...q.fit].sort((a, b) => val(b) - val(a));
        const top = (this.oneOfEach(s) ? [best.find((i) => !landCard(view, i)), best.find((i) => landCard(view, i))].filter((i): i is string => !!i) : best).slice(0, Math.max(q.min, q.max));
        set(`take ${top.map((t) => this.nameOf(view, t)).join(', ') || 'nothing'}`);
        return { top, away: q.cards.filter((c) => !top.includes(c)) };
      }
      case 'search': {
        const copy = q.max === 1 ? this.copyPick(view, s, chars, [...new Set([...q.among, ...q.unsure])]) : null;
        if (copy) { set(`become ${this.nameOf(view, copy)}`); return [copy]; }
        const isLand = (i: string) => landCard(view, i);
        const lands = me.zones.battlefield.filter(isLand).length;
        const all = [...new Set([...q.among, ...q.unsure])];
        const anyLand = all.some(isLand);
        // A land when it is short of them (none in hand either); else a card it can cast soon, the bigger the better. What
        // goes straight to the battlefield or the graveyard costs nothing: the biggest.
        const wantsLand = anyLand && (all.every(isLand) || (lands < 4 && !me.zones.hand.some(isLand)));
        const missing = wantsLand ? this.missingColours(view) : new Set<ManaKey>();
        const toCast = q.to === 'hand' || q.to === 'library_top' || q.to === 'library';
        const worth = (i: string) => {
          if (isLand(i)) return wantsLand ? 1000 + this.landWorth(view, i, missing) : -1;
          const d = view.defs[view.cards[i]?.defId];
          const mv = d?.manaValue ?? 0, body = ((Number(d?.power) || 0) + (Number(d?.toughness) || 0)) * 0.25;
          return mv + body - (toCast ? 3 * Math.max(0, mv - lands - 1) : 0);
        };
        // (`among` holds the unsure cards too.)
        const by = new Map(all.map((i) => [i, worth(i)]));
        const ranked = [...all].sort((a, b) => by.get(b)! - by.get(a)!);
        // A limit on the total mana value (Protean Hulk): the best creatures that fit; worth by card, the biggest first.
        for (const i of ranked.slice(0, 5)) this.note(`pick:${i}`, 'find', i, undefined, by.get(i));
        const pick = q.total ? pickWithinTotal(ranked, q.total, q.max, (i) => val(i) + (view.defs[view.cards[i]?.defId]?.manaValue ?? 0)) : ranked.slice(0, Math.max(q.max, q.min ?? 0));
        set(`find ${pick.map((t) => this.nameOf(view, t)).join(', ') || 'nothing'}`);
        return pick;
      }
      case 'choose_option': return this.option(view, q, chars);
      case 'choose_objects': {
        if (!q.among.length) { set('nothing to choose'); return []; }
        // Players ("target which player?"): itself for something helpful, else the opponent with the lowest life.
        if (q.among.every((a) => /^p\d+$/.test(a))) {
          const helpful = /draw|gain|create|search|untap/i.test(instruction(view, this.seat, s.pending?.text ?? q.text)) && !/opponent/i.test(ask);
          const opps = q.among.filter((a) => a !== `p${this.seat}`);
          // What the effects do to that player decides, when they say it ("target player draws two cards and loses 2 life").
          const about = this.announced(view, s);
          if (about && q.max === 1) {
            const cx = this.uctx(view, about.iid);
            const eff = withX(about.effects, about.x ?? this.pendingX);
            const loss = targetPlayerLoss(eff, cx), swing = targetPlayerSwing(eff, cx);
            const dead = opps.find((a) => loss > 0 && (view.players[Number(a.slice(1))]?.life ?? 99) <= loss);
            const self = `p${this.seat}`;
            const to = dead ?? (swing > 0 && loss < me.life && q.among.includes(self) ? self : swing < 0 && opps.length ? [...opps].sort((a, b) => (view.players[Number(a.slice(1))]?.life ?? 0) - (view.players[Number(b.slice(1))]?.life ?? 0))[0] : null);
            if (to) { set(`player ${view.players[Number(to.slice(1))]?.name}`); return [to]; }
          }
          const pick = helpful && q.among.includes(`p${this.seat}`) ? `p${this.seat}` : [...opps].sort((a, b) => (view.players[Number(a.slice(1))]?.life ?? 0) - (view.players[Number(b.slice(1))]?.life ?? 0))[0] ?? q.among[0];
          set(`player ${view.players[Number(pick.slice(1))]?.name}`);
          if (q.max === 0) return [];
          // "Which players (up to two)" and the like: as many as asked, the chosen one first.
          return [pick, ...q.among.filter((a) => a !== pick && a !== `p${this.seat}`), ...q.among.filter((a) => a === `p${this.seat}` && a !== pick)].slice(0, Math.max(1, q.min));
        }
        // Creatures a requirement binds (508.1d, 509.1c) come picked already in the question: always in its answer.
        const forced = (picked: string[]) => [...new Set([...(q.preset ?? []).filter((x) => q.among.includes(x)), ...picked])];
        if (/attack .*with which creatures/i.test(ask)) {
          const out = forced(this.attackers(view, q, chars));
          for (const i of q.among) if (!out.includes(i)) this.note(`home:${i}`, 'attack with', i, this.stayed.get(i) ?? 'worth more at home');
          return out;
        }
        // The ninjutsu it chose: return the attacker it planned to.
        if (/ninjutsu for .* return which unblocked attacker/i.test(ask) && this.ninjaBack && q.among.includes(this.ninjaBack)) { set(`return ${this.nameOf(view, this.ninjaBack)} (ninjutsu)`); return [this.ninjaBack]; }
        if (/block with which creatures/i.test(ask)) return forced(this.blockers(view, q, s, chars));
        // A creature that may block several: the attacker it was planned for.
        if (/blocks which attackers\?/i.test(ask)) {
          const b = [...this.plannedBlocks].find(([x, a]) => q.text.includes(`: ${this.nameOf(view, x)} blocks `) && q.among.includes(a));
          if (b) { this.plannedBlocks.delete(b[0]); set(`block ${this.nameOf(view, b[1])}`); return [b[1]]; }
        }
        const harmful = this.slotHarmful(s, view, q.aim);
        if (harmful !== null) {
          const theirs = q.among.filter((i) => ctl(i) !== this.seat);
          const ours = q.among.filter((i) => ctl(i) === this.seat);
          // Help goes to an opponent's object only when the question requires a choice.
          const pool = harmful ? (theirs.length ? theirs : ours) : (ours.length ? ours : q.min > 0 ? theirs : []);
          // Known damage: the most valuable target it kills first (a 3-damage spell takes the 3/3, not the 7/7).
          const item = this.announced(view, s);
          const eff = item ? withX(item.effects, item.x ?? this.pendingX) : [];
          const dmg = harmful && item ? this.damageAmount(eff) : null;
          const killable = (i: string) => dmg !== null && view.cards[i] && this.T(chars, i) - (s.overlay.damage?.[i] ?? 0) <= dmg;
          // "Destroy" does nothing to an indestructible permanent (702.12b): the last choice.
          const destroys = !!item && JSON.stringify(item.effects).includes('"kind":"destroy"');
          // An "if" about the target ("… if its mana value is 2 or less"): the last choice when nothing would happen to it.
          const about = harmful && item ? eff.filter((e) => e.kind === 'if' && polarity(e) === 'harm') : [];
          const spared = (i: string) => about.length > 0 && !!view.cards[i] && !about.some((e) => actsOn(e, i, this.uctx(view, item!.iid)).some((y) => polarity(y) === 'harm'));
          const futile = (i: string) => ((destroys || dmg !== null) && !!view.cards[i] && this.kw(chars, i, 'indestructible')) || spared(i);
          // Help that lasts the turn goes to a creature that can still attack.
          const forNow = !harmful && flat(eff).some((e) => (e.kind === 'rule' && (e.rule as { action?: string }).action === 'be_blocked') || ((e.kind === 'pump' || e.kind === 'grant') && e.duration === 'end_of_turn'));
          // A token copy of a legendary permanent of its own is one too many (704.5j).
          const copies = !harmful && flat(eff).some((e) => e.kind === 'create_token' && !!e.token.copyOf && !e.token.exceptions?.notLegendary);
          const untaps = !harmful && flat(eff).some((e) => e.kind === 'untap');
          // A player among the targets ("any target"): when it is lethal, or when no creature would die of it.
          const life = (i: string) => view.players[ctl(i) ?? -1]?.life ?? 99;
          const tv = (i: string) => (/^p\d+$/.test(i) ? (harmful && dmg !== null ? (life(i) <= dmg ? 1000 : 60 - life(i) * 0.1) : 0)
            : harmful && ctl(i) !== this.seat ? this.threat(view, chars, i) + this.targetBonus(view, chars, i) + (futile(i) || this.warded(view, chars, i, this.available(view)) ? -200 : killable(i) ? 100 : 0)
            : val(i) + (untaps && view.cards[i]?.tapped ? 100 : 0) + (forNow && this.attackReady(view, chars, i) ? 100 : 0) - (copies && ctl(i) === this.seat && /\bLegendary\b/.test(chars(i)?.typeLine ?? '') ? 200 : 0));
          const wears = item?.iid && item.effects.some((e) => e.kind === 'attach') && /\bEquipment\b/.test(view.defs[view.cards[item.iid]?.defId]?.typeLine ?? '') ? item.iid : null;
          const sorted = [...pool].sort((a, b) => wears ? this.wearer(view, chars, wears, b) - this.wearer(view, chars, wears, a) : harmful && ctl(a) === this.seat ? val(a) - val(b) : tv(b) - tv(a));
          for (const i of sorted.slice(0, 5)) this.note(`pick:${i}`, 'target', i, spared(i) ? 'it would do nothing to it' : futile(i) ? 'indestructible' : undefined, tv(i));
          const n = Math.max(q.min, Math.min(q.max, harmful ? 3 : 1, sorted.length));
          // "For each player, up to one permanent that player controls": the best of each controller.
          const apart = !!item && (JSON.stringify(item.effects).includes('"differentControllers":true')
            || item.effects.some((e) => e.kind === 'for_each' && (e.of === 'each_opponent' || e.of === 'each_player') && /"quantifier":"[a-z_]*target","count":1\b.*"controller":"that_player"/.test(JSON.stringify(e.effects))));
          const picks = apart ? sorted.filter((i, k) => sorted.findIndex((y) => ctl(y) === ctl(i)) === k) : sorted;
          // "With total mana value 3 or less": the best that fit under it together.
          const cap = q.text.match(/their (mana values|powers) must add up to at most (\d+)/);
          let room = Number(cap?.[2] ?? 0);
          const size = (i: string) => (cap?.[1] === 'powers' ? this.P(chars, i) : view.defs[view.cards[i]?.defId]?.manaValue ?? 0);
          const under = cap ? picks.filter((i) => size(i) <= room && ((room -= size(i)), true)).slice(0, q.max) : null;
          const pick = harmful && !theirs.length && q.min === 0 ? [] : under ?? picks.slice(0, n);
          set(`target ${pick.map((p) => `${this.nameOf(view, p)}${ctl(p) === this.seat ? ' (mine)' : ''}`).join(', ') || 'none'} — ${harmful ? 'removal' : 'help'}`);
          return pick;
        }
        // Hideaway (702.75a) keeps the card for a free play later: the best one, never a land.
        if (/\bhideaway\b/i.test(ask)) {
          const free = (i: string) => (landCard(view, i) ? -1 : view.defs[view.cards[i]?.defId]?.manaValue ?? 0);
          const pick = [...q.among].sort((a, b) => free(b) - free(a)).slice(0, Math.max(1, q.min));
          set(`hide ${pick.map((p) => this.nameOf(view, p)).join(', ')}`);
          return pick;
        }
        // Conspire (702.78a): two creatures or none, never ones that could attack yet.
        if (/\bconspire\b/i.test(ask) && q.max === 2) {
          const spare = q.among.filter((i) => view.activeSeat !== this.seat || view.step === 'main2' || !this.attackReady(view, chars, i)).sort((a, b) => val(a) - val(b));
          const pick = spare.length >= 2 ? spare.slice(0, 2) : [];
          set(`conspire: ${pick.length ? `tap ${pick.map((p) => this.nameOf(view, p)).join(', ')}` : 'no'}`);
          return pick;
        }
        // Devour (702.82a).
        const devour = ask.match(/\bdevour (?:[a-z]+ )?(\d+)\b.* as (.+) enters, sacrifice which/i);
        if (devour) {
          const pick = this.toDevour(view, chars, q.among, Number(devour[1]), this.entering(view, s, devour[2]));
          set(`give up ${pick.map((p) => this.nameOf(view, p)).join(', ') || 'none'} (devour)`);
          return pick;
        }
        // Creatures tapped as a price: those that do least untapped (can't attack anyway, then the least valuable).
        if (/\btap\b/i.test(ask) && q.among.every((i) => ctl(i) === this.seat)) {
          const use = (i: string) => val(i) + (view.activeSeat === this.seat && view.step !== 'main2' && this.attackReady(view, chars, i) ? 10 : 0);
          const pick = [...q.among].sort((a, b) => use(a) - use(b)).slice(0, Math.max(q.min, Math.min(1, q.max)));
          set(`tap ${pick.map((p) => this.nameOf(view, p)).join(', ')}`);
          return pick;
        }
        // Costs and "you choose" lists: give up the least, take the most.
        const losing = /sacrifice|discard|exile|destroy|put .* bottom|return .* to .* hand/i.test(ask);
        // The creature it planned to give up to a Birthing Pod-style ability: that one.
        if (losing && this.podSac && q.among.includes(this.podSac) && q.min <= 1 && q.max >= 1 && /sacrific/i.test(ask)) {
          const pick = this.podSac;
          this.podSac = null;
          set(`give up ${this.nameOf(view, pick)} (the cheapest, for a better creature)`);
          return [pick];
        }
        // A discard keeps what it needs: lands while it is short of them, spells it can cast soon (PC-30).
        const discarding = losing && /discard/i.test(ask) && q.among.every((i) => me.zones.hand.includes(i));
        const lands = me.zones.battlefield.filter((i) => landCard(view, i)).length;
        const landsInHand = me.zones.hand.filter((i) => landCard(view, i)).length;
        const keepWorth = (i: string) => {
          const d = view.defs[view.cards[i]?.defId];
          if (landCard(view, i)) return lands + landsInHand <= 5 ? 20 : lands >= 7 ? 0 : 4;
          const mv = d?.manaValue ?? 0;
          return mv <= lands + 1 ? 6 + mv : 2 - (mv - lands) * 0.1;
        };
        const worth = discarding ? keepWorth : val;
        const sorted = [...q.among].sort((a, b) => (losing ? worth(a) - worth(b) : worth(b) - worth(a)));
        // Cards whose mana values must add up to at least a number (a cost paid from the graveyard): the biggest first, as few as do.
        if (losing && q.min > 0 && q.total && (q.total.op === '>=' || q.total.op === '>')) {
          const { of, op, value } = q.total;
          const pick: string[] = [];
          let sum = 0;
          for (const i of [...q.among].sort((x, y) => (of[y] ?? 0) - (of[x] ?? 0))) { if (op === '>=' ? sum >= value : sum > value) break; pick.push(i); sum += of[i] ?? 0; }
          set(`give up ${pick.map((x) => this.nameOf(view, x)).join(', ')}`);
          return pick;
        }
        // "Sacrifice any number of creatures" as a cost: those worth less than what each of them brings (a copy of the spell).
        if (losing && s.pending?.kind === 'replay' && q.max > 1 && q.min <= 1 && /\b(?:any number of|one or more)\b/i.test(ask)) {
          const brings = this.perSacrifice(view, s.pending.action);
          const pick = sorted.filter((i, k) => k < q.min || val(i) < brings);
          set(`give up ${pick.map((p) => this.nameOf(view, p)).join(', ') || 'none'} (each brings ${brings.toFixed(1)})`);
          return pick;
        }
        // "A creature card and/or a land card": the best of each (the engine takes one of a kind at most).
        if (!losing && this.oneOfEach(s)) {
          const pick = [sorted.find((i) => !landCard(view, i)), sorted.find((i) => landCard(view, i))].filter((i): i is string => !!i).slice(0, q.max);
          set(`choose ${pick.map((p) => this.nameOf(view, p)).join(', ')}`);
          return pick;
        }
        const n = losing ? q.min : Math.max(q.min, q.max === Infinity ? q.among.length : Math.min(q.max, q.among.length));
        const pick = sorted.slice(0, n);
        set(`${losing ? 'give up' : 'choose'} ${pick.map((p) => this.nameOf(view, p)).join(', ') || 'none'}`);
        return pick;
      }
    }
  }

  /** Is the effect resolving now one that takes "a creature card and/or a land card" (at most one of each)? */
  private oneOfEach(s: RulesSnapshot): boolean {
    const p = s.pending;
    const item = p?.kind === 'resolve' ? s.stack.items.find((i) => i.id === p.itemId) : undefined;
    return !!item && JSON.stringify(item.effects).includes('"oneOfEach":true');
  }

  /** What each creature given up to a spell's "sacrifice any number of …" brings: a copy of it when the card copies itself for each, else nothing known. */
  private perSacrifice(view: TableState, action: RulesAction): number {
    if (action.kind !== 'cast') return 0;
    const abilities = this.bOf(view, action.iid)?.faces[action.info?.face ?? 0]?.abilities ?? [];
    if (!abilities.some((a) => a.kind === 'triggered' && a.effects.some((e) => e.kind === 'copy_spell') && JSON.stringify(a.effects).includes('sacrificed_this_way'))) return 0;
    return worthOf(this.withModes(view, this.spellEffects(view, action.iid), action.iid), this.wctx(view, action.iid));
  }

  /** The "choose one or more" being asked about, from the card itself: the spell or ability being announced, or the trigger the question names. */
  private modalAsked(view: TableState, s: RulesSnapshot, n: number): { e: Extract<Effect, { kind: 'choose_modes' }>; source: string | null; x?: number } | null {
    const q = s.private[String(this.seat)]?.question;
    const modalOf = (a: { kind: string; effects?: unknown } | undefined) => (a && Array.isArray(a.effects) ? (a.effects as Effect[]).find((e): e is Extract<Effect, { kind: 'choose_modes' }> => e.kind === 'choose_modes' && e.modes.length === n) : undefined);
    const act = s.pending?.kind === 'replay' ? s.pending.action : null;
    if (act?.kind === 'cast') {
      const e = (this.bOf(view, act.iid)?.faces ?? []).flatMap((f) => f.abilities).filter((a) => a.kind === 'spell').map((a) => modalOf(a as never)).find(Boolean);
      if (e) return { e, source: act.iid, x: act.info?.x ?? undefined };
    }
    if (act?.kind === 'activate') {
      const e = modalOf(this.bOf(view, act.iid)?.faces[act.face ?? view.cards[act.iid]?.faceIndex ?? 0]?.abilities[act.index] as never);
      if (e) return { e, source: act.iid, x: act.x };
    }
    const name = /\bfor (.+?)(?:'s trigger)?$/.exec(q?.text ?? '')?.[1];
    if (!name) return null;
    for (const i of view.players.flatMap((p) => [...p.zones.battlefield, ...p.zones.graveyard, ...p.zones.command, ...p.zones.exile])) {
      if (view.defs[view.cards[i]?.defId]?.name !== name) continue;
      const e = (this.bOf(view, i)?.faces ?? []).flatMap((f) => f.abilities).filter((a) => a.kind === 'triggered').map((a) => modalOf(a as never)).find(Boolean);
      if (e) return { e, source: i };
    }
    return null;
  }

  private option(view: TableState, q: Extract<Question, { kind: 'choose_option' }>, chars: CharsOf): Answer {
    const text = instruction(view, this.seat, q.text);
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
      // The player the attack was planned against (attackers), when it can still be attacked.
      const planned = this.attackAt !== null ? opts.find((x) => seatOf(x.o) === this.attackAt)?.i : undefined;
      const pick = planned ?? scored[0]?.i ?? 0;
      this.lastWhy = `attack ${q.options[pick]}`;
      return pick;
    }
    if (/blocks which attacker/i.test(text)) {
      // The options are the legal attackers in the engine's own order (askBlockers): by place, since several of them may
      // share a name; by name only when the two lists don't agree. (With one legal attacker nothing was asked.)
      const ev = this.memoFor(view).ev;
      const legalOf = (b: string): string[] => {
        const legal = blockChoices(ev, this.behaviourOf, this.seat, chars).get(b) ?? [], bound = mustBlockAttacker(ev, this.behaviourOf, b, chars);
        return bound && legal.includes(bound) ? [bound, ...legal.filter((x) => x !== bound)] : legal;
      };
      const named = [...this.plannedBlocks.keys()].filter((b) => q.text.includes(`: ${this.nameOf(view, b)} blocks `));
      const blocker = named.find((b) => legalOf(b).length === q.options.length) ?? named[0];
      const want = blocker ? this.plannedBlocks.get(blocker) : undefined;
      const wantName = want ? this.nameOf(view, want) : '';
      const fits = (o: string | undefined) => !!wantName && !!o?.startsWith(wantName);
      const legal = blocker ? legalOf(blocker) : [];
      const at = want && legal.length === q.options.length ? legal.indexOf(want) : -1;
      const k = fits(q.options[at]) ? at : Math.max(0, q.options.findIndex(fits));
      if (blocker) this.plannedBlocks.delete(blocker);
      this.lastWhy = `block ${q.options[k]}`;
      return k;
    }
    // Riot (702.136a): haste when it would attack this turn with it, the counter otherwise.
    if (/\briot\b/i.test(q.text) && q.options.includes('Haste')) {
      const iid = snapOf(view)?.stack.items.flatMap((i) => (i.source.iid ? [i.source.iid] : [])).reverse().find((i) => view.cards[i] && q.text.includes(this.nameOf(view, i)))
        ?? Object.keys(view.cards).find((i) => view.cards[i].controller === this.seat && q.text.includes(`${this.nameOf(view, i)} enters`));
      const go = !!iid && !this.hasteOnEntry(view, iid) && this.wouldAttack(view, chars, iid) !== null;
      this.lastWhy = go ? 'haste: it attacks this turn' : 'a +1/+1 counter: it would not attack this turn';
      return Math.max(0, q.options.findIndex((o) => (o === 'Haste') === go));
    }
    // 601.2b: "discard a card or pay {5}": the mana it planned covers the spell alone, so the way that costs no mana.
    if (/ — pay which\?$/.test(text)) {
      const k = Math.max(0, q.options.findIndex((o) => !/^pay \{/.test(o)));
      this.lastWhy = `pays "${q.options[k]}"`;
      return k;
    }
    // A creature type for the creature cards coming back of it: the one its graveyard has most of.
    if (/creature type/i.test(text)) {
      const top = snapOf(view)?.stack.items.at(-1);
      const back = top && JSON.stringify(top.effects ?? []).match(/"kind":"return_from_graveyard"[^]*?"ofChosen"/);
      if (back) {
        const dead = view.players[this.seat].zones.graveyard.filter((i) => /\bCreature\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine)));
        const has = (i: string, o: string) => ((view.defs[view.cards[i].defId]?.typeLine ?? '').split(' // ')[0].split(' — ')[1] ?? '').split(' ').includes(o);
        const best = q.options.map((o, i) => ({ i, n: dead.reduce((k, d) => k + (has(d, o) ? 1 + this.value(view, chars, d) : 0), 0) })).sort((a, b) => b.n - a.n)[0];
        if (best && best.n > 0) { this.lastWhy = `creature type ${q.options[best.i]} (what comes back)`; return best.i; }
      }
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
      ok = blockRestriction({ table: untapped, overlay: { ...m.ev.overlay, combat } }, this.behaviourOf, b, a, untapped === t ? chars : (i) => { const c = chars(i); return i === b && c ? { ...c, tapped: false } : c; }) === null;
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
    const opps = view.players.filter((p) => p.seat !== this.seat && !p.lost);
    const plans = opps.map((p) => { const out = this.attackOn(view, q, chars, p.seat); return { seat: p.seat, out, why: this.lastWhy, score: out.length ? this.attackScore : -1, stayed: this.stayed }; });
    if (!plans.length) return [];
    // Several opponents: the one the attack does most to (a player it finishes, then damage, more the lower their life).
    const best = plans.sort((a, b) => b.score - a.score)[0];
    this.attackAt = best.seat;
    this.attackBest = best.score;
    this.stayed = best.stayed;
    this.lastWhy = opps.length > 1 && best.out.length ? `${best.why} at ${view.players[best.seat]?.name}` : best.why;
    return best.out;
  }

  /**
   * My creatures that untap before `next` can attack, tapped or not now: during that player's untap step ("untap all
   * permanents you control during each other player's untap step"), or by an end step trigger of mine whose condition is
   * met already ("at the beginning of your end step, untap …").
   */
  private untapsInTime(view: TableState, next: SeatId): Set<string> {
    const m = this.memoFor(view);
    if (m.wakes) return m.wakes;
    const out = m.wakes = new Set<string>();
    const mine = this.myCreatures(view, this.charsOf(view));
    try {
      const t = m.ev.table;
      const all = { ...t, cards: { ...t.cards, ...Object.fromEntries(mine.map((i) => [i, { ...t.cards[i], tapped: true }])) } };
      for (const e of untapDuring({ table: all, overlay: m.ev.overlay }, this.behaviourOf, next)) if (e.type === 'tap' && e.seat === this.seat) for (const i of e.iids) out.add(i);
    } catch { /* not known: they stay tapped */ }
    for (const src of view.players.flatMap((p) => p.zones.battlefield)) {
      if (view.cards[src]?.controller !== this.seat) continue;
      for (const ab of this.now(view, src)?.faces[view.cards[src].faceIndex ?? 0]?.abilities ?? []) {
        if (ab.kind !== 'triggered' || ab.event.on !== 'step' || ab.event.step !== 'end' || !['your', 'each'].includes(ab.event.whose)) continue;
        const cx = this.uctx(view, src);
        try {
          if (ab.condition && evalCondition(ab.condition, condEnv(cx)) !== true) continue;
          for (const e of ab.effects) if (e.kind === 'untap' && ['this', 'each', 'all', 'another_each'].includes(e.what.quantifier)) for (const i of fitting(e.what, cx)) out.add(i);
        } catch { /* not known */ }
      }
    }
    return out;
  }

  /**
   * What declaring `a` as an attacker sets off, blocked or not ("whenever this attacks", "whenever a creature you control
   * attacks", an Equipment's), on the scale of worth.ts (0 to 25). A creature put onto the battlefield counts as one of
   * its own: the best in hand that fits, or for one revealed from its library the average of its creature cards it knows.
   */
  private attackGain(view: TableState, chars: CharsOf, a: string): number {
    const body = (i: string) => { const d = view.defs[view.cards[i].defId]; return (d?.manaValue ?? 0) + (Number(d?.power) || 0) + (Number(d?.toughness) || 0); };
    const isBeast = (i: string) => /\bCreature\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine));
    const me = view.players[this.seat];
    const entering = (e: Effect): number | null => {
      if (e.kind === 'reveal_until' && e.to === 'battlefield') {
        const known = Object.values(me.zones).flat().filter((i) => view.cards[i] && !view.cards[i].isToken && isBeast(i));
        return known.length ? 0.7 * known.reduce((n, i) => n + body(i), 0) / known.length : 7;
      }
      if (e.kind !== 'move' || e.from !== 'hand' || e.to !== 'battlefield') return null;
      const line = (i: string) => (view.defs[view.cards[i]?.defId]?.typeLine ?? '').split(' // ')[0].toLowerCase().split(/[^a-z'-]+/);
      const any = (want: string[] | undefined, i: string) => !want?.length || want.some((t) => line(i).includes(t.toLowerCase()));
      return Math.max(0, ...me.zones.hand.filter((i) => view.cards[i] && any(e.what.types, i) && any(e.what.subtypes, i)).map((i) => (isBeast(i) ? 0.7 * body(i) : view.defs[view.cards[i].defId]?.manaValue ?? 0)));
    };
    let n = 0;
    for (const src of new Set([...me.zones.battlefield, a])) {
      const card = view.cards[src];
      if (!card || card.faceDown) continue;
      for (const ab of (me.zones.battlefield.includes(src) ? this.now(view, src) : this.bOf(view, src))?.faces[card.faceIndex ?? 0]?.abilities ?? []) {
        if (ab.kind !== 'triggered' || ab.event.on !== 'attacks') continue;
        const spec = ab.event.what as ObjectSpec;
        const k = spec.quantifier;
        // ("One or more" happens for any attack: no reason to risk this creature.)
        if (k === 'one_or_more' || (k === 'this' && src !== a) || (k === 'another' && src === a)) continue;
        if ((k === 'equipped' || k === 'enchanted') && card.attachedTo !== a) continue;
        const cx = this.wctx(view, src);
        if (k !== 'this' && k !== 'equipped' && k !== 'enchanted') { try { if (spec.controller === 'opponent' || !fitting(spec, cx).includes(a)) continue; } catch { continue; } }
        const puts = flat(ab.effects).reduce((m, e) => m + (entering(e) ?? 0), 0);
        const rest = ab.effects.filter((e) => entering(e) === null);
        n += puts + worthOf(ab.condition ? [{ kind: 'if', condition: ab.condition, then: rest, else: [] } as Effect] : rest, cx);
      }
    }
    return Math.max(0, Math.min(25, n));
  }

  /** `iid` as a creature with haste of mine: would it be in the attack made this turn, and what would attacking bring? Null: it wouldn't. */
  private wouldAttack(view: TableState, chars: CharsOf, iid: string): number | null {
    const c = view.cards[iid], def = c && view.defs[c.defId];
    if (!def || view.activeSeat !== this.seat || view.step !== 'main1' || this.attackTaxes(view, chars)) return null; // (a tax on attacking wants its mana)
    const kws = (this.bOf(view, iid)?.faces[0]?.abilities ?? []).flatMap((x) => (x.kind === 'keyword' ? [x.name.toLowerCase()] : []));
    if (kws.includes('defender')) return null;
    const as = { ...(chars(iid) ?? {}), typeLine: def.typeLine ?? 'Creature', power: Number(def.power) || 0, toughness: Number(def.toughness) || 0, keywords: [...kws, 'haste'], controller: this.seat } as NonNullable<ReturnType<CharsOf>>;
    const board: CharsOf = (i) => (i === iid ? as : chars(i));
    const among = [iid, ...this.myCreatures(view, chars).filter((i) => i !== iid && this.attackReady(view, chars, i))];
    const was = { at: this.attackAt, best: this.attackBest, stayed: this.stayed, why: this.lastWhy };
    try {
      return this.attackers(view, { kind: 'choose_objects', seat: this.seat, among, min: 0, max: among.length, text: '' }, board).includes(iid) ? this.attackGain(view, board, iid) : null;
    } finally { this.attackAt = was.at; this.attackBest = was.best; this.stayed = was.stayed; this.lastWhy = was.why; }
  }

  /**
   * What the creature's own {T} ability would bring in main 2 if it stayed home (the scale of worth.ts, less its mana):
   * asked of `activations` itself, so only an ability it would really use then counts. 0: none.
   */
  private homeWork(view: TableState, iid: string): number {
    const m = this.memoFor(view);
    const known = (m.work ??= new Map()).get(iid);
    if (known !== undefined) return known;
    const c = view.cards[iid], s = snapOf(view);
    let worth = 0;
    if (c && s && !landCard(view, iid) && (this.now(view, iid)?.faces[c.faceIndex]?.abilities ?? []).some((a) => a.kind === 'activated' && !a.isManaAbility && a.costs.some((x) => x.kind === 'tap'))) {
      const rules = { ...s, pending: null, stack: { ...s.stack, priority: this.seat }, overlay: { ...s.overlay, combat: null } };
      const later = { ...view, step: 'main2', rules } as unknown as TableState;
      const was = { why: this.lastWhy, notes: this.notes, memo: this.memo };
      this.notes = new Map();
      this.probe = { iid, worth: 0 };
      try { this.activations(later, rules as unknown as RulesSnapshot, this.charsOf(later), false); worth = this.probe.worth; } finally { this.probe = null; this.lastWhy = was.why; this.notes = was.notes; this.memo = was.memo; }
    }
    m.work!.set(iid, worth);
    return worth;
  }
  /** Set while `activations` is only asked what this permanent's best {T} ability is worth. */
  private probe: { iid: string; worth: number } | null = null;

  /**
   * How well this creature of mine wears that Equipment: the best one, unless it would die of it (+1/−1 on one toughness).
   * Then only a token or the like is given up for it, and gladly; a real card never (below 0).
   */
  private wearer(view: TableState, chars: CharsOf, equipment: string, iid: string): number {
    const thinner = (this.bOf(view, equipment)?.faces[0]?.abilities ?? []).reduce((n, a) => {
      const e = a.kind === 'static' ? a.effect as { kind: string; what?: ObjectSpec; toughness?: unknown } : null;
      return e?.kind === 'pump_all' && e.what?.quantifier === 'equipped' && typeof e.toughness === 'number' ? n + e.toughness : n;
    }, 0);
    const v = this.value(view, chars, iid);
    if (thinner >= 0 || this.T(chars, iid) + thinner > 0) return v;
    return view.cards[iid]?.isToken && v <= 2 && (this.bOf(view, equipment)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'triggered' && a.event.on === 'dies') ? 100 - v : v - 1000;
  }

  /** Would this creature card have haste as it enters: its own, or from "creatures you control have haste"? */
  private hasteOnEntry(view: TableState, iid: string): boolean {
    if ((this.bOf(view, iid)?.faces[0]?.abilities ?? []).some((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'haste')) return true;
    const line = (view.defs[view.cards[iid]?.defId]?.typeLine ?? '').toLowerCase();
    return activeStatics(this.ev(view), this.behaviourOf).some((x) => {
      if (x.effect.kind !== 'grant_all' || !x.effect.keywords.some((k) => k.toLowerCase() === 'haste')) return false;
      const w = x.effect.what;
      if (!['each', 'all', 'other', 'another'].includes(String(w.quantifier)) || Object.keys(w).some((k) => !['quantifier', 'types', 'subtypes', 'controller', 'noun'].includes(k))) return false;
      const mine = x.controller === this.seat;
      return (w.controller === undefined || (w.controller === 'you' && mine) || (w.controller === 'opponent' && !mine)) && (!w.types?.length || w.types.some((t) => line.includes(t.toLowerCase()))) && (!w.subtypes?.length || w.subtypes.some((t) => line.includes(t.toLowerCase())));
    });
  }

  /** Whom the last attack was planned against, and how much the plan being worked out does to that player. */
  private attackAt: SeatId | null = null;
  private attackScore = 0;
  /** The same for the attack `attackers` settled on (1000: lethal). */
  private attackBest = 0;
  /** Why a creature stays out of the attack planned last. */
  private stayed = new Map<string, string>();

  /** The attack it would make on this opponent: their untapped creatures block, every opponent's creatures swing back. */
  private attackOn(view: TableState, q: Extract<Question, { kind: 'choose_objects' }>, chars: CharsOf, at: SeatId): string[] {
    this.attackScore = 0;
    this.stayed = new Map();
    // The candidates are the engine's legal attackers (a wall under Arcades among them); their damage is the engine's too.
    this.combatMaths(view);
    const me = view.players[this.seat];
    const w = this.weights;
    const posture = this.plan?.attack;
    const P = (i: string) => this.P(chars, i);
    const val = (i: string) => this.value(view, chars, i);
    // Small creatures that tap for mana or an ability do more at home.
    const utility = (iid: string) => P(iid) <= 1 && !landCard(view, iid) && (this.bOf(view, iid)?.faces[view.cards[iid]?.faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.costs.some((x) => x.kind === 'tap'));
    // (Unless attacking itself does something: "whenever this attacks …".)
    const gains = new Map<string, number>();
    const gain = (iid: string) => { let n = gains.get(iid); if (n === undefined) gains.set(iid, n = this.attackGain(view, chars, iid)); return n; };
    let cands = q.among.filter((iid) => (P(iid) > 0 && !utility(iid)) || gain(iid) >= 2).sort((a, b) => P(b) - P(a));
    for (const i of q.among) if (!cands.includes(i)) this.stayed.set(i, P(i) <= 0 ? 'it deals no damage' : 'it does more at home: it taps for an ability');
    if (!cands.length) { this.lastWhy = 'attack with nobody (no attacker worth sending)'; return []; }
    const target = view.players[at];
    const poisonPer = new Map(cands.map((i) => [i, this.poisonOf(view, chars, i)]));
    const poisons = [...poisonPer.values()].some((n) => n > 0);
    const theirs = this.opponentsCreatures(view, chars);
    const blockers = theirs.filter((b) => view.cards[b]?.controller === target.seat && !view.cards[b]?.tapped);
    // "Creatures can't attack you unless their controller pays …" (508.1h): only those whose cost it can pay, all together.
    const taxes = this.attackTaxes(view, chars);
    const every = cands;
    if (taxes) cands = this.payable(view, cands, taxes, target.seat);
    if (!cands.length) { for (const i of every) this.stayed.set(i, "can't pay to attack"); this.lastWhy = 'no attack (it can\u2019t pay what attacking costs)'; return []; }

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
      this.attackScore = 1000;
      return cands;
    }

    const safe = every.filter((a) => {
      if (this.kw(chars, a, 'indestructible')) return true; // (damage doesn't destroy it, 702.12b)
      // (Who can block it is asked last: that check costs the most.)
      const blocks = (b: string) => this.canBlock(chars, b, a) && !(this.kw(chars, a, 'menace') && blockers.length < 2);
      const killers = blockers.filter((b) => this.kills(chars, b, a) && blocks(b));
      if (!killers.length) {
        // Two blockers that kill it together (their damage adds up), unless it takes one worth as much with it.
        const top = blockers.map(P).sort((x, y) => y - x);
        if (blockers.length < 2 || top[0] + top[1] < this.T(chars, a)) return true;
        const able = blockers.filter(blocks);
        const pair = able.length >= 2 && [...able].sort((x, y) => P(y) - P(x)).slice(0, 2).reduce((n, b) => n + P(b), 0) >= this.T(chars, a);
        return !pair || able.some((b) => this.kills(chars, a, b) && val(a) <= val(b) * w.tradeRatio);
      }
      // Every block that kills it loses the blocker too, and that blocker is worth about as much.
      return killers.every((b) => this.kills(chars, a, b) && val(a) <= val(b) * w.tradeRatio);
    });
    // A creature a block could kill goes all the same when what its attack brings outweighs the risk: attack triggers happen
    // even when it is blocked (508.1m, 603.2), combat-damage ones when it gets through. The plan's aim weighs it too.
    const names = (list: string[]) => list.map((b) => this.nameOf(view, b)).join(' and ');
    const danger = new Map<string, string>();
    const worthIt = (a: string) => {
      const able = blockers.filter((b) => this.canBlock(chars, b, a)).sort((x, y) => P(y) - P(x));
      const killers = able.filter((b) => this.kills(chars, b, a));
      const facing = killers.length ? killers : able.slice(0, 2);
      danger.set(a, killers.length ? names(killers.slice(0, 1)) : `${names(facing)} together`);
      let got = gain(a);
      const past = this.kw(chars, a, 'trample') ? Math.max(0, P(a) - (this.kw(chars, a, 'deathtouch') ? facing.length : facing.reduce((n, b) => n + this.T(chars, b), 0))) : 0;
      if (past > 0) got += this.hitTriggers(view, chars, [a], null, null);
      if (got <= 0) return false;
      const role = this.planCard(view, a);
      const aim = (posture === 'aggressive' ? 1.3 : posture === 'defensive' ? 0.7 : 1) * (role && role.priority >= 7 && /^(engine|payoff|finisher)$/.test(role.role) ? 1.2 : 1);
      // Two that have to block it together do so less often than one that kills it alone.
      const back = Math.max(0, ...facing.filter((b) => this.kills(chars, a, b)).map(val));
      const risk = (killers.length ? 1 : 0.6) * Math.max(0, val(a) - back);
      const brings = got * aim + past * Math.max(0.5, 10 / Math.max(1, target.life));
      danger.set(a, `${danger.get(a)}; attacking brings ${Math.round(brings)}, the risk is ${Math.round(risk)}`);
      return brings > risk;
    };
    const sound = every.filter((a) => safe.includes(a) || worthIt(a));
    const good = taxes ? this.payable(view, sound, taxes, target.seat) : sound;
    // Judged as a set: each blocker stops one attacker at most. With more than twice as many attackers as they have
    // blockers, the wide attack goes (what gets through is real damage), the swing-back guard below still applies. Its
    // commander, and anything whose loss would cost more than the attack brings, stays out of it.
    let wide: string[] | null = null;
    if (good.length < cands.length && cands.length >= 2 * blockers.length + 1) {
      const set = [...cands];
      // The damage weighs more the closer it brings them to the end.
      const press = Math.max(1, 20 / Math.max(1, target.life));
      for (;;) {
        const risky = set.filter((a) => !good.includes(a)).sort((a, b) => val(b) - val(a));
        const free = new Set(blockers);
        let lost = 0, taken = 0;
        for (const a of risky) {
          const b = [...free].find((x) => this.canBlock(chars, x, a) && this.kills(chars, x, a));
          if (!b) continue;
          free.delete(b);
          lost += val(a);
          if (this.kills(chars, a, b)) taken += val(b);
        }
        if (!risky.length || (!view.cards[risky[0]].commander && lost <= through(set) * press + taken)) break;
        set.splice(set.indexOf(risky[0]), 1);
      }
      // One by one: a creature that a blocker (or two together) would kill for nothing stays home, unless the damage it
      // stands for is worth the chance of losing it: the more of them there are for each such blocker, the smaller that is.
      const risk = new Map(set.filter((a) => !good.includes(a)).map((a) => {
        const able = blockers.filter((b) => this.canBlock(chars, b, a));
        const clean = able.filter((b) => this.kills(chars, b, a) && !this.kills(chars, a, b)).length;
        const pairs = able.some((b) => this.kills(chars, b, a)) ? 0 : Math.floor(able.length / 2);
        const back = pairs ? Math.max(0, ...able.filter((b) => this.kills(chars, a, b)).map(val)) : 0;
        return [a, { by: clean + pairs, loss: Math.max(0, val(a) - back) }] as const;
      }));
      for (;;) {
        const left = set.filter((a) => risk.has(a));
        const worst = left.map((a) => ({ a, bad: risk.get(a)!.loss * Math.min(1, risk.get(a)!.by / left.length) - P(a) * press })).sort((x, y) => y.bad - x.bad)[0];
        if (!worst || worst.bad <= 0) break;
        set.splice(set.indexOf(worst.a), 1);
      }
      if (set.length > good.length && through(set) >= Math.min(target.life, 4)) wide = set;
    }

    // The swing back: their creatures (all untap) against my life, minus what is there to block: mine stay tapped until my
    // own untap step (502.3), so not those tapped now, nor an attacker unless attacking doesn't tap it (vigilance, 702.20b).
    const wakes = this.untapsInTime(view, target.seat);
    const vigilant = (i: string) => this.kw(chars, i, 'vigilance') || wakes.has(i);
    const home = (attacking: string[]) => this.myCreatures(view, chars).filter((i) => (wakes.has(i) || (!view.cards[i].tapped && (!attacking.includes(i) || vigilant(i)))) && !this.fleeting(view, i));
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
    // One whose own {T} ability, paid for with the mana left, does more than its damage stays home and uses it in main 2.
    const works = new Set((wide ?? good).filter((i) => !vigilant(i) && this.homeWork(view, i) > P(i) * Math.max(0.5, 10 / Math.max(1, target.life)) + gain(i)));
    const out = (wide ?? good).filter((i) => !works.has(i));
    for (const i of every) if (!out.includes(i)) this.stayed.set(i, works.has(i) ? 'it does more at home: it taps for an ability' : sound.includes(i) ? "can't pay to attack" : `a block would kill it for too little${danger.has(i) ? ` (${danger.get(i)})` : ''}`);
    // (When the swing back is as deadly with everyone at home, staying home saves nothing: an attack that brings something goes.)
    const lost = me.life - crackBack([]) <= w.safetyLife;
    while (out.length && me.life - crackBack(out) <= w.safetyLife) {
      // Keep home the one that lowers the swing back most (then the toughest). When none does (they fly, it can't block
      // them), staying home saves nothing: it attacks.
      const now = crackBack(out);
      const keep = [...out].filter((i) => !vigilant(i) && !this.fleeting(view, i) && !(lost && gain(i) > 0)).map((i) => ({ i, saves: now - crackBack(out.filter((x) => x !== i)) })).sort((a, b) => b.saves - a.saves || this.T(chars, b.i) - this.T(chars, a.i))[0];
      if (!keep || (keep.saves <= 0 && crackBack(out.filter((i) => vigilant(i))) >= now)) break;
      out.splice(out.indexOf(keep.i), 1);
      this.stayed.set(keep.i, 'kept home against the swing back');
    }
    // A poison deck goes for the player closest to ten poison counters (704.5c); otherwise damage, and the lowest life.
    const got = reach(out);
    this.attackScore = got.dmg + got.poison + (poisons ? (target.poison ?? 0) * 3 : 0) + (out.length ? Math.max(0, 40 - target.life) * 0.2 : 0);
    this.lastWhy = out.length
      ? `attack with ${out.map((i) => `${this.nameOf(view, i)} ${P(i)}/${this.T(chars, i)}`).join(', ')}`
      : `no attack (${works.size && works.size >= good.length ? 'they do more at home with their own abilities' : good.length ? 'kept home against the swing back' : 'every attack loses a creature for nothing'})`;
    return out;
  }

  /** What each of its creatures has to pay to attack each opponent, when anything on the table asks for it; null: nothing does. */
  private attackTaxes(view: TableState, chars: CharsOf): Map<string, Map<SeatId, string | null>> | null {
    const m = this.memoFor(view);
    if (m.taxes !== undefined) return m.taxes;
    m.taxes = null;
    const asks = view.players.flatMap((p) => p.zones.battlefield).some((i) => view.cards[i]?.controller !== this.seat && (this.bOf(view, i)?.faces ?? []).some((f) => f.abilities.some((a) => a.kind === 'static' && a.effect.kind === 'cant' && /^attack/.test(a.effect.action) && !!a.effect.unless)));
    if (!asks) return null;
    const out = new Map<string, Map<SeatId, string | null>>();
    for (const c of attackChoices(m.ev, this.behaviourOf, chars)) {
      out.set(c.iid, new Map(c.options.filter((o) => !o.planeswalker).map((o) => [o.defender, o.taxes.some((t) => t.mana === null) ? null : o.taxes.map((t) => t.mana).join('')])));
    }
    return (m.taxes = out);
  }

  /**
   * What to tap, besides `named` (named for it already), so that all of it pays the costs to attack: never an attacker,
   * and no floating mana (gone as beginning of combat ends, 500.4). Null when it can't be paid.
   */
  private taxPayment(view: TableState, mana: string, attackers: string[], named: { iid: string; index: number }[] = []): { iid: string; index: number }[] | null {
    const ev = this.ev(view);
    const use = (x: { iid: string; index: number }) => usableSource(ev, this.behaviourOf, this.seat, x.iid, x.index, { kind: 'resolution', iid: '' });
    const parts = parseCost(mana);
    const have = named.reduce<ManaPool>((p, x) => { const u = use(x); return u ? addPool(p, u.makes) : p; }, {});
    if (payFromPool(have, parts)) return [];
    const free = this.manaSources(view).filter((x) => !attackers.includes(x.iid) && !named.some((y) => y.iid === x.iid) && !!use(x));
    const got = choosePayment(have, parts, free);
    const which = got && this.whichAbility(view, have, parts, got);
    return which && which.every((x) => !!use(x)) ? which : null;
  }

  /** Those of these attackers whose costs to attack `seat` can be paid all together, the first ones first (mana from the attackers themselves not counted). */
  private payable(view: TableState, list: string[], taxes: Map<string, Map<SeatId, string | null>>, seat: SeatId): string[] {
    let mana = '';
    const out: string[] = [];
    for (const a of list) {
      const cost = taxes.get(a)?.get(seat);
      if (cost === '') { out.push(a); continue; }
      if (!cost) continue; // it can't attack that player, or not for mana
      if (this.taxPayment(view, mana + cost, [...this.keepBack, ...out, a])) { mana += cost; out.push(a); }
    }
    return out;
  }

  /** Main 1, a tax on attacking: is the attack it would make worth its mana, and would `cast` leave too little for it? */
  private keepManaToAttack(view: TableState, chars: CharsOf, cast: RulesAction): boolean {
    const taxes = this.attackTaxes(view, chars);
    if (!taxes?.size || cast.kind !== 'cast') return false;
    this.combatMaths(view);
    const who = this.attackers(view, { kind: 'choose_objects', seat: this.seat, among: [...taxes.keys()], min: 0, max: taxes.size, text: '' }, chars);
    if (!who.length) return false;
    const cheapest = (a: string) => Math.min(...[...(taxes.get(a)?.values() ?? [])].flatMap((c) => (c === null ? [] : [costTotal(parseCost(c))])));
    const tax = who.reduce((n, a) => n + cheapest(a), 0);
    const hit = who.reduce((n, a) => n + this.P(chars, a), 0);
    if (!tax || hit < 2 * tax) return false;
    const sc = spellCost(this.ev(view), this.behaviourOf, this.seat, cast.iid, cast.info?.x ?? 0, null);
    return this.available(view) - (sc ? costTotal(sc.parts) : 0) < tax;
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
    /** What an attacker deals in the whole combat: twice with double strike (702.4b). */
    const D = (i: string) => P(i) * (kw(i, 'double strike') ? 2 : 1);
    const T = (i: string) => this.T(chars, i);
    const kw = (i: string, k: string) => this.kw(chars, i, k);
    const val = (i: string) => this.value(view, chars, i);
    const incoming = attackers.reduce((n, a) => n + D(a), 0);
    const free = new Set(q.among);
    const plan = new Map<string, string>();
    let left = incoming;
    const block = (b: string, a: string) => { plan.set(b, a); free.delete(b); };
    for (const a of [...attackers].sort((x, y) => D(y) - D(x))) {
      const able = [...free].filter((b) => this.canBlock(chars, b, a)).sort((x, y) => val(x) - val(y));
      const survive = able.find((b) => T(b) > D(a) && !kw(a, 'deathtouch'));
      const kill = able.find((b) => this.kills(chars, b, a) && val(b) <= val(a));
      const pair = able.length >= 2 && (kw(a, 'menace') || !(survive ?? kill)) ? (() => {
        for (let i = 0; i < able.length; i++) for (let j = i + 1; j < able.length; j++) {
          if (P(able[i]) + P(able[j]) >= T(a) && val(able[i]) + val(able[j]) <= val(a) * 2 + 2) return [able[i], able[j]];
        }
        return null;
      })() : null;
      if (pair) { for (const b of pair) block(b, a); if (!kw(a, 'trample')) left -= D(a); continue; }
      if (kw(a, 'menace')) continue;
      const b = survive ?? kill;
      if (!b) continue;
      block(b, a);
      left -= kw(a, 'trample') ? Math.min(D(a), T(b)) : D(a);
    }
    // 903.10a: a commander whose damage would reach 21 is chumped first, whatever the life total.
    for (const a of attackers.filter((x) => ![...plan.values()].includes(x))) {
      const so = this.cmdSoFar(view, a, this.seat);
      if (so === null || so + D(a) < 21 || kw(a, 'menace')) continue;
      const b = [...free].filter((x) => this.canBlock(chars, x, a)).sort((x, y) => val(x) - val(y))[0];
      if (!b) continue;
      block(b, a);
      left -= kw(a, 'trample') ? Math.min(D(a), T(b)) : D(a);
    }
    // Chump blocks: the biggest unblocked attackers first, with the least valuable creatures.
    const unblocked = attackers.filter((a) => ![...plan.values()].includes(a)).sort((x, y) => D(y) - D(x));
    for (const a of unblocked) {
      if (me.life - left > this.weights.chumpLife) break;
      if (kw(a, 'menace')) continue;
      const b = [...free].filter((x) => this.canBlock(chars, x, a)).sort((x, y) => val(x) - val(y))[0];
      if (!b) continue;
      block(b, a);
      left -= kw(a, 'trample') ? Math.min(D(a), T(b)) : D(a);
    }
    // Still dead after all that (a pair of blockers on one attacker, menace left alone): every blocker counts now. Each
    // of the biggest attackers gets the blocker that can block the fewest of the others (two against menace).
    if (left >= me.life && attackers.length) {
      const pool = new Set(q.among), alt = new Map<string, string>();
      let rest = incoming;
      const reachOf = new Map([...pool].map((b) => [b, attackers.filter((a) => this.canBlock(chars, b, a)).length]));
      for (const a of [...attackers].sort((x, y) => D(y) - D(x))) {
        const able = [...pool].filter((b) => this.canBlock(chars, b, a)).sort((x, y) => (kw(a, 'trample') ? T(y) - T(x) : 0) || reachOf.get(x)! - reachOf.get(y)! || val(x) - val(y));
        const need = kw(a, 'menace') ? 2 : 1;
        if (able.length < need) continue;
        const use = able.slice(0, need);
        for (const b of use) { alt.set(b, a); pool.delete(b); }
        rest -= kw(a, 'trample') ? Math.min(D(a), use.reduce((n, b) => n + T(b), 0)) : D(a);
      }
      if (rest < left) { plan.clear(); free.clear(); for (const [b, a] of alt) plan.set(b, a); for (const b of pool) free.add(b); left = rest; }
    }
    // Damage tramples over them all the same: the creatures still free join those blocks, when together that saves it (702.19b).
    if (left >= me.life && free.size) {
      const more = new Map<string, string>();
      let rest = left;
      for (const a of attackers.filter((x) => kw(x, 'trample') && !kw(x, 'deathtouch'))) {
        let over = D(a) - [...plan].filter(([, y]) => y === a).reduce((n, [b]) => n + T(b), 0);
        for (const b of [...free].filter((x) => !more.has(x) && this.canBlock(chars, x, a)).sort((x, y) => T(y) - T(x))) {
          if (over <= 0 || rest < me.life) break;
          more.set(b, a);
          rest -= Math.min(over, T(b));
          over -= T(b);
        }
      }
      if (rest < me.life) { for (const [b, a] of more) block(b, a); left = rest; }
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
