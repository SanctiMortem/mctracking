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
 *   - at instant speed (respond.ts): it answers spells, protects its things, fights after blocks and uses what is left in the
 *     opponent's end step; the driver sets its pass level so the engine stops where it could do something;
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
import { askedFirst } from '../stack/ask';
import { apply } from '@/game/core';
import { publicName } from '@/game/faceDown';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { playerUntargetable } from '@/rules/engine/protection';
import type { CardDef, SeatId, TableState } from '@/game/types';
import { isPlaceholder } from '@/game/view';
import { charsFor, summoningSick, type CharsOf } from '@/rules/engine/characteristics';
import { attackChoices, attackersAllowed, blockChoices, blockersAllowed, blockRestriction, combatDamageOf, mustBlockAttacker } from '@/rules/engine/combat';
import { isBattle } from '@/rules/engine/battles';
import { altCosts, overloaded } from '@/rules/engine/altCosts';
import { modalCostsOf, modeExtras, optionalCosts, spellCost, type ExtraCost } from '@/rules/engine/costs';
import { activationProblem, hasFlash, landsLeft, timingProblem } from '@/rules/engine/timing';
import { activatesAsThoughHaste, cantTurnFaceUp, exiledWithGrant, playerCant, mayPlayFrom, untapDuring, mayPlayNow } from '@/rules/engine/restrictions';
import { keywordCost } from '@/rules/engine/keywordAbilities';
import { toxicValue, withAllGranted } from '@/rules/engine/keywordAbilities';
import { addPool, costTotal, parseCost, payFromPool, poolOf, poolTotal, sourcesCover, type CostParts, type ManaKey, type ManaPool, type ManaSource } from '@/rules/engine/mana';
import { choosePayment, type FilterSource } from './pay';
import { ambush, atEndStep, bestNewTarget, goodFor, inCombat, instantAnswers, onlyAnswers, outlook, respondToStack, type Board, type InstantAnswer, type Play as Reply } from './respond';
import { targetCheck, wardsOf, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { abilityMana, manaUsableFor, manaYields, yieldColours, type PayFor } from '@/rules/engine/manaBoost';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { plainModes, targetSlots, type Answer, type ManaAsk, type Question } from '@/rules/stack/resolve';
import { afterTiedMana, autoPayment, onlySacrifice, strictSources, tapReluctance, usableSource } from '@/rules/engine/manaSources';
import type { Considered, Opponent, Rng, StayedHome, Weights } from './types';
import { NORMAL } from './weights';
import { defManaValue, isModalDfc } from '@/rules/engine/halves';
import { activeStatics, levelOf } from '@/rules/engine/statics';
import { faceUpCost } from '@/rules/engine/faceDown';
import { pickWithinTotal } from '@/rules/engine/sandbox';
import { bestAttack, bestBlocks, exchange, KNOCKOUT, LETHAL, lifeWorth, swingBack, type Fighter } from './combat';
import { deathLoop, deathsThatKill, forVictim, landLine, leaving, loopUse, manaLoop, MOST_IN_A_LOOP, progress, QUIET_STEPS, Rounds, sacCost, tokenWorth, type EngineCx, type LoopCx, type LoopUse, type ManaLoop } from './engines';
import { boosted, boostOf } from './tricks';
import { combatPlays, plays, type CombatHost, type Play } from './workshop';
import { normName, type GamePlan, type TargetKind } from './plan';
import { answerGrade, boardWorth, effectsWorth, engineWorth, losesLater } from './threats';
import { burnOut, divided, turnPlans, type Burn, type Play as TurnPlay } from './turn';
import { comboStep, commanderTiming, findTogether, findWorth, gladToDie, keepLean, roleLean, threatWorth, type PlanSight } from './planUse';
import { commanderToHand, entersPrice, entersTapped, handUse, landScore, landsNeeded, type EntersPrice } from './lands';
import { searchedColours, handCard } from './hand';
import { turnMeta } from '@/rules/state/overlay';
import { evalAmount, evalCondition } from '@/rules/engine/conditions';
import { exiledWith, inYards, actsOn, attachPolarity, condEnv, costProblem, amountNow, ownLifeLoss, polarity, targetSideProblem, usefulNow, type UsefulCtx } from './useful';
import type { Cost, ObjectSpec } from '@/rules/behaviour/types';
import { COUNTERS_THAT_ACT, faceDamage, fitting, flat, massReturn, readsCounter, targetPlayerLoss, targetPlayerSwing, withX, worthOf, type WorthCtx } from './worth';

/** A "you may" of one permanent is taken this often in a turn at most. */
const MOST_YES = 60;
const ALL_OF = /^(each|all|another_each)$/;
/** Alternative costs that cast a card from its owner's graveyard. */
const FROM_YARD = new Set(['flashback', 'escape', 'retrace', 'disturb', 'jump-start', 'beam me up']);

const HARMFUL = new Set(['destroy', 'exile', 'damage', 'bounce', 'counter_spell', 'tap', 'gain_control', 'sacrifice', 'remove_counters', 'lose_life', 'discard', 'mill', 'phase_out']);

/** The card types of the front face ("Artifact // Land" is an artifact until it is turned over). */
const frontType = (tl: string | null | undefined) => (tl ?? '').split(' // ')[0].split(' — ')[0];
const isLandLine = (tl: string | null | undefined) => /\bLand\b/.test(frontType(tl));
/** The mana abilities of one permanent, best first, as the one source it is: the biggest, or one mana of any of their colours. */
const asOneSource = (mine: ManaSource[]): ManaSource => {
  if (mine.length === 1 || !mine.every((x) => poolTotal(x.makes) === 1)) return [...mine].sort((x, y) => poolTotal(y.makes) - poolTotal(x.makes) || x.rank - y.rank)[0];
  const colours = [...new Set(mine.flatMap((x) => (x.options?.length ? x.options : (Object.keys(x.makes) as ManaKey[]).filter((k) => k !== 'any'))))];
  return colours.length <= 1 ? mine[0] : { iid: mine[0].iid, index: mine[0].index, makes: { any: 1 }, options: colours, rank: mine[0].rank, ...(mine.every((x) => x.snow) ? { snow: 1 } : {}) };
};
/**
 * What a question asks the player to do, in the engine's own words only: without the player's name in front, the
 * names of cards ("Exile the Weak — choose …" is not an exile), what follows from a yes, a no or the choice ("… Then: exile it"), or the notes in brackets.
 */
export function instruction(view: TableState, seat: SeatId, text: string): string {
  const who = view.players[seat]?.name ?? '';
  let t = who && text.startsWith(who) ? text.slice(who.length) : text;
  const names = new Set<string>();
  for (const d of Object.values(view.defs)) for (const n of [d.name, ...d.name.split(' // ')]) if (n && t.includes(n)) names.add(n);
  for (const n of [...names].sort((a, b) => b.length - a.length)) t = t.split(n).join('◆');
  return t.replace(/(?:\bIf you (?:do|don't|don’t)\b|\bThen: |\bIt matters for: )[\s\S]*$/, '').replace(/\([^()]*\)/g, '').trim();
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

/** The effects of a spell cast without its kicker: of "if it was kicked, … instead", the other half. */
const unkicked = (effects: Effect[]): Effect[] => effects.flatMap((e) => (e.kind === 'if' && typeof e.condition === 'object' && e.condition.kind === 'kicked' ? unkicked(e.else ?? []) : [e]));
/** What each target of a spell or ability may be now (targetCheck). */
type LegalTargets = NonNullable<ReturnType<typeof targetCheck>['legal']>;

/** Paying life for mana stops when it would leave less than this. */
const SAFE_LIFE = 5;
/** Damage or life a mana ability costs its controller as it makes the mana (a painful land). */
const manaHarm = (e: Effect): number => ((e.kind === 'damage' && e.to === 'you') || (e.kind === 'lose_life' && e.who === 'you') ? (typeof e.amount === 'number' ? e.amount : 0) : 0);

export interface AiOptions {
  weights?: Weights;
  /** LABS "Smart AI": the deck's game plan (plan.ts), already checked against the deck. */
  plan?: GamePlan | null;
  /** Only used when `weights.randomness` or `weights.skipDevelop` is above 0, and for die rolls. */
  rng?: Rng;
}


/** A spell it could cast now, as findCast weighs it. */
interface Cand { iid: string; score: number; why: string; x?: number; alt?: { alt: string; mana: string; label: string }; faceDown?: 'morph' | 'megamorph' | 'disguise' }
/** Mana it keeps on purpose at the end of its turn: how much, for which cards, from which permanents, and why. */
export interface Reserved { mana: number; cards: string[]; sources: string[]; why: string }

/** The ninjutsu main 1 keeps mana for: the card, the sources to leave untapped, what the swap brings and costs. */
interface NinjaPlan { iid: string; keep: string[]; gain: number; cost: number }

/** "Search for a card …; this becomes a copy of that card" (Scion of the Ur-Dragon): a search followed by a copy of what was found. */
export function copiesFound(effects: unknown): boolean {
  const j = JSON.stringify(effects ?? []);
  return j.includes('"search_library"') && /"copyOf":\{"quantifier":"that"/.test(j);
}

/** With more permanents than this it stops growing its board with abilities. */
const PLENTY = 60;
const FOR_ABILITY = 'its mana does more in an ability';

/** When one of its own triggers should resolve among the others, highest first: 3 makes creature tokens, 2 populates, 0 uses the creatures it has, 1 neither. */
function triggerTurn(effects: Effect[]): number {
  let makes = false, copies = false, uses = false;
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (!x || typeof x !== 'object') return;
    const o = x as { kind?: string; name?: string; who?: unknown; token?: { name?: string; types?: string[] }; countOf?: ObjectSpec; quantifier?: string; types?: string[]; controller?: unknown };
    if (o.kind === 'delayed') return; // (later, not as this resolves)
    if (o.kind === 'create_token' && (o.who === undefined || o.who === 'you' || o.who === 'each_player') && (o.token?.name === 'copy' || o.token?.types?.some((t) => /^creature$/i.test(t)))) makes = true;
    if (o.kind === 'keyword_action' && o.name === 'populate') copies = true;
    const mine = o.countOf ?? (o.quantifier === 'each' ? o : null);
    if (mine && (mine as { controller?: unknown }).controller === 'you' && (mine as { types?: string[] }).types?.includes('creature')) uses = true;
    Object.values(o).forEach(walk);
  };
  walk(effects);
  return copies ? 2 : uses ? 0 : makes ? 3 : 1;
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
  private windowLoops = 0;
  /** This turn's draw on "skip developing" (easy level). */
  private skipThisTurn = false;
  private lastWhy = '';
  private pendingX = 0;
  /** The creature it chose to give up to a Birthing Pod-style ability it just activated (picked when the cost asks). */
  private podSac: string | null = null;
  /** The target (or the permanent to copy) it activated an ability for. */
  private aimAt: string | null = null;
  /** What it did more than once this turn, and whether one more round gets anywhere (engines.ts). */
  private rounds = new Rounds();
  /** A boost to pay for this many times more in this combat. */
  private boostLeft: { play: Play; times: number } | null = null;
  /** The turn its attack was last declared in. */
  private attackedOn = -1;

  /** Mana kept this turn for an instant in its hand (the answers on the other players' turns read it); null: none. */
  reserved: Reserved | null = null;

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
  /** Where the cards the plan names are, worked out once per table seen. */
  private sight(view: TableState): PlanSight {
    const m = this.memoFor(view);
    if (m.sight) return m.sight;
    const me = view.players[this.seat];
    const names = (l: string[]) => new Set(l.map((i) => normName(this.cardName(view, i))));
    const field = view.players.flatMap((p) => p.zones.battlefield).filter((i) => view.cards[i]?.controller === this.seat && !view.cards[i].faceDown);
    return (m.sight = {
      out: names(field), ready: names([...me.zones.hand, ...me.zones.command]),
      lands: field.filter((i) => landCard(view, i)).length, mana: this.available(view),
      theirLife: Math.min(...view.players.filter((p) => p.seat !== this.seat && !p.lost).map((p) => p.life)),
    });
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
  /**
   * What the plan makes of casting this card now (nothing without a plan). `not`: why it would rather keep it; the
   * board has the last word (findCast: a lethal spell, a wipe or removal it badly needs, a huge X goes all the same).
   */
  private planScore(view: TableState, iid: string): { score: number; why?: string; not?: string } {
    if (!this.plan) return { score: 0 };
    let not: string | undefined;
    // Held for a response: not on its own turn.
    if (this.planRules(view, iid, 'hold_for_response').length) not = 'the plan holds it for an answer';
    // "Do not cast A unless B is on the battlefield".
    const lacks = this.planRules(view, iid, 'only_with').find((r) => r.other && !this.haveOut(view, r.other));
    if (lacks) not = `the plan keeps it until ${lacks.other} is out`;
    const pc = this.planCard(view, iid);
    const name = this.cardName(view, iid);
    const sight = this.sight(view);
    let score = pc ? pc.priority - 5 : 0;
    const step = comboStep(this.plan, name, sight);
    score += step.score;
    // "Cast X before Y": this card waits while an X that comes first is still in hand, and can be cast now or next turn.
    const me = view.players[this.seat];
    const first = (n: string) => [...me.zones.hand, ...me.zones.command].some((h) => normName(this.cardName(view, h)) === normName(n) && (defManaValue(view.defs[view.cards[h].defId]) ?? 0) <= sight.mana + 1);
    const waitsFor = this.plan.rules.filter((r) => r.kind === 'cast_before' && r.other && normName(r.other) === normName(name));
    if (waitsFor.some((r) => first(r.card) && !this.haveOut(view, r.card))) score -= 8;
    // …and the card that comes first gets a push.
    if (this.planRules(view, iid, 'cast_before').some((r) => r.other && sight.ready.has(normName(r.other)))) score += 3;
    // A payoff comes after an engine it could have out first.
    if (pc?.role === 'payoff' && !step.score && this.plan.cards.some((c) => c.role === 'engine' && c.priority >= 8 && !this.haveOut(view, c.name) && first(c.name))) score -= 3;
    if (view.cards[iid]?.commander) {
      // ("Early" and a high priority say the same thing: counted once, and less with mana for bigger things.)
      const mv = defManaValue(view.defs[view.cards[iid].defId]) ?? 0;
      const when = commanderTiming(this.plan, sight, this.commanderTax(view, iid), mv);
      const own = (pc ? pc.priority - 5 : 0);
      score += when > 0 && own > 0 ? Math.max(when, own) - own : when;
      if (when > 0 && sight.mana >= mv + 2) score -= Math.max(when, own) / 2;
    }
    return { score, ...(step.why ? { why: step.why } : {}), ...(not ? { not } : {}) };
  }
  /** The extra mana the commander costs from the command zone by now (903.8). */
  private commanderTax(view: TableState, iid: string): number {
    if (!view.players[this.seat].zones.command.includes(iid)) return 0;
    try { return Math.max(0, costTotal(spellCost(this.ev(view), this.behaviourOf, this.seat, iid, 0, null)?.parts ?? parseCost('')) - (defManaValue(view.defs[view.cards[iid].defId]) ?? 0)); } catch { return 0; }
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
    if (!this.plan) return 0;
    const named = threatWorth(this.plan, this.cardName(view, iid));
    if (named) return named;
    const order = this.plan.targets;
    if (!order.length) return 0;
    const c = view.cards[iid];
    const tl = chars(iid)?.typeLine ?? view.defs[c?.defId ?? '']?.typeLine ?? '';
    const kinds: TargetKind[] = [];
    if (c?.commander) kinds.push('commander');
    for (const k of ['creature', 'planeswalker', 'artifact', 'enchantment', 'land'] as const) if (new RegExp(`\\b${k}\\b`, 'i').test(tl)) kinds.push(k);
    const best = Math.min(...kinds.map((k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; }));
    return best === 99 ? 0 : (order.length - best) * 0.8;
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
    const mv = (iid: string | null) => (iid ? defManaValue(view.defs[view.cards[iid]?.defId]) ?? 0 : 0);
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
    for (const m of this.lastMarks) this.given.delete(m); // it didn't happen: not an answer given
    this.lastMarks = [];
    if (key === 'cancelled') { if (this.lastTry) this.refused.add(this.lastTry); return; }
    this.refused.add(key);
  }
  /** The last cast or activation it chose (a dropped question takes it back). */
  private lastTry = '';
  /** The last turn of its own in which it cast a spell. */
  private castTurn = -1;

  private newTurn(turn: number) {
    if (turn === this.turnSeen) return;
    this.turnSeen = turn;
    this.refused.clear();
    this.activated.clear();
    this.rounds.clear();
    this.boostLeft = null;
    this.given.clear();
    this.entryAim = null;
    this.skipThisTurn = this.weights.skipDevelop > 0 && this.rng() < this.weights.skipDevelop;
  }

  /** A small random nudge, only when the weights ask for one. */
  private jitter(scale: number) {
    return this.weights.randomness > 0 ? this.rng() * scale * this.weights.randomness * 10 : 0;
  }

  /** Worked out once per table seen (deciding asks the same things many times). */
  private memo: { /** The table with this blocker untapped (canBlock). */ awake?: Map<string, TableState>; /** Per attacker and defender: the view its blockers are judged on (canBlock). */ pairs?: Map<string, { view: EngineView; kept: { ctx?: unknown } }>; /** What a land drop adds to theirs (`growth`). */ growth?: Map<string, number>; /** landKeep, per player. */ lands?: Map<SeatId, number>; /** Opponents' creatures that may not attack me (`grounded`). */ grounded?: Set<string>; /** My creatures that untap before an opponent's attack. */ wakes?: Set<string>; view: TableState; ev: EngineView; chars?: CharsOf; dmg?: (iid: string) => number; sources: Map<string, ManaSource[]>; filters?: FilterSource[]; cast?: { action: RulesAction | null; why: string; notes?: Map<string, { verb: string; iid: string | null; value?: number; why?: string }> }; /** `now`: each permanent's abilities at the moment. */ now?: Map<string, CardBehaviour | null>; /** Does any static on the table give abilities? */ gives?: boolean; /** Permanents an effect gave abilities to, or made something else. */ touched?: Set<string>; /** payFor's answers (nothing kept back). */ pays?: Map<string, { sources: { iid: string; index: number }[] } | 'none' | null>; /** Can the engine take this activation now (timing and targets), by key? */ legal?: Map<string, boolean>; /** Colours its permanents can make (missingColours). */ colours?: Set<ManaKey>; taxes?: Map<string, Map<SeatId, string | null>> | null; specific?: Map<string, ManaSource[]>; blocks?: Map<string, boolean>; fighters?: Map<string, Fighter>; /** What dies / attacks / connects triggers bring, by creature. */ triggers?: Map<string, { onAttack?: number; onHit?: number; onDeath?: number }>; /** Creatures' {T} plays and their worth (busyAtHome). */ busy?: Map<string, number>; /** Where a loop stands (engines.ts progress). */ progress?: number[]; sight?: PlanSight; /** Cards that would complete a loop, by card. */ completes?: Map<string, boolean>; /** What each permanent does besides its body (threats.ts). */ engines?: Map<string, number>; /** What each permanent of theirs is worth to be rid of. */ prey?: Map<string, number>; manaOf?: Map<string, { now: number; next: number }>; /** Permanents of its that make mana for each creature of a sort. */ counting?: { iid: string; of: ObjectSpec }[]; /** Treasures this attack makes (`spoils`). */ spoils?: number; winning?: boolean; danger?: boolean; /** What each player has going (`strength`). */ strength?: Map<SeatId, number>; /** Mana abilities whose mana may only be spent on certain things (106.6), by `iid|index`. */ restricted?: Map<string, Effect[]> } | null = null;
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
      // 305.6: a land that has another land type now (Forests everywhere) taps for that mana too.
      const typed = (l?: string | null) => (l?.split(' — ')[1] ?? '').split(' ').filter((x) => /^(Plains|Island|Swamp|Mountain|Forest)$/.test(x)).join();
      const c = view.cards[iid], def = c && view.defs[c.copyOf ?? c.defId];
      const same = !c?.faceDown && typed(ch?.typeLine) === typed(def?.faces?.[c?.faceIndex ?? 0]?.typeLine ?? def?.typeLine) && !m.gives && !m.touched.has(iid) && !ch?.noAbilities && !ch?.keywords.some((k) => / /.test(k) && !printed.includes(k.split(' ')[0].toLowerCase()));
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
    const short = seat === this.seat && view.players[seat].zones.hand.some((i) => view.cards[i] && !landCard(view, i) && (defManaValue(view.defs[view.cards[i].defId]) ?? 0) > n);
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
    let v = defManaValue(def) ?? 0;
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
    let harm = 0; // (what tapping everything listed so far deals to it: never as much as its life)
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      // (A face-down land that is a Forest now taps for its mana, 305.6: `now` leaves out what the card itself says, 708.2.)
      if (!c || c.controller !== this.seat || c.tapped) continue;
      if (this.tooNew(view, chars, iid)) continue;
      // The order everybody's mana is tapped in (tapReluctance: a land that is a creature now, last of all), and besides:
      // before combat, a creature with power that can attack is tapped after the lands and rocks.
      const land = /\bLand\b/.test(chars(iid)?.typeLine ?? '');
      const fighter = !land && view.step === 'main1' && this.isCreature(chars, iid) && (chars(iid)?.power ?? 0) >= 2 && this.attackReady(view, chars, iid) ? 0.5 : 0;
      const b = c.faceDown ? withAllGranted(ev, this.behaviourOf, iid, this.bOf(view, iid)) : this.now(view, iid);
      // Every {T} mana ability of the permanent (a painland's {C} and its coloured one, a talisman's): one source
      // for the permanent, making any of their colours; the pay step then picks the harmless ability that will do.
      const mine: ManaSource[] = [];
      let most = 0;
      (b?.faces[c.faceIndex]?.abilities ?? []).forEach((a, index) => {
        if (a.kind !== 'activated' || !a.isManaAbility || !(a.costs.some((x) => x.kind === 'tap') || onlySacrifice(a, chars, iid))) return;
        // (A point of life for the mana, Mana Confluence: used, tapped after the painless ones, while there is life to spare.)
        const lifeCost = a.costs.reduce((n, x) => n + (x.kind === 'pay_life' ? (typeof x.amount === 'number' ? x.amount : 99) : 0), 0);
        if (lifeCost > 2 || (lifeCost > 0 && view.players[this.seat].life - lifeCost < SAFE_LIFE)) return;
        if (a.costs.some((x) => x.kind !== 'tap' && x.kind !== 'pay_life' && !(x.kind === 'sacrifice' && x.what.quantifier === 'this'))) return;
        if (activationProblem(ev, this.behaviourOf, this.seat, iid, c.faceIndex, index, a, b?.name)) return;
        const makes = abilityMana(ev, this.behaviourOf, this.seat, iid, a.effects);
        if (!makes || !poolTotal(makes)) return;
        const hurt = lifeCost + a.effects.reduce((n, e) => n + manaHarm(e), 0);
        if (hurt && harm + hurt >= view.players[this.seat].life) return;
        most = Math.max(most, hurt);
        const options = this.coloursOf(view, iid, a.effects), alike = this.alikeOf(view, iid, a.effects);
        // (One that can make itself a creature is tapped after the mana rocks: untapped, it may attack once the spells are cast.)
        const mayFight = landCard(view, iid) && !!b?.faces[c.faceIndex]?.abilities.some((x) => x.kind === 'activated' && !!this.selfAnimation(x.effects));
        if (/"(notS|s)pendOn/.test(JSON.stringify(a.effects))) (m.restricted ??= new Map()).set(`${iid}|${index}`, a.effects);
        // ({S} is paid only with mana from a snow source, 107.4h.)
        const snow = /\bSnow\b/.test((chars(iid)?.typeLine ?? '').split(' — ')[0]) ? { snow: poolTotal(makes) } : {};
        mine.push({ iid, index, makes, ...snow, ...(options.length ? { options } : {}), ...(alike ? { alike } : {}), rank: tapReluctance(ev, chars, iid, a, b!.faces[c.faceIndex].abilities) + (mayFight && !this.isCreature(chars, iid) ? 0.8 : 0) + fighter + (lifeCost ? 1.6 : 0) });
      });
      if (!mine.length) continue;
      harm += most;
      mine.sort((x, y) => x.rank - y.rank || x.index - y.index);
      m.specific!.set(iid, mine);
      out.push(asOneSource(mine));
    }
    return out;
  }

  /**
   * 106.6: mana that may only be spent on certain things ("only to cast a creature spell of the chosen type") counts only
   * for those: each such permanent is listed with the abilities that may pay for this, or not at all.
   */
  private spendable(view: TableState, sources: ManaSource[], fors: PayFor[]): ManaSource[] {
    const m = this.memoFor(view);
    if (!m.restricted) return sources;
    return sources.flatMap((x) => {
      const mine = m.specific?.get(x.iid);
      if (!mine?.some((y) => m.restricted!.has(`${y.iid}|${y.index}`))) return [x];
      const fit = mine.filter((y) => this.maySpend(view, y, fors));
      return fit.length === mine.length ? [x] : fit.length ? [asOneSource(fit)] : [];
    });
  }

  private maySpend(view: TableState, x: { iid: string; index: number }, fors: PayFor[]): boolean {
    const effects = this.memoFor(view).restricted?.get(`${x.iid}|${x.index}`);
    return !effects || fors.every((f) => manaUsableFor(this.ev(view), this.behaviourOf, this.seat, x.iid, effects, f));
  }

  /** The colours an undecided mana ability may make (one of several, or any combination of some); empty: any colour, or fixed mana. */
  private coloursOf(view: TableState, iid: string, effects: Effect[]): ManaKey[] {
    const ys = manaYields(this.ev(view), this.behaviourOf, this.seat, iid, effects);
    const one = yieldColours(ys);
    if (one.length) return one;
    const split = (ys ?? []).flatMap((y) => ('split' in y.made ? y.made.split.among : []));
    return split.length && split.length < 5 ? [...new Set(split)] : [];
  }

  /** More than one mana, all of the one colour chosen (106.1b: "X mana of any one color" never pays {W}{U}{G} on its own): what each colour gives. */
  private alikeOf(view: TableState, iid: string, effects: Effect[]): ManaSource['alike'] {
    const ys = manaYields(this.ev(view), this.behaviourOf, this.seat, iid, effects);
    if (ys?.length !== 1 || !('oneOf' in ys[0].made)) return undefined;
    const each = ys[0].made.oneOf.map((p) => [(Object.keys(p) as ManaKey[]).filter((k) => p[k]), p] as const);
    return each.length > 1 && each.every(([ks, p]) => ks.length === 1 && poolTotal(p) > 1) ? Object.fromEntries(each.map(([ks, p]) => [ks[0], p])) : undefined;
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
        const options = this.coloursOf(view, iid, a.effects), alike = this.alikeOf(view, iid, a.effects);
        if (/"(notS|s)pendOn/.test(JSON.stringify(a.effects))) (m.restricted ??= new Map()).set(`${iid}|${index}`, a.effects);
        out.push({ iid, index, makes, mana: cost.mana, ...(options.length ? { options } : {}), ...(alike ? { alike } : {}), rank: Math.max(1, tapReluctance(m.ev, chars, iid, a, b!.faces[c.faceIndex].abilities)) });
      });
    }
    return out;
  }

  /** The sources to tap for these parts (rules/ai/pay.ts): null when they can't be paid. */
  private pick(view: TableState, parts: CostParts, fors: PayFor[], exclude?: string, /** So much mana of any colour made or saved on the way. */ coming = 0): { iid: string; index: number }[] | null {
    // More than everything it could tap for: no need to look for a way.
    if (costTotal(parts) > this.available(view) + coming) return null;
    const pool = poolOf(snapOf(view), this.seat);
    const all = this.spendable(view, this.manaSources(view, exclude), fors);
    const sources = this.keepBack.size ? all.filter((x) => !this.keepBack.has(x.iid)) : [...all];
    for (let i = 0; i < coming; i++) sources.push({ iid: `coming${i}`, index: 0, makes: { any: 1 }, rank: 0 });
    // (106.6: a filter whose own mana is only for certain things pays for nothing else either, and mana tied to a spell can't feed a filter.)
    const filters = this.filterSources(view).filter((f) => f.iid !== exclude && !this.keepBack.has(f.iid) && this.maySpend(view, f, fors));
    const m = this.memoFor(view);
    const tied = new Set(!m.restricted || !filters.length ? [] : sources.filter((x) => m.specific?.get(x.iid)?.some((y) => m.restricted!.has(`${y.iid}|${y.index}`))).map((x) => x.iid));
    const got = choosePayment(pool, parts, sources, filters, tied);
    if (!got) return null;
    if (coming) return got.filter((g) => !g.iid.startsWith('coming')).map((g) => ({ iid: g.iid, index: g.index })); // (only which permanents)
    // (Through a filter the colours were matched as listed; otherwise each permanent uses its most harmless ability that will do.)
    return got.some((g) => filters.some((f) => f.iid === g.iid && f.index === g.index)) ? got.map((g) => ({ iid: g.iid, index: g.index })) : this.whichAbility(view, pool, parts, got, fors);
  }
  /** Permanents not to tap for mana in the decision being made (animated lands about to attack, attackers whose tax is counted). */
  private keepBack = new Set<string>();

  /**
   * For each permanent the payment taps, the mana ability to use: the first that still pays the cost with the others
   * (harmless before one that deals damage, as `manaSources` ordered them).
   */
  private whichAbility(view: TableState, pool: ManaPool | undefined, parts: CostParts, got: ManaSource[], fors: PayFor[] = []): { iid: string; index: number }[] {
    const spec = this.memoFor(view).specific;
    const chosen = [...got];
    for (let i = 0; i < chosen.length; i++) {
      const alts = spec?.get(chosen[i].iid)?.filter((a) => this.maySpend(view, a, fors));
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
    // 601.2f: modes with a cost of their own (spree) are part of the total: those it will choose when asked.
    const card = view.cards[iid], modal = card && modalCostsOf(this.behaviourOf, card.copyOf ?? card.defId);
    const choice = modal && (modal.escalate || modal.costs.some(Boolean)) ? this.bOf(view, iid)?.faces[0]?.abilities.flatMap((a) => (a.kind === 'spell' ? a.effects : [])).find((e) => e.kind === 'choose_modes') : undefined;
    const wanted = modal && choice?.kind === 'choose_modes' ? this.bestModes(view, choice, iid, new Set(), choice.min, choice.max, x) : [];
    // Escalate (702.120a): as many of them as it can pay. Decided now: with the sources for one mode tapped, the rest may not make the others.
    for (let n = wanted.length; modal?.escalate && n > 1; n--) {
      const pay = this.payWith(view, s, iid, x, alt, modeExtras(modal, wanted.slice(0, n)));
      if (pay) return this.madeFor(iid, pay, n);
    }
    const plain = this.payWith(view, s, iid, x, alt, modal ? modeExtras(modal, modal.escalate ? wanted.slice(0, 1) : wanted) : []);
    return modal?.escalate ? this.madeFor(iid, plain, 1) : plain;
  }
  /** The payments it made for an escalate spell, with how many modes each covers: asked for them, it chooses no more (other lands may be kept for something). */
  private readonly modesPaid = new Map<string, number>();
  private madeFor<T extends { sources: { iid: string; index: number }[] } | 'none' | null>(iid: string, pay: T, n: number): T {
    if (pay && pay !== 'none') {
      if (this.modesPaid.size > 200) this.modesPaid.clear();
      this.modesPaid.set(`${iid}|${JSON.stringify(pay.sources)}`, n);
    }
    return pay;
  }

  private payWith(view: TableState, s: RulesSnapshot, iid: string, x: number, alt: { mana: string; label: string; alt?: string } | undefined, modes: ExtraCost[]): { sources: { iid: string; index: number }[] } | 'none' | null {
    const now = spellCost(this.ev(view), this.behaviourOf, this.seat, iid, x, alt ?? null, modes);
    // "Spells that target this cost {2} more": its targets come after this (601.2c), so it keeps enough for the dearest one.
    const tax = this.aims(view, iid) ? (now?.ifTargets ?? []).map((t) => t.mana).filter(Boolean).sort((a, b) => costTotal(parseCost(b)) - costTotal(parseCost(a)))[0] : undefined;
    const sc = tax ? spellCost(this.ev(view), this.behaviourOf, this.seat, iid, x, alt ?? null, [{ mana: tax, label: 'if it targets that' }, ...modes]) : now;
    if (!sc || !costTotal(sc.parts)) return 'none';
    if (payFromPool(poolOf(s, this.seat), sc.parts)) return 'none';
    const sources = this.leavingTaps(view, iid, alt, () => this.pick(view, sc.parts, [{ kind: 'spell', iid }]));
    return sources ? { sources } : null;
  }

  /** 118.10: "pay {W} and tap four untapped creatures": what is tapped for the mana can't be one of the four. A payment that leaves enough of them, or none. */
  private leavingTaps<T extends { iid: string }[] | null>(view: TableState, iid: string, alt: { label: string; alt?: string } | undefined, pay: () => T): T | null {
    const got = pay();
    const taps = !got || alt?.alt !== 'other' ? [] : (this.altsOf(view, iid).find((a) => a.alt === 'other' && a.label === alt.label)?.costs as Cost[] | undefined ?? []).flatMap((x) => (x.kind === 'tap_other' ? [x] : []));
    for (const x of taps) {
      const n = typeof x.what.count === 'number' ? x.what.count : 1;
      const them = fitting({ ...x.what, controller: 'you', is: undefined } as ObjectSpec, this.uctx(view, iid)).filter((i) => !view.cards[i].tapped);
      if (them.filter((i) => !got!.some((g) => g.iid === i)).length >= n) continue;
      const was = this.keepBack;
      this.keepBack = new Set([...was, ...them]);
      try { return pay(); } finally { this.keepBack = was; }
    }
    return got;
  }

  /** Whether there is mana for the spell with these chosen on top (squad, escalate): asked while it is being cast, nothing of it paid yet. */
  private affords(view: TableState, iid: string, x: number, extras: ExtraCost[]): boolean {
    const both = spellCost(this.ev(view), this.behaviourOf, this.seat, iid, x, null, extras);
    return !!both && (!!payFromPool(poolOf(snapOf(view)!, this.seat), both.parts) || !!this.pick(view, both.parts, [{ kind: 'spell', iid }]));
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
    if (!costTotal(parts) || payFromPool(poolOf(s, this.seat), parts)) return 'none';
    // (A card in hand: another way to cast it, or an ability like cycling; only mana that may pay for either.)
    const fors: PayFor[] = view.players[this.seat].zones.battlefield.includes(iid) ? [{ kind: 'ability', iid }] : [{ kind: 'ability', iid }, { kind: 'spell', iid }];
    const sources = this.pick(view, parts, fors, iid);
    return sources ? { sources } : null;
  }

  // ── Deciding ──

  decide(view: TableState): RulesAction | null {
    this.notes = new Map(this.memo?.view === view ? this.memo.cast?.notes : undefined);
    this.notedOn = view;
    this.picked = null;
    this.keepBack = new Set();
    let act = this.decideNow(view);
    for (let k = 0; (act?.kind === 'activate' || act?.kind === 'cast') && k < 4; k++) {
      const pay = this.foodKept(view, act);
      if (pay === null) break;
      if (pay) { act = { ...act, pay }; break; }
      this.noteRefusal(refusalKey(act), view.turn);
      this.keepBack = new Set();
      act = this.decideNow(view);
    }
    this.keepBack = new Set();
    if (act) {
      const key = act.kind === 'answer' ? `pick:${Array.isArray(act.answer) ? String(act.answer[0]) : ''}` : refusalKey(act);
      const what = act.kind === 'answer' ? 'answer' : act.kind === 'cast' ? `cast ${this.nameOf(view, act.iid)}` : act.kind === 'activate' ? `activate ${this.nameOf(view, act.iid)}`
        : act.kind === 'play_land' ? `play ${this.nameOf(view, act.iid)}` : act.kind.replace(/_/g, ' ');
      this.picked = { key, what, why: this.lastWhy };
    }
    return act;
  }

  /**
   * "{2}, {T}, Sacrifice a token: …" paid with the mana of the only token there is (a Treasure): nothing is left to
   * sacrifice. Another way to pay for it that keeps enough, `undefined` when there is none, null when it is fine as it is.
   */
  private foodKept(view: TableState, act: Extract<RulesAction, { kind: 'activate' | 'cast' }>): { sources: { iid: string; index: number }[] } | undefined | null {
    const abilities = (i: string) => this.now(view, i)?.faces[view.cards[i]?.faceIndex ?? 0]?.abilities ?? [];
    // (A spell's "as an additional cost, sacrifice …" is the same.)
    const spell = act.kind === 'cast' ? this.bOf(view, act.iid)?.faces[0]?.abilities.find((x) => x.kind === 'spell') : undefined;
    const a = act.kind === 'activate' ? abilities(act.iid)[act.index] : undefined;
    const costs = a?.kind === 'activated' ? a.costs : spell?.kind === 'spell' ? spell.additionalCosts ?? [] : [];
    const paid = (act.pay as { sources?: { iid: string; index: number }[] } | undefined)?.sources ?? [];
    if (!costs.length || !paid.length) return null;
    const gone = new Set(paid.filter((x) => { const m = abilities(x.iid)[x.index]; return m?.kind === 'activated' && m.costs.some((c) => c.kind === 'sacrifice' && c.what.quantifier === 'this'); }).map((x) => x.iid));
    if (!gone.size) return null;
    for (const c of costs) {
      if (c.kind !== 'sacrifice' || c.what.quantifier === 'this') continue;
      const food = fitting({ ...c.what, controller: 'you' }, this.uctx(view, act.iid));
      const need = typeof c.what.count === 'number' ? c.what.count : 1;
      if (food.filter((i) => !gone.has(i)).length >= need) continue;
      this.keepBack = new Set(food);
      const other = act.kind === 'activate' ? this.payForAbility(view, act.iid, costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join(''), act.x ?? 0)
        : act.info?.alt ? null : this.payFor(view, act.iid, act.info?.x ?? 0);
      this.keepBack = new Set();
      return other && other !== 'none' ? other : undefined;
    }
    return null;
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
    this.podSac = null; this.aimAt = null; // (what was planned for the last play's questions)
    // The hard cap: this many actions in one priority window and it simply passes.
    const key = `${view.turn}|${view.step}|${s.stack.items.length}`;
    if (key !== this.windowKey) { this.windowKey = key; this.windowCount = 0; this.windowLoops = 0; }
    // (A round of a loop that still brings something isn't counted against it, up to a cap of its own.)
    if (this.windowCount - this.windowLoops >= this.weights.maxActionsPerWindow || this.windowCount >= MOST_IN_A_LOOP) { this.lastWhy = 'action cap reached: pass'; return { kind: 'pass', seat: this.seat }; }
    const act = this.withPriority(view, s);
    if (act) {
      this.windowCount++;
      if (act.kind === 'cast' || act.kind === 'activate') this.lastTry = refusalKey(act);
      if (act.kind === 'cast' && view.activeSeat === this.seat) this.castTurn = view.turn;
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
    if (s.stack.items.length) return this.respond(view, s, chars);
    // Ninjutsu (702.49a): after blocks, swap an unblocked attacker for a better Ninja it can pay for.
    if (mine && (view.step === 'declare_blockers' || view.step === 'combat_damage')) {
      const nj = this.ninjutsu(view, s, chars);
      if (nj) return nj;
    }
    // … and boosts that win a fight or the game, or a creature given up that would die anyway.
    if (mine && view.step === 'declare_blockers') {
      const trick = this.combatTrick(view, s, chars, true);
      if (trick) return trick;
    }
    if (view.step === 'declare_blockers') { const fight = this.take(inCombat(this.board(view, s, chars))); if (fight) return fight; }
    // After blocks on its own turn: an attacker that can become a copy of a card it searches for (Scion of the Ur-Dragon).
    if (mine && view.step === 'declare_blockers') return this.combatCopy(view, s, chars);
    if (!mine) return this.onTheirTurn(view, s, chars);
    if (!main) return null;

    // 1. The land drop.
    if (landsLeft(ev, this.behaviourOf, this.seat) > 0 && !playerCant(ev, this.behaviourOf, this.seat, ['play_lands']) && !this.landsBreed(view)) {
      const lands = me.zones.hand.flatMap((iid) => landFaces(view, iid).map((face) => ({ iid, face }))).filter((l) => !this.refused.has(`land:${l.iid}${l.face ? `:${l.face}` : ''}`));
      // A spell with a land on its back is played as a land only when it is short of lands and holds no other.
      const real = lands.filter((l) => landCard(view, l.iid));
      const short = me.zones.battlefield.filter((i) => landCard(view, i)).length < 5;
      const pick = this.bestLand(view, real.length || !short ? real : lands);
      if (pick) {
        const first = this.beforeLand(view, s, chars, pick);
        if (first) return first;
        this.lastWhy = `land drop: ${view.defs[view.cards[pick.iid].defId]?.faces?.[pick.face]?.name ?? this.nameOf(view, pick.iid)}`;
        const mdfc = landFaces(view, pick.iid).length > 1 || pick.face > 0;
        return { kind: 'play_land', seat: this.seat, iid: pick.iid, ...(mdfc ? { face: pick.face } : {}) };
      }
      const granted = this.grantedLand(view, s);
      if (granted) return granted;
    }
    const beacon = this.freeCommander(view, s);
    if (beacon) return beacon;
    // Its boosts are paid for and the attack kills: nothing else first.
    if (this.goNow === view.turn && view.step === 'main1') return null;
    // An ability that ends the game, or mana without end that does.
    const ends = this.lethalAbility(view, s, chars) ?? this.loopStep(view, s, chars);
    if (ends) return ends;
    // (However sure it is of the kill: a turn ends.)
    if (this.finishing.turn !== view.turn) this.finishing = { turn: view.turn, n: 0 };
    const win = this.finishing.n < 30 ? this.finishNow(view, s, chars) : null;
    if (win && win !== 'attack') this.finishing.n++;
    if (win) return win === 'attack' ? null : win;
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
    const own = this.landPlays(view, s, chars);
    if (own) return own;
    const early = this.activations(view, s, chars, 'noncreature', true);
    if (early) return early;
    // (A land whose attack, once it is a creature, makes this combat lethal comes before any spell.)
    if (view.step === 'main1') {
      this.keepBack = new Set(this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i)));
      try {
        const anim = this.activations(view, s, chars, 'lethal');
        if (anim) { if (anim.kind === 'activate') this.madeToAttack.add(`${view.turn}|${anim.iid}`); return anim; }
      } finally { this.keepBack = new Set(base); }
    }
    // 3. The best spell it can pay for; 4. with none, Equipment, before combat.
    let cast = nj ? this.castBeside(view, s, chars, nj, animated) : this.bestCast(view, s, chars);
    // A land that would attack is tapped for mana all the same when that casts something much better.
    if (!nj && animated.length) {
      const m = this.memoFor(view), was = m.cast, why = this.lastWhy, score = (a: RulesAction | null) => (a?.kind === 'cast' ? this.notes.get(`cast:${a.iid}`)?.value ?? 0 : 0);
      const first = score(cast);
      m.cast = undefined; this.keepBack = new Set();
      const free = this.bestCast(view, s, chars);
      if (free && score(free) > first + 5) { cast = free; base.length = 0; }
      else { m.cast = was; this.lastWhy = why; this.keepBack = new Set(base); for (const [k, n] of was?.notes ?? []) this.notes.set(k, n); }
    }
    // (With an attack to pay for, "creatures can't attack you unless …", a spell it can't afford besides waits for main 2.)
    if (cast && view.step === 'main1' && this.keepManaToAttack(view, chars, cast)) { if (cast.kind === 'cast') this.notes.set(`cast:${cast.iid}`, { verb: 'cast', iid: cast.iid, why: 'waits for main 2: mana kept to pay for the attack' }); return null; }
    // Its engines (workshop.ts), before the spell when they bring more or leave its mana alone.
    const castWhy = this.lastWhy;
    const made = this.enginePlay(view, s, chars, cast);
    if (made) return made;
    this.lastWhy = castWhy;
    if (cast) { if (!nj) this.lastWhy = this.memoFor(view).cast!.why; return cast; }
    if (view.step === 'main1') {
      const boost = this.combatTrick(view, s, chars, false);
      if (boost) return boost;
    }
    // (What is left of its mana from here on leaves alone what it keeps for an instant.)
    if (this.reserved) base.push(...this.reserved.sources);
    // From here on mana goes to abilities: a land that is a creature and can attack isn't tapped for them before combat.
    this.keepBack = new Set(view.step === 'main1' ? [...base, ...this.myCreatures(view, chars).filter((i) => landCard(view, i) && this.attackReady(view, chars, i))] : base);
    for (const i of this.heldPay) this.keepBack.add(i);
    try { const other = this.afterCasting(view, s, chars); if (other) return other; } finally { this.keepBack = new Set(); }
    // The mana was meant for an ability that then wasn't worth using: a spell after all.
    if (view.step !== 'main2' || ![...this.notes.values()].some((n) => n.why === FOR_ABILITY)) return null;
    const m = this.memoFor(view);
    this.spellsOnly = true; m.cast = undefined;
    try { return this.bestCast(view, s, chars); } finally { this.spellsOnly = false; }
  }
  /** Look at its spells without counting what abilities could do with the mana. */
  private spellsOnly = false;

  /** What is left of a main phase once nothing is to be cast: animating a land, turning cards up, the other abilities. */
  private afterCasting(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    // 4a. A land or other permanent that makes itself a creature: in main 1 after the spells, when it can attack now
    //     and would (activations' 'animate' pass).
    if (view.step === 'main1') {
      const anim = this.activations(view, s, chars, 'animate');
      if (anim) { if (anim.kind === 'activate') this.madeToAttack.add(`${view.turn}|${anim.iid}`); return anim; }
    }
    // 4b. With a plan: turn a face-down creature face up when it can pay (any time it has priority, 702.37e).
    //     (What is worth its cost by itself was turned up with the engines.)
    const up = this.faceUp(view);
    if (up) return up;
    // 5. Creatures' abilities: those that tap the creature in main 2 only (creatures are kept for combat); the others any main phase.
    const other = this.activations(view, s, chars, view.step === 'main2' ? undefined : 'untapped_creatures');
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
    let best: { action: RulesAction; key: string; gain: number; name: string; back: string } | null = null;
    for (const { iid, index, mana, sneak } of this.ninjas(view)) {
      const key = sneak ? `cast:${iid}` : `act:${iid}:${index}`;
      const alt = sneak ? this.altsOf(view, iid).find((a) => a.alt === 'sneak') : undefined;
      if (sneak && !alt) continue;
      if (this.activated.has(key) || this.refused.has(key)) continue;
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, sneak ? { kind: 'cast', typeLine: 'Instant' } : { kind: 'activate', index, face: 0 })) continue;
      const swaps = unblocked.filter((a) => !view.cards[a.iid].commander).map((a) => {
        const same = unblocked.filter((x) => x.defender === a.defender && !x.planeswalker).map((x) => x.iid);
        return { back: a.iid, gain: this.swapGain(view, chars, iid, a.iid, same, a.planeswalker ? null : a.defender) };
      }).sort((x, y) => y.gain - x.gain);
      const pay = alt ? this.payFor(view, iid, 0, alt) : this.payForAbility(view, iid, mana);
      const top = swaps[0];
      this.note(key, sneak ? 'sneak' : 'ninjutsu', iid, pay === null ? "can't pay" : top.gain <= 1 ? `giving up ${this.nameOf(view, top.back)} costs more than it brings` : `in for ${this.nameOf(view, top.back)}`, pay === null ? undefined : top.gain);
      if (pay === null || top.gain <= 1) continue;
      if (!best || top.gain > best.gain) best = { action: sneak ? { kind: 'cast', seat: this.seat, iid, info: { alt: 'sneak' } as never, ...(pay !== 'none' ? { pay } : {}) } : { kind: 'activate', seat: this.seat, iid, index, face: 0, ...(pay !== 'none' ? { pay } : {}) }, key, gain: top.gain, name: this.nameOf(view, iid), back: top.back };
    }
    if (!best) return null;
    this.activated.add(best.key);
    this.ninjaBack = best.back;
    this.lastWhy = `${best.action.kind === 'cast' ? 'sneak' : 'ninjutsu'}: ${best.name} in for ${this.nameOf(view, best.back)}`;
    return best.action;
  }

  /** Its cards with ninjutsu where it works from (the hand; the command zone for commander ninjutsu), and what it costs. */
  private ninjas(view: TableState): { iid: string; index: number; mana: string; sneak?: true }[] {
    const me = view.players[this.seat];
    return (['hand', 'command'] as const).flatMap((zone) => me.zones[zone].flatMap((iid) => {
      if (!view.cards[iid]) return [];
      const abilities = this.bOf(view, iid)?.faces[0]?.abilities ?? [];
      const index = abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && (a.zone ?? 'hand') === zone);
      const a = abilities[index];
      // Sneak (702.190a): the same swap, as a way to cast the card.
      const sneak = zone === 'hand' ? abilities.find((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'sneak') : undefined;
      if (sneak?.kind === 'keyword' && /^(\{[^}]+\})+$/.test((sneak.param ?? '').trim())) return [{ iid, index: -1, mana: sneak.param!.trim(), sneak: true as const }];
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
    const twice = own.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'double strike') && !from;
    // (Double strike hits twice, and its triggers come twice; what it gives the other attackers as it comes in too.)
    const gives = own.some((a) => a.kind === 'static' && a.effect.kind === 'grant_all' && a.effect.keywords.includes('double strike') && a.effect.what.controller === 'you' && !a.effect.what.subtypes?.length);
    const P = (i: string) => (i === ninja ? power * (twice || gives ? 2 : 1) : this.P(chars, i) * (this.kw(chars, i, 'double strike') ? 2 : 1));
    const hits = (i: string) => P(i) * (gives && i !== ninja && !this.kw(chars, i, 'double strike') ? 2 : 1);
    const after = [...unblocked.filter((i) => i !== back), ninja];
    let gain = 0.5 * (P(ninja) - P(back)) + 0.25 * (power + tough);
    if (defender !== null) {
      const life = view.players[defender]?.life ?? 99;
      const hit = (who: string[]) => who.reduce((n, i) => n + Math.max(0, who.includes(ninja) ? hits(i) : P(i)), 0);
      if (hit(unblocked) >= life) return hit(after) >= life ? 0 : -100;
      if (hit(after) >= life) return 100;
      gain += 0.5 * after.reduce((n, i) => n + (i === ninja ? 0 : hits(i) - P(i)), 0) + (twice ? 1.6 : 1) * this.hitTriggers(view, chars, after, ninja, from, back) - this.hitTriggers(view, chars, unblocked, null, null);
    }
    const c = view.cards[back];
    if (c.isToken) return gain - 0.7 * (this.P(chars, back) + this.T(chars, back));
    // (One it took goes to its owner's hand: nothing to cast again. Lost for good, or no loss when it goes home as the turn ends.)
    if (c.owner !== this.seat) return leaving(this.uctx(view, null), back) === 'back' ? gain : gain - 0.7 * (this.P(chars, back) + this.T(chars, back));
    const enters = (this.bOf(view, back)?.faces[c.faceIndex]?.abilities ?? []).filter((a) => a.kind === 'triggered' && a.event.on === 'enters' && (a.event as { what?: ObjectSpec }).what?.quantifier === 'this');
    const again = enters.reduce((n, a) => n + (a.kind === 'triggered' ? Math.max(0, Math.min(3, worthOf(a.effects, this.wctx(view, back)))) : 0), 0);
    return gain - 0.5 * (defManaValue(view.defs[c.defId]) ?? 0) + again;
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
    const sources = [...new Set([...view.players[this.seat].zones.battlefield.filter((i) => i !== gone), ...(ninja ? [ninja] : [])])];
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
    const was = { at: this.attackAt, split: this.attackSplit, siege: this.attackBattle, why: this.lastWhy };
    this.combatMaths(view);
    const go = this.attackers(view, { kind: 'choose_objects', seat: this.seat, among: mine, min: 0, max: mine.length, text: '' }, chars);
    const at = this.attackAt;
    this.attackAt = was.at; this.attackSplit = was.split; this.attackBattle = was.siege; this.lastWhy = was.why;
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
    const mv = (a: RulesAction | null) => (a?.kind === 'cast' ? (defManaValue(view.defs[view.cards[a.iid].defId]) ?? 0) + (view.cards[a.iid].commander ? 4 : 0) : 0);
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
    if (!this.ninjas(view).some((n) => n.iid === iid && !n.sneak)) return false;
    const ev = this.ev(view);
    return ours.some((x) => !view.cards[x]?.tapped && !summoningSick(ev, chars, x) && (chars(x)?.power ?? 0) > 0) || !!this.hastyFor(view, chars, iid);
  }

  /** A creature with haste in its hand that would get through this turn, when it can pay for it and the ninjutsu of `ninja` (sneak too). */
  private hastyFor(view: TableState, chars: CharsOf, ninja: string): string | null {
    const n = this.ninjas(view).find((x) => x.iid === ninja);
    if (!n || view.step !== 'main1' || this.opponentsCreatures(view, chars).some((i) => !view.cards[i].tapped)) return null;
    return view.players[this.seat].zones.hand.find((i) => {
      const d = view.defs[view.cards[i]?.defId];
      return i !== ninja && !!d && /\bCreature\b/.test(frontType(d.typeLine)) && Number(d.power) > 0 && !this.refused.has(`cast:${i}`)
        && (this.bOf(view, i)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'haste')
        && this.payForAbility(view, '', `${d.manaCost ?? ''}${n.mana}`) !== null;
    }) ?? null;
  }

  /** No creature to swap a Ninja in for yet, but one with haste in hand, castable together with the ninjutsu, and nobody to block it: that one goes first. */
  private carrierFor(view: TableState, ninja: string): boolean {
    const swap = this.ninjas(view).find((n) => n.iid === ninja);
    const chars = this.charsOf(view);
    if (!swap || !view.players.some((p) => p.seat !== this.seat && !p.lost && !p.zones.battlefield.some((i) => view.cards[i] && !view.cards[i].tapped && this.isCreature(chars, i)))) return false;
    const with2 = (i: string) => {
      const sc = spellCost(this.ev(view), this.behaviourOf, this.seat, i, 0, null);
      const n = parseCost(swap.mana);
      if (!sc) return false;
      const colored = { ...sc.parts.colored };
      for (const [k, v] of Object.entries(n.colored)) colored[k as 'W'] = (colored[k as 'W'] ?? 0) + (v ?? 0);
      return this.pick(view, { generic: sc.parts.generic + n.generic, colored, hybrid: [...sc.parts.hybrid, ...n.hybrid] }, [{ kind: 'spell', iid: i }, { kind: 'ability', iid: swap.iid }]) !== null;
    };
    return view.players[this.seat].zones.hand.some((i) => i !== ninja && !this.refused.has(`cast:${i}`) && /\bCreature\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine))
      && (Number(view.defs[view.cards[i].defId]?.power) || 0) > 0 && (this.bOf(view, i)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'keyword' && /^haste$/i.test(a.name)) && with2(i));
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
    const was = { at: this.attackAt, split: this.attackSplit, siege: this.attackBattle, why: this.lastWhy };
    this.pretend = iid;
    try {
      const plan = (among: string[]) => this.attackers(view, { kind: 'choose_objects', seat: this.seat, among, min: 0, max: among.length, text: '' }, board);
      const goes = plan([iid, ...others]).includes(iid);
      if (!lethal || !goes) return goes;
      if (this.attackBest < 1000) return false;
      plan(others);
      return this.attackBest < 1000;
    } finally { this.pretend = null; this.attackAt = was.at; this.attackSplit = was.split; this.attackBattle = was.siege; this.lastWhy = was.why; }
  }
  /**
   * Its lands made creatures for good with counters (earthbent), with 2 power or more, that the attack it would make this
   * turn takes. (Any other land that is a creature, every Forest a 1/1, is still worth more as the mana a spell needs.)
   */
  private landsToAttack(view: TableState, chars: CharsOf): string[] {
    const ready = this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i));
    const lands = ready.filter((i) => /\bLand\b/.test(chars(i)?.typeLine ?? '') && (view.cards[i].counters['+1/+1'] ?? 0) > 0 && (chars(i)?.power ?? 0) >= 2);
    if (!lands.length) return [];
    const go = this.trial(view, chars, ready).go;
    return lands.filter((i) => go.includes(i));
  }
  /** Its permanents that make a token each time a land enters: with many of them one more land is dozens of triggers. */
  private breeders(view: TableState): number {
    const breeds = (i: string) => (this.now(view, i)?.faces[view.cards[i]?.faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'triggered' && (a.event.on === 'landfall' || (a.event.on === 'enters' && !!a.event.what.types?.includes('land'))) && flat(a.effects).some((e) => e.kind === 'create_token'));
    return this.mineOf(view).filter(breeds).length;
  }
  /** Has it enough on the table (PLENTY)? What would double with the next land counts twice more. */
  private full(view: TableState): boolean {
    const n = this.mineOf(view).length;
    return n > PLENTY || (n > PLENTY / 3 && n + 2 * this.breeders(view) > PLENTY);
  }
  private landsBreed(view: TableState): boolean { return this.full(view) && this.breeders(view) >= 5; }
  /** The permanents it made creatures to attack with (`turn|iid`). */
  private madeToAttack = new Set<string>();
  /** The land being weighed as an attacker before it is animated (animateToAttack). */
  private pretend: string | null = null;
  /** A creature only until the turn ends (an animated land, one blitzed, dashed or borrowed): it never blocks in the turns to come. */
  private fleeting(view: TableState, iid: string): boolean {
    return this.pretend === iid || leaving(this.uctx(view, null), iid) !== null || (landCard(view, iid) && (snapOf(view)?.overlay.effects ?? []).some((x) => x.kind === 'becomes' && x.iid === iid && x.until === 'end_of_turn'));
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

  /** The damage of a trigger that counts something ("damage equal to that creature's power"), with what set it off. */
  private damageNow(view: TableState, effects: Effect[], source: string | null, context: { iid?: string } | undefined): number | null {
    if (!context?.iid) return null;
    const env = condEnv(this.uctx(view, source));
    for (const e of flat(effects)) if (e.kind === 'damage' && typeof e.amount !== 'number') try { return evalAmount(e.amount, { ...env, context: { ...context } }) ?? null; } catch { return null; }
    return null;
  }

  /**
   * Would a damage spell or a fight kill something of theirs? Known damage: some creature of theirs that it may hit with
   * that much toughness or less (damage marked counted). A fight: one of mine with the power to kill one of theirs. Unknown: yes.
   */
  private killsSomething(view: TableState, chars: CharsOf, effects: Effect[], theirs: string[], ours: string[]): boolean {
    const left = (i: string) => this.T(chars, i) - (snapOf(view)?.overlay.damage?.[i] ?? 0);
    const kinds = this.kinds(effects);
    if (kinds.includes('fight')) return (this.bestFight(view, chars, ours, theirs)?.score ?? 0) >= 3;
    const n = this.damageAmount(effects);
    if (n === null) return true;
    const pws = view.players.filter((p) => p.seat !== this.seat).flatMap((p) => p.zones.battlefield).filter((i) => /\bPlaneswalker\b/.test(chars(i)?.typeLine ?? ''));
    return pws.length > 0 || theirs.some((t) => left(t) <= n && !this.kw(chars, t, 'indestructible'));
  }

  /** An opponent these effects would finish off with damage or loss of life, or null. */
  private finishes(view: TableState, effects: Effect[], source: string | null): SeatId | null {
    const cx = this.uctx(view, source);
    let n = faceDamage(effects, cx);
    // "… the sacrificed creature's power": the one of mine that does the most.
    const fed = source ? this.bestVictim(view, source, effects) : null;
    if (fed) n = Math.max(n, fed.n);
    return n > 0 ? view.players.find((p) => p.seat !== this.seat && !p.lost && p.life <= n)?.seat ?? null : null;
  }

  /** A spell that costs a creature of its own: the one whose size makes it take the most life, and how much; null: it counts nothing of it. */
  private bestVictim(view: TableState, iid: string, effects: Effect[]): { iid: string; n: number } | null {
    const spell = this.bOf(view, iid)?.faces[0]?.abilities.find((a) => a.kind === 'spell');
    const cost = spell?.kind === 'spell' && spell.additionalCosts ? sacCost(spell.additionalCosts) : null;
    if (!cost) return null;
    const cx = this.uctx(view, iid);
    return fitting({ ...cost.what, controller: 'you' } as ObjectSpec, cx).map((i) => ({ iid: i, n: faceDamage(forVictim(cx, effects, i), cx) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0] ?? null;
  }

  /** The best fight: what mine kills less what I lose, damage already marked counted. */
  private bestFight(view: TableState, chars: CharsOf, ours: string[], theirs: string[]): { mine: string; theirs: string; score: number } | null {
    const left = (i: string) => this.T(chars, i) - (snapOf(view)?.overlay.damage?.[i] ?? 0);
    const dies = (i: string, by: string) => !this.kw(chars, i, 'indestructible') && this.P(chars, by) > 0 && (this.P(chars, by) >= left(i) || this.kw(chars, by, 'deathtouch'));
    let best: { mine: string; theirs: string; score: number } | null = null;
    for (const m of ours) for (const t of theirs) {
      const score = (dies(t, m) ? this.prey(view, chars, t) : 0) - (dies(m, t) ? this.threat(view, chars, m) : 0.1 * Math.max(0, this.P(chars, t)));
      if (!best || score > best.score) best = { mine: m, theirs: t, score };
    }
    return best;
  }

  /** Something these effects do for it besides damage and fights (a card, a token, another permanent destroyed). */
  private otherGain(view: TableState, effects: Effect[], source: string, besidesRemoval = false): boolean {
    const rest = flat(effects).filter((e) => !['damage', 'fight', 'gain_life', 'scry', 'surveil', 'exile_if_dies'].includes(e.kind) && !(besidesRemoval && polarity(e) === 'harm'));
    // (A token counted by the damage itself, "for each excess damage", isn't one.)
    // (With nothing removed, the rest has to be worth a card by itself: "you may put a card back and draw one" isn't.)
    if (besidesRemoval && rest.some((e) => e.kind === 'draw') && rest.some((e) => e.kind === 'discard' || (e.kind === 'move' && e.from === 'hand'))) return false;
    return worthOf(rest.filter((e) => !JSON.stringify(e).includes('"ref"')), this.wctx(view, source)) >= 2;
  }

  private wctx(view: TableState, source: string | null, costs?: Cost[]): WorthCtx {
    const chars = this.charsOf(view);
    return { ...this.uctx(view, source, costs), value: (i) => this.prey(view, chars, i), canAttack: (i) => view.activeSeat === this.seat && view.step !== 'main2' && this.attackReady(view, chars, i), wantsHaste: (i) => view.step === 'main1' && !view.cards[i]?.tapped && (chars(i)?.power ?? 0) > 0 && !this.kw(chars, i, 'defender') && summoningSick(this.ev(view), chars, i) };
  }

  /** What a permanent is worth to its controller: `value`, and more for a nonland that makes mana. */
  private threat(view: TableState, chars: CharsOf, iid: string): number {
    const c = view.cards[iid];
    if (!c) return 0;
    const land = landCard(view, iid);
    const makes = !land && (this.bOf(view, iid)?.faces[c.faceIndex]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility && !a.costs.some((x) => x.kind === 'sacrifice'));
    // (A creature land of its own is already counted as the land it is.)
    // (A land that makes two mana, or does something else besides, is worth more than a plain one.)
    const n = this.value(view, chars, iid) + (land && !(c.controller === this.seat && this.isCreature(chars, iid)) ? 2 + 3 * Math.max(0, this.manaOf(view, iid).next - 1) : 0) + (makes ? 3 : 0) + this.engine(view, iid);
    return n * this.weight(view, c.controller);
  }
  private weight(view: TableState, seat: SeatId): number { return Math.max(0.75, Math.min(1.35, Math.sqrt(this.lead(view, seat)))); }

  /**
   * What it is worth to me to be rid of a permanent of theirs: `threat`, plus what it does on this very table (threats.ts
   * `boardWorth`), and a little for the air. A commander comes back from the command zone: only the mana is lost, so
   * it doesn't count as dearer than a card that stays gone. (Mine: `threat`.)
   */
  private prey(view: TableState, chars: CharsOf, iid: string): number {
    const c = view.cards[iid];
    if (!c || c.controller === this.seat) return this.threat(view, chars, iid);
    const m = (this.memoFor(view).prey ??= new Map<string, number>());
    const hit = m.get(iid);
    if (hit !== undefined) return hit;
    let more = c.commander ? -6 : 0;
    if (this.isCreature(chars, iid) && this.kw(chars, iid, 'flying')) more += 0.5 * Math.max(0, this.P(chars, iid));
    if (!c.faceDown && !(landCard(view, iid) && !this.isCreature(chars, iid))) {
      const cx = this.uctx(view, iid, undefined, c.controller);
      try {
        more += boardWorth(this.bOf(view, iid), c.faceIndex ?? 0, iid, {
          reach: (s) => fitting(s, cx), side: (i) => (view.cards[i]?.controller === c.controller ? 'own' : view.cards[i]?.controller === this.seat ? 'me' : 'other'),
          power: (i) => chars(i)?.power ?? 0, mana: (i) => (landCard(view, i) ? 0 : this.manaOf(view, i).next), creature: (i) => this.isCreature(chars, i),
          able: this.manaEachTurn(view, c.controller), life: view.players[c.controller]?.life ?? 40,
        });
      } catch { /* not known */ }
    }
    const v = this.threat(view, chars, iid) + more * this.weight(view, c.controller);
    m.set(iid, v);
    return v;
  }
  /** The mana a player's permanents make each turn. */
  private manaEachTurn(view: TableState, seat: SeatId): number {
    return view.players.flatMap((p) => p.zones.battlefield).reduce((n, i) => n + (view.cards[i]?.controller === seat && !view.cards[i].faceDown ? this.manaOf(view, i).next : 0), 0);
  }

  /** What a player has going: the board and what it does each turn, mana, cards in hand, and a little for life. */
  private strength(view: TableState, seat: SeatId): number {
    const m = (this.memoFor(view).strength ??= new Map<SeatId, number>());
    const hit = m.get(seat);
    if (hit !== undefined) return hit;
    const chars = this.charsOf(view), p = view.players[seat];
    const n = view.players.flatMap((x) => x.zones.battlefield).filter((i) => view.cards[i]?.controller === seat).reduce((k, i) => k + (landCard(view, i) ? 1.5 : this.value(view, chars, i) + this.engine(view, i)), 0) + 1.5 * p.zones.hand.length + lifeWorth(p.life) * 0.3;
    m.set(seat, n);
    return n;
  }
  /**
   * With several opponents: how much more (above 1) or less (below) this one matters than the average of them. What the
   * strongest has is worth more to be rid of, and hurting the one who is behind does the leader's work. One opponent: 1.
   */
  private lead(view: TableState, seat: SeatId): number {
    if (seat === this.seat) return 1;
    const opps = view.players.filter((p) => p.seat !== this.seat && !p.lost);
    if (opps.length < 2 || !opps.some((p) => p.seat === seat)) return 1;
    const mean = opps.reduce((n, p) => n + this.strength(view, p.seat), 0) / opps.length;
    return Math.max(0.35, Math.min(2.2, (this.strength(view, seat) + 5) / (mean + 5)));
  }
  /** How likely an opponent's next attack comes my way, out of everybody it could attack: more for the one I attack, and when I am the one ahead. */
  private share(view: TableState, seat: SeatId, attacked: SeatId): number {
    const live = view.players.filter((p) => !p.lost);
    if (live.length < 3) return 1;
    const rest = live.filter((p) => p.seat !== this.seat);
    const ahead = this.strength(view, this.seat) > Math.max(...rest.map((p) => this.strength(view, p.seat)));
    // (The one closest to dying is the one they finish.)
    const low = view.players[this.seat].life <= 0.6 * Math.min(...live.filter((p) => p.seat !== this.seat && p.seat !== seat).map((p) => p.life));
    return Math.min(1, (1 / rest.length) * (ahead ? 1.4 : 1) * (low ? 1.7 : 1) + (seat === attacked ? 0.07 : 0));
  }

  /** What a permanent does for its controller besides its body: repeated triggers, abilities, taxes, cheaper spells (threats.ts). */
  private engine(view: TableState, iid: string): number {
    const m = this.memoFor(view), c = view.cards[iid];
    if (!c || c.faceDown) return 0;
    const hit = m.engines?.get(iid);
    if (hit !== undefined) return hit;
    const onTable = view.players.some((p) => p.zones.battlefield.includes(iid));
    const env = condEnv(this.uctx(view, iid, undefined, onTable ? c.controller : this.seat));
    let n = 0;
    try { n = engineWorth(this.bOf(view, iid), c.faceIndex ?? 0, (x) => { try { return evalCondition(x, env); } catch { return null; } }); } catch { /* not known */ }
    (m.engines ??= new Map()).set(iid, n);
    return n;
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
    // 700.2d: the same mode again: the best one each time, one that needs a target no more often than it has targets of its own.
    if (e.repeat) {
      const left = scored.map((r) => {
        let times = Infinity;
        try { for (const sl of targetSlots(e.modes[r.i])) if (sl.kind === 'object' && sl.min > 0 && sl.spec) times = Math.min(times, fitting(sl.spec, cx).length); } catch { /* not judged */ }
        return { ...r, times };
      });
      const out: number[] = [];
      while (out.length < max) {
        const next = left.find((r) => r.times > 0 && r.score > 0.5) ?? (out.length < min ? left.find((r) => r.score > -50) ?? left[0] : undefined);
        if (!next) break;
        next.times--;
        out.push(next.i);
      }
      return out.sort((a, b) => a - b);
    }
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
  private landInfo(view: TableState, iid: string, face = view.cards[iid]?.faceIndex ?? 0): { colours: ManaKey[]; makes: number; tapped: boolean; price: EntersPrice; fetches: boolean; /** The colours a fetch land with no mana cost brings into play untapped. */ brings: ManaKey[] } {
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
      tapped: entersTapped(abilities, (c) => { try { return evalCondition(c, condEnv(this.uctx(view, iid))); } catch { return null; } },
        (costs) => costs.every((c) => (c.kind === 'pay_life' ? view.players[this.seat].life > 14 : c.kind === 'reveal' ? view.players[this.seat].zones.hand.some((i) => i !== iid && (c.what?.subtypes ?? []).some((t) => new RegExp(`\\b${t}\\b`, 'i').test(view.defs[view.cards[i]?.defId]?.typeLine ?? ''))) : false))),
      price: entersPrice(abilities),
      brings: abilities.flatMap((a) => (a.kind === 'activated' && !a.costs.some((c) => c.kind === 'mana') && !a.effects.some((e) => e.kind === 'search_library' && e.tapped) ? searchedColours(a.effects, []) ?? [] : [])),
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

  /** The dearest spell of its hand and command zone that these sources (and the pool) pay for. */
  private reach(view: TableState): (sources: ManaSource[]) => number {
    const me = view.players[this.seat];
    const filters = this.filterSources(view), pool = poolOf(snapOf(view), this.seat);
    const costs = [...me.zones.hand, ...me.zones.command].flatMap((i) => {
      const d = view.defs[view.cards[i]?.defId];
      if (!d || landCard(view, i)) return [];
      try { const c = spellCost(this.ev(view), this.behaviourOf, this.seat, i, 0, null); return c ? [{ parts: c.parts, mv: costTotal(c.parts) }] : []; } catch { return []; }
    }).sort((a, b) => b.mv - a.mv);
    return (sources) => costs.find((c) => choosePayment(pool, c.parts, sources, filters))?.mv ?? 0;
  }
  /** A land (in hand, a library) as the mana source it would be once it is in play and untapped. */
  private landSource(view: TableState, iid: string, face?: number): ManaSource[] {
    const f = this.landInfo(view, iid, face);
    if (!f.makes) return f.brings.length ? [{ iid, index: 0, makes: { any: 1 }, options: f.brings, rank: 0 }] : [];
    return [{ iid, index: 0, makes: f.colours.length === 1 ? { [f.colours[0]]: f.makes } : { any: f.makes }, ...(f.colours.length > 1 ? { options: f.colours } : {}), rank: 0 }];
  }

  /** Mana its permanents make as a land enters (Lotus Cobra), for this many of them, as sources. */
  private landfallMana(view: TableState, enter = 1): ManaSource[] {
    const n = this.mineOf(view).reduce((k, src) => k + (view.cards[src].faceDown ? 0 : (this.now(view, src)?.faces[view.cards[src].faceIndex ?? 0]?.abilities ?? []).reduce((m, a) => m + (a.kind === 'triggered' && a.event.on === 'landfall' && a.event.who !== 'opponent' ? a.effects.reduce((j, e) => j + (e.kind === 'add_mana' ? (typeof e.amount === 'number' ? e.amount : 1) : 0), 0) : 0), 0)), 0);
    return Array.from({ length: n * enter }, (_, i) => ({ iid: `landfall${i}`, index: 0, makes: { any: 1 }, rank: 0 }));
  }

  /**
   * The land to play (lands.ts `landScore`): what it casts this turn, what it and the best of the others cast next turn,
   * the colours it adds. One that eats or returns lands waits until those are there (null: none is worth its drop).
   */
  private bestLand(view: TableState, lands: { iid: string; face: number }[]): { iid: string; face: number } | null {
    if (!lands.length) return null;
    const mine = view.players.flatMap((p) => p.zones.battlefield).filter((i) => view.cards[i]?.controller === this.seat && landCard(view, i));
    const info = new Map(lands.map((l) => [l, this.landInfo(view, l.iid, l.face)]));
    const able = lands.filter((l) => {
      const p = info.get(l)!.price;
      if (mine.length < landsNeeded(p)) return false;
      if (!p.orDies || !p.returns) return true;
      // "Sacrifice it unless you return an untapped Forest": there must be one.
      const is = (p.returns as { is?: string[] }).is ?? [];
      try { return fitting({ ...p.returns, is: undefined } as ObjectSpec, this.uctx(view, l.iid)).some((i) => mine.includes(i) && !(is.includes('untapped') && view.cards[i].tapped)); } catch { return false; }
    });
    if (!able.length) return null;
    // Copies of a land are one choice.
    const kinds = able.filter((l, i) => able.findIndex((y) => y.face === l.face && view.cards[y.iid]?.defId === view.cards[l.iid]?.defId) === i);
    if (kinds.length === 1) return kinds[0];
    const missing = this.missingColours(view);
    const reach = this.reach(view);
    const sources = this.manaSources(view);
    const base = reach(sources);
    const later = new Map(kinds.map((l) => [l, this.landSource(view, l.iid, l.face)]));
    const scored = kinds.map((l) => {
      const f = info.get(l)!;
      const src = later.get(l)!;
      const now = f.tapped || !src.length ? 0 : reach([...sources, ...src, ...this.landfallMana(view, f.brings.length ? 2 : 1)]) - base;
      // Next turn: this land and one more, less what this one takes away.
      const left = f.price.gives || f.price.returns ? sources.slice(0, Math.max(0, sources.length - f.price.gives - (f.price.returns ? 1 : 0))) : sources;
      const then = kinds.filter((y) => (y !== l || able.some((z) => z !== l && view.cards[z.iid].defId === view.cards[l.iid].defId)) && !info.get(y)!.tapped && !info.get(y)!.price.gives && !info.get(y)!.price.returns);
      const next = Math.max(reach([...left, ...src]), ...then.map((y) => reach([...left, ...src, ...later.get(y)!.map((q) => (y === l ? { ...q, iid: `${q.iid}'` } : q))])));
      const abilities = this.bOf(view, l.iid)?.faces[l.face]?.abilities ?? [];
      const keep = mine.length >= 4 && handUse(abilities) && kinds.some((y) => y !== l && !info.get(y)!.price.gives) && now <= 0;
      return { l, s: landScore({ tapped: f.tapped, now, next, worth: this.landWorth(view, l.iid, missing, l.face), price: f.price, keep }) };
    });
    return scored.sort((a, b) => b.s - a.s)[0].l;
  }

  /** A land that puts its commander into its hand for itself (Command Beacon): when the tax keeps it from being cast this turn, or is dear. */
  private freeCommander(view: TableState, s: RulesSnapshot): RulesAction | null {
    const me = view.players[this.seat];
    const cmd = me.zones.command.find((i) => view.cards[i]?.commander);
    const tax = cmd ? this.commanderTax(view, cmd) : 0;
    if (!cmd || tax < 2) return null;
    const mv = view.defs[view.cards[cmd].defId]?.manaCost ?? '';
    for (const iid of me.zones.battlefield) {
      const c = view.cards[iid];
      if (!c || c.tapped || c.faceDown || c.controller !== this.seat || !landCard(view, iid)) continue;
      const index = commanderToHand(this.now(view, iid)?.faces[c.faceIndex]?.abilities ?? []);
      if (index < 0 || this.refused.has(`act:${iid}:${index}`) || this.activated.has(`act:${iid}:${index}`)) continue;
      if (this.payForAbility(view, iid, mv) === null || (tax < 4 && this.payFor(view, cmd) !== null)) continue;
      if (timingProblem(this.ev(view), { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: c.faceIndex })) continue;
      this.activated.add(`act:${iid}:${index}`);
      this.lastWhy = `${this.nameOf(view, iid)}: the commander to hand, castable this turn without its tax of ${tax}`;
      return { kind: 'activate', seat: this.seat, iid, index, face: c.faceIndex };
    }
    return null;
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

  /** The cards it looked at last and took none of ("look at the top seven cards. Then you may sacrifice a creature …"). */
  private looked: { turn: number; cards: CardDef[] } = { turn: -1, cards: [] };
  /**
   * "You may sacrifice a creature. If you do, put a creature card with mana value X or less from among them onto the
   * battlefield": the creature whose loss brings most, knowing the cards. Null: another question.
   */
  private upgrade(view: TableState, s: RulesSnapshot, chars: CharsOf): { give: string; gain: number } | null {
    const p = s.pending;
    if (p?.kind !== 'resolve' || this.looked.turn !== view.turn || !this.looked.cards.length) return null;
    const item = s.stack.items.find((i) => i.id === p.itemId);
    const may = item?.controller === this.seat ? item.effects.find((e): e is Extract<Effect, { kind: 'may' }> => e.kind === 'may') : undefined;
    const sac = may?.effects.length === 1 && may.effects[0].kind === 'sacrifice' ? may.effects[0] : undefined;
    const dig = may?.ifDo?.find((e): e is Extract<Effect, { kind: 'dig' }> => e.kind === 'dig');
    const st = dig?.take?.to === 'battlefield' ? (dig.take.what as { stat?: { stat?: string; value?: { sum?: unknown[] } } } | undefined)?.stat : undefined;
    const more = st?.stat === 'mana_value' && Array.isArray(st.value?.sum) ? st.value!.sum!.find((v): v is number => typeof v === 'number') : undefined;
    if (!sac || !dig || more === undefined) return null;
    const kind = (dig.take!.what?.types ?? []).map((t) => new RegExp(`\\b${t}\\b`, 'i'));
    const best = (max: number) => Math.max(0, ...this.looked.cards.filter((d) => (defManaValue(d) ?? 0) <= max && kind.every((k) => k.test(frontType(d.typeLine)))).map((d) => this.cardWorth(d)));
    let out: { give: string; gain: number } | null = null;
    for (const i of fitting({ ...sac.what, quantifier: 'a' } as ObjectSpec, this.uctx(view, item!.source.iid)).filter((x) => view.cards[x]?.controller === this.seat)) {
      const d = view.defs[view.cards[i].copyOf ?? view.cards[i].defId];
      const gain = best((view.cards[i].isToken && !view.cards[i].copyOf ? 0 : defManaValue(d) ?? 0) + more) - this.value(view, chars, i) + (this.combatTriggers(view, chars, i).onDeath ?? 0);
      if (!out || gain > out.gain) out = { give: i, gain };
    }
    return out;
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
    this.lastSwept = [...hit];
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
    const cands: Cand[] = [];
    /** What it can't pay for yet: weighed for after the land and the rocks, and for next turn. */
    const short: Cand[] = [];
    this.reserved = null; this.following = []; this.easier.clear();
    this.aims2.clear();
    const landCount = me.zones.battlefield.filter((i) => landCard(view, i)).length;
    // Cards an effect lets it cast from elsewhere: another player's exile (Ragavan-like), its own impulse draws, and
    // cards "exiled with" a permanent of its that lets it play them. One that is only allowed this turn is used now or lost.
    // (A plotted card, an instant too, is cast in its own main phase with an empty stack, on a later turn, 702.170d: not tried otherwise.)
    const calm = view.activeSeat === this.seat && /^main/.test(view.step ?? '') && !s.stack.items.length;
    const grants = mayPlayNow(ev, this.behaviourOf).filter((m) => m.seat === this.seat && !(m.plotted && (!calm || (m.turn ?? 0) >= view.turn)));
    const expiring = new Set(grants.filter((m) => m.until === 'end_of_turn').flatMap((m) => m.iids));
    // "Without paying its mana cost" (a plotted card, a free grant): nothing to pay for it.
    const freeGrant = new Set(grants.filter((m) => m.free).flatMap((m) => m.iids));
    const exiledWith = view.players.flatMap((p) => p.zones.exile).filter((i) => view.cards[i] && !isPlaceholder(i) && !!exiledWithGrant(ev, this.behaviourOf, this.seat, i));
    const grantedIids = [...grants.flatMap((m) => m.iids), ...exiledWith].filter((i) => view.cards[i] && !isPlaceholder(i));
    const yard = me.zones.graveyard.filter((i) => this.altsOf(view, i).some((a) => FROM_YARD.has(a.alt)));
    const theirs = this.opponentsCreatures(view, chars);
    const ours = this.myCreatures(view, chars);
    // The top card of its library, when a permanent lets it cast from there and it can see it: a card for nothing.
    const top = me.zones.library[0];
    const onTop = top && view.cards[top] && !isPlaceholder(top) && mayPlayFrom(ev, this.behaviourOf, this.seat, top, 'cast') ? [top] : [];
    for (const iid of [...new Set([...me.zones.hand, ...me.zones.command, ...grantedIids, ...yard, ...onTop])]) {
      const c = view.cards[iid];
      const def = c && view.defs[c.defId];
      if (!def || isLandLine(def.typeLine)) continue;
      const no = (why: string) => this.note(`cast:${iid}`, 'cast', iid, why);
      if (this.refused.has(`cast:${iid}`)) { no('refused earlier this turn'); continue; }
      const permanent = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(frontType(def.typeLine));
      let raw = this.spellEffects(view, iid);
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
      if (view.step === 'main1' && (iid === this.ninjaWaits || (me.zones.hand.includes(iid) && (this.holdForNinjutsu(view, chars, iid, ours) || this.carrierFor(view, iid)) && !(this.inDanger(view, chars) && this.stops(view, chars, iid, []))))) { no('held for ninjutsu'); continue; }
      const inYard = yard.includes(iid);
      // Alternative costs: the ones that cast a card from the graveyard (the plain cost otherwise); with a plan,
      // also overload and dash where the plan says so (when it can pay, else the plain cost).
      const planAlt = !inYard && this.plan ? this.altsOf(view, iid).find((a) => (a.alt === 'overload' || a.alt === 'dash') && this.planWay(view, iid, a.alt) && !a.costs.length && this.payForAbility(view, iid, a.mana) !== null) : undefined;
      // Blitz (702.152a: haste, a card when it dies, sacrificed at the next end step): when the plain cost is out of
      // reach this turn, or when its hasty swing alone is lethal to an opponent.
      const blitz = !inYard && !planAlt && /\bCreature\b/.test(frontType(def.typeLine)) && me.zones.hand.concat(me.zones.command).includes(iid)
        ? this.altsOf(view, iid).find((a) => a.alt === 'blitz' && !a.costs.length && this.payFor(view, iid, 0, a) !== null) : undefined;
      const lethalNow = (Number(def.power) || 0) >= Math.min(...view.players.filter((p) => p.seat !== this.seat && !p.lost).map((p) => p.life));
      const blitzPick = blitz && (lethalNow || this.payFor(view, iid) === null || this.betterGone(view, iid)) ? blitz : undefined;
      // Another cost printed on the card ("tap four untapped creatures with flying you control"): when what it asks for is worth less than the mana it saves.
      const cheaper = inYard || planAlt || blitzPick || !me.zones.hand.concat(me.zones.command).includes(iid) ? undefined : this.cheaperWay(view, chars, iid);
      const over = inYard || planAlt || permanent ? undefined : this.overloadNow(view, chars, iid, raw);
      if (over) raw = overloaded(raw);
      const altPick = inYard ? this.altsOf(view, iid).find((a) => FROM_YARD.has(a.alt) && a.costs.every((x) => ['tap_other', 'pay_life', 'sacrifice', 'discard', 'exile'].includes(x.kind)) && !costProblem(a.costs as Cost[], this.uctx(view, iid))) : planAlt ?? over ?? blitzPick ?? cheaper;
      if (inYard && !altPick) continue;
      // What it can't pay for goes first: the checks below cost more.
      if (!altPick && !this.plan && !freeGrant.has(iid) && !/\{X\}/.test(def.manaCost ?? '') && this.payFor(view, iid) === null) { no("can't pay"); short.push({ iid, score: this.roughly(view, iid, landCount), why: '' }); continue; }
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' })) { no('not now (timing)'); continue; }
      // X: the most it can pay, then no more than the effect has a use for. Modes: the ones it would choose now.
      let x: number | undefined;
      const enters = permanent ? this.entersEffects(view, iid) : [];
      if (!altPick && /\{X\}/.test(def.manaCost ?? '')) {
        x = this.bestX(view, iid);
        if (x < 2) { no('too little mana for X'); continue; }
        x = this.enoughX(view, chars, permanent ? enters : raw, iid, x);
      }
      // "As an additional cost, pay X life": the X that does the most for the life it costs.
      const inLife = x === undefined && spellAb?.kind === 'spell' && !!spellAb.additionalCosts?.some((y) => y.kind === 'pay_life' && y.amount === 'X');
      if (inLife) {
        if (this.payFor(view, iid) === null) { no("can't pay"); short.push({ iid, score: this.roughly(view, iid, landCount), why: '' }); continue; }
        // (A sweeper may cost it nearly all the life it has left: what stands across the table would take that anyway, and each point has its price.)
        x = this.enoughX(view, chars, raw, iid, Math.max(0, Math.min(20, me.life - (this.isWipe(withX(raw, 1)) && this.pressed(view, chars) ? 2 : SAFE_LIFE))), true);
        if (x < 1) { no('no life to spare for X'); continue; }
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
      const holds = fromPlan.not ? this.planHolds(view, iid) : null;
      const anyway = !!holds && this.letsGo(view, iid, holds, permanent, false);
      if (fromPlan.not && permanent && !anyway) { held = true; no(fromPlan.not); continue; }
      // (The board has the last word over a "keep it": lethal, a wipe or removal it badly needs, a huge X.)
      let urgent = !inLife && (x ?? 0) >= 8;
      let score = (defManaValue(def) ?? 0) * w.manaValue + (c.commander ? w.commander - 0.75 * this.commanderTax(view, iid) : 0) + fromPlan.score + (expiring.has(iid) ? 6 : 0);
      let why = fromPlan.why ? `the plan: ${fromPlan.why}` : permanent ? 'develop the board' : 'spell';
      if (expiring.has(iid)) why = `${why}, from exile before the permission ends`;
      if (/\bCreature\b/.test(frontType(def.typeLine))) score += (Number(def.power) || 0) * w.body + (Number(def.toughness) || 0) * w.body;
      if (permanent) {
        // (Over 10: its condition is met already, so it is about to happen.)
        const does = this.engine(view, iid);
        const toll = this.toll(view, chars, iid);
        // (Weighed on this board, that replaces what such a trigger is worth in general.)
        score += toll ?? (does > 10 ? does : 0.5 * does);
        if (toll !== null && toll > 4) why = 'it makes them give up what they have';
        if (this.completesLoop(view, iid)) { score += 25; why = 'it completes a loop'; }
        const even = this.helpsThemMore(view, chars, iid);

        if (even) { no(even); continue; }
        // Their "-2/-2 to your creatures" kills it as it arrives: only what it does on the way counts.
        if (this.diesOnArrival(view, iid)) {
          if (!this.entersEffects(view, iid).length) { no('it would die as it arrives'); continue; }
          score -= (Number(def.power) || 0) * w.body + (Number(def.toughness) || 0) * w.body + 0.5 * (defManaValue(def) ?? 0) * w.manaValue + 0.5 * this.engine(view, iid);
          why = `${why}, for what it does as it enters`;
        }
        // (What it takes away as it enters may be the blocker the attack needs gone.)
        const opens = view.step === 'main1' && enters.some((e) => polarity(e) === 'harm') ? (this.badRemoval(view, chars, enters, iid, landCount), this.opensTheWay(view, chars, iid)) : null;
        this.aims2.delete(iid);
        if (opens) { score += 60; urgent = true; why = `the attack kills with ${this.nameOf(view, opens)} out of the way`; this.wayFor = { spell: iid, at: opens }; }
        else if (this.winsNow(view, chars, iid)) { score += 60; urgent = true; why = 'the attack kills with it here'; }
        // One big attack is all it is for: kept until that attack kills, while there is anything else to do.
        else if (this.rally(view, iid) && !(this.inDanger(view, chars) && this.stops(view, chars, iid, []))) {
          if (me.zones.hand.some((i) => i !== iid && view.cards[i] && !landCard(view, i)) || me.zones.command.length) { no('kept for the attack it makes lethal'); continue; }
        }
        if (this.enough(view, chars, iid)) { no('kept: the board wins already, and a sweeper would take it too'); continue; }
      }
      // "Take an extra turn; you lose the game at its end": only when that turn wins, and once this turn's attack is over.
      if (losesLater(raw)) {
        if (view.step !== 'main2') { no('waits until after combat'); continue; }
        if (!this.nextAttackKills(view, chars)) { no('the extra turn would not win: I would lose at its end'); continue; }
        score += 50;
      }
      // A creature that would attack this very turn comes first: after combat that attack is lost.
      if (permanent && x === undefined && !altPick && view.step === 'main1' && /\bCreature\b/.test(frontType(def.typeLine)) && this.hasteOnEntry(view, iid) && (freeGrant.has(iid) || this.payFor(view, iid) !== null)) {
        const brings = this.wouldAttack(view, chars, iid);
        if (brings !== null) { score += 3 + Math.min(6, brings / 2); if (!urgent) why = 'haste: it attacks this turn'; }
      }
      // Equipment that gives haste, with the mana to put it on a creature that would attack at once: worth that attack.
      if (permanent && view.step === 'main1' && /\bEquipment\b/.test(def.typeLine ?? '')) {
        const list = this.bOf(view, iid)?.faces[0]?.abilities ?? [];
        const equip = Math.min(...list.flatMap((a) => (a.kind === 'activated' && a.keyword === 'equip' && a.costs.every((y) => y.kind === 'mana') ? [a.costs.reduce((n, y) => n + (y.kind === 'mana' ? costTotal(parseCost(y.mana)) : 0), 0)] : [])));
        if (list.some((a) => a.kind === 'static' && a.effect.kind === 'grant_all' && a.effect.what.quantifier === 'equipped' && a.effect.keywords.some((k) => /^haste$/i.test(k))) && equip + this.costOf(view, { iid, score: 0, why: '' }, false) <= this.freeMana(view)) {
          const brings = Math.max(0, ...ours.filter((i) => !view.cards[i].tapped && !this.hasteOnEntry(view, i) && summoningSick(ev, chars, i)).map((i) => this.wouldAttack(view, chars, i) ?? 0));
          if (brings > 0) { score += 3 + Math.min(6, brings / 2); why = `haste for ${this.nameOf(view, ours.find((i) => summoningSick(ev, chars, i))!)}`; }
        }
      }
      if (!permanent) {
        // More combats, attack bonuses and rewards for connecting do nothing once combat is over.
        if (view.step === 'main2' && effects.length && flat(effects).every((e) => ['extra_combat', 'untap', 'target'].includes(e.kind) || ((e.kind === 'pump' || e.kind === 'grant') && e.duration === 'end_of_turn' && polarity(e) !== 'harm') || (e.kind === 'delayed' && /combat_damage|attack/.test(JSON.stringify(e.event))))) { no('combat is over'); continue; }
        if (kinds.includes('counter_spell')) { no('kept for a spell to counter'); continue; }
        if (onlyAnswers(effects)) { no('kept for when it is needed'); continue; } // a protection, a fog, a change of target
        // A spell that must target a spell or ability (bounce / redirect / copy one): nothing on the stack, no legal target (601.2c).
        if (!snapOf(view)?.stack.items.length && needsStackTarget(effects)) { no('nothing on the stack to target'); continue; }
        // 601.2c: a required target with no legal choice now (Vendetta with no nonblack creature, Vandalblast with no
        // artifact of theirs): the engine would refuse the cast. (An alternative cost without targets is weighed below.)
        const spellIndex = this.bOf(view, iid)?.faces[0]?.abilities.findIndex((a) => a.kind === 'spell') ?? -1;
        const aims = spellIndex >= 0 && !planAlt && !over ? targetCheck(ev.table, this.behaviourOf, this.seat, iid, 0, spellIndex) : null;
        if (aims?.problem) { no('no legal target'); continue; }
        const wrong = aims?.legal ? this.wrongSide(view, this.spellEffects(view, iid), aims.legal) : null;
        if (wrong) { no(wrong); continue; }
        // Every effect has nothing to act on now ("put a counter on each creature you control" with none): not cast.
        const idle = this.idle(view, effects, iid);
        if (idle) { no(`would do nothing: ${idle}`); continue; }
        if (this.untapsSoon(view, effects)) { no('would do nothing: it untaps in my untap step anyway'); continue; }
        // Removal with only my own things to hit, help with only theirs: not cast.
        const side = planAlt || over ? null : this.sideProblem(view, effects, iid);
        if (side) { no(side); continue; }
        const finish = this.finishes(view, effects, iid);
        const problem = finish === null ? this.badRemoval(view, chars, effects, iid, landCount, aims?.legal) : null;
        const opens = finish === null ? this.opensTheWay(view, chars, iid) : null;
        // Worse than nothing for it all told (it gives up more than it gets).
        if (finish === null && worthOf(effects, this.wctx(view, iid)) < 0) { no('it costs more than it brings'); continue; }
        if (finish !== null) {
          urgent = true; score += 50; why = `it finishes ${view.players[finish]?.name}`;
        } else if (opens) {
          urgent = true; score += 50; why = `the attack kills with ${this.nameOf(view, opens)} out of the way`;
          this.wayFor = { spell: iid, at: opens };
        } else if (massReturn(effects, this.uctx(view, iid)) !== null) {
          // Every graveyard's creatures come back (what is there now perhaps sacrificed for it): both sides counted.
          const net = worthOf(effects, this.wctx(view, iid));
          if (net < 8) { no('it brings back too little more for me than for them'); continue; }
          if (view.step === 'main1' && kinds.includes('sacrifice') && ours.some((i) => this.attackReady(view, chars, i)) && this.attacksFirst(view, chars)) { no('after combat: my creatures attack first'); continue; }
          urgent ||= net >= 25;
          score += 5 + Math.min(20, net / 3); why = 'the graveyards come back, mine the better one';
        } else if (this.isWipe(effects)) {
          const n = this.sweepCount(view, chars, effects, iid);
          if (n.net <= 0 || (!(over && !n.mine) && n.theirs < n.mine + w.wipeMargin && !(n.net >= 15 && n.theirs > n.mine))) { no(`the wipe takes ${n.theirs} of theirs, ${n.mine} of mine`); continue; }
          // It takes attackers of mine as well: they attack first.
          if (view.step === 'main1' && ours.some((i) => this.attackReady(view, chars, i)) && n.mine > 0 && this.attacksFirst(view, chars)) { no('after combat: my creatures attack first'); continue; }
          urgent ||= n.net >= 25 || this.pressed(view, chars);
          // (For one creature any single answer does as well: the sweeper is kept while there is one.)
          const only = n.theirs === 1 ? this.lastSwept.find((i) => view.cards[i]?.controller !== this.seat) : undefined;
          if (only) this.aims2.set(iid, { at: only, worth: n.net, grade: 99 });
          score += 5 + Math.min(8, n.net / 5); why = `board wipe: it takes ${n.theirs} of theirs, ${n.mine} of mine`;
        } else if (kinds.some((k) => HARMFUL.has(k) || k === 'fight')) {
          const aimed = view.players.filter((p) => p.seat !== this.seat).some((p) => p.zones.battlefield.some((i) => view.cards[i] && !landCard(view, i)));
          // Damage that picks its target is kept for creatures (burn at a 40-life face early is wasted); "each opponent
          // loses / discards / mills / is dealt damage" goes.
          const burnsPlayers = acting.some((e) => ['lose_life', 'discard', 'mill'].includes(e.kind) || (e.kind === 'damage' && typeof e.to === 'string' && /opponent|each_player/.test(e.to)));
          if (!aimed && !burnsPlayers) { no('nothing of theirs to aim at'); continue; }
          if (kinds.includes('fight') && !ours.length) { no('no creature of mine to fight'); continue; }
          // Damage or a fight that kills nothing of theirs, or removal with nothing worth it to hit, is not worth a card
          // (unless the spell does something else for it as well).
          if (!burnsPlayers && (problem || !this.killsSomething(view, chars, effects, theirs, ours)) && !this.otherGain(view, effects, iid, true)) { no(problem ?? 'it would kill nothing'); continue; }
          const aim = this.aims2.get(iid);
          // A card of several uses isn't spent on a player's life while the others are still ahead (a kill is `burnLine`'s).
          if (!aim && !burnsPlayers && kinds.includes('choose_modes') && /\bInstant\b/.test(frontType(def.typeLine)) && me.zones.hand.length < 7) { no('kept: none of its uses matters now'); continue; }
          urgent ||= this.pressed(view, chars) && this.aimWorth(view, chars, effects, iid) >= 10;
          score += w.removal;
          // Worth what it takes, not what it costs: a cheap answer to a big threat comes before the next body.
          if (aim) score = Math.max(score, Math.min(14, 0.55 * aim.worth)) - 0.5 * aim.grade;
          why = aimed ? 'removal on their best permanent' : 'at an opponent';
        } else if (kinds.includes('pump') || kinds.includes('grant')) {
          if (/\bInstant\b/.test(frontType(def.typeLine))) { no('a trick: kept'); continue; } // tricks need a response window
          if (!ours.length) { no('no creature of mine to help'); continue; }
        }
        // (An extra turn, once this attack is over, when what they can't block kills in the next one.)
        if (view.step === 'main2' && kinds.includes('extra_turn')) urgent ||= this.unblockable(view, chars, ours, theirs) >= this.sight(view).theirLife;
        if (fromPlan.not && !urgent && !anyway) { held = true; no(fromPlan.not); continue; }
      } else {
        // A harmful Aura needs a creature of theirs; a helpful one, or any Equipment (301.5c: +1/−1 too), one of mine.
        if (/\b(Aura|Equipment)\b/.test((def.typeLine ?? '').split(' // ')[0]) && !(!/\bEquipment\b/.test(def.typeLine ?? '') && attachPolarity(this.bOf(view, iid)?.faces[0]?.abilities as never) === 'harm' ? theirs : ours).length) { no('nothing to put it on'); continue; }
        if (enters.length) {
          // "Exchange control of this and target creature": kept until they have one clearly better than what it gives them.
          const swap = flat(enters).find((e) => e.kind === 'exchange_control' && e.a.quantifier === 'this');
          if (swap?.kind === 'exchange_control') {
            const got = Math.max(0, ...fitting(swap.b, this.uctx(view, iid)).filter((i) => view.cards[i]?.controller !== this.seat).map((i) => this.prey(view, chars, i)));
            if (got && got < (defManaValue(def) ?? 0) + (Number(def.power) || 0) + (Number(def.toughness) || 0) + 3) { no('the exchange would give up as much as it takes'); continue; }
          }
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
      // Cards for a card: worth what they bring, not what they cost. A free spell out of the hand is the best that fits.
      if (!permanent && flat(effects).some((e) => e.kind === 'draw' && (e.who ?? 'you') === 'you') && !acting.some((e) => polarity(e) === 'harm')) {
        const free = flat(effects).find((e) => e.kind === 'cast_free' && e.what?.zone === 'hand');
        const cap = free?.kind === 'cast_free' && typeof free.what.stat?.value === 'number' && free.what.stat.stat === 'mana_value' ? free.what.stat.value : free ? 99 : -1;
        const given = Math.max(0, ...me.zones.hand.filter((i) => i !== iid && view.cards[i] && !landCard(view, i) && (defManaValue(view.defs[view.cards[i].defId]) ?? 99) <= cap).map((i) => this.roughly(view, i, landCount)));
        score = Math.max(score, 0.7 * worthOf(effects.filter((e) => !JSON.stringify(e).includes('"cast_free"')), this.wctx(view, iid)) + given + fromPlan.score);
      }
      if (landCount < w.rampUntil && (this.findsLand(effects) || kinds.includes('add_mana') || (this.bOf(view, iid)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility && !a.costs.some((y) => y.kind === 'sacrifice' && y.what.quantifier !== 'this')))) { score += w.ramp; why = `${why}, mana first`; }
      // Facing a lethal attack: what stops it comes before everything.
      if (this.inDanger(view, chars)) {
        const at = this.aims2.get(iid)?.at;
        const swept = !permanent && this.isWipe(effects) ? this.sweptBy(view, chars, effects, iid) : at ? [at] : [];
        if (this.stops(view, chars, iid, swept)) { score += 15; why = `${why}, it stops their lethal attack`; }
        else if (permanent && c.commander) score -= 4;
      }
      // Dashed or blitzed after combat it only goes away again.
      if (altPick && (altPick.alt === 'dash' || altPick.alt === 'blitz') && view.step === 'main2') { no('combat is over: it would only go away again'); continue; }
      if (altPick) {
        if ((altPick.alt === 'blitz' ? this.payFor(view, iid, 0, altPick) : this.payForAbility(view, iid, altPick.mana === '{0}' ? '' : altPick.mana)) === null) { no("can't pay"); continue; }
        cands.push({ iid, score: score + (planAlt ? 4 : 0) + (blitzPick && lethalNow ? 20 : 0) + this.jitter(5), why: `${why}, ${altPick.label}`, alt: altPick });
        continue;
      }
      if (view.step === 'main1' && me.zones.hand.some((n) => n !== iid && this.hastyFor(view, chars, n) === iid)) { score += 4; why = `${why}, to swap a Ninja in for it`; }
      if (x !== undefined) score += inLife ? 0 : x;
      else if (!freeGrant.has(iid) && this.payFor(view, iid) === null) { no("can't pay"); short.push({ iid, score, why: '' }); continue; }
      cands.push({ iid, score: score + this.jitter(5), why, x });
    }
    // Two answers to the same thing: the narrower one, the other is kept for what only it can take.
    for (const c of [...cands]) {
      const a = this.aims2.get(c.iid);
      if (a && a.at && cands.some((o) => { const b = o !== c && this.aims2.get(o.iid); return !!b && b.at === a.at && (b.grade < a.grade || (b.grade === a.grade && this.costOf(view, o, freeGrant.has(o.iid)) < this.costOf(view, c, freeGrant.has(c.iid)))); })) {
        cands.splice(cands.indexOf(c), 1); this.note(`cast:${c.iid}`, 'cast', c.iid, `kept: a lesser answer does for ${this.nameOf(view, a.at)}`);
      }
    }
    cands.sort((a, b) => b.score - a.score);
    // (What can as well be cast at instant speed isn't cast while something else is; alone, it waits for the opponent's turn with its mana.)
    const later = new Set(cands.filter((c) => !c.alt && this.removalWaits(view, chars, c.iid)));
    // (A removal spell that waits keeps its mana, as a counterspell does.)
    if (!this.probing) this.waited = new Set([...later].map((c) => c.iid));
    this.waiting = [...later].map((c) => ({ id: c.iid, cost: this.costOf(view, c, freeGrant.has(c.iid)), worth: 0.9 * c.score, hold: true }));
    const waits = cands.filter((c) => !c.alt && (later.has(c) || this.canWait(view, c.iid)));
    for (const c of waits) { cands.splice(cands.indexOf(c), 1); this.note(`cast:${c.iid}`, 'cast', c.iid, 'waits: it can be cast on their turn', c.score); }
    this.heldPay = [];
    for (const c of [...cands].reverse()) this.note(`cast:${c.iid}`, 'cast', c.iid, c.why, c.score);
    const kill = this.burnLine(view, chars);
    if (kill) this.reserved = null;
    const best = kill?.cards[0] ?? this.choose(view, s, chars, cands, short, freeGrant);
    if (!best && held && !this.lettingGo) {
      this.lettingGo = true;
      try {
        const act = this.findCast(view, s, chars);
        if (act?.kind === 'cast') this.lastWhy += ': the plan would hold it, but there is nothing else to cast';
        return act;
      } finally { this.lettingGo = false; }
    }
    if (!best) {
      const held = waits.length ? this.payFor(view, waits[0].iid) : null;
      if (held && held !== 'none') this.heldPay = held.sources.map((x) => x.iid);
      return null;
    }
    if (best.faceDown) {
      const pay = this.payForAbility(view, best.iid, '{3}');
      this.lastWhy = `cast ${this.nameOf(view, best.iid)} face down (${best.why})`;
      return { kind: 'cast', seat: this.seat, iid: best.iid, info: { faceDown: best.faceDown } as never, ...(pay && pay !== 'none' ? { pay } : {}) };
    }
    if (best.alt) {
      // (Blitz: the cost as the engine counts it, with "blitz costs cost {1} less" changes.)
      const pay = this.payKeeping(view, best.iid, 0, best.alt);
      this.lastWhy = `cast ${this.nameOf(view, best.iid)} (${best.why})`;
      return { kind: 'cast', seat: this.seat, iid: best.iid, info: { alt: best.alt.alt } as never, ...(pay && pay !== 'none' ? { pay } : {}) };
    }
    const pay = freeGrant.has(best.iid) ? 'none' : this.payKeeping(view, best.iid, best.x ?? 0);
    if (best.x !== undefined) this.pendingX = best.x;
    this.lastWhy = `cast ${this.nameOf(view, best.iid)}${best.x !== undefined ? ` with X=${best.x}` : ''} (${best.why})`;
    return { kind: 'cast', seat: this.seat, iid: best.iid, ...(best.x !== undefined ? { info: { x: best.x } } : {}), ...(pay && pay !== 'none' ? { pay } : {}) };
  }

  /**
   * How much X to pay, up to `max`: a sweeper's X is the least that does the most good (their losses less mine), a
   * "deals X damage to target creature" the least that kills the best thing `max` can kill; anything else, all of it.
   */
  private enoughX(view: TableState, chars: CharsOf, effects: Effect[], iid: string, max: number, /** X is paid in life, each point at its price. */ inLife = false): number {
    if (inLife && max < 1) return 0;
    const life = view.players[this.seat].life;
    if (this.isWipe(withX(effects, max))) {
      let best = max, net = -Infinity;
      for (let x = inLife ? 1 : 2; x <= max; x++) {
        const n = this.sweepCount(view, chars, withX(effects, x), iid).net - (inLife ? lifeWorth(life) - lifeWorth(life - x) : 0);
        if (n > net) { net = n; best = x; }
      }
      return best;
    }
    // (Cards or anything else for life: down to half of it at most.)
    if (inLife) max = Math.max(1, Math.min(max, Math.floor(life / 2)));
    const uses = (JSON.stringify(effects).match(/"X"/g) ?? []).length;
    const hits = effects.filter((e): e is Extract<Effect, { kind: 'damage' }> => e.kind === 'damage' && e.amount === 'X' && (typeof e.to === 'object' || e.to === 'any_target'));
    if (!uses || hits.length !== uses) return max;
    // (Lethal to a player with all of it: all of it.)
    if (this.finishes(view, withX(effects, max), iid) !== null) return max;
    const left = (i: string) => this.T(chars, i) - (snapOf(view)?.overlay.damage?.[i] ?? 0);
    const dead = hits.flatMap((e) => (typeof e.to === 'object' ? fitting(e.to as ObjectSpec, this.uctx(view, iid)) : this.opponentsCreatures(view, chars))).filter((i) => view.cards[i]?.controller !== this.seat && this.isCreature(chars, i) && left(i) <= max)
      .sort((a, b) => this.prey(view, chars, b) - this.prey(view, chars, a))[0];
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
    let best = -1, at: string | null = null;
    const reach: string[] = [];
    // What is left for ward once the spell is paid (the card in hand; an ability's cost isn't known here).
    const def = view.defs[view.cards[iid]?.defId];
    const spent = !!view.cards[iid] && !view.players.some((p) => p.zones.battlefield.includes(iid));
    const spare = this.available(view) - (spent ? defManaValue(def) ?? 0 : 0);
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
        // (A price in life that depends on the target, "you lose life equal to its toughness": never more than it has.)
        const price = this.lifeFor(view, effects, i, iid);
        if (price >= me.life) continue;
        reach.push(i);
        // (A card that only taps it, now that the "if" behind it is false: it is back in the way next turn.)
        const tapsOnly = spent && inside.every((y) => y.kind === 'tap') && !effects.some((y, k) => k !== sl.effectIndex && flat(actsOn(y, i, cx)).some((z) => z.kind !== 'tap' && polarity(z) === 'harm'));
        const w = tapsOnly ? 0.5 : this.prey(view, chars, i) + this.targetBonus(view, chars, i) - price * (me.life - price <= 8 ? 1 : 0.4);
        if (w > best) { best = w; at = i; }
      }
    }
    if (best < 0) return 'nothing of theirs it would remove';
    // What its victim's controller gets for it (a 3/3 token).
    const gift = flat(effects).reduce((n, e) => n + (e.kind === 'create_token' && /target|that_player|controller|owner/.test(String(e.who)) ? 0.6 * ((Number((e.token as { power?: unknown }).power) || 0) + (Number((e.token as { toughness?: unknown }).toughness) || 0)) : 0), 0);
    const low = me.life <= 12, pressed = low || me.zones.hand.length >= 7 || landCount >= 8;
    // The spell that takes anything waits for something worth it; a narrow one takes what it can.
    const grade = answerGrade(effects);
    if (at) this.aims2.set(iid, { at: slots.length === 1 ? at : null, worth: best - gift, grade, ...(slots.length === 1 ? { reach } : {}) });
    return best < (low ? 1 : pressed ? (grade >= 2.5 ? 7 : 1) : grade >= 2.5 ? 9 : 4) + gift ? 'only something small to remove' : null;
  }

  /** How much it wants this card as its next draw; 0 or less: rather another one (a land too many, a card it can't cast for turns). */
  private nextDraw(view: TableState, iid: string): number {
    const me = view.players[this.seat];
    const out = me.zones.battlefield.filter((i) => landCard(view, i)).length;
    const held = me.zones.hand.filter((i) => landCard(view, i)).length;
    if (landCard(view, iid)) return held ? (out + held < 5 ? 1 : 0) : out < 4 ? 20 : out < 6 ? 8 : 0;
    const def = view.defs[view.cards[iid]?.defId];
    if (!def) return 1; // not shown to it
    const wait = (defManaValue(def) ?? 0) - (out + 2);
    const plan = this.plan ? findWorth(this.plan, def.name, this.sight(view), 'hand') : 0;
    // What it can cast by then, dearer cards first; one it must wait for loses worth each turn.
    return 6 + Math.min(defManaValue(def) ?? 0, 6) + plan - Math.max(0, wait) * 4;
  }
  /** Is the top card of its library one it can see, and is glad to draw? */
  private goodOnTop(view: TableState): boolean {
    const top = view.players[this.seat].zones.library[0];
    return !!top && !!view.cards[top] && !isPlaceholder(top) && !!view.defs[view.cards[top].defId] && this.nextDraw(view, top) >= 8;
  }
  /** The damage of its creatures that none of theirs can block. */
  private unblockable(view: TableState, chars: CharsOf, ours: string[], theirs: string[]): number {
    return ours.filter((a) => !this.kw(chars, a, 'defender') && !theirs.some((b) => this.canBlock(chars, b, a))).reduce((n, a) => n + Math.max(0, this.P(chars, a)), 0);
  }
  /** What stands across the table would kill it in two swings or less. */
  private pressed(view: TableState, chars: CharsOf): boolean {
    return 2 * this.opponentsCreatures(view, chars).reduce((n, i) => n + Math.max(0, this.P(chars, i)), 0) >= view.players[this.seat].life;
  }
  /** The worth of the best thing of theirs these effects could aim at (0: none). */
  private aimWorth(view: TableState, chars: CharsOf, effects: Effect[], iid: string): number {
    try {
      return Math.max(0, ...targetSlots(effects).filter((sl) => sl.kind === 'object' && !!sl.spec && polarity(effects[sl.effectIndex]) === 'harm')
        .flatMap((sl) => fitting(sl.spec!, this.uctx(view, iid)).filter((i) => view.cards[i]?.controller !== this.seat).map((i) => this.prey(view, chars, i))));
    } catch { return 0; }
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

  /** What a card's own "when this …" triggers for one event do. */
  private ownTriggers(view: TableState, iid: string, on: 'enters' | 'attacks' | 'dies'): Effect[] {
    return (this.bOf(view, iid)?.faces[0]?.abilities ?? []).flatMap((a) => (a.kind === 'triggered' && !a.condition && (a.event.on === 'any_of' ? a.event.events : [a.event]).some((e) => e.on === on && (e as { what?: ObjectSpec }).what?.quantifier === 'this') ? a.effects : []));
  }

  /**
   * Blitz or the full cost, when it could pay either: gone tonight with a card, its death and its attack, against a body
   * and what it does every turn. (A small creature whose death brings cards is worth more gone.)
   */
  private betterGone(view: TableState, iid: string): boolean {
    if (view.step !== 'main1' || view.cards[iid]?.commander) return false;
    const def = view.defs[view.cards[iid]?.defId], cx = this.wctx(view, iid);
    const alt = this.altsOf(view, iid).find((a) => a.alt === 'blitz');
    if (!def || !alt) return false;
    const P = Number(def.power) || 0, T = Number(def.toughness) || 0;
    const does = (on: 'attacks' | 'dies') => Math.max(0, worthOf(this.ownTriggers(view, iid, on), cx));
    const full = this.costOf(view, { iid, score: 0, why: '' }, false), short = this.costOf(view, { iid, score: 0, why: '', alt }, false);
    const left = this.freeMana(view) - short;
    // An Equipment that pays when its wearer dies, with the mana left to move it.
    const worn = Math.max(0, ...this.mineOf(view).flatMap((s) => {
      const list = this.now(view, s)?.faces[view.cards[s].faceIndex ?? 0]?.abilities ?? [];
      if (!list.some((a) => a.kind === 'activated' && a.keyword === 'equip' && a.costs.every((x) => x.kind === 'mana' && costTotal(parseCost(x.mana)) <= left))) return [];
      return list.flatMap((a) => (a.kind === 'triggered' && a.event.on === 'dies' && a.event.what.quantifier === 'equipped' ? [worthOf(a.effects, this.wctx(view, s))] : []));
    }));
    const gone = 3 + does('dies') + does('attacks') + 0.25 * P + worn + 0.5 * (full - short);
    return gone > 0.7 * (P + T) + this.engine(view, iid) + 0.4 * does('dies') + 1;
  }

  /** Overload (702.96): each instead of one, when it can pay it and all of them together are worth the mana more. */
  private overloadNow(view: TableState, chars: CharsOf, iid: string, effects: Effect[]) {
    const alt = this.altsOf(view, iid).find((a) => a.alt === 'overload' && !a.costs.length);
    if (!alt || this.payForAbility(view, iid, alt.mana) === null) return undefined;
    const all = overloaded(effects), more = 0.75 * Math.max(0, costTotal(parseCost(alt.mana)) - this.costOf(view, { iid, score: 0, why: '' }, false));
    if (!this.isWipe(all)) return worthOf(all, this.wctx(view, iid)) - worthOf(effects, this.wctx(view, iid)) >= more ? alt : undefined;
    const n = this.sweepCount(view, chars, all, iid);
    const share = this.kinds(all).includes('bounce') ? 0.5 : 1;
    // (Mine go too: as a sweeper has to be. An instant is kept until it takes a whole board.)
    if (n.mine ? n.theirs < n.mine + this.weights.wipeMargin && !(n.net >= 15 && n.theirs > n.mine) : n.theirs < 2) return undefined;
    if (share * n.net < (/\bInstant\b/.test(frontType(view.defs[view.cards[iid].defId]?.typeLine)) ? 15 : 0)) return undefined;
    return share * (n.net - this.aimWorth(view, chars, effects, iid)) >= more ? alt : undefined;
  }

  /** A cost printed on the card besides its mana cost, when it can pay it and what it asks for is worth less than the mana it saves. */
  private cheaperWay(view: TableState, chars: CharsOf, iid: string): { alt: string; mana: string; label: string } | undefined {
    const ways = this.altsOf(view, iid).filter((a) => a.alt === 'other' && a.costs.every((x) => x.kind === 'tap_other' || x.kind === 'pay_life'));
    if (!ways.length || this.canWait(view, iid)) return undefined;
    const life = view.players[this.seat].life;
    const full = this.payFor(view, iid) === null ? null : this.costOf(view, { iid, score: 0, why: '' }, false);
    return ways.find((a) => {
      const mana = a.mana === '{0}' ? '' : a.mana;
      if (costProblem(a.costs as Cost[], this.uctx(view, iid)) || this.payFor(view, iid, 0, { mana: a.mana, label: a.label, alt: a.alt }) === null) return false;
      let price = 0;
      for (const x of a.costs as Cost[]) {
        if (x.kind === 'pay_life') {
          if (typeof x.amount !== 'number' || life - x.amount < SAFE_LIFE) return false;
          price += lifeWorth(life) - lifeWorth(life - x.amount);
        } else if (x.kind === 'tap_other') {
          // Those that can't attack anyway first; tapped, none of them blocks on the next turn.
          const n = typeof x.what.count === 'number' ? x.what.count : 1;
          const swing = (i: string) => (view.step === 'main1' && this.attackReady(view, chars, i) ? 0.5 * this.P(chars, i) + 0.5 * (this.combatTriggers(view, chars, i).onHit ?? 0) : 0);
          const taps = fitting({ ...x.what, controller: 'you', is: undefined } as ObjectSpec, this.uctx(view, iid)).filter((i) => !view.cards[i].tapped).sort((p, q) => swing(p) - swing(q)).slice(0, n);
          if (taps.length < n || (!this.inDanger(view, chars) && this.lethalNext(view, chars, [], taps))) return false;
          price += taps.reduce((k, i) => k + swing(i), 0);
        }
      }
      return price < (full === null ? this.castWorth(view, iid) : 0.7 * (full - costTotal(parseCost(mana))));
    });
  }

  /**
   * An opponent it can finish this turn without combat damage: the cards to play for it (creatures that deal damage as they
   * enter, or that something in play makes deal it; burn; the attack and end-of-turn triggers of what has haste or is
   * blitzed). `coming`: damage whose target is being chosen now; no cards then: that and what follows is enough.
   */
  private burnLine(view: TableState, chars: CharsOf, coming = 0): { seat: SeatId; cards: Cand[] } | null {
    if (view.activeSeat !== this.seat || this.probing) return null;
    const ev = this.ev(view), s = snapOf(view)!, me = view.players[this.seat];
    const main = view.step === 'main1' || view.step === 'main2', early = view.step === 'main1';
    if (!main && !coming) return null;
    /** Life one opponent loses to these; what counts the power of the creature it is about: `power` of it. */
    const burn = (effects: Effect[], src: string, power: number | null): number => flat(effects).reduce((n, e) => {
      if (e.kind !== 'damage' && e.kind !== 'lose_life') return n;
      const to = e.kind === 'damage' ? e.to : e.who;
      if (typeof to !== 'string' || !/any_target|target_player|opponent|each_player/.test(to)) return n;
      const a = e.amount as { stat?: string; of?: ObjectSpec };
      if (a?.stat === 'power' && ['that', 'this'].includes(a.of?.quantifier ?? '')) return n + (power ?? 0);
      return n + Math.max(0, amountNow(e.amount, this.uctx(view, src)) ?? 0);
    }, 0);
    /** From each creature of mine that enters after it. */
    const watches = (iid: string, abilities: Ability[]) => {
      const out = { power: 0, flat: 0 };
      for (const a of abilities) {
        if (a.kind !== 'triggered' || a.condition || a.event.on !== 'enters') continue;
        const w = a.event.what;
        if (['this', 'equipped', 'enchanted'].includes(w.quantifier) || w.controller === 'opponent' || w.stat || w.hasKeyword || w.subtypes?.length || w.is?.length || !(w.types ?? []).every((t) => t === 'creature')) continue;
        const none = burn(a.effects, iid, 0);
        out.flat += none; out.power += burn(a.effects, iid, 1) - none;
      }
      return out;
    };
    const board = { power: 0, flat: 0 };
    let swing = 0;
    for (const i of this.mineOf(view)) {
      if (view.cards[i].faceDown) continue;
      const w = watches(i, this.now(view, i)?.faces[view.cards[i].faceIndex ?? 0]?.abilities ?? []);
      board.power += w.power; board.flat += w.flat;
      if (early && this.attackReady(view, chars, i)) swing += burn(this.ownTriggers(view, i, 'attacks'), i, this.P(chars, i));
    }
    const list: Burn[] = [], ways = new Map<string, Cand>();
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    for (const iid of main ? [...me.zones.hand, ...me.zones.command] : []) {
      const def = view.defs[view.cards[iid]?.defId];
      if (!def || isLandLine(def.typeLine) || this.refused.has(`cast:${iid}`) || /\{X\}/.test(def.manaCost ?? '')) continue;
      const creature = /\bCreature\b/.test(frontType(def.typeLine)), power = Math.max(0, Number(def.power) || 0);
      const each = watches(iid, this.bOf(view, iid)?.faces[0]?.abilities ?? []);
      const enters = burn(creature ? this.ownTriggers(view, iid, 'enters') : this.spellEffects(view, iid), iid, power) + (creature ? board.flat + board.power * power : 0);
      const attack = creature && early ? burn(this.ownTriggers(view, iid, 'attacks'), iid, power) : 0;
      const blitz = creature ? this.altsOf(view, iid).find((a) => a.alt === 'blitz' && !a.costs.length) : undefined;
      const death = blitz ? burn(this.ownTriggers(view, iid, 'dies'), iid, power) : 0;
      if (!(enters + attack + death + each.flat + each.power) || (!coming && timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' }))) continue;
      const add = (way: string | null, own: number, alt?: Cand['alt']) => {
        const c: Cand = { iid, score: 100, why: '', ...(alt ? { alt } : {}) };
        if (this.payFor(view, iid, 0, alt) === null) return;
        ways.set(`${iid}|${way}`, c);
        list.push({ id: iid, way, cost: this.costOf(view, c, false), own, creature, power, ...(each.flat + each.power ? { each } : {}) });
      };
      add(null, enters + (attack && this.hasteOnEntry(view, iid) ? attack : 0));
      if (blitz) add('blitz', enters + attack + death, blitz);
    }
    if (!list.length && !coming) return null;
    const foes = view.players.filter((p) => p.seat !== this.seat && !p.lost && playerUntargetable(ev, this.behaviourOf, p.seat, this.seat, null) === null).sort((a, b) => a.life - b.life);
    for (const p of foes) {
      const need = p.life - coming - swing;
      if (need <= 0) { if (coming) return { seat: p.seat, cards: [] }; continue; }
      if (!list.length) continue;
      const cands = (set: Burn[]) => set.map((x) => ways.get(`${x.id}|${x.way}`)!);
      const got = burnOut(list, this.freeMana(view), need, (set) => this.payTogether(view, set.map((x) => x.id), new Map(cands(set).map((c) => [c.iid, c])), new Set()));
      if (!got) continue;
      const cards = cands(got);
      for (const c of cards) c.why = `it finishes ${p.name}${cards.length > 1 ? `, with ${cards.filter((x) => x !== c).map((x) => this.nameOf(view, x.iid)).join(' and ')}` : ''}${c.alt ? `, ${c.alt.label}` : ''}`;
      return { seat: p.seat, cards };
    }
    return null;
  }

  /** What turning this up brings beyond the 2/2 (or the face-down land) it is: its trigger, its body. */
  private upGain(view: TableState, iid: string): number {
    const chars = this.charsOf(view), def = view.defs[view.cards[iid].defId];
    const turned = (this.bOf(view, iid)?.faces[0]?.abilities ?? []).flatMap((a) => (a.kind === 'triggered' && (a.event.on === 'any_of' ? a.event.events : [a.event]).some((e) => e.on === 'turned_face_up' && e.what.quantifier === 'this') ? a.effects : []));
    const body = (Number(def?.power) || 0) + (Number(def?.toughness) || 0);
    const now = this.isCreature(chars, iid) ? this.P(chars, iid) + this.T(chars, iid) : 3;
    let does = 0;
    try { does = turned.length && !hasUnread(turned) && !this.sideProblem(view, turned, iid) ? worthOf(turned, this.wctx(view, iid)) : 0; } catch { /* not known */ }
    return does + (body - now) * 0.7;
  }

  /** A face-down creature of mine turned face up, when its cost is mana it can pay: always with a plan, else when it brings more than the mana. */
  private faceUp(view: TableState): RulesAction | null {
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || !c.faceDown || this.refused.has(`up:${iid}`)) continue;
      const cost = faceUpCost(view, this.behaviourOf, iid, snapOf(view)?.overlay.castOf?.[iid]?.faceDown);
      if (!cost || cost.costs || !/^(\{[^}]+\})+$/.test(cost.cost) || cantTurnFaceUp(this.ev(view), this.behaviourOf, iid)) continue; // a mana cost only (not "reveal…", not "pay life")
      const pay = this.payForAbility(view, iid, cost.cost);
      if (pay === null) continue;
      if (!this.plan && this.upGain(view, iid) < 2 + 0.7 * costTotal(parseCost(cost.cost))) continue;
      this.refused.add(`up:${iid}`); // once a turn
      this.lastWhy = `turn ${this.nameOf(view, iid)} face up for ${cost.cost} (${this.plan ? 'the plan' : 'it brings more than it costs'})`;
      return { kind: 'turn_face_up', seat: this.seat, iid, ...(pay !== 'none' ? { pay } : {}) } as RulesAction;
    }
    return null;
  }

  // ── At instant speed (respond.ts) ──

  /** Answers it gave this turn (by the stack item or the target), and the ones of the last play (taken back when it is refused). */
  private given = new Map<string, number>();
  private lastMarks: string[] = [];
  /** A permanent cast with flash as an answer: what its trigger is for, once it asks. */
  private entryAim: string | null = null;
  /** The table as respond.ts reads it. */
  private board(view: TableState, s: RulesSnapshot, chars: CharsOf): Board {
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    this.combatMaths(view);
    return {
      view, s, ev, seat: this.seat, chars, behaviourOf: this.behaviourOf, given: this.given, waited: this.waited,
      cx: (seat, source) => ({ ...this.wctx(view, source), seat }),
      value: (i) => this.value(view, chars, i), threat: (i) => this.threat(view, chars, i), prey: (i) => this.prey(view, chars, i),
      fighter: (i, at) => this.fighter(view, chars, i, at), canBlock: (b, a) => this.canBlock(chars, b, a),
      deathGain: (i, sources) => (sources ? this.combatTriggers(view, chars, i, sources) : this.fighter(view, chars, i, null)).onDeath ?? 0,
      now: (i) => this.now(view, i),
      payFor: (i, alt) => this.payFor(view, i, 0, alt), payAbility: (i, mana) => this.payForAbility(view, i, mana), alts: (i) => this.altsOf(view, i),
      timely: (i, a) => !timingProblem(ev, timing, this.behaviourOf, this.seat, i, a ? { kind: 'activate', ...a } : { kind: 'cast' }),
      warded: (i, spent) => this.warded(view, chars, i, this.available(view) - spent),
      spent: (key) => this.refused.has(key) || this.activated.has(key),
    };
  }

  /** Do this answer: remember what it was for, and what it feeds to an outlet. */
  private take(p: Reply | null): RulesAction | null {
    if (!p) return null;
    this.lastMarks = p.marks;
    this.entryAim = p.aim ?? null;
    for (const m of p.marks) this.given.set(m, (this.given.get(m) ?? 0) + 1);
    const fed = p.marks.find((m) => m.startsWith('feed:'))?.slice(5);
    if (fed) this.podSac = fed;
    else if (p.action.kind === 'activate') this.activated.add(refusalKey(p.action));
    this.lastWhy = p.why;
    if ('iid' in p.action) this.note(refusalKey(p.action), p.action.kind, p.action.iid as string, p.why, Math.min(99, p.gain));
    return p.action;
  }

  /** Something is on the stack: the best answer to it; else what it is about to lose is used while it is still there. */
  private respond(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const b = this.board(view, s, chars);
    const top = s.stack.items[s.stack.items.length - 1];
    const does = top.controller === this.seat ? undefined : outlook(b, top);
    const act = this.take(respondToStack(b, does)) ?? (does && does.threat > 3 ? this.planResponse(view, s) : null);
    if (act || !does) return act;
    const lost = new Set(does.lost.filter((l) => l.how !== 'sacrifice').map((l) => l.iid));
    return lost.size ? this.activations(view, s, chars, undefined, false, lost) : null;
  }

  /** The opponent's turn with nothing on the stack: a creature with flash to block, and the end step (removal, then what is left of the mana). */
  private onTheirTurn(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    if (view.step === 'declare_attackers') return this.take(ambush(this.board(view, s, chars)));
    if (view.step !== 'end') return null;
    return this.take(atEndStep(this.board(view, s, chars))) ?? this.bestCast(view, s, chars) ?? this.activations(view, s, chars);
  }

  /** The instant-speed cards in hand: what each costs now and what it is good for (respond.ts), for the main phase to leave mana for. */
  instantAnswers(view: TableState): InstantAnswer[] {
    return instantAnswers(view, this.seat, this.behaviourOf, (i) => this.altsOf(view, i).some((a) => a.alt === 'other' && a.mana === '{0}' && !a.costs.length));
  }

  /** Better cast in the opponent's end step than now (nothing else is waiting for the mana by then): a creature with flash, an instant that only draws or makes tokens. */
  private heldPay: string[] = [];
  /** Removal it would have cast in its last main phase, but for waiting: at the latest in the end step before its own turn. */
  private waited = new Set<string>();
  /** Removal kept for the others' turn, as the planner sees it (`removalWaits`). */
  private waiting: TurnPlay[] = [];
  /**
   * An instant whose target is only a body, with nothing gained by killing it now (no attack of mine it could block, no
   * lethal attack to stop): it waits for their turn, when a worse threat may come, or that body attacks. What works for
   * its controller every turn, or keeps something of mine at home, dies now.
   */
  private removalWaits(view: TableState, chars: CharsOf, iid: string): boolean {
    const at = this.aims2.get(iid)?.at;
    if (!at || view.activeSeat !== this.seat || !view.players[this.seat].zones.hand.includes(iid) || !this.isCreature(chars, at) || view.players[this.seat].zones.hand.length >= 8) return false;
    const def = view.defs[view.cards[iid].defId];
    if (!/\bInstant\b/.test(frontType(def?.typeLine)) || /\{X\}/.test(def?.manaCost ?? '')) return false;
    const effects = this.spellEffects(view, iid);
    if (!goodFor(effects).has('remove') || effects.some((e) => e.kind === 'choose_modes')) return false;
    const c = view.cards[at];
    if (this.P(chars, at) < 3) return false; // (a small creature is worth a card for what it does, not for its attack)
    if (this.prey(view, chars, at) - (this.value(view, chars, at) - (c.commander ? 8 : 0)) * this.weight(view, c.controller) >= 6) return false;
    if (view.step === 'main1' && !c.tapped && this.myCreatures(view, chars).some((i) => this.attackReady(view, chars, i) && this.canBlock(chars, at, i))) return false;
    return !this.inDanger(view, chars);
  }
  private canWait(view: TableState, iid: string): boolean {
    if (view.activeSeat !== this.seat || !view.players[this.seat].zones.hand.includes(iid)) return false;
    const def = view.defs[view.cards[iid].defId];
    if (/\{X\}/.test(def?.manaCost ?? '')) return false;
    if (/\bCreature\b/.test(frontType(def?.typeLine))) return !(this.bOf(view, iid)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'keyword' && /^haste$/i.test(a.name)) && hasFlash(this.ev(view), this.behaviourOf, this.seat, iid);
    // (A planeswalker with flash too: on their turn it finds attackers tapped, and untaps with its loyalty whole.)
    if (/\bPlaneswalker\b/.test(frontType(def?.typeLine)) && hasFlash(this.ev(view), this.behaviourOf, this.seat, iid)) return true;
    if (!/\bInstant\b/.test(frontType(def?.typeLine)) || landsLeft(this.ev(view), this.behaviourOf, this.seat) > 0) return false;
    const all = flat(this.spellEffects(view, iid));
    return all.length > 0 && all.every((e) => ['draw', 'scry', 'surveil', 'create_token', 'dig', 'discard'].includes(e.kind));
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
    for (const m of mayPlayNow({ table: view, overlay: s.overlay }, this.behaviourOf)) {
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
    let x = Math.max(0, this.available(view) - (defManaValue(def) ?? 0));
    while (x > 0 && this.payFor(view, iid, x) === null) x--;
    return x;
  }

  /** Activated abilities worth using, besides the engines, Equipment and boosts (`engine`, `combatTrick`). Never one the engine can't read. */
  private activations(view: TableState, s: RulesSnapshot, chars: CharsOf, only?: 'noncreature' | 'untapped_creatures' | 'animate' | 'lethal', /** Leave the {T} abilities of mana sources for after casting. */ deferManaTaps = false, /** Only these permanents (about to be lost). */ among?: Set<string>, /** Only list what it would use, with what it is worth and costs (the turn planner). */ list?: { key: string; iid: string; worth: number; mana: number; ramp?: number }[]): RulesAction | null {
    const landCount = view.players[this.seat].zones.battlefield.filter((i) => landCard(view, i)).length;
    const ev = this.ev(view);
    // With an answer in hand it has the mana for, abilities that can wait do: the opponent's end step is soon enough.
    const holding = view.activeSeat === this.seat && only !== 'animate' && only !== 'lethal' && (view.step === 'main2' || landsLeft(ev, this.behaviourOf, this.seat) <= 0) && this.instantAnswers(view).some((x) => !x.free && this.payFor(view, x.iid) !== null);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const creatures = this.myCreatures(view, chars);
    const breeds = this.landsBreed(view);
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || c.faceDown || (among && !among.has(iid))) continue;
      const b = this.now(view, iid);
      const abilities = b?.faces[c.faceIndex]?.abilities ?? [];
      const ready: { index: number; key: string; pay: { sources: { iid: string; index: number }[] } | 'none'; x?: number; podSac: string | null; effects: Effect[]; costs: Cost[]; mana: number }[] = [];
      for (let index = 0; index < abilities.length; index++) {
        const a = abilities[index];
        const key = `act:${iid}:${index}`;
        if (this.spent(view, key)) continue;
        if (a.kind !== 'activated' || a.isManaAbility) continue;
        if (breeds && this.findsLand(a.effects)) continue;
        // (A permanent that became an Equipment, already on a creature of mine: it stays there.)
        if (a.effects.some((e) => e.kind === 'attach' && e.what.quantifier === 'this') && c.attachedTo && view.cards[c.attachedTo]?.controller === this.seat) continue;
        if ((a.zone ?? 'battlefield') !== 'battlefield') continue;
        // "Becomes a copy of the card it finds" is kept for combat, once the blocks are known (combatCopy).
        if (copiesFound(a.effects)) continue;
        if (hasUnread(a.effects) || hasUnread(a.costs)) continue; // by hand: left alone
        // 717.2: a Class goes up one level at a time, and an ability of a level works only from that level on.
        if ((a.level ?? 0) > levelOf(c) || a.effects.some((e) => e.kind === 'level_up' && e.to !== levelOf(c) + 1)) continue;
        // What it does to others: a card it discards or a land it gives up itself is a price.
        const kindsA = this.kinds(flat(a.effects).filter((e) => polarity(e) === 'harm' || e.kind === 'fight' || !HARMFUL.has(e.kind)));
        if (a.keyword === 'equip' || a.keyword === 'reconfigure') continue;
        // A boost for the turn waits for the blocks, or is paid for when it changes the attack.
        if (boostOf(/"X"/.test(JSON.stringify(a.effects)) ? withX(a.effects, 1) : a.effects, this.uctx(view, iid))) continue;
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
        // It shuffles: not while it knows a good card on top of its library, unless the land casts something now.
        if (selfSac && isLand && this.goodOnTop(view) && landCount > 3) {
          const reach = this.reach(view), have = this.manaSources(view).filter((m) => !this.isCreature(chars, m.iid)); // (a creature's mana is a blocker's)
          if (reach([...have, { iid, index: 0, makes: { any: 1 }, rank: 0 }]) <= reach(have)) { this.note(key, 'activate', iid, 'it would shuffle away the card on top'); continue; }
        }
        // A small life payment (a fetch land's 1 life) for a land search, at a safe life total.
        const life = view.players[this.seat].life;
        const lifeOk = (x: (typeof a.costs)[number]) => x.kind === 'pay_life' && typeof x.amount === 'number' && x.amount <= 2 && life - x.amount > 10 && this.findsLand(a.effects);
        // Costs that give up something (another permanent, cards, life): not here (another permanent: `engine`).
        if (a.costs.filter((x) => x.kind === 'sacrifice' && x.what.quantifier !== 'this').length > 1) continue;
        // Birthing Pod class: "sacrifice a creature: search for a creature with mana value 1 more" — its cheapest
        // non-commander creature, only when what it can find costs strictly more (once a turn, as every ability).
        const podSac = this.podSacrifice(view, chars, a, iid);
        const podOk = (x: (typeof a.costs)[number]) => podSac !== null && x.kind === 'sacrifice' && x.what.quantifier !== 'this';
        if (a.costs.some((x) => !['mana', 'tap', 'loyalty'].includes(x.kind) && !(x.kind === 'sacrifice' && x.what.quantifier === 'this') && !podOk(x) && !lifeOk(x))) continue;
        // A creature that gives itself up: only when it is lost anyway, or to destroy something worth clearly more than it is.
        if (selfSac && isCreature && !among && !this.goodTrade(view, chars, a.effects, iid)) continue;
        // A mana rock isn't cashed in while its mana is still wanted.
        if (selfSac && landCount < 7 && !this.findsLand(a.effects) && abilities.some((y) => y.kind === 'activated' && y.isManaAbility && !y.costs.some((z) => z.kind === 'sacrifice'))) continue;
        const mana = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
        if (holding && a.timing !== 'sorcery' && costTotal(parseCost(mana)) > 0) { this.note(key, 'activate', iid, "it waits for the opponent's end step"); continue; }
        // A mana source's other {T} ability waits until nothing is left to cast (its mana may pay for a spell).
        if (deferManaTaps && a.costs.some((x) => x.kind === 'tap') && this.manaSources(view).some((m) => m.iid === iid)) continue;
        // Mana it hasn't got: first, the checks below cost more.
        const plain = /\{X\}/.test(mana) ? null : this.payForAbility(view, iid, mana);
        if (!plain && !/\{X\}/.test(mana)) { this.note(key, 'activate', iid, "can't pay"); continue; }
        // "Can't be blocked", a pump or a keyword for the turn: only while a creature it helps can still attack.
        if (!this.helpsAttack(view, a.effects, iid)) continue;
        // In the end step nothing that only lasts the turn is worth anything.
        if (view.step === 'end' && !s.stack.items.length && flat(a.effects).every((e) => (e as { duration?: string }).duration === 'end_of_turn')) continue;
        if (kindsA.includes('explore') && !creatures.length) continue;
        if (a.costs.some((x) => x.kind === 'tap') && (c.tapped || this.tooNew(view, chars, iid))) continue;
        if (a.costs.some((x) => x.kind === 'loyalty' && typeof x.amount === 'number' && x.amount < 0 && (c.counters.loyalty ?? 0) + x.amount < 0)) continue;
        if (kindsA.some((k) => HARMFUL.has(k)) && !kindsA.includes('damage') && !view.players.some((p) => p.seat !== this.seat && p.zones.battlefield.some((i) => view.cards[i] && !landCard(view, i)))) continue;
        // (The mana rule before the spells, below, as far as it needs no look at the hand.)
        if (deferManaTaps && !kindsA.includes('draw') && !kindsA.includes('add_mana') && costTotal(parseCost(mana)) > 0 && !this.findsLand(a.effects)) continue;
        // Nothing for it to act on now (no green creature entered this turn for Oran-Rief): not activated.
        const idle = this.idle(view, a.effects, iid, a.costs) ?? this.sideProblem(view, a.effects, iid) ?? this.lookingBusy(view, s, chars, iid, a, !!list);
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
          // "A card exiled with it with mana value X": the biggest of them it can pay for.
          if (a.effects.some((e) => e.kind === 'becomes' && e.copyOf?.zone === 'exile')) x = (exiledWith(this.uctx(view, iid)) ?? []).map((i) => defManaValue(view.defs[view.cards[i]?.defId]) ?? 0).filter((n) => n <= x!).sort((p, q) => q - p)[0] ?? x;
          const why = this.idle(view, withX(a.effects, x), iid, a.costs);
          if (why) { this.note(key, 'activate', iid, `would do nothing good: ${why}`); continue; }
        }
        const pay = x === undefined ? plain : this.payForAbility(view, iid, mana, x);
        if (pay === null) continue;
        ready.push({ index, key, pay, x, podSac, effects: x === undefined ? a.effects : withX(a.effects, x), costs: a.costs, mana: costTotal(parseCost(mana, x ?? 0)) });
      }
      if (!ready.length) continue;
      // Several abilities of one permanent: the one worth most now, the cheaper on a tie; none that costs it more than it brings.
      const cx = this.wctx(view, iid);
      const weighed = ready.map((o) => ({ o, w: o.podSac ? 5 : worthOf(o.effects, { ...cx, costs: o.costs }) }));
      for (const y of weighed) this.note(y.o.key, 'activate', iid, y.w > 0 ? undefined : 'it costs more than it brings', y.w);
      const best = weighed.filter((y) => y.w > 0).sort((p, q) => (q.w - q.o.mana * 0.05) - (p.w - p.o.mana * 0.05))[0]?.o;
      if (!best) continue;
      if (list) { list.push({ key: best.key, iid, worth: weighed.find((y) => y.o === best)!.w, mana: best.mana + (best.costs.some((x) => x.kind === 'tap') && this.manaSources(view).some((m) => m.iid === iid) ? 1 : 0), ...(best.costs.some((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this') ? { ramp: -this.manaOf(view, iid).next } : {}) }); continue; }
      this.use(view, best.key);
      if (best.x !== undefined) this.pendingX = best.x;
      this.podSac = best.podSac;
      this.lastWhy = `activate ${this.nameOf(view, iid)}${best.x !== undefined ? ` with X=${best.x}` : ''}${best.podSac ? `, giving up ${this.nameOf(view, best.podSac)}` : ''}`;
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
    const mod = (ch.power ?? ch.box?.power ?? 0) - Number(view.defs[card.copyOf ?? card.defId]?.power ?? ch.power ?? 0);
    const tmod = (ch.toughness ?? ch.box?.toughness ?? 0) - Number(view.defs[card.copyOf ?? card.defId]?.toughness ?? ch.toughness ?? 0);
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
    const mv = (iid: string) => defManaValue(view.defs[view.cards[iid].copyOf ?? view.cards[iid].defId]) ?? 0;
    return [...mine].sort((x, y) => mv(x) - mv(y) || this.value(view, chars, x) - this.value(view, chars, y))[0];
  }

  /** The spell or ability whose targets or cost it is being asked about: on the stack, or still being announced. */
  private announced(view: TableState, s: RulesSnapshot): { iid: string | null; effects: Effect[]; x?: number; context?: { iid?: string } } | null {
    const p = s.pending;
    if (p?.kind === 'targets') {
      const item = s.stack.items.find((i) => i.id === p.itemId);
      return item ? { iid: item.source.iid, effects: item.effects, x: item.cast?.x, context: item.context } : null;
    }
    const act = p?.kind === 'replay' ? p.action : null;
    if (act?.kind === 'cast') return { iid: act.iid, effects: this.withModes(view, this.spellEffects(view, act.iid), act.iid), x: act.info?.x };
    if (act?.kind !== 'activate') return null;
    const a = this.now(view, act.iid)?.faces[act.face ?? view.cards[act.iid]?.faceIndex ?? 0]?.abilities[act.index];
    return a?.kind === 'activated' ? { iid: act.iid, effects: a.effects, x: act.x } : null;
  }

  // ── Its engines (engines.ts, workshop.ts) ──

  /** The endless mana it is making, what for, and how often it still pays for that. */
  private loop: { turn: number; step: TableState['step']; loop: ManaLoop; use: LoopUse; left: number } | null = null;
  /** Steps of such loops this turn: they end, whatever happens. */
  private loopSteps = { turn: -1, n: 0, /** The table on which no use was found. */ none: '' };
  /** The turn whose attack was made lethal in main 1: straight to combat. */
  private goNow = -1;
  /** Equipment moved for a lethal attack, by turn. */
  private movedToWin = new Set<string>();
  /** Steps of finishNow this turn. */
  private finishing = { turn: -1, n: 0 };

  /** What the loop finder reads (engines.ts). */
  private loopCx(view: TableState, s: RulesSnapshot, chars: CharsOf): LoopCx {
    const h = this.host(view, s, chars);
    const me = view.players[this.seat];
    const printed = (i: string) => { const d = view.defs[view.cards[i]?.defId]; return { p: Number(d?.power) || 0, t: Number(d?.toughness) || 0 }; };
    return {
      ...h, sick: h.cantTap,
      yields: (i, index, effects) => { const m = h.makes(i, index, effects); return m && { n: poolTotal(m.makes), colours: m.options?.length ? m.options : Object.entries(m.makes).filter(([, n]) => (n ?? 0) > 0).map(([k]) => k) }; },
      kills: (t, n) => {
        const cx = this.uctx(view, t.iid), b = boostOf(t.effects, cx);
        if (!b) return false;
        const all = b.what.quantifier === 'this' ? [t.iid] : fitting(b.what, cx).filter((i) => view.cards[i]?.controller === this.seat);
        const who = ALL_OF.test(b.what.quantifier) || b.what.quantifier === 'this' ? all : all.filter((i) => this.attackReady(view, chars, i)).sort((x, y) => Number(h.evades(y)) - Number(h.evades(x)) || this.P(chars, y) - this.P(chars, x)).slice(0, 1);
        return who.length > 0 && h.attack(boosted(chars, { ...b, p: b.p * n, t: b.t * n }, new Set(who), printed)) >= LETHAL;
      },
      handCost: [...me.zones.hand, ...me.zones.command].reduce((n, i) => n + (/\b(Creature|Artifact|Enchantment|Planeswalker)\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine)) && !this.refused.has(`cast:${i}`) ? this.costOf(view, { iid: i, score: 0, why: '' }, false) : 0), 0),
    };
  }

  /**
   * The next step of a loop that makes mana without end (a mana maker and what untaps it for less than it makes): tap,
   * untap, until there is enough for what it is for, then that. Never begun without a use for the mana.
   */
  private loopStep(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    if (this.loopSteps.turn !== view.turn) this.loopSteps = { turn: view.turn, n: 0, none: '' };
    if (this.loop && (this.loop.turn !== view.turn || this.loop.step !== view.step)) this.loop = null;
    if (this.probing || this.loopSteps.n >= 2 * MOST_IN_A_LOOP) return null;
    let going = this.loop;
    if (!going) {
      const me = view.players[this.seat], key = `${view.step}|${me.zones.battlefield.length}|${me.zones.hand.length}|${me.zones.library.length}`;
      if (this.loopSteps.none === key) return null;
      const cx = this.loopCx(view, s, chars), loop = manaLoop(cx);
      if (!loop || loop.start > this.available(view)) return null;
      this.combatMaths(view);
      const use = loopUse(cx, loop, view.step === 'main1' && this.attackedOn !== view.turn);
      if (!use || (this.loopSteps.n >= QUIET_STEPS && (use.kind === 'draw' || use.kind === 'cast'))) { this.loopSteps.none = key; return null; }
      this.loop = going = { turn: view.turn, step: view.step, loop, use, left: use.times };
    }
    const now = going, { loop, use } = now;
    const stop = () => { this.loop = null; this.loopSteps.none = ''; return null; };
    const there = (i: string) => view.cards[i]?.controller === this.seat && view.players.some((p) => p.zones.battlefield.includes(i));
    const act = (i: string, index: number, mana: string, why: string, aim?: string): RulesAction | null => {
      const pay = mana ? this.payForAbility(view, i, mana) : 'none';
      if (pay === null || !there(i) || this.refused.has(`act:${i}:${index}`)) return stop();
      this.loopSteps.n++; this.windowLoops++;
      this.aimAt = aim ?? null;
      this.lastWhy = why;
      return { kind: 'activate', seat: this.seat, iid: i, index, face: view.cards[i].faceIndex, ...(pay !== 'none' ? { pay } : {}) };
    };
    const name = (i: string) => this.nameOf(view, i);
    const again = (t: { iid: string; index: number; mana: string }) => act(t.iid, t.index, t.mana, `untap ${name(t.iid)}, to go round again`);
    const pool = poolTotal(s.pool?.[String(this.seat)]);
    // Enough of it (or begun to spend it): what it is for.
    if (now.left < use.times || pool >= use.goal) {
      if (!use.tool || now.left <= 0) { if (use.kind === 'attack') this.goNow = view.turn; stop(); return use.kind === 'attack' ? null : this.loopSteps.n && use.kind === 'draw' ? this.loopStep(view, s, chars) : null; }
      if (use.tool.taps && view.cards[use.tool.iid]?.tapped) return again(use.reset!);
      const go = act(use.tool.iid, use.tool.index, use.tool.mana, `${name(use.tool.iid)} with endless mana: ${use.why}`);
      if (go) now.left--;
      return go;
    }
    if (!there(loop.maker.iid) || !there(loop.untap.iid)) return stop();
    if (!view.cards[loop.maker.iid].tapped) return act(loop.maker.iid, loop.maker.index, '', `tap ${name(loop.maker.iid)}: endless mana with ${name(loop.untap.iid)} (${use.why})`);
    if (loop.reset && view.cards[loop.untap.iid].tapped) return again(loop.reset);
    return act(loop.untap.iid, loop.untap.index, loop.untap.mana, `untap ${name(loop.maker.iid)} with ${name(loop.untap.iid)}`, loop.maker.iid);
  }

  /** Is this card what a loop of endless mana still lacks (weighed with the card on the table)? */
  private completesLoop(view: TableState, iid: string): boolean {
    const m = this.memoFor(view), known = (m.completes ??= new Map<string, boolean>());
    const def = view.cards[iid]?.defId ?? '';
    const hit = known.get(def);
    if (hit !== undefined) return hit;
    known.set(def, false);
    // (Only a card with one of the two halves, with the other one there already.)
    const half = (i: string) => (this.bOf(view, i)?.faces[0]?.abilities ?? []).reduce((n, a) => (a.kind !== 'activated' ? n
      : a.isManaAbility && a.costs.length === 1 && a.effects.some((e) => e.kind === 'add_mana' && (typeof e.amount !== 'number' && e.amount !== undefined || (e.amount ?? 1) as number * Math.max(1, e.produces.length) > 1)) ? n | 1
      : a.effects.length === 1 && a.effects[0].kind === 'untap' ? n | 2 : n), 0);
    const own = half(iid);
    const s = snapOf(view);
    // (Or a creature that comes back each time it is given up, with something to give it up to.)
    const does = (test: (a: Ability) => boolean) => this.mineOf(view).some((i) => !view.cards[i].faceDown && (this.now(view, i)?.faces[view.cards[i].faceIndex ?? 0]?.abilities ?? []).some(test));
    const dies = !!s && /\bCreature\b/.test(frontType(view.defs[def]?.typeLine)) && does((a) => a.kind === 'activated' && a.costs.length === 1 && a.costs[0].kind === 'sacrifice') && does((a) => a.kind === 'triggered' && a.event.on === 'dies' && a.effects.some((e) => e.kind === 'return_from_graveyard' && e.to === 'battlefield'));
    if (!s || (!dies && (!own || (own | this.mineOf(view).reduce((n, i) => n | half(i), 0)) !== 3))) return false;
    const memo = this.memo;
    try {
      // (Put there by hand: a card found in the library is in no zone this seat can see.)
      const after: TableState = {
        ...view, cards: { ...view.cards, [iid]: { ...view.cards[iid], controller: this.seat, tapped: false, faceDown: false } },
        players: view.players.map((p) => ({ ...p, zones: { ...p.zones, hand: p.zones.hand.filter((i) => i !== iid), command: p.zones.command.filter((i) => i !== iid), battlefield: [...p.zones.battlefield.filter((i) => i !== iid), ...(p.seat === this.seat ? [iid] : [])] } })),
      };
      if (dies) {
        const h = this.host(after, s, this.charsOf(after));
        // (Only when nothing there does it already.)
        const goes = (i: string) => deathLoop(h, i, (x) => { const u = h.up(x); return u === null ? null : h.total(u); });
        if (goes(iid) && !h.mine.some((i) => i !== iid && this.isCreature(h.chars, i) && goes(i))) { known.set(def, true); return true; }
      }
      const cx = this.loopCx(after, s, this.charsOf(after)), loop = manaLoop({ ...cx, sick: () => false });
      if (!loop || manaLoop({ ...this.loopCx(after, s, this.charsOf(after)), sick: () => false, mine: cx.mine.filter((i) => i !== iid) })) return false;
      known.set(def, !!loopUse(cx, loop, view.step === 'main1'));
    } catch { /* not known */ } finally { this.memo = memo; }
    return known.get(def)!;
  }

  /** Its own {T} abilities can't be used yet (302.6), nothing allowing them as though it had haste. */
  private tooNew(view: TableState, chars: CharsOf, iid: string): boolean {
    return summoningSick(this.ev(view), chars, iid) && !activatesAsThoughHaste(this.ev(view), this.behaviourOf, iid);
  }

  /** The mana value of what it can cast by next turn: how good a card found now can be. */
  private spareLands(view: TableState): number { return Math.min(6, view.players[this.seat].zones.battlefield.filter((i) => landCard(view, i)).length + 1); }
  /** The card in its hand it would miss least as a discard for this cost, and how much; null: none it may discard, or a cost it can't read. */
  private cheapestDiscard(view: TableState, what: ObjectSpec | undefined): { iid: string; keep: number } | null {
    if (what && Object.keys(what).some((k) => !['quantifier', 'count', 'types', 'noun', 'controller', 'zone'].includes(k))) return null;
    const me = view.players[this.seat], soon = this.spareLands(view);
    const lands = me.zones.battlefield.filter((i) => landCard(view, i)).length, held = me.zones.hand.filter((i) => landCard(view, i)).length;
    return me.zones.hand.filter((i) => view.cards[i] && (what?.types ?? []).every((t) => new RegExp(`\\b${t}\\b`, 'i').test(frontType(view.defs[view.cards[i].defId]?.typeLine)))).map((iid) => {
      const mv = defManaValue(view.defs[view.cards[iid].defId]) ?? 0;
      // (A cheap card does little late; one it can't cast for turns is no loss now either.)
      return { iid, keep: landCard(view, iid) ? (lands + held <= 5 ? 6 : lands >= 7 ? 0.5 : 2) : mv <= soon ? 1 + mv : Math.max(2, 1 + soon - (mv - soon)) };
    }).sort((a, b) => a.keep - b.keep)[0] ?? null;
  }

  /** Only untapping, with the last opponent's combat before my turn over: the untap step does it for nothing. */
  private untapsSoon(view: TableState, effects: Effect[]): boolean {
    if (!effects.length || view.activeSeat === this.seat || (view.step !== 'main2' && view.step !== 'end') || !effects.every((e) => e.kind === 'untap')) return false;
    const n = view.players.length;
    let next = view.activeSeat!;
    do next = (next + 1) % n; while (view.players[next].lost && next !== view.activeSeat);
    return next === this.seat;
  }

  /**
   * An ability that would only look busy: a shield with nothing coming (it is answered with when something is), their
   * permanent tapped once my attack is over, one of mine untapped with nothing to do for it. Null: it does something.
   */
  private lookingBusy(view: TableState, s: RulesSnapshot, chars: CharsOf, iid: string, a: { costs: Cost[]; effects: Effect[] }, /** Asked while its spells are being weighed: that question isn't asked again from here. */ listing: boolean): string | null {
    const all = flat(a.effects);
    if (!all.length || a.costs.some((x) => x.kind === 'loyalty')) return null; // (loyalty is gained or spent for something else as well)
    if (all.every((e) => e.kind === 'regenerate' || (e.kind === 'prevent_damage' && e.duration === 'end_of_turn') || (e.kind === 'grant' && e.duration === 'end_of_turn' && e.keywords.length > 0 && e.keywords.every((k) => /^(hexproof|shroud|indestructible|protection)/i.test(k))))) return 'nothing threatens it now';
    const mine = view.activeSeat === this.seat;
    if (mine && view.step === 'main2' && all.every((e) => e.kind === 'tap')) return 'it untaps before it matters';
    if (!all.every((e) => e.kind === 'untap')) return null;
    if (!mine) return this.untapsSoon(view, all) ? 'it untaps in my untap step anyway' : null;
    const h = this.host(view, s, chars);
    const cost = a.costs.reduce((n, x) => n + (x.kind === 'mana' ? costTotal(parseCost(x.mana)) : 0), 0), left = this.available(view) - cost;
    const works = (i: string) => {
      // A blocker again, its mana with something to spend it on, or another use of what it does.
      if (view.step === 'main2' && this.isCreature(chars, i) && this.opponentsCreatures(view, chars).length > 0 && !this.kw(chars, i, 'vigilance')) return true;
      // An attacker again, before the attack (not one that would only die to a blocker).
      if (!this.opponentsCreatures(view, chars).some((b) => !view.cards[b].tapped && this.T(chars, b) > this.P(chars, i) && this.P(chars, b) >= this.T(chars, i) && this.canBlock(chars, b, i)) && view.step === 'main1' && this.attackedOn !== view.turn && this.isCreature(chars, i) && this.P(chars, i) > 0 && !this.kw(chars, i, 'defender') && !summoningSick(this.ev(view), chars, i)) return true;
      const made = h.landMana(i);
      if (!listing && made && poolTotal(made.makes) > cost && h.unlocks([made], { iid: a.costs.some((x) => x.kind === 'tap') ? iid : '', mana: a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('') })) return true;
      return h.abilities(i).some((b, k) => b.kind === 'activated' && !b.isManaAbility && b.costs.some((x) => x.kind === 'tap') && !(i === iid && b.effects === a.effects)
        && !boostOf(b.effects, this.uctx(view, i)) && !b.effects.every((e) => e.kind === 'untap' || e.kind === 'tap' || e.kind === 'gain_life')
        && b.costs.reduce((n, x) => n + (x.kind === 'mana' ? costTotal(parseCost(x.mana)) : 0), 0) <= left && !this.refused.has(`act:${i}:${k}`));
    };
    const what = all.flatMap((e) => (e.kind === 'untap' ? [e.what] : []));
    return what.some((w) => (w.quantifier === 'this' ? [iid] : fitting(w, this.uctx(view, iid))).some((i) => view.cards[i]?.controller === this.seat && view.cards[i].tapped && works(i))) ? null : 'nothing to do for what it would untap';
  }

  /** An ability that takes an opponent's last life now, whatever of mine it taps. */
  private lethalAbility(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    let h: CombatHost | null = null;
    for (const iid of this.mineOf(view)) {
      const c = view.cards[iid];
      if (c.faceDown) continue;
      for (const [index, a] of (this.now(view, iid)?.faces[c.faceIndex]?.abilities ?? []).entries()) {
        if (a.kind !== 'activated' || a.isManaAbility || (a.zone ?? 'battlefield') !== 'battlefield' || !a.costs.every((x) => ['mana', 'tap', 'tap_other', 'loyalty'].includes(x.kind))) continue;
        if (a.costs.some((x) => x.kind === 'tap') && (c.tapped || this.tooNew(view, chars, iid))) continue;
        const mana = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
        const x = /\{X\}/.test(mana) ? this.mostX(view, iid, mana) : undefined;
        if (hasUnread(a.effects) || hasUnread(a.costs) || this.finishes(view, x === undefined ? a.effects : withX(a.effects, x), iid) === null) continue;
        const key = `act:${iid}:${index}`;
        if (this.spent(view, key) || !this.canTap(view, a.costs, iid)) continue;
        const pay = this.payForAbility(view, iid, mana, x);
        h ??= this.host(view, s, chars);
        if (pay === null || !h.legal(iid, index)) continue;
        return this.play(view, { key, iid, index, pay, mana: 0, worth: LETHAL, why: `${this.nameOf(view, iid)}: it is lethal`, ...(x !== undefined ? { x } : {}) });
      }
    }
    return null;
  }
  /**
   * The game won with what is on the table already: its creatures given up one after the other, the attack as it stands, or
   * that attack with one more ability or Equipment. Before anything else: a spell would take the mana or the creatures for it.
   */
  private finishNow(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | 'attack' | null {
    if (this.probing) return null;
    const h = this.host(view, s, chars);
    const manaText = (a: Ability) => (a.kind === 'activated' ? a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('') : a.kind === 'keyword' ? a.param ?? '' : '');
    const end = deathsThatKill(h, (iid, index, a) => !/X/.test(manaText(a)) && !h.skip(iid, a) && !this.refused.has(`act:${iid}:${index}`)
      && !(a.costs.some((x) => x.kind === 'tap') && (view.cards[iid].tapped || this.tooNew(view, chars, iid))) && h.legal(iid, index) && h.pay(iid, manaText(a)) !== null, 12);
    if (end) {
      const a = h.abilities(end.iid)[end.index];
      return this.play(view, { key: `act:${end.iid}:${end.index}`, iid: end.iid, index: end.index, pay: h.pay(end.iid, manaText(a))!, mana: 0, worth: LETHAL, food: end.food, why: `give up ${this.nameOf(view, end.food)} to ${this.nameOf(view, end.iid)}: ${end.times > 1 ? `${end.times} deaths take` : 'it takes'} the rest of their life` });
    }
    if (view.step !== 'main1' || this.attackedOn === view.turn) return null;
    const foes = view.players.filter((p) => p.seat !== this.seat && !p.lost);
    const life = Math.min(...foes.map((p) => p.life));
    this.combatMaths(view);
    const woken = this.wokenAtCombat(view, chars);
    const team = this.myCreatures(view, chars).filter((i) => !view.cards[i].tapped);
    const ready = [...team.filter((i) => this.attackReady(view, chars, i)), ...woken.who];
    const kills = (v: TableState, c: CharsOf, who: string[]) => this.killsWith(v, c, who);
    // (With others left in the game it goes on after this attack: the turn is planned as always.)
    if (ready.length && kills(view, woken.chars, ready)) { if (foes.length > 1) return null; this.goNow = view.turn; return 'attack'; }
    // Far from it: not looked at. (Poison and commander damage need no life total.)
    const power = team.reduce((n, i) => n + this.P(chars, i) + Object.values(view.cards[i].counters).reduce((k, c) => k + (c ?? 0), 0), 0);
    if (!team.length || (power + 2 * h.mana < life && !foes.some((p) => (p.poison ?? 0) >= 4) && !team.some((i) => view.cards[i].commander))) return null;
    const boost = combatPlays(h, false).find((p) => p.worth >= LETHAL / 2 && !p.food);
    if (boost) return this.play(view, { ...boost, why: `${this.nameOf(view, boost.iid)}: the attack kills with it` });
    const memo = this.memo;
    try {
      for (const eq of h.mine) for (const [index, a] of h.abilities(eq).entries()) {
        if (this.isCreature(chars, eq)) continue;
        if (!(a.kind === 'keyword' ? a.name.toLowerCase() === 'equip' : a.kind === 'activated' && a.keyword === 'equip' && a.costs.every((x) => x.kind === 'mana'))) continue;
        // (Each Equipment once a turn: what it was moved for didn't come true, and moving it back doesn't help.)
        const key = `act:${eq}:${index}`, moved = `${view.turn}:${eq}`, pay = this.refused.has(key) || this.movedToWin.has(moved) ? null : h.pay(eq, manaText(a));
        if (pay === null || !h.legal(eq, index)) continue;
        const to = a.kind === 'activated' ? a.effects.flatMap((e) => (e.kind === 'attach' && typeof e.to === 'object' ? [e.to as ObjectSpec] : []))[0] : undefined;
        const fits = to ? new Set(fitting({ ...to, quantifier: 'a' } as ObjectSpec, this.uctx(view, eq))) : null;
        // (Each of these is a whole attack planned: the two biggest that can attack, and the biggest that could with haste.)
        const big = team.filter((i) => view.cards[eq].attachedTo !== i && (!fits || fits.has(i))).sort((x, y) => this.P(chars, y) - this.P(chars, x));
        const quick = /"haste"/i.test(JSON.stringify(h.abilities(eq))), now = big.filter((i) => ready.includes(i));
        for (const i of [...(quick ? big.filter((x) => !now.includes(x)).slice(0, 1) : []), ...now.slice(0, 2)]) {
          const after: TableState = { ...view, cards: { ...view.cards, [eq]: { ...view.cards[eq], attachedTo: i } } };
          const there = this.charsOf(after);
          const won = kills(after, there, this.myCreatures(after, there).filter((x) => this.attackReady(after, there, x)));
          this.memo = memo;
          if (won) this.movedToWin.add(moved);
          if (won) return this.play(view, { key, iid: eq, index, pay, mana: 0, worth: LETHAL, aim: i, why: `equip ${this.nameOf(view, eq)} to ${this.nameOf(view, i)}: the attack kills with it` });
        }
      }
    } catch { /* not known */ } finally { this.memo = memo; }
    return null;
  }

  /** What its own "at the beginning of combat, … become creatures" will send into this attack besides its creatures, and how they look then. */
  private wokenAtCombat(view: TableState, chars: CharsOf): { chars: CharsOf; who: string[] } {
    const as = new Map<string, NonNullable<ReturnType<CharsOf>>>();
    const mine = this.mineOf(view), abilities = (i: string) => (view.cards[i].faceDown ? [] : this.now(view, i)?.faces[view.cards[i].faceIndex ?? 0]?.abilities ?? []);
    for (const src of mine) for (const a of abilities(src)) {
      if (a.kind !== 'triggered' || a.condition || a.event.on !== 'step' || a.event.step !== 'combat' || a.event.whose === 'opponent') continue;
      for (const e of a.effects) {
        if (e.kind !== 'becomes' || typeof e.power !== 'number' || typeof e.toughness !== 'number' || !e.addTypes?.includes('creature') || !ALL_OF.test(e.what.quantifier)) continue;
        const types = e.addTypes, power = e.power, toughness = e.toughness;
        // (Haste from another permanent of its own, for one of the types it gets.)
        const hasty = mine.some((x) => abilities(x).some((y) => y.kind === 'static' && !y.condition && y.effect.kind === 'grant_all' && y.effect.what.controller === 'you' && y.effect.keywords.includes('haste') && (y.effect.what.subtypes ?? []).some((t) => types.includes(t))));
        for (const i of fitting(e.what, this.uctx(view, src))) {
          const c = chars(i);
          if (!c || view.cards[i].tapped || view.cards[i].controller !== this.seat || this.isCreature(chars, i)) continue;
          as.set(i, { ...c, power, toughness, typeLine: `${types.filter((t) => t !== 'artifact').map((t) => t[0].toUpperCase() + t.slice(1)).join(' ')} ${c.typeLine}`, keywords: hasty ? [...c.keywords, 'haste'] : c.keywords });
        }
      }
    }
    if (!as.size) return { chars, who: [] };
    const there: CharsOf = (i) => as.get(i) ?? chars(i);
    return { chars: there, who: [...as.keys()].filter((i) => this.attackReady(view, there, i)) };
  }

  /** Has it as many to tap as these costs ask for (the permanent itself, tapped for the same ability, isn't one of them)? */
  private canTap(view: TableState, costs: Cost[], iid: string): boolean {
    const self = costs.some((x) => x.kind === 'tap');
    return costs.every((x) => x.kind !== 'tap_other' || fitting({ ...x.what, controller: 'you' } as ObjectSpec, this.uctx(view, iid)).filter((i) => !view.cards[i].tapped && !(self && i === iid)).length >= (typeof x.what.count === 'number' ? x.what.count : 1));
  }

  /** Used this turn with nothing gained since, or refused: not again. */
  private spent(view: TableState, key: string): boolean {
    return this.refused.has(key) || (this.activated.has(key) && !this.rounds.may(key, this.standing(view)));
  }
  private standing(view: TableState): number[] {
    return (this.memoFor(view).progress ??= progress({ view, seat: this.seat, mine: this.mineOf(view), mana: this.available(view) } as EngineCx));
  }
  private use(view: TableState, key: string) {
    if (this.activated.has(key)) this.windowLoops++;
    this.activated.add(key);
    this.rounds.used(key, this.standing(view));
  }
  private mineOf(view: TableState) { return view.players.flatMap((p) => p.zones.battlefield).filter((i) => view.cards[i]?.controller === this.seat); }

  /** What a card in hand (or the commander) is worth on the table, on the scale of `value`. */
  private castWorth(view: TableState, iid: string): number {
    const c = view.cards[iid], d = view.defs[c?.defId];
    return (defManaValue(d) ?? 0) + (/\bCreature\b/.test(frontType(d?.typeLine)) ? 0.5 * ((Number(d?.power) || 0) + (Number(d?.toughness) || 0)) : 1) + (c?.commander ? 4 : 0);
  }

  /** The best card these extra sources would let it cast, less the one it can cast without them. */
  private unlocks(view: TableState, s: RulesSnapshot, chars: CharsOf, extra: ManaSource[], first?: { iid: string; mana: string }): { name: string; gain: number } | null {
    const me = view.players[this.seat], ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const now = this.bestCast(view, s, chars);
    const have = now?.kind === 'cast' ? this.castWorth(view, now.iid) : 0;
    let best: { name: string; gain: number } | null = null;
    for (const i of [...me.zones.hand, ...me.zones.command]) {
      const d = view.defs[view.cards[i]?.defId];
      if (!d || isLandLine(d.typeLine) || this.refused.has(`cast:${i}`) || /\{X\}/.test(d.manaCost ?? '')) continue;
      const gain = this.castWorth(view, i) - have;
      if (gain <= (best?.gain ?? 1)) continue;
      if (!/\b(Creature|Artifact|Enchantment|Planeswalker)\b/.test(frontType(d.typeLine)) && !this.findsLand(this.spellEffects(view, i))) continue;
      if (/\b(Aura|Equipment)\b/.test(d.typeLine ?? '') || this.payFor(view, i) !== null || timingProblem(ev, timing, this.behaviourOf, this.seat, i, { kind: 'cast' })) continue;
      const parts = spellCost(ev, this.behaviourOf, this.seat, i, 0, null)?.parts;
      if (!parts) continue;
      // (What the extra mana costs is paid out of the same lands, and what makes it by {T} makes no mana of its own.)
      const toll = first ? parseCost(first.mana) : null, both: CostParts = toll ? { generic: parts.generic + toll.generic, colored: { ...parts.colored }, hybrid: [...parts.hybrid, ...toll.hybrid] } : parts;
      for (const [k, n] of Object.entries(toll?.colored ?? {})) both.colored[k as 'W'] = (both.colored[k as 'W'] ?? 0) + (n ?? 0);
      if (!choosePayment(poolOf(s, this.seat), both, [...this.manaSources(view).filter((x) => !this.keepBack.has(x.iid) && x.iid !== first?.iid), ...extra], [])) continue;
      best = { name: this.nameOf(view, i), gain };
    }
    return best;
  }

  /** The table as engines.ts and workshop.ts read it. */
  private host(view: TableState, s: RulesSnapshot, chars: CharsOf): CombatHost {
    const ev = this.ev(view);
    const me = this.seat;
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const abilitiesOf = (i: string) => (view.cards[i]?.faceDown ? [] : this.now(view, i)?.faces[view.cards[i]?.faceIndex ?? 0]?.abilities ?? []);
    const combat = s.overlay.combat;
    const at = combat?.attackers.find((a) => view.cards[a.iid]?.controller === me)?.defender ?? null;
    const source = (i: string, index: number, effects: Effect[]): ManaSource | null => {
      let makes: ManaPool | null = null;
      try { makes = abilityMana(ev, this.behaviourOf, me, i, effects); } catch { return null; }
      const options = this.coloursOf(view, i, effects);
      const alike = this.alikeOf(view, i, effects);
      return makes && poolTotal(makes) ? { iid: i, index, makes, ...(options.length ? { options } : {}), ...(alike ? { alike } : {}), rank: 9 } : null;
    };
    return {
      ...this.uctx(view, null), mine: this.mineOf(view), abilities: abilitiesOf,
      threat: (i) => this.threat(view, chars, i),
      worth: (e, src, about) => Math.max(this.payoff(view, e, about ?? src), worthOf(e, this.wctx(view, src))),
      triggers: (i) => this.combatTriggers(view, chars, i),
      ready: (i) => view.step === 'main1' && this.attackReady(view, chars, i),
      mana: this.available(view),
      early: view.step === 'main1',
      pay: (i, mana, x) => this.payForAbility(view, i, mana, x),
      total: (mana) => costTotal(parseCost(mana)),
      spent: (key) => this.spent(view, key),
      legal: (i, index) => {
        const c = view.cards[i];
        return !timingProblem(ev, timing, this.behaviourOf, me, i, { kind: 'activate', index, face: c.faceIndex }) && !targetCheck(ev.table, this.behaviourOf, me, i, c.faceIndex, index).problem;
      },
      skip: (i, a) => hasUnread(a.effects) || hasUnread(a.costs) || copiesFound(a.effects) || (a.level ?? 0) > levelOf(view.cards[i]) || a.effects.some((e) => e.kind === 'level_up') || this.podSacrifice(view, chars, a, i) !== null,
      idle: (e, i, costs) => this.idle(view, e, i, costs as Cost[]) ?? this.sideProblem(view, e, i),
      sick: (i) => summoningSick(ev, chars, i),
      cantTap: (i) => this.tooNew(view, chars, i),
      refused: (key) => this.refused.has(key),
      discards: (what) => this.cheapestDiscard(view, what),
      wants: this.spareLands(view),
      evades: (i) => !this.opponentsCreatures(view, chars).some((b) => !view.cards[b].tapped && this.canBlock(chars, b, i)),
      fresh: (i) => this.hitTriggers(view, chars, [i], i, null),
      up: (i) => {
        const cost = faceUpCost(view, this.behaviourOf, i, s.overlay.castOf?.[i]?.faceDown)?.cost;
        return cost && /^(\{[^}]+\})+$/.test(cost) && !cantTurnFaceUp(ev, this.behaviourOf, i) ? cost : null;
      },
      own: (i) => this.bOf(view, i)?.faces[0]?.abilities ?? [],
      name: (i) => this.nameOf(view, i),
      note: (key, verb, i, why, value) => this.note(key, verb, i, why, value),
      unlocks: (extra, first) => this.unlocks(view, s, chars, extra, first),
      makes: source,
      landMana: (i) => abilitiesOf(i).flatMap((a, index) => (a.kind === 'activated' && a.isManaAbility && a.costs.length === 1 && a.costs[0].kind === 'tap' ? [source(i, index, a.effects)] : [])).filter((x): x is ManaSource => !!x).sort((a, b) => poolTotal(b.makes) - poolTotal(a.makes))[0] ?? null,
      commanderHome: (without) => {
        for (const i of view.players[me].zones.command) {
          const d = view.defs[view.cards[i]?.defId];
          if (!view.cards[i]?.commander || !d?.manaCost || this.refused.has(`cast:${i}`) || this.payFor(view, i) !== null) continue;
          if (this.pick(view, parseCost(d.manaCost), [{ kind: 'spell', iid: i }], without)) return { name: this.nameOf(view, i), gain: this.castWorth(view, i) - 3.5 };
        }
        return null;
      },
      fights: (board) => (combat?.attackers ?? []).filter((a) => view.cards[a.iid]?.controller === me && a.defender === at).map((a) => ({ a: this.fighter(view, board, a.iid, at), bs: a.blockedBy.filter((b) => chars(b) && view.cards[b]).map((b) => this.fighter(view, chars, b, me)), blocked: a.blocked })),
      foe: { life: view.players[at ?? 0]?.life ?? 40, poison: view.players[at ?? 0]?.poison },
      attack: (board) => {
        const was = { at: this.attackAt, split: this.attackSplit, siege: this.attackBattle, why: this.lastWhy, best: this.attackBest, stayed: this.stayed, weighing: this.weighing };
        this.weighing = true;
        const among = this.myCreatures(view, board).filter((i) => this.attackReady(view, board, i));
        try { this.attackers(view, { kind: 'choose_objects', seat: me, among, min: 0, max: among.length, text: '' }, board); return this.planWorth; }
        finally { this.weighing = was.weighing; this.attackAt = was.at; this.attackSplit = was.split; this.attackBattle = was.siege; this.lastWhy = was.why; this.attackBest = was.best; this.stayed = was.stayed; }
      },
    };
  }

  /** Would this creature attack with this Equipment on it? */
  private attacksWith(view: TableState, eq: string, who: string): boolean {
    if (this.probing) return true;
    const memo = this.memo;
    try {
      const after: TableState = { ...view, cards: { ...view.cards, [eq]: { ...view.cards[eq], attachedTo: who } } };
      const there = this.charsOf(after);
      return this.trial(after, there, this.myCreatures(after, there).filter((i) => this.attackReady(after, there, i))).go.includes(who);
    } catch { return true; } finally { this.memo = memo; }
  }

  /** The best play of its engines now; before `cast` only when it brings more, or both can be paid for. */
  private enginePlay(view: TableState, s: RulesSnapshot, chars: CharsOf, cast: RulesAction | null): RulesAction | null {
    this.combatMaths(view);
    let list = plays(this.host(view, s, chars));
    // A card given up for a little life at a safe total is a card gone.
    const lifeOnly = (p: Play) => { const a = this.now(view, p.iid)?.faces[view.cards[p.iid]?.faceIndex ?? 0]?.abilities[p.index]; return a?.kind === 'activated' && a.effects.every((e) => e.kind === 'gain_life'); };
    if (!this.inDanger(view, chars)) list = list.filter((p) => !p.food || p.worth >= 1 || !landLine(chars(p.food)?.typeLine) || p.x !== undefined || !lifeOnly(p) || this.landfall(view, this.seat) > 0);
    // Enough is enough: with this many permanents one more round of a loop wins nothing (and one whose tokens copy
    // themselves doubles the table each time), unless it takes something from the opponent.
    const breeds = this.landsBreed(view);
    if (this.full(view)) list = list.filter((p) => { if (breeds && p.food && landLine(chars(p.food)?.typeLine)) return false; const a = this.now(view, p.iid)?.faces[view.cards[p.iid]?.faceIndex ?? 0]?.abilities[p.index]; return a?.kind === 'activated' && flat(a.effects).some((e) => ['damage', 'lose_life', 'mill'].includes(e.kind)); });
    if (!list.length) return null;
    if (cast?.kind !== 'cast') return this.play(view, list[0]);
    // (A spell that saves it from a lethal attack is worth what it was given for that; and it comes first.)
    const score = this.notes.get(`cast:${cast.iid}`)?.value ?? 0;
    if (score >= 15 && this.inDanger(view, chars)) return null;
    const worth = Math.max(this.castWorth(view, cast.iid), score >= 15 ? score : 0);
    // What the turn's plan casts after it needs its mana too: a small use of an ability doesn't take it away.
    const after = this.following.filter((c) => c.iid !== cast.iid && view.players[this.seat].zones.hand.includes(c.iid));
    const own = this.costOf(view, { iid: cast.iid, score: 0, why: '' }, false), need = own + after.reduce((n, c) => n + this.costOf(view, c, false), 0);
    const spoils = (p: Play) => after.length > 0 && this.available(view) >= need && this.available(view) - p.mana < need && Math.min(...after.map((c) => this.castWorth(view, c.iid))) > 0.6 * p.worth;
    // (A permanent whose own abilities count deaths, or creatures that come: first, when both can be paid for.)
    const first = (this.bOf(view, cast.iid)?.faces[0]?.abilities ?? []).some((a) => (a.kind === 'triggered' && ['dies', 'enters', 'leaves'].includes(a.event.on) && (a.event as { what?: ObjectSpec }).what?.quantifier !== 'this') || (a.kind === 'static' && a.effect.kind === 'grant_all'));
    const kept = this.keepBack;
    for (const p of list) {
      let beside = false;
      if (!first && cast.info?.x === undefined && !cast.info?.alt) {
        this.keepBack = new Set([...kept, ...(p.pay === 'none' ? [] : p.pay.sources.map((x) => x.iid)), ...(p.food ? [p.food] : [])]);
        // (Mana floating in the pool goes to the ability first: the total has to be enough for both.)
        beside = this.payFor(view, cast.iid) !== null && this.available(view) - p.mana >= own;
        this.keepBack = kept;
      }
      // Equipment moved for no attack and no death this turn can wait: never with the mana of a spell.
      if (p.now !== undefined && p.mana > 0 && (!beside || (after.length > 0 && this.available(view) - p.mana < need)) && (p.now === null || (p.now === 'attack' && !this.attacksWith(view, p.iid, p.aim!)))) continue;
      // (An ability that costs only mana is there next turn too: a spell comes first, unless it is worth much less.)
      if ((beside && !spoils(p)) || (p.food || p.up || p.aim ? p.worth : 0.6 * p.worth) > worth) return this.play(view, p);
    }
    return null;
  }

  /** Those of these creatures whose own {T} ability is worth more than their attack would be. */
  /** Set while an attack asks what its creatures would do at home: no attack is weighed inside that question. */
  private probing = false;
  private busyAtHome(view: TableState, chars: CharsOf, list: string[]): Set<string> {
    const m = this.memoFor(view);
    const s = snapOf(view);
    if (!s || view.activeSeat !== this.seat) return new Set();
    const works = (i: string) => view.cards[i]?.controller === this.seat && !view.cards[i].tapped && (this.now(view, i)?.faces[view.cards[i].faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'activated' && !a.isManaAbility && a.costs.some((x) => x.kind === 'tap'));
    const who = list.filter((i) => !this.kw(chars, i, 'vigilance') && works(i));
    if (!who.length) return new Set();
    if (!m.busy) {
      // What the mana could buy instead is asked here, and that question must not come back to the attack: it would go round for ever.
      const was = this.probing, cast = m.cast, notes = new Map(this.notes);
      m.busy = new Map();
      this.probing = true;
      try { m.busy = new Map(plays({ ...this.host(view, s, chars), early: false, ready: () => false, legal: () => true }).filter((p) => !p.up).map((p) => [p.iid, p.worth])); }
      finally { this.probing = was; if (!was) { m.cast = cast; this.notes = notes; } }
    }
    return new Set(who.filter((i) => { const t = this.combatTriggers(view, chars, i); return (m.busy!.get(i) ?? 0) > 0.6 * this.P(chars, i) + (t.onAttack ?? 0) + 0.6 * (t.onHit ?? 0); }));
  }

  /** A boost that changes the attack (main 1), or wins a fight or the game once the blocks are known. */
  private combatTrick(view: TableState, s: RulesSnapshot, chars: CharsOf, blocks: boolean): RulesAction | null {
    this.combatMaths(view);
    const again = blocks ? this.boostLeft : null;
    this.boostLeft = null;
    if (again) {
      const pay = this.payForAbility(view, again.play.iid, this.manaText(view, again.play));
      if (pay !== null && !this.refused.has(again.play.key)) {
        if (again.times > 1) this.boostLeft = { play: again.play, times: again.times - 1 };
        return this.play(view, { ...again.play, pay });
      }
    }
    const best = combatPlays(this.host(view, s, chars), blocks).filter((p) => !p.food || !this.full(view))[0];
    if (!best) return null;
    if (best.times > 1) this.boostLeft = { play: best, times: best.times - 1 };
    return this.play(view, best);
  }
  private manaText(view: TableState, p: Play): string {
    const a = this.now(view, p.iid)?.faces[view.cards[p.iid]?.faceIndex ?? 0]?.abilities[p.index];
    return a?.kind === 'activated' ? a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('') : '';
  }

  private play(view: TableState, p: Play): RulesAction {
    this.use(view, p.key);
    this.podSac = p.food ?? null;
    this.aimAt = p.aim ?? null;
    if (p.x !== undefined) this.pendingX = p.x;
    this.lastWhy = p.why;
    const pay = p.pay !== 'none' ? { pay: p.pay } : {};
    if (p.up) return { kind: 'turn_face_up', seat: this.seat, iid: p.iid, ...pay } as RulesAction;
    return { kind: 'activate', seat: this.seat, iid: p.iid, index: p.index, face: view.cards[p.iid].faceIndex, ...(p.x !== undefined ? { x: p.x } : {}), ...pay };
  }

  /**
   * How well a land made a 0/0 creature with counters does (earthbend): untapped, not about to pay for this very spell, not
   * a creature already that is bigger than its counters would make it.
   */
  private asCreature(view: TableState, chars: CharsOf, iid: string, effects: Effect[], s: RulesSnapshot): number {
    const c = view.cards[iid];
    if (!c || c.controller !== this.seat) return 0;
    const n = flat(effects).reduce((k, e) => k + (e.kind === 'keyword_action' ? Number(e.amount ?? (e as { param?: string }).param) || 1 : 0), 0) + (c.counters['+1/+1'] ?? 0);
    const paying = s.pending?.kind === 'replay' && 'pay' in s.pending.action && !!s.pending.action.pay?.sources?.some((x) => x.iid === iid);
    const now = this.isCreature(chars, iid) ? (chars(iid)?.power ?? 0) + (chars(iid)?.toughness ?? 0) : 0;
    return (now > 2 * n ? -200 : 0) - (c.commander ? 100 : 0) + (!c.tapped && !paying && (view.step === 'main1' || view.activeSeat !== this.seat) ? 40 : 0) + this.stacks(view, chars, iid) - (this.landInfo(view, iid).makes > 1 ? 4 : 0);
  }

  /**
   * More counters on a land that has some: good up to the size no blocker of theirs stops, and beyond with trample or nobody
   * to block it. One that one creature a turn holds off for ever gains nothing: another attacker does.
   */
  private stacks(view: TableState, chars: CharsOf, iid: string): number {
    const n = view.cards[iid].counters['+1/+1'] ?? 0;
    if (!n || !this.isCreature(chars, iid)) return 3 * n;
    const walls = this.opponentsCreatures(view, chars).filter((b) => this.canBlock(chars, b, iid));
    if (!walls.length || this.kw(chars, iid, 'trample')) return 3 * n;
    const big = Math.max(...walls.map((b) => Math.max(this.P(chars, b) + 1, this.T(chars, b))));
    return Math.min(n, big) * 3 - (n > big ? 6 + 3 * Math.min(n, big) : 0);
  }

  /** Is there a second combat after this attack, with the same creatures untapped ("whenever … attacks for the first time each turn")? */
  private secondCombat(view: TableState, attackers: string[]): boolean {
    if (this.attackedOn === view.turn) return false;
    return this.mineOf(view).some((i) => !view.cards[i].faceDown && (this.now(view, i)?.faces[view.cards[i].faceIndex]?.abilities ?? []).some((a) => {
      if (a.kind !== 'triggered' || !(a.event.on === 'attack_declared' || (a.event.on === 'attacks' && a.event.what.quantifier === 'this' && attackers.includes(i)))) return false;
      const all = flat(a.effects);
      return all.some((e) => e.kind === 'extra_combat') && all.some((e) => e.kind === 'untap' && ['each', 'all'].includes(e.what.quantifier));
    }));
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
    const have = { pool: poolOf(s, key), tied: s.tied?.[key] };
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
      const wants = me.zones.hand.map((iid) => view.defs[view.cards[iid]?.defId]).filter((d) => d && !isLandLine(d.typeLine)).map((d) => defManaValue(d) ?? 0);
      const could = Math.max(0, ...wants.filter((v) => v <= left + got!.length));
      if (could > left) return no('the mana is for a card in its hand');
    }
    set(`pay ${q.costs}${x ? ` with X ${x}` : ''}`);
    return { sources: got.map((g) => ({ iid: g.iid, index: g.index })), ...(/\{X\}/i.test(ask.cost) ? { x } : {}) };
  }

  answer(view: TableState, q: Question, s: RulesSnapshot): Answer {
    const a = this.answered(view, q, s);
    // Fewer than it has to choose ("tap two other target creatures"): the first of the others make it up.
    if (q.kind === 'choose_objects' && Array.isArray(a) && a.length < q.min && !q.total && !q.distinct && (a.length || !q.none)) return [...(a as string[]), ...q.among.filter((x) => !(a as string[]).includes(x))].slice(0, q.min);
    // Several that have to go together in a way it can't weigh ("two target creatures that share a creature type"): the choice the engine knows is legal.
    if (q.kind === 'choose_objects' && q.plain && !q.total && !q.distinct && Array.isArray(a) && a.length > 1) return [...q.plain];
    return a;
  }

  private answered(view: TableState, q: Question, s: RulesSnapshot): Answer {
    const ask = 'text' in q ? instruction(view, this.seat, q.text) : '';
    const chars = this.charsOf(view);
    const me = view.players[this.seat];
    const val = (iid: string) => this.value(view, chars, iid);
    // A player in the list ("any target"): `p<seat>` is that player, so the computer never counts itself as theirs.
    const ctl = (iid: string) => (/^p\d+$/.test(iid) ? Number(iid.slice(1)) : view.cards[iid]?.controller);
    const set = (w: string) => { this.lastWhy = w; };
    switch (q.kind) {
      case 'may': {
        // "Is it true that …?", "can be activated only if …": a condition the engine can't tell, not an offer. It can't tell either, and unknown is never yes.
        if (q.ask?.key === 'isItTrue' || q.ask?.key === 'activateIf') { set("no (I can't tell)"); return false; }
        // "You may [pay …]. If you do, …" where what follows would do nothing now: no.
        const about = this.askedAbout(s, 'may');
        const idle = about && about.controller === this.seat && about.effects.length ? this.idle(view, about.effects, about.source) : null;
        if (idle) { set(`no (${idle})`); return false; }
        // Its own creatures aren't tapped for an effect on an opponent's turn, while they may have to block.
        if (about && about.controller === this.seat && view.activeSeat !== this.seat && about.effects.some((e) => e.kind === 'tap' && e.what.controller === 'you' && e.what.quantifier !== 'this')) { set('no (my creatures may have to block)'); return false; }
        // "(You then do it by hand)": nobody does it for the computer, and what it would replace is lost.
        // (A search offered to it after something was done to its own permanent: finding a card hits nothing.)
        const may = askedFirst(q.ask), does = may?.key === 'may' ? may.p?.do : undefined;
        const finds = !!does && typeof does === 'object' && 'effects' in does && does.effects[0]?.kind === 'search_library';
        const own = finds ? null : this.aimedAtOwn(view, s);
        if (own) { set(`no (it would hit my own ${own})`); return false; }
        const trade = this.upgrade(view, s, chars);
        if (trade && trade.gain <= 0) { set('no (what it could find is worth less than what it would give up)'); return false; }
        this.podSac = trade?.give ?? this.podSac;
        const round = this.goingRound(view, s, q.text);
        if (round) { set(`no (${round})`); return false; }
        if (/\bby hand\b/i.test(q.text)) { set('no (the engine can\u2019t do it for me)'); return false; }
        // 903.9b: a commander on its way to the hand stays there: no tax to pay again. (To a library: the command zone.)
        if (/\(903\.9b\)/.test(q.text) && !/"to":"library|"kind":"shuffle"/.test(JSON.stringify(s.stack.items.find((i) => s.pending?.kind === 'resolve' && i.id === s.pending.itemId)?.effects ?? []))) { set('no (from my hand it costs no more than before)'); return false; }
        // "You may destroy …" with only my own things chosen for it: no.
        const mineOnly = finds ? null : this.onlyMine(view, s);
        if (mineOnly) { set(`no (${mineOnly})`); return false; }
        // The same optional trigger over and over in one turn (what it returns dies at once and comes back): it has to stop somewhere.
        if (this.agreed.turn !== view.turn) this.agreed = { turn: view.turn, by: new Map() };
        const by = s.pending?.kind === 'resolve' ? s.stack.items.find((i) => i.id === (s.pending as { itemId?: string }).itemId)?.source.iid : null;
        const n = (this.agreed.by.get(by ?? q.text) ?? 0) + 1;
        this.agreed.by.set(by ?? q.text, n);
        if (n > MOST_YES) { set('no (it has gone round often enough)'); return false; }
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
        // One that is mana: only with the mana for both, since a kicker left short takes the whole cast back (601.2h).
        // (Offspring is asked and paid the same way, 702.175a.)
        const child = /'s offspring cost \{/.test(q.text) && this.lastTry.startsWith('cast:') ? this.lastTry.slice(5) : null;
        const km = child ? (q.costs.match(/\{[^}]+\}/g) ?? []).join('') : kc.map((x) => (x.kind === 'mana' ? x.mana : '')).join('');
        const spell = kicked ?? child;
        if (spell && km) {
          const x = this.pendingX ?? 0;
          const both = spellCost(this.ev(view), this.behaviourOf, this.seat, spell, x, null, [{ mana: km, label: child ? 'offspring' : 'kicker' }]);
          if (both && !payFromPool(poolOf(s, this.seat), both.parts) && !this.pick(view, both.parts, [{ kind: 'spell', iid: spell }])) { set(`${child ? "don't pay for offspring" : "don't kick it"} (not enough mana for both)`); return false; }
        }
        // Life for a land that would enter untapped: only when its mana is used this turn.
        if (/\blife\b/i.test(q.costs) && /\benter untapped\b/.test(q.text) && view.activeSeat === this.seat && me.life > 14) {
          const land = me.zones.hand.find((i) => landCard(view, i) && q.text.includes(this.nameOf(view, i)));
          if (land) {
            const reach = this.reach(view), have = this.manaSources(view);
            if (reach([...have, ...this.landSource(view, land)]) <= reach(have)) { set(`don't pay ${q.costs} (nothing to cast with it this turn)`); return false; }
          }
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
        // A number chosen in secret: with few cards in hand a small one, to be neither the lowest nor the highest; else 0.
        if (q.secret) {
          const safe = Math.max(0, Math.min(5, Math.floor((me.life - 1) / 4)));
          const n = me.zones.hand.length <= 4 && safe ? 1 + Math.floor(this.rng() * safe) : 0;
          set(`number ${n} (in secret)`);
          return n;
        }
        // "Pay it how many times?" (squad, replicate, multikicker) of the spell being cast: as often as there is mana for it.
        const paid = /how many times/i.test(q.text) && this.lastTry.startsWith('cast:') ? this.lastTry.slice(5) : null;
        const cost = paid ? optionalCosts(this.ev(view), this.behaviourOf, paid).find((o) => o.max > 1 && o.mana && !o.other.length) : undefined;
        if (paid && cost) {
          // (601.2g: with its sources named already, the rest comes from what the engine taps by itself, never what hurts or is given up.)
          const act = s.pending?.kind === 'replay' && s.pending.action.kind === 'cast' ? s.pending.action : null;
          const named = (act?.pay as { sources?: { iid: string }[] } | undefined)?.sources?.map((x) => x.iid);
          const more = (n: number) => !named?.length || !!autoPayment(this.ev(view), this.behaviourOf, this.seat, parseCost(cost.mana.repeat(n)), {}, { exclude: named, payFor: { kind: 'spell', iid: paid } });
          let k = 0;
          while (k < 10 && this.affords(view, paid, this.pendingX ?? 0, [{ mana: cost.mana.repeat(k + 1), label: cost.key }]) && more(k + 1)) k++;
          set(`${k} times`);
          return k;
        }
        const x = Math.max(q.min ?? 0, Math.min(/\bX\b/.test(ask) ? this.pendingX : 1, q.max ?? Infinity));
        set(`number ${x}`);
        return x;
      }
      case 'roll': { const r = 1 + Math.floor(this.rng() * q.sides); set(`rolled ${r}`); return r; }
      case 'choose_modes': {
        const open = q.options.map((_, i) => String(i)).filter((i) => !q.unavailable?.[i]);
        const modal = this.modalAsked(view, s, q.options.length);
        let pick = modal ? this.bestModes(view, modal.e, modal.source, new Set(Object.keys(q.unavailable ?? {}).map(Number)), q.min, q.max, modal.x).map(String) : q.repeat ? plainModes(q, Math.max(q.min, 1)) : open.slice(0, Math.max(Math.min(open.length, Math.max(q.min, 1)), q.min));
        // 601.2f: more modes than it has mana for (escalate, spree) can't be paid: the last ones chosen go first.
        const act = s.pending?.kind === 'replay' && s.pending.action.kind === 'cast' ? s.pending.action : null, spell = act && view.cards[act.iid];
        const costs = spell && modalCostsOf(this.behaviourOf, spell.copyOf ?? spell.defId);
        const covers = act && this.modesPaid.get(`${act.iid}|${JSON.stringify((act.pay as { sources?: unknown } | undefined)?.sources)}`);
        if (covers) pick = pick.slice(0, Math.max(covers, q.min));
        else if (act && costs) while (pick.length > Math.max(q.min, 1) && !this.affords(view, act.iid, act.info?.x ?? 0, modeExtras(costs, pick.map(Number)))) pick = pick.slice(0, -1);
        set(`modes: ${pick.map((i) => q.options[Number(i)]).join(' + ') || 'none'}`);
        return pick;
      }
      case 'order_items': {
        // Cards going back on top of its library: the one it wants to draw next first.
        if (q.top && q.items.every((i) => !!view.cards[i.id])) {
          const next = new Map(q.items.map((i) => [i.id, this.nextDraw(view, i.id)]));
          const order = q.items.map((i) => i.id).sort((a, b) => next.get(b)! - next.get(a)!);
          set(`${this.nameOf(view, order[0])} on top`);
          return order;
        }
        // Its own triggers: one that takes a permanent of its own away ("sacrifice it", blitz) resolves last, so the others can still use it.
        const taking = (s.overlay.delayed ?? []).filter((d) => d.controller === this.seat && d.effects.some((e) => ['sacrifice', 'exile', 'bounce'].includes(e.kind) && (e as { what?: ObjectSpec }).what?.quantifier === 'that')).map((d) => `${d.sourceName} (${d.label})`);
        const last = q.items.filter((i) => taking.some((t) => i.label.startsWith(t))).map((i) => i.id);
        // One that makes a creature token before one that uses what is there (populate, "each creature you control …"): the last put resolves first.
        const rest = q.items.filter((i) => !last.includes(i.id));
        const turn = new Map(rest.map((i) => [i.id, triggerTurn(i.effects ?? [])]));
        const makes = [...turn.values()].some((n) => n >= 2) && [...turn.values()].some((n) => n === 0 || n === 2);
        if (makes) rest.sort((a, b) => turn.get(a.id)! - turn.get(b.id)!);
        set(makes ? 'tokens are made before what uses them' : last.length ? 'what takes my own away resolves last' : 'in the order offered');
        return [...last, ...rest.map((i) => i.id)];
      }
      case 'divide': {
        // "Three Goblins block — how many block each attacker?": as the blocks were planned.
        const mine = [...this.plannedBlocks].filter(([b, a]) => /how many block each attacker/.test(q.text) && q.text.includes(publicName(view, b)) && q.parts.some((x) => x.id === a));
        if (mine.length && mine.length === q.total) {
          for (const [b] of mine) this.plannedBlocks.delete(b);
          set('the blocks as planned');
          return q.parts.map((x) => mine.filter(([, a]) => a === x.id).length);
        }
        // "Three Goblins attack — how many at each?": as the attack was planned.
        if (/attack — how many at each/.test(q.text)) {
          const at = (x: { id: string }) => { const m = /^p(\d+)#/.exec(x.id); return m ? Number(m[1]) : null; };
          const split = [...this.attackSplit].filter(([i]) => q.text.includes(` ${publicName(view, i)} attack`)).slice(0, q.total);
          for (const [i] of split) this.attackSplit.delete(i);
          const siege = [...this.attackBattle].filter(([i]) => q.text.includes(` ${publicName(view, i)} attack`)).slice(0, q.total - split.length);
          for (const [i] of siege) this.attackBattle.delete(i);
          const main = q.parts.findIndex((x) => at(x) === this.attackAt);
          const out = q.parts.map((x) => split.filter(([, seat]) => seat === at(x)).length + siege.filter(([, b]) => b === x.id).length);
          out[Math.max(0, main)] += q.total - out.reduce((n, x) => n + x, 0);
          set('the attack as planned');
          return out;
        }
        // Its own damage divided among targets (601.2d): enough for each of theirs it can kill, cheapest first, the rest to the last one.
        if (!/ damage among its targets/.test(q.text)) { set("the engine's division"); return q.all ? q.all.map((x) => x.preset) : q.preset; }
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
        const next = new Map(q.cards.map((i) => [i, this.nextDraw(view, i)]));
        const keep = q.cards.filter((i) => next.get(i)! > 0).sort((a, b) => next.get(b)! - next.get(a)!);
        set(`keep ${keep.length} on top`);
        return { top: keep, away: q.cards.filter((c) => !keep.includes(c)) };
      }
      case 'dig': {
        const digs = new Map(q.fit.map((i) => [i, val(i) + (this.plan ? findWorth(this.plan, this.cardName(view, i), this.sight(view), 'hand') : 0)]));
        const best = [...q.fit].sort((a, b) => digs.get(b)! - digs.get(a)!);
        const top = (this.oneOfEach(s) ? [best.find((i) => !landCard(view, i)), best.find((i) => landCard(view, i))].filter((i): i is string => !!i) : best).slice(0, Math.max(q.min, q.max));
        this.looked = { turn: view.turn, cards: top.length ? [] : q.cards.map((c) => view.defs[view.cards[c]?.defId]).filter((d) => !!d) };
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
        // Cards the plan has a use for together (two at once), else a tilt towards the ones it wants.
        const sight = this.plan ? this.sight(view) : null;
        const pair = this.plan && !wantsLand && !q.total ? findTogether(this.plan, all.map((i) => this.cardName(view, i)), q.max, sight!) : null;
        if (pair) {
          const got = pair.map((n) => all.find((i) => normName(this.cardName(view, i)) === normName(n))!);
          set(`find ${got.map((t) => this.nameOf(view, t)).join(' and ')} (the plan: they go together)`);
          return got;
        }
        const sources = wantsLand ? this.manaSources(view) : [];
        const reach = wantsLand ? this.reach(view) : null;
        const base = reach ? reach(sources) : 0;
        // (Put into play in its own main phase, one that enters untapped casts something this turn; a tapped one the next.)
        const asking = s.pending?.kind === 'resolve' ? s.stack.items.find((i) => i.id === (s.pending as { itemId?: string }).itemId) : undefined;
        const atOnce = q.to === 'battlefield' && view.activeSeat === this.seat && /^main/.test(view.step ?? '') && !flat(asking?.effects as Effect[] | undefined).some((e) => e.kind === 'search_library' && e.tapped);
        const landly = new Map<string, number>(); // by card: copies are one
        const toCast = q.to === 'hand' || q.to === 'library_top' || q.to === 'library';
        const worth = (i: string) => {
          if (isLand(i)) {
            if (!wantsLand) return -1;
            const id = view.cards[i].defId;
            if (!landly.has(id)) { const { price: p, tapped } = this.landInfo(view, i); landly.set(id, 1000 + this.landWorth(view, i, missing) + (atOnce && tapped ? 0.5 : 1.5) * (reach!([...sources, ...this.landSource(view, i), ...(atOnce ? this.landfallMana(view) : [])]) - base) - (lands < landsNeeded(p) ? 12 : 0)); }
            return landly.get(id)!;
          }
          const d = view.defs[view.cards[i]?.defId];
          const mv = defManaValue(d) ?? 0, body = ((Number(d?.power) || 0) + (Number(d?.toughness) || 0)) * 0.25;
          const planned = this.plan ? findWorth(this.plan, d?.name ?? '', sight!, toCast ? 'hand' : 'battlefield') : 0;
          // (The missing half of a loop of endless mana, before any body.)
          const ends = this.completesLoop(view, i) ? 60 : 0;
          if (q.to === 'battlefield' && !isLand(i)) return this.arrival(view, i) + planned + ends;
          return ends + (toCast ? this.rescue(view, chars, i, q.to === 'hand') : 0) + mv + body + (toCast ? 0.5 * this.engine(view, i) : 0) - (toCast ? 3 * Math.max(0, mv - lands - 1) : 0) + planned;
        };
        // (`among` holds the unsure cards too.)
        const by = new Map(all.map((i) => [i, worth(i)]));
        const ranked = [...all].sort((a, b) => by.get(b)! - by.get(a)!);
        // A limit on the total mana value (Protean Hulk): the best creatures that fit; worth by card, the biggest first.
        for (const i of ranked.slice(0, 5)) this.note(`pick:${i}`, 'find', i, undefined, by.get(i));
        // Two lands: the second for another colour than the first.
        if (wantsLand && q.max > 1 && !q.total && ranked.length > 1) {
          const got = new Set(this.landInfo(view, ranked[0]).colours);
          const other = ranked.slice(1).find((i) => isLand(i) && this.landInfo(view, i).colours.some((k) => k !== 'C' && !got.has(k)));
          if (other) { ranked.splice(ranked.indexOf(other), 1); ranked.splice(1, 0, other); }
        }
        const wins = q.to === 'battlefield' && !q.total && q.max === 2 ? this.pairThatWins(view, all) : null;
        const pick = wins ?? (q.total ? pickWithinTotal(ranked, q.total, q.max, (i) => val(i) + (defManaValue(view.defs[view.cards[i]?.defId]) ?? 0)) : ranked.slice(0, Math.max(q.max, q.min ?? 0)));
        set(`find ${pick.map((t) => this.nameOf(view, t)).join(', ') || 'nothing'}`);
        return pick;
      }
      case 'choose_option':
        // "Draw, or reveal until a land / a nonland card" (614.11): the kind it is short of; the card is as good as drawn.
        if (/^drawInstead/.test(askedFirst(q.ask)?.key ?? '')) {
          const drew = (q.drawn ?? []).filter((n) => Object.values(view.cards).some((c) => c.owner === this.seat && view.defs[c.defId]?.name === n && landCard(view, c.iid))).length;
          const lands = drew + [...me.zones.hand, ...me.zones.battlefield].filter((i) => landCard(view, i)).length;
          const want = lands < 6 && !drew && !me.zones.hand.some((i) => landCard(view, i));
          const at = q.options.findIndex((o) => /^Reveal until .*land/i.test(o) && /\bnon-?land/i.test(o) !== want);
          if (at >= 0) { set(q.options[at]); return at; }
          return 0;
        }
        return this.option(view, q, chars);
      case 'choose_objects': {
        if (!q.among.length) { set('nothing to choose'); return []; }
        // A card just drawn with miracle (702.94a): shown only when it can pay for it now.
        if (askedFirst(q.ask)?.key === 'miracleReveal') {
          const cost = String(askedFirst(q.ask)?.p?.cost ?? '');
          // (Its turn just began: what untapped is ready, though the table asked on shows it tapped.)
          const now = q.untapped?.length ? { ...view, cards: { ...view.cards, ...Object.fromEntries(q.untapped.flatMap((i) => (view.cards[i] ? [[i, { ...view.cards[i], tapped: false }]] : []))) } } : view;
          const can = (() => { try { return this.payForAbility(now, '', cost.replace(/\{X\}/gi, '')) !== null; } catch { return false; } })();
          set(can ? 'reveal it: its miracle can be paid' : 'keep it (no mana for its miracle)');
          return can ? [...q.among] : [];
        }
        // A spell or ability of theirs turned elsewhere (115.7): where it does me the most good.
        if (/: new targets? for /i.test(q.text)) {
          const turned = [...s.stack.items].reverse().find((x) => x.controller !== this.seat && q.text.includes(x.source.name));
          const b = turned && this.board(view, s, chars);
          const to = b ? bestNewTarget(b, turned, q.among) : null;
          if (to && b && turned) {
            if (q.min === 0 && to.gain <= -outlook(b, turned).threat) { set('leave its target'); return []; }
            set(`turn it to ${/^p\d+$/.test(to.id) ? view.players[Number(to.id.slice(1))]?.name : this.nameOf(view, to.id)}`);
            return [to.id];
          }
        }
        // 701.54a: my Ring-bearer: one hard to block (creatures with more power can't).
        if (askedFirst(q.ask)?.key === 'ringBearer') {
          const worth = (i: string) => { const c = chars(i); return -(c?.power ?? 0) * 0.5 + (c?.toughness ?? 0) * 0.2 + ((c?.power ?? 0) > 0 ? 2 : 0) + (c?.keywords?.some((k) => /^(flying|menace|trample|shadow|fear|skulk)$/i.test(k)) ? 1.5 : 0) + (view.cards[i]?.chosen?.ringBearer ? 0.5 : 0); };
          const best = [...q.among].sort((a, b) => worth(b) - worth(a))[0];
          set(`Ring-bearer: ${this.nameOf(view, best)}`);
          return [best];
        }
        // Separating objects into two piles (700.3): as even as it can make them, the most valuable first.
        if (/into two piles/i.test(ask)) {
          const pile: string[] = [];
          let diff = 0;
          for (const i of [...q.among].sort((x, y) => val(y) - val(x))) { if (diff <= 0) { pile.push(i); diff += val(i); } else diff -= val(i); }
          set(`first pile: ${pile.map((i) => this.nameOf(view, i)).join(', ')}`);
          return pile;
        }
        // A permanent and a card in its controller's graveyard changing places: the pair that is best for me.
        const trade = this.announced(view, s)?.effects.find((e) => e.kind === 'trade_for_card');
        if (trade?.kind === 'trade_for_card' && q.max === 1 && q.among.every((i) => view.cards[i])) {
          const onField = view.players.some((p) => p.zones.battlefield.includes(q.among[0]));
          const yard = (seat: number) => inYards(trade.b, { view, seat: this.seat }).filter((i) => view.cards[i]?.owner === seat).map(val);
          const worth = (i: string) => {
            const mine = (onField ? ctl(i) : view.cards[i].owner) === this.seat;
            if (!onField) return mine ? val(i) : -val(i);
            const cards = yard(ctl(i) ?? -1);
            return !cards.length ? -99 : mine ? Math.max(...cards) - val(i) : val(i) - Math.min(...cards);
          };
          const to = [...q.among].sort((x, y) => worth(y) - worth(x))[0];
          set(`swap ${this.nameOf(view, to)}`);
          return [to];
        }
        // Players ("target which player?"): itself for something helpful, else the opponent with the lowest life.
        if (q.among.every((a) => /^p\d+$/.test(a))) {
          const helpful = /draw|gain|create|search|untap/i.test(instruction(view, this.seat, s.pending?.text ?? q.text)) && !/opponent/i.test(ask);
          const opps = q.among.filter((a) => a !== `p${this.seat}`);
          // What the effects do to that player decides, when they say it ("target player draws two cards and loses 2 life").
          const about = this.announced(view, s);
          if (about && q.max === 1) {
            const cx = this.uctx(view, about.iid);
            let eff = withX(about.effects, about.x ?? this.pendingX);
            // (More modes than the one it counted on, a kicked spell say: whichever of them asks for a player.)
            if (about.iid && !flat(eff).some((e) => /^target_/.test(String((e as { who?: unknown }).who ?? '')))) eff = [...eff, ...this.spellEffects(view, about.iid).flatMap((e) => (e.kind === 'choose_modes' ? e.modes.flat() : []))];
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
          let out = forced(this.attackers(view, q, chars));
          // "No more than one creature can attack each combat" (508.1c): those that must, then the ones that hit hardest.
          const cap = attackersAllowed(this.ev(view), this.behaviourOf);
          if (out.length > cap) { const must = new Set(q.preset ?? []), hits = combatDamageOf(this.ev(view), this.behaviourOf, chars); out = [...out].sort((a, b) => Number(must.has(b)) - Number(must.has(a)) || hits(b) - hits(a)).slice(0, cap); }
          this.attackedOn = view.turn;
          for (const i of q.among) if (!out.includes(i)) this.note(`home:${i}`, 'attack with', i, this.stayed.get(i) ?? 'worth more at home');
          return out;
        }
        // The ninjutsu it chose: return the attacker it planned to.
        if (/(?:ninjutsu for|sneak) .* return which unblocked attacker/i.test(ask) && this.ninjaBack && q.among.includes(this.ninjaBack)) { set(`return ${this.nameOf(view, this.ninjaBack)} (ninjutsu)`); return [this.ninjaBack]; }
        if (/block with which creatures/i.test(ask)) return forced(this.blockers(view, q, s, chars)).slice(0, blockersAllowed(this.ev(view), this.behaviourOf, this.seat));
        // A creature that may block several: the attacker it was planned for.
        if (/blocks which attackers\?/i.test(ask)) {
          const b = [...this.plannedBlocks].find(([x, a]) => q.text.includes(`: ${publicName(view, x)} blocks `) && q.among.includes(a));
          if (b) { this.plannedBlocks.delete(b[0]); set(`block ${this.nameOf(view, b[1])}`); return [b[1]]; }
        }
        // The target it activated the ability for.
        if (this.aimAt && q.among.includes(this.aimAt) && q.min <= 1 && q.max >= 1) { const to = this.aimAt; this.aimAt = null; set(`target ${this.nameOf(view, to)} (planned)`); return [to]; }
        // A copy: of the best body there; a second legend of its own would only cost it one of the two (704.5j).
        if (/enters as a copy of which/i.test(ask)) {
          const as = (i: string) => val(i) - (view.cards[i]?.commander ? 8 : 0) - (ctl(i) === this.seat && /\bLegendary\b/.test(chars(i)?.typeLine ?? '') ? 100 : 0);
          const top = [...q.among].sort((a, b) => as(b) - as(a))[0];
          const pick = q.min > 0 || as(top) > 0 ? [top] : [];
          set(`copy ${pick.map((i) => this.nameOf(view, i)).join('') || 'nothing'}`);
          return pick;
        }
        const aimed = this.entryAim;
        if (aimed && q.among.includes(aimed) && q.min <= 1 && q.max >= 1) { this.entryAim = null; set(`target ${view.cards[aimed] ? this.nameOf(view, aimed) : s.stack.items.find((x) => x.id === aimed)?.source.name ?? 'it'} (what it was cast for)`); return [aimed]; }
        const harmful = this.slotHarmful(s, view, q.aim);
        // Spells and abilities on the stack: the worst of theirs to counter, never its own.
        const onStack = q.among.flatMap((i) => s.stack.items.filter((x) => x.id === i));
        if (harmful && onStack.length === q.among.length) {
          const b = this.board(view, s, chars);
          const worst = onStack.filter((x) => x.controller !== this.seat).map((x) => ({ x, v: outlook(b, x).threat })).sort((p, r) => r.v - p.v)[0];
          const pick = worst && (worst.v > 0 || q.min > 0) ? worst.x : q.min > 0 ? onStack[0] : null;
          set(`target ${pick?.source.name ?? 'nothing'}`);
          return pick ? [pick.id] : [];
        }
        if (harmful !== null) {
          const theirs = q.among.filter((i) => ctl(i) !== this.seat);
          const ours = q.among.filter((i) => ctl(i) === this.seat);
          // Help goes to an opponent's object only when the question requires a choice.
          const pool = harmful ? (theirs.length ? theirs : ours) : (ours.length ? ours : q.min > 0 ? theirs : []);
          // Known damage: the most valuable target it kills first (a 3-damage spell takes the 3/3, not the 7/7).
          const item = this.announced(view, s);
          const eff = item ? withX(item.effects, item.x ?? this.pendingX) : [];
          // A fight: the pair that is best for me, not my best creature against theirs.
          if (item && q.max === 1 && this.kinds(eff).includes('fight') && q.among.every((i) => this.isCreature(chars, i))) {
            const side = (mine: boolean) => (q.among.some((i) => (ctl(i) === this.seat) === mine) ? q.among.filter((i) => (ctl(i) === this.seat) === mine) : mine ? this.myCreatures(view, chars) : this.opponentsCreatures(view, chars));
            const own = q.among.every((i) => ctl(i) === this.seat);
            const pair = own || q.among.every((i) => ctl(i) !== this.seat) ? this.bestFight(view, chars, side(true), side(false)) : null;
            if (pair && q.min === 0 && pair.score <= 0) { set('no fight: I would lose more than I kill'); return []; }
            if (pair) { set(`${this.nameOf(view, pair.mine)} fights ${this.nameOf(view, pair.theirs)}`); return [own ? pair.mine : pair.theirs]; }
          }
          const dmg = harmful && item ? this.damageAmount(eff) ?? this.damageNow(view, eff, item.iid, item.context) : null;
          // The game before any creature: this damage and what follows it this turn take the rest of a player's life.
          const kill = dmg !== null && q.min <= 1 && q.among.some((i) => /^p\d+$/.test(i) && ctl(i) !== this.seat) ? this.burnLine(view, chars, dmg) : null;
          if (kill && q.among.includes(`p${kill.seat}`)) { set(`target ${view.players[kill.seat]?.name}: what follows finishes them`); return [`p${kill.seat}`]; }
          // Divided among several targets: those it really kills, the rest at a player.
          if (dmg !== null && q.min <= 1 && flat(eff).some((e) => e.kind === 'damage' && e.divided)) {
            const got = divided(dmg, q.max, theirs.filter((i) => view.cards[i] && !this.kw(chars, i, 'indestructible') && !this.warded(view, chars, i, this.available(view))).map((i) => ({ id: i, need: Math.max(1, this.T(chars, i) - (s.overlay.damage?.[i] ?? 0)), worth: this.threat(view, chars, i) })));
            const face = theirs.filter((i) => /^p\d+$/.test(i)).sort((a, b) => (view.players[ctl(a)!]?.life ?? 99) - (view.players[ctl(b)!]?.life ?? 99))[0];
            const pick = [...got.ids, ...(face && got.left > 0 && got.ids.length < q.max ? [face] : [])];
            if (pick.length) { set(`divide it among ${pick.map((i) => (/^p\d+$/.test(i) ? view.players[ctl(i)!]?.name : this.nameOf(view, i))).join(', ')}`); return pick; }
          }
          const killable = (i: string) => dmg !== null && view.cards[i] && this.T(chars, i) - (s.overlay.damage?.[i] ?? 0) <= dmg;
          // "Destroy" does nothing to an indestructible permanent (702.12b): the last choice.
          const destroys = !!item && JSON.stringify(item.effects).includes('"kind":"destroy"');
          // An "if" about the target ("… if its mana value is 2 or less"): the last choice when nothing would happen to it.
          const about = harmful && item ? eff.filter((e) => e.kind === 'if' && polarity(e) === 'harm') : [];
          const spared = (i: string) => about.length > 0 && !!view.cards[i] && !about.some((e) => actsOn(e, i, this.uctx(view, item!.iid)).some((y) => polarity(y) === 'harm'));
          const futile = (i: string) => (harmful && !!item && !!view.cards[i] && this.lifeFor(view, eff, i, item.iid) >= me.life) || ((destroys || dmg !== null) && !!view.cards[i] && this.kw(chars, i, 'indestructible')) || spared(i);
          // Help that lasts the turn goes to a creature that can still attack.
          const forNow = !harmful && flat(eff).some((e) => (e.kind === 'rule' && (e.rule as { action?: string }).action === 'be_blocked') || ((e.kind === 'pump' || e.kind === 'grant') && e.duration === 'end_of_turn'));
          // A token copy of a legendary permanent of its own is one too many (704.5j).
          const copies = !harmful && flat(eff).some((e) => e.kind === 'create_token' && !!e.token.copyOf && !e.token.exceptions?.notLegendary);
          // A land that becomes a 0/0 with counters: an untapped one (it can attack), never one that is a creature of its own size.
          const wakes = !harmful && flat(eff).some((e) => e.kind === 'keyword_action' && e.name === 'earthbend');
          const untaps = !harmful && flat(eff).some((e) => e.kind === 'untap');
          // A land made a creature (earthbend): one that can attack with it.
          const shapes = !harmful && flat(eff).some((e) => (e.kind === 'keyword_action' && /^earthbend$/i.test(e.name)) || (e.kind === 'becomes' && !!e.addTypes?.some((x) => /creature/i.test(x))));
          // A player among the targets ("any target"): when it is lethal, or when no creature would die of it.
          const life = (i: string) => view.players[ctl(i) ?? -1]?.life ?? 99;
          const tv = (i: string) => (/^p\d+$/.test(i) ? (harmful && dmg !== null ? (life(i) <= dmg ? 1000 : 60 - life(i) * 0.1) : 0)
            : harmful && ctl(i) !== this.seat ? this.prey(view, chars, i) + this.targetBonus(view, chars, i) + (item?.iid === this.wayFor?.spell && i === this.wayFor?.at ? 300 : 0) - (destroys || dmg !== null ? this.combatTriggers(view, chars, i).onDeath ?? 0 : 0) + (futile(i) || this.warded(view, chars, i, this.available(view)) ? -200 : killable(i) ? 100 : 0)
            : val(i) + (shapes ? this.asCreature(view, chars, i, eff, s) : 0) + (untaps && view.cards[i]?.tapped ? 100 + 3 * this.manaOf(view, i).next : 0) + (forNow && this.attackReady(view, chars, i) ? 100 : 0) - (copies && ctl(i) === this.seat && /\bLegendary\b/.test(chars(i)?.typeLine ?? '') ? 200 : 0));
          const sorted = [...pool].sort((a, b) => harmful && ctl(a) === this.seat ? val(a) - val(b) : tv(b) - tv(a));
          for (const i of sorted.slice(0, 5)) this.note(`pick:${i}`, 'target', i, spared(i) ? 'it would do nothing to it' : futile(i) ? 'indestructible' : undefined, tv(i));
          // "Each with a different name / mana value": the best of each; help for several cards at once takes them all.
          const like = q.distinct?.of;
          const n = Math.max(q.min, Math.min(q.max, harmful ? 3 : like ? sorted.length : 1, sorted.length));
          // "For each player, up to one permanent that player controls": the best of each controller.
          const apart = !!item && (JSON.stringify(item.effects).includes('"differentControllers":true')
            || item.effects.some((e) => e.kind === 'for_each' && (e.of === 'each_opponent' || e.of === 'each_player') && /"quantifier":"[a-z_]*target","count":1\b.*"controller":"that_player"/.test(JSON.stringify(e.effects))));
          const picks = like ? sorted.filter((i, k) => sorted.findIndex((y) => (like[y] ?? y) === (like[i] ?? i)) === k) : apart ? sorted.filter((i, k) => sorted.findIndex((y) => ctl(y) === ctl(i)) === k) : sorted;
          // "With total mana value 3 or less": the best that fit under it together.
          const cap = q.text.match(/their (mana values|powers) must add up to at most (\d+)/);
          let room = Number(cap?.[2] ?? 0);
          const size = (i: string) => (cap?.[1] === 'powers' ? this.P(chars, i) : defManaValue(view.defs[view.cards[i]?.defId]) ?? 0);
          const under = cap ? picks.filter((i) => size(i) <= room && ((room -= size(i)), true)).slice(0, q.max) : null;
          const pick = harmful && !theirs.length && q.min === 0 ? [] : under ?? picks.slice(0, n);
          set(`target ${pick.map((p) => `${this.nameOf(view, p)}${ctl(p) === this.seat ? ' (mine)' : ''}`).join(', ') || 'none'} — ${harmful ? 'removal' : 'help'}`);
          return pick;
        }
        // Hideaway (702.75a) keeps the card for a free play later: the best one, never a land.
        if (/\bhideaway\b/i.test(ask)) {
          const free = (i: string) => (landCard(view, i) ? -1 : defManaValue(view.defs[view.cards[i]?.defId]) ?? 0);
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
        // What isn't chosen is lost ("…, then sacrifices the rest"): the best that may be kept.
        if (q.keep) {
          const best = [...q.among].sort((a, b) => val(b) - val(a));
          const pick = q.total ? pickWithinTotal(best, q.total, q.max, (i) => Math.max(0.01, val(i))) : best.slice(0, q.max);
          set(`keep ${pick.map((p) => this.nameOf(view, p)).join(', ') || 'none'}`);
          return pick;
        }
        // Creatures tapped as a price: those that do least untapped (can't attack anyway, then the least valuable).
        // (An ability that taps "two untapped creatures you control" as it resolves only asks which ones.)
        if ((/\btap\b/i.test(ask) || (/\buntapped\b/i.test(ask) && this.resolvingKinds(s).includes('tap'))) && q.among.every((i) => ctl(i) === this.seat)) {
          const use = (i: string) => val(i) + (view.activeSeat === this.seat && view.step !== 'main2' && this.attackReady(view, chars, i) ? 10 : 0);
          const least = [...q.among].sort((a, b) => use(a) - use(b));
          const pick = q.total ? pickWithinTotal(least, q.total, q.max, use) : least.slice(0, Math.max(q.min, Math.min(1, q.max)));
          set(`tap ${pick.map((p) => this.nameOf(view, p)).join(', ')}`);
          return pick;
        }
        // Costs and "you choose" lists: give up the least, take the most.
        const losing = /sacrifice|discard|exile|destroy|put .* bottom|return .* to .* hand/i.test(ask);
        // The creature it planned to give up to a Birthing Pod-style ability: that one.
        if (losing && this.podSac && q.among.includes(this.podSac) && q.min <= 1 && q.max >= 1 && /sacrific|discard/i.test(ask)) {
          const pick = this.podSac;
          this.podSac = null;
          set(`give up ${this.nameOf(view, pick)} (planned)`);
          return [pick];
        }
        // A spell whose damage counts what it costs, and that is the game: the one that does the most.
        if (losing && s.pending?.kind === 'replay' && s.pending.action.kind === 'cast' && q.min <= 1) {
          const from = s.pending.action.iid, does = this.spellEffects(view, from), fed = this.bestVictim(view, from, does);
          if (fed && q.among.includes(fed.iid) && this.finishes(view, does, from) !== null) { set(`give up ${this.nameOf(view, fed.iid)}: it is lethal`); return [fed.iid]; }
        }
        // A discard keeps what it needs: lands while it is short of them, spells it can cast soon (PC-30).
        const discarding = losing && /discard|exile/i.test(ask) && q.among.every((i) => me.zones.hand.includes(i));
        const lands = me.zones.battlefield.filter((i) => landCard(view, i)).length;
        const landsInHand = me.zones.hand.filter((i) => landCard(view, i)).length;
        const keepWorth = (i: string) => {
          const d = view.defs[view.cards[i]?.defId];
          if (landCard(view, i)) return lands + landsInHand <= 5 ? 20 : lands >= 7 ? 0 : 4;
          const mv = defManaValue(d) ?? 0;
          return (mv <= lands + 1 ? 6 + mv : 2 - (mv - lands) * 0.1) + (this.plan ? keepLean(this.plan, d?.name ?? '', this.sight(view)) : 0);
        };
        // (Given up on the battlefield: one the plan would rather see dead goes first, a card found or taken is one it wants.)
        const plain = (i: string) => {
          const c = view.cards[i];
          // (One it loses as the turn ends whatever it does is given up first, the best of them.)
          if (losing && c && /sacrifice/i.test(ask) && me.zones.battlefield.includes(i) && leaving(this.uctx(view, null), i)) return -5 - 0.01 * val(i);
          if (losing && c && landCard(view, i) && me.zones.battlefield.includes(i) && /sacrifice|return .* to .* hand/i.test(ask)) return landLoss(i);
          if (!this.plan || !c || /^p\d+$/.test(i)) return val(i);
          if (!losing) return val(i) + findWorth(this.plan, this.cardName(view, i), this.sight(view), 'hand') * 0.5;
          const dies = /sacrifice|destroy/i.test(ask) && me.zones.battlefield.includes(i) && !c.commander && gladToDie(this.plan, { name: this.cardName(view, i), token: !!c.isToken, creature: this.isCreature(chars, i) }, this.sight(view).out);
          return val(i) * (dies ? 0.3 : 1);
        };
        // A land given up: the mana and the colours it alone gives, more the fewer there are; one tapped already goes first.
        const landLoss = (i: string) => {
          const mana = this.manaOf(view, i).next;
          const makes = (x: string) => new Set<string>(landCard(view, x) || this.manaOf(view, x).next ? handCard(view.defs[view.cards[x].defId], this.bOf(view, x) ?? null, [], []).makes.filter((k) => k !== 'C') : []);
          const others = new Set(me.zones.battlefield.filter((x) => x !== i && !q.among.every((y) => y === x)).flatMap((x) => (view.cards[x] ? [...makes(x)] : [])));
          const alone = [...makes(i)].filter((k) => !others.has(k)).length;
          return (/sacrifice/i.test(ask) || view.cards[i].owner !== this.seat /* (returned: to its owner's hand, for good) */ ? this.landKeep(view, this.seat) + 3 * Math.max(0, mana - 1) : mana) + 2 * alone + 0.1 * makes(i).size - (view.cards[i].tapped ? 0.5 : 0) + (this.isCreature(chars, i) ? val(i) * 0.3 : 0);
        };
        // Put onto the battlefield from the hand: what does most on this board, not the biggest.
        const arrives = !losing && q.among.every((i) => me.zones.hand.includes(i)) && /onto the battlefield/i.test(ask);
        const worth = discarding ? keepWorth : arrives ? (i: string) => (landCard(view, i) ? 0 : this.arrival(view, i)) : plain;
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
        // "Choose a creature. Destroy it" with theirs among them: theirs, the best one.
        const enemy = losing && /destroy|exile/i.test(ask) && !/\byour\b|you control/i.test(ask) ? q.among.filter((i) => view.cards[i] && ctl(i) !== this.seat && view.players.some((p) => p.zones.battlefield.includes(i))) : [];
        if (enemy.length) {
          const pick = enemy.sort((a, b) => this.prey(view, chars, b) - this.prey(view, chars, a)).slice(0, Math.max(1, Math.min(q.max, enemy.length)));
          while (pick.length < q.min) { const more = sorted.find((i) => !pick.includes(i)); if (!more) break; pick.push(more); }
          set(`choose ${pick.map((p) => this.nameOf(view, p)).join(', ')} (theirs)`);
          return pick;
        }
        // Cards that go back on top of the library: the least of them chosen for it, the best of those left on top.
        const goesBack = !losing && q.among.every((i) => me.zones.hand.includes(i) || me.zones.library.includes(i)) && (() => {
          const p = s.pending;
          const it = p?.kind === 'resolve' ? s.stack.items.find((x) => x.id === p.itemId) : undefined;
          return !!it && /"chosen_this_way".*"to":"library_top"/.test(JSON.stringify(it.effects));
        })();
        if (goesBack) {
          const pick = [...sorted].reverse().slice(0, q.max);
          set(`put back ${pick.map((p) => this.nameOf(view, p)).join(', ')}`);
          return pick;
        }
        const n = losing ? q.min : Math.max(q.min, q.max === Infinity ? q.among.length : Math.min(q.max, q.among.length));
        const pick = sorted.slice(0, n);
        set(`${losing ? 'give up' : 'choose'} ${pick.map((p) => this.nameOf(view, p)).join(', ') || 'none'}`);
        return pick;
      }
    }
  }

  /** The kinds of effect in the spell or ability resolving now. */
  private resolvingKinds(s: RulesSnapshot): string[] {
    const p = s.pending;
    const item = p?.kind === 'resolve' ? s.stack.items.find((i) => i.id === p.itemId) : undefined;
    return item ? this.kinds(item.effects) : [];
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
    // Two piles (700.3): the one worth less when it is lost, else the one worth more.
    if (q.piles?.length === 2) {
      const [a, b] = q.piles.map((p) => p.reduce((n, i) => n + Math.max(0.1, this.value(view, chars, i)), 0));
      const lost = /sacrifice|destroy|discard|exile|mill/i.test(text);
      this.lastWhy = `pile worth ${a.toFixed(1)} or ${b.toFixed(1)}${lost ? ', lost' : ''}`;
      return (lost ? a <= b : a >= b) ? 0 : 1;
    }
    if (/attack whom|attacks whom/i.test(text)) {
      // Those sent at a battle of mine (`siegePlan`).
      const besieger = [...this.attackBattle].find(([i]) => q.text.includes(`: ${publicName(view, i)} attacks whom`));
      if (besieger) {
        this.attackBattle.delete(besieger[0]);
        const k = q.options.findIndex((o) => o.startsWith(`${publicName(view, besieger[1])} (`));
        if (k >= 0) { this.lastWhy = `${this.nameOf(view, besieger[0])}: attack ${this.nameOf(view, besieger[1])}`; return k; }
      }
      if (this.attackSplit.size || this.attackBattle.size) {
        const split = q.options.findIndex((o) => /Split/.test(o));
        if (split >= 0) { this.lastWhy = 'attack more than one player'; return split; }
        const who = [...this.attackSplit].find(([i]) => q.text.includes(`: ${publicName(view, i)} attacks whom`)) ?? null;
        const at = who ? view.players[who[1]]?.name : undefined;
        const k = at === undefined ? -1 : q.options.findIndex((o) => o.endsWith(at));
        if (who) this.attackSplit.delete(who[0]);
        if (k >= 0) { this.lastWhy = `${this.nameOf(view, who![0])}: attack ${at}`; return k; }
      }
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
      // (The question names the public names: a face-down blocker is "Face-down creature 1".)
      // The options are the legal attackers in the engine's own order (askBlockers): by place, since several of them may
      // share a name; by name only when the two lists don't agree. (With one legal attacker nothing was asked.)
      const ev = this.memoFor(view).ev;
      const legalOf = (b: string): string[] => {
        const legal = blockChoices(ev, this.behaviourOf, this.seat, chars).get(b) ?? [], bound = mustBlockAttacker(ev, this.behaviourOf, b, chars);
        return bound && legal.includes(bound) ? [bound, ...legal.filter((x) => x !== bound)] : legal;
      };
      const named = [...this.plannedBlocks.keys()].filter((b) => q.text.includes(`: ${publicName(view, b)} blocks `));
      const blocker = named.find((b) => legalOf(b).length === q.options.length) ?? named[0];
      const want = blocker ? this.plannedBlocks.get(blocker) : undefined;
      const wantName = want ? publicName(view, want) : '';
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
      // (One coming straight from the library isn't shown to it yet: haste when nobody over there can block.)
      const open = !iid && view.activeSeat === this.seat && view.step === 'main1' && view.players.some((p) => p.seat !== this.seat && !p.lost && !this.opponentsCreatures(view, chars).some((i) => view.cards[i].controller === p.seat && !view.cards[i].tapped));
      const go = open || (!!iid && !this.hasteOnEntry(view, iid) && this.wouldAttack(view, chars, iid) !== null);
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
    // Mana left floating (118.3a): the usual order keeps what pays for the most. Mana to add: the colour most of the cards in hand are.
    if (/ — keep which mana floating\?$/.test(text)) { this.lastWhy = `keeps ${q.options[0]}`; return 0; }
    if (/ — add which mana\?$/.test(text)) {
      const mine = view.players[this.seat].zones.hand.flatMap((i) => view.defs[view.cards[i]?.defId]?.colors ?? []);
      const k = q.options.map((o, i) => ({ i, n: mine.filter((c) => o.includes(`{${c}}`)).length })).sort((a, b) => b.n - a.n)[0]?.i ?? 0;
      this.lastWhy = `adds ${q.options[k]} (most of the cards in hand)`;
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
      const of = (i: string) => (view.defs[view.cards[i]?.defId]?.typeLine ?? '').split(' // ')[0].split(' — ')[1]?.split(' ') ?? [];
      const board = this.myCreatures(view, chars).flatMap((i) => (chars(i)?.typeLine ?? '').split(' — ')[1]?.split(' ') ?? []);
      // (With none there yet: its commander, and the creature cards in its hand.)
      const types = board.length ? board : [...view.players[this.seat].zones.command.flatMap((i) => [...of(i), ...of(i)]), ...view.players[this.seat].zones.hand.flatMap(of)];
      const k = q.options.map((o, i) => ({ i, n: types.filter((t) => t === o).length })).sort((a, b) => b.n - a.n)[0];
      if (k && k.n > 0) { this.lastWhy = `creature type ${q.options[k.i]} (most of my creatures)`; return k.i; }
    }
    // A card name to search an opponent's cards for: the best nonland card of theirs it can see.
    const wanted = snapOf(view)?.stack.items.at(-1);
    if (/card name/i.test(text) && wanted && flat(wanted.effects as Effect[]).some((e) => e.kind === 'search_player')) {
      const at = wanted.targets && Object.values(wanted.targets).flat().find((t) => 'seat' in t);
      const seats = at && 'seat' in at ? [at.seat] : view.players.filter((p) => p.seat !== this.seat).map((p) => p.seat);
      const seen = Object.values(view.cards).filter((c) => seats.includes(c.owner) && !c.isToken && !c.faceDown && !landCard(view, c.iid)).map((c) => ({ name: this.cardName(view, c.iid).split(' // ')[0], n: this.value(view, chars, c.iid) })).sort((a, b) => b.n - a.n);
      const k = seen.map((x) => q.options.indexOf(x.name)).find((x) => x >= 0);
      if (k !== undefined) { this.lastWhy = `name ${q.options[k]}`; return k; }
    }
    // "Create a Food token or a Treasure token": the one that brings more.
    const asked = snapOf(view)?.pending;
    const item = asked?.kind === 'resolve' ? snapOf(view)!.stack.items.find((i) => i.id === asked.itemId) : undefined;
    const one = item && flat(item.effects).find((e): e is Extract<Effect, { kind: 'choose_one' }> => e.kind === 'choose_one' && e.options.length === q.options.length);
    if (one) {
      const cx = this.wctx(view, item!.source.iid);
      const life = view.players[this.seat].life;
      const best = one.options.map((o, i) => ({ i, n: worthOf(o, cx) + flat(o).reduce((n, e) => n + (e.kind === 'create_token' ? tokenWorth(e.token, life) : 0), 0) })).sort((a, b) => b.n - a.n || a.i - b.i)[0];
      this.lastWhy = `option "${q.options[best.i]}" (worth more)`;
      return best.i;
    }
    const k = this.weights.randomness > 0 && q.options.length > 1 && this.rng() < this.weights.randomness ? Math.floor(this.rng() * q.options.length) : 0;
    this.lastWhy = `option "${q.options[k]}"`;
    return k;
  }

  // ── The turn: what to spend the mana on (turn.ts) ──

  /** What each removal spell weighed in this decision would hit: the target when it has one, its worth, and the spell's grade. */
  private aims2 = new Map<string, { at: string | null; worth: number; grade: number; /** All it could remove. */ reach?: string[] }>();
  /** The blocker a spell was cast to take out of the way of a lethal attack. */
  private wayFor: { spell: string; at: string } | null = null;
  /** How often this turn it said yes to the same permanent's "you may". */
  private agreed = { turn: -1, by: new Map<string, number>() };
  /** A land about to be played, and the mana it gives (what is cast before it is being weighed). */
  private landNext: { mana: number; enter?: number } | null = null;

  /** The mana a permanent (or a card in hand, once in play) makes each turn, what it costs to use taken off; `now`: this turn as well. */
  private manaOf(view: TableState, iid: string): { now: number; next: number } {
    const m = (this.memoFor(view).manaOf ??= new Map());
    const hit = m.get(iid);
    if (hit) return hit;
    let next = 0, once = 0;
    const abilities = this.bOf(view, iid)?.faces[view.cards[iid]?.faceIndex ?? 0]?.abilities ?? [];
    for (const a of abilities) {
      if (a.kind !== 'activated' || !a.isManaAbility) continue;
      let makes = 0;
      try { makes = poolTotal(abilityMana(this.ev(view), this.behaviourOf, view.cards[iid]?.controller ?? this.seat, iid, a.effects) ?? {}); } catch { /* not known */ }
      const n = Math.max(0, makes - a.costs.reduce((k, x) => k + (x.kind === 'mana' ? costTotal(parseCost(x.mana)) : 0), 0));
      if (a.costs.some((x) => x.kind === 'sacrifice' || x.kind === 'exile')) { if (a.costs.every((x) => x.kind !== 'sacrifice' || x.what.quantifier === 'this')) once = Math.max(once, n); } else next = Math.max(next, n);
    }
    const line = frontType(view.defs[view.cards[iid]?.defId]?.typeLine);
    const waits = (/\bCreature\b/.test(line) && !abilities.some((a) => a.kind === 'keyword' && /^haste$/i.test(a.name))) || (next > 0 && this.landInfo(view, iid).tapped);
    const out = { now: waits ? 0 : Math.max(next, once), next };
    m.set(iid, out);
    return out;
  }

  /** Its permanents whose mana counts creatures like this card (Priest of Titania and an Elf), and whether they can be tapped now. */
  private swelling(view: TableState, iid: string): { iid: string; now: boolean }[] {
    const m = this.memoFor(view);
    m.counting ??= this.mineOf(view).flatMap((src) => (view.cards[src].faceDown ? [] : this.now(view, src)?.faces[view.cards[src].faceIndex ?? 0]?.abilities ?? []).flatMap((a) => {
      if (a.kind !== 'activated' || !a.isManaAbility) return [];
      const of = a.effects.flatMap((e) => (e.kind === 'add_mana' ? [(e.amount as { countOf?: ObjectSpec } | undefined)?.countOf] : [])).find((x) => !!x && x.quantifier === 'each' && (!x.zone || x.zone === 'battlefield') && x.controller !== 'opponent' && !!(x.subtypes?.length || x.types?.includes('creature' as never)));
      return of ? [{ iid: src, of }] : [];
    }));
    if (!m.counting.length) return [];
    const ready = new Set(this.manaSources(view).map((x) => x.iid));
    return m.counting.filter((x) => this.spellFits(view, iid, { ...x.of, zone: undefined } as ObjectSpec)).map((x) => ({ iid: x.iid, now: ready.has(x.iid) && !this.keepBack.has(x.iid) }));
  }

  /** Mana it can spend now: its sources and the pool, less what it keeps back. */
  private freeMana(view: TableState): number {
    const kept = this.keepBack.size ? this.manaSources(view).filter((x) => this.keepBack.has(x.iid)).reduce((n, x) => n + poolTotal(x.makes), 0) : 0;
    return Math.max(0, this.available(view) - kept);
  }

  /** The mana a cast costs, as the engine counts it (tax and changes included). */
  private costOf(view: TableState, c: Cand, free: boolean): number {
    if (free) return 0;
    if (c.faceDown) return 3;
    if (c.alt && c.alt.alt !== 'blitz') return costTotal(parseCost(c.alt.mana));
    const sc = spellCost(this.ev(view), this.behaviourOf, this.seat, c.iid, c.x ?? 0, c.alt ?? null);
    return sc ? costTotal(sc.parts) : 0;
  }

  /** About what a card it can't pay for yet is worth, on findCast's scale. */
  private roughly(view: TableState, iid: string, landCount: number): number {
    const def = view.defs[view.cards[iid]?.defId];
    const w = this.weights;
    const body = /\bCreature\b/.test(frontType(def?.typeLine)) ? ((Number(def?.power) || 0) + (Number(def?.toughness) || 0)) * w.body : 0;
    const mana = landCount < w.rampUntil && (this.manaOf(view, iid).next > 0 || this.findsLand(this.spellEffects(view, iid))) ? w.ramp : 0;
    return (defManaValue(def) ?? 0) * w.manaValue + (view.cards[iid]?.commander ? w.commander : 0) + body + mana + 0.5 * this.engine(view, iid) + this.comboBonus(view, iid);
  }

  /** A card as the planner sees it: its cost and worth, the mana it makes or saves, what it gets from what follows it. */
  private playOf(view: TableState, iid: string, worth: number, cost: number, others: string[], short = false, way?: string): TurnPlay {
    const def = view.defs[view.cards[iid]?.defId];
    const line = frontType(def?.typeLine);
    const permanent = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(line);
    const abilities = this.bOf(view, iid)?.faces[0]?.abilities ?? [];
    const p: TurnPlay = { id: iid, cost, worth: Math.max(0.5, worth), spell: true, creature: /\bCreature\b/.test(line), short };
    if (permanent) {
      const m = this.manaOf(view, iid);
      if (m.now) p.mana = m.now;
      if (m.next) p.ramp = m.next;
      // One more creature for what makes mana by counting them (Priest of Titania): mana now, if that isn't tapped yet.
      if (p.creature) for (const src of this.swelling(view, iid)) { p.ramp = (p.ramp ?? 0) + 1; if (src.now) p.mana = (p.mana ?? 0) + 1; }
    }
    // A sweeper that takes creatures of mine too.
    if (this.sweeps(way === 'overload' ? overloaded(this.spellEffects(view, iid)) : permanent ? this.entersEffects(view, iid) : this.spellEffects(view, iid)).some((e) => { const w = ((e as { to?: unknown }).to ?? (e as { what?: unknown }).what) as ObjectSpec; return typeof w === 'object' && w.controller !== 'opponent' && w.notController !== 'you' && (!w.types?.length || w.types.includes('creature' as never)); })) p.clears = !permanent;
    for (const e of flat(unkicked(permanent ? this.entersEffects(view, iid) : this.spellEffects(view, iid)))) {
      if (e.kind !== 'search_library' || e.to !== 'battlefield' || !this.findsLand(e)) continue;
      const n = typeof e.what.count === 'number' ? e.what.count : 1;
      p.ramp = (p.ramp ?? 0) + n;
      if (!e.tapped) p.mana = (p.mana ?? 0) + n;
    }
    // "… for each Elf you control": the creatures it could cast first count too.
    for (const e of flat(permanent ? this.entersEffects(view, iid) : this.spellEffects(view, iid))) {
      const n = (e as { amount?: unknown; power?: unknown }).amount ?? (e as { power?: unknown }).power;
      const of = (n as { countOf?: ObjectSpec } | undefined)?.countOf;
      if (!of || of.controller !== 'you' || (of.zone && of.zone !== 'battlefield') || !(of.subtypes?.length || of.types?.includes('creature' as never)) || Object.keys(of).some((k) => !['quantifier', 'controller', 'types', 'subtypes', 'zone'].includes(k))) continue;
      const ids = others.filter((i) => i !== iid && /\bCreature\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine)) && this.spellFits(view, i, { quantifier: 'a', types: of.types, subtypes: of.subtypes } as ObjectSpec));
      const each = Math.max(0.5, Math.min(3, effectsWorth([{ ...e, ...('amount' in e ? { amount: 1 } : { power: 1, toughness: 1 }) } as Effect])));
      if (ids.length) p.grows = { ids, worth: each };
    }
    // A card put on top of the library, and something that will draw it this very turn.
    if (this.spellEffects(view, iid).some((e) => e.kind === 'search_library' && e.to === 'library_top') && this.mineOf(view).some((src) => (view.cards[src].faceDown ? [] : this.now(view, src)?.faces[view.cards[src].faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'triggered'
      && ((a.event.on === 'cast' && a.event.who !== 'opponent') || (a.event.on === 'enters' && a.event.what.quantifier !== 'this' && a.event.what.controller !== 'opponent')) && flat(a.effects).some((e) => e.kind === 'draw' && (e.who ?? 'you') === 'you')
      && others.some((i) => i !== iid && this.spellFits(view, i, (a.event as { what: ObjectSpec }).what))))) p.leads = true;
    // A card searched for that the rest of the mana can cast: the search before anything else takes that mana.
    if (!permanent && this.available(view) >= cost + 2 && flat(this.spellEffects(view, iid)).some((e) => e.kind === 'search_library' && e.to === 'hand' && (e.who ?? 'you') === 'you') && !this.findsLand(this.spellEffects(view, iid))) p.leads = true;
    for (const a of permanent ? abilities : []) {
      if (a.kind === 'static' && !a.condition && a.effect.kind === 'extra_land' && a.effect.who === 'you' && view.players[this.seat].zones.hand.filter((i) => landCard(view, i)).length > 1) p.ramp = (p.ramp ?? 0) + 1;
      if (a.kind === 'static' && !a.condition && a.effect.kind === 'cost_change' && a.effect.who !== 'opponent' && a.effect.delta.startsWith('-')) {
        const by = costTotal(parseCost(a.effect.delta.slice(1)));
        const what = a.effect.what;
        // (Only one way of casting made cheaper, blitz: only what may be cast that way.)
        const only = a.effect.onlyAlt;
        const ids = others.filter((i) => i !== iid && this.spellFits(view, i, what) && (only !== 'blitz' || (/\bCreature\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine)) && !view.cards[i].commander)));
        if (by && ids.length) p.cuts = { ids, by };
      }
      if (a.kind === 'triggered') for (const ev of a.event.on === 'any_of' ? a.event.events : [a.event]) {
        const on = ev.on === 'landfall' && ev.who !== 'opponent' ? 'land' as const
          : ev.on === 'enters' && ev.what.quantifier !== 'this' && ev.what.controller !== 'opponent' && (ev.what.types ?? []).includes('creature' as never) ? 'creature' as const
          : ev.on === 'enters' && ev.what.controller === 'you' && (ev.what.types ?? []).includes('land' as never) ? 'land' as const
          : ev.on === 'cast' && ev.who !== 'opponent' && !ev.nth && ev.what.types?.length === 1 && String(ev.what.types[0]) === 'creature' && !ev.what.subtypes?.length ? 'creature' as const
          : ev.on === 'cast' && ev.who !== 'opponent' && !ev.nth && !ev.what.types?.length && !ev.what.subtypes?.length ? 'spell' as const : null;
        if (!on) continue;
        const made = flat(a.effects).reduce((n, e) => n + (e.kind === 'add_mana' ? (typeof e.amount === 'number' ? e.amount : Math.max(1, e.produces.length)) : 0), 0);
        const brings = Math.max(0, Math.min(6, effectsWorth(a.effects.filter((e) => e.kind !== 'add_mana'))));
        if (made || brings) p.feeds = { on, worth: brings, mana: made };
      }
    }
    return p;
  }

  /** Does a "… spells you cast cost less" describe this card? (Only descriptions by colour and type; anything else: no.) */
  private spellFits(view: TableState, iid: string, what: ObjectSpec): boolean {
    const def = view.defs[view.cards[iid]?.defId];
    if (!def || Object.keys(what).some((k) => (what as unknown as Record<string, unknown>)[k] !== undefined && !['quantifier', 'noun', 'colors', 'types', 'anyTypes', 'subtypes', 'controller', 'hasKeyword'].includes(k))) return false;
    if (what.hasKeyword && !(this.bOf(view, iid)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'keyword' && a.name.toLowerCase() === String(what.hasKeyword).toLowerCase())) return false;
    const LETTER: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    const line = (def.typeLine ?? '').split(' // ')[0].toLowerCase();
    const has = (t: string) => new RegExp(`\\b${t.toLowerCase()}\\b`).test(line);
    return (!what.colors?.length || (what.colors as string[]).some((c) => (def.colors ?? []).includes(LETTER[c.toLowerCase()] ?? c)))
      && (what.types ?? []).every((t) => has(String(t))) && (!what.anyTypes?.length || what.anyTypes.some((t) => has(String(t)))) && (!what.subtypes?.length || what.subtypes.some((t) => has(String(t))));
  }

  /** The mana it will have next turn from what is in play, a land in hand counted when it has one to play then. */
  private nextMana(view: TableState): number {
    const me = view.players[this.seat];
    const lands = me.zones.hand.filter((i) => landCard(view, i)).length - (this.landNext ? 1 : 0);
    return view.players.flatMap((p) => p.zones.battlefield).reduce((n, i) => n + (view.cards[i]?.controller === this.seat && !view.cards[i].faceDown ? this.manaOf(view, i).next : 0), 0) + (this.landNext ? 1 : 0) + (lands > 0 ? 1 : 0);
  }

  /** Instants in its hand worth keeping mana for: a counterspell, a spell that saves its board. Worth what they would save. */
  private keepers(view: TableState, chars: CharsOf): TurnPlay[] {
    const me = view.players[this.seat];
    const nonland = (of: (seat: SeatId) => boolean) => view.players.flatMap((p) => p.zones.battlefield).filter((i) => view.cards[i] && of(view.cards[i].controller) && !landCard(view, i)).reduce((n, i) => n + this.threat(view, chars, i), 0);
    let mine = -1, theirs = 0, able = 0;
    return me.zones.hand.flatMap((iid): TurnPlay[] => {
      const def = view.defs[view.cards[iid]?.defId];
      // (A creature with flash that counters something as it enters is one of them too.)
      const flashes = !!def && /\bCreature\b/.test(frontType(def.typeLine)) && goodFor(this.entersEffects(view, iid)).has('counter') && hasFlash(this.ev(view), this.behaviourOf, this.seat, iid);
      if (!def || !(flashes || /\bInstant\b/.test(frontType(def.typeLine)))) return [];
      const raw = flashes ? this.entersEffects(view, iid) : this.spellEffects(view, iid);
      if (!raw.length || hasUnread(raw)) return [];
      const inside = flashes ? [] : flat(raw);
      const counters = flashes || inside.some((e) => e.kind === 'counter_spell');
      const saves = !counters && inside.some((e) => (e.kind === 'grant' && e.what.controller === 'you' && ALL_OF.test(e.what.quantifier) && e.keywords.some((k) => /hexproof|indestructible/i.test(k))) || (e.kind === 'phase_out' && e.what.controller === 'you' && ALL_OF.test(e.what.quantifier)));
      const fog = inside.some((e) => (e.kind === 'prevent_damage' && e.amount === 'all' && !e.from) || (e.kind === 'grant_player' && e.keywords.some((k) => /protection/i.test(k))));
      // One creature shielded ("target creature you control gains hexproof"): worth something once there is one that matters.
      const shield = !counters && !saves && !fog && inside.some((e) => (e.kind === 'grant' && e.keywords.some((k) => /hexproof|indestructible|protection|shroud/i.test(k))) || e.kind === 'phase_out') && inside.some((e) => { const x = (e as { what?: ObjectSpec }).what; return !!x && /target/.test(x.quantifier ?? '') && x.controller === 'you'; });
      if (!counters && !saves && !fog && !shield) return [];
      const pay = this.payFor(view, iid);
      if (pay === null || pay === 'none' || this.altsOf(view, iid).some((a) => !a.costs.length && !costTotal(parseCost(a.mana)))) return []; // (one that costs nothing needs no mana kept)
      if (mine < 0) {
        mine = nonland((s) => s === this.seat); theirs = nonland((s) => s !== this.seat);
        // What the others could do with their mana and cards on their own turn.
        able = Math.max(0, ...view.players.filter((p) => p.seat !== this.seat && !p.lost).map((p) => (p.zones.hand.length ? Math.min(1, p.zones.battlefield.filter((i) => view.cards[i] && this.manaOf(view, i).next > 0).length / 4) : 0.2)));
      }
      if (fog) { const w = this.inDanger(view, chars) ? 15 : 0; if (w || !saves) return w ? [{ id: iid, cost: this.costOf(view, { iid, score: 0, why: '' }, false), worth: w, hold: true }] : []; }
      if (shield) {
        const best = Math.max(0, ...this.myCreatures(view, chars).map((i) => this.threat(view, chars, i)));
        return best >= 10 ? [{ id: iid, cost: this.costOf(view, { iid, score: 0, why: '' }, false), worth: able * Math.min(3, 0.15 * best), hold: true }] : [];
      }
      const ahead = mine >= theirs ? 1 : 0.5;
      // A counterspell for some things only ("that targets a permanent you control") finds one less often; a shield for the
      // whole board waits for a sweeper that may not be in their deck.
      const winning = mine >= 20 && mine >= 2 * theirs;
      const narrow = counters && !flashes && inside.some((e) => e.kind === 'counter_spell' && /"(targets|targeting)"/.test(JSON.stringify(e.what ?? {})));
      const worth = able * ahead * (counters ? Math.min(10, 1 + 0.15 * mine) * (narrow ? 0.5 : 1) : winning ? Math.min(10, 0.15 * mine) : Math.min(6, 0.1 * mine));
      return [{ id: iid, cost: this.costOf(view, { iid, score: 0, why: '' }, false), worth, hold: true, ...(winning && !narrow ? { firm: true } : {}) }];
    });
  }

  /**
   * The spell to cast first, of the set that makes the most of this turn's mana with the next one's in mind (turn.ts):
   * the spells it can cast, those it could after the land or a rock, the abilities it would use, the mana worth keeping
   * for an instant. Null: the mana is better kept, or used for abilities.
   */
  private choose(view: TableState, s: RulesSnapshot, chars: CharsOf, cands: Cand[], short: Cand[], freeGrant: Set<string>): Cand | null {
    if (!cands.length) { if (!this.landNext) this.reserveFor(view, [...this.keepers(view, chars), ...this.waiting].filter((k) => k.worth >= 1).sort((p, r) => r.worth - p.worth)[0]?.id); return null; }
    const others = [...cands, ...short].map((c) => c.iid);
    const plays = cands.map((c) => this.playOf(view, c.iid, c.score, this.costOf(view, c, freeGrant.has(c.iid)), others, false, c.alt?.alt));
    for (const c of short) plays.push(this.playOf(view, c.iid, c.score, this.costOf(view, c, false), others, true));
    const keep = [...this.keepers(view, chars), ...this.waiting];
    const list: { key: string; iid: string; worth: number; mana: number; ramp?: number }[] = [];
    if (!this.landNext && !this.spellsOnly) this.activations(view, s, chars, undefined, false, undefined, list);
    for (const a of list) if (a.mana > 0) plays.push({ id: a.key, cost: a.mana, worth: 0.4 * Math.min(10, a.worth), later: false, ...(a.ramp ? { ramp: a.ramp } : {}) }); // (it can be used next turn as well: a spell comes first)
    const plans = turnPlans({ plays: [...plays, ...keep], mana: this.freeMana(view), next: this.nextMana(view), land: this.landNext, busy: this.castTurn === view.turn });
    const byId = new Map(cands.map((c) => [c.iid, c]));
    // (A card castable face down now and too dear face up: the one it can cast.)
    const all2 = new Map([...short, ...cands].map((c) => [c.iid, c]));
    const costs = new Map([...plays].reverse().map((p) => [p.id, p]));
    let tries = 0;
    for (const plan of plans) {
      // All of it together has to be payable in the right colours (mana made on the way isn't known by colour: the first spell only).
      const casts = plan.order.filter((id) => byId.has(id));
      if (!this.landNext) {
        const all = plan.order.filter((id) => all2.has(id));
        // What makes mana or cuts costs on the way counts as any colour; the rest of it has to come from what is there.
        // (Only what comes before the first it can't pay for: a card's own mana doesn't cast it.)
        const at = plan.order.findIndex((id) => costs.get(id)?.short);
        if (at === 0) continue;
        const made = (at < 0 ? plan.order : plan.order.slice(0, at)).reduce((n, id) => { const p = costs.get(id); return n + (p?.mana ?? 0) + (p?.feeds?.mana ? p.feeds.mana * plan.order.length : 0); }, 0);
        const saved = (at < 0 ? plan.order : plan.order.slice(0, at)).reduce((n, id) => { const p = costs.get(id); return n + (p?.cuts ? p.cuts.by * p.cuts.ids.filter((i) => plan.order.includes(i)).length : 0); }, 0);
        if (!made && !saved && all.some((id) => costs.get(id)?.short)) continue; // (nothing in it gives the colour that is missing)
        if (tries < 12 && all.length + plan.hold.length > 1) { tries++; if (!this.payTogether(view, [...all, ...plan.hold], all2, freeGrant, made, saved)) continue; }
      }
      const waits = this.afterAttack(view, chars, plays, keep, plan.order, all2, freeGrant);
      if (waits) {
        for (const id of plan.order) if (byId.has(id)) this.note(`cast:${id}`, 'cast', id, waits, byId.get(id)!.score);
        this.reserved = { mana: this.freeMana(view), cards: [], sources: this.manaSources(view).map((x) => x.iid), why: waits };
        return null;
      }
      this.reserveFor(view, plan.hold[0]);
      const first = plan.order[0];
      if (first === 'land') return null;
      if (!first || !casts.length) {
        const held = this.reserved, uses = plan.order[0];
        for (const c of cands) this.note(`cast:${c.iid}`, 'cast', c.iid, held ? held.why : uses ? FOR_ABILITY : 'waits', c.score);
        if (casts.length) return byId.get(casts[0])!;
        return null;
      }
      const c = byId.get(first) ?? byId.get(casts[0])!;
      const rest = plan.order.filter((id) => id !== c.iid && id !== 'land' && byId.has(id));
      this.following = []; this.easier.clear();
      // What each of the others still needs once those before it have made their mana or their saving.
      let made = costs.get(c.iid)?.mana ?? 0;
      const before = [c.iid];
      for (const id of plan.order) {
        const y = all2.get(id), p = costs.get(id);
        if (!y || !p || id === c.iid) continue;
        const cut = before.reduce((n, i) => { const k = costs.get(i)?.cuts; return n + (k?.ids.includes(id) ? k.by : 0); }, 0);
        const use = Math.max(0, Math.min(made, p.cost - cut));
        made += (p.mana ?? 0) - use;
        before.push(id);
        if (y.faceDown || freeGrant.has(id) || (p.short && !cut && !use)) continue;
        this.following.push(y);
        if (cut + use) this.easier.set(id, { cut, made: use });
      }
      if (rest.length) c.why = `${c.why}, with ${rest.map((i) => this.nameOf(view, i)).join(' and ')} to follow`;
      if (this.reserved) c.why = `${c.why}, ${this.reserved.why}`;
      return c;
    }
    return cands[0];
  }

  private partsOf(view: TableState, c: Cand): CostParts | undefined {
    return c.faceDown ? parseCost('{3}') : c.alt && c.alt.alt !== 'blitz' ? parseCost(c.alt.mana) : spellCost(this.ev(view), this.behaviourOf, this.seat, c.iid, c.x ?? 0, c.alt ?? null)?.parts;
  }
  /** The payment for a spell the way it means to cast it. */
  private payWay(view: TableState, iid: string, x: number, alt?: Cand['alt']) {
    return alt && alt.alt !== 'blitz' ? this.payForAbility(view, iid, alt.mana === '{0}' ? '' : alt.mana) : this.payFor(view, iid, x, alt);
  }
  /** The payment for one it means to cast after this one, less what will have been made or saved by then. */
  private payLater(view: TableState, c: Cand) {
    const less = this.easier.get(c.iid);
    if (!less) return this.payWay(view, c.iid, c.x ?? 0, c.alt);
    const own = this.partsOf(view, c);
    // (A saving takes generic mana off, 118.7a; mana made pays for any of it.)
    const parts = own && { ...own, generic: Math.max(0, own.generic - less.cut) };
    if (!parts || costTotal(parts) <= less.made) return 'none' as const;
    const sources = this.pick(view, parts, [{ kind: 'spell', iid: c.iid }], undefined, less.made);
    return sources ? { sources } : null;
  }

  /**
   * Mana the attack is about to make (a Treasure as it connects) pays for something better in main 2 than what it would
   * cast now: why to wait, or null.
   */
  private afterAttack(view: TableState, chars: CharsOf, plays: TurnPlay[], keep: TurnPlay[], now: string[], byId: Map<string, Cand>, freeGrant: Set<string>): string | null {
    if (this.landNext || this.probing || view.step !== 'main1' || !plays.some((p) => p.short)) return null;
    const more = this.spoils(view, chars);
    if (!more) return null;
    const ask = (mana: number, next: number) => turnPlans({ plays: [...plays, ...keep], mana, next, land: null, busy: this.castTurn === view.turn });
    const mana = this.freeMana(view), next = this.nextMana(view);
    const same = (p: { order: string[] }) => p.order.length === now.length && p.order.every((id) => now.includes(id));
    const first = ask(mana, next + more).find(same)?.score ?? 0;
    const then = ask(mana + more, next).slice(0, 6).find((p) => p.order.some((id) => byId.has(id)) && this.payTogether(view, p.order.filter((id) => byId.has(id)), byId, freeGrant, more));
    // (Something in it can be cast already and leaves the rest payable: nothing to wait for.)
    if (!then || then.score < first + 0.5 || then.order.some((id) => now.includes(id))) return null;
    return `waits for the mana this attack makes: ${this.nameOf(view, then.order.find((id) => plays.some((p) => p.id === id && p.short)) ?? then.order[0])}`;
  }

  /** The Treasures the attack it would make now brings: one that can't be blocked connects. */
  private spoils(view: TableState, chars: CharsOf): number {
    const m = this.memoFor(view);
    if (m.spoils !== undefined) return m.spoils;
    m.spoils = 0;
    const makers = this.mineOf(view).flatMap((src) => (view.cards[src].faceDown ? [] : this.now(view, src)?.faces[view.cards[src].faceIndex ?? 0]?.abilities ?? []).flatMap((a) => {
      if (a.kind !== 'triggered' || a.condition || (a.event.on !== 'deals_combat_damage_to_player' && a.event.on !== 'attacks')) return [];
      const n = a.effects.reduce((k, e) => k + (e.kind === 'create_token' && (e.who ?? 'you') === 'you' && /"Treasure"/.test(JSON.stringify(e.token)) ? amountNow(e.amount, this.uctx(view, src)) ?? 2 : 0), 0);
      return n ? [{ src, what: a.event.what, hits: a.event.on !== 'attacks', n }] : [];
    }));
    const ready = makers.length ? this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i)) : [];
    if (!ready.length) return 0;
    const { go } = this.trial(view, chars, ready);
    const connects = (i: string) => view.players.some((p) => p.seat !== this.seat && !p.lost && this.opponentsCreatures(view, chars).filter((b) => view.cards[b].controller === p.seat && !view.cards[b].tapped && this.canBlock(chars, b, i)).length < (this.kw(chars, i, 'menace') ? 2 : 1));
    for (const x of makers) {
      if (!x.what) continue;
      const fit = x.what.quantifier === 'this' ? [x.src] : x.what.quantifier === 'equipped' || x.what.quantifier === 'enchanted' ? [view.cards[x.src].attachedTo ?? ''] : fitting({ ...x.what, quantifier: 'a' } as ObjectSpec, this.uctx(view, x.src));
      const n = fit.filter((i) => go.includes(i) && (!x.hits || connects(i))).length;
      m.spoils += x.n * (x.what.quantifier === 'one_or_more' ? Math.min(1, n) : n);
    }
    return m.spoils;
  }

  /** Can these be paid all together? */
  private payTogether(view: TableState, ids: string[], byId: Map<string, Cand>, freeGrant: Set<string>, made = 0, saved = 0): boolean {
    const sum: CostParts = { generic: 0, colored: {}, hybrid: [] };
    for (const id of ids) {
      if (freeGrant.has(id)) continue;
      const parts = this.partsOf(view, byId.get(id) ?? { iid: id, score: 0, why: '' });
      if (!parts) continue;
      sum.generic += parts.generic;
      for (const [k, n] of Object.entries(parts.colored)) sum.colored[k as 'W'] = (sum.colored[k as 'W'] ?? 0) + (n ?? 0);
      sum.hybrid.push(...parts.hybrid);
    }
    sum.generic = Math.max(0, sum.generic - saved);
    return costTotal(sum) <= made || !!payFromPool(poolOf(snapOf(view), this.seat), sum) || this.pick(view, sum, ids.map((iid) => ({ kind: 'spell' as const, iid })), undefined, made) !== null;
  }

  /** Keep the mana for this instant (undefined: for none): which permanents stay untapped, and why. */
  private reserveFor(view: TableState, iid: string | undefined) {
    this.reserved = null;
    if (!iid) return;
    const pay = this.payFor(view, iid);
    if (!pay || pay === 'none') return;
    this.reserved = { mana: this.costOf(view, { iid, score: 0, why: '' }, false), cards: [iid], sources: pay.sources.map((x) => x.iid), why: `mana kept for ${this.nameOf(view, iid)}` };
  }

  /** What `choose` means to cast after the spell it picked. */
  private following: Cand[] = [];
  /** … and how much of their cost will be made or saved by what comes before them. */
  private easier = new Map<string, { cut: number; made: number }>();
  /** The payment for a spell that leaves alone the mana kept for an instant, when it can. */
  private payKeeping(view: TableState, iid: string, x: number, alt?: Cand['alt']) {
    const own = () => this.payWay(view, iid, x, alt);
    if (!this.reserved && !this.following.length) return own();
    const was = this.keepBack;
    this.keepBack = new Set([...was, ...(this.reserved?.sources ?? [])]);
    try {
      // What it means to cast after this one keeps the colours it needs, when this one can do without them.
      const kept = this.keepBack;
      // (Paid the usual way, lands first, when that leaves enough for the rest.)
      // (What makes more mana for each creature is tapped after this one, when the others then still fit.)
      const grow = this.following.length ? this.swelling(view, iid).filter((y) => y.now).map((y) => y.iid) : [];
      // (Then the same with one or two of the sources it took left for the others: two Forests spent on {1}{G} strand the next {G}.)
      const tries: string[][] = this.following.length ? (grow.length ? [grow, []] : [[]]) : [];
      for (let t = 0; t < tries.length && t < 12; t++) {
        this.keepBack = new Set([...kept, ...tries[t]]);
        const usual = own();
        this.keepBack = kept;
        if (!usual) continue;
        if (usual !== 'none') this.keepBack = new Set([...kept, ...usual.sources.map((y) => y.iid)]);
        const fits = this.following.every((c) => {
          const p = this.payLater(view, c);
          if (p && p !== 'none') this.keepBack = new Set([...this.keepBack, ...p.sources.map((y) => y.iid)]);
          return p !== null;
        });
        this.keepBack = kept;
        if (fits) return usual;
        if (usual !== 'none' && tries[t].length < 2) for (const y of usual.sources) tries.push([...tries[t], y.iid]);
      }
      for (const c of this.following) {
        const p = this.payLater(view, c);
        if (p && p !== 'none') this.keepBack = new Set([...this.keepBack, ...p.sources.map((y) => y.iid)]);
      }
      const pay = this.keepBack === kept ? null : own();
      if (pay) return pay;
      this.keepBack = kept;
      return own() ?? (this.keepBack = was, own()); } finally { this.keepBack = was; }
  }

  /** With the land still to play: a spell worth casting before it, because the land feeds it (a landfall trigger, mana from it). */
  private beforeLand(view: TableState, s: RulesSnapshot, chars: CharsOf, land: { iid: string; face: number }): RulesAction | null {
    const fed = view.players[this.seat].zones.hand.some((i) => (this.bOf(view, i)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'triggered' && (a.event.on === 'any_of' ? a.event.events : [a.event]).some((e) => (e.on === 'landfall' && e.who !== 'opponent') || (e.on === 'enters' && e.what.controller === 'you' && !!e.what.types?.includes('land' as never))) && this.payFor(view, i) !== null));
    if (!fed) return null;
    const f = this.landInfo(view, land.iid, land.face);
    // (A fetch land is two lands entering, the second untapped or not.)
    this.landNext = { mana: f.tapped ? 0 : f.makes || (f.brings.length ? 1 : 0), enter: f.brings.length ? 2 : 1 };
    try {
      const a = this.findCast(view, s, chars);
      if (a) this.lastWhy = `${this.lastWhy}, before the land`;
      return a;
    } finally { this.landNext = null; }
  }

  /**
   * Two uses of a land that gives itself up: the commander into the hand when its tax is high ("put your commander into
   * your hand": cast from there it costs no more than printed), and a land of theirs that matters destroyed.
   */
  private landPlays(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    for (const iid of me.zones.battlefield) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || c.tapped || c.faceDown || !landCard(view, iid)) continue;
      const abilities = this.now(view, iid)?.faces[c.faceIndex]?.abilities ?? [];
      for (let index = 0; index < abilities.length; index++) {
        const a = abilities[index];
        const key = `act:${iid}:${index}`;
        if (a.kind !== 'activated' || a.isManaAbility || this.activated.has(key) || this.refused.has(key)) continue;
        if (!a.costs.some((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this') || a.costs.some((x) => x.kind !== 'tap' && !(x.kind === 'sacrifice' && x.what.quantifier === 'this'))) continue;
        const e = a.effects.length === 1 ? a.effects[0] : null;
        let why: string | null = null;
        if (e?.kind === 'move' && e.to === 'hand' && (e.what.is ?? []).includes('commander' as never)) why = this.commanderBack(view, iid);
        else if (e?.kind === 'destroy' && e.what.types?.includes('land')) why = this.landToHit(view, chars, iid, e);
        if (!why || timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: c.faceIndex })) continue;
        this.activated.add(key);
        this.lastWhy = why;
        return { kind: 'activate', seat: this.seat, iid, index, face: c.faceIndex };
      }
    }
    return null;
  }

  /** The commander is worth a land to have in hand: it costs {4} or more in tax there, or it can be cast this turn only from the hand. */
  private commanderBack(view: TableState, land: string): string | null {
    const me = view.players[this.seat];
    for (const i of me.zones.command) {
      const c = view.cards[i], def = view.defs[c?.defId ?? ''];
      if (!c?.commander || !def) continue;
      const base = costTotal(parseCost(def.manaCost ?? '')), full = this.costOf(view, { iid: i, score: 0, why: '' }, false);
      if (full - base < 2 || this.payFor(view, i) !== null) continue;
      const was = this.keepBack;
      this.keepBack = new Set([...was, land]);
      try { if (this.pick(view, parseCost(def.manaCost ?? ''), [{ kind: 'spell', iid: i }]) !== null && (full - base >= 4 || me.zones.hand.length <= 2)) return `${this.nameOf(view, i)} to my hand: from there it costs ${full - base} less`; } finally { this.keepBack = was; }
    }
    return null;
  }

  /** A land of theirs worth one of mine: it makes two mana, does something that wins games, or they are very short of lands and I am not. */
  private landToHit(view: TableState, chars: CharsOf, land: string, e: Extract<Effect, { kind: 'destroy' }>): string | null {
    const mine = view.players[this.seat].zones.battlefield.filter((i) => landCard(view, i)).length;
    if (mine < 3) return null;
    const best = fitting(e.what, this.uctx(view, land)).filter((i) => view.cards[i]?.controller !== this.seat && landCard(view, i) && !this.kw(chars, i, 'indestructible'))
      .map((i) => ({ i, n: 3 * Math.max(0, this.manaOf(view, i).next - 1) + this.engine(view, i), lands: view.players[view.cards[i].controller].zones.battlefield.filter((x) => landCard(view, x)).length }))
      .sort((a, b) => b.n - a.n)[0];
    if (!best || best.n + Math.max(0, 5 - best.lands) < 6 || (best.n < 2.5 && best.lands > 2)) return null;
    // Only with a mana to spare: what it would cast goes first.
    const cast = this.bestCast(view, snapOf(view)!, chars);
    if (cast?.kind === 'cast') {
      const was = this.keepBack;
      this.keepBack = new Set([...was, land]);
      try { if (this.payFor(view, cast.iid, cast.info?.x ?? 0) === null) return null; } finally { this.keepBack = was; }
    }
    return `destroy ${this.nameOf(view, best.i)}: it is worth more to them than this land to me`;
  }

  /** A creature given up to destroy something: worth it when what it takes is clearly worth more. */
  private goodTrade(view: TableState, chars: CharsOf, effects: Effect[], iid: string): boolean {
    if (!flat(effects).some((e) => polarity(e) === 'harm') || this.badRemoval(view, chars, effects, iid, 0)) return false;
    return (this.aims2.get(iid)?.worth ?? 0) >= this.threat(view, chars, iid) - 0.5 * this.engine(view, iid) + 4;
  }

  /** Effects of a permanent that help every player's creatures alike: not cast while the others get more out of it. */
  private helpsThemMore(view: TableState, chars: CharsOf, iid: string): string | null {
    for (const a of this.bOf(view, iid)?.faces[0]?.abilities ?? []) {
      if (a.kind !== 'static' || (a.effect.kind !== 'grant_all' && a.effect.kind !== 'pump_all')) continue;
      const w = a.effect.what;
      // ("Commander creatures you own" is mine alone, with none of them there yet.)
      if (w.controller || (w as { owner?: unknown }).owner || !/^(each|all)$/.test(w.quantifier) || (a.effect.kind === 'pump_all' && Number(a.effect.power) + Number(a.effect.toughness) <= 0)) continue;
      const fit = fitting(w, this.uctx(view, iid));
      const mine = fit.filter((i) => view.cards[i]?.controller === this.seat);
      const haste = a.effect.kind === 'grant_all' && a.effect.keywords.every((k) => /^haste$/i.test(k));
      const now = haste ? mine.filter((i) => summoningSick(this.ev(view), chars, i) && this.P(chars, i) > 0).length : mine.length;
      if (now <= fit.length - mine.length) return `it would help them (${fit.length - mine.length}) as much as me (${now})`;
    }
    return null;
  }

  /** Far ahead on the board: the creatures out win within two turns and the others' are no match for them. */
  private winning(view: TableState, chars: CharsOf): boolean {
    const m = this.memoFor(view);
    if (m.winning !== undefined) return m.winning;
    const mine = this.myCreatures(view, chars), theirs = this.opponentsCreatures(view, chars);
    const sum = (l: string[]) => l.reduce((n, i) => n + this.value(view, chars, i), 0);
    // Their blockers each stop one attacker, the biggest.
    const hits = mine.filter((i) => !this.kw(chars, i, 'defender')).map((i) => this.P(chars, i)).filter((n) => n > 0).sort((a, b) => b - a);
    const dmg = hits.slice(theirs.length).reduce((n, x) => n + x, 0);
    const life = Math.max(0, ...view.players.filter((p) => p.seat !== this.seat && !p.lost).map((p) => p.life));
    return (m.winning = hits.length >= 2 && dmg * 2 >= life && sum(mine) >= 1.6 * sum(theirs) + 6);
  }

  /** One more creature on a board that wins already only feeds a sweeper: kept, unless it attacks at once or does something as it enters. */
  private enough(view: TableState, chars: CharsOf, iid: string): boolean {
    const def = view.defs[view.cards[iid]?.defId];
    if (!/\bCreature\b/.test(frontType(def?.typeLine)) || !view.players[this.seat].zones.hand.includes(iid)) return false;
    const abilities = this.bOf(view, iid)?.faces[0]?.abilities ?? [];
    if (abilities.some((a) => (a.kind === 'keyword' && /^(haste|hexproof|indestructible)$/i.test(a.name)) || (a.kind === 'activated' && a.isManaAbility)) || this.entersEffects(view, iid).length || this.engine(view, iid) >= 4) return false;
    return this.winning(view, chars) && this.myCreatures(view, chars).length >= 3;
  }

  /** Would it attack now with anything? */
  private attacksFirst(view: TableState, chars: CharsOf): boolean { return this.trial(view, chars, this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i))).go.length > 0; }
  /** With another turn right after this one (theirs stay as they are), does an attack with everything kill? */
  private nextAttackKills(view: TableState, chars: CharsOf): boolean {
    if (view.players.filter((p) => p.seat !== this.seat && !p.lost).length > 1) return false; // (one of several: the game goes on)
    return this.killsWith(view, chars, this.myCreatures(view, chars).filter((i) => (chars(i)?.power ?? 0) > 0 && !this.kw(chars, i, 'defender')));
  }
  /** Does an attack with these kill? Their swing back doesn't matter for that, and isn't weighed (half the work). */
  private killsWith(view: TableState, chars: CharsOf, among: string[]): boolean {
    this.killOnly = true;
    try { return this.trial(view, chars, among).best >= 1000; } finally { this.killOnly = false; }
  }
  private killOnly = false;
  /** The attack it would make with these, without making it. */
  private trial(view: TableState, chars: CharsOf, among: string[]): { go: string[]; best: number } {
    if (!among.length) return { go: [], best: 0 };
    const was = { at: this.attackAt, split: this.attackSplit, siege: this.attackBattle, why: this.lastWhy, best: this.attackBest, stayed: this.stayed, weighing: this.weighing };
    this.weighing = true;
    try {
      this.combatMaths(view);
      const go = this.attackers(view, { kind: 'choose_objects', seat: this.seat, among, min: 0, max: among.length, text: '' }, chars);
      return { go, best: this.attackBest };
    } finally { this.attackAt = was.at; this.attackSplit = was.split; this.attackBattle = was.siege; this.lastWhy = was.why; this.attackBest = was.best; this.stayed = was.stayed; this.weighing = was.weighing; }
  }
  /**
   * Cast now, does this permanent make this turn's attack kill (haste, another combat, a boost for the attackers)?
   * The attack is weighed with the card already on the table; not asked when the numbers are far from it.
   */
  private winsNow(view: TableState, chars: CharsOf, iid: string): boolean {
    if (this.probing || view.step !== 'main1') return false;
    const abilities = this.bOf(view, iid)?.faces[0]?.abilities ?? [];
    const hasty = abilities.some((a) => a.kind === 'keyword' && /^haste$/i.test(a.name));
    if (!hasty && !abilities.some((a) => (a.kind === 'triggered' || a.kind === 'static' || a.kind === 'replacement') && /"extra_combat"|"pump"|"grant"|"damage"/.test(JSON.stringify(a)))) return false;
    const ready = this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i));
    const life = Math.min(...view.players.filter((p) => p.seat !== this.seat && !p.lost).map((p) => p.life));
    const power = ready.reduce((n, i) => n + this.P(chars, i), 0) + (hasty ? Number(view.defs[view.cards[iid].defId]?.power) || 0 : 0);
    const rally = this.rally(view, iid);
    if (!power || (!rally && power * 3 + 3 * ready.length < life)) return false;
    const memo = this.memo;
    try {
      const after = apply(view, { type: 'move', seat: this.seat, iids: [iid], to: 'battlefield' });
      let there = this.charsOf(after);
      const who = [...ready, ...(hasty && this.isCreature(there, iid) ? [iid] : [])];
      // (Its boost as it enters, counted with it on the table.)
      const b = rally && boostOf(this.entersEffects(view, iid), this.uctx(after, iid));
      if (b) { this.combatMaths(after); there = boosted(there, b, new Set(fitting(b.what, this.uctx(after, iid)).filter((i) => after.cards[i]?.controller === this.seat)), (i) => { const d = after.defs[after.cards[i]?.defId]; return { p: Number(d?.power) || 0, t: Number(d?.toughness) || 0 }; }); }
      const kills = this.killsWith(after, there, who);
      this.memo = memo;
      return kills && !this.killsWith(view, chars, ready);
    } catch { return false; } finally { this.memo = memo; }
  }

  /** The blocker of theirs without which this turn's attack kills, when this spell can take it away; null: there is none, or the attack kills anyway. */
  private opensTheWay(view: TableState, chars: CharsOf, iid: string): string | null {
    const reach = this.aims2.get(iid)?.reach;
    if (!reach?.length || this.probing || view.step !== 'main1' || view.activeSeat !== this.seat) return null;
    const ready = this.myCreatures(view, chars).filter((i) => this.attackReady(view, chars, i));
    const inWay = reach.filter((b) => this.isCreature(chars, b) && !view.cards[b].tapped && ready.some((a) => this.canBlock(chars, b, a)));
    if (!inWay.length) return null;
    const power = ready.reduce((n, i) => n + Math.max(0, this.P(chars, i)), 0);
    // (Far from it by the numbers: not weighed.)
    const near = inWay.filter((b) => (view.players[view.cards[b].controller]?.life ?? 99) <= 2 * power);
    if (!near.length || this.killsWith(view, chars, ready)) return null;
    const memo = this.memo;
    try {
      for (const b of near.sort((x, y) => this.prey(view, chars, y) - this.prey(view, chars, x)).slice(0, 4)) {
        const after = apply(view, { type: 'move', seat: view.cards[b].owner, iids: [b], to: 'graveyard' });
        const kills = this.killsWith(after, this.charsOf(after), ready);
        this.memo = memo;
        if (kills) return b;
      }
      return null;
    } catch { return null; } finally { this.memo = memo; }
  }

  /** A creature whose whole point is one attack: as it enters, its team gets bigger for the turn, the more of them the bigger. */
  private rally(view: TableState, iid: string): boolean {
    return /\bCreature\b/.test(frontType(view.defs[view.cards[iid]?.defId]?.typeLine)) && this.entersEffects(view, iid).some((e) => e.kind === 'pump' && e.duration === 'end_of_turn' && ALL_OF.test(e.what.quantifier) && e.what.controller === 'you' && typeof e.power === 'object' && 'countOf' in e.power);
  }

  /** "At the beginning of each upkeep that player sacrifices a creature": what each opponent would lose to it first, less what I would; null: it has nothing like that. */
  private toll(view: TableState, chars: CharsOf, iid: string): number | null {
    let n = 0, any = false;
    for (const a of this.bOf(view, iid)?.faces[0]?.abilities ?? []) {
      if (a.kind !== 'triggered' || a.event.on !== 'step' || !/^(each|opponent)$/.test(String(a.event.whose))) continue;
      for (const e of a.effects) {
        if (e.kind !== 'sacrifice' || !/^(that_player|each_opponent|each_player)$/.test(String(e.who))) continue;
        any = true;
        const fit = fitting({ ...e.what, quantifier: 'a', controller: undefined } as ObjectSpec, this.uctx(view, iid));
        // (They choose: the least of what they have; and again a turn later.)
        const least = (seat: SeatId) => fit.filter((i) => view.cards[i].controller === seat).map((i) => this.threat(view, chars, i)).sort((x, y) => x - y).slice(0, 2).reduce((x, y) => x + y, 0);
        for (const p of view.players) if (!p.lost) n += p.seat === this.seat ? (a.event.whose === 'each' && e.who !== 'each_opponent' ? -0.6 * least(p.seat) : 0) : 0.6 * least(p.seat);
      }
    }
    return any ? Math.max(-10, Math.min(16, n)) : null;
  }

  /** Life this effect costs its caster with `i` as the target ("you lose life equal to its toughness"), what is known. */
  private lifeFor(view: TableState, effects: Effect[], i: string, source: string | null): number {
    const env = condEnv(this.uctx(view, source));
    return flat(effects).reduce((n, e) => {
      if (!((e.kind === 'lose_life' && e.who === 'you') || (e.kind === 'damage' && e.to === 'you'))) return n;
      if (typeof e.amount === 'number') return n + e.amount;
      try { return n + (evalAmount(e.amount, { ...env, context: { iid: i } }) ?? 0); } catch { return n; }
    }, 0);
  }

  /** How much a permanent takes off the toughness of the others' creatures, all the time. */
  private shrinks(view: TableState, iid: string): number {
    return (this.bOf(view, iid)?.faces[0]?.abilities ?? []).reduce((n, a) => n + (a.kind === 'static' && a.effect.kind === 'pump_all' && a.effect.what.controller === 'opponent' && !a.effect.what.subtypes?.length && typeof a.effect.toughness === 'number' ? Math.max(0, -a.effect.toughness) : 0), 0);
  }

  /** Is its toughness no more than what the others' permanents take off my creatures? */
  private diesOnArrival(view: TableState, iid: string): boolean {
    const def = view.defs[view.cards[iid]?.defId], t = Number(def?.toughness);
    if (!/\bCreature\b/.test(frontType(def?.typeLine)) || !(t > 0)) return false;
    return t <= view.players.flatMap((p) => p.zones.battlefield).reduce((n, i) => n + (view.cards[i] && !view.cards[i].faceDown && view.cards[i].controller !== this.seat ? this.shrinks(view, i) : 0), 0);
  }

  /** Would an opponent's attack next turn kill, with these more blockers of mine, these of theirs gone and the others smaller? */
  private lethalNext(view: TableState, chars: CharsOf, more: Fighter[] = [], gone: string[] = [], smaller = 0): boolean {
    this.combatMaths(view);
    const me = view.players[this.seat];
    const flies = new Set(more.filter((f) => (f as { air?: boolean }).air).map((f) => f.id)), extra = new Set(more.map((f) => f.id));
    const stay = [...this.myCreatures(view, chars).filter((i) => !view.cards[i].tapped && !gone.includes(i) && !this.fleeting(view, i)).map((i) => this.fighter(view, chars, i, null)), ...more];
    return view.players.some((p) => {
      if (p.seat === this.seat || p.lost) return false;
      const swing = this.opponentsCreatures(view, chars).filter((i) => view.cards[i].controller === p.seat && !gone.includes(i) && !this.kw(chars, i, 'defender')).map((i) => this.fighter(view, chars, i, this.seat))
        .map((f) => (smaller ? { ...f, p: Math.max(0, f.p - smaller), t: f.t - smaller } : f)).filter((f) => f.p > 0 && f.t > 0 && !f.grounded);
      if (!swing.length) return false;
      return swingBack(swing, stay, { life: me.life, poison: me.poison }, { life: p.life, poison: p.poison }, (b, a) => (extra.has(b.id)
        ? !this.kw(chars, a.id, 'shadow') && !this.kw(chars, a.id, 'unblockable') && (!this.kw(chars, a.id, 'flying') || flies.has(b.id)) : this.canBlock(chars, b.id, a.id))).lethal;
    });
  }
  /** Is it dead on the next attack as the board stands? */
  private inDanger(view: TableState, chars: CharsOf): boolean {
    const m = this.memoFor(view);
    return (m.danger ??= this.lethalNext(view, chars));
  }
  /** In danger: does this card stop that attack (a body to block, a sweep or the removal of `gone`, a fog, smaller creatures)? */
  private stops(view: TableState, chars: CharsOf, iid: string, gone: string[]): boolean {
    const def = view.defs[view.cards[iid]?.defId];
    const abilities = this.bOf(view, iid)?.faces[0]?.abilities ?? [];
    if (abilities.some((a) => a.kind === 'activated' && a.effects.some((e) => e.kind === 'prevent_damage' && e.amount === 'all' && !e.from && !e.to) && a.costs.every((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this'))) return true;
    const has = (k: RegExp) => abilities.some((a) => a.kind === 'keyword' && k.test(a.name));
    const body = /\bCreature\b/.test(frontType(def?.typeLine)) && !abilities.some((a) => a.kind === 'static' && a.effect.kind === 'cant' && a.effect.action === 'block' && a.effect.what?.quantifier === 'this');
    const f = body ? [{ id: iid, p: Number(def?.power) || 0, t: Math.max(1, Number(def?.toughness) || 0), value: defManaValue(def) ?? 0, first: has(/^first strike$/i), deathtouch: has(/^deathtouch$/i), indestructible: has(/^indestructible$/i), lifelink: has(/^lifelink$/i), air: has(/^(flying|reach)$/i) } as Fighter] : [];
    // "Creatures can't attack you (unless …)": their attack with it on the table.
    if (abilities.some((a) => a.kind === 'static' && a.effect.kind === 'cant' && /^attack/.test(a.effect.action) && a.effect.what?.quantifier !== 'this')) {
      const memo = this.memo;
      try {
        const after: TableState = { ...view, cards: { ...view.cards, [iid]: { ...view.cards[iid], controller: this.seat, tapped: false, faceDown: false } }, players: view.players.map((p) => ({ ...p, zones: { ...p.zones, hand: p.zones.hand.filter((i) => i !== iid), command: p.zones.command.filter((i) => i !== iid), battlefield: [...p.zones.battlefield.filter((i) => i !== iid), ...(p.seat === this.seat ? [iid] : [])] } })) };
        if (!this.lethalNext(after, this.charsOf(after), [], gone)) return true;
      } catch { /* not known */ } finally { this.memo = memo; }
    }
    const smaller = this.shrinks(view, iid);
    return (f.length > 0 || gone.length > 0 || smaller > 0) && !this.lethalNext(view, chars, f, gone, smaller);
  }
  /** A card just found: does it win this turn with the mana that is left, or stop the attack that would kill me? */
  private rescue(view: TableState, chars: CharsOf, iid: string, inHand: boolean): number {
    if (!inHand || view.activeSeat !== this.seat || !/^main/.test(view.step ?? '') || this.payFor(view, iid) === null) return 0;
    const permanent = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(frontType(view.defs[view.cards[iid]?.defId]?.typeLine));
    const effects = permanent ? [] : this.spellEffects(view, iid);
    if (permanent ? this.winsNow(view, chars, iid) : this.finishes(view, effects, iid) !== null) return 200;
    return this.inDanger(view, chars) && this.stops(view, chars, iid, !permanent && this.isWipe(effects) ? this.sweptBy(view, chars, effects, iid) : []) ? 40 : 0;
  }
  /** The creatures a sweep takes, both sides'. */
  private sweptBy(view: TableState, chars: CharsOf, effects: Effect[], source: string): string[] {
    this.sweepCount(view, chars, effects, source);
    return this.lastSwept;
  }
  private lastSwept: string[] = [];

  /** The plan's combinations (when it names some): the card that completes one is worth the most, one of a pair with the rest at hand a little. */
  private comboBonus(view: TableState, iid: string): number {
    const combos = (this.plan as { combos?: { cards: string[] }[] } | null)?.combos;
    if (!combos?.length) return 0;
    const n = normName(this.cardName(view, iid));
    const hand = new Set([...view.players[this.seat].zones.hand, ...view.players[this.seat].zones.command].map((i) => normName(this.cardName(view, i))));
    return Math.max(0, ...combos.map((c) => {
      const names = c.cards.map(normName);
      if (!names.includes(n)) return 0;
      const rest = names.filter((x) => x !== n);
      return rest.every((x) => this.haveOut(view, x)) ? 15 : rest.every((x) => this.haveOut(view, x) || hand.has(x)) ? 4 : 0;
    }));
  }

  /** What a card put onto the battlefield from the library (or the hand) is worth on this board: body, engine, what it does as it enters. */
  private arrival(view: TableState, iid: string): number {
    const def = view.defs[view.cards[iid]?.defId];
    const abilities = this.bOf(view, iid)?.faces[0]?.abilities ?? [];
    const has = (re: RegExp) => abilities.some((a) => a.kind === 'keyword' && re.test(a.name));
    let enters = 0;
    try { enters = Math.max(-10, Math.min(12, worthOf(this.entersEffects(view, iid), this.wctx(view, iid)))); } catch { /* not known */ }
    const chars = this.charsOf(view);
    // "Creatures your opponents control get -2/-2": what that kills.
    const kills = this.shrinks(view, iid);
    const dead = kills ? this.opponentsCreatures(view, chars).filter((i) => this.T(chars, i) <= kills).reduce((n, i) => n + this.value(view, chars, i), 0) : 0;
    const saves = this.inDanger(view, chars) && this.stops(view, chars, iid, []) ? 20 : 0;
    return saves + dead + 0.6 * (defManaValue(def) ?? 0) + (Number(def?.power) || 0) + 0.7 * (Number(def?.toughness) || 0) + this.engine(view, iid) + enters
      + (has(/^(flying|trample|menace)$/i) ? 2 : 0) + (has(/^haste$/i) && view.activeSeat === this.seat && view.step !== 'main2' ? 3 : 0) + (has(/^indestructible$/i) ? 3 : 0) + (has(/^double strike$/i) ? 3 : 0) + (has(/^infect$/i) ? 4 : 0);
  }

  /** Two creatures found together that win at once: one deals damage for the power of a creature that enters beside it. */
  private pairThatWins(view: TableState, all: string[]): string[] | null {
    const life = Math.min(...view.players.filter((p) => p.seat !== this.seat && !p.lost).map((p) => p.life));
    const P = (i: string) => Number(view.defs[view.cards[i]?.defId]?.power) || 0;
    for (const a of all) {
      const hits = (this.bOf(view, a)?.faces[0]?.abilities ?? []).some((x) => x.kind === 'triggered' && x.event.on === 'enters' && x.event.what.quantifier !== 'this' && x.event.what.controller === 'you'
        && x.effects.some((e) => e.kind === 'damage' && (e.to === 'any_target' || /opponent|player/.test(String(e.to))) && (e.amount as { stat?: string })?.stat === 'power'));
      if (!hits) continue;
      const other = all.filter((b) => b !== a && P(b) >= life && /\bCreature\b/.test(frontType(view.defs[view.cards[b]?.defId]?.typeLine))).sort((x, y) => P(y) - P(x))[0];
      if (other) return [a, other];
    }
    return null;
  }

  /** Something harmful asked about whose chosen targets are all mine. */
  private onlyMine(view: TableState, s: RulesSnapshot): string | null {
    const p = s.pending;
    const item = p?.kind === 'resolve' ? s.stack.items.find((i) => i.id === p.itemId) : undefined;
    if (!item || item.controller !== this.seat || !flat(item.effects).length) return null;
    const aimed = Object.values(item.targets ?? {}).flat().flatMap((t) => ((t as { iid?: string }).iid ? [(t as { iid: string }).iid] : []));
    if (!aimed.length || !aimed.every((i) => view.cards[i]?.controller === this.seat && view.players.some((x) => x.zones.battlefield.includes(i)))) return null;
    const does = flat(item.effects).filter((e) => polarity(e) !== null);
    return does.length && does.every((e) => polarity(e) === 'harm') ? 'it would only hit my own' : null;
  }

  // ── Combat ──

  /** The damage it deals in combat (combatMaths for the table being decided on; power otherwise). */
  private P(chars: CharsOf, i: string) { return this.memo?.chars === chars && this.memo.dmg ? this.memo.dmg(i) : this.memo?.dmg && this.memo.chars && chars(i) === this.memo.chars(i) ? this.memo.dmg(i) : chars(i)?.power ?? 0; }
  private T(chars: CharsOf, i: string) { return chars(i)?.toughness ?? 0; }
  private kw(chars: CharsOf, i: string, k: string) { return chars(i)?.keywords.includes(k) ?? false; }

  /**
   * Can `b` block `a`, the two alone (509.1a-b)? The engine's own pair check (evasion keywords, "can't be blocked
   * by creatures with power 2 or less", "can't block", menace aside), on the real combat or, while planning an
   * attack, on one where `a` attacks `b`'s controller. Memoised per table seen.
   */
  private canBlock(chars: CharsOf, b: string, a: string): boolean {
    const m = this.memo;
    const old = () => !(this.kw(chars, a, 'flying') && !this.kw(chars, b, 'flying') && !this.kw(chars, b, 'reach')) && !(this.kw(chars, a, 'shadow') && !this.kw(chars, b, 'shadow')) && !this.kw(chars, a, 'unblockable');
    // (A creature thought of otherwise, animated or with a boost: what it is there, and what the rules say of the two now.)
    // (One not on the table yet has no rules of the table to ask.)
    const absent = !!m?.chars && m.chars !== chars && [a, b].some((i) => !m.view.players.some((p) => p.zones.battlefield.includes(i)));
    if (!m || m.chars !== chars) return old() && (!m?.chars || absent || chars(a)?.typeLine !== m.chars(a)?.typeLine || this.canBlock(m.chars, b, a));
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
      let untapped = t;
      if (t.cards[b]?.tapped) {
        m.awake ??= new Map();
        untapped = m.awake.get(b) ?? { ...t, cards: { ...t.cards, [b]: { ...t.cards[b], tapped: false } } };
        m.awake.set(b, untapped);
      }
      // (The same attacker against the same player: the rest of the table is worked out once for all their blockers.)
      const same = `${a}|${defender}`;
      if (untapped === t) {
        m.pairs ??= new Map();
        let x = m.pairs.get(same);
        if (!x) m.pairs.set(same, x = { view: { table: t, overlay: { ...m.ev.overlay, combat } }, kept: {} });
        ok = blockRestriction(x.view, this.behaviourOf, b, a, chars, x.kept) === null;
      } else ok = blockRestriction({ table: untapped, overlay: { ...m.ev.overlay, combat } }, this.behaviourOf, b, a, (i) => { const c = chars(i); return i === b && c ? { ...c, tapped: false } : c; }) === null;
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
    const several = opps.length > 1;
    const plan = (seat: SeatId, among: string[]) => {
      const out = this.attackOn(view, { ...q, among }, chars, seat);
      // Several opponents: what it brings over staying home, more against the one who is ahead; one it knocks out, first.
      const rank = !several || !out.length ? 0 : this.attackScore >= 1000 ? 1000 * this.lead(view, seat) : Math.max(0.01, this.planGain + this.planHit * (this.lead(view, seat) - 1))
        + (view.players[seat].poison ?? 0) * (out.some((i) => this.poisonOf(view, chars, i) > 0) ? 1.5 : 0) + 0.15 * Math.max(0, ...out.map((i) => this.cmdSoFar(view, i, seat) ?? 0));
      // (Damage they can't stop at all before the same damage they may choose to stop.)
      const walls = this.opponentsCreatures(view, chars).filter((b) => view.cards[b].controller === seat && !view.cards[b].tapped);
      const sure = several && out.length > 0 && out.every((i) => walls.filter((b) => this.canBlock(chars, b, i)).length < (this.kw(chars, i, 'menace') ? 2 : 1));
      return { seat, out, why: this.lastWhy, score: out.length ? this.attackScore : -1, rank: rank * (sure ? 1.45 : 1), worth: this.planWorth, stayed: this.stayed };
    };
    const plans = opps.map((p) => plan(p.seat, q.among));
    if (!plans.length) return [];
    const best = plans.sort((a, b) => (several ? b.rank - a.rank || Number(b.out.length > 0) - Number(a.out.length > 0) : 0) || b.score - a.score)[0];
    this.attackSplit = new Map();
    this.attackBattle = new Map();
    // Two players dead at once, each from just as many attackers as it takes: better than one of them with damage to spare.
    if (several && best.score >= 1000 && plans.filter((p) => p.score >= 1000).length > 1) {
      this.bare = true;
      try {
        const least = plan(best.seat, q.among);
        this.committed = new Set(least.out);
        if (least.score >= 1000 && plans.some((p) => p !== best && p.score >= 1000 && plan(p.seat, q.among.filter((i) => !least.out.includes(i))).score >= 1000)) Object.assign(best, least);
        else this.bare = false;
      } finally { this.committed = new Set(); }
    }
    let out = best.out, why = best.out.length && several ? `${best.why} at ${view.players[best.seat]?.name}` : best.why;
    // Those left over may go for somebody else (506.4a: each attacker its own defender): a player with nobody to block, or a second one to knock out.
    if (several && out.length && out.length < q.among.length && !this.attackTaxes(view, chars)) {
      for (const p of plans.slice(1).sort((a, b) => b.rank - a.rank)) {
        const left = q.among.filter((i) => !out.includes(i));
        if (!left.length) break;
        this.committed = new Set(out);
        try {
          const more = plan(p.seat, left);
          if (!more.out.length) continue;
          for (const i of more.out) { this.attackSplit.set(i, p.seat); best.stayed.delete(i); }
          out = [...out, ...more.out];
          why = `${why}; ${more.why} at ${view.players[p.seat]?.name}`;
        } finally { this.committed = new Set(); }
      }
    }
    this.bare = false;
    if (best.score < 1000 && !this.attackSplit.size) this.attackBattle = this.siegePlan(view, chars, out, Object.keys(q.forced ?? {}), best.seat);
    this.attackAt = best.seat;
    this.attackBest = best.score;
    this.planWorth = best.worth;
    this.stayed = best.stayed;
    this.lastWhy = why;
    return out;
  }
  /**
   * A battle of mine (310.9b: its controller may attack it) that the attackers already going can defeat this turn: the
   * fewest of them (its other side is a free spell). Never those that must attack somebody, nor through a cost to attack.
   */
  private siegePlan(view: TableState, chars: CharsOf, out: string[], bound: string[], seat: SeatId | null): Map<string, string> {
    const sieges = view.players.flatMap((p) => p.zones.battlefield).filter((i) => view.cards[i].controller === this.seat && isBattle(chars(i)?.typeLine) && (view.cards[i].counters.defense ?? 0) > 0);
    if (!sieges.length || !out.length || this.attackTaxes(view, chars)) return new Map();
    const can = attackChoices(this.memoFor(view).ev, this.behaviourOf, chars);
    for (const b of sieges.sort((x, y) => (view.cards[x].counters.defense ?? 0) - (view.cards[y].counters.defense ?? 0))) {
      const need = view.cards[b].counters.defense ?? 0;
      // (Its protector blocks for it, 310.8d: only when the attack goes that way anyway, or nobody there can block.)
      const guard = Number(view.cards[b].chosen?.protector);
      if (guard !== seat && view.players[guard]?.zones.battlefield.some((i) => view.cards[i].controller === guard && !view.cards[i].tapped && this.isCreature(chars, i))) continue;
      const able = out.filter((i) => !bound.includes(i) && (chars(i)?.power ?? 0) > 0 && can.find((c) => c.iid === i)?.options.some((o) => o.planeswalker === b));
      const alone = able.filter((i) => chars(i)!.power! >= need).sort((x, y) => chars(x)!.power! - chars(y)!.power!)[0];
      const sent: string[] = alone ? [alone] : [];
      if (!alone) for (const i of [...able].sort((x, y) => chars(y)!.power! - chars(x)!.power!)) { sent.push(i); if (sent.reduce((n, x) => n + chars(x)!.power!, 0) >= need) break; }
      if (sent.length && sent.reduce((n, x) => n + chars(x)!.power!, 0) >= need) return new Map(sent.map((i) => [i, b]));
    }
    return new Map();
  }
  /** Attackers of this plan that go for a battle of mine: which one. */
  private attackBattle = new Map<string, string>();
  /** Attackers of this plan that go for another player than `attackAt`. */
  private attackSplit = new Map<string, SeatId>();
  /** Already sent at somebody else while the rest is weighed: no blockers any more. */
  private committed = new Set<string>();
  /** Knocking a player out with no attacker to spare (somebody else dies to the rest). */
  private bare = false;
  /** What the plan just worked out brings over attacking with nobody; and what it does to the player attacked, their swing back apart. */
  private planGain = 0;
  private planHit = 0;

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
    const body = (i: string) => { const d = view.defs[view.cards[i].defId]; return (defManaValue(d) ?? 0) + (Number(d?.power) || 0) + (Number(d?.toughness) || 0); };
    const isBeast = (i: string) => /\bCreature\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine));
    const me = view.players[this.seat];
    const entering = (e: Effect): number | null => {
      if (e.kind === 'reveal_until' && e.to === 'battlefield') {
        const known = Object.values(me.zones).flat().filter((i) => view.cards[i] && !view.cards[i].isToken && view.cards[i].owner === this.seat && isBeast(i));
        return known.length ? 0.7 * known.reduce((n, i) => n + body(i), 0) / known.length : 7;
      }
      if (e.kind !== 'move' || e.from !== 'hand' || e.to !== 'battlefield') return null;
      const line = (i: string) => (view.defs[view.cards[i]?.defId]?.typeLine ?? '').split(' // ')[0].toLowerCase().split(/[^a-z'-]+/);
      const any = (want: string[] | undefined, i: string) => !want?.length || want.some((t) => line(i).includes(t.toLowerCase()));
      return Math.max(0, ...me.zones.hand.filter((i) => view.cards[i] && any(e.what.types, i) && any(e.what.subtypes, i)).map((i) => (isBeast(i) ? 0.7 * body(i) : defManaValue(view.defs[view.cards[i].defId]) ?? 0)));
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
    if (this.probing || !def || view.activeSeat !== this.seat || view.step !== 'main1' || this.attackTaxes(view, chars)) return null; // (a tax on attacking wants its mana)
    const kws = (this.bOf(view, iid)?.faces[0]?.abilities ?? []).flatMap((x) => (x.kind === 'keyword' ? [x.name.toLowerCase()] : []));
    if (kws.includes('defender')) return null;
    const as = { ...(chars(iid) ?? {}), typeLine: def.typeLine ?? 'Creature', power: Number(def.power) || 0, toughness: Number(def.toughness) || 0, keywords: [...kws, 'haste'], controller: this.seat } as NonNullable<ReturnType<CharsOf>>;
    const board: CharsOf = (i) => (i === iid ? as : chars(i));
    const among = [iid, ...this.myCreatures(view, chars).filter((i) => i !== iid && this.attackReady(view, chars, i))];
    const was = { at: this.attackAt, split: this.attackSplit, siege: this.attackBattle, best: this.attackBest, stayed: this.stayed, why: this.lastWhy, weighing: this.weighing };
    this.weighing = true;
    try {
      return this.attackers(view, { kind: 'choose_objects', seat: this.seat, among, min: 0, max: among.length, text: '' }, board).includes(iid) ? this.attackGain(view, board, iid) : null;
    } finally { this.attackAt = was.at; this.attackSplit = was.split; this.attackBattle = was.siege; this.attackBest = was.best; this.stayed = was.stayed; this.lastWhy = was.why; this.weighing = was.weighing; }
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
  /** That plan's worth as combat.ts counts it, triggers included. */
  private planWorth = 0;
  private weighing = false;
  /** The same for the attack `attackers` settled on (1000: lethal). */
  private attackBest = 0;
  /** Why a creature stays out of the attack planned last. */
  private stayed = new Map<string, string>();

  /** The attack it would make on this opponent: their untapped creatures block, every opponent's creatures swing back. */
  private attackOn(view: TableState, q: Extract<Question, { kind: 'choose_objects' }>, chars: CharsOf, at: SeatId): string[] {
    this.attackScore = 0; this.planWorth = 0; this.planGain = 0; this.planHit = 0;
    this.stayed = new Map();
    // The candidates are the engine's legal attackers (a wall under Arcades among them); their damage is the engine's too.
    this.combatMaths(view);
    const me = view.players[this.seat];
    const w = this.weights;
    const dealt = this.damageTimes(view, this.seat, at);
    const P = (i: string) => this.P(chars, i) * dealt;
    const val = (i: string) => this.value(view, chars, i);
    // Small creatures that tap for mana or an ability do more at home.
    const utility = (iid: string) => P(iid) <= 1 && !landCard(view, iid) && (this.bOf(view, iid)?.faces[view.cards[iid]?.faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.costs.some((x) => x.kind === 'tap'));
    // So does one whose {T} ability will bring more after combat than its attack (Eggs, a card), when the mana for it is there.
    const busy = this.busyAtHome(view, chars, q.among.filter((i) => P(i) > 1));
    for (const i of busy) this.stayed.set(i, 'its ability does more');
    const team = this.teamAttack(view, chars, at);
    // (When an attack trigger makes the whole team big, the small ones count too.)
    let cands = q.among.filter((iid) => P(iid) > 0 && (team.swells || (!utility(iid) && !busy.has(iid)))).sort((a, b) => P(b) - P(a));
    const target = view.players[at];
    if (!cands.length) {
      this.lastWhy = 'attack with nobody (no attacker worth sending)';
      // (What their swing back costs a side that stays at home: what another attack is measured against, `combatTrick`.)
      if (this.weighing) this.planWorth = -0.7 * swingBack(this.opponentsCreatures(view, chars).filter((i) => P(i) > 0).map((i) => this.fighter(view, chars, i, this.seat)), this.myCreatures(view, chars).filter((i) => !view.cards[i].tapped).map((i) => this.fighter(view, chars, i, at)), { life: me.life - w.safetyLife, poison: me.poison }, { life: target.life }, (b, a) => this.canBlock(chars, b.id, a.id), this.unseen(view, at)).cost;
      return [];
    }
    const poisonPer = new Map(cands.map((i) => [i, this.poisonOf(view, chars, i)]));
    const poisons = [...poisonPer.values()].some((n) => n > 0);
    const rivals = view.players.filter((p) => p.seat !== this.seat && p.seat !== at && !p.lost);
    const everyones = this.opponentsCreatures(view, chars);
    const theirs = rivals.length ? everyones.filter((b) => view.cards[b]?.controller === at) : everyones;
    const blockers = theirs.filter((b) => view.cards[b]?.controller === target.seat && !view.cards[b]?.tapped);
    // Each of the others has a turn of its own before mine.
    const foes = rivals.map((p) => ({ swing: everyones.filter((b) => view.cards[b]?.controller === p.seat && !this.kw(chars, b, 'defender')).map((b) => this.fighter(view, chars, b, this.seat)).filter((x) => x.p > 0 && !x.fleeting && !x.grounded), who: { life: p.life, poison: p.poison }, share: this.share(view, p.seat, at), unseen: this.unseen(view, p.seat) }));
    const homeNow = (going: string[]) => this.myCreatures(view, chars).filter((i) => !going.includes(i) && !this.committed.has(i) && !view.cards[i]?.tapped).map((i) => this.fighter(view, chars, i, at));
    /** Would one of the others kill me, with these gone to attack? */
    const exposed = (going: string[]) => foes.some((x) => x.swing.length > 0 && swingBack(x.swing, homeNow(going), { life: me.life, poison: me.poison }, x.who, (b, a) => this.canBlock(chars, b.id, a.id)).lethal);
    // "Creatures can't attack you unless their controller pays …" (508.1h): only those whose cost it can pay, all together.
    const taxes = this.attackTaxes(view, chars);
    const every = cands;
    if (taxes) cands = this.payable(view, cands, taxes, target.seat);
    if (!cands.length) { this.lastWhy = 'no attack (it can\u2019t pay what attacking costs)'; return []; }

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
    // The mana makers and the busy ones go too when the game ends with them and not without them.
    const everyone = taxes ? cands : q.among.filter((i) => P(i) > 0).sort((a, b) => P(b) - P(a));
    if (everyone.length > cands.length && reach(cands).dmg < target.life && reach(everyone).dmg >= target.life) cands = everyone;
    const through = (list: string[]) => reach(list).dmg;
    const all = reach(cands);
    // (A second combat after this one, its attackers untapped: the damage comes twice.)
    if (this.secondCombat(view, cands)) { all.dmg *= 2; all.poison *= 2; }
    const kills = (x: { dmg: number; poison: number }) => x.dmg >= target.life || (x.poison > 0 && (target.poison ?? 0) + x.poison >= 10) || cmdLethal;
    let allIn = kills(all);
    if (allIn && rivals.length) {
      // The game goes on after this one: no more than it takes (with something to spare), the rest stays free for others or at home.
      const spare = this.bare ? 0 : Math.min(3, target.zones.hand.length + 2 * blockers.length);
      for (const i of [...cands].reverse()) {
        if (cands.length < 2 || this.secondCombat(view, cands)) break;
        const fewer = cands.filter((x) => x !== i), r = reach(fewer);
        if (kills({ dmg: r.dmg - spare, poison: r.poison })) cands = fewer;
      }
      Object.assign(all, reach(cands));
      // Not when another player then kills me.
      if (exposed(cands) && !exposed([])) allIn = false;
    }
    if (allIn) {
      this.lastWhy = cmdLethal && all.dmg < target.life ? `all in: 21 commander damage through the best blocks with ${cands.map((i) => this.nameOf(view, i)).join(', ')}`
        : all.dmg >= target.life
        ? `all in: lethal through the best blocks (${all.dmg} ≥ ${target.life}) with ${cands.map((i) => this.nameOf(view, i)).join(', ')}`
        : `all in: ten poison through the best blocks (${target.poison ?? 0} + ${all.poison}) with ${cands.map((i) => this.nameOf(view, i)).join(', ')}`;
      this.attackScore = 1000; this.planWorth = LETHAL; this.planGain = KNOCKOUT;
      return cands;
    }

    // Not lethal: the attack worth most (combat.ts): what it brings through their best blocks, its triggers included, less
    // what their swing back does to a side with fewer blockers at home.
    const wakes = this.untapsInTime(view, at); // (tapped now, but up again before they swing back)
    const home = this.myCreatures(view, chars).filter((i) => !cands.includes(i) && !this.committed.has(i) && (!view.cards[i]?.tapped || wakes.has(i)));
    const f = (i: string) => this.fighter(view, chars, i, i !== undefined && view.cards[i]?.controller === this.seat ? at : this.seat);
    const them = theirs.map((i) => ({ i, f: f(i) }));
    const plan = bestAttack({
      ready: cands.map(f), home: home.map(f),
      blockers: them.filter((x) => blockers.includes(x.i)).map((x) => x.f), others: them.filter((x) => !blockers.includes(x.i)).map((x) => x.f),
      me: { life: me.life - w.safetyLife, poison: me.poison }, them: { life: target.life, poison: target.poison },
      canBlock: (b, a) => this.canBlock(chars, b.id, a.id),
      dials: { press: this.press(view, chars, at) },
      unseen: this.unseen(view, at),
      ...(this.killOnly ? { killOnly: true } : {}),
      ...(foes.length ? { foes, backShare: this.share(view, at, at) } : {}),
      ...(team.swell ? { swell: team.swell } : {}), ...(team.again ? { again: team.again } : {}),
    });
    if (!this.weighing) this.attackedTurn = view.turn;
    const out = plan.attack.map((x) => x.id);
    const stay = (i: string) => {
      const killer = them.find((x) => blockers.includes(x.i) && this.canBlock(chars, x.i, i) && exchange(f(i), [x.f]).attackerDies);
      const back = plan.back.lethal || plan.back.dmg > me.life / 3;
      return back || !killer ? 'kept home against the swing back' : `a block would kill it for too little (${this.nameOf(view, killer.i)})`;
    };
    for (const i of every) if (!out.includes(i) && !busy.has(i)) this.stayed.set(i, !cands.includes(i) ? "can't pay to attack" : stay(i));
    // A poison deck goes for the player closest to ten poison counters (704.5c); otherwise damage, and the lowest life.
    const got = reach(out);
    this.planWorth = plan.score;
    this.planGain = plan.score - plan.idle;
    this.planHit = plan.result.lethal ? KNOCKOUT : Math.max(0, plan.result.score);
    this.attackScore = plan.score >= LETHAL ? 1000 : got.dmg + got.poison + (poisons ? (target.poison ?? 0) * 3 : 0) + (out.length ? Math.max(0, 40 - target.life) * 0.2 : 0);
    this.lastWhy = out.length
      ? `attack with ${out.map((i) => `${this.nameOf(view, i)} ${P(i)}/${this.T(chars, i)}`).join(', ')} (worth ${plan.score.toFixed(1)}; their swing back ${plan.back.dmg})`
      : `no attack (${plan.weighed.some((x) => x.who.length && x.gross > 0) ? 'kept home against the swing back' : 'every attack loses a creature for nothing'})`;
    return out;
  }

  /** The turn an attack was last decided: a trigger for "the first time each turn" brings no other combat after that. */
  private attackedTurn = -1;

  /**
   * How many times over the damage of `from`'s creatures counts against `to` and its creatures: "it deals double that damage
   * instead", "prevent half that damage" (614.1a, 615.1a), from the permanents in play.
   */
  private damageTimes(view: TableState, from: SeatId, to: SeatId): number {
    let n = 1;
    const covers = (of: unknown, seat: SeatId, controller: SeatId): boolean => {
      if (of === undefined) return true;
      const who = typeof of === 'string' ? of : (of as ObjectSpec).quantifier === 'this' ? null : (of as { orPlayer?: string }).orPlayer ?? ((of as ObjectSpec).controller as string | undefined) ?? 'any';
      return who !== null && (/^(any|each|player|any_target)/.test(who) || (/^you/.test(who) ? seat === controller : /opponent/.test(who) ? seat !== controller : false));
    };
    for (const src of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[src];
      if (!c || c.faceDown) continue;
      for (const a of this.now(view, src)?.faces[c.faceIndex]?.abilities ?? []) {
        if (a.kind !== 'replacement') continue;
        const e = a.effect;
        if (e.kind === 'multiply' && e.what === 'damage' && e.factor && !e.noncombatOnly && covers(e.source, from, c.controller) && covers(e.to, to, c.controller) && (!e.during || (e.during === 'your_turn') === (view.activeSeat === c.controller))) n *= e.factor;
        else if (e.kind === 'prevent' && e.half && !e.noncombatOnly && covers(e.damageFrom, from, c.controller) && covers(e.damageTo, to, c.controller)) n *= 0.5;
      }
    }
    return n;
  }

  /**
   * What attacking does to the attackers themselves: "whenever this attacks, creatures you control get +X/+X and gain trample",
   * and another combat after this one. Read from the records of its permanents.
   */
  private teamAttack(view: TableState, chars: CharsOf, at: SeatId): { swells: boolean; swell?: (who: Fighter[]) => Fighter[]; again?: (who: Fighter[]) => boolean } {
    type Boost = { needs: string | null; p: number; t: number; kws: string[]; attackersOnly: boolean; /** Those it helps, when not all. */ only?: Set<string> };
    const boosts: Boost[] = [];
    const again: (string | null)[] = [];
    for (const src of view.players[this.seat].zones.battlefield) {
      const c = view.cards[src];
      if (!c || c.controller !== this.seat || c.faceDown) continue;
      for (const a of this.now(view, src)?.faces[c.faceIndex]?.abilities ?? []) {
        if (a.kind !== 'triggered') continue;
        const own = a.event.on === 'attacks' && a.event.what?.quantifier === 'this';
        // ("Whenever one or more Elves you control attack, they gain …": those that fit.)
        const some = a.event.on === 'attacks' && a.event.what?.quantifier === 'one_or_more' && a.event.what.controller === 'you' ? new Set(fitting({ ...a.event.what, quantifier: 'each' } as ObjectSpec, this.uctx(view, src))) : null;
        const any = !!some || a.event.on === 'attack_declared' && a.event.who === 'you' && (a.event.min ?? 1) <= 1 && !a.event.totalPower && !a.event.withThis;
        if (!own && !any) continue;
        const needs = own ? src : null;
        const fx = flat(a.effects);
        if (fx.some((e) => e.kind === 'extra_combat') && this.attackedTurn !== view.turn) again.push(needs);
        const b: Boost = { needs, p: 0, t: 0, kws: [], attackersOnly: false };
        for (const e of fx) {
          if (e.kind !== 'pump' && e.kind !== 'grant') continue;
          const w = e.what;
          if (some ? w.quantifier !== 'that' && w.quantifier !== 'each' : false) continue;
          if (!(some && w.quantifier === 'that') && (w.quantifier !== 'each' || (w.controller !== 'you' && !w.is?.includes('attacking')) || w.subtypes?.length)) continue;
          if (some && w.quantifier === 'that') b.only = some;
          if (e.kind === 'pump') { b.p += Math.max(0, amountNow(e.power, this.uctx(view, src)) ?? 0); b.t += Math.max(0, amountNow(e.toughness, this.uctx(view, src)) ?? 0); }
          else b.kws.push(...(e.keywords ?? []));
        }
        if (b.p || b.kws.length) boosts.push(b);
      }
    }
    const there = (x: string | null, who: Fighter[]) => (x === null ? who.length > 0 : who.some((f) => f.id === x));
    const made = new Map<string, Fighter>();
    const times = this.damageTimes(view, this.seat, at);
    return {
      swells: boosts.some((b) => b.p > 0),
      ...(boosts.length ? { swell: (who: Fighter[]) => {
        const live = boosts.filter((b) => there(b.needs, who) && (!b.only || who.some((f) => b.only!.has(f.id))));
        if (!live.length) return who;
        const key = live.map((b) => b.needs).join();
        return who.map((f) => {
          const on = live.filter((b) => !b.only || b.only.has(f.id));
          const p = on.reduce((n, b) => n + b.p, 0) * times, t = on.reduce((n, b) => n + b.t, 0), kws = on.flatMap((b) => b.kws);
          const k = `${key}|${f.id}`;
          let g = made.get(k);
          if (!g) made.set(k, (g = { ...f, p: f.p + p, t: f.t + t, trample: f.trample || kws.includes('trample'), first: f.first || kws.includes('first strike'), double: f.double || kws.includes('double strike'), menace: f.menace || kws.includes('menace'), lifelink: f.lifelink || kws.includes('lifelink'), deathtouch: f.deathtouch || kws.includes('deathtouch'), indestructible: f.indestructible || kws.includes('indestructible') }));
          return g;
        });
      } } : {}),
      ...(again.length ? { again: (who: Fighter[]) => again.some((x) => there(x, who)) } : {}),
    };
  }

  /**
   * Opponents' creatures that a rule on the table keeps from attacking me in their own turn ("creatures without flying
   * can't attack", 508.1c): no swing back to fear from them. The engine's own check, as if it were that player's turn.
   */
  private grounded(view: TableState, chars: CharsOf): Set<string> {
    const m = this.memoFor(view);
    if (m.grounded) return m.grounded;
    const out = m.grounded = new Set<string>();
    // (Tapped with a stun counter: it stays tapped through its controller's next untap step, 122.1d.)
    for (const i of this.opponentsCreatures(view, chars)) if (view.cards[i].tapped && (view.cards[i].counters.stun ?? 0) > 0) out.add(i);
    const rule = view.players.flatMap((p) => p.zones.battlefield).some((i) => (this.now(view, i)?.faces[view.cards[i]?.faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'static' && a.effect.kind === 'cant' && /^attack/.test(a.effect.action)));
    if (!rule) return out;
    try {
      const t = m.ev.table;
      const theirs = this.opponentsCreatures(view, chars);
      const fresh = { ...t, cards: { ...t.cards, ...Object.fromEntries(theirs.map((i) => [i, { ...t.cards[i], tapped: false }])) } };
      const ready: CharsOf = (i) => { const c = chars(i); return c && theirs.includes(i) ? { ...c, tapped: false, keywords: c.keywords.includes('haste') ? c.keywords : [...c.keywords, 'haste'] } : c; };
      for (const seat of new Set(theirs.map((i) => t.cards[i].controller))) {
        const at = attackChoices({ table: { ...fresh, activeSeat: seat }, overlay: { ...m.ev.overlay, combat: null } }, this.behaviourOf, ready).flatMap((c) => { const o = c.options.find((x) => x.defender === this.seat && !x.planeswalker); return o ? [{ iid: c.iid, tax: o.taxes.reduce((n, x) => n + (x.mana === null ? 99 : costTotal(parseCost(x.mana))), 0) }] : []; });
        const can = new Set(at.filter((x) => !x.tax).map((x) => x.iid));
        // Those that cost mana to attack with: the biggest of them its lands can pay for.
        let lands = view.players[seat].zones.battlefield.filter((i) => landCard(view, i)).length;
        for (const x of at.filter((y) => y.tax).sort((p, q) => this.P(chars, q.iid) - this.P(chars, p.iid))) if (x.tax <= lands) { lands -= x.tax; can.add(x.iid); }
        for (const i of theirs) if (t.cards[i].controller === seat && !can.has(i)) out.add(i);
      }
    } catch { out.clear(); }
    return out;
  }

  /** A creature as the combat arithmetic sees it, attacking `at` (or blocking). */
  private fighter(view: TableState, chars: CharsOf, i: string, at: SeatId | null): Fighter {
    const m = this.memoFor(view);
    m.fighters ??= new Map();
    const key = `${i}|${at}`;
    // (Only for the table as it is: with a boost thought of, it is another creature.)
    const real = !m.chars || chars === m.chars;
    const hit = real ? m.fighters.get(key) : undefined;
    if (hit) return hit;
    const kw = (k: string) => this.kw(chars, i, k);
    const fleeting = this.fleeting(view, i);
    const f: Fighter = {
      id: i, p: Math.max(0, this.P(chars, i)) * (at === null ? 1 : this.damageTimes(view, view.cards[i]?.controller ?? this.seat, view.cards[i]?.controller === at ? this.seat : at)), t: this.T(chars, i) - (snapOf(view)?.overlay.damage?.[i] ?? 0),
      // (What it does for its side besides fighting is lost with it: an engine is not risked for a few points of damage.)
      value: (this.value(view, chars, i) + 0.5 * Math.min(10, Math.max(0, this.engine(view, i)))) * (fleeting ? 0.3 : 1) + this.keepsAway(view, i),
      first: kw('first strike'), double: kw('double strike'), trample: kw('trample'), deathtouch: kw('deathtouch'), lifelink: kw('lifelink'),
      menace: kw('menace'), indestructible: kw('indestructible'), vigilance: kw('vigilance') || (at !== null && view.cards[i]?.controller === this.seat && this.untapsInTime(view, at).has(i)), infect: kw('infect'), fleeting, ...(view.cards[i]?.controller !== this.seat && this.grounded(view, chars).has(i) ? { grounded: true } : {}),
      ...(view.cards[i]?.controller !== this.seat && this.growth(view, i) ? { grow: this.growth(view, i) } : {}),
      poison: this.poisonOf(view, chars, i) - (kw('infect') ? this.P(chars, i) : 0),
      ...(at !== null ? { cmd: this.cmdSoFar(view, i, at) ?? undefined } : {}),
      ...this.combatTriggers(view, chars, i),
      // (Gone as the turn ends whatever it does: nothing is lost with it, what its death brings comes without a block as
      // well, and an attack can only gain.)
      ...(fleeting && leaving(this.uctx(view, null), i) === 'gone' ? { value: 0, onDeath: 0, onAttack: (this.combatTriggers(view, chars, i).onAttack ?? 0) + 0.3 } : {}),
    };
    if (real) m.fighters.set(key, f);
    return f;
  }

  /**
   * What a creature's own triggers, and those of its controller's other permanents about it, are worth when it attacks,
   * when it connects with a player and when it dies, on the scale of worth.ts and counted for its controller. Read from the
   * card records (the event and what it is about), never from names.
   */
  private combatTriggers(view: TableState, chars: CharsOf, i: string, /** Only the abilities of these permanents. */ sources?: string[]): { onAttack?: number; onHit?: number; onDeath?: number } {
    const seat = view.cards[i]?.controller;
    if (seat === undefined) return {};
    const known = (this.memoFor(view).triggers ??= new Map());
    const key = sources ? `${i}|${sources.join(',')}` : i;
    const got = known.get(key);
    if (got) return got;
    let onAttack = 0, onHit = 0, onDeath = 0;
    // Annihilator N (702.86): that many permanents of theirs, the least they have.
    if (!sources) for (const a of this.now(view, i)?.faces[view.cards[i].faceIndex ?? 0]?.abilities ?? []) if (a.kind === 'keyword' && /^annihilator$/i.test(a.name)) onAttack += 2.5 * (Number(a.param) || 1);
    const about = (spec: ObjectSpec | undefined, src: string): number => {
      if (!spec) return 0;
      if (spec.quantifier === 'this') return i === src ? 1 : 0;
      if (spec.quantifier === 'equipped' || spec.quantifier === 'enchanted') return view.cards[src]?.attachedTo === i ? 1 : 0;
      if (/another/.test(spec.quantifier) && i === src) return 0;
      if (spec.is?.includes('nontoken' as never) && view.cards[i]?.isToken) return 0;
      let fits = false;
      try { fits = fitting({ ...spec, quantifier: 'a', is: spec.is?.filter((x) => (x as string) !== 'nontoken') } as ObjectSpec, this.uctx(view, src, undefined, seat)).includes(i); } catch { /* not judged */ }
      // "One or more": the whole attack makes it once; a share for each creature that could.
      return fits ? (spec.quantifier === 'one_or_more' ? 0.6 : 1) : 0;
    };
    // (One thought of as if it were there already, `wouldAttack`: its own triggers come with it.)
    const field = view.players.flatMap((p) => p.zones.battlefield), there = field.includes(i);
    for (const src of there ? field : [...field, i]) {
      const c = view.cards[src];
      if (!c || c.controller !== seat || c.faceDown || (sources && !sources.includes(src))) continue;
      for (const a of (there || src !== i ? this.now(view, src) : this.bOf(view, src))?.faces[c.faceIndex ?? 0]?.abilities ?? []) {
        if (a.kind !== 'triggered') continue;
        for (const e of a.event.on === 'any_of' ? a.event.events : [a.event]) {
          const spec = (e as { what?: ObjectSpec }).what;
          if (e.on !== 'attacks' && e.on !== 'dies' && e.on !== 'deals_combat_damage_to_player' && e.on !== 'deals_damage' && !(e.on === 'leaves' && !e.withoutDying)) continue;
          if (e.on === 'deals_damage' && !/player|opponent/.test(String(e.to))) continue;
          const n = about(spec, src);
          if (!n) continue;
          const cx = { ...this.wctx(view, src), seat, value: (x: string) => this.value(view, chars, x) };
          const w = n * Math.max(0, Math.min(14, Math.max(this.payoff(view, a.effects, i), worthOf(a.effects, cx))));
          if (e.on === 'attacks') onAttack += w; else if (e.on === 'dies' || e.on === 'leaves') onDeath += w; else onHit += w;
        }
      }
    }
    const all = { ...(onAttack ? { onAttack } : {}), ...(onHit ? { onHit } : {}), ...(onDeath ? { onDeath } : {}) };
    known.set(key, all);
    return all;
  }

  /** A creature card's worth once it is in play, by its cost and size. */
  private cardWorth(d: { manaValue?: number | null; power?: string | null; toughness?: string | null }): number {
    return (d.manaValue ?? 0) + ((Number(d.power) || 0) + (Number(d.toughness) || 0)) / 2;
  }

  /** Triggers of this player's permanents for a land entering that make something bigger or bring something ("landfall"). */
  private landfall(view: TableState, seat: SeatId): number {
    return view.players[seat].zones.battlefield.filter((i) => view.cards[i] && !view.cards[i].faceDown && (this.now(view, i)?.faces[view.cards[i].faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'triggered' && a.event.on === 'landfall')).length;
  }
  /** What one land drop of its controller's adds to a creature: "whenever a land enters, put a +1/+1 counter on each …". */
  private growth(view: TableState, i: string): number {
    const m = this.memoFor(view);
    if (!m.growth) {
      m.growth = new Map();
      for (const src of view.players.flatMap((p) => p.zones.battlefield)) {
        const c = view.cards[src];
        if (!c || c.faceDown || c.controller === this.seat) continue;
        for (const a of this.now(view, src)?.faces[c.faceIndex ?? 0]?.abilities ?? []) {
          if (a.kind !== 'triggered' || a.event.on !== 'landfall') continue;
          for (const e of flat(a.effects)) {
            const n = e.kind === 'add_counters' && e.counter === '+1/+1' ? Number(e.amount) || 0 : e.kind === 'pump' ? Number(e.power) || 0 : 0;
            if (n <= 0 || (e.kind !== 'add_counters' && e.kind !== 'pump') || !e.what || typeof e.what !== 'object' || !('quantifier' in e.what) || !['each', 'all', 'this'].includes(e.what.quantifier)) continue;
            const at = e.what.quantifier === 'this' ? [src] : fitting(e.what, this.uctx(view, src, undefined, c.controller));
            for (const x of at) m.growth.set(x, (m.growth.get(x) ?? 0) + n);
          }
        }
      }
    }
    return m.growth.get(i) ?? 0;
  }
  /** What of theirs is only gone while this stays: the card it exiled, the creature it made something else. It comes back when this dies. */
  private keepsAway(view: TableState, i: string): number {
    const o = snapOf(view)?.overlay;
    if (!o || view.cards[i]?.controller !== this.seat) return 0;
    const back = (this.now(view, i)?.faces[view.cards[i].faceIndex ?? 0]?.abilities ?? []).some((a) => /"(leaves|while_source_on_battlefield)"/.test(JSON.stringify(a)));
    if (!back) return 0;
    const theirs = (x: string) => view.cards[x] && (view.cards[x].owner ?? view.cards[x].controller) !== this.seat;
    const away = [...Object.entries(o.exiledWith ?? {}).filter(([, by]) => by === i).map(([x]) => x), ...(o.effects ?? []).filter((e) => (e as { source?: string; sourceIid?: string }).source === i || (e as { sourceIid?: string }).sourceIid === i).filter((e) => e.kind === 'becomes').map((e) => e.iid)];
    return Math.min(14, [...new Set(away)].filter(theirs).reduce((n, x) => { const d = view.defs[view.cards[x].defId]; return n + (d ? 0.8 * this.cardWorth(d) : 0); }, 0));
  }

  /** Rewards worth.ts counts low because they depend on what turns up: a creature put onto the battlefield, the dead one coming back. */
  private payoff(view: TableState, effects: Effect[], about: string): number {
    return flat(effects).reduce((n, e) => {
      if ((e.kind === 'reveal_until' || e.kind === 'dig') && (e.kind === 'dig' ? e.take?.to : e.to) === 'battlefield') return n + 9 + ((e as { attacking?: unknown }).attacking ? 3 : 0);
      if (e.kind === 'move' && e.to === 'battlefield' && (e.from === 'hand' || e.what.zone === 'hand')) {
        const best = Math.max(0, ...view.players[this.seat].zones.hand.filter((i) => view.cards[i] && (!e.what.types?.length || e.what.types.some((t) => new RegExp(`\\b${t}\\b`, 'i').test(frontType(view.defs[view.cards[i].defId]?.typeLine))))).map((i) => { const d = view.defs[view.cards[i].defId]; return (defManaValue(d) ?? 0) + (Number(d?.power) || 0); }));
        return n + Math.min(12, best);
      }
      if (e.kind === 'return_from_graveyard' && e.to === 'battlefield' && (e.what.quantifier === 'that' || e.what.quantifier === 'this')) return n + (e.faceDown ? 4 : 0.8 * this.value(view, this.charsOf(view), about));
      // (The best creature card there, for whoever controls it: the graveyards are open.)
      if (e.kind === 'return_from_graveyard' && e.to === 'battlefield' && e.what.quantifier === 'target') {
        const seat = view.cards[about]?.controller ?? this.seat;
        const from = e.what.controller === 'you' ? view.players[seat].zones.graveyard : view.players.flatMap((p) => p.zones.graveyard);
        return n + Math.min(12, Math.max(0, ...from.map((i) => { const d = view.defs[view.cards[i]?.defId]; return d && (!e.what.types?.length || e.what.types.some((t) => new RegExp(`\\b${t}\\b`, 'i').test(frontType(d.typeLine)))) ? this.cardWorth(d) : 0; })));
      }
      if (e.kind === 'extra_combat') return n + 7;
      // (It hits twice: its power once more.)
      if (e.kind === 'grant' && (e.what.quantifier === 'that' || e.what.quantifier === 'this') && e.keywords.some((k) => /^double strike$/i.test(k)) && !this.kw(this.charsOf(view), about, 'double strike')) return n + 0.6 * Math.max(0, this.P(this.charsOf(view), about));
      return n;
    }, 0);
  }

  /**
   * How hard it presses: more when it wins the race, when its board is the bigger one (an advantage not used is given
   * back) and as the game grows long; less when it is the one with time. A plan's posture leans on it.
   */
  private press(view: TableState, chars: CharsOf, at: SeatId): number {
    const posture = (this.plan?.attack === 'aggressive' ? 1.35 : this.plan?.attack === 'defensive' ? 0.85 : 1.1) * roleLean(this.plan);
    const clock = (of: string[], life: number) => { const n = of.filter((i) => !this.kw(chars, i, 'defender')).reduce((x, i) => x + this.P(chars, i), 0); return n > 0 ? life / n : 99; };
    const mineAll = this.myCreatures(view, chars), theirAll = this.opponentsCreatures(view, chars).filter((i) => view.cards[i]?.controller === at);
    const mine = clock(mineAll, view.players[at]?.life ?? 40), theirs = clock(theirAll, view.players[this.seat].life);
    const sum = (l: string[]) => l.reduce((n, i) => n + this.value(view, chars, i), 0);
    const board = Math.max(0.85, Math.min(1.7, Math.sqrt((sum(mineAll) + 6) / (sum(theirAll) + 6))));
    const late = 1 + Math.max(0, view.turn - 16) * 0.03;
    return posture * (mine <= theirs ? 1.15 : mine > 2 * theirs ? 0.9 : 1) * board * late;
  }

  /** Damage an opponent may add to a swing back that the table doesn't show (a haste creature, burn), from cards and mana anyone can count. */
  private unseen(view: TableState, at: SeatId): number {
    const p = view.players[at];
    if (!p) return 0;
    const lands = p.zones.battlefield.filter((i) => landCard(view, i)).length;
    return Math.min(4, p.zones.hand.length, Math.floor(lands / 2));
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
    const kw = (i: string, k: string) => this.kw(chars, i, k);
    const incoming = attackers.reduce((n, a) => n + this.P(chars, a) * this.damageTimes(view, view.cards[a].controller, this.seat) * (kw(a, 'double strike') ? 2 : 1), 0);
    const plan = new Map<string, string>();
    if (attackers.length) {
      const foe = view.cards[attackers[0]].controller;
      const swinging = attackers.map((a) => this.fighter(view, chars, a, this.seat));
      const mine = q.among.map((b) => this.fighter(view, chars, b, foe));
      const best = bestBlocks(swinging, mine, { life: me.life, poison: me.poison }, { life: view.players[foe]?.life ?? 40 }, (b, a) => this.canBlock(chars, b.id, a.id), { press: this.plan?.attack === 'aggressive' ? 0.85 : this.plan?.attack === 'defensive' ? 1.2 : 1 });
      for (const [a, bs] of best.blocks) for (const b of bs) plan.set(b, a);
    }
    this.plannedBlocks = plan;
    this.lastWhy = plan.size ? `block: ${[...plan].map(([b, a]) => `${this.nameOf(view, b)} → ${this.nameOf(view, a)}`).join(', ')} (incoming ${incoming}, life ${me.life})` : `no blocks (incoming ${incoming}, life ${me.life})`;
    return [...plan.keys()];
  }
}
