/**
 * The rules engine at a real table (solo on the phone, or on the table server).
 *
 * `rulesStep(table, action, behaviourOf)` turns a player's action (cast, activate, pass, answer a
 * question, a manual move on the board) into ordinary table events, ending with one `rules`
 * event that holds the engine's own state (the stack, the effects beside the table, the question
 * it is waiting on). The caller applies them as one step: they sync, log and undo like any
 * player's step, and with the engine off nothing of this runs.
 *
 * The engine proposes; the players decide. A manual move is always accepted (the engine only
 * settles what follows from it: state-based actions, triggers). Anything the engine can't do is
 * left in `notes` as a plain instruction.
 *
 * Where a cast spell is: its card stays where it was cast from (hand, command zone, graveyard)
 * while its item is on the stack, then moves when it resolves, is countered or fizzles.
 */
import { askSettingsNow, withSkipAsks } from './asks';
import { handAnswer, offeredChanged } from './handAnswer';
import { thatOne, type ThatOne } from '../stack/thatOne';
import { watch } from '../stack/watch';
import { castWords } from '@/game/describe';
import { publicName } from '@/game/faceDown';
import { twinsAmong } from '@/game/tokenGroups';
import { canSee, swapEventSeats } from '@/game/view';
import { faceUpCost, faceUpWords } from './faceDown';
import { byHand, manualLine, type HandLine, type HandEdit } from './byHand';
import { apply, commanderTax, locate } from '@/game/core';
import { defaultRng, rollForFirst, shuffled, type Rng } from '@/game/actions';
import type { CastInfo, SeatId, Step, TableEvent, TableState, ZoneId } from '@/game/types';
import { boardSoFar, type Made } from './soFar';
import { applyOverlay, emptyOverlay, modesEverUsed, modesUsedThisTurn, withModesUsed, type CombatState, type MayPlay, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import {
  orPlayerCovers, resolveItem, spellAsCast, stackAlts, stackItemFits, stackItemFrom, stormTrigger, targetLegal, targetSlots, triggerItems,
  isPaidFact, sameTwice, type Answer, type ChoiceDistinct, type ChoiceTotal, type DamageDivision, type ManaAsk, type PaidFact, type PayAnswer, type Question, type Resolution, type TargetSlot, type TaxAsk,
  sourceName, type CastFor, givesUp,
  answerFits, eachRow, isPayAnswer, questionId,
} from '../stack/resolve';
import { afterTiedMana, autoPayment, manaCover, usableSource, withoutPhyrexian } from './manaSources';
import { canPayRest as canPayParts, eachItsOwn } from './payable';
import { PayLedger, controlledBy, givesItselfUp, tapsFirst } from './payment';
import { enoughOf, isPooled, pickCounters } from '../stack/choices';
import { applyStack, apnap, contextLeft, emptyStack, newTargets, topItem, type NewItem, type StackItem, type StackEvent, type StackState, type Target } from '../stack/stack';
import { castsThisTurn, emptyMemory, listenersOf, memoryFor, spellInfo, type GameEvent, type Triggered, type TurnMemory } from '../stack/triggers';
import { shieldEvents } from './shields';
import { combatChooser } from './combatChoice';
import { evalCondition } from './conditions';
import type { ReplaceCtx, UsedShield } from './replace';
import { conditionWords, effectsWords, effectWords, specWords, whoWords } from '../stack/words';
import { boughtWith } from '../stack/costGives';
import { lastsNamed, lastsTheir } from '../stack/durations';
import { overlayLines, toldToAll, type SaidWith } from './overlayWords';
import { toYou } from '../stack/secondPerson';
import { toldOnce } from './toldOnce';
import { askKey, kindOf, colourAsk, doing, publicAsk, thingsOf, word, type Ask, type AskData } from '../stack/ask';
import { sameShown, shownGroups, type ShownGroup } from './shown';
import { unknownNote, unknownNoteAt } from './unknown';
import { evalAmount, withKnownAmounts } from './conditions';
import { cardPT, charsFor, summoningSick } from './characteristics';
import { activateVerdict, cantPayLife, activatesAsThoughHaste, attackProblems, cantTurnFaceUp, castVerdict, exiledWithGrant, playerCant, playFrom, playerUntargetable as ruleUntargetable, tableRules, uncounterable, ownPlayFrom, countersBarred, mayPlayNow } from './restrictions';
import { drawInstead, lifeReplaced, millCount, modifyDamage, revealFromHand, revealWords, eventsAsReplaced } from './replace';
import { enchantSpec } from './catalog';
import { FACE_DOWN_PART, cardFront, castForms, castPart, formInfo, landForms, costColors, defManaValue, doorLocked, halfManaValue, halvesOf, isModalDfc, isOmen, layoutOf, ownManaCost, partInfo, type SpellPart } from './halves';
import { ALT_KINDS, NOT_ALTERNATIVE, altCosts, altCostWhyNot, emergeChoices, exiledAfter, exiledAnywhere, offStackRule, onlyAlternative, impendingCounters, overloaded, prototypeOf } from './altCosts';
import { isPrepared, preparedHost, prepareSpellOf } from './prepared';
import { BESTOW_TARGET, bestowFromGraveyard } from './altCosts';
import { abilitiesNow, recordNow } from './abilitiesNow';
import { grantedListeners, grantedSpellKeywords, keywordCost, withAllGranted } from './keywordAbilities';
import { finalChapter, isChapterOf } from './sagas';
import { liveStatics, choiceAllows, covers, levelOf } from './statics';
import { exilersOf, applyTableEvents, detectAndRemember, enchantsPlayer, happenedIf, isSaga, keywordsOf, logOnly, recording, reflexiveHolds, settle, stateTriggers, tableIf, timesOnBoard, type BehaviourOf } from './run';
import { defaultAnswer } from './sandbox';
import { shuffleEvents } from './search';
import { canAdvance, hasPriority, startNextStep } from './turn';
import { activationKey, activationProblem, activationsThisTurn, hasFlash, questionFirst, restrictionHolds, timingProblem, type TimedAction } from './timing';
import { canAct, canRespond } from './autopass';
import { couldAnswer, type AnswerOptions } from './couldAnswer';
import { needsCombat } from './needsCombat';
import { mark, PART } from '../stack/parts';
import { compare as compareNumbers, creatureTypes, fitsObject, groupWords, lastSize, objInfo, type ObjInfo, type SpellTarget } from './objects';
import type { Ability, Amount, CardBehaviour, Cost, Effect, ObjectSpec, StaticEffect } from '../behaviour/types';
import { paidByLife, phyrexianKey, addsWords, bestYield, costTotal, matchUnits, parseCost, partsText, payFromPool, payLots, payPartly, poolSymbols, poolText, poolUnits, settledYield, sourcesCover, unitsOf, settleYields, leftoverWays, splitOptions, type CostParts, type ManaYield, type TiedMana, pickAlike, yieldUnits } from './mana';
import { leftovers, spendAsk, wayOf } from './manaLeft';
import { describeCost } from './altCosts';
import { dividedPart, targetKey } from '../stack/division';
import { applyPayHelp, costChoices, offeringChoices, payHelps, spellCost, spellPart, unlockCost, type ExtraCost } from './costs';
import { addPool, asSnow, manaCostValue, MANA_KEYS, poolOf, poolTotal, snowTotal, spendPool, splitSnow, withSnow, type ManaKey, type ManaPool, type SnowPool } from './mana';
import { attackChoices, attackersLeftOut, blockChoices, blockDuties, blockersLeftOut, mustBlockAttacker, blocksAllowed, damagePlan, declareAttackers, declareBlockers, legalAttack, legalBlocks, blockRoom, mayExert, needsSecondDamageStep, type AttackChoice, type AttackDecl, type Assignment, type BlockDecl } from './combat';
import { playerUntargetable } from './protection';
import { GOLDFISH } from '../state/overlay';
import { asItLeft, lastKnown, onceKey, seqOf, sourceWas, type LastKnown } from '../state/lastKnown';
import { markContext, markFound, type Leaving } from '../stack/markLeft';
import { STEPS } from '@/game/types';
import { BUDGET, budgetOver, EngineStuck, tick, withBudget, worked } from './budget';
import { manaFromTapping, manaYields, onlyForWords, outlasts, spendOrder, restOfManaAbility, tiedMayPay, type PayFor } from './manaBoost';
import type { EngineView } from './run';
import { attackedSeat, isBattle, protectorsFor } from './battles';
import { landsLeft, loyaltyUsedThisTurn } from './timing';
import { activationTotal, exhaustKey, powerUpKey } from './timing';
import { castInfo, handsShown, looksAtTop, nextFreeCasts } from './restrictions';

/** Combat steps that pass by themselves when nothing happens in them (once attackers are declared). */
const AUTO_PASS = new Set<Step>(['declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat']);
type ManaKeeper = { e: Extract<StaticEffect, { kind: 'keep_mana' }>; seat: SeatId };
const keepsFor = (k: ManaKeeper, seat: SeatId) => (k.e.who === 'you' ? k.seat === seat : k.e.who === 'each_player' ? true : k.e.who === 'each_opponent' ? k.seat !== seat : false);

/** The steps of the combat phase (506.1): mana kept "until end of combat" stays through these. */
const COMBAT_STEPS = new Set<string>(['beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat']);
/** 601.2a: the cards of the spells on the stack, kept beside the table so that no count takes them for cards of the zone they were cast from. */
function withSpellCards<T extends Pick<RulesSnapshot, 'stack' | 'overlay'>>(snap: T): T {
  const now = snap.stack.items.flatMap((i) => (i.kind === 'spell' && !i.copy && i.source.iid ? [i.source.iid] : []));
  const was = snap.overlay.spells;
  if (now.length === (was?.length ?? 0) && now.every((x, k) => was![k] === x)) return snap;
  const { spells: _s, ...overlay } = snap.overlay;
  void _s;
  return { ...snap, overlay: now.length ? { ...overlay, spells: now } : overlay } as T;
}
/** How much unspent mana each seat has (plain pool and mana with strings attached), or undefined when nobody has any. */
function unspentOf(snap: Pick<RulesSnapshot, 'pool' | 'tied'>): Record<string, number> | undefined {
  const out: Record<string, number> = {};
  for (const [seat, p] of Object.entries(snap.pool ?? {})) { const n = poolTotal(p); if (n) out[seat] = (out[seat] ?? 0) + n; }
  for (const [seat, list] of Object.entries(snap.tied ?? {})) for (const t of list) { const n = poolTotal(t.mana); if (n) out[seat] = (out[seat] ?? 0) + n; }
  return Object.keys(out).length ? out : undefined;
}
/** Does this card count unspent mana ("as long as you have six or more unspent mana")? */
const COUNTS_MANA = new WeakMap<CardBehaviour, boolean>();
const countsMana = (b: CardBehaviour | null): boolean => {
  if (!b) return false;
  let does = COUNTS_MANA.get(b);
  if (does === undefined) COUNTS_MANA.set(b, (does = JSON.stringify(b.faces).includes('"ref":"unspent_mana"')));
  return does;
};
const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s, i])) as Record<Step, number>;
const nameOfCard = (t: TableState, iid: string) => publicName(t, iid);

// ─── State ────────────────────────────────────────────────────────────────────

/** What the engine is waiting for. The full question (it may show hidden cards) is in `private[seat]`. */
/** `text` is what everyone reads; `ask` is the same as data (rules/stack/ask.ts). */
export type Pending = PendingKind & { ask?: Ask; /** Which question this is, and which each of `answers` was given to (rules/stack/resolve.ts `questionId`): the engine's alone, no seat is sent them. */ id?: string; ids?: string[] };
type PendingKind =
  | { kind: 'resolve'; seat: SeatId; itemId: string; answers: Answer[]; text: string; /** Triggers its gift set off (702.174j), or a payment made for it, waiting for the resolution to finish (603.3). */ held?: Triggered[];
      /** The question asks for mana (118.12): the payer may make mana for it (608.2g). Everything here is public. */ pay?: ManaAsk;
      /** The random numbers this resolution already used, as for a replay: it is worked out again with each answer (608.2c). No seat is told them. */ rolls?: number[];
      /** Numbers chosen in secret: no seat is told the answers so far (101.4). */ secret?: true;
      /** Commanders that got to a graveyard or exile while making that mana: 704.6d is checked once it has resolved. */ unchecked?: string[] }
  | { kind: 'step'; seat: SeatId; answers: Answer[]; text: string }
  | {
      kind: 'targets'; seat: SeatId; itemId: string; slot: string; text: string;
      /**
       * Set while the spell or ability this very action put on the stack still has a target to choose (601.2c,
       * 602.2b): cancelling takes the whole cast back (601.2, 734.1). `id`: that item; `state`: the engine as it
       * was before the action; `undo`: the table events that put back what the action changed (lands untapped).
       */
      back?: { id: string; state: RulesSnapshot; undo: TableEvent[] };
    }
  /**
   * A choice the rules give a player in the middle of an action (pay 2 life or it enters tapped,
   * order replacement effects, the commander's zone, modes, X): nothing of the action happened
   * yet; the answer replays it from the start with this answer added (the engine is pure, so the
   * replay reaches the same question and takes the answer instead of guessing).
   */
  | { kind: 'replay'; seat: SeatId; text: string; action: RulesAction; answers: Answer[]; under?: Pending; /** The random numbers this action already used (a shuffle before the draw it asks about): the same ones when it runs again. No seat is told them. */ rolls?: number[] }
  /**
   * Declaring attackers or blockers (508.1, 509.1) as the next step starts: everything before it
   * stays done; the answers so far plus the next one start the step.
   */
  | { kind: 'combat'; seat: SeatId; text: string; answers: Answer[]; /** The attack handed in with the step, when there was one (the questions left are about it). */ attackers?: AttackDecl[] };

export interface RulesSnapshot {
  v: 1;
  stack: StackState;
  overlay: RulesOverlay;
  pending?: Pending;
  /** Triggers from the untap step wait for upkeep (503.1a). */
  held?: Triggered[];
  /** Something happened during cleanup: another cleanup step follows (514.3a). */
  cleanupAgain?: boolean;
  /** Plain-language steps the engine left to the players, newest last. */
  notes: string[];
  /** Per seat: the full question being asked of that seat. Only that seat sees it (game/view.ts). */
  private: Record<string, { question?: Question; /** The question waiting under the one being asked (`pending.under`), asked again when that one is dropped or answered. */ under?: Question; }>;
  /** Spells cast this turn per seat (type lines), for "first spell each turn". */
  casts: Record<string, string[]>;
  /** What this step left to the players (the newest of `notes`), shown on the board until dismissed. */
  recent?: string[];
  /** The roll for who goes first (103.1) at a table of two or more: who won and every round's [seat, result] pairs. Shown on every phone during the first turn. */
  firstRoll?: { seat: SeatId; rounds: [SeatId, number][][] };
  /**
   * Who passed in this combat's last damage step though they could have used something only this combat allows, and the
   * cards it was: at end of combat they aren't stopped for the same again (`stopsAfterDamage`). It is dropped as soon as
   * anybody does anything but pass. Public: these cards lie open on the table.
   */
  letGo?: { /** The turn, and how much had been put on the stack. */ at: [number, number]; /** Each attacker with its blockers. */ fight: string[][]; seats: Record<string, string[]> };
  /** The active player chose End turn in this turn: they pass for the rest of it (others still get their stops). */
  endingTurn?: number;
  /**
   * Seats that raised a hand ("hold my next priority"): the next time priority reaches them they get a
   * real stop, even where auto-pass would pass for them. Public, like saying "hold on" at a paper table.
   */
  holds?: number[];
  /** Seats holding every priority they get ("Hold: All"), until they choose otherwise themselves: no pass and no shortcut lowers it. Public too. */
  holdAll?: number[];
  /**
   * Seats that stop at a priority only when they could do something with it other than pass ("Hold when I could answer",
   * rules/engine/couldAnswer.ts: legal now, its mana counted). Kept like `holdAll` until they choose otherwise. It reads
   * the hand, so a stop tells the table they may have an answer: that is the player's own choice to make.
   */
  holdCould?: number[];
  /**
   * "Hold before the turn ends", per seat, on top of whatever else is picked: a stop in the end step of every player's
   * turn at that seat's priority with an empty stack (so after the end step's triggers), 'once' for the next end step or
   * 'always' until turned off. Public like the other holds.
   */
  holdEnd?: Record<string, 'once' | 'always'>;
  /** Seats whose 'once' has stopped them in the end step going on now: it goes on for the rest of this step, and is over with it. */
  endStop?: number[];
  /** "Skip what I can't do": the seats that aren't asked what nothing in their hand can answer (rules/engine/asks.ts). The others always are, so that nobody can tell. */
  skipAsks?: number[];
  /** `skipAsks` as it will be when the question asked now is over. */
  skipAsksNext?: number[];
  /** The seat standing at the stop its "Hold: Next" gave it, until it does something there: if the host passes that stop for it while it is away, the hold is given back (rules/engine/server.ts). */
  handStop?: number;
  /**
   * Seats the host passed for while they were away, each with when that absence began (the server's clock). Until they
   * are back their raised hand stops nobody, but it stays theirs: the table server drops the entry the moment that
   * absence is over (rules/engine/server.ts), and the hold counts again.
   */
  awayPass?: Record<string, number>;
  /**
   * The table's auto-pass (docs/AUTO_PASS_DESIGN.md §9, table games started with it): the engine passes
   * for a player on every cast, ability and trigger, and stops for them only on their own turn's main
   * phases, when attacked, when something asks them, right after they cast or activate, or when they hold.
   */
  flow?: 'auto';
  /**
   * Per seat, the pass level picked: 'targeted' (the default, also when absent: stop when something targets me
   * or mine), 'casts' (pass everything, even a spell, a trigger or an attack aimed at me; questions are still asked) or 'respond' (also stop whenever an
   * opponent's spell or ability is on the stack and I could do something at instant speed — reads the hand, so
   * the app offers it only in a game against the computer, where nobody can learn the hand from the wait).
   */
  passLevel?: Record<string, PassLevel>;
  /** The seat that just cast or activated (117.3c: it keeps priority): not passed for until someone passes. */
  justActed?: number;
  /**
   * Seats that passed with "Resolve one" (`pass` with `one`): the next time priority reaches them while
   * something is still on the stack they get a real stop (117.3b: after each resolution the active player
   * gets priority, and each player in turn after them), so the stack resolves one item per tap. Dropped once
   * used, and when the stack is empty. Public like a raised hand (it is the same "hold on", for this stack).
   */
  stopAfter?: number[];
  /** Costs were paid for a spell or ability still being announced: state-based actions wait until it is complete (704.3, 117.5). */
  sbaHeld?: true;
  /** Commanders those costs put into a graveyard or exile (sacrificed, discarded, milled): 704.6d is checked with the rest. */
  sbaUnchecked?: string[];
  /**
   * What triggered while a spell or ability was being announced, or a batch of triggers was choosing its targets, kept
   * while those are still being asked: it goes on the stack once nobody has a choice left to make (603.3, `putWaiting`). `items`: triggers that are no card's
   * record (storm, replicate, conspire, ward). The engine's own: no seat's view carries it (game/view.ts).
   */
  waiting?: { triggered: Triggered[]; items: NewItem[] };
  /** Floating mana per seat (106.4): added by mana abilities, spent on costs, emptied every step. */
  pool?: Record<string, ManaPool>;
  /** How much of it came from a snow source, per seat and colour (107.4h). */
  snow?: Record<string, ManaPool>;
  /** Mana a seat doesn't lose as steps and phases end, this turn ("until end of turn, you don't lose this mana"): at most this much stays. */
  keptMana?: Record<string, { turn: number; pool: ManaPool }>;
  /**
   * Floating mana with strings attached, per seat (106.6): mana that can be spent only on certain
   * things, that gives the spell it pays for something, or that stays as steps end. Kept apart from
   * `pool` (which older saved games and the pips know); spent first on what it may pay for.
   */
  tied?: Record<string, TiedMana[]>;
  /** Adventurer cards exiled "on an adventure" (their Adventure resolved): their owner may cast the permanent from exile, never the Adventure again. */
  adventures?: string[];
  /**
   * The cards revealed by the last step (701.20: "Gabo revealed Forest"), from a hand or library:
   * every phone sees them for that moment only (game/view.ts), until the next engine step.
   */
  revealed?: { n: number; seat: SeatId; iids: string[] };
  /**
   * The cards the last step showed everyone, by whose they are: each reveal, and what was exiled face up or milled from the
   * libraries of more than one player ("exile the top card of each player's library"). `revealed` is one list with one seat
   * (the last one's) and stays as it was for older apps. `by`: who revealed them (a card is revealed from its owner's hand or library).
   * `to` of a group: where each card went. It is there while a question holds the step back too (the order of the triggers of
   * what entered, a choice in the middle of a resolution), with the same `n` once the step is done. `doer`: whose spell or ability did it.
   */
  shownBy?: { n: number; groups: ShownGroup[]; doer?: SeatId };
  /** The engine got stuck on a step (rules/engine/budget.ts): it proposes nothing until resumed; moves by hand go through. */
  stuck?: { what: string; action: string; /** What it was working on (`jamOf`), and whether that already stuck it once before "Try again". */ on?: string; again?: boolean };
  /** What the engine was stuck on before the last "Try again" (`stuck.on`): stuck on it once more, the next one leaves it to the players. */
  jammed?: string;
  /**
   * Per seat: the permanents whose mana abilities put the mana now floating in that seat's pool (their
   * type line as they were, and which ability), for "mana from a Treasure was spent to cast it" and
   * "when that mana is spent to cast …". Forgotten when the pool empties.
   */
  manaFrom?: Record<string, ManaSource[]>;
  /** Things the engine couldn't check about a trigger, already said once this turn (not repeated every step). */
  unsureSaid?: { turn: number; lines: string[] };
  /** Seats whose top card the engine turned face up for a static ability (401.5), so it turns it back when the ability is gone (a switch set by hand stays). */
  topRevealed?: SeatId[];
  /**
   * Seats that may look at the top card of their own library any time (Augur of Autumn class, 401.5 with a
   * static): game/view.ts sends that seat its top card (and nobody else), whatever the top is now.
   */
  lookTop?: SeatId[];
  /**
   * Hands shown for as long as a static ability applies (rules/engine/restrictions.ts `handsShown`): per hand, the
   * seats besides its owner that see it. game/view.ts `handViewers` sends them its cards, and only them.
   */
  handsShown?: { seat: SeatId; to: SeatId[] }[];
  /** The cards drawn this turn that never left the hand since: each owner's phone gets its own only (game/view.ts). */
  drawn?: { turn: number; iids: string[] };
}

export interface ManaSource { iid: string; typeLine: string; face: number; index: number; /** How much mana it made. */ n?: number }

/** How long a permission given by hand lasts: this turn, until the end of the player's next turn, or as long as the card stays where it is. */
export type HandGrant = 'end_of_turn' | 'until_end_of_your_next_turn' | 'permanent';
const HAND_GRANTS: readonly HandGrant[] = ['end_of_turn', 'until_end_of_your_next_turn', 'permanent'];
const grantWords = (g: HandGrant) => (g === 'end_of_turn' ? 'this turn' : g === 'until_end_of_your_next_turn' ? 'until the end of their next turn' : 'for as long as it stays there');

export type RulesAction =
  /** Switch the engine on at this table (from the current turn). `flow`: the table's auto-pass (table games). */
  | { kind: 'start'; flow?: 'auto'; /** Kept by the engine while a start-of-game question is asked: the roll already made (103.1). */ roll?: Extract<TableEvent, { type: 'starting_player' }> }
  | { kind: 'stop' }
  /** Moves made by hand on the board: always applied; the engine settles what follows. */
  | { kind: 'manual'; seat: SeatId; events: TableEvent[] }
  | { kind: 'cast'; seat: SeatId; iid: string; targets?: Record<string, Target[]>; info?: CastInfo; modes?: number[]; pay?: Payment }
  /** The `index`th ability of the card's record (face 0 unless given). */
  /** `x`: X for an ability with {X} in its cost (set on the pay sheet; asked when absent). */
  | { kind: 'activate'; seat: SeatId; iid: string; index: number; face?: number; targets?: Record<string, Target[]>; pay?: Payment; x?: number; /** A mana ability: the colour it makes ("any colour", {B} or {G}, Nykthos's chosen colour). */ color?: ManaKey }
  /**
   * A pass is for this one priority: "Hold: All" stays on. `keep` used to ask for that and changes nothing now; phones
   * still send it, for a table server from before 2026-12-26, where a plain pass ended Hold: All.
   * `one`: "Resolve one": pass, and stop for me again at my next priority while the stack isn't empty, so only the top
   * item resolves (117.4) before I can act again (the phone's big button when two or more items are on the stack).
   */
  | { kind: 'pass'; seat: SeatId; keep?: boolean; one?: boolean }
  /**
   * "Hold": raise a hand for the next priority (`mode` 'next', the default; on top of a standing hold), every one ('all')
   * or every one where they could do something ('could'). `on: false` lowers that one, or every one without a `mode`.
   */
  | { kind: 'hold'; seat: SeatId; on?: boolean; mode?: 'next' | 'all' | 'could' }
  /** "Hold before the turn ends" (`holdEnd`): for the next end step, for every one, or not. Its own kind: a table server that doesn't know it refuses it and changes nothing. */
  | { kind: 'hold_end'; seat: SeatId; when: 'once' | 'always' | 'off' }
  /** "Always ask me" (`skip` false, how every game begins) or "Skip what I can't do" (`skipAsks`). Its own kind, as `hold_end`. */
  | { kind: 'ask_setting'; seat: SeatId; skip: boolean }
  /** The seat's pass level, kept for the game: 'casts' (pass everything) or 'targeted' (also stop when targeted). */
  | { kind: 'pass_level'; seat: SeatId; level: PassLevel }
  | { kind: 'answer'; seat: SeatId; answer: Answer }
  /** Pass until `until` starts (or the next turn's first main phase), stopping when anything needs a player. */
  | { kind: 'advance'; seat: SeatId; until?: Step | 'next_turn'; attackers?: AttackDecl[]; blockers?: BlockDecl[] }
  /** Fix the stack by hand (STACK_DESIGN §4). */
  | { kind: 'fix'; seat: SeatId; event: StackEvent }
  /** Play a land from hand (305.1): the engine asks what the card lets you choose (shock lands). */
  /** `face`: play a modal double-faced card's land face (712.12: its back face, 1). */
  | { kind: 'play_land'; seat: SeatId; iid: string; face?: number }
  /** The same ability of several identical permanents at once (Treasures: tap, sacrifice, add mana ×N). */
  | { kind: 'activate_many'; seat: SeatId; iids: string[]; index: number; face?: number }
  /**
   * A change made by hand to several permanents (the "Modify creatures" tool): +X/+Y and/or keywords,
   * until end of turn or for as long as each stays (like an Aura; not a counter). Not counters: those are
   * ordinary counter events, so "whenever you put counters" triggers see them.
   */
  | { kind: 'modify'; seat: SeatId; iids: string[]; power?: number; toughness?: number; keywords?: string[]; until: 'end_of_turn' | 'permanent' }
  /** Turn a face-down permanent face up (116.2b special action, no stack): pays its morph / disguise cost, or a manifested creature card's mana cost. */
  | { kind: 'turn_face_up'; seat: SeatId; iid: string; pay?: Payment }
  /** Unlock a locked door of a Room you control (709.5e, 116.2m: a special action, no stack) by paying that door's mana cost. `door`: 0 left, 1 right (asked when both are locked). */
  | { kind: 'unlock'; seat: SeatId; iid: string; door?: number; pay?: Payment }
  /**
   * Put an ability on the stack by hand, for anything the engine missed: the `index`th ability of
   * the card's record (resolved by the engine), or free `text` (resolved by the players). No costs.
   */
  | { kind: 'put_ability'; seat: SeatId; /** None: a free-text item with no card (`text` says what it does). */ iid?: string; index?: number; face?: number; text?: string }
  /**
   * By hand, for a card the engine doesn't know: exile the top card of any player's library (`from`), face up or
   * face down, and, with `let`, allow `seat` to play it for that long (then it is played with the normal flow).
   */
  | { kind: 'exile_top'; seat: SeatId; from: SeatId; faceDown?: boolean; let?: HandGrant; mode?: 'play' | 'cast' }
  /** By hand: allow `seat` to play / cast this card from where it is (any player's exile or graveyard) for that long. */
  | { kind: 'let_play'; seat: SeatId; iid: string; mode: 'play' | 'cast'; until: HandGrant }
  /**
   * By hand, for what the engine missed (rules/engine/byHand.ts): table events on anyone's public things (another
   * player's permanent, their life, the monarch…; the server checks them with `validateByHand`) and/or one change
   * beside the table (`edit`: control, ending an effect, extra turns, skips…). The log says who did it.
   */
  | { kind: 'by_hand'; seat: SeatId; events?: TableEvent[]; edit?: HandEdit }
  /** Solo: resolve the whole stack (every item and what it triggers), stopping at the first question. */
  | { kind: 'resolve_all'; seat: SeatId }
  /** After the engine got stuck: let it run again (from the table as it is now). */
  | { kind: 'resume'; seat: SeatId }
  /** Drop the choice being asked mid-action: the action doesn't happen (a move made by hand happens as it was made). */
  | { kind: 'cancel'; seat: SeatId }
  /**
   * A table game only (rules/engine/actFor.ts): the host (`seat`) passes priority or gives the engine's plain
   * answer for `for`, a seat that has been away for a while (its phone closed). Handled by the table server.
   */
  | { kind: 'act_for'; seat: SeatId; for: SeatId };

/**
 * How the mana of a cost is paid (601.2g-h): these mana sources are tapped first (their mana goes
 * into the floating pool), then the cost is paid from the pool colour by colour. `self`: the player
 * paid it their own way; the engine takes nothing from the pool.
 */
export interface Payment {
  /** `color`: the colour chosen for a source that makes one of several (a dual land's {B} or {G}). */
  sources?: { iid: string; index: number; color?: ManaKey }[];
  self?: boolean;
  /**
   * The player paid less than the engine's total and confirmed it (an effect the engine missed):
   * the pool gives what it has and the shortfall is noted for everyone ("cast for 2 (engine expected 3)").
   */
  short?: { paid: number; expected: number };
  /**
   * 107.4f, 601.2b: how many Phyrexian symbols of each kind ("B", "G/U") are paid with 2 life, said on the pay sheet with the rest of
   * the payment; none of them: all with mana. Left out (a phone from before 29 December 2026, the computer): each is asked.
   */
  byLife?: Record<string, number>;
}

export type { PayFor };

/** What the mana spent on a spell gives it or sets off (106.6): "can't be countered", "when that mana is spent to cast …". */
interface Gives { keywords?: string[]; cantBeCountered?: boolean; entersWith?: { counter: string; amount: unknown; ifSpell?: unknown }[]; spent?: { source: string; sourceIid: string | null; chosen?: Record<string, string>; onSpent: NonNullable<TiedMana['onSpent']> }[] }

export interface RulesStepResult {
  /** Apply these in order as one step. Empty with `error` when nothing can happen. */
  events: TableEvent[];
  error?: string;
  /** With `error`: a move by hand that would have answered the open question wrongly. It isn't to be made without the engine either. */
  asked?: true;
}

const MAX_NOTES = 40;
const MAX_HISTORY = 40;
/** 104.4b: how many times running the same one or two triggers resolve before the table is told it may be a loop. */
const LOOP_SEEN = 30;

/** "Spend mana as though it were mana of any type": a mana cost with every coloured symbol turned generic ({1}{U}{U} → {3}; {X} stays). */
export const anyTypeCost = (cost: string, /** Mana of any color, not of any type: {C} still takes colorless mana (107.4c). */ colorsOnly = false): string => {
  const all: string[] = cost.match(/\{[^}]+\}/g) ?? [];
  if (colorsOnly && all.includes('{C}')) return anyTypeCost(all.filter((x) => x !== '{C}').join('')) + all.filter((x) => x === '{C}').join('');
  const symbols = all;
  const xs = symbols.filter((x) => x === '{X}').join('');
  const generic = symbols.filter((x) => x !== '{X}').reduce((n, x) => n + (/^\{\d+\}$/.test(x) ? Number(x.slice(1, -1)) : /^\{2\//.test(x) ? 2 : 1), 0);
  return `${xs}{${generic}}`;
};

/**
 * The words of each mode (700.2): the card's bullet lines when they line up with the modes, else
 * what each mode does in a few words ("draw · gain life") — never just "Mode 1".
 */
export function modeWords(oracleText: string | null | undefined, modes: Effect[][]): string[] {
  const lines = (oracleText ?? '').split('\n').filter((l) => /^\s*[•●]/.test(l)).map((l) => l.replace(/^\s*[•●]\s*/, '').replace(/^\{[^}]+\}\s*—\s*/, ''));
  if (lines.length === modes.length) return lines;
  // Spree (702.172): "+ {2}{R} — Untap …": each mode's own words, with the extra cost it adds.
  const spree = (oracleText ?? '').split('\n').filter((l) => /^\s*\+\s*\{/.test(l)).map((l) => {
    const m = /^\s*\+\s*((?:\{[^}]+\})+)\s*—\s*(.*)$/.exec(l);
    return m ? `${m[2].trim()} (+${m[1]})` : l.replace(/^\s*\+\s*/, '');
  });
  if (spree.length === modes.length) return spree;
  return modes.map((m, k) => m.map((e) => { if (e.kind === 'unparsed') return e.text; try { return effectWords(e) || e.kind.replace(/_/g, ' '); } catch { return e.kind.replace(/_/g, ' '); } }).join(' · ') || `Mode ${k + 1}`);
}

/**
 * A trigger's effects in words for the order question (603.3b), with the numbers known now (`known`) for as long as
 * they hold: an earlier effect that changes the table leaves the later numbers in words (Anim Pakal). Once an
 * effect brings in a new object ("reveal the top card", "create a token", a search), the later "that card's mana
 * value" is about that new object, which nobody knows yet: those amounts stay in words, never the triggering
 * creature's number (Yuriko).
 */
export function triggerDoes(effects: Effect[], known: (e: Effect) => Effect, /** It triggered once for several objects ("one or more"): "it" is each of them. */ several = false, that?: ThatOne): string {
  return effectsWords(effects, { known, that, ...(several ? { it: (w: string) => w.replace(/\b(on|untap|tap|exile|sacrifice|destroy|goad) it\b/, '$1 each of them') } : {}) });
}

/** A permanent's ward cost ("{2}", "Pay 3 life"), from its printed ward or a granted "ward {N}"; null without ward. */
export function wardCost(table: TableState, behaviourOf: BehaviourOf, iid: string, keywords: string[]): string | null {
  const w = wardOf(table, behaviourOf, iid, keywords);
  return w ? w.words : null;
}

/** In a few words, for the ward question ("pay 3 life", "discard a card"). */
const costWords = (c: Cost): string => {
  switch (c.kind) {
    case 'mana': return c.mana;
    case 'pay_life': return `pay ${typeof c.amount === 'number' ? c.amount : 'X'} life`;
    case 'discard': return c.amount === 1 ? 'discard a card' : `discard ${typeof c.amount === 'number' ? c.amount : 'X'} cards`;
    case 'sacrifice': return `sacrifice ${c.what.count === 'X' || (c.what.count ?? 1) > 1 ? c.what.count : 'a'} ${(c.what.notTypes ?? []).map((t) => `non${t} `).join('')}${(c.what.types ?? c.what.subtypes ?? ['permanent']).join(' or ')}${c.what.count === 'X' || (c.what.count ?? 1) > 1 ? 's' : ''}`;
    case 'unparsed': return c.text;
    default: return c.kind.replace(/_/g, ' ');
  }
};

/**
 * A permanent's ward (702.21a): its cost as data when the record has one ("Ward—Pay 3 life",
 * "Ward—Discard a card": `cost`), read before the words (`param`), so a ward that isn't mana is
 * charged like any other cost and never comes out free.
 */
export function wardOf(table: TableState, behaviourOf: BehaviourOf, iid: string, keywords: string[]): { words: string; costs: Cost[] | null } | null {
  return wardsOf(table, behaviourOf, iid, keywords)[0] ?? null;
}

/** Every ward ability of a permanent (702.21a: each one triggers on its own): its printed ones, then each one it was given. */
export function wardsOf(table: TableState, behaviourOf: BehaviourOf, iid: string, keywords: string[]): { words: string; costs: Cost[] | null }[] {
  const kws = keywords.map((k) => k.toLowerCase());
  if (!kws.some((k) => k === 'ward' || k.startsWith('ward '))) return [];
  const c = table.cards[iid];
  const b = c ? behaviourOf(c.copyOf ?? c.defId) : null;
  const fromWords = (raw: string): { words: string; costs: Cost[] | null } => {
    const words = raw.trim().replace(/\{[^}]+\}/g, (m) => m.toUpperCase()) || '{0}';
    const mana = /^(\{[^}]+\})+$/.test(words) && !/\{X\}/.test(words);
    const life = words.match(/^pay (\d+) life\.?$/i);
    return { words, costs: mana ? [{ kind: 'mana', mana: words }] : life ? [{ kind: 'pay_life', amount: Number(life[1]) }] : null };
  };
  const out: { words: string; costs: Cost[] | null }[] = [];
  // Its own, while it still has them ("ward" with no cost among its keywords is the printed one).
  if (kws.includes('ward') && c && !c.faceDown) for (const a of b?.faces[c.faceIndex]?.abilities ?? []) {
    if (a.kind !== 'keyword' || a.name.toLowerCase() !== 'ward') continue;
    if (a.cost?.length) out.push({ words: a.cost.map(costWords).join(', '), costs: a.cost.some((x) => x.kind === 'unparsed') ? null : a.cost });
    else out.push(fromWords(a.param ?? ''));
  }
  for (const k of kws) if (k.startsWith('ward ')) out.push(fromWords(k.slice(5)));
  if (!out.length) out.push(fromWords(''));
  return out;
}

export function snapshotOf(table: TableState): RulesSnapshot | null {
  const r = table.rules as unknown as RulesSnapshot | undefined;
  return r && r.v === 1 ? r : null;
}

/** 104.2a / 104.4a: a table of two or more players with at most one still in the game. */
export function gameEnded(table: TableState): boolean {
  return table.players.length > 1 && table.players.filter((p) => !p.lost).length <= 1;
}

function liveSeats(table: TableState): SeatId[] {
  return table.players.filter((p) => !p.lost).map((p) => p.seat);
}

/**
 * A seat's pass level: what it picked, else the default — stop when something targets it or its things.
 * 'computer': the computer's own seat in a solo game (rules/ai/driver.ts sets it): every moment it could use, and only
 * those (`canRespond`, rules/engine/autopass.ts), read from its hand: nobody learns anything, its passes aren't shown.
 */
export type PassLevel = 'targeted' | 'casts' | 'respond' | 'computer';
export function passLevelOf(snap: { passLevel?: Record<string, PassLevel> }, seat: number): PassLevel {
  return snap.passLevel?.[String(seat)] ?? 'targeted';
}

export function startSnapshot(table: TableState, flow?: 'auto'): RulesSnapshot {
  // A solo table gets a goldfish to attack (40 life, Commander).
  const overlay = table.players.length === 1 ? { ...emptyOverlay(), goldfish: { life: 40, poison: 0 } } : emptyOverlay();
  return { v: 1, stack: emptyStack(table.activeSeat, liveSeats(table)), overlay, notes: [], private: {}, casts: {}, ...(flow === 'auto' && table.players.length > 1 ? { flow } : {}) };
}

/** Opponents a seat can attack or aim at: the other live seats, or the goldfish at a solo table. */
function opponentsOf(table: TableState, seat: SeatId): SeatId[] {
  if (table.players.length === 1) return [GOLDFISH];
  return liveSeats(table).filter((s) => s !== seat);
}

// ─── The step ─────────────────────────────────────────────────────────────────

/** Thrown when declaring attackers or blockers needs an answer (see Pending 'combat'). */
class CombatAsk extends Error {
  constructor(readonly question: Question) { super(question.text); }
}

/** Thrown when an action needs a player's choice the engine doesn't have yet (see Pending 'replay'). */
class AskNeeded extends Error {
  constructor(readonly question: Question) { super(question.text); }
}

/** In place of an answer: the player asked has left the game (800.4f–h); what was being done goes on with the answers so far. Never sent by a phone. */
const WITHDRAWN = { withdrawn: true } as unknown as Answer;

type PaySources = { iid: string; index: number }[];
/** A cost to attack the active player agreed to; with `sources`, what is tapped for it (else it is paid by hand). */
interface AttackPayment { mana: string | null; what: string; sources?: PaySources }
const ATTACK_COST: PayFor = { kind: 'resolution', iid: '' };

/** A split of `total` identical tokens into `parts` counts: the answer if it adds up, else all to the first. */
function splitAnswer(a: Answer, total: number, parts: number): number[] {
  const ok = Array.isArray(a) && a.length === parts && a.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0) && (a as number[]).reduce((t, n) => t + n, 0) === total;
  return ok ? (a as number[]) : Array.from({ length: parts }, (_, k) => (k === 0 ? total : 0));
}

/** How many modes could be chosen with these ones closed (700.2a); when a mode may be chosen again (700.2d) one open mode is enough for any number. */
const roomFor = (modal: Extract<Effect, { kind: 'choose_modes' }>, closed: Record<string, string>): number => { const open = modal.modes.length - Object.keys(closed).length; return modal.repeat && open > 0 ? Infinity : open; };
/** The modes picked: each once, unless the same one may be chosen again (700.2d). */
const onceEach = (modal: Extract<Effect, { kind: 'choose_modes' }>, picked: number[]): number[] => (modal.repeat ? picked : [...new Set(picked)]);

/** 700.2: what is wrong with a list of modes given as an answer (the same mode twice, one that can't be chosen, too few or too many), or null. */
function badModes(q: Extract<Question, { kind: 'choose_modes' }>, a: unknown[]): string | null {
  const picks = a.map(Number);
  if (picks.some((n) => !Number.isInteger(n) || n < 0 || n >= q.options.length)) return 'There is no such mode (700.2a)';
  if (!q.repeat && new Set(picks).size !== picks.length) return "The same mode can't be chosen twice (700.2d)";
  const un = picks.find((n) => q.unavailable?.[String(n)]);
  if (un !== undefined) return q.unavailable![String(un)] === 'no legal target' ? `"${q.options[un]}" has no legal target, choose another mode (700.2a, 601.2c)` : `"${q.options[un]}" can't be chosen: ${q.unavailable![String(un)]}, choose another mode (700.2)`;
  if (picks.length < q.min || picks.length > q.max) return `Choose ${q.min === q.max ? q.min : `${q.min} to ${q.max}`} mode${q.max === 1 ? '' : 's'} (700.2a)`;
  return null;
}

/**
 * What is wrong with an answer to the question being asked, or null: every kind keeps to what was offered, its minimum
 * and its maximum, whoever sent it (a phone, the table server's client, the computer). The minimum is never more than
 * there is to choose, so a question can always be answered. `asked`: what kind of moment the question belongs to.
 */
export function answerProblem(q: Question, a: Answer, asked: Pending['kind']): string | null {
  if (!answerFits(q, a)) return "That doesn't answer the question being asked";
  const count = (min: number, max: number) => (min === max ? `${min}` : max === Infinity ? `at least ${min}` : `${min} to ${max}`);
  const whole = (n: unknown, from: number, to: number) => typeof n === 'number' && Number.isInteger(n) && n >= from && n <= to;
  switch (q.kind) {
    case 'may': return null;
    case 'pay': {
      // Yes (the engine picks the sources), no, or for a cost with mana: which sources, X, or "I paid another way".
      if (typeof a === 'boolean') return null;
      const { sources, x, self } = a as PayAnswer;
      if (sources !== undefined && !(Array.isArray(sources) && sources.every((s) => !!s && typeof s.iid === 'string' && whole(s.index, 0, 999)))) return "That doesn't answer the question being asked";
      if (self !== undefined && self !== true) return "That doesn't answer the question being asked";
      return x === undefined || whole(x, 0, Number.MAX_SAFE_INTEGER) ? null : 'X is a whole number, 0 or more (107.1b)';
    }
    case 'choose_option':
      if (q.names && Array.isArray(a)) return a.length === 1 && typeof a[0] === 'string' && !!a[0].trim() && a[0].length <= 150 ? null : 'Type the name of a card';
      if (q.spend && Array.isArray(a)) return wayOf(q.spend, a) >= 0 ? null : 'That mana doesn\'t pay this cost exactly (118.3a)';
      return whole(a, 0, q.options.length - 1) ? null : 'That is not one of the options';
    case 'number': return !whole(a, 0, Number.MAX_SAFE_INTEGER) ? 'Choose a whole number, 0 or more (107.1)' : q.max !== undefined && Number(a) > q.max ? `Choose a number no greater than ${q.max}` : q.min !== undefined && Number(a) < q.min ? `Choose a number no less than ${q.min}` : null;
    case 'roll': return whole(a, 1, q.sides) ? null : `A roll of that die is 1 to ${q.sides} (706.2)`;
    case 'choose_modes': return badModes(q, a as unknown[]);
    case 'order_items': {
      const ids = (a as unknown[]).map(String);
      return ids.length === q.items.length && new Set(ids).size === ids.length && q.items.every((i) => ids.includes(i.id)) ? null : 'Put each of them in order, once';
    }
    case 'divide': {
      if (eachRow(q, a)) {
        const k = a.findIndex((row, i) => !row.every((n) => whole(n, 0, q.all![i].total)) || row.reduce((s, n) => s + n, 0) !== q.all![i].total);
        return k < 0 ? null : `${q.all![k].name}: divide exactly ${q.all![k].total}`;
      }
      const parts = a as number[];
      if (!parts.every((n) => whole(n, q.least ?? 0, q.total)) || parts.reduce((t, n) => t + n, 0) !== q.total) return `Divide exactly ${q.total}${q.least ? `, at least ${q.least} each (601.2d)` : ''}`;
      return null;
    }
    case 'order_library': case 'dig': {
      const { top, away } = a as { top?: unknown; away?: unknown };
      if (!Array.isArray(top) || !Array.isArray(away)) return "That doesn't answer the question being asked";
      const ids = top.map(String);
      if (new Set(ids).size !== ids.length || [...ids, ...away.map(String)].some((x) => !q.cards.includes(x))) return 'That is not one of the cards being looked at';
      if (q.kind === 'order_library') return null;
      if (ids.some((x) => !q.fit.includes(x))) return "That card can't be taken: it doesn't fit";
      const max = q.max ?? Infinity;
      return ids.length < Math.min(q.min, q.fit.length) || ids.length > max ? `Take ${count(q.min, max)}` : null;
    }
    case 'choose_objects': case 'search': {
      const ids = (a as unknown[]).map(String);
      const among = q.kind === 'search' ? [...new Set([...q.among, ...q.unsure])] : q.among;
      // (No upper limit is Infinity, which a stored table keeps as null.)
      const max = q.max ?? Infinity;
      const min = Math.min(q.min ?? 0, among.length);
      const stray = ids.some((x) => !among.includes(x));
      const twice = new Set(ids).size !== ids.length;
      const off = ids.length < min || ids.length > max;
      if (q.kind === 'search') {
        // 701.23d: a search for simply "a card" finds one when there is one (only a stated quality may fail to find, 701.23b).
        if (stray || twice || ids.length > max) return `Find ${max === 1 ? 'one' : `up to ${max}`} of the cards offered (701.23)`;
        return off ? `Find ${q.min === 1 ? 'a card' : `${q.min} cards`}: a search for any card can't find nothing (701.23d)` : null;
      }
      if (asked === 'targets') {
        // 115.1 / 601.2c / 115.3: a target is one of the legal ones; one "target" word takes its number of different targets.
        if (stray) return 'That is not a legal target for it (115.1)';
        if (twice) return 'The same target can\'t be chosen twice for one "target" (115.3)';
        return off ? `Choose ${count(q.min, max)} target${max === 1 ? '' : 's'} (601.2c)` : null;
      }
      // 514.1: the cleanup discard brings the hand down to the maximum: exactly that many different cards of the hand.
      if (asked === 'step') return stray || twice || off ? `Discard ${q.min} card${q.min === 1 ? '' : 's'} from your hand (514.1)` : null;
      if (stray) return `That is not one of the choices: ${q.text}`;
      if (twice) return `The same one can't be chosen twice: ${q.text}`;
      if (q.kind === 'choose_objects' && q.allOrNone && ids.length && ids.length !== max) return `Choose none or ${max}: ${q.text}`;
      // 609.3: as many as asked, or all there are.
      return off ? `Choose ${count(min, max)}: ${q.text}` : null;
    }
  }
}

/** 118.3: "exile a creature you control" names a permanent (109.2: no "card", no zone): the battlefield, never a graveyard. */
const exileCostZone = (what: ObjectSpec): ZoneId => (what.zone ?? (what.controller === 'you' && what.noun !== 'card' ? 'battlefield' : 'graveyard')) as ZoneId;

/** One way to pay a cost, in words ("pay {5}", "discard a card"). */
const wayWords = (o: Cost[]): string => o.map((x) => (x.kind === 'mana' ? `pay ${x.mana}` : x.kind === 'unparsed' ? x.text : x.kind === 'choose' ? `choose ${specWords(x.what)}` : x.kind === 'reveal' ? `reveal ${revealWords(x.what, true)} from your hand` : describeCost(x))).join(', ');

/** The commanders in a graveyard or in exile (704.6d), however they got there. */
const commandersAway = (t: TableState): string[] => t.players.flatMap((p) => [...p.zones.graveyard, ...p.zones.exile]).filter((x) => t.cards[x]?.commander);

class Live {
  table: TableState;
  snap: RulesSnapshot;
  constructor(table: TableState, snap: RulesSnapshot, readonly behaviourOf: BehaviourOf, private replay: Answer[] = [], /** The step's random source (shuffles in a resolution): a seeded one replays the same game. */ readonly rng: Rng = defaultRng, /** Which question each of `replay` was given to. */ private readonly replayIds: string[] = []) {
    this.table = table;
    const { waiting, ...rest } = snap;
    this.snap = withSpellCards({ ...rest, notes: [], private: {} });
    if (waiting) { this.heldTriggers = [...waiting.triggered]; this.alsoTriggered = [...waiting.items]; }
  }

  get view() {
    // The unspent mana of each seat rides on the overlay (conditions and statics read it there).
    const unspent = unspentOf(this.snap);
    return { table: this.table, overlay: unspent || this.snap.overlay.unspent ? { ...this.snap.overlay, unspent } : this.snap.overlay };
  }
  get stack() { return this.snap.stack; }
  /** The "can't" rules in force now, for targets and resolutions (rules/engine/restrictions.ts). */
  get rules() {
    return {
      ...tableRules(this.view, this.behaviourOf, this.snap.stack.items),
      // 305.2b, 305.3, 101.2: why this seat can't play a land now, even when an effect says to play one.
      cantPlayLand: (seat: SeatId): string | null => {
        const no = playerCant(this.view, this.behaviourOf, seat, ['play_lands']);
        if (no) return `${nameOfCard(this.table, no.sourceIid)} says you can't play lands`;
        if (seat !== this.table.activeSeat) return "it isn't your turn, 305.3";
        return landsLeft(this.view, this.behaviourOf, seat) <= 0 ? 'no land play left this turn, 305.2b' : null;
      },
    };
  }
  set stack(s: StackState) { this.snap = withSpellCards({ ...this.snap, stack: s }); }

  note(...lines: string[]) { this.snap.notes.push(...lines.filter(Boolean)); }
  /**
   * 103.6a: after the mulligans, from the starting player round in turn order, each player may begin the game
   * with a card of their opening hand that says so on the battlefield. Only the owner is asked (the others read
   * "a card"), and a card that wasn't chosen is never said.
   */
  openingHands() {
    const n = this.table.players.length;
    for (let k = 0; k < n; k++) {
      const p = this.table.players[(this.table.activeSeat + k) % n];
      if (!p || p.lost) continue;
      for (const iid of [...p.zones.hand]) {
        const c = this.table.cards[iid];
        const b = c ? this.behaviourOf(c.copyOf ?? c.defId) : null;
        const opening = b?.faces.flatMap((f) => f.abilities).find((x) => x.kind === 'replacement' && x.effect.kind === 'opening_hand');
        if (!b || !opening || opening.kind !== 'replacement' || opening.effect.kind !== 'opening_hand') continue;
        const o = opening.effect;
        // "… and you're not the starting player" (Gemstone Caverns): the starting player is the one whose turn comes first.
        if (o.notStartingPlayer && p.seat === this.table.activeSeat) continue;
        if (!p.zones.hand.includes(iid)) continue;
        const extra = [o.withCounters ? `with ${o.withCounters.amount} ${o.withCounters.counter} counter${o.withCounters.amount === 1 ? '' : 's'} on it` : '', o.exileFromHand ? `then exile ${o.exileFromHand === 1 ? 'a card' : `${o.exileFromHand} cards`} from your hand` : ''].filter(Boolean).join(', ');
        if (o.optional && this.choose({ kind: 'may', seat: p.seat, text: `${p.name}: begin the game with ${b.name} on the battlefield${extra ? ` (${extra})` : ''}? (103.6a)`, ask: askKey('openingBattlefield', { card: b.name, more: { said: [...(o.withCounters ? [askKey('openingCounters', { n: o.withCounters.amount, counter: o.withCounters.counter })] : []), ...(o.exileFromHand ? [askKey('openingThenExile', { n: o.exileFromHand })] : [])] } }) }) !== true) continue;
        this.settleWith([{ type: 'move', seat: p.seat, iids: [iid], to: 'battlefield' }], []);
        if (o.withCounters) this.settleWith([{ type: 'counter', seat: p.seat, iid, kind: o.withCounters.counter, delta: o.withCounters.amount }], []);
        this.note(`${p.name} begins the game with ${b.name} on the battlefield${o.withCounters ? ` with ${o.withCounters.amount} ${o.withCounters.counter} counter${o.withCounters.amount === 1 ? '' : 's'}` : ''} (103.6a)`);
        // "If you do, exile a card from your hand": the player picks (the others see only that a card was exiled).
        const n = Math.min(o.exileFromHand ?? 0, this.table.players[p.seat].zones.hand.length);
        if (n > 0) {
          const among = [...this.table.players[p.seat].zones.hand];
          const pick = (this.choose({ kind: 'choose_objects', seat: p.seat, among, min: n, max: n, text: `${p.name}: ${b.name} — exile ${n === 1 ? 'a card' : `${n} cards`} from your hand`, ask: askKey('openingExile', { card: b.name, n }) }) as string[]).filter((x) => among.includes(x)).slice(0, n);
          const exiled = pick.length === n ? pick : among.slice(0, n);
          this.settleWith([{ type: 'move', seat: p.seat, iids: exiled, to: 'exile' }], []);
        }
      }
    }
  }
  /** 104.2a: at a table of two or more, one player (or none) is left: the game is over, no step follows. */
  get over(): boolean { return gameEnded(this.table); }

  /**
   * A choice the rules give a player while the engine works (pay to enter untapped, the order of
   * replacement effects, the commander's zone, modes, X): asked, never guessed. The first time
   * through it stops the action and asks; the replay with the answer takes it from here.
   */
  /**
   * 603.3d, 608.2c: what this action drew and milled before a question asked in it (a trigger's target, its mode, the order
   * of triggers): the table shows it only once the action is done, so the question says it. Drawn cards to their owner only.
   */
  private readonly unshown: { drawn: { seat: SeatId; name: string }[]; milled: { seat: SeatId; iid: string | null; name: string }[] } = { drawn: [], milled: [] };
  /** The cards this action milled so far. */
  get milledIids(): string[] { return this.unshown.milled.flatMap((x) => (x.iid ? [x.iid] : [])); }
  private readonly choose1 = (q: Question): Answer => {
    const { drawn, milled } = this.unshown;
    const mine = drawn.filter((x) => x.seat === q.seat).map((x) => x.name);
    return this.choose({ ...q, ...(mine.length && !q.drawn ? { drawn: mine } : {}), ...(milled.length && !q.milled ? { milled: milled.map((x) => x.name), shownBy: [...milledBy(milled), ...(q.shownBy ?? [])] } : {}) } as Question);
  };
  /** The table events of what is being worked out now: a question that interrupts it finds in them what was shown so far. */
  underWay: TableEvent[] = [];
  /** Whose spell or ability showed cards in this step. */
  shower?: SeatId;
  /** How many of the answers handed in were taken by their question. */
  replayed = 0;
  readonly choose = (q: Question): Answer => {
    const was = this.replay.length ? this.replayIds[this.replayed] : undefined;
    // (Given to another question than this one: the table changed by hand since. Nothing of the action has happened: this one is asked, and those after it.)
    if (was && was !== questionId(q.kind, q.seat, q.ask)) this.replay = [];
    if (this.replay.length) {
      const a = this.replay.shift()!;
      this.replayed++;
      // 700.2: a list of modes is checked wherever it is asked; the answer just given is refused with the reason.
      const wrong = q.kind === 'choose_modes' && Array.isArray(a) ? badModes(q, a) : null;
      if (wrong && !this.replay.length) throw new Error(wrong);
      if (answerFits(q, a) && !wrong) return a;
      this.note(`${q.text}: the table changed since you were asked; the engine took the plain choice, fix it by hand if needed`);
      return defaultAnswer(q, this.rng);
    }
    throw new AskNeeded(q);
  };

  /**
   * 616.1: the order of the replacement effects on tokens a resolution creates, asked once: a later instruction that
   * counts them (608.2c) needs it before the tokens are made, and their creation then takes the same answer.
   * Keyed by the question and its turn among equal ones (two creations alike in one resolution are two questions).
   */
  private readonly tokenOrders = new Map<string, Answer>();
  private tokenOrder(known?: Map<string, Answer>): (q: Question) => Answer {
    const nth = new Map<string, number>();
    return (q) => {
      const same = JSON.stringify(q);
      const n = (nth.get(same) ?? 0) + 1;
      nth.set(same, n);
      const from = known ?? this.tokenOrders;
      const key = `${n}|${same}`;
      const said = from.get(key);
      if (said !== undefined) return said;
      const a = this.choose(q);
      if (!known) this.tokenOrders.set(key, a);
      return a;
    };
  }

  /**
   * 704.3 / 117.5: costs are paid while a spell or ability is still being announced: no player would get priority, so
   * state-based actions wait (`settleHeldSba`) until it has its targets. The loss of a player at 0 life, a planeswalker
   * at 0 loyalty: only then.
   */
  private holdSba = false;
  private settleCosts(tableEvents: TableEvent[], extraEvents: GameEvent[] = []) {
    const held = this.holdSba;
    this.holdSba = true;
    try { this.settleWith(tapsFirst(tableEvents), [], extraEvents); } finally { this.holdSba = held; }
    this.snap = { ...this.snap, sbaHeld: true, ...(this.unchecked.length && !this.midResolution ? { sbaUnchecked: [...this.unchecked] } : {}) };
  }
  /** (603.3b, 704.3: what triggered while the cost was paid and what those state-based actions set off go on the stack together, in the order their controller chooses.) */
  settleHeldSba() {
    if (this.snap.pending) return;
    if (!this.snap.sbaHeld) { this.putWaiting(); return; }
    this.settleWith([], []);
  }

  /** Which cards were drawn this turn: in the hand since (400.7: one that left and came back is another card). */
  private keepDrawn(before: TableState, happened: GameEvent[]) {
    const hand = new Set(this.table.players.flatMap((p) => p.zones.hand));
    const was = this.snap.drawn?.turn === this.table.turn ? this.snap.drawn.iids : [];
    const inHand = new Set(before.players.flatMap((p) => p.zones.hand));
    const now = [...was.filter((x) => hand.has(x) && inHand.has(x)), ...happened.flatMap((e) => (e.kind === 'draws' && e.iid && hand.has(e.iid) ? [e.iid] : []))];
    if (now.length) this.snap = { ...this.snap, drawn: { turn: this.table.turn, iids: [...new Set(now)] } };
    else if (this.snap.drawn) { const { drawn: _d, ...snap } = this.snap; void _d; this.snap = snap; }
  }

  /**
   * 702.94a, 121.9: the first card a player draws in a turn, when it has miracle: they look at it and may reveal it, which
   * sets off its triggered ability (603.11), put on the stack with whatever else the draw triggered. The others read
   * only that this player is choosing (`quiet`): not which card, not that it is a miracle.
   */
  private miracles(happened: GameEvent[]): Triggered[] {
    const out: Triggered[] = [];
    for (const e of happened) {
      if (e.kind !== 'draws' || e.index !== 1 || !e.iid || !this.table.players[e.seat]?.zones.hand.includes(e.iid)) continue;
      const iid = e.iid, card = this.table.cards[iid];
      const own = card && this.behaviourOf(card.copyOf ?? card.defId)?.faces[0]?.abilities.find((a) => a.kind === 'triggered' && a.zone === 'hand' && a.event.on === 'keyword_action' && a.event.name === 'miracle');
      const act = own?.kind === 'triggered' ? own.effects[0] : undefined;
      if (act?.kind !== 'keyword_action') continue;
      const who = this.table.players[e.seat].name, name = nameOfCard(this.table, iid);
      const a = this.choose({
        kind: 'choose_objects', seat: e.seat, among: [iid], min: 0, max: 1, none: "Don't reveal it",
        text: `${who}: ${name} is the first card you drew this turn — reveal it to cast it for its miracle cost ${act.param}? (702.94a)`, ask: askKey('miracleReveal', { card: name, cost: act.param ?? '' }),
        quiet: { text: `${who}: a choice`, ask: askKey('deciding') },
      }) as string[];
      if (!a.includes(iid)) continue;
      this.table = applyTableEvents(this.table, [{ type: 'reveal', seat: e.seat, iids: [iid] }], this.snap.overlay).table;
      const obj = objInfo(this.table, iid);
      if (!obj) continue;
      const ls = listenersOf(this.table, this.behaviourOf);
      const d = detectAndRemember(this.view, [{ kind: 'keyword_action', seat: e.seat, name: 'miracle', obj }], ls, ls, this.behaviourOf);
      this.snap = { ...this.snap, overlay: d.overlay };
      out.push(...d.triggered);
    }
    return out;
  }

  /**
   * "When this permanent enters, if its evoke (gift, offspring, squad) cost was paid …" (702.74a, 702.174b, 702.175a, 702.157a):
   * they trigger on the same entering as the permanent's own abilities, so they go on the stack with them, in the order
   * their controller picks (603.3b).
   */
  private paidEntry(top: StackItem, src: string | null | undefined, resolved: boolean, happened: GameEvent[]): Triggered[] {
    const out: Triggered[] = [];
    // 702.174b: a permanent whose gift was promised: "When this permanent enters, if its gift cost was paid, [the gift]".
    if (top.kind === 'spell' && typeof top.cast?.gift === 'number' && src && this.zoneOf(src) === 'battlefield' && resolved) {
      const effects = this.giftEffects(src);
      if (effects) out.push({ sourceIid: src, controller: top.controller, behaviour: { oracleId: `gift:${src}`, name: top.source.name, source: 'reader', version: 1, schema: 1, faces: [{ name: top.source.name, abilities: [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects }] }] } as unknown as CardBehaviour, face: 0, index: 0, event: { kind: 'keyword_action', seat: top.controller, name: 'gift' }, copy: 0, context: { player: top.cast.gift }, caveats: [] });
    }
    // 702.74a: "When this permanent enters, if its evoke cost was paid, its controller sacrifices it."
    if (top.kind === 'spell' && top.cast?.alt === 'evoke' && src && this.zoneOf(src) === 'battlefield' && resolved) {
      const name = `${top.source.name} (evoke)`;
      out.push({ sourceIid: src, controller: top.controller, behaviour: { oracleId: `evoke:${src}`, name, source: 'reader', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'sacrifice', who: 'its_controller', what: { quantifier: 'that' } }] }] }] } as unknown as CardBehaviour, face: 0, index: 0, event: { kind: 'keyword_action', seat: top.controller, name: 'evoke' }, copy: 0, context: { player: top.controller, iid: src }, caveats: [] });
    }
    // 702.175a: "When this permanent enters, if its offspring cost was paid, create a token that's a copy of it, except it's 1/1."
    if (top.kind === 'spell' && top.cast?.offspring && src && this.zoneOf(src) === 'battlefield' && resolved) {
      const name = `${top.source.name} (offspring)`;
      out.push({ sourceIid: src, controller: top.controller, behaviour: { oracleId: `offspring:${src}`, name, source: 'reader', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'this' }, exceptions: { power: 1, toughness: 1 } } }] }] }] } as unknown as CardBehaviour, face: 0, index: 0, event: { kind: 'keyword_action', seat: top.controller, name: 'offspring' }, copy: 0, context: { player: top.controller, iid: src }, caveats: [] });
    }
    // 702.157a: "When this creature enters, if its squad cost was paid, create a token that's a copy of it for each time its squad cost was paid."
    if (top.kind === 'spell' && top.cast?.squad && src && this.zoneOf(src) === 'battlefield' && resolved) {
      const name = `${top.source.name} (squad)`;
      out.push({ sourceIid: src, controller: top.controller, behaviour: { oracleId: `squad:${src}`, name, source: 'reader', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'create_token', who: 'you', amount: top.cast.squad, token: { name: 'copy', types: [], copyOf: { quantifier: 'this' } } }] }] }] } as unknown as CardBehaviour, face: 0, index: 0, event: { kind: 'keyword_action', seat: top.controller, name: 'squad' }, copy: 0, context: { player: top.controller, iid: src }, caveats: [] });
    }
    // 603.2d: abilities of the permanent like the ones its record has: more times, or not at all, where something says so of its entering.
    const entering = out.length ? happened.find((e) => e.kind === 'enters' && e.obj.iid === src) : undefined;
    if (!entering) return out;
    const { times, stopped } = timesOnBoard(this.view, this.behaviourOf, entering, src!, top.controller);
    if (stopped) this.note(stopped);
    return out.flatMap((t) => Array.from({ length: times }, (_, copy) => ({ ...t, copy, context: { ...t.context } })));
  }

  /** What a by-hand action's line in the log says, once it is known what became of it (byHand.ts). */
  private handLine?: HandLine;
  private settleWith(tableEvents: TableEvent[], overlayEvents: Parameters<typeof settle>[2], extraEvents: GameEvent[] = [], copies?: Resolution['copies'], by?: string | null, alsoTriggered: Triggered[] | ((happened: GameEvent[]) => Triggered[]) = []) {
    this.gather(() => {
    const { handLine } = this;
    this.handLine = undefined; // (Of this step alone, not of what it sets off.)
    const before = this.table;
    this.ledger.settled(tableEvents);
    const orders = new Map(this.tokenOrders);
    this.tokenOrders.clear();
    const overlayBefore = this.snap.overlay;
    if (this.snap.sbaUnchecked) this.unchecked = [...new Set([...this.unchecked, ...this.snap.sbaUnchecked])];
    if (!this.holdSba && this.snap.sbaHeld) { const { sbaHeld: _h, sbaUnchecked: _u, ...snap } = this.snap; void _h; void _u; this.snap = snap; }
    this.underWay = tableEvents;
    const s = settle(this.view, tableEvents, overlayEvents, this.behaviourOf, { extraEvents, rng: this.rng, choose: orders.size ? this.tokenOrder(orders) : this.choose, ...(copies ? { copies } : {}), ...(by ? { by } : {}), ...((this as { byHand?: boolean }).byHand ? { byHand: true } : {}), ...(handLine ? { handLine } : {}), ...(this.midResolution ? { midResolution: true } : {}), ...(this.holdSba ? { noSba: true } : {}), ...(this.unchecked.length ? { unchecked: this.unchecked } : {}) });
    this.underWay = [];
    this.table = s.table;
    for (const e of s.happened) {
      if (e.kind === 'draws' && e.iid && this.table.cards[e.iid]) this.unshown.drawn.push({ seat: e.seat, name: nameOfCard(this.table, e.iid) });
      if (e.kind === 'milled' && e.obj.name) this.unshown.milled.push({ seat: e.seat, iid: e.obj.iid ?? null, name: e.obj.name });
    }
    if (this.midResolution || this.holdSba) this.unchecked = [...new Set([...this.unchecked, ...commandersAway(this.table).filter((x) => !commandersAway(before).includes(x)), ...this.table.players.filter((p) => (p.failedDraws ?? 0) > (before.players[p.seat]?.failedDraws ?? 0)).map((p) => `draw:${p.seat}`)])];
    else this.unchecked = [];
    // 708.9: a face-down permanent is shown to everyone as it leaves the battlefield. In a graveyard or in exile the
    // card lies face up; going to a hand or library, the engine says what it was (leaving with its owner: leaveGame does).
    for (const e of s.happened) {
      if (e.kind !== 'leaves' || !e.obj.faceDown || !e.obj.iid || e.obj.isToken || !(e.to === 'hand' || e.to === 'library')) continue;
      const was = before.cards[e.obj.iid]?.faceDown ? before.defs[before.cards[e.obj.iid].defId]?.name : undefined;
      if (was) this.note(`${publicName(before, e.obj.iid)} was ${was}: revealed as it left the battlefield (708.9)`);
    }
    this.snap = { ...this.snap, overlay: this.withoutLostSpells(s.overlay) };
    // (What a face-down permanent is, a creature or a land only, is read from the table's own copy of the overlay for its name, 708.2a.)
    if (this.table.rules && s.happened.some((e) => e.kind === 'enters' && !!e.obj.iid && this.table.cards[e.obj.iid]?.faceDown)) this.table = { ...this.table, rules: { ...this.table.rules, overlay: this.snap.overlay } as typeof this.table.rules };
    this.pruneAdventures();
    this.keepDrawn(before, s.happened);
    const revealed = this.miracles(s.happened);
    this.note(...s.notes, ...s.pendingSba.map((p) => `${p.rule}: ${p.reason}`));
    this.sayUnsure(s.unsure);
    // A static ability whose condition the engine can't judge isn't applied (never on a guess): said once a turn.
    this.sayUnsure(liveStatics(this.view, this.behaviourOf, true).filter((x) => !x.certain).map((x) => `${nameOfCard(this.table, x.sourceIid)}: the engine can't tell whether the condition of its static ability holds, so it isn't applied`), 'if it does hold, apply it by hand');
    for (const seat of s.lost) this.stack = applyStack(this.stack, { type: 'player_left', seat, owned: Object.values(this.table.cards).filter((c) => c.owner === seat).map((c) => c.iid) });
    // 113.7a, 608.2h: what is on the stack or waiting to go there keeps what just left the battlefield as it last was: its source
    // (with how that was cast and which cards it had exiled) and the objects it is about. It is gone for good, 400.7: what enters
    // with its id later is a new object. (Before `targets_left`: that notes which cards moved on since.)
    const events = this.snap.overlay.memory?.events ?? [];
    const leaving: Leaving[] = s.happened.flatMap((e) => {
      if (e.kind !== 'leaves' || !e.obj.iid) return [];
      const iid = e.obj.iid, cast = overlayBefore.castOf?.[iid], at = events.lastIndexOf(e);
      return [{ event: e, held: Object.entries(overlayBefore.exiledWith ?? {}).filter(([, by]) => by === iid).map(([x]) => x), ...(cast ? { cast } : {}), ...(at >= 0 ? { when: { turn: this.table.turn, at, lki: lastKnown(e.obj) } } : {}) }];
    });
    if (leaving.length) {
      const mark = <T extends NewItem>(i: T): T => {
        // 608.2h, 400.7: the creature a spell's cost chose left the battlefield: the spell keeps it as it last was there.
        if (i.kind === 'spell') { const l = i.context?.costChosen ? leaving.find((x) => x.event.obj.iid === i.context!.iid) : undefined; return l ? { ...i, context: { ...i.context, iid: undefined, lki: lastKnown(l.event.obj) } } : i; }
        const context = leaving.reduce((c, l) => markContext(c, i.source.iid, l), i.context);
        return context === i.context ? i : { ...i, context };
      };
      this.stack = { ...this.stack, items: this.stack.items.map(mark), pendingTriggers: this.stack.pendingTriggers.map(mark) };
      // (And what triggered and waits to go there.)
      this.alsoTriggered = this.alsoTriggered.map(mark);
      this.heldTriggers = this.heldTriggers.map((t) => ({ ...t, context: leaving.reduce((c, l) => markContext(c, t.sourceIid, l)!, t.context) }));
    }
    // 400.7: an object that changed zones is no longer the object a spell or ability on the stack targeted (608.2b).
    const moved = s.happened.flatMap((e) => ((e.kind === 'leaves' || e.kind === 'left_graveyard') && e.obj.iid ? [e.obj.iid] : []));
    const fromYard = moved.length ? s.happened.flatMap((e) => (e.kind === 'left_graveyard' && e.obj.iid ? [e.obj.iid] : [])) : [];
    if (moved.length && (this.stack.items.length || this.stack.pendingTriggers.length)) this.stack = applyStack(this.stack, { type: 'targets_left', iids: moved, fromYard });
    // (What triggered before this and still waits to go on the stack is about the same objects.)
    if (moved.length) {
      this.heldTriggers = this.heldTriggers.map((t) => { const context = contextLeft(t.context, t.sourceIid, moved, fromYard); return context && context !== t.context ? { ...t, context } : t; });
      this.alsoTriggered = this.alsoTriggered.map((i) => { const context = contextLeft(i.context, i.source.iid, moved, fromYard); return context !== i.context ? { ...i, context } : i; });
    }
    // A card the engine doesn't know (fully) entered: say so, once (never for a face-down one).
    for (const e of s.happened) if (e.kind === 'enters' && e.obj.iid) this.sayIfUnknown(e.obj.iid);
    this.pushTriggers([...s.triggered, ...revealed, ...(typeof alsoTriggered === 'function' ? alsoTriggered(s.happened) : alsoTriggered).filter((t) => t.event.kind !== 'keyword_action' || t.event.name !== 'reflexive' || reflexiveHolds(this.view, this.behaviourOf, t))]
      // (What this same step set off too: its source, or what it is about, may be gone by now, 704.3.)
      .map((t) => markFound(t, s.happened, leaving, (iid) => this.zoneOf(iid) === 'battlefield')));
    this.checkState();
    this.runPendingThen();
    });
  }

  /**
   * The rest of what 117.5 looks at before anyone gets priority: a finished Saga, a battle with no defense or protector
   * (704.5), and the state triggers (603.8). What they set off waits with the other triggers, so it is one batch with
   * them. Returns whether a state trigger went off.
   */
  private checkState(): boolean {
    if (this.midResolution || this.holdSba) return false; // (704.3: nor while a cost is being paid)
    this.sacrificeFinishedSagas();
    this.checkBattles();
    // 603.8: a state trigger, once: not again while the same ability of the same permanent waits or is on the stack.
    const waits = new Set([
      ...[...this.stack.items, ...this.stack.pendingTriggers].flatMap((i) => (i.kind === 'triggered' && i.source.iid && i.ability ? [`${i.source.iid}|${i.ability.face}|${i.ability.index}`] : [])),
      ...this.heldTriggers.flatMap((t) => (t.event.kind === 'state' ? [`${t.sourceIid}|${t.face}|${t.index}`] : [])),
    ]);
    const now = stateTriggers(this.view, this.behaviourOf).filter((t) => !waits.has(`${t.sourceIid}|${t.face}|${t.index}`));
    if (now.length) this.pushTriggers(now);
    return now.length > 0;
  }

  /** Does a triggered ability of this permanent wait to go on the stack, or is it on it (704.5s, 704.5v)? */
  private triggerOf(iid: string): boolean {
    return [...this.stack.items, ...this.stack.pendingTriggers].some((i) => i.kind === 'triggered' && i.source.iid === iid) || this.heldTriggers.some((t) => t.sourceIid === iid);
  }

  /** The names a line about a lasting change needs (rules/engine/overlayWords.ts). */
  private saidWith(source: string, controller: SeatId, name: (iid: string) => string = (iid) => publicName(this.table, iid)): SaidWith {
    return { source, controller, name, player: (seat) => this.table.players[seat]?.name ?? 'the goldfish', delayed: (id) => this.snap.overlay.delayed?.find((d) => d.id === id) };
  }

  /** What was done that the table log can't show, in one note. */
  private saysLasting(events: OverlayEvent[], source: string, controller: SeatId, name?: (iid: string) => string) {
    const said = overlayLines(events, this.saidWith(source, controller, name));
    if (said.length) this.note(`${source}: ${said.join('; ')}`);
  }

  /** 400.7: what a spell was given ends when it leaves the stack without becoming a permanent (countered): its card is a new object. */
  private withoutLostSpells(o: RulesOverlay): RulesOverlay {
    const lost = (x: { spell?: boolean; iid: string }) => !!x.spell && !this.stack.items.some((i) => i.kind === 'spell' && i.source.iid === x.iid);
    return o.effects?.some(lost) ? { ...o, effects: o.effects.filter((x) => !lost(x)) } : o;
  }

  /** 716.3d: a card is "on an adventure" only while it stays in exile; one that left (`gone`: it is a spell now) is a new object (400.7). */
  private pruneAdventures(gone?: string) {
    const away = this.snap.adventures;
    if (!away?.length) return;
    const left = away.filter((x) => x !== gone && this.zoneOf(x) === 'exile');
    if (left.length !== away.length) this.snap = { ...this.snap, adventures: left };
  }

  /**
   * 615.5: what a prevention or replacement effect does right after it applied ("for each 1 damage
   * prevented this way, create a token"): done at once, outside the stack, by the effect's controller.
   */
  private runPendingThen() {
    for (let guard = 0; guard < 20; guard++) {
      const p = this.snap.overlay.pendingThen?.[0];
      if (!p) return;
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'then_done' }) };
      // "For each 1 damage prevented this way": the number is known now.
      const effects = JSON.parse(JSON.stringify(p.effects).replace(/\{"ref":"damage_prevented"\}/g, String(p.amount))) as Effect[];
      const item: StackItem = {
        id: `then:${this.snap.overlay.seq}`, kind: 'triggered', controller: p.controller, source: { iid: p.source, oracleId: null, name: p.sourceName }, ability: null,
        effects, targets: {}, text: p.sourceName, origin: 'engine', edited: false,
        context: { amount: p.amount, ...(p.iid ? { iid: p.iid } : {}), ...(p.seat !== undefined ? { player: p.seat } : {}) },
      };
      const r = resolveItem(this.table, item, {
        keywordsOf: keywordsOf(this.table, this.behaviourOf, this.snap.overlay), charsOf: charsFor(this.view, this.behaviourOf), overlay: this.snap.overlay,
        memory: this.snap.overlay.memory, rules: this.rules, live: [...liveSeats(this.table), ...(this.table.players.length === 1 ? [GOLDFISH] : [])],
      });
      this.note(...r.manual.map(asInstruction));
      if (!p.instead) this.note(`${p.sourceName}: ${p.amount} damage prevented`);
      this.settleWith(r.tableEvents, r.overlayEvents, r.gameEvents, r.copies);
      this.saysLasting(r.overlayEvents, p.sourceName, p.controller);
    }
  }

  /**
   * A trigger the engine couldn't judge ("can't tell whether … happened"): said once a turn per line, so
   * the players put it on the stack by hand if it did happen (never guessed either way).
   */
  private sayUnsure(lines: string[], then = "if it did, put its trigger on the stack by hand (the card's menu)") {
    if (!lines.length) return;
    const said = this.snap.unsureSaid?.turn === this.table.turn ? this.snap.unsureSaid.lines : [];
    const fresh = [...new Set(lines)].filter((l) => !said.includes(l));
    if (!fresh.length) return;
    this.note(...fresh.map((l) => `${l} — ${then}`));
    this.snap = { ...this.snap, unsureSaid: { turn: this.table.turn, lines: [...said, ...fresh].slice(-60) } };
  }

  /** "<Card>: the engine doesn't know this card yet — do what it says by hand", for a card it can't run as written. */
  private sayIfUnknown(iid: string, b?: CardBehaviour | null) {
    if (this.table.cards[iid]?.isToken) return;
    const n = unknownNoteAt(this.table, iid, this.behaviourOf, b);
    if (n) this.note(n);
  }

  /**
   * 715.4 (704.5s): a Saga with as many lore counters as its last chapter, and no chapter ability of
   * it waiting on the stack, is sacrificed.
   */
  private sacrificeFinishedSagas() {
    const done: TableEvent[] = [];
    for (const p of this.table.players) for (const iid of p.zones.battlefield) {
      if (!isSaga(this.table, iid)) continue;
      const c = this.table.cards[iid];
      const last = finalChapter(this.view, this.behaviourOf, iid);
      if (!last || (c.counters.lore ?? 0) < last) continue;
      // (Only its chapter abilities keep it, and one that triggered but isn't on the stack yet does too.)
      const own = recordNow(this.view, this.behaviourOf, iid);
      if ([...this.stack.items, ...this.stack.pendingTriggers].some((i) => isChapterOf(i, iid, own))) continue;
      if (this.heldTriggers.some((t) => t.sourceIid === iid && t.event.kind === 'counter_placed')) continue;
      done.push({ type: 'move', seat: c.controller, iids: [iid], to: 'graveyard', sacrifice: true });
      this.note(`${nameOfCard(this.table, iid)}: its last chapter is done, so it's sacrificed (715.4)`);
    }
    if (done.length) this.settleWith(done, []);
  }

  /**
   * 704.5v-w, 310.11: a battle with no defense goes to its owner's graveyard once its own "last counter" trigger is done
   * (a Siege's trigger exiles it, so that is one whose trigger was countered); one whose protector left the game, and isn't
   * being attacked, gets another, which its controller chooses (704.5x-y). Clearing the protector by hand asks again.
   */
  private checkBattles() {
    const done: TableEvent[] = [];
    for (const p of this.table.players) for (const iid of p.zones.battlefield) {
      const c = this.table.cards[iid], d = this.table.defs[c.copyOf ?? c.defId];
      if (c.faceDown || !isBattle(d?.faces?.[c.faceIndex]?.typeLine ?? d?.typeLine)) continue;
      // What it is now, after layers: one that is only a land at the moment has no defense to lose and no protector.
      const typeLine = charsFor(this.view, this.behaviourOf)(iid)?.typeLine;
      if (!isBattle(typeLine)) continue;
      // (One with no defense counters at all counts too, unless the engine doesn't know its defense: then they are put by hand.)
      const known = this.behaviourOf(c.copyOf ?? c.defId)?.faces[c.faceIndex]?.defense !== undefined;
      if (c.counters.defense === undefined ? known : c.counters.defense <= 0) {
        if (this.triggerOf(iid)) continue;
        done.push({ type: 'move', seat: c.owner, iids: [iid], to: 'graveyard' });
        this.note(`${nameOfCard(this.table, iid)} has no defense left (704.5v)`);
        continue;
      }
      const among = protectorsFor(this.table, c.controller, typeLine ?? '');
      const now = c.chosen?.protector;
      if ((now !== undefined && among.includes(Number(now))) || this.snap.overlay.combat?.attackers.some((a) => a.planeswalker === iid && !a.lost)) continue;
      if (!among.length) { if (now !== undefined) done.push({ type: 'move', seat: c.owner, iids: [iid], to: 'graveyard' }); continue; }
      const a = among.length > 1 ? this.choose({ kind: 'choose_objects', seat: c.controller, among: among.map((s) => `p${s}`), min: 1, max: 1, text: `${this.table.players[c.controller]?.name}: ${nameOfCard(this.table, iid)} has no protector — choose the opponent who protects it`, ask: askKey('newProtector', { card: nameOfCard(this.table, iid) }) }) : undefined;
      const said = Array.isArray(a) && typeof a[0] === 'string' ? Number(a[0].slice(1)) : NaN;
      const next = among.includes(said) ? said : among[0];
      done.push({ type: 'choose', seat: c.controller, iid, key: 'protector', value: String(next) });
      if (this.table.players.length > 1) this.note(`${this.table.players[next].name} now protects ${nameOfCard(this.table, iid)} (310.11)`);
    }
    if (done.length) this.settleWith(done, []);
  }

  /** The number behind "with total mana value X or less" for this item: written, the X it was cast with, or the die it rolled. null: unknown. */
  private static totalLimit(spec: ObjectSpec, item: StackItem): number | null {
    const v = spec.totalManaValue?.value;
    if (typeof v === 'number') return v;
    if (v === 'X') return item.cast?.x ?? item.context?.x ?? null;
    if (v && typeof v === 'object' && 'ref' in v && v.ref === 'die_result') return item.context?.die ?? null;
    return null;
  }

  /** The limits on a whole choice of targets that the question carries as data, so the phone can hold to them: a total, or all different. */
  private groupLimits(spec: ObjectSpec | undefined, among: string[], item: StackItem): { total?: ChoiceTotal; distinct?: ChoiceDistinct } {
    if (!spec) return {};
    const info = this.infoNow();
    const cards = among.filter((x) => this.table.cards[x]);
    const each = <T>(f: (x: string) => T) => Object.fromEntries(cards.map((x) => [x, f(x)]));
    const mv = spec.totalManaValue ? Live.totalLimit(spec, item) : null;
    const pw = !spec.totalManaValue && typeof spec.totalPower?.value === 'number' ? spec.totalPower.value : null;
    return {
      ...(mv !== null ? { total: { stat: 'mana_value' as const, op: spec.totalManaValue!.op, value: mv, of: each((x) => info(x)?.manaValue ?? null) } } : pw !== null ? { total: { stat: 'power' as const, op: spec.totalPower!.op, value: pw, of: each((x) => info(x)?.power ?? null) } } : {}),
      ...(spec.differentNames ? { distinct: { by: 'name' as const, of: each((x) => info(x)?.name || x) } } : spec.differentManaValues ? { distinct: { by: 'mana_value' as const, of: each((x) => String(info(x)?.manaValue ?? x)) } } : spec.differentControllers ? { distinct: { by: 'player' as const, of: each((x) => String(this.table.cards[x].controller)) } } : {}),
    };
  }
  /** "That share a creature type", with a number to choose: the first `n` that do, null when no such group exists (there is no legal choice then, 601.2c). */
  private sharingGroup(among: string[], n: number): string[] | null {
    const info = this.infoNow();
    const kinds = new Map(among.map((x) => { const o = info(x); return [x, o ? creatureTypes(o) : []]; }));
    const every = among.filter((x) => kinds.get(x)!.length);
    for (const t of new Set(every.flatMap((x) => kinds.get(x)!))) {
      const group = every.filter((x) => kinds.get(x)!.includes('*') || kinds.get(x)!.includes(t));
      if (group.length >= n) return group.slice(0, n);
    }
    return null;
  }
  /** A card's characteristics where it is now: the layered ones on the battlefield, the card's own elsewhere. */
  private infoNow() {
    const chars = charsFor(this.view, this.behaviourOf);
    return (x: string) => (this.zoneOf(x) === 'battlefield' ? chars(x) : null) ?? objInfo(this.table, x);
  }

  /** Why these chosen objects break a limit on the whole choice (a shared creature type, a total mana value), or null. */
  private groupProblem(spec: ObjectSpec, ids: string[], item: StackItem): string | null {
    const cards = ids.filter((x) => this.table.cards[x]);
    if (cards.length < 1) return null;
    const info = this.infoNow();
    if (spec.shareCreatureType && cards.length > 1) {
      const sets = cards.map((x) => { const o = info(x); return o ? creatureTypes(o) : []; });
      const named = sets.filter((s) => !s.includes('*'));
      const common = named.length ? named[0].filter((t) => named.every((s) => s.includes(t))) : ['*'];
      if (!common.length || sets.some((s) => !s.length)) return 'they must share a creature type';
    }
    if (spec.sameController && new Set(cards.map((x) => this.table.cards[x].controller)).size > 1) return 'they must have the same controller';
    // "For each opponent, up to one target permanent that player controls": no two with the same controller.
    if (spec.differentControllers && new Set(cards.map((x) => this.table.cards[x].controller)).size !== cards.length) return 'choose at most one for each player';
    const { total: limits, distinct } = this.groupLimits(spec, cards, item);
    if (distinct?.by === 'name' && sameTwice(cards, distinct)) return `they must all have different names, and two of those are ${sameTwice(cards, distinct)}`;
    if (distinct?.by === 'mana_value' && sameTwice(cards, distinct)) return `they must all have different mana values, and two of those are ${sameTwice(cards, distinct)}`;
    if (limits?.stat === 'power') {
      const sum = cards.reduce((n, x) => n + (limits.of[x] ?? 0), 0);
      if (!compareNumbers(sum, limits.op, limits.value)) return `their powers add up to ${sum}; it must be ${limits.op} ${limits.value}`;
    }
    if (spec.totalManaValue) {
      const limit = Live.totalLimit(spec, item);
      const total = cards.reduce((n, x) => n + (info(x)?.manaValue ?? 0), 0);
      if (limit === null) this.note(`${item.source.name}: ${groupWords({ quantifier: 'a', totalManaValue: spec.totalManaValue })} — check it by hand (chosen: ${total})`);
      else if (!compareNumbers(total, spec.totalManaValue.op, limit)) return `their mana values add up to ${total}; it must be ${spec.totalManaValue.op} ${limit}`;
    }
    return null;
  }

  /** Which trigger events the cards on the table listen for (so the engine skips reporting what nobody hears). */
  private heard: { table: TableState; effects: unknown; copies: unknown; on: Set<string> } | null = null;
  private hears(on: string): boolean {
    const { effects, copyExceptions: copies } = this.snap.overlay;
    if (this.heard?.table !== this.table || this.heard.effects !== effects || this.heard.copies !== copies) {
      // (From the very listeners the detector asks, so the two can't disagree: with every ability given to a permanent, by
      // another one, an effect or a copy's "except it has …" (707.9a), and without the ones it lost.)
      const set = new Set<string>();
      for (const l of grantedListeners(this.view, this.behaviourOf, listenersOf(this.table, this.behaviourOf))) if (l.behaviour) for (const k of eventKinds(l.behaviour)) set.add(k);
      this.heard = { table: this.table, effects, copies, on: set };
    }
    return this.heard.on.has(on);
  }

  /** Things that happen off the table log (an ability activated, a target chosen, a spell copied): what triggers on them. */
  private fire(events: GameEvent[]) {
    if (!events.length) return;
    const ls = grantedListeners(this.view, this.behaviourOf, listenersOf(this.table, this.behaviourOf));
    const d = detectAndRemember(this.view, events, ls, ls, this.behaviourOf);
    this.snap = { ...this.snap, overlay: d.overlay };
    this.sayUnsure(d.unsure);
    if (d.stopped) this.note(...d.stopped);
    this.pushTriggers(d.triggered);
  }

  /** 601.2c / 603.3d: these targets were just chosen for an item: "whenever this becomes the target of …" triggers. */
  /**
   * `had`: what the item targeted already. A spell or ability that names the same permanent or player with two of its
   * targets made it "become the target" once (603.2c); a second choice of it is nothing new.
   */
  private targeted(itemId: string, chosen: Target[], had: Record<string, Target[]> = {}) {
    const targets = newTargets(chosen, had);
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!targets.length || !item) return;
    // 603.3b: ward triggers at the same time as whatever else hears it: one batch, each player ordering their own.
    this.alsoTriggered.push(...this.ward(item, targets.flatMap((t) => ('iid' in t ? [t.iid] : []))));
    if (!this.hears('becomes_target')) { this.putWaiting(); return; }
    const chars = charsFor(this.view, this.behaviourOf);
    const by = item.kind === 'spell' ? 'spell' as const : 'ability' as const;
    const events: GameEvent[] = [];
    for (const t of targets) {
      if ('seat' in t) events.push({ kind: 'targeted', seat: t.seat, by, bySeat: item.controller, stackId: item.id });
      else if ('iid' in t && this.zoneOf(t.iid) === 'battlefield') { const obj = chars(t.iid); if (obj) events.push({ kind: 'targeted', obj, by, bySeat: item.controller, stackId: item.id }); }
    }
    this.fire(events);
    this.putWaiting();
  }

  /** Remember that something limited to once a turn was used (an ability, a "play one land from your graveyard"). */
  private markUsed(key: string) {
    const o = this.snap.overlay;
    const memory = memoryFor(o.memory, this.table.turn);
    this.snap = { ...this.snap, overlay: applyOverlay(o, { type: 'memory', memory: { ...memory, fired: { ...memory.fired, [key]: true } } }) };
  }
  /** An object a cost is about to take, as it last was (608.2h). */
  private asLast(iid: string): LastKnown | null {
    const o = charsFor(this.view, this.behaviourOf)(iid) ?? objInfo(this.table, iid);
    return o && lastKnown(this.zoneOf(iid) === 'battlefield' ? asItLeft(this.table, this.snap.overlay, iid, o) : o);
  }
  private wasUsed(key: string): boolean {
    const m = this.snap.overlay.memory;
    return !!m && m.turn === this.table.turn && !!m.fired[key];
  }

  /** The permission an earlier effect gave `seat` to play this card ("you may play that card this turn"), if any. A land needs one that says "play". */
  private grantFor(seat: SeatId, iid: string, mode: 'cast' | 'play' = 'cast') {
    const given = mayPlayNow(this.view, this.behaviourOf).find((m) => m.seat === seat && m.iids.includes(iid) && (mode === 'cast' || m.mode === 'play') && (!m.warped || this.zoneOf(iid) === 'exile'));
    if (given) return given;
    // "You may play cards exiled with this" (a permanent's standing permission): the same thing, while it lasts.
    const standing = exiledWithGrant(this.view, this.behaviourOf, seat, iid);
    return standing && (mode === 'cast' || standing.mode === 'play') ? standing as MayPlay : undefined;
  }

  /** Whose zone a card is in, and which. */
  private whereIs(iid: string): { seat: SeatId; zone: ZoneId } | null {
    for (const p of this.table.players) for (const z of Object.keys(p.zones) as ZoneId[]) if (p.zones[z].includes(iid)) return { seat: p.seat, zone: z };
    return null;
  }

  /**
   * Playing a card from somewhere unusual (601.3, 305.1): the top of the library, or a land from a
   * graveyard or exile. Allowed when a "you may play / cast … from …" static ability or an earlier
   * effect's permission covers the card; a once-a-turn permission already used is refused; with no
   * permission the engine can see it goes through by hand, with a note (the players know their cards).
   */
  private permissionFor(seat: SeatId, iid: string, zone: ZoneId, mode: 'cast' | 'play', /** The face it is played with (712.9: judged as that face). */ face?: number, /** Cast as something else than the card as printed (face down, 708.4: judged as that). */ part?: SpellPart) {
    const name = nameOfCard(this.table, iid);
    const granted = !!this.grantFor(seat, iid, mode);
    if (zone === 'library' && !granted && this.table.players[seat].zones.library[0] !== iid) throw new Error('Only the top card of your library can be played from there, when a card lets you');
    if (granted) return;
    // (With the keywords printed on it: "you may cast spells with flying from the top of your library", 113.6.)
    const card0 = castInfo(this.view, this.behaviourOf, iid, face), me = card0 && part ? { ...card0, ...partInfo(part), keywords: [] } : card0;
    const zones = zone === 'library' ? ['library_top', 'library'] : [zone];
    let usedUp: string | null = null;
    const covering: { key: string; once: boolean }[] = [];
    for (const s of me ? liveStatics(this.view, this.behaviourOf) : []) {
      const e = s.effect;
      if (e.kind !== 'play_from' || s.controller !== seat || !(e.who === 'you' || e.who === 'each_player') || !zones.includes(e.zone)) continue;
      if (mode === 'play' && e.mode !== 'play') continue;
      if (e.ownTurnOnly && this.table.activeSeat !== seat) continue;
      if (fitsObject({ ...e.what, quantifier: 'a', zone: undefined, noun: undefined, controller: undefined, owner: undefined, position: undefined, count: undefined }, me!, { controller: seat, sourceIid: s.sourceIid }) === false) continue;
      const key = onceKey('playfrom', this.snap.overlay, s.sourceIid);
      if (e.oncePerTurn && this.wasUsed(key)) { usedUp = nameOfCard(this.table, s.sourceIid); continue; }
      covering.push({ key, once: !!e.oncePerTurn });
    }
    if (covering.length) {
      const free = covering.find((c) => !c.once);
      if (!free) this.markUsed(covering[0].key);
      return;
    }
    if (usedUp) throw new Error(`${name}: ${usedUp} lets you do that only once each turn`);
    // "You may play one of those cards" (Nashi): the one play was used on another of them; the rest stay exiled.
    const spent = (this.snap.overlay.mayPlaySpent ?? []).find((m) => m.seat === seat && m.iids.includes(iid));
    if (spent) {
      const by = spent.sourceName ?? 'the effect that exiled it';
      throw new Error(`${name}: ${by} let you play only one of those cards, and that one play was already used`);
    }
    // A permission that holds only some turns ("during any turn you attacked with a token"), and not this one.
    const waits = (this.snap.overlay.mayPlay ?? []).find((m) => m.seat === seat && m.iids.includes(iid) && m.when !== undefined);
    if (waits) throw new Error(`${name}: you may play it only if ${conditionWords(waits.when!)}`);
    // Its own permission ("you may cast this card from your graveyard if …"), and the condition isn't met now (601.3).
    const card = this.table.cards[iid];
    const own = this.behaviourOf(card.copyOf ?? card.defId)?.faces[0]?.abilities.find((a) => a.kind === 'static' && a.effect.kind === 'play_from' && a.effect.zone === zone && a.condition !== undefined);
    if (own?.kind === 'static' && own.condition !== undefined) {
      const memory = this.snap.overlay.memory?.turn === this.table.turn ? this.snap.overlay.memory : { turn: this.table.turn, events: [], fired: {}, seen: {} };
      if (evalCondition(own.condition, { table: this.table, overlay: this.snap.overlay, controller: seat, sourceIid: iid, memory, infoOf: charsFor(this.view, this.behaviourOf) }) === false) throw new Error(`${name}: you may cast it from ${zone === 'graveyard' ? 'the graveyard' : zone} only if ${conditionWords(own.condition)} (601.3)`);
    }
    const where = zone === 'library' ? 'the top of the library' : zone === 'graveyard' ? 'the graveyard' : zone === 'exile' ? 'exile' : `the ${zone}`;
    // 305.1: a land is played from the hand unless something says otherwise; with nothing the engine sees,
    // it isn't a land play (the card's own menu still moves it by hand).
    if (mode === 'play') throw new Error(`Play a land from your hand: nothing the engine sees lets you play ${name} from ${where} (move it by hand if a card does)`);
    // 601.3: a card in a graveyard or in exile is cast only when something lets you. The engine sees nothing that
    // does, so it asks (a card it can't read may allow it): "no" refuses the cast, "yes" is the player's word, said to the table.
    if (mode === 'cast' && (zone === 'graveyard' || zone === 'exile')) {
      const ok = this.choose({ kind: 'may', seat, text: `${this.table.players[seat]?.name}: nothing the engine sees lets you cast ${name} from ${where} (601.3). Does a card or effect let you?`, ask: askKey('castPermission', { card: name, zone: word(where) }) });
      if (ok !== true) throw new Error(`${name}: a card is cast from ${where} only when something lets you (601.3)`);
    }
    this.note(`${this.table.players[seat]?.name} ${mode === 'cast' ? 'cast' : 'played'} ${name} from ${where}: the engine doesn't see what allows it — check that a card does (done by hand)`);
  }

  /** Triggers that are no card's record (ward, storm), waiting with `heldTriggers`. */
  private alsoTriggered: NewItem[] = [];
  /** Something made of several pieces is being done (`gather`): what they trigger is one batch. */
  private gathering = 0;

  /**
   * 603.3b, 117.5: whatever triggers while `f` runs goes on the stack together once it is done: the active player's first,
   * each player ordering all of theirs. Every action with more than one piece (a cast with its costs and targets, a
   * resolution, a step) runs in one; inside another it only adds to that one's batch.
   */
  private gather<T>(f: () => T): T {
    this.gathering++;
    let out: T;
    try { out = f(); } finally { this.gathering--; }
    this.putWaiting();
    return out;
  }

  /** What just triggered waits until a player would receive priority (603.3). The only way in: `putWaiting` is the only way to the stack. */
  private pushTriggers(triggered: Triggered[]) {
    this.heldTriggers.push(...triggered);
    this.putWaiting();
  }

  /**
   * Put what waits on the stack, unless nobody is about to receive priority: something is still being done, a cost being
   * paid, state-based actions held for a spell being announced (704.3), targets still being chosen (601.2c, 603.3d), or a
   * resolution waiting for an answer (608.2).
   */
  putWaiting() {
    if (this.gathering || this.paying || this.holdSba || this.snap.sbaHeld || this.snap.pending?.kind === 'targets' || this.snap.pending?.kind === 'resolve') return;
    if (!this.heldTriggers.length && !this.alsoTriggered.length) return;
    // (800.4a: not those of a player who left meanwhile.)
    const here = (seat: SeatId) => !this.table.players[seat]?.lost;
    const removed = this.putOnStack(this.heldTriggers.splice(0).filter((t) => here(t.controller)), this.alsoTriggered.splice(0).filter((i) => here(i.controller)));
    // 704.3: one that never got there (no mode, no target) may have been all a finished Saga waited for.
    if (removed && !this.snap.pending) this.gather(() => this.checkState());
  }

  /** One batch of triggers on the stack (603.3b-d). Returns whether some were removed instead. Called by `putWaiting` only. */
  private putOnStack(triggered: Triggered[], others: NewItem[]): boolean {
    const found = triggered.length;
    // 603.3c: a modal trigger none of whose modes can be chosen is removed: it never goes on the stack.
    triggered = triggered.filter((t) => {
      const ab = t.behaviour.faces[t.face]?.abilities[t.index];
      const modal = ab?.kind === 'triggered' ? ab.effects.find((e) => e.kind === 'choose_modes') : undefined;
      if (!modal || modal.kind !== 'choose_modes' || modal.min <= 0) return true;
      const unavailable = this.unavailableModes(t.behaviour, t.face, t.index, t.sourceIid, t.controller, modal.modes.length, undefined, t.context);
      if (roomFor(modal, unavailable) >= modal.min) return true;
      this.note(`${t.behaviour.name}: ${this.noModesWhy(unavailable)}, so the trigger is removed and does nothing (700.2b, 603.3c)`);
      return false;
    });
    if (!triggered.length && !others.length) return found > 0;
    // 104.4b: the engine doesn't judge loops; when the same one or two triggers have resolved LOOP_SEEN times running with
    // no spell or other ability between and trigger again, the table is told what the rule says (a note, never a result).
    // Not when the stack was only being emptied: something that resolved was already waiting under the first of them.
    const past = this.stack.history.slice(-LOOP_SEEN);
    const age = (h: (typeof past)[number]) => Number(h.item.id.slice(1));
    if (past.length === LOOP_SEEN && past.every((h) => age(h) >= age(past[0])) && past.every((h) => h.item.kind === 'triggered' && h.item.source.iid && h.item.ability)) {
      const keys = new Set(past.map((h) => `${h.item.source.iid}|${h.item.ability!.face}|${h.item.ability!.index}`));
      if (keys.size <= 2 && triggered.some((t) => keys.has(`${t.sourceIid}|${t.face}|${t.index}`))) this.note(`This may be a loop: the same ${keys.size === 1 ? 'trigger has' : 'two triggers have'} resolved ${LOOP_SEEN} times in a row with nothing else between. A loop that ends the game (someone loses) goes on until it does. The game is a draw only if the loop would never end by itself and nobody can stop it (104.4b): then agree on it and end the game by hand; if a player can stop it, they say after how many times`);
    }
    // (An "if" the engine couldn't judge is asked of the controller as the trigger resolves, 603.4: no note for it here.)
    this.note(...triggered.flatMap((t) => t.caveats.filter((c) => !c.startsWith('only if:')).map((c) => `${t.behaviour.name}: ${c}`)));
    const before = new Set(this.stack.items.map((i) => i.id));
    // 603.3c: a modal trigger's modes are chosen as it's put on the stack.
    const modesOf = (t: Triggered): number[] | undefined => {
      const ab = t.behaviour.faces[t.face]?.abilities[t.index];
      const modal = ab?.kind === 'triggered' ? ab.effects.find((e) => e.kind === 'choose_modes') : undefined;
      if (!modal || modal.kind !== 'choose_modes') return undefined;
      const own = t.sourceIid ? this.table.cards[t.sourceIid] : undefined, def = own ? this.table.defs[own.copyOf ?? own.defId] : undefined;
      const options = modeWords(def?.faces?.[t.face]?.oracleText ?? def?.oracleText, modal.modes);
      // 700.2a: a mode with no legal target can't be chosen (shown greyed, with why).
      const unavailable = this.unavailableModes(t.behaviour, t.face, t.index, t.sourceIid, t.controller, modal.modes.length, undefined, t.context);
      const free = roomFor(modal, unavailable);
      // 603.3c: "choose up to one" with no mode that can be chosen: nobody is asked, and it is removed.
      if (free < modal.min || !free) {
        // 700.2b, 603.3c: no mode chosen (simultaneous triggers of one Galadriel past the third): removed, below.
        this.note(`${t.behaviour.name}: ${this.noModesWhy(unavailable)}, so the trigger is removed and does nothing (700.2b, 603.3c)`);
        unable.add(t);
        return [];
      }
      const a = this.choose1({ kind: 'choose_modes', seat: t.controller, options, min: modal.min, max: modal.max, text: `${this.table.players[t.controller]?.name}: choose ${modal.min === modal.max ? modal.min : `${modal.min} to ${modal.max}`} for ${t.behaviour.name}'s trigger`, ask: askKey(modal.min === modal.max ? 'modesTrigger' : 'modesRangeTrigger', { n: modal.min, max: modal.max, card: t.behaviour.name }), ...(Object.keys(unavailable).length ? { unavailable } : {}), ...(modal.repeat ? { repeat: true as const } : {}) }) as string[];
      const picked = onceEach(modal, a.map(Number).filter((n) => n >= 0 && n < modal.modes.length && !unavailable[String(n)]));
      // 700.2b: each of several simultaneous triggers of one permanent chooses in turn; the next sees these as used.
      this.rememberModes(t.behaviour, t.face, t.index, t.sourceIid, picked, options);
      if (picked.length) dilemmas.push(faceDilemma(t.controller));
      // 603.3c: "choose up to one" answered with none: the ability is removed from the stack, so nobody can respond to it.
      else { this.note(`${t.behaviour.name}: no mode was chosen, so the trigger is removed (603.3c)`); unable.add(t); }
      return picked;
    };
    /** Those that can't go on the stack: no mode or no player to choose (603.3c-d). */
    const unable = new Set<Triggered>();
    /** 700.17: players who chose modes as their triggers went on the stack; what hears it goes above those. */
    const dilemmas: GameEvent[] = [];
    // Object targets are left unset here: they're asked once the trigger is on the stack (603.3d).
    // "Target player" may be you; "target opponent" may not (115.1).
    const anyPlayer = (t: Triggered, slot: TargetSlot) => {
      const ab = t.behaviour.faces[t.face]?.abilities[t.index];
      const eff = ab && 'effects' in ab ? (ab.effects as unknown[])[slot.effectIndex] : undefined;
      return !JSON.stringify(eff ?? {}).includes('target_opponent');
    };
    // 603.3b / 101.4: player targets are chosen in APNAP order too (the active player's first), never by where a trigger was found.
    const order = apnap(this.stack);
    triggered = [...triggered].sort((x, y) => order.indexOf(x.controller) - order.indexOf(y.controller));
    const trigOf = (t: Triggered): AskData['trig'] => {
      const ab = t.behaviour.faces[t.face]?.abilities[t.index];
      const effects = ab?.kind === 'triggered' ? ab.effects : [];
      const like = triggered.filter((x) => x.controller === t.controller && x.behaviour.name === t.behaviour.name && x.index === t.index && x.face === t.face);
      const iid = t.context?.iid;
      // ("That much damage": the numbers that can't change any more, said as numbers. The others are worked out as it resolves.)
      const env = { settled: true, table: this.table, overlay: this.snap.overlay, controller: t.controller, sourceIid: t.sourceIid ?? null, ...(t.context ? { context: t.context } : {}), memory: this.snap.overlay.memory, infoOf: charsFor(this.view, this.behaviourOf) };
      const known = effects.map((e, k) => withKnownAmounts(e, { ...env, before: effects.slice(0, k) }));
      return { does: { en: triggerDoes(known, (e) => e, (t.context?.iids?.length ?? 0) > 1, thatOne(this.table, t.context, t.sourceIid, charsFor(this.view, this.behaviourOf))), effects: known, ...((t.context?.iids?.length ?? 0) > 1 ? { it: '@each' } : {}) }, ...(iid && this.table.cards[iid] ? { about: publicName(this.table, iid) } : {}), n: like.indexOf(t) + 1, of: like.length };
    };
    // (What it does stands under the question, `trig`; the question itself says it where a number has been worked out that the card leaves open.)
    const saidFor = (t: Triggered) => {
      const ab = t.behaviour.faces[t.face]?.abilities[t.index], does = trigOf(t)?.does;
      return does?.en && ab?.kind === 'triggered' && JSON.stringify(does.effects) !== JSON.stringify(ab.effects) ? ` (${does.en})` : '';
    };
    const players = (t: Triggered, slot: TargetSlot) => this.choosePlayer(t.controller, `${t.behaviour.name}: ${slot.max > 1 ? `which ${anyPlayer(t, slot) ? 'players' : 'opponents'} (${slot.min === slot.max ? '' : 'up to '}${slot.max})?` : anyPlayer(t, slot) ? 'which player?' : 'which opponent?'}${saidFor(t)}`, anyPlayer(t, slot), t.sourceIid, slot.min, slot.max, askKey(`which${anyPlayer(t, slot) ? 'Player' : 'Opponent'}${slot.max > 1 ? (slot.min === slot.max ? 'sN' : 's') : ''}`, { card: t.behaviour.name, max: slot.max }), () => trigOf(t));
    const built = triggerItems(triggered, (t, slot) => {
      if (slot.kind !== 'player') return undefined;
      const chosen = players(t, slot);
      // 603.3d: a required player target with nobody to choose (hexproof, 702.11c): the trigger is removed, like one with no object to target.
      if (!chosen.length && slot.min > 0 && !unable.has(t)) { unable.add(t); this.note(`${t.behaviour.name}: no legal target, so the trigger is removed (603.3d)`); }
      return chosen;
    }, modesOf);
    const items = [...built.filter((_, k) => !unable.has(triggered[k])), ...others];
    if (!items.length) return true;
    this.stack = applyStack(this.stack, { type: 'trigger', items });
    // 603.3b: in APNAP order, each player puts their own simultaneous triggers on the stack in the order they choose.
    for (const seat of [...this.stack.mustOrder]) {
      const mine = this.stack.pendingTriggers.filter((x) => x.controller === seat);
      let ids = mine.map((x) => x.id);
      // Each names its source and says what it does (with the numbers known now), and what set it off when that
      // isn't its own source ("Terror of the Peaks (trigger) — deal 7 damage to any target (Kogla)").
      const withNumbers = (x: StackItem, settled = false): string => {
        const env = { settled, table: this.table, overlay: this.snap.overlay, controller: x.controller, sourceIid: x.source.iid, ...(x.context ? { context: x.context } : {}), memory: this.snap.overlay.memory, infoOf: charsFor(this.view, this.behaviourOf) };
        return triggerDoes(x.effects, (e) => withKnownAmounts(e, { ...env, before: x.effects.slice(0, Math.max(0, x.effects.indexOf(e))) }), (x.context?.iids?.length ?? 0) > 1, thatOne(this.table, x.context, x.source.iid, charsFor(this.view, this.behaviourOf)));
      };
      // ("That player" is part of what it does too: two players dealt damage at once are two different triggers.)
      const itsPlayer = (x: StackItem) => (x.context?.player !== undefined && /"(that_player|defending_player)"/.test(JSON.stringify([x.effects, x.condition ?? null])) ? this.table.players[x.context.player]?.name ?? 'the goldfish' : '');
      const label = (x: StackItem) => {
        // (A ward's own words say it all.)
        const said = / — ward \(/.test(x.text) && !x.ability ? '' : withNumbers(x);
        // (608.2h: a number read off the table is worked out as it resolves, and the order chosen here can change it.)
        const does = said && said !== withNumbers(x, true) ? `${said} (the number as it is now: it is worked out as this resolves)` : said;
        const iid = x.context?.iid;
        // (Targets already chosen tell two of the same ability apart: "exile target player's graveyard → Beto".)
        const at = Object.values(x.targets).flat().map((t) => ('seat' in t ? this.table.players[t.seat]?.name ?? '' : 'stackId' in t ? this.itemOf(t.stackId)?.source.name ?? '' : publicName(this.table, t.iid))).filter(Boolean);
        const about = iid && iid !== x.source.iid && this.table.cards[iid] ? publicName(this.table, iid) : '';
        return `${x.text.replace(x.source.name, () => sourceName(this.table, x.source))}${does ? ` — ${x.optional && !/^you may /.test(does) ? 'you may ' : ''}${does}` : ''}${about || itsPlayer(x) ? ` (${[about, itsPlayer(x)].filter(Boolean).join(', ')})` : ''}${at.length ? ` → ${at.join(', ')}` : ''}`;
      };
      // Identical triggers (they do the same, from the same kind of card, with the same targets; two instances of cascade
      // or prowess too): any order is the same, so don't ask. Two different abilities of one permanent have the same
      // words ("X (trigger)") and are not identical (603.3b).
      // One ability that triggered for several cards and does something with or by each ("put that card onto the battlefield",
      // "it deals 1 damage"), or with different numbers: those are not the same, so which goes first is a choice too.
      // ("That creature's controller" is a player too: three creatures of three players are three different triggers.)
      const whose = (x: StackItem) => { const c = x.context?.iid ? this.table.cards[x.context.iid] : undefined, l = x.context?.lki, said = JSON.stringify(x.effects); return `${said.includes('"its_controller"') ? l?.controller ?? c?.controller : ''}/${said.includes('"its_owner"') ? l?.owner ?? c?.owner : ''}`; };
      const itsCard = (x: StackItem) => `${whose(x)}|${itsPlayer(x)}|${x.context?.iid && x.context.iid !== x.source.iid && /"that"/.test(JSON.stringify(x.effects)) ? publicName(this.table, x.context.iid) : ''}|${withNumbers(x)}`;
      if (new Set(mine.map((x) => `${x.text}|${itsCard(x)}|${JSON.stringify([x.effects, x.condition, x.optional, x.targets])}`)).size > 1) {
        const a = this.choose1({ kind: 'order_items', seat, items: mine.map((x) => ({ id: x.id, label: label(x), effects: x.effects, ...(this.pictured(x) ? { iid: x.source.iid! } : {}) })), text: `${this.table.players[seat]?.name}: order your triggers — the first you pick goes on the stack first; the last one goes on top and resolves first`, ask: askKey('orderTriggers') }) as string[];
        if (a.length === ids.length && ids.every((id) => a.includes(id))) ids = a;
      }
      this.stack = applyStack(this.stack, { type: 'order_triggers', seat, ids });
    }
    // "Whenever a creature you control attacking causes a triggered ability of that creature to trigger": what hears it
    // triggers after that ability did, so it goes on the stack above it.
    if (this.hears('ability_triggers')) {
      const chars = charsFor(this.view, this.behaviourOf);
      const own = new Set(triggered.filter((t) => !!t.sourceIid && (t.event.kind === 'attacks' ? t.event.obj.iid === t.sourceIid || t.context.iids?.includes(t.sourceIid)
        // "Whenever this creature and at least three others attack": it attacking is part of what sets it off (603.2).
        : t.event.kind === 'attack_declared' && !!t.event.attackers?.includes(t.sourceIid) && ((x) => x?.kind === 'triggered' && x.event.on === 'attack_declared' && !!x.event.withThis)(t.behaviour.faces[t.face]?.abilities[t.index]))).map((t) => `${t.sourceIid}|${t.face}|${t.index}|${t.context.iid ?? t.context.iids?.join()}`));
      this.fire(this.stack.items.flatMap((i): GameEvent[] => {
        if (before.has(i.id) || i.kind !== 'triggered' || !i.source.iid || !own.has(`${i.source.iid}|${i.ability?.face}|${i.ability?.index}|${i.context?.iid ?? i.context?.iids?.join()}`)) return [];
        const obj = chars(i.source.iid);
        return obj ? [{ kind: 'ability_triggered', seat: i.controller, obj, cause: 'attacks', stackId: i.id }] : [];
      }));
    }
    this.fire(dilemmas);
    // A new trigger with an object target nobody picked yet ("up to one" included): ask its controller.
    this.askNextTargets();
    return triggered.length < found || unable.size > 0;
  }

  /**
   * 601.2c / 603.3d: the next item on the stack with an object target slot nobody chose yet (unset,
   * not "chose none") gets asked. A required target with no legal choice removes a trigger.
   */
  /** The targets still to be chosen are asked again, on the table as it is now (603.3d: a trigger with no legal target left is removed). */
  reaskTargets() {
    if (this.snap.pending?.kind === 'targets') delete this.snap.pending;
    this.askNextTargets();
  }

  /** (What becoming a target sets off waits until every one of them has its targets: nobody gets priority in between, 603.3b.) */
  askNextTargets() { this.gather(() => this.askTargetsInTurn()); }
  private askTargetsInTurn() {
    // Bottom up (603.3b with 603.3d): a batch of triggers goes on the stack in APNAP order, each player's in the
    // order they chose, and each one's targets are chosen as it goes there: the active player chooses first.
    for (const was of [...this.stack.items]) {
      if (this.snap.pending) return;
      // Asking (or removing) an earlier one may have taken this one off the stack already.
      const item = this.stack.items.find((i) => i.id === was.id);
      if (!item) continue;
      const slot = targetSlots(item.effects).find((s) => s.kind !== 'player' && item.targets[s.slot] === undefined);
      if (slot) { this.askTargets(item.id, slot); if (this.snap.pending) return; }
      const now = this.stack.items.find((i) => i.id === was.id);
      if (now) this.announceDivision(now);
    }
  }

  /** What an amount or a condition of an item not resolving yet is judged with (its X, how it was cast, what set it off). */
  private itemEnv(item: Pick<StackItem, 'controller' | 'source' | 'context' | 'cast'>) {
    return { table: this.table, overlay: this.snap.overlay, controller: item.controller, sourceIid: item.source.iid, ...(item.context ? { context: item.context } : {}), memory: this.snap.overlay.memory, infoOf: charsFor(this.view, this.behaviourOf), ...(item.cast ? { cast: item.cast } : {}) };
  }

  /** The total a slot's targets share out (601.2d) and what it is, or null when nothing is divided there or the engine can't work it out. */
  private dividedTotal(item: Pick<StackItem, 'controller' | 'source' | 'context' | 'cast' | 'effects'>, slot: TargetSlot): { total: number; what: string } | null {
    const env = this.itemEnv(item);
    const part = dividedPart(item.effects[slot.effectIndex], (c) => evalCondition(c, env));
    const total = part ? evalAmount(part.amount, env) : null;
    return part && total !== null ? { total, what: part.what } : null;
  }

  /**
   * 601.2d, 603.3d: once the targets are chosen, its controller announces how the damage or counters are divided
   * among them, at least 1 each; kept on the stack item for everyone to see. (One target takes it all; a total the
   * engine can't work out yet is divided as it resolves.)
   */
  private announceDivision(item: StackItem) {
    if (this.snap.pending) return;
    for (const slot of targetSlots(item.effects)) {
      const ts = item.targets[slot.slot];
      if (!ts || ts.length < 2 || item.division?.[slot.slot]) continue;
      const d = this.dividedTotal(item, slot);
      if (!d || d.total < ts.length) continue;
      const parts = ts.map((t) => ({ id: targetKey(t), label: 'seat' in t ? (t.seat === GOLDFISH ? 'the goldfish' : this.table.players[t.seat]?.name ?? 'a player') : 'iid' in t ? publicName(this.table, t.iid) : 'a spell' }));
      const n = ts.length;
      const who = this.table.players[item.controller]?.name;
      const shares = d.total === n ? ts.map(() => 1)
        : (this.choose({ kind: 'divide', seat: item.controller, total: d.total, least: 1, parts, preset: ts.map((_, k) => Math.floor(d.total / n) + (k < d.total % n ? 1 : 0)), text: `${who}: ${item.source.name} — divide ${d.total} ${d.what} among its targets (at least 1 each, 601.2d)`, ask: askKey('divideTargets', { card: item.source.name, total: d.total, what: thingsOf(d.what) }) }) as number[]).map((x) => Math.floor(Number(x) || 0));
      if (shares.length !== n || shares.some((x) => x < 1) || shares.reduce((a, b) => a + b, 0) !== d.total) throw new Error(`${item.source.name}: divide all ${d.total}, at least 1 for each target (601.2d)`);
      this.stack = applyStack(this.stack, { type: 'divide', id: item.id, division: { [slot.slot]: shares } });
      this.note(`${item.source.name}: ${who} divides ${d.total} ${d.what}: ${parts.map((p, k) => `${shares[k]} to ${p.label}`).join(', ')}`);
    }
  }

  /** A slot with the number of targets it allows now: "up to X", "X target …, where X is …" (601.2c), and no more than there is damage to divide (601.2d). */
  private sized(item: StackItem, given: TargetSlot): TargetSlot {
    // "up to X target …, where X is …": the number is worked out as the targets are chosen (601.2c).
    let slot = given;
    if (given.spec?.countAmount !== undefined) {
      const env = this.itemEnv(item);
      let n = evalAmount(given.spec.countAmount, env);
      // 601.2c: "… where X is the number of … target player controls": the player this same spell or ability
      // targets, chosen just before; the number is read as these targets are chosen.
      const aimed = Object.values(item.targets).flat().find((t): t is { seat: SeatId } => 'seat' in t);
      if (n === null && aimed && JSON.stringify(given.spec.countAmount).includes('"target_player"')) {
        n = evalAmount(JSON.parse(JSON.stringify(given.spec.countAmount).replace(/"target_player"/g, '"that_player"')) as NonNullable<ObjectSpec['countAmount']>, { ...env, context: { ...(item.context ?? {}), player: aimed.seat } });
      }
      if (n === null) this.note(`${item.source.name}: the engine can't work out how many targets it may have — check the number by hand`);
      else slot = { ...given, max: Math.max(0, n), min: Math.min(given.min, Math.max(0, n)) };
    }
    // "up to X target …", "X target …": the X announced for the spell or ability (601.2b-c), never a default of one.
    if (given.spec?.count === 'X') {
      if (item.cast?.x === undefined) this.note(`${item.source.name}: the engine doesn't know X, so it can't tell how many targets it may have — check the number by hand`);
      else slot = { ...given, max: Math.max(0, item.cast.x), min: given.min === 0 ? 0 : Math.max(0, item.cast.x) };
    }
    const d = slot.max > 1 ? this.dividedTotal(item, slot) : null;
    return d ? { ...slot, max: Math.min(slot.max, Math.max(slot.min, d.total)) } : slot;
  }

  /** The player targets of an item ("target player", "target opponent"), asked when there is a choice; a slot already filled stays. */
  private playerTargets(item: StackItem): Record<string, Target[]> {
    let targets = item.targets;
    // "Target player draws two cards and loses 2 life": one target, named again by each effect.
    // (Two chosen modes each have a target of their own, 700.2d: only inside one of them is it the same player again.)
    const chosen: Record<string, SeatId> = {};
    let many: Target[] | undefined, manyOf: unknown;
    for (const slot of targetSlots(item.effects)) {
      if (slot.kind !== 'player' || targets[slot.slot]?.length) continue;
      const opponentOnly = JSON.stringify(item.effects[slot.effectIndex] ?? {}).includes('target_opponent');
      // "Those opponents" after "choose any number of target opponents": the same players, named again.
      const eff = item.effects[slot.effectIndex] as (Effect & { ofMode?: number }) | undefined, mode = eff?.ofMode;
      // (What becomes of that player: a target chosen blind is no choice. One mode's own effect, else all from here on.)
      // (A number an earlier part of it changes isn't known yet, 608.2c: "put a fuse counter on this, then it deals damage equal to those on it".)
      const parts = (mode !== undefined ? [eff!] : item.effects.slice(slot.effectIndex)).map((e) => withKnownAmounts(e, { ...this.itemEnv(item), before: item.effects.slice(0, item.effects.indexOf(e)) }));
      const does = effectsWords(parts), what = does ? ` — ${does}` : '';
      const aimed = does ? [askKey('aimIs', { what: doing(parts, {}, undefined, does) })] : [];
      if (many && manyOf === mode) { targets = { ...targets, [slot.slot]: many }; continue; }
      const again = chosen[`${opponentOnly ? 'opponent' : 'player'}${mode ?? ''}`];
      if (again !== undefined) { targets = { ...targets, [slot.slot]: [{ seat: again }] }; continue; }
      const everyone = opponentOnly ? opponentsOf(this.table, item.controller) : [item.controller, ...opponentsOf(this.table, item.controller)];
      // 702.11c / 702.18a: a player with hexproof (from an opponent) or shroud isn't a legal target.
      const among = everyone.filter((s) => !this.rules.untargetable({ seat: s }, item.controller) && !this.playerShielded(s, item.controller, item.source.iid));
      if (!among.length && everyone.length && (item.kind === 'spell' || item.kind === 'activated') && item.origin !== 'player') throw new Error(`${item.source.name}: no player it can target — ${ruleUntargetable(this.view, this.behaviourOf, everyone[0], item.controller) ?? 'it has protection, hexproof or shroud'} (601.2c)`);
      // "Choose any number of target opponents": none, one or several, always asked (601.2c).
      if (slot.max > 1) {
        const strive = this.striveOf(item);
        const dearer = strive && item.kind === 'spell' ? `each target after the first costs ${strive} more` : '';
        const a = among.length ? (this.choose({ kind: 'choose_objects', seat: item.controller, among: among.map((s) => `p${s}`), min: slot.min, max: Math.min(slot.max, among.length), none: 'No one', text: `${this.table.players[item.controller]?.name}: ${item.source.name}, target which ${opponentOnly ? 'opponents' : 'players'}? (${slot.min === slot.max ? `exactly ${slot.min}` : 'any number'})${what}${dearer ? ` (${dearer})` : ''}`, ask: slot.min === slot.max ? askKey(opponentOnly ? 'targetOpponentsN' : 'targetPlayersN', { name: item.source.name, n: slot.min }) : askKey(opponentOnly ? 'targetOpponents' : 'targetPlayers', { name: item.source.name, more: { said: dearer ? [...aimed, askKey('aimGroup', { group: { said: [askKey('striveEach', { cost: strive! })], sep: '' } })] : aimed } }) }) as string[]) : [];
        const seats = [...new Set(a.map((x) => Number(String(x).slice(1))).filter((n) => among.includes(n)))];
        many = seats.map((s) => ({ seat: s })); manyOf = mode;
        targets = { ...targets, [slot.slot]: many };
        // Strive (601.2f): it costs more for each target beyond the first; paid from the floating mana.
        if (strive && seats.length > 1 && item.kind === 'spell') {
          this.payStrive(item, strive, seats.length);
        }
        continue;
      }
      let seat = among[0];
      if (among.length > 1) {
        const a = this.choose({ kind: 'choose_objects', seat: item.controller, among: among.map((s) => `p${s}`), min: 1, max: 1, text: `${this.table.players[item.controller]?.name}: ${item.source.name}, target which player?${what}`, ask: askKey('targetPlayer', { name: item.source.name, more: { said: aimed } }) }) as string[];
        const n = Number((a[0] ?? '').slice(1));
        if (among.includes(n)) seat = n;
      }
      if (seat !== undefined) { targets = { ...targets, [slot.slot]: [{ seat }] }; chosen[`${opponentOnly ? 'opponent' : 'player'}${mode ?? ''}`] = seat; }
    }
    return targets;
  }

  /**
   * 601.2c: the targets of an item just put on the stack. Player targets first ("target player":
   * you or an opponent, the goldfish at a solo table; "target opponent"), asked when there's a
   * choice; then the first object target nobody picked yet (asked with the board).
   */
  chooseTargets(itemId: string) { this.gather(() => this.chooseTargetsNow(itemId)); }
  private chooseTargetsNow(itemId: string) {
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!item) return;
    const targets = this.playerTargets(item);
    if (targets !== item.targets) {
      this.stack = applyStack(this.stack, { type: 'fix_targets', own: true, seat: item.controller, id: item.id, targets, reason: 'targets chosen' });
      this.targeted(item.id, Object.entries(targets).flatMap(([k, v]) => (item.targets[k]?.length ? [] : v)), item.targets);
    }
    if (this.snap.pending) return;
    const now = this.stack.items.find((i) => i.id === itemId)!;
    void now;
    this.askNextTargets();
  }

  /** Can't `by`'s spell or ability from this source target the player (protection, hexproof, shroud: rules/engine/protection.ts)? */
  private playerShielded(seat: SeatId, by: SeatId, sourceIid?: string | null): boolean {
    if (seat === GOLDFISH || !this.table.players[seat]) return false;
    const o = sourceIid ? charsFor(this.view, this.behaviourOf)(sourceIid) ?? objInfo(this.table, sourceIid) : null;
    return playerUntargetable(this.view, this.behaviourOf, seat, by, o ? { colors: o.colors ?? [], typeLine: o.typeLine, controller: by } : null) !== null;
  }

  /** "Target opponent / player" on a trigger: the only opponent without asking, else the controller picks. */
  private choosePlayer(controller: SeatId, text: string, includeSelf = false, sourceIid?: string | null, min = 1, max = 1, ask?: Ask, trigOf?: () => AskData['trig']): Target[] {
    const opps = [...(includeSelf ? [controller] : []), ...opponentsOf(this.table, controller)].filter((s) => !this.playerShielded(s, controller, sourceIid) && !this.rules.untargetable({ seat: s }, controller));
    // "Up to two target players" / "any number of target opponents" on a trigger: that many, chosen together (601.2c).
    if (max > 1 || min === 0) {
      if (!opps.length) return [];
      const a = this.choose1({ kind: 'choose_objects', seat: controller, among: opps.map((s) => `p${s}`), min: Math.min(min, opps.length), max: Math.min(max, opps.length), text: `${this.table.players[controller]?.name} — ${text}`, ask, ...(trigOf ? { trig: trigOf() } : {}) }) as string[];
      return [...new Set(a.map((x) => Number(x.slice(1))))].filter((s) => opps.includes(s)).slice(0, max).map((seat) => ({ seat }));
    }
    if (opps.length <= 1) return opps.map((seat) => ({ seat }));
    const a = this.choose1({ kind: 'choose_objects', seat: controller, among: opps.map((s) => `p${s}`), min: 1, max: 1, text: `${this.table.players[controller]?.name} — ${text}`, ask, ...(trigOf ? { trig: trigOf() } : {}) }) as string[];
    const seat = Number((a[0] ?? `p${opps[0]}`).slice(1));
    return [{ seat: opps.includes(seat) ? seat : opps[0] }];
  }

  /**
   * Candidates for a target slot, as answer ids: permanents on the battlefield (or cards in the zone
   * it names) by card id; players as `p<seat>` ("any target", 115.4); spells and abilities on the
   * stack by stack item id ("counter target spell", 115.1). Only legal ones (hexproof, shroud, the words).
   */
  candidates(itemId: string, slot: TargetSlot): string[] {
    const item = this.stack.items.find((i) => i.id === itemId);
    return item ? this.candidatesFor(item, slot) : [];
  }

  private candidatesFor(item: StackItem, slot: TargetSlot): string[] {
    // 115.3: "another target" / "any other target" names a different target from the ones the same spell or ability already has.
    const other = slot.kind === 'object' && (slot.spec?.quantifier === 'another_target' || slot.spec?.quantifier === 'up_to_another_target');
    const taken = other ? new Set(Object.entries(item.targets).flatMap(([k, ts]) => (k === slot.slot ? [] : ts.map((t) => ('seat' in t ? `p${t.seat}` : 'iid' in t ? t.iid : t.stackId))))) : null;
    return taken?.size ? this.candidatesOf(item, slot).filter((x) => !taken.has(x)) : this.candidatesOf(item, slot);
  }

  /** The spell or ability resolving while the ones it casts are cast (608.2g). */
  private within: string | undefined;
  /** An item by its id, on the stack or gone from it. */
  private itemOf(id: string | undefined): StackItem | undefined { return id ? this.stack.items.find((i) => i.id === id) ?? this.stack.history.find((h) => h.item.id === id)?.item : undefined; }
  /** Candidates for a slot of an item, on the stack or not yet (a mode being weighed). */
  private candidatesOf(item: StackItem, slot: TargetSlot): string[] {
    const live = liveSeats(this.table);
    // 608.2n: what is resolving leaves the stack as the last part of its resolution, so a spell cast meanwhile can target it
    // (it will be gone by the time that spell resolves, 608.2b). Only as its targets are first chosen.
    const under = !(slot.slot in item.targets) ? this.itemOf(item.within ?? this.within) : undefined;
    // 601.2c, 603.3b, 603.3d: its targets are first chosen as it is put on the stack, one item after another: what is above it isn't there yet.
    const at = slot.slot in item.targets ? -1 : this.stack.items.findIndex((i) => i.id === item.id), there = at < 0 ? this.stack.items : this.stack.items.slice(0, at + 1);
    const items = under && !there.some((i) => i.id === under.id) ? [...there, under] : there;
    const onStack = items.map((i) => i.id);
    if (slot.kind === 'object' && slot.spec && ['spell', 'spell_or_ability', 'ability'].includes(slot.spec.noun ?? '')) {
      return items.filter((it) => it.id !== item.id && stackItemFits(this.table, it, slot.spec!, item.controller, charsFor(this.view, this.behaviourOf)) && targetLegal(this.table, item, slot, { stackId: it.id }, live, onStack)).map((it) => it.id);
    }
    const zone = slot.spec?.zone ?? 'battlefield';
    const pool = this.table.players.flatMap((p) => p.zones[zone as 'battlefield'] ?? []);
    const chars = charsFor(this.view, this.behaviourOf);
    // A part of the words the engine can't check leaves the object in, and says so (the chooser judges it).
    const unsure = (why: string) => this.note(`${item.source.name}: the engine can't check ${why} — check by hand that your choice fits`);
    const rules = this.rules;
    // 702.16b, 702.11b, 702.18a: a player with protection, hexproof or shroud can't be the target.
    const playerShield = (seat: SeatId, by: SeatId, src: Parameters<typeof playerUntargetable>[4]) => (seat === GOLDFISH ? null : playerUntargetable(this.view, this.behaviourOf, seat, by, src));
    const objects = pool.filter((iid) => targetLegal(this.table, item, slot, { iid }, live, onStack, { overlay: this.snap.overlay, charsOf: chars, playerShield, rules, unsure }));
    // "Target creature or spell" (115.1): the spells on the stack that fit the "spell" alternative, with the permanents.
    const alts = slot.kind === 'object' ? stackAlts(slot.spec) : [];
    // 601.2c, 602.2b: "two target creatures that share a creature type": one that shares no type with enough others is
    // never a legal choice; with no such group at all there is no legal target.
    if (slot.spec?.shareCreatureType && slot.min > 1) {
      const types = new Map(objects.map((x) => { const o = (zone === 'battlefield' ? chars(x) : null) ?? objInfo(this.table, x); return [x, o ? creatureTypes(o) : []] as const; }));
      const having = (t: string) => objects.filter((x) => types.get(x)!.includes(t) || types.get(x)!.includes('*')).length;
      const every = objects.filter((x) => types.get(x)!.includes('*')).length;
      const kept = objects.filter((x) => types.get(x)!.some((t) => (t === '*' ? every >= slot.min || [...types.values()].flat().some((u) => u !== '*' && having(u) >= slot.min) : having(t) >= slot.min)));
      objects.splice(0, objects.length, ...kept);
    }
    // "Two target creatures controlled by the same opponent": one whose controller has too few others is never a legal choice.
    if (slot.spec?.sameController && slot.min > 1) {
      const of = (x: string) => this.table.cards[x].controller;
      objects.splice(0, objects.length, ...objects.filter((x) => objects.filter((y) => of(y) === of(x)).length >= slot.min));
    }
    if (alts.length) objects.push(...items.filter((it) => it.id !== item.id && alts.some((a) => stackItemFits(this.table, it, a, item.controller, chars)) && targetLegal(this.table, item, slot, { stackId: it.id }, live, onStack)).map((it) => it.id));
    if (slot.kind === 'object' && slot.spec?.orPlayer) {
      const seats = [...live, ...(this.table.players.length === 1 ? [GOLDFISH] : [])].filter((s) => orPlayerCovers(slot.spec!.orPlayer, s, item.controller) && (s === GOLDFISH || targetLegal(this.table, item, slot, { seat: s }, live, onStack, { overlay: this.snap.overlay, charsOf: chars, playerShield, rules })));
      return [...seats.map((s) => `p${s}`), ...objects];
    }
    if (slot.kind !== 'any') return objects;
    // "Any target": players too (the goldfish at a solo table).
    const seats = [...live, ...(this.table.players.length === 1 ? [GOLDFISH] : [])].filter((s) => s === GOLDFISH || targetLegal(this.table, item, slot, { seat: s }, live, onStack, { overlay: this.snap.overlay, charsOf: chars, playerShield, rules }));
    return [...seats.map((s) => `p${s}`), ...objects];
  }

  /**
   * Ward (702.21a): a permanent with ward that an opponent's spell or ability targets counters it
   * unless that player pays the ward cost. Each ward ability is a trigger of its own on the stack
   * above the item, controlled by the permanent's controller: players may respond, and as it resolves
   * the targeting player pays or the item is countered (the permanent leaving meanwhile changes
   * nothing; an item that can't be countered stays, 101.2).
   */
  private ward(item: StackItem, targetIds: string[]): NewItem[] {
    const out: NewItem[] = [];
    const chars = charsFor(this.view, this.behaviourOf);
    for (const iid of new Set(targetIds)) {
      const c = this.table.cards[iid];
      if (!c || c.controller === item.controller || !this.table.players.some((p) => p.zones.battlefield.includes(iid))) continue;
      const name = nameOfCard(this.table, iid);
      const who = this.table.players[item.controller]?.name;
      const obj = chars(iid), wards = wardsOf(this.table, this.behaviourOf, iid, obj?.keywords ?? []);
      if (!obj || !wards.length) continue;
      // 603.2d: ward is a triggered ability of its permanent: "triggers an additional time" covers it.
      const { times, stopped } = timesOnBoard(this.view, this.behaviourOf, { kind: 'targeted', obj, by: item.kind === 'spell' ? 'spell' : 'ability', bySeat: item.controller, stackId: item.id }, iid, c.controller);
      if (stopped) this.note(stopped);
      for (const w of wards.flatMap((x) => Array.from({ length: times }, () => x))) {
        // A cost the engine can't take itself ("ward {X}, where X is …"): the player says whether it was paid.
        const costs: Cost[] = w.costs ?? [{ kind: 'unparsed', text: w.words }];
        out.push({
          kind: 'triggered', controller: c.controller, source: { iid, oracleId: null, name }, ability: null,
          effects: [{ kind: 'unless_pays', who: 'that_player', costs, effects: [{ kind: 'counter_spell', what: { quantifier: 'that' } }] } as Effect],
          targets: {}, text: toYou(`${name} — ward (${w.words}): ${who} pays or ${item.source.name} is countered`), origin: 'engine',
          context: { player: item.controller, stackId: item.id },
        });
      }
    }
    return out;
  }

  /**
   * Ninjutsu (702.49a): an activated ability of the card in your hand (702.49d: or command zone). Its costs are
   * paid as it is activated: the mana, revealing the card (it stays revealed while the ability is on the stack,
   * 702.49b) and returning an unblocked attacker you control to its owner's hand. The ability then waits on the
   * stack like any other (players may respond); as it resolves, the card, if it is still there, is put onto the
   * battlefield tapped and attacking what the returned creature attacked (702.49c; `resolveTop`). The Ninja was
   * never declared as an attacker: no "whenever … attacks" triggers (508.3a, 508.4).
   */
  private ninjutsu(seat: SeatId, iid: string, costs: Cost[], b: CardBehaviour, face: number, index: number, pay?: Payment) {
    const name = b.name;
    const from = this.table.players[seat].zones.hand.includes(iid) ? 'hand' as const : this.table.players[seat].zones.command.includes(iid) ? 'command' as const : null;
    if (!from) throw new Error(`${name}: ninjutsu is activated from your hand (702.49a)`);
    const combat = this.snap.overlay.combat;
    const unblocked = (combat?.attackers ?? []).filter((a) => !a.blocked && this.table.cards[a.iid]?.controller === seat && this.zoneOf(a.iid) === 'battlefield' && this.ledger.free(a.iid, 'give'));
    if (!combat || !unblocked.length) throw new Error(`${name}: you need an unblocked attacker to return (702.49a)`);
    const who = this.table.players[seat]?.name;
    const seatName = (s: SeatId) => (s === GOLDFISH ? 'the goldfish' : this.table.players[s]?.name ?? `Seat ${s + 1}`);
    const aim = (a: { defender: SeatId; planeswalker?: string }) => (a.planeswalker ? nameOfCard(this.table, a.planeswalker) : seatName(a.defender));
    let back = unblocked[0].iid;
    if (unblocked.length > 1) {
      const a = this.choose({ kind: 'choose_objects', seat, among: unblocked.map((x) => x.iid), min: 1, max: 1, text: `${who}: ninjutsu for ${name} — return which unblocked attacker to your hand? ${name} will attack what that creature attacked (702.49a)`, ask: askKey('ninjutsu', { card: name }) }) as string[];
      const pick = unblocked.find((x) => x.iid === a?.[0]);
      if (!pick) throw new Error(`${name}: choose one of your unblocked attackers to return (702.49a)`);
      back = pick.iid;
    }
    const was = unblocked.find((a) => a.iid === back)!;
    const returned = nameOfCard(this.table, back);
    const item: NewItem = {
      ...stackItemFrom({ behaviour: b, face, index, sourceIid: iid, controller: seat }),
      effects: [],
      text: `${name} — ninjutsu: enters tapped and attacking ${aim(was)} (returned ${returned})`,
      context: { player: was.defender },
      ninjutsu: { from, defender: was.defender, ...(was.planeswalker ? { planeswalker: was.planeswalker } : {}), returned },
    };
    // 602.2a-b: on the stack first, then the costs (a creature returned to its owner's hand is a cost: if the
    // ability is countered, it stays there).
    this.stack = applyStack(this.stack, { type: 'push', seat, item });
    // 601.2f, 602.2b: with what other permanents change ("… abilities cost {1} less to activate"), settled before its mana is made.
    const own = b.faces[face].abilities[index], total = own.kind === 'activated' ? activationTotal(this.view, this.behaviourOf, seat, iid, own) : null;
    if (total) this.note(`${name}: ${total.why}: pay ${total.mana}`);
    this.tapSources(seat, pay);
    for (const c of total ? [{ kind: 'mana' as const, mana: total.mana }] : costs) if (c.kind === 'mana') this.payMana(seat, c.mana, manaCostValue(c.mana), `${name} (ninjutsu)`, { self: pay?.self, short: pay?.short });
    this.flushFlex(seat);
    const top = topItem(this.stack);
    const selfInfo = objInfo(this.table, iid);
    const owner = this.table.cards[back].owner;
    const token = this.table.cards[back].isToken;
    this.settleWith([{ type: 'move', seat: owner, iids: [back], to: 'hand' }], []);
    if (top && selfInfo && this.hears('activates')) this.fire([{ kind: 'activated', seat, obj: selfInfo, mana: false, stackId: top.id }]);
    this.note(`${who} activated ninjutsu: ${name} is revealed; ${returned} went back to ${owner === seat ? 'their' : `${seatName(owner)}'s`} hand${token ? ' (a token: it ceases to exist, 704.5d)' : ''}; when the ability resolves, ${name} enters tapped and attacking ${aim(was)} (702.49a)`);
  }

  /**
   * 702.49a / 702.49c: a ninjutsu ability resolving: the card, if it is still where the ability works from, is put
   * onto the battlefield tapped (the move and tap events); `attack` then puts it into combat once it is there.
   */
  private ninjutsuEnters(top: StackItem): { events: TableEvent[]; attack: () => void } | null {
    const nj = top.ninjutsu;
    const src = top.source.iid;
    if (!nj || !src) return null;
    const card = this.table.cards[src];
    const zone = this.zoneOf(src);
    // 702.49d: commander ninjutsu puts the card onto the battlefield from the hand or the command zone, whichever it is
    // in now (activated from the hand, then put into the command zone in response: it still enters).
    const commander = nj.from === 'command' || (!!card && (this.behaviourOf(card.defId)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && a.zone === 'command'));
    const there = !!card && card.owner === top.controller && (zone === 'hand' || (commander && zone === 'command'));
    if (!there) {
      this.note(`${top.source.name}: ninjutsu — the card is no longer in ${commander ? 'the hand or command zone' : 'the hand'}, so nothing enters (702.49a)`);
      return null;
    }
    return {
      events: [{ type: 'move', seat: top.controller, iids: [src], to: 'battlefield', put: true }, { type: 'tap', seat: top.controller, iids: [src], tapped: true, enters: true }],
      attack: () => {
        const now = this.snap.overlay.combat;
        const isCreature = /\bCreature\b/.test(charsFor(this.view, this.behaviourOf)(src)?.typeLine ?? '');
        const pwOk = !nj.planeswalker || (this.zoneOf(nj.planeswalker) === 'battlefield' && attackedSeat(this.table, nj.planeswalker) === nj.defender);
        if (this.zoneOf(src) !== 'battlefield') return;
        // 506.3a: a noncreature never attacks; 508.4a: the player left, or the planeswalker is gone: it enters, not attacking.
        if (!now || now.attackingSeat !== this.table.cards[src].controller || !isCreature || (nj.defender !== GOLDFISH && this.table.players[nj.defender]?.lost) || !pwOk) {
          this.note(`${top.source.name}: ninjutsu — it enters tapped, but it isn't attacking (${!isCreature ? '506.3a' : '508.4a'})`);
          return;
        }
        // 508.4d: it enters unblocked; it was never declared as an attacker (no attack triggers, 508.3a).
        const attackers = [...now.attackers.filter((a) => a.iid !== src), { iid: src, defender: nj.defender, ...(nj.planeswalker ? { planeswalker: nj.planeswalker } : {}), blockedBy: [], blocked: false }];
        this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'combat', combat: { ...now, attackers } }) };
        this.note(`${top.source.name}: ninjutsu — it enters tapped and attacking ${nj.planeswalker ? nameOfCard(this.table, nj.planeswalker) : nj.defender === GOLDFISH ? 'the goldfish' : this.table.players[nj.defender]?.name}, unblocked (702.49c, 508.4d)`);
      },
    };
  }

  /** The rule that keeps this player from casting this card from there, whichever half or face it would be (101.2, 601.3); null when none does. A target it lacks isn't one: an earlier spell can bring it. */
  private castBarred(seat: SeatId, iid: string, zone: ZoneId): string | null {
    const def = this.table.defs[this.table.cards[iid]?.defId];
    if (!def) return null;
    const two = layoutOf(def), forms = castForms(def);
    const whys = (forms.length ? forms.map((f) => f.k) : [0 as const]).map((k) => castVerdict(this.view, this.behaviourOf, seat, iid, zone, forms.length > 1 || k ? castPart(def, two ? { half: k as 0 | 1 } : { face: k }) : undefined).refuse ?? null);
    return whys.every(Boolean) ? whys[0] : null;
  }

  /**
   * Why a card an effect is about to cast as it resolves can't be cast (null when it can): its controller
   * can't cast spells (101.2), or a target it needs has no legal choice (601.2c).
   */
  private uncastableNow(seat: SeatId, iid: string, half?: number, from?: ZoneId): string | null {
    const card = this.table.cards[iid];
    const zone = from ?? this.zoneOf(iid);
    if (!card || !zone) return 'it is no longer there';
    // (709.3b: which half it would be decides whether "can't cast" covers it; with both open, each is asked below.)
    const two = layoutOf(this.table.defs[card.defId]);
    const part = half === undefined ? undefined : castPart(this.table.defs[card.defId], two ? { half: half as 0 | 1 } : { face: half });
    // 712.8b: a modal double-faced card is cast as either face that is a spell: it can be cast when one of them can.
    if (half === undefined && !two && isModalDfc(this.table.defs[card.defId])) {
      const forms = castForms(this.table.defs[card.defId]);
      const whys = forms.filter((f) => f.k === 1 || forms.length > 1).map((f) => this.uncastableNow(seat, iid, f.k, from));
      if (whys.length) return whys.every(Boolean) ? whys[0] : null;
    }
    const barred = two && !part ? {} as { refuse?: string } : castVerdict(this.view, this.behaviourOf, seat, iid, zone as ZoneId, part);
    if (barred.refuse) return barred.refuse;
    const b = this.behaviourOf(card.copyOf ?? card.defId);
    // 709.3: a split or adventurer card is cast as either half: it can be cast when one of them can.
    if (half === undefined && (two === 'split' || two === 'adventure') && b?.faces.length === 2) {
      const first = this.uncastableNow(seat, iid, 0, from);
      return first && this.uncastableNow(seat, iid, 1, from) ? first : null;
    }
    const k = half ?? 0;
    const spell = b?.faces[k]?.abilities.find((a) => a.kind === 'spell');
    const enchant = spell ? null : enchantSpec(b, k);
    const effects: Effect[] = spell?.kind === 'spell' ? spell.effects : enchant ? [{ kind: 'attach', what: { quantifier: 'this' }, to: enchant }] : [];
    // Modes are weighed as it is cast (700.2a).
    if (effects.some((e) => e.kind === 'choose_modes')) return null;
    const def = this.table.defs[card.defId];
    const item = { id: 'weighed', kind: 'spell', controller: seat, source: { iid, oracleId: def?.oracleId ?? null, name: part?.name ?? def?.name ?? '' }, ability: null, effects, targets: {}, text: part?.name ?? def?.name ?? '', origin: 'engine', ...(half === undefined ? {} : { cast: two ? { half } : half ? { face: half } : {} }) } as unknown as StackItem;
    for (const slot of targetSlots(effects)) {
      if (slot.kind === 'player' || slot.min <= 0) continue;
      const n = this.candidatesOf(item, slot).length;
      if (n < slot.min) return n ? `it needs ${slot.min} legal targets and there ${n === 1 ? 'is' : 'are'} only ${n} (601.2c)` : 'no legal target for it (601.2c)';
    }
    return null;
  }

  /**
   * 601.2c / 602.2b: a spell or activated ability that needs a target can't be cast or activated
   * without a legal one for every required target. Checked once, as it's put on the stack (never
   * while a player answers a later target, which would leave them stuck on the question).
   */
  private requireTargets(itemId: string, /** Chosen before it was paid for (601.2c): judged then, and one that paid for it is gone by now. */ judged: string[] = []) {
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!item || (item.kind !== 'spell' && item.kind !== 'activated') || item.origin === 'player') return;
    for (const slot of targetSlots(item.effects)) {
      if (slot.kind === 'player') continue;
      const given = (item.targets[slot.slot] ?? []).map((t) => ('seat' in t ? `p${t.seat}` : 'stackId' in t ? t.stackId : t.iid));
      if (slot.min <= 0 && !given.length) continue;
      const among = this.candidates(itemId, slot);
      // 601.2c / 115.3: targets sent with the action are held to the same rules as an answer: legal ones, no repeats, the right number.
      if (given.length) {
        if (given.some((x) => !among.includes(x) && !judged.includes(x))) throw new Error(`${item.source.name}: that is not a legal target for it (115.1)`);
        if (new Set(given).size !== given.length) throw new Error(`${item.source.name}: the same target can't be chosen twice for one "target" (115.3)`);
        // ("X target cards": the number they had to be when they were chosen; what paid for it may have changed the count since, 601.2c.)
        const size = judged.length && given.every((x) => judged.includes(x)) ? null : this.sized(item, slot);
        if (size && (given.length < Math.min(size.min, among.length) || given.length > size.max)) throw new Error(`${item.source.name}: choose ${size.min === size.max ? size.min : `${size.min} to ${size.max}`} target${size.max === 1 ? '' : 's'} (601.2c)`);
        continue;
      }
      // 601.2c: every "target" needs its number of legal targets ("two target creatures" with one creature can't be cast).
      if (among.length < slot.min) throw new Error(among.length ? `${item.source.name}: it needs ${slot.min} legal targets and there ${among.length === 1 ? 'is' : 'are'} only ${among.length} (601.2c)` : `${item.source.name}: no legal target for it (601.2c)`);
      if (slot.spec?.shareCreatureType && slot.min > 1 && !this.sharingGroup(among, slot.min)) throw new Error(`${item.source.name}: no ${slot.min} of its legal targets share a creature type (601.2c)`);
    }
  }

  /**
   * 601.2c comes before 601.2h (602.2b): targets are chosen before costs are paid. When a cost changes
   * the board (sacrifice, return to hand, exile, discard, mill; or removes loyalty or counters, after which
   * state-based actions would run before a later question, 704.3 / 117.5), the object targets are asked
   * first, on the table as it is before paying: what will be sacrificed may be the target (the spell or
   * ability then finds it gone as it resolves, 608.2b), and a planeswalker its own minus ability takes to 0
   * is still on the battlefield. Returns the targets, with the ones chosen here.
   */
  private targetsFirst(item: NewItem, costs: Cost[], targets: Record<string, Target[]>, /** Something looks at what it targets as it is cast (a cost, a cast trigger): every target is chosen now, players too. */ all = false, /** What pays for it leaves too (a Treasure sacrificed for its mana, 601.2g). */ used = false): Record<string, Target[]> {
    const leaves = (c: Cost): boolean => c.kind === 'sacrifice' || c.kind === 'return_to_hand' || c.kind === 'exile' || c.kind === 'discard' || c.kind === 'mill' || c.kind === 'remove_counters'
      || (c.kind === 'loyalty' && (c.amount === '-X' || (typeof c.amount === 'number' && c.amount < 0))) || (c.kind === 'one_of' && c.options.some((o) => o.some(leaves)));
    if (!all && !used && !costs.some(leaves)) return targets;
    // A cost that can't be paid is refused before anything is asked (601.2h): tried here, its own choices are asked later.
    const real = this.replay;
    for (const c of costs) {
      if (!leaves(c) || c.kind === 'one_of' || !item.source.iid) continue;
      this.replay = [];
      try { this.tryCosts(item.controller, item.source.iid, [c], item.source.name, item.cast?.x); } catch (e) { if (!(e instanceof AskNeeded)) throw e; } finally { this.replay = real; }
    }
    const weighed = { ...item, targets, id: 'weighed' } as unknown as StackItem;
    let out = targets;
    // (Strive is charged as its player targets are chosen, once it is on the stack.)
    const strive = !!this.striveOf(item);
    if (all && !strive) { out = this.playerTargets(weighed); weighed.targets = out; }
    for (const asked of targetSlots(item.effects)) {
      const slot = asked.kind === 'player' || out[asked.slot]?.length ? asked : this.sized(weighed, asked);
      // (Players, and limits on the whole choice, are asked the usual way once it is on the stack.)
      if (slot.kind === 'player' || out[slot.slot]?.length || slot.spec?.totalManaValue || slot.spec?.shareCreatureType || slot.spec?.differentControllers || slot.spec?.sameController || slot.spec?.differentManaValues) {
        if (all && slot.kind !== 'player' && !out[slot.slot]?.length) this.note(`${item.source.name}: its targets are chosen after its cost here — if what it targets changes the cost, settle the difference by hand (601.2f)`);
        continue;
      }
      const among = slot.max === 0 ? [] : this.candidatesFor(weighed, slot);
      if (among.length < slot.min) throw new Error(among.length ? `${item.source.name}: it needs ${slot.min} legal targets and there ${among.length === 1 ? 'is' : 'are'} only ${among.length} (601.2c)` : `${item.source.name}: no legal target for it (601.2c)`);
      if (!among.length) continue;
      const aim = this.targetsFor(weighed, slot);
      const a = (this.choose({ kind: 'choose_objects', seat: item.controller, among, min: slot.min, max: slot.max, text: `${this.table.players[item.controller]?.name}: choose a target for ${sourceName(this.table, item.source)} (before its cost is paid, 601.2c)${aim.text}`, ask: askKey('targetFirst', { card: sourceName(this.table, item.source), for: { said: aim.ask } }), ...(item.effects[slot.effectIndex] ? { aim: { effect: item.effects[slot.effectIndex], slot: slot.slot } } : {}) }) as string[]).map(String);
      if (a.some((x) => !among.includes(x))) throw new Error(`${item.source.name}: that is not a legal target for it (115.1)`);
      if (new Set(a).size !== a.length) throw new Error(`${item.source.name}: the same target can't be chosen twice for one "target" (115.3)`);
      if (a.length < slot.min || a.length > slot.max) throw new Error(`${item.source.name}: choose ${slot.min === slot.max ? slot.min : `${slot.min} to ${slot.max}`} target${slot.max === 1 ? '' : 's'} (601.2c)`);
      out = { ...out, [slot.slot]: a.map((x) => this.targetOf(x)) };
      weighed.targets = out;
    }
    return out;
  }

  /** Does something at the table look at what a spell `seat` casts targets: what it costs (601.2f) or a "whenever … casts a spell that targets …" trigger? */
  private targetsMatter(seat: SeatId, b: CardBehaviour | null | undefined, face: number): boolean {
    const applies = (e: { kind: string; what?: ObjectSpec; who?: string }, by: SeatId) => e.kind === 'cost_change' && !!e.what?.targets && e.what.noun !== 'ability' && (e.who === 'any' || (e.who === 'opponent' ? by !== seat : by === seat));
    return liveStatics(this.view, this.behaviourOf).some((s) => applies(s.effect as never, s.controller))
      || !!b?.faces[face]?.abilities.some((a) => a.kind === 'static' && a.effect.kind === 'cost_change' && a.effect.condition !== undefined && JSON.stringify(a.effect.condition).includes('"targets"'))
      || grantedListeners(this.view, this.behaviourOf, listenersOf(this.table, this.behaviourOf)).some((l) => l.behaviour?.faces[l.face ?? 0]?.abilities.some((a) => a.kind === 'triggered' && a.event.on === 'cast' && !!a.event.what.targets));
  }

  /** The targets of a spell being cast, for what looks at them. */
  private spellTargets(targets: Record<string, Target[]>): SpellTarget[] {
    const chars = charsFor(this.view, this.behaviourOf);
    return Object.values(targets).flat().flatMap((t): SpellTarget[] => {
      if ('seat' in t) return [{ seat: t.seat }];
      if ('iid' in t) { const permanent = this.zoneOf(t.iid) === 'battlefield'; const obj = (permanent ? chars(t.iid) : null) ?? objInfo(this.table, t.iid); return obj ? [{ obj, permanent }] : []; }
      const it = this.stack.items.find((i) => i.id === t.stackId);
      if (!it) return [];
      const card = it.source.iid ? objInfo(this.table, it.source.iid) : null;
      return [{ onStack: it.kind === 'spell' ? 'spell' : 'ability', obj: { ...(card ?? { typeLine: '' }), controller: it.controller, targets: this.spellTargets(it.targets) } }];
    });
  }

  /** An answer id back to a target: `p<seat>` a player, a stack item id, else a card. */
  private targetOf(id: string): Target {
    if (/^p-?\d+$/.test(id)) return { seat: Number(id.slice(1)) };
    if (this.stack.items.some((i) => i.id === id)) return { stackId: id };
    return { iid: id };
  }

  /**
   * 601.2f-h: strive's extra cost, known once the targets are chosen: from the floating mana, and what that doesn't cover from
   * the player's other sources when the spell itself was paid with mana the engine saw (paid by hand, the rest is by hand too).
   */
  private payStrive(item: StackItem, strive: string, targets: number) {
    const seat = item.controller, extra = strive.repeat(targets - 1), parts = parseCost(extra), key = String(seat);
    const payFor: PayFor = { kind: 'spell', iid: item.source.iid ?? '' };
    this.flushFlex(seat, parts, payFor);
    const pool = poolOf(this.snap, key), tied = this.snap.tied?.[key];
    const got = item.cast?.manaFrom?.length ? autoPayment(this.view, this.behaviourOf, seat, parts, { pool, tied }, { payFor, life: this.table.players[seat]?.life }) : null;
    if (got?.length) {
      this.note(`${item.source.name}: ${this.table.players[seat]?.name} also taps ${got.map((x) => nameOfCard(this.table, x.iid)).join(', ')} for its targets (601.2f)`);
      this.tapSources(seat, { sources: got.map((x) => ({ iid: x.iid, index: x.index })) });
    }
    this.payMana(seat, extra, manaCostValue(extra), `${item.source.name} (strive ×${targets - 1})`, { for: payFor });
    this.note(`${item.source.name}: strive, ${extra} more for ${targets} targets`);
  }
  /** Strive (601.2f): what each target after the first adds to the cost, or null. */
  private striveOf(item: Pick<StackItem, 'source'>): string | null {
    const card = item.source.iid ? this.table.cards[item.source.iid] : undefined;
    const k = card ? this.behaviourOf(card.copyOf ?? card.defId)?.faces[0]?.abilities.find((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'strive') : undefined;
    return k?.kind === 'keyword' && k.param ? k.param : null;
  }

  /** What a target question is about, after "choose a target for X": the words, what it does with it, limits on the whole choice. */
  private targetsFor(item: StackItem, slot: TargetSlot): { text: string; ask: Ask[] } {
    // The limit on the whole choice, with its number when the engine knows it ("at most 7": the die rolled).
    const spec = slot.kind === 'object' ? slot.spec : undefined;
    const limit = spec?.totalManaValue ? Live.totalLimit(spec, item) : null;
    const group = spec ? groupWords(limit !== null && spec.totalManaValue ? { ...spec, totalManaValue: { ...spec.totalManaValue, value: limit } } : spec) : '';
    // Two parts of one spell or ability that would ask the very same question (two modes, 700.2): each says what its target is for.
    const twin = targetSlots(item.effects).some((s) => s.effectIndex !== slot.effectIndex && (s.kind === 'object' && s.spec ? groupWords(s.spec) : '') === (spec ? group : ''));
    // (… and two that do the very same: which of them this is, 115.3.)
    const mine = item.effects[slot.effectIndex] ? effectWords(item.effects[slot.effectIndex]) : '';
    const alike = twin && mine ? targetSlots(item.effects).filter((s) => item.effects[s.effectIndex] && effectWords(item.effects[s.effectIndex]) === mine) : [];
    const nth = alike.length > 1 ? { n: alike.findIndex((s) => s.slot === slot.slot) + 1, of: alike.length } : null;
    const part = twin && mine ? ` — ${mine}${nth ? ` (target ${nth.n} of ${nth.of})` : ''}` : '';
    // What is chosen and what for, with every number the engine knows now ("a creature card with mana value less
    // than 5 from your graveyard"; "deal 7 damage to any target"), and what the trigger is about when that isn't its source.
    const env = { ...this.itemEnv(item), before: item.effects.slice(0, slot.effectIndex) };
    // ("Target player or planeswalker" is no "any target": only what the damage names is offered.)
    const hit = slot.kind === 'any' ? item.effects[slot.effectIndex] : undefined;
    const narrow = hit?.kind === 'damage' && typeof hit.to === 'string' && hit.to !== 'any_target' ? whoWords(hit.to) : null;
    const what = slot.kind === 'object' && spec ? specWords(withKnownAmounts(spec, this.itemEnv(item))) : slot.kind === 'any' ? narrow ?? 'any target' : '';
    const strive = item.kind === 'spell' && slot.max > 1 ? this.striveOf(item) : null;
    const eff = item.effects[slot.effectIndex];
    // ("Choose target …" on its own says nothing: what the following parts do with it.)
    // ("Tap up to one target creature, then it loses all abilities": what else happens to the target belongs in the question.)
    const also: Effect[] = [];
    if (eff && eff.kind !== 'choose') for (const x of item.effects.slice(slot.effectIndex + 1)) {
      // (A counter on it, a copy of it, its return, what is drawn when it deals damage: anything about "it", and what depends on that.)
      const own = JSON.stringify(x);
      const about = /"quantifier":"(that|source_of_that)"/.test(own) || (x.kind === 'if' && also.length > 0);
      // (On a trigger about another object, "if it is …" speaks of that one, not of the target.)
      if (x.kind === 'if' && item.kind === 'triggered' && typeof x.condition === 'object' && x.condition.kind === 'that_is' && !x.condition.justMoved && (item.context?.iid || x.condition.what.noun === 'spell')) break;
      if (!about || targetSlots([x]).length || /"kind":"unparsed"/.test(own)) break;
      also.push(x);
    }
    // ("Sacrifice a creature. If you do, return two target cards": what "do" is comes with it.)
    const lead = eff?.kind === 'if' && typeof eff.condition === 'object' && eff.condition.kind === 'did' && slot.effectIndex > 0 ? [item.effects[slot.effectIndex - 1]] : [];
    const all = eff ? [...lead, withKnownAmounts(eff, { ...env, noThat: true }), ...also] : [];
    const that = thatOne(this.table, item.context, item.source.iid, charsFor(this.view, this.behaviourOf));
    // (608.2h: an amount read off the table is worked out as it resolves: the number shown is today's, and said to be.)
    const later = !part && !!eff && eff.kind !== 'choose' && item.kind !== 'spell' && effectsWords(all, { that }) !== effectsWords([...lead, withKnownAmounts(eff, { ...env, noThat: true, settled: true }), ...also], { that });
    const does = part || !eff ? '' : eff.kind === 'choose' ? effectsWords(item.effects.slice(slot.effectIndex + 1), { that }) : effectsWords(all, { that });
    const about = item.kind === 'triggered' && item.context?.iid && item.context.iid !== item.source.iid ? (this.table.cards[item.context.iid] ? publicName(this.table, item.context.iid) : item.context.lki?.name ?? '') : '';
    // ("Deal 4 damage to target creature" already says what the target is: said once.)
    const inDoes = !!what && does.includes(what);
    const why = [inDoes ? '' : does, about && `for ${about}`].filter(Boolean).join('; ');
    const head = part || (inDoes ? ` — ${does}` : what ? ` — ${what}` : '');
    const asSpec = slot.kind === 'object' && spec ? { en: what, spec: withKnownAmounts(spec, this.itemEnv(item)) } : narrow ? narrow === 'target player or planeswalker' ? word('playerOrPlaneswalker') : { cost: narrow } : word('anyTarget');
    const asDone = part && eff ? doing([eff], {}, undefined, effectWords(eff)) : eff?.kind === 'choose' ? doing(item.effects.slice(slot.effectIndex + 1)) : eff ? doing(all, {}, undefined, does) : null;
    return {
      text: `${head}${why ? ` (${why})` : ''}${group ? ` (${group})` : ''}${strive ? ` (each target after the first costs ${strive} more)` : ''}${later ? ' (the number as it is now: it is worked out as this resolves)' : ''}`,
      ask: [
        ...(!head ? [] : [askKey('aimIs', { what: (part || inDoes) && asDone ? asDone : asSpec }), ...(nth ? [askKey('aimNth', { k: nth.n, of: nth.of })] : [])]),
        ...(!why ? [] : [askKey('aimWhy', { why: { said: [...(!inDoes && does && asDone ? [askKey('do', { do: asDone })] : []), ...(about ? [askKey('aimAbout', { card: about })] : [])], sep: '; ' } })]),
        ...(!later ? [] : [askKey('aimLater')]),
        ...(!group ? [] : [askKey('aimGroup', { group })]),
        ...(!strive ? [] : [askKey('aimGroup', { group: { said: [askKey('striveEach', { cost: strive })], sep: '' } })]),
      ],
    };
  }

  /** The cards a question would cast that can't be cast now (no legal target, "can't cast spells"), said to the asked player before they answer. */
  private withNoCast(q: Question): Question {
    const no = Object.entries(q.casts ?? {}).flatMap(([iid, zone]) => { const why = this.uncastableNow(q.seat, iid, q.castFace, zone as ZoneId); return why ? [[iid, why]] : []; });
    return no.length ? { ...q, noCast: Object.fromEntries(no) } : q;
  }

  private askTargets(itemId: string, given: TargetSlot) {
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!item) return;
    const slot = this.sized(item, given);
    const offered = slot.max === 0 ? [] : this.candidates(itemId, slot);
    const group = slot.spec?.shareCreatureType && slot.min > 1 ? this.sharingGroup(offered, slot.min) : undefined;
    // "… with total mana value 3 or less": a card over the limit by itself is part of no legal choice, so it isn't offered (601.2c).
    const cap = this.groupLimits(slot.spec, offered, item).total;
    const among = group === null ? [] : cap?.op === '<=' && cap.stat === 'mana_value' ? offered.filter((x) => (cap.of[x] ?? 0) <= cap.value) : offered;
    if (!among.length) {
      // 603.3d: a trigger with a required target and none legal is removed; "up to" just has none.
      if (slot.min > 0 && item.kind === 'triggered') {
        this.stack = applyStack(this.stack, { type: 'fix_remove', own: true, seat: item.controller, id: item.id, reason: 'no legal target (603.3d)' });
        this.note(`${item.source.name}: no legal target, so the trigger is removed (603.3d)`);
        // 704.3: state-based actions are checked again before anyone gets priority: a Saga waiting only for this chapter goes (704.5s).
        this.askNextTargets();
        if (!this.snap.pending && !this.midResolution && !this.holdSba) this.sacrificeFinishedSagas();
        return;
      } else {
        this.stack = applyStack(this.stack, { type: 'fix_targets', own: true, seat: item.controller, id: item.id, targets: { ...item.targets, [slot.slot]: [] }, reason: 'no legal target' });
        if (slot.min > 0) this.note(`${item.source.name}: no legal target`);
      }
      this.askNextTargets();
      return;
    }
    // A trigger with one required target and one legal choice: no choice to make (All Will Be One with only
    // the goldfish to hit, a hundred times over), so it's taken without asking.
    if (item.kind === 'triggered' && among.length === 1 && slot.min === 1 && slot.max === 1) {
      this.stack = applyStack(this.stack, { type: 'fix_targets', own: true, seat: item.controller, id: item.id, targets: { ...item.targets, [slot.slot]: [this.targetOf(among[0])] }, reason: 'the only legal target' });
      this.targeted(item.id, [this.targetOf(among[0])], item.targets);
      this.askNextTargets();
      return;
    }
    const aim = this.targetsFor(item, slot);
    const text = `${this.table.players[item.controller]?.name}: choose a target for ${sourceName(this.table, item.source)}${aim.text}`;
    const ask = askKey('target', { card: sourceName(this.table, item.source), for: { said: aim.ask } });
    // (What was resolving as this was cast has left the stack by now: it is named with the question.)
    const under = item.within && among.includes(item.within) ? this.itemOf(item.within) : undefined;
    this.snap.pending = { kind: 'targets', seat: item.controller, itemId, slot: slot.slot, text, ask };
    this.snap.private[String(item.controller)] = { question: { kind: 'choose_objects', seat: item.controller, among, min: slot.min, max: slot.max, ...(under ? { calls: { [under.id]: under.source.name } } : {}), ...this.groupLimits(slot.spec, among, item), ...(group ? { plain: group } : {}), text, ask } };
  }

  /** Whether a question may show the card this trigger is from (never one lying face down off the battlefield). */
  private pictured(x: StackItem): boolean {
    const c = x.source.iid ? this.table.cards[x.source.iid] : undefined;
    return !!c && (!c.faceDown || this.zoneOf(c.iid) === 'battlefield');
  }

  private ask(p: Pending, q: Question) {
    this.snap.pending = p.kind === 'resolve' && q.kind === 'number' && q.secret ? { ...p, secret: true } : p;
    this.snap.private[String(q.seat)] = { question: q };
  }

  /** The mana this permanent made, marked when it is a snow source (107.4h: for {S}). */
  private fromSnow(iid: string | undefined | null, mana: ManaPool, view: EngineView = this.view): SnowPool {
    const line = iid ? charsFor(view, this.behaviourOf)(iid)?.typeLine ?? objInfo(this.table, iid)?.typeLine ?? '' : '';
    return /\bSnow\b/.test(line.split(' — ')[0]) ? asSnow(mana) : mana;
  }

  /** Add mana to a seat's floating pool. */
  addMana(seat: SeatId, add: SnowPool) {
    if (!poolTotal(add)) return;
    this.setPool(seat, addPool(poolOf(this.snap, seat), add));
  }
  /** What a seat has floating from now on, its snow part kept beside it. */
  private setPool(seat: SeatId, pool: SnowPool) {
    const key = String(seat), { mana, snow } = splitSnow(pool), { [key]: _s, ...others } = this.snap.snow ?? {};
    void _s;
    const marks = snow ? { ...others, [key]: snow } : others;
    const { snow: _all, ...snap } = this.snap;
    void _all;
    this.snap = { ...snap, pool: { ...(this.snap.pool ?? {}), [key]: mana }, ...(Object.keys(marks).length ? { snow: marks } : {}) };
  }

  /** Mana with strings attached (106.6): kept beside the pool with what it may pay for, what it gives, how long it stays. */
  private addTied(seat: SeatId, mana: SnowPool, e: Extract<Effect, { kind: 'add_mana' }>, sourceIid: string | undefined, source: string, onSpent?: TiedMana['onSpent'], quiet = false) {
    if (!poolTotal(mana)) return;
    const entry: TiedMana = {
      ...splitSnow(mana), source, turn: this.table.turn, ...(sourceIid ? { sourceIid } : {}),
      ...(e.spendOn ? { spendOn: e.spendOn } : {}), ...(e.spendOnly ? { spendOnly: e.spendOnly } : {}), ...(e.spendOnFaceUp ? { faceUp: true } : {}), ...(e.notSpendOn ? { notSpendOn: e.notSpendOn } : {}),
      ...(e.grantsSpell ? { grantsSpell: e.grantsSpell } : {}), ...(e.persists ? { persists: e.persists } : {}),
      ...(sourceIid && this.table.cards[sourceIid]?.chosen ? { chosen: this.table.cards[sourceIid].chosen } : {}),
      ...(onSpent ? { onSpent } : {}),
    };
    const said = onlyForWords(e);
    const only = said.not ? '' : said.only;
    if (said.only) entry.only = said.only;
    this.snap = { ...this.snap, tied: { ...(this.snap.tied ?? {}), [String(seat)]: [...(this.snap.tied?.[String(seat)] ?? []), entry] } };
    // Tapped to pay a cost right now: the player knows what it is; said only when it's left floating.
    if (quiet) return;
    // With something that keeps this player's mana anyway, "until end of combat" would make them spend it for nothing (500.5, 614.1a).
    const keeps = !!e.persists && this.keepsAll(seat, mana);
    const strings = [only ? `only for ${only}` : entry.only ? `for ${entry.only}` : '', onSpent ? 'its ability triggers when it pays for the spell the card names' : '', e.grantsSpell?.cantBeCountered ? "a spell it pays for can't be countered" : '', e.persists && !keeps ? `it stays ${e.persists === 'end_of_turn' ? 'until end of turn' : e.persists === 'this_combat' ? 'until end of combat' : String(e.persists).replace(/_/g, ' ')}` : '', e.grantsSpell?.entersWith ? `a spell it pays for${e.grantsSpell.entersWith.ifSpell?.is?.includes('commander') ? ', if it is your commander,' : ''} enters with extra ${e.grantsSpell.entersWith.counter} counters` : ''].filter(Boolean);
    this.note(`${source}: ${addsWords(this.table.players[seat]?.name, mana)}${strings.length ? ` (${strings.join('; ')})` : ''}`);
  }

  /** Whether all of this mana stays with its player as steps and phases end anyway. */
  private keepsAll(seat: SeatId, mana: SnowPool): boolean {
    const mine = this.keepers().filter((x) => keepsFor(x, seat));
    return mine.length > 0 && MANA_KEYS.every((k) => !mana[k] || mine.some((x) => !x.e.only || x.e.only.includes(`{${k}}`)));
  }

  /** What keeps mana from emptying as steps and phases end ("you don't lose unspent red mana …"), with its controller. */
  private keepers(): ManaKeeper[] {
    return liveStatics(this.view, this.behaviourOf).flatMap((s) => (s.effect.kind === 'keep_mana' ? [{ e: s.effect, seat: s.controller }] : []));
  }

  private static tiedTo(e: Extract<Effect, { kind: 'add_mana' }>): boolean { return !!(e.spendOn || e.spendOnly || e.grantsSpell || e.persists || e.spendOnFaceUp || e.notSpendOn); }

  /**
   * Mana abilities used to pay a cost with no colour named (auto-pay): what each makes is settled
   * when the cost is paid, so a dual land or a filter land gives the colours the cost still needs.
   */
  /** Mana the sources settled late (see `flex`) added to each seat's pool since it was last reset (a cast counts what it spent). */
  private flexAdded: Record<string, number> = {};
  private flex: { seat: SeatId; iid: string; name: string; view: EngineView; taps: boolean; typeLine?: string; face?: number; index?: number; onSpent?: TiedMana['onSpent']; quiet?: boolean; /** What the trigger mana of `manaFromTapping` with a type to choose was chosen to be. */ picked?: ManaPool[]; /** What a triggered mana ability added: its type is chosen now (605.4a), asked when the cost doesn't settle it. */ trigger?: boolean; parts: { effect: Extract<Effect, { kind: 'add_mana' }>; made: ManaYield; pool?: ManaPool }[] }[] = [];

  /** The result of one "add mana" instruction: settled by itself, by the colour named, or asked (106.1b: chosen as the ability resolves). */
  private pickYield(seat: SeatId, name: string, y: ManaYield, color: ManaKey | undefined, /** Never left as "any": its colour is chosen now (a triggered mana ability, 605.4a, 608.2d). */ now = false): ManaPool {
    const done = settledYield(y, color);
    if (done && !(now && done.any)) return done;
    const who = this.table.players[seat]?.name;
    const options = 'oneOf' in y ? y.oneOf : 'split' in y ? splitOptions(y.split.n, y.split.among) : null;
    if (options) {
      const labels = 'oneOf' in y ? y.labels : undefined;
      const k = Number(this.choose({ kind: 'choose_option', seat, options: labels ?? options.map(poolSymbols), text: labels ? `${who}: ${name}, choose a colour` : `${who}: ${name} — add which mana?`, ask: askKey(labels ? 'colourFor' : 'whichMana', { card: name }) }));
      return options[Number.isInteger(k) && k >= 0 && k < options.length ? k : 0];
    }
    // Many mana in any combination of colours: one question that splits them (106.1b).
    return 'split' in y ? this.splitMana(seat, name, y.split.n, y.split.among) : {};
  }

  /** "How much of each?" for `n` mana of these colours: an even split to begin with, any of them may get none. */
  private splitMana(seat: SeatId, name: string, n: number, among: ManaKey[]): ManaPool {
    const syms = among.map((k) => `{${k}}`), preset = among.map((_, k) => Math.floor(n / among.length) + (k < n % among.length ? 1 : 0));
    const a = this.choose({ kind: 'divide', seat, total: n, split: true, parts: syms.map((sym) => ({ id: sym, label: sym })), preset,
      text: `${this.table.players[seat]?.name}: ${name} — ${n} mana in any combination of ${syms.join(' and/or ')}: how much of each?`, ask: askKey('manaSplitAll', { x: n, syms: { all: syms, or: true } }, { src: name }) }) as number[] | undefined;
    const got = Array.isArray(a) && a.length === among.length ? a : preset;
    return Object.fromEntries(among.map((k, i) => [k, got[i]] as const).filter(([, x]) => x > 0)) as ManaPool;
  }

  /** Several like permanents tapped at once for a mana of any colour each (a pile of Treasures): their colours are one question, not one each (106.1b, 605.3b). */
  activateMany(seat: SeatId, iids: string[], index: number, face?: number) {
    const colours: ManaKey[] = [];
    if (iids.length > 1) {
      const b = this.table.cards[iids[0]] ? withAllGranted(this.view, this.behaviourOf, iids[0], recordNow(this.view, this.behaviourOf, iids[0])) : null;
      const a = b?.faces[face ?? this.table.cards[iids[0]].faceIndex]?.abilities[index];
      const y = a?.kind === 'activated' ? manaYields(this.view, this.behaviourOf, seat, iids[0], a.effects) : null;
      if (y?.length === 1 && settledYield(y[0].made)?.any === 1) for (const [k, n] of Object.entries(this.splitMana(seat, b!.name, iids.length, ['W', 'U', 'B', 'R', 'G']))) for (let x = 0; x < (n as number); x++) colours.push(k as ManaKey);
    }
    iids.forEach((iid, k) => { this.activate(seat, iid, index, face, {}, false, undefined, undefined, colours[k]); this.settleHeldSba(); });
  }

  private static oneOf(c: { among: ManaKey[]; n: number; made?: ManaYield }): ManaYield { return c.made ?? (c.n === 1 ? { oneOf: c.among.map((k) => ({ [k]: 1 }) as ManaPool) } : { split: { n: c.n, among: c.among } }); }

  /**
   * Put a mana ability's mana where it goes: what tapping for mana multiplies or adds on top
   * (106.12b, 605.1b), then plain mana into the pool and mana with strings attached beside it.
   * Notes which permanents' mana is floating (for "mana from a Treasure was spent", "when that mana is spent to cast …"):
   * what a triggered mana ability adds is its own source's (106.3, 113.7). Returns what the permanent itself produced.
   */
  private produce(entry: Live['flex'][number]): number {
    const key = String(entry.seat);
    const floating = poolTotal(this.snap.pool?.[key]);
    const total = entry.parts.reduce((p, x) => addPool(p, x.pool ?? {}), {} as ManaPool);
    const boosted = entry.taps ? manaFromTapping(entry.view, this.behaviourOf, entry.seat, entry.iid, total) : null;
    const k = boosted?.factor ?? 1;
    for (const part of entry.parts) {
      const mana = this.fromSnow(entry.iid, Object.fromEntries(MANA_KEYS.flatMap((key) => (part.pool?.[key] ? [[key, part.pool[key]! * k]] : []))) as ManaPool, entry.view);
      if (Live.tiedTo(part.effect) || entry.onSpent) this.addTied(entry.seat, mana, part.effect, entry.iid, entry.name, entry.onSpent, entry.quiet);
      else this.addMana(entry.seat, mana);
    }
    for (const [seat, extra] of Object.entries(boosted?.extra ?? {})) this.addMana(Number(seat), extra);
    // "One mana of any type that land produced" when it produced several (106.12a): chosen as the ability resolves; tapped
    // to pay a cost with no colour named, settled by what that cost needs, like the land's own choices.
    (boosted?.choose ?? []).forEach((c, i) => {
      if (entry.picked?.[i]) this.addMana(c.seat, entry.picked[i]);
      else this.flex.push({ ...entry, seat: c.seat, name: c.name, taps: false, onSpent: undefined, picked: undefined, trigger: true, parts: [{ effect: { kind: 'add_mana', produces: [] }, made: Live.oneOf(c) }] });
    });
    // Why the pool holds more than the land makes (106.12b, 605.1b): said ("Savannah: Vorinclex makes it twice as much").
    if (boosted?.why.length) this.note(`${entry.name}: ${boosted.why.join('; ')}`);
    const grew = poolTotal(this.snap.pool?.[key]) - floating;
    if (grew > 0) {
      const added = (boosted?.from ?? []).filter((x) => x.seat === entry.seat);
      const own = grew - added.reduce((n, x) => n + x.n, 0);
      const chars = charsFor(entry.view, this.behaviourOf);
      this.snap = { ...this.snap, manaFrom: { ...(this.snap.manaFrom ?? {}), [key]: [
        ...(floating > 0 ? this.snap.manaFrom?.[key] ?? [] : []),
        ...(own > 0 ? [{ iid: entry.iid, typeLine: entry.typeLine ?? '', face: entry.face ?? 0, index: entry.index ?? 0, n: own }] : []),
        ...added.map((x) => ({ iid: x.iid, typeLine: chars(x.iid)?.typeLine ?? '', face: x.face, index: x.index, n: x.n })),
      ] } };
    }
    return poolTotal(total) * k;
  }
  /** 605.3: a mana ability of this permanent resolved; "the amount of mana this creature produced" is what it made itself, replacements included (106.12b), without what other sources' triggered abilities added (106.3). */
  private heardMana(entry: Live['flex'][number], produced: number): GameEvent[] {
    if (produced <= 0 || !this.hears('mana_ability_resolves')) return [];
    const obj = charsFor(entry.view, this.behaviourOf)(entry.iid);
    return obj ? [{ kind: 'mana_ability', seat: entry.seat, obj, amount: produced }] : [];
  }

  /**
   * 605.4a, 608.2d: the type of what triggered mana abilities added while sources were tapped for this cost. All of it spent
   * on the cost: whatever the cost needs. Some of it left over: its player says, among the types that still pay the cost.
   */
  private chooseAdded(mine: Live['flex'], parts: CostParts, usable: (who: SeatId) => ManaPool) {
    const all = mine.filter((f) => f.trigger).flatMap((f) => f.parts.map((part) => ({ f, part }))).filter((x) => !x.part.pool);
    for (const { f, part } of all) {
      const rest = mine.filter((x) => x.seat === f.seat).flatMap((x) => x.parts).filter((x) => x !== part).flatMap((x) => (x.pool ? poolUnits(x.pool) : yieldUnits(x.made) ?? []));
      const units = [...poolUnits(addPool(poolOf(this.snap, f.seat), {})), ...rest];
      const options = 'oneOf' in part.made ? part.made.oneOf : 'split' in part.made ? splitOptions(part.made.split.n, part.made.split.among, 40) : null;
      // (Mana kept apart may pay too, and 2 life may pay a Phyrexian symbol: either leaves some of this over.)
      const apart = (this.snap.tied?.[String(f.seat)] ?? []).reduce((n, t) => n + poolTotal(t.mana), 0) + parts.hybrid.filter((h) => h.includes('life')).length;
      if (!options || units.length + apart + poolTotal(options[0]) <= costTotal(parts)) continue;
      const pips = Object.values(parts.colored).reduce((n, v) => n + (v ?? 0), 0) + parts.hybrid.filter((h) => !h.includes('life') && !h.includes('generic2')).length;
      const pays = options.filter((p) => matchUnits([...poolUnits(usable(f.seat)), ...units, ...poolUnits(p)], { ...parts, hybrid: parts.hybrid.filter((h) => !h.includes('life') && !h.includes('generic2')) }).filter((k) => k).length >= pips);
      const among = pays.length ? pays : options;
      part.pool = among.length === 1 ? among[0] : this.pickYield(f.seat, f.name, among.length === options.length ? part.made : { oneOf: among }, undefined, true);
    }
  }

  /**
   * 118.3a, 601.2h: the pool after paying `cost` from it, or null when it doesn't cover it. The payer chooses which mana is
   * spent: asked when what stays floating depends on it, unless the sources they tapped for this payment already say.
   */
  private payFloating(seat: SeatId, pool: SnowPool | undefined, cost: CostParts, what: string, before: SnowPool | undefined): SnowPool | null {
    let can = leftovers(pool, cost, before);
    if (!can || can.length === 1) return can && can[0];
    // (The words and the options say what is kept, as they always have: a phone from before 28 December 2026 shows and answers those. `spend` says
    // the same as what is spent: a phone that knows it has its player tap that, and answers with it, whole, however many ways there are.)
    let spent: SnowPool | null = null;
    const pick = (options: string[]): number => {
      const spend = spendAsk(pool!, can!), a = this.choose({ kind: 'choose_option', seat, options, text: `${this.table.players[seat]?.name}: ${what} — keep which mana floating?`, ask: askKey('keepMana', { card: what }), spend });
      if (Array.isArray(a)) { spent = can![Math.max(0, wayOf(spend, a))]; return 0; }
      const k = Number(a);
      return Number.isInteger(k) && k >= 0 && k < options.length ? k : 0;
    };
    // (Many ways: one type of mana at a time.)
    for (const k of MANA_KEYS) {
      if (can.length <= 8) break;
      const counts: number[] = [...new Set(can.map((p) => p[k] ?? 0))];
      if (counts.length > 1) { const n = counts[pick(counts.map((c) => `${c} {${k}}`))]; if (spent) return spent; can = can.filter((p) => (p[k] ?? 0) === n); }
    }
    if (can.length === 1) return can[0];
    const kept = can[pick(can.map(poolSymbols))];
    return spent ?? kept;
  }

  /**
   * Settle what the sources tapped for this cost make (see `flex`), by what the cost still needs once all the mana that is
   * already there has paid its part: the plain pool, and the mana kept apart that may pay for this (`what`, 106.6), a Path of
   * Ancestry's or a Cavern of Souls's, which is spent first (601.2g-h).
   */
  flushFlex(seat?: SeatId, parts?: CostParts, what?: PayFor) {
    if (!this.flex.length) return;
    const apart = parts && seat !== undefined ? (this.snap.tied?.[String(seat)] ?? []).filter((t) => this.mayPay(t, seat, what) === true).reduce((p, t) => addPool(p, t.mana), {} as ManaPool) : {};
    const there = (who: SeatId) => (who === seat ? addPool(poolOf(this.snap, who), apart) : poolOf(this.snap, who));
    const mine = this.flex.filter((f) => seat === undefined || f.seat === seat);
    this.flex = this.flex.filter((f) => !mine.includes(f));
    // Paying a cost: every open choice is settled together, so the coloured symbols are all paid when they can be.
    if (parts) {
      this.chooseAdded(mine, parts, (who) => (who === seat ? apart : {}));
      for (const who of new Set(mine.map((f) => f.seat))) {
        // A dual land with Mirari's Wake gives two mana of the one colour chosen: those lands' colours first, all together.
        const theirs = mine.filter((f) => f.seat === who);
        const alike = theirs.flatMap((f) => {
          const part = f.parts.length === 1 && f.taps && !f.parts[0].pool ? f.parts[0] : null;
          if (!part || !('oneOf' in part.made)) return [];
          const alts = part.made.oneOf.map((p) => manaFromTapping(f.view, this.behaviourOf, f.seat, f.iid, p).pools[String(who)] ?? p);
          return alts.some((p, i) => poolTotal(p) > poolTotal((part.made as { oneOf: ManaPool[] }).oneOf[i])) ? [{ part, alts }] : [];
        });
        let boosted: ManaPool = {};
        if (alike.length) {
          const rest = theirs.flatMap((f) => f.parts).filter((x) => !alike.some((a) => a.part === x)).flatMap((x) => (x.pool ? poolUnits(x.pool) : yieldUnits(x.made) ?? []));
          const got = pickAlike([...poolUnits(there(who)), ...rest], alike.map((a) => a.alts), parts);
          if (got) alike.forEach((a, i) => { a.part.pool = (a.part.made as { oneOf: ManaPool[] }).oneOf[got[i]]; boosted = addPool(boosted, Object.fromEntries(MANA_KEYS.map((k) => [k, (a.alts[got[i]][k] ?? 0) - (a.part.pool?.[k] ?? 0)])) as ManaPool); });
        }
        const open = mine.filter((f) => f.seat === who).flatMap((f) => f.parts).filter((x) => !x.pool);
        const fixed = mine.filter((f) => f.seat === who).flatMap((f) => f.parts).reduce((p, x) => addPool(p, x.pool ?? {}), addPool(there(who), boosted));
        settleYields(open.map((x) => x.made), fixed, parts).forEach((pool, i) => { if (pool) open[i].pool = pool; });
        // 106.1b, 605.3: more mana than the cost needs, of a colour its player chooses: what stays over is theirs to say, among the ways that still pay it.
        const all = theirs.flatMap((f) => f.parts);
        for (const x of open) {
          if (!x.pool || !('oneOf' in x.made || 'split' in x.made)) continue;
          const others = all.filter((y) => y !== x).flatMap((y) => (y.pool ? poolUnits(y.pool) : yieldUnits(y.made) ?? []));
          const ways = leftoverWays(x.made, poolUnits(there(who)), others, parts);
          if (ways.length < 2) continue;
          const src = nameOfCard(this.table, mine.find((f) => f.parts.includes(x))!.iid);
          const a = Number(this.choose({ kind: 'choose_option', seat: who, options: ways.map(poolSymbols), text: `${this.table.players[who]?.name}: ${src} makes more mana than this cost needs — which? (what isn't spent stays in your pool)`, ask: askKey('manaLeftOver', { card: src }) }));
          x.pool = ways[a] ?? x.pool;
        }
      }
    }
    for (const f of mine) {
      for (const part of f.parts) if (!part.pool) part.pool = f.trigger ? this.pickYield(f.seat, f.name, part.made, undefined, true) : bestYield(part.made, there(f.seat), parts);
      const key = String(f.seat);
      const floating = poolTotal(this.snap.pool?.[key]);
      const produced = this.produce(f);
      const grew = poolTotal(this.snap.pool?.[key]) - floating;
      if (grew > 0) this.flexAdded[key] = (this.flexAdded[key] ?? 0) + grew;
      // (Settled while a cost is paid: what it triggers waits like the rest, 603.3b.)
      const heard = this.heardMana(f, produced);
      if (heard.length) { this.paying++; try { this.fire(heard); } finally { this.paying--; } }
    }
    // What those lands' triggers added with a type to choose (see `produce`).
    if (this.flex.some((f) => f.parts.some((x) => !x.pool) && (seat === undefined || f.seat === seat))) this.flushFlex(seat, parts, what);
  }

  /** What the spell or ability being paid for has been paid with so far (601.2h, 118.10): see payment.ts. */
  private ledger = new PayLedger();
  /** Pay for one spell or ability (or special action) with a ledger of its own, the sources named for its mana spoken for from the start. */
  private withLedger<T>(pay: Payment | undefined, run: () => T): T {
    const was = this.ledger;
    this.ledger = new PayLedger();
    try { this.nameSources(pay); return run(); } finally { this.ledger = was; }
  }
  /** What a named mana source taps or gives up for its mana: its own abilities and the ones it was given (613.1f). */
  private sourceCosts(x: { iid: string; index: number }): Cost[] {
    const c = this.table.cards[x.iid];
    const a = c && recordNow(this.view, this.behaviourOf, x.iid)?.faces[c.faceIndex ?? 0]?.abilities[x.index];
    return a?.kind === 'activated' ? a.costs : [];
  }
  private nameSources(pay?: Payment) { for (const x of pay?.sources ?? []) this.ledger.source(x.iid, this.sourceCosts(x)); }
  /** What can't make mana for this payment any more, and the life left for its Phyrexian symbols (for `autoPayment`). */
  private leftForMana(seat: SeatId): { exclude: string[]; life: number | undefined } {
    const gives = (x: string) => { const c = this.table.cards[x]; return !!c && !!recordNow(this.view, this.behaviourOf, x)?.faces[c.faceIndex ?? 0]?.abilities.some((a) => a.kind === 'activated' && a.isManaAbility && givesItselfUp(a.costs)); };
    const life = this.table.players[seat]?.life;
    return { exclude: this.ledger.notForMana(gives), life: life === undefined ? undefined : Math.max(0, life - this.ledger.lifeDue) };
  }
  /** 119.4, 118.3: why this much life can't be paid besides the life already promised to other parts of the same cost. */
  private cantPayLifeToo(seat: SeatId, n: number): string | null { return n <= 0 ? null : cantPayLife(this.view, this.behaviourOf, seat, n + this.ledger.lifeDue); }
  /** Of these, the ones that can still be tapped or given up for this payment and leave enough for the rest of its costs (118.10). */
  private freeFor(seat: SeatId, iid: string, among: string[], how: 'tap' | 'give', rest: readonly Cost[] = this.ledger.later): string[] {
    const free = among.filter((x) => this.ledger.free(x, how));
    const others = rest.flatMap((c) => { const w = (c.kind === 'tap_other') === (how === 'tap') ? this.amongFor(seat, iid)(c) : null; return w ? Array.from({ length: w.n }, () => w.among) : []; });
    if (!others.length) return free;
    const leaves = free.filter((x) => eachItsOwn(others.map((o) => o.filter((y) => y !== x))));
    return leaves.length ? leaves : free;
  }
  /** Could these costs be paid? Throws why not; nothing is spoken for by it. */
  private tryCosts(seat: SeatId, iid: string, costs: Cost[], name: string, x?: number) {
    const was = this.ledger;
    this.ledger = was.copy();
    try { this.payCosts(seat, iid, costs, name, undefined, x); } finally { this.ledger = was; }
  }

  /** Is something in this payment given up for its mana (a Treasure)? */
  private usesUp(pay?: Payment): boolean { return !!pay?.sources?.some((x) => givesItselfUp(this.sourceCosts(x))); }
  /** Tap the chosen mana sources (each a mana ability: its mana goes into the pool). */
  tapSources(seat: SeatId, pay?: Payment) {
    this.tappedFor = undefined;
    if (pay?.byLife && !pay.self) this.byLife = pay.byLife;
    if (!pay?.sources?.length) return;
    this.nameSources(pay);
    const before = poolOf(this.snap, seat);
    // 601.2g, 704.3: what a source does as it makes its mana (1 damage from a painland at 1 life) is looked at once the
    // spell or ability is announced, never in the middle: the player who dies of it has cast it.
    const held = this.holdSba;
    this.paying++;
    if (!this.midResolution) this.holdSba = true;
    try { for (const s of pay.sources) this.activate(seat, s.iid, s.index, undefined, {}, false, undefined, undefined, s.color, true); } finally { this.paying--; this.holdSba = held; }
    if (!this.midResolution) this.snap = { ...this.snap, sbaHeld: true, ...(this.unchecked.length ? { sbaUnchecked: [...this.unchecked] } : {}) };
    this.tappedFor = { seat, before };
  }
  /** What was floating before the sources named for the payment coming next were tapped (see `payFloating`). */
  private tappedFor?: { seat: SeatId; before: SnowPool | undefined };
  /** The Phyrexian symbols the payment coming next pays with life, when the player has said (`Payment.byLife`). */
  private byLife?: Record<string, number>;
  /**
   * 603.3b: an ability that triggers while a cost is being paid (a Treasure sacrificed for mana: "whenever you
   * sacrifice a Treasure") waits until a player would receive priority: it goes on the stack above the spell or
   * ability being paid for, never under it.
   */
  private paying = 0;
  private heldTriggers: Triggered[] = [];
  /** A spell or ability is resolving and its cost is being paid: state-based actions wait until it has finished (704.3, 704.4). */
  private midResolution = false;
  /** Commanders put into a graveyard or exile meanwhile (704.6d, checked then). */
  private unchecked: string[] = [];
  /** 401.5: "play with the top card of your library revealed": the table's own switch follows the static ability. */
  syncTopRevealed() {
    const mine = this.snap.topRevealed ?? [];
    if (!mine.length && !this.hasTopRevealed) return;
    const want = new Set<SeatId>();
    for (const s of liveStatics(this.view, this.behaviourOf)) if (s.effect.kind === 'top_revealed') for (const p of this.table.players) if (!p.lost && (s.effect.who === 'each_player' || p.seat === s.controller)) want.add(p.seat);
    const events: TableEvent[] = [];
    let kept = mine.filter((x) => want.has(x));
    for (const p of this.table.players) {
      if (want.has(p.seat) && !p.topRevealed) { events.push({ type: 'top_revealed', seat: p.seat, on: true }); kept = [...kept, p.seat]; }
      else if (!want.has(p.seat) && mine.includes(p.seat) && p.topRevealed) events.push({ type: 'top_revealed', seat: p.seat, on: false });
    }
    // (In the middle of an announcement, state-based actions go on waiting.)
    if (events.length) { if (this.snap.sbaHeld) this.settleCosts(events); else this.settleWith(events, []); }
    if (kept.length !== mine.length || events.length) { this.snap = { ...this.snap, topRevealed: kept }; if (!kept.length) delete this.snap.topRevealed; }
  }
  /** Whether any card at the table has such a static at all (so the check above costs nothing otherwise). */
  private get hasTopRevealed(): boolean {
    return this.table.players.some((p) => p.zones.battlefield.some((iid) => { const c = this.table.cards[iid]; const b = c && !c.faceDown ? this.behaviourOf(c.copyOf ?? c.defId) : null; return !!b?.faces.some((f) => f.abilities.some((a) => a.kind === 'static' && a.effect.kind === 'top_revealed')); }));
  }

  /** The step ends with something still held (a target of the spell being cast is asked for): the snapshot keeps it for the next one. */
  keepHeld() {
    if (!this.heldTriggers.length && !this.alsoTriggered.length) return;
    this.snap = { ...this.snap, waiting: { triggered: this.heldTriggers.splice(0), items: this.alsoTriggered.splice(0) } };
  }

  /** May this mana be spent on that (106.6)? null when only the card's words say (the player is asked). */
  private mayPay(t: TiedMana, seat: SeatId, what: PayFor | undefined): boolean | null {
    return tiedMayPay(this.view, this.behaviourOf, t, seat, what);
  }

  /**
   * Pay a mana cost ("{2}{G}{G}", or a plain amount when the card's cost isn't known) from the floating
   * mana, colour by colour: first the mana that may only pay for this kind of thing, then the plain pool.
   * `for`: the spell or ability being paid for. Returns what the mana spent gives the spell (106.6).
   */
  payMana(seat: SeatId, cost: string | null, amount: number, what: string, opts: { x?: number; extra?: number; self?: boolean; parts?: CostParts; short?: Payment['short']; for?: PayFor; /** All of it or nothing: refused when the mana there is doesn't cover it (118.3). */ strict?: boolean } = {}): Gives | undefined {
    // 107.4h: with no snow permanent and no such mana floating, {S} can't be paid at all.
    if (/\{S\}/i.test(cost ?? '') && !opts.self && !snowTotal(poolOf(this.snap, seat))) {
      const chars = charsFor(this.view, this.behaviourOf);
      if (!this.flex.some((f) => f.seat === seat) && !this.table.players.some((p) => p.zones.battlefield.some((x) => this.table.cards[x]?.controller === seat && /\bSnow\b/.test((chars(x)?.typeLine ?? '').split(' — ')[0])))) throw new Error(`${what}: {S} is paid only with mana from a snow source, and you control none (107.4h)`);
    }
    const tappedFor = this.tappedFor;
    this.tappedFor = undefined;
    if (opts.self) { this.flushFlex(seat); return undefined; }
    let parts: CostParts = opts.parts ?? (cost ? parseCost(cost, opts.x ?? 0, opts.extra ?? 0) : { generic: amount + (opts.x ?? 0) + (opts.extra ?? 0), colored: {}, hybrid: [] });
    this.flushFlex(seat, parts, opts.for);
    // 107.4f: each Phyrexian symbol is paid with one mana of its colour or with 2 life: the player says which.
    const phyrexian = parts.hybrid.filter((h) => h.includes('life'));
    if (phyrexian.length) {
      const who = this.table.players[seat]?.name, said = this.byLife && { ...this.byLife };
      this.byLife = undefined;
      let life = 0;
      const kept: string[][] = [];
      let nth = 0;
      for (const h of parts.hybrid) {
        if (!h.includes('life')) { kept.push(h); continue; }
        const colour = h.find((x) => x !== 'life');
        nth += 1;
        if (said) {
          const k = phyrexianKey(h)!;
          if (!(Number(said[k]) > 0)) { kept.push(h.filter((x) => x !== 'life')); continue; }
          const no = this.cantPayLifeToo(seat, life + 2);
          if (no) throw new Error(`${what}: 2 life for {${k}/P} can't be paid: ${no}`);
          said[k] -= 1; life += 2;
          continue;
        }
        // (Two or more symbols: each question says which one it is.)
        const which = phyrexian.length > 1 ? ` (${nth} of ${phyrexian.length})` : '';
        // (119.4, 119.8: not offered to a player who can't pay that life.)
        if (!this.cantPayLifeToo(seat, life + 2) && this.choose({ kind: 'pay', seat, costs: '2 life', text: `${who}: ${what} — pay 2 life for {${colour}/P}${which} instead of {${colour}}? (107.4f)`, ask: askKey(phyrexian.length > 1 ? 'phyrexianOf' : 'phyrexian', { card: what, sym: `{${colour}/P}`, plain: `{${colour}}`, ...(phyrexian.length > 1 ? { k: nth, of: phyrexian.length } : {}) }) }) === true) life += 2;
        else kept.push(h.filter((x) => x !== 'life'));
      }
      parts = { ...parts, hybrid: kept };
      // 119.4: 2 life may be paid at exactly 2 life; the loss (704.5a) waits until the cast is done (704.3, 117.5).
      if (life) this.settleCosts([{ type: 'life', seat, delta: -life }]);
    }
    if (!costTotal(parts)) return undefined;
    const now = poolOf(this.snap, seat);
    // Mana tied to what it may pay for goes first (it's the least useful later), then the plain pool.
    // Among them, what is lost soonest goes first (a step's mana, then this combat's, then this turn's): the payer keeps what lasts (601.2h, 106.4).
    const tied = spendOrder(this.snap.tied?.[String(seat)] ?? []);
    /** The tied mana that may pay for this (said with the plain pool when the whole doesn't cover the cost). */
    const may: TiedMana[] = [];
    for (const t of tied) {
      if (!costTotal(payLots(may.map((x) => withSnow(x.mana, x.snow)!), parts).rest)) break;
      let ok = this.mayPay(t, seat, opts.for);
      if (ok === null) ok = this.choose({ kind: 'may', seat, text: `${this.table.players[seat]?.name}: ${t.source} made ${poolText(t.mana)} that can be spent only ${t.spendOnly ? `to ${t.spendOnly}` : `on ${t.only ?? 'certain things'}`}. Does paying for ${what} count?`, ask: askKey('tiedMana', { source: t.source, mana: poolText(t.mana), use: t.spendOnly ? `to ${t.spendOnly}` : `on ${t.only ?? 'certain things'}`, card: what }) }) === true;
      if (ok) may.push(t);
    }
    const tiedOk = may.map((t) => poolText(t.mana));
    // 601.2h: which mana pays which symbol is the player's to choose: an "any" kept apart takes what the plain pool can't pay.
    let paid = payLots(may.map((t) => withSnow(t.mana, t.snow)!), parts, poolUnits(now));
    let rest = paid.rest, floating = now;
    // Mana that lasts and may pay for anything waits behind the plain pool, which empties as the step ends.
    const early = may.filter((t) => !outlasts(t)).length;
    if (early < may.length && poolTotal(now)) {
      const lots = may.map((t) => withSnow(t.mana, t.snow)!);
      const all = payLots([...lots.slice(0, early), now ?? {}, ...lots.slice(early)], parts);
      if (!costTotal(all.rest)) {
        floating = all.left[early]; rest = all.rest;
        paid = { rest, left: all.left.filter((_, k) => k !== early), used: all.used.filter((_, k) => k !== early) };
      }
    }
    const after: TiedMana[] = [];
    let gives: Gives | undefined;
    for (const t of tied) {
      const k = may.indexOf(t);
      if (k < 0 || !paid.used[k]) { after.push(t); continue; }
      if (t.onSpent && opts.for?.kind === 'spell') gives = { ...(gives ?? {}), spent: [...(gives?.spent ?? []), { source: t.source, sourceIid: t.sourceIid ?? null, chosen: t.chosen, onSpent: t.onSpent }] };
      if (t.grantsSpell && opts.for?.kind === 'spell' && this.grantFits(t.grantsSpell.ifSpell, seat, opts.for)) gives = { ...(gives ?? {}), ...(t.grantsSpell.cantBeCountered ? { cantBeCountered: true } : {}), ...(t.grantsSpell.keywords?.length ? { keywords: [...(gives?.keywords ?? []), ...t.grantsSpell.keywords] } : {}) };
      if (t.grantsSpell?.entersWith && opts.for?.kind === 'spell') gives = { ...(gives ?? {}), entersWith: [...(gives?.entersWith ?? []), t.grantsSpell.entersWith] };
      if (poolTotal(paid.left[k])) after.push({ ...t, snow: undefined, ...splitSnow(paid.left[k]) });
    }
    const commit = (pool: SnowPool) => { this.setPool(seat, pool); this.snap = { ...this.snap, ...(this.snap.tied || after.length ? { tied: { ...(this.snap.tied ?? {}), [String(seat)]: after } } : {}) };
      // 704.3: what mana was spent may have kept a permanent there: looked at once the player would get priority.
      if (!this.midResolution && this.table.players.some((p) => p.zones.battlefield.some((x) => { const c = this.table.cards[x]; return !!c && !c.faceDown && countsMana(this.behaviourOf(c.copyOf ?? c.defId)); }))) this.snap = { ...this.snap, sbaHeld: true };
    };
    const left = this.payFloating(seat, floating, rest, what, tappedFor?.seat === seat ? tappedFor.before : undefined);
    if (left) { commit(left); return gives; }
    // 107.4h: enough mana, but not from snow sources: refused (its other mana is no payment for {S}).
    if (rest.snow && !opts.short && payFromPool(now, { ...rest, snow: undefined })) throw new Error(`${what}: {S} is paid only with mana from a snow source, and ${snowTotal(now) ? 'not enough of the mana paid is' : 'none of the mana paid is'} (107.4h)`);
    if (opts.strict) throw new Error(`${what}: the mana you chose (${[poolText(now), ...tiedOk].filter(Boolean).join(' · ') || 'none'}) doesn't pay ${partsText(parts)}: choose other sources, or don't pay (118.3)`);
    if (opts.short) {
      // Paid less on purpose: the pool gives what it can (up to the total) and everyone sees the difference.
      const give = Math.min(poolTotal(now), costTotal(rest));
      commit(spendPool(now, give) ?? {});
      this.note(`${what}: cast for ${opts.short.paid} (engine expected ${opts.short.expected})`);
      return gives;
    }
    // 601.2h, 106.4: left short, the mana that is there for it is still spent on it (it can't also pay for something else).
    { const part = payPartly(now ?? {}, rest); if (part.used || after.length !== tied.length || after.some((t, k) => t !== tied[k])) commit(part.left); }
    // (601.2h: said even when nothing at all was offered: a cast is never taken as paid in silence.)
    this.note(poolTotal(now) + tied.reduce((n, t) => n + poolTotal(t.mana), 0) === 0 ? `${what}: no mana was paid for ${partsText(parts)}${opts.x !== undefined && /\{X\}/.test(cost ?? '') ? ` (X=${opts.x})` : ''}; pay it by hand` : `${what}: the floating mana (${[poolText(now), ...tiedOk].filter(Boolean).join(' · ') || 'none that may be spent on this'}) doesn't cover ${partsText(parts)}${opts.x !== undefined && /\{X\}/.test(cost ?? '') ? ` (X=${opts.x})` : ''}; pay it by hand`);
    return undefined;
  }

  spendMana(seat: SeatId, amount: number, what: string, payFor?: PayFor) {
    if (amount <= 0) { this.flushFlex(seat); return; }
    this.payMana(seat, null, amount, what, payFor ? { for: payFor } : {});
  }

  /** 106.6: "if that mana is spent on a creature spell, …": is the spell being paid for one? (As it is cast: a back face, a half, bestowed.) */
  private grantFits(what: ObjectSpec | undefined, seat: SeatId, spell: PayFor): boolean {
    if (!what) return true;
    const card = 'iid' in spell && spell.iid ? objInfo(this.table, spell.iid) : null;
    if (!card) return false;
    const typeLine = 'typeLine' in spell ? spell.typeLine : undefined;
    return fitsObject({ ...what, quantifier: 'a', controller: undefined, noun: undefined, zone: undefined }, typeLine ? { ...card, typeLine } : card, { controller: seat, sourceIid: null }) === true;
  }

  /** Refuse an action the timing rules don't allow now (the card menu greys it out with the same words). */
  /**
   * 700.2a / 601.2c: the modes that can't be chosen now, each with why: a mode whose required target
   * has no legal choice. By mode number.
   */
  /**
   * 601.2c / 602.2b / 700.2a, before anything is cast or activated: why this spell or ability has no legal way to be
   * put on the stack now (a required target with no legal choice; a modal one with fewer choosable modes than it
   * needs), or null. Also the modes that can't be chosen, each with why. For the computer and the pay sheet.
   */
  targetCheck(seat: SeatId, iid: string, face: number, index: number): { problem: string | null; unavailable: Record<string, string>; legal?: { effectIndex: number; min: number; among: string[] }[] } {
    const b = recordNow(this.view, this.behaviourOf, iid);
    const ab = b?.faces[face]?.abilities[index];
    if (!b || !ab || !('effects' in ab)) return { problem: null, unavailable: {} };
    const effects = ab.effects as Effect[];
    const modal = effects.find((e) => e.kind === 'choose_modes');
    if (modal?.kind === 'choose_modes') {
      const unavailable = this.unavailableModes(b, face, index, iid, seat, modal.modes.length);
      const free = roomFor(modal, unavailable);
      return { problem: free < Math.max(1, modal.min) ? this.noModesWhy(unavailable) : null, unavailable };
    }
    const item = { ...stackItemFrom({ behaviour: b, face, index, sourceIid: iid, controller: seat, targets: {} }), id: '__check' } as StackItem;
    const legal: { effectIndex: number; min: number; among: string[] }[] = [];
    for (const slot of targetSlots(item.effects)) {
      if (slot.kind === 'player') continue;
      const among = this.candidatesOf(item, slot), n = among.length;
      legal.push({ effectIndex: slot.effectIndex, min: slot.min, among });
      if (n < slot.min) return { problem: n ? `it needs ${slot.min} legal targets and there ${n === 1 ? 'is' : 'are'} only ${n} (601.2c)` : 'no legal target for it (601.2c)', unavailable: {} };
    }
    return { problem: null, unavailable: {}, legal };
  }

  private unavailableModes(b: CardBehaviour, face: number, index: number, sourceIid: string | null, controller: SeatId, count: number, cast?: CastInfo, context?: Triggered['context']): Record<string, string> {
    const out: Record<string, string> = {};
    // "Choose one that hasn't been chosen this turn": modes this permanent's ability already used this turn (400.7: this object only).
    const ab = b.faces[face]?.abilities[index];
    const modal = ab && 'effects' in ab ? (ab.effects as Effect[]).find((e) => e.kind === 'choose_modes') : undefined;
    if (!cast && sourceIid && modal?.kind === 'choose_modes' && (modal.notChosenThisTurn || modal.notChosenBefore)) {
      if (modal.notChosenThisTurn) for (const m of this.modesUsed(sourceIid, face, index)) out[String(m)] = 'already chosen this turn';
      if (modal.notChosenBefore) for (const m of modesEverUsed(this.snap.overlay, sourceIid, `${face}:${index}`)) out[String(m)] = 'already chosen';
    }
    for (let m = 0; m < count; m++) {
      if (out[String(m)]) continue;
      const item = { ...stackItemFrom({ behaviour: b, face, index, sourceIid, controller, targets: {}, modes: [m], ...(cast ? { cast } : {}), ...(context ? { context } : {}) }), id: '__mode' } as StackItem;
      for (const slot of targetSlots(item.effects)) {
        if (slot.kind === 'player' || slot.min <= 0) continue;
        if (!this.candidatesOf(item, slot).length) { out[String(m)] = 'no legal target'; break; }
      }
    }
    return out;
  }

  /** The modes of this permanent's ability chosen this turn ("that hasn't been chosen this turn"). */
  private modesUsed(iid: string, face: number, index: number): number[] {
    return modesUsedThisTurn(this.snap.overlay, this.table.turn, iid, `${face}:${index}`).flatMap((u) => u.modes);
  }
  /** Remember the modes chosen for a "that hasn't been chosen this turn" ability of a permanent. */
  private rememberModes(b: CardBehaviour, face: number, index: number, iid: string | null, modes: number[], words: string[]) {
    const ab = b.faces[face]?.abilities[index];
    const modal = ab && 'effects' in ab ? (ab.effects as Effect[]).find((e) => e.kind === 'choose_modes') : undefined;
    if (!iid || !modes.length || modal?.kind !== 'choose_modes' || !(modal.notChosenThisTurn || modal.notChosenBefore)) return;
    this.snap = { ...this.snap, overlay: withModesUsed(this.snap.overlay, this.table.turn, iid, `${face}:${index}`, modes, modes.map((m) => words[m]), modal.notChosenBefore) };
  }
  /** Why a modal ability has too few modes left: all chosen this turn, or they need targets. */
  private noModesWhy(unavailable: Record<string, string>): string {
    const vals = Object.values(unavailable);
    if (vals.length && vals.every((v) => v === 'already chosen')) return 'every mode was already chosen';
    if (vals.some((v) => v === 'already chosen')) return 'the modes not chosen before have no legal target';
    if (vals.length && vals.every((v) => v === 'already chosen this turn')) return 'every mode was already chosen this turn';
    if (vals.some((v) => v === 'already chosen this turn')) return 'the modes left were chosen this turn or have no legal target';
    return 'no mode has a legal target';
  }

  /** The Class level, chosen side and locked door that keep an ability from being activated (717.2a, 709.5), or null. */
  private abilityShut(iid: string, name: string, a: Extract<Ability, { kind: 'activated' }>): string | null {
    const card = this.table.cards[iid];
    const levelUp = a.effects.find((e) => e.kind === 'level_up');
    if (a.level !== undefined && a.level > levelOf(card)) return `${name}: that ability works from level ${a.level} (717.2a)`;
    if (!choiceAllows(a, card)) return `${name}: that ability belongs to ${a.chosen}, which wasn't chosen for it`;
    if (doorLocked(card.chosen, a) && this.zoneOf(iid) === 'battlefield') return `${name}: that door is locked (709.5)`;
    if (levelUp && levelUp.kind === 'level_up' && levelOf(card) !== levelUp.to - 1) return `${name}: it is level ${levelOf(card)}; level ${levelUp.to} comes after level ${levelUp.to - 1} (717.2a)`;
    return null;
  }

  /**
   * Why casting or activating this now would be refused whatever is chosen, beyond its timing: tapped or summoning sick
   * for a {T} cost, too little loyalty, nothing to sacrifice, no legal target (`cantDo`: the phone greys its buttons
   * with it). Each cost is tried by itself, with the engine's own check. What depends on a choice not made yet (X),
   * on what is tapped to pay, or on mana, says nothing here: it errs toward "it can".
   */
  cantDo(seat: SeatId, iid: string, what: TimedAction): string | null {
    const card = this.table.cards[iid];
    if (!card || what.kind === 'land') return null;
    const own = this.behaviourOf(card.copyOf ?? card.defId);
    const unpayable = (costs: Cost[], name: string): string | null => {
      for (const c of costs) {
        if (c.kind === 'mana' || c.kind === 'mana_amount' || (c.kind === 'keyword' && c.name.toLowerCase() === 'waterbend')) continue;
        if (c.kind === 'one_of') {
          if (!c.options.some(this.wayPayable(seat, iid))) return `${name}: none of the ways to pay its cost can be paid (118.3, 601.2h)`;
          continue;
        }
        try { this.tryCosts(seat, iid, [c], name); } catch (e) { if (e instanceof Error && e.constructor === Error) return e.message; }
      }
      return null;
    };
    const noTarget = (effects: Effect[], index: number, face: number): string | null => {
      const modal = effects.find((e) => e.kind === 'choose_modes');
      if (modal?.kind === 'choose_modes') return modal.min < 1 || JSON.stringify(modal).includes('"X"') ? null : this.targetCheck(seat, iid, face, index).problem;
      const item = { id: '__check', kind: what.kind === 'cast' ? 'spell' : 'activated', controller: seat, source: { iid, oracleId: this.table.defs[card.defId]?.oracleId ?? null, name: own?.name ?? '' }, ability: null, effects, targets: {}, text: '', origin: 'engine' } as unknown as StackItem;
      for (const slot of targetSlots(effects)) {
        if (slot.kind === 'player' || slot.min <= 0 || /"X"|"countAmount"|"(un)?tapped"/.test(JSON.stringify(slot.spec ?? null))) continue;
        const n = this.candidatesOf(item, slot).length;
        if (n < slot.min) return n ? `it needs ${slot.min} legal targets and there ${n === 1 ? 'is' : 'are'} only ${n} (601.2c)` : 'no legal target for it (601.2c)';
      }
      return null;
    };
    if (what.kind === 'cast') {
      const face = what.half ?? 0;
      const abilities = own?.faces[face]?.abilities ?? [];
      const index = abilities.findIndex((a) => a.kind === 'spell');
      const spell = abilities[index];
      const enchant = spell ? null : enchantSpec(own, face);
      const effects: Effect[] = spell?.kind === 'spell' ? spell.effects : enchant ? [{ kind: 'attach', what: { quantifier: 'this' }, to: enchant }] : [];
      return unpayable(spell?.kind === 'spell' ? spell.additionalCosts ?? [] : [], own?.name ?? '') ?? noTarget(effects, index, face);
    }
    const face = what.face ?? card.faceIndex;
    const b = withAllGranted(this.view, this.behaviourOf, iid, own);
    const a = b?.faces[face]?.abilities[what.index];
    if (!b || a?.kind !== 'activated' || (a.keyword && ['ninjutsu', 'foretell', 'suspend', 'plot'].includes(a.keyword))) return null;
    return this.abilityShut(iid, b.name, a) ?? unpayable(a.costs, b.name) ?? (a.isManaAbility ? null : noTarget(a.effects, what.index, face));
  }

  private checkTiming(seat: SeatId, iid: string, what: TimedAction) {
    const p = timingProblem(this.view, { stack: this.stack, pending: this.snap.pending, cleanupAgain: this.snap.cleanupAgain }, this.behaviourOf, seat, iid, what);
    if (p) throw new Error(p);
  }

  /**
   * 601.2h: note on the spell which permanents' mana paid for it. Known when the floating mana
   * covered the cost: the permanents whose mana was floating. When more was floating than was spent
   * and it came from different kinds of permanents, the engine can't say which mana paid (`manaFromUnsure`).
   * Paid by hand (the pool didn't cover it): unknown, so "if mana from a Treasure was spent" is asked.
   */
  private noteManaSpent(seat: SeatId, cast: CastInfo, floatingBefore: number, due: number | undefined, self: boolean) {
    if (self) return;
    const key = String(seat);
    const after = poolTotal(this.snap.pool?.[key]);
    const spent = floatingBefore - after;
    if (due === 0) { cast.manaFrom = []; cast.manaFromIds = []; return; }
    if (spent <= 0 || (due !== undefined && spent < due)) return;
    const from = this.snap.manaFrom?.[key] ?? [];
    cast.manaFrom = from.map((x) => x.typeLine);
    cast.manaFromIds = from.map((x) => x.iid);
    if (from.every((x) => x.n !== undefined)) { cast.manaFromCounts = from.map((x) => x.n!); cast.manaFromSpent = spent; }
    if (after > 0 && new Set(from.map((x) => x.typeLine)).size > 1) cast.manaFromUnsure = true;
    // An emptied pool has no sources left; otherwise what floats may still be from any of them.
    if (after === 0) this.snap = { ...this.snap, manaFrom: { ...(this.snap.manaFrom ?? {}), [key]: [] } };
    this.spentSources = from;
  }
  /** The sources of the mana the cast being made spent (set by `noteManaSpent`, read once by `manaSpentTriggers`). */
  private spentSources: ManaSource[] = [];

  /**
   * "When that mana is spent to cast a creature spell, …": a mana ability's own rider (a delayed
   * trigger its record carries) and printed "when … mana is spent" triggers of the permanents whose
   * mana paid for this spell.
   */
  private manaSpentTriggers(seat: SeatId, iid: string, cast: CastInfo, ev: Extract<GameEvent, { kind: 'cast' }>, spellId: string | undefined) {
    const from = this.spentSources;
    this.spentSources = [];
    if (!from.length) return;
    const top = this.stack.items.find((i) => i.id === spellId);
    const spell = spellInfo(ev);
    const chars = charsFor(this.view, this.behaviourOf);
    const typesOf = (x: string) => { const o = (this.zoneOf(x) === 'battlefield' ? chars(x) : null) ?? objInfo(this.table, x); return o ? creatureTypes(o) : null; };
    const riders: Triggered[] = [];
    const seen = new Set<string>();
    for (const src of from) {
      const k = `${src.iid}:${src.face}:${src.index}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const b = recordNow(this.view, this.behaviourOf, src.iid);
      const a = b?.faces[src.face]?.abilities[src.index];
      if (!b || !a || a.kind !== 'activated') continue;
      for (const e of a.effects) {
        if (e.kind !== 'delayed' || e.event.on !== 'mana_spent') continue;
        const what = e.event.what;
        const fit = !what ? true : fitsObject({ ...what, quantifier: 'a', noun: undefined, controller: undefined, zone: undefined }, spell, {
          controller: seat, sourceIid: src.iid,
          creatureTypesOf: (which) => {
            if (which !== 'commander') return null;
            const cmd = Object.keys(this.table.cards).filter((x) => this.table.cards[x].commander && this.table.cards[x].owner === seat).flatMap((x) => { const t = typesOf(x); return t ? [t] : []; });
            return cmd.length ? cmd : null;
          },
        });
        if (fit === false) continue;
        if (fit === null || cast.manaFromUnsure) { this.note(`${b.name}: if its mana paid for ${ev.obj.name} the way the card says, its "when that mana is spent" ability triggers — put it on the stack by hand (the card's menu)`); continue; }
        const behaviour = { oracleId: `manaspent:${src.iid}`, name: b.name, source: 'reader', version: 1, schema: 1, faces: [{ name: b.name, abilities: [{ kind: 'triggered', event: e.event, effects: e.effects }] }] } as unknown as CardBehaviour;
        riders.push({ sourceIid: src.iid, controller: seat, behaviour, face: 0, index: 0, event: ev, copy: 0, context: { player: seat, iid, ...(top ? { stackId: top.id } : {}) }, caveats: [] });
      }
    }
    this.pushTriggers(riders);
    if (!cast.manaFromUnsure && this.hears('mana_spent')) this.fire([{ kind: 'mana_spent', seat, sources: from.map((x) => x.iid), obj: ev.obj, ...(top ? { stackId: top.id } : {}) }]);
  }

  // ── Actions ──

  /** Cast a spell (601.2). False: an effect was to cast it as it resolves and it isn't cast. */
  cast(...how: Parameters<Live['castSpell']>): false | void { return this.gather(() => this.withLedger(how[6], () => this.castSpell(...how))); }
  private castSpell(seat: SeatId, iid: string, targets: Record<string, Target[]> = {}, info: CastInfo = {}, modes?: number[], duringResolution = false, pay?: Payment, /** Cast by an effect that limits the spell's mana value (cascade, discover): the most it may be. */ mvMax?: number, /** … or that lets only some halves or faces of it be cast. */ parts?: (0 | 1)[]): false | void {
    const card = this.table.cards[iid];
    if (!card) throw new Error('That card is not at the table');
    // 723.3c: a prepared permanent's controller may cast the copy of its prepare spell, chosen in exile or on the permanent.
    const host = preparedHost(card);
    if (host) {
      if (this.table.cards[host]?.controller !== seat) throw new Error(`Only the player who controls ${nameOfCard(this.table, host)} may cast this copy (723.3c)`);
      if (duringResolution) { this.note(`${nameOfCard(this.table, iid)} isn't cast now: it is cast when its player has priority (723.3c)`); return false; }
      this.castPrepared(seat, host, targets, pay);
      return;
    }
    // "When you play a card exiled with this" (607.2a): known while it is still there.
    const exilers = exilersOf(this.table, this.snap.overlay, iid);
    if (!duringResolution && this.zoneOf(iid) === 'battlefield' && card.controller === seat && isPrepared(card) && prepareSpellOf(this.table.defs[card.copyOf ?? card.defId])) { this.castPrepared(seat, iid, targets, pay); return; }
    // A card with two halves (split, adventurer, Room): each half has its own timing, checked once the half is known.
    const twoHalves = !info.faceDown && !!layoutOf(this.table.defs[card.defId]);
    // 712.8b: an effect lets this player cast a modal double-faced card: as either face that is a spell and fits, their choice.
    if (duringResolution && info.face === undefined && !info.faceDown && !info.alt && isModalDfc(this.table.defs[card.defId])) {
      const whole = this.table.defs[card.defId];
      const open = castForms(whole).filter((f) => (mvMax === undefined || (f.manaValue ?? 0) <= mvMax) && (!parts || parts.includes(f.k)) && !this.uncastableNow(seat, iid, f.k));
      if (!open.length) { this.note(`${whole.name} isn't cast: neither face can be cast this way`); return false; }
      const a = open.length > 1 ? Number(this.choose({ kind: 'choose_option', seat, options: open.map((f) => `${f.name}${f.manaCost ? ` ${f.manaCost}` : ''}`), text: `${this.table.players[seat]?.name}: cast which face of ${whole.name}? (712.8b)`, ask: askKey('castWhich', { side: word('face'), card: whole.name }) })) : 0;
      if ((open[a] ?? open[0]).k === 1) return this.cast(seat, iid, targets, { ...info, face: 1 }, modes, duringResolution, pay, mvMax, parts);
    }
    // 712.11b: a modal double-faced card cast as its back face is cast when that face's type allows.
    const backDef = info.face === 1 && !info.faceDown ? this.table.defs[card.defId]?.faces?.[1] : undefined;
    if (info.face === 1 && (!backDef || !(isModalDfc(this.table.defs[card.defId]) || duringResolution))) throw new Error(`${this.table.defs[card.defId]?.name ?? 'That card'}: only its front face can be cast (712.8a)`);
    if (backDef && /\bLand\b/.test((backDef.typeLine ?? '').split(' — ')[0])) throw new Error(`${backDef.name} is a land: play it, don't cast it (305.9)`);
    // 305.9, 300.2a: a land card is played, never cast, whatever its other types (a two-part card: its own rules).
    const landFace = !backDef && !info.faceDown && !twoHalves ? this.table.defs[card.defId]?.faces?.[0]?.typeLine ?? (this.table.defs[card.defId]?.typeLine ?? '').split(' // ')[0] : '';
    // (Only for a card this player sees: a refusal never names a card deeper in a library or in another hand.)
    const landSeen = this.zoneOf(iid) === 'library' ? this.table.players[seat]?.zones.library[0] === iid : this.zoneOf(iid) !== 'hand' || !!this.table.players[seat]?.zones.hand.includes(iid);
    if (landSeen && /\bLand\b/.test(landFace.split(' — ')[0])) throw new Error(`${this.table.defs[card.defId]?.name ?? 'That card'} is a land: play it, don't cast it (305.9)`);
    // What the spell is when it isn't the card as printed: a back face, bestowed (601.3b, 702.103b: an Aura spell, not a creature
    // spell), disturbed, prototyped, face down. Timing, permissions and "can't cast" rules look at that. (A half: once it is known.)
    const wholePart = info.faceDown ? FACE_DOWN_PART : twoHalves && (info.half === undefined || info.half === 'fuse') ? undefined : castPart(this.table.defs[card.defId], info);
    if (!duringResolution && !twoHalves) this.checkTiming(seat, iid, { kind: 'cast', ...(wholePart ? { part: wholePart, typeLine: wholePart.typeLine } : info.alt === 'sneak' ? { typeLine: 'Instant' } /* 702.190a: any time you could cast an instant (the step is checked with the cost) */ : {}) });
    // "You may cast that card" (an impulse draw, a card exiled from someone's library): a grant covers it wherever it is.
    const grant = this.grantFor(seat, iid);
    const zone = (Object.keys(this.table.players[seat].zones) as ZoneId[])
      .find((z) => this.table.players[seat].zones[z].includes(iid)) ?? (grant || duringResolution ? this.whereIs(iid)?.zone : undefined); // an effect that casts another player's card as it resolves
    // (Another player's graveyard or exile: a permission is needed, and there is none, or it was used, 601.3.)
    if (!zone && ['graveyard', 'exile'].includes(this.whereIs(iid)?.zone ?? '')) throw new Error('Nothing lets you cast that card now (601.3)');
    if (!zone || zone === 'battlefield') throw new Error('Cast it from your hand, command zone, graveyard, exile or the top of your library');
    if (this.stack.items.some((i) => i.source.iid === iid && i.kind === 'spell')) throw new Error('It is already on the stack');
    // 601.3: from the top of the library only when something lets you ("you may cast spells from the top of your library").
    if (zone === 'library' && !duringResolution) this.permissionFor(seat, iid, zone, 'cast', undefined, info.faceDown ? FACE_DOWN_PART : undefined);
    // 702.185a: a card its own warp ability exiled is cast by its owner only once the turn it was exiled has ended.
    if (zone === 'exile' && grant?.warped && !duringResolution && (grant.turn ?? 0) >= this.table.turn) throw new Error(`${nameOfCard(this.table, iid)}: it was exiled by warp this turn — its owner may cast it once this turn has ended (702.185a)`);
    // 702.170d: a plotted card is cast only on a later turn, in its owner's main phase, with an empty stack.
    if (zone === 'exile' && grant?.plotted && !duringResolution && ((grant.turn ?? 0) >= this.table.turn || this.table.activeSeat !== seat || !/^main/.test(this.table.step ?? '') || this.stack.items.length)) throw new Error(`${nameOfCard(this.table, iid)}: a plotted card is cast in your own main phase with an empty stack, on a later turn than it became plotted (702.170d)`);
    // (601.3: a card exiled some other way has no warp permission, 702.185b: the player is asked below, like any cast from exile.)
    const def = this.table.defs[card.defId];
    const b = this.behaviourOf(card.copyOf ?? card.defId);
    // 101.2: "can't cast spells" also stops a spell an effect lets you cast as it resolves (cascade, "you may cast it").
    // (A card with two halves and none named yet: each is judged as the choice is offered, below.)
    const barred = (as: SpellPart | undefined, x?: number): boolean => {
      const v = castVerdict(this.view, this.behaviourOf, seat, iid, zone as ZoneId, as, x);
      if (v.refuse && !duringResolution) throw new Error(v.refuse);
      const word = v.refuse ? `${as?.name || def?.name || 'That card'} isn't cast: ${v.refuse}` : v.check;
      if (word) this.note(word);
      return !!v.refuse;
    };
    if (!(twoHalves && !wholePart) && barred(wholePart)) return false;
    // 702.37c, 118.9a: face down is an alternative cost ({3}) too.
    const sole = info.faceDown && !duringResolution ? onlyAlternative(this.view, this.behaviourOf, seat, iid) : null;
    if (sole) throw new Error(`${nameOfCard(this.table, iid)}: cast this way it costs ${sole.life ? 'life equal to its mana value' : sole.free ? 'nothing' : sole.cost}; it can't be cast face down for {3} instead (118.9a)`);
    // 601.3, 702.37c: face down too it is cast from a graveyard or exile only when something lets a spell like that be cast from there.
    if (info.faceDown && (zone === 'graveyard' || zone === 'exile') && !duringResolution && !grant) this.permissionFor(seat, iid, zone, 'cast', undefined, FACE_DOWN_PART);
    if (info.faceDown === 'morph' || info.faceDown === 'megamorph' || info.faceDown === 'disguise') { this.castFaceDown(seat, iid, info.faceDown, zone, pay, grant, exilers); return; }
    const cast: CastInfo = { ...info, from: zone, ...(zone === 'command' ? { commanderTax: commanderTax(this.table, seat, card.defId) } : {}) };
    // "You may cast this card from your graveyard …. If you do, …": cast through its own permission (the engine's word, never the phone's).
    delete cast.ownPermission;
    delete cast.splitSecond;
    delete cast.sacrificed;
    // 702.62a: suspend is no cost to cast a card with: it exiles the card, and its last-counter trigger casts it.
    if (cast.alt === 'suspend' && !duringResolution) throw new Error(`${def?.name ?? 'That card'}: suspend isn't a way to cast it (702.62a): suspend it from your hand, and it is cast when its last time counter is removed`);
    if (!duringResolution) delete cast.exileAfter;
    // 608.2g: "you may cast that card" as something resolves, with nothing said about its cost: it is paid like any cast.
    // (For its miracle or madness cost too, 702.94a, 702.35a: agreed to in the trigger's own question, charged here.)
    const forKeyword = (cast.alt === 'miracle' || cast.alt === 'madness') && !!cast.altCost;
    const paidNow = duringResolution && !cast.free && (!cast.alt || forKeyword);
    if (paidNow && !cast.alt && this.table.defs[card.defId]?.manaCost === '' && !defManaValue(this.table.defs[card.defId])) { this.note(`${nameOfCard(this.table, iid)} isn't cast: it has no mana cost, so its cost can't be paid (118.6)`); return false; }
    // 118.9a: only one alternative cost: "without paying its mana cost" can't be claimed together with another one
    // (retrace and prototype are not alternative costs).
    if (info.free && info.alt && !duringResolution && (ALT_KINDS as readonly string[]).includes(info.alt) && info.alt !== 'retrace' && info.alt !== 'prototype' && info.alt !== 'jump-start') throw new Error(`${def?.name ?? 'That spell'}: only one alternative cost can be applied to a spell (118.9a): cast it with ${info.alt === 'other' ? 'its other cost' : info.alt} or without paying its mana cost, not both`);
    if ((zone === 'graveyard' || zone === 'exile') && !cast.alt && !duringResolution && !grant) {
      const way = ownPlayFrom(this.view, this.behaviourOf, seat, iid);
      if (way.own) {
        cast.ownPermission = true;
        if (way.others.length) this.note(`${def?.name}: taken as cast through its own permission; if it was cast with ${way.others.join(' or ')} instead, undo what "if you do" gave it`);
      }
    }
    // "You may cast this card from your graveyard using its bestow ability": from there, that is the only way.
    if (zone === 'graveyard' && !cast.alt && !duringResolution && !grant && bestowFromGraveyard(this.behaviourOf, card.copyOf ?? card.defId)) cast.alt = 'bestow';
    // "… without paying its mana cost" (118.9): the grant says so.
    if (grant?.free && !info.alt) cast.free = true;
    // "Pay life equal to its mana value rather than paying its mana cost" (118.9): no mana; the life is paid as it's cast.
    // It isn't a choice ("if you cast a spell this way, …"), and only one alternative cost can be applied (118.9a).
    const byLife = !!grant?.lifeForCost && !duringResolution;
    if (byLife && info.alt && !NOT_ALTERNATIVE.has(info.alt)) throw new Error(`${nameOfCard(this.table, iid)}: cast this way it costs life equal to its mana value; no other alternative cost can be applied (118.9a)`);
    if (byLife) cast.free = true;
    // (601.2b: what the action itself announced; the rest is asked below, after its mana sources were named.)
    const modesAsked = !modes;
    const who = this.table.players[seat]?.name;
    // 709.3: a split card: which half (or both, fused from the hand, 702.102a). An adventurer card: the
    // permanent, or its Adventure (an instant or sorcery with its own name, cost and type). A Room
    // (709.5): either door. Each half is cast when its own type allows.
    const halves = halvesOf(def);
    const layout = layoutOf(def);
    const spellFace = (k: number) => !!b?.faces[k]?.abilities.some((a) => a.kind === 'spell');
    const isSplit = layout === 'split' && !!b && b.faces.length === 2 && spellFace(0) && spellFace(1);
    const isAdventure = layout === 'adventure' && !!b && b.faces.length === 2 && spellFace(1);
    const isRoom = layout === 'room';
    const twoWay = !!halves && (isSplit || isAdventure || isRoom);
    if (twoWay) {
      const state = { stack: this.stack, pending: this.snap.pending, cleanupAgain: this.snap.cleanupAgain };
      // 608.2g: a spell an effect casts as it resolves ignores timing (cascade into a sorcery half), but the player still picks the half.
      const problem = (k: number) => (duringResolution ? null : timingProblem(this.view, state, this.behaviourOf, seat, iid, { kind: 'cast', typeLine: halves![k].typeLine, half: k }));
      // 702.85a / 701.57a: the spell as cast must itself be within the mana value the effect allows.
      const within = (k: number) => !(parts && !parts.includes(k as 0 | 1)) && (mvMax === undefined || (isAdventure && k === 0 ? defManaValue(def) ?? halfManaValue(halves![0].manaCost) : halfManaValue(halves![k].manaCost)) <= mvMax);
      // An adventurer card exiled "on an adventure" is cast from there as the permanent only.
      const away = isAdventure && zone === 'exile' && (this.snap.adventures ?? []).includes(iid);
      // 305.9, 716.3: an adventurer card whose permanent part is a land is played as a land, never cast; only its Adventure is a spell.
      const landPart = isAdventure && /\bLand\b/.test(halves![0].typeLine.split(' — ')[0]);
      if (landPart && !duringResolution && (away || cast.half === 0)) throw new Error(`${halves![0].name} is a land: play it, don't cast it (305.9)`);
      // 702.127b: a half with aftermath is cast only from the graveyard.
      const aftermath = (k: number) => isSplit && b!.faces[k].abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'aftermath');
      // 702.127a, 709.3a: from the graveyard only the aftermath half has a permission of its own; the other half
      // is offered there only when something lets its controller cast spells from the graveyard.
      const yardOnlyAftermath = isSplit && zone === 'graveyard' && !duringResolution && !grant && (aftermath(0) || aftermath(1))
        && !liveStatics(this.view, this.behaviourOf).some((s) => s.effect.kind === 'play_from' && s.controller === seat && s.effect.zone === 'graveyard');
      const can = ([0, 1] as const).filter((k) => !(away && k === 1) && !(landPart && k === 0) && !(aftermath(k) && zone !== 'graveyard' && cast.half === undefined) && !(yardOnlyAftermath && !aftermath(k) && cast.half === undefined) && within(k)
        && !(duringResolution && (isSplit || isAdventure) && this.uncastableNow(seat, iid, k)));
      if (cast.half === undefined) {
        const open = can.filter((k) => !problem(k));
        if (!open.length && duringResolution) { this.note(`${def.name} isn't cast: neither part can be cast this way`); return false; }
        if (!open.length) throw new Error(problem(can[0])!);
        // (702.102d: fused, its mana value is both halves' together.)
        const canFuse = isSplit && zone === 'hand' && open.length === 2 && (mvMax === undefined || halfManaValue(halves![0].manaCost) + halfManaValue(halves![1].manaCost) <= mvMax) && b!.faces.some((f) => f.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'fuse'));
        const choices: { half: 0 | 1 | 'fuse'; label: string }[] = [
          ...open.map((k) => ({ half: k, label: `${halves![k].name}${halves![k].manaCost ? ` ${halves![k].manaCost}` : ''}${isAdventure && k === 1 ? (isOmen(def) ? ' (omen)' : ' (adventure)') : ''}` })),
          ...(canFuse ? [{ half: 'fuse' as const, label: `Both (fused)${halves!.every((h) => h.manaCost) ? ` ${halves!.map((h) => h.manaCost).join('')}` : ''}` }] : []),
        ];
        if (choices.length === 1) cast.half = choices[0].half;
        else {
          const a = Number(this.choose({ kind: 'choose_option', seat, options: choices.map((c) => c.label), text: `${who}: cast which ${isRoom ? 'door' : isAdventure ? 'part' : 'half'} of ${def.name}? (${isRoom ? '709.5' : isAdventure ? (isOmen(def) ? '721.3' : '716.3') : '709.3'})`, ask: askKey('castWhich', { side: word(isRoom ? 'door' : isAdventure ? 'part' : 'half'), card: def.name }) }));
          cast.half = (choices[Number.isInteger(a) && a >= 0 && a < choices.length ? a : 0]).half;
        }
      } else {
        if (cast.half !== 'fuse' && !can.includes(cast.half)) throw new Error(`${def.name}: it was exiled on an adventure, so only ${halves![0].name} can be cast from there`);
        // (The half without aftermath, named outright from the graveyard: by hand, with the usual word.)
        // 702.102a: both halves together only from the hand.
        if (cast.half === 'fuse' && zone !== 'hand') throw new Error(`${def.name}: both halves are cast together (fused) only from your hand (702.102a)`);
        if (yardOnlyAftermath && cast.half !== 'fuse' && !aftermath(cast.half)) this.permissionFor(seat, iid, zone as ZoneId, 'cast');
        const p = cast.half === 'fuse' ? problem(0) ?? problem(1) : problem(cast.half);
        if (p) throw new Error(p);
      }
    }
    const face = backDef ? 1 : (isSplit || isAdventure) && cast.half !== undefined && cast.half !== 'fuse' ? cast.half : 0;
    const half = twoWay && (cast.half === 0 || cast.half === 1) ? halves![cast.half] : null;
    // The spell as cast: a half or a back face has only its own name, mana cost, types and text on the stack (709.3b, 712.8c);
    // bestowed it is an Aura, prototyped it has the other cost, colours and size (702.103b, 719.3b). Undefined: the card as printed.
    const part = castPart(def, { half: twoWay ? cast.half : undefined, face: backDef ? 1 : undefined, alt: cast.alt });
    if (twoHalves && !wholePart && barred(part)) return false;
    const front = def.faces?.[0];
    const castName = part?.name ?? front?.name ?? def.name;
    const castType = part?.typeLine ?? front?.typeLine ?? def.typeLine ?? '';
    const castCost = part ? part.manaCost ?? null : ownManaCost(def);
    // 118.6, 118.6a: a card known to have no mana cost (an empty one, not {0}) can't be cast by paying it: only for an
    // alternative cost or "without paying its mana cost". (A cost the table doesn't know, null, is left to the player.)
    if (!duringResolution && !cast.free && !cast.alt && !(grant as { cost?: string } | undefined)?.cost && !info.faceDown && !backDef && !half && def.manaCost === '' && !defManaValue(def) && !/\bLand\b/.test((def.typeLine ?? '').split(' — ')[0])) throw new Error(`${def.name}: it has no mana cost, so it can't be cast by paying one — only for an alternative cost or when an effect lets you cast it without paying its mana cost (118.6)`);
    const castValue = part ? part.manaValue : defManaValue(def);
    // (202.3, 709.3b, 712.6e: the mana value of the half or face being cast.)
    const lifeCost = byLife ? castValue ?? defManaValue(def) ?? 0 : null;
    // 119.4: life can be paid only by a player whose life total is at least the payment.
    if (lifeCost && (this.table.players[seat]?.life ?? 0) < lifeCost) throw new Error(`${def?.name}: you need ${lifeCost} life to pay for it (119.4)`);
    if (lifeCost && cantPayLife(this.view, this.behaviourOf, seat, lifeCost)) throw new Error(`${def?.name}: you can't pay ${lifeCost} life — ${cantPayLife(this.view, this.behaviourOf, seat, lifeCost)}`);
    const lifePaid: TableEvent[] = lifeCost ? [{ type: 'life', seat, delta: -lifeCost }] : [];
    this.ledger.take(lifePaid);
    // 709.3b, 712.6e: the colours of the half or face being cast (a fused spell has both halves', 709.4d).
    const castColors = part?.colors ?? def.colors ?? [];
    const asAdventure = isAdventure && cast.half === 1;
    // 702.127: a half with aftermath is cast from the graveyard (and only from there), and exiled afterwards.
    if (isSplit && b!.faces[face].abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'aftermath')) {
      if (zone !== 'graveyard' && !duringResolution) throw new Error(`${halves![face].name}: aftermath — cast this half only from your graveyard (702.127b)`);
      cast.alt = 'aftermath';
    }
    // 601.3: from a graveyard or exile only when something lets you: an effect's permission, a "you may cast … from …"
    // ability, or a way of casting that works from there (flashback, escape, …; back from an adventure). With
    // nothing the engine sees the player is asked (a card the engine can't read may allow it): never cast in silence.
    if ((zone === 'graveyard' || zone === 'exile') && !duringResolution && !grant && !(cast.alt && ['flashback', 'escape', 'retrace', 'disturb', 'foretell', 'aftermath', 'jump-start', 'beam me up'].includes(cast.alt))
      && !(cast.alt === 'bestow' && zone === 'graveyard' && bestowFromGraveyard(this.behaviourOf, card.copyOf ?? card.defId))
      && !(zone === 'exile' && (this.snap.adventures ?? []).includes(iid))
      && !b?.faces[0].abilities.some((a) => a.kind === 'static' && a.effect.kind === 'play_from' && a.effect.zone === zone && (cast.ownPermission || a.effect.using))) this.permissionFor(seat, iid, zone, 'cast');
    const idx = b?.faces[face].abilities.findIndex((a) => a.kind === 'spell') ?? -1;
    // 601.2b: modes, X and optional costs are chosen as the spell is cast, so ask them now.
    const spell = b && idx >= 0 ? b.faces[face].abilities[idx] : null;
    // (What it certainly costs besides: whatever is chosen before that leaves enough to pay it, 118.10.)
    this.ledger.later = spell?.kind === 'spell' ? spell.additionalCosts ?? [] : [];
    if (spell?.kind === 'spell') {
      const modal = spell.effects.find((e) => e.kind === 'choose_modes');
      if (modal && modal.kind === 'choose_modes') {
        // 700.2a / 601.2c: a mode whose target has no legal choice can't be chosen; without enough
        // choosable modes the spell can't be cast at all.
        const options = modeWords(part?.text ?? def.oracleText, modal.modes);
        const unavailable = this.unavailableModes(b!, face, idx, iid, seat, modal.modes.length, cast);
        const free = roomFor(modal, unavailable);
        if (free < modal.min) throw new Error(`${def.name}: ${modal.min > 1 ? `${modal.min} of its modes need` : 'every mode needs'} a legal target and ${free ? `only ${free} has one` : 'none has one'} (700.2a, 601.2c)`);
        // "If you control a commander as you cast this spell, you may choose both instead": judged as it's cast (601.2b).
        // 601.4: a choice made later while casting may be counted on now: "if this spell was kicked, choose any number
        // instead" asks the kicker before the modes, and the modes are then held to that answer.
        if (modal.allIf && JSON.stringify(modal.allIf).includes('kicked') && cast.kicked === undefined) {
          const k = b!.faces[face].abilities.find((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'kicker');
          if (k?.kind === 'keyword') cast.kicked = this.choose({ kind: 'pay', seat, costs: `the kicker${k.param ? ` ${k.param}` : ''}`, text: `${who}: kick ${def.name}? (kicked, it may have more of its modes)`, ask: askKey('kickModes', { card: def.name }) }) ? 1 : 0;
        }
        // 702.42a: entwine: all the modes may be chosen instead of the number given, for its additional cost.
        const entwine = b!.faces[face].abilities.some((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'entwine') && !Object.keys(unavailable).length;
        // (Kicked, some let any number be chosen, none included, 107.1c.)
        const most = entwine || (modal.allIf && evalCondition(modal.allIf, { table: this.table, overlay: this.snap.overlay, controller: seat, sourceIid: iid, memory: this.snap.overlay.memory, infoOf: charsFor(this.view, this.behaviourOf), cast }) === true) ? modal.modes.length : modal.max;
        // 700.2d: a list sent with the cast is held to the same rules as an answer: no mode twice, only modes the card has.
        if (modes && ((!modal.repeat && new Set(modes).size !== modes.length) || modes.some((m) => !Number.isInteger(m) || m < 0 || m >= modal.modes.length))) throw new Error(`${def.name}: ${!modal.repeat && new Set(modes).size !== modes.length ? "the same mode can't be chosen twice (700.2d)" : 'there is no such mode (700.2a)'}`);
        if (modes && modes.length > most) throw new Error(`${def.name}: choose ${modal.min === most ? modal.min : `${modal.min} to ${most}`} mode${most === 1 ? '' : 's'} (700.2a)`);
        const least = modal.minIf !== undefined && most > modal.max && !entwine ? modal.minIf : modal.min;
        if (!modes) {
          const a = this.choose({ kind: 'choose_modes', seat, options, min: least, max: most, text: `${who}: choose ${entwine ? `${modal.min === modal.max ? modal.min : `${modal.min} to ${modal.max}`}, or all ${most} with entwine (702.42a)` : least === most ? least : `${least} to ${most}`} for ${def.name}`, ask: askKey(entwine ? (modal.min === modal.max ? 'modesEntwine' : 'modesRangeEntwine') : least === most ? 'modes' : 'modesRange', { n: entwine ? modal.min : least, max: entwine ? modal.max : most, all: most, card: def.name }), ...(Object.keys(unavailable).length ? { unavailable } : {}), ...(modal.repeat ? { repeat: true as const } : {}) }) as string[];
          modes = onceEach(modal, a.map(Number).filter((n) => n >= 0 && n < modal.modes.length));
        }
        const bad = modes.find((m) => unavailable[String(m)]);
        if (bad !== undefined) throw new Error(`${def.name}: "${options[bad] ?? `mode ${bad + 1}`}" has no legal target, choose another mode (700.2a, 601.2c)`);
      }
      // 700.2a: at least the minimum number of modes (and no more than the maximum).
      const entwined = !!modal && modal.kind === 'choose_modes' && !!modes && modes.length === modal.modes.length && modes.length > modal.max && !!b?.faces[face].abilities.some((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'entwine');
      if (modal && modal.kind === 'choose_modes' && modes && (modes.length < (modal.minIf !== undefined && cast.kicked ? modal.minIf : modal.min) || (!modal.allIf && !entwined && modes.length > modal.max))) {
        throw new Error(`${def.name}: choose ${modal.min === modal.max ? modal.min : `${modal.min} to ${modal.max}`} mode${modal.max === 1 ? '' : 's'} (700.2a)`);
      }
    }
    // 601.2b / 107.3: X is chosen as it's cast — for any spell with {X} in its cost or X in its effects (a Hydra too).
    // 107.3b: cast without paying its mana cost (cascade, "you may cast it without paying"): X is 0, nothing to choose.
    if ((cast.x === undefined || byLife) && cast.free && /\{X\}/.test(castCost ?? def.manaCost ?? '')) cast.x = 0;
    // (An effect's free cast: X written only in an additional cost or the effects is still chosen, 107.3b is about {X} in the mana cost.)
    if (cast.x === undefined && (!duringResolution || paidNow || (!/\{X\}/.test(castCost ?? '') && !!spell && spell.kind === 'spell' && !!spell.additionalCosts?.some((c) => JSON.stringify(c).includes('"X"')))) && (/\{X\}/.test(castCost ?? '') || (spell?.kind === 'spell' && JSON.stringify(spell.effects).includes('"X"')))) {
      cast.x = Math.max(0, Number(this.choose({ kind: 'number', seat, text: `${who}: choose X for ${def.name}`, ask: askKey('chooseX', { name: def.name }) })) || 0);
    }
    // "X can't be 0" (Lair of the Hydra, some X spells): refused as it's cast.
    if (cast.x === 0 && !duringResolution && /\{X\}/.test(castCost ?? '') && xCantBeZero({ oracleText: part?.text ?? def.oracleText })) throw new Error(`${def.name}: X can't be 0`);
    // 601.3a, 202.3e: its mana value counts the X chosen: "can't cast spells with even mana values" is asked again now.
    if (/\{X\}/.test(castCost ?? '') && barred(part, cast.x ?? 0)) return false;
    const kicker = b?.faces[face]?.abilities.find((a) => a.kind === 'keyword' && /^(multi)?kicker$/.test(a.name.toLowerCase()));
    if (kicker && cast.kicked === undefined) {
      const multi = kicker.kind === 'keyword' && kicker.name.toLowerCase() === 'multikicker';
      // (What it costs and what it buys: nothing else tells the player why they would.)
      const kickCost = kicker.kind === 'keyword' ? kicker.param ?? '' : '', bought = boughtWith(b?.faces[face]?.abilities, 'kicked'), kickGives = effectsWords(bought);
      cast.kicked = multi
        ? Math.max(0, Number(this.choose({ kind: 'number', seat, text: `${who}: how many times is ${def.name} kicked${kickCost ? ` (${kickCost} each time)` : ''}?${kickGives ? ` Kicked: ${kickGives}` : ''}`, ask: kickGives ? askKey('kickTimesFor', { card: def.name, cost: { cost: kickCost }, do: doing(bought, {}, undefined, kickGives) }) : askKey('kickTimes', { card: def.name }) })) || 0)
        : this.choose({ kind: 'pay', seat, costs: `the kicker${kickCost ? ` ${kickCost}` : ''}`, text: `${who}: kick ${def.name}${kickCost ? ` (${kickCost})` : ''}?${kickGives ? ` Kicked: ${kickGives}` : ''}`, ask: kickGives ? askKey('kickFor', { name: def.name, cost: { cost: kickCost }, do: doing(bought, {}, undefined, kickGives) }) : askKey('kick', { name: def.name }) }) ? 1 : 0;
    }
    // 702.166a: bargain — "you may sacrifice an artifact, enchantment, or token" as it's cast; said on the spell either way.
    const bargain: TableEvent[] = [];
    const hasKeyword = (n: string) => b?.faces[face].abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === n);
    if (hasKeyword('bargain') && cast.bargained === undefined) {
      const chars = charsFor(this.view, this.behaviourOf);
      const rules = this.rules;
      const can = this.freeFor(seat, iid, controlledBy(this.table, seat).filter((x) => {
        const o = chars(x);
        return !!o && (o.isToken || /\b(artifact|enchantment)\b/i.test(o.typeLine.split(' — ')[0])) && !rules.cantSacrifice(x);
      }), 'give');
      const bargained = boughtWith(b?.faces[face]?.abilities, 'bargained'), bargainGives = effectsWords(bargained);
      const a = can.length ? (this.choose({ kind: 'choose_objects', gives: 'sacrifice', seat, among: can, min: 0, max: 1, none: "Don't bargain", text: `${who}: bargain ${def.name}? Sacrifice an artifact, enchantment or token (702.166a)${bargainGives ? `. Bargained: ${bargainGives}` : ''}`, ask: bargainGives ? askKey('thenAlso', { ask: { said: [askKey('bargain', { card: def.name })], sep: '' }, do: doing(bargained, {}, undefined, bargainGives) }) : askKey('bargain', { card: def.name }) }) as string[]) : [];
      const pick = a.find((x) => can.includes(x));
      cast.bargained = !!pick;
      if (pick) bargain.push({ type: 'move', seat, iids: [pick], to: 'graveyard', sacrifice: true });
      this.ledger.take(bargain);
    }
    // 702.174a: gift — "you may choose an opponent" as it's cast (the gift is promised); said on the spell either way.
    if (hasKeyword('gift') && cast.gift === undefined) {
      const opps = opponentsOf(this.table, seat).filter((x) => x !== GOLDFISH);
      // (What the promise costs them is what the choice turns on: 702.174d-i.)
      const giftIs = this.giftEffects(iid), giftSays = giftIs ? effectsWords(giftIs) : '';
      const a = opps.length ? (this.choose({ kind: 'choose_objects', seat, among: opps.map((x) => `p${x}`), min: 0, max: 1, none: 'No gift', text: `${who}: ${def.name} — promise which opponent the gift? (702.174a)${giftSays ? ` If you do, ${giftSays}` : ''}`, ask: giftSays ? askKey('giftOf', { card: def.name, do: doing(giftIs!, {}, undefined, giftSays) }) : askKey('gift', { card: def.name }) }) as string[]) : [];
      const n = a.length ? Number((a[0] ?? '').slice(1)) : NaN;
      cast.gift = opps.includes(n) ? n : null;
    }
    // 702.175a: offspring — "you may pay an additional [cost] as you cast this spell"; paid, it makes a 1/1 token copy of itself as it enters.
    const offspring = hasKeyword('offspring');
    const offspringMana = offspring?.kind === 'keyword' && /^(\{[^}]+\})+$/.test((offspring.param ?? '').trim()) ? offspring.param!.trim() : null;
    if (offspring?.kind === 'keyword' && cast.offspring === undefined) {
      if (!offspringMana) this.note(`${def.name}: the engine can't charge its offspring cost (${offspring.param ?? 'see the card'}) — to use it, pay it by hand and, when it enters, create a token that's a copy of it except it's 1/1 (702.175a)`);
      else cast.offspring = !!this.choose({ kind: 'pay', seat, costs: `the offspring cost ${offspringMana}`, text: `${who}: pay ${def.name}'s offspring cost ${offspringMana}? (When it enters, you create a 1/1 token copy of it, 702.175a)`, ask: askKey('offspring', { card: def.name, cost: offspringMana }) });
    }
    // 601.2b/f: additional mana chosen as it's cast: kicker (702.33), escalate (702.120: each mode beyond the
    // first), spree (702.172: each chosen mode's own cost); offering (702.48) takes a sacrificed permanent's cost off.
    const extras: ExtraCost[] = [];
    let replicated = 0;
    let conspired = false;
    // 601.2b/f, 601.2h: the non-mana part of a chosen additional cost (a kicker that sacrifices a creature), paid with the other costs.
    const chosenCosts: Cost[] = [];
    const offered: TableEvent[] = [];
    // (118.9d, 601.2f: "without paying its mana cost" waives the mana cost only: a chosen kicker, escalate or spree cost is still paid.)
    {
      const kw = (n: string) => { const k = b?.faces[face].abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === n); return k && k.kind === 'keyword' ? k : undefined; };
      const mana = (p?: string) => (p && /^(\{[^}]+\})+$/.test(p.trim()) ? p.trim() : null);
      if (kicker?.kind === 'keyword' && cast.kicked) {
        const m = mana(kicker.param);
        // A kicker cost in the record's own terms ("Kicker—Sacrifice a creature", "{1}, pay 2 life"): mana on the total, the rest paid with the other costs.
        const kc = m ? null : keywordCost(kicker);
        const label = cast.kicked > 1 ? `kicked ${cast.kicked} times` : 'kicker';
        const asked = info.kicked === undefined ? { asked: true } : {};
        if (m) extras.push({ mana: m.repeat(cast.kicked), label, ...asked });
        else if (kc) {
          const km = kc.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
          if (km) extras.push({ mana: km.repeat(cast.kicked), label, ...asked });
          for (let i = 0; i < cast.kicked; i++) chosenCosts.push(...kc.filter((c) => c.kind !== 'mana'));
        } else this.note(`${def.name}: pay the kicker cost by hand (${kicker.param ?? 'see the card'})`);
      }
      if (cast.offspring && offspringMana) extras.push({ mana: offspringMana, label: 'offspring', ...(info.offspring === undefined ? { asked: true } : {}) });
      // 702.56a: replicate: its cost may be paid any number of times as it is cast; a cast trigger copies it once for each.
      const rep = kw('replicate');
      if (rep) {
        const m = mana(rep.param);
        if (!m) this.note(`${def.name}: the engine can't charge its replicate cost (${rep.param ?? 'see the card'}) — pay it and copy the spell by hand, once for each time you paid it (702.56a)`);
        else {
          replicated = Math.max(0, Math.min(99, Math.floor(Number(cast.replicated ?? this.choose({ kind: 'number', seat, text: `${who}: ${def.name} — replicate ${m}: pay it how many times? (One copy for each; 0 for none) (702.56a)`, ask: askKey('replicate', { card: def.name, cost: m }) })) || 0)));
          cast.replicated = replicated;
          if (replicated) extras.push({ mana: m.repeat(replicated), label: replicated > 1 ? `replicate ${replicated} times` : 'replicate', ...(info.replicated === undefined ? { asked: true } : {}) });
        }
      }
      // 702.78a: conspire: as an additional cost, you may tap two untapped creatures you control that each share a
      // colour with it; when you cast it, if you did, a cast trigger copies it (new targets allowed).
      if (kw('conspire')) {
        const chars = charsFor(this.view, this.behaviourOf);
        const able = this.freeFor(seat, iid, controlledBy(this.table, seat), 'tap').filter((x) => {
          const o = chars(x) ?? objInfo(this.table, x);
          return !this.table.cards[x].tapped && !!o && /\bCreature\b/i.test(o.typeLine.split(' — ')[0]) && (o.colors ?? []).some((c) => castColors.includes(c));
        });
        if (able.length < 2) { if (castColors.length) this.note(`${def.name}: conspire not possible — you don't control two untapped creatures that share a colour with it (702.78a)`); }
        else {
          const a = this.choose({ kind: 'choose_objects', seat, among: able, min: 0, max: 2, allOrNone: true, none: 'No conspire', text: `${who}: ${def.name} — conspire: tap two untapped creatures you control that share a colour with it to copy it? (702.78a)`, ask: askKey('conspire', { card: def.name }) }) as string[];
          const picked = [...new Set(a)].filter((x) => able.includes(x));
          if (picked.length === 1) throw new Error(`${def.name}: conspire taps two creatures, not one (702.78a)`);
          if (picked.length === 2) { offered.push({ type: 'tap', seat, iids: picked, tapped: true }); this.ledger.take(offered); conspired = true; }
        }
      }
      // 702.157a: squad: paid any number of times as it is cast; as it enters, one token copy of it for each.
      const squad = kw('squad');
      if (squad) {
        const m = mana(squad.param);
        const sc = m ? [{ kind: 'mana' as const, mana: m }] : keywordCost(squad);
        if (!sc) this.note(`${def.name}: the engine can't charge its squad cost (${squad.param ?? 'see the card'}) — pay it by hand and, when it enters, create a token copy of it for each time you paid it (702.157a)`);
        else {
          const n = Math.max(0, Math.min(30, Math.floor(Number(cast.squad ?? this.choose({ kind: 'number', seat, text: `${who}: ${def.name} — squad ${squad.param ?? ''}: pay it how many times? (One token copy for each as it enters; 0 for none) (702.157a)`, ask: askKey('squad', { card: def.name, cost: squad.param ?? '' }) })) || 0)));
          cast.squad = n;
          const sm = sc.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
          if (n && sm) extras.push({ mana: sm.repeat(n), label: n > 1 ? `squad ${n} times` : 'squad', ...(info.squad === undefined ? { asked: true } : {}) });
          for (let i = 0; i < n; i++) chosenCosts.push(...sc.filter((c) => c.kind !== 'mana'));
        }
      }
      // 702.42a: every mode chosen through entwine: its cost is added (mana on the total, anything else paid with the other costs).
      const ent = kw('entwine');
      const entModal = spell?.kind === 'spell' ? spell.effects.find((e) => e.kind === 'choose_modes') : undefined;
      if (ent && entModal?.kind === 'choose_modes' && modes && modes.length === entModal.modes.length && modes.length > entModal.max) {
        const ec = mana(ent.param) ? [{ kind: 'mana' as const, mana: mana(ent.param)! }] : keywordCost(ent);
        if (!ec) this.note(`${def.name}: pay its entwine cost by hand (${ent.param ?? 'see the card'}) (702.42a)`);
        else {
          const em = ec.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
          if (em) extras.push({ mana: em, label: 'entwine', ...(modesAsked ? { asked: true } : {}) });
          chosenCosts.push(...ec.filter((c) => c.kind !== 'mana'));
        }
      }
      const esc = mana(kw('escalate')?.param);
      if (esc && modes && modes.length > 1) extras.push({ mana: esc.repeat(modes.length - 1), label: `escalate, ${modes.length} modes`, ...(modesAsked ? { asked: true } : {}) });
      const modal = spell?.kind === 'spell' ? spell.effects.find((e) => e.kind === 'choose_modes') : undefined;
      if (modal?.kind === 'choose_modes' && modal.modeCosts && modes) for (const m of modes) { const c = mana(modal.modeCosts[m]); if (c) extras.push({ mana: c, label: `mode ${m + 1}`, ...(modesAsked ? { asked: true } : {}) }); }
      // 702.48a: "[quality] offering": you may sacrifice one; its mana cost comes off, and the spell may be cast like an instant.
      const offer = kw('offering') && !duringResolution && !cast.free ? this.freeFor(seat, iid, offeringChoices(this.view, this.behaviourOf, seat, iid, charsFor(this.view, this.behaviourOf)), 'give') : [];
      const sorcerySpeed = seat === this.table.activeSeat && (this.table.step === 'main1' || this.table.step === 'main2') && !this.stack.items.length;
      if (offer.length) {
        // (When only the offering lets it be cast now, there is no casting it without one.)
        const must = !sorcerySpeed && this.table.step !== undefined && !hasFlash(this.view, this.behaviourOf, seat, iid, true);
        const a = this.choose({ kind: 'choose_objects', gives: 'sacrifice', seat, among: offer, min: must ? 1 : 0, max: 1, ...(must ? {} : { none: 'No offering' }), text: `${who}: ${def.name} — sacrifice which ${kw('offering')!.param} as its offering? Its mana cost comes off the total (702.48a)`, ask: askKey('offering', { card: def.name, kind: kindOf(kw('offering')!.param ?? '') }) }) as string[];
        const pick = a.find((x) => offer.includes(x));
        if (pick) {
          extras.push({ mana: this.table.defs[this.table.cards[pick].copyOf ?? this.table.cards[pick].defId]?.manaCost ?? '', label: `offering: ${nameOfCard(this.table, pick)}`, reduce: true });
          offered.push({ type: 'move', seat, iids: [pick], to: 'graveyard', sacrifice: true });
          this.ledger.take(offered);
        } else if (must) throw new Error(`${def.name}: at this time it can only be cast with its offering (702.48a)`);
      }
    }
    // 601.2b: "discard a card or pay {5}": which one is chosen now, before the targets; mana is part of the total (601.2f),
    // so a reduction can take it off, and the rest is paid with the other additional costs.
    const ownCosts: Cost[] = [];
    for (const c of spell?.kind === 'spell' ? spell.additionalCosts ?? [] : []) {
      const ch = costChoices([c])[0];
      if (!ch) { ownCosts.push(c); continue; }
      const sent = cast.costChoice;
      // 118.3, 601.2h: only the ways that can be paid; with none left it can't be cast.
      const can = c.kind === 'one_of' ? c.options.map(this.wayPayable(seat, iid)) : [];
      const ways = ch.options.map((_, n) => n).filter((n) => can[n]);
      if (!ways.length || (sent !== undefined && ch.options[sent] && !can[sent])) {
        const why = `${def.name}: ${ways.length ? 'that way' : 'none of the ways'} to pay its cost can${ways.length ? "'t" : ''} be paid (118.3, 601.2h)`;
        if (!duringResolution) throw new Error(why);
        this.note(why);
        return false;
      }
      const k = ch.options.length < 2 ? 0 : sent !== undefined && ch.options[sent] ? sent : ways[Number(this.choose({ kind: 'choose_option', seat, options: ways.map((n) => (c.kind === 'one_of' ? wayWords(c.options[n]) : ch.options[n].words)), text: `${who}: ${def.name} — pay which?`, ask: askKey('payWhich', { card: def.name }), optionAsks: ways.map((n) => (c.kind === 'one_of' ? askKey('payCost', { cost: { en: wayWords(c.options[n]), costs: c.options[n] } }) : null)) }))] ?? ways[0];
      const o = ch.options[k];
      if (o.mana) extras.push({ mana: o.mana, label: 'additional cost', ...(sent === undefined ? { asked: true } : {}) });
      ownCosts.push(...o.other);
    }
    this.ledger.later = [...ownCosts, ...chosenCosts];
    // 118.9: an alternative cost chosen as it's cast (overload, dash, "rather than pay its mana cost").
    const ALT: readonly string[] = ALT_KINDS;
    const halfCost = twoWay && cast.half !== undefined ? (cast.half === 'fuse' ? halves!.map((h) => h.manaCost ?? '').join('') : halves![cast.half].manaCost) : null;
    // "… by paying {2} rather than its mana cost": the grant's own cost (118.9).
    const grantCost = (grant as { cost?: string } | undefined)?.cost;
    // "You may spend mana as though it were mana of any type to cast it": whichever part of the card is cast (709.3b).
    const ofAny = (cost: string) => (grant?.anyManaType && !cast.free ? anyTypeCost(cost, grant.anyManaType === 'color') : cost);
    const altPick = duringResolution && forKeyword ? { alt: cast.alt as 'miracle' | 'madness', label: cast.alt === 'madness' ? 'Madness' : 'Miracle', mana: cast.altCost!, costs: [] }
      : cast.alt && ALT.includes(cast.alt) && !duringResolution ? altCosts(this.view, this.behaviourOf, seat, iid, { allowed: true }).find((a) => a.alt === cast.alt && (!cast.altCost || a.mana === cast.altCost))
      : halfCost ? { alt: 'other' as const, label: def.name, mana: ofAny(halfCost), costs: [] }
      // 712.11b: a back face is cast for its own mana cost.
      : backDef?.manaCost ? { alt: 'other' as const, label: castName, mana: ofAny(backDef.manaCost), costs: [] }
      : grantCost && !cast.free ? { alt: 'other' as const, label: def.name, mana: grantCost, costs: [] }
      // "You may spend mana as though it were mana of any type to cast it": its cost, payable with any mana.
      : grant?.anyManaType && !cast.free && !cast.alt && ownManaCost(def) ? { alt: 'other' as const, label: def.name, mana: ofAny(ownManaCost(def)!), costs: [] } : undefined;
    // (What the cost changes look at: the half or face being cast, not the whole card, 709.3b, 712.6e.)
    const asPart = part ? { spell: part } : {};
    if (cast.alt === 'foretell' && !duringResolution && card.chosen?.foretoldTurn === String(this.table.turn)) throw new Error(`${def.name}: it was foretold this turn — it can be cast for its foretell cost only on a later turn (702.143a)`);
    if (cast.alt && ALT.includes(cast.alt) && !duringResolution && !altPick) {
      const why = altCostWhyNot(this.view, this.behaviourOf, seat, iid, cast.alt);
      throw new Error(`${def.name}: it can't be cast that way now${why ? ` — ${why}` : ''}`);
    }
    if (altPick && altPick.mana === '{0}' && !altPick.costs.length) cast.free = true;
    // 702.119a-c: emerge: the permanent to sacrifice is chosen as the cost is announced (601.2b: on the pay sheet,
    // else asked now) and sacrificed as the total is paid (601.2h); its mana value comes off the total, generic mana only.
    if (altPick?.alt === 'emerge') {
      const all = emergeChoices(this.view, this.behaviourOf, seat, altPick.emergeFrom), free = this.freeFor(seat, iid, all.map((c) => c.iid), 'give');
      const can = all.filter((c) => free.includes(c.iid));
      if (!can.length) throw new Error(`${def.name}: emerge sacrifices a ${altPick.emergeFrom ?? 'creature'} you control, and you have none that can be sacrificed (702.119a)`);
      const asked = cast.emergeWith && can.some((c) => c.iid === cast.emergeWith) ? cast.emergeWith
        : (this.choose({ kind: 'choose_objects', gives: 'sacrifice', seat, among: can.map((c) => c.iid), min: 1, max: 1, text: `${who}: emerge ${def.name} — sacrifice which ${altPick.emergeFrom ?? 'creature'}? Its mana value comes off the cost (702.119a)`, ask: askKey('emerge', { card: def.name, kind: kindOf(altPick.emergeFrom ?? 'creature') }) }) as string[]).find((x) => can.some((c) => c.iid === x));
      const pick = can.find((c) => c.iid === asked);
      if (!pick) throw new Error(`${def.name}: emerge — choose the ${altPick.emergeFrom ?? 'creature'} to sacrifice (702.119c)`);
      cast.emergeWith = pick.iid;
      if (pick.manaValue > 0) extras.push({ mana: `{${pick.manaValue}}`, label: `emerge: ${nameOfCard(this.table, pick.iid)}`, reduce: true });
      offered.push({ type: 'move', seat, iids: [pick.iid], to: 'graveyard', sacrifice: true });
      this.ledger.take(offered);
    } else delete cast.emergeWith;
    // 118.9: "if the … cost was paid": the card's own alternative cost is the one being paid (the engine's word, never the phone's).
    delete cast.ownAlt;
    if (altPick && (altPick as { own?: boolean }).own) cast.ownAlt = true;
    // "Once each turn, you may cast … without paying its mana cost": this was the one (601.3).
    if (altPick && 'onceKey' in altPick && altPick.onceKey) this.markUsed(altPick.onceKey);
    this.useNextFree(seat, iid, part);
    // 702.190a: sneak: an unblocked creature you control goes back to its owner's hand as part of the cost; what it was attacking is kept (702.190b).
    delete cast.sneakAttacks;
    if (altPick?.alt === 'sneak') {
      const unblocked = (this.snap.overlay.combat?.attackers ?? []).filter((a) => !a.blocked && this.table.cards[a.iid]?.controller === seat && this.ledger.free(a.iid, 'give'));
      if (!unblocked.length) throw new Error(`${def.name}: you need an unblocked attacker to return (702.190a)`);
      // Asked once (the question used to sit inside the search, asked again per attacker: the second pick was lost).
      const picked = unblocked.length === 1 ? null : (this.choose({ kind: 'choose_objects', seat, among: unblocked.map((a) => a.iid), min: 1, max: 1, text: `${who}: sneak ${def.name} — return which unblocked attacker to its owner's hand? ${def.name} attacks what that creature attacked (702.190a)`, ask: askKey('sneak', { card: def.name }) }) as string[])?.[0];
      const back = unblocked.length === 1 ? unblocked[0] : unblocked.find((a) => a.iid === picked);
      if (!back) throw new Error(`${def.name}: choose one of your unblocked attackers to return (702.190a)`);
      cast.sneakAttacks = { defender: back.defender, ...(back.planeswalker ? { planeswalker: back.planeswalker } : {}) };
      bargain.push({ type: 'move', seat: this.table.cards[back.iid].owner, iids: [back.iid], to: 'hand' });
      this.ledger.take(bargain);
    }
    // 702.143a: a foretold card is turned face up as it's cast.
    if (altPick?.alt === 'foretell' && card.faceDown) this.settleWith([{ type: 'flip', seat, iid, faceDown: false }], []);
    // An Aura spell targets what it will enchant (303.4a, 601.2c).
    // (702.146a: a disturbed card is cast as its back face: an Aura back face enchants its target.)
    const enchant = idx < 0 ? (altPick?.alt === 'bestow' ? BESTOW_TARGET : enchantSpec(b, altPick?.alt === 'disturb' && b?.faces[1] ? 1 : 0)) : null;
    // "Enchant player" / "enchant opponent" (a Curse): the Aura spell targets that player (303.4a).
    const enchantWho = idx < 0 && !enchant ? enchantsPlayer(this.table, iid, this.behaviourOf) : null;
    // 601.2c: targets before costs, when a cost changes the board (it may take the target away) or something looks at
    // what the spell targets: what it costs (601.2f), a trigger on casting it (601.2i).
    const given = targets;
    const matter = cast.alt !== 'overload' && this.targetsMatter(seat, b, face);
    if (cast.alt !== 'overload' && (matter || (!duringResolution && cast.half !== 'fuse'))) {
      const enchanting: NewItem | null = enchant ? { kind: 'spell', controller: seat, source: { iid, oracleId: def.oracleId ?? null, name: castName }, ability: null, effects: [{ kind: 'attach', what: { quantifier: 'this' }, to: enchant }], targets, text: castName, origin: 'engine', cast } : null;
      const aimed = b && idx >= 0 && spell?.kind === 'spell' ? stackItemFrom({ behaviour: b, face, index: idx, sourceIid: iid, controller: seat, targets, cast, ...(modes ? { modes } : {}) }) : enchanting;
      const other = cast.half === 'fuse' ? b?.faces[1].abilities.find((a) => a.kind === 'spell') : undefined;
      if (aimed && other?.kind === 'spell') aimed.effects = [...aimed.effects, ...other.effects];
      try { if (aimed) targets = this.targetsFirst(aimed, [...ownCosts, ...(altPick?.costs ?? []), ...chosenCosts], targets, matter, this.usesUp(pay)); }
      catch (err) {
        if (!duringResolution || err instanceof AskNeeded) throw err;
        this.note(`${def.name} isn't cast: ${(err as Error).message.replace(`${def.name}: `, '')}`);
        return false;
      }
    }
    const aims = matter ? this.spellTargets(targets) : [];
    const priced = { ...asPart, targets: aims };
    const chosenFirst = targets === given ? [] : Object.entries(targets).flatMap(([k, v]) => (given[k]?.length ? [] : v.flatMap((t) => ('iid' in t ? [t.iid] : []))));
    const altExtra = altPick?.costs.length ? this.payCosts(seat, iid, altPick.costs, def.name) : [];
    this.ledger.later = [];
    // The mana spent to cast it (601.2h), for "if no mana was spent to cast it" (Satoru): the cost the
    // engine works out, unless it's free or the player paid their own way (then their word: unknown).
    // (A back face whose cost the table doesn't have, a deck loaded before faces carried theirs: the player's to pay.)
    const unknownCost = !!backDef && !backDef.manaCost;
    if (cast.manaSpent === undefined && (!duringResolution || paidNow)) {
      // (Free of its mana cost only: commander tax, cost increases and chosen additional costs are still mana spent on it, 118.9d.)
      if (cast.free) { const t = spellCost(this.view, this.behaviourOf, seat, iid, cast.x ?? 0, { mana: '{0}', label: def.name }, extras, priced); if (!t?.total) cast.manaSpent = 0; else if (!pay?.self) cast.manaSpent = t.total; }
      else if (!pay?.self && !unknownCost) { const t = spellCost(this.view, this.behaviourOf, seat, iid, cast.x ?? 0, altPick, extras, priced); if (t) cast.manaSpent = costTotal(t.parts); }
      // Paid by the player's own hand: a cost of nothing is still known to be no mana.
      else if (pay?.self && !unknownCost) { const t = spellCost(this.view, this.behaviourOf, seat, iid, cast.x ?? 0, altPick, extras, priced); if (t && costTotal(t.parts) === 0) cast.manaSpent = 0; }
    }
    // 601.2b / 601.2h: additional costs ("as an additional cost to cast this, sacrifice a creature"):
    // chosen and paid as it's cast; without a way to pay them it can't be cast. What was sacrificed
    // is "that creature" for the spell (Life's Legacy draws its power).
    // (601.2f, 118.9d: also for a spell an effect casts "without paying its mana cost": only the mana cost is waived.
    // One that can't be paid then means the spell isn't cast, 601.2h.)
    let additional: TableEvent[] = [];
    this.costObject = null;
    this.costExiled = [];
    this.costDiscard = null;
    // 601.2f: "spells that target this cost an additional 3 life to cast": paid with the other additional costs.
    const others = matter ? spellCost(this.view, this.behaviourOf, seat, iid, cast.x ?? 0, altPick, extras, priced)?.otherCosts ?? [] : [];
    for (const o of others) this.note(`${def.name}: ${o.from} adds to its cost: ${describeCost(o.cost)} (601.2f)`);
    const toPay = [...ownCosts, ...chosenCosts, ...others.map((o) => o.cost)];
    try { additional = toPay.length ? this.payCosts(seat, iid, toPay, def.name, undefined, cast.x) : []; }
    catch (err) {
      if (!duringResolution || err instanceof AskNeeded) throw err;
      this.note(`${def.name} isn't cast: its additional cost can't be paid (${(err as Error).message.replace(`${def.name}: `, '')}) (601.2h)`);
      return false;
    }
    // "As an additional cost to cast this spell, …" written on a permanent card as a rule about its own cost
    // (a kind of cost the engine can't charge yet, like behold): said, never skipped in silence.
    if (!duringResolution) for (const x of b?.faces[0]?.abilities ?? []) {
      if (x.kind === 'static' && x.zone === 'stack' && x.effect.kind === 'cost_change' && x.effect.what.quantifier === 'this' && x.effect.extraCosts?.length) this.note(`${def.name}: pay its additional cost by hand (${x.effect.extraCosts.map((k) => (k.kind === 'keyword' ? `${k.name}${k.param ? ` ${k.param}` : ''}` : k.kind === 'exile' ? 'exile it' : costWords(k))).join(', ')})`);
    }
    // "Sacrifice one or more creatures. When you do, copy this for each": how many, for the spell and its own cast trigger.
    if (toPay.some((k) => k.kind === 'sacrifice' && (k.what.quantifier === 'any_number' || k.what.quantifier === 'one_or_more'))) cast.sacrificed = additional.reduce((k, e) => k + (e.type === 'move' && e.sacrifice ? e.iids.length : 0), 0);
    // 607.2: "the exiled card" of the permanent this spell becomes: kept with how it was cast.
    if (this.costExiled.length) cast.costExiled = [...this.costExiled]; else delete cast.costExiled;
    const paidWith = additional.flatMap((e) => (e.type === 'move' && e.sacrifice ? e.iids : []))[0];
    // "The sacrificed creature's power": what it was as it was sacrificed, with its counters and what was attached (608.2h).
    const paidWas = paidWith && this.zoneOf(paidWith) === 'battlefield' ? this.asLast(paidWith) : null;
    // "The creature you chose or the card you revealed" for a cost: "that" for the spell (608.2h); a revealed card as it was shown.
    const named = paidWith ? null : this.costObject as { iid: string; revealed: boolean } | null;
    const namedWas = named ? (named.revealed ? this.cardInHand(named.iid, seat) : charsFor(this.view, this.behaviourOf)(named.iid) ?? objInfo(this.table, named.iid)) : null;
    const aboutCost = named && namedWas ? { context: { player: seat, costChosen: true, lki: lastKnown(namedWas), ...(named.revealed ? {} : { iid: named.iid }) } } : null;
    const discarded = this.costDiscard as ObjInfo | null;
    const built = b && idx >= 0 ? stackItemFrom({ behaviour: b, face, index: idx, sourceIid: iid, controller: seat, targets, cast, ...(modes ? { modes } : {}) }) : null;
    // 702.102c: fused, both halves' instructions, the left one first (each with its own targets).
    if (built && isSplit && cast.half === 'fuse') {
      const other = b!.faces[1].abilities.find((a) => a.kind === 'spell');
      if (other?.kind === 'spell') { built.modeStarts = [...(built.modeStarts ?? []), built.effects.length]; built.effects = [...built.effects, ...other.effects]; built.source = { ...built.source, name: def.name }; built.text = def.name; }
    }
    // 702.96b: overloaded, "target" becomes "each" (no targets).
    if (built && cast.alt === 'overload') { built.effects = overloaded(built.effects); built.targets = {}; }
    let item: NewItem = built
      ? { ...built, ...(aboutCost ?? {}), ...(paidWith ? { context: { iid: paidWith, player: seat, ...(paidWas ? { lki: paidWas } : {}) } } : {}) }
      : { kind: 'spell', controller: seat, source: { iid, oracleId: def.oracleId ?? null, name: castName }, ability: null, effects: enchant ? [{ kind: 'attach', what: { quantifier: 'this' }, to: enchant }] : enchantWho ? [{ kind: 'attach', what: { quantifier: 'this' }, to: { quantifier: 'this' }, player: enchantWho === 'opponent' ? 'target_opponent' : 'target_player' }] : [], targets, text: castName, origin: 'engine', cast };
    // (Only for a spell that asks about it.)
    if (discarded && built && JSON.stringify(built.effects).includes('"that_is"')) item = { ...item, context: { ...(item.context ?? {}), paidCard: discarded } };
    // 601.2g-h: the mana is paid from the floating pool when it covers it (else the player paid by hand).
    const helped: TableEvent[] = [];
    let spentOn: NonNullable<Gives['spent']> = [];
    // The type of the spell as cast (a split card's half), for mana that pays only for some spells.
    const spellTypeLine = part?.typeLine;
    if (unknownCost && !cast.free && !duringResolution) {
      this.tapSources(seat, pay);
      this.flushFlex(seat);
      if (!pay?.self) this.note(`${castName}: the engine doesn't know this face's mana cost — pay it by hand${cast.commanderTax ? ` (plus {${cast.commanderTax}} commander tax, 903.8)` : ''}`);
    } else if (!cast.free && (!duringResolution || paidNow)) {
      const beforePay = this.snap;
      // 601.2f: the total cost, with the reductions and taxes the engine knows: settled before any mana is made for it
      // (601.2g), so a creature sacrificed for mana doesn't make a spell that counts creatures dearer.
      const asPriced = this.view;
      const total = spellCost(asPriced, this.behaviourOf, seat, iid, cast.x ?? 0, altPick, extras, priced);
      this.tapSources(seat, pay);
      // "The next … spell you cast this turn costs less": that effect is used up by this spell.
      if (total?.usedEffects?.length) this.snap = { ...this.snap, overlay: total.usedEffects.reduce((o, seq) => applyOverlay(o, { type: 'player_effect_remove', seq }), this.snap.overlay) };
      // A reduction of its own the engine couldn't judge (it looks at the spell's targets, chosen after the cost here): said, never dropped silently.
      for (const u of total?.unsure ?? []) this.note(u);
      // 702.51 convoke, 702.126 improvise, 702.66 delve: part of the total paid by tapping or exiling, asked now.
      let parts = total?.parts;
      // "… a creature that convoked this spell": the spell remembers which did (asked even when the mana is paid by hand).
      const namesConvokers = JSON.stringify(spell ?? null).includes('"convoked"');
      if (namesConvokers) { cast.convoked = []; cast.convokedTypes = {}; }
      if (parts && (!pay?.self || namesConvokers)) {
        const chars = charsFor(this.view, this.behaviourOf);
        for (const help of payHelps(this.view, this.behaviourOf, seat, iid, parts, chars, part)) {
          // (Not what already pays another part of it, 118.10.)
          help.among = help.among.filter((x) => this.ledger.free(x, help.keyword === 'delve' ? 'give' : 'tap'));
          help.max = Math.min(help.max, help.among.length);
          if (!help.max) continue;
          const a = this.choose({ kind: 'choose_objects', seat, among: help.among, min: 0, max: help.max, none: 'Pay with mana', text: `${who}: ${def.name} — ${help.text}`, ask: askKey(help.keyword, { card: def.name }) }) as string[];
          const r = applyPayHelp(help, [...new Set(a.filter((x) => help.among.includes(x)))].slice(0, help.max), parts, chars);
          if (!r.used.length) continue;
          parts = r.parts;
          if (help.keyword === 'convoke' && cast.convoked) { cast.convoked.push(...r.used); for (const x of r.used) { const o = chars(x); if (o) cast.convokedTypes![x] = creatureTypes(o); } }
          helped.push(help.keyword === 'delve' ? { type: 'move', seat, iids: r.used, to: 'exile' } : { type: 'tap', seat, iids: r.used, tapped: true });
          this.ledger.take(helped);
          this.note(`${def.name}: ${help.keyword}, ${r.used.length} ${help.keyword === 'delve' ? 'card' : help.keyword === 'convoke' ? 'creature' : 'artifact'}${r.used.length === 1 ? '' : 's'} paid ${r.paid}`);
        }
        if (cast.manaSpent !== undefined) cast.manaSpent = costTotal(parts);
      }
      // 601.2h: paid short on purpose ("paid 2 of 4"): the mana spent is what was paid, not the engine's total.
      if (pay?.short && cast.manaSpent !== undefined) cast.manaSpent = Math.max(0, Math.min(cast.manaSpent, pay.short.paid));
      // 608.2g: cast as something resolves, its cost known only now (a half, convoke): paid from what the player has, or not cast.
      if (paidNow && !pay && parts) {
        const key = String(seat), payFor: PayFor = { kind: 'spell', iid, ...(spellTypeLine ? { typeLine: spellTypeLine } : {}) };
        const got = autoPayment(this.view, this.behaviourOf, seat, parts, { pool: poolOf(this.snap, key), tied: this.snap.tied?.[key] }, { payFor, ...this.leftForMana(seat) });
        if (!got) { this.snap = beforePay; this.note(`${def.name} isn't cast: its cost wasn't paid (601.2h)`); return false; }
        this.tapSources(seat, { sources: got.map((s) => ({ iid: s.iid, index: s.index })) });
      }
      // 601.2c, 601.2f: the sheet was paid before the targets were chosen. When they make it cost more ("spells that
      // target this cost {2} more") and what was chosen paid the price shown, the rest comes from the player's other sources.
      else if (paidNow && pay && !pay.self && parts && total && priced.targets) {
        const shown = spellCost(asPriced, this.behaviourOf, seat, iid, cast.x ?? 0, altPick, extras, { ...priced, targets: undefined });
        const key = String(seat), pool = poolOf(this.snap, key);
        if (shown && total.total > shown.total && payFromPool(pool, shown.parts) && !payFromPool(pool, parts)) {
          const got = autoPayment(this.view, this.behaviourOf, seat, parts, { pool, tied: this.snap.tied?.[key] }, { payFor: { kind: 'spell', iid, ...(spellTypeLine ? { typeLine: spellTypeLine } : {}) }, ...this.leftForMana(seat) });
          if (got?.length) {
            this.note(`${def.name} costs ${total.total - shown.total} more for its targets: ${who} also taps ${got.map((s) => nameOfCard(this.table, s.iid)).join(', ')} (601.2f)`);
            this.tapSources(seat, { sources: got.map((s) => ({ iid: s.iid, index: s.index })) });
          }
        }
      }
      if (!duringResolution && parts && total) {
        const costs = (list: ExtraCost[], as: Parameters<typeof spellCost>[7]) => spellCost(asPriced, this.behaviourOf, seat, iid, cast.x ?? 0, altPick, list, as);
        const targets = !!priced.targets && total.total > (costs(extras, { ...priced, targets: undefined })?.total ?? total.total);
        const later = targets || extras.some((x) => x.asked);
        this.offeredPays(seat, iid, def.name, parts, { extras, targets, before: later ? costs(extras.filter((x) => !x.asked), { ...priced, targets: undefined })?.parts : null, unsure: !!total.unsure?.length, helped, typeLine: spellTypeLine, pay });
      }
      const floating = poolTotal(this.snap.pool?.[String(seat)]);
      this.flexAdded[String(seat)] = 0;
      const gives = this.payMana(seat, altPick ? altPick.mana : ownManaCost(def), castValue ?? 0, part ? castName : def.name, { x: cast.x, extra: cast.commanderTax, self: pay?.self, ...(paidNow ? { strict: true } : {}), ...(parts ? { parts } : {}), short: pay?.short, for: { kind: 'spell', iid, ...(spellTypeLine ? { typeLine: spellTypeLine } : {}) } });
      const given = this.takeGives(seat, iid, gives, cast, def.name, part);
      if (given) item = { ...item, cast: { ...(item.cast ?? cast), ...given } };
      spentOn = gives?.spent ?? [];
      this.noteManaSpent(seat, cast, floating + (this.flexAdded[String(seat)] ?? 0), parts ? costTotal(parts) : undefined, !!pay?.self);
    } else if (cast.free) {
      // 118.9d / 601.2f / 903.8: cast "without paying its mana cost" (by an effect, or with a free alternative
      // cost): only the mana cost is waived. Commander tax, cost increases and the additional costs chosen
      // (kicker, escalate, a spree mode) are still paid, from the sources named or the floating mana.
      const total = spellCost(this.view, this.behaviourOf, seat, iid, cast.x ?? 0, { mana: '{0}', label: def.name }, extras, priced);
      if (total && total.total > 0) {
        if (!duringResolution) this.tapSources(seat, pay);
        // 608.2g, 118.9d: cast as something resolves, there is no payment sheet: what the floating mana doesn't cover comes from the player's untapped sources.
        else if (!pay) {
          const key = String(seat);
          const got = autoPayment(this.view, this.behaviourOf, seat, total.parts, { pool: poolOf(this.snap, key), tied: this.snap.tied?.[key] }, { payFor: { kind: 'spell', iid, ...(spellTypeLine ? { typeLine: spellTypeLine } : {}) }, ...this.leftForMana(seat) });
          if (got?.length) {
            this.tapSources(seat, { sources: got.map((s) => ({ iid: s.iid, index: s.index })) });
            this.note(`${def.name}: ${who} taps ${got.map((s) => nameOfCard(this.table, s.iid)).join(', ')} for it`);
          }
        }
        if (!duringResolution) this.offeredPays(seat, iid, def.name, total.parts, { extras, unsure: !!total.unsure?.length, helped: [], typeLine: spellTypeLine, pay });
        this.note(`${def.name}: only its mana cost is free: ${total.lines.slice(1, -1).join(' ').replace(/^\+ /, '')} is still paid (118.9d)`);
        this.payMana(seat, null, 0, def.name, { parts: total.parts, self: pay?.self, short: pay?.short, for: { kind: 'spell', iid, ...(spellTypeLine ? { typeLine: spellTypeLine } : {}) } });
      }
    }
    this.flushFlex(seat);
    // 601.2a: a spell cast from the library leaves it at once (it isn't the top card any more): it waits
    // in exile, in everyone's sight, until it resolves or is countered.
    if (zone === 'library') this.settleWith([{ type: 'move', seat: card.owner, iids: [iid], to: 'exile', asSpell: true }], []);
    this.usePermission(iid, grant);
    if (lifeCost) { this.settleCosts(lifePaid); this.note(`${def.name}: ${who} paid ${lifeCost} life rather than its mana cost`); }
    this.saysCast(seat, item.source.name, item.cast ?? cast, zone);
    if (duringResolution && this.within) item = { ...item, within: this.within };
    this.stack = applyStack(this.stack, { type: 'push', seat, item, ...(duringResolution ? { during: true, ...(this.duringAt !== null ? { at: this.duringAt++ } : {}) } : {}) });
    // 601.2c: every required target has a legal choice, judged before the costs are paid (601.2h comes later).
    { const put = this.stack.items.find((i) => i.source.iid === iid && i.kind === 'spell'); if (put && !duringResolution) this.requireTargets(put.id, chosenFirst); }
    // A spell its caster doesn't own: who controls it is remembered on the card while it is a spell ("a card you didn't control").
    if (card.owner !== seat && !duringResolution) this.settleWith([{ type: 'choose', seat, iid, key: 'castBy', value: String(seat) }], []);
    this.manaRiders(seat, iid, spentOn, castName, part);
    // A spell the engine has nothing for (no record, pieces it can't read, an instant or sorcery with no effects): say so.
    if (!duringResolution || !built) {
      // (A spell that is only keywords, like one with just cascade and retrace, has nothing more to do.)
      const onlyKeywords = !!b && (b.faces[face]?.abilities ?? []).length > 0 && (b.faces[face]?.abilities ?? []).every((a) => a.kind === 'keyword' || a.kind === 'triggered' || a.kind === 'static');
      const permanentSpell = this.isPermanentCard(iid, face) && !asAdventure;
      if (b && idx < 0 && !enchant && !onlyKeywords && !permanentSpell && !unknownNote(def, b)) this.note(`${def.name}: the engine doesn't know this card yet — do what it says by hand`);
      // (A permanent spell too, while it can still be answered; as it enters the same note isn't said again. Never for one cast
      // face down, 708.4; of a modal double-faced card, only the face being cast.)
      else if (!asAdventure && !cast.faceDown) this.sayIfUnknown(iid, b && permanentSpell && b.faces.length > 1 && isModalDfc(def) && b.faces[face] ? { ...b, faces: [b.faces[face]] } : b);
    }
    // 603.3b: what triggers as the costs are paid waits (held, like triggers of the mana payment) and goes on the stack together with the cast triggers below.
    if (additional.length || altExtra.length || helped.length || offered.length || bargain.length) { this.paying++; try { this.settleCosts([...altExtra, ...additional, ...offered, ...bargain, ...helped]); } finally { this.paying--; } }
    if (b?.faces[face]?.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'storm')) {
      const before = castsThisTurn(this.snap.overlay.memory, this.table.turn).length;
      if (before > 0) this.alsoTriggered.push(stormTrigger(topItem(this.stack)!, before));
    }
    // 702.56a: "When you cast this spell, if a replicate cost was paid for it, copy it for each time … was paid."
    if (replicated > 0) { const t = stormTrigger(topItem(this.stack)!, replicated); this.alsoTriggered.push({ ...t, text: `${def.name} — replicate ×${replicated}` }); }
    // 702.78a: "When you cast this spell, if its conspire cost was paid, copy it."
    if (conspired) { const t = stormTrigger(topItem(this.stack)!, 1); this.alsoTriggered.push({ ...t, text: `${def.name} — conspire` }); }
    this.becameCast(seat, iid, { b, face, part, cast, castName, castType, castColors, castValue, castCost, matter, aims, ...(exilers ? { exilers } : {}), chose: !!modes?.length && spell?.kind === 'spell' && spell.effects.some((e) => e.kind === 'choose_modes') });
  }

  /**
   * 601.2i: the spell just put on the stack becomes cast, however it was cast (as printed, face down, a prepared copy):
   * what triggers on it, the keywords it is given, what only the next spell gets; then the targets still to choose.
   * `said`: its name in notes, when the spell itself has none (708.2a).
   */
  private becameCast(seat: SeatId, iid: string, o: { b: CardBehaviour | null | undefined; face: number; part: SpellPart | undefined; cast: CastInfo; castName: string; said?: string; castType: string; castColors: string[]; castValue: number | null | undefined; castCost: string | null; matter: boolean; aims: SpellTarget[]; /** What had exiled it, while it was still there (607.2a). */ exilers?: string[]; /** Its player chose modes for it (700.17). */ chose?: boolean }) {
    const { b, face, part, cast, castName, castType, castColors, castValue, castCost, matter, aims, exilers, chose } = o;
    const card = this.table.cards[iid];
    // (A permanent whose prepared copy is cast has the same id as the copy, and may have one on the stack already: the last one.)
    const spellId = [...this.stack.items].reverse().find((i) => i.source.iid === iid && i.kind === 'spell')?.id;
    this.fixAsCast(spellId);
    const prior = this.snap.casts[String(seat)] ?? [];
    this.snap = { ...this.snap, casts: { ...this.snap.casts, [String(seat)]: [...prior, castType] } };
    const ls = grantedListeners(this.view, this.behaviourOf, listenersOf(this.table, this.behaviourOf));
    // 604.3: the power and toughness of a creature spell ("whenever you cast a creature spell with power 5 or greater").
    const castPT = !/\bCreature\b/.test(castType) ? {} : part?.size ?? cardPT(this.view, this.behaviourOf, seat, iid, part?.face ?? 0);
    // Keywords the spell has, printed or given while it's cast ("spells you cast with mana value 6 or greater have cascade").
    const castEvent = (keywords: string[]): Extract<GameEvent, { kind: 'cast' }> => ({ kind: 'cast', seat, iid, obj: { iid, name: castName, controller: seat, owner: card.owner, ...(exilers ? { exiledWith: exilers } : {}), typeLine: castType, keywords, colors: castColors, ...castPT, ...(typeof castValue === 'number' ? { manaValue: castValue + (cast.x ?? 0) * ((castCost ?? '').match(/\{X\}/g)?.length ?? 0) } : {}) }, priorCasts: prior, info: cast });
    const memoryNow = this.snap.overlay.memory?.turn === this.table.turn ? this.snap.overlay.memory : undefined;
    const earlier = (memoryNow?.events ?? []).flatMap((e) => (e.kind === 'cast' && e.seat === seat ? [spellInfo(e)] : []));
    const asSpell = spellInfo(castEvent([]));
    const asCast = grantedSpellKeywords(this.view, this.behaviourOf, seat, iid, b ?? null, cast.x ?? 0, { info: { ...(asSpell.castFrom ? { castFrom: asSpell.castFrom } : {}), ...(asSpell.manaFrom ? { manaFrom: asSpell.manaFrom } : {}), ...(asSpell.manaFromUnsure ? { manaFromUnsure: true } : {}) }, earlier, part });
    // 702.61a: split second given by an effect as it was cast counts like the printed one for as long as it is on the stack.
    if (asCast.keywords.includes('split second')) this.stack = { ...this.stack, items: this.stack.items.map((i) => (i.id === spellId ? { ...i, cast: { ...(i.cast ?? {}), splitSecond: true } } : i)) };
    // "The next spell they cast this turn has cascade": this is that spell; the effect is used up.
    for (const pe of this.snap.overlay.playerEffects ?? []) {
      if (pe.seat !== seat || !pe.nextSpell) continue;
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'player_effect_used', seq: pe.seq }) };
      this.note(`${o.said ?? castName} has ${pe.nextSpell.join(', ')}${pe.source ? ` (${pe.source})` : ''}`);
    }
    // 400.7, 608.2b: what targeted (or was about) the card in the graveyard no longer finds it there.
    if (this.zoneOf(iid) === 'graveyard') this.stack = applyStack(this.stack, { type: 'targets_left', iids: [iid], fromYard: [iid] });
    const d = detectAndRemember(this.view,
      [{ kind: 'cast', seat, iid, obj: { iid, name: castName, controller: seat, owner: card.owner, ...(exilers ? { exiledWith: exilers } : {}), typeLine: castType, keywords: asCast.keywords, colors: castColors, ...castPT, ...(typeof castValue === 'number' ? { manaValue: castValue + (cast.x ?? 0) * ((castCost ?? '').match(/\{X\}/g)?.length ?? 0) } : {}), ...(charsFor(this.view, this.behaviourOf).everyType?.has(iid) ? { allCreatureTypes: true } : {}), ...(matter ? { targets: aims } : {}) }, priorCasts: prior, info: cast },
        // 601.2a: cast from a graveyard, it left the graveyard now, not as it leaves the stack.
        ...(this.zoneOf(iid) === 'graveyard' ? [{ kind: 'left_graveyard' as const, obj: objInfo(this.table, iid)!, to: 'stack' as const }] : []), ...(chose ? [faceDilemma(seat)] : [])],
      ls, ls, asCast.behaviour ? { iid, controller: seat, zone: 'stack', behaviour: asCast.behaviour, face, cast } : undefined);
    // 702.33d: the spell's own cast triggers know how it was cast (checked again as they resolve, 603.4).
    for (const t of d.triggered) if (t.sourceIid === iid && t.event.kind === 'cast') t.context = { ...t.context, cast };
    // "Whenever you cast a spell that targets one or more permanents, gain control of those permanents".
    for (const t of matter ? d.triggered : []) {
      const ab = t.behaviour.faces[t.face]?.abilities[t.index];
      if (ab?.kind !== 'triggered' || ab.event.on !== 'cast' || !ab.event.what.targets) continue;
      const { quantifier: _q, ...want } = ab.event.what.targets;
      void _q;
      const iids = aims.flatMap((x) => (x.obj?.iid && fitsObject({ quantifier: 'a', targets: { quantifier: 'a', ...want } }, { controller: seat, typeLine: '', targets: [x] }, { controller: t.controller, sourceIid: t.sourceIid }) === true ? [x.obj.iid] : []));
      if (iids.length) t.context = { ...t.context, iid: iids[0], iids };
    }
    this.snap = { ...this.snap, overlay: d.overlay };
    this.sayUnsure(d.unsure);
    // 603.3b: one batch with everything that triggered while the spell was being cast: APNAP order, each player ordering their own.
    // (So does "when that mana is spent to cast …", and storm, replicate and conspire, kept in `alsoTriggered`.)
    this.paying++;
    try { this.manaSpentTriggers(seat, iid, cast, castEvent(asCast.keywords), spellId); } finally { this.paying--; }
    this.pushTriggers(d.triggered);
    // A spell with a target slot left empty: ask now (601.2c).
    const top = this.stack.items.find((i) => i.id === spellId);
    if (top) this.targeted(top.id, Object.values(top.targets).flat());
    if (top) this.chooseTargets(top.id);
  }

  /** 118.9: "the next creature spell you cast this turn can be cast without paying its mana cost" is this one: used up now, free or paid. */
  private useNextFree(seat: SeatId, iid: string, part: SpellPart | undefined) {
    const nextFree = nextFreeCasts(this.view, seat, iid, part);
    if (nextFree.length) this.snap = { ...this.snap, overlay: nextFree.reduce((o, seq) => applyOverlay(o, { type: 'player_effect_remove', seq }), this.snap.overlay) };
  }

  /** The permission a card was cast with is used (601.3). 716.3d, 400.7: cast from there, it isn't "on an adventure" any more (nor if an effect exiles the spell again). */
  private usePermission(iid: string, grant: MayPlay | undefined) {
    if (grant) this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'may_play_used', iid }) };
    this.pruneAdventures(iid);
  }

  /** 106.6: what the mana spent on a spell gives it, written on `cast`; returned for its stack item, null when nothing. `copy`: the spell is a copy, and `iid` is not its card. */
  private takeGives(seat: SeatId, iid: string, gives: Gives | undefined, cast: CastInfo, name: string, part: SpellPart | undefined, copy = false): Partial<CastInfo> | null {
    if (!gives) return null;
    const out: Partial<CastInfo> = {};
    // 106.6: what the mana spent on it gives the spell ("that spell can't be countered").
    if (gives?.cantBeCountered) { cast.cantBeCountered = true; out.cantBeCountered = true; this.note(`${name} can't be countered (the mana spent on it says so)`); }
    // (400.7a: kept for the permanent it becomes; an effect of the mana, not a trigger.)
    if (gives?.keywords?.length && copy) this.note(`${name} has ${gives.keywords.join(', ')} (the mana spent on it says so): apply it by hand`);
    else if (gives?.keywords?.length) {
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'effect', effect: { kind: 'grant', iid, keywords: gives.keywords, until: 'end_of_turn', by: seat, turn: this.table.turn, source: null, spell: true } }) };
      this.note(`${name} has ${gives.keywords.join(', ')} until end of turn (the mana spent on it says so)`);
    }
    // "If you spend this mana to cast your commander, it enters with …" (Opal Palace): noted on the spell, counted as it enters.
    for (const w of gives?.entersWith ?? []) {
      const spec = w.ifSpell as ObjectSpec | undefined;
      const card0 = objInfo(this.table, iid), me = card0 && part ? { ...card0, ...partInfo(part) } : card0;
      const fit = !spec ? true : me ? fitsObject({ ...spec, quantifier: 'a', controller: undefined, noun: undefined, zone: undefined }, me, { controller: seat, sourceIid: null }) : false;
      if (fit === false) continue;
      cast.entersWith = out.entersWith = [...(cast.entersWith ?? []), { counter: w.counter, amount: w.amount }];
    }
    return Object.keys(out).length ? out : null;
  }

  /** What the mana that paid for a spell sets off, when the spell is of the kind it names. */
  private manaRiders(seat: SeatId, iid: string, spentOn: NonNullable<Gives['spent']>, castName: string, part: SpellPart | undefined) {
    // "When that mana is spent to cast a creature spell that shares a creature type with your commander, scry 1":
    // the mana paid for this spell; when the spell is of that kind the ability triggers (above the spell).
    for (const sp of spentOn) {
      const what = sp.onSpent.what as ObjectSpec | undefined;
      let fit: boolean | null = true;
      if (what) {
        const card0 = objInfo(this.table, iid), me = card0 && part ? { ...card0, ...partInfo(part) } : card0;
        const { noun: _n, zone: _z, ...rest } = what;
        void _n; void _z;
        const typesOf = (x: string) => { const o = (this.zoneOf(x) === 'battlefield' ? charsFor(this.view, this.behaviourOf)(x) : null) ?? objInfo(this.table, x); return o ? creatureTypes(o) : null; };
        fit = me ? fitsObject({ ...rest, quantifier: 'a', controller: undefined }, me, {
          controller: seat, sourceIid: sp.sourceIid, ...(sp.chosen ? { chosen: sp.chosen } : {}),
          creatureTypesOf: (which) => {
            if (which === 'that') return null;
            if (which === 'this') { const t = sp.sourceIid ? typesOf(sp.sourceIid) : null; return t ? [t] : null; }
            const cmd = Object.keys(this.table.cards).filter((x) => this.table.cards[x].commander && this.table.cards[x].owner === seat).flatMap((x) => { const t = typesOf(x); return t ? [t] : []; });
            return cmd.length ? cmd : null;
          },
        }) : false;
        if (fit === null) fit = this.choose({ kind: 'may', seat, text: `${this.table.players[seat]?.name}: ${sp.source}'s mana paid for ${castName}. Is it ${groupWords({ ...what, quantifier: 'a' }) || 'the kind of spell the card names'}?`, ask: askKey('manaRider', { source: sp.source, card: castName }) }) === true;
      }
      if (!fit) continue;
      const name = `${sp.source} (mana spent)`;
      const behaviour = { oracleId: `spent:${iid}:${sp.source}`, name, source: 'reader', version: 1, schema: 1,
        faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'unparsed', text: 'when that mana is spent' }, effects: sp.onSpent.effects }] }] } as unknown as CardBehaviour;
      this.heldTriggers.push({ sourceIid: sp.sourceIid ?? '', controller: seat, behaviour, face: 0, index: 0, event: { kind: 'keyword_action', seat, name: 'reflexive' }, copy: 0, context: { iid, player: seat }, caveats: [] }); // (with the cast triggers below, 603.3b)
    }
  }

  /** 601.2i: the numbers a spell takes "as you cast this spell" are worked out now and stay with it, for everyone to see on the stack. */
  private fixAsCast(id: string | undefined) {
    const item = this.stack.items.find((i) => i.id === id);
    if (!item || !JSON.stringify(item.effects).includes('"asCast"')) return;
    const env = this.itemEnv(item);
    const walk = (v: unknown): unknown => {
      if (!v || typeof v !== 'object') return v;
      if (Array.isArray(v)) return v.map(walk);
      if ('asCast' in v) return evalAmount((v as { asCast: Amount }).asCast, env) ?? v;
      return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, walk(y)]));
    };
    const effects = walk(item.effects) as Effect[];
    this.stack = { ...this.stack, items: this.stack.items.map((i) => (i.id === item.id ? { ...i, effects } : i)) };
  }

  /**
   * 601.2b, 601.2g-h: a kicker, a squad, a costed mode that was declared (702.33d) has to be paid: with the mana offered for
   * the cast (sources named, or what floats) not covering the total, the cast goes back, nothing tapped or spent (734.1).
   * What was chosen only after the sources were named (a kicker or a mode asked by the engine, a target that makes it
   * cost more) is paid from the player's other sources when what they named paid the price without it (`before`), and
   * told. With no mana offered at all, a payment the player says is theirs ("I paid it", "cast it for less"), or a
   * reduction the engine couldn't judge (`unsure`), it stays their word; so does a plain cost left short (noted, PC-52).
   */
  private offeredPays(seat: SeatId, iid: string, name: string, parts: CostParts, o: { extras: ExtraCost[]; before?: CostParts | null; targets?: boolean; unsure?: boolean; helped: TableEvent[]; typeLine?: string; pay?: Payment }) {
    const added = o.extras.filter((x) => !x.reduce);
    if ((!added.length && !o.targets) || o.pay?.self || o.pay?.short || !costTotal(parts)) return;
    const payFor: PayFor = { kind: 'spell', iid, ...(o.typeLine ? { typeLine: o.typeLine } : {}) };
    this.flushFlex(seat, parts, payFor);
    const key = String(seat), pool = poolOf(this.snap, key), tied = this.snap.tied?.[key];
    if (!poolTotal(pool) && !(tied ?? []).some((t) => poolTotal(t.mana))) return;
    // (Mana tied to words the engine can't read may cover it: the player is asked as it is paid.)
    if ((tied ?? []).some((t) => this.mayPay(t, seat, payFor) === null)) return;
    const left = this.leftForMana(seat), life = left.life;
    const opts = { payFor, ...left };
    // 107.4f: a Phyrexian symbol may still be paid with life: asked as it is paid.
    const least = this.byLife ? paidByLife(parts, this.byLife).parts : withoutPhyrexian(parts, life ?? 0);
    const from = (p: CostParts) => (costTotal(p) ? autoPayment(this.view, this.behaviourOf, seat, p, { pool, tied }, opts) : []);
    const got = from(least);
    if (got && !got.length) return;
    const what = [...added.filter((x) => x.asked).map((x) => x.label), ...(o.targets ? ['targets'] : [])].join(', ');
    if (got && what && (!o.before || o.helped.length || !from(withoutPhyrexian(o.before, life ?? 0))?.length)) {
      this.note(`${name}: ${this.table.players[seat]?.name} also taps ${got.map((x) => nameOfCard(this.table, x.iid)).join(', ')} for its ${what} (601.2g)`);
      this.tapSources(seat, { sources: got.map((x) => ({ iid: x.iid, index: x.index })) });
      return;
    }
    if (o.unsure || !added.length) return;
    const how = added.map((x) => x.label).join(', ');
    throw new Error(`${name}: ${partsText(parts)}${how ? ` with its ${how}` : ''} isn't covered by the mana paid (${poolText(pool ?? {}) || 'none'}): choose more sources${how ? ' or cast it without that' : ''} (601.2h, 734.1)`);
  }

  /** The table's log says a spell as it is cast (601.2i), with who cast it: before what answers it, and though it is countered. */
  private saysCast(seat: SeatId, name: string, cast: CastInfo, from: ZoneId | null) {
    const words = castWords(name, cast, from ?? undefined);
    logOnly({ type: 'hand_note', seat, cast: true, text: this.table.players.length > 1 ? `${this.table.players[seat]?.name} ${words[0].toLowerCase()}${words.slice(1)}` : words });
  }

  /**
   * 702.37c / 702.168a: cast face down from the hand as a 2/2 creature spell with no name, text,
   * subtypes or mana cost, for {3}. The card is turned face down first, so nobody else reads it
   * (on the stack it's "Face-down creature N"); it enters face down; nothing of the real card triggers.
   */
  private castFaceDown(seat: SeatId, iid: string, how: 'morph' | 'megamorph' | 'disguise', zone: ZoneId, pay?: Payment, grant?: MayPlay, exilers?: string[]) {
    const card = this.table.cards[iid];
    // 702.37c, 702.168a: from any zone it could be cast from (the command zone, with the tax on top of {3}: 903.8).
    if (!faceUpCost(this.table, this.behaviourOf, iid)) throw new Error(`${this.table.defs[card.defId]?.name}: it has no morph or disguise`);
    this.checkTiming(seat, iid, { kind: 'cast', part: FACE_DOWN_PART });
    // From the top of the library (a permission checked before this): it leaves face down, so nobody else reads it (708.4).
    if (zone === 'library') this.settleWith([{ type: 'move', seat: card.owner, iids: [iid], to: 'exile', asSpell: true, faceDown: true }], []);
    if (!this.table.cards[iid].faceDown) this.settleWith([{ type: 'flip', seat, iid, faceDown: true }], []);
    const name = publicName(this.table, iid);
    const cast: CastInfo = { from: zone, faceDown: how, ...(pay?.self ? {} : { manaSpent: 3 }) };
    this.useNextFree(seat, iid, FACE_DOWN_PART);
    // {3}, less what an effect takes off ("the next face-down creature spell you cast this turn costs {3} less").
    const total = spellCost(this.view, this.behaviourOf, seat, iid, 0, null, [], { faceDown: true });
    this.tapSources(seat, pay);
    if (total?.usedEffects?.length) this.snap = { ...this.snap, overlay: total.usedEffects.reduce((o, seq) => applyOverlay(o, { type: 'player_effect_remove', seq }), this.snap.overlay) };
    if (total && !pay?.self) cast.manaSpent = pay?.short ? Math.max(0, Math.min(total.total, pay.short.paid)) : total.total; // 601.2h: paid short = what was paid
    const gives = this.paySpell(seat, iid, total ? partsText(total.parts) : '{3}', total?.total ?? 3, name, cast, FACE_DOWN_PART, total?.parts, pay);
    this.usePermission(iid, grant);
    this.saysCast(seat, name, cast, zone);
    this.stack = applyStack(this.stack, { type: 'push', seat, item: { kind: 'spell', controller: seat, source: { iid, oracleId: null, name }, ability: null, effects: [], targets: {}, text: name, origin: 'engine', cast } });
    // (Its caster doesn't own it: who controls it while it is a spell, as for any cast.)
    if (card.owner !== seat) this.settleWith([{ type: 'choose', seat, iid, key: 'castBy', value: String(seat) }], []);
    this.manaRiders(seat, iid, gives, name, FACE_DOWN_PART);
    // 708.2a: a creature spell with no name, no colour and no mana cost: nothing of the real card is heard.
    this.becameCast(seat, iid, { b: null, face: 0, part: FACE_DOWN_PART, cast, castName: '', said: name, castType: 'Creature', castColors: [], castValue: 0, castCost: null, matter: false, aims: [], ...(exilers ? { exilers } : {}) });
  }

  /** 601.2h: pay the mana of a spell cast face down or as a prepared copy, and what that mana gives it (106.6). Returns what it sets off. */
  private paySpell(seat: SeatId, iid: string, cost: string, amount: number, name: string, cast: CastInfo, part: SpellPart, parts: CostParts | undefined, pay?: Payment, copy = false): NonNullable<Gives['spent']> {
    const floating = poolTotal(this.snap.pool?.[String(seat)]);
    this.flexAdded[String(seat)] = 0;
    const gives = this.payMana(seat, cost, amount, name, { self: pay?.self, short: pay?.short, ...(parts ? { parts } : {}), for: { kind: 'spell', iid, typeLine: part.typeLine } });
    this.takeGives(seat, iid, gives, cast, name, part, copy);
    this.noteManaSpent(seat, cast, floating + (this.flexAdded[String(seat)] ?? 0), parts ? costTotal(parts) : undefined, !!pay?.self);
    this.flushFlex(seat);
    return gives?.spent ?? [];
  }

  /**
   * 723.3c: cast a copy of a prepared permanent's prepare spell: an instant or sorcery with only that
   * spell's characteristics, for its own mana cost, when its type allows. It is cast (cast triggers see
   * it); the permanent stops being prepared as the spell becomes cast; the copy ceases to exist as it
   * leaves the stack (707.10).
   */
  private castPrepared(seat: SeatId, iid: string, targets: Record<string, Target[]>, pay?: Payment) {
    const card = this.table.cards[iid];
    const def = this.table.defs[card.copyOf ?? card.defId]; // (723.2b: the prepare spell is copied with the rest)
    const prep = prepareSpellOf(def)!;
    const b = this.behaviourOf(card.copyOf ?? card.defId);
    const idx = b?.faces[1]?.abilities.findIndex((a) => a.kind === 'spell') ?? -1;
    if (!b || idx < 0) throw new Error(`${prep.name}: the engine doesn't know this spell yet — cast it by hand (723.3c)`);
    this.checkTiming(seat, iid, { kind: 'cast', typeLine: prep.typeLine, half: 1 });
    const part: SpellPart = { ...prep, colors: costColors(prep.manaCost), face: 1 };
    const cast: CastInfo = { from: 'exile', face: 1 };
    const matter = this.targetsMatter(seat, b, 1);
    if (matter) targets = this.targetsFirst(stackItemFrom({ behaviour: b, face: 1, index: idx, sourceIid: iid, controller: seat, targets, cast }), [], targets, true);
    const aims = matter ? this.spellTargets(targets) : [];
    const built = stackItemFrom({ behaviour: b, face: 1, index: idx, sourceIid: iid, controller: seat, targets, cast });
    this.useNextFree(seat, iid, part);
    const total = spellCost(this.view, this.behaviourOf, seat, iid, 0, { mana: prep.manaCost || '{0}', label: prep.name }, [], { spell: part, targets: aims });
    this.tapSources(seat, pay);
    if (total?.otherCosts?.length) this.settleCosts(this.payCosts(seat, iid, total.otherCosts.map((o) => o.cost), prep.name));
    if (total?.usedEffects?.length) this.snap = { ...this.snap, overlay: total.usedEffects.reduce((o, seq) => applyOverlay(o, { type: 'player_effect_remove', seq }), this.snap.overlay) };
    if (total && !pay?.self) cast.manaSpent = pay?.short ? Math.max(0, Math.min(total.total, pay.short.paid)) : total.total; // 601.2h: paid short = what was paid
    const gives = this.paySpell(seat, iid, total ? partsText(total.parts) : prep.manaCost, total?.total ?? prep.manaValue, prep.name, cast, part, total?.parts, pay, true);
    // 723.3c: it loses the prepared designation as the spell becomes cast (601.2i).
    this.settleWith([{ type: 'choose', seat, iid, key: 'prepared', value: '' }], []);
    this.saysCast(seat, prep.name, cast, 'exile');
    this.stack = applyStack(this.stack, { type: 'push', seat, item: { ...built, source: { ...built.source, name: prep.name }, text: prep.name, cast, copy: true } });
    this.note(`${nameOfCard(this.table, iid)} was prepared: ${this.table.players[seat]?.name} casts ${prep.name} (723.3c)`);
    const top = topItem(this.stack);
    if (top) this.requireTargets(top.id);
    this.manaRiders(seat, iid, gives, prep.name, part);
    this.becameCast(seat, iid, { b, face: 1, part, cast, castName: prep.name, castType: prep.typeLine, castColors: costColors(prep.manaCost), castValue: prep.manaValue, castCost: prep.manaCost, matter, aims });
  }

  /** The "Modify creatures" tool: pumps and keywords by hand, on the overlay like any effect (and said in the notes). */
  modify(seat: SeatId, iids: string[], power: number, toughness: number, keywords: string[], until: 'end_of_turn' | 'permanent') {
    const on = iids.filter((iid) => this.zoneOf(iid) === 'battlefield');
    if (!on.length) throw new Error('Choose permanents on the battlefield');
    if (!power && !toughness && !keywords.length) throw new Error('Nothing to change');
    const ev: OverlayEvent[] = [];
    for (const iid of on) {
      if (power || toughness) ev.push({ type: 'pump', iid, power, toughness, until, by: seat, turn: this.table.turn });
      if (keywords.length) ev.push({ type: 'effect', effect: { kind: 'grant', iid, keywords, until, by: seat, turn: this.table.turn } });
    }
    this.settleWith([], ev);
    const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
    const what = [power || toughness ? `${sign(power)}/${sign(toughness)}` : '', keywords.join(', ')].filter(Boolean).join(' and ');
    this.note(`By hand: ${on.length === 1 ? nameOfCard(this.table, on[0]) : `${on.length} permanents`} get${on.length === 1 ? 's' : ''} ${what}${until === 'end_of_turn' ? ' until end of turn' : ' (stays, like an Aura)'}`);
  }

  /**
   * By hand: exile the top card of a player's library (face up, or face down: then only the player allowed to play
   * it may look, 406.3), and maybe allow `seat` to play it. For cards the engine can't read ("exile the top card of
   * that player's library; you may cast it").
   */
  exileTop(seat: SeatId, from: SeatId, faceDown: boolean, until: HandGrant | undefined, mode: 'play' | 'cast') {
    const p = this.table.players[from];
    if (!p || p.lost) throw new Error('No such player');
    const iid = p.zones.library[0];
    if (!iid) throw new Error(`${p.name}'s library is empty`);
    if (until !== undefined && !HAND_GRANTS.includes(until)) throw new Error('How long may it be played?');
    const name = nameOfCard(this.table, iid);
    this.settleWith(
      [{ type: 'move', seat: from, iids: [iid], to: 'exile', ...(faceDown ? { faceDown: true, ...(until ? {} : { unseen: true }) } : {}) }],
      until ? [{ type: 'may_play', grant: { iids: [iid], seat, mode, until, by: seat, turn: this.table.turn, zone: 'exile', byHand: true } }] : [],
    );
    const who = this.table.players[seat]?.name ?? 'A player';
    const whose = from === seat ? 'their' : `${p.name}'s`;
    this.note(`By hand: ${who} exiled the top card of ${whose} library${faceDown ? ' face down' : `: ${name}`}${until ? ` — ${who} may ${mode} it ${grantWords(until)}` : ''}`);
  }

  /** By hand: allow `seat` to play / cast a card from where it is (exile or a graveyard, anyone's) for a while. */
  letPlay(seat: SeatId, iid: string, mode: 'play' | 'cast', until: HandGrant) {
    const zone = this.zoneOf(iid);
    if (!this.table.cards[iid] || !zone) throw new Error('That card is not at the table');
    if (zone !== 'exile' && zone !== 'graveyard' && zone !== 'command') throw new Error('Only a card in exile, a graveyard or the command zone can be given this way');
    if (!HAND_GRANTS.includes(until)) throw new Error('How long may it be played?');
    const z = zone as 'exile' | 'graveyard' | 'command';
    this.settleWith([], [{ type: 'may_play', grant: { iids: [iid], seat, mode, until, by: seat, turn: this.table.turn, zone: z, byHand: true } }]);
    const who = this.table.players[seat]?.name ?? 'A player';
    this.note(`By hand: ${who} may ${mode} ${publicName(this.table, iid)} ${grantWords(until)}`);
  }

  /**
   * Turn a face-down permanent face up (116.2b: a special action, any time you have priority; no stack):
   * its morph / megamorph / disguise cost (702.37e, 702.168d), or a manifested or cloaked creature card's
   * mana cost (701.40b, 701.58c). Megamorph puts a +1/+1 counter on it. "When this is turned face up" triggers.
   */
  turnFaceUp(seat: SeatId, iid: string, pay?: Payment) { this.gather(() => this.withLedger(pay, () => this.turnUp(seat, iid, pay))); }
  private turnUp(seat: SeatId, iid: string, pay?: Payment) {
    const card = this.table.cards[iid];
    if (!card || !card.faceDown || this.zoneOf(iid) !== 'battlefield') throw new Error("That isn't a face-down permanent");
    if (card.controller !== seat) throw new Error('Only its controller can turn it face up');
    if (this.snap.pending) throw new Error(questionFirst(this.snap.pending, seat));
    if (this.stack.priority !== seat) throw new Error('Wait until you have priority (116.2b)');
    const ways = faceUpCost(this.table, this.behaviourOf, iid, this.snap.overlay.castOf?.[iid]?.faceDown);
    if (!ways) throw new Error(`${publicName(this.table, iid)} can't be turned face up: it has no morph or disguise, and it isn't a creature card that was manifested or cloaked (702.37e, 701.40b)`);
    const stopped = cantTurnFaceUp(this.view, this.behaviourOf, iid);
    if (stopped) throw new Error(`It can't be turned face up (${stopped})`);
    const was = publicName(this.table, iid);
    // 701.40c-d, 701.58c-d: a manifested or cloaked card with morph or disguise: either way, its controller's choice.
    const up = ways.other && ways.other.cost !== ways.cost && Number(this.choose({ kind: 'choose_option', seat, options: [`Its ${ways.how} cost ${faceUpWords(ways)}`, `Its mana cost ${ways.other.cost}`], text: `${this.table.players[seat]?.name}: turn ${was} face up — pay which cost?`, ask: askKey('faceUpCost', { card: was }), optionAsks: [askKey('opt.itsCost', { how: ways.how, cost: faceUpWords(ways) }), askKey('opt.itsMana', { cost: ways.other.cost })] })) === 1 ? ways.other : ways;
    // A cost that isn't mana is paid first: one that can't be paid refuses the whole action (118.3).
    const otherCosts = up === ways ? ways.costs : undefined;
    const others = otherCosts?.length ? this.payCosts(seat, iid, otherCosts, was, pay) : [];
    if (others.length) this.settleCosts(others);
    this.tapSources(seat, pay);
    this.payMana(seat, up.cost, manaCostValue(up.cost), was, { self: pay?.self, short: pay?.short, for: { kind: 'face_up', iid } });
    this.specialAction(seat);
    const events: TableEvent[] = [{ type: 'flip', seat, iid, faceDown: false }];
    if (up.how === 'megamorph') events.push({ type: 'counter', seat, iid, kind: '+1/+1', delta: 1 });
    this.settleWith(events, [], [{ kind: 'turned_face_up', obj: objInfo(this.table, iid)! }]);
    this.note(`${was} was turned face up: ${this.table.defs[this.table.cards[iid].defId]?.name}`);
  }

  /**
   * Unlock a door of a Room (709.5e, 116.2m): a special action its controller takes with priority, an
   * empty stack, in a main phase of their own turn, by paying the locked door's mana cost. No stack;
   * the door's abilities start working, and "when you unlock this door" triggers (709.5h).
   */
  unlock(seat: SeatId, iid: string, doorAsked?: number, pay?: Payment) {
    this.gather(() => {
    const card = this.table.cards[iid];
    const def = card ? this.table.defs[card.copyOf ?? card.defId] : undefined;
    const halves = halvesOf(def);
    if (!card || !halves || layoutOf(def) !== 'room' || this.zoneOf(iid) !== 'battlefield' || card.faceDown) throw new Error("That isn't a Room on the battlefield");
    if (card.controller !== seat) throw new Error('Only its controller can unlock a door');
    if (this.snap.pending) throw new Error(questionFirst(this.snap.pending, seat));
    const main = this.table.step === undefined || this.table.step === 'main1' || this.table.step === 'main2';
    if (this.stack.priority !== seat || this.table.activeSeat !== seat || !main || this.stack.items.length || this.stack.pendingTriggers.length) throw new Error('Unlock a door in a main phase of your turn, with priority and an empty stack (709.5e)');
    const locked = [0, 1].filter((d) => card.chosen?.[`door${d}`] !== '1');
    if (!locked.length) throw new Error(`${def!.name}: both doors are unlocked`);
    if (doorAsked !== undefined && !locked.includes(doorAsked)) throw new Error(`${halves[doorAsked]?.name ?? 'That door'} is already unlocked`);
    const who = this.table.players[seat]?.name;
    const door = doorAsked ?? (locked.length === 1 ? locked[0]
      : locked[Number(this.choose({ kind: 'choose_option', seat, options: locked.map((d) => `${halves[d].name}${halves[d].manaCost ? ` ${halves[d].manaCost}` : ''}`), text: `${who}: unlock which door of ${def!.name}?`, ask: askKey('unlockDoor', { card: def!.name }) })) || 0] ?? locked[0]);
    let cost = halves[door].manaCost ?? '{0}';
    // "Unlock costs you pay cost {1} less" (709.5e's unlock cost; 118.7: increases first, then reductions, generic mana only, never below zero).
    const changed = unlockCost(this.view, this.behaviourOf, seat, cost);
    cost = changed.cost;
    const changedBy = changed.from.map((x) => nameOfCard(this.table, x));
    for (const x of changed.unknown) this.note(`${nameOfCard(this.table, x)} changes this unlock cost in a way the engine can't work out — fix the mana paid by hand`);
    this.tapSources(seat, pay);
    this.payMana(seat, cost, manaCostValue(cost), `Unlock ${halves[door].name}`, { self: pay?.self, short: pay?.short });
    this.specialAction(seat);
    const obj = charsFor(this.view, this.behaviourOf)(iid) ?? objInfo(this.table, iid)!;
    // 709.5i: it had the other unlocked designation and got this one: the Room is fully unlocked.
    const fully = locked.length === 1;
    this.settleWith([{ type: 'choose', seat, iid, key: `door${door}`, value: '1' }], [], [{ kind: 'unlocked', obj, door, ...(fully ? { fully: true } : {}) }]);
    this.note(`${who} unlocked ${halves[door].name} (${cost}${changedBy.length ? `: ${[...new Set(changedBy)].join(', ')}` : ''})`);
    });
  }

  /** A card shown from a hand, with its power and toughness there: printed, or worked out ("equal to the number of …", 604.3). */
  private cardInHand(iid: string, seat: SeatId): ObjInfo | null {
    const c = this.table.cards[iid];
    const o = c ? objInfo(this.table, iid) : null;
    return o && { ...o, ...cardPT(this.view, this.behaviourOf, seat, iid, c.faceIndex) };
  }

  /** What a cost just paid named without moving it: the creature chosen or the card revealed for it ("the creature you chose"). */
  /** Cards exiled for a spell's own cost: "the exiled card" of the permanent it becomes (607.2). */
  private costExiled: string[] = [];
  private costObject: { iid: string; revealed: boolean } | null = null;
  /** The one card a cost just paid discarded, as it was ("if the discarded card wasn't a land card"). */
  private costDiscard: ObjInfo | null = null;

  /** What can pay a cost: the cards of `seat` in `zone` fitting `spec` (not `iid` itself unless the spec says so). */
  private costFitting(seat: SeatId, iid: string): (spec: ObjectSpec, zone: ZoneId) => string[] {
    const chars = charsFor(this.view, this.behaviourOf);
    // Spells on the stack wait in their owner's hand (601.2a): they aren't in the hand to pay with.
    const onStackCards = new Set(this.stack.items.flatMap((it) => (it.kind === 'spell' && it.source.iid ? [it.source.iid] : [])));
    // (The battlefield is one zone: a permanent you took control of is yours to pay with, whoever's list a table saved before 2026-12-29 kept it in.)
    // 601.2g-h: a mana source that is sacrificed for its mana (a Treasure) is gone before the other costs are paid:
    // it can't also be what is sacrificed, exiled or tapped for this cost (`ledger`).
    return (spec: ObjectSpec, zone: ZoneId) => (zone === 'battlefield' ? controlledBy(this.table, seat) : this.table.players[seat].zones[zone] ?? []).filter((x) => {
      if (spec.quantifier === 'another' && x === iid) return false;
      if (this.ledger.isSpent(x)) return false;
      if (zone === 'hand' && (x === iid || onStackCards.has(x))) return false;
      const o = zone === 'battlefield' ? chars(x) : objInfo(this.table, x);
      if (!o) return false;
      return fitsObject({ ...spec, quantifier: 'a', count: undefined, zone: undefined, controller: undefined, noun: spec.noun === 'card' ? undefined : spec.noun }, o, { controller: seat, sourceIid: iid }) !== false;
    });
  }

  /** 118.3, 601.2h: the largest X these costs can be paid with, when what they give up says so ("sacrifice X Treasures", "discard X cards"). */
  private mostX(seat: SeatId, iid: string, costs: Cost[]): { max?: number } {
    const fitting = this.costFitting(seat, iid);
    const most = costs.flatMap((c): number[] => {
      if (c.kind === 'sacrifice' && c.what.count === 'X') return [fitting(c.what, 'battlefield').filter((y) => !this.rules.cantSacrifice(y)).length];
      if (c.kind === 'discard' && c.amount === 'X') return [fitting(c.what ?? { quantifier: 'a', noun: 'card' }, 'hand').length];
      if (c.kind === 'remove_counters' && c.amount === 'X' && c.from.quantifier === 'this' && c.counter !== 'any') return [this.table.cards[iid]?.counters[c.counter] ?? 0];
      return [];
    });
    return most.length ? { max: Math.min(...most) } : {};
  }

  /** Can this way of paying a cost (one of its options) be paid at all? */
  private wayPayable(seat: SeatId, iid: string): (o: Cost[]) => boolean {
    const fitting = this.costFitting(seat, iid);
    // 118.3, 601.2h: a way that can't be paid at all isn't offered; with none left the spell can't be cast. (Mana isn't judged here.)
    // The same check as for a cost paid while something resolves (payable.ts). What names the card itself is judged as it's paid.
    const known = (n: Amount) => (typeof n === 'number' ? n : null);
    return (o) => canPayParts(o, {
      amount: known,
      life: (n) => !this.cantPayLifeToo(seat, n),
      energy: () => this.table.players[seat]?.counters?.energy ?? 0,
      library: () => this.table.players[seat]?.zones.library.length ?? 0,
      source: () => true,
      holders: () => [iid],
      canPut: (c) => {
        const no = (y: string, kind: string) => !!countersBarred(this.view, this.behaviourOf, y, kind);
        if (c.kind === 'loyalty') return !(typeof c.amount === 'number' && c.amount > 0 && no(iid, 'loyalty'));
        return c.on.quantifier === 'this' ? !no(iid, c.counter) : fitting(c.on, 'battlefield').some((y) => !no(y, c.counter));
      },
      among: this.amongFor(seat, iid),
    });
  }

  /** What could pay one part of a cost now, nothing spoken for by another part (118.10), and how many it takes; null: it names nothing to count. */
  private amongFor(seat: SeatId, iid: string): (k: Cost) => { among: string[]; n: number } | null {
    const fitting = this.costFitting(seat, iid);
    const free = (xs: string[], how: 'tap' | 'give') => xs.filter((y) => this.ledger.free(y, how));
    return (k) => {
      if (!('what' in k) && k.kind !== 'discard') return null;
      const spec = 'what' in k ? k.what : undefined;
      if (spec?.quantifier === 'this' || spec?.quantifier === 'that') return null;
      const n = spec?.quantifier === 'any_number' ? 0 : typeof spec?.count === 'number' ? spec.count : spec?.count === 'X' ? 0 : 1;
      switch (k.kind) {
        case 'sacrifice': return { among: free(fitting(spec!, 'battlefield').filter((y) => !this.rules.cantSacrifice(y)), 'give'), n };
        case 'discard': return typeof k.amount === 'number' ? { among: free(fitting(spec ?? { quantifier: 'a', noun: 'card' }, 'hand'), 'give'), n: k.amount } : null;
        case 'exile': return k.amount !== undefined && typeof k.amount !== 'number' ? null : { among: free(fitting(spec!, exileCostZone(spec!)), 'give'), n: k.amount ?? n };
        case 'return_to_hand': return { among: free(fitting(spec!, 'battlefield'), 'give'), n };
        case 'tap_other': return { among: free(fitting(spec!, 'battlefield').filter((y) => !this.table.cards[y].tapped), 'tap'), n };
        case 'choose': return { among: fitting(spec!, 'battlefield'), n: 1 };
        case 'reveal': return (spec!.zone ?? 'hand') === 'hand' ? { among: fitting(spec!, 'hand'), n: 1 } : null;
        default: return null;
      }
    };
  }

  /**
   * Pay an activated ability's costs (602.2b, 601.2g-h), all of them before the ability exists:
   * {T} / {Q}, mana from the floating pool, life, sacrifices, discards, exiling, counters,
   * loyalty, milling, tapping other permanents. Choices (which creature to sacrifice, which card to
   * discard) are asked. Returns the table events that pay them; what the engine can't pay is noted.
   */
  private payCosts(seat: SeatId, iid: string, costs: Cost[], name: string, pay?: Payment, x?: number, payFor?: PayFor): TableEvent[] {
    const out: TableEvent[] = [];
    const who = this.table.players[seat]?.name;
    const card = this.table.cards[iid];
    const chars = charsFor(this.view, this.behaviourOf);
    const num = (a: unknown, what: string): number => {
      if (typeof a === 'number') return a;
      if (a === 'X' && x !== undefined) return x;
      // A counted amount ("life equal to the number of colours in your commanders' identity"): worked out on the table.
      if (a && typeof a === 'object') { const n = evalAmount(a as never, { table: this.table, overlay: this.snap.overlay, controller: seat, sourceIid: iid, memory: this.snap.overlay.memory, infoOf: chars }); if (n !== null) return Math.max(0, n); }
      return Math.max(0, Number(this.choose({ kind: 'number', seat, text: `${who}: ${name}, how much ${what}?`, ask: askKey('howMuch', { card: name, what: word(what) }) })) || 0);
    };
    // 107.3a, 601.2b: "sacrifice X Treasures": the X announced for the spell or ability.
    const howMany = (what: ObjectSpec): number => (what.count === 'X' ? num('X', 'X') : what.count ?? 1);
    const fitting = this.costFitting(seat, iid);
    // (`how`: it is tapped or given up for the cost, so it pays no other part of it, 118.10; left out: nothing happens to it.)
    let rest: Cost[] = [];
    const pick = (spec: ObjectSpec, zone: ZoneId, n: number, verb: string, ask?: Ask, able?: (iid: string) => boolean, how?: 'tap' | 'give'): string[] => {
      if (n <= 0) return [];
      const fits = how ? this.freeFor(seat, iid, fitting(spec, zone), how, rest) : fitting(spec, zone), can = able ? fits.filter(able) : fits;
      // (None can pay it: the first one says why.)
      const among = can.length ? can : fits.slice(0, able ? n : undefined);
      if (among.length <= n) return among;
      const distinct = spec.differentNames ? { distinct: { by: 'name' as const, of: Object.fromEntries(among.map((y) => [y, chars(y)?.name || y])) } } : {};
      const a = this.choose({ kind: 'choose_objects', seat, among, min: n, max: n, ...distinct, ...givesUp(verb), text: `${who}: ${verb} for ${name}`, ask }) as string[];
      return a.filter((x) => among.includes(x)).slice(0, n);
    };
    const manual: string[] = [];
    for (const [at, c] of costs.entries()) {
      this.ledger.take(out);
      rest = [...costs.slice(at + 1), ...this.ledger.later];
      switch (c.kind) {
        case 'tap':
          if (card.tapped) throw new Error(`${name}: it is already tapped`);
          if (summoningSick(this.view, chars, iid) && !activatesAsThoughHaste(this.view, this.behaviourOf, iid)) throw new Error(`${name}: ${nameOfCard(this.table, iid)} has summoning sickness, so it can't use {T} abilities yet (302.6)`);
          out.push({ type: 'tap', seat, iids: [iid], tapped: true });
          break;
        case 'untap':
          if (!card.tapped) throw new Error(`${name}: it is already untapped`);
          if (summoningSick(this.view, chars, iid) && !activatesAsThoughHaste(this.view, this.behaviourOf, iid)) throw new Error(`${name}: ${nameOfCard(this.table, iid)} has summoning sickness, so it can't use {Q} abilities yet (302.6)`);
          out.push({ type: 'tap', seat, iids: [iid], tapped: false });
          break;
        case 'mana': this.payMana(seat, c.mana, manaCostValue(c.mana), name, { x, self: pay?.self, short: pay?.short, ...(payFor ? { for: payFor } : {}) }); break;
        case 'mana_amount': if (!pay?.self) this.spendMana(seat, num(c.amount, 'mana'), name, payFor); break;
        case 'pay_life': {
          const n = num(c.amount, 'life');
          // 119.4, 119.8: life can be paid only by a player who has that much and whose life total can change.
          const no = this.cantPayLifeToo(seat, n);
          if (no) throw new Error(`${name}: you can't pay ${n} life — ${no}`);
          if (n > 0) out.push({ type: 'life', seat, delta: -n });
          break;
        }
        case 'sacrifice': {
          // "Can't be sacrificed": it can't pay a cost that sacrifices it (118.3).
          const stuck = (x: string) => { const no = this.rules.cantSacrifice(x); if (no) throw new Error(`${name}: ${nameOfCard(this.table, x)} can't be sacrificed (${no})`); };
          if (c.what.quantifier === 'this') { stuck(iid); out.push({ type: 'move', seat, iids: [iid], to: 'graveyard', sacrifice: true }); break; }
          // "Sacrifice any number of / one or more creatures": the player says which, as the cost is paid (601.2b, 601.2h).
          if (c.what.quantifier === 'any_number' || c.what.quantifier === 'one_or_more') {
            const among = this.freeFor(seat, iid, fitting(c.what, 'battlefield').filter((x) => !this.rules.cantSacrifice(x)), 'give', rest);
            const min = c.what.quantifier === 'one_or_more' ? 1 : 0;
            if (among.length < min) throw new Error(`${name}: nothing to sacrifice for it`);
            if (!among.length) break;
            const words = specWords({ ...c.what, quantifier: 'a', controller: undefined }, true);
            const a = this.choose({ kind: 'choose_objects', gives: 'sacrifice', seat, among, min, max: among.length, ...(min ? {} : { none: 'None' }), text: `${who}: ${name} — sacrifice ${min ? 'one or more' : 'any number of'} ${words} as an additional cost?`, ask: askKey(min ? 'sacrificeOneOrMore' : 'sacrificeAnyNumber', { card: name, what: { en: words, spec: { ...c.what, quantifier: 'a', controller: undefined }, many: true } }) }) as string[];
            const ids = [...new Set((a ?? []).filter((x) => among.includes(x)))];
            if (ids.length < min) throw new Error(`${name}: choose at least one to sacrifice`);
            if (ids.length) out.push({ type: 'move', seat, iids: ids, to: 'graveyard', sacrifice: true });
            break;
          }
          const n = howMany(c.what);
          // 118.3, 201.2c: "… with different names": each has a name and no two share one; fewer such names than needed can't pay it.
          const named = (xs: string[]) => xs.map((y) => chars(y)?.name ?? '').filter(Boolean);
          if (c.what.differentNames && new Set(named(fitting(c.what, 'battlefield'))).size < n) throw new Error(`${name}: it needs ${n} to sacrifice with different names`);
          const ids = pick(c.what, 'battlefield', n, `sacrifice ${n}${c.what.differentNames ? ' with different names' : ''}`, askKey(c.what.differentNames ? 'costSacrificeNames' : 'costSacrifice', { n, card: name }), undefined, 'give');
          if (c.what.differentNames && new Set(named(ids)).size < ids.length) throw new Error(`${name}: the ones sacrificed must have different names`);
          if (ids.length < n) throw new Error(c.what.count === 'X' ? `${name}: X is ${n} and you have only ${ids.length} to sacrifice for it (601.2h)` : `${name}: nothing to sacrifice for it`);
          ids.forEach(stuck);
          if (ids.length) out.push({ type: 'move', seat, iids: ids, to: 'graveyard', sacrifice: true });
          break;
        }
        case 'discard': {
          if (c.what?.quantifier === 'this') { out.push({ type: 'move', seat, iids: [iid], to: 'graveyard' }); break; }
          const n = num(c.amount, 'cards to discard');
          const ids = pick(c.what ?? { quantifier: 'a', noun: 'card' }, 'hand', n, `discard ${n}`, askKey('costDiscard', { n, card: name }), undefined, 'give');
          if (ids.length < n) throw new Error(`${name}: not enough cards to discard`);
          if (ids.length) out.push({ type: 'move', seat, iids: ids, to: 'graveyard' });
          if (ids.length === 1) this.costDiscard = objInfo(this.table, ids[0]);
          break;
        }
        case 'exile': {
          if (c.what.quantifier === 'this') { out.push({ type: 'move', seat, iids: [iid], to: 'exile' }); break; }
          const zone = exileCostZone(c.what);
          if (c.what.quantifier === 'any_number') {
            // "Exile any number of … cards with total mana value N or greater": the player picks; the total is checked.
            const among = this.freeFor(seat, iid, fitting(c.what, zone).filter((y) => y !== iid), 'give', rest); // (the spell being cast is on the stack, not there)
            const total = c.what.totalManaValue;
            const need = total && typeof total.value === 'number' ? total.value : null;
            const mv = (ids: string[]) => ids.reduce((t, x) => t + (objInfo(this.table, x)?.manaValue ?? 0), 0);
            const okTotal = (ids: string[]) => need === null || !total || (total.op === '>=' ? mv(ids) >= need : total.op === '<=' ? mv(ids) <= need : total.op === '>' ? mv(ids) > need : total.op === '<' ? mv(ids) < need : mv(ids) === need);
            if (total && need === null) throw new Error(`${name}: the engine can't count that cost — pay it by hand`);
            if (total?.op === '>=' && !okTotal(among)) throw new Error(`${name}: the cards you could exile don't add up to mana value ${need}`);
            // 118.3: the fewest cards that can reach the total (the phone holds Confirm until the ones picked do).
            const each = among.map((y) => objInfo(this.table, y)?.manaValue ?? 0).sort((p, q) => q - p);
            const least = total?.op === '>=' && need !== null ? (() => { let k = 0, sum = 0; while (sum < need && k < each.length) sum += each[k++]; return k; })() : 0;
            const ids = (this.choose({ kind: 'choose_objects', seat, among, min: least, max: among.length, ...(total && need !== null ? { total: { stat: 'mana_value' as const, op: total.op, value: need, of: Object.fromEntries(among.map((y) => [y, objInfo(this.table, y)?.manaValue ?? null])) } } : {}), text: `${who}: ${name} — exile which cards?${total ? ` (their mana values must add up to ${total.op === '>=' ? 'at least' : total.op === '<=' ? 'at most' : total.op} ${need})` : ''}`, ask: askKey(total ? `exileCards${total.op === '>=' ? 'Least' : total.op === '<=' ? 'Most' : 'Total'}` : 'exileCards', { card: name, ...(total ? { x: total.op === '>=' || total.op === '<=' ? need ?? '' : `${total.op} ${need}` } : {}) }) }) as string[]).filter((x) => among.includes(x));
            if (!okTotal(ids)) throw new Error(`${name}: those cards' mana values add up to ${mv(ids)}, not ${total!.op === '>=' ? 'at least' : total!.op === '<=' ? 'at most' : total!.op} ${need}`);
            if (ids.length) out.push({ type: 'move', seat, iids: ids, to: 'exile' });
            break;
          }
          const n = c.amount !== undefined ? num(c.amount, 'cards to exile') : howMany(c.what);
          const ids = pick(c.what, zone, n, `exile ${n}`, askKey('costExile', { n, card: name }), undefined, 'give');
          if (ids.length < n) throw new Error(`${name}: ${zone === 'battlefield' ? 'nothing to exile for it' : 'not enough cards to exile'}`);
          if (ids.length) out.push({ type: 'move', seat, iids: ids, to: 'exile' });
          break;
        }
        case 'remove_counters': {
          const n = num(c.amount, `${c.counter} counters to remove`);
          // From this permanent, or from one the player picks ("remove a +1/+1 counter from a creature you control").
          // (Of any kind, or from among several: how they are spread is the player's choice, 122.1.)
          const pooled = isPooled(c.from), ofKind = c.counter === 'any' ? '' : `${c.counter} `, some = `${n} ${ofKind}counter${n === 1 ? '' : 's'}`;
          const own = (x: string) => (c.counter === 'any' ? this.table.cards[x].counters : { [c.counter]: this.table.cards[x].counters[c.counter] ?? 0 });
          let from = [iid];
          if (c.from.quantifier !== 'this') {
            const among = enoughOf(fitting(c.from, 'battlefield').filter((x) => !(c.from.quantifier === 'another_each' && x === iid)), n, pooled, (x) => Object.values(own(x)).reduce((k, v) => k + Math.max(0, v), 0));
            if (!among.length) throw new Error(`${name}: nothing has ${some} to remove`);
            from = pooled || among.length === 1 ? among : [((this.choose({ kind: 'choose_objects', seat, among, min: 1, max: 1, text: `${who}: remove ${some} from which, for ${name}?`, ask: askKey(c.counter === 'any' ? 'removeCounters' : 'removeCountersOf', { card: name, n, ...(c.counter === 'any' ? {} : { counter: c.counter }) }) }) as string[]).find((y) => among.includes(y)) ?? among[0])];
          }
          const got = pickCounters(from.map((x) => ({ iid: x, name: nameOfCard(this.table, x), counters: own(x) })), n, { seat, who: who ?? 'A player', src: name, verb: 'remove' }, (q) => this.choose(q)) ?? [];
          if (got.reduce((k, g) => k + g.n, 0) < n) throw new Error(`${name}: it hasn't ${some}`);
          for (const g of got) out.push({ type: 'counter', seat, iid: g.iid, kind: g.kind, delta: -g.n });
          break;
        }
        case 'put_counters': {
          // 118.3, 122.1: "put a page counter on this" as a cost; what can't have those counters can't pay it so.
          const n = num(c.amount, `${c.counter} counters to put`);
          const on = c.on.quantifier === 'this' ? iid : pick(c.on, 'battlefield', 1, `put ${n} ${c.counter} counter${n === 1 ? '' : 's'}`, askKey('costChoose', { card: name, what: { en: specWords({ ...c.on, controller: undefined }), spec: { ...c.on, controller: undefined } } }), (y) => !countersBarred(this.view, this.behaviourOf, y, c.counter))[0];
          if (!on || this.zoneOf(on) !== 'battlefield') throw new Error(`${name}: nothing to put its ${c.counter} counter on`);
          const no = countersBarred(this.view, this.behaviourOf, on, c.counter);
          if (no) throw new Error(`${name}: ${nameOfCard(this.table, on)} can't have ${c.counter} counters put on it (118.3)`);
          if (n > 0) out.push({ type: 'counter', seat, iid: on, kind: c.counter, delta: n, cost: true });
          break;
        }
        case 'loyalty': {
          const n = typeof c.amount === 'number' ? c.amount : (c.amount === '-X' ? -1 : 1) * num('X', 'X');
          if (n < 0 && (card.counters.loyalty ?? 0) < -n) throw new Error(`${name}: not enough loyalty`);
          const no = n > 0 ? countersBarred(this.view, this.behaviourOf, iid, 'loyalty') : null;
          if (no) throw new Error(`${name}: ${nameOfCard(this.table, iid)} can't have loyalty counters put on it (118.3)`);
          if (n) out.push({ type: 'counter', seat, iid, kind: 'loyalty', delta: n, ...(n > 0 ? { cost: true } : {}) });
          break;
        }
        case 'tap_other': {
          const n = howMany(c.what);
          // "Tap three untapped Elves you control": the permanent itself may be one of them (not a {T} cost: 302.6
          // doesn't apply), unless the words say "another" or its own {T} is part of this cost.
          const self = c.what.quantifier !== 'another' && !costs.some((k) => k.kind === 'tap') && !out.some((e) => e.type === 'tap' && e.iids.includes(iid));
          const ids = pick({ ...c.what, quantifier: self ? 'a' : 'another' }, 'battlefield', n, `tap ${n}`, askKey('costTap', { n, card: name }), (x) => !this.table.cards[x].tapped, 'tap').filter((x) => !this.table.cards[x].tapped);
          if (ids.length < n) throw new Error(`${name}: not enough untapped permanents to tap`);
          out.push({ type: 'tap', seat, iids: ids, tapped: true });
          break;
        }
        case 'mill': {
          // 701.17b: a cost to mill more cards than the library holds can't be paid.
          const n = num(c.amount, 'cards to mill'), has = this.table.players[seat]?.zones.library.length ?? 0;
          if (n > has) throw new Error(`${name}: only ${has} card${has === 1 ? '' : 's'} in the library, ${n} can't be milled to pay for it (701.17b)`);
          out.push({ type: 'mill', seat, count: n });
          break;
        }
        case 'reveal': {
          // "Reveal a … card from your hand" as a cost (701.20): only fitting cards; it stays in hand.
          if (c.what.zone && c.what.zone !== 'hand') { manual.push('reveal the card'); break; }
          const r = revealFromHand(this.table, seat, iid, c.what, `for ${name}`, "I can't (cancel)", { key: 'revealFor', card: name }, { choose: this.choose }, true);
          if (r === 'none') throw new Error(`${name}: you have no ${revealWords(c.what)} in hand to reveal`);
          if (r === 'unasked' || !r.length) throw new Error(`${name}: reveal ${revealWords(c.what, true)} to pay for it`);
          out.push({ type: 'reveal', seat, iids: r });
          this.costObject = { iid: r[0], revealed: true };
          break;
        }
        case 'behold': {
          // 701.4a: a permanent you control or a card in your hand; exiled too when the cost says so.
          const what: ObjectSpec = { ...c.what, quantifier: 'a', noun: undefined, zone: undefined, controller: undefined, owner: undefined };
          const field = fitting({ ...what, controller: 'you' }, 'battlefield'), among = [...field, ...fitting(what, 'hand')];
          const kind = specWords({ ...c.what, zone: undefined, controller: undefined });
          if (!among.length) throw new Error(`${name}: you have no ${kind.replace(/^an? /, '')} to behold, on the battlefield or in hand (701.4a)`);
          const a = among.length === 1 ? among : this.choose({ kind: 'choose_objects', seat, among, min: 1, max: 1, text: `${who}: behold ${kind}${c.exile ? ' and exile it' : ''} for ${name} (a permanent you control or a card in your hand)`,
            ask: askKey(c.exile ? 'beholdExile' : 'behold', { card: name, what: { en: kind, spec: { ...c.what, zone: undefined, controller: undefined } } }) }) as string[];
          const it = a.find((y) => among.includes(y));
          if (!it) throw new Error(`${name}: choose what to behold (701.4a)`);
          const shown = !field.includes(it);
          this.costObject = { iid: it, revealed: shown };
          if (c.exile) { out.push({ type: 'move', seat: this.table.cards[it].owner, iids: [it], to: 'exile' }); this.costExiled.push(it); }
          else if (shown) out.push({ type: 'reveal', seat, iids: [it] });
          else this.note(`${name}: ${who} beheld ${chars(it)?.name || nameOfCard(this.table, it)}`);
          break;
        }
        case 'choose': {
          // "Choose a creature you control" as a cost (601.2b): nothing happens to it; the table is told which one.
          const [chosen] = pick(c.what, 'battlefield', 1, `choose ${specWords({ ...c.what, controller: undefined })} you control`, askKey('costChoose', { card: name, what: { en: specWords({ ...c.what, controller: undefined }), spec: { ...c.what, controller: undefined } } }));
          if (!chosen) throw new Error(`${name}: you control nothing to choose for it (118.3)`);
          this.costObject = { iid: chosen, revealed: false };
          this.note(`${name}: ${who} chose ${chars(chosen)?.name || nameOfCard(this.table, chosen)} for its cost`);
          break;
        }
        case 'return_to_hand': {
          if (c.what.quantifier === 'this') { out.push({ type: 'move', seat, iids: [iid], to: 'hand' }); break; }
          // "Return a Forest you control to its owner's hand": the player picks which.
          const n = howMany(c.what);
          const ids = pick(c.what, 'battlefield', n, `return ${n} to hand`, askKey('costReturn', { n, card: name }), undefined, 'give');
          if (ids.length < n) throw new Error(`${name}: nothing to return to your hand for it`);
          out.push({ type: 'move', seat, iids: ids, to: 'hand' });
          break;
        }
        case 'untap_other': {
          const n = howMany(c.what);
          const tappedOnes = fitting({ ...c.what, quantifier: 'another' }, 'battlefield').filter((x) => this.table.cards[x].tapped);
          if (tappedOnes.length < n) throw new Error(`${name}: not enough tapped permanents to untap`);
          const ids = tappedOnes.length === n ? tappedOnes : (this.choose({ kind: 'choose_objects', seat, among: tappedOnes, min: n, max: n, text: `${who}: untap ${n} for ${name}`, ask: askKey('untapFor', { n, card: name }) }) as string[]).filter((x) => tappedOnes.includes(x)).slice(0, n);
          if (ids.length < n) throw new Error(`${name}: not enough tapped permanents to untap`);
          out.push({ type: 'tap', seat, iids: ids, tapped: false });
          break;
        }
        case 'one_of': {
          // "Discard a card or pay {5}": the player picks one way to pay, then pays it.
          const ways = c.options.filter(this.wayPayable(seat, iid));
          if (!ways.length) throw new Error(`${name}: none of the ways to pay its cost can be paid (118.3, 601.2h)`);
          const words = ways.map(wayWords);
          const k = c.options.length > 1 ? Number(this.choose({ kind: 'choose_option', seat, options: words, text: `${who}: ${name} — pay which?`, ask: askKey('payWhich', { card: name }), optionAsks: ways.map((o) => askKey('payCost', { cost: { en: wayWords(o), costs: o } })) })) : 0;
          out.push(...this.payCosts(seat, iid, ways[Number.isInteger(k) && k >= 0 && k < ways.length ? k : 0] ?? [], name, pay, x, payFor));
          break;
        }
        case 'keyword': {
          // 702.122a crew N: tap any number of other untapped creatures you control with total power N or
          // greater; 702.184a station: tap another untapped creature you control. (Not a {T} cost of theirs:
          // a creature that came in this turn can do it.)
          // 701.43a: exert — it won't untap during its controller's next untap step (noted on the permanent).
          if (c.name.toLowerCase() === 'exert') {
            if (this.zoneOf(iid) !== 'battlefield') throw new Error(`${name}: only a permanent on the battlefield can be exerted (701.43a)`);
            out.push({ type: 'choose', seat, iid, key: 'exerted', value: String(this.table.turn) }, { type: 'choose', seat, iid, key: 'exertedBy', value: String(seat) });
            break;
          }
          // 701.67 waterbend {N}: pay {N}; while paying it, each untapped artifact or creature you control
          // you tap pays for {1} (not a {T} cost of theirs: one that came in this turn can help).
          if (c.name.toLowerCase() === 'waterbend' && c.param && /^(\{[^}]+\})+$/.test(c.param.trim())) {
            const parts = parseCost(c.param.trim(), x ?? 0);
            const can = pay?.self ? [] : this.freeFor(seat, iid, controlledBy(this.table, seat), 'tap', rest).filter((y) => !this.table.cards[y].tapped && /\b(artifact|creature)\b/i.test((chars(y)?.typeLine ?? '').split(' — ')[0]));
            const max = Math.min(can.length, parts.generic);
            if (max > 0) {
              const a = this.choose({ kind: 'choose_objects', seat, among: can, min: 0, max, none: 'Pay with mana', text: `${who}: ${name} — waterbend ${c.param.trim()}: tap which artifacts and creatures to help pay? (each pays {1}, 701.67)`, ask: askKey('waterbend', { card: name, cost: c.param.trim() }) }) as string[];
              const ids = [...new Set(a.filter((y) => can.includes(y)))].slice(0, max);
              if (ids.length) {
                parts.generic -= ids.length;
                out.push({ type: 'tap', seat, iids: ids, tapped: true });
                this.note(`${name}: waterbend, ${ids.length} permanent${ids.length === 1 ? '' : 's'} tapped paid {${ids.length}}`);
              }
            }
            this.payMana(seat, c.param.trim(), manaCostValue(c.param.trim()), name, { x, self: pay?.self, short: pay?.short, parts, ...(payFor ? { for: payFor } : {}) });
            break;
          }
          if (c.name !== 'crew' && c.name !== 'station' && c.name !== 'saddle') { manual.push(`${c.name}${c.param ? ` ${c.param}` : ''}`); break; }
          const can = fitting({ quantifier: 'another', types: ['creature'] }, 'battlefield').filter((x) => !this.table.cards[x].tapped && this.ledger.free(x, 'tap'));
          // (702.171a: saddle N is paid the same way as crew N.)
          const crewLike = c.name === 'crew' || c.name === 'saddle';
          // "Crews Vehicles as though its power were 2 greater" / "… using its toughness rather than its power".
          const crewRules = crewLike ? liveStatics(this.view, this.behaviourOf).flatMap((s) => (s.effect.kind === 'crew_power' && (!s.effect.only || s.effect.only === c.name) ? [{ s, e: s.effect }] : [])) : [];
          const power = (x: string) => {
            const ch = chars(x);
            const info = crewRules.length ? ch : null;
            const mine = info ? crewRules.filter((r) => covers(r.e.what, info, r.s) === true) : [];
            const base = mine.some((r) => r.e.useToughness) ? ch?.toughness ?? 0 : ch?.power ?? 0;
            return Math.max(0, base + mine.reduce((n, r) => n + (r.e.plus ?? 0), 0));
          };
          const need = crewLike ? Number(c.param ?? 0) : 0;
          if (!can.length || can.reduce((n, x) => n + power(x), 0) < need) throw new Error(`${name}: ${crewLike ? `you need untapped creatures with total power ${need} or more to ${c.name} it (${c.name === 'crew' ? '702.122a' : '702.171a'})` : 'you need another untapped creature to tap (702.184a)'}`);
          const a = this.choose({ kind: 'choose_objects', seat, among: can, min: 1, max: crewLike ? can.length : 1, ...(crewLike && need > 0 ? { total: { stat: 'power' as const, op: '>=' as const, value: need, of: Object.fromEntries(can.map((x) => [x, power(x)])) } } : {}), text: `${who}: ${crewLike ? `${c.name} ${need} — tap creatures with total power ${need} or more` : 'station — tap which creature? (charge counters equal to its power)'} for ${name}`, ask: askKey(crewLike ? 'crew' : 'station', { card: name, how: c.name, x: need }) }) as string[];
          const ids = [...new Set(a.filter((x) => can.includes(x)))].slice(0, crewLike ? can.length : 1);
          if (!crewLike && !ids.length) throw new Error(`${name}: station — tap one other untapped creature you control (702.184a)`);
          if (!ids.length || ids.reduce((n, x) => n + power(x), 0) < need) throw new Error(`${name}: those creatures have total power ${ids.reduce((n, x) => n + power(x), 0)}, ${c.name} needs ${need} (${c.name === 'crew' ? '702.122a' : '702.171a'})`);
          out.push({ type: 'tap', seat, iids: ids, tapped: true });
          // 702.171c: the creatures tapped for it saddle the Mount ("a creature that saddled it this turn").
          if (c.name === 'saddle') this.fire([{ kind: 'keyword_action', seat, name: 'saddled_by', by: ids, obj: chars(iid) ?? objInfo(this.table, iid) ?? undefined }]);
          break;
        }
        default: { const other = c as Cost; manual.push(other.kind === 'unparsed' ? other.text : other.kind.replace(/_/g, ' ')); }
      }
    }
    if (manual.length) this.note(`${name}: pay the rest of the cost by hand (${manual.join(', ')})`);
    this.ledger.take(out);
    return out;
  }

  /** Activate an ability (602.2). A mana ability tapped to pay for something else (`auto`, the last argument) is part of that payment. */
  activate(...how: Parameters<Live['activateNow']>): void { this.gather(() => { if (how[9]) this.activateNow(...how); else this.withLedger(how[6], () => this.activateNow(...how)); }); }
  private activateNow(seat: SeatId, iid: string, index: number, faceAsked?: number, targets: Record<string, Target[]> = {}, byHand = false, pay?: Payment, xGiven?: number, color?: ManaKey, /** Tapped to pay a cost with no colour named: settled as the cost is paid. */ auto = false) {
    const card = this.table.cards[iid];
    if (!card) throw new Error('That card is not at the table');
    // 708.2: a face-down permanent has no abilities (only the special action of turning it face up).
    // The face that's up (a modal double-faced land played as its back face, 712.12).
    const face = faceAsked ?? card.faceIndex;
    // Its own abilities, then the ones other permanents grant it (Goldspan's Treasures).
    const b = withAllGranted(this.view, this.behaviourOf, iid, this.behaviourOf(card.copyOf ?? card.defId));
    const a = b?.faces[face]?.abilities[index];
    // 708.2: a face-down permanent has none of its card's abilities (only the special action of turning it face
    // up); an ability it was given while face down (a face-down Forest land's mana, 305.6) is its own.
    if (card.faceDown && this.zoneOf(iid) === 'battlefield' && a?.kind !== 'activated') throw new Error('A face-down permanent has no abilities (708.2): turn it face up first');
    if (!b || !a || a.kind !== 'activated') throw new Error('That card has no such ability');
    // 602.2: only a permanent's controller can activate its abilities.
    // ("Any player may activate this ability" is said by the card's own words: of its own abilities, not of one it was given.)
    const ownAbility = !card.faceDown && index < (this.behaviourOf(card.copyOf ?? card.defId)?.faces[face]?.abilities.length ?? 0);
    if (!byHand && this.zoneOf(iid) === 'battlefield' && card.controller !== seat && !(ownAbility && /any player may activate/i.test(this.table.defs[card.copyOf ?? card.defId]?.oracleText ?? ''))) throw new Error(`${b.name}: only its controller can activate its abilities (602.2)`);
    // 717.2: a Class's abilities work from their level up; "Level N" can be activated only at level N−1.
    const shut = byHand ? null : this.abilityShut(iid, b.name, a);
    if (shut) throw new Error(shut);
    if (!byHand) this.checkTiming(seat, iid, { kind: 'activate', index, face });
    // 113.6: an ability that works from a hand or graveyard (cycling 702.29a, unearth) only works there, for its owner.
    if (a.zone && a.zone !== 'battlefield' && (this.zoneOf(iid) !== a.zone || card.owner !== seat)) throw new Error(`${b.name}: ${a.keyword ?? 'that ability'} works only from your ${a.zone}`);
    if (!byHand) { const v = activateVerdict(this.view, this.behaviourOf, seat, iid, a); if (v.check) this.note(v.check); }
    const selfInfo = charsFor(this.view, this.behaviourOf)(iid) ?? objInfo(this.table, iid);
    if (a.keyword === 'ninjutsu') { this.ninjutsu(seat, iid, a.costs, b, face, index, pay); return; }
    if (a.keyword === 'foretell') {
      // 702.143a / 116.2h: a special action, any time you have priority during your turn: {2}, exile it
      // from your hand face down. No stack; nobody else learns which card it is.
      if (this.table.step !== undefined && this.table.activeSeat !== seat) throw new Error('Foretell only during your own turn (702.143a)');
      this.tapSources(seat, pay);
      this.payMana(seat, '{2}', 2, 'Foretell', { self: pay?.self, short: pay?.short });
      this.specialAction(seat);
      this.settleWith([{ type: 'move', seat, iids: [iid], to: 'exile', faceDown: true }, { type: 'choose', seat, iid, key: 'foretoldTurn', value: String(this.table.turn) }], []);
      this.note(`${this.table.players[seat]?.name} foretold a card: it can be cast for its foretell cost on a later turn (702.143a)`);
      return;
    }
    if (a.keyword === 'suspend') {
      // 702.62a, 116.2f: a special action, when you could begin to cast it from your hand: pay the suspend cost, exile
      // it face up with N time counters. No stack.
      if (!byHand) this.checkTiming(seat, iid, { kind: 'cast' });
      const cost = a.costs.find((c) => c.kind === 'mana');
      // ("Suspend X—{X}…. X can't be 0": X is announced as it is suspended, 107.3.)
      const many = a.effects[0]?.kind === 'add_counters' ? a.effects[0].amount : 0;
      const n = typeof many === 'number' ? many : Math.max(0, Number(xGiven ?? this.choose({ kind: 'number', seat, text: `${this.table.players[seat]?.name}: choose X for ${b.name}`, ask: askKey('chooseX', { name: b.name }) })) || 0);
      if (typeof many !== 'number' && n === 0) throw new Error(`${b.name}: X can't be 0`);
      this.tapSources(seat, pay);
      if (cost && cost.kind === 'mana') this.payMana(seat, cost.mana, 0, `Suspend ${b.name}`, { x: n, self: pay?.self, short: pay?.short });
      this.specialAction(seat);
      this.settleWith([{ type: 'move', seat, iids: [iid], to: 'exile' }, ...(n ? [{ type: 'counter' as const, seat, iid, kind: 'time', delta: n }] : [])], []);
      this.note(`${this.table.players[seat]?.name} suspended ${b.name} with ${n} time counter${n === 1 ? '' : 's'}: one is removed at each of their upkeeps; when the last is removed they may cast it without paying its mana cost${/\bCreature\b/.test(this.table.defs[card.defId]?.typeLine ?? '') ? ', and it has haste' : ''} (702.62a)`);
      return;
    }
    if (a.keyword === 'plot') {
      // 702.170a-b, 116.2k: a special action, any time you have priority in your main phase with an empty stack (the
      // ability's sorcery timing, checked above): pay the plot cost, exile it face up from your hand. It becomes plotted:
      // its owner may cast it without paying its mana cost, in their main phase with an empty stack, on a later turn (702.170d).
      const cost = a.costs.find((c) => c.kind === 'mana');
      this.tapSources(seat, pay);
      if (cost && cost.kind === 'mana') this.payMana(seat, cost.mana, 0, `Plot ${b.name}`, { self: pay?.self, short: pay?.short });
      this.specialAction(seat);
      this.settleWith([{ type: 'move', seat, iids: [iid], to: 'exile' }], []);
      if (this.zoneOf(iid) === 'exile') this.settleWith([], [{ type: 'may_play', grant: { iids: [iid], seat: card.owner, mode: 'cast', until: 'rest_of_game', by: seat, turn: this.table.turn, free: true, plotted: true, zone: 'exile' } }]);
      this.note(`${this.table.players[seat]?.name} plotted ${b.name}: from their next turn on, they may cast it from exile without paying its mana cost, in their main phase with an empty stack (702.170d)`);
      return;
    }
    // 107.3 / 602.2b: X in an ability's cost is chosen as it's activated (on the pay sheet, else asked);
    // the ability's effects use the same X.
    const needsX = !a.isManaAbility && a.costs.some((c) => /"X"|\{X\}/.test(JSON.stringify(c)));
    let x = needsX ? xGiven : undefined;
    if (needsX && x === undefined) x = Math.max(0, Number(this.choose({ kind: 'number', seat, text: `${this.table.players[seat]?.name}: choose X for ${b.name}`, ask: askKey('chooseX', { name: b.name }), ...this.mostX(seat, iid, a.costs) })) || 0);
    if (needsX && x === 0 && xCantBeZero(this.table.defs[card.copyOf ?? card.defId])) throw new Error(`${b.name}: X can't be 0`);
    // 602.5b: "Activate only if …" and "activate only once each turn" (the card menu greys it out with the same words).
    if (!byHand) {
      const problem = activationProblem(this.view, this.behaviourOf, seat, iid, face, index, a, b.name, x);
      if (problem) throw new Error(problem);
      // A restriction the engine can't judge is the player's to answer, never assumed.
      if (a.restriction !== undefined && restrictionHolds(this.view, this.behaviourOf, seat, iid, a, x) === null) {
        const ok = this.choose({ kind: 'may', seat, text: `${this.table.players[seat]?.name}: ${b.name} can be activated only if ${conditionWords(a.restriction)}. Is that so now?`, ask: askKey('activateIf', { card: b.name, cond: { en: conditionWords(a.restriction), cond: a.restriction } }) });
        if (!ok) throw new Error(`${b.name}: activate only if ${conditionWords(a.restriction)} (602.5b)`);
      }
    }
    // 602.2b with 601.2b / 700.2a: a modal activated ability's modes are chosen as it is activated (Cankerbloom, Bow of
    // Nylea); a mode whose required target has no legal choice can't be chosen.
    let modes: number[] | undefined;
    const modal = !byHand && !a.isManaAbility ? a.effects.find((e) => e.kind === 'choose_modes') : undefined;
    if (modal && modal.kind === 'choose_modes') {
      const words = this.table.defs[card.copyOf ?? card.defId];
      const options = modeWords(words?.faces?.[face]?.oracleText ?? words?.oracleText, modal.modes);
      const unavailable = this.unavailableModes(b, face, index, iid, seat, modal.modes.length);
      const free = roomFor(modal, unavailable);
      if (free < modal.min && Object.values(unavailable).some((v) => v.startsWith('already chosen'))) throw new Error(`${b.name}: ${this.noModesWhy(unavailable)} (700.2a, 602.2b)`);
      if (free < modal.min) throw new Error(`${b.name}: ${modal.min > 1 ? `${modal.min} of its modes need` : 'every mode needs'} a legal target and ${free ? `only ${free} has one` : 'none has one'} (700.2a, 602.2b)`);
      const picked = this.choose({ kind: 'choose_modes', seat, options, min: modal.min, max: modal.max, text: `${this.table.players[seat]?.name}: choose ${modal.min === modal.max ? modal.min : `${modal.min} to ${modal.max}`} for ${b.name}`, ask: askKey(modal.min === modal.max ? 'modes' : 'modesRange', { n: modal.min, max: modal.max, card: b.name }), ...(Object.keys(unavailable).length ? { unavailable } : {}), ...(modal.repeat ? { repeat: true as const } : {}) }) as string[];
      modes = onceEach(modal, picked.map(Number).filter((n) => n >= 0 && n < modal.modes.length && !unavailable[String(n)]));
      this.rememberModes(b, face, index, iid, modes, options);
    }
    const withModes = modes ? { modes } : {};
    // 602.2b with 601.2c: targets before costs, when a cost changes the board (sacrifice, discard, loyalty…).
    const given = targets;
    if (!byHand && !a.isManaAbility) targets = this.targetsFirst(stackItemFrom({ behaviour: b, face, index, sourceIid: iid, controller: seat, targets, ...withModes, ...(x !== undefined ? { cast: { x } } : {}) }), a.costs, targets, false, this.usesUp(pay));
    const chosenFirst = targets === given ? [] : Object.entries(targets).flatMap(([k, v]) => (given[k]?.length ? [] : v.flatMap((t) => ('iid' in t ? [t.iid] : []))));
    let item: NewItem = { ...stackItemFrom({ behaviour: b, face, index, sourceIid: iid, controller: seat, targets, ...withModes, ...(x !== undefined ? { cast: { x } } : {}) }), ...(byHand ? { origin: 'player' as const } : {}) };
    // 602.2b: the costs are paid as it's activated; the ability exists even if its source is gone by then.
    // (A mana ability with a mana cost of its own, a Signet's {1}: the sources picked for that cost are tapped
    // first too — but not when this ability is itself being tapped as one of another cost's sources.)
    if (!a.isManaAbility || (!auto && pay?.sources?.length)) this.tapSources(seat, pay);
    // 702.193a: a power-up ability costs less during the turn its permanent entered, and is activated only once.
    // "This ability costs {1} less to activate for each legendary creature you control": counted as it's activated.
    // 601.2f, 602.2b: with what other permanents change ("activated abilities of … cost {1} less to activate"): increases first, then reductions.
    const power = byHand ? null : activationTotal(this.view, this.behaviourOf, seat, iid, a, x ?? 0);
    if (power) this.note(`${b.name}: ${power.why}: pay ${power.mana}`);
    const costs = this.payCosts(seat, iid, power ? [{ kind: 'mana', mana: power.mana }, ...a.costs.filter((c) => c.kind !== 'mana')] : a.costs, b.name, pay, x, { kind: 'ability', iid });
    if (a.keyword === 'power-up' && !byHand) costs.push({ type: 'choose', seat, iid, key: powerUpKey(face, index), value: '1' });
    if (a.keyword === 'exhaust' && !byHand) costs.push({ type: 'choose', seat, iid, key: exhaustKey(face, index), value: '1' });
    // A source tapped to pay a cost (no colour named) leaves the earlier sources' choices open too:
    // they are all settled together by what that cost needs, not here.
    if (!(auto && a.isManaAbility)) this.flushFlex(seat);
    // "Sacrifice a creature: … equal to its power": "it" is what was paid, as it last was (608.2h).
    const paid = costs.flatMap((e) => (e.type === 'move' && (e.sacrifice || e.to === 'exile' || e.to === 'graveyard' || e.to === 'hand') ? e.iids : [])).filter((y) => y !== iid);
    const paidSelf = costs.some((e) => e.type === 'move' && e.iids.includes(iid));
    const paidWith = paid[0] ?? (paidSelf ? iid : undefined);
    if (paidWith) {
      const was = this.asLast(paidWith);
      // (113.7a: the source itself, when something else was paid along with it.)
      const self = paidSelf && paid[0] ? this.asLast(iid) : null, each = paid.length > 1 ? paid.flatMap((y) => { const o = this.asLast(y); return o ? [[y, o] as const] : []; }) : [];
      item = { ...item, context: { ...(item.context ?? {}), player: seat, ...(paid[0] ? { iid: paid[0], ...(paid.length > 1 ? { iids: paid } : {}) } : {}), ...(was ? { lki: was } : {}), ...(each.length ? { lkis: Object.fromEntries(each) } : {}), ...(self ? { srcLki: self } : {}) } };
    }
    // 702.184a: the creature tapped to station is "that creature" for the ability.
    const crewedBy = a.keyword === 'station' ? costs.flatMap((e) => (e.type === 'tap' && e.tapped ? e.iids : [])).find((x) => x !== iid) : undefined;
    if (crewedBy) item = { ...item, context: { iid: crewedBy, player: seat } };
    if (a.oncePerTurn && !byHand) { const key = activationKey(this.view, iid, face, index), n = activationsThisTurn(this.view, key); this.markUsed(n ? `${key}#${n + 1}` : key); }
    // 606.3: count this planeswalker's loyalty activation for the turn.
    if (a.costs.some((c) => c.kind === 'loyalty')) {
      const entered = this.snap.overlay.entered?.[iid]?.seq ?? 0;
      const n = loyaltyUsedThisTurn(this.view, iid) + 1;
      this.snap = { ...this.snap, overlay: { ...this.snap.overlay, loyaltyUsed: { ...(this.snap.overlay.loyaltyUsed ?? {}), [iid]: { turn: this.table.turn, n, entered } } } };
    }
    // A mana ability doesn't use the stack (605.3): it just happens.
    if (a.isManaAbility) {
      // 117.3c: whoever activates it with priority has priority afterwards, also when something triggers on it.
      if (!auto && this.stack.priority === seat) this.stack = { ...this.stack, actor: seat };
      // What it makes, counted as it's activated, on the table before its costs are paid (a Treasure is
      // still there; Archdruid counts itself). Each choice it leaves (a colour, {U}{U} / {U}{R} / {R}{R},
      // Nykthos's colour) is the colour named on the sheet, else asked (106.1b) — or, tapped to pay a cost
      // with no colour named, settled by what the cost needs.
      const view = this.view;
      // "{T}, Remove X storage counters from this: Add X mana …": X is the number of counters removed to pay for it.
      const removedX = a.costs.some((c) => c.kind === 'remove_counters' && c.amount === 'X') ? costs.reduce((n, e) => n + (e.type === 'counter' && e.delta < 0 ? -e.delta : 0), 0) : undefined;
      const manaEffects = removedX !== undefined ? (JSON.parse(JSON.stringify(a.effects).replace(/"amount":"X"/g, `"amount":${removedX}`)) as Effect[]) : a.effects;
      const yields = manaYields(view, this.behaviourOf, seat, iid, manaEffects, color);
      // "When that mana is spent to cast …" (written in the ability, or as a trigger of the card): the mana is followed.
      const watch = a.effects.find((e) => e.kind === 'delayed' && (e.event as { on?: string }).on === 'mana_spent');
      const watchTrigger = b.faces[face].abilities.find((t) => t.kind === 'triggered' && t.event.on === 'mana_spent');
      const onSpent: TiedMana['onSpent'] | undefined = watch && watch.kind === 'delayed' ? { what: (watch.event as { what?: ObjectSpec }).what, effects: watch.effects }
        : watchTrigger && watchTrigger.kind === 'triggered' && watchTrigger.event.on === 'mana_spent' ? { what: watchTrigger.event.what, effects: watchTrigger.effects } : undefined;
      const entry = yields ? { seat, iid, name: b.name, view, taps: a.costs.some((c) => c.kind === 'tap'), typeLine: selfInfo?.typeLine ?? '', face, index, ...(onSpent ? { onSpent } : {}), ...(auto ? { quiet: true } : {}), parts: yields.map((y) => ({ effect: y.effect, made: y.made, pool: undefined as ManaPool | undefined })), picked: undefined as ManaPool[] | undefined } : null;
      if (entry) for (const part of entry.parts) { const now = settledYield(part.made, color); part.pool = (now && (auto || !now.any) ? now : null) ?? (auto ? undefined : this.pickYield(seat, b.name, part.made, color, true)); }
      // (Asked before anything is paid, like the land's own choices.)
      if (entry?.taps && entry.parts.every((x) => x.pool)) {
        const open = manaFromTapping(view, this.behaviourOf, seat, iid, entry.parts.reduce((p, x) => addPool(p, x.pool ?? {}), {} as ManaPool)).choose;
        if (open.length && (!auto || color)) {
          // (A colour named with the source is its own choice, when it has one; else that of what the trigger adds.)
          // (So is one it makes anyway: naming the green of a Forest says nothing of what an Aura on it adds.)
          const own = entry.parts.some((x) => !('fixed' in x.made)), said = color && !(!own && entry.parts.some((x) => x.pool?.[color])) ? color : undefined;
          entry.picked = open.map((c) => (said && c.among.includes(said) && (!c.made || !own) ? settledYield(Live.oneOf(c), said) ?? undefined : auto ? undefined : this.pickYield(c.seat, c.name, Live.oneOf(c), undefined, true))) as ManaPool[];
        }
      }
      this.settleWith(costs.map((e) => (e.type === 'tap' ? { ...e, forMana: true } : e)), []);
      let produced = 0;
      if (!entry) this.note(`${b.name}: add the mana by hand`);
      else if (entry.parts.every((x) => x.pool)) produced = this.produce(entry);
      else this.flex.push(entry);
      // The rest of the ability ("this land deals 1 damage to you"), at once (605.3b).
      const rest = restOfManaAbility(a.effects);
      if (rest.length) this.resolveNow(seat, iid, b, face, index, rest);
      // Mana for someone else ("target player adds …") isn't counted here.
      if (a.effects.some((e) => e.kind === 'add_mana' && e.who && e.who !== 'you')) this.note(`${b.name}: the mana another player gets is added by hand`);
      const heard: GameEvent[] = [];
      if (selfInfo && this.hears('activates')) heard.push({ kind: 'activated', seat, obj: selfInfo, mana: true });
      if (entry) heard.push(...this.heardMana(entry, produced));
      this.fire(heard);
      return;
    }
    this.stack = applyStack(this.stack, byHand ? { type: 'fix_add', seat, item, reason: 'activated by hand' } : { type: 'push', seat, item });
    const top = topItem(this.stack);
    if (top && !byHand) this.requireTargets(top.id, chosenFirst);
    // 702.29c: discarding a card to pay for cycling is "cycling" it.
    const cycled: GameEvent[] = a.keyword && /cycling$/.test(a.keyword) && a.zone === 'hand' ? [{ kind: 'cycled', seat, obj: objInfo(this.table, iid)!, ...(x !== undefined ? { x } : {}) }] : [];
    if (costs.length) this.settleCosts(costs, cycled);
    if (top && !byHand && modes?.length && modal) this.fire([faceDilemma(seat)]);
    if (top && selfInfo && !byHand && this.hears('activates')) this.fire([{ kind: 'activated', seat, obj: selfInfo, mana: false, stackId: top.id }]);
    if (top) this.targeted(top.id, Object.values(top.targets).flat());
    if (top) this.chooseTargets(top.id);
  }

  /** Play a land (305.1): a special action; it enters as its replacement effects say, asking the player when they choose. */
  playLand(seat: SeatId, iid: string, face?: number) {
    const card = this.table.cards[iid];
    if (!card) throw new Error('That card is not at the table');
    const zones = this.table.players[seat].zones;
    // "You may play that card" (an impulse draw): a grant covers a land wherever it was exiled.
    const grant = this.grantFor(seat, iid, 'play');
    const zone = (Object.keys(zones) as ZoneId[]).find((z) => zones[z].includes(iid)) ?? (grant ? this.whereIs(iid)?.zone : undefined);
    if (!zone || zone === 'battlefield') throw new Error('Play a land from your hand');
    // 712.12 / 305: a modal double-faced card is played as a land with its land face up (the back one).
    const faces = this.table.defs[card.defId]?.faces;
    const land = (k: number) => /\bLand\b/.test((faces?.[k]?.typeLine ?? (k === 0 ? this.table.defs[card.defId]?.typeLine : '') ?? '').split(' — ')[0]);
    const want = face ?? (!land(0) && faces && faces.length > 1 && land(1) ? 1 : 0);
    if (!land(want)) throw new Error("That face isn't a land");
    // 712.8a: a transforming card has only its front face outside the battlefield; only a modal one is played as its back (712.8c-d).
    if (want === 1 && !isModalDfc(this.table.defs[card.defId])) throw new Error(`${this.table.defs[card.defId]?.name ?? 'That card'}: only its front face can be played, and it isn't a land (712.8a)`);
    this.checkTiming(seat, iid, { kind: 'land' });
    // "You can't play lands" (101.2: a "can't" beats every permission).
    const noLands = playerCant(this.view, this.behaviourOf, seat, ['play_lands']);
    if (noLands) throw new Error(`You can't play lands (${nameOfCard(this.table, noLands.sourceIid)})`);
    // 305.1: from somewhere other than the hand only when something lets you (a Crucible, "play lands from the top of your library").
    // (716.3d: a land exiled on an adventure may be played from there by the player who cast the Adventure.)
    if (zone !== 'hand' && !(zone === 'exile' && (this.snap.adventures ?? []).includes(iid))) this.permissionFor(seat, iid, zone, 'play', want);
    if (grant) this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'may_play_used', iid }) };
    const turn = want !== card.faceIndex ? [{ type: 'transform', seat, iid } as TableEvent] : [];
    this.specialAction(seat);
    this.settleWith([{ type: 'move', seat, iids: [iid], to: 'battlefield', played: true }, ...turn], []);
  }

  /** "Put a trigger on the stack" from a card's menu: the escape hatch for what the engine missed. */
  putAbility(seat: SeatId, iid: string | undefined, index?: number, face?: number, text?: string) {
    // No card (a delayed trigger whose source is gone, an emblem the table doesn't have, anything): free text only.
    if (!iid) {
      const words = text?.trim().slice(0, 300);
      if (!words) throw new Error('Say what it does');
      const item: NewItem = { kind: 'manual', controller: seat, source: { iid: null, oracleId: null, name: words.slice(0, 60) }, ability: null, effects: [], targets: {}, text: words, origin: 'player' };
      this.stack = applyStack(this.stack, { type: 'fix_add', seat, item, reason: 'put on the stack by hand' });
      return;
    }
    const card = this.table.cards[iid];
    if (!card) throw new Error('That card is not at the table');
    const where = this.zoneOf(iid);
    // Never a way to learn another player's hidden card.
    if ((where === 'hand' || where === 'library') && card.owner !== seat) throw new Error('That card is hidden');
    // (Nor a face-down card this seat may not look at: the item would name it. Free words name it "Face-down …".)
    if (card.faceDown && index !== undefined && (card.controller !== seat || !canSee(this.table, iid, seat))) throw new Error('A face-down card has no abilities (708.2)');
    const def = card.faceDown ? { ...this.table.defs[card.defId], name: publicName(this.table, iid), oracleId: null } : where === 'battlefield' ? { ...this.table.defs[card.copyOf ?? card.defId], name: publicName(this.table, iid) } : this.table.defs[card.defId];
    // (An ability another card gave it too, at the number `activate` knows it by.)
    const b = where === 'battlefield' ? withAllGranted(this.view, this.behaviourOf, iid, this.behaviourOf(card.copyOf ?? card.defId)) : this.behaviourOf(card.copyOf ?? card.defId);
    const f = face ?? card.faceIndex;
    // 708.2: a face-down permanent has no abilities (free text still goes on the stack by hand).
    if (index !== undefined && card.faceDown && this.zoneOf(iid) === 'battlefield') throw new Error('A face-down permanent has no abilities (708.2): turn it face up first');
    const a = index === undefined ? undefined : b?.faces[f]?.abilities[index];
    // An activated ability put on the stack by hand still pays its costs first (602.2).
    if (a?.kind === 'activated') { this.activate(seat, iid, index!, f, {}, true); return; }
    const item: NewItem = b && a && a.kind === 'triggered'
      ? { ...stackItemFrom({ behaviour: b, face: f, index: index!, sourceIid: iid, controller: seat, targets: {} }), origin: 'player' }
      : { kind: 'manual', controller: seat, source: { iid, oracleId: def.oracleId ?? null, name: def.name }, ability: null, effects: [], targets: {}, text: `${def.name}: ${text?.trim() || 'a trigger'}`, origin: 'player' };
    this.stack = applyStack(this.stack, { type: 'fix_add', seat, item, reason: 'put on the stack by hand' });
    const top = topItem(this.stack);
    if (top) this.chooseTargets(top.id);
  }

  /** The active player's End turn (a shortcut, 733.2a) was shortened by another player (733.2b): it is over. */
  endTurnShortened() {
    if (this.snap.endingTurn === undefined) return;
    const { endingTurn: _e, ...rest } = this.snap;
    void _e;
    this.snap = rest;
  }

  /**
   * A special action was taken (116.2): it breaks a run of passes (117.4) and the player who took it receives
   * priority afterwards (116.3), the same as after a cast (117.3c): the table's auto-pass waits for them too.
   */
  private specialAction(seat: SeatId) {
    this.stack = applyStack(this.stack, { type: 'special_action', seat });
    if (this.stack.priority === seat) this.snap = { ...this.snap, justActed: seat };
  }

  pass(seat: SeatId) {
    if (this.stack.priority !== seat) throw new Error('You don\'t have priority');
    if (this.snap.justActed !== undefined) { const { justActed: _j, ...rest } = this.snap; void _j; this.snap = rest; }
    this.stack = applyStack(this.stack, { type: 'pass', seat });
    if (this.stack.priority !== null && this.stack.passed.length < this.stack.seats.length) return;
    // (Said at once: an error from here on is the engine's own, never a reason why this player may not pass.)
    this.goingOn = this.stack.items.length ? `resolving ${topItem(this.stack)!.source.name}` : 'the next step';
    if (this.stack.items.length) this.resolveTop([]);
    else if (this.stack.stepEnded) this.nextStep([]);
    this.goingOn = null;
  }
  /** What the engine is doing by itself since everybody passed: words for `stuckStep`, null outside of it. */
  goingOn: string | null = null;

  answer(seat: SeatId, answer: Answer) {
    const p = this.snap.pending;
    if (!p) throw new Error('Nothing is being asked');
    if (p.seat !== seat) throw new Error('That question is for another player');
    delete this.snap.pending;
    if (p.kind === 'targets') {
      const item = this.stack.items.find((i) => i.id === p.itemId);
      if (!item || answer === WITHDRAWN) return;
      const ids = (answer as string[]) ?? [];
      // Limits on the whole choice ("that share a creature type", "with total mana value X or less").
      const spec = targetSlots(item.effects).find((s) => s.slot === p.slot)?.spec;
      const problem = spec ? this.groupProblem(spec, ids, item) : null;
      if (problem) throw new Error(`${item.source.name}: ${problem}`);
      this.stack = applyStack(this.stack, { type: 'fix_targets', own: true, seat, id: item.id, targets: { ...item.targets, [p.slot]: ids.map((x) => this.targetOf(x)) }, reason: 'targets chosen' });
      // Strive (702.?, 601.2f): it costs more for each target beyond the first; paid from the floating mana.
      const strive = this.striveOf(item);
      if (strive && ids.length > 1) {
        this.payStrive(item, strive, ids.length);
      }
      // "Whenever this becomes the target of a spell or ability" (the item's controller chose them, 601.2c).
      const fresh = newTargets(ids.map((x) => this.targetOf(x)), item.targets);
      this.gather(() => {
        this.targeted(item.id, fresh);
        // Any other slot (of this item or another new one) still to choose?
        this.askNextTargets();
      });
      return;
    }
    // (A withdrawn question, 800.4: what was being done goes on with the answers so far.)
    // (A game saved at the "Deal combat damage" button, which nobody is asked any more: there is nothing in it to answer.)
    const button = p.kind === 'combat' && /^combat(Damage|First)$/.test(p.ask?.key ?? '');
    const given = answer === WITHDRAWN || button ? p.answers : [...p.answers, answer];
    // (A game saved while such a question stood over a stack: it goes on from here.)
    if ((p.kind === 'combat' || p.kind === 'step') && (this.stack.items.length || this.stack.pendingTriggers.length)) { this.withdrawStepQuestion(); return; }
    if (p.kind === 'combat') { this.nextStep([], p.attackers ? { attackers: p.attackers } : {}, given); return; }
    if (p.kind === 'resolve') {
      this.unchecked = [...(p.unchecked ?? [])];
      this.rolls = p.rolls ?? [];
      if (answer === WITHDRAWN) { this.resolveTop([...given], p.held, p.itemId, 'go_on', [...(p.ids ?? [])]); return; }
      // 608.2g: a payment is made now, before the resolution goes on; what it triggers waits for the end (603.3).
      const settled = this.paidAnswer(seat, p.pay, answer);
      this.resolveTop([...p.answers, settled.answer], [...(p.held ?? []), ...settled.held], p.itemId, undefined, idsWith(p));
    } else this.nextStep(given);
  }

  /** An answer as the resolution keeps it: a payment is made, and what became of it recorded; anything else as it is. */
  private paidAnswer(seat: SeatId, pay: ManaAsk | undefined, answer: Answer): { answer: Answer; held: Triggered[] } {
    if (!pay) {
      if (isPayAnswer(answer)) throw new Error('That question asks for no mana');
      return { answer, held: [] };
    }
    const before = this.heldTriggers.length;
    const mid = this.midResolution;
    this.midResolution = true;
    this.paying++;
    try { return { answer: this.payWhileResolving(seat, pay, answer), held: this.heldTriggers.splice(before) }; } finally { this.paying--; this.midResolution = mid; }
  }

  /**
   * Pay the mana of a cost asked for while something resolves (118.12, 608.2g): the sources the player chose are
   * tapped (each checked here: theirs, untapped, usable now), then the whole cost leaves the pool, or nothing
   * happens at all and the question stays (118.3). A plain yes: the engine picks the sources.
   */
  private payWhileResolving(seat: SeatId, pay: ManaAsk, answer: Answer): PaidFact {
    if (answer === false) return { paid: false };
    if (answer !== true && !isPayAnswer(answer)) throw new Error('Pay, or say that you don\'t');
    const a: PayAnswer = answer === true ? {} : answer;
    const hasX = /\{X\}/i.test(pay.cost);
    const payFor: PayFor = { kind: pay.spell ? 'spell' : 'resolution', iid: pay.iid ?? '' };
    let x: number | undefined;
    if (hasX) {
      // 107.3f: X is chosen as the cost is paid.
      x = a.x ?? Number(this.choose({ kind: 'number', seat, text: `${this.table.players[seat]?.name}: ${pay.source} — choose X for ${pay.cost}`, ask: askKey('xForCost', { card: pay.source, cost: pay.cost }) }));
      if (!Number.isInteger(x) || x < 0) throw new Error('X is a whole number, 0 or more (107.1b)');
    }
    if (a.self) return { paid: true, self: true, ...(pay.spell ? {} : { fresh: true as const }), ...(x !== undefined ? { x } : {}) };
    const parts = parseCost(pay.cost, x ?? 0);
    const key = String(seat);
    let sources = a.sources;
    if (!sources) {
      const got = autoPayment(this.view, this.behaviourOf, seat, parts, { pool: poolOf(this.snap, key), tied: this.snap.tied?.[key] }, { payFor, exclude: pay.exclude, life: pay.life });
      if (!got) throw new Error(`${pay.source}: the engine can't pay ${partsText(parts)} from what you have untapped: make the mana first, or don't pay`);
      sources = got.map((s) => ({ iid: s.iid, index: s.index }));
    }
    if (!Array.isArray(sources) || new Set(sources.map((s) => s?.iid)).size !== sources.length) throw new Error('A source can be tapped only once');
    for (const s of sources) {
      const can = !pay.exclude?.includes(s.iid) && usableSource(this.view, this.behaviourOf, seat, s.iid, s.index, payFor);
      if (!can) throw new Error(`${this.table.cards[s.iid] && canSee(this.table, s.iid, seat) ? nameOfCard(this.table, s.iid) : 'That'} can't be tapped for this mana now`);
    }
    if (pay.spell) {
      // 601.2h: a spell's mana is taken as it is cast, once the resolution is done; here only that it is enough.
      const tapped = sources.flatMap((c) => { const s = usableSource(this.view, this.behaviourOf, seat, c.iid, c.index, payFor); return s ? [c.color && s.makes.any ? { ...s, options: [c.color] } : s] : []; });
      const pool = poolOf(this.snap, key);
      const left = afterTiedMana(this.view, this.behaviourOf, seat, this.snap.tied?.[key] ?? [], parts, payFor, [...poolUnits(pool), ...tapped.flatMap(unitsOf)]);
      if (!left.ask && !sourcesCover(pool, left.parts, tapped) && !sourcesCover(pool, withoutPhyrexian(left.parts, pay.life ?? 0), tapped)) throw new Error(`${pay.source}: that doesn't cover ${partsText(parts)} (601.2h)`);
      return { paid: true, sources, ...(x !== undefined ? { x } : {}) };
    }
    this.tapSources(seat, { sources });
    this.payMana(seat, pay.cost, 0, pay.source, { parts, for: payFor, strict: true });
    return { paid: true, fresh: true, ...(x !== undefined ? { x } : {}) };
  }

  /**
   * Mana made while a resolution waits on a question: for the cost it asks for (605.3a, 608.2g), or by hand at any
   * other time (tapping for mana is free of timing at this table: RULES_COUNCIL.md B06-14). What the mana ability
   * triggers and the state-based actions wait for the resolution (603.3, 704.4), and the question is asked again.
   */
  manaWhileAsked(activate: () => void) {
    const p = this.snap.pending;
    if (p?.kind !== 'resolve') { activate(); return; }
    this.unchecked = [...(p.unchecked ?? [])];
    const before = this.heldTriggers.length;
    this.midResolution = true;
    this.paying++;
    try { activate(); } finally { this.paying--; this.midResolution = false; }
    this.flushFlex();
    this.reask([...(p.held ?? []), ...this.heldTriggers.splice(before)]);
  }

  /** Ask the pending resolution's question again (mana was made for it, or a question on top of it was dropped). */
  reask(held?: Triggered[]) {
    const p = this.snap.pending;
    if (p?.kind !== 'resolve') return;
    delete this.snap.pending;
    if (!this.unchecked.length) this.unchecked = [...(p.unchecked ?? [])];
    this.rolls = p.rolls ?? [];
    this.resolveTop([...p.answers], held ?? p.held, p.itemId, 'ask_again', [...(p.ids ?? [])]);
  }

  /** Can this player pay this mana cost now (118.3)? For the resolution's own questions. */
  private readonly manaCoverNow = (seat: SeatId, cost: string, o: { exclude: string[]; life: number }) =>
    manaCover(this.view, this.behaviourOf, seat, cost, { pool: poolOf(this.snap, seat), tied: this.snap.tied?.[String(seat)] }, { payFor: { kind: 'resolution', iid: '' }, exclude: o.exclude, life: o.life });

  /** What casting this card would cost a player while something resolves (608.2g), for the resolution's own question. */
  private readonly castCostNow = (seat: SeatId, iid: string, exclude: string[], alt?: CastFor, face?: 1): { why: string } | { cost: string | null; cover: 'covered' | 'unsure' | 'no'; life: number } => {
    const why = this.uncastableNow(seat, iid, face);
    if (why) return { why };
    const life = cantPayLife(this.view, this.behaviourOf, seat, 1) ? 0 : this.table.players[seat]?.life ?? 0;
    const card = this.table.cards[iid];
    const def = this.table.defs[card?.defId ?? ''];
    const other = face ? def?.faces?.[1] : undefined;
    const total = spellCost(this.view, this.behaviourOf, seat, iid, 0, alt ?? (other?.manaCost ? { mana: other.manaCost, label: other.name } : undefined));
    // (Which half, or which creatures help to pay for it, is chosen as it is cast: the cost is worked out then.)
    if (!def || !total || halvesOf(def) || payHelps(this.view, this.behaviourOf, seat, iid, total.parts, charsFor(this.view, this.behaviourOf)).length) return { cost: null, cover: 'unsure', life };
    const xs = ((alt ? alt.mana : other ? other.manaCost : def.manaCost)?.match(/\{X\}/gi) ?? []).join('');
    const cost = xs ? `${xs}${costTotal(total.parts) ? partsText(total.parts) : ''}` : partsText(total.parts);
    return { cost, life, cover: manaCover(this.view, this.behaviourOf, seat, cost, { pool: poolOf(this.snap, seat), tied: this.snap.tied?.[String(seat)] }, { payFor: { kind: 'spell', iid }, exclude, life }) };
  };

  /** "As this transforms into [the other face], …": that face's own instructions for the moment it turns (not a trigger). */
  private asTransformsOf(iid: string): Effect[] {
    const c = this.table.cards[iid];
    const b = c ? this.behaviourOf(c.copyOf ?? c.defId) : null;
    return (b?.faces[c.faceIndex === 0 ? 1 : 0]?.abilities ?? []).flatMap((a) => (a.kind === 'replacement' && a.effect.kind === 'as_transforms' ? a.effect.effects : []));
  }

  /** What a resolution reads from the table as it is now (the answers given so far included). */
  private resolveCtx(answers: Answer[], shields: Pick<ReplaceCtx, 'overlayOut' | 'shieldUsed' | 'used'>) {
    let lifeChanges: boolean | undefined;
    return {
      keywordsOf: keywordsOf(this.table, this.behaviourOf, this.snap.overlay), charsOf: charsFor(this.view, this.behaviourOf),
      damageMod: (src: Parameters<typeof modifyDamage>[0], to: Parameters<typeof modifyDamage>[1], n: number, now?: { table: TableState; overlay?: RulesOverlay }, shieldCounters?: ReplaceCtx['shieldCounters'], unpreventable?: boolean) => modifyDamage(src, to, n, false, { ...(shieldCounters ? { shieldCounters } : {}), ...(unpreventable ? { unpreventable } : {}), view: now ? { table: now.table, overlay: now.overlay ?? this.view.overlay } : this.view, behaviourOf: this.behaviourOf, choose: this.choose, notes: this.snap.notes, ...shields }),
      millCount: (seat: SeatId, n: number, now?: { table: TableState; overlay?: RulesOverlay }) => millCount(seat, n, { view: now ? { table: now.table, overlay: now.overlay ?? this.view.overlay } : this.view, behaviourOf: this.behaviourOf, choose: this.choose, notes: this.snap.notes, ...shields }),
      onStack: this.stack.items.map((i) => i.id), stackItems: this.stack.items, goneItems: () => this.stack.history.map((h) => h.item), overlay: this.snap.overlay, answers, mana: this.manaCoverNow, castCost: this.castCostNow, drawInstead: (seat: SeatId) => drawInstead(this.view, this.behaviourOf, seat), shuffle: (cards: string[]) => shuffled(cards, this.resolveRng), memory: this.snap.overlay.memory, rules: this.rules,
      asTransforms: (iid: string) => this.asTransformsOf(iid),
      exiledOffStack: (it: StackItem) => this.exiledOffStack(it),
      cantCast: (seat: SeatId, iid: string) => this.uncastableNow(seat, iid, undefined, 'exile'),
      castBarred: (seat: SeatId, iid: string, zone: ZoneId) => this.castBarred(seat, iid, zone),
      drawnThisTurn: this.snap.drawn?.turn === this.table.turn ? this.snap.drawn.iids : [],
      lifeReplaced: () => (lifeChanges ??= lifeReplaced(this.view, this.behaviourOf)),
      boardSoFar: (evs: TableEvent[], overlayEvents: OverlayEvent[], gameEvents: GameEvent[], of?: Made) => boardSoFar(this.view, this.behaviourOf, evs, overlayEvents, gameEvents, this.tokenOrder(), of),
      // 800.4a: a player who left the game isn't "each opponent" / "each player" any more (the goldfish is one at a solo table).
      live: [...liveSeats(this.table), ...(this.table.players.length === 1 ? [GOLDFISH] : [])],
    };
  }

  /**
   * What a mana ability does besides adding mana ("this land deals 1 damage to you", "you gain 2
   * life"): it happens at once, as the ability resolves (605.3b: no stack). Choices are asked.
   */
  private resolveNow(seat: SeatId, iid: string, b: CardBehaviour, face: number, index: number, effects: Effect[]) {
    const item = { ...stackItemFrom({ behaviour: b, face, index, sourceIid: iid, controller: seat, targets: {} }), id: '__now', effects } as StackItem;
    const answers: Answer[] = [];
    // 615.7: the prevention shields its damage uses up (worked out again with each answer, as the resolution is).
    const fresh = () => ({ overlayOut: [] as OverlayEvent[], shieldUsed: {} as Record<number, number>, used: [] as UsedShield[] });
    let shields = fresh();
    let r = resolveItem(this.table, item, this.resolveCtx(answers, shields));
    for (let guard = 0; r.outcome === 'needs_answer' && guard < 20; guard++) {
      const q = r.question!;
      this.underWay = r.soFar ?? [];
      const settled = this.paidAnswer(q.seat, q.kind === 'pay' ? q.mana : undefined, this.choose(q));
      this.heldTriggers.push(...settled.held);
      answers.push(settled.answer);
      shields = fresh();
      r = resolveItem(this.table, item, { ...this.resolveCtx(answers, shields), begun: true });
    }
    this.note(...(r.notes ?? []));
    this.note(...r.manual.map(asInstruction));
    this.settleWith(r.tableEvents, [...r.overlayEvents, ...shields.overlayOut], r.gameEvents ?? [], r.copies);
    this.saysLasting(r.overlayEvents, item.source.name, seat);
    this.dealBack(shields.used);
  }

  /**
   * One-shot prevention shields some damage just used (615.6): each ends, and one that deals the damage back does so.
   * That damage is prevented and used up like any other (615.7), by the shields of the player it hits.
   */
  private dealBack(used: UsedShield[]) {
    if (!used.length) return;
    const more = { overlayOut: [] as OverlayEvent[], shieldUsed: {} as Record<number, number>, used };
    const s = shieldEvents(this.view, used, (src, toSeat, n) => modifyDamage(src, { seat: toSeat }, n, false, { view: this.view, behaviourOf: this.behaviourOf, choose: this.choose, notes: this.snap.notes, ...more }));
    this.settleWith(s.tableEvents, [...s.overlayEvents, ...more.overlayOut], s.gameEvents);
    this.note(...s.notes);
  }

  /** What a resolution rolls: the numbers it already used come first (`Pending.rolls`), so an answer meets the same cards. */
  private rolls: number[] = [];
  private rolled: number[] = [];
  private readonly resolveRng: Rng = () => { const n = this.rolled.length < this.rolls.length ? this.rolls[this.rolled.length] : this.rng(); this.rolled.push(n); return n; };

  resolveTop(answers: Answer[], held: Triggered[] = [], itemId?: string, again?: 'go_on' | 'ask_again', /** Which question each of `answers` was given to. */ ids: string[] = []) {
    // 608.2, 603.3b: everything the resolution did is over before anyone gets priority: what its pieces triggered is one batch.
    // (Whether it is over, with nothing cast by it: then the step may carry on by itself.)
    const over = this.gather((): boolean => {
    // The item that was asking goes on, whatever was put above it since (608.2).
    const top = itemId === undefined ? topItem(this.stack) : this.stack.items.find((i) => i.id === itemId);
    if (!top) {
      // (Taken off the stack by hand while it was asking: there is nothing left to resolve.)
      if (itemId !== undefined) { this.note('What was being resolved is no longer on the stack: nothing more happens'); this.settleWith([], [], [], undefined, null, held); }
      return false;
    }
    worked(this.table.players.reduce((n, p) => n + p.zones.battlefield.length, 0));
    const begun = answers.length > 0 || !!again;
    // 733.2c, 117.3b: something another player controls resolving is new to the active player: End turn stops
    // here, and they get the priority that follows (their own triggers that ask nothing don't stop it).
    if (top.controller !== this.table.activeSeat) this.endTurnShortened();
    /** What the gift set off (below): put on the stack once the spell has finished resolving (603.3), never under it. */
    const giftHeld: Triggered[] = [...held];
    /** How many items are under the one resolving: a spell this resolution casts goes right above them. */
    const under = this.stack.items.indexOf(top);
    // "the number of times this ability has resolved this turn" (this time included): counted once per resolution, each
    // ability of the permanent by itself. `res:<iid>` is the count of the one resolving now (what the condition reads).
    if (!begun && top.source.iid && top.kind !== 'spell') {
      const o = this.snap.overlay;
      const memory = memoryFor(o.memory, this.table.turn);
      // (Of this object: one that left and came back starts over, 400.7.)
      const seq = seqOf(sourceWas(this.table, top.context, top.source.iid)), which = top.ability ? `${top.ability.face}.${top.ability.index}` : top.text;
      const now = onceKey('res', o, top.source.iid, undefined, seq), own = onceKey('res', o, top.source.iid, which, seq), n = (memory.seen[own] ?? 0) + 1;
      this.snap = { ...this.snap, overlay: applyOverlay(o, { type: 'memory', memory: { ...memory, seen: { ...memory.seen, [own]: n, [now]: n } } }) };
    }
    // Prevention shields used up and what a prevention effect does next (615.5, 615.7), across this item's damage.
    const shields = { overlayOut: [] as OverlayEvent[], shieldUsed: {} as Record<number, number> };
    // One-shot prevention shields this resolution's damage uses up ("the next time a source would deal damage to you …").
    const usedShields: UsedShield[] = [];
    const ctx = () => ({ ...this.resolveCtx(answers, { ...shields, used: usedShields }), recorded: true as const, ids });
    // 702.174j: an instant or sorcery whose gift was promised gives the gift first, before its other instructions.
    // (It is part of the resolution: what it triggers waits until the spell is done, 603.3 — held as during a payment.)
    if (!begun && top.kind === 'spell' && typeof top.cast?.gift === 'number' && top.source.iid && !this.isPermanentCard(top.source.iid)) {
      const before = this.heldTriggers.length;
      this.paying++;
      try { this.giveGift(top, top.cast.gift); } finally { this.paying--; }
      giftHeld.push(...this.heldTriggers.splice(before));
    }
    const tableBefore = this.table;
    if (!begun) this.rolls = [];
    this.rolled = [];
    const r = resolveItem(this.table, top, { ...ctx(), ...(begun ? { begun } : {}), ...(again === 'ask_again' ? { reask: true } : {}) });
    watch.resolving?.(top, r.outcome, r.manual);
    if ([...(r.soFar ?? []), ...r.tableEvents].some((e) => e.type === 'reveal' || (e.type === 'move' && e.to === 'exile'))) this.shower = top.controller;
    if (r.outcome === 'needs_answer') {
      this.underWay = r.soFar ?? [];
      const q = this.withNoCast(r.question!);
      // (Whether the engine's own count covers it stays with the asked player: it could tell the others about a hand.)
      const { cover: _c, ...pay } = q.kind === 'pay' && q.mana ? q.mana : ({} as ManaAsk);
      void _c;
      this.ask({ kind: 'resolve', seat: q.seat, itemId: top.id, answers, ...(ids.some(Boolean) ? { ids } : {}), ...(r.questionId ? { id: r.questionId } : {}), ...(this.rolled.length ? { rolls: this.rolled } : {}), text: q.quiet?.text ?? q.text, ...(q.quiet ? { ask: q.quiet.ask } : q.ask ? { ask: q.ask } : {}), ...(giftHeld.length ? { held: giftHeld } : {}), ...(pay.cost !== undefined ? { pay } : {}), ...(this.unchecked.length ? { unchecked: this.unchecked } : {}) }, q);
      return false;
    }
    this.note(...(r.notes ?? []));
    // 702.34a: a countered spell that goes to exile wherever it would go: "put it into its owner's hand instead" has nothing left to do.
    const sentOff = r.stackEvents.flatMap((e) => (e.type === 'counter' && !e.exiled ? [this.stack.items.find((x) => x.id === e.id) ?? this.stack.history.find((h) => h.item.id === e.id)?.item] : []));
    const settled = sentOff.length > 0 && sentOff.every((x) => x?.kind === 'spell' && this.exiledOffStack(x));
    this.note(...r.manual.filter((m) => !(settled && /: (?:if that spell is countered this way, )?put (?:it|that card|that spell) [^.]*\binstead\b/i.test(m))).map(asInstruction));
    this.note(...mayPlayWords(this.table, r, top.source.name));
    // 603.7: a delayed trigger about cards that aren't where it looks for them any more: said, so nobody waits for it.
    if (r.outcome === 'resolved' && top.kind === 'triggered' && top.context?.iids?.length && didNothing(r)) {
      const [iid, more] = top.context.iids;
      // (They are there, and it is an "if" that doesn't hold: "exile them unless you have the city's blessing".)
      const there = top.context.iids.filter((x) => x !== top.context!.returned && !top.context!.left?.includes(x) && this.zoneOf(x) && this.zoneOf(x) !== 'phased');
      const first = top.effects[0], only = there.length && first?.kind === 'if' && !first.else?.length ? conditionWords(first.condition) : null;
      const why = more ? "what it was about isn't there any more" : `${this.table.cards[iid] ? publicName(this.table, iid) : 'it'} ${this.table.players.some((p) => p.zones.phased?.includes(iid)) ? 'is phased out' : "isn't there any more"}`;
      this.note(`${top.source.name}: ${only ? `it does something only if ${toldToAll(only, this.table.players[top.controller]?.name ?? 'its controller')}, and that isn't so: nothing happens` : `${there.length ? 'there is nothing for it to do' : why}, so nothing happens`}`);
    }
    if (top.kind === 'manual' && !top.effects.length) this.note(`${top.text} — do it by hand`);
    if (r.outcome === 'fizzled') this.note(`${top.text}: fizzled, no legal targets (608.2b)`);
    this.stack = applyStack(this.stack, { type: 'resolve', id: top.id, outcome: r.outcome as 'resolved' | 'fizzled', ...(begun ? { mid: true as const } : {}), ...(r.outcome === 'fizzled' ? { reason: 'no legal targets (608.2b)' } : {}) });
    const wereOnStack = new Set(this.stack.items.map((i) => i.id));
    /** 115.7: items whose targets this resolution changed, with the targets that are new to them. */
    const retargeted: { id: string; fresh: Target[] }[] = [];
    for (const e of r.stackEvents) {
      const was = e.type === 'fix_targets' ? this.stack.items.find((i) => i.id === e.id)?.targets : undefined;
      this.stack = applyStack(this.stack, e);
      if (was && e.type === 'fix_targets') retargeted.push({ id: e.id, fresh: newTargets(Object.values(e.targets).flat(), was) });
    }
    // 701.27g: a permanent that transformed isn't transformed again by its own abilities that were already on the stack.
    for (const e of r.tableEvents) if (e.type === 'transform' && this.stack.items.some((x) => x.kind !== 'spell' && x.source.iid === e.iid)) this.stack = applyStack(this.stack, { type: 'transformed', iid: e.iid });
    // 707.10c: copies whose controller chose new targets as they were made.
    const freshCopies = this.stack.items.filter((i) => !wereOnStack.has(i.id));
    for (const ct of r.copyTargets ?? []) {
      const it = freshCopies[ct.nth];
      if (!it) continue;
      this.stack = applyStack(this.stack, { type: 'fix_targets', own: true, seat: it.controller, id: it.id, targets: ct.targets, reason: 'new targets for the copy (707.10c)' });
      this.targeted(it.id, Object.values(ct.targets).flat(), it.targets);
    }
    // 707.10: spell copies this resolution made ("whenever you cast or copy an instant or sorcery spell").
    const copied = r.stackEvents.some((e) => e.type === 'copy') ? this.stack.items.filter((i) => !wereOnStack.has(i.id) && i.kind === 'spell') : [];
    const src = top.source.iid;
    const where = src ? this.zoneOf(src) : null;
    let tableEvents = r.tableEvents;
    let gameEvents = r.gameEvents ?? [];
    const srcDef = src ? this.table.defs[this.table.cards[src]?.defId] : undefined;
    // An adventurer card cast as its Adventure (an instant or sorcery): exiled as it resolves, to be cast later as the permanent.
    const adventure = top.kind === 'spell' && !top.copy && layoutOf(srcDef) === 'adventure' && top.cast?.half === 1;
    let onAdventure = false;
    let rebound = false;
    /** The creature card an Aura with "enchant creature card in a graveyard" returned as it entered. */
    let returnedBy: string | null = null;
    if (top.kind === 'spell' && top.copy && src) {
      // 707.10f / 608.3f: a copy of a permanent spell becomes a token as it resolves; a copy of an instant or
      // sorcery just stops existing. The card itself isn't the copy: it stays where it is.
      if (r.outcome === 'resolved' && srcDef && this.isPermanentCard(src, top.cast?.face) && !(layoutOf(srcDef) === 'adventure' && top.cast?.half === 1)) {
        tableEvents = [...tableEvents, { type: 'token_create', seat: top.controller, def: srcDef, count: 1, notCreated: true }];
        // "Copy target creature spell, except it isn't legendary": the token has the copy's exceptions (707.9b).
        // 707.10: the copy has the spell's X; a copied Aura spell's token enters attached to the copy's target (303.4a).
        const auraOn = top.effects[0]?.kind === 'attach' ? (top.targets.t0 ?? []).find((t): t is { iid: string } => 'iid' in t)?.iid : undefined;
        if (top.copyExceptions || top.cast?.x !== undefined || auraOn) r.copies = [...(r.copies ?? []), { defId: srcDef.id, seat: top.controller, exceptions: top.copyExceptions ?? {}, ...(top.cast?.x !== undefined ? { cast: top.cast } : {}), ...(auraOn ? { attachTo: auraOn } : {}) }];
        this.note(`${top.source.name}: the copy becomes a token (707.10f)`);
      }
    } else if (top.kind === 'spell' && src && where && where !== 'battlefield') {
      // Only a permanent card goes onto the battlefield (a spell with no record is still an instant or sorcery, 608.2n).
      const permanent = this.isPermanentCard(src, top.cast?.face) && !adventure;
      // 702.103e: a bestowed Aura spell whose target is illegal as it resolves stops being bestowed and resolves as a creature spell.
      const unbestowed = top.cast?.alt === 'bestow' && r.outcome === 'fizzled';
      if (unbestowed) this.note(`${top.source.name}: its target is gone, so it isn't bestowed — it enters as a creature (702.103e)`);
      if (permanent && (r.outcome === 'resolved' || unbestowed)) {
        tableEvents = [{ type: 'move', seat: top.controller, iids: [src], to: 'battlefield', resolved: true, ...(top.cast ? { cast: top.cast } : {}), ...(top.cast?.faceDown ? { faceDown: true } : {}) }];
        // 702.176a: its impending cost was paid: it enters with N time counters. 702.146a: disturbed, it enters transformed.
        const time = top.cast?.alt === 'impending' ? impendingCounters(this.behaviourOf, this.table.cards[src].copyOf ?? this.table.cards[src].defId) : 0;
        if (time) tableEvents.push({ type: 'counter', seat: top.controller, iid: src, kind: 'time', delta: time });
        // 702.190b: its sneak cost was paid: it enters tapped (and attacking, below).
        if (top.cast?.alt === 'sneak') tableEvents.push({ type: 'tap', seat: top.controller, iids: [src], tapped: true, enters: true });
        if ((top.cast?.alt === 'disturb' || top.cast?.face === 1) && this.table.cards[src].faceIndex === 0) tableEvents.push({ type: 'transform', seat: top.controller, iid: src, enters: true });
        // An Aura spell enters attached to its target (303.4b).
        const onto = top.effects[0]?.kind === 'attach' && !unbestowed ? (top.targets.t0 ?? []).find((t): t is { iid: string } => 'iid' in t) : undefined;
        const ontoZone = onto ? this.zoneOf(onto.iid) : null;
        if (onto && ontoZone === 'battlefield') tableEvents.push({ type: 'attach', seat: top.controller, iid: src, to: onto.iid });
        // 702.103b: the permanent a bestowed Aura spell becomes is a bestowed Aura (remembered on it until it is unattached).
        if (onto && ontoZone === 'battlefield' && top.cast?.alt === 'bestow') tableEvents.push({ type: 'choose', seat: top.controller, iid: src, key: 'bestowed', value: '1' });
        // "Enchant creature card in a graveyard" (the Aura that brings a creature back): as it enters, that card
        // returns to the battlefield under the Aura's controller's control with the Aura on it; when the Aura
        // leaves the battlefield, that creature's controller sacrifices it.
        else if (onto && ontoZone === 'graveyard') {
          tableEvents.push({ type: 'move', seat: top.controller, iids: [onto.iid], to: 'battlefield', put: true }, { type: 'attach', seat: top.controller, iid: src, to: onto.iid });
          returnedBy = onto.iid;
        }
        // An Aura with "enchant player" enters attached to the player it targeted (303.4b): remembered on the Aura.
        const first = top.effects[0];
        const ontoPlayer = first?.kind === 'attach' && first.player ? (top.targets.p0 ?? []).find((t): t is { seat: SeatId } => 'seat' in t) : undefined;
        if (ontoPlayer) tableEvents.push({ type: 'choose', seat: top.controller, iid: src, key: 'player', value: String(ontoPlayer.seat) });
        // 709.5d: a Room enters with the door that was cast unlocked (709.5h: "when you unlock this door" sees it).
        if (layoutOf(srcDef) === 'room' && (top.cast?.half === 0 || top.cast?.half === 1)) {
          tableEvents.push({ type: 'choose', seat: top.controller, iid: src, key: `door${top.cast.half}`, value: '1' });
          const obj = objInfo(this.table, src);
          if (obj) gameEvents = [...gameEvents, { kind: 'unlocked', obj: { ...obj, controller: top.controller }, door: top.cast.half }];
        }
      }
      // 702.34a: one cast with flashback is exiled instead of whatever its own effects would do with it ("return this to its owner's hand").
      else if (exiledAnywhere(top.cast) && tableEvents.some((e) => e.type === 'move' && e.iids.length === 1 && e.iids[0] === src && e.to !== 'exile')) {
        tableEvents = tableEvents.map((e) => (e.type === 'move' && e.iids.length === 1 && e.iids[0] === src ? { ...e, to: 'exile' as const, where: undefined, resolved: true } : e));
        this.note(`${top.source.name} is exiled instead: it was cast from the graveyard (${offStackRule(top.cast)})`);
      }
      // An instant or sorcery goes to its owner's graveyard as it finishes (608.2n), unless its effects moved it.
      // Flashback (702.34a): exiled instead. An Adventure that resolved: exiled, "on an adventure".
      else if (!tableEvents.some((e) => e.type === 'move' && e.iids.includes(src))) {
        onAdventure = adventure && r.outcome === 'resolved' && !isOmen(srcDef);
        const omen = adventure && r.outcome === 'resolved' && isOmen(srcDef);
        // 702.88a: rebound: a spell cast from its owner's hand that resolves is exiled instead of going to the graveyard,
        // and at the beginning of that player's next upkeep they may cast it from exile without paying its mana cost.
        rebound = !omen && !onAdventure && r.outcome === 'resolved' && !!top.cast && (top.cast.from ?? 'hand') === 'hand' && !this.exiledOffStack(top) && this.hasRebound(src);
        const put: TableEvent = { type: 'move', seat: this.table.cards[src].owner, iids: [src], to: omen ? 'library' : onAdventure || rebound || this.exiledOffStack(top) ? 'exile' : 'graveyard', resolved: true };
        // (The last step of the resolution, after every instruction: an event of its own, 608.2n, 603.2c.)
        mark([...tableEvents, ...gameEvents], PART, 0);
        mark([put], PART, -1);
        tableEvents = [...tableEvents, put];
        if (omen) { (r.shuffles ??= []).push({ seat: this.table.cards[src].owner }); this.note(`${top.source.name}: an Omen — ${srcDef?.name.split(' // ')[0]} is shuffled into its owner's library`); }
      }
    }
    // 702.49a: a ninjutsu ability resolving puts its card onto the battlefield tapped (attacking, after the move below).
    const ninja = top.kind === 'activated' && top.ninjutsu && r.outcome === 'resolved' ? this.ninjutsuEnters(top) : null;
    if (ninja) tableEvents = [...tableEvents, ...ninja.events];
    // What was countered is said (its card went to the graveyard as the instruction was carried out: rules/stack/resolve.ts).
    for (const e of r.stackEvents) {
      // (A spell exiled from the stack was put into exile by the effect itself.)
      if (e.type !== 'counter' || e.exiled) continue;
      const gone = this.stack.history.find((h) => h.item.id === e.id)?.item;
      // (Said for whatever was countered: a counterspell under another one, a copy, an ability.)
      if (gone) this.note(top.kind === 'triggered' && / — ward \(/.test(top.text) ? `${gone.source.name}: countered by ward (${top.source.name})` : `${gone.source.name}${gone.kind === 'spell' ? (gone.copy ? ' (a copy)' : '') : "'s ability"}: countered by ${e.with ?? top.source.name}`);
    }
    const onFieldBefore = new Set(this.table.players.flatMap((p) => p.zones.battlefield));
    // 603.12: "When you do, …": a reflexive trigger triggered during this resolution; it goes on the stack with the
    // other triggers the resolution made, in the order their controller chooses (603.3b), its targets chosen as it does.
    const reflexive = (r.reflexive ?? []).map((x, k): Triggered => {
      const name = `${top.source.name} (when you do)`;
      const behaviour = { oracleId: `reflexive:${top.id}:${k}`, name, source: 'reader', version: 1, schema: 1,
        faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'unparsed', text: 'when you do' }, effects: x.effects }] }] } as unknown as CardBehaviour;
      return { sourceIid: top.source.iid ?? '', controller: top.controller, behaviour, face: 0, index: 0, event: { kind: 'keyword_action', seat: top.controller, name: 'reflexive' }, copy: 0, context: x.context, caveats: [] };
    });
    this.settleWith(tableEvents, [...r.overlayEvents, ...shields.overlayOut], gameEvents, r.copies, (top.kind !== 'spell' && !top.context?.srcLki) || (top.kind === 'spell' && this.isPermanentCardSafe(src)) ? src : null, (happened) => [...reflexive, ...this.paidEntry(top, src, r.outcome === 'resolved', happened)]);
    ninja?.attack();
    // 702.185a–b: exiled by its own warp ability (the delayed trigger made as it resolved): its owner may cast it
    // for as long as it stays exiled, once this turn has ended. (Exiled any other way, it has no such permission.)
    const warpedNow = top.kind !== 'spell' && /^delayed:.*:warp$/.test(top.source.oracleId ?? '') ? top.context?.iid : undefined;
    if (warpedNow && onFieldBefore.has(warpedNow) && this.zoneOf(warpedNow) === 'exile') {
      const owner = this.table.cards[warpedNow].owner;
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'may_play', grant: { iids: [warpedNow], seat: owner, mode: 'cast', until: 'permanent', by: owner, turn: this.table.turn, warped: true, zone: 'exile' } }) };
      this.note(`${nameOfCard(this.table, warpedNow)}: exiled by warp — ${this.table.players[owner]?.name} may cast it from exile for its mana cost once this turn has ended (702.185a)`);
    }
    if (rebound && src && this.zoneOf(src) === 'exile') {
      const seat = top.controller;
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'delayed_add', delayed: {
        id: `${top.id}:rebound`, controller: seat, source: src, sourceName: top.source.name,
        event: { on: 'step', step: 'upkeep', whose: 'your_next' }, effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'that', zone: 'exile' } }],
        objects: [src], turn: this.table.turn, ...(this.table.step ? { step: this.table.step } : {}),
      } }) };
      this.note(`${top.source.name}: rebound — exiled; ${this.table.players[seat]?.name} may cast it from exile without paying its mana cost at the beginning of their next upkeep (702.88a)`);
    }
    if (onAdventure && src && this.zoneOf(src) === 'exile') {
      // Its controller may cast it later from exile, as the permanent only.
      const owner = this.table.cards[src].owner;
      this.snap = { ...this.snap, adventures: [...(this.snap.adventures ?? []).filter((x) => this.zoneOf(x) === 'exile'), src] };
      const asLand = /\bLand\b/.test((halvesOf(srcDef)?.[0].typeLine ?? '').split(' — ')[0]);
      if (owner !== top.controller) this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'may_play', grant: { iids: [src], seat: top.controller, mode: asLand ? 'play' : 'cast', until: 'permanent', by: top.controller, turn: this.table.turn, zone: 'exile' } }) };
      this.note(`${top.source.name}: ${srcDef?.name.split(' // ')[0]} is exiled on an adventure — ${this.table.players[top.controller]?.name} may ${asLand ? 'play it as a land' : 'cast it'} from exile later`);
    }
    // 508.4: tokens created attacking are put into combat (never declared: no attack triggers). Several
    // batches of the same token (one per opponent) take the new tokens in the order they were made.
    if (r.tokensAttack?.length && this.snap.overlay.combat) {
      let combat = this.snap.overlay.combat;
      const groups = new Map<string, NonNullable<Resolution['tokensAttack']>>();
      for (const ta of r.tokensAttack) groups.set(`${ta.defId}|${ta.seat}`, [...(groups.get(`${ta.defId}|${ta.seat}`) ?? []), ta]);
      for (const group of groups.values()) {
        const made = (this.table.players.flatMap((p) => p.zones.battlefield)).filter((x) => !onFieldBefore.has(x) && this.table.cards[x]?.isToken && (this.table.cards[x].copyOf ?? this.table.cards[x].defId) === group[0].defId && this.table.cards[x].controller === group[0].seat && !combat.attackers.some((a) => a.iid === x));
        const each = Math.max(1, Math.floor(made.length / group.length));
        made.forEach((iid, k) => {
          const ta = group[Math.min(group.length - 1, Math.floor(k / each))];
          combat = { ...combat, attackers: [...combat.attackers, { iid, defender: ta.defender, blockedBy: [], blocked: false, ...(ta.planeswalker && this.zoneOf(ta.planeswalker) === 'battlefield' ? { planeswalker: ta.planeswalker } : {}) }] };
        });
      }
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'combat', combat }) };
    }
    if (returnedBy && src && this.zoneOf(src) === 'battlefield' && this.zoneOf(returnedBy) === 'battlefield') {
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'delayed_add', delayed: { id: `${top.id}:returned`, controller: top.controller, source: src, sourceName: top.source.name, event: { on: 'leaves', what: { quantifier: 'this' } }, effects: [{ kind: 'sacrifice', who: 'its_controller', what: { quantifier: 'that' } }], objects: [returnedBy], tracked: [returnedBy], turn: this.table.turn, ...(this.table.step ? { step: this.table.step } : {}) } }) };
      this.note(`${top.source.name}: when it leaves the battlefield, ${publicName(this.table, returnedBy)}'s controller sacrifices it`);
    }
    this.dealBack(usedShields);
    if (copied.length && this.hears('cast+copy')) {
      this.fire(copied.map((i): GameEvent => {
        // (707.10: a copy has the original's half or face, X and all.)
        return { kind: 'spell_copied', seat: i.controller, stackId: i.id, obj: { ...(spellAsCast(this.table, i) ?? { typeLine: '', colors: [] }), name: i.source.name, controller: i.controller } };
      }));
    }
    // What a resolution changed that the table log can't show (pumps, granted keywords, one-shot rules): said in words.
    // (A token that died meanwhile is named as it was, not "a card".)
    // (One made by this same resolution and gone already: by the kind of token it made, when it made one kind.)
    const madeKinds = [...new Set(r.tableEvents.flatMap((ev) => (ev.type === 'token_create' && !ev.notCreated ? [ev.def.name] : [])))];
    const nameNow = (iid: string) => (this.table.cards[iid] ? publicName(this.table, iid) : tableBefore.cards[iid] ? publicName(tableBefore, iid) : madeKinds.length === 1 ? `${madeKinds[0]} token` : 'a token');
    this.saysLasting(r.overlayEvents, top.source.name, top.controller, nameNow);
    // 702.185a: warped, the permanent is exiled at the beginning of the next end step (its owner may cast it on a later turn).
    if (top.kind === 'spell' && top.cast?.alt === 'warp' && src && this.zoneOf(src) === 'battlefield' && r.outcome === 'resolved') {
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'delayed_add', delayed: { id: `${top.id}:warp`, controller: top.controller, source: src, sourceName: top.source.name, label: 'warp: exile it', event: { on: 'step', step: 'end', whose: 'next' } as never, effects: [{ kind: 'exile', what: { quantifier: 'that' } }], objects: [src], tracked: [src], turn: this.table.turn, ...(this.table.step ? { step: this.table.step } : {}) } }) };
      this.note(`${top.source.name} was warped: it is exiled at the next end step, and its owner may cast it from exile on a later turn (702.185a)`);
    }
    // 702.160a: cast prototyped, the permanent has the prototype's mana cost, colour and size: copiable values (a copy of it has them too).
    if (top.kind === 'spell' && top.cast?.alt === 'prototype' && src && this.zoneOf(src) === 'battlefield' && r.outcome === 'resolved') {
      const proto = prototypeOf(this.behaviourOf, this.table.cards[src].copyOf ?? this.table.cards[src].defId);
      if (proto) this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'copy_exceptions', iid: src, exceptions: { power: proto.power, toughness: proto.toughness, colors: proto.colors, manaCost: proto.mana } }) };
    }
    // 702.190b: its sneak cost was paid: it is attacking what the returned creature attacked (506.3a: only while that combat goes on).
    if (top.kind === 'spell' && top.cast?.alt === 'sneak' && top.cast.sneakAttacks && src && this.zoneOf(src) === 'battlefield' && r.outcome === 'resolved') {
      const now = this.snap.overlay.combat;
      const to = top.cast.sneakAttacks;
      if (now && /\bCreature\b/.test(charsFor(this.view, this.behaviourOf)(src)?.typeLine ?? '') && !this.table.players[to.defender]?.lost) {
        this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'combat', combat: { ...now, attackers: [...now.attackers, { iid: src, defender: to.defender, ...(to.planeswalker ? { planeswalker: to.planeswalker } : {}), blockedBy: [], blocked: false }] } }) };
        this.note(`${top.source.name}: sneak — it enters tapped and attacking (702.190b)`);
      } else this.note(`${top.source.name}: sneak — it enters tapped; it isn't attacking (506.3a)`);
    }
    // 702.109a: dashed, it has haste and returns to its owner's hand at the beginning of the next end step.
    if (top.kind === 'spell' && top.cast?.alt === 'dash' && src && this.zoneOf(src) === 'battlefield' && r.outcome === 'resolved') {
      let o = applyOverlay(this.snap.overlay, { type: 'effect', effect: { kind: 'grant', iid: src, keywords: ['haste'], until: 'permanent', by: top.controller, turn: this.table.turn, source: src } });
      o = applyOverlay(o, { type: 'delayed_add', delayed: { id: `${top.id}:dash`, controller: top.controller, source: src, sourceName: top.source.name, label: 'dash: return it', event: { on: 'step', step: 'end', whose: 'next' } as never, effects: [{ kind: 'bounce', what: { quantifier: 'that' }, to: 'hand' }], objects: [src], tracked: [src], turn: this.table.turn, ...(this.table.step ? { step: this.table.step } : {}) } });
      this.snap = { ...this.snap, overlay: o };
      this.note(`${top.source.name} was dashed: it has haste, and it returns to its owner's hand at the beginning of the next end step (702.109a)`);
    }
    // 702.62a: a creature spell cast as its last time counter was removed has haste for as long as its caster controls it.
    if (top.kind === 'spell' && top.cast?.alt === 'suspend' && src && this.zoneOf(src) === 'battlefield' && r.outcome === 'resolved' && /\bCreature\b/.test(charsFor(this.view, this.behaviourOf)(src)?.typeLine ?? '')) {
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'effect', effect: { kind: 'grant', iid: src, keywords: ['haste'], until: 'while_you_control_source', by: top.controller, turn: this.table.turn, source: src } }) };
      this.note(`${top.source.name} was cast with suspend: it has haste for as long as it stays under its caster's control (702.62a)`);
    }
    // 702.152a: blitzed, it has haste and "when this is put into a graveyard from the battlefield, draw a card", and it is
    // sacrificed at the beginning of the next end step.
    if (top.kind === 'spell' && top.cast?.alt === 'blitz' && src && this.zoneOf(src) === 'battlefield' && r.outcome === 'resolved') {
      const draw: Ability = { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] };
      let o = applyOverlay(this.snap.overlay, { type: 'effect', effect: { kind: 'grant', iid: src, keywords: ['haste'], abilities: [draw], until: 'permanent', by: top.controller, turn: this.table.turn, source: src } });
      // 603.7d, 701.21a: the caster's delayed trigger; they sacrifice it only if they still control it.
      o = applyOverlay(o, { type: 'delayed_add', delayed: { id: `${top.id}:blitz`, controller: top.controller, source: src, sourceName: top.source.name, label: 'blitz: sacrifice it', event: { on: 'step', step: 'end', whose: 'next' } as never, effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'that' } }], objects: [src], tracked: [src], turn: this.table.turn, ...(this.table.step ? { step: this.table.step } : {}) } });
      this.snap = { ...this.snap, overlay: o };
      this.note(`${top.source.name} was blitzed: it has haste and "when it dies, draw a card", and it is sacrificed at the beginning of the next end step (702.152a)`);
    }
    // 115.7 with 603.2, 702.21a: an object a spell or ability was moved onto became its target: "becomes the target" and ward.
    for (const rt of retargeted) {
      if (!rt.fresh.length || !this.stack.items.some((i) => i.id === rt.id)) continue;
      this.targeted(rt.id, rt.fresh);
    }
    if (r.shuffles?.length) this.settleWith(shuffleEvents(this.table, r.shuffles, this.rng), []);
    // 106.3: mana a resolving spell or ability adds (Dark Ritual) goes into that player's floating mana.
    for (const m of r.mana ?? []) {
      // Counted for the player who gets it ("target player adds …": `who` is settled by now).
      const e = { ...m.effect, who: undefined } as Extract<Effect, { kind: 'add_mana' }>;
      const y = manaYields(this.view, this.behaviourOf, m.seat, top.source.iid ?? '', [e]);
      if (!y) { this.note(`${top.source.name}: add the mana by hand`); continue; }
      let made: ManaPool = {};
      for (const part of y) made = addPool(made, this.pickYield(m.seat, top.source.name, part.made, undefined, true));
      if (!poolTotal(made)) continue;
      if (Live.tiedTo(e)) this.addTied(m.seat, made, e, top.source.iid ?? undefined, top.source.name);
      else { this.addMana(m.seat, this.fromSnow(top.source.iid, made)); this.note(`${top.source.name}: ${addsWords(this.table.players[m.seat]?.name, made)} (floating${this.keepsAll(m.seat, made) ? '' : ` until the end of the ${this.table.step === 'main1' || this.table.step === 'main2' ? 'phase' : 'step'}`})`); }
    }
    // A card an effect casts as it resolves that can't be cast after all (601.2c: no legal target; "can't cast
    // spells") isn't cast: cascade puts it on the bottom with the rest (702.85a), discover into the hand (701.57a).
    const bottoms = (r.bottomRandom ?? []).map((b) => ({ ...b, iids: [...b.iids] }));
    const canCast = (c: NonNullable<typeof r.casts>[number]) => {
      if (!this.table.cards[c.iid]) return false;
      const card = this.table.defs[this.table.cards[c.iid].defId];
      // ("Play it": as the land too, which may be all it can be now.)
      if (c.play && landForms(card).length && !this.rules.cantPlayLand(c.seat)) return true;
      const fits = c.info.face !== undefined || c.info.half !== undefined ? [c.info.face ?? (c.info.half === 1 ? 1 : 0)] : c.parts;
      const whys = fits?.map((k) => this.uncastableNow(c.seat, c.iid, castForms(card).length > 1 || k ? k : undefined));
      const why = whys?.length ? (whys.every(Boolean) ? whys[0] : null) : this.uncastableNow(c.seat, c.iid);
      if (!why) return true;
      // (A card still in the hand stays hidden: it isn't named to the table.)
      this.note(`${this.zoneOf(c.iid) === 'hand' ? `${this.table.players[c.seat]?.name}'s card` : nameOfCard(this.table, c.iid)} isn't cast: ${why}`);
      if (c.otherwise === 'hand') this.settleWith([{ type: 'move', seat: this.table.cards[c.iid].owner, iids: [c.iid], to: 'hand' }], []);
      if (c.otherwise === 'bottom_random') { const b = bottoms.find((x) => x.seat === c.seat); if (b) b.iids.push(c.iid); else bottoms.push({ seat: c.seat, iids: [c.iid] }); }
      return false;
    };
    // (608.2g: a spell may target one cast before it by the same effect: a later one is judged when its turn comes.)
    this.within = top.id;
    let casts: NonNullable<typeof r.casts>;
    try { casts = (r.casts ?? []).filter((c, k) => (k > 0 && !c.otherwise) || canCast(c)); } finally { this.within = undefined; }
    // 702.85a: cascade's rest go to the bottom in a random order (recorded in the move, so a replay is the same).
    for (const b of bottoms) {
      const iids = shuffled(b.iids.filter((x) => this.zoneOf(x) === 'exile' || this.zoneOf(x) === 'library'), this.rng);
      if (iids.length) this.settleWith([{ type: 'move', seat: b.seat, iids, to: 'library', where: 'bottom', random: true }], []);
    }
    // 603.3: the gift's triggers go on the stack now that the spell is done.
    if (giftHeld.length) this.pushTriggers(giftHeld);
    // 608.2g, 603.3b: a spell cast while this resolved went on the stack then; the triggers of this resolution are
    // put on the stack afterwards, so they are above it (they resolve first).
    this.duringAt = under;
    this.within = top.id;
    try {
      for (const [k, c] of casts.entries()) {
        if (k > 0 && !c.otherwise && !canCast(c)) continue;
        // 305.1: a land is played, never cast: it goes straight onto the battlefield, on its player's own turn and
        // with a land play left (305.2b, 305.3); otherwise it stays where it is.
        const def = this.table.defs[this.table.cards[c.iid]?.defId];
        // (One that is also a spell, by its Adventure or its other face, may be cast as that: below.)
        if (def && !castForms(def).length) {
          const why = this.rules.cantPlayLand(c.seat);
          if (why) this.note(`${def.name} is a land: ${this.table.players[c.seat]?.name} can't play it now: ${why}. It stays where it is`);
          else this.settleWith([{ type: 'move', seat: c.seat, iids: [c.iid], to: 'battlefield', played: true }], []);
          continue;
        }
        // 712.12, 716.3: "you may play it", of a card that is a land one way and a spell the other: its player says which.
        if (c.play && def && !this.rules.cantPlayLand(c.seat)) {
          const lands = landForms(def), spells = castForms(def).filter((f) => !this.uncastableNow(c.seat, c.iid, castForms(def).length > 1 || f.k ? f.k : undefined));
          const ways = [...lands.map((l) => ({ land: l, spell: undefined, en: `Play ${l.name} as a land`, ask: askKey('opt.playLand', { card: l.name }) })), ...spells.map((f) => ({ land: undefined, spell: f, en: `Cast ${f.name}`, ask: askKey('opt.castPart', { card: f.name }) }))];
          const a = ways.length > 1 ? Number(this.choose({ kind: 'choose_option', seat: c.seat, options: ways.map((w) => w.en), text: `${this.table.players[c.seat]?.name}: play ${def.name} which way? (712.12, 716.3)`, ask: askKey('playWhich', { card: def.name }), optionAsks: ways.map((w) => w.ask) })) : 0;
          const way = ways[a] ?? ways[0];
          if (way?.land) {
            const card = this.table.cards[c.iid];
            this.settleWith([{ type: 'move', seat: c.seat, iids: [c.iid], to: 'battlefield', played: true }, ...(way.land.face !== card.faceIndex ? [{ type: 'transform', seat: c.seat, iid: c.iid } as TableEvent] : [])], []);
            continue;
          }
          if (way?.spell) c.info = { ...c.info, ...formInfo(def, way.spell.k) };
        }
        // A card from the hand that isn't cast after all stays hidden: the notes about it don't name it to the table.
        const notesBefore = this.snap.notes.length, fromHand = this.zoneOf(c.iid) === 'hand' ? def?.name : undefined;
        const wasCast = this.cast(c.seat, c.iid, {}, c.pay?.x !== undefined ? { ...c.info, x: c.pay.x } : c.info, undefined, true, c.pay?.self ? { self: true } : c.pay?.sources ? { sources: c.pay.sources } : undefined, c.mvMax, c.parts) !== false;
        if (!wasCast && fromHand && this.zoneOf(c.iid) === 'hand') for (let i = notesBefore; i < this.snap.notes.length; i++) this.snap.notes[i] = this.snap.notes[i].split(fromHand).join(`${this.table.players[c.seat]?.name}'s card`);
        // "If you do, …" (Conduit of Worlds): done once the spell has been cast, so it never stops that very cast.
        if (wasCast && c.then?.length && this.stack.items.some((i) => i.kind === 'spell' && i.source.iid === c.iid)) this.resolveNow(c.seat, top.source.iid ?? c.iid, { oracleId: `then:${top.id}`, name: top.source.name, source: 'reader', version: 1, schema: 1, faces: [{ name: top.source.name, abilities: [{ kind: 'spell', effects: c.then }] }] } as unknown as CardBehaviour, 0, 0, c.then);
        if (wasCast) continue;
        // Not cast after all (an additional cost it couldn't pay, 601.2h): discover puts it into the hand, cascade on the bottom with the rest, in a random order.
        if (c.otherwise === 'hand') this.settleWith([{ type: 'move', seat: this.table.cards[c.iid].owner, iids: [c.iid], to: 'hand' }], []);
        if (c.otherwise === 'bottom_random') {
          const iids = shuffled([...(bottoms.find((x) => x.seat === c.seat)?.iids ?? []), c.iid].filter((x) => this.zoneOf(x) === 'exile' || this.zoneOf(x) === 'library'), this.rng);
          this.settleWith([{ type: 'move', seat: c.seat, iids, to: 'library', where: 'bottom', ...(iids.length > 1 ? { random: true as const } : {}) }], []);
        }
      }
    } finally { this.duringAt = null; this.within = undefined; }
    return !casts.length;
    });
    this.settleHeldSba();
    if (!over || this.snap.pending) return;
    // 725.2d-f: the combat phase was ended: nobody gets priority, the game goes straight to the next phase.
    // Combat damage and end of combat: once their triggers are done, the step carries on by itself.
    if (this.snap.overlay.combatEnded || this.snap.overlay.turnEnded || ((this.table.step === 'combat_damage' || this.table.step === 'end_of_combat') && !this.stack.items.length)) this.autoPass();
  }

  nextStep(answers: Answer[], combat: { attackers?: AttackDecl[]; blockers?: BlockDecl[]; assign?: Record<string, Assignment> } = {}, combatAnswers: Answer[] = []) {
    if (this.over) return;
    if (!canAdvance(this.table, this.stack)) throw new Error('Finish the stack first');
    // 508.1: the active player declares attackers as the step starts; 509.1: each defender declares blockers.
    this.combatQueue = [...combatAnswers];
    this.combatUsed = [];
    /** The costs to attack the active player agreed to (508.1h): paid once beginning of combat's mana is gone. */
    let attackCosts: AttackPayment[] = [];
    const handedIn = this.table.step === 'beginning_of_combat' ? combat.attackers : undefined;
    try {
      if (this.table.step === 'beginning_of_combat' && !this.snap.overlay.combatEnded) {
        this.attackPayments = [];
        // Creatures that must attack if able (goad 701.15b, "attacks each combat if able", 508.1d): then "nobody
        // attacks" isn't a legal declaration, so the active player is asked even when the turn is being ended.
        // Attacks a standing rule forbids ("can't attack its owner", "can't attack the same player again") aren't offered.
        const choices = (!combat.attackers || !combat.attackers.length ? attackChoices(this.view, this.behaviourOf) : [])
          .map((c) => ({ ...c, options: c.options.filter((o) => !attackProblems(this.view, this.behaviourOf, [{ iid: c.iid, defender: o.defender, ...(o.planeswalker ? { planeswalker: o.planeswalker } : {}) }]).length) }))
          .filter((c) => c.options.length);
        const forced = choices.some((c) => c.must.length);
        if (forced && combat.attackers) combat = { ...combat, attackers: undefined };
        // Ending the turn: nobody attacks.
        if (!combat.attackers && !forced && this.snap.endingTurn === this.table.turn) combat = { ...combat, attackers: [] };
        if (!combat.attackers) {
          combat = { ...combat, attackers: this.askAttackers(choices) };
          attackCosts = this.attackPayments;
        }
        // 508.1g, 701.43d: "you may exert this creature as it attacks": chosen now, before anyone can respond.
        if (combat.attackers?.length && !declareAttackers(this.view, this.behaviourOf, combat.attackers).problems.length) {
          const seat = this.table.activeSeat;
          const can = mayExert(this.view, this.behaviourOf, combat.attackers);
          if (can.length) combat = { ...combat, attackers: combat.attackers.map((a) => (can.includes(a.iid) && this.askCombat({ kind: 'may', seat, text: `${this.table.players[seat]?.name}: exert ${nameOfCard(this.table, a.iid)} as it attacks? It won't untap during your next untap step (701.43)`, ask: askKey('exert', { card: nameOfCard(this.table, a.iid) }) }) === true ? { ...a, exert: true } : a)) };
        }
      }
      // "No blocks" handed in while a creature must block or be blocked if able (509.1c): the defenders are asked.
      if (this.table.step === 'declare_attackers' && combat.blockers && !combat.blockers.length && declareBlockers(this.view, this.behaviourOf, []).problems.length) combat = { ...combat, blockers: undefined };
      if (this.table.step === 'declare_attackers' && !combat.blockers) combat = { ...combat, blockers: this.askBlockers() };
      // 510.1: damage is assigned as the combat damage step starts (again for the regular step after first strike).
      const damageNext = this.table.step === 'declare_blockers' || (this.table.step === 'combat_damage' && needsSecondDamageStep(this.view));
      if (damageNext && !combat.assign) combat = { ...combat, assign: this.askDamage() };
    } catch (e) {
      if (!(e instanceof CombatAsk)) throw e;
      this.ask({ kind: 'combat', seat: e.question.seat, text: e.question.text, ...(e.question.ask ? { ask: e.question.ask } : {}), answers: [...this.combatUsed], ...(handedIn ? { attackers: handedIn } : {}) }, e.question);
      return;
    }
    // "Can't attack its owner", "can't attack a player it already attacked this turn".
    if (this.table.step === 'beginning_of_combat' && combat.attackers?.length) { const bad = attackProblems(this.view, this.behaviourOf, combat.attackers); if (bad.length) throw new Error(bad.join('; ')); }
    const turnBefore = this.table.turn;
    const r = startNextStep(this.view, this.stack, this.behaviourOf, { answers, again: this.snap.cleanupAgain, combat: { ...combat, choose: this.choose }, rng: this.rng });
    if ('question' in r) { this.ask({ kind: 'step', seat: r.question.seat, answers, text: r.question.text, ...(r.question.ask ? { ask: r.question.ask } : {}) }, r.question); return; }
    if ('problems' in r) throw new Error(r.problems.join('; '));
    this.note(...r.advance.warnings, ...r.advance.manual, ...r.notes, ...r.pendingSba.map((p) => `${p.rule}: ${p.reason}`));
    const beforeStep = this.table;
    this.table = r.table;
    if (beforeStep.step === 'end') this.endStepOver();
    this.pruneAdventures();
    this.keepDrawn(beforeStep, r.happened);
    this.sayUnsure(r.unsure);
    // 106.4: mana pools empty at the end of each step and phase …
    // … unless something says that player doesn't lose it ("if you would lose unspent mana, that mana becomes
    // red instead"; "you don't lose unspent red mana as steps and phases end").
    const keepers = this.snap.pool || this.snap.tied ? this.keepers() : [];
    const keptOf = (seat: SeatId, mana: SnowPool): SnowPool => {
      const out: SnowPool = {};
      const mine = keepers.filter((k) => keepsFor(k, seat));
      for (const key of MANA_KEYS) {
        const n = mana[key] ?? 0;
        if (!n) continue;
        const rule = mine.find((k) => !k.e.only || k.e.only.includes(`{${key}}`));
        if (!rule) continue;
        const to = (rule.e.becomes ? (rule.e.becomes.replace(/[{}]/g, '') as ManaKey) : key);
        const as = MANA_KEYS.includes(to) ? to : key, snow = mana.snow?.[key] ?? 0;
        out[as] = (out[as] ?? 0) + n;
        if (snow) out.snow = { ...out.snow, [as]: (out.snow?.[as] ?? 0) + snow };
      }
      return out;
    };
    if (this.snap.pool) {
      const had = this.snap, { snow: _s, ...snap } = had;
      void _s;
      this.snap = { ...snap, pool: {} };
      if (keepers.length) for (const k of Object.keys(had.pool!)) { const left = keptOf(Number(k), poolOf(had, k)!); if (poolTotal(left)) this.setPool(Number(k), left); }
    }
    // … except mana that says it stays ("until end of turn, you don't lose this mana as steps and phases end").
    if (this.snap.tied) {
      const turnOver = r.advance.newTurn || this.table.turn !== turnBefore;
      const stays = (t: TiedMana) => !!t.persists && !(turnOver && t.persists === 'end_of_turn') && !(t.persists === 'end_of_turn' && t.turn !== this.table.turn)
        // "Until end of combat" (firebending, 702.189a): gone once the combat phase is over.
        && !(t.persists === 'this_combat' && (turnOver || !COMBAT_STEPS.has(this.table.step ?? '')));
      // Mana with strings attached that would be lost is kept the same way (it keeps its strings).
      const kept = Object.fromEntries(Object.entries(this.snap.tied).map(([k, list]) => [k, list.flatMap((t) => {
        if (stays(t)) return [t];
        const m = keepers.length ? keptOf(Number(k), withSnow(t.mana, t.snow)!) : {};
        return poolTotal(m) ? [{ ...t, snow: undefined, ...splitSnow(m) }] : [];
      })]).filter(([, list]) => (list as TiedMana[]).length));
      const { tied: _t, ...restSnap } = this.snap;
      void _t;
      this.snap = Object.keys(kept).length ? { ...restSnap, tied: kept } : restSnap;
    }
    // 508.1h-i: the costs to attack, paid in the declare attackers step: from mana the player still has there
    // (beginning of combat's floating mana emptied as that step ended, 106.4 / 500.4, unless something kept it),
    // else paid by hand (508.1g: mana abilities activated during the declaration).
    for (const p of attackCosts) {
      if (p.sources) continue; // (below)
      if (p.mana && poolTotal(this.snap.pool?.[String(this.table.activeSeat)]) > 0) this.payMana(this.table.activeSeat, p.mana, manaCostValue(p.mana), p.what);
      else this.note(`${p.what}: pay ${p.mana ?? 'the cost'} by hand`);
    }
    this.snap = { ...this.snap, overlay: r.overlay, cleanupAgain: false, ...(r.advance.newTurn ? { casts: {} } : {}) };
    this.stack = r.stack;
    for (const seat of r.lost) this.stack = applyStack(this.stack, { type: 'player_left', seat, owned: Object.values(this.table.cards).filter((c) => c.owner === seat).map((c) => c.iid) });
    // The costs whose sources were named with the answer: all tapped, then the whole paid at once (508.1h-j).
    const named = attackCosts.filter((p) => p.sources);
    if (named.length) {
      const seat = this.table.activeSeat, what = named.map((p) => p.what).join('; ');
      const parts = parseCost(named.map((p) => p.mana ?? '').join(''));
      this.tapSources(seat, { sources: named.flatMap((p) => p.sources!) });
      // (Checked as they were named. Should a mana ability give less after all, the note says what is owed.)
      const said = this.snap.notes.length;
      this.payMana(seat, null, 0, what, { parts, for: ATTACK_COST });
      if (this.snap.notes.length === said) this.note(`${what}: ${partsText(parts)} paid`);
    }
    // 502.4: nobody gets priority in the untap step; the turn goes straight on to upkeep.
    if (r.advance.step === 'untap') { this.snap = { ...this.snap, held: [...(this.snap.held ?? []), ...r.triggered] }; this.nextStep([]); return; }
    // 503.1a, 117.5: what triggered in the untap step goes on the stack the next time a player would receive
    // priority: the upkeep normally, the draw step or main phase when the upkeep (and draw) are skipped.
    const triggered = this.snap.held?.length ? [...this.snap.held, ...r.triggered] : r.triggered;
    if (this.snap.held?.length) this.snap = { ...this.snap, held: [] };
    let state = false;
    this.gather(() => {
      this.pushTriggers([...triggered, ...this.miracles(r.happened)]);
      // Prevention effects that do something for the damage they prevented in this step (615.5).
      this.runPendingThen();
      // 117.5: what a turn-based action (damage, a draw, the cleanup) made so is seen before anyone gets priority: a battle whose
      // protector left while it was attacked gets its new one as combat ends (704.5x), and the state triggers (603.8).
      state = this.checkState();
    });
    // (A cost to attack paid above held them.)
    this.settleHeldSba();
    if (r.advance.step === 'cleanup' && (triggered.length || r.sba.length || state)) this.snap = { ...this.snap, cleanupAgain: true };
    // 514.3: a cleanup step where nothing happened ends the turn without anyone getting priority.
    else if (r.advance.step === 'cleanup' && !this.snap.pending && !this.stack.items.length && !this.stack.pendingTriggers.length) this.nextStep([]);
    // Combat once attackers are declared: a step with nothing on the stack and nothing to answer
    // passes by itself for everyone, so nobody waits on taps that change nothing (first cut of auto-pass).
    // 509.6 / 510: after blocks, players get priority before damage: whoever could respond gets a real stop.
    // 508.2 / 509.2: after attackers are declared, and after blockers (or no blocks), players get
    // priority: whoever could respond (a Fog, ninjutsu, a trick) gets a real stop; the others pass.
    else if (r.advance.step === 'declare_attackers' && this.snap.overlay.combat?.attackers.length) this.skipIdle();
    else if (r.advance.step === 'declare_blockers' && this.snap.overlay.combat?.attackers.length) this.skipIdle();
    else if (AUTO_PASS.has(r.advance.step)) this.autoPass();
  }

  /**
   * Auto-pass, phase 1 (docs/AUTO_PASS_DESIGN.md, defaults only): with an empty stack and nothing
   * asked, a player holding priority who can't usefully act (rules/engine/autopass.ts, sure no only)
   * passes without a tap. The active player always stops in their main phases. Each pass is an
   * ordinary pass in turn order, so the log and undo see them. Stack items never resolve this way.
   */
  /**
   * The seat raised a hand: for its next priority, or for every one ("Hold: All"). Not while it is away and the host
   * went on without it; and its own End turn goes past its Hold: All (or "when I could answer"), which counts again when that shortcut is over.
   */
  holding(seat: SeatId): boolean {
    if (this.snap.awayPass?.[String(seat)] !== undefined) return false;
    if ((this.snap.holds ?? []).includes(seat)) return true;
    const ending = seat === this.table.activeSeat && this.snap.endingTurn === this.table.turn;
    if (ending) return false;
    if (this.endHold(seat)) return true;
    return (this.snap.holdAll ?? []).includes(seat) || ((this.snap.holdCould ?? []).includes(seat) && this.couldAnswer(seat));
  }

  /**
   * "Hold before the turn ends" stops this seat now: the end step, nothing on the stack (its triggers have resolved).
   * It is the last moment they are sure of: if someone acts after their pass, they get priority, and this stop, again
   * before the step can end (117.4, 500.2). Their own End turn goes past it, as they said the turn is over.
   */
  endHold(seat: SeatId): boolean {
    return !!this.snap.holdEnd?.[String(seat)] && this.table.step === 'end' && !this.stack.items.length
      && this.snap.awayPass?.[String(seat)] === undefined && !(seat === this.table.activeSeat && this.snap.endingTurn === this.table.turn);
  }

  /** The end step is over: a "once" that stopped its player in it is used up. */
  endStepOver() {
    if (!this.snap.endStop) return;
    const { endStop, holdEnd, ...rest } = this.snap;
    const left = Object.entries(holdEnd ?? {}).filter(([k, when]) => when === 'always' || !endStop.includes(Number(k)));
    this.snap = { ...rest, ...(left.length ? { holdEnd: Object.fromEntries(left) } : {}) };
  }

  /** Could this seat do anything with its priority now but pass (rules/engine/couldAnswer.ts)? */
  private couldAnswer(seat: SeatId, opts: AnswerOptions = {}): boolean {
    // (`cantDo` tries costs out: on a copy, so nothing of it stays here.)
    return couldAnswer(this.view, this.behaviourOf, seat, this.snap, (iid, what) => new Live(this.table, this.snap, this.behaviourOf).cantDo(seat, iid, what), opts);
  }

  /**
   * The pass level as it counts now. One standing choice at a time: under "Hold when I could answer" or "Hold every
   * priority" an earlier "Pass everything" doesn't count (what targets them stops, also while the hold is paused), and
   * "Hold when I could answer" takes the place of "Stop when I could respond", which doesn't count mana.
   */
  private levelOf(seat: SeatId): PassLevel {
    const level = passLevelOf(this.snap, seat);
    const could = (this.snap.holdCould ?? []).includes(seat);
    if (level === 'casts' && (could || (this.snap.holdAll ?? []).includes(seat))) return 'targeted';
    return level === 'respond' && could ? 'targeted' : level;
  }

  /** The table's auto-pass is on (a table game started with it; never solo). */
  flowOn(): boolean {
    return this.snap.flow === 'auto' && this.table.players.length > 1;
  }

  /**
   * With nothing on the stack, does this seat get a stop in this step?
   *
   * Without the table's auto-pass (older games): the active player wherever they could act; another
   * player only at beginning of combat and in the end step, and in the declare attackers / blockers
   * steps when they are in that combat (attacked, or a planeswalker or battle of theirs is) — each time
   * only if they could act (canAct reads the hand).
   *
   * With it (docs/AUTO_PASS_DESIGN.md §9): only public facts decide, so how long the table waits never
   * tells what a hand holds. The active player: where something they control on the table, in their
   * graveyard or command zone could be used now, and after blocks while they hold any card. Another player: only
   * when attacked, before blocks and after them (and between first-strike and regular damage), if they hold any
   * card or could use something on the table. Anything else is "Hold". ("Stop when I could respond", offered only
   * against the computer, reads the hand and adds the opponent's end step.)
   *
   * Between the first-strike and the regular damage (510.4) the players in the combat stop as after blocks. After the
   * last combat damage and at end of combat (510.3, 511.1): `stopsAfterDamage`.
   */
  stopsHere(seat: SeatId, step: Step): boolean {
    const between = step === 'combat_damage' && needsSecondDamageStep(this.view);
    if (step === 'end_of_combat' || (step === 'combat_damage' && !between)) return this.stopsAfterDamage(seat);
    const combat = this.snap.overlay.combat;
    const inCombat = !!combat?.attackers.some((a) => a.defender === seat || (a.planeswalker !== undefined && !a.lost && attackedSeat(this.table, a.planeswalker) === seat));
    if (this.flowOn() && passLevelOf(this.snap, seat) === 'computer') {
      // On its own turn: after blocks (a trick, a swap). On another's: attacked, before blocks and after them (or none), and the end step.
      const fight = step === 'declare_blockers' || between;
      const window = seat === this.table.activeSeat ? fight && !!combat?.attackers.length : step === 'end' || ((step === 'declare_attackers' || fight) && inCombat);
      return window && ((seat === this.table.activeSeat && this.ninjutsuWindow(seat, step, between)) || canRespond(this.view, this.behaviourOf, seat, this.snap));
    }
    if (this.flowOn()) {
      const open = canAct(this.view, this.behaviourOf, seat, { publicOnly: true });
      const level = this.levelOf(seat);
      const mine = seat === this.table.activeSeat;
      // "Hold when I could answer" has said already whether there is anything to do here (`holding`).
      if (mine && (this.snap.holdCould ?? []).includes(seat)) return false;
      // 509.4, 510.4: after blocks (or none), and between the two damage steps.
      const fight = (step === 'declare_blockers' || between) && !!combat?.attackers.length;
      // "Stop when I could respond" (against the computer only, so the hand is read and nobody learns from it): the computer's own windows.
      if (level === 'respond') {
        if (mine) return open || this.ninjutsuWindow(seat, step, between) || (fight && canAct(this.view, this.behaviourOf, seat));
        return (step === 'end' || ((step === 'declare_attackers' || fight) && inCombat)) && canAct(this.view, this.behaviourOf, seat);
      }
      const hand = (this.table.players[seat]?.zones.hand.length ?? 0) > 0;
      // After blocks both sides of the combat stop while they hold any card, whatever it is ("pass everything" skips it).
      const tricks = level !== 'casts';
      if (mine) return open || this.ninjutsuWindow(seat, step, between) || (fight && tricks && hand);
      // "Pass everything, even aimed at me": attacks on them too. The blockers are a question, asked all the same.
      return tricks && (step === 'declare_attackers' || fight) && inCombat && (open || hand);
    }
    if (seat !== this.table.activeSeat) {
      const window = step === 'beginning_of_combat' || step === 'end' || ((step === 'declare_attackers' || step === 'declare_blockers' || between) && inCombat);
      if (!window) return false;
    }
    return canAct(this.view, this.behaviourOf, seat);
  }

  /**
   * 510.3, 511.1: combat damage is dealt and creatures are still attacking, the last moments to do something with one
   * (take it out of combat untapped; the damage stays dealt). The attacking player and the ones attacked stop there when
   * an ability of theirs that everybody sees needs this combat (rules/engine/needsCombat.ts, from its record) and could
   * really be used now: legal, its mana there, a target for it. Anything that works as well one tap later in the main
   * phase, and a card in hand, is "Hold"'s: so the wait tells nobody what a hand holds. Not the computer (its plays after damage wait for its second main phase), nor somebody holding
   * "when I could answer", which has said already.
   */
  private stopsAfterDamage(seat: SeatId): boolean {
    if (passLevelOf(this.snap, seat) === 'computer' || (this.snap.holdCould ?? []).includes(seat)) return false;
    // "Pass everything, even aimed at me": attacks on them too, as after blocks.
    if (seat !== this.table.activeSeat && this.flowOn() && this.levelOf(seat) === 'casts') return false;
    const now: string[] = [];
    this.lastUses(seat, now);
    if (!now.length) return false;
    // The same cards, let go by a moment ago with nothing having happened since: nobody is asked twice in a row.
    const was = this.table.step === 'end_of_combat' && this.letGoHolds() ? this.snap.letGo?.seats[String(seat)] : undefined;
    return !was || now.some((x) => !was.includes(x));
  }

  /** The combat as it is: the turn, how much has been put on the stack so far, who attacks and who blocks them. */
  private combatNow(): Pick<NonNullable<RulesSnapshot['letGo']>, 'at' | 'fight'> {
    return { at: [this.table.turn, this.stack.nextId], fight: (this.snap.overlay.combat?.attackers ?? []).map((a) => [a.iid, ...a.blockedBy]) };
  }

  /** Nothing went on the stack, and nobody joined or left the fight, since that was let go by. */
  private letGoHolds(): boolean {
    const was = this.snap.letGo, now = this.combatNow();
    return !!was && JSON.stringify([was.at, was.fight]) === JSON.stringify([now.at, now.fight]);
  }

  /** This player passes in the last damage step: what they let go by is remembered for the end of the combat. */
  letGoBy(seat: SeatId) {
    if (this.table.step !== 'combat_damage' || this.stack.items.length || this.stack.priority !== seat || needsSecondDamageStep(this.view)) return;
    const uses: string[] = [];
    this.lastUses(seat, uses);
    if (!uses.length) return;
    this.snap = { ...this.snap, letGo: { ...this.combatNow(), seats: { ...(this.letGoHolds() ? this.snap.letGo?.seats : {}), [String(seat)]: uses } } };
  }

  /** What a player of this combat could still use now that only combat allows, after its last damage (`into`: list the cards; the answer is then in the list). */
  lastUses(seat: SeatId, into?: string[]): boolean {
    const step = this.table.step;
    if (step !== 'combat_damage' && step !== 'end_of_combat') return false;
    const attackers = this.snap.overlay.combat?.attackers;
    if (!attackers?.length) return false;
    const mine = seat === this.table.activeSeat;
    if (!mine && !attackers.some((a) => a.defender === seat || (a.planeswalker !== undefined && !a.lost && attackedSeat(this.table, a.planeswalker) === seat))) return false;
    return this.couldAnswer(seat, { publicOnly: true, only: (a) => needsCombat(a, step), ...(into ? { into } : {}) });
  }

  /**
   * The table's auto-pass, the attacking player after blocks (or no blocks) and between first-strike and regular
   * damage: a deck with ninjutsu or sneak cards (702.49a, 702.190a) needs that priority, with an unblocked attacker
   * on the table and a card in hand. Decided from the deck, never from the hand's contents (AUTO_PASS_DESIGN §9
   * privacy): the wait says the deck has such cards, not that the hand holds one.
   */
  private ninjutsuWindow(seat: SeatId, step: Step, between: boolean): boolean {
    if (step !== 'declare_blockers' && !between) return false;
    const me = this.table.players[seat];
    if (!me || !me.zones.hand.length) return false;
    const combat = this.snap.overlay.combat;
    if (!combat?.attackers.some((a) => !a.blocked && this.table.cards[a.iid]?.controller === seat && me.zones.battlefield.includes(a.iid))) return false;
    const key = `${seat}`;
    const known = this.swapDecks.get(key);
    if (known !== undefined) return known;
    const has = Object.values(this.table.cards).some((c) => c.owner === seat && !c.isToken && (this.behaviourOf(c.defId)?.faces ?? []).some((f) => f.abilities.some((a) =>
      (a.kind === 'keyword' && /^(commander )?ninjutsu$|^sneak$/i.test(a.name)) || (a.kind === 'activated' && a.keyword === 'ninjutsu'))));
    this.swapDecks.set(key, has);
    return has;
  }
  /** Per seat: does the deck hold a ninjutsu or sneak card (a deck doesn't change during a step's passes). */
  private swapDecks = new Map<string, boolean>();

  /** With the stack not empty and the table's auto-pass on, does priority stop for this seat? */
  private stopsOnStack(seat: SeatId): boolean {
    // 117.3c: who just cast or activated keeps priority (they may add more, as Scion's two activations).
    if (this.snap.justActed === seat) return true;
    // "Pass until something targets me": the top item targets them, a permanent of theirs or a spell of theirs.
    // The default since 2026-12-12 (AUTO_PASS_DESIGN §2.2 "Something targets me: Always"; Gabo got no chance to
    // answer a Cyclonic Rift aimed at his commander with a free Deflecting Swat in hand): only 'casts' skips it.
    const level = this.levelOf(seat);
    if (level === 'computer') { const top = topItem(this.stack); return !!top && top.controller !== seat && canRespond(this.view, this.behaviourOf, seat, this.snap); }
    // "Stop when I could respond" (games against the computer): an opponent's spell or ability and anything
    // this player could do at instant speed (the hand counted: any instant or flash card, free or alternative
    // cost or not — mana isn't checked, so it errs toward stopping).
    if (level === 'respond') {
      const top = topItem(this.stack);
      if (top && top.controller !== seat && canAct(this.view, this.behaviourOf, seat)) return true;
    }
    if (level === 'targeted' || level === 'respond') {
      const top = topItem(this.stack);
      if (top && top.controller !== seat) {
        const mine = (t: Target) => ('seat' in t ? t.seat === seat
          : 'iid' in t ? this.table.cards[t.iid]?.controller === seat
          : this.stack.items.find((i) => i.id === t.stackId)?.controller === seat);
        if (Object.values(top.targets).some((list) => list.some(mine))) return true;
      }
    }
    return false;
  }

  /**
   * Raise a hand: for every priority ("All") or every one with something to do ("could"), one of the two at a time; or for
   * the next one only, on top of either. Or lower the one named, or all of them.
   */
  hold(seat: SeatId, on: boolean, mode?: 'next' | 'all' | 'could') {
    if (!this.table.players[seat] || this.table.players[seat].lost) throw new Error('No such player');
    const { holds, holdAll, holdCould, ...rest } = this.snap;
    const standing = mode === 'all' || mode === 'could';
    type Mode = 'next' | 'all' | 'could';
    /** Raising one takes the place of its own kind (the two standing ones are one kind); lowering, the one named or all. */
    const leaves = (m: Mode) => (on ? standing === (m !== 'next') : mode === undefined || mode === m);
    const list = (was: number[] | undefined, m: Mode) => [...(was ?? []).filter((x) => x !== seat || !leaves(m)), ...(on && (mode ?? 'next') === m ? [seat] : [])];
    const next = list(holds, 'next'), all = list(holdAll, 'all'), could = list(holdCould, 'could');
    this.snap = { ...rest, ...(next.length ? { holds: next } : {}), ...(all.length ? { holdAll: all } : {}), ...(could.length ? { holdCould: could } : {}) };
    const who = this.table.players[seat].name;
    if (on) this.note(mode === 'all' ? `${who} holds every priority` : mode === 'could' ? `${who} holds when they could answer` : `${who} asks to hold their next priority`);
    else if (![...next, ...all, ...could].includes(seat)) this.note(`${who} lowers their hand`);
  }

  /** "Hold before the turn ends": once, always or off. Picked at the very stop it gives, "once" is for the next end step. */
  setHoldEnd(seat: SeatId, when: 'once' | 'always' | 'off') {
    if (!['once', 'always', 'off'].includes(when)) throw new Error('No such hold');
    if (!this.table.players[seat] || this.table.players[seat].lost) throw new Error('No such player');
    const { holdEnd, endStop, ...rest } = this.snap;
    const left = { ...holdEnd };
    delete left[String(seat)];
    if (when !== 'off') left[String(seat)] = when;
    const seen = (endStop ?? []).filter((x) => x !== seat);
    this.snap = { ...rest, ...(Object.keys(left).length ? { holdEnd: left } : {}), ...(seen.length ? { endStop: seen } : {}) };
    const who = this.table.players[seat].name;
    this.note(when === 'off' ? `${who} no longer holds before the turn ends` : `${who} holds before ${when === 'once' ? 'the turn ends' : 'each turn ends'}`);
  }

  /** "Resolve one": stop for this seat at its next priority while the stack still holds something. */
  stopAgain(seat: SeatId) {
    if (!this.stack.items.length) return;
    const rest = (this.snap.stopAfter ?? []).filter((x) => x !== seat);
    this.snap = { ...this.snap, stopAfter: [...rest, seat] };
  }

  /** The seat's pass level, kept for the game. */
  setPassLevel(seat: SeatId, level: PassLevel) {
    if (!['casts', 'targeted', 'respond', 'computer'].includes(level)) throw new Error('No such pass setting');
    if (!this.table.players[seat]) throw new Error('No such player');
    const rest = Object.fromEntries(Object.entries(this.snap.passLevel ?? {}).filter(([k]) => k !== String(seat)));
    const { passLevel: _p, ...snap } = this.snap;
    void _p;
    this.snap = { ...snap, passLevel: { ...rest, [String(seat)]: level } };
  }

  /**
   * Hundreds of triggers resolving in one step (Scute Swarm): between two of them is a place to stop before the
   * step runs out of time and the engine gives up, or has done very much (the server has no clock to go by; rules/engine/budget.ts). The player with priority passes to go on.
   * Once stopped, the step is over (said once). While an answer given to a question further on is still to be used
   * (the step runs again from its start to get there), it stops only at the last moment: a pause would drop it.
   */
  pausesHere(who: 'active' | 'other'): boolean {
    if (this.paused) return true;
    const until = this.replay.length ? 'answer' : who;
    if (!budgetOver(BUDGET.pause[until], until === 'answer' ? undefined : BUDGET.pause[until] * BUDGET.pauseClock)) return false;
    this.paused = true;
    this.note(`${this.stack.items.length} more on the stack: pass to go on resolving`);
    return true;
  }
  /** Automatic passing stopped for this step (`pausesHere`). */
  private paused = false;

  skipIdle() {
    this.settleHeldSba();
    let resolved = false;
    for (let guard = 0; guard < 600; guard++) {
      tick('passing priority');
      if (this.over || this.paused) return;
      if (this.snap.pending || this.stack.pendingTriggers.length) return;
      const seat = this.stack.priority;
      const step = this.table.step;
      if (seat === null || step === undefined) return;
      // A raised hand: this is that player's next priority (or they hold every one).
      if (this.holding(seat)) return;
      if (this.stack.items.length) {
        // Without the table's auto-pass nobody is passed for while something waits on the stack.
        if (!this.flowOn() || this.stopsOnStack(seat)) return;
        // "Resolve one": this player passed for the top item only; this is their next priority with more to come.
        if ((this.snap.stopAfter ?? []).includes(seat)) return;
        // (Only once this step got somewhere; with the active player if possible: the turn is theirs.)
        if (resolved && this.pausesHere(seat === this.table.activeSeat ? 'active' : 'other')) return;
        const waiting = this.stack.items;
        this.pass(seat);
        resolved ||= waiting.some((x) => !this.stack.items.some((y) => y.id === x.id));
        continue;
      }
      // 116.3 / 117.3c: who just took a special action (or cast) keeps this priority.
      if (this.snap.justActed === seat) return;
      if (seat === this.table.activeSeat && (step === 'main1' || step === 'main2') && this.snap.endingTurn !== this.table.turn) return;
      // AUTO_PASS_DESIGN §2.1: your own upkeep and draw step don't stop you (a trigger there uses the stack, which does).
      // Unless a trigger there just gave them mana (a cumulative upkeep that adds mana): it is gone as the step ends (500.5), so they stop if they can use it.
      const ownBeginning = seat === this.table.activeSeat && (step === 'upkeep' || step === 'draw') && !poolTotal(this.snap.pool?.[String(seat)]);
      if (!ownBeginning && this.snap.endingTurn !== this.table.turn && this.stopsHere(seat, step)) return;
      if (!ownBeginning && this.snap.endingTurn === this.table.turn && seat !== this.table.activeSeat && this.stopsHere(seat, step)) return;
      this.pass(seat);
    }
  }

  /**
   * The table changed by hand while attackers, blockers or combat damage were being asked: the
   * question is asked again from the table as it is now (a blocker that left isn't offered, the
   * damage shown is what will be dealt), with the answers given so far.
   */
  reaskStep() {
    const p = this.snap.pending;
    if (!p || (p.kind !== 'combat' && p.kind !== 'step')) return;
    // 117.5, 603.3: what the change put on the stack resolves before the next step begins (its declaration, its damage, its discard). The
    // question is taken back until then (left open it could be neither answered nor passed, and offered what had gone); the step's end asks it anew.
    if (this.stack.items.length || this.stack.pendingTriggers.length) { this.withdrawStepQuestion(); return; }
    // (A step's own question whose choices changed is asked again by `askedOnTheTableNow`.)
    if (p.kind === 'step') return;
    if (!canAdvance(this.table, this.stack)) return;
    const kept = { snap: this.snap, table: this.table, stack: this.stack };
    try {
      this.snap = { ...this.snap, private: {} };
      delete this.snap.pending;
      this.nextStep([], p.attackers ? { attackers: p.attackers } : {}, p.answers);
    } catch (e) {
      if (e instanceof AskNeeded) throw e;
      // It couldn't be asked again: the question stays as it was.
      this.snap = kept.snap; this.table = kept.table; this.stack = kept.stack;
    }
  }

  /** The open question of a step about to begin is taken back, nothing of it kept: it is asked again as the step before it ends (`nextStep`). */
  private withdrawStepQuestion() {
    this.snap = { ...this.snap, private: {} };
    delete this.snap.pending;
  }

  /** The attack and block answers being replayed into the step that's starting (Pending 'combat'). */
  private combatQueue: Answer[] = [];
  private combatUsed: Answer[] = [];
  private askCombat(q: Question): Answer {
    if (this.combatQueue.length) {
      const a = this.combatQueue.shift()!;
      this.combatUsed.push(a);
      return answerFits(q, a) ? a : defaultAnswer(q, this.rng);
    }
    throw new CombatAsk(q);
  }

  /**
   * Everyone passes in an empty step (nothing on the stack, nothing asked): the step ends. These steps
   * give priority all the same (508.2, 510.3, 511.1): a raised hand is that player's next priority, and
   * around combat damage and at end of combat whoever `stopsHere` says gets a real stop.
   */
  private autoPass() {
    tick('passing through empty steps');
    if (this.snap.pending || this.stack.items.length || this.stack.pendingTriggers.length || this.stack.priority === null) return;
    const step = this.table.step;
    const stops = !this.snap.overlay.combatEnded && !this.snap.overlay.turnEnded && (step === 'declare_attackers' || step === 'combat_damage' || step === 'end_of_combat');
    for (let k = 0; k < this.stack.seats.length && this.stack.priority !== null && !this.stack.stepEnded; k++) {
      const p = this.stack.priority;
      if (stops && (this.holding(p) || (step !== 'declare_attackers' && (p !== this.table.activeSeat || this.snap.endingTurn !== this.table.turn) && this.stopsHere(p, step)))) return;
      this.stack = applyStack(this.stack, { type: 'pass', seat: p });
    }
    if (this.stack.stepEnded) this.nextStep([]);
  }

  /**
   * Ask the active player which creatures attack and whom or what each attacks (508.1a-b). Each
   * creature is offered when no restriction stops it attacking at least one player or planeswalker;
   * requirements (goad, "attacks each combat if able") are judged over the whole declaration
   * (508.1d), which is asked again with the reasons when it breaks one, and made legal by the
   * engine after three tries so the game never stops here. Costs to attack (508.1h) are asked last.
   */
  private askAttackers(choices: AttackChoice[]): AttackDecl[] {
    // "You choose which creatures attack this turn" (Master Warcraft): that player makes the declaration
    // for the active player's creatures; the rules about attacking still bind it (508.1).
    const seat = combatChooser(this.snap.overlay, 'attackers') ?? this.table.activeSeat;
    if (seat !== this.table.activeSeat) this.note(`${this.table.players[seat]?.name} chooses which of ${this.table.players[this.table.activeSeat]?.name}'s creatures attack`);
    const opps = opponentsOf(this.table, this.table.activeSeat);
    if (!opps.length) return [];
    const chars = charsFor(this.view, this.behaviourOf);
    if (!choices.length) return [];
    const can = choices.map((c) => c.iid);
    const who = seat === this.table.activeSeat ? this.table.players[seat]?.name : `${this.table.players[seat]?.name} (for ${this.table.players[this.table.activeSeat]?.name})`;
    const chooserFor = seat === this.table.activeSeat ? {} : { for: this.table.players[this.table.activeSeat]?.name };
    const seatWord = (s: SeatId) => (s === GOLDFISH ? 'the goldfish' : this.table.players[s]?.name ?? `Seat ${s + 1}`);
    const label = (o: { defender: SeatId; planeswalker?: string }) => (o.planeswalker ? `${nameOfCard(this.table, o.planeswalker)} (${seatWord(o.defender)}${isBattle(chars(o.planeswalker)?.typeLine) ? ' protects it' : "'s planeswalker"})` : seatWord(o.defender));
    const same = (x: { defender: SeatId; planeswalker?: string }, y: { defender: SeatId; planeswalker?: string }) => x.defender === y.defender && x.planeswalker === y.planeswalker;
    // Every player and planeswalker somebody could attack, players first.
    const targets: { defender: SeatId; planeswalker?: string }[] = [];
    for (const c of choices) for (const o of c.options) if (!targets.some((t) => same(t, o))) targets.push({ defender: o.defender, ...(o.planeswalker ? { planeswalker: o.planeswalker } : {}) });
    targets.sort((x, y) => Number(!!x.planeswalker) - Number(!!y.planeswalker));
    const players = targets.filter((t) => !t.planeswalker);
    const vs = targets.length === 1 ? label(targets[0]) : null;
    const must = [...new Set(choices.flatMap((c) => c.must))];
    // The creatures that must attack (goaded, "attacks each combat if able"): picked already, each with why (508.1d).
    const forced = Object.fromEntries(choices.filter((c) => c.must.length).map((c) => [c.iid, c.must.join('; ')]));
    const marks = Object.keys(forced).length ? { preset: Object.keys(forced), forced } : {};
    // Those that can't attack anybody, each with why, greyed out as for blocks.
    const left = Object.fromEntries(attackersLeftOut(this.view, this.behaviourOf, chars));

    let decl: AttackDecl[] = [];
    let problems: string[] = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      const again = problems.length ? `Not allowed: ${[...new Set(problems)].join('; ')}. ` : attempt === 0 && must.length ? `${must.join('; ')}. ` : '';
      const picked = (this.askCombat({ kind: 'choose_objects', seat, among: can, min: 0, max: can.length, ...(Object.keys(left).length ? { left } : {}), ...marks, text: `${again}${who}: attack${vs ? ` ${vs}` : ''} with which creatures?`, ask: askKey(vs ? 'attackWho' : 'attack', vs ? { name: vs } : undefined, { ...chooserFor, ...(problems.length ? { refused: [...new Set(problems)].join('; ') } : again ? { told: must.join('; ') } : {}) }) }) as string[]).filter((iid) => can.includes(iid));
      // Not offered: an attack that obeys fewer requirements than a free one (a goaded creature at its goader).
      const optionsOf = (iid: string) => { const c = choices.find((x) => x.iid === iid)!; const fine = c.options.filter((o) => !(c.worse ?? []).some((w) => same(w, o))); return fine.length ? fine : c.options; };
      if (targets.length === 1) decl = picked.map((iid) => ({ iid, ...targets[0] }));
      else {
        // 2+ things to attack (508.1b): all at one player, or each creature its own (a planeswalker too).
        const together = players.filter((t) => picked.every((iid) => optionsOf(iid).some((o) => same(o, t))));
        const names = together.map(label);
        const all = picked.length <= 1 || together.length === 0 ? -1 : Number(this.askCombat({ kind: 'choose_option', seat, options: [...names.map((n) => `All attack ${n}`), 'Split them up'], text: `${who}: attack whom?`, ask: askKey('attackWhom', undefined, chooserFor), optionAsks: [...names.map((whom) => askKey('opt.allAttack', { whom })), askKey('opt.splitUp')] }));
        if (all >= 0 && all < together.length) decl = picked.map((iid) => ({ iid, ...together[all] }));
        else {
          decl = [];
          // Identical tokens (shown as one pile) are split in one question: how many attack each player or planeswalker.
          for (const group of twinsAmong(this.table, picked).values()) {
            const mine = targets.filter((t) => group.every((iid) => optionsOf(iid).some((o) => same(o, t))));
            if (group.length > 1 && mine.length > 1) {
              const n = group.length;
              const counts = splitAnswer(this.askCombat({ kind: 'divide', seat, total: n, parts: mine.map((t, k) => ({ id: t.planeswalker ?? `p${t.defender}#${k}`, label: label(t) })), preset: mine.map((_, k) => (k === 0 ? n : 0)), split: true, text: `${who}: ${n} ${nameOfCard(this.table, group[0])} attack — how many at each?`, ask: askKey('attackSplit', { n, card: nameOfCard(this.table, group[0]) }, chooserFor) }), n, mine.length);
              let at = 0;
              counts.forEach((c, k) => { for (const iid of group.slice(at, at + c)) decl.push({ iid, ...mine[k] }); at += c; });
              continue;
            }
            for (const iid of group) {
              const own = targets.filter((t) => optionsOf(iid).some((o) => same(o, t)));
              const k = own.length === 1 ? 0 : Number(this.askCombat({ kind: 'choose_option', seat, options: own.map(label), text: `${who}: ${nameOfCard(this.table, iid)} attacks whom?`, ask: askKey('attacksWhom', { name: nameOfCard(this.table, iid) }, chooserFor) }));
              decl.push({ iid, ...own[Math.min(Math.max(0, k), own.length - 1)] });
            }
          }
          // (In the order they were picked, as before.)
          decl.sort((x, y) => picked.indexOf(x.iid) - picked.indexOf(y.iid));
        }
      }
      problems = declareAttackers(this.view, this.behaviourOf, decl, chars).problems;
      if (!problems.length) break;
      if (attempt === 2) {
        const asked = decl;
        decl = legalAttack(this.view, this.behaviourOf, decl, chars);
        this.note(...[...new Set(problems)].map((p) => `${p}: the attack was set the way the rules require`));
        // Say what the engine changed (play council PC-75): who was left out, who was added, who attacks somebody else.
        const changed: string[] = [];
        for (const a of asked) {
          const now = decl.find((x) => x.iid === a.iid);
          if (!now) changed.push(`${nameOfCard(this.table, a.iid)} doesn't attack`);
          else if (!same(now, a)) changed.push(`${nameOfCard(this.table, a.iid)} attacks ${label(now)} instead of ${label(a)}`);
        }
        for (const a of decl) if (!asked.some((x) => x.iid === a.iid)) changed.push(`${nameOfCard(this.table, a.iid)} attacks ${label(a)}`);
        if (changed.length) this.note(`Changed by the engine: ${changed.join('; ')}`);
      }
    }
    // 508.1h-i: a cost to attack ("can't attack you unless its controller pays {2}") is paid as attackers
    // are declared; a creature whose cost isn't paid doesn't attack (nobody is required to pay, 508.1d).
    const out: AttackDecl[] = [];
    this.attackPayments = [];
    for (const a of decl) {
      const taxes = choices.find((c) => c.iid === a.iid)?.options.find((o) => same(o, a))?.taxes ?? [];
      let paid = true;
      for (const t of taxes) {
        const cost = t.mana ?? 'the cost';
        const before = this.attackPayments.filter((p) => p.sources);
        const tax: TaxAsk | undefined = t.mana ? { mana: before.map((p) => p.mana ?? '').join(''), sources: before.flatMap((p) => p.sources!), attackers: decl.map((x) => x.iid) } : undefined;
        const yes = this.askCombat({ kind: 'pay', seat, costs: cost, ...(tax ? { tax } : {}), text: `${who}: pay ${cost} for ${nameOfCard(this.table, a.iid)} to attack ${label(a)}? (${nameOfCard(this.table, t.source)}, 508.1h)`, ask: askKey('attackCost', { cost, card: nameOfCard(this.table, a.iid), whom: label(a), source: nameOfCard(this.table, t.source) }) });
        if (yes !== true && !isPayAnswer(yes)) { paid = false; break; }
        let sources: PaySources | undefined;
        if (tax && isPayAnswer(yes) && !yes.self && yes.sources) {
          try { sources = this.taxSources(seat, cost, tax, yes.sources); } catch (e) {
            // Refused as it is given, the question stays. An answer from before (a land it named was tapped by hand since)
            // can't be given again: that creature stays home, or no later answer could ever go through.
            if (!this.combatQueue.length) throw e;
            paid = false; break;
          }
        }
        this.attackPayments.push({ mana: t.mana, ...(sources ? { sources } : {}), what: `${nameOfCard(this.table, a.iid)} attacks ${label(a)} (${nameOfCard(this.table, t.source)})` });
      }
      if (paid) out.push(taxes.length ? { ...a, paid: true } : a);
      else {
        this.attackPayments = this.attackPayments.filter((p) => !p.what.startsWith(`${nameOfCard(this.table, a.iid)} attacks ${label(a)} (`));
        this.note(`${nameOfCard(this.table, a.iid)} doesn't attack: the cost wasn't paid`);
      }
    }
    // Dropping an unpaid attacker can leave a rule broken ("can't attack alone"; a goaded creature that could
    // attack somebody else for free): the engine sets that right, so the step always starts.
    if (out.length !== decl.length && declareAttackers(this.view, this.behaviourOf, out, chars).problems.length) {
      const fixed = legalAttack(this.view, this.behaviourOf, out, chars).map((a) => (out.find((x) => x.iid === a.iid && x.defender === a.defender && x.planeswalker === a.planeswalker) ?? a));
      for (const a of fixed) if (!out.includes(a)) this.note(`${nameOfCard(this.table, a.iid)} must attack if able: it attacks ${label(a)}`);
      return fixed;
    }
    return out;
  }
  /** Costs to attack the player agreed to pay in the declaration being made: charged once the step starts. */
  private attackPayments: AttackPayment[] = [];

  /** The sources named for a cost to attack (508.1i-j): each the player's to tap now, once, no attacker (508.1f), and all named so far cover what they were named for. */
  private taxSources(seat: SeatId, cost: string, tax: TaxAsk, sources: PaySources): PaySources {
    const all = [...tax.sources, ...sources];
    if (new Set(all.map((s) => s.iid)).size !== all.length) throw new Error('A source can be tapped only once');
    const makes = all.map((s) => {
      const can = tax.attackers.includes(s.iid) ? null : usableSource(this.view, this.behaviourOf, seat, s.iid, s.index, ATTACK_COST);
      if (!can) throw new Error(`${this.table.cards[s.iid] && canSee(this.table, s.iid, seat) ? nameOfCard(this.table, s.iid) : 'That'} can't be tapped for this mana now`);
      return can;
    });
    const parts = parseCost(tax.mana + cost);
    if (!sourcesCover(undefined, parts, makes)) throw new Error(`That doesn't cover ${partsText(parts)} (508.1j)`);
    return sources.map((s) => ({ iid: s.iid, index: s.index }));
  }
  /** While a resolution's own casts go on the stack: where the next one goes (under the triggers that resolution made, 603.3b). */
  private duringAt: number | null = null;

  /**
   * Ask each defending player (in turn order) which of their creatures block, and what (509.1).
   * A creature is offered when it could block at least one attacker on its own; the whole
   * declaration (menace, "can't be blocked by more than one", requirements such as "must be
   * blocked if able", 509.1b-c) is checked at the end and asked again with the reasons; after
   * three tries the engine makes it legal, so it is never accepted wrong and never a dead end.
   */
  private askBlockers(): BlockDecl[] {
    const combat = this.snap.overlay.combat;
    if (!combat?.attackers.length) return [];
    const chars = charsFor(this.view, this.behaviourOf);
    const out: BlockDecl[] = [];
    // 508.5: the defending player is whoever was attacked, or controlled the attacked planeswalker when it was declared (506.4c).
    const seatOf = (a: { defender: SeatId; planeswalker?: string }) => a.defender;
    // 802.4: defending players declare in turn order, starting after the active player (101.4).
    const after = (d: SeatId) => (d - this.table.activeSeat + this.table.players.length) % this.table.players.length;
    const defenders = [...new Set(combat.attackers.map(seatOf))].filter((d) => d !== GOLDFISH && this.table.players[d] && !this.table.players[d].lost).sort((x, y) => after(x) - after(y));
    for (const d of defenders) {
      const at = combat.attackers.filter((a) => seatOf(a) === d).map((a) => a.iid);
      // 509.1a: only untapped creatures that could block at least one attacker on their own are offered; none → no question.
      const can = blockChoices(this.view, this.behaviourOf, d, chars);
      const theirs = [...can.keys()];
      if (!theirs.length || !at.length) continue;
      // "No more than one creature can block each combat": the players before this one may have used it up.
      const room = out.length ? blockRoom(this.view, this.behaviourOf, d, out, chars) : null;
      if (room && room.left <= 0) { this.note(`${this.table.players[d].name} can't block: another player's creatures already block as many as ${room.source} allows this combat`); continue; }
      // "You choose which creatures block and how" (Master Warcraft, Odric): that player declares this defender's blocks.
      const asker = combatChooser(this.snap.overlay, 'blockers') ?? d;
      const who = asker === d ? this.table.players[d].name : `${this.table.players[asker]?.name} (for ${this.table.players[d].name})`;
      const chooserFor = asker === d ? {} : { for: this.table.players[d].name };
      let problems: string[] = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        const mine: BlockDecl[] = [];
        const again = problems.length ? `Not allowed: ${[...new Set(problems)].join('; ')}. ` : '';
        const left = Object.fromEntries(blockersLeftOut(this.view, this.behaviourOf, d, chars));
        // 509.1c: blockers a requirement binds are picked already, each with why; "must be blocked" is said in the question.
        const duty = blockDuties(this.view, this.behaviourOf, d, chars);
        const forced = Object.fromEntries(Object.entries(duty.blockers).filter(([b]) => theirs.includes(b)).map(([b, w]) => [b, w.join('; ')]));
        const marks = Object.keys(forced).length ? { preset: Object.keys(forced), forced } : {};
        const told = attempt === 0 && !problems.length && (duty.attackers.length || Object.keys(forced).length) ? `${[...duty.attackers, ...Object.values(forced)].join('; ')}. ` : '';
        const blockers = (this.askCombat({ kind: 'choose_objects', seat: asker, among: theirs, min: 0, max: theirs.length, none: 'No blocks', ...(Object.keys(left).length ? { left } : {}), ...marks, text: `${again}${told}${who}: block with which creatures?`, ask: askKey('block', undefined, { ...chooserFor, ...(problems.length ? { refused: [...new Set(problems)].join('; ') } : {}), ...(told ? { told: told.replace(/\. $/, '') } : {}) }) }) as string[]).filter((iid) => theirs.includes(iid));
        // Identical tokens blocking (one pile) that could each block any of the same attackers, one at a time: one
        // question, how many block each attacker.
        const split = new Set<string>();
        for (const group of twinsAmong(this.table, blockers).values()) {
          const legal = can.get(group[0])!;
          if (group.length < 2 || legal.length < 2 || !group.every((b) => { const l = can.get(b)!; return l.length === legal.length && l.every((a) => legal.includes(a)) && blocksAllowed(this.view, this.behaviourOf, b, chars) <= 1; })) continue;
          const n = group.length;
          const counts = splitAnswer(this.askCombat({ kind: 'divide', seat: asker, total: n, parts: legal.map((a) => { const c = chars(a); return { id: a, label: `${nameOfCard(this.table, a)}${c?.power !== undefined ? ` ${c.power}/${c.toughness}` : ''}${c?.keywords.includes('menace') ? ' (menace)' : ''}` }; }), preset: legal.map((_, k) => (k === 0 ? n : 0)), split: true, text: `${who}: ${n} ${nameOfCard(this.table, group[0])} block — how many block each attacker?`, ask: askKey('blockSplit', { n, card: nameOfCard(this.table, group[0]) }, chooserFor) }), n, legal.length);
          let at = 0;
          counts.forEach((c, k) => { for (const b of group.slice(at, at + c)) mine.push({ blocker: b, attacker: legal[k] }); at += c; });
          for (const b of group) split.add(b);
        }
        for (const b of blockers) {
          if (split.has(b)) continue;
          const able = can.get(b)!;
          // "All creatures able to block it do so": that attacker is offered first and says so.
          const bound = mustBlockAttacker(this.view, this.behaviourOf, b, chars);
          const legal = bound && able.includes(bound) ? [bound, ...able.filter((x) => x !== bound)] : able;
          /** Attackers that read the same are told apart: which one is a token, else their place in the row. */
          const apart = (iids: string[], say: (a: string) => string): string[] => {
            const same = (words: string[], w: string) => words.filter((x) => x === w).length > 1;
            const plain = iids.map(say);
            const kinds = plain.map((w, x) => (same(plain, w) && this.table.cards[iids[x]]?.isToken ? `${w} (token)` : w));
            return kinds.map((w, x) => (same(kinds, w) ? `${w} #${kinds.slice(0, x + 1).filter((y) => y === w).length}` : w));
          };
          const label = (a: string) => {
            const c = chars(a);
            const n = mine.filter((x) => x.attacker === a).length;
            return `${nameOfCard(this.table, a)}${c?.power !== undefined ? ` ${c.power}/${c.toughness}` : ''}${c?.keywords.includes('menace') ? ' (menace)' : ''}${a === bound ? ' (must block it)' : ''}${n ? ` · ${n} blocking` : ''}`;
          };
          // "Can block an additional creature" / "any number of creatures": it may take several attackers.
          const room = Math.min(legal.length, blocksAllowed(this.view, this.behaviourOf, b, chars));
          if (legal.length > 1 && room > 1) {
            const picked = (this.askCombat({ kind: 'choose_objects', seat: asker, among: legal, min: 1, max: room, text: `${who}: ${nameOfCard(this.table, b)} blocks which attackers? (up to ${room})`, ask: askKey('blocksMany', { card: nameOfCard(this.table, b), max: room }, chooserFor) }) as string[]).filter((a) => legal.includes(a)).slice(0, room);
            for (const a of picked.length ? picked : [legal[0]]) mine.push({ blocker: b, attacker: a });
            continue;
          }
          const k = legal.length === 1 ? 0 : Number(this.askCombat({ kind: 'choose_option', seat: asker, options: apart(legal, label), text: `${who}: ${nameOfCard(this.table, b)} blocks which attacker?`, ask: askKey('blocksWhich', { name: nameOfCard(this.table, b) }, chooserFor) }));
          mine.push({ blocker: b, attacker: legal[Math.min(Math.max(0, k), legal.length - 1)] });
        }
        problems = declareBlockers(this.view, this.behaviourOf, [...out, ...mine], chars, { defenders: [d] }).problems;
        if (!problems.length) { out.push(...mine); break; }
        if (attempt === 2) {
          // Still illegal after asking again: the engine keeps what is legal and adds what the rules require.
          const kept = legalBlocks(this.view, this.behaviourOf, mine, d, chars, out);
          out.push(...kept);
          const dropped = kept.every((k) => mine.some((m) => m.blocker === k.blocker && m.attacker === k.attacker));
          this.note(...[...new Set(problems)].map((p) => `${p}: ${dropped ? 'that block was dropped' : 'the blocks were set the way the rules require'}`));
          // Say what the engine changed: blocks taken away and blocks added.
          const sameBlock = (x: BlockDecl, y: BlockDecl) => x.blocker === y.blocker && x.attacker === y.attacker;
          const changedBlocks = [
            ...mine.filter((m) => !kept.some((k) => sameBlock(k, m))).map((m) => `${nameOfCard(this.table, m.blocker)} doesn't block ${nameOfCard(this.table, m.attacker)}`),
            ...kept.filter((k) => !mine.some((m) => sameBlock(k, m))).map((k) => `${nameOfCard(this.table, k.blocker)} blocks ${nameOfCard(this.table, k.attacker)}`),
          ];
          if (changedBlocks.length) this.note(`Changed by the engine: ${changedBlocks.join('; ')}`);
        }
      }
    }
    return out;
  }

  /**
   * Combat damage about to be dealt, when something blocked: each division the rules leave to a
   * player is asked (510.1c: an attacker blocked by two or more divides its damage among them as
   * its controller chooses, in any amounts — there is no damage assignment order any more;
   * 702.19b: a trampler assigns lethal to each blocker before the rest goes past; 510.1d: a
   * blocker blocking several divides too). Each player is asked once, for all of theirs together
   * (`all`). With no division to make nobody is asked: the phones work out the damage to come themselves.
   */
  private askDamage(): Record<string, Assignment> {
    const combat = this.snap.overlay.combat;
    if (!combat?.attackers.length || !combat.attackers.some((a) => a.blocked)) return {};
    const chars = charsFor(this.view, this.behaviourOf);
    const name = (iid: string) => nameOfCard(this.table, iid);
    const seatName = (s: SeatId) => (s === GOLDFISH ? 'the goldfish' : this.table.players[s]?.name ?? `Seat ${s + 1}`);
    const assign: Record<string, Assignment> = {};
    const tries: Record<string, number> = {};
    // What was sent and isn't allowed, by creature: said beside it when they are asked again.
    let sent: Record<string, Assignment> = {};
    for (let guard = 0; guard < 24; guard++) {
      tick('dividing combat damage');
      const plan = damagePlan(this.view, this.behaviourOf, { chars, assign });
      const open = plan.choices.filter((c) => !(c.iid in assign));
      if (!open.length) break;
      // 510.1: all of a player's damage is assigned together; the attacking player's first.
      const mine = open.filter((c) => c.seat === open[0].seat);
      const refused = Object.keys(sent).length ? damagePlan(this.view, this.behaviourOf, { chars, assign: { ...assign, ...sent } }).refused : {};
      const all = mine.map((c): DamageDivision => ({
        iid: c.iid, name: name(c.iid), total: c.power, preset: c.preset,
        parts: c.options.map((to, i) => ('seat' in to
          ? { id: `p${to.seat}`, label: seatName(to.seat), past: true }
          : { id: to.iid, label: `${name(to.iid)}${chars(to.iid)?.toughness !== undefined ? ` (${chars(to.iid)!.power}/${chars(to.iid)!.toughness})` : ''}`, ...(i < c.kills.length ? { need: c.kills[i] } : {}), ...(c.trample && i >= c.lethal.length ? { past: true } : {}) })),
        ...(c.trample ? { trample: true as const } : {}), ...(c.free ? { free: true as const } : {}),
        ...(refused[c.iid] ? { problem: refused[c.iid] } : {}), ...(sent[c.iid] ? { was: sent[c.iid].map((x) => x.amount) } : {}),
      }));
      const [next] = mine, [top] = all, who = this.table.players[next.seat]?.name ?? '';
      const problem = all.find((x) => x.problem)?.problem;
      const rule = next.trample ? 'trample: lethal to each blocker first, the rest as you like (702.19b)' : next.free ? `among its blockers, or ${next.tramples ? 'past them' : 'all of it to what it attacks'} as though it weren't blocked (510.1c)` : 'in any amounts you like (510.1c)';
      const q: Extract<Question, { kind: 'divide' }> = {
        kind: 'divide', seat: next.seat, total: top.total,
        // (An older phone takes a `need` beside a part marked `past` for the trample rule and would refuse "all of it past them": its row goes without.)
        parts: next.free ? top.parts.map(({ need: _n, ...x }) => x) : top.parts, preset: top.preset,
        text: `${problem ? `Not allowed: ${problem}. ` : ''}${who}: divide ${top.name}'s ${top.total} damage — ${rule}`, ask: askKey(next.trample ? 'divideTrample' : next.free ? 'divideFree' : 'divideDamage', { card: top.name, x: top.total }, problem ? { refused: problem } : {}), all,
      };
      const a = this.askCombat(q);
      // (The numbers of the first alone: a phone, or a game saved, from before they were asked together.)
      const rows = eachRow(q, a) ? a : [a as number[]];
      const said = Object.fromEntries(rows.map((row, k) => [mine[k].iid, mine[k].options.map((to, i) => ({ to, amount: Math.max(0, Math.floor(Number(row[i]) || 0)) }))]));
      sent = {};
      // Judged together: what one assigns counts toward lethal for another (702.19b).
      const wrong = damagePlan(this.view, this.behaviourOf, { chars, assign: { ...assign, ...said } }).refused;
      if (!Object.keys(wrong).length) { Object.assign(assign, said); continue; }
      const bad = Object.keys(said).find((x) => wrong[x]) ?? next.iid;
      if ((tries[bad] = (tries[bad] ?? 0) + 1) < 3) { sent = said; continue; }
      for (const c of mine.slice(0, rows.length)) assign[c.iid] = c.options.map((to, i) => ({ to, amount: c.preset[i] }));
      this.note(`${Object.keys(said).map(name).join(', ')}: its damage was divided the usual way`);
    }
    return assign;
  }

  /** Everyone passes until `until` (or the next turn's main phase), stopping as soon as a player is needed. */
  advance(seat: SeatId, until: Step | 'next_turn' = 'next_turn', combat: { attackers?: AttackDecl[]; blockers?: BlockDecl[] } = {}) {
    const startTurn = this.table.turn;
    if (this.table.players.length > 1 && seat !== this.table.activeSeat) throw new Error('Only the active player moves the turn on');
    // The step asked for is still to come in this turn (else it is the next turn's).
    const ahead = until !== 'next_turn' && this.table.step !== undefined && STEP_INDEX[until] > STEP_INDEX[this.table.step];
    if (until === 'next_turn' && !combat.attackers && this.table.step !== undefined) {
      // End turn: the active player passes through the rest of it; step triggers still fire and
      // anyone who could act still gets their real stop (then the turn carries on by itself).
      this.snap = { ...this.snap, endingTurn: startTurn };
      for (let guard = 0; guard < 80; guard++) {
        tick('moving to the next turn');
        if (this.over) return;
        if (this.snap.pending || this.stack.items.length || this.stack.pendingTriggers.length) return;
        if (this.table.turn > startTurn) { this.skipIdle(); return; }
        const p = this.stack.priority;
        if (p === null) { this.nextStep([]); continue; }
        if (p !== this.table.activeSeat && (this.holding(p) || (this.table.step !== undefined && this.stopsHere(p, this.table.step)))) return;
        this.pass(p);
      }
      return;
    }
    for (let guard = 0; guard < 30; guard++) {
      tick('moving to the next step');
      if (this.over) return;
      if (this.snap.pending || this.stack.items.length || this.stack.pendingTriggers.length) return;
      const step = this.table.step;
      if (step !== undefined && (hasPriority(step) || this.snap.cleanupAgain) && !this.stack.stepEnded) {
        // Every seat passes in turn order, starting with whoever has priority.
        for (let k = 0; k < this.stack.seats.length && this.stack.priority !== null; k++) {
          // A raised hand: stop here for that player.
          if (this.stack.priority !== this.table.activeSeat && this.holding(this.stack.priority)) return;
          this.stack = applyStack(this.stack, { type: 'pass', seat: this.stack.priority });
        }
      }
      const next = this.table.step;
      // Walking past combat ("Next turn") attacks with nobody unless attackers were given. (Blocks are the defenders' to declare: always asked, 509.1.)
      const skip = until === 'next_turn' || STEP_INDEX[until] <= STEP_INDEX.beginning_of_combat || until === 'main2' || STEP_INDEX[until] > STEP_INDEX.end_of_combat;
      this.nextStep([], next === 'beginning_of_combat' ? { attackers: combat.attackers ?? (skip ? [] : undefined) } : next === 'declare_attackers' ? { blockers: combat.blockers } : {});
      const now = this.table.step;
      if (until === 'next_turn' ? this.table.turn > startTurn && now === 'main1' : now === until) return;
      // The step asked for came and went by itself (a combat nobody could block or answer, damage nobody divides): stop here, never in a later turn.
      const passed = until !== 'next_turn' && now !== undefined && STEP_INDEX[now] > STEP_INDEX[until];
      if (until !== 'next_turn' && now !== undefined && (combat.attackers || ahead) && (this.table.turn > startTurn || passed)) return;
      if (!ahead && passed && this.table.turn > startTurn) return;
    }
    void seat;
  }

  fix(event: StackEvent) {
    this.stack = applyStack(this.stack, event);
  }

  zoneOf(iid: string) {
    for (const p of this.table.players) for (const [z, ids] of Object.entries(p.zones)) if (ids.includes(iid)) return z;
    return null;
  }

  /**
   * A spell leaving the stack for the graveyard (countered, its targets gone, an instant that resolved) is
   * exiled instead: flashback / aftermath (702.34a), or the face it was cast as says so of itself "from
   * anywhere" (712.8a: a spell cast with disturb is its back face on the stack).
   */
  private exiledOffStack(item: { cast?: CastInfo; source: { iid?: string | null } } | undefined): boolean {
    if (exiledAfter(item?.cast)) return true;
    const c = item?.source.iid ? this.table.cards[item.source.iid] : undefined;
    if (!c) return false;
    const face = item?.cast?.alt === 'disturb' || item?.cast?.face === 1 ? 1 : 0;
    return (this.behaviourOf(c.copyOf ?? c.defId)?.faces[face]?.abilities ?? []).some((a) => a.kind === 'replacement' && a.effect.kind === 'instead' && 'on' in a.effect.event
      && a.effect.event.on === 'put_into_graveyard' && (a.effect.event.from ?? 'anywhere') === 'anywhere' && a.effect.event.what.quantifier === 'this' && a.effect.effects[0]?.kind === 'exile');
  }

  /** 702.88: the card has rebound. */
  private hasRebound(iid: string): boolean {
    const c = this.table.cards[iid];
    const b = c ? this.behaviourOf(c.copyOf ?? c.defId) : null;
    // (Given to the spell while it was on the stack: "it gains rebound".)
    return !!b?.faces.some((f) => f.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'rebound')) || (this.snap.overlay.effects ?? []).some((e) => e.kind === 'grant' && e.iid === iid && !!e.keywords?.some((k) => k.toLowerCase() === 'rebound'));
  }

  /** A single card that isn't a permanent, moved by hand onto the battlefield from where it could be cast. */
  spellDrag(events: TableEvent[]): boolean {
    if (events.length !== 1 || events[0].type !== 'move' || events[0].to !== 'battlefield' || events[0].iids.length !== 1) return false;
    const iid = events[0].iids[0];
    const z = this.zoneOf(iid);
    return !!z && z !== 'battlefield' && z !== 'library' && !this.isPermanentCard(iid) && !this.table.cards[iid]?.isToken;
  }

  /** 702.174d-i: what "Gift a [something]" gives the chosen player ("that player"), from the card's gift keyword; null when the engine doesn't know the gift. */
  private giftEffects(iid: string): Effect[] | null {
    const c = this.table.cards[iid];
    const b = c ? this.behaviourOf(c.copyOf ?? c.defId) : null;
    const k = b?.faces.flatMap((f) => f.abilities).find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'gift');
    const what = k?.kind === 'keyword' ? (k.param ?? '').toLowerCase().replace(/^an? /, '').trim() : '';
    const token = (name: string, extra: Record<string, unknown> = {}): Effect[] => [{ kind: 'create_token', who: 'that_player', amount: 1, token: { name, types: ['artifact', name], ...extra } as never }];
    switch (what) {
      case 'card': return [{ kind: 'draw', who: 'that_player', amount: 1 }];
      case 'food': return token('Food');
      case 'treasure': return token('Treasure');
      case 'tapped fish': return token('Fish', { power: '1', toughness: '1', colors: ['blue'], types: ['creature', 'Fish'], tapped: true });
      case 'octopus': return token('Octopus', { power: '8', toughness: '8', colors: ['blue'], types: ['creature', 'Octopus'] });
      case 'extra turn': return [{ kind: 'extra_turn', who: 'that_player' }];
      default: return null;
    }
  }
  /** Give the promised gift of a resolving instant or sorcery to `to` (702.174j), as its own small resolution. */
  private giveGift(top: StackItem, to: SeatId) {
    const effects = top.source.iid ? this.giftEffects(top.source.iid) : null;
    const name = this.table.players[to]?.name ?? 'the chosen player';
    if (!effects) { this.note(`${top.source.name}: its gift was promised to ${name} — give it by hand`); return; }
    const r = resolveItem(this.table, { ...top, kind: 'triggered', effects, targets: {}, context: { player: to }, condition: undefined, optional: undefined } as StackItem, { keywordsOf: keywordsOf(this.table, this.behaviourOf, this.snap.overlay), overlay: this.snap.overlay, answers: [], live: liveSeats(this.table) });
    if (r.outcome !== 'resolved') { this.note(`${top.source.name}: its gift was promised to ${name} — give it by hand`); return; }
    this.note(...r.manual.map(asInstruction), `${top.source.name}: ${name} gets the gift (702.174)`);
    this.settleWith(r.tableEvents, r.overlayEvents, [...(r.gameEvents ?? []), { kind: 'keyword_action', seat: top.controller, name: 'gift' }]);
    this.saysLasting(r.overlayEvents, top.source.name, top.controller);
  }
  private isPermanentCardSafe(iid: string | null | undefined) { return !!iid && !!this.table.cards[iid] && this.zoneOf(iid) === 'battlefield'; }
  /** `face`: the face it is being cast as (a modal double-faced card's back, 712.11b); the front otherwise. */
  isPermanentCard(iid: string, face = 0) {
    const d = this.table.defs[this.table.cards[iid]?.defId];
    const tl = (d?.faces?.[face]?.typeLine ?? cardFront(d).typeLine).split(' — ')[0];
    return /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(tl) && !/\b(Instant|Sorcery)\b/.test(tl);
  }
}

/**
 * One engine step. Returns the events to apply as one undoable step (the last is the `rules`
 * event with the engine's new state), or an error and no events.
 */
/** Turn 1 has just begun through the opening hands (every player kept one) and the engine hasn't run a step of it: not a scenario set up mid-game. */
function firstTurnNotBegun(table: TableState): boolean {
  return table.turn <= 1 && table.step === undefined && table.players.every((p) => p.kept || p.lost);
}

/** The answers with which a question asked as the game begins is given up: "no"; to what its card asks after a "yes" (the card to exile), that yes taken back; anything else, the plain answer. */
function declinedAtStart(q: Question | undefined, answers: Answer[], rng: Rng): Answer[] {
  const yes = q?.ask?.key === 'openingExile' ? answers.lastIndexOf(true) : -1;
  return yes >= 0 ? [...answers.slice(0, yes), false] : [...answers, q ? defaultAnswer(q, rng) : false];
}

/** Nothing has been played yet: every battlefield, graveyard and exile is empty. */
function untouched(table: TableState): boolean {
  return table.players.every((p) => !p.zones.battlefield.length && !p.zones.graveyard.length && !p.zones.exile.length && !(p.zones.phased ?? []).length);
}

/** `rng`: the dice for who goes first (tests and scripts give their own). */
/**
 * Before casting or activating (the computer, the pay sheet): whether a spell's or ability's required targets have a
 * legal choice now (601.2c, 602.2b), and which of its modes can't be chosen (700.2a). Pure; nothing is applied.
 * `face`/`index`: the ability (a spell's own `spell` ability for a card in hand). No engine running: nothing known.
 */
export function targetCheck(table: TableState, behaviourOf: BehaviourOf, seat: SeatId, iid: string, face: number, index: number): { problem: string | null; unavailable: Record<string, string>; /** What each of its targets may legally be now, shroud, hexproof and protection counted (not worked out for modes). */ legal?: { effectIndex: number; min: number; among: string[] }[] } {
  const snap = snapshotOf(table);
  if (!snap) return { problem: null, unavailable: {} };
  try { return new Live(table, snap, behaviourOf).targetCheck(seat, iid, face, index); } catch { return { problem: null, unavailable: {} }; }
}

/** Combat's last damage is dealt and this seat has priority: its cards with something only this combat allows (Live.lastUses). Pure; for the phone's words. */
export function lastCombatUses(table: TableState, behaviourOf: BehaviourOf, seat: SeatId): string[] {
  const snap = snapshotOf(table), out: string[] = [];
  if (!snap || snap.pending || snap.stack.items.length || snap.stack.priority !== seat || needsSecondDamageStep({ table, overlay: snap.overlay })) return out;
  try { new Live(table, snap, behaviourOf).lastUses(seat, out); } catch { return []; }
  return out;
}

const blocksOf = new WeakMap<TableState, { seat: SeatId; out: 'yours' | 'none' | 'other' }>();
/**
 * In the declare attackers step, for a player attacked: what comes when it ends (509.1a). 'yours': they are asked for their
 * blocks. 'none': nothing of theirs could block as things stand, so no question comes (a creature that arrives or untaps in
 * this step changes that; one that does it later is too late). 'other': somebody else chooses them. For the phone's words;
 * worked out once for a table.
 */
export function blocksToCome(table: TableState, behaviourOf: BehaviourOf, seat: SeatId): 'yours' | 'none' | 'other' {
  const known = blocksOf.get(table);
  if (known?.seat === seat) return known.out;
  const snap = snapshotOf(table);
  let out: 'yours' | 'none' | 'other' = 'yours';
  if (snap) try {
    const by = combatChooser(snap.overlay, 'blockers');
    out = !blockChoices({ table, overlay: snap.overlay }, behaviourOf, seat).size ? 'none' : by !== undefined && by !== null && by !== seat ? 'other' : 'yours';
  } catch { /* the plain words */ }
  blocksOf.set(table, { seat, out });
  return out;
}

/** Why casting or activating this would be refused now whatever is chosen (its timing aside), or null: Live.cantDo. Pure; for the phone's buttons. */
export function cantDo(table: TableState, behaviourOf: BehaviourOf, seat: SeatId, iid: string, what: TimedAction): string | null {
  const snap = snapshotOf(table);
  if (!snap) return null;
  try { return new Live(table, snap, behaviourOf).cantDo(seat, iid, what); } catch { return null; }
}

/** 104.2a: the game ended with a question open: nobody can answer it any more ("The game is over"), so it isn't asked. */
function overNow(table: TableState, r: RulesStepResult): RulesStepResult {
  const last = r.events[r.events.length - 1];
  const snap = last?.type === 'rules' ? (last.state as unknown as RulesSnapshot | null) : null;
  if (r.error || last?.type !== 'rules' || !snap?.pending || !r.events.some((e) => e.type === 'player_lost')) return r;
  try { if (!gameEnded(r.events.reduce(apply, table))) return r; } catch { return r; }
  const { pending: _p, ...rest } = snap;
  void _p;
  return { ...r, events: [...r.events.slice(0, -1), { ...last, state: { ...rest, private: {} } as unknown as typeof last.state }] };
}

export function rulesStep(table: TableState, action: RulesAction, behaviourOf: BehaviourOf, rng: Rng = defaultRng): RulesStepResult {
  let r = overNow(table, rulesStepOnce(table, action, behaviourOf, rng));
  // 800.4f–h: the player being asked has left the game (they conceded with the question open): the question is
  // withdrawn and what was being done goes on without them (a cost is not paid; what they would have chosen among
  // left with them). Only if the same thing still asks them is the plain answer taken in their place, and said.
  for (let guard = 0; guard < 5 && !r.error; guard++) {
    const last = r.events[r.events.length - 1];
    const snap = last?.type === 'rules' ? (last.state as unknown as RulesSnapshot | null) : null;
    const p = snap?.pending;
    if (!snap || !p || snap.stuck || !(table.players[p.seat]?.lost || r.events.some((e) => e.type === 'player_lost' && e.seat === p.seat))) break;
    let after: TableState;
    try { after = r.events.reduce(apply, table); } catch { break; }
    if (gameEnded(after)) break;
    const q = snap.private?.[String(p.seat)]?.question;
    // Their own action was waiting for the answer (a spell they were casting): it is dropped.
    const own = p.kind === 'replay' && p.action.kind !== 'manual' && 'seat' in p.action && p.action.seat === p.seat;
    const next = rulesStepOnce(after, own ? { kind: 'cancel', seat: p.seat } : { kind: 'answer', seat: p.seat, answer: guard === 0 || !q ? WITHDRAWN : defaultAnswer(q, rng) }, behaviourOf, rng);
    if (next.error || !next.events.length) { if (guard === 0 && !own && q) continue; break; }
    const end = next.events[next.events.length - 1];
    const note = guard === 0 || own ? '' : `${after.players[p.seat]?.name} left the game while being asked "${p.text}": the engine took the plain choice in their place (800.4g: the controller of that effect picks another player to choose; fix it by hand if it matters)`;
    const told = note && end.type === 'rules' && end.state ? { ...end, state: { ...end.state, notes: [...((end.state as unknown as RulesSnapshot).notes ?? []), note], recent: [...((end.state as unknown as RulesSnapshot).recent ?? []), note] } as typeof end.state } : end;
    r = { events: [...r.events, ...next.events.slice(0, -1), told] };
  }
  return r.error || action.kind === 'manual' ? r : { ...r, events: onlyWhatHappened(table, r.events) };
}

/** Did a resolution do nothing at all, and say nothing about it? */
const didNothing = (r: Resolution): boolean => !r.tableEvents.length && !r.overlayEvents.length && !r.stackEvents.length && !r.manual.length && !r.notes?.length
  && !r.gameEvents?.length && !r.shuffles?.length && !r.casts?.length && !r.reflexive?.length && !r.mana?.length;

/**
 * What is told of a step is what happened: no line for counters, draws or mills of nothing (107.1b), and never more
 * counters taken off than there were (120.3c, 120.3h: damage takes that many off, as far as there are any).
 */
function onlyWhatHappened(table: TableState, events: TableEvent[]): TableEvent[] {
  const nothing = (e: TableEvent) => ((e.type === 'counter' || e.type === 'player_counter' || e.type === 'poison') && !e.delta) || ((e.type === 'draw' || e.type === 'mill') && e.count <= 0);
  if (!events.some((e) => nothing(e) || e.type === 'attach' || e.type === 'mill' || (e.type === 'counter' && e.delta < 0))) return toldOnce(events);
  const out: TableEvent[] = [];
  let t = table;
  for (const e of events) {
    let said = e;
    if (nothing(e) || (e.type === 'mill' && !t.players[e.seat]?.zones.library.length)) continue;
    // 701.3b: attached to what it is attached to already: nothing happens.
    if (e.type === 'attach' && e.to && t.cards[e.iid]?.attachedTo === e.to) continue;
    if (e.type === 'counter' && e.delta < 0) {
      const had = t.cards[e.iid]?.counters[e.kind] ?? 0;
      if (!had) continue;
      if (-e.delta > had) said = { ...e, delta: -had };
    }
    out.push(said);
    t = apply(t, said);
  }
  return toldOnce(out);
}

/** A player's own setting, not a move: it can be changed at any time and nothing goes on because of it. */
const isSetting = (a: RulesAction) => a.kind === 'hold' || a.kind === 'hold_end' || a.kind === 'ask_setting' || a.kind === 'pass_level';

/** An earlier snapshot with every seat's hold and pass setting as they are now: taking back one player's spell never undoes what another chose meanwhile. */
function withPassSettings(before: RulesSnapshot, now: RulesSnapshot): RulesSnapshot {
  const { holds: _h, holdAll: _a, holdCould: _c, holdEnd: _e, endStop: _s, skipAsks: _k, skipAsksNext: _n, passLevel: _p, awayPass: _w, ...rest } = before;
  void _h; void _k; void _n; void _a; void _c; void _e; void _s; void _p; void _w;
  return {
    ...rest,
    ...(now.holds ? { holds: now.holds } : {}),
    ...(now.holdAll ? { holdAll: now.holdAll } : {}),
    ...(now.holdCould ? { holdCould: now.holdCould } : {}),
    ...(now.holdEnd ? { holdEnd: now.holdEnd } : {}),
    ...(now.endStop ? { endStop: now.endStop } : {}),
    ...(now.skipAsks ? { skipAsks: now.skipAsks } : {}),
    ...(now.skipAsksNext ? { skipAsksNext: now.skipAsksNext } : {}),
    ...(now.passLevel ? { passLevel: now.passLevel } : {}),
    ...(now.awayPass ? { awayPass: now.awayPass } : {}),
  };
}

function rulesStepOnce(table: TableState, action: RulesAction, behaviourOf: BehaviourOf, rng: Rng = defaultRng): RulesStepResult {
  if (action.kind === 'stop') return { events: [{ type: 'rules', seat: table.activeSeat, state: null }] };
  const current = snapshotOf(table);
  if (current?.stuck) {
    if (action.kind === 'resume' || action.kind === 'start') {
      const seat = action.kind === 'resume' ? action.seat : table.activeSeat;
      const r = leftWhileStuck(table, resumeStep(table, current, seat), behaviourOf, rng);
      const after = r.events.reduce(apply, table);
      // It stopped as the game was beginning: the first turn is still to come, from its untap step.
      if (current.stuck.action === 'start' && firstTurnNotBegun(after)) {
        const begin = runStep(after, { kind: 'start', ...(current.flow ? { flow: current.flow } : {}) }, behaviourOf, [], null, rng);
        // (Stopped at the same thing again: on from here by hand, never stopped for ever.)
        if (!begin.error && !snapshotOf(begin.events.reduce(apply, after))?.stuck) return { events: [...r.events, ...begin.events] };
      }
      const snap = snapshotOf(after);
      // 603.3d: what is on the stack with a target still to choose (the engine stopped at that question) asks for it now, never resolves without.
      // (And what triggered and still waited to go there does now, 603.3b.)
      if (!snap || snap.pending || (!snap.waiting && !snap.stack.items.some((i) => targetSlots(i.effects).some((s) => s.kind !== 'player' && i.targets[s.slot] === undefined)))) return r;
      const more = runStep(after, { kind: 'cancel', seat }, behaviourOf, [], snap, rng);
      return more.error ? r : { events: [...r.events, ...more.events] };
    }
    // Moves by hand happen as they are; the engine doesn't follow them while it's stuck.
    if (action.kind === 'manual') return { events: action.events };
    if (action.kind === 'by_hand' && !action.edit && action.events?.length) return { events: action.events };
    return { events: [], error: stuckWords(current.stuck.what, current.stuck.action === 'cancel') };
  }
  if (action.kind === 'resume') return { events: [], error: 'The rules engine is running' };
  if (action.kind === 'act_for') return { events: [], error: 'Only the table host can act for a player who is away, at a table game' };
  // Everyone is out (a solo game you lost): nothing for the engine to do; moves by hand still go.
  // 104.1 / 104.2a: at a table of two or more the game is over at once when one player is left (a solo table: when its player lost).
  if (current && table.players.length && (table.players.every((p) => p.lost) || (table.players.length > 1 && table.players.filter((p) => !p.lost).length <= 1)) && action.kind !== 'manual' && action.kind !== 'start') return { events: [], error: 'The game is over' };
  if (action.kind === 'cancel') {
    const p = current?.pending;
    // Whose choice it is: nobody drops another player's question for them (the host acts for one who is away with act_for).
    if (p && p.seat !== action.seat) return { events: [], error: 'That question is for another player' };
    // A question asked while something resolves (or in combat) can't be dropped on its own: skipping
    // it pauses the engine, and the players carry on by hand.
    // 601.2, 734.1: a spell (or ability) abandoned while its targets are being chosen is taken back: it leaves
    // the stack, what was paid comes back, and the game is as it was before it was announced.
    if (current && p?.kind === 'targets' && p.back && p.seat === action.seat) {
      const words = `${current.stack.items.find((i) => i.id === p.back!.id)?.source.name ?? 'The spell'}: no target chosen, so it is taken back; what was paid for it is returned (601.2, 734.1)`;
      const snap: RulesSnapshot = { ...withPassSettings(p.back.state, current), private: {}, notes: [...(current.notes ?? []), words].slice(-MAX_NOTES), recent: [words] };
      return { events: [...p.back.undo, { type: 'hand_note', seat: action.seat, cast: true, text: words.replace(/ \([\d., ]+\)$/, '') }, { type: 'rules', seat: action.seat, state: snap as unknown as NonNullable<TableState['rules']> }] };
    }
    // 603.3d, 601.2c: the targets of a triggered ability (or of a spell whose costs can't be put back) have to be chosen:
    // there is nothing to take back, and the ability is never lost. It is asked again, on the table as it is now.
    if (current && p?.kind === 'targets') {
      const q = current.private?.[String(p.seat)]?.question;
      const r = runStep(table, action, behaviourOf, [], current, rng);
      const next = r.events[r.events.length - 1];
      const now = next?.type === 'rules' ? (next.state as unknown as RulesSnapshot | null) : null;
      const again = now?.pending?.kind === 'targets' && now.pending.itemId === p.itemId ? now.private[String(p.seat)]?.question : undefined;
      const item = current.stack.items.find((i) => i.id === p.itemId);
      if (r.error || !q || !again || JSON.stringify(again) !== JSON.stringify(q)) return r;
      return { events: [], error: `${item?.source.name ?? 'It'}: ${q.kind === 'choose_objects' && !q.min ? 'choose its targets, or none' : 'its target has to be chosen'}; ${item?.kind === 'triggered' ? "a triggered ability can't be taken back (603.3d)" : "what was paid for it can't be put back (601.2)"}` };
    }
    // A declaration that wasn't allowed (508.1, 509.1: the game goes back to before it): given up, it is asked again as it was
    // the first time. Only then does "by hand" pause the engine: nothing is stuck.
    if (current && p && refusedDeclaration(p)) {
      for (let k = p.answers.length - 1; k >= 0; k--) {
        const back: RulesSnapshot = { ...current, pending: { ...p, answers: p.answers.slice(0, k) }, recent: [] };
        const r = runStep({ ...table, rules: back as unknown as NonNullable<TableState['rules']> }, { kind: 'cancel', seat: action.seat }, behaviourOf, [], back, rng);
        const last = r.events[r.events.length - 1], now = last?.type === 'rules' ? (last.state as unknown as RulesSnapshot | null)?.pending : undefined;
        if (r.error || now?.kind !== 'combat' || now.seat !== p.seat) break;
        if (!refusedDeclaration(now)) return r;
      }
    }
    if (current && p && p.kind !== 'replay') return stuckStep(table, current, action, `the question "${p.text}"`);
    if (!current || p?.kind !== 'replay') return { events: [], error: 'Nothing to cancel' };
    // Asked while the game begins (a card that may begin it on the battlefield, 103.6a): what is given up is that card, never
    // the start itself. The roll counts and the first turn has its untap, upkeep and draw steps (103.8).
    if (p.action.kind === 'start') {
      const q = current.private?.[String(p.seat)]?.question;
      const { pending: _asked, ...rest } = current;
      void _asked;
      return runStep({ ...table, rules: rest as unknown as NonNullable<TableState['rules']> }, p.action, behaviourOf, declinedAtStart(q, p.answers, rng), current, rng, p.rolls, p.ids);
    }
    const { pending: _p, ...rest } = current;
    void _p;
    // 601.2d: a division (or another choice) asked after the last target: giving it up takes the spell back too.
    if (p.under?.kind === 'targets' && p.under.back && p.under.seat === action.seat) return rulesStep({ ...table, rules: { ...rest, pending: p.under } as unknown as NonNullable<TableState['rules']> }, action, behaviourOf, rng);
    const snap: RulesSnapshot = { ...rest, ...underneath(current, p) };
    // (Cancel at the command-zone question of a move by hand: the player takes the whole move back, 903.9.)
    const zoneAsked = /^command(Instead|From)$/.test(current.private?.[String(p.seat)]?.question?.ask?.key ?? '');
    if (zoneAsked && p.action.kind === 'manual') snap.recent = ['The move was taken back: the card stays where it was'];
    const raw = p.action.kind === 'manual' && !zoneAsked ? p.action.events : [];
    // It was asked while another question waited (a mana ability's colour, 2 life for a Phyrexian symbol): that one is asked again.
    if (p.under?.kind === 'resolve' && !raw.length) return runStep({ ...table, rules: snap as unknown as NonNullable<TableState['rules']> }, action, behaviourOf, [], current, rng);
    return { events: [...raw, { type: 'rules', seat: action.seat, state: snap as unknown as NonNullable<TableState['rules']> }] };
  }
  if (current?.pending && (action.kind === 'manual' || action.kind === 'by_hand') && current.pending.seat === action.seat) {
    const byHand = handAnswer(table, current, action, { step: (now, a) => rulesStep(now, a, behaviourOf, () => 0.5), problem: answerProblem, snapshotOf });
    if (byHand && 'error' in byHand) return { events: [], error: byHand.error, asked: true };
    if (byHand) action = { kind: 'answer', seat: action.seat, answer: byHand.answer };
  }
  // Every answer is checked against its question before anything happens (a refused one leaves the question open).
  // (A withdrawn question, 800.4, has no answer to check.)
  if (action.kind === 'answer' && action.answer !== WITHDRAWN && current?.pending?.seat === action.seat) {
    const q = current.private?.[String(action.seat)]?.question;
    const problem = q ? answerProblem(q, action.answer, current.pending.kind) : null;
    if (problem) return { events: [], error: problem };
  }
  // The answer to a choice asked mid-action: replay that action with the answer.
  if (action.kind === 'answer' && current?.pending?.kind === 'replay') {
    const p = current.pending;
    if (p.seat !== action.seat) return { events: [], error: 'That question is for another player' };
    const { pending: _asked, ...rest } = current;
    void _asked;
    const under: RulesSnapshot = { ...rest, ...underneath(current, p) };
    const from: TableState = { ...table, rules: under as unknown as NonNullable<TableState['rules']> };
    const r = runStep(from, p.action, behaviourOf, action.answer === WITHDRAWN ? [...p.answers] : [...p.answers, action.answer], current, rng, p.rolls, action.answer === WITHDRAWN ? p.ids : idsWith(p));
    // (A move by hand that had something to ask first, made under another question: that one is looked at now that the move is made.)
    return p.under && (p.action.kind === 'manual' || p.action.kind === 'by_hand') ? askedOnTheTableNow(from, r, behaviourOf, rng) : r;
  }
  // What became of a payment is written by the engine, never sent.
  if (action.kind === 'answer' && isPaidFact(action.answer)) return { events: [], error: 'That is not an answer' };
  // While a player is being asked mid-action, only answers, hand moves, stack fixes and stop go through.
  // (A hand may be raised while attackers, blockers or combat damage are being asked: it is for the priority that follows, 510.3.)
  // "Always ask me" or "Skip…", chosen on the sheet while an action's own question is open: it stays asked, and the choice counts from the next one.
  if (action.kind === 'ask_setting' && current?.pending?.kind === 'replay') {
    if (!table.players[action.seat] || typeof action.skip !== 'boolean') return { events: [], error: 'No such setting' };
    return { events: [{ type: 'rules', seat: action.seat, state: withSkipAsks(current, action.seat, action.skip) as unknown as NonNullable<TableState['rules']> }] };
  }
  if ((current?.pending?.kind === 'replay' || current?.pending?.kind === 'combat') && !['manual', 'by_hand', 'fix', 'start', 'answer'].includes(action.kind) && !(isSetting(action) && current.pending.kind === 'combat')) return { events: [], error: questionFirst(current.pending, 'seat' in action ? action.seat : undefined) };
  const r = runStep(table, action, behaviourOf, [], current, rng);
  return current?.pending && (action.kind === 'manual' || action.kind === 'by_hand') ? askedOnTheTableNow(table, r, behaviourOf, rng) : r;
}

/**
 * After a move by hand under an open question: a card it offers that lies elsewhere now (or is tapped, or somebody else's) is
 * offered no longer. The question is asked again on the table as it is, or, with nothing left to ask, what asked it goes on.
 * What the move put on the stack comes before an action that is only being asked about (nothing of it has happened yet, 117.5, 603.3):
 * a pass is taken back, so the new item resolves first and what was resolving asks anew after it; anything else is looked at again.
 */
function askedOnTheTableNow(table: TableState, r: RulesStepResult, behaviourOf: BehaviourOf, rng: Rng): RulesStepResult {
  if (r.error) return r;
  const after = r.events.reduce(apply, table), snap = snapshotOf(after), p = snap?.pending;
  if (!snap || !p || snap.stuck || p.kind === 'combat') return r;
  const had = new Set(snapshotOf(table)?.stack.items.map((i) => i.id)), over = p.kind === 'replay' && snap.stack.items.some((i) => !had.has(i.id));
  if (!over && !offeredChanged(table, after, snap.private[String(p.seat)]?.question)) return r;
  const { pending: _p, ...rest } = snap;
  void _p;
  const under: RulesSnapshot = { ...rest, ...(p.kind === 'replay' ? underneath(snap, p) : {}) };
  if (over && p.kind === 'replay' && (p.action.kind === 'pass' || p.action.kind === 'advance' || p.action.kind === 'resolve_all')) return { events: [...r.events, { type: 'rules', seat: p.seat, state: under as unknown as NonNullable<TableState['rules']> }] };
  const more = p.kind === 'replay' ? runStep({ ...after, rules: under as unknown as NonNullable<TableState['rules']> }, p.action, behaviourOf, [...p.answers], snap, rng, p.rolls, p.ids)
    : runStep(after, p.kind === 'step' ? { kind: 'answer', seat: p.seat, answer: WITHDRAWN } : { kind: 'cancel', seat: p.seat }, behaviourOf, [], snap, rng);
  // (What was being announced can't be done any more: it is given up, and the card moved by hand stays where it was put.)
  if (more.error && p.kind === 'replay') return { events: [...r.events, { type: 'rules', seat: p.seat, state: { ...under, recent: [`Not done: ${more.error}`] } as unknown as NonNullable<TableState['rules']> }] };
  return more.error ? r : { events: [...r.events, ...more.events] };
}

/** The names of the questions answered so far, with that of the one being answered now. */
const idsWith = (p: Pending & { answers: Answer[] }): string[] => { const ids = p.answers.map((_, k) => p.ids?.[k] ?? ''); return p.id ? [...ids, p.id] : ids; };

function runStep(table: TableState, action: RulesAction, behaviourOf: BehaviourOf, answers: Answer[], asked: RulesSnapshot | null, dice: Rng = defaultRng, rolls: number[] = [], /** Which question each of `answers` was given to. */ ids: string[] = []): RulesStepResult {
  // The action runs again from its start with each answer: the library it shuffled, or the card it picked at random,
  // before the question has to come out the same (the question was about that very card).
  const used: number[] = [];
  const rng: Rng = () => { const n = used.length < rolls.length ? rolls[used.length] : dice(); used.push(n); return n; };
  if (action.kind === 'stop') return { events: [{ type: 'rules', seat: table.activeSeat, state: null }] };
  const found = action.kind === 'start' ? startSnapshot(table, action.flow) : snapshotOf(table), prior = found && askSettingsNow(found);
  if (!prior) return { events: [], error: 'The rules engine is off at this table' };
  const live = new Live(table, prior, behaviourOf, [...answers], rng, ids);
  const lead: TableEvent[] = [];
  let rolled: Extract<TableEvent, { type: 'starting_player' }> | undefined;
  const onStackBefore = new Set(prior.stack.items.map((i) => i.id));
  /** What the step did to the table so far (a question that stops it finds it here). */
  const done: TableEvent[] = [];
  try {
    const { events } = withBudget(() => recording(() => {
      switch (action.kind) {
        case 'start':
          if (live.table.phase !== 'playing' || live.table.step !== undefined) break;
          if (firstTurnNotBegun(live.table)) {
            // 103.1: at a table of two or more a roll decides who takes the first turn (every seat rolls a
            // d20, a tie for the highest rolls again). It happens here, as the engine starts (after the
            // mulligans), not before the opening hands: that is when the table knows the engine is on.
            // A solo table has nobody to roll against; and when something was already played by hand
            // (the engine came on a moment late), the turn stays with whoever began it.
            const seats = liveSeats(live.table);
            // (The roll made before a question was asked counts, whatever was moved by hand meanwhile. Its winner left: roll again.)
            const made = action.roll && seats.includes(action.roll.seat) ? action.roll : undefined;
            if (seats.length > 1 && (action.roll || untouched(live.table))) {
              const e = made ?? rollForFirst(seats, rng);
              rolled = e;
              used.length = 0; // (the roll itself is kept with the action)
              live.table = apply(live.table, e);
              lead.push(e);
              live.snap = { ...live.snap, stack: emptyStack(e.seat, seats), firstRoll: { seat: e.seat, rounds: e.rounds } };
            }
            // 103.8: the starting player takes the first turn like any other: untap, upkeep and the draw
            // step, with its triggers and replacement effects. 103.8a: at a two-player table the starting
            // player skips that draw; 103.8c: with more players nobody does, and a solo table (one player
            // goldfishing a Commander deck) draws too. (rules/engine/turn.ts decides.)
            // 103.6: opening-hand actions come after the mulligans and before the first turn.
            live.openingHands();
            live.advance(live.table.activeSeat, 'main1');
            live.skipIdle();
          } else {
            // Switched on in a game already under way (played by hand so far): the engine takes over in this turn's first main phase.
            const e: TableEvent = { type: 'step', seat: live.table.activeSeat, step: 'main1' };
            live.table = apply(live.table, e);
            lead.push(e);
          }
          break;
        case 'manual': {
          // A move made by hand while a player is being asked: the question stays on their phone (it used
          // to vanish while the engine kept waiting for it: a dead end).
          if (prior.pending) { live.snap.pending = prior.pending; live.snap.private = { ...prior.private }; }
          // A step chosen by hand: the engine walks there, so every step on the way fires its triggers.
          const steps = action.events.filter((e) => e.type === 'step');
          const turns = action.events.filter((e) => e.type === 'next_turn');
          if (steps.length && steps.length === action.events.length && live.table.step !== undefined) {
            live.advance(action.seat, (steps[steps.length - 1] as Extract<TableEvent, { type: 'step' }>).step);
          } else if (turns.length && turns.length === action.events.length && live.table.step !== undefined) {
            live.advance(action.seat, 'next_turn');
          } else if (live.spellDrag(action.events)) {
            // An instant or sorcery dragged onto the battlefield: cast it (it never stays there).
            const e = action.events[0] as Extract<TableEvent, { type: 'move' }>;
            live.cast(action.seat, e.iids[0]);
          } else { live.settleManual(action.events); live.reaskStep(); }
          break;
        }
        case 'cast': live.cast(action.seat, action.iid, action.targets, action.info, action.modes, false, action.pay); break;
        case 'activate': {
          const go = () => live.activate(action.seat, action.iid, action.index, action.face, action.targets, false, action.pay, action.x, action.color);
          if (prior.pending?.kind === 'resolve') live.manaWhileAsked(go); else go();
          break;
        }
        case 'pass': if (action.one) live.stopAgain(action.seat); live.letGoBy(action.seat); live.pass(action.seat); live.skipIdle(); break;
        // (A question being asked stays asked: its choices are kept for the asked player's phone.)
        case 'hold': live.hold(action.seat, action.on ?? true, action.mode); if (prior.pending) live.snap.private = { ...prior.private }; live.reaskStep(); break;
        case 'pass_level': live.setPassLevel(action.seat, action.level); if (prior.pending) live.snap.private = { ...prior.private }; break;
        case 'hold_end': live.setHoldEnd(action.seat, action.when); if (prior.pending) live.snap.private = { ...prior.private }; break;
        case 'ask_setting':
          if (!live.table.players[action.seat] || typeof action.skip !== 'boolean') throw new Error('No such setting');
          live.snap = withSkipAsks({ ...live.snap, ...(prior.pending ? { pending: prior.pending } : {}) }, action.seat, action.skip);
          if (prior.pending) live.snap.private = { ...prior.private };
          break;
        case 'resolve_all': {
          // At a table every player gets priority for each item (117.3d): solo only.
          if (live.table.players.length > 1) throw new Error('Resolve all is for a solo table: everyone gets priority for each item');
          for (let guard = 0; guard < 5000 && live.stack.items.length && !live.snap.pending && live.stack.priority === action.seat; guard++) {
            tick('resolving the whole stack');
            if (guard > 0 && live.pausesHere('active')) break;
            live.pass(action.seat);
          }
          live.skipIdle();
          break;
        }
        case 'answer':
          live.snap.pending = prior.pending;
          live.answer(action.seat, action.answer);
          live.note(...unknownTold(live.table, action.seat, prior.private?.[String(action.seat)]?.question, action.answer));
          live.skipIdle();
          break;
        case 'advance': live.advance(action.seat, action.until, { attackers: action.attackers, blockers: action.blockers }); break;
        case 'fix': live.fix(action.event); break;
        case 'play_land': live.playLand(action.seat, action.iid, action.face); break;
        case 'cancel': if (prior.pending?.kind === 'combat') { live.snap.pending = prior.pending; live.snap.private = { ...prior.private }; live.reaskStep(); break; } live.reask(); live.reaskTargets(); break; // (a question on top of a resolution's was dropped: that one is asked again)
        case 'activate_many': {
          const go = () => live.activateMany(action.seat, action.iids, action.index, action.face);
          if (prior.pending?.kind === 'resolve') live.manaWhileAsked(go); else go();
          break;
        }
        case 'turn_face_up': live.turnFaceUp(action.seat, action.iid, action.pay); break;
        case 'unlock': live.unlock(action.seat, action.iid, action.door, action.pay); break;
        case 'modify': live.modify(action.seat, action.iids, action.power ?? 0, action.toughness ?? 0, action.keywords ?? [], action.until); break;
        case 'put_ability': live.putAbility(action.seat, action.iid, action.index, action.face, action.text); break;
        case 'exile_top': live.exileTop(action.seat, action.from, !!action.faceDown, action.let, action.mode ?? 'cast'); break;
        case 'let_play': live.letPlay(action.seat, action.iid, action.mode, action.until); break;
        case 'by_hand': if (prior.pending) { live.snap.pending = prior.pending; live.snap.private = { ...prior.private }; } byHand(live, action.seat, action.events, action.edit); live.reaskStep(); break;
      }
      live.settleHeldSba();
      live.putWaiting();
      live.flushFlex();
      // 117.3c: a player who just cast or activated something keeps priority; the table's auto-pass waits for them.
      const CASTING = ['cast', 'activate', 'activate_many', 'put_ability'];
      // (An answer to a question asked mid-cast replays the cast itself, so it comes here as a cast.)
      if (CASTING.includes(action.kind) && 'seat' in action) {
        const added = live.stack.items.some((i) => !onStackBefore.has(i.id) && i.controller === action.seat && (i.kind === 'spell' || i.kind === 'activated'));
        if (added) live.snap = { ...live.snap, justActed: action.seat };
      }
      // 733.2b-c: another player who casts, activates, takes a special action or makes a fix during the active
      // player's End turn shortens that shortcut to this point: from here the game goes on normally.
      if ('seat' in action && action.seat !== live.table.activeSeat && (live.snap.justActed === action.seat || action.kind === 'fix')) live.endTurnShortened();
      // The table's auto-pass (docs/AUTO_PASS_DESIGN.md §9): after anything a player does, pass for everyone
      // who has no stop, in turn order, each a real pass (logged, undoable).
      if (live.flowOn() && !isSetting(action) && !['start', 'stop', 'fix', 'cancel'].includes(action.kind)) live.skipIdle();
      live.syncTopRevealed();
      // What was let go by after combat damage counts for this combat, and only while nobody does anything but pass.
      if (live.snap.letGo && ((action.kind !== 'pass' && !isSetting(action)) || (live.table.step !== 'combat_damage' && live.table.step !== 'end_of_combat'))) { const { letGo: _l, ...rest } = live.snap; void _l; live.snap = rest; }
      // A raised hand is used up once that player has priority with nothing being asked (their stop).
      const at = live.stack.priority;
      if (live.snap.handStop !== undefined && (live.snap.handStop !== at || ('seat' in action && action.seat === at))) delete live.snap.handStop;
      // "Hold before the turn ends", once: this is its end step. It is over when the step is.
      if (at !== null && !isSetting(action) && !live.snap.pending && live.snap.holdEnd?.[String(at)] === 'once' && live.endHold(at) && !live.snap.endStop?.includes(at)) {
        live.snap = { ...live.snap, endStop: [...(live.snap.endStop ?? []), at] };
      }
      if (live.table.step !== 'end') live.endStepOver();
      if (at !== null && !isSetting(action) && !live.snap.pending && (live.snap.holds ?? []).includes(at) && live.holding(at)) {
        const rest = (live.snap.holds ?? []).filter((x) => x !== at);
        live.snap = { ...live.snap, handStop: at, ...(rest.length ? { holds: rest } : {}) };
        if (!rest.length) delete live.snap.holds;
      }
      // "Resolve one" is used up at that player's stop with something still on the stack, and ends with the stack.
      if (live.snap.stopAfter) {
        const left = live.stack.items.length ? live.snap.stopAfter.filter((x) => !(x === at && !live.snap.pending)) : [];
        if (left.length) live.snap = { ...live.snap, stopAfter: left };
        else { const { stopAfter: _s, ...snap } = live.snap; void _s; live.snap = snap; }
      }
      live.keepHeld();
    }, done));
    // A note already said recently isn't said again (a static's "check whether it affects …" every step).
    const said = new Set((prior.notes ?? []).slice(-30));
    const warning = (n: string) => /check whether|^This may be a loop: |— check it|can't tell whether|the order best for|the engine doesn't (know (this card|part of this card)|run (this ability|these abilities) yet|track day and night)|when that mana is spent/.test(n);
    // (Every note goes out through here, and a player called "You" is spoken to as one: rules/stack/secondPerson.ts.)
    const fresh = [...new Set(live.snap.notes.map(toYou))].filter((n) => !(warning(n) && said.has(n)));
    // The stack's history and fixes keep the recent ones only (the board shows the last few): a long
    // turn of triggers otherwise grows the snapshot by hundreds of KB, copied on every step.
    const st = live.snap.stack;
    const stack = st.history.length > MAX_HISTORY || st.fixes.length > MAX_HISTORY ? { ...st, history: st.history.slice(-MAX_HISTORY), fixes: st.fixes.slice(-MAX_HISTORY) } : st;
    const snap: RulesSnapshot = { ...live.snap, stack, notes: [...(prior.notes ?? []), ...fresh].slice(-MAX_NOTES), recent: fresh.slice(-8) };
    // "You may look at the top card of your library any time": who may, as the table is now (the view sends them their top card).
    const lookTop = live.table.players.filter((p) => !p.lost && looksAtTop(live.view, live.behaviourOf, p.seat)).map((p) => p.seat);
    if (lookTop.length) snap.lookTop = lookTop;
    else delete snap.lookTop;
    // "Your opponents play with their hands revealed" and the like: whose hand, to whom, as the table is now.
    const shownHands = handsShown(live.view, live.behaviourOf, live.table.players.filter((p) => !p.lost).map((p) => p.seat));
    if (shownHands.length) snap.handsShown = shownHands;
    else delete snap.handsShown;
    // The count of unspent mana beside the table is the one of this moment.
    const unspent = unspentOf(snap);
    if (unspent || snap.overlay.unspent) { const { unspent: _u, ...o } = snap.overlay; void _u; snap.overlay = (unspent ? { ...o, unspent } : o) as RulesSnapshot['overlay']; }
    // What this step revealed is public now, and only now (701.20).
    const shown = events.flatMap((e) => (e.type === 'reveal' ? [e] : []));
    if (shown.length) snap.revealed = { n: (prior.revealed?.n ?? 0) + 1, seat: shown[shown.length - 1].seat, iids: [...new Set(shown.flatMap((e) => e.iids))] };
    else delete snap.revealed;
    const groups = shownGroups([...events, ...(snap.pending ? live.underWay : [])], table, live.table, live.milledIids);
    if (groups.length) snap.shownBy = shownNow(asked ?? prior, groups, live.shower);
    // (The same question still waits after something else was done: so do the cards it was asked with.)
    else if (!(snap.pending && prior.pending && prior.shownBy && action.kind !== 'answer')) delete snap.shownBy;
    // 601.2c / 602.2b: while the spell or ability this action announced still has a target to choose, it can be
    // taken back (cancel): the state before it and the way back are kept with the question. Only when everything
    // the action did to the table can be put back (lands tapped, life paid); otherwise cancel stays a by-hand step.
    if (snap.pending?.kind === 'targets') {
      const was = prior.pending?.kind === 'targets' ? prior.pending.back : undefined;
      const carried = action.kind === 'answer' && was && snap.stack.items.some((i) => i.id === was.id && targetSlots(i.effects).some((sl) => sl.kind !== 'player' && i.targets[sl.slot] === undefined)) ? was : undefined;
      const made = (action.kind === 'cast' || action.kind === 'activate') && !prior.pending
        ? snap.stack.items.find((i) => (i.kind === 'spell' || i.kind === 'activated') && i.controller === action.seat && i.source.iid === action.iid && !prior.stack.items.some((x) => x.id === i.id)) : undefined;
      const undo = carried || made ? undoOf(events, table) : null;
      if (undo && carried) snap.pending = { ...snap.pending, back: { ...carried, undo: [...undo, ...carried.undo] } };
      else if (undo && made) {
        const { pending: _p, private: _q, notes: _n, recent: _r, revealed: _v, shownBy: _s, ...before } = prior;
        void _s; void _p; void _q; void _n; void _r; void _v;
        snap.pending = { ...snap.pending, back: { id: made.id, state: { ...before, private: {} } as RulesSnapshot, undo } };
      }
    }
    // Keep the private question of a still-pending ask (a step that didn't touch it leaves it on the player's phone).
    if (!snap.pending) snap.private = {};
    else if (snap.pending === prior.pending && !snap.private[String(snap.pending.seat)]) snap.private = { ...prior.private };
    return { events: [...lead, ...events, { type: 'rules', seat: action.kind === 'start' ? live.table.activeSeat : action.kind === 'manual' ? table.activeSeat : action.seat, state: snap as unknown as NonNullable<TableState['rules']> }] };
  } catch (err) {
    if (err instanceof AskNeeded) {
      // Nothing of the action happens yet: ask, and replay it with the answer (Pending 'replay').
      const again = live.table.turn === table.turn ? [] : controlledBy(table, err.question.seat).filter((x) => table.cards[x].tapped && live.table.cards[x] && !live.table.cards[x].tapped);
      let q: Question = again.length ? { ...err.question, untapped: again } : err.question;
      const base = asked ?? prior;
      // What everyone reads ("waiting: …") never names a card still in a hand or library (the asked seat's own question does).
      const acting = action.kind === 'cast' || action.kind === 'play_land' || action.kind === 'activate' ? action.iid : undefined;
      const said = q.quiet ? q.quiet.ask : publicAsk(q.ask, (x) => publicWords(table, base, x, acting));
      const pending: Pending = { kind: 'replay', seat: q.seat, text: q.quiet ? q.quiet.text : publicWords(table, base, q.text, acting), ...(said ? { ask: said } : {}), action: action.kind === 'start' && rolled ? { ...action, roll: rolled } : action, answers: answers.slice(0, live.replayed), id: questionId(err.question.kind, err.question.seat, err.question.ask), ...(ids.length && live.replayed ? { ids: ids.slice(0, live.replayed) } : {}), ...(used.length ? { rolls: used } : {}), ...(prior.pending ? { under: prior.pending } : {}) };
      // (Nor what the action before it said: its notes belong to that one, and nothing was done since.)
      const { revealed: _shown, shownBy: _by, recent: _said, ...kept } = base;
      void _shown; void _by; void _said;
      // 701.20a: what was revealed on the way here has been seen by everyone, though the table changes only once this is
      // answered: said with the question. (Not in what its player can still take back: a card revealed for a cost.)
      const goes = GOES_ON.includes(action.kind) && !(prior.pending?.kind === 'targets' && prior.pending.back);
      const shown = goes ? shownGroups([...done, ...live.underWay], table, live.table, live.milledIids) : [];
      const told = shown.length && !q.shownBy?.some((g) => g.how !== 'milled') ? shownNames(live.table, shown) : [];
      if (told.length) q = { ...q, shownBy: [...(q.shownBy ?? []).filter((g) => !told.some((x) => x.seat === g.seat && x.how === g.how)), ...told] };
      const below = prior.pending ? prior.private[String(prior.pending.seat)]?.question : undefined;
      const asks: RulesSnapshot['private'] = { [String(q.seat)]: { question: q } };
      if (prior.pending && below) asks[String(prior.pending.seat)] = { ...asks[String(prior.pending.seat)], under: below };
      const snap: RulesSnapshot = { ...kept, pending, private: asks, ...(shown.length ? { shownBy: shownNow(asked ?? prior, shown, live.shower) } : {}) };
      return { events: [{ type: 'rules', seat: q.seat, state: snap as unknown as NonNullable<TableState['rules']> }] };
    }
    if (err instanceof EngineStuck) return stuckStep(table, prior, action, err.what, topItem(live.stack)?.id);
    // The engine tripped over something as it moved the game on after a pass. Said as a refusal, nobody could ever pass
    // again: it stops instead, and the player goes on by hand or past it. (With an answer given it may be the answer.)
    if (live.goingOn && !answers.length && ['pass', 'advance', 'resolve_all'].includes(action.kind)) {
      if (typeof process !== 'undefined' && process.env?.ENGINE_DEBUG) console.error((err as Error).stack);
      return stuckStep(table, prior, action, live.goingOn, topItem(live.stack)?.id);
    }
    // Scripts: ENGINE_DEBUG=1 prints where a refusal came from (process is absent on the phone and the worker).
    if (typeof process !== 'undefined' && process.env?.ENGINE_DEBUG) console.error((err as Error).stack);
    return { events: [], error: (err as Error).message };
  }
}

/**
 * A question's words as the other seats may read them: the name of a card that is in a hand or a
 * library (or face down) and nowhere public is replaced by "a card". The choice "as it enters"
 * (614.12) is asked before the card is on the battlefield for everyone to see. The card being cast
 * is public as casting begins (601.2a), so a cast-time question may name it. A land type in rules words is not a name.
 */
export function publicWords(table: TableState, snap: RulesSnapshot | null | undefined, text: string, /** The card being cast, played or activated: public as that begins (601.2a). */ acting?: string): string {
  // (By its whole name, or by one of its faces: a question names the one it is about, 712.6.)
  const namesAt = (iid: string) => { const c = table.cards[iid], d = c ? table.defs[c.copyOf ?? c.defId] ?? table.defs[c.defId] : undefined; return d ? [d.name, ...(d.faces ?? []).map((f) => f.name)] : []; };
  const hidden = new Set<string>();
  for (const p of table.players) {
    for (const iid of [...p.zones.hand, ...p.zones.library]) for (const n of namesAt(iid)) if (n && n.length > 2 && text.includes(n)) hidden.add(n);
  }
  if (!hidden.size) return text;
  const open = new Set<string>((snap?.stack.items ?? []).map((i) => i.source.name));
  if (acting) for (const n of namesAt(acting)) open.add(n);
  for (const p of table.players) for (const z of ['battlefield', 'graveyard', 'exile', 'command'] as const) for (const iid of p.zones[z]) { if (table.cards[iid]?.faceDown) continue; for (const n of namesAt(iid)) open.add(n); }
  const secret = new Set([...hidden].filter((n) => !open.has(n)));
  if (!secret.size) return text;
  // Rules words ("a Swamp or Forest card", "basic Plains land card") and a public card's longer name ("Volcanic Island")
  // name no hidden card: they are said as they are. Masking them made nonsense of the question ("a a card or a card card")
  // and told everyone which of those cards somebody holds.
  const type = '(?:Plains|Island|Swamp|Mountain|Forest)';
  const rules = `${type}(?:(?:, or |, and |, | or | and )${type})*(?: lands?)? cards?|${type} lands?`;
  const names = [...secret, ...[...open].filter((n) => n && text.includes(n))].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // Whole words only ("Opt" is not in "Option"), the article before the name with it ("a Forest" is "a card").
  // (No lookbehind or \p{…} here: this runs on the phone's engine too.)
  const letter = (c: string | undefined) => !!c && c.toLowerCase() !== c.toUpperCase();
  return text.replace(new RegExp(`([Aa]n? )?(?:(${rules})|(${names.join('|')}))`, 'g'), (all: string, article: string | undefined, plain: string | undefined, name: string | undefined, at: number) => {
    // ("A card named X" is what the search asks for, not a card somebody has.)
    if (plain !== undefined || !secret.has(name!) || letter(text[at + all.length]) || /\bnamed $/.test(text.slice(0, at))) return all;
    if (!article) return letter(text[at - 1]) ? all : 'a card';
    // ("Plaza Forest": that "a" is the end of a word, not an article.)
    return letter(text[at - 1]) ? `${article}a card` : article[0] === 'A' ? 'A card' : 'a card';
  });
}

const kindsCache = new WeakMap<CardBehaviour, string[]>();
/** The trigger events a card's abilities listen for ('cast+copy' for "cast or copy"). */
function eventKinds(b: CardBehaviour): string[] {
  const hit = kindsCache.get(b);
  if (hit) return hit;
  const out = new Set<string>();
  const walk = (te: { on: string; events?: unknown[]; orCopy?: boolean }) => {
    out.add(te.on);
    if (te.on === 'cast' && te.orCopy) out.add('cast+copy');
    for (const sub of te.events ?? []) walk(sub as { on: string });
  };
  for (const f of b.faces) for (const a of f.abilities) if (a.kind === 'triggered') walk(a.event as { on: string });
  const kinds = [...out];
  kindsCache.set(b, kinds);
  return kinds;
}

/**
 * A condition the engine couldn't tell ("is it true that …?") was settled by a player's word: every player is told what
 * it was and what was said, so a wrong one can be put right. (The computer always says no: rules/ai/player.ts.)
 */
function unknownTold(table: TableState, seat: SeatId, q: Question | undefined, answer: Answer): string[] {
  if (q?.kind !== 'may' || q.ask?.key !== 'isItTrue' || typeof answer !== 'boolean') return [];
  const cond = q.ask.p?.cond, words = cond && typeof cond === 'object' && 'en' in cond ? String(cond.en) : 'its condition holds';
  return [`${q.ask.src ?? 'A card'}: the engine can't tell if ${words}. ${table.players[seat]?.name ?? 'Its controller'} said ${answer ? 'yes' : 'no, so it was taken as not so'}; if that is wrong, put it right by hand`];
}

/**
 * A step the resolver left to the players reads as an instruction: "<Card>: <what> — do it by hand"
 * (unless it already says so, or is only telling them what the engine did or what to check).
 */
export function asInstruction(note: string): string {
  if (/by hand|check|the engine |if you want|decides|\?$|more than one target|limits on|a different cost|it stays on the stack$|can't win the game \(|stays where it is \(400\.4a\)$|nothing is exchanged: |isn't cast: |searches only the top \d+ cards|can't search libraries|looked at the top (card|\d+ cards) and put nothing | and found (no|only \d+) | leaves the stack and returns to /i.test(note)) return note;
  return `${note} — do it by hand`;
}

/**
 * "Exile the top card of that player's library. You may cast it this turn" (Ragavan, Nashi): the table is told who
 * may play which card and until when. A card exiled face down is not named (406.3: only that player may look).
 */
export function mayPlayWords(table: TableState, r: Pick<Resolution, 'overlayEvents' | 'tableEvents'>, source: string): string[] {
  const facedown = new Set(r.tableEvents.flatMap((e) => (e.type === 'move' && (e as { faceDown?: boolean }).faceDown ? e.iids : [])));
  // The real duration of the permission (Dragonhawk: "until your next end step"); only one that never ends reads "for as long as it stays exiled".
  // ("Their" next turn only while no other player is named beside it: "until the end of Ana's next turn (Beto's cards)".)
  const until = (u: string, zone: string | undefined, whose: string | null) => (((u === 'rest_of_game' && zone === 'exile') || u === 'permanent' ? ' for as long as it stays exiled' : whose && !/^(?:end_of_turn|this_turn)$/.test(u) ? lastsNamed(u, whose, source) : lastsTheir(u, source)).trim());
  return r.overlayEvents.flatMap((e) => {
    if (e.type !== 'may_play' || e.grant.byHand) return [];
    const g = e.grant;
    const who = table.players[g.seat]?.name ?? 'The player';
    const named = g.iids.filter((x) => !facedown.has(x) && !table.cards[x]?.faceDown).map((x) => nameOfCard(table, x));
    const hidden = g.iids.length - named.length;
    const cards = [...named, ...(hidden ? [hidden === 1 ? 'the card exiled face down' : `${hidden} cards exiled face down`] : [])].join(', ');
    if (!cards) return [];
    // Whose cards they are, when not the player's own: each owner named, never the first one's name for all of them.
    const owners = [...new Set(g.iids.map((x) => table.cards[x]?.owner))];
    const whose = (o: number | undefined) => (o === g.seat ? 'their own' : `${table.players[o ?? -1]?.name ?? 'another player'}'s`);
    const from = owners.every((o) => o === undefined || o === g.seat) ? '' : owners.length === 1 ? ` (${whose(owners[0])} card${g.iids.length > 1 ? 's' : ''})` : ` (${owners.map(whose).join(' and ')} cards)`;
    if (g.with) return [`${source}: ${who} may ${g.mode === 'play' ? 'play' : 'cast'} ${g.limit === 1 ? 'one' : 'any'} of the cards exiled with it ${until(String(g.until), g.zone, null)} (${cards} now; one it exiles later counts too)`];
    const one = g.limit !== undefined && g.iids.length > 1 ? `one of ${cards}` : cards;
    return [`${source}: ${who} may ${g.mode === 'play' ? 'play' : 'cast'} ${one} ${until(String(g.until), g.zone, from ? who : null)}${from}${g.free ? ' without paying its mana cost' : ''}${g.lifeForCost ? ', paying life equal to its mana value instead of its mana cost' : ''}${g.cost ? ` for ${g.cost} instead of its mana cost` : ''}${g.extra ? `, for ${g.extra} more` : ''}${g.anyManaType ? `, with mana of any ${g.anyManaType === 'color' ? 'color' : 'type'}` : ''}${g.when !== undefined ? `, only if ${conditionWords(g.when)}` : ''}`];
  });
}

/** What the phone says when the engine gave up on a step. */
export const stuckWords = (what: string, /** A player chose to do it by hand: nothing got stuck. */ chosen = false) => (chosen ? `The rules engine is paused: ${what} is left to do by hand` : `The rules engine got stuck on ${what}: continue by hand`);
/** A question about attackers, blockers or damage that says why the answer before it wasn't allowed. */
export const refusedDeclaration = (p: Pending): p is Extract<Pending, { kind: 'combat' }> => p.kind === 'combat' && /^Not allowed: /.test(p.text);

/**
 * The engine got stuck (a loop it can't get out of, or a step far too long): nothing of the action
 * happens, the question being asked is dropped, and the engine stops proposing until a player
 * taps "Try the engine again" (`resume`). Moves by hand still go through, as they are.
 */
/**
 * The table events that put back what these did (601.2 / 734.1: a cast taken back), newest first; null when
 * one of them can't be put back by the engine (a card moved, a counter, a reveal).
 */
/** What waits under a question asked mid-action: that pending and its question (without the question there is nothing to choose: only skipping it, which stops the engine). */
function underneath(snap: RulesSnapshot, p: Extract<Pending, { kind: 'replay' }>): Pick<RulesSnapshot, 'pending' | 'private'> {
  if (!p.under) return { private: {} };
  const question = snap.private[String(p.under.seat)]?.under;
  return { pending: p.under, private: question ? { [String(p.under.seat)]: { question } } : {} };
}

/** Zones everyone sees: a card paid from one of them to another can be put back as it was. */
const OPEN_ZONES = new Set<ZoneId>(['battlefield', 'graveyard', 'exile']);

/** Cards sacrificed, exiled or changed as a cost, put back as they were (734.1); null when something hidden, or anything else, changed. */
function putBack(events: TableEvent[], before: TableState): TableEvent[] | null {
  let after = before;
  try { for (const e of events) if (e.type !== 'rules') after = apply(after, e); } catch { return null; }
  const cards: Extract<TableEvent, { type: 'put_back' }>['cards'] = [];
  const changed = new Set(Object.keys({ ...before.cards, ...after.cards }).filter((x) => before.cards[x] !== after.cards[x] && JSON.stringify(before.cards[x]) !== JSON.stringify(after.cards[x])));
  for (const [k, p] of before.players.entries()) {
    const now = after.players[k];
    const { zones: _z, life: _l, ...rest } = p, { zones: _nz, life: _nl, ...nowRest } = now;
    void _z; void _l; void _nz; void _nl;
    if (JSON.stringify(rest) !== JSON.stringify(nowRest)) return null;
    for (const z of Object.keys(p.zones) as ZoneId[]) {
      const was = p.zones[z], is = now.zones[z] ?? [];
      if (was.length === is.length && was.every((x, n) => x === is[n])) continue;
      if (!OPEN_ZONES.has(z)) return null;
      for (const x of [...was.filter((y) => !is.includes(y)), ...is.filter((y) => !was.includes(y))]) changed.add(x);
    }
  }
  for (const x of changed) {
    const card = before.cards[x], at = locate(before, x);
    // (Something made meanwhile, or a card that came from a hidden zone, or lies face down: not put back.)
    if (!card || !at || card.faceDown || !OPEN_ZONES.has(at.zone)) return null;
    cards.push({ card, seat: at.seat, zone: at.zone, at: before.players[at.seat].zones[at.zone].indexOf(x) });
  }
  const life = events.flatMap((e): TableEvent[] => (e.type === 'life' ? [{ type: 'life', seat: e.seat, delta: -e.delta }] : [])).reverse();
  return [...life, ...(cards.length ? [{ type: 'put_back' as const, seat: before.activeSeat, cards }] : [])];
}

function undoOf(events: TableEvent[], before: TableState): TableEvent[] | null {
  const out: TableEvent[] = [];
  const tapped = new Map<string, boolean>();
  for (const e of events) {
    if (e.type === 'rules' || e.type === 'hand_note') continue;
    if (e.type === 'life') { out.unshift({ type: 'life', seat: e.seat, delta: -e.delta }); continue; }
    if (e.type !== 'tap') return putBack(events, before);
    for (const iid of e.iids) {
      const was = tapped.get(iid) ?? before.cards[iid]?.tapped === true;
      if (was !== e.tapped) out.unshift({ type: 'tap', seat: e.seat, iids: [iid], tapped: was });
      tapped.set(iid, e.tapped);
    }
  }
  return out;
}

/** What was milled, by whose cards they are. */
function milledBy(milled: { seat: SeatId; name: string }[]): NonNullable<Question['shownBy']> {
  return [...new Set(milled.map((x) => x.seat))].map((seat) => ({ seat, how: 'milled' as const, names: milled.filter((x) => x.seat === seat).map((x) => x.name) }));
}

/** What a player does that can't be taken back once a question comes up in it: the game was only going on. */
const GOES_ON: RulesAction['kind'][] = ['pass', 'advance', 'answer', 'start', 'resume', 'resolve_all'];

/** `shownBy` of this step: under the same number as with the question that held it back, when it is the same cards. */
function shownNow(prior: RulesSnapshot, groups: ShownGroup[], shower?: SeatId): NonNullable<RulesSnapshot['shownBy']> {
  const was = prior.pending ? prior.shownBy : undefined, same = sameShown(was?.groups, groups);
  const doer = shower ?? (same ? was?.doer : undefined);
  return { n: same ? was!.n : (prior.shownBy?.n ?? 0) + 1, groups, ...(doer !== undefined ? { doer } : {}) };
}

/** The same by name, for the question. */
const shownNames = (table: TableState, groups: ShownGroup[]): NonNullable<Question['shownBy']> =>
  groups.map((g) => ({ seat: g.seat, how: g.how, names: g.iids.map((x) => nameOfCard(table, x)) }));

function stuckStep(table: TableState, prior: RulesSnapshot, action: RulesAction, what: string, /** The item on top of the stack as it gave up. */ top?: string): RulesStepResult {
  const { pending: _p, revealed: _r, shownBy: _s, ...rest } = prior;
  void _r; void _s;
  const words = stuckWords(what, action.kind === 'cancel');
  const on = jamOf(table, prior, action, top);
  // 603.3: what a payment, or a gift, inside the resolution given up on had set off did trigger: it goes on the stack once the engine goes on.
  const held = _p?.kind === 'resolve' ? _p.held ?? [] : [];
  const snap: RulesSnapshot = { ...rest, private: {}, ...(held.length ? { waiting: { triggered: [...(prior.waiting?.triggered ?? []), ...held], items: prior.waiting?.items ?? [] } } : {}), stuck: { what, action: action.kind, ...(on ? { on } : {}), ...(on && on === prior.jammed ? { again: true } : {}) }, notes: [...(prior.notes ?? []), words].slice(-MAX_NOTES), recent: [words] };
  return { events: [{ type: 'rules', seat: 'seat' in action ? action.seat : table.activeSeat, state: snap as unknown as NonNullable<TableState['rules']> }] };
}

/**
 * The computer has no move the engine takes, not even the plain one: the engine stops here and says so, and the player
 * has "Turn on" and the moves by hand. (Turning it on goes past the step at once: trying again would end the same way.)
 */
export function stopHere(table: TableState, seat: SeatId, what: string): TableEvent[] {
  const snap = snapshotOf(table);
  if (!snap) return [];
  const on = snap.stack.items.at(-1)?.id ?? `step:${table.turn}:${table.step}`;
  return stuckStep(table, { ...snap, jammed: on }, { kind: 'pass', seat }, what, snap.stack.items.at(-1)?.id).events;
}

/** What moving the game on got stuck on: an item of the stack ("s12"), or the step itself ("step:4:upkeep"). Null for what a player chose to do (a cast): they can just not do it. */
function jamOf(table: TableState, prior: RulesSnapshot, action: RulesAction, top?: string): string | null {
  if (!['pass', 'answer', 'advance', 'resolve_all', 'cancel'].includes(action.kind)) return null;
  // At a table game, skipping a question is no jam: anybody could skip "sacrifice a creature" twice and the spell would be gone.
  if (action.kind === 'cancel' && table.hiddenIds) return null;
  const items = prior.stack.items;
  if (items.length) return items.find((i) => i.id === top)?.id ?? items[items.length - 1].id;
  // (A question of a step the player skipped themselves is no jam: skipping two must not cost them their turn.)
  return table.step !== undefined && action.kind !== 'cancel' ? `step:${table.turn}:${table.step}` : null;
}

/**
 * A player who left while the engine was stopped (800.4a): the engine never saw them go, so priority could come back to
 * them and the table would wait for ever. They leave now, as the engine starts again.
 */
function leftWhileStuck(table: TableState, r: RulesStepResult, behaviourOf: BehaviourOf, rng: Rng): RulesStepResult {
  let events = r.events;
  for (const seat of snapshotOf(table)?.stack.seats ?? []) {
    if (!table.players[seat]?.lost) continue;
    const now = events.reduce(apply, table);
    if (gameEnded(now)) break;
    const reason = table.players[seat].lost!;
    const here = { ...now, players: now.players.map((p) => (p.seat === seat ? { ...p, lost: undefined } : p)) };
    const step = runStep(here, { kind: 'manual', seat, events: [{ type: 'player_lost', seat, reason }] }, behaviourOf, [], null, rng);
    const goes = step.events.filter((e) => !(e.type === 'player_lost' && e.seat === seat));
    try { goes.reduce(apply, now); events = [...events, ...goes]; } catch { /* below */ }
    // (The engine couldn't follow it: at least nobody waits for them.)
    const snap = snapshotOf(events.reduce(apply, table));
    if (!snap) continue;
    let stack = snap.stack.seats.includes(seat) ? applyStack(snap.stack, { type: 'player_left', seat }) : snap.stack;
    // Their own turn, every pass already in: the next player takes it on from here (800.4j), it has nobody else to.
    if (seat === table.activeSeat && !snap.pending && stack.priority === null && !stack.items.length) stack = applyStack(stack, { type: 'new_step', activeSeat: seat });
    if (stack !== snap.stack) events = [...events, { type: 'rules', seat, state: { ...snap, stack } as unknown as NonNullable<TableState['rules']> }];
  }
  return { ...r, events };
}

/**
 * "Try again": the engine runs from the table as it is now. Stuck twice on the same thing, it would be stuck on it
 * for ever (and in the computer's turn nobody could move the game on), so the second time that thing is left to the
 * players: the item leaves the stack (an instant or sorcery to the graveyard, a permanent onto the battlefield, as
 * they would by hand), or, stuck in a step with an empty stack, the next player's turn begins.
 */
function resumeStep(table: TableState, current: RulesSnapshot, seat: SeatId): RulesStepResult {
  const { stuck, jammed: _j, ...rest } = current;
  void _j;
  const events: TableEvent[] = [];
  const recent: string[] = [];
  let stack = rest.stack;
  let active = table.activeSeat;
  const left = stuck?.again ? stuck.on : undefined;
  const item = left ? stack.items.find((i) => i.id === left) : undefined;
  if (item) {
    stack = applyStack(stack, { type: 'fix_remove', own: true, seat, id: item.id, reason: "the engine can't resolve it" });
    const iid = item.kind === 'spell' && !item.copy ? item.source.iid : null;
    const at = iid ? table.players.flatMap((p) => Object.entries(p.zones).filter(([, ids]) => ids.includes(iid)).map(([z]) => z))[0] : undefined;
    // (Moved by hand while the engine was stopped, countered into exile or the like: it stays where they put it.)
    if (iid && at && at !== 'battlefield' && at !== 'graveyard' && (!item.cast?.from || item.cast.from === at)) {
      const def = table.defs[table.cards[iid].defId];
      const front = (castPart(def, item.cast)?.typeLine ?? cardFront(def).typeLine).split(' — ')[0];
      events.push({ type: 'move', seat: item.controller, iids: [iid], ...(item.cast?.faceDown
        ? { to: 'battlefield', faceDown: true } // 708.4: cast face down, it stays face down
        : { to: /\b(Instant|Sorcery)\b/.test(front) ? 'graveyard' : 'battlefield' }), resolved: true });
    }
    recent.push(`${item.text}: the engine can't work it out, so it left the stack — do it by hand`);
  } else if (left?.startsWith('step:') && left === `step:${table.turn}:${table.step}`) {
    const seats = liveSeats(table);
    active = seats[(seats.indexOf(table.activeSeat) + 1) % seats.length] ?? table.activeSeat;
    events.push({ type: 'next_turn', seat: active });
    recent.push(`The engine can't get past this step, so ${table.players[active]?.name ?? 'the next player'}'s turn begins — do by hand what was missed`);
  }
  // The turn moved on by hand meanwhile (or just now): priority is the active player's (117.3a), not whoever had it when the engine stopped.
  // What ends with a turn ended with it: the combat (511.3), "until end of turn" (514.2); and the new one began (302.6).
  let overlay = rest.overlay;
  if (stack.activeSeat !== active) {
    const turn = table.turn + (active !== table.activeSeat ? 1 : 0);
    const over: OverlayEvent[] = [{ type: 'end_combat' }, { type: 'cleanup', seat: stack.activeSeat, turn: turn - 1 }, { type: 'turn_started', seat: active, turn }];
    overlay = over.reduce(applyOverlay, overlay);
    stack = stack.items.length ? { ...stack, activeSeat: active } : applyStack(stack, { type: 'new_step', activeSeat: active });
  }
  const snap: RulesSnapshot = { ...rest, stack, overlay, ...(stuck?.on && !recent.length ? { jammed: stuck.on } : {}), ...(recent.length ? { notes: [...(rest.notes ?? []), ...recent].slice(-MAX_NOTES) } : {}), recent };
  return { events: [...events, { type: 'rules', seat, state: snap as unknown as NonNullable<TableState['rules']> }] };
}

// Manual moves: applied as they are, then the engine settles what follows.
declare module './live' {}
Live.prototype.settleManual = function settleManual(this: Live, events: TableEvent[]) {
  // (A move made by hand is the players' own: 303.4g doesn't hold an Aura back, 704.5m still looks at it.)
  this.settleByHand(events, [], manualLine(this.table, events));
};
// The "By hand" sheets (rules/engine/byHand.ts): table events and changes beside the table, settled like a move made by hand.
Live.prototype.settleByHand = function settleByHand(this: Live, events: TableEvent[], overlay: OverlayEvent[], line?: HandLine) {
  const me = this as unknown as { settleWith: (e: TableEvent[], o: OverlayEvent[]) => void; byHand?: boolean; handLine?: typeof line };
  me.byHand = true;
  me.handLine = line;
  try { me.settleWith(events, overlay); } finally { me.byHand = false; me.handLine = undefined; }
};
interface Live { settleManual(events: TableEvent[]): void; settleByHand(events: TableEvent[], overlay: OverlayEvent[], line?: HandLine): void }

/** The spell items on the stack whose cards are `iid` (for marking the card in hand). */
export function onStack(table: TableState): Set<string> {
  const snap = snapshotOf(table);
  return new Set((snap?.stack.items ?? []).flatMap((i) => (i.source.iid ? [i.source.iid] : [])));
}

export { applyOverlay };

// ─── Seats on a phone (Phase 2 shows the phone's own seat as seat 0) ──────────

const swapSeat = (s: SeatId, a: SeatId, b: SeatId) => (s === a ? b : s === b ? a : s);
const swapTargets = (t: Record<string, Target[]>, a: SeatId, b: SeatId) =>
  Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.map((x) => ('seat' in x ? { seat: swapSeat(x.seat, a, b) } : x))]));
const swapPlayerIds = (ids: unknown, a: SeatId, b: SeatId) =>
  Array.isArray(ids) ? ids.map((x) => (typeof x === 'string' && /^p\d+$/.test(x) ? `p${swapSeat(Number(x.slice(1)), a, b)}` : x)) : ids;

/**
 * The snapshot with two seats swapped, for showing it. The phone doesn't run the engine, but it
 * draws from the overlay and works out what may be done from it (lands left, "activate only if you lost life this
 * turn", cost reductions): every part of it kept by seat is swapped (swapOverlaySeats).
 */
export function swapSnapshotSeats(snap: RulesSnapshot, a: SeatId, b: SeatId): RulesSnapshot {
  if (a === b) return snap;
  const sw = (s: SeatId) => swapSeat(s, a, b);
  const item = <T extends { controller: SeatId; targets: Record<string, Target[]> }>(i: T): T => ({ ...i, controller: sw(i.controller), targets: swapTargets(i.targets, a, b) });
  const stack = snap.stack;
  const one = (x: Question): Question => {
    const qq = { ...x, seat: sw(x.seat), ...(x.shownBy ? { shownBy: x.shownBy.map((g) => ({ ...g, seat: sw(g.seat) })) } : {}) } as Question;
    return qq.kind === 'choose_objects' ? { ...qq, among: swapPlayerIds(qq.among, a, b) as string[] } : qq;
  };
  const pending = (p: Pending): Pending => ({
    ...p, seat: sw(p.seat),
    ...(p.kind === 'replay' && p.under ? { under: pending(p.under) } : {}),
    ...(p.kind === 'combat' && p.attackers ? { attackers: p.attackers.map((x) => ({ ...x, defender: sw(x.defender) })) } : {}),
  } as Pending);
  const q = (x: { question?: Question; under?: Question }) => ({ ...(x.question ? { question: one(x.question) } : {}), ...(x.under ? { under: one(x.under) } : {}) });
  return {
    ...snap,
    stack: {
      ...stack,
      items: stack.items.map(item), pendingTriggers: stack.pendingTriggers.map(item),
      history: stack.history.map((h) => ({ ...h, item: item(h.item), by: h.by === 'engine' ? h.by : sw(h.by) })),
      mustOrder: stack.mustOrder.map(sw), priority: stack.priority === null ? null : sw(stack.priority), ...(stack.actor !== undefined ? { actor: sw(stack.actor) } : {}),
      passed: stack.passed.map(sw), activeSeat: sw(stack.activeSeat), seats: stack.seats.map(sw),
    },
    ...(snap.pending ? { pending: pending(snap.pending) } : {}),
    private: Object.fromEntries(Object.entries(snap.private).map(([k, v]) => [String(sw(Number(k))), q(v)])),
    casts: Object.fromEntries(Object.entries(snap.casts).map(([k, v]) => [String(sw(Number(k))), v])),
    ...(snap.pool ? { pool: Object.fromEntries(Object.entries(snap.pool).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
    ...(snap.snow ? { snow: Object.fromEntries(Object.entries(snap.snow).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
    ...(snap.tied ? { tied: Object.fromEntries(Object.entries(snap.tied).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
    ...(snap.revealed ? { revealed: { ...snap.revealed, seat: sw(snap.revealed.seat) } } : {}),
    ...(snap.shownBy ? { shownBy: { ...snap.shownBy, groups: snap.shownBy.groups.map((g) => ({ ...g, seat: sw(g.seat), by: sw(g.by) })), ...(snap.shownBy.doer !== undefined ? { doer: sw(snap.shownBy.doer) } : {}) } } : {}),
    ...(snap.firstRoll ? { firstRoll: { seat: sw(snap.firstRoll.seat), rounds: snap.firstRoll.rounds.map((r) => r.map(([s, n]): [SeatId, number] => [sw(s), n])) } } : {}),
    ...(snap.topRevealed ? { topRevealed: snap.topRevealed.map(sw) } : {}),
    ...(snap.lookTop ? { lookTop: snap.lookTop.map(sw) } : {}),
    ...(snap.handsShown ? { handsShown: snap.handsShown.map((h) => ({ seat: sw(h.seat), to: h.to.map(sw) })) } : {}),
    // Who holds priority, passes one at a time, just acted, and each seat's pass setting: a phone reads its own
    // as seat 0 (before, a guest's phone showed the host's pass setting and raised hand as its own).
    ...(snap.holds ? { holds: snap.holds.map(sw) } : {}),
    ...(snap.holdAll ? { holdAll: snap.holdAll.map(sw) } : {}),
    ...(snap.holdCould ? { holdCould: snap.holdCould.map(sw) } : {}),
    ...(snap.holdEnd ? { holdEnd: Object.fromEntries(Object.entries(snap.holdEnd).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
    ...(snap.endStop ? { endStop: snap.endStop.map(sw) } : {}),
    ...(snap.skipAsks ? { skipAsks: snap.skipAsks.map(sw) } : {}),
    ...(snap.skipAsksNext ? { skipAsksNext: snap.skipAsksNext.map(sw) } : {}),
    ...(snap.handStop !== undefined ? { handStop: sw(snap.handStop) } : {}),
    ...(snap.awayPass ? { awayPass: Object.fromEntries(Object.entries(snap.awayPass).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
    ...(snap.stopAfter ? { stopAfter: snap.stopAfter.map(sw) } : {}),
    ...(snap.justActed !== undefined ? { justActed: sw(snap.justActed) } : {}),
    ...(snap.letGo ? { letGo: { ...snap.letGo, seats: Object.fromEntries(Object.entries(snap.letGo.seats).map(([k, v]) => [String(sw(Number(k))), v])) } } : {}),
    ...(snap.passLevel ? { passLevel: Object.fromEntries(Object.entries(snap.passLevel).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
    ...(snap.keptMana ? { keptMana: Object.fromEntries(Object.entries(snap.keptMana).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
    overlay: swapOverlaySeats(snap.overlay, sw),
  };
}

/** A turn's memory with two seats swapped: every seat an event names, and the players of the objects in it. */
function swapMemory(m: TurnMemory, sw: (s: SeatId) => SeatId): TurnMemory {
  const seat = (v: unknown) => (typeof v === 'number' ? sw(v) : v);
  const obj = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(obj);
    if (!v || typeof v !== 'object' || !('controller' in v)) return v; // (saddled by: ids; targeted by: a word)
    const o = v as ObjInfo;
    return { ...o, controller: sw(o.controller), ...(o.owner !== undefined ? { owner: sw(o.owner) } : {}), ...(o.attackingSeat !== undefined ? { attackingSeat: sw(o.attackingSeat) } : {}),
      ...(o.targets ? { targets: o.targets.map((t) => ({ ...t, ...(t.seat !== undefined ? { seat: sw(t.seat) } : {}), ...(t.obj ? { obj: obj(t.obj) as ObjInfo } : {}) })) } : {}) };
  };
  const event = (e: GameEvent): GameEvent => {
    const out: Record<string, unknown> = { ...e };
    for (const k of ['seat', 'toSeat', 'activeSeat', 'bySeat', 'defender', 'of']) if (k in out) out[k] = seat(out[k]);
    for (const k of ['defenders', 'players']) if (Array.isArray(out[k])) out[k] = (out[k] as unknown[]).map(seat);
    for (const k of ['obj', 'source', 'attacker', 'toObj']) if (k in out) out[k] = obj(out[k]);
    if ('by' in out) out.by = typeof out.by === 'number' ? sw(out.by) : obj(out.by);
    return out as unknown as GameEvent;
  };
  return {
    ...m, events: m.events.map(event), ...(m.last ? { last: { ...m.last, events: m.last.events.map(event) } } : {}),
    ...(m.attackedLast ? { attackedLast: Object.fromEntries(Object.entries(m.attackedLast).map(([k, v]) => [String(sw(Number(k))), v.map(sw)])) } : {}),
  };
}

/** 700.17: a player "faces a dilemma" as they choose one or more modes for a spell or ability. */
const faceDilemma = (seat: SeatId): GameEvent => ({ kind: 'keyword_action', seat, name: 'face a dilemma' });

function swapOverlaySeats(o: RulesOverlay, sw: (s: SeatId) => SeatId): RulesOverlay {
  const bySeat = <V,>(r: Record<string, V>): Record<string, V> => Object.fromEntries(Object.entries(r).map(([k, v]) => [String(sw(Number(k))), v]));
  const to = (t: { seat: SeatId } | { iid: string }) => ('seat' in t ? { seat: sw(t.seat) } : t);
  const combat = (c: CombatState): CombatState => ({
    ...c, attackingSeat: sw(c.attackingSeat), attackers: c.attackers.map((a) => ({ ...a, defender: sw(a.defender) })),
    ...(c.dealt ? { dealt: c.dealt.map((d) => ({ ...d, to: to(d.to) })) } : {}),
    ...(c.fought ? { fought: c.fought.map((a) => ({ ...a, defender: sw(a.defender) })) } : {}),
  });
  return {
    ...o,
    ...(o.combat ? { combat: combat(o.combat) } : {}),
    ...(o.lastCombat ? { lastCombat: combat(o.lastCombat) } : {}),
    ...(o.attackedIn ? { attackedIn: Object.fromEntries(Object.entries(bySeat(o.attackedIn)).map(([k, c]) => [k, combat(c)])) } : {}),
    // When each player's turn began (summoning sickness, 302.6), by seat.
    ...(o.turnStarts ? { turnStarts: bySeat(o.turnStarts) } : {}),
    ...(o.turnStartsBefore ? { turnStartsBefore: bySeat(o.turnStartsBefore) } : {}),
    // What the phone shows or offers by seat: "you may play it" grants, effects on players, skipped steps,
    // the city's blessing, extra turns, who hurt whom, and who an effect gives control to.
    ...(o.mayPlay ? { mayPlay: o.mayPlay.map((m) => ({ ...m, seat: sw(m.seat), ...(m.by !== undefined ? { by: sw(m.by) } : {}) })) } : {}),
    ...(o.mayPlaySpent ? { mayPlaySpent: o.mayPlaySpent.map((m) => ({ ...m, seat: sw(m.seat), ...(m.by !== undefined ? { by: sw(m.by) } : {}) })) } : {}),
    ...(o.playerEffects ? { playerEffects: o.playerEffects.map((e) => ({ ...e, seat: sw(e.seat), ...(e.by !== undefined ? { by: sw(e.by) } : {}),
      // "Must attack that player this turn if able" (508.1d): the player it names.
      ...(e.rule?.kind === 'must' && typeof e.rule.whom === 'object' ? { rule: { ...e.rule, whom: { seat: sw(e.rule.whom.seat) } } } : {}) })) } : {}),
    // Who made the rules of this combat, or of an extra one.
    ...(o.combatOnly?.by !== undefined ? { combatOnly: { ...o.combatOnly, by: sw(o.combatOnly.by) } } : {}),
    ...(o.extraCombatOnly ? { extraCombatOnly: o.extraCombatOnly.map((x) => (x?.by !== undefined ? { ...x, by: sw(x.by) } : x)) } : {}),
    ...(o.extraPhases ? { extraPhases: o.extraPhases.map((x) => (x.only?.by !== undefined ? { ...x, only: { ...x.only, by: sw(x.only.by) } } : x)) } : {}),
    ...(o.skips ? { skips: o.skips.map((s) => ({ ...s, seat: sw(s.seat) })) } : {}),
    ...(o.cityBlessing ? { cityBlessing: bySeat(o.cityBlessing) } : {}),
    ...(o.ringTempted ? { ringTempted: bySeat(o.ringTempted) } : {}),
    ...(o.extraTurns ? { extraTurns: o.extraTurns.map(sw) } : {}),
    ...(o.orderFrom !== undefined ? { orderFrom: sw(o.orderFrom) } : {}),
    // What happened this turn ("lost 3 life", lands played, "if you gained life"), and what is coming up later: whose it is.
    ...(o.memory ? { memory: swapMemory(o.memory, sw) } : {}),
    ...(o.delayed ? { delayed: o.delayed.map((d) => ({ ...d, controller: sw(d.controller), ...(d.player !== undefined ? { player: sw(d.player) } : {}) })) } : {}),
    ...(o.unspent ? { unspent: bySeat(o.unspent) } : {}),
    ...(o.orderChoice ? { orderChoice: Object.fromEntries(Object.entries(o.orderChoice).map(([k, v]) => [k.replace(/\|(-?\d+)$/, (_m, s: string) => `|${sw(Number(s))}`), v])) } : {}),
    ...(o.hurtBy ? { hurtBy: Object.fromEntries(Object.entries(o.hurtBy).map(([k, v]) => [String(sw(Number(k))), sw(v)])) as Record<SeatId, SeatId> } : {}),
    ...(o.baseController ? { baseController: Object.fromEntries(Object.entries(o.baseController).map(([k, v]) => [k, sw(v)])) } : {}),
    ...(o.effects ? { effects: o.effects.map((e) => ({
      ...e, ...(e.by !== undefined ? { by: sw(e.by) } : {}),
      ...(e.kind === 'control' ? { controller: sw(e.controller) } : {}),
      ...(e.kind === 'prevent' && e.toSeat !== undefined ? { toSeat: sw(e.toSeat) } : {}),
    }) as typeof e) } : {}),
  };
}

/** A rules action with two seats swapped (a phone sends its seat-0 actions in the server's numbering). */
export function swapActionSeats(action: RulesAction, a: SeatId, b: SeatId): RulesAction {
  if (a === b) return action;
  const sw = (s: SeatId) => swapSeat(s, a, b);
  const ev = (e: TableEvent): TableEvent => {
    const s = e.seat === a ? b : e.seat === b ? a : e.seat;
    return s === e.seat ? e : { ...e, seat: s };
  };
  switch (action.kind) {
    case 'start': case 'stop': return action;
    case 'manual': return { ...action, seat: sw(action.seat), events: action.events.map(ev) };
    case 'cast': return { ...action, seat: sw(action.seat), ...(action.targets ? { targets: swapTargets(action.targets, a, b) } : {}) };
    case 'activate': return { ...action, seat: sw(action.seat), ...(action.targets ? { targets: swapTargets(action.targets, a, b) } : {}) };
    case 'pass': case 'hold': case 'hold_end': case 'ask_setting': case 'pass_level': return { ...action, seat: sw(action.seat) };
    case 'answer': return { ...action, seat: sw(action.seat), answer: swapPlayerIds(action.answer, a, b) as Answer };
    case 'advance': return { ...action, seat: sw(action.seat), ...(action.attackers ? { attackers: action.attackers.map((x) => ({ ...x, defender: sw(x.defender) })) } : {}) };
    case 'fix': {
      const e = action.event;
      // The seats a fix names besides its maker: a new controller, who gets priority, players targeted.
      const more = e.type === 'fix_controller' ? { controller: sw(e.controller) } : e.type === 'fix_priority' ? { to: sw(e.to) } : e.type === 'fix_targets' ? { targets: swapTargets(e.targets, a, b) } : {};
      return { ...action, seat: sw(action.seat), event: { ...e, ...('seat' in e ? { seat: sw(e.seat) } : {}), ...more } as StackEvent };
    }
    case 'by_hand': {
      const ed = action.edit;
      const edit: HandEdit | undefined = !ed ? undefined
        : ed.what === 'control' ? { ...ed, to: sw(ed.to) }
        : ed.what === 'extra_turn' || ed.what === 'skip' || ed.what === 'city_blessing' || ed.what === 'ring_tempted' ? { ...ed, who: sw(ed.who) }
        : ed.what === 'forget_order' ? { ...ed, key: ed.key.replace(/\|(-?\d+)$/, (_m, s: string) => `|${sw(Number(s))}`) }
        : ed;
      // A player chosen for a card ("choose an opponent") is a seat number too.
      const evs = action.events?.map((e) => {
        const x = swapEventSeats(e, a, b);
        return x.type === 'choose' && (x.key === 'player' || x.key === 'opponent') && x.value !== null && /^\d+$/.test(x.value) ? { ...x, value: String(sw(Number(x.value))) } : x;
      });
      return { ...action, seat: sw(action.seat), ...(evs ? { events: evs } : {}), ...(edit ? { edit } : {}) };
    }
    case 'play_land': case 'cancel': case 'put_ability': case 'activate_many': case 'resume': case 'resolve_all': case 'turn_face_up': case 'unlock': case 'modify': case 'let_play': return { ...action, seat: sw(action.seat) };
    case 'exile_top': return { ...action, seat: sw(action.seat), from: sw(action.from) };
    case 'act_for': return { ...action, seat: sw(action.seat), for: sw(action.for) };
  }
}

/** "X can't be 0" in the card's words (Lair of the Hydra, Stonecoil Serpent's kin). */
export function xCantBeZero(def: { oracleText?: string | null; faces?: { oracleText?: string | null }[] | null } | undefined): boolean {
  return /\bX can(?:'|’)t be 0\b/i.test([def?.oracleText ?? '', ...(def?.faces ?? []).map((f) => f.oracleText ?? '')].join('\n'));
}
