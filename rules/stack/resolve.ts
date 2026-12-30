/**
 * Turning a stack item into what actually happens at the table.
 *
 *   targetSlots(effects)       which choices an item needs ("t0: target creature")
 *   stackItemFrom(...)         a StackItem from a card's behaviour record
 *   resolveItem(table, item)   the events its effects produce, after re-checking
 *                              targets (608.2b), plus anything left for players to do by hand
 *
 * Pure: reads `TableState` (and the rules overlay), returns events. Nothing is applied here.
 *
 * Choices made while resolving ("unless that player pays", "you may", scry,
 * "sacrifice a creature") are questions. Pass `answers` and the resolver
 * consumes them in order; when it needs one more, it stops with
 * `outcome: 'needs_answer'` and the question, and the caller asks the player
 * and resolves again with the longer list. Same answers, same result, so the
 * answers are what goes in the game log. Without `answers` at all, every
 * choice becomes a manual step instead.
 *
 * Rule of the house: anything we can't do exactly goes to `manual`, with a
 * plain-language instruction, never a guess.
 */
import { toYou, whoseName } from './secondPerson';
import { chosenOne, thatOne } from './thatOne';
import { attackedSeat, isBattle } from '../engine/battles';
import { preparedHost } from '../engine/prepared';
import type { SpendAsk } from '../engine/manaLeft';
import { watch } from './watch';
import { announcedShares } from './division';
import { enoughOf, inTurnOrder, isPooled, othersSaid, pickCounters, saidOf, turnRank, type Told } from './choices';
import { CREATURE_TYPES } from '../data/creatureTypes';
import { FACE_DOWN_PART, cardFront, castForms, castPart, defManaValue, halvesOf, isModalDfc, landForms, namesOf, ownManaCost, ownName, ownTypeLine, partInfo } from '../engine/halves';
import { hexproofFrom } from '../engine/keywordAbilities';
import { customTokenDef } from '@/game/actions';
import { apply as applyEvent } from '@/game/core';
import { FACE_DOWN_COPY_DEF, faceDownTypeLine, publicName } from '@/game/faceDown';
import type { CardDef, CastInfo, SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import type { Ability, Amount, CardBehaviour, Comparison, Condition, Cost, CopyExceptions, Effect, ObjectSpec, Who, Zone } from '../behaviour/types';
import { currentPT, GOLDFISH, lastsWithSource, turnMeta, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import { isSpent } from '../state/delayed';
import { withReturned, type NewItem, type StackEvent, type StackItem, type StackItemKind, type Target, type TriggerContext } from './stack';
import { memoryFor, type GameEvent, type Triggered } from './triggers';
import { compare as compareNums, creatureTypes, defIdOf, fitsObject, hasType, lastSize, objInfo, singly, statOf, type ObjInfo } from '../engine/objects';
import { cameBack, returnsNow } from '../engine/atOnce';
import { evalAmount, evalCondition, withKnownAmounts } from '../engine/conditions';
import { searchCandidates } from '../engine/search';
import { predefinedTokenDef, tokenTypeLine } from '../engine/tokens';
import { drawQuestion, insteadEvents, revealTo, type DrawInstead } from '../engine/drawInstead';
import { keywordAction } from '../engine/keywordActions';
import type { TurnMemory } from './triggers';
import { lastsWords } from './durations';
import { amountWords, conditionWords, cardWords, effectsWords, effectWords, optionWords, specWords } from './words';
import { askKey, colourAsk, costsParam, doing, type Ask, type AskData, type EffectsParam, type ShownHow, thingsOf, verbAsk, word } from './ask';
import { BUDGET, EngineStuck, tick } from '../engine/budget';
import { canPayRest as canPayParts, energyOf, isEnergy } from '../engine/payable';
import { follows, givesOf, type Frame } from './follows';
import { asksAnyway, skipped } from '../engine/asks';
import { exiledAnywhere, offStackRule } from '../engine/altCosts';
import { AGE, mark, PART, startsEvent, STEP, unmark, verbOf, verbsIn } from './parts';
import { excessDamage, lifelinkGain } from '../engine/excess';
import { shieldCounters, type ShieldCounters } from '../engine/shieldCounters';
import { permanentUntargetable, sourceOf, type QualitySource } from '../engine/protection';
import { mergeCopyExceptions } from '../engine/copyExceptions';
import { asItLeft, howCast, chosenOf, hostOf, lastKnown, objectKey, onceKey, seqOf, sourceWas, whatLeft, type LastKnown } from '../state/lastKnown';

// ─── Target slots ─────────────────────────────────────────────────────────────

export interface TargetSlot {
  slot: string;
  effectIndex: number;
  kind: 'object' | 'player' | 'any';
  spec?: ObjectSpec;
  min: number;
  max: number;
  /** "Another target" that has to differ from the targets before it only, not from the source (115.3). */
  otherThanTargets?: true;
}

/** Quantifiers of an object picked as the item resolves, and the instructions that put what they pick somewhere: "it" is that object afterwards (608.2c). */
const PICKED = new Set(['a', 'another', 'chosen', 'up_to', 'any_number', 'one_or_more']);
const PUTS = new Set(['move', 'return_from_graveyard', 'exile', 'bounce', 'destroy', 'choose']);
/** The parts of an instruction that are instructions of their own, or another ability's words. */
const NOT_ITS_OWN = new Set(['effects', 'then', 'else', 'ifDo', 'ifNot', 'options', 'modes', 'abilities', 'event']);
const thatSpecsCache = new WeakMap<Effect, ObjectSpec[]>();
/** Every "it / that creature / that card" an instruction itself speaks of (a "you may": the first thing it offers too). */
function thatSpecs(e: Effect): ObjectSpec[] {
  let out = thatSpecsCache.get(e);
  if (out) return out;
  out = [];
  const found = out;
  const look = (x: unknown): void => {
    if (Array.isArray(x)) { x.forEach(look); return; }
    if (!x || typeof x !== 'object') return;
    if ((x as ObjectSpec).quantifier === 'that') found.push(x as ObjectSpec);
    for (const [k, v] of Object.entries(x)) if (!NOT_ITS_OWN.has(k)) look(v);
  };
  look(e);
  if (e.kind === 'may' && e.effects.length) look(e.effects[0]);
  thatSpecsCache.set(e, out);
  return out;
}
const TARGETED_OBJECT = new Set(['target', 'up_to_target', 'another_target', 'any_number_target', 'up_to_another_target']);
/** An effect that acts on, or counts, "that" object. */
const SAYS_THAT = /"quantifier":"(?:that|one_of_those)"|"its_(?:controller|owner)"/;
/** Words of an instruction left by hand that single out an object: what "it" means after them is that object. */
const NAMES_OBJECT = /\b(?:target|choose|chosen|exile|reveal|return|create|copy|search|look at|put|mill|discard|sacrifice|gain control|separate|pile)/i;
type WhoLike = Who | 'any_target' | 'target_player_or_planeswalker';

/** 701.66a: "Earthbend N" targets a land you control, whether or not the record spells it out. */
export const EARTHBEND_TARGET: ObjectSpec = { quantifier: 'target', types: ['land'], controller: 'you' };

/** "Choose a number, then exile cards from your graveyard with total mana value that number or more": collect evidence X (701.59a). */
function collectsEvidence(effects: Effect[]): boolean {
  const flat = (list: Effect[]): Effect[] => list.flatMap((x) => [x, ...(x.kind === 'may' ? flat(x.effects) : x.kind === 'if' ? flat([...x.then, ...(x.else ?? [])]) : [])]);
  const all = flat(effects);
  return all.some((x) => x.kind === 'choose' && x.choice === 'number') && all.some((x) => x.kind === 'exile' && x.what.zone === 'graveyard' && x.what.totalManaValue?.op === '>=' && JSON.stringify(x.what.totalManaValue.value) === JSON.stringify({ ref: 'number_chosen' }));
}

/**
 * "Put onto the battlefield" + "a creature card": "put a creature card onto the battlefield" (the object before where
 * it goes). A verb with "{}" says itself where the object goes ("return {} to its owner's hand").
 */
function verbWith(verb: string, what: string, many = false): string {
  if (verb.includes('{}')) return (many ? verb.replace("its owner's", "their owners'") : verb).replace('{}', () => what);
  const m = /^put ((?:onto|into|on) [^:]*)$/.exec(verb);
  return m ? `put ${what} ${m[1]}` : `${verb} ${what}`;
}

/** What choosing an object for this effect does to it, for the question that asks for it ("return {} to its owner's hand"). */
function choiceVerb(e: Effect | null, spec: ObjectSpec): string {
  switch (e?.kind) {
    case 'bounce': return e.to === 'hand' ? "return {} to its owner's hand" : `put {} on ${e.to === 'library_top' ? 'top' : 'the bottom'} of its owner's library`;
    // (A card in another player's hand: which one is all there is to choose.)
    case 'exile': return spec.controller === 'that_player' ? 'choose' : 'exile {}';
    case 'destroy': case 'untap': case 'transform': return `${e.kind} {}`;
    case 'gain_control': return `gain control of {}${lastsWords(e.duration)}`;
    case 'phase_out': return 'phase out {}';
    case 'join_attack': return '{} joins the attack';
    case 'add_counters': return `${effectWords({ ...e, what: { quantifier: 'that' } }).replace(/ on it\b.*$/, '')} on {}`;
    case 'keyword_action': return `${e.name.replace(/_/g, ' ')} {}`;
    default: return 'choose';
  }
}

/** Where the cards nobody took go, for a question that decides which those are. */
const REST_GOES: Record<string, string> = { graveyard: 'goes to the graveyard', exile: 'goes to exile', hand: 'goes to your hand', shuffle: 'is shuffled into the library', bottom_random: 'goes on the bottom of the library in a random order', bottom_any_order: 'goes on the bottom of the library' };
/** Quantifiers whose objects are chosen as the effect happens, by a question. */
const CHOSEN_NOW = new Set(['a', 'another', 'chosen', 'up_to', 'any_number', 'one_or_more']);

/**
 * What an instruction left to the players targets, by its words: the target is chosen as the spell or ability goes on
 * the stack whoever carries the instruction out (115.1, 601.2c, 602.2b). An adjective this doesn't know leaves the
 * choice wider than the words, which stand in the question.
 */
const LEFT_OBJECT = /\btarget (?:[\w'-]+ ){0,3}?(creature|artifact|enchantment|land|planeswalker|permanent)\b/i;
function leftTarget(text: string): ObjectSpec | null {
  const m = LEFT_OBJECT.exec(text);
  if (!m || /\btarget (?:player|opponent)/i.test(text)) return null;
  const type = m[1].toLowerCase();
  return { quantifier: 'target', count: 1, ...(type === 'permanent' ? { noun: 'permanent' } : { types: [type] }) } as ObjectSpec;
}

function objectOf(e: Effect): ObjectSpec | null {
  if (e.kind === 'unparsed') return leftTarget(e.text);
  if (e.kind === 'keyword_action' && e.name.toLowerCase() === 'earthbend' && !e.what) return EARTHBEND_TARGET;
  // "Create a token that's a copy of target creature" (Kiki-Jiki): the target is the copied object.
  if (e.kind === 'create_token' && e.token.copyOf) return e.token.copyOf;
  // Equip, "attach it to target creature": the target is where it goes.
  if (e.kind === 'attach' && e.player) return null;
  if (e.kind === 'attach' && TARGETED_OBJECT.has(e.to.quantifier)) return e.to;
  // "This becomes a copy of target creature": the target is what gets copied.
  if (e.kind === 'becomes' && e.copyOf && TARGETED_OBJECT.has(e.copyOf.quantifier) && !TARGETED_OBJECT.has(e.what.quantifier)) return e.copyOf;
  // "Choose target creature you control. Destroy all creatures with power less than that creature's power": the
  // target is inside the number the filter compares with.
  if ('what' in e && e.what && typeof e.what === 'object' && !TARGETED_OBJECT.has((e.what as ObjectSpec).quantifier)) {
    const v = (e.what as ObjectSpec).stat?.value;
    if (v && typeof v === 'object' && 'stat' in v && 'of' in v && TARGETED_OBJECT.has(v.of.quantifier)) return v.of;
  }
  if ('what' in e && e.what && typeof e.what === 'object') return e.what as ObjectSpec;
  if (e.kind === 'damage' && typeof e.to === 'object' && (TARGETED_OBJECT.has(e.to.quantifier) || !(e.source && TARGETED_OBJECT.has(e.source.quantifier)))) return e.to;
  // "Target creature you control deals damage equal to its power to …" (Chandra's Ignition): the target is the source.
  if (e.kind === 'damage' && e.source && TARGETED_OBJECT.has(e.source.quantifier)) return e.source;
  // "Target creature can't block this turn": the object the one-shot rule is about.
  if (e.kind === 'rule' && 'what' in e.rule && e.rule.what && typeof e.rule.what === 'object') return e.rule.what as ObjectSpec;
  // "Double target creature's power" (Bulk Up): the doubled object.
  if (e.kind === 'double' && typeof e.of === 'object') return e.of;
  if (e.kind === 'fight') return TARGETED_OBJECT.has(e.a.quantifier) ? e.a : e.b;
  // "Prevent the next 3 damage that would be dealt to target creature" / "… that target creature would deal": the target is chosen as it's cast (601.2c).
  if (e.kind === 'prevent_damage') return e.to && typeof e.to === 'object' && TARGETED_OBJECT.has(e.to.quantifier) ? e.to : e.from && TARGETED_OBJECT.has(e.from.quantifier) ? e.from : null;
  // "Exchange control of this and target creature": whichever of the two is the target (both: a second slot).
  if (e.kind === 'trade_for_card') return e.a;
  if (e.kind === 'exchange_control') return TARGETED_OBJECT.has(e.a.quantifier) ? e.a : TARGETED_OBJECT.has(e.b.quantifier) ? e.b : null;
  // "Exchange your life total with target creature's toughness".
  if (e.kind === 'exchange_life' && typeof e.with === 'object') return e.with;
  // "Draw cards equal to the power of target creature you control": the target is inside the amount.
  const amt = 'amount' in e && e.amount && typeof e.amount === 'object' ? (e.amount as { of?: unknown; countOf?: unknown }) : null;
  const inAmount = amt && amt.of && typeof amt.of === 'object' && TARGETED_OBJECT.has((amt.of as ObjectSpec).quantifier) ? (amt.of as ObjectSpec) : null;
  if (inAmount && !('what' in e && e.what && typeof e.what === 'object') && !(e.kind === 'damage' && typeof e.to === 'object')) return inAmount;
  // "Move a counter from target creature onto …": whichever end is the target.
  if (e.kind === 'move_counters') return TARGETED_OBJECT.has(e.from.quantifier) ? e.from : TARGETED_OBJECT.has(e.to.quantifier) ? e.to : null;
  return null;
}

function whoOf(e: Effect): WhoLike | null {
  if (e.kind === 'unparsed') { const m = /\btarget (player|opponent)\b(?!['’]s?\b| controls)/i.exec(e.text); return m ? `target_${m[1].toLowerCase()}` as WhoLike : null; }
  if (e.kind === 'damage' && typeof e.to === 'string') return e.to;
  // "Look at target opponent's hand": the target is whose cards they are.
  if (e.kind === 'search_player' && (e.of === 'target_player' || e.of === 'target_opponent')) return e.of;
  if (e.kind === 'look_at' && (e.of === 'target_player' || e.of === 'target_opponent')) return e.of;
  // An Aura with "enchant player": the target is the player (303.4a).
  if (e.kind === 'attach' && e.player) return e.player;
  // "Target opponent exiles the top card of their library; you may play it": the target is whose library it is.
  if (e.kind === 'impulse' && (e.from === 'target_player' || e.from === 'target_opponent')) return e.from;
  if (e.kind === 'flip_coins') return (e.players.find((w) => w === 'target_player' || w === 'target_opponent') as WhoLike | undefined) ?? null;
  // "Exchange life totals with target opponent".
  if (e.kind === 'exchange_life' && (e.with === 'target_player' || e.with === 'target_opponent')) return e.with;
  if ('who' in e && typeof e.who === 'string') return e.who;
  // "Target opponent gains control of target permanent you control": the player who gets it.
  if (e.kind === 'rule' && e.rule.kind === 'control' && (e.rule.who === 'target_player' || e.rule.who === 'target_opponent')) return e.rule.who;
  // "Target player gets two poison counters": the player is where the counters go.
  if (e.kind === 'add_counters' && typeof e.what === 'string') return e.what;
  // "Goad each creature target player controls", "tap all creatures target player controls": the target is the player (115.1).
  const o = objectOf(e);
  if (o && !TARGETED_OBJECT.has(o.quantifier) && o.controller === 'target_player') return 'target_player';
  return null;
}
const TARGET_WHO = new Set<string>(['target_player', 'target_opponent', 'any_target', 'target_player_or_planeswalker']);

/** "For each …" over players whose inner "up to one target … that player controls" is one target slot for the whole loop. */
const PER_PLAYER = new Set(['each_opponent', 'each_player', 'each_other_player']);

/** Effects inside "if … / otherwise …", "you may …", "unless … pays": they share their parent's target (one per top-level effect). */
function branches(e: Effect): Effect[] {
  if (e.kind === 'if') return [...e.then, ...(e.else ?? [])];
  if (e.kind === 'may') return [...e.effects, ...(e.ifDo ?? []), ...(e.ifNot ?? [])];
  if (e.kind === 'unless_pays') return e.effects;
  // "Choose one" on resolution whose options all name the same single target (601.2c: it is chosen as the ability goes on the stack).
  if (e.kind === 'choose_one') {
    const specs = e.options.map((o) => o.map(objectOf).filter((x) => !!x && TARGETED_OBJECT.has(x.quantifier)));
    const first = specs[0]?.[0] ? JSON.stringify(specs[0][0]) : null;
    return first && specs.every((s) => s.length === 1 && JSON.stringify(s[0]) === first) ? e.options.flat() : [];
  }
  return [];
}

/** "For each opponent / player, … target … that player controls": the targeted description inside, if that's what this is. */
function perPlayerTarget(e: Effect): ObjectSpec | null {
  if (e.kind !== 'for_each' || typeof e.of !== 'string' || !/^each_/.test(e.of)) return null;
  const inner = e.effects.map(objectOf).filter((o): o is ObjectSpec => !!o && TARGETED_OBJECT.has(o.quantifier));
  return inner.length === 1 && (inner[0].controller === 'that_player' || inner[0].owner === 'that_player') ? inner[0] : null;
}

/** The choices an item needs, one slot per targeted effect, in text order. */
export function targetSlots(effects: Effect[]): TargetSlot[] {
  return slotsAndAliases(effects).slots;
}

/**
 * Parts of an item that name a player target another part already named, by slot: "target opponent sacrifices a
 * creature, discards a card, and loses 3 life" is one target (115.1, 601.2c) the three parts share. A record writes
 * that as the same `who` (`target_opponent`) on each part; two different targets of the same kind would need two
 * different words on the card ("target player … target opponent …"), which stay two slots.
 */
export function playerSlotAliases(effects: Effect[]): Record<string, string> {
  return slotsAndAliases(effects).aliases;
}

/** The words for one player a mode may target. */
const TARGET_WHO_MODES = ['target_player', 'target_opponent'];

function slotsAndAliases(effects: Effect[]): { slots: TargetSlot[]; aliases: Record<string, string> } {
  const out: TargetSlot[] = [];
  const aliases: Record<string, string> = {};
  const firstPlayerSlot: Record<string, string> = {};
  effects.forEach((top, i) => {
    // "For each opponent, exile up to one target permanent that player controls": the targets are chosen
    // as it goes on the stack like any others (601.2c): any number, at most one of each of those players.
    if (top.kind === 'for_each' && typeof top.of === 'string' && PER_PLAYER.has(top.of)) {
      const inner = top.effects.map(objectOf).find((o) => !!o && o.quantifier === 'up_to_target' && o.controller === 'that_player' && (o.count ?? 1) === 1);
      if (inner) {
        out.push({ slot: `t${i}`, effectIndex: i, kind: 'object', spec: { ...inner, quantifier: 'any_number_target', count: undefined, controller: top.of === 'each_player' ? 'any' : 'opponent', differentControllers: true }, min: 0, max: 99 });
        return;
      }
    }
    // "For each opponent, exile up to one target nonland permanent that player controls": one slot for all of
    // them (115.1: all targets are chosen as it goes on the stack); each player's own is picked out as it resolves.
    const perPlayer = perPlayerTarget(top);
    if (perPlayer) {
      const upTo = perPlayer.quantifier === 'up_to_target' || perPlayer.quantifier === 'up_to_another_target';
      out.push({ slot: `t${i}`, effectIndex: i, kind: 'object', spec: { ...perPlayer, controller: top.kind === 'for_each' && top.of === 'each_opponent' ? 'opponent' : 'any' }, min: upTo ? 0 : 1, max: 9 });
      return;
    }
    // A target inside a branch ("if it was kicked, … target creature") is the parent's slot.
    // (An object target inside "you may …" counts, though the "may" itself names a player.)
    // (The targeted object first: "you may exile a creature card from your graveyard. If you do, exile target artifact …"
    // has its target chosen as it goes on the stack, the card to exile only on resolution, 603.3d, 608.2d.)
    const e = objectOf(top) ? top : branches(top).find((b) => TARGETED_OBJECT.has(objectOf(b)?.quantifier ?? '')) ?? branches(top).find((b) => objectOf(b)) ?? (whoOf(top) ? top : branches(top).find((b) => whoOf(b)) ?? top);
    const found = objectOf(e);
    // "return target creature card from your graveyard", "put target card from exile …": the zone is implied.
    const implied = e.kind === 'return_from_graveyard' ? 'graveyard' : e.kind === 'move' && e.from ? e.from : undefined;
    const o = found && implied && !found.zone ? { ...found, zone: implied } : found;
    // "Exile target player's graveyard" (Bojuka Bog): the target is the player (115.1).
    if (o && o.noun === 'graveyard' && o.owner === 'target_player') {
      out.push({ slot: `p${i}`, effectIndex: i, kind: 'player', min: 1, max: 1 });
      return;
    }
    if (o && TARGETED_OBJECT.has(o.quantifier)) {
      const n = o.quantifier === 'any_number_target' ? 99 : typeof o.count === 'number' ? o.count : 1;
      out.push({ slot: `t${i}`, effectIndex: i, kind: 'object', spec: o, min: o.quantifier === 'up_to_target' || o.quantifier === 'up_to_another_target' || o.quantifier === 'any_number_target' ? 0 : typeof o.min === 'number' ? Math.min(o.min, n) : n, max: n });
    }
    // "Target creature you control fights target creature you don't control": a second slot.
    if ((e.kind === 'fight' || e.kind === 'exchange_control' || e.kind === 'trade_for_card') && TARGETED_OBJECT.has(e.a.quantifier) && TARGETED_OBJECT.has(e.b.quantifier)) {
      out.push({ slot: `u${i}`, effectIndex: i, kind: 'object', spec: e.b, min: e.b.quantifier === 'up_to_target' ? 0 : 1, max: 1 });
    }
    // "Move all +1/+1 counters from target land you control onto target creature": the second target.
    if (e.kind === 'move_counters' && TARGETED_OBJECT.has(e.from.quantifier) && TARGETED_OBJECT.has(e.to.quantifier)) {
      out.push({ slot: `u${i}`, effectIndex: i, kind: 'object', spec: e.to, min: e.to.quantifier === 'up_to_target' ? 0 : 1, max: 1 });
    }
    // "Exile target creature you don't control until target enchantment you control leaves": the second target.
    if (e.kind === 'exile' && typeof e.until === 'object') out.push({ slot: `u${i}`, effectIndex: i, kind: 'object', spec: e.until.leaves, min: 1, max: 1 });
    // "Target creature you control deals damage equal to its power to target creature you don't control": the
    // creature dealing it is a second target (601.2c), chosen first as the words have it.
    if (e.kind === 'damage' && e.source && TARGETED_OBJECT.has(e.source.quantifier) && typeof e.to === 'object' && TARGETED_OBJECT.has(e.to.quantifier) && o === e.to) {
      out.splice(out.length - 1, 0, { slot: `u${i}`, effectIndex: i, kind: 'object', spec: e.source, min: e.source.quantifier === 'up_to_target' ? 0 : 1, max: 1 });
    }
    // ("Return it unless target opponent pays 3 life": the player the whole effect names, when its branch names none.)
    const w = TARGET_WHO.has(whoOf(e) ?? '') ? whoOf(e) : whoOf(top) ?? whoOf(e);
    if (w === 'target_player' || w === 'target_opponent') {
      // The same "target opponent" named again by a later part: that part means the player already chosen.
      // (Of the same mode, when several chosen modes each have a target player.)
      const said = `${w}${'ofMode' in top ? `:${String(top.ofMode)}` : ''}`;
      if (firstPlayerSlot[said]) aliases[`p${i}`] = firstPlayerSlot[said];
      else {
        firstPlayerSlot[said] = `p${i}`;
        out.push({ slot: `p${i}`, effectIndex: i, kind: 'player', ...(e.kind === 'must_attack_each_other' ? { min: e.count, max: e.count } : e.kind === 'exchange_life' && e.who === 'target_player' && e.with === 'target_player' ? { min: 2, max: 2 } : e.kind === 'target' && e.anyNumber ? { min: 0, max: 99 } : e.kind === 'target' && e.upTo ? { min: 0, max: e.upTo } : { min: 1, max: 1 }) });
      }
    }
    if (w === 'any_target' || w === 'target_player_or_planeswalker') {
      // "up to two targets", "divided as you choose among any number of targets" (each gets at least 1, 601.2d).
      const n = e.kind === 'damage' && typeof e.targets === 'number' ? e.targets : e.kind === 'damage' && e.divided && typeof e.amount === 'number' ? e.amount : 1;
      out.push({ slot: `t${i}`, effectIndex: i, kind: 'any', min: e.kind === 'damage' && e.upTo ? 0 : e.kind === 'damage' && e.divided ? 1 : n, max: n });
    }
  });
  // 115.3: "another target" after a target of the same spell or ability only has to differ from that one; it may well be the source.
  out.forEach((sl, k) => { if (sl.kind === 'object' && /another_target$/.test(sl.spec?.quantifier ?? '') && out.slice(0, k).some((x) => x.kind !== 'player')) sl.otherThanTargets = true; });
  return { slots: out, aliases };
}

/** A stack item from one ability of a card's behaviour record. */
export function stackItemFrom(input: {
  behaviour: CardBehaviour;
  face?: number;
  index: number;
  sourceIid: string | null;
  controller: SeatId;
  targets?: Record<string, Target[]>;
  /** For modal abilities: the chosen mode numbers. */
  modes?: number[];
  /** For triggers: the event that set it off. */
  context?: TriggerContext;
  /** For spells: how it was cast. */
  cast?: CastInfo;
  describeTargets?: (t: Target) => string;
}): NewItem {
  const face = input.face ?? 0;
  const ability: Ability | undefined = input.behaviour.faces[face]?.abilities[input.index];
  if (!ability) throw new Error(`${input.behaviour.name} has no ability ${face}:${input.index}`);
  const kind: StackItemKind =
    ability.kind === 'spell' ? 'spell' : ability.kind === 'activated' ? 'activated' : ability.kind === 'triggered' ? 'triggered' : 'manual';
  let effects: Effect[] =
    ability.kind === 'spell' || ability.kind === 'activated' || ability.kind === 'triggered'
      ? ability.effects
      : [{ kind: 'unparsed', text: JSON.stringify(ability) }];
  // A triggered ability that says "you may …" asks on resolution (603.5).
  let optional = false;
  if (ability.kind === 'triggered' && ability.optional && !(effects.length === 1 && effects[0].kind === 'may')) {
    const only = effects.length === 1 ? effects[0] : null;
    // "you may draw a card unless that player pays {1}": they decide about paying first, then you may.
    if (only?.kind === 'unless_pays') effects = [{ ...only, effects: [{ kind: 'may', who: 'you', effects: only.effects }] }];
    else optional = true; // asked first on resolution; targets stay where they are
  }
  // 601.2b-c: whether it is kicked is settled before its targets are chosen: only the part that applies has targets.
  const kicked = kind === 'spell' ? input.cast?.kicked : undefined;
  if (kicked !== undefined) effects = effects.map((e) => {
    if (e.kind !== 'if' || typeof e.condition !== 'object' || JSON.stringify(e.condition) !== '{"kind":"kicked"}' || !targetSlots([e]).length) return e;
    const applies = kicked ? e.then : e.else ?? [];
    return applies.length === 1 ? applies[0] : { ...e, then: kicked ? e.then : [], else: kicked ? undefined : e.else };
  });
  // Modes are chosen when the item is put on the stack (700.2a); keep only the chosen ones (and which, for every phone to read).
  // (608.2c: the chosen modes are followed in the card's order, whatever order they were picked in.)
  const modal = !!input.modes && effects.some((e) => e.kind === 'choose_modes');
  const chosenModes = [...(input.modes ?? [])].sort((x, y) => x - y);
  // Each chosen mode is an instruction of its own (608.2c, 603.2c): where the second and later ones begin.
  const modeStarts: number[] = [];
  let at = 0;
  effects = effects.flatMap((e) => {
    if (e.kind !== 'choose_modes') { at++; return [e]; }
    // 115.3, 700.2d: each mode that says "target player" has a target of its own: the parts then carry which mode they are of.
    const apart = TARGET_WHO_MODES.some((w) => chosenModes.filter((m) => JSON.stringify(e.modes[m] ?? []).includes(`"${w}"`)).length > 1);
    return chosenModes.flatMap((m, k) => { const es = e.modes[m] ?? []; if (k && es.length) modeStarts.push(at); at += es.length; return apart ? es.map((x) => ({ ...x, ofMode: k })) : es; });
  });
  // An ability that works from another zone ("remove a time counter from this" on a suspended card): "this" in its
  // counter effects is the card where the ability works, for as long as it stays there (400.7).
  const fromZone = ability.kind === 'activated' && ability.zone && ability.zone !== 'battlefield' ? ability.zone : undefined;
  if (fromZone) effects = effects.map((e) => ((e.kind === 'remove_counters' || e.kind === 'add_counters') && typeof e.what === 'object' && e.what?.quantifier === 'this' && !e.what.zone ? ({ ...e, what: { ...e.what, zone: fromZone } } as Effect) : e));
  const targets = input.targets ?? {};
  const name = input.behaviour.faces[face]?.name ?? input.behaviour.name;
  const desc = input.describeTargets;
  const tText = desc ? Object.values(targets).flat().map(desc).join(', ') : '';
  return {
    kind,
    controller: input.controller,
    source: { iid: input.sourceIid, oracleId: input.behaviour.oracleId, name },
    ability: { face, index: input.index },
    effects,
    targets,
    text: `${name}${kind === 'triggered' ? ' (trigger)' : kind === 'activated' ? ' (ability)' : ''}${tText ? ` → ${tText}` : ''}`,
    origin: 'engine',
    ...(input.context ? { context: input.context } : {}),
    ...(input.cast ? { cast: input.cast } : {}),
    ...(modal && chosenModes.length ? { modes: chosenModes } : {}),
    ...(modeStarts.length ? { modeStarts } : {}),
    // Intervening "if": checked again on resolution (603.4).
    // ("Whenever this attacks while …" is checked only as it triggers: not carried along.)
    ...(ability.kind === 'triggered' && ability.condition !== undefined && !ability.conditionOnTrigger ? { condition: ability.condition } : {}),
    ...(optional ? { optional: true } : {}),
  };
}

/**
 * Stack items for detected triggers, ready for a `trigger` stack event.
 * `choose` picks targets per slot (the controller's choice in the real game);
 * a slot left empty is shown on the item so the table can fill it with a fix.
 */
export function triggerItems(
  triggered: Triggered[],
  /** A slot's targets now, or undefined to leave it to be asked once the item is on the stack (601.2c, 603.3d). */
  choose: (t: Triggered, slot: TargetSlot) => Target[] | undefined = () => [],
  /** Modes of a modal trigger, chosen as it's put on the stack (603.3c). */
  modesOf: (t: Triggered) => number[] | undefined = () => undefined,
): NewItem[] {
  return triggered.map((t) => {
    const ability = t.behaviour.faces[t.face].abilities[t.index];
    const modes = modesOf(t);
    const raw = ability.kind === 'triggered' ? ability.effects : [];
    const effects = modes ? raw.flatMap((e) => (e.kind === 'choose_modes' ? modes.flatMap((m) => e.modes[m] ?? []) : [e])) : raw;
    const targets: Record<string, Target[]> = {};
    for (const slot of targetSlots(effects)) { const ts = choose(t, slot); if (ts !== undefined) targets[slot.slot] = ts; }
    let item = stackItemFrom({ behaviour: t.behaviour, face: t.face, index: t.index, sourceIid: t.sourceIid, controller: t.controller, targets, context: t.context, ...(modes ? { modes } : {}) });
    // A "while …" condition the engine couldn't judge as it triggered: its controller is asked as it resolves.
    if (ability.kind === 'triggered' && ability.conditionOnTrigger && ability.condition !== undefined && t.caveats.some((c) => c.startsWith('only if:'))) item = { ...item, condition: ability.condition };
    return t.caveats.length ? { ...item, caveats: t.caveats } : item;
  });
}

// ─── Questions ────────────────────────────────────────────────────────────────

/** What a question says of the cards chosen, from its verb ("sacrifice", "discard a card"). */
export const givesUp = (verb: string): { gives?: 'sacrifice' | 'discard' } => { const m = /^(sacrifice|discard)\b/.exec(verb); return m ? { gives: m[1] as 'sacrifice' | 'discard' } : {}; };
/** A question for a player. `text` is what everything reads; the data beside it is for a phone in another language (rules/stack/ask.ts). */
export type Question = QuestionKind & AskData;
type QuestionKind =
  | { kind: 'may'; seat: SeatId; text: string }
  /** `mana`: part of the cost is mana, really paid (118.12, 608.2g): the answer says which sources to tap (see `Answer`). `buys`: what paying (or not paying) does, for the phone's words. */
  | { kind: 'pay'; seat: SeatId; costs: string; text: string; mana?: ManaAsk; buys?: PayBuys; tax?: TaxAsk }
  | { kind: 'choose_objects'; seat: SeatId; among: string[]; min: number; max: number; text: string; /** The words for choosing none ("No blocks"). */ none?: string; /** Shown greyed out with why they can't be chosen (blockers that can't block). */ left?: Record<string, string>; /** Picked already when the question opens (creatures that must attack or block, 508.1d / 509.1c); the player may still change it. */ preset?: string[]; /** Why some of them are required ("attacks each combat if able (Kardur)"): marked on each. */ forced?: Record<string, string>; /** Cards from the asker's hand to reveal: every player sees the one picked (701.20). */ reveal?: boolean; total?: ChoiceTotal; distinct?: ChoiceDistinct; /** What is chosen is kept and the rest is lost ("…, then sacrifices the rest"). */ keep?: true; /** What is chosen is sacrificed or discarded: one of them moved to the graveyard by hand meanwhile is the answer, wherever it ends up (rules/engine/handAnswer.ts). */ gives?: 'sacrifice' | 'discard'; /** They are done in the order picked (spells cast one after another, 608.2g): the answer keeps it, the phone numbers them. */ inOrder?: true; /** A choice that keeps to its limits, when the first ones may not (targets that share a creature type). */ plain?: string[]; /** None of them or `max` of them, nothing between (conspire taps two creatures, 702.78a). */ allOrNone?: true; /** Targets chosen before the spell or ability is on the stack (601.2c): the effect they are for. */ aim?: { effect: Effect; slot: string } }
  /** Scry / surveil: the top cards; answer which stay on top (in order) and which go away. */
  | { kind: 'order_library'; seat: SeatId; cards: string[]; away: 'bottom' | 'graveyard'; text: string }
  | { kind: 'choose_option'; seat: SeatId; options: string[]; text: string; /** The objects each option stands for (piles, 700.3). */ piles?: string[][]; /** Card names (201.4): any other may be typed, answered as [name]. */ names?: true; /** Mana floating for a cost, more of it than the cost takes (118.3a): the options are what may stay; this is the same said as what is spent, and may be answered so: the symbols spent, ["W", "G"] (rules/engine/manaLeft.ts). */ spend?: SpendAsk }
  /**
   * Search a library (701.19): pick up to `max` of `among` (the cards that fit; `unsure` ones
   * the engine couldn't judge). Answer with the chosen ids; the first goes to `to`, the rest
   * to `restTo` when there is one (Cultivate). Picking none is always allowed, except with `min`: a search for
   * simply "a card" must find that many (701.23d).
   */
  | { kind: 'search'; seat: SeatId; among: string[]; unsure: string[]; max: number; min?: number; to: string; restTo?: string; text: string; total?: ChoiceTotal; distinct?: ChoiceDistinct }
  /** "X": the value chosen when it was cast or activated (the table doesn't record casting). */
  /** `max`: the most that makes sense, when the engine knows it (the counters there are, the mana to split). */
  | { kind: 'number'; seat: SeatId; text: string; max?: number; /** The least that answers it. */ min?: number; /** Nobody else may know the answers given so far (numbers chosen in secret). */ secret?: boolean }
  /**
   * Look at the top cards (dig): take up to `max` of `fit` to `to`; put the rest as `rest` says.
   * Answer `{ top: taken, away: the rest in the order they go }` — for "any order" the first of
   * `away` ends highest. Only the looking player sees `cards` unless `reveal` is set.
   */
  | { kind: 'dig'; seat: SeatId; cards: string[]; fit: string[]; min: number; max: number; to: string; rest: string; reveal: boolean; text: string }
  /** Roll a die (706): the caller rolls (the engine has no randomness) and answers with the result. */
  | { kind: 'roll'; seat: SeatId; sides: number; text: string; /** What the result makes, for showing it: "Treasure tokens" ("rolled 14 → 14 Treasure tokens"). */ then?: string }
  /** Modes of a modal spell (601.2b): answer with the chosen option indexes as strings, in order. */
  /** `unavailable`: modes that can't be chosen now, by mode number, with why ("no legal target", 700.2a). */
  | { kind: 'choose_modes'; seat: SeatId; options: string[]; min: number; max: number; text: string; unavailable?: Record<string, string>; /** The same mode may be in the answer more than once (700.2d). */ repeat?: true }
  /**
   * Put these in order (simultaneous triggers, 603.3b): answer with every id, the first one put
   * on the stack first (so it resolves last).
   */
  | { kind: 'order_items'; seat: SeatId; items: { id: string; label: string; /** Triggers: what each does. */ effects?: Effect[]; /** Triggers: the card each is from, to show it. */ iid?: string }[]; text: string; /** Cards going back on top of a library in an order the player chooses (not triggers for the stack): the first ends on top. */ top?: boolean; /** Things done one after another (two creatures explore): the first goes first. */ first?: boolean; /** Permanents that entered at once (not triggers): the last one gets the newest timestamp (613.7m). */ newest?: boolean }
  /**
   * Divide `total` among `parts` (combat damage, 510.1c-d / 702.19b): answer with one whole number
   * per part, adding up to `total`. A part's `need` is what kills that creature (combat damage only);
   * for a trampler (`trample` in its row) each has to get it before the parts marked `past` may get any. `preset` is the engine's division.
   * Part ids: a permanent's id, or `p<seat>` for a player.
   */
  | { kind: 'divide'; seat: SeatId; total: number; parts: { id: string; label: string; need?: number; past?: boolean }[]; preset: number[]; text: string; /** The plan for the rest of combat, in words, to show beside it. */ plan?: string[]; /** Splitting a pile of identical tokens (how many attack or block each): any part may get none. */ split?: boolean; /** The least each part gets (1 for a spell's or ability's division, 601.2d). */ least?: number; /** Combat damage: every division this player makes in this damage step (510.1c-d), the first of them the one above. Answered with a row for each, or with the numbers of the first alone (the rest are asked then). */ all?: DamageDivision[] };

/** One creature's combat damage to divide. `parts` stand as its blockers do, what lies past them last; `problem`: why the row sent (`was`) isn't allowed. */
export interface DamageDivision {
  iid: string; name: string; total: number; parts: { id: string; label: string; need?: number; past?: boolean }[];
  /** The engine's own division: every row at its preset is always allowed. */
  preset: number[];
  trample?: true; free?: true; problem?: string; was?: number[];
}

/**
 * A cost paid while something resolves: `sources` are tapped and the mana they make, with the floating mana, pays it;
 * `x`: the X chosen (107.3f); `self`: "I paid another way" (the engine takes no mana, everyone is told). A plain
 * `true` lets the engine pick the sources.
 */
export interface PayAnswer { sources?: { iid: string; index: number; color?: 'W' | 'U' | 'B' | 'R' | 'G' | 'C' | 'any' }[]; x?: number; self?: true }
/**
 * What became of a payment, kept among a resolution's answers (a resolution is replayed from its start with them: a
 * payment made is a fact, never judged or taken again). Written by the engine only; a phone can't send one.
 * `fresh`: its mana was taken just now; the rest of the cost is still to be checked.
 */
/** (`sources`: for a spell cast as something resolves, what is tapped as it is cast; `why`: why it can't be cast at all.) */
export interface PaidFact { paid: boolean; x?: number; self?: true; fresh?: true; sources?: PayAnswer['sources']; why?: string }
export const isPaidFact = (a: unknown): a is PaidFact => typeof a === 'object' && a !== null && !Array.isArray(a) && 'paid' in a;

/** A card an effect can't let anybody cast: only a land (305.9). One with an Adventure or a face that is a spell can be cast as that (716.3, 712.8b). */
export const onlyLand = (table: TableState, iid: string): boolean => !castForms(table.defs[defIdOf(table.cards[iid])]).length;
/** Does this card have both a land to play and a spell to cast (712.12, 716.3)? "You may play it" then asks which. */
const landAndSpell = (table: TableState, iid: string): boolean => { const def = table.defs[defIdOf(table.cards[iid])]; return !!landForms(def).length && !!castForms(def).length; };
/**
 * 709.3, 712.8b, 716.3a: "a [kind of] spell with mana value N or less": the parts of a card (halves, faces) that fit as the
 * spell each would be. None: the card can't be cast this way.
 */
function castAs(table: TableState, iid: string, fits: (t: TableState) => boolean, within: (mv: number) => boolean = () => true): (0 | 1)[] {
  const id = defIdOf(table.cards[iid]), def = table.defs[id];
  return castForms(def).filter((f) => {
    if (f.manaValue !== undefined && !within(f.manaValue)) return false;
    if (!f.part) return fits(table);
    // (Judged as the card with only that part's own characteristics, 709.3b.)
    const p = f.part;
    return fits({ ...table, defs: { ...table.defs, [id]: { ...def!, name: p.name, typeLine: p.typeLine, manaCost: p.manaCost ?? null, manaValue: f.manaValue ?? p.manaValue, colors: p.colors ?? [], oracleText: p.text ?? '', faces: null } } });
  }).map((f) => f.k);
}
/** Only some of the card's parts may be cast this way: which. (All of them: nothing to say.) */
const partsLeft = (table: TableState, iid: string, ks: (0 | 1)[]): { parts?: (0 | 1)[] } => (ks.length < castForms(table.defs[defIdOf(table.cards[iid])]).length ? { parts: ks } : {});
/** The highest value such a limit allows, for a fused spell (702.102d). */
const mostOf = (op: string, limit: number): { mvMax?: number } => (op === '<=' ? { mvMax: limit } : op === '<' ? { mvMax: limit - 1 } : {});

/**
 * "A creature card and/or a land card": one card for each of these types at most (608.2d). A card of two of them stands for
 * whichever leaves room for the others, in whatever order they were picked.
 */
export function oneOfEachType(picked: string[], types: string[], typeLineOf: (iid: string) => string): string[] {
  const has = (x: string, t: string) => new RegExp(`\\b${t.toLowerCase()}\\b`).test(typeLineOf(x).split(' — ')[0].toLowerCase());
  const seats = (xs: string[], free: string[]): boolean => !xs.length || free.some((t) => has(xs[0], t) && seats(xs.slice(1), free.filter((y) => y !== t)));
  return picked.reduce<string[]>((kept, x) => (seats([...kept, x], types) ? [...kept, x] : kept), []);
}

/** The plain answer to a choice of modes: the first ones there are, again from the first when a mode may repeat (700.2d). */
export function plainModes(q: Extract<Question, { kind: 'choose_modes' }>, n: number): string[] {
  const open = q.options.map((_, i) => String(i)).filter((i) => !q.unavailable?.[i]);
  return q.repeat && open.length ? Array.from({ length: n }, (_, k) => open[k % open.length]).sort() : open.slice(0, n);
}

export type Answer = boolean | number | string[] | number[] | number[][] | { top: string[]; away: string[] } | PayAnswer | PaidFact;

/** Does this answer fit that question? (A replay after the table changed could misalign them.) */
export function answerFits(q: Question, a: Answer): boolean {
  switch (q.kind) {
    case 'may': return typeof a === 'boolean';
    case 'pay': return typeof a === 'boolean' || ((!!q.mana || !!q.tax) && isPayAnswer(a));
    case 'choose_option': return typeof a === 'number' || ((!!q.names || !!q.spend) && Array.isArray(a));
    case 'number': case 'roll': return typeof a === 'number';
    case 'choose_objects': case 'search': case 'choose_modes': case 'order_items': return Array.isArray(a);
    case 'divide': return Array.isArray(a) && (eachRow(q, a) || (a.length === q.parts.length && a.every((n) => typeof n === 'number')));
    case 'order_library': case 'dig': return typeof a === 'object' && a !== null && 'top' in a;
  }
}

/** A row of numbers for every creature whose combat damage is divided. */
export const eachRow = (q: Extract<Question, { kind: 'divide' }>, a: unknown): a is number[][] =>
  !!q.all && Array.isArray(a) && a.length === q.all.length && a.every((row, k) => Array.isArray(row) && row.length === q.all![k].parts.length && row.every((n) => typeof n === 'number'));

/** An answer to a question that asks for mana: which sources, X, or "I paid another way". */
export const isPayAnswer = (a: Answer): a is PayAnswer => typeof a === 'object' && a !== null && !Array.isArray(a) && !('top' in a) && !isPaidFact(a) && !('withdrawn' in a);

/**
 * Which question was asked, for the answer kept of it: its kind, whom, its words' key, the cards it speaks of, and (`where`) the instruction
 * and the time round. Never its text or its numbers: those move with what was paid since, and the question is the same one. '' is not known.
 * Kept beside the answers in the engine's own state; no seat is sent it (game/view.ts), it can say what lies hidden.
 */
export function questionId(kind: string, seat: SeatId, ask: Ask | undefined, where = ''): string {
  const p = ask?.p as Record<string, unknown> | undefined, all = JSON.stringify([kind, seat, ask?.key ?? '', ask?.src ?? '', p?.card ?? '', p?.other ?? '', where]);
  let a = 5381, b = 52711;
  for (let i = 0; i < all.length; i++) { const c = all.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** What an answer names is among what this question offers (another question's answer can have the same shape: a card discarded, a creature sacrificed). */
const isOffered = (q: Question, a: Answer): boolean => {
  if (q.kind === 'choose_objects') return (a as unknown[]).every((x) => q.among.includes(String(x)));
  if (q.kind === 'search') return (a as unknown[]).every((x) => q.among.includes(String(x)) || q.unsure.includes(String(x)));
  if (q.kind === 'dig' || q.kind === 'order_library') return (a as { top: string[] }).top.every((x) => q.cards.includes(x));
  return q.kind !== 'choose_option' || typeof a !== 'number' || a < q.options.length;
};

/** The mana part of a payment being asked for (118.12). Nothing here is hidden, except `cover` (only the asked player's phone gets it). */
export interface ManaAsk {
  /** "{G}", "{X}{R}": with {X} the player chooses it (107.3f). */
  cost: string;
  /** What it is paid for, and the permanent behind it. */
  source: string;
  iid: string | null;
  /** The rest of the cost, paid along with the mana ("2 life"). */
  also?: string;
  /** Life the player has left for Phyrexian symbols once the rest of the cost is paid (107.4f). */
  life?: number;
  /** Permanents this resolution already used: not sources for it. */
  exclude?: string[];
  /** It pays for casting this card now (608.2g): taken as the spell is cast (601.2h). `iid` is that card. */
  spell?: true;
  /** Whether the mana the engine can count pays it; 'unsure': another mana ability might. */
  cover?: 'covered' | 'unsure';
}

/**
 * A mana cost to attack (508.1h). A plain yes is the player's word: they pay it by hand (RULES_COUNCIL.md B06-12). An
 * answer that names `sources` (the computer's) has them tapped for it as the attack is declared. `mana` and `sources`:
 * what was agreed so far in this declaration with sources named; `attackers`: tapped by then, so no sources (508.1f).
 */
export interface TaxAsk { mana: string; sources: { iid: string; index: number }[]; attackers: string[] }

/** What a payment is for: `pay` = "you may pay. If you do, …" (`words` is what it buys); else `words` is what happens if it isn't paid. `say`: the same for the phone's language, when it is one of the common ones. */
export interface PayBuys { /** "If you do, …; if you don't, …": what comes of not paying, beside what it buys. */ ifNot?: { words: string; data?: EffectsParam }; pay: boolean; words: string; /** The same as data (rules/stack/ask.ts). */ data?: EffectsParam; say?: { do: 'draw' | 'cast' | 'token' | 'countered' | 'sacrificed' | 'lose_life'; n?: number; name?: string; /** Who gets it, when it isn't the payer. */ by?: string } }

/**
 * A limit on the whole choice ("any number of creature cards with total mana value 6 or less", collect evidence 8): the
 * chosen cards' mana values (or powers) must add up to `op` `value`. `of`: each choosable card's value (null: unknown, the
 * player judges), so the question can show the running total. An answer that breaks the limit is refused.
 */
export interface ChoiceTotal { stat: 'mana_value' | 'power'; op: Comparison; value: number; of: Record<string, number | null> }

/** "With different names", "each with a different mana value", "at most one for each player": two chosen cards can't have the same value in `of`. An answer with two that do is refused. */
export interface ChoiceDistinct { by: 'name' | 'player' | 'mana_value'; of: Record<string, string> }

/** What a keyword action needs from the resolution it's part of. */
export interface KeywordHelpers {
  table: TableState;
  me: SeatId;
  item: StackItem;
  ctx: ResolveContext;
  out: Resolution;
  /** Libraries as this item changes them (index 0 = top). */
  library: Record<number, string[]>;
  moved: Record<string, ZoneId | 'gone'>;
  legal: Record<string, Target[]>;
  ask: (q: Question) => Answer | undefined;
  manual: (why: string) => void;
  /** What everyone is told (the notes). */
  say: (line: string) => void;
  amount: (a: Amount) => number | null;
  players: (w: Who, i: number) => SeatId[] | null;
  objects: (spec: ObjectSpec, i: number, chooser?: SeatId, verb?: string, optional?: boolean) => string[] | null;
  moveEach: (iids: string[], to: ZoneId, where?: 'top' | 'bottom') => void;
  zoneNow: (iid: string) => string | undefined;
  /** The cards really in a player's zone now: no spell on the stack, with what this item put there. */
  cardsIn: (seat: SeatId, zone: 'hand' | 'graveyard' | 'exile' | 'command') => string[];
  mintTokens: (seat: SeatId, def: CardDef, count: number) => string[];
  countersNow: (iid: string, kind: string) => number;
  /** The table events the board this instruction found doesn't hold yet. */
  sinceTable: () => TableEvent[];
  /** What a permanent is as this instruction began; one that left while this resolves, as it last was (608.2c, 608.2h). */
  charsNow: (iid: string) => ObjInfo | null;
  controllerNow: (iid: string) => SeatId;
  /** The board with everything this resolution did so far, the instruction under way included; null when it did nothing. */
  nowBoard: () => import('../engine/soFar').BoardSoFar | null;
  /** The next step of the same instruction meets the board as the one before it left it ("draw a card, then discard a card"). */
  catchUp: () => void;
  /** A token a doubler added: what is done to the one it goes with is done to it too. */
  isTwin: (iid: string) => boolean;
  /** Draw that many cards; afterwards the hand and the library are as that draw really left them (614.6, 614.11). */
  draw: (seat: SeatId, n: number) => void;
  /** These are what "it" / "that card" means from here on. */
  itIs: (iids: string[]) => void;
  keywordEvent: (seat: SeatId, name: string, iid?: string) => void;
  fits: (iid: string, spec: ObjectSpec, controller: SeatId) => boolean;
  /** The tokens this resolution made so far that fit, with their names (they aren't on the table yet). */
  madeNow: (spec: ObjectSpec, controller: SeatId) => { iid: string; name: string }[];
  /** A player had only one possible choice: the next one asked the same is told it (101.4b). */
  tellForced: (seat: SeatId, ids: string[]) => void;
  /** Create a token that's a copy of a permanent; "that token" / "it" for the item's later effects is the new one. */
  copyToken: (seat: SeatId, iid: string) => string;
  /**
   * A cost paid while this resolves, or not (118.12): asked only when it can be paid (118.3), all of it taken when it
   * is. true: paid; false: not; undefined: it couldn't be asked (no answers at all).
   */
  payment: (seat: SeatId, costs: Cost[], q: PaymentWords) => boolean | undefined;
  /** "You may cast it by paying …" as this resolves (608.2g): what was agreed to pay, null when it isn't cast, undefined when it couldn't be asked. */
  castPayment: (seat: SeatId, iid: string, alt: CastFor) => PaidFact | null | undefined;
}
/** The alternative cost a card is cast for as something resolves (118.9). */
export interface CastFor { mana: string; label: string; alt: NonNullable<CastInfo['alt']> }

/** How a payment is asked: the whole question, its cost in words, what it buys. `never`: it can't be paid whatever the player has. */
export interface PaymentWords { ask?: Ask; text: string; costs: string; buys?: PayBuys; never?: boolean }
/** The value two of these cards share where they must all differ, or null. */
export function sameTwice(ids: string[], d: ChoiceDistinct): string | null {
  const seen = new Set<string>();
  for (const x of ids) { const v = d.of[x] ?? x; if (seen.has(v)) return v; seen.add(v); }
  return null;
}

class NeedsAnswer {
  constructor(readonly question: Question, /** `questionId` of it. */ readonly id?: string) {}
}

// ─── Resolution ───────────────────────────────────────────────────────────────

export interface ResolveContext {
  /** Seats still in the game. Default: every seat. */
  live?: SeatId[];
  /** Keywords a permanent has right now (indestructible, deathtouch, lifelink). Without it, "destroy each…" stays manual. */
  keywordsOf?: (iid: string) => string[];
  /** Ids of items still on the stack, for counterspell targets. */
  onStack?: string[];
  /** The items on the stack themselves, for "change the target of target spell" (115.7). */
  stackItems?: StackItem[];
  /** Items that left the stack, oldest first: a copy of a spell countered meanwhile is made from it as it last was (608.2h). */
  goneItems?: () => StackItem[];
  /** Damage and P/T changes so far (for "its power" and the like). */
  overlay?: RulesOverlay;
  /** Answers to this item's questions so far, in the order asked. Omit to turn every choice into a manual step. */
  answers?: Answer[];
  /** The answers were given on a live table, which a move by hand may have changed since: one that is not for the question asked now is asked again. (Without it a caller that answers by itself, with an answer that doesn't fit, would be asked for ever.) */
  recorded?: true;
  /** Which question each of `answers` was given to (`questionId`), by its place; '' where it isn't known. Kept in step with `answers`. */
  ids?: string[];
  /**
   * A random order for these library cards (701.24a), for a shuffle that a later instruction of the same
   * resolution must see ("you may shuffle. Draw a card", 608.2c). The engine has no randomness: the caller
   * orders them. The order is kept in `answers` (pushed where it was needed), so resolving again with one
   * more answer sees the same shuffle. Without it such a shuffle waits until after the resolution (`shuffles`).
   */
  shuffle?: (cards: string[]) => string[];
  /** What happened this turn, for conditions like "if you gained life this turn". */
  memory?: TurnMemory;
  /** Characteristics after layers, for "its power" (rules/engine/characteristics.ts). */
  charsOf?: (iid: string) => ObjInfo | null;
  /** The cards drawn this turn that are still in the hand they were drawn into. */
  drawnThisTurn?: string[];
  /** Why this player can't cast this card, exiled, now (101.2, 601.2c); null when they can. */
  cantCast?: (seat: SeatId, iid: string) => string | null;
  /** The rule that keeps this player from casting this card from that zone at all (101.2); null when none does. */
  castBarred?: (seat: SeatId, iid: string, zone: ZoneId) => string | null;
  /** Whether something in play changes life gained or lost (614.1a). */
  lifeReplaced?: () => boolean;
  /**
   * The board, what lasts beside it and what happened this turn as this resolution's own events so far leave them, each
   * event as the replacement effects in play make it (608.2c, 614.6; rules/engine/soFar.ts). Each instruction reads it.
   */
  boardSoFar?: (tableEvents: TableEvent[], overlayEvents: OverlayEvent[], gameEvents: GameEvent[], of?: import('../engine/soFar').Made) => import('../engine/soFar').BoardSoFar;
  /** Damage after prevention and doubling (rules/engine/replace.ts `modifyDamage`). */
  damageMod?: (source: ObjInfo, to: { seat: SeatId } | { iid: string }, amount: number, /** The board as this resolution's earlier instructions left it (608.2c, 614.4). */ now?: { table: TableState; overlay?: RulesOverlay }, /** The shield counters on what is damaged, and where one taken off goes (122.1c). */ counters?: (iid: string) => ShieldCounters, /** 615.12: this damage can't be prevented. */ unpreventable?: boolean) => number;
  /** How many cards this player mills when told to mill `n` (rules/engine/replace.ts `millCount`); null: something else happens instead. */
  millCount?: (seat: SeatId, n: number, now?: { table: TableState; overlay?: RulesOverlay }) => number | null;
  /** "Can't" rules in force (can't be countered, can't be sacrificed, hexproof players, search limits): rules/engine/restrictions.ts. */
  rules?: import('../engine/restrictions').TableRules;
  /** A spell leaving the stack for the graveyard is exiled instead (702.34a, 712.8a): rules/engine/live.ts. */
  exiledOffStack?: (item: StackItem) => boolean;
  /** "As this transforms into …, you get an emblem": what the face a permanent is about to turn to says happens as it does. */
  asTransforms?: (iid: string) => Effect[];
  /** Can this player pay this mana cost now (rules/engine/manaSources.ts)? Without it, mana is the player's word. */
  mana?: (seat: SeatId, cost: string, o: { exclude: string[]; life: number }) => 'covered' | 'unsure' | 'no';
  /**
   * What casting this card now would cost (608.2g, 601.2f): `why` it can't be cast at all, or its mana cost and whether
   * the player can pay it; a null cost depends on choices made as it is cast (a half, convoke), so it is paid then.
   */
  /** What this player may do instead of each card they would draw (614.11). */
  drawInstead?: (seat: SeatId) => DrawInstead | null;
  castCost?: (seat: SeatId, iid: string, exclude: string[], alt?: CastFor, face?: 1) => { why: string } | { cost: string | null; cover: 'covered' | 'unsure' | 'no'; life: number };
  /** This resolution began earlier and goes on (an answer came in, or mana was made for it): what is checked only as it begins (608.2b, 603.4) isn't checked again. */
  begun?: boolean;
  /** The question being asked is asked again after the player made mana for it: it stays, whatever that mana was. */
  reask?: boolean;
}

export interface Resolution {
  /** 'needs_answer': stopped at `question`; apply nothing, ask, and resolve again with one more answer. */
  outcome: 'resolved' | 'fizzled' | 'needs_answer';
  /** Apply these with game/core, in order. */
  tableEvents: TableEvent[];
  /** Damage and P/T changes, for the rules overlay. */
  overlayEvents: OverlayEvent[];
  /** Stack events the effects cause (countering another item). */
  stackEvents: StackEvent[];
  /** What players must do by hand, in plain language. */
  manual: string[];
  question?: Question;
  /** With 'needs_answer': which question it is (`questionId`), to keep beside its answer. */
  questionId?: string;
  /** With 'needs_answer': the table events up to the question. Not to be applied: they say what everyone has seen by then (701.20a). */
  soFar?: TableEvent[];
  /** What everyone is told about payments ("Opp paid {2} for Smothering Tithe", "Opp didn't pay …"). */
  notes?: string[];
  /** Damage dealt, for "whenever … deals damage" triggers (applied with `settle`'s extraEvents). */
  gameEvents?: GameEvent[];
  /**
   * Libraries to shuffle after the table events (the caller makes the shuffle event, which holds
   * the random order). `thenTop`: cards put on top after shuffling (Worldly Tutor).
   */
  shuffles?: { seat: SeatId; thenTop?: string[] }[];
  /** Spells this resolution lets a player cast now (cast_free): the caller casts them with this info. */
  /** `otherwise`: where the card goes when it can't be cast after all (cascade: the bottom with the rest; discover: the hand). */
  /** `mvMax`: the spell as cast (a split card's half, an Adventure, a Room's door) must have this mana value or less (702.85a, 701.57a). */
  casts?: { seat: SeatId; iid: string; info: CastInfo; otherwise?: 'bottom_random' | 'hand'; mvMax?: number; /** The halves or faces it may be cast as (all of them when not said). */ parts?: (0 | 1)[]; /** "You may play it": a card that is a land one way and a spell the other is either, its player says which. */ play?: true; /** What was agreed to pay for it. */ pay?: PaidFact; /** "If you do, …": done once the spell has been cast. */ then?: Effect[] }[];
  /** Cards to put on the bottom of a library in a random order (cascade's rest, 702.85a): the engine has no randomness, the caller orders them. */
  bottomRandom?: { seat: SeatId; iids: string[] }[];
  /** Token copies made: tokens of `defId` for `seat` this resolution created get these "except …" values (pass to `settle`). */
  copies?: { defId: string; seat: SeatId; exceptions: CopyExceptions; /** For the token a spell copy became: how the copy was cast (its X), and what a copied Aura spell targeted. */ cast?: CastInfo; attachTo?: string }[];
  /** Mana a resolving spell or ability adds (106.3: a ritual): the caller counts it and puts it in the player's pool. */
  mana?: { seat: SeatId; effect: Extract<Effect, { kind: 'add_mana' }> }[];
  /** "When you do, …" (603.12): reflexive triggers this resolution made; the caller puts them on the stack (targets are chosen then). */
  reflexive?: { effects: Effect[]; context: TriggerContext }[];
  /**
   * Tokens created attacking (508.4): the tokens of `defId` this resolution made for `seat` are put into
   * combat attacking `defender` (or that player's `planeswalker`); they were never declared as attackers.
   */
  tokensAttack?: { defId: string; seat: SeatId; defender: SeatId; planeswalker?: string }[];
  /** Copies whose controller chose new targets (707.10c): the n-th copy this resolution made (in order) gets these. */
  copyTargets?: { nth: number; targets: Record<string, Target[]> }[];
}

/** Where every card is, listed once per table (a resolution asks for hundreds of cards on a big board); for the last few tables, not all the undo holds. */
const placesOf = new Map<TableState, Map<string, { readonly seat: SeatId; readonly zone: ZoneId }>>();
function zoneOf(table: TableState, iid: string): { readonly seat: SeatId; readonly zone: ZoneId } | null {
  let places = placesOf.get(table);
  if (!places) {
    places = new Map();
    for (const p of table.players) for (const zone of Object.keys(p.zones) as ZoneId[]) {
      const at = { seat: p.seat, zone };
      for (const x of p.zones[zone]) if (!places.has(x)) places.set(x, at);
    }
    for (const oldest of placesOf.keys()) { if (placesOf.size < 16) break; placesOf.delete(oldest); }
    placesOf.set(table, places);
  }
  return places.get(iid) ?? null;
}

function typeLineOf(table: TableState, iid: string): string {
  const c = table.cards[iid];
  const d = c && table.defs[defIdOf(c)];
  if (!c || !d) return '';
  // 708.2a / 708.4: a face-down permanent or spell is a creature with no other types (damage marks on it, "any target" can pick it); a face-down card in exile is nothing.
  if (c.faceDown) return zoneOf(table, iid)?.zone === 'exile' ? '' : 'Creature';
  return d.faces?.[c.faceIndex]?.typeLine ?? ownTypeLine(d);
}

/** What a die result feeds into, in words, from the effects after the roll ("Treasure tokens", "cards"). */
function rollThen(after: Effect[]): string | null {
  const uses = (a: unknown) => JSON.stringify(a ?? null).includes('"die_result"');
  for (const e of after) {
    if (e.kind === 'create_token' && uses(e.amount)) return `${e.token.name ?? 'token'} tokens`;
    if (e.kind === 'draw' && uses(e.amount)) return 'cards drawn';
    if ((e.kind === 'gain_life' || e.kind === 'lose_life') && uses(e.amount)) return e.kind === 'gain_life' ? 'life gained' : 'life lost';
    if (e.kind === 'damage' && uses(e.amount)) return 'damage';
  }
  return null;
}


/**
 * Does the object fit the words ("target commander", "creature you control", "nonland permanent an
 * opponent controls", "green creature that entered this turn")? The engine's one object matcher
 * (engine/objects.ts fitsObject) on the object as it is now (layers, when `charsOf` is given), plus
 * its zone and combat state. A restriction the engine can't check yet leaves the object in: the
 * players judge those, the engine never drops a legal target.
 */
function fitsSpec(
  table: TableState, iid: string, spec: ObjectSpec, controller: SeatId, zoneNow?: (iid: string) => string | undefined,
  extra: { /** The objects a `notThat` leaves out. Undefined with the key there: nobody can tell which, and it is said. */ leftOut?: string[]; /** Cards the resolving item itself exiled so far. */ exiledNow?: string[]; overlay?: RulesOverlay; charsOf?: (iid: string) => ObjInfo | null; sourceIid?: string | null; chosen?: Record<string, string>; /** How the item was cast (its X). */ cast?: CastInfo; /** What the item's trigger was about ("that creature's mana value"). */ context?: TriggerContext; /** Told each part of the words the engine couldn't check (said once, by the caller). */ unsure?: (why: string) => void; /** The resolving item's own numbers ("that creature's power" of its target), tried when the table alone can't say. */ amount?: (a: Amount) => number | null } = {},
): boolean {
  const zone = zoneNow ? zoneNow(iid) : zoneOf(table, iid)?.zone;
  if (!zone || (spec.zones ? !spec.zones.includes(zone as Zone) : zone !== (spec.zone ?? 'battlefield'))) return false;
  const card = table.cards[iid];
  if (!card) return false;
  const here = zone === 'battlefield';
  // Off the battlefield a card has its printed power and toughness ("a creature card with toughness 3 or less").
  const base = (here ? extra.charsOf?.(iid) : null) ?? objInfo(table, iid, here ? {} : { pt: currentPT(card, table.defs[defIdOf(card)], undefined) });
  if (!base) return false;
  // Off the battlefield, Maskwood Nexus makes your creature cards every creature type too.
  const everyType = !here && (extra.charsOf as { everyType?: Set<string> } | undefined)?.everyType?.has(iid);
  const info: ObjInfo = { ...base, typeLine: card.faceDown && !here ? '' : base.typeLine, ...(everyType ? { allCreatureTypes: true } : {}) };
  if (here) {
    const tm = turnMeta(table, extra.overlay, iid);
    info.enteredThisTurn = tm.enteredThisTurn;
    info.controlledThisTurn = tm.controlledThisTurn;
  }
  // "attacking", "blocking": from the current combat. With the engine running and no combat on
  // (a main phase), nothing is attacking or blocking (506.4): false, not "unknown".
  const combat = extra.overlay?.combat;
  for (const st of spec.is ?? []) {
    if (st !== 'attacking' && st !== 'blocking') continue;
    if (!here) return false;
    if (combat) {
      const yes = st === 'attacking' ? combat.attackers.some((a) => a.iid === iid) : !!combat.blockers[iid];
      if (!yes) return false;
    } else if (extra.overlay && table.step !== undefined) return false;
  }
  if (here && combat) { const a = combat.attackers.find((x) => x.iid === iid); info.attacking = !!a; if (a) info.attackingSeat = a.defender; }
  else if (here && extra.overlay && table.step !== undefined) info.attacking = false;
  // "that attacked this turn": from the turn's memory (508.1).
  const memory = extra.overlay?.memory;
  if (spec.attackedThisTurn && extra.overlay) info.attackedThisTurn = !!memory && memory.turn === table.turn && ((past) => {
    // (One that left and came back is a new object, which hasn't attacked: 400.7.)
    const came = past.reduce((at, e, k) => (e.kind === 'enters' && e.obj.iid === iid ? k : at), -1);
    return past.some((e, k) => k > came && e.kind === 'attacks' && e.obj.iid === iid);
  })(memory.events);
  // 702.171c: the creatures tapped to saddle a permanent this turn; none from before either of them last entered (400.7).
  if (spec.saddledThis && extra.overlay) {
    const past = memory && memory.turn === table.turn ? memory.events : [];
    // The Mount this ability came from left since (608.2h): the ones that saddled the old object, up to then.
    const left = extra.context?.srcLeft;
    const upTo = (x: string) => (left && x === extra.sourceIid ? (left.turn === table.turn ? left.at : 0) : past.length);
    const since = (x: string, end = past.length) => past.reduce((at, e, k) => (k < end && e.kind === 'enters' && e.obj.iid === x ? k : at), -1);
    info.saddled = past.flatMap((e, k) => (e.kind === 'keyword_action' && e.name === 'saddled_by' && e.obj?.iid && e.by?.includes(iid) && k > since(iid) && k < upTo(e.obj.iid) && k > since(e.obj.iid, upTo(e.obj.iid)) ? [e.obj.iid] : []));
  }
  // "the top card of your library".
  if (zone === 'library') { const lib = table.players[card.owner]?.zones.library ?? []; info.libraryPosition = lib[0] === iid ? 'top' : lib[lib.length - 1] === iid ? 'bottom' : 'middle'; }
  // "cards exiled with this": the links the engine keeps (hideaway, "exile until this leaves").
  if (zone === 'exile' && spec.exiledWith && extra.overlay) {
    // The engine keeps every such link itself, so a card with none wasn't exiled with this (one exiled by hand is returned by hand).
    info.exiledWith = [
      ...Object.entries(extra.overlay.hidden ?? {}).filter(([, x]) => x === iid).map(([s]) => s),
      ...(extra.overlay.delayed ?? []).flatMap((d) => { const by = d.exiledBy === undefined ? d.source : d.exiledBy; return by && d.objects.includes(iid) ? [by] : []; }),
      // A leaves-the-battlefield trigger: what its source held as it left, and nothing a new object with its id holds now.
      ...(extra.context?.exiledWith ? (extra.context.exiledWith.includes(iid) && extra.sourceIid ? [extra.sourceIid] : [])
        : extra.overlay.exiledWith?.[iid] ? [extra.overlay.exiledWith[iid]] : []),
      ...(extra.exiledNow?.includes(iid) && extra.sourceIid ? [extra.sourceIid] : []),
    ];
  }
  // "Tokens created with this", asked by a permanent that left: the ones of the object it was (rules/engine/run.ts notes which).
  const maker = spec.createdWith && info.createdWith ? sourceWas(table, extra.context, extra.sourceIid) : undefined;
  if (maker?.was && extra.sourceIid) info.createdWith = info.createdWith === objectKey(extra.sourceIid, maker) ? extra.sourceIid : undefined;
  const quantifier = /another/.test(spec.quantifier) ? 'another' : 'a';
  // What isn't about one object (how many, where, an "or player" part) is the caller's; every other part goes
  // to the matcher. A part nobody can check is said out loud, never dropped quietly.
  const kept = perObjectParts(spec, quantifier);
  let dropped = kept.dropped;
  const checked: ObjectSpec = { ...kept.checked };
  if (checked.is) checked.is = checked.is.filter((x) => x !== 'attacking' && x !== 'blocking');
  // "… defending player controls" on an attack trigger: the player that attack is about.
  if (checked.controller === 'defending_player' && extra.context?.player !== undefined) checked.controller = 'that_player';
  const unsure: string[] = [];
  const env = { table, overlay: extra.overlay, controller, sourceIid: extra.sourceIid ?? null, ...(extra.context ? { context: extra.context } : {}), ...(memory ? { memory } : {}), ...(extra.charsOf ? { infoOf: extra.charsOf } : {}), ...(extra.cast ? { cast: extra.cast } : {}) };
  const typesOf = (x: string | null | undefined): string[] | null => {
    const o = x ? ((zoneOf(table, x)?.zone === 'battlefield' ? extra.charsOf?.(x) : null) ?? objInfo(table, x)) : null;
    return o ? creatureTypes(o) : null;
  };
  const fit = fitsObject(checked, info, {
    controller, sourceIid: extra.sourceIid ?? null, unsure, ...(checked.notHost ? { attachedTo: hostOf(table, extra.overlay, extra.sourceIid, sourceWas(table, extra.context, extra.sourceIid)) } : {}), ...(extra.chosen ? { chosen: extra.chosen } : {}),
    // "A creature that player controls": the player the item's trigger is about.
    ...(extra.context?.player !== undefined ? { thatPlayer: extra.context.player } : {}),
    // "with the same name as that creature": the object the item is about.
    ...(checked.sameNameAs === 'that' && extra.context?.iid ? { thatIid: extra.context.iid } : {}),
    amount: (a) => evalAmount(a, env) ?? (extra.amount && typeof a === 'object' && 'stat' in a && 'of' in a ? extra.amount(a) : null),
    creatureTypesOf: (which) => {
      if (which === 'this') { const t = typesOf(extra.sourceIid); return t ? [t] : null; }
      if (which === 'that') return null;
      // The creatures that convoked this spell: as they are now, or as they were when it was cast if they left (608.2h).
      if (which === 'convoked') {
        if (!extra.cast?.convoked) return null;
        return extra.cast.convoked.flatMap((x) => { const t = zoneOf(table, x)?.zone === 'battlefield' ? typesOf(x) : extra.cast?.convokedTypes?.[x] ?? null; return t ? [t] : []; });
      }
      // 903.3: your commander(s), wherever they are.
      const cmd = Object.keys(table.cards).filter((x) => table.cards[x].commander && table.cards[x].owner === controller).flatMap((x) => { const t = typesOf(x); return t ? [t] : []; });
      return cmd.length ? cmd : null;
    },
  });
  if (spec.notThat && 'leftOut' in extra) { if (extra.leftOut?.includes(iid)) return false; if (!extra.leftOut) dropped = [...dropped, 'which ones "the others" leaves out']; }
  if (extra.unsure) for (const why of [...dropped, ...(fit === null ? unsure : [])]) extra.unsure(why);
  return fit !== false;
}

/** A description split into what the matcher takes and what nobody can check, once per description (asked for every permanent on every look). */
const partsCache = new WeakMap<ObjectSpec, { quantifier: 'a' | 'another'; dropped: readonly string[]; checked: ObjectSpec }>();
function perObjectParts(spec: ObjectSpec, quantifier: 'a' | 'another') {
  const known = partsCache.get(spec);
  if (known && known.quantifier === quantifier) return known;
  const dropped = Object.entries(spec).filter(([k, v]) => v !== undefined && !FITS_KEYS.has(k) && !NOT_PER_OBJECT.has(k)).map(([k, v]) => (k === 'other' ? `"${String(v)}"` : `"${k.replace(/([A-Z])/g, ' $1').toLowerCase()}"`));
  const checked = Object.fromEntries(Object.entries({ ...spec, quantifier, zone: undefined, count: undefined, min: undefined }).filter(([k, v]) => v !== undefined && FITS_KEYS.has(k))) as unknown as ObjectSpec;
  const parts = { quantifier, dropped, checked };
  partsCache.set(spec, parts);
  return parts;
}

/** The parts of a description fitsObject knows; the others are said out loud (never dropped quietly). */
const FITS_KEYS = new Set([
  'quantifier', 'types', 'anyTypes', 'notTypes', 'noun', 'subtypes', 'notSubtypes', 'supertypes', 'notSupertypes',
  'controller', 'owner', 'is', 'stat', 'stats', 'hasCounter', 'noCounters', 'named', 'hasKeyword', 'lacksKeyword', 'anyOf',
  'colors', 'notColors', 'toughnessOverPower', 'paid', 'enteredThisTurn', 'controlledThisTurn',
  'ofChosen', 'notOfChosen',
  'notThis', 'notHost', 'hasKeywordAny', 'attackedThisTurn', 'sharesCreatureTypeWith', 'attackingWhom', 'exiledWith', 'position', 'castFrom', 'notCastFrom', 'hasXInCost',
  'lacksCounter', 'sameNameAs', 'notNamed', 'manaCostIn', 'notController', 'createdWith', 'attachedWith',
  'notSharesCreatureTypeWith', 'saddledThis',
]);
/** Parts that aren't about one object: how many, where, the "or a player" part, limits on the whole choice (asked with the choice). */
const NOT_PER_OBJECT = new Set(['zone', 'zones', 'milledThisWay', 'notChosenThisWay', 'drawnThisTurn', 'count', 'min', 'orPlayer', 'notThat', 'sameController', 'shareCreatureType', 'totalManaValue', 'singleTarget', 'abilityKind', 'targets', 'countAmount', 'differentNames', 'differentManaValues', 'totalPower', 'differentControllers', 'notPutThereThisWay', 'oneOfEach']);

/**
 * Is a chosen target still legal (608.2b)? An object must still be in the
 * zone and still fit the description (a card that changed zones has a new
 * identity in Phase 2, and here it's simply not where it was). A player must
 * still be in the game.
 */
/** Target nouns that name something on the stack ("counter target spell", "… activated ability"). */
const STACK_NOUNS = new Set(['spell', 'spell_or_ability', 'ability']);
/** "Target creature or spell" (115.1): the alternatives of a description that name something on the stack; the others are permanents. */
export const stackAlts = (spec?: ObjectSpec): ObjectSpec[] => {
  if (!spec?.anyOf?.length) return [];
  // The words outside the alternatives bind every one of them ("target spell or nonland permanent an opponent
  // controls": the spell too must be an opponent's). What says how many, or where, is about the whole choice.
  const { anyOf, quantifier, count: _c, min: _m, countAmount: _a, zone: _z, noun: _n, orPlayer: _o, ...outer } = spec;
  void _c; void _m; void _a; void _z; void _n; void _o;
  return anyOf.filter((a) => STACK_NOUNS.has(a.noun ?? '')).map((a) => ({ ...outer, ...a, quantifier }));
};

/**
 * Whether a permanent can't be targeted by `by`'s spells and abilities: shroud (702.18a), hexproof
 * when `by` is an opponent (702.11b). Keywords as they are now (granted ones included) when known.
 */
export function shielded(table: TableState, iid: string, by: SeatId, charsOf?: (iid: string) => ObjInfo | null, item?: StackItem): boolean {
  const c = table.cards[iid];
  if (!c || !table.players.some((p) => p.zones.battlefield.includes(iid))) return false;
  const kws = (charsOf?.(iid)?.keywords ?? []).map((k) => k.toLowerCase());
  if (kws.includes('shroud')) return true;
  // 702.11d: "hexproof from [quality]": only an opponent's spells and abilities of that quality.
  if (c.controller !== by && item && hexproofFrom(table, iid, kws, item, itemQuality(table, item, charsOf))) return true;
  return c.controller !== by && kws.includes('hexproof');
}

/** What a spell is, or an ability's source is, for protection and "hexproof from" (702.16b): colours, types, controller. */
function itemQuality(table: TableState, item: StackItem, charsOf?: (iid: string) => ObjInfo | null): QualitySource | null {
  const src = item.source.iid;
  const o = src ? charsOf?.(src) ?? objInfo(table, src) : null;
  // (A spell's own mana value counts its X, and the half, face or face-down spell cast is what it is: 202.3e, 709.3b, 708.2a.)
  const spell = item.kind === 'spell' ? spellAsCast(table, item) : null;
  const other = spell && src && (item.cast?.faceDown || castPart(table.defs[defIdOf(table.cards[src])], item.cast));
  return o ? { ...sourceOf(o), ...(other ? sourceOf(spell) : spell?.manaValue !== undefined ? { manaValue: spell.manaValue } : {}), controller: item.controller } : null;
}

/** Protection from / hexproof from a quality of `item` on a permanent (702.16b, 702.11d). */
function shieldedFrom(table: TableState, iid: string, item: StackItem, extra: { overlay?: RulesOverlay; charsOf?: (iid: string) => ObjInfo | null }): boolean {
  const o = extra.charsOf?.(iid);
  if (!o?.keywords?.some((k) => / from /.test(k)) || !table.players.some((p) => p.zones.battlefield.includes(iid))) return false;
  return permanentUntargetable({ table, overlay: extra.overlay }, o.keywords, iid, o.controller, item.controller, itemQuality(table, item, extra.charsOf), { chars: extra.charsOf }) !== null;
}

/**
 * A spell on the stack as it is there: the half or face being cast gives it its types, colours and mana value
 * (709.3b, 712.8c), {X} counts as chosen (202.3e), a face-down one has none of its card's (708.2a), and its
 * controller is who cast it (112.2), whoever owns the card. Null when its card isn't known.
 */
export function spellAsCast(table: TableState, it: StackItem): ObjInfo | null {
  const card = it.source.iid ? table.cards[it.source.iid] : undefined;
  const def = card ? table.defs[defIdOf(card)] : undefined;
  if (it.kind !== 'spell' || !card || !def) return null;
  if (it.cast?.faceDown) return { ...partInfo(FACE_DOWN_PART), controller: it.controller, owner: card.owner };
  const part = castPart(def, it.cast);
  // (Its card waits where it was cast from, face up or not: the front, or both halves of a fused one, when no part says otherwise.)
  const front = def.faces?.[0], cost = part ? part.manaCost ?? '' : it.cast?.half === 'fuse' ? def.manaCost ?? '' : ownManaCost(def) ?? '';
  const value = part ? part.manaValue : defManaValue(def);
  const xs = (it.cast?.x ?? 0) * (cost.match(/\{X\}/g)?.length ?? 0);
  return {
    controller: it.controller, owner: card.owner, name: part?.name ?? front?.name ?? ownName(def), typeLine: part?.typeLine ?? front?.typeLine ?? ownTypeLine(def),
    colors: part?.colors ?? def.colors ?? [], manaCost: cost, hasXInCost: /\{X\}/.test(cost),
    ...(typeof value === 'number' ? { manaValue: value + xs } : {}),
  };
}

/** The parts of a spell target's words that are asked of the stack item itself, not of its card. */
const SAID_ABOVE = new Set(['quantifier', 'noun', 'controller', 'owner', 'zone', 'types', 'anyTypes', 'notTypes', 'targets', 'abilityKind', 'singleTarget', 'castFrom', 'notCastFrom', 'hasXInCost', 'count', 'orPlayer', 'anyOf', 'is', 'not']);
/**
 * Does a stack item fit a spell target's words ("target instant or sorcery spell", "target creature
 * spell", "target noncreature spell", "target spell an opponent controls", "activated ability")?
 */
export function stackItemFits(table: TableState, it: StackItem, spec: ObjectSpec, controller: SeatId, /** What a permanent is now, after layers (613). */ charsOf?: (iid: string) => ObjInfo | null): boolean {
  const isSpell = it.kind === 'spell';
  if (spec.noun === 'spell' && !isSpell) return false;
  if (spec.noun === 'ability' && isSpell) return false;
  if (spec.controller === 'you' && it.controller !== controller) return false;
  if (spec.controller === 'opponent' && it.controller === controller) return false;
  // "target activated ability" / "target triggered ability"; "with a single target".
  if (spec.abilityKind && it.kind !== spec.abilityKind) return false;
  // "that targets you or a creature you control": one of its targets is such a player or permanent (115.1).
  if (spec.targets && spec.targets.quantifier !== 'this') {
    const want = spec.targets;
    const hit = Object.values(it.targets).flat().some((t) => {
      if ('seat' in t) return orPlayerCovers(want.orPlayer, t.seat, controller);
      if (!('iid' in t)) return false;
      const o = (zoneOf(table, t.iid)?.zone === 'battlefield' ? charsOf?.(t.iid) : null) ?? objInfo(table, t.iid);
      return !!o && zoneOf(table, t.iid)?.zone === (want.zone ?? 'battlefield') && fitsObject({ ...want, quantifier: 'a', orPlayer: undefined, zone: undefined }, o, { controller, sourceIid: null }) !== false;
    });
    if (!hit) return false;
  }
  const card = it.source.iid ? table.cards[it.source.iid] : undefined;
  if (!isSpell) {
    if (spec.singleTarget && Object.values(it.targets).flat().length !== 1) return false;
    if (!spec.types?.length && !spec.anyTypes?.length && !spec.notTypes?.length) return true;
    // 113.7: "target ability from an enchantment source": the types are its source's (its card's, once the source has left).
    if (!card) return false;
    const from = ((zoneOf(table, it.source.iid!)?.zone === 'battlefield' ? charsOf?.(it.source.iid!)?.typeLine : undefined) ?? typeLineOf(table, it.source.iid!)).split(' — ')[0].toLowerCase();
    const is = (x: string) => new RegExp(`\\b${x.toLowerCase()}\\b`).test(from);
    return (spec.types ?? []).every(is) && (!spec.anyTypes?.length || spec.anyTypes.some(is)) && !(spec.notTypes ?? []).some(is);
  }
  // The half or face being cast gives the spell its types (709.3b, 712.8c): an Adventure is an instant or sorcery, not a creature spell.
  const as = spellAsCast(table, it);
  const front = (as?.typeLine ?? '').split(' — ')[0].toLowerCase();
  const has = (x: string) => new RegExp(`\\b${x.toLowerCase()}\\b`).test(front);
  if (spec.types && !spec.types.every(has)) return false;
  if (spec.anyTypes && !spec.anyTypes.some(has)) return false;
  if (spec.notTypes && spec.notTypes.some(has)) return false;
  // Everything else its words say of the object (colours, mana value, subtypes, "legendary", …) is of the half or face cast too
  // (709.3b, 712.6e; a face-down spell has none, 708.2a), by the matcher every permanent goes through: no part is passed over in silence.
  if (as) {
    // (The number may be one the table gives: "the number of cards in its controller's graveyard", of who cast this spell, 601.2c.)
    const amount = (a: Amount) => evalAmount(a, { table, controller, sourceIid: null, ...(charsOf ? { infoOf: charsOf } : {}) });
    const rest = Object.fromEntries(Object.entries(perObjectParts(spec, 'a').checked).filter(([k]) => !SAID_ABOVE.has(k))) as unknown as ObjectSpec;
    if (fitsObject({ ...rest, quantifier: 'a' }, as, { controller, sourceIid: null, amount }) === false) return false;
  }
  // Where it was cast from, {X} in its cost (for a spell).
  const from = it.cast?.from ?? 'hand';
  if (spec.castFrom && !spec.castFrom.includes(from as never)) return false;
  if (spec.notCastFrom && spec.notCastFrom.includes(from as never)) return false;
  if (spec.hasXInCost && !as?.hasXInCost) return false;
  if (spec.singleTarget && Object.values(it.targets).flat().length !== 1) return false;
  return true;
}

/** Does a description's "or player" part ("target opponent or creature …") cover this seat? */
export function orPlayerCovers(orPlayer: string | undefined, seat: SeatId, controller: SeatId): boolean {
  if (!orPlayer) return false;
  if (orPlayer === 'opponent' || orPlayer === 'each_opponent' || orPlayer === 'target_opponent') return seat !== controller;
  if (orPlayer === 'you') return seat === controller;
  return true;
}

export function targetLegal(
  table: TableState, item: StackItem, slot: TargetSlot, t: Target, live: SeatId[], onStack: string[] = [],
  extra: { /** The stack itself, to judge a spell or ability by its words again as this resolves (608.2b). */ stackItems?: StackItem[]; overlay?: RulesOverlay; charsOf?: (iid: string) => ObjInfo | null; /** Why this player can't be the target (shroud, hexproof, protection: rules/engine/protection.ts), or null. */ playerShield?: (seat: SeatId, by: SeatId, src: QualitySource | null) => string | null; rules?: import('../engine/restrictions').TableRules; unsure?: (why: string) => void } = {},
): boolean {
  // A player with hexproof or shroud, a permanent under a "can't be the target" rule (702.11c, 702.18a).
  if (extra.rules?.untargetable(t, item.controller)) return false;
  // 400.7, 608.2b: it left the zone it was targeted in; the card that came back is another object.
  if ('iid' in t && t.gone) return false;
  if ('stackId' in t) return slot.kind === 'object' && (STACK_NOUNS.has(slot.spec?.noun ?? '') || stackAlts(slot.spec).length > 0) && onStack.includes(t.stackId) && t.stackId !== item.id
    // 608.2b: still what the words ask for: "target spell that targets a permanent you control", whose own target has left since.
    && (!extra.stackItems || extra.stackItems.some((x) => x.id === t.stackId && (STACK_NOUNS.has(slot.spec!.noun ?? '') ? [slot.spec!] : stackAlts(slot.spec)).some((w) => stackItemFits(table, x, w, item.controller, extra.charsOf))));
  if (STACK_NOUNS.has(slot.spec?.noun ?? '')) return false;
  // 702.11b, 702.18a: hexproof (an opponent's spells and abilities) and shroud (anyone's).
  if ('iid' in t && shielded(table, t.iid, item.controller, extra.charsOf, item)) return false;
  // 702.16b, 702.11d: protection from, and "hexproof from", a quality of the spell or of the ability's source.
  if ('iid' in t && shieldedFrom(table, t.iid, item, extra)) return false;
  const e = item.effects[slot.effectIndex];
  if ('seat' in t) {
    if (!live.includes(t.seat)) return false;
    if ((extra.playerShield ?? extra.rules?.playerShield)?.(t.seat, item.controller, itemQuality(table, item, extra.charsOf))) return false;
    // "target opponent, creature an opponent controls, or planeswalker an opponent controls" (All Will Be One).
    if (slot.kind === 'object') return orPlayerCovers(slot.spec?.orPlayer, t.seat, item.controller);
    return !(whoOf(e) === 'target_opponent' && t.seat === item.controller);
  }
  if (slot.kind === 'player') return false;
  if (slot.kind === 'any') {
    if (!('iid' in t)) return false;
    // 115.4, 613: what it is now (a God that isn't a creature at the moment is no "any target").
    const tl = (extra.charsOf?.(t.iid)?.typeLine ?? typeLineOf(table, t.iid)).toLowerCase();
    const kinds = whoOf(e) === 'target_player_or_planeswalker' ? /\bplaneswalker\b/ : /\b(creature|planeswalker|battle)\b/;
    return zoneOf(table, t.iid)?.zone === 'battlefield' && kinds.test(tl);
  }
  // "Target artifact a player controls and target artifact card in that player's graveyard" (601.2c): the two go together:
  // a permanent whose controller has no such card, or a card of anyone but the first target's controller, is no legal choice.
  if (e?.kind === 'trade_for_card' && 'iid' in t) {
    const holder = (iid: string) => extra.charsOf?.(iid)?.controller ?? table.cards[iid]?.controller;
    const seen = { ...extra, sourceIid: item.source.iid };
    const card = (iid: string) => fitsSpec(table, iid, { ...e.b, owner: undefined }, item.controller, undefined, seen);
    const permanent = (iid: string) => fitsSpec(table, iid, e.a, item.controller, undefined, seen);
    if (slot.slot.startsWith('t')) return permanent(t.iid) && (table.players[holder(t.iid)]?.zones.graveyard ?? []).some(card);
    const first = (item.targets[`t${slot.effectIndex}`] ?? [])[0], seat = table.cards[t.iid]?.owner;
    if (!card(t.iid)) return false;
    return first && 'iid' in first ? !first.gone && zoneOf(table, first.iid)?.zone === 'battlefield' && holder(first.iid) === seat
      : table.players.some((p) => p.zones.battlefield.some((x) => holder(x) === seat && permanent(x)));
  }
  // A permanent is judged by the alternatives that name permanents ("creature or spell": never by "spell").
  const own = slot.otherThanTargets ? { ...slot.spec!, quantifier: 'target' as const } : slot.spec!;
  const spec = stackAlts(slot.spec).length ? { ...own, anyOf: slot.spec!.anyOf!.filter((a) => !STACK_NOUNS.has(a.noun ?? '')) } : own;
  if (slot.spec?.anyOf?.length && !spec.anyOf!.length) return false;
  return 'iid' in t && fitsSpec(table, t.iid, spec, item.controller, undefined, { ...extra, sourceIid: item.source.iid, ...(item.cast ? { cast: item.cast } : {}), ...(item.context ? { context: item.context } : {}) });
}

function costText(costs: Cost[], amount: (a: Amount) => number | null): string {
  return costs.map((c) => {
    if (c.kind === 'mana') return c.mana;
    if (c.kind === 'mana_amount') { const n = amount(c.amount); return n === null ? '{X}' : `{${n}}`; }
    if (c.kind === 'pay_life') return `${amount(c.amount) ?? 'X'} life`;
    return c.kind.replace(/_/g, ' ');
  }).join(', ');
}

/** A cost as an instruction, as the card words it ("pay {2}", "pay {2} and 2 life", "sacrifice 3 nonland permanents", "discard a card"). */
function costSentence(costs: Cost[], amount: (a: Amount) => number | null): string {
  const thing = (what: ObjectSpec | undefined, n: number, noun: string): string => {
    const kind = `${(what?.is ?? []).filter((x) => x === 'untapped').map(() => 'untapped ').join('')}${(what?.notTypes ?? []).map((t) => `non${t} `).join('')}${[...(what?.types ?? []), ...(what?.anyTypes ?? [])].join(' or ') || (what?.subtypes ?? []).join(' or ') || noun}`;
    return n > 1 ? `${n} ${kind}s` : `${/^[aeiou]/i.test(kind) ? 'an' : 'a'} ${kind}`;
  };
  const many = (what: ObjectSpec) => (typeof what.count === 'number' ? what.count : what.count === 'X' ? amount('X') ?? 1 : 1);
  const self = (what: ObjectSpec) => what.quantifier === 'this' || what.quantifier === 'that';
  const parts = costs.map((c) => {
    if (c.kind === 'unparsed') return /^\{/.test(c.text) ? `pay ${c.text}` : c.text.replace(/\.$/, '').replace(/^[A-Z]/, (m) => m.toLowerCase());
    if (c.kind === 'discard') {
      const n = amount(c.amount);
      const card = c.what && !self(c.what) ? `${thing({ ...c.what, is: undefined } as ObjectSpec, 1, '').trim()} card`.replace(/^(an?) card$/, 'a card') : 'a card';
      return n === 1 ? `discard ${card}` : `discard ${n ?? 'X'} cards`;
    }
    if (c.kind === 'sacrifice') return self(c.what) ? 'sacrifice it' : `sacrifice ${thing(c.what, many(c.what), 'permanent')}`;
    if (c.kind === 'return_to_hand') return self(c.what) ? "return it to its owner's hand" : `return ${thing(c.what, many(c.what), 'permanent')} to its owner's hand`;
    if (c.kind === 'exile') return self(c.what) ? 'exile it' : `exile ${thing(c.what, many(c.what), c.what.zone && c.what.zone !== 'battlefield' ? 'card' : 'permanent')}${c.what.zone && c.what.zone !== 'battlefield' ? ` from your ${c.what.zone}` : ''}`;
    if (c.kind === 'behold') return `behold ${specWords(c.what)}${c.exile ? ' and exile it' : ''}`;
    if (c.kind === 'tap_other') return `tap ${thing({ ...c.what, is: ['untapped'] } as ObjectSpec, many(c.what), 'permanent')}`;
    if (c.kind === 'untap_other') return `untap ${thing(c.what, many(c.what), 'permanent')}`;
    if (c.kind === 'tap' || c.kind === 'untap') return `${c.kind} it`;
    if (c.kind === 'mill') { const n = amount(c.amount); return `mill ${n === 1 ? 'a card' : `${n ?? 'X'} cards`}`; }
    if (c.kind === 'remove_counters') { const n = amount(c.amount); return `remove ${n === 1 ? `a ${c.counter} counter` : `${n ?? 'X'} ${c.counter} counters`}`; }
    if (c.kind === 'put_counters') { const n = amount(c.amount); return `put ${n === 1 ? `a ${c.counter} counter` : `${n ?? 'X'} ${c.counter} counters`} on ${self(c.on) ? 'it' : thing(c.on, 1, 'permanent')}`; }
    if (c.kind === 'add_mana') return `add ${c.produces.join('')}`;
    if (c.kind === 'reveal') return `reveal ${thing(c.what, many(c.what), 'card')}`;
    if (c.kind === 'one_of') return c.options.map((o) => costSentence(o, amount)).join(' or ');
    if (isEnergy(c)) return `pay ${energyOf(c, amount) ?? 'X'} {E}`;
    return `pay ${costText([c], amount)}`;
  });
  // "pay {2}, pay 2 life" reads "pay {2} and 2 life".
  return parts.map((w, k) => (k && w.startsWith('pay ') && parts[k - 1].startsWith('pay ') ? w.slice(4) : w)).join(parts.length === 2 ? ' and ' : ', ');
}

/** Energy ({E}, 107.14), and how much of it. */

function describeSpec(s: ObjectSpec): string {
  const what = [...(s.types ?? []), ...(s.anyTypes ?? [])].join(' or ') || s.noun || 'permanent';
  return `${s.quantifier === 'a' || s.quantifier === 'chosen' ? 'a' : s.quantifier} ${what}`;
}

const COLOURS = ['white', 'blue', 'black', 'red', 'green'];
const CARD_TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'instant', 'kindred', 'land', 'planeswalker', 'sorcery'];
const BASIC_LAND_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];

/**
 * What can be chosen for "choose a colour / creature type / card type / card name / basic land
 * type". Creature types: every one there is, those on the cards `seat` knows first. Names: the ones on
 * the cards `seat` knows, in alphabetical order.
 */
export function choiceOptions(table: TableState, choice: string, seat: SeatId): string[] {
  switch (choice) {
    case 'color': return COLOURS;
    case 'card_type': return CARD_TYPES;
    case 'basic_land_type': return BASIC_LAND_TYPES;
    case 'creature_type': {
      // 205.3m: any creature type may be named. The ones on this table's cards come first (they are
      // the ones that matter here), then every other type, each list in alphabetical order.
      const real = new Set(CREATURE_TYPES);
      const here = new Set<string>();
      for (const d of knownDefs(table, seat)) {
        // Each face on its own ("Creature — Elf Druid // Land"): only a creature's or a kindred card's subtypes.
        for (const tl of [d.typeLine, ...(d.faces ?? []).map((f) => f.typeLine)].flatMap((x) => (x ?? '').split(' // '))) {
          const [front, back = ''] = tl.split(' — ');
          if (!/\b(Creature|Kindred|Tribal)\b/.test(front)) continue;
          if (/\bTime Lord\b/.test(back)) here.add('Time Lord');
          for (const t of back.replace(/\bTime Lord\b/, '').split(/\s+/).filter(Boolean)) if (real.has(t.replace(/’/g, "'"))) here.add(t.replace(/’/g, "'"));
        }
      }
      return [...[...here].sort(), ...CREATURE_TYPES.filter((t) => !here.has(t))];
    }
    case 'card_name':
    case 'name':
      return [...new Set(knownDefs(table, seat).filter((d) => !d.id.startsWith('token:')).flatMap((d) => namesOf(d)))].sort();
    default: return [];
  }
}
/** The answer to "choose …": one of the options, or a card name that was typed (201.4: any card's), spelled as an option is when it is one. */
export function optionSaid(options: string[], a: unknown): string | undefined {
  if (typeof a === 'number') return options[a];
  const typed = Array.isArray(a) && typeof a[0] === 'string' ? a[0].trim() : '';
  return typed ? options.find((o) => o.toLowerCase() === typed.toLowerCase()) ?? typed : undefined;
}

/** The cards a player may be offered by name: everything they own, and what lies open. (Every card at the table would tell them the other decks.) */
function knownDefs(table: TableState, seat: SeatId): CardDef[] {
  const ids = new Set<string>();
  for (const c of Object.values(table.cards)) if (c.owner === seat) ids.add(c.defId);
  for (const p of table.players) for (const z of ['battlefield', 'graveyard', 'exile', 'command'] as const) for (const iid of p.zones[z]) {
    const c = table.cards[iid];
    if (c && !c.faceDown) { ids.add(c.defId); if (c.copyOf) ids.add(c.copyOf); }
  }
  return [...ids].flatMap((id) => table.defs[id] ?? []);
}

/** "this way" totals, built up while one item resolves. */
interface Tally {
  life_lost_this_way: number;
  life_gained_this_way: number;
  damage_dealt_this_way: number;
  cards_drawn_this_way: number;
  die_result?: number;
  /** Whether the last "you may" / "unless pays" was done. */
  did?: boolean;
  /** "Choose a number": the number chosen. */
  number_chosen?: number;
  cards_discarded_this_way: number;
  sacrificed_this_way: number;
  destroyed_this_way: number;
  /** The cards discarded as this resolves, and how many each player discarded / drew ("the greatest number a player discarded this way"). */
  discarded: string[];
  discardedBy: Record<number, number>;
  /** The number each player chose in secret, once all are in. */
  secretNumbers?: Record<number, number>;
  drawnBy: Record<number, number>;
  exiled_this_way?: number;
}

/** The totals "this way" counts, with the instructions that add to them. */
const TALLIED = {
  life_lost_this_way: /"kind":"(lose_life|damage|pay_life|fight|exchange_life|set_life)"/, life_gained_this_way: /"kind":"(gain_life|damage|fight|exchange_life|set_life)"/,
  damage_dealt_this_way: /"kind":"(damage|fight)"/, cards_drawn_this_way: /"kind":"draw"/, cards_discarded_this_way: /"kind":"discard"/,
  sacrificed_this_way: /"kind":"sacrifice(_rest)?"/, destroyed_this_way: /"kind":"destroy"/,
};

/**
 * The source's name in a question. A permanent that is a copy says which card it is too: "Lab Mirror (a copy of
 * Lab Banner)", since the card it copies is often on the battlefield as well.
 */
export function sourceName(table: TableState, source: StackItem['source']): string {
  const c = source.iid ? table.cards[source.iid] : undefined;
  const printed = c?.copyOf && !c.faceDown && !c.isToken ? table.defs[c.defId]?.name : undefined;
  // (An ability a delayed effect made keeps its card's name, without the engine's note.)
  return printed && printed !== source.name ? `${printed} (a copy of ${source.name})` : source.name.replace(/ \(delayed\)$/, '');
}

export function resolveItem(table: TableState, item: StackItem, ctx: ResolveContext = {}): Resolution {
  // 113.7a, 608.2h: "if you cast it", "X": how the source that left was cast, whatever has its id now.
  if (item.kind !== 'spell' && !item.cast && item.context?.srcLki?.cast) item = { ...item, cast: item.context.srcLki.cast };
  // 101.4, 608.2e: "each player / each opponent" goes active player first, then in turn order (the goldfish last).
  const apnap = turnRank(table.activeSeat, table.players.length);
  const live = [...(ctx.live ?? table.players.map((p) => p.seat))].sort((a, b) => apnap(a) - apnap(b));
  const slots = targetSlots(item.effects);
  const legal: Record<string, Target[]> = {};
  for (const s of slots) legal[s.slot] = (item.targets[s.slot] ?? []).filter((t) => targetLegal(table, item, s, t, live, ctx.onStack ?? [], { overlay: ctx.overlay, charsOf: ctx.charsOf, rules: ctx.rules, ...(ctx.stackItems ? { stackItems: ctx.stackItems } : {}) }));
  // Later parts naming the same target player as an earlier part read that part's choice.
  for (const [alias, slot] of Object.entries(playerSlotAliases(item.effects))) if (!(alias in legal)) legal[alias] = legal[slot] ?? [];

  // 608.2b: if every target is illegal, the whole thing doesn't resolve ("fizzles").
  const chosen = slots.flatMap((s) => item.targets[s.slot] ?? []);
  // (Checked as it begins to resolve; a resolution already under way goes on, 608.2.)
  if (!ctx.begun && chosen.length > 0 && slots.every((s) => legal[s.slot].length === 0)) {
    return { outcome: 'fizzled', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [] };
  }

  const out: Resolution = { outcome: 'resolved', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [] };
  const me = item.controller;
  const srcName = sourceName(table, item.source);
  let optionalDeclined = false;
  const opponents = live.filter((x) => x !== me);
  const context: TriggerContext = { ...(withReturned(table, item.context) ?? {}) };
  /**
   * 608.2c, 608.2h: an instruction meets the board as the ones before it left it. `table` and `ctx` (the overlay, the
   * characteristics, the turn's memory, the "can't" rules) ARE that board: `catchUp` moves them on before each
   * instruction, from this resolution's events as they really happen (614.6: regenerated, exiled instead, doubled).
   * `done`: how many of those events they hold already. `nowBoard()`: with what the instruction under way did so far too.
   * Without `ctx.boardSoFar` (a bare call) they stay as the resolution found them.
   */
  const table0 = table;
  const chars0 = ctx.charsOf;
  /** 608.2b: whose a target was as this began to resolve: that says which player's target it is, whoever got it since. */
  const aimedUnder = (iid: string): SeatId | undefined => chars0?.(iid)?.controller ?? table0.cards[iid]?.controller;
  let done: { table: number; overlay: number; game: number } = { table: 0, overlay: 0, game: 0 };
  /** An event the board already holds was changed: it has to be worked out again. */
  let stale = false;
  /** The board `done` stands for. */
  let caughtUp: ReturnType<NonNullable<ResolveContext['boardSoFar']>> | null = null;
  let nowKept: { key: string; board: ReturnType<NonNullable<ResolveContext['boardSoFar']>> } | null = null;
  const wholeBoard = () => {
    if (!ctx.boardSoFar || (!out.tableEvents.length && !out.overlayEvents.length && !out.gameEvents?.length)) return null;
    const key = `${out.tableEvents.length}/${out.overlayEvents.length}/${out.gameEvents?.length ?? 0}`;
    if (nowKept?.key !== key) {
      // (On from the board of the last instruction; from the start when a doubler's tokens have to be lined up anew.)
      const from = !stale && caughtUp && !caughtUp.twins ? caughtUp : undefined;
      const of = { by: item.source.iid, copies: out.copies, ...(Object.keys(renamed).length ? { renamed: true } : {}), ...(from ? { from } : {}) };
      nowKept = { key, board: from ? ctx.boardSoFar(sinceTable(), sinceOverlay(), (out.gameEvents ?? []).slice(done.game), of) : ctx.boardSoFar(out.tableEvents, out.overlayEvents, out.gameEvents ?? [], of) };
    }
    return nowKept.board;
  };
  /** The board with what the instruction under way did so far; null when it did nothing yet: `table` and `ctx` are it. */
  const nowBoard = () => (stale || out.tableEvents.length !== done.table || out.overlayEvents.length !== done.overlay || (out.gameEvents?.length ?? 0) !== done.game ? wholeBoard() : null);
  /** Every table event of this resolution, as it really happens (614.6). */
  const eventsReally = (): TableEvent[] => wholeBoard()?.events ?? out.tableEvents;
  /** What the instruction under way did so far, on top of the board it found. */
  const sinceTable = () => out.tableEvents.slice(done.table);
  const sinceOverlay = () => out.overlayEvents.slice(done.overlay);
  /** 608.2h: what left the battlefield while this resolves, as it last was there, with its card as it lay there (its controller, what it was a copy of). */
  const leftHere: Record<string, { info: ObjInfo; card: TableState['cards'][string] }> = {};
  /** Cards that got a new id in a library this resolution looked into (400.7). */
  const renamed: TableState['cards'] = {};
  /** The tokens a replacement effect added (a doubler), each with the one of this resolution's own that stands for it. */
  let twins: Map<string, string> = new Map();
  /** A spell this resolution sent back to the hand it was cast from moves no card on the table, but it is no spell any more (601.2a): counted there now. */
  const offStack = () => {
    const spells = ctx.overlay?.spells;
    if (spells?.some((x) => moved[x])) ctx = { ...ctx, overlay: { ...ctx.overlay!, spells: spells.filter((x) => !moved[x]) } };
  };
  const catchUp = () => {
    const b = nowBoard();
    if (!b) return;
    const was = table, wasChars = ctx.charsOf, wasCtx = ctx;
    const there = new Set(b.table.players.flatMap((p) => p.zones.battlefield));
    for (const p of was.players) for (const iid of p.zones.battlefield) {
      if (there.has(iid)) continue;
      const info = wasChars?.(iid) ?? objInfo(was, iid, { pt: currentPT(was.cards[iid], was.defs[defIdOf(was.cards[iid])], wasCtx.overlay) });
      if (info) leftHere[iid] = { info: asItLeft(was, wasCtx.overlay, iid, info), card: was.cards[iid] };
    }
    const moves = stale ? out.tableEvents : sinceTable();
    caughtUp = b;
    stale = false;
    done = { table: out.tableEvents.length, overlay: out.overlayEvents.length, game: out.gameEvents?.length ?? 0 };
    // (A token that stopped existing is still known by its id: "its controller", "that token".)
    table = { ...b.table, cards: { ...was.cards, ...renamed, ...b.table.cards } };
    twins = b.twins ?? twins;
    ctx = { ...ctx, overlay: b.overlay, memory: b.memory, charsOf: b.charsOf, keywordsOf: b.keywordsOf, drawInstead: ctx.drawInstead && b.drawInstead, lifeReplaced: b.lifeReplaced, ...(ctx.rules ? { rules: { ...ctx.rules, ...b.rules, uncounterable: ctx.rules.uncounterable } } : {}) };
    for (const iid of Object.keys(controlNow)) delete controlNow[iid]; // (the characteristics say it now)
    asReallyMoved(was, moves);
    asReallyDrawn(was, moves, b.happened);
    offStack();
  };
  /** Per player: whether they did what the last "each player …" effect asked (sacrificed, discarded). */
  const didBy: Record<number, boolean> = {};
  /** The player an enclosing "that player may …" is about, while its effects run. */
  let mayBy: SeatId | null = null;
  const tally: Tally = { life_lost_this_way: 0, life_gained_this_way: 0, damage_dealt_this_way: 0, cards_drawn_this_way: 0, cards_discarded_this_way: 0, sacrificed_this_way: (item.cast ?? context.cast)?.sacrificed ?? 0, destroyed_this_way: 0, discarded: [], discardedBy: {}, drawnBy: {}, exiled_this_way: 0 };
  // A "when you do" ability after a roll: "where X is the result" is the roll that made it trigger.
  if (context.die !== undefined) tally.die_result = context.die;
  /** 120.4a / 120.10: the excess damage this resolution dealt, per permanent. */
  const excessBy: Record<string, number> = {};
  const manual = (why: string) => { out.manual.push(`${item.source.name}: ${why}`); };
  const kw = (iid: string | null | undefined): string[] => {
    if (!iid) return [];
    let now = ctx.keywordsOf?.(iid) ?? [];
    // 608.2c: with what this item's own earlier instructions already gave or took away ("it gains indestructible …
    // destroy all creatures": the grant is an overlay event applied only after the whole resolution).
    for (const ev of sinceOverlay()) {
      if (ev.type !== 'effect' || !('iid' in ev.effect) || ev.effect.iid !== iid || ('whileCounter' in ev.effect && ev.effect.whileCounter)) continue;
      const f = ev.effect;
      if (f.kind === 'grant') { const gone = f.remove; now = [...(f.removeAll ? [] : gone ? now.filter((k) => !gone.includes(k)) : now), ...f.keywords]; }
      else if (f.kind === 'becomes' && f.loseAbilities) now = [...(f.keywords ?? [])];
    }
    return now;
  };
  // Libraries change as this item resolves (draws, scry); track them so later effects see the new top.
  const library: Record<number, string[]> = { [GOLDFISH]: [], ...Object.fromEntries(table.players.map((p) => [p.seat, [...p.zones.library]])) };
  // A seat with no player entry (the goldfish at a solo table, GOLDFISH = -1) has no cards anywhere:
  // zone effects on it do nothing, and it's named "the goldfish".
  const EMPTY: TableState['players'][number]['zones'] = { library: [], hand: [], battlefield: [], graveyard: [], exile: [], command: [] };
  const zonesOf = (seat: SeatId) => table.players[seat]?.zones ?? EMPTY;
  const seatName = (seat: SeatId) => table.players[seat]?.name ?? 'the goldfish';
  const hasCards = (seat: SeatId) => !!table.players[seat] && !table.players[seat].lost;

  /** Every card this resolution milled (608.2c: "from among those cards"), whatever was done since. */
  const milledNow: string[] = [];
  /** What this resolution destroyed. */
  let destroyedNow: string[] = [];
  /** All that `exiled_this_way` counts, tokens too. */
  const exiledSo: string[] = [];
  /** The cards this resolution itself drew. */
  const drawnNow = new Set<string>();
  /** Where this resolution put cards so far (the table shows it only once it is done). Here because the first question may come before anything is done. */
  const moved: Record<string, ZoneId | 'gone'> = {};
  /** Cards put into a hand in place of a draw (614.11). */
  const foundNow = new Set<string>();

  /** The name of a card or permanent in anything a player reads: a face-down one by what it is, "Face-down creature 2" (708.2), never "it". (`objInfo` is for the rules: a face-down permanent has no name there.) */
  const called = (iid: string, or = ''): string => publicName(table, iid, or);

  let asked = 0;
  /** 614.6: where each card this resolution moved really is: a regenerated permanent stayed, a card was exiled instead. */
  const asReallyMoved = (was: TableState, moves: TableEvent[]) => {
    for (const iid of new Set(moves.flatMap((e) => (e.type === 'move' ? e.iids : [])))) {
      if (moved[iid] === undefined) continue;
      const z = zoneOf(table, iid)?.zone;
      if (!z) { if (table.cards[iid]?.isToken) moved[iid] = 'gone'; continue; }
      const stayed = z === 'battlefield' && zoneOf(was, iid)?.zone === 'battlefield' && moved[iid] !== 'battlefield';
      if (stayed) delete moved[iid]; else moved[iid] = z;
    }
    const saved = destroyedNow.filter((iid) => moved[iid] === undefined && zoneOf(table, iid)?.zone === 'battlefield');
    if (saved.length) {
      destroyedNow = destroyedNow.filter((iid) => !saved.includes(iid));
      tally.destroyed_this_way = Math.max(0, tally.destroyed_this_way - saved.length);
      if (!destroyedNow.length && moves.some((e) => e.type === 'move' && e.destroy)) tally.did = false;
    }
  };
  /** 614.6, 614.11: the cards really drawn and milled: none past a limit, twice as many under a doubler, another player's instead. */
  const asReallyDrawn = (was: TableState, moves: TableEvent[], happened: GameEvent[]) => {
    const asked = new Set(moves.flatMap((e) => (e.type === 'draw' || e.type === 'mill' ? [e.seat] : [])));
    if (!asked.size) return;
    for (const p of was.players) {
      const left = new Set(table.players[p.seat]?.zones.library ?? []);
      for (const iid of p.zones.library) {
        if (left.has(iid)) {
          // It was to be drawn or milled, and wasn't.
          if (!moved[iid] || moved[iid] === 'library' || castFromLibrary.includes(iid) || !moves.some((e) => (e.type === 'draw' || e.type === 'mill') && e.seat === p.seat)) continue;
          delete moved[iid];
          drawnNow.delete(iid);
          if (milledNow.includes(iid)) milledNow.splice(milledNow.indexOf(iid), 1);
          if (Array.isArray(lastAffected)) lastAffected = lastAffected.filter((x) => x !== iid);
        } else {
          const z = zoneOf(table, iid)?.zone;
          if (!z || moved[iid] === z) continue;
          const wasMilled = moved[iid] === undefined && z !== 'hand';
          moved[iid] = z;
          if (z === 'hand' && !foundNow.has(iid)) drawnNow.add(iid);
          else if (wasMilled) { milledNow.push(iid); if (Array.isArray(lastAffected) && moves.some((e) => e.type === 'mill' && e.seat === p.seat)) lastAffected = [...lastAffected, iid]; }
        }
      }
      if (left.size !== library[p.seat].length || library[p.seat].some((x) => !left.has(x))) library[p.seat] = (table.players[p.seat]?.zones.library ?? []).filter((x) => !castFromLibrary.includes(x));
    }
    for (const seat of Object.keys(tally.drawnBy).map(Number)) {
      if (!asked.has(seat) || !table.players[seat]) continue;
      const really = happened.filter((e) => e.kind === 'draws' && e.seat === seat).length;
      tally.cards_drawn_this_way += really - tally.drawnBy[seat];
      tally.drawnBy[seat] = really;
      if (moves.some((e) => e.type === 'draw' && e.seat === seat)) didBy[seat] = really > 0;
    }
  };
  /** What the players asked so far in this resolution answered: the next one asked the same knows it (101.4b, 608.2e). */
  const told: Told[] = [];
  /** Which time round this is, inside "repeat this N times": what was answered in an earlier round isn't about this one. */
  let passNo = 0;
  /** The effect being carried out. */
  let effectNow: Effect | null = null;
  /** A question without the name in front ("Ana: draw a card?" → "draw a card?"). */
  // (101.4b: the same question to each player, though only some of them are told what it costs them, "If you do: … damage to you".)
  const bare = (q: Question) => q.text.replace(`${seatName(q.seat)}: `, '').replace(/ If you do: .*$/s, '');
  /** In plain sight: an answer that names it gives nothing away. */
  const open = (x: string) => /^p-?\d+$/.test(x) || Object.values(table.players).some((p) => (['battlefield', 'graveyard', 'exile', 'command'] as const).some((z) => p.zones[z].includes(x))) && !table.cards[x]?.faceDown;
  const calledNow = (x: string) => (/^p-?\d+$/.test(x) ? seatName(Number(x.slice(1)) as SeatId) : called(x, ''));
  /** What a player chose, for the ones who choose after them (choices.ts). */
  const tell = (q: Question, a: Answer) => { const said = saidOf(q, a, open, calledNow); if (said) told.push({ by: effectNow, pass: passNo, seat: q.seat, kind: q.kind, ...(q.ask ? { key: q.ask.key } : {}), words: bare(q), ...said }); };
  /** The same when there was only one possible choice, so it wasn't asked: the next player knows it all the same. */
  const tellForced = (seat: SeatId, ids: string[]) => { if (ids.length && ids.every(open)) told.push({ by: effectNow, pass: passNo, seat, kind: 'choose_objects', chose: ids.map(calledNow).filter(Boolean) }); };
  /** The tokens this resolution made so far: see `madeFitting`. */
  const madeSoFar: { iid: string; seat: SeatId; def: CardDef; tapped: boolean }[] = [];
  /**
   * 608.2c: the table shows a resolution only once it is done, so the question itself tells the player what they would know
   * at that moment: the cards they drew or found and the ones milled so far, and what players asked the same before them chose.
   */
  const known = (q: Question): Question => {
    const names = (xs: Iterable<string>) => [...xs].map((x) => called(x)).filter(Boolean);
    // (Whatever did it, a draw of its own or part of a keyword action, as conniving: the table still has the card in the library.)
    const cameTo = (z: ZoneId, seat?: SeatId) => table0.players.filter((p) => seat === undefined || p.seat === seat).flatMap((p) => p.zones.library.filter((x) => moved[x] === z));
    const drawn = q.drawn ?? names(new Set([...[...drawnNow, ...foundNow].filter((x) => table.cards[x]?.owner === q.seat && (moved[x] === 'hand' || (drawnNow.has(x) && tally.discarded.includes(x)))), ...cameTo('hand', q.seat)]));
    const milled = names(new Set([...milledNow, ...cameTo('graveyard').filter((x) => !drawnNow.has(x) && !tally.discarded.includes(x))]));
    // (608.2c: what was revealed, or exiled face up, on the way: everybody has seen it before this is answered.)
    const inQuestion = 'among' in q ? new Set(q.among) : q.kind === 'dig' ? new Set(q.cards) : q.kind === 'order_items' ? new Set(q.items.map((x) => x.id)) : null;
    const revealed = names(new Set(out.tableEvents.flatMap((ev) => (ev.type === 'reveal' || (ev.type === 'move' && ev.to === 'exile' && !ev.faceDown) ? ev.iids.filter((x) => ev.type === 'reveal' || zoneOf(table, x)?.zone === 'library') : [])).filter((x) => !inQuestion?.has(x))))
      .filter((n) => !drawn.includes(n) && !milled.includes(n) && !q.text.includes(n));
    // The same, by whose card it is ("each player exiles the top card of their library"), with what went from a library into
    // exile face up: a card that stays there and can't be chosen is in no list otherwise.
    const shownBy: NonNullable<AskData['shownBy']> = [];
    const put = new Set<string>();
    const showAs = (how: ShownHow, xs: Iterable<string>, keep: (n: string) => boolean = () => true) => {
      for (const x of xs) {
        const seat = table.cards[x]?.owner, n = objInfo(table, x)?.name;
        if (seat === undefined || !n || put.has(x) || !keep(n)) continue;
        put.add(x);
        const g = shownBy.find((s) => s.seat === seat && s.how === how);
        if (g) g.names.push(n); else shownBy.push({ seat, how, names: [n] });
      }
    };
    const fromLibrary = new Set(table0.players.flatMap((p) => p.zones.library));
    showAs('milled', [...milledNow, ...cameTo('graveyard').filter((x) => !drawnNow.has(x) && !tally.discarded.includes(x))]);
    showAs('exiled', out.tableEvents.flatMap((ev) => (ev.type === 'move' && ev.to === 'exile' && !ev.faceDown ? ev.iids : [])).filter((x) => fromLibrary.has(x) && moved[x] === 'exile' && !inQuestion?.has(x)));
    showAs('revealed', out.tableEvents.flatMap((ev) => (ev.type === 'reveal' ? ev.iids : [])).filter((x) => !inQuestion?.has(x)), (n) => revealed.includes(n));
    // (A token made a moment ago isn't on the table the phones show: the question brings its name.)
    const calls = Object.fromEntries(madeSoFar.filter((m) => inQuestion?.has(m.iid)).map((m) => [m.iid, m.def.name]));
    const others = othersSaid(told, q, { by: effectNow, pass: passNo, words: bare(q) }, seatName);
    return { ...q, ...(Object.keys(calls).length ? { calls } : {}), ...(drawn.length ? { drawn } : {}), ...(milled.length ? { milled } : {}), ...(revealed.length ? { revealed } : {}), ...(shownBy.length ? { shownBy } : {}), ...(q.others?.length || others.length ? { others: q.others?.length ? q.others : others } : {}) };
  };
  /** Every question says which card asks ("Ana: discard a card" → "Ana: Lab Looter — discard a card"). */
  const named = (q: Question): Question => {
    const to = `${seatName(q.seat)}: `;
    return q.kind === 'pay' || !item.source.name || !q.text.startsWith(to) || q.text.includes(item.source.name) || /^[A-Z][^—:]* — /.test(q.text.slice(to.length)) ? q : { ...q, text: `${to}${srcName} — ${q.text.slice(to.length)}`, ...(q.ask ? { ask: { ...q.ask, src: srcName } } : {}) };
  };
  /** A question's data with what happens after it, whatever is answered. */
  const afterwards = (q: Ask, then: Effect[] | undefined): Ask => (then?.length ? askKey('thenAlso', { ask: { said: [q], sep: '' }, do: doing(then) }) : q);
  /** The next answer; undefined (→ manual step) when no answers were passed at all. */
  /** The instructions being done, the innermost last: what comes after is told by the question it depends on (rules/stack/follows.ts). */
  const frames: Frame[] = [];
  const thatNow = () => thatOne(table, item.context, item.source.iid, ctx.charsOf);
  /** "… Then: it gains haste": what the answer decides besides itself, when the question doesn't say it yet. */
  const following = (q: Question): Question => {
    const now = frames[frames.length - 1];
    if (!now) return q;
    const e = now.effects[now.at];
    // ("Choose a creature you control": it is this very effect that says what for: "it gets −2/−2 this turn".)
    const own = q.kind === 'choose_objects' && e.kind !== 'choose' && / — choose /.test(q.text) && 'what' in e && !!e.what && typeof e.what === 'object' && CHOSEN_NOW.has((e.what as ObjectSpec).quantifier) ? [{ ...e, what: { quantifier: 'that' } } as Effect] : [];
    // ("Each player chooses … they own. Return the others": to the one asked, "you own".)
    const toThem = (x: Effect): Effect => ('who' in e && e.who === 'that_player' && 'what' in x && !!x.what && typeof x.what === 'object' && (x.what as ObjectSpec).owner === 'that_player' ? { ...x, what: { ...(x.what as ObjectSpec), owner: 'you' } } as Effect : x);
    const later = [...own, ...follows(frames, givesOf(e, q)).map(toThem)]
      // (701.59a: the question of X says already what is exiled for it.)
      .filter((x) => !(e.kind === 'choose' && e.choice === 'number' && x.kind === 'exile' && x.what.zone === 'graveyard' && collectsEvidence(item.effects)));
    if (!later.length) return q;
    const env = { last: e.kind, that: chosenOne(e), ...('max' in q && typeof q.max === 'number' && q.max > 1 ? { several: true } : {}), ...(q.seat === me ? {} : { actor: 'who' in e && e.who ? e.who : 'that_player' as Who, you: seatName(me) }) };
    // ("If you do, when you do, …": once.)
    const words = effectsWords(later, env).replace(/\bif you do, when you do,/g, 'when you do,');
    if (!words) watch.unsaid?.(q, later);
    if (!words || q.text.includes(words)) return q;
    return { ...q, text: `${q.text.replace(/\.$/, '')}${/[?!]$/.test(q.text) ? '' : '.'} Then: ${words}.`, ask: q.ask ? askKey(/[?!]$/.test(q.text) ? 'thenAfter' : 'thenAlso', { ask: { said: [q.ask], sep: '' }, do: doing(later, env, undefined, words) }) : undefined };
  };
  /** 401.4: the cards picked now go into a library in the order they are picked, and the question says so. `said`: its words do already. */
  let pickOrder: 'top' | 'bottom' | 'said' | null = null;
  /** The last question asked under `pickOrder` settled the order. */
  let orderPicked = false;
  const inPickOrder = (q: Question): Question => {
    if (!pickOrder || q.kind !== 'choose_objects' || q.max < 2 || q.among.some((x) => table.cards[x]?.owner !== q.seat)) return q;
    orderPicked = true;
    return pickOrder === 'said' ? q : { ...q, inOrder: true, text: `${q.text} (the last one you pick ends on ${pickOrder === 'top' ? 'top' : 'the very bottom'})`, ...(q.ask ? { ask: askKey(pickOrder === 'top' ? 'pickedToTop' : 'pickedToBottom', { ask: { said: [q.ask], sep: '' } }) } : {}) };
  };
  /** The next answer; undefined (→ manual step) when no answers were passed at all. */
  /** A player called "You" is asked as one (./secondPerson.ts); in a question to somebody else "you" is that player, so there it stays a name. */
  const spoken = (q: Question): Question => { if (whoseName(table.players[q.seat]?.name ?? '') !== 'your') return q; const text = toYou(q.text); return text === q.text ? q : { ...q, text }; };
  /** This question's own name: the instruction being followed and the time round tell two alike apart. */
  const idOf = (kind: string, seat: SeatId, words?: Ask) => questionId(kind, seat, words, `${passNo}|${JSON.stringify(effectNow)}`);
  /** The next kept answer was given to another question (the table changed by hand since): it and those after it are asked again. */
  const notItsOwn = (id: string): boolean => {
    const was = ctx.recorded && ctx.answers && asked < ctx.answers.length ? ctx.ids?.[asked] : undefined;
    if (!was || was === id) return false;
    askAgain();
    return true;
  };
  const askAgain = () => { ctx.answers!.length = asked; if (ctx.ids && ctx.ids.length > asked) ctx.ids.length = asked; };
  /** Kept with the answers by the engine itself (a shuffle's order, a payment that can't be made), under the question it stands for. */
  const keep = (a: Answer, id: string) => { if (ctx.ids) { while (ctx.ids.length < asked) ctx.ids.push(''); ctx.ids[asked] = id; } ctx.answers![asked++] = a; };
  const ask = (given: Question): Answer | undefined => {
    if (!ctx.answers) return undefined;
    const id = idOf(given.kind, given.seat, given.ask);
    notItsOwn(id);
    const q = inPickOrder(given);
    if (asked < ctx.answers.length) {
      const a = ctx.answers[asked];
      if (!ctx.recorded || (answerFits(q, a) && isOffered(q, a))) { asked++; tell(q, a); return a; }
      // The table changed by hand under an open question, and this is another question than the one that was answered (a
      // second creature to choose from, where there was one): it and those after it are asked again, never taken for it.
      askAgain();
    }
    const said = spoken(following(known(named(q))));
    // What the others read of a choice about cards they can't see: dressed the same way, from words that don't depend on those cards.
    if (q.quiet) { const { quiet, ...plain } = q, told = spoken(following(known(named({ ...plain, text: quiet.text, ask: quiet.ask } as Question)))); throw new NeedsAnswer({ ...said, quiet: { text: told.text, ...(told.ask ? { ask: told.ask } : {}) } } as Question, id); }
    throw new NeedsAnswer(said, id);
  };

  /**
   * 608.2c: a shuffle this resolution asked for happens before its next instruction that draws from or looks at
   * that library. The order comes from the caller (`ctx.shuffle`) and is recorded among the answers.
   */
  const READS_LIBRARY = new Set<string>(['draw', 'mill', 'dig', 'scry', 'surveil', 'reveal_until', 'impulse', 'keyword_action']);
  const readsLibrary = (e: Effect): boolean => READS_LIBRARY.has(e.kind)
    || ((e.kind === 'reveal' || e.kind === 'look_at') && (e.what === 'top_of_library' || (typeof e.what === 'object' && e.what.zone === 'library')))
    || ((e.kind === 'move' || e.kind === 'exile' || e.kind === 'cast_free') && ((e as { from?: string }).from === 'library' || (e as { what?: ObjectSpec }).what?.zone === 'library'));
  const shuffleNow = (last = false) => {
    if (!ctx.shuffle || !ctx.answers) return;
    for (const seat of new Set((out.shuffles ?? []).map((x) => x.seat))) {
      // 903.9b: whether a commander goes there at all is settled before that library is shuffled.
      for (const x of Object.keys(moved)) {
        const card = table.cards[x];
        if (moved[x] !== 'library' || !card?.commander || card.owner !== seat || library[seat].includes(x) || table.players[seat].zones.command.includes(x)) continue;
        const k = out.tableEvents.findLastIndex((ev) => ev.type === 'move' && ev.to === 'library' && ev.iids.includes(x));
        const ev = out.tableEvents[k];
        if (ev?.type !== 'move' || ev.asked) continue;
        const name = called(x, 'your commander');
        const stays = ask({ kind: 'may', seat, text: `${seatName(seat)}: put ${name} in the command zone instead? (903.9b)`, ask: askKey('commandInstead', { card: name }) }) === false;
        const others = ev.iids.filter((y) => y !== x);
        out.tableEvents.splice(k, 1, ...(others.length ? [{ ...ev, iids: others }] : []), stays ? { ...ev, iids: [x], asked: true as const } : { type: 'move' as const, seat, iids: [x], to: 'command' as const });
        if (!stays) moved[x] = 'command';
        nowKept = null;
        stale = true;
        if (k < done.table) done.table += others.length ? 1 : 0;
      }
      // Cards this resolution put into the library from elsewhere get new ids at a table with hidden hands:
      // the engine can't order what it can't name. The shuffle then comes after, and it says so.
      // (At a table with hidden hands a card put into a library gets a new id, 400.7: the table as the events so far
      // leave it says which; those cards join what this resolution sees, so the shuffle and what follows it are exact.)
      if (Object.entries(moved).some(([x, z]) => z === 'library' && table.cards[x]?.owner === seat && !library[seat].includes(x))) {
        let sim: TableState | null = table0;
        try { for (const ev of out.tableEvents) sim = applyEvent(sim!, ev); } catch { sim = null; }
        if (!sim) {
          manual(`${seatName(seat)}'s library is shuffled only after this has resolved — if what came after the shuffle drew or looked at cards from it, redo that by hand`);
          continue;
        }
        const now = sim.players[seat]?.zones.library ?? [];
        const fresh = now.filter((x) => !table.cards[x] && sim!.cards[x]);
        if (fresh.length) {
          for (const x of fresh) renamed[x] = sim!.cards[x];
          table = { ...table, cards: { ...table.cards, ...renamed } };
          for (const x of fresh) moved[x] = 'library';
          // (The board has to know it by that id too.)
          stale = true;
          nowKept = null;
        }
        library[seat] = [...now];
      }
      if (library[seat].length < 2) continue;
      let order: string[];
      const id = questionId('shuffle', seat, undefined);
      notItsOwn(id);
      if (asked < ctx.answers.length) order = ctx.answers[asked++] as string[];
      else { order = ctx.shuffle([...library[seat]]); keep(order, id); }
      if (!Array.isArray(order) || order.length !== library[seat].length || order.some((x) => !library[seat].includes(x))) continue;
      // "Then shuffle and put that card on top": it is on top for what comes next ("draw three cards").
      const tops = (out.shuffles ?? []).flatMap((x) => (x.seat === seat ? x.thenTop ?? [] : [])).filter((x) => library[seat].includes(x));
      if (tops.length) order = [...tops, ...order.filter((x) => !tops.includes(x))];
      // (Told as it is done, card by card: shuffled in, then put on top. In the middle of a resolution it keeps its place in the
      // order instead: moved, it would be a new object to what comes next, 400.7.)
      const apart = last && tops.length > 0 && tops.length < order.length;
      out.tableEvents.push({ type: 'shuffle', seat, order: apart ? [...order.slice(tops.length), ...tops] : [...order] });
      if (apart) out.tableEvents.push({ type: 'move', seat, iids: tops, to: 'library', where: 'top' });
      library[seat] = [...order];
      out.shuffles = (out.shuffles ?? []).filter((x) => x.seat !== seat);
    }
  };

  // 603.4: an intervening "if" is checked again; if it's false now, the ability does nothing. When the
  // engine can't tell, its controller says (never taken as true).
  if (item.condition !== undefined) {
    const condEnv = (overlay: typeof ctx.overlay, about = item.context) => ({ table, overlay, controller: me, sourceIid: item.source.iid, context: withReturned(table, about), memory: ctx.memory, ...(ctx.charsOf ? { infoOf: ctx.charsOf } : {}), ...(item.cast ?? item.context?.cast ? { cast: item.cast ?? item.context?.cast } : {}) });
    let ok = evalCondition(item.condition, condEnv(ctx.overlay));
    // Checked as it begins to resolve: what was paid or tapped since doesn't undo it.
    if (ok === false && ctx.begun) ok = true;
    // 601.2h: "if no mana was spent to cast it" about the permanent that set it off (Satoru): the engine knows what was
    // paid on the pay sheet; only after "I paid it myself" it doesn't, and then the question names that permanent and
    // asks the number (remembered on it), never a yes/no about words.
    const spentOf = item.context?.iid;
    const spentCi = spentOf ? howCast(ctx.overlay, table, spentOf, whatLeft(table, item.context, spentOf)) : undefined;
    if (ok === null && spentOf && spentCi && spentCi.manaSpent === undefined && !spentCi.free && JSON.stringify(item.condition).includes('"mana_spent_to_cast"')) {
      try {
        const n = ask({ kind: 'number', seat: me, text: `${seatName(me)}: ${srcName} — how much mana was spent to cast ${publicName(table, spentOf, 'it')}? (you paid it yourself)`, ask: askKey('manaSpentOn', { other: table.cards[spentOf] ? publicName(table, spentOf) : word('it') }, { src: srcName }) });
        if (typeof n === 'number') {
          const info = { ...spentCi, manaSpent: Math.max(0, Math.floor(n)) };
          out.overlayEvents.push({ type: 'cast_info', iid: spentOf, info });
          const gone = item.context?.lki;
          ok = evalCondition(item.condition, condEnv({ ...ctx.overlay!, castOf: { ...ctx.overlay!.castOf, [spentOf]: info } }, gone?.was ? { ...item.context, lki: { ...gone, was: { ...gone.was, cast: info } } } : item.context));
        }
      } catch (err) {
        if (err instanceof NeedsAnswer) return { outcome: 'needs_answer', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [], question: err.question, questionId: err.id };
        throw err;
      }
    }
    if (ok === null) {
      try {
        const a = ask({ kind: 'may', seat: me, text: `${seatName(me)}: ${srcName} — is it true that ${conditionWords(item.condition)}? (603.4)`, ask: askKey('isItTrue', { cond: { en: conditionWords(item.condition), cond: item.condition } }, { src: srcName }) });
        if (a === undefined) { out.manual.push(`${item.source.name}: only if ${conditionWords(item.condition)} — the engine can't tell, so nothing was done: if it is so, do it by hand`); return out; }
        else ok = a === true;
      } catch (err) {
        if (err instanceof NeedsAnswer) return { outcome: 'needs_answer', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [], question: err.question, questionId: err.id };
        throw err;
      }
    }
    if (ok === false) return out;
  }

  /**
   * 400.7, 113.7a: this ability's source left the battlefield (while the ability was on the stack, or as what set it
   * off, or before this delayed trigger triggered, 603.7c), and the permanent there with its id came back since: a new object, not "this". What acts on "this" finds
   * nothing; what the source does itself ("this deals damage") uses it as it last existed.
   */
  const sourceReplaced = item.kind !== 'spell' && !!item.source.iid && (!!item.context?.srcLki || !!item.context?.srcLeft || (!!item.context?.lki && item.context.iid === item.source.iid))
    && zoneOf(table, item.source.iid)?.zone === 'battlefield';
  /** What this ability's source last was, once it left the battlefield (113.7a, 608.2h): asked before the card with its id. */
  const srcWas: LastKnown | undefined = item.kind === 'spell' ? undefined : sourceWas(table, context, item.source.iid);
  /** The same of one that left while this resolves (608.2h), once it is gone. */
  const leftNow = (iid: string | null | undefined): LastKnown | undefined => (iid && leftHere[iid] && zoneOf(table, iid)?.zone !== 'battlefield' ? lastKnown(leftHere[iid].info) : undefined);
  /** … and what it was that an object this is about, or one of several, last was. */
  const wasOf = (iid: string | null | undefined): LastKnown | undefined => (iid && iid === item.source.iid && srcWas ? srcWas : whatLeft(table, context, iid) ?? leftNow(iid));
  /** What the source is attached to; for one that left, what it was attached to when it did. */
  const hostNow = (t: TableState): string | null => hostOf(t, ctx.overlay, item.source.iid, srcWas ?? leftNow(item.source.iid));
  const srcHost = (): string | null => hostNow(table);
  const srcChosen = chosenOf(table, item.source.iid, srcWas);
  /**
   * 707.2, 608.2h: what a copy of this object copies: the object where it is, or as it last was once it left (what it was
   * itself a copy of, the face that was up, its exceptions; face down only that, 708.2). null: nothing is known of it.
   */
  const copiable = (iid: string): { def: CardDef; down: boolean; line: string | null; face: number; exceptions?: CopyExceptions } | null => {
    const card = table.cards[iid], was = wasOf(iid)?.was ? wasOf(iid)! : undefined;
    const down = was ? !!was.faceDown : !!card?.faceDown;
    if (!was && !card) return null;
    // (Never the hidden card: nobody learns what it is from the copy.)
    if (down) { const line = (was ? was.typeLine : faceDownTypeLine(ctx.overlay?.effects, iid)) ?? null; return { def: FACE_DOWN_COPY_DEF, down, line: line === 'Creature' ? null : line, face: 0 }; }
    const def = table.defs[was ? was.was!.copy?.defId ?? card?.defId ?? '' : defIdOf(card)];
    if (!def) return null;
    const exceptions = was ? was.was!.copy?.exceptions : ctx.overlay?.copyExceptions?.[iid];
    return { def, down, line: null, face: was ? was.was!.copy?.faceIndex ?? 0 : card.faceIndex, ...(exceptions ? { exceptions } : {}) };
  };
  const isReplaced = (iid: string | null | undefined): boolean => sourceReplaced && iid === item.source.iid;
  const sourceOnBattlefield = () => (item.source.iid && !sourceReplaced && zoneOf(table, item.source.iid)?.zone === 'battlefield' ? item.source.iid : null);
  const legalTargets = (): string[] => Object.values(legal).flat().flatMap((t) => ('iid' in t ? [t.iid] : []));
  const firstTargetIid = (): string | null => {
    for (const s of slots) for (const t of item.targets[s.slot] ?? []) if ('iid' in t) return t.iid;
    return null;
  };

  /** The spell or ability this item targeted, when its target is on the stack ("its controller"). */
  const targetedOnStack = (): StackItem | undefined => {
    for (const s of slots) for (const t of item.targets[s.slot] ?? []) if ('stackId' in t) return ctx.stackItems?.find((x) => x.id === t.stackId);
    return undefined;
  };
  const amount_ = (a: Amount): number | null => amount(a);
  let xValue: number | null | undefined;
  /** Set while an "enters with N counters" amount is worked out: how many of this item's table events came before the object entered. */
  let enteringAt: number | undefined;
  let manaSpentSaid: number | null | undefined;
  /** The library cards a player already looked at while this item resolves. */
  const lookedAt = new Set<string>();
  /** For the words of a question only: every amount known now as its number. */
  const knownAmounts = <T,>(x: T): T => withKnownAmounts(x, { table, overlay: ctx.overlay, controller: me, sourceIid: item.source.iid, context, memory: ctx.memory, ...(ctx.charsOf ? { infoOf: ctx.charsOf } : {}), ...(item.cast ? { cast: item.cast } : {}) });
  const amount = (given: Amount): number | null => {
    // (`paid` names it for the words: "the sacrificed creature's power"; it is found as "that" is.)
    const a: Amount = typeof given === 'object' && 'of' in given && typeof given.of === 'object' && given.of.quantifier === 'that' && given.of.paid && given.of.paid !== 'chosen' ? { ...given, of: { quantifier: 'that' } } as Amount : given;
    if (typeof a === 'number') return a;
    // "the number of oil counters on this", counting the ones this item already put there (608.2c).
    if (typeof a === 'object' && 'counters' in a && typeof a.on === 'object' && a.on.quantifier === 'this' && item.source.iid && (srcWas || table.cards[item.source.iid])) {
      // 113.7a, 608.2h: it left the battlefield (its own "when this dies" trigger, a cost that sacrificed it, or while this
      // waited): the counters it had as it last existed there.
      if (srcWas) return a.counters === 'any' ? Object.values(srcWas.counters ?? {}).reduce((x, y) => x + Math.max(0, y), 0) : srcWas.counters?.[a.counters] ?? 0;
      // "The number of counters on it", of any kind: every kind it has, with the ones this item already put there.
      if (a.counters === 'any') return [...new Set([...Object.keys(table.cards[item.source.iid].counters), ...sinceTable().flatMap((ev) => (ev.type === 'counter' && ev.iid === item.source.iid ? [ev.kind] : []))])].reduce((n, k) => n + Math.max(0, countersNow(item.source.iid!, k)), 0);
      return countersNow(item.source.iid, a.counters);
    }
    if (a === 'X') {
      // Recorded when it was cast; otherwise ask.
      if (xValue === undefined && item.cast?.x !== undefined) xValue = item.cast.x;
      // 107.3m: an enters ability of a permanent whose spell had X: the X chosen as it was cast (0 if it wasn't cast).
      if (xValue === undefined && item.kind === 'triggered' && item.source.iid && item.context?.iid === item.source.iid && !srcWas
        && ctx.overlay?.entered?.[item.source.iid]?.turn === table.turn && zoneOf(table, item.source.iid)?.zone === 'battlefield') {
        const x = ctx.overlay.castOf?.[item.source.iid]?.x;
        if (x !== undefined) xValue = x;
        // It wasn't cast (no cast is on record) and came from a graveyard, exile or a library, or is a token: X is 0.
        else if (!ctx.overlay.castOf?.[item.source.iid]) {
          const sourceIid = item.source.iid;
          const mem = ctx.memory ?? ctx.overlay.memory;
          const came = mem && mem.turn === table.turn ? mem.events.filter((ev) => ev.kind === 'enters' && ev.obj.iid === sourceIid).pop() : undefined;
          if (table.cards[sourceIid]?.isToken || (came?.kind === 'enters' && (came.from === 'graveyard' || came.from === 'exile' || came.from === 'library'))) xValue = 0;
        }
      }
      // (Its source has left: as it was cast, or 0 if it never was, 107.3m, 608.2h.)
      if (xValue === undefined && srcWas?.was?.entered && !srcWas.faceDown && item.kind === 'triggered' && item.context?.iid === item.source.iid) xValue = srcWas.was.cast ? srcWas.was.cast.x : 0;
      // 107.3e: "when you cycle this card, … X …": the X paid for the cycling ability that triggered it.
      if (xValue === undefined && item.context?.x !== undefined) xValue = item.context.x;
      if (xValue === undefined) {
        const q = ask({ kind: 'number', seat: me, text: `${seatName(me)}: what was X for ${srcName}?`, ask: askKey('whatX', { card: srcName }) });
        xValue = typeof q === 'number' ? q : null;
      }
      return xValue;
    }
    if (typeof a !== 'object') return null;
    // "The number of counters on it", it being what this item just acted on: with the ones it put there itself (608.2c), and as it
    // still is on the table when this same item moved it (608.2h). One that left before is read below, as it last was.
    if ('counters' in a && typeof a.on === 'object' && (a.on.quantifier === 'that' || TARGETED_OBJECT.has(a.on.quantifier))) {
      const iid = a.on.quantifier === 'that' ? itNow() : firstTargetIid();
      if (iid && context.returned !== iid && zoneOf(table, iid)?.zone === 'battlefield') return a.counters === 'any' ? [...new Set([...Object.keys(table.cards[iid].counters), ...sinceTable().flatMap((ev) => (ev.type === 'counter' && ev.iid === iid ? [ev.kind] : []))])].reduce((n, k) => n + Math.max(0, countersNow(iid, k)), 0) : Math.max(0, countersNow(iid, a.counters));
    }
    // 608.2h: a number of an object that isn't there (no creature was sacrificed): 0.
    if ((ownIsNone || (ownThat && !ownThat.length && !hasTriggerObject() && !firstTargetIid())) && 'stat' in a && 'of' in a && a.of.quantifier === 'that') return 0;
    // "The number of creatures those opponents control": every player this item targeted (still a legal target), added up.
    if ('countOf' in a && a.countOf.controller === 'target_player' && a.countOf.quantifier === 'each') {
      const seats = [...new Set(Object.entries(legal).filter(([slot]) => slot.startsWith('p')).flatMap(([, ts]) => ts.flatMap((t) => ('seat' in t ? [t.seat] : []))))];
      let n = 0;
      for (const seat of seats) {
        const v = evalAmount({ countOf: { ...a.countOf, controller: 'that_player' } }, { table, overlay: ctx.overlay, controller: me, sourceIid: item.source.iid, context: { ...context, player: seat }, memory: ctx.memory, ...(ctx.charsOf ? { infoOf: charsNow } : {}) });
        if (v === null) return null;
        n += v;
      }
      return n;
    }
    // "The greatest power among creatures they control": the same, over the targeted players' permanents together (608.2h).
    if ('aggregate' in a && a.among.controller === 'target_player' && a.among.quantifier === 'each') {
      const seats = [...new Set(Object.entries(legal).filter(([slot]) => slot.startsWith('p')).flatMap(([, ts]) => ts.flatMap((t) => ('seat' in t ? [t.seat] : []))))];
      const vs = seats.map((seat) => evalAmount({ ...a, among: { ...a.among, controller: 'that_player' } }, { table, overlay: ctx.overlay, controller: me, sourceIid: item.source.iid, context: { ...context, player: seat }, memory: ctx.memory, ...(ctx.charsOf ? { infoOf: charsNow } : {}) }));
      if (vs.some((v) => v === null)) return null;
      return a.aggregate === 'greatest' ? Math.max(0, ...(vs as number[])) : (vs as number[]).reduce((x, y) => x + y, 0);
    }
    // Arithmetic over this resolution's own numbers ("twice the cards discarded this way").
    if ('asCast' in a) return null; // (a number by now, had it been cast: rules/engine/live.ts)
    if ('multiply' in a) { const v = amount(a.multiply); return v === null ? null : (a.round === 'up' ? Math.ceil : Math.floor)(v * a.by); }
    if ('sum' in a) { const vs = a.sum.map((x) => amount(x)); return vs.some((v) => v === null) ? null : (vs as number[]).reduce((x, y) => x + y, 0); }
    // Counters a player has, counting the ones this item already gave them ("you get an experience counter, then …").
    if ('counters' in a && 'on' in a && typeof a.on === 'string') {
      const who = players(a.on, -1);
      if (!who) return null;
      let n = 0;
      const now = nowBoard();
      for (const seat of who) {
        const p = (now?.table ?? table).players[seat];
        const base = !p ? (a.counters === 'poison' ? (now?.overlay ?? ctx.overlay)?.goldfish?.poison ?? 0 : 0) : a.counters === 'poison' ? p.poison : p.counters?.[a.counters] ?? 0;
        n += now ? base : base + sinceTable().reduce((k, ev) => k + (ev.type === 'poison' && a.counters === 'poison' && ev.seat === seat ? ev.delta : ev.type === 'player_counter' && ev.seat === seat && ev.kind === a.counters ? ev.delta : 0), 0);
      }
      return n;
    }
    if ('countPlayers' in a && a.where !== undefined) {
      // "each opponent who lost life this turn": the condition, with each of them as "that player".
      const saved = context.player;
      let n: number | null = 0;
      // ("Opponents who lost life this turn": one who lost the game since did too.)
      const past = JSON.stringify(a.where).includes('this_turn') || JSON.stringify(a.where).includes('thisTurn');
      // (Who has more cards in hand is as this item's earlier parts leave the hands: 608.2c.)
      const board = !past ? nowBoard() : null;
      const all = past ? table.players.map((p) => p.seat).filter((x) => a.countPlayers !== 'opponents' || x !== me) : a.countPlayers === 'opponents' ? opponents : live;
      for (const seat of all) {
        context.player = seat;
        const r = evalCondition(a.where, { table: board?.table ?? table, overlay: board?.overlay ?? ctx.overlay, controller: me, sourceIid: item.source.iid, context: { ...context }, memory: board?.memory ?? ctx.memory, ...(ctx.charsOf ? { infoOf: board ? (iid: string) => board.charsOf(iid) ?? charsNow(iid) : charsNow } : {}) });
        if (r === null) { n = null; break; }
        if (r) n++;
      }
      context.player = saved;
      return n;
    }
    if ('ref' in a) {
      if (a.ref === 'that_much' || a.ref === 'mana_produced') return context.amount ?? null;
      // "If you put +1/+1 counters on five Dragons this way": the different permanents this resolution gave counters.
      if (a.ref === 'manifested_this_way') return manifestedHere.length;
      if (a.ref === 'permanents_countered_this_way') return new Set(eventsReally().flatMap((ev) => (ev.type === 'counter' && ev.delta > 0 ? [ev.iid] : []))).size;
      // Windfall: the most cards any one player discarded as this resolved.
      if (a.ref === 'highest_number_chosen') return tally.secretNumbers ? Math.max(...Object.values(tally.secretNumbers)) : null;
      if (a.ref === 'greatest_discarded_this_way') return Math.max(0, ...Object.values(tally.discardedBy));
      // "The excess damage dealt (to that creature) this way" (120.4a): what this resolution dealt beyond lethal, to the permanents that fit.
      if (a.ref === 'excess_damage_dealt_this_way') {
        const spec = typeof a.of === 'object' ? a.of : null;
        return Object.entries(excessBy).filter(([x]) => !spec || fits(x, { ...spec, quantifier: 'a' }, me)).reduce((sum, [, n]) => sum + n, 0);
      }
      // "the nonland cards discarded this way": the discarded cards that fit.
      if (a.ref === 'cards_discarded_this_way' && typeof a.of === 'object' && tally.discarded.length) {
        const spec = a.of;
        return tally.discarded.slice(pass?.discarded ?? 0).filter((x) => { const o = objInfo(table, x); return !!o && fitsObject({ ...spec, quantifier: 'a', zone: undefined, noun: undefined, controller: undefined, owner: undefined }, o, { controller: me, sourceIid: item.source.iid }) === true; }).length;
      }
      if (a.ref === 'cards_discarded_this_way' && typeof a.of === 'object' && JSON.stringify(item.effects).includes('"kind":"discard"')) return 0;
      // "For each nontoken creature destroyed this way": of what this resolution destroyed (sacrificed, exiled), those that fit, each as it last was (608.2h).
      const undone = typeof a.of === 'object' ? { destroyed_this_way: destroyedNow, sacrificed_this_way: sacrificedNow, exiled_this_way: exiledSo }[a.ref as string] : undefined;
      if (undone && typeof a.of === 'object') {
        const n = ((tally[a.ref as keyof Tally] as number | undefined) ?? 0) - (pass?.from[a.ref as keyof typeof TALLIED] ?? 0), spec = a.of;
        if (n > undone.length) return null; // (Some went to pay the cost: which, nobody noted.)
        const each = (n ? undone.slice(-n) : []).map((x) => { const o = leftHere[x]?.info ?? charsNow(x) ?? objInfo(table, x); return o ? fitsObject({ ...spec, quantifier: 'a', zone: undefined, noun: undefined }, o, { controller: me, sourceIid: item.source.iid }) : null; });
        return each.includes(null) ? null : each.filter(Boolean).length;
      }
      // On a trigger whose own effects don't discard / sacrifice / destroy, "this way" is what its event counted.
      const doesIt: Record<string, string> = { cards_discarded_this_way: '"kind":"discard"', sacrificed_this_way: '"kind":"sacrifice"', destroyed_this_way: '"kind":"destroy"' };
      const fromEvent = item.kind === 'triggered' && item.context?.amount !== undefined && doesIt[a.ref] !== undefined && !JSON.stringify(item.effects).includes(doesIt[a.ref]);
      if (a.ref in tally && !fromEvent) return (tally[a.ref as keyof Tally] as number) - (pass?.from[a.ref as keyof typeof TALLIED] ?? 0);
      // "this way" numbers are this resolution's own (the tally above); the rest come from the table and the turn's memory.
      // On a trigger, "the cards discarded this way" is what its event counted ("whenever you discard one or more cards, … for each").
      if (/_this_way$/.test(a.ref)) return item.kind === 'triggered' && item.context?.amount !== undefined ? item.context.amount : null;
      if (a.ref === 'number_chosen' || a.ref === 'die_result' || a.ref === 'damage_prevented') return null;
      // 608.2c, 608.2h: "draw a card, then you lose life equal to the number of cards in your hand": the hand as this item's earlier parts left it.
      if (a.ref === 'cards_in_hand' && (a.of === undefined || typeof a.of === 'string')) {
        const who = a.of === undefined ? [me] : players(a.of, -1);
        if (who?.length === 1 && table.players[who[0]]) return cardsIn(who[0], 'hand').length;
      }
    }
    // "the exiled card's mana value" (607.2a): the card this permanent's ability exiled.
    if ('stat' in a && 'of' in a && a.stat === 'mana_value' && a.of.exiledWith === 'this') {
      const held = context.exiledWith ?? Object.entries(ctx.overlay?.exiledWith ?? {}).filter(([, s]) => s === item.source.iid).map(([x]) => x);
      const mvs = held.map((x) => objInfo(table, x)?.manaValue);
      return held.length && mvs.every((v) => v !== undefined) ? (mvs as number[]).reduce((x, y) => x + y, 0) : held.length ? null : 0;
    }
    // Last known information (608.2h, 113.7a): the object the ability is about, or its source, already left the battlefield.
    if ('stat' in a && 'of' in a && (a.of.quantifier === 'that' || a.of.quantifier === 'this')) {
      const v = statOf((a.of.quantifier === 'this' ? srcWas : whatLeft(table, context, context.iid)) as ObjInfo | undefined, a.stat);
      if (v !== undefined) return v;
    }
    // (Named as a spell: never the object an instruction has reached, its target.)
    if ('stat' in a && 'of' in a && a.of.quantifier === 'that' && a.of.noun === 'spell' && a.stat === 'mana_value' && context.spell?.manaValue !== undefined) return context.spell.manaValue;
    // "That spell's mana value" on a cast trigger: the spell as it was cast (its X included).
    if ('stat' in a && 'of' in a && a.stat === 'mana_value' && a.of.quantifier === 'that' && context.iid === undefined && context.lki?.manaValue !== undefined) return context.lki.manaValue;
    // The creature a spell's cost chose, gone since, or the card it revealed: as it last was (608.2h).
    if ('stat' in a && 'of' in a && (a.stat === 'power' || a.stat === 'toughness') && a.of.quantifier === 'that' && context.costChosen && context.iid === undefined) return context.lki?.[a.stat] ?? null;
    // "The exiled card's mana value", of the card this item just exiled.
    if ('stat' in a && 'of' in a && a.stat === 'mana_value' && a.of.quantifier === 'that' && a.of.zone === 'exile') return exiledNow.reduce((x, iid) => x + (objInfo(table, iid)?.manaValue ?? 0), 0);
    if ('stat' in a && 'of' in a && a.stat === 'mana_value') {
      const iid = a.of.quantifier === 'this' ? item.source.iid : a.of.quantifier === 'that' ? itNow() : TARGETED_OBJECT.has(a.of.quantifier) ? firstTargetIid() : null;
      // "That spell's mana value": the spell this item targets, as it was cast (202.3b, 608.2h).
      const spell = iid || a.of.quantifier === 'this' ? undefined : targetedStackItems().find((x) => x.kind === 'spell');
      const mv = iid ? charsNow(iid)?.manaValue ?? objInfo(table, iid)?.manaValue : spell ? spellAsCast(table, spell)?.manaValue : undefined;
      return mv ?? null;
    }
    if ('stat' in a && 'of' in a && (a.stat === 'power' || a.stat === 'toughness')) {
      const iid = a.of.quantifier === 'this' ? item.source.iid : a.of.quantifier === 'that' ? itNow() : TARGETED_OBJECT.has(a.of.quantifier) ? firstTargetIid() : null;
      const c = iid ? table.cards[iid] : null;
      const layered = iid && ctx.charsOf ? charsNow(iid) : null;
      const now = statOf(layered, a.stat);
      if (now !== undefined) return now;
      const pt = c ? currentPT(c, table.defs[defIdOf(c)], ctx.overlay) : null;
      return pt?.[a.stat] ?? null;
    }
    if ('countPlayers' in a) return a.countPlayers === 'opponents' ? opponents.length : live.length;
    // "If you exiled a land card this way", "the total mana value of those cards" (607.2a, 608.2c): the cards this item
    // itself just moved, wherever they are; never permanents, nor the object the trigger was about.
    const group = 'countOf' in a ? a.countOf : 'aggregate' in a ? a.among : null;
    if (group?.quantifier === 'that' && group.noun === 'card' && lastCards.length) {
      const spec: ObjectSpec = { ...group, quantifier: 'a', noun: undefined, zone: undefined };
      const those = lastCards.filter((x) => !group.zone || zoneNow(x) === group.zone).flatMap((x) => { const o = objInfo(table, x); return o && fitsObject(spec, o, { controller: me, sourceIid: item.source.iid, thatPlayer: context.player }) === true ? [o] : []; });
      if ('countOf' in a) return those.length;
      if ('aggregate' in a) {
        const ns = those.map((o) => (a.stat === 'mana_value' ? o.manaValue : o[a.stat as 'power' | 'toughness']) ?? 0);
        return a.aggregate === 'greatest' ? Math.max(0, ...ns) : ns.reduce((x, y) => x + y, 0);
      }
    }
    // 608.2c: "for each land you had enter this turn" right after this very item put one onto the battlefield:
    // the turn's memory doesn't hold it yet, so the cards this resolution moved there are counted with it.
    if ('thisTurn' in a && !a.total && a.thisTurn.on === 'enters' && a.thisTurn.what) {
      const before = evalAmount(a, { table, overlay: ctx.overlay, controller: me, sourceIid: item.source.iid, context, memory: ctx.memory, ...(ctx.charsOf ? { infoOf: ctx.charsOf } : {}), ...(item.cast ? { cast: item.cast } : {}) });
      const what = a.thisTurn.what;
      const now = Object.keys(moved).filter((x) => moved[x] === 'battlefield' && zoneOf(table, x)?.zone !== 'battlefield' && fits(x, { ...what, quantifier: 'a', zone: undefined }, me));
      return before === null ? null : before + now.length;
    }
    // 601.2h: "the amount of mana spent to cast it" when its controller paid their own way: only they know, so they say (asked once, never guessed).
    if ('ref' in a && a.ref === 'mana_spent_to_cast' && !(typeof a.of === 'object' && a.of.quantifier === 'that')) {
      const onField = !!sourceOnBattlefield();
      const ci = item.cast ?? (onField ? ctx.overlay?.castOf?.[item.source.iid!] : undefined);
      if (ci && ci.manaSpent === undefined && !ci.free) {
        if (manaSpentSaid === undefined) {
          const q = ask({ kind: 'number', seat: me, text: `${seatName(me)}: how much mana did you spend to cast ${srcName}?`, ask: askKey('manaSpent', { card: srcName }) });
          manaSpentSaid = typeof q === 'number' ? Math.max(0, Math.floor(q)) : null;
          // Remembered on the permanent, so its other abilities don't ask again.
          if (manaSpentSaid !== null && onField && !item.cast) out.overlayEvents.push({ type: 'cast_info', iid: item.source.iid!, info: { ...ci, manaSpent: manaSpentSaid } });
        }
        return manaSpentSaid;
      }
    }
    // Everything else the condition engine can count: "the number of …", "the greatest power among …", counters, distinct names.
    // "Create a token. Then this gets +X/+0, where X is the number of artifacts you control": the count is taken when
    // that part is applied (608.2c, 608.2h), so with what this resolution created, moved and changed so far, and "this
    // turn" with what it did. ("Enters with X counters", X a count: the board before that object entered; it doesn't count itself.)
    const now = enteringAt === undefined ? nowBoard() : enteringAt > done.table ? ctx.boardSoFar?.(out.tableEvents.slice(0, enteringAt), out.overlayEvents.slice(0, done.overlay), out.gameEvents ?? []) ?? null : null;
    const known = evalAmount(a, { table: handsOnly(now?.table ?? table, a), overlay: now?.overlay ?? ctx.overlay, controller: me, sourceIid: item.source.iid, context, memory: now?.memory ?? ctx.memory, ...(ctx.charsOf ? { infoOf: now ? (iid: string) => now.charsOf(iid) ?? charsNow(iid) : charsNow } : {}), ...(item.cast ? { cast: item.cast } : {}) });
    // (Without that later table: the tokens this very item made so far are added to the count.)
    if (!now && known !== null && 'countOf' in a && madeSoFar.length) return known + madeFitting(a.countOf, me).length;
    return known;
  };

  /**
   * "Draw cards equal to its mana value", where "it" is an object chosen as this resolves ("a commander
   * you own on the battlefield or in the command zone"): asked once, the same object for every effect
   * of this item that names it the same way.
   */
  const chosenFor: Record<string, string | null> = {};
  const chosenQuestion = (rest: ObjectSpec, among: string[], stat: 'power' | 'toughness' | 'mana_value' | string, use?: Effect): Question => {
    // (Every part of the item that takes the same number: "draw X cards, then lose X life".)
    const takes = (use && 'amount' in use ? item.effects : []).filter((x) => 'amount' in x && JSON.stringify(x.amount) === JSON.stringify((use as { amount?: Amount }).amount)).map((x) => ({ ...x, amount: 'X' }) as Effect);
    const what = { ...rest, quantifier: 'a' } as ObjectSpec, its = stat.replace('_', ' ');
    const en = `choose ${specWords(what)}${takes.length ? `: ${effectsWords(takes)}, where X is its ${its}` : ''}`;
    const choose: Effect = { kind: 'choose', who: 'you', choice: 'object', what };
    return { kind: 'choose_objects', seat: me, among, min: 1, max: 1, text: `${seatName(me)}: ${srcName} — ${en}`,
      ask: takes.length ? askKey('chooseForX', { do: doing([choose]), then: doing(takes), stat: word(`stat_${stat}`) }, { src: srcName }) : askKey('do', { do: { en, effects: [choose] } }, { src: srcName }) };
  };
  /** How many to draw, put, make, deal, gain …: a number worked out below zero (a power of -2) is zero there (107.1b). Not for a size or a life total. */
  const howMany = (a: Amount, use?: Effect): number | null => { const n = use ? amountOrChosen(a, use) : amount(a); return n === null ? null : Math.max(0, n); };
  const amountOrChosen = (a: Amount, /** What the number is for: "draw X cards, where X is its mana value". */ use?: Effect): number | null => {
    const known = amount(a);
    if (known !== null || typeof a !== 'object' || !('stat' in a) || !('of' in a) || a.of.quantifier !== 'chosen') return known;
    const key = JSON.stringify(a.of);
    if (!(key in chosenFor)) {
      const { anyOf, ...rest } = a.of;
      const zones = [...new Set((anyOf?.length ? anyOf.map((x) => x.zone ?? 'battlefield') : [rest.zone ?? 'battlefield']))];
      const among = zones.flatMap((z) => table.players.flatMap((p) => p.zones[z as ZoneId] ?? []).filter((iid) => zoneNow(iid) === z && fits(iid, { ...rest, quantifier: 'a', zone: z }, me)));
      if (among.length <= 1) chosenFor[key] = among[0] ?? null;
      else {
        const pick = ask(chosenQuestion(rest, among, a.stat, use));
        if (pick === undefined) return null;
        chosenFor[key] = (pick as string[]).find((x) => among.includes(x)) ?? among[0];
      }
    }
    const iid = chosenFor[key];
    if (!iid) return 0; // nothing to choose: the number is 0
    const o = (zoneNow(iid) === 'battlefield' ? charsNow(iid) : null) ?? objInfo(table, iid);
    return statOf(o, a.stat) ?? null;
  };

  /** The player chosen as this resolves ("choose a player"), for 'chosen_player'. */
  let chosenSeat: SeatId | undefined = srcChosen?.player !== undefined ? Number(srcChosen.player) : undefined;
  const playersAll = (w: Who, i: number): SeatId[] | null => {
    switch (w) {
      case 'you': return [me];
      case 'each_opponent': return opponents;
      case 'each_player': return live;
      case 'each_other_player': return live.filter((x) => x !== me);
      // "Each other opponent": your opponents other than the one the trigger is about (who may have just lost, 800.4a).
      case 'chose_highest_number': case 'not_lowest_number': {
        const all = tally.secretNumbers, ns = Object.values(all ?? {});
        if (!all || !ns.length) return null;
        const [low, high] = [Math.min(...ns), Math.max(...ns)];
        return live.filter((x) => all[x] !== undefined && (w === 'chose_highest_number' ? all[x] === high : all[x] !== low));
      }
      case 'each_other_opponent': { const first = context.player ?? Object.values(item.targets).flatMap((ts) => (ts ?? []).flatMap((t) => ('seat' in t ? [t.seat] : [])))[0]; return first === undefined ? null : opponents.filter((x) => x !== first); }
      case 'that_player': {
        // "That player": the trigger's player, else the player an earlier part of this item targeted.
        const seat = context.player ?? Object.entries(item.targets).flatMap(([slot, ts]) => (ts ?? []).flatMap((t) => ('seat' in t && (legal[slot] ?? []).includes(t) ? [t.seat] : [])))[0];
        // 800.4a: a player who has left the game isn't affected by anything: that part does nothing (it isn't unknown).
        if (seat !== undefined && table.players[seat]?.lost) return [];
        return seat !== undefined && live.includes(seat) ? [seat] : null;
      }
      // "defending player" / "the player it's attacking": the player the attack trigger is about.
      case 'defending_player': if (context.defender !== undefined) return table.players[context.defender]?.lost ? [] : live.includes(context.defender) ? [context.defender] : null; if (context.player !== undefined && table.players[context.player]?.lost) return []; return context.player !== undefined && live.includes(context.player) ? [context.player] : null;
      case 'target_player':
      case 'target_opponent': {
        // "Choose any number of target opponents. For each of those opponents, …": a part with no target of its own
        // means the players an earlier "target" declaration chose (115.1: chosen once, as it went on the stack).
        const declared = !slots.some((s) => s.slot === `p${i}`) ? slots.filter((s) => s.kind === 'player' && (i < 0 || s.effectIndex < i) && item.effects[s.effectIndex]?.kind === 'target').pop() : undefined;
        return (legal[declared ? declared.slot : `p${i}`] ?? []).flatMap((t) => ('seat' in t ? [t.seat] : []));
      }
      case 'its_controller': {
        const iid = context.iid ?? context.iids?.[0] ?? firstTargetIid();
        const c = iid ? table.cards[iid] : null;
        // 608.2h: it left: whoever last controlled it (the card is its owner's again; a token is nowhere).
        const last = iid === item.source.iid && (targetedOnStack() || targetedStackItems().length) ? undefined : wasOf(iid)?.controller;
        if (last !== undefined) return [last];
        // "Counter target spell. Its controller draws a card": the spell or ability this item targeted.
        // (On an enters trigger the object "this is about" is the source itself: "its" is still the spell it targeted, 608.2c.)
        const sp = c && iid !== item.source.iid ? undefined : targetedOnStack() ?? targetedStackItems()[0];
        if (sp) return [sp.controller];
        // On a delayed trigger with no object left to name: the player the effect that made it was about.
        if (!c && context.aboutPlayer !== undefined && live.includes(context.aboutPlayer)) return [context.aboutPlayer];
        return c ? [controllerNow(iid!)] : null;
      }
      // "its owner": of the object this is about, else of the source itself ("shuffle it into its owner's library").
      case 'its_owner': {
        const iid = context.iid ?? firstTargetIid() ?? item.source.iid;
        const c = iid ? table.cards[iid] : null, owner = c?.owner ?? wasOf(iid)?.owner;
        return owner !== undefined ? [owner] : null;
      }
      // 607.2a, 108.3: "the exiled card's owner": the owner of each card this permanent's other ability exiled
      // (the ones it held as it left the battlefield); nobody when it exiled nothing.
      case 'owner_of_exiled': {
        const held = (context.exiledWith ?? Object.entries(ctx.overlay?.exiledWith ?? {}).filter(([, s]) => s === item.source.iid).map(([x]) => x)).filter((x) => table.cards[x] && zoneNow(x) === 'exile');
        return [...new Set(held.map((x) => table.cards[x].owner))].filter((s) => live.includes(s));
      }
      // "enchanted player": the player the source Aura is attached to (remembered as its chosen player).
      case 'chosen_player': case 'enchanted_player': return chosenSeat !== undefined && live.includes(chosenSeat) ? [chosenSeat] : null;
      // "Choose two players" as the source entered: those still in the game; "the other chosen player": not the event's one.
      case 'chosen_players': case 'other_chosen_player': {
        const v = srcChosen?.players;
        if (v === undefined) return null;
        return v.split(',').map(Number).filter((s) => live.includes(s) && !(w === 'other_chosen_player' && s === context.player));
      }
      case 'controller_of_target':
      case 'owner_of_target': {
        const iid = firstTargetIid();
        const c = iid ? table.cards[iid] : null;
        // "Counter target spell unless its controller pays {3}": the target is on the stack.
        const sp = c ? undefined : targetedOnStack() ?? targetedStackItems()[0];
        if (sp) return [w === 'owner_of_target' ? table.cards[sp.source.iid ?? '']?.owner ?? sp.controller : sp.controller];
        if (c) return [w === 'owner_of_target' ? c.owner : controllerNow(iid!)];
        // "Any target" was a player ("that player or that permanent's controller may …"): that player.
        const seats = Object.values(legal).flat().flatMap((t) => ('seat' in t ? [t.seat] : []));
        if (seats.length) return [seats[0]];
        // "Up to one target …" and none was chosen: there is no controller, so nobody does it (115.6, 608.2b).
        return !Object.values(item.targets).some((l) => l.length) && /"quantifier":"up_to_target"/.test(JSON.stringify(item.effects)) ? [] : null;
      }
      // "Each opponent attacking that player": your opponents who control a creature attacking the player this is about.
      case 'each_opponent_attacking_that_player': {
        const combat = ctx.overlay?.combat;
        if (context.player === undefined || !combat) return context.player === undefined ? null : [];
        const seats = new Set(combat.attackers.filter((x) => x.defender === context.player && !x.planeswalker).map((x) => (table.cards[x.iid] ? controllerNow(x.iid) : undefined)));
        return opponents.filter((s) => seats.has(s));
      }
      default: return null;
    }
  };

  // Where each card is as this item's own effects move it ("exile it, then return it").
  /** A limit on a whole choice of cards ("total mana value 6 or less"), with each card's mana value for the question. */
  const choiceTotal = (ids: string[], op: Comparison, value: number): ChoiceTotal => ({ stat: 'mana_value', op, value, of: Object.fromEntries(ids.map((x) => [x, objInfo(table, x)?.manaValue ?? null])) });
  const totalWords = (t: ChoiceTotal) => `total ${t.stat === 'power' ? 'power' : 'mana value'} ${t.op === '<=' ? `${t.value} or less` : t.op === '>=' ? `${t.value} or more` : t.op === '<' ? `less than ${t.value}` : t.op === '>' ? `more than ${t.value}` : `${t.op} ${t.value}`}`;
  /** The chosen cards must keep to the total: an answer that doesn't is refused (the question stays); unknown values are the player's word. */
  const checkTotal = (ids: string[], t: ChoiceTotal) => {
    const known = ids.map((x) => t.of[x] ?? (t.stat === 'mana_value' ? objInfo(table, x)?.manaValue : undefined) ?? null);
    const sum = known.reduce<number>((n, v) => n + (v ?? 0), 0);
    if (known.some((v) => v === null)) { manual(`${item.source.name}: the engine doesn't know the mana value of every card chosen — check by hand that they keep to ${totalWords(t)}`); return; }
    if (!compareNums(sum, t.op, t.value)) throw new Error(`${item.source.name}: their ${t.stat === 'power' ? 'powers' : 'mana values'} add up to ${sum}; they must have ${totalWords(t)}`);
  };
  /** Every object this item's own "choose" effects chose so far: "the chosen permanents". */
  const chosenThisWay: string[] = [];
  /** What this item's own sacrifice effects took so far (not its costs): "the sacrificed creature" for later instructions. */
  const sacrificedNow: string[] = [];
  /** Cards this item exiled as it resolved (607.2a): "the cards exiled this way", and linked to its source if that's a permanent. */
  const exiledNow: string[] = [];
  // What this item chose as it resolved ("choose a creature type"), on top of what its source remembers.
  const chosenNow: Record<string, string> = { ...(srcChosen ?? {}) };
  /** What the last effect acted on: "it" for a delayed trigger made after it. '@created': tokens it made. */
  let lastAffected: string[] | '@created' = [];
  /** The cards the last effect that moved cards acted on: "those cards" for a count, also after a token was made since (608.2c). */
  let lastCards: string[] = [];
  /**
   * 608.2c: whom "it / that creature / that card" means for the next instruction, once an instruction of this very item
   * spoke of an object of its own: the target it named, the card it put somewhere, the creature it sacrificed, the token
   * it made. Before any of those (null) it is the object the trigger is about. `[]`: it named none ("up to one", a
   * choice that took nothing, a target gone illegal), so "it" is nothing, never the trigger's object after all.
   */
  let ownThat: string[] | '@created' | null = null;
  /** Inside "for each player": what the totals were as this player's pass began, for those the pass itself adds to. */
  let pass: { from: Partial<Record<keyof typeof TALLIED, number>>; discarded: number } | null = null;
  /**
   * 608.2c: the one object "it" is now, for a number, a copy or a condition: the object the item (or the pass of a loop)
   * is about, else its target, else what its own last instruction spoke of or acted on. Everything asks here.
   */
  const itNow = (): string | undefined => {
    if (context.iid !== undefined) return context.iid;
    const aimed = firstTargetIid();
    if (aimed) return aimed;
    if (context.costChosen || ownIsNone) return undefined;
    const last = (xs: string[] | '@created') => (xs === '@created' ? createdNow : xs).at(-1);
    return ownThat ? last(ownThat) : last(lastAffected) ?? sacrificedNow.at(-1);
  };
  /** Everything "that creature" / "those creatures" stands for: what "each other creature" leaves out. */
  const theseNow = (): string[] => {
    if (ownThat !== null) return ownThat === '@created' ? createdNow : ownThat;
    if (context.iids?.length) return context.iids;
    const x = itNow();
    return x ? [x] : [];
  };
  /** Set while an instruction about "it" is carried out and "it" is nothing. */
  let ownIsNone = false;
  /** A reveal or a choice took nothing: "that card" is no card (not unknown). */
  let thatIsNothing = false;
  /** An instruction before this one is by hand: what "it" / "that creature" means since is something the engine doesn't know. */
  let thatUnread = false;
  /**
   * "Exile up to one target creature. This becomes a copy of that creature", with no target chosen: "that creature" is
   * nothing. On a trigger about its own source it isn't the source (that would be "this").
   */
  const thatUnchosen = (i: number): boolean => !!context.iid && context.iid === item.source.iid && !(Array.isArray(lastAffected) && lastAffected.length) && lastAffected !== '@created'
    && slots.some((s) => s.kind !== 'player' && (s.effectIndex < i || (s.effectIndex === i && afterOwnTarget))) && !legalTargets().length;
  /** The cards this item manifested or cloaked so far (701.40e: one at a time; "the creatures manifested this way"). */
  let manifestedHere: string[] = [];
  /** Set by "one of those": the set stays the same for the effects after it. */
  let keepAffected: string[] | null = null;
  /** The card "reveal the top card of your library" showed: "that card" for the cast, the move and the "still on top" check after it. */
  let revealedTop: string | undefined;
  /** Cards this resolution lets a player cast straight from a library: they are no longer in it for the effects after. */
  const castFromLibrary: string[] = [];
  /** cast_free effects a reveal before them already offered ("cast one of those"): not asked again. */
  const freeCastDone = new Set<Effect>();
  const thatPlayerNow = (): SeatId | undefined => context.player ?? Object.values(legal).flat().flatMap((t) => ('seat' in t ? [t.seat] : []))[0] ?? targetedOnStack()?.controller;
  /** Inside a "for each player" loop whose targets were chosen for the whole loop: the slot, and whose turn of the loop it is. */
  let loopTargets: { slot: string; seat: SeatId } | null = null;
  /** Controllers this item's own effects changed so far (608.2c: later effects see them). */
  const controlNow: Record<string, SeatId> = {};
  /** Ids of the tokens this item's last "create" made, and whether the effect asking may act on them before they exist at the table. */
  let createdNow: string[] = [];
  let createdOk = false;
  /** The tokens just made are copies of this item's own target ("a token that's a copy of target creature. It gains haste."): "it" is the token. */
  let copiedTarget = false;
  /** The permanents whose abilities this item countered ("that permanent loses all abilities"). */
  let counteredSources: string[] = [];
  /** The spells and abilities this item targets (or targeted: one it just countered is still known here). */
  const targetedStackItems = (): StackItem[] => Object.values(legal).flat().flatMap((t) => { const it = 'stackId' in t ? ctx.stackItems?.find((x) => x.id === t.stackId) : undefined; return it ? [it] : []; });
  /** How many separate events (603.2c) and delayed triggers this resolution has made so far (see parts.ts). */
  let part = 0, age = 0, step = 0;
  /** What follows is a separate event from what this resolution did before it. */
  const newEvent = () => { const before = [...out.tableEvents, ...(out.gameEvents ?? [])]; if (before.length) mark(before, PART, part++); verbs.clear(); };
  /** What the event being made has done so far (the verbs of its effects, see `verbOf`). */
  const verbs = new Set<string>();
  const registerDelayed = (event: Extract<Effect, { kind: 'delayed' }>['event'], effects: Effect[], i: number, repeats = false, until?: Extract<Effect, { kind: 'delayed' }>['repeatsUntil'], holdsExiled = false) => {
    // "That creature" / "it": what the last effect moved; else the item's own targets; else the object its trigger was about.
    // (A spell it targeted — "counter target spell. At the beginning of … that spell's mana value / its controller": that spell's card.)
    const spellCards = targetedStackItems().flatMap((x) => (x.kind === 'spell' && !x.copy && x.source.iid ? [x.source.iid] : []));
    const byContext = context.iid ? [context.iid] : null;
    const mine = Array.isArray(ownThat) && hasTriggerObject() ? ownThat : null;
    // Nothing was put there, or no target was chosen: there is no "it" to come back to.
    if (mine && !mine.length && ((event as { what?: ObjectSpec }).what?.quantifier === 'that' || (!!effects[0] && objectOf(effects[0])?.quantifier === 'that'))) return;
    let objs: string[] | '@created' = mine ?? (lastAffected !== '@created' && !lastAffected.length ? (legalTargets().length ? legalTargets() : byContext ?? spellCards) : lastAffected);
    // 400.7: the permanent this ability came from left while it was on the stack: "it" isn't the card that came back.
    const left = item.kind !== 'spell' ? context.srcLeft : undefined;
    const lost = !!left && Array.isArray(objs) && objs.length > 0 && objs === byContext && objs[0] === item.source.iid && zoneNow(objs[0]) === 'battlefield';
    if (lost) objs = [];
    // 111.8: a token that left the battlefield can't come back: what returns later is the others, and with none of them nothing does.
    if (objs !== '@created' && effects[0]?.kind === 'move' && effects[0].to === 'battlefield' && effects[0].what.quantifier === 'that' && objs.some((x) => table.cards[x]?.isToken && zoneNow(x) !== 'battlefield')) {
      objs = objs.filter((x) => !table.cards[x]?.isToken || zoneNow(x) === 'battlefield');
      if (!objs.length) { say(`${item.source.name}: a token that left the battlefield doesn't come back (111.8)`); return; }
    }
    if (left && isSpent({ event, effects }, { source: true, objects: lost })) return;
    // 608.2h: "that spell's mana value" said later is the spell's as it last was on the stack (the face cast, its X), not its card's.
    const spells = objs === spellCards ? targetedStackItems().filter((x) => x.kind === 'spell') : [];
    const worth = spells.length === 1 ? spellAsCast(table, spells[0])?.manaValue : undefined;
    if (worth !== undefined) {
      const fix = (v: unknown): unknown => {
        if (!v || typeof v !== 'object') return v;
        if (Array.isArray(v)) return v.map(fix);
        const o = v as { stat?: unknown; of?: { quantifier?: string; noun?: string } };
        if (o.stat === 'mana_value' && o.of?.quantifier === 'that' && o.of.noun === 'spell') return worth;
        return Object.fromEntries(Object.entries(v).map(([k, y]) => [k, fix(y)]));
      };
      effects = fix(effects) as Effect[];
    }
    // 603.7a: it doesn't see what this resolution did before creating it.
    const before = [...out.tableEvents, ...(out.gameEvents ?? [])];
    if (before.length) mark(before, AGE, age++);
    out.overlayEvents.push({ type: 'delayed_add', ...(before.length ? { [AGE]: age } : {}), delayed: {
      id: `${item.id}:${i}:${out.overlayEvents.length}`, controller: me, source: item.source.iid, sourceName: item.source.name,
      event, effects, ...(holdsExiled ? { held: exiledNow.filter((x) => zoneNow(x) === 'exile') } : {}), ...(left ? { sourceLeft: left } : {}), objects: objs === '@created' ? [] : objs, ...(objs === '@created' ? { bindCreated: true } : {}),
      // 400.7: the ones on the battlefield now are forgotten once they leave it.
      ...(objs !== '@created' && objs.some((x) => zoneNow(x) === 'battlefield') ? { tracked: objs.filter((x) => zoneNow(x) === 'battlefield') } : {}),
      turn: table.turn, ...(table.step ? { step: table.step } : {}), ...(repeats ? { repeats: true } : {}), ...(until ? { until } : {}),
      // "that player" / "target player" in its event: the player this item is about, else the one it targeted.
      ...(thatPlayerNow() !== undefined ? { player: thatPlayerNow() } : {}),
    } });
  };
  const zoneNow = (iid: string): string | undefined => moved[iid] ?? zoneOf(table, iid)?.zone;
  /**
   * 601.2a, 608.2c: the cards that are spells on the stack at this point of the resolution (they wait in the zone they were cast
   * from), this one included, without those this resolution already countered, exiled or returned. The one place that says so.
   */
  const onStackCards = (): Set<string> => new Set([item, ...(ctx.stackItems ?? [])].flatMap((it) => (it.kind === 'spell' && !it.copy && it.source.iid && !moved[it.source.iid] ? [it.source.iid] : [])));
  /**
   * The cards really in a player's hand, graveyard, exile or command zone at this point of the resolution (608.2c):
   * without the cards of spells on the stack, this one included (601.2a: they wait in the zone they were cast from),
   * with the ones this item itself put there (still elsewhere on the table until its events are applied).
   */
  const cardsIn = (seat: SeatId, zone: 'hand' | 'graveyard' | 'exile' | 'command'): string[] => {
    const spells = onStackCards();
    const there = zonesOf(seat)[zone] ?? [];
    return [...there.filter((x) => zoneNow(x) === zone && !spells.has(x) && !preparedHost(table.cards[x])) /* 723.3c: a copy is no card, 108.2 */, ...Object.entries(moved).flatMap(([x, z]) => (z === zone && table.cards[x]?.owner === seat && !table.cards[x].isToken && !there.includes(x) ? [x] : []))];
  };
  // 608.2c, 608.2h: an instruction reads a permanent's size and types as this item's EARLIER instructions left them
  // (counters put, a pump given): the board with the events made before this instruction began. An object that has
  // left the battlefield, or wasn't there when the item began to resolve, is read as before.
  const charsNow = (iid: string): ObjInfo | null => ctx.charsOf?.(iid) ?? leftHere[iid]?.info ?? null;
  /** Who controls it now; what left the battlefield while this resolves: who last did (608.2h). */
  const controllerNow = (iid: string): SeatId => controlNow[iid] ?? (zoneOf(table, iid)?.zone === 'battlefield' ? ctx.charsOf?.(iid)?.controller : leftHere[iid]?.info.controller) ?? table.cards[iid].controller;
  /** Its card as it lies on the battlefield, or last lay there (608.2h). */
  const cardNow = (iid: string): TableState['cards'][string] | undefined => (zoneOf(table, iid)?.zone !== 'battlefield' && leftHere[iid]?.card) || table.cards[iid];
  /** While "for each opponent, … target … that player controls" runs: the player whose turn in the loop it is. */
  let eachPlayerNow: SeatId | undefined;
  /** The instruction right after the one being done, in the same list (what becomes of what is chosen now). */
  let effectAfter: Effect | null = null;
  const unsureSaid = new Set<string>();
  /** A part of a description the engine couldn't check: said once, as something for the players to check. */
  const unsureFilter = (why: string) => { if (!unsureSaid.has(why)) { unsureSaid.add(why); out.manual.push(`${item.source.name}: the engine can't check ${why} — check by hand that what it affects fits`); } };
  /** A creature this item itself just suspected counts as suspected for its later effects (608.2c: "suspect …, then goad all suspected creatures"). */
  const withOwnMarks = (iid: string, given: ObjectSpec): ObjectSpec => {
    // The same for the Ring-bearer it just chose, and the one that no longer is (701.54a).
    const bearer = given.is?.includes('ring_bearer') ? out.tableEvents.filter((ev) => ev.type === 'choose' && ev.iid === iid && ev.key === 'ringBearer').at(-1) : undefined;
    const spec = !bearer ? given : bearer.type === 'choose' && bearer.value ? { ...given, is: given.is!.filter((x) => x !== 'ring_bearer') } : { ...given, types: ['no longer the Ring-bearer'] };
    return (spec.is?.includes('suspected') && out.tableEvents.some((ev) => ev.type === 'choose' && ev.iid === iid && ev.key === 'suspected' && !!ev.value)
    ? { ...spec, is: spec.is.filter((x) => x !== 'suspected') } : spec);
  };
  /** A card this item itself put onto the battlefield is judged as it is there (608.2c: "put creature cards onto the battlefield", then "creatures with power 4 or greater gain …"). */
  const cameNow = (iid: string): ObjInfo | null => (moved[iid] === 'battlefield' && zoneOf(table, iid)?.zone !== 'battlefield' ? nowBoard()?.charsOf(iid) ?? null : null);
  const fitsChars = ctx.charsOf ? Object.assign((iid: string) => cameNow(iid) ?? charsNow(iid), { everyType: (ctx.charsOf as { everyType?: Set<string> }).everyType }) : undefined;
  /** "The rest", "each other creature": the ones it leaves out, all of them (608.2c); undefined when the engine doesn't know which. */
  const leftOutNow = (): string[] | undefined => {
    if (thatIsNothing) return [];
    if (ownThat !== null || context.iids?.length || context.iid !== undefined) return theseNow();
    const those = legalTargets().length ? legalTargets() : theseNow();
    return those.length ? those : undefined;
  };
  const fits = (iid: string, spec: ObjectSpec, controller: SeatId, ofThose = false) => (!spec.notChosenThisWay || !chosenThisWay.includes(iid)) && (!spec.milledThisWay || milledNow.includes(iid)) && (!spec.drawnThisTurn || drawnNow.has(iid) || !!ctx.drawnThisTurn?.includes(iid)) && fitsSpec(table, iid, withOwnMarks(iid, spec), controller, (ofThose || spec.milledThisWay) && spec.zone ? (x) => (foundIn(x, spec.zone!) ? (spec.zone as ZoneId) : zoneNow(x)) : zoneNow, { ...(spec.notThat ? { leftOut: leftOutNow() } : {}), exiledNow, overlay: ctx.overlay, charsOf: fitsChars, sourceIid: item.source.iid, unsure: unsureFilter, chosen: chosenNow, ...(item.cast ? { cast: item.cast } : {}), context, amount: (a) => amount(a) });

  /**
   * Objects an effect acts on: chosen targets, "this", "that", every matching object, or a choice
   * — on the battlefield, or in the zone the description names (a graveyard, a hand, exile).
   * `optional`: the player may choose fewer ("up to", "you may put …").
   */
  /** 701.17c: a card milled this way is found where it went, also when something sent it to exile instead of the graveyard. */
  const foundIn = (iid: string, zone: string): boolean => zoneNow(iid) === zone || (zone === 'graveyard' && zoneNow(iid) === 'exile' && milledNow.includes(iid));
  /** "One of them": the candidates, without asking (the objects the effect before acted on, else the ones that set it off). */
  const oneOfThose = (spec: ObjectSpec, chooser: SeatId) => {
    const zone = spec.zone ?? 'battlefield';
    const { quantifier: _q, count: _c, min: _m, zone: _z, noun: _n, notThis: _t, ...filter } = spec;
    void _q; void _c; void _m; void _z; void _n; void _t;
    const filtered = Object.keys(filter).length > 0;
    const those = (Array.isArray(lastAffected) && lastAffected.length ? lastAffected : context.iids ?? []).filter((x) => foundIn(x, zone) && (!spec.notThis || x !== item.source.iid) && (!filtered || fits(x, { ...filter, quantifier: 'a', zone } as ObjectSpec, chooser, true)));
    return { filter, filtered, those };
  };
  /** 603.6, 400.7: the object this trigger is about left the graveyard while it waited: the card is a new object, wherever it is now. */
  const isNewObject = (iid: string): boolean => !moved[iid] && (!!item.context?.gone?.includes(iid)
    // (… or left the battlefield while it waited and is there again: 603.7c.)
    || (!!item.context?.left?.includes(iid) && zoneOf(table, iid)?.zone === 'battlefield'));
  const objects = (spec: ObjectSpec, i: number, chooser: SeatId = me, verb = choiceVerb(effectNow, spec), optional = false): string[] | null => {
    const zone = spec.zone ?? 'battlefield';
    const inZone = (iid: string | null | undefined): iid is string => !!iid && foundIn(iid, zone) && !isNewObject(iid);
    // "Each creature target player controls": the player this effect targeted (still a legal target).
    if (spec.controller === 'target_player' && !TARGETED_OBJECT.has(spec.quantifier)) {
      const t = i < 0 ? undefined : (legal[`p${i}`] ?? []).find((x) => 'seat' in x);
      if (!t || !('seat' in t)) return i < 0 ? null : [];
      const saved = context.player;
      context.player = t.seat;
      try { return objects({ ...spec, controller: 'that_player' }, i, chooser, verb, optional); } finally { if (saved === undefined) delete context.player; else context.player = saved; }
    }
    if (TARGETED_OBJECT.has(spec.quantifier)) {
      // Inside "for each opponent, … up to one target … that player controls": that player's one, of the targets chosen for the loop.
      if (i < 0 && loopTargets) {
        const { slot, seat } = loopTargets;
        return (legal[slot] ?? []).flatMap((t) => ('iid' in t && table.cards[t.iid] && zoneNow(t.iid) !== 'gone' && aimedUnder(t.iid) === seat ? [t.iid] : []));
      }
      // A target inside "for each …" / "you may …": chosen per part, which the stack doesn't hold yet.
      if (i < 0) return null;
      const picked = (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t && table.cards[t.iid] && zoneNow(t.iid) !== 'gone' ? [t.iid] : []));
      // Inside "for each opponent, … target … that player controls": this player's own (one each, unless it says more).
      if (eachPlayerNow === undefined) return picked;
      return picked.filter((x) => (spec.owner === 'that_player' ? table.cards[x].owner : aimedUnder(x)) === eachPlayerNow).slice(0, typeof spec.count === 'number' ? spec.count : 1);
    }
    // "Exile this" on an instant or sorcery: the spell's own card, wherever it waits while on the stack.
    if (spec.quantifier === 'this' && item.kind === 'spell' && !spec.zone && item.source.iid && table.cards[item.source.iid] && zoneNow(item.source.iid) !== 'battlefield' && zoneNow(item.source.iid) !== 'gone') return [item.source.iid];
    // 400.7e: "when this dies, you may exile it" (The Balrog of Moria): a trigger about its own source leaving the
    // battlefield finds the card it became in the graveyard (a public zone), for an effect that moves it on.
    if (spec.quantifier === 'this' && !spec.zone && item.kind === 'triggered' && item.source.iid && context.iid === item.source.iid && context.lki && !context.left?.includes(item.source.iid)
      && (effectKind === 'exile' || effectKind === 'bounce' || effectKind === 'move') && zoneNow(item.source.iid) === 'graveyard' && !isNewObject(item.source.iid)) return [item.source.iid];
    if (spec.quantifier === 'this') return inZone(item.source.iid) && !(sourceReplaced && zone === 'battlefield' && !moved[item.source.iid]) ? [item.source.iid] : [];
    // "It gains haste until end of turn" right after "create a token": the tokens this item just made
    // (only for effects that live beside the table: keywords, +N/+N, counters).
    if (spec.quantifier === 'that' && lastAffected === '@created' && (createdOk || (createdNow.length > 0 && createdNow.every((x) => !!table.cards[x]))) && context.iid === undefined && (!firstTargetIid() || copiedTarget)) return [...createdNow];
    // "When this enters, manifest dread, then attach this to that creature": "that" is the one just made, not the source the trigger is about.
    if (spec.quantifier === 'that' && zone === 'battlefield' && context.iid && context.iid === item.source.iid && lastAffected === manifestedHere && manifestedHere.length) return manifestedHere.filter((x) => zoneNow(x) === 'battlefield');
    // Inside "for each of those tokens": the one of them the loop has reached.
    if (spec.quantifier === 'that' && createdOk && context.iid && !table.cards[context.iid] && madeSoFar.some((m) => m.iid === context.iid)) return [context.iid];
    // (A trigger about several objects — "one or more Cats die" — whose effect then speaks of the card it just
    // exiled, "exile this, then return it": none of the trigger's objects is there, so the words below decide.)
    // In a "when you do" trigger (603.12), "it" after one of its own targeted effects is that target, before
    // anything the first ability was about (the card discarded to get here is not "it").
    if (spec.quantifier === 'that' && context.reflexive && (i > 0 || (i === 0 && afterOwnTarget)) && zone === 'battlefield' && !spec.types && !spec.anyTypes) for (let j = afterOwnTarget ? i : i - 1; j >= 0; j--) {
      const own = (legal[`t${j}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : []));
      if (own.length) return own.filter((x) => inZone(x));
    }
    if (spec.quantifier === 'that' && thatUnchosen(i)) return [];
    // 400.7e, 603.6c: "whenever another creature dies, exile it" finds the card it became in the graveyard, as for "this"
    // above: only the one it became then (one that left the graveyard since is a new object), never a token (it isn't there).
    if (spec.quantifier === 'that' && !spec.zone && item.kind === 'triggered' && (effectKind === 'exile' || effectKind === 'bounce')) {
      const died = (context.iids?.length ? context.iids.filter((x) => context.lkis?.[x]) : context.iid && context.lki ? [context.iid] : []).filter((x) => !context.left?.includes(x));
      const there = died.filter((x) => zoneNow(x) === 'graveyard' && !isNewObject(x));
      if (there.length) return there;
    }
    // "Exile it with a hit counter on it" (Mari, the Killing Quill): the counter goes on the card this item just exiled.
    if (spec.quantifier === 'that' && !spec.zone && effectKind === 'add_counters') {
      const put = (context.iids?.length ? context.iids : context.iid ? [context.iid] : legalTargets()).filter((x) => moved[x] === 'exile');
      if (put.length) return put;
    }
    if (spec.quantifier === 'that' && context.iids?.length && (zone === 'battlefield' || context.iids.some((x) => inZone(x)))) return context.iids.filter((x) => inZone(x));
    if (spec.quantifier === 'that') {
      // "Tap up to two target creatures and put a stun counter on each of them": every target of the effect before.
      // (In a "when you do" trigger, "it" after one of its own targeted effects is that target, not what the first ability was about.)
      if (i > 0 && zone === 'battlefield' && !spec.types && !spec.anyTypes) {
        const before = (legal[`t${i - 1}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : []));
        if (before.length > 1) return before.filter((x) => inZone(x));
        if (context.reflexive) for (let j = i - 1; j >= 0; j--) {
          const own = (legal[`t${j}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : []));
          if (own.length) return own.filter((x) => inZone(x));
        }
      }
      // "that creature" / "it": the object the trigger is about, else the one this item targeted.
      let that = context.iid ?? firstTargetIid();
      // "That land" on an attack trigger that targeted a land: when the description says what it is and the
      // trigger's own object isn't one but this item's target is, the target is meant.
      const described = spec.types?.length || spec.anyTypes?.length || spec.subtypes?.length;
      const target = firstTargetIid();
      // "When this enters, put a counter on target creature. Then move counters onto THAT creature": on a trigger
      // about its own source, "that" is the object it targeted (the source would be "this").
      // (On the battlefield only: a card the effect moved elsewhere is found by the rules below.)
      if (zone === 'battlefield' && context.iid && context.iid === item.source.iid && target && target !== context.iid && legalTargets().includes(target) && inZone(target)) that = target;
      if (described && context.iid && target && target !== context.iid && legalTargets().includes(target)) {
        const bare = { ...spec, quantifier: 'a' as const, zone: zoneNow(context.iid) as Zone };
        if (!fits(context.iid, bare, me) && fits(target, { ...bare, zone: zoneNow(target) as Zone }, me)) that = target;
      }
      // An activated ability or spell with no target: "that land" is what this item's last effect acted on
      // (Fabled Passage: "search … put it onto the battlefield tapped … untap that land").
      if (!that && ownThat && !ownThat.length) return [];
      if (!that && Array.isArray(lastAffected) && lastAffected.length) return lastAffected.filter((x) => inZone(x));
      // "Exile target creature, then return that card" on an enters / attack / damage trigger: "that card" is
      // the card this item just put there (every one of them: "those cards"), or the one it targeted — never
      // the permanent the trigger is about, which isn't in that zone at all.
      if (zone !== 'battlefield' && !inZone(that)) {
        if (Array.isArray(lastAffected) && lastAffected.length && lastAffected.every((x) => moved[x] === zone)) return lastAffected.filter((x) => inZone(x));
        const own = legalTargets().filter((x) => inZone(x));
        if (own.length) return own;
      }
      // "Exile any number of target permanents, then return those cards": every card the effect before moved there.
      if (!context.iid && zone !== 'battlefield' && Array.isArray(lastAffected) && lastAffected.length > 1 && lastAffected.every((x) => moved[x] === zone)) return lastAffected.filter((x) => inZone(x));
      // "If that's another creature, it gains …" (backup, 702.165a): not when "that" is this object itself.
      if (spec.notThis && that === item.source.iid) return [];
      if (zone === 'battlefield' && isReplaced(that) && that === context.iid) return []; // 400.7: "it" was the object that left
      return inZone(that) && (!legalTargets().length || legalTargets().includes(that) || that === context.iid || zone !== 'battlefield') ? [that] : [];
    }
    // "Put a +1/+1 counter on enchanted creature" (an Aura's or Equipment's own ability): what it is attached to now.
    if (spec.quantifier === 'enchanted' || spec.quantifier === 'equipped') {
      const src = item.source.iid;
      const here = !!src && !sourceReplaced && zoneNow(src) === 'battlefield';
      // 608.2h: the source left while this waited: the permanent it was attached to as it last was there.
      const host = src && (srcWas || here) ? hostNow(nowBoard()?.table ?? table) : null;
      // (It was on one that left since: there is no such creature any more, 400.7. An Equipment attached to nothing has no equipped creature either.)
      if (!host && (srcWas?.was?.host || srcWas?.was || (spec.quantifier === 'equipped' && (here || srcWas)))) return [];
      // (Attached to nothing the engine knows of: left to the players rather than silently skipped.)
      if (!host) return null;
      return inZone(host) && fits(host, { ...spec, quantifier: 'a' }, me) ? [host] : [];
    }
    // "If an ability of an artifact, creature or planeswalker is countered this way, that permanent …".
    if (spec.quantifier === 'source_of_that') return counteredSources.filter((x) => inZone(x) && fits(x, { ...spec, quantifier: 'a', zone }, me));
    // "Put a deathtouch counter on either of them": one of the objects the effect before acted on.
    // "Destroy one of the chosen permanents": what this item's own "choose" effects chose (still there).
    if (spec.quantifier === 'chosen_this_way') return chosenThisWay.filter((x) => inZone(x) && fits(x, { ...spec, quantifier: 'a', zone }, me));
    if (spec.quantifier === 'one_of_those') {
      // The objects the effect before acted on; on a "one or more … enter" trigger with nothing before, the ones that entered.
      // ("Up to two land cards from among the cards milled this way": only those that fit, up to `count`; `min: 0` = up to.)
      const { filter, filtered, those } = oneOfThose(spec, chooser);
      const n = typeof spec.count === 'number' ? spec.count : 1;
      const least = Math.min(spec.min ?? 1, n);
      if (those.length <= least) return those;
      if (n === 1 && least === 1 && those.length <= 1) return those;
      const a = ask({ kind: 'choose_objects', seat: chooser, among: those, min: Math.min(least, those.length), max: Math.min(n, those.length), ...givesUp(verb), text: `${seatName(chooser)}: ${srcName} — ${verbWith(verb, n === 1 ? 'which of them' : `${least === 0 ? 'up to ' : ''}${n} of them${filtered ? ` (${specWords({ ...filter, quantifier: 'a' } as ObjectSpec, true)})` : ''}`)}?`, ask: filtered ? undefined : verbAsk(verb, effectNow, { quantifier: 'one_of_those', count: n, min: least }, verbWith(verb, n === 1 ? 'which of them' : `${least === 0 ? 'up to ' : ''}${n} of them`), 'may', srcName) });
      if (a === undefined) return null;
      // The later "one of them" effects still mean the same set (the first pick doesn't narrow it).
      const picked = (a as string[]).filter((x) => those.includes(x)).slice(0, n);
      keepAffected = those;
      return picked;
    }
    // "The top two cards of that player's library": the first ones of it, as many as there are.
    if (zone === 'library' && spec.position === 'top' && spec.quantifier === 'each' && typeof spec.count === 'number' && spec.count > 1 && spec.controller && spec.controller !== 'any') {
      const whose = players(spec.controller as Who, i);
      if (whose?.length === 1 && whose[0] !== GOLDFISH) return library[whose[0]].slice(0, spec.count);
      return whose && !whose.length ? [] : null;
    }
    // (601.2a: a spell's card waits in the zone it was cast from while it is on the stack — this one too: it isn't there.)
    const spellCards = zone === 'battlefield' || zone === 'library' ? null : onStackCards();
    // "That weren't put there this way": not the cards this resolution itself moved into that zone.
    // "From your hand and/or graveyard": one choice, one count, over both zones; what isn't chosen from the hand stays hidden.
    if (spec.zones?.length) {
      const waiting = onStackCards();
      const all = spec.zones.flatMap((z) => [...table.players.flatMap((p) => p.zones[z as ZoneId] ?? []).filter((x) => zoneNow(x) === z), ...Object.keys(moved).filter((x) => moved[x] === z && zoneOf(table, x)?.zone !== z)]);
      const among = [...new Set(all)].filter((x) => !waiting.has(x) && fits(x, spec, chooser));
      const n = spec.countAmount !== undefined ? amount(spec.countAmount) : spec.count === 'X' ? amount('X') : spec.quantifier === 'any_number' ? among.length : spec.count ?? 1;
      if (n === null) return null;
      const min = optional || spec.quantifier === 'up_to' || spec.quantifier === 'any_number' ? 0 : Math.min(n, among.length);
      // (Nothing in the graveyard fits: whether something in the hand does is not for the others to know.)
      if (!among.length && !(spec.zones.includes('hand') && asksNone(spec, chooser))) return [];
      if (n <= 0 && spec.quantifier !== 'any_number') return [];
      const wanted = specWords({ ...spec, countAmount: undefined, count: n });
      const a = ask({ kind: 'choose_objects', seat: chooser, among, min, max: Math.min(n, among.length), text: `${seatName(chooser)}: ${srcName} — ${verbWith(verb, wanted, n > 1)}`.replace(/ {2,}/g, ' '), ask: verbAsk(verb, effectNow, { ...spec, countAmount: undefined, count: n }, wanted, 'do', srcName) });
      return a === undefined ? null : (a as string[]).filter((x) => among.includes(x)).slice(0, n);
    }
    // (A token a doubler added goes with the one it was added to: what is done to that one is done to it too, minted.ts.)
    const pool = table.players.flatMap((p) => p.zones[zone as ZoneId] ?? []).filter((iid) => zoneNow(iid) === zone && !twins.has(iid) && !spellCards?.has(iid) && !(spec.notPutThereThisWay && moved[iid] === zone))
      .concat(spec.notPutThereThisWay ? [] : Object.entries(moved).filter(([iid, z]) => z === zone && zoneOf(table, iid)?.zone !== zone).map(([iid]) => iid))
      .concat(spec.milledThisWay ? milledNow.filter((x) => zoneNow(x) !== zone && foundIn(x, zone)) : []);
    if (spec.quantifier === 'each' || spec.quantifier === 'another_each') {
      const there = pool.filter((iid) => fits(iid, { ...spec, zone }, me) && !(spec.quantifier === 'another_each' && iid === item.source.iid));
      // 608.2c / 611.2c: the tokens this very resolution made are among "each …" for what follows (for the
      // effects that live beside the table: keywords, +N/+N, counters, "becomes").
      return (createdOk || effectKind === 'becomes') && zone === 'battlefield' && madeSoFar.length ? [...there, ...madeFitting(spec, me).filter((x) => !there.includes(x))] : there;
    }
    if (['a', 'chosen', 'another', 'up_to', 'one_or_more', 'any_number'].includes(spec.quantifier)) {
      const fitting = pool.filter((iid) => fits(iid, { ...spec, zone }, chooser) && !(spec.quantifier === 'another' && iid === item.source.iid)), among = verb === 'sacrifice' ? canGive(fitting, chooser) : fitting;
      // "up to X, where X is …": the number worked out now.
      // ("Sacrifice X lands": a count of X is the spell's X, 107.3.)
      const computed = spec.countAmount !== undefined ? amount(spec.countAmount) : spec.count === 'X' ? amount('X') : undefined;
      if (computed === null) return null;
      /** Nothing in that hand fits, and it is asked all the same: the others can't tell. */
      const none = zone === 'hand' && !among.length && asksNone(spec, chooser);
      const n = computed !== undefined ? Math.max(0, computed) : spec.quantifier === 'any_number' ? Math.max(among.length, none ? 1 : 0) : typeof spec.count === 'number' ? spec.count : 1;
      if (n === 0) return [];
      /** They may choose none. (The words say so from the card, not from what the hand holds.) */
      const free = optional || spec.quantifier === 'up_to' || spec.quantifier === 'any_number';
      const min = free ? 0 : Math.min(n, among.length);
      // Nothing to choose: everything (701.21a: sacrifice what you can). Hidden zones always ask.
      // (The top card of a library is no choice either, and asking would show it: 406.3, 401.2.)
      if (among.length <= n && min === among.length && ((zone !== 'hand' && zone !== 'library') || (zone === 'library' && spec.position === 'top'))) { tellForced(chooser, among); return among; }
      if (!among.length && !none) return [];
      // "… with total mana value X or more" (collect evidence, 701.59a): a limit on the whole choice, shown as it is made.
      const tmvLimit = spec.totalManaValue ? amount(spec.totalManaValue.value) : undefined;
      if (tmvLimit === null) return null;
      const total = spec.totalManaValue && tmvLimit !== undefined ? choiceTotal(among, spec.totalManaValue.op, tmvLimit) : undefined;
      // "Up to one creature card from your hand", "any number of lands", "2 creatures".
      // ("With toughness 2 or less", not "that creature's toughness": the number, when it is known.)
      const limitNow = spec.stat && typeof spec.stat.value !== 'number' ? amount(spec.stat.value) : null;
      const plainSpec: ObjectSpec = { ...spec, quantifier: 'a', count: undefined, countAmount: undefined, controller: (zone !== 'battlefield' || verb !== 'sacrifice') && chooser === me ? spec.controller : undefined, totalManaValue: undefined, ...(limitNow !== null ? { stat: { ...spec.stat!, value: limitNow } } : {}) };
      const one = n === 1 && spec.quantifier !== 'any_number';
      const loose = zone === 'hand' ? free : min === 0;
      // ("Any number of" is the same words for one that fits as for five.)
      const several = n > 1 || spec.quantifier === 'any_number';
      const wanted = spec.oneOfEach && spec.anyTypes ? spec.anyTypes.map((t) => specWords({ ...plainSpec, anyTypes: undefined, oneOfEach: undefined, types: [t] })).map((w, k, all) => (k < all.length - 1 ? w.replace(/ from your hand$/, '') : w)).join(' and/or ') : `${one ? (loose ? `up to one ${specWords(plainSpec).replace(/^an? /, '').replace(/^another /, 'other ')}` : specWords(plainSpec)) : `${spec.quantifier === 'any_number' ? 'any number of' : `${loose ? 'up to ' : ''}${n}`} ${specWords(plainSpec, true)}`}${total ? ` with ${totalWords(total)}` : ''}`;
      const a = ask({ kind: 'choose_objects', seat: chooser, among, min, max: n, ...(total ? { total } : {}), ...givesUp(verb), text: `${seatName(chooser)}: ${srcName} — ${verbWith(verb, wanted, several)}`.replace(/ {2,}/g, ' '), ask: spec.oneOfEach || total ? undefined : verbAsk(verb, effectNow, { ...plainSpec, quantifier: spec.quantifier === 'any_number' ? 'any_number' : loose ? 'up_to' : 'a', ...(several && spec.quantifier !== 'any_number' ? { count: n } : {}) }, verbWith(verb, wanted, several).replace(/ {2,}/g, ' '), 'do', srcName) });
      if (a === undefined) return null;
      const picked = (a as string[]).filter((x) => among.includes(x)).slice(0, n);
      // (Choosing none is always allowed: then it isn't done, 701.59a.)
      if (total && picked.length) checkTotal(picked, total);
      // "A creature card and/or a land card": one card for each type at most (one that is both counts as either).
      if (spec.oneOfEach && spec.anyTypes && picked.length > 1) {
        const typesOf = (x: string) => spec.anyTypes!.filter((t) => hasType(objInfo(table, x)?.typeLine ?? '', t));
        const pair = (k: number, used: string[]): boolean => k >= picked.length || typesOf(picked[k]).some((t) => !used.includes(t) && pair(k + 1, [...used, t]));
        if (!pair(0, [])) throw new Error(`${item.source.name}: choose at most one ${spec.anyTypes.join(' and one ')} card`);
      }
      return picked;
    }
    return null;
  };

  /** 400.4a: an instant or sorcery card (a double-faced card with such a front too) can't enter the battlefield: it stays where it is, said so. */
  const staysOut = (iid: string): boolean => {
    if (table.cards[iid].isToken || table.cards[iid].copyOf || zoneNow(iid) === 'battlefield') return false;
    const def = table.defs[table.cards[iid].defId];
    const front = cardFront(def).typeLine.split(' — ')[0];
    if (!/\b(Instant|Sorcery)\b/.test(front)) return false;
    manual(`${def?.name ?? 'That card'} is ${/Instant/.test(front) ? 'an instant' : 'a sorcery'} card: it can't be put onto the battlefield and stays where it is (400.4a)`);
    return true;
  };
  const moveEach = (iids: string[], to: ZoneId, where?: 'top' | 'bottom', flags: { destroy?: boolean; destroyBy?: SeatId; noRegen?: boolean; sacrifice?: boolean; faceDown?: boolean } = {}) => {
    // One move per card, as its owner's action, so each lands in its owner's zone.
    const went: string[] = [], together = new Map<SeatId, { from: unknown; iids: string[] }>();
    for (const iid of iids) {
      if (to === 'battlefield' && !flags.faceDown && staysOut(iid)) continue;
      // 701.8a, 701.21a: only what is on the battlefield is destroyed or sacrificed; an earlier part of this moved it.
      if ((flags.destroy || flags.sacrifice) && moved[iid] && zoneNow(iid) !== 'battlefield') continue;
      // 406.3: exiled face down straight from a library by an effect that lets nobody look: not even its owner sees it.
      const unseen = to === 'exile' && !!flags.faceDown && zoneNow(iid) === 'library' && !item.effects.some((x) => /^(look|dig|scry|surveil|search|reveal)/.test(x.kind));
      // 401.4: what goes to a library together goes in one move: line by line, everybody could read in which order its owner put the cards.
      // (Per owner, and per zone they come from: hand and graveyard shuffled in are told apart.)
      const owner = table.cards[iid].owner, from = zoneNow(iid), last = to === 'library' ? together.get(owner) : undefined;
      if (last && last.from === from) { if (where === 'bottom') last.iids.push(iid); else last.iids.unshift(iid); }
      else {
        const goes = [iid];
        out.tableEvents.push({ type: 'move', seat: owner, iids: goes, to, ...(where ? { where } : {}), ...(to === 'battlefield' ? { put: true } : {}), ...flags, ...(unseen ? { unseen: true } : {}) });
        together.set(owner, { from, iids: goes });
      }
      // A token that leaves the battlefield stops existing (111.7); it can't come back.
      moved[iid] = table.cards[iid].isToken && to !== 'battlefield' ? 'gone' : to;
      went.push(iid);
      // 607.2a: "the exiled card" / "cards exiled with this" are the ones this very source exiled.
      if (to === 'exile' && !table.cards[iid].isToken && !exiledNow.includes(iid)) exiledNow.push(iid);
    }
    if (iids.length) lastAffected = went;
    return went;
  };
  /**
   * 401.4: cards an instruction puts on the top or the bottom of a library at the same time, in the order they go there:
   * each owner with two or more of them (that aren't the same card twice) arranges their own. The one place that settles
   * it; not when that library is shuffled next, nor for cards the owner may not see.
   */
  const arranged = (iids: string[], top: boolean): string[] => {
    if (iids.length < 2 || effectAfter?.kind === 'shuffle') return iids;
    const out_ = [...iids];
    const unseen = new Set(out.tableEvents.flatMap((ev) => (ev.type === 'move' && ev.unseen ? ev.iids : [])));
    for (const seat of [...new Set(iids.flatMap((x) => (table.cards[x] ? [table.cards[x].owner] : [])))].sort((a, b) => apnap(a) - apnap(b))) {
      const mine = iids.filter((x) => table.cards[x]?.owner === seat && !table.cards[x].isToken);
      if (mine.length < 2 || new Set(mine.map((x) => table.cards[x].defId)).size < 2) continue;
      if (mine.some((x) => !['battlefield', 'graveyard', 'exile', 'hand'].includes(zoneNow(x) ?? '') || table.cards[x].faceDown || unseen.has(x))) continue;
      const o = ask({ kind: 'order_items', seat, items: mine.map((x) => ({ id: x, label: called(x, 'a card') })), ...(top ? { top: true as const } : {}), text: top ? `${seatName(seat)}: ${srcName} — put them back on top in which order? (the first ends on top)` : `${seatName(seat)}: ${srcName} — put them on the bottom in which order? (the last ends on the very bottom)`, ask: askKey(top ? 'orderTop' : 'orderOnBottom', { card: srcName }) });
      if (!Array.isArray(o)) { manual(`${seatName(seat)} may put those cards ${top ? 'on top' : 'on the bottom'} of their library in any order (401.4)`); continue; }
      const said = (o as string[]).filter((x) => mine.includes(x));
      const order = [...said, ...mine.filter((x) => !said.includes(x))];
      if (top) order.reverse(); // (Each goes on top of the one before it.)
      iids.forEach((x, k) => { if (mine.includes(x)) out_[k] = order.shift()!; });
    }
    return out_;
  };
  let combatNow: NonNullable<RulesOverlay['combat']> | undefined;
  /**
   * 508.4: whom a permanent put onto the battlefield attacking attacks: the player the ability is about, or
   * (508.4) a player, or a planeswalker of theirs, of its controller's choice.
   */
  const walkersOf = (s: SeatId) => table.players.flatMap((p) => p.zones.battlefield).filter((x) => {
    const tl = charsNow(x)?.typeLine ?? typeLineOf(table, x);
    if (zoneNow(x) !== 'battlefield') return false;
    // 508.4: a battle that player protects can be entered attacking too.
    return isBattle(tl) ? attackedSeat(table, x, tl) === s : /\bplaneswalker\b/i.test(tl) && controllerNow(x) === s;
  });
  /** 508.4: the same for several: each may attack another player or planeswalker. One question when they all go the same way, else one for each. */
  const attackWhomEach = (how: string | undefined, entering: string[], named = true): { defender: SeatId; planeswalker?: string }[] | undefined => {
    const names = named ? entering : [];
    const first = attackWhom(how, names);
    if (first === undefined) return undefined;
    const among = opponents.filter((x) => x !== GOLDFISH || table.players.length === 1).flatMap((x) => [x, ...walkersOf(x)]);
    if (entering.length < 2 || how === 'that_player' || how === 'defending_player' || among.length < 2) return entering.map(() => first);
    const cards = names.map((x) => publicName(table, x)).join(', ');
    const same = ask({ kind: 'choose_option', seat: me, options: [`All ${entering.length} attack there`, 'Choose for each of them'], text: `${seatName(me)}: ${srcName} — ${cards || `the ${entering.length} creatures`}: do they all attack the same player or planeswalker? (508.4)`, ask: askKey(cards ? 'cardsAttackSame' : 'theyAttackSame', { cards, x: entering.length }, { src: srcName }), optionAsks: [askKey('opt.allThere', { n: entering.length }), askKey('opt.eachOfThem')] });
    if (same === undefined) return undefined;
    // (The one just answered is the first one's; each of the others is asked by its name.)
    const each = entering.map((x, k) => (k === 0 || Number(same) !== 1 ? first : attackWhom(how, named ? [x] : [])));
    return each.every((x) => x !== undefined) ? each as { defender: SeatId; planeswalker?: string }[] : undefined;
  };
  const attackWhom = (how: string | undefined, entering: string[] = []): { defender: SeatId; planeswalker?: string } | undefined => {
    if (how === 'that_player' || how === 'defending_player') return context.player === undefined ? undefined : { defender: context.player };
    const among = opponents.filter((x) => x !== GOLDFISH || table.players.length === 1);
    const options = among.flatMap((x) => [`p${x}`, ...walkersOf(x)]);
    if (options.length <= 1) return among.length ? { defender: among[0] } : undefined;
    // 608.2c: the card is known (revealed, or chosen) by the time its controller says whom it attacks: the question names it.
    const names = entering.map((x) => publicName(table, x)).join(', ');
    const walker = options.length > among.length;
    const a = ask({ kind: 'choose_objects', seat: me, among: options, min: 1, max: 1, text: `${seatName(me)}: ${srcName} — ${names || 'it'} ${entering.length > 1 ? 'enter' : 'enters'} attacking: which player${walker ? ' or planeswalker' : ''}? (508.4)`, ask: names ? askKey(walker ? 'cardEntersAttackingWalker' : 'cardEntersAttacking', { cards: names }, { src: srcName }) : askKey(walker ? 'entersAttackingWalker' : 'entersAttacking', undefined, { src: srcName }) });
    if (a === undefined) return undefined;
    const pick = (a as string[])[0] ?? '';
    // 508.4: its controller chooses: an answer that names none of them is refused (the question stays), never guessed.
    if (!options.includes(pick)) throw new Error(`${item.source.name}: choose which player${options.length > among.length ? ' or planeswalker' : ''} it attacks (508.4)`);
    return /^p-?\d+$/.test(pick) ? { defender: Number(pick.slice(1)) } : { defender: attackedSeat(table, pick, charsNow(pick)?.typeLine) ?? controllerNow(pick), planeswalker: pick };
  };
  /** Put cards onto the battlefield with the usual riders: tapped, under someone's control, with counters. */
  type EntersWith = { counter: string; amount: Amount; if?: ObjectSpec };
  const toBattlefield = (all: string[], e: { tapped?: boolean; underControlOf?: Who; withCounters?: EntersWith | EntersWith[]; attacking?: string; faceDown?: boolean; faceDownAs?: string[]; transformed?: boolean }, i: number) => {
    // 712.11a: a card that isn't double-faced, told to enter transformed, stays where it is (a modal double-faced one, 712.3, can't transform either).
    const told = e.transformed ? all.filter((x) => { const d = table.defs[table.cards[x]?.defId]; return (d?.faces?.length ?? 0) > 1 && !isModalDfc(d); }) : all;
    for (const x of all) if (!told.includes(x)) manual(`${publicName(table, x)} isn't a transforming double-faced card, so the engine left it where it is (712.11a)`);
    // 708.2 / 701.40: put onto the battlefield face down, it enters face down (a 2/2 creature with no name or abilities).
    const eventsBefore = out.tableEvents.length;
    // (400.4a: a card that can't enter is not tapped, given counters or put into combat either.)
    const iids = moveEach(told, 'battlefield', undefined, e.faceDown ? { faceDown: true } : {});
    if (!iids.length) return;
    // 708.2a: what the effect says they are, there as they enter and gone once turned face up (708.8).
    if (e.faceDown && e.faceDownAs) for (const iid of iids) out.overlayEvents.push({ type: 'effect', effect: { kind: 'becomes', iid, until: 'permanent', whileFaceDown: true, setTypes: e.faceDownAs, by: me, turn: table.turn, source: null } });
    // 712.14a: "put onto the battlefield transformed": it enters with its back face up (only a double-faced card can).
    if (e.transformed) for (const iid of iids) if ((table.defs[table.cards[iid].defId]?.faces?.length ?? 0) > 1) out.tableEvents.push({ type: 'transform', seat: table.cards[iid].owner, iid, enters: true });
    if (e.tapped) out.tableEvents.push({ type: 'tap', seat: me, iids, tapped: true, enters: true });
    // Each card is moved by its owner, so it enters under its owner's control already ("under their owners' control").
    let under: SeatId | null = null;
    if (e.underControlOf && e.underControlOf !== 'its_owner') {
      const who = players(e.underControlOf, i);
      const seat = who?.length === 1 ? who[0] : null;
      under = seat;
      if (seat === null) manual(`it enters under ${e.underControlOf.replace(/_/g, ' ')}'s control`);
      else for (const iid of iids) if (table.cards[iid].owner !== seat) out.overlayEvents.push({ type: 'effect', effect: { kind: 'control', iid, controller: seat, entered: true, until: 'permanent', by: me, turn: table.turn, source: null } });
    }
    // "… with a +1/+1 counter and a flying counter on it": each kind, each with its own "if".
    for (const wc of e.withCounters ? (Array.isArray(e.withCounters) ? e.withCounters : [e.withCounters]) : []) {
      enteringAt = eventsBefore;
      const n = amount(wc.amount);
      enteringAt = undefined;
      for (const iid of iids) {
        if (wc.if && !fitsSpec(table, iid, { ...wc.if, zone: zoneOf(table, iid)?.zone as never }, me)) continue;
        if (n === null) manual(`it enters with ${amountWords(wc.amount)} ${wc.counter} counters`);
        else if (n > 0) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: wc.counter, delta: n });
      }
    }
    if (e.attacking) {
      // 508.4: put onto the battlefield attacking: in combat, attacking that player, but it never "attacked" (no attack triggers).
      const combat = combatNow ?? ctx.overlay?.combat;
      // 506.3b: under the control of a player who isn't the attacking player, it enters but is never an attacking creature.
      const mine = combat ? iids.filter((iid) => (under ?? table.cards[iid].owner) === combat.attackingSeat) : iids;
      const whom = combat && mine.length ? attackWhomEach(e.attacking, mine, !e.faceDown) : undefined;
      if (combat && !mine.length) { /* it simply enters */ }
      else if (!combat || whom === undefined) manual('it enters attacking: add it to combat by hand');
      else {
        combatNow = { ...combat, attackers: [...combat.attackers, ...mine.map((iid, k) => ({ iid, ...whom[k], blockedBy: [], blocked: false }))] };
        out.overlayEvents.push({ type: 'combat', combat: combatNow });
      }
    }
  };
  /**
   * 508.4: tokens created attacking are in combat, attacking the player the ability is about, or a
   * player or planeswalker their controller chooses; they were never declared (no "attacks" triggers).
   * Outside combat they are simply created.
   */
  const tokensEnterAttacking = (defId: string, seat: SeatId, target: 'that_player' | 'chosen' | 'that_player_or_planeswalker' | undefined, name: string, count = 1) => {
    const combat = combatNow ?? ctx.overlay?.combat;
    // 506.3b: created by a player who isn't the attacking player, they are simply created.
    if (!combat || seat !== combat.attackingSeat) return;
    const foes = live.filter((s) => s !== seat);
    let options: string[];
    if (target === 'that_player' || target === 'that_player_or_planeswalker') {
      if (context.player === undefined || !foes.includes(context.player)) return manual(`the ${name} token enters attacking: add it to combat by hand`);
      options = [`p${context.player}`, ...(target === 'that_player_or_planeswalker' ? walkersOf(context.player) : [])];
    } else options = foes.flatMap((s) => [`p${s}`, ...walkersOf(s)]);
    if (!options.length) return;
    // 508.4: chosen for each creature: one question when they all go the same way, else one per token.
    const choose = (nth: string): string | undefined => {
      const a = ask({ kind: 'choose_objects', seat, among: options, min: 1, max: 1, text: `${seatName(seat)}: ${srcName} — the ${name} token${count > 1 && !nth ? 's enter' : ' enters'} attacking: which player or planeswalker?${nth} (508.4)`, ask: askKey(nth ? 'tokenAttacksNth' : count > 1 ? 'tokensAttack' : 'tokenAttacks', { token: name, ...(nth ? { k: Number(nth.match(/\d+/)?.[0] ?? 0), of: count } : {}) }, { src: srcName }) });
      return a === undefined ? undefined : (a as string[]).find((x) => options.includes(x)) ?? options[0];
    };
    const picks: (string | undefined)[] = [options.length > 1 ? choose('') : options[0]];
    if (options.length > 1 && count > 1 && picks[0] !== undefined) {
      const same = ask({ kind: 'choose_option', seat, options: [`All ${count} attack there`, 'Choose for each token'], text: `${seatName(seat)}: ${srcName} — the ${count} ${name} tokens: do they all attack the same player or planeswalker? (508.4)`, ask: askKey('tokensAttackSame', { x: count, token: name }, { src: srcName }), optionAsks: [askKey('opt.allThere', { n: count }), askKey('opt.eachToken')] });
      if (same === undefined) picks.push(undefined);
      else if (Number(same) === 1) for (let k = 1; k < count; k++) picks.push(choose(` (token ${k + 1} of ${count})`));
    }
    if (picks.includes(undefined)) return manual(`the ${name} token${count > 1 ? 's enter' : ' enters'} attacking: add ${count > 1 ? 'them' : 'it'} to combat by hand`);
    for (const pick of picks as string[]) {
      const walker = /^p-?\d+$/.test(pick) ? undefined : pick;
      const defender = walker ? controllerNow(walker) : Number(pick.slice(1));
      (out.tokensAttack ??= []).push({ defId, seat, defender, ...(walker ? { planeswalker: walker } : {}) });
    }
  };
  const life = (seat: SeatId, delta: number) => {
    // (119.7-8: a life total that can't change that way loses or gains nothing.)
    const stays = !!table.players[seat] && !!delta && !!ctx.rules?.cantChangeLife?.(seat, delta);
    const changed = !!table.players[seat] && !stays && !!ctx.lifeReplaced?.();
    const sum = () => eventsReally().reduce((k, ev) => k + (ev.type === 'life' && ev.seat === seat ? ev.delta : 0), 0);
    const before = changed ? sum() : 0;
    out.tableEvents.push({ type: 'life', seat, delta });
    // What was really gained or lost ("they lose twice that much instead", 614.1a), for "the life lost this way" (608.2c).
    if (changed) delta = sum() - before;
    if (stays) delta = 0;
    if (delta < 0 && seat !== me && !out.overlayEvents.some((e) => e.type === 'hurt' && e.seat === seat)) out.overlayEvents.push({ type: 'hurt', seat, by: me });
    if (delta < 0) tally.life_lost_this_way += -delta; else tally.life_gained_this_way += delta;
  };
  /**
   * Divide `total` among `parts`, at least one each (601.2d): nothing to ask with one part or when
   * there's exactly one each; otherwise the controller says. Null when it couldn't be asked.
   */
  const divideAmong = (total: number, parts: { id: string; label: string }[], what: string): number[] | null => {
    if (!parts.length) return [];
    if (parts.length === 1) return [total];
    if (total <= parts.length) return parts.map((_, k) => (k < total ? 1 : 0));
    const preset = parts.map((_, k) => Math.floor(total / parts.length) + (k < total % parts.length ? 1 : 0));
    const a = ask({ kind: 'divide', seat: me, total, parts, preset, least: 1, text: `${seatName(me)}: ${srcName} — divide ${total} ${what} (at least 1 each)`, ask: askKey('divideAmong', { total, what: thingsOf(what) }, { src: srcName }) });
    if (a === undefined) return null;
    const shares = (a as number[]).map((x) => Math.max(0, Math.floor(Number(x) || 0)));
    const ok = shares.length === parts.length && shares.every((x) => x >= 1) && shares.reduce((x, y) => x + y, 0) === total;
    if (!ok) manual(`that division doesn't give each at least 1 and add up to ${total}: the engine split it evenly (601.2d) — fix it by hand if needed`);
    return ok ? shares : preset;
  };
  /**
   * 113.7a, 608.2h: the ability's own source when it has left the battlefield, as it last was there: its colours, types and
   * controller, not the card's in the graveyard (whose controller is its owner) nor nothing (a token is gone). Null: it is still there.
   */
  const sourceAsLast = (src: string): ObjInfo | null => {
    if (item.kind === 'spell' || !(sourceReplaced || zoneNow(src) !== 'battlefield')) return null;
    const known = context.srcLki ?? (context.iid === src || (context.iid === undefined && item.kind === 'activated') ? context.lki : undefined);
    const left = ctx.memory?.turn === table.turn ? [...ctx.memory.events].reverse().find((ev) => ev.kind === 'leaves' && ev.obj.iid === src) : undefined;
    // (An ability of a card in a graveyard is that card's, whatever it was on the battlefield earlier this turn.)
    if (left?.kind === 'leaves' && (known || (item.kind === 'triggered' && left.obj.controller === me))) return { ...left.obj, ...(known?.keywords ? { keywords: known.keywords } : {}) };
    // It left in an earlier turn (a delayed trigger): what the trigger kept of it.
    if (!known) return null;
    const card = objInfo(table, src);
    return { ...(card ?? { name: item.source.name, typeLine: '' }), controller: me, ...(known.keywords ? { keywords: known.keywords } : {}), ...(context.srcLki?.colors ? { colors: context.srcLki.colors } : {}), ...(context.srcLki?.typeLine ? { typeLine: context.srcLki.typeLine } : {}) };
  };
  /** This spell as the source of its own damage: its controller's (whoever owns the card), with the face or half that was cast (112.2, 709.3b, 712.8c). */
  const ofSpell = (src: string, o: ObjInfo | null | undefined): ObjInfo | null | undefined => {
    if (!o || item.kind !== 'spell' || src !== item.source.iid || zoneNow(src) === 'battlefield') return o;
    const as = spellAsCast(table, item);
    return { ...o, ...(as ?? {}), controller: me };
  };
  /** What it is now, after layers, when it is on the battlefield (613: an animated land, a changed colour); a card elsewhere as it is there. */
  const asNow = (iid: string, keywords?: string[]): ObjInfo | null => {
    const o = (zoneNow(iid) === 'battlefield' ? charsNow(iid) : null) ?? objInfo(table, iid);
    return o && (keywords ? { ...o, keywords } : o);
  };
  /** Counts the damage effects of this resolution: one effect's damage is dealt at the same time (120.3f: one lifelink gain per source). */
  let damageBatch = 0;
  /** Where, in this resolution's events, the damage dealt now at the same time begins. */
  let damageFrom = 0;
  /** The shield counters a permanent had before any of this resolution's events. */
  const shieldsAtFirst = (iid: string): number => out.tableEvents.slice(0, done.table).reduce((n, e) => n - (e.type === 'counter' && e.kind === 'shield' && e.iid === iid ? e.delta : 0), table.cards[iid]?.counters.shield ?? 0);
  /** 615.12: the damage effect being carried out says its damage can't be prevented. */
  let cantPrevent = false;
  /** Damage to a player or object; from this item's source unless `from` names another object (fight). */
  const damageTo = (t: Target, dealt: number, from?: string, was?: ObjInfo) => {
    let n = dealt;
    const src = from ?? item.source.iid;
    if ('stackId' in t) return;
    // `was`: the source as it last existed on the battlefield (608.2h), when it has left it.
    // 113.7a, 702.2 / 702.15b: this ability's own source left the battlefield: its keywords as it last was there.
    const last = !was && !from && src ? sourceAsLast(src) : null;
    const srcKw = was ? was.keywords ?? [] : last?.keywords ?? kw(src);
    const srcInfo = was || (last && { ...last, keywords: srcKw }) || (src && ofSpell(src, asNow(src, srcKw))) || { controller: me, typeLine: '', name: from ? publicName(table, from, '') : item.source.name };
    if (ctx.damageMod) n = ctx.damageMod(srcInfo, 'seat' in t ? { seat: t.seat } : { iid: t.iid }, n, done.table || done.overlay ? { table, overlay: ctx.overlay } : undefined, shieldCounters(out.tableEvents, damageFrom, shieldsAtFirst), cantPrevent);
    if (n <= 0) return;
    // 120.4a / 120.10: how much of it is excess, from the state as it is dealt (damage and counters this resolution already dealt counted).
    let excess = 0;
    if ('iid' in t) {
      const card = table.cards[t.iid];
      const earlier = sinceOverlay().filter((x) => x.type === 'damage' && x.iid === t.iid) as { amount: number; deathtouch?: boolean }[];
      const counters = (kind: string) => countersNow(t.iid, kind);
      excess = excessDamage(n, {
        typeLine: charsNow(t.iid)?.typeLine ?? typeLineOf(table, t.iid),
        toughness: charsNow(t.iid)?.toughness ?? (card ? currentPT(card, table.defs[defIdOf(card)], ctx.overlay)?.toughness : undefined),
        marked: (ctx.overlay?.damage[t.iid] ?? 0) + earlier.reduce((sum, x) => sum + x.amount, 0),
        deathtouched: earlier.some((x) => x.deathtouch),
        loyalty: counters('loyalty'), defense: counters('defense'),
      }, srcKw.includes('deathtouch'));
      if (excess > 0) excessBy[t.iid] = (excessBy[t.iid] ?? 0) + excess;
    }
    const ev: GameEvent = { kind: 'damage', source: srcInfo, combat: false, amount: n, ...('seat' in t ? { toSeat: t.seat } : { toObj: asNow(t.iid) ?? undefined }), ...(excess > 0 ? { excess } : {}) };
    (out.gameEvents ??= []).push(ev);
    // 702.15b / 120.3f / 701.14: the damage is the source's, so its controller gains, poisons and is the one who hurt (a fight with another player's creature).
    const dealer = srcInfo.controller ?? me;
    if ('seat' in t && t.seat !== dealer) out.overlayEvents.push({ type: 'hurt', seat: t.seat, by: dealer });
    // 702.90b / 702.80a: damage from a source with infect gives a player poison counters, and from infect
    // or wither puts -1/-1 counters on a creature, instead of the usual result (120.3b, 120.3d): combat or not.
    const infect = srcKw.includes('infect'), wither = srcKw.includes('wither');
    if ('seat' in t) { if (infect) out.tableEvents.push({ type: 'poison', seat: t.seat, delta: n, by: dealer }); else { const off = ctx.rules?.lifeOffDamage?.(t.seat, () => lifeNow(t.seat), n) ?? n; if (off) life(t.seat, -off); } }
    else {
      // What it is now, after layers (a land that became a creature takes damage like one).
      const tl = (charsNow(t.iid)?.typeLine ?? typeLineOf(table, t.iid)).toLowerCase();
      // 120.3c: damage to a planeswalker removes loyalty; 120.3e: damage to a creature is marked.
      if (/\bplaneswalker\b/.test(tl)) out.tableEvents.push({ type: 'counter', seat: me, iid: t.iid, kind: 'loyalty', delta: -n });
      if (/\bbattle\b/.test(tl)) out.tableEvents.push({ type: 'counter', seat: me, iid: t.iid, kind: 'defense', delta: -n }); // 120.3h
      if (/\bcreature\b/.test(tl)) {
        if ((infect || wither) && /\bcreature\b/.test(tl)) out.tableEvents.push({ type: 'counter', seat: me, iid: t.iid, kind: '-1/-1', delta: n });
        out.overlayEvents.push({ type: 'damage', iid: t.iid, amount: (infect || wither) && /\bcreature\b/.test(tl) ? 0 : n, ...(srcKw.includes('deathtouch') ? { deathtouch: true } : {}) });
      }
    }
    tally.damage_dealt_this_way += n;
    if (srcKw.includes('lifelink')) {
      // (What is really gained: nothing while that player can't gain life, twice as much under a doubler: 119.7, 614.1a.)
      const stays = !!table.players[dealer] && !!ctx.rules?.cantChangeLife?.(dealer, n), changed = !stays && !!table.players[dealer] && !!ctx.lifeReplaced?.();
      const sum = () => eventsReally().reduce((k, ev) => k + (ev.type === 'life' && ev.seat === dealer ? ev.delta : 0), 0);
      const had = changed ? sum() : 0;
      const events = out.tableEvents.length;
      lifelinkGain(out.tableEvents, dealer, `${damageBatch}:${src ?? item.id}`, n);
      nowKept = null;
      if (out.tableEvents.length === events) stale = true; // (it added to an event already there)
      if (dealer === me) tally.life_gained_this_way += stays ? 0 : changed ? sum() - had : n;
    } // 702.15b; one gain per source and effect (120.3f)
  };

  /**
   * Make `count` tokens of `def` for `seat`; returns the ids they'll get (game/core mints ids in
   * order, so the next ones are known — unless a replacement effect makes more tokens first).
   */
  /** A token's def says which card made it (public: it resolved), so the phone finds that card's own token picture. */
  const withMaker = (def: CardDef): CardDef => {
    const src = item.source.iid ? table.cards[item.source.iid] : undefined;
    if (def.madeBy || def.imageNormal || !item.source.name || src?.faceDown) return def;
    return { ...def, madeBy: item.source.name };
  };
  const mintTokens = (seat: SeatId, def: CardDef, count: number, tapped = false): string[] => {
    // "Create X tokens" with X = 0: nothing is created (the table's own event always makes at least one).
    if (count <= 0) { lastAffected = '@created'; createdNow = []; return []; }
    const before = out.tableEvents.reduce((k, ev) => k + (ev.type === 'token_create' ? Math.max(1, ev.count) : ev.type === 'copy' ? 1 : 0), 0);
    // "a token for each counter on it" with none: no token at all (the table makes at least one per event).
    if (count <= 0) { createdNow = []; return createdNow; }
    out.tableEvents.push({ type: 'token_create', seat, def: withMaker(def), count, ...(tapped ? { tapped: true } : {}) });
    lastAffected = '@created';
    createdNow = Array.from({ length: count }, (_, k) => `c${table0.nextIid + before + k}`);
    for (const iid of createdNow) madeSoFar.push({ iid, seat, def, tapped });
    return createdNow;
  };
  /**
   * 608.2c: the tokens this resolution made so far. They are not on the table yet (its events are applied
   * after it), but they exist for its later instructions: "then creatures you control gain haste" takes
   * them too (611.2c: the set is fixed when that instruction applies) and "+X/+0, where X is the number of
   * artifacts you control" counts them (608.2h). Each is judged as it was created: its own types, colours,
   * size and keywords (what other permanents would add to it isn't known here).
   */
  const madeFitting = (spec: ObjectSpec, controller: SeatId): string[] => {
    if (!madeSoFar.length || (spec.zone ?? 'battlefield') !== 'battlefield' || spec.quantifier === 'this' || spec.quantifier === 'that') return [];
    if (spec.is?.some((x) => x === 'attacking' || x === 'blocking')) return [];
    const { zone: _z, count: _c, min: _m, countAmount: _a, noun: _n, ...rest } = spec;
    void _z; void _c; void _m; void _a; void _n;
    return madeSoFar.filter((m) => !table.cards[m.iid]).filter((m) => {
      const num = (v: string | null | undefined) => (v !== null && v !== undefined && /^-?\d+$/.test(v) ? Number(v) : undefined);
      const counters: Record<string, number> = {};
      for (const ev of out.tableEvents) if (ev.type === 'counter' && ev.iid === m.iid) counters[ev.kind] = (counters[ev.kind] ?? 0) + ev.delta;
      const plus = (counters['+1/+1'] ?? 0) - (counters['-1/-1'] ?? 0);
      const p = num(m.def.power), t = num(m.def.toughness);
      const info: ObjInfo = {
        iid: m.iid, name: m.def.name, controller: m.seat, owner: m.seat, typeLine: m.def.typeLine ?? '', isToken: true, tapped: m.tapped, commander: false, faceDown: false,
        counters, colors: m.def.colors ?? [], manaValue: 0, keywords: (/:kw=([^:]*)/.exec(m.def.id)?.[1] ?? '').split('|').filter(Boolean),
        ...(p !== undefined ? { power: p + plus } : {}), ...(t !== undefined ? { toughness: t + plus } : {}),
        enteredThisTurn: true, controlledThisTurn: true, attacking: false, blocking: false,
      };
      return fitsObject({ ...rest, quantifier: 'a' }, info, { controller, sourceIid: item.source.iid, thatPlayer: context.player }) === true;
    }).map((m) => m.iid);
  };
  /** Counters on an object, counting the ones this item already put there, as many as were really put (608.2c, 614.16). */
  const countersNow = (iid: string, kind: string) => {
    const now = sinceTable().some((ev) => ev.type === 'counter' && ev.iid === iid) ? nowBoard()?.table : table;
    const on = (now ?? table).cards[iid]?.counters ?? {};
    return (kind === 'any' ? Object.values(on).reduce((x, y) => x + Math.max(0, y), 0) : on[kind] ?? 0)
      + (now ? 0 : sinceTable().reduce((k, ev) => k + (ev.type === 'counter' && ev.iid === iid && (kind === 'any' || ev.kind === kind) ? ev.delta : 0), 0));
  };
  const keywordEvent = (seat: SeatId, name: string, iid?: string) => {
    // Manifested or cloaked (701.40, 701.58): what it is stays hidden (708.2), in the shared turn memory too. Described as the
    // face-down card it will be, not with its own values blanked one by one: a value nobody thought of would be told.
    const hidden = !!iid && !!table.cards[iid] && /^(manifest|cloak)/.test(name);
    const obj = hidden ? objInfo({ ...table, cards: { ...table.cards, [iid!]: { ...table.cards[iid!], faceDown: true } } }, iid!) : iid && table.cards[iid] ? asNow(iid) : null;
    (out.gameEvents ??= []).push({ kind: 'keyword_action', seat, name, ...(obj ? { obj } : {}) });
  };

  /** The table for counting hands: a spell's card waits in its owner's hand while it's on the stack (this one too), but isn't in it (601.2a). */
  const handsOnly = (t: TableState, asks: unknown): TableState => {
    if (!/"cards_in_hand"|"zone":"hand"/.test(JSON.stringify(asks))) return t;
    const spells = onStackCards();
    if (!t.players.some((p) => p.zones.hand.some((x) => spells.has(x)))) return t;
    return { ...t, players: t.players.map((p) => ({ ...p, zones: { ...p.zones, hand: p.zones.hand.filter((x) => !spells.has(x)) } })) };
  };
  /** What the engine knows about a condition right now, this resolution's own changes so far included (608.2c); null = it can't tell. */
  const conditionNow = (c: Condition): boolean | null => {
    if (typeof c === 'object' && (c.kind === 'and' || c.kind === 'or')) {
      const rs = c.of.map(conditionNow), decides = c.kind === 'or';
      return rs.includes(decides) ? decides : rs.includes(null) ? null : !decides;
    }
    if (typeof c === 'object' && c.kind === 'not') { const r = conditionNow(c.of); return r === null ? null : !r; }
    const local = typeof c === 'object' ? localCondition(c) : undefined;
    if (local !== undefined) return local;
    // "if it …" in a spell: "it" is the spell's target.
    const it = context.iid === undefined ? itNow() : undefined;
    const ctxForIf = it ? { ...context, iid: it } : context;
    // "If an opponent controls more lands than you", "if that creature died this way": the board and the turn as they are
    // at this instruction; what left meanwhile, as it last was (608.2h).
    const now = nowBoard();
    return evalCondition(c, { table: handsOnly(now?.table ?? table, c), overlay: now?.overlay ?? ctx.overlay, controller: me, sourceIid: item.source.iid, context: ctxForIf, memory: now?.memory ?? ctx.memory, ...(ctx.charsOf ? { infoOf: now ? (iid: string) => now.charsOf(iid) ?? charsNow(iid) : charsNow } : {}), ...(item.cast ? { cast: item.cast } : {}) });
  };
  const condition = (c: Condition): boolean | null => {
    if (typeof c !== 'object') return null;
    const local = c.kind === 'and' || c.kind === 'or' || c.kind === 'not' ? undefined : localCondition(c);
    const known = local !== undefined ? local : conditionNow(c);
    if (known !== null || local !== undefined) return known;
    // The engine can't tell: the controller says (asked, never assumed; no answers at all → a by-hand note).
    const a = ask({ kind: 'may', seat: me, text: `${seatName(me)}: ${srcName} — is it true that ${conditionWords(c)}?`, ask: askKey('isItTrue', { cond: { en: conditionWords(c), cond: c } }, { src: srcName }) });
    return a === undefined ? null : a === true;
  };
  /** Conditions about this resolution itself ("if you do"); undefined = ask the condition engine. */
  const localCondition = (c: Condition): boolean | null | undefined => {
    if (typeof c !== 'object') return null;
    // "If X is 5 or more": X is this item's own number.
    if (c.kind === 'compare' && (c.left === 'X' || c.right === 'X')) {
      const l = amount(c.left), r = amount(c.right);
      return l === null || r === null ? null : compareNums(l, c.op, r);
    }
    // "If you put counters on five Dragons this way": this resolution's own count. "If you have no cards in hand": the hand as it is now (608.2c).
    if (c.kind === 'compare' && [c.left, c.right].some((x) => typeof x === 'object' && 'ref' in x && (x.ref === 'permanents_countered_this_way' || (x.ref === 'cards_in_hand' && (x.of === undefined || x.of === 'you' || x.of === 'that_player'))))) {
      const l = amount(c.left), r = amount(c.right);
      return l === null || r === null ? null : compareNums(l, c.op, r);
    }
    // "Put a counter on this … then if there are four or more counters on it" (608.2c): with the ones this item just put there.
    // (Or the ones the source last had, when it has left: 608.2h.)
    if (c.kind === 'compare' && (sourceReplaced || out.tableEvents.some((ev) => ev.type === 'counter' && ev.iid === item.source.iid)) && [c.left, c.right].some((x) => typeof x === 'object' && 'counters' in x && typeof x.on === 'object' && x.on.quantifier === 'this')) {
      const l = amount(c.left), r = amount(c.right);
      return l === null || r === null ? null : compareNums(l, c.op, r);
    }
    // "If you exiled a land card this way" (607.2a): how many of the cards this item itself just moved fit.
    if (c.kind === 'compare' && lastCards.length && [c.left, c.right].some((x) => typeof x === 'object' && 'countOf' in x && x.countOf.quantifier === 'that' && x.countOf.noun === 'card')) {
      const l = amount(c.left), r = amount(c.right);
      return l === null || r === null ? null : compareNums(l, c.op, r);
    }
    // 702.131b-c: a player with ascend has the blessing the moment they control ten permanents, in the middle of a
    // resolution too, and keeps it whatever its later instructions do.
    // 701.54c: this resolution's own temptation counts too ("the Ring tempts you. Then if it has tempted you two or more times").
    if (c.kind === 'ring_tempted' && ctx.overlay) return (ctx.overlay.ringTempted?.[String(me)] ?? 0) + sinceOverlay().filter((ev) => ev.type === 'ring_tempted' && ev.seat === me).length >= c.atLeast;
    if (c.kind === 'city_blessing' && ctx.overlay) {
      if (ctx.overlay.cityBlessing?.[String(me)] || out.overlayEvents.some((ev) => ev.type === 'city_blessing' && ev.seat === me)) return true;
      const board = nowBoard();
      const t = board?.table ?? table, charsOf = board?.charsOf ?? ctx.charsOf;
      if (!charsOf) return undefined;
      const mine = t.players.flatMap((p) => p.zones.battlefield).filter((iid) => t.cards[iid]?.controller === me);
      if (mine.length < 10) return false;
      // (702.131a: or an instant or sorcery that has ascend itself.)
      // (Of the half that was cast, 709.3b, 715.3b: the other half's words aren't the spell's.)
      const spellDef = item.kind === 'spell' && item.source.iid ? table.defs[table.cards[item.source.iid]?.defId ?? ''] : undefined;
      const spellText = castPart(spellDef, item.cast)?.text ?? spellDef?.oracleText ?? '';
      if (!mine.some((iid) => charsOf(iid)?.keywords?.includes('ascend')) && !/(^|\n)ascend\b/i.test(spellText)) return false;
      out.overlayEvents.push({ type: 'city_blessing', seat: me });
      return true;
    }
    // "If you control three or more artifacts" by number, right after this item created one (608.2c): its own count.
    // (With the table so far at hand the general reading below does it, for every player.)
    if (c.kind === 'compare' && !ctx.boardSoFar && madeSoFar.length && [c.left, c.right].some((x) => typeof x === 'object' && 'countOf' in x)) {
      const l = amount(c.left), r = amount(c.right);
      return l === null || r === null ? null : compareNums(l, c.op, r);
    }
    // "Each opponent who didn't discard a nonland card this way" (608.2c): that player's own cards among the ones this item
    // had discarded, each as the card it is.
    if (c.kind === 'discarded_this_way') {
      const who = players(c.who, -1);
      if (!who || who.length !== 1) return null;
      return tally.discarded.some((x) => table.cards[x]?.owner === who[0] && !!objInfo(table, x) && fitsObject({ ...c.what, quantifier: 'a', noun: undefined, zone: undefined }, objInfo(table, x)!, { controller: me, sourceIid: item.source.iid }) === true);
    }
    if (c.kind === 'did' || c.kind === 'did_not') return tally.did === undefined ? null : c.kind === 'did' ? tally.did : !tally.did;
    // "If that card is still on top of your library": a fact the engine knows (608.2c) — a card this resolution
    // cast, put onto the battlefield or drew is not.
    if (c.kind === 'that_is' && c.what.quantifier === 'that' && c.what.zone === 'library' && c.what.position === 'top') {
      const card = revealedTop ?? context.iid;
      if (!card || !table.cards[card]) return false;
      return zoneNow(card) === 'library' && !castFromLibrary.includes(card) && library[table.cards[card].owner]?.[0] === card;
    }
    // "If another Desert was returned this way", "if you put a Cave onto the battlefield this way" (608.2c): the object the
    // effect before moved, whatever set the item off. One that left the battlefield is judged as it last was there
    // (608.2h), one that entered as it is there now; "another" is never this item's own source.
    // 608.2h: "unless this entered this turn", of a permanent that left since: the turn remembers whether it did.
    if (c.kind === 'that_is' && c.what.quantifier === 'this' && c.what.enteredThisTurn && Object.keys(c.what).every((k) => k === 'quantifier' || k === 'enteredThisTurn') && ctx.memory && (zoneOf(table, item.source.iid ?? '')?.zone !== 'battlefield' || sourceReplaced)) {
      // (The object that left, whatever entered with its id since: 400.7.)
      if (srcWas?.was) return srcWas.was.entered?.turn === table.turn;
      return ctx.memory.turn === table.turn && ctx.memory.events.some((ev) => ev.kind === 'enters' && ev.obj.iid === item.source.iid);
    }
    if (c.kind === 'that_is' && c.justMoved) {
      const ids = Array.isArray(lastAffected) ? lastAffected.filter((x) => moved[x] && table.cards[x]) : [];
      return ids.some((x) => {
        if (c.what.quantifier === 'another' && x === item.source.iid) return false;
        const now = zoneNow(x) === 'battlefield' && zoneOf(table, x)?.zone !== 'battlefield' ? nowBoard()?.charsOf(x) : charsNow(x);
        const o = now ?? objInfo(table, x);
        return !!o && fitsObject({ ...c.what, quantifier: 'a', zone: undefined }, o, { controller: me, sourceIid: item.source.iid, thatPlayer: context.player }) === true;
      });
    }
    // The reveal or the choice before this took no card: there is no "that card" to be anything.
    if (c.kind === 'that_is' && c.what.quantifier === 'that' && thatIsNothing && (context.iid === undefined || context.iid === item.source.iid)) return false;
    // "Put a creature card from your hand onto the battlefield. If it's an artifact, …" on an item about no object of its
    // own (no event object, no target): "it" is what this item's last effect moved (608.2c), wherever it went.
    if (c.kind === 'that_is' && c.what.quantifier === 'that' && context.iid === undefined && !context.iids?.length && !firstTargetIid() && Array.isArray(lastAffected) && lastAffected.length) {
      const x = lastAffected[lastAffected.length - 1];
      const z = zoneNow(x);
      if (!z || z === 'gone' || (c.what.zone && c.what.zone !== z)) return false;
      return fits(x, { ...c.what, quantifier: 'a', zone: z as Zone }, me);
    }
    // "If the discarded card wasn't a land card" (608.2h): the card this spell's own cost discarded, as it was.
    if (c.kind === 'that_is' && c.what.quantifier === 'that' && c.what.noun === 'card' && context.iid === undefined && context.paidCard) {
      return fitsObject({ ...c.what, quantifier: 'a', zone: undefined, noun: undefined }, context.paidCard, { controller: me, sourceIid: item.source.iid, thatPlayer: context.player });
    }
    // "If it's a combat phase" (506.1: beginning of combat through end of combat), whoever's turn it is.
    if (c.kind === 'any_combat') return table.step === undefined ? null : ['beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat'].includes(table.step);
    if (c.kind === 'controls') {
      const who = players(c.who, -1);
      if (!who || who.length !== 1) return null;
      // As things are now, this item's own changes so far included (608.2c).
      const now = nowBoard(), t = now?.table ?? table, charsOf = now?.charsOf ?? ctx.charsOf;
      // Its own moves too (608.2c): a land it just put onto the battlefield counts, one it sacrificed doesn't. (Whoever's card it is.)
      const field = t.players.flatMap((p) => p.zones.battlefield).filter((iid) => (now ? true : (zoneNow(iid) ?? 'battlefield') === 'battlefield') && (charsOf?.(iid)?.controller ?? t.cards[iid].controller) === who[0])
        .concat(now ? [] : Object.entries(moved).filter(([iid, z]) => z === 'battlefield' && table.cards[iid]?.owner === who[0] && !zonesOf(who[0]).battlefield.includes(iid)).map(([iid]) => iid));
      const theirs: ObjectSpec = { ...c.what, controller: 'you' };
      // "If this is attached to a creature you control" (Springheart Nantuko): only what it is attached to; nothing when it is attached to nothing.
      const host = theirs.quantifier === 'enchanted' || theirs.quantifier === 'equipped' ? hostNow(t) : undefined;
      const n = field.filter((iid) => (host === undefined || iid === host) && fitsSpec(t, iid, theirs, who[0], now ? undefined : zoneNow, { overlay: now?.overlay ?? ctx.overlay, charsOf, sourceIid: item.source.iid, context, ...(item.cast ? { cast: item.cast } : {}), amount: (a) => amount(a) })).length
        // The tokens it just created too (608.2c).
        + (host === undefined && !now ? madeFitting(theirs, who[0]).length : 0);
      if (c.atLeast !== undefined) return n >= c.atLeast;
      if (c.exactly !== undefined) return n === c.exactly;
      if (c.fewerThan !== undefined) return n < c.fewerThan;
      return n > 0;
    }
    return undefined;
  };

  // ── Costs paid while this resolves (118.12, 608.2d, 608.2g) ──

  /** Life a player has now, with what this resolution already did to it. */
  const lifeNow = (seat: SeatId) => { const now = nowBoard(); return now ? (now.table.players[seat]?.life ?? now.overlay.goldfish?.life ?? 0) : (table.players[seat]?.life ?? ctx.overlay?.goldfish?.life ?? 0) + sinceTable().reduce((k, ev) => k + (ev.type === 'life' && ev.seat === seat ? ev.delta : 0), 0); };
  const energyNow = (seat: SeatId) => { const now = nowBoard(); return now ? (now.table.players[seat]?.counters?.energy ?? 0) : (table.players[seat]?.counters?.energy ?? 0) + sinceTable().reduce((k, ev) => k + (ev.type === 'player_counter' && ev.seat === seat && ev.kind === 'energy' ? ev.delta : 0), 0); };
  const tappedNow = (iid: string) => sinceTable().reduce((t, ev) => (ev.type === 'tap' && ev.iids.includes(iid) ? ev.tapped : t), !!table.cards[iid]?.tapped);
  /** The mana of a cost ("{2}{G}"; an X already known is its number), null when an amount of it can't be worked out. */
  const manaOf = (costs: Cost[]): string | null => {
    const known = item.cast?.x ?? context.x;
    let mana = '';
    for (const c of costs) {
      if (c.kind === 'mana') mana += known === undefined ? c.mana : c.mana.replace(/\{X\}/gi, `{${known}}`);
      else if (c.kind === 'mana_amount') { const n = amount(c.amount); if (n === null) return null; mana += `{${Math.max(0, n)}}`; }
    }
    return mana;
  };
  /** The objects (or cards) that could pay one part of a cost for this player; null: a part that names none. */
  const payWith = (c: Cost, seat: SeatId): { among: string[]; n: number } | null => {
    if (!('what' in c) && c.kind !== 'discard') return null;
    const spec = 'what' in c ? c.what : undefined;
    const self = spec && (spec.quantifier === 'this' || spec.quantifier === 'that');
    const n = c.kind === 'discard' || (c.kind === 'exile' && c.amount !== undefined) ? amount(c.amount!) : typeof spec?.count === 'number' ? spec.count : spec?.count === 'X' ? amount('X') : 1;
    if (n === null) return null;
    if (self) {
      const iids = objects(spec, -1, seat) ?? [];
      return { among: c.kind === 'sacrifice' ? canGive(iids.filter((x) => controllerNow(x) === seat), seat, Math.max(1, iids.length)) : iids.filter((x) => c.kind !== 'discard' || zoneNow(x) === 'hand'), n: Math.max(1, iids.length) };
    }
    // (601.2a: a spell's own card waits where it was cast from; 608.2c: the cards this item just drew are there to discard.)
    if (c.kind === 'discard' || c.kind === 'reveal' || (c.kind === 'exile' && spec?.zone && spec.zone !== 'battlefield')) {
      const zone = c.kind === 'exile' ? spec!.zone as ZoneId : 'hand';
      const waiting = onStackCards().add(item.source.iid ?? '');
      const came = Object.entries(moved).filter(([iid, z]) => z === zone && table.cards[iid]?.owner === seat && !zonesOf(seat)[zone].includes(iid)).map(([iid]) => iid);
      return { among: [...zonesOf(seat)[zone].filter((x) => zoneNow(x) === zone && !waiting.has(x)), ...came].filter((x) => !spec || fits(x, { ...spec, quantifier: 'a', controller: undefined, zone }, seat)), n };
    }
    const field = table.players.flatMap((p) => p.zones.battlefield).filter((x) => zoneNow(x) === 'battlefield' && controllerNow(x) === seat
      && !(spec!.quantifier === 'another' && x === item.source.iid)
      && fits(x, { ...spec!, quantifier: 'a', controller: 'you', ...(spec!.is ? { is: spec!.is.filter((y) => y !== 'untapped' && y !== 'tapped') } : {}) }, seat)
      && !(spec!.is?.includes('untapped') && tappedNow(x)) && !(spec!.is?.includes('tapped') && !tappedNow(x)));
    if (c.kind === 'sacrifice') return { among: canGive(field, seat, n), n };
    if (c.kind === 'tap_other') return { among: field.filter((x) => !tappedNow(x)), n };
    if (c.kind === 'untap_other') return { among: field.filter((x) => tappedNow(x)), n };
    return { among: field, n };
  };
  /** The counters on a permanent now, for a choice among them. */
  const holderOf = (iid: string, may: (kind: string) => boolean = () => true) => ({ iid, name: publicName(table, iid), counters: Object.fromEntries([...new Set([...Object.keys(table.cards[iid]?.counters ?? {}), ...out.tableEvents.flatMap((ev) => (ev.type === 'counter' && ev.iid === iid ? [ev.kind] : []))])].map((k) => [k, may(k) ? countersNow(iid, k) : 0])) });
  /** The permanents a "remove N counters" cost could take them from. */
  const counterHolders = (c: Extract<Cost, { kind: 'remove_counters' }>, seat: SeatId, n: number): string[] =>
    enoughOf(c.from.quantifier === 'this' || c.from.quantifier === 'that' ? objects(c.from, -1, seat) ?? []
      : table.players.flatMap((p) => p.zones.battlefield).filter((x) => zoneNow(x) === 'battlefield' && fits(x, { ...c.from, quantifier: singly(c.from), controller: 'you' }, seat)), n, isPooled(c.from), (x) => countersNow(x, c.counter));
  /** 118.3: could this player pay all of this now, its mana left out (payable.ts)? */
  const canPayRest = (costs: Cost[], seat: SeatId): boolean => canPayParts(costs, {
    canPut: (c) => c.kind !== 'put_counters' || c.on.quantifier !== 'this' || !item.source.iid || !ctx.rules?.countersBarred?.(item.source.iid, c.counter),
    amount,
    // 119.4: only life the player has; 119.8: not while they can't pay life.
    life: (n) => lifeNow(seat) >= n && !ctx.rules?.cantPayLife?.(seat, n),
    energy: () => energyNow(seat),
    library: () => library[seat]?.length ?? 0,
    source: (kind) => { const src = sourceOnBattlefield(); return !!src && tappedNow(src) === (kind === 'untap'); },
    holders: (c, n) => counterHolders(c, seat, n),
    among: (c) => payWith(c, seat),
  });
  /** Take every part of a cost but its mana, from this player, really (118.1). */
  const payRest = (costs: Cost[], seat: SeatId) => {
    for (const [at, c] of costs.entries()) {
      if (c.kind === 'mana' || c.kind === 'mana_amount') continue;
      if (c.kind === 'pay_life') { const n = amount(c.amount); if (n === null) manual(`${seatName(seat)} pays ${costText([c], amount)}`); else if (n > 0) life(seat, -n); continue; }
      if (isEnergy(c)) { const n = energyOf(c, amount) ?? 0; if (n > 0) out.tableEvents.push({ type: 'player_counter', seat, kind: 'energy', delta: -n }); continue; }
      if (c.kind === 'one_of') {
        // One whole option, the player's choice among those they can pay with the rest of the cost.
        const rest = costs.slice(at + 1);
        const open = c.options.filter((o) => canPayRest([...rest, ...o], seat));
        const a = open.length > 1 ? ask({ kind: 'choose_option', seat, options: open.map((o) => costSentence(o, amount)), text: `${seatName(seat)}: ${srcName} — how do you pay?`, ask: askKey('howPay', undefined, { src: srcName }), optionAsks: open.map((o) => askKey('payCost', { cost: costsParam(costSentence(o, amount), o, amount) })) }) : 0;
        payRest(open[Number(a)] ?? open[0] ?? [], seat);
        continue;
      }
      if (c.kind === 'put_counters' && c.on.quantifier === 'this' && sourceOnBattlefield()) { const n = amount(c.amount) ?? 0; if (n > 0) out.tableEvents.push({ type: 'counter', seat, iid: item.source.iid!, kind: c.counter, delta: n, cost: true }); continue; }
      if (c.kind === 'tap' || c.kind === 'untap') { const src = sourceOnBattlefield(); if (src) out.tableEvents.push({ type: 'tap', seat, iids: [src], tapped: c.kind === 'tap' }); continue; }
      if (c.kind === 'mill') {
        const n = amount(c.amount);
        if (n === null) { manual(`${seatName(seat)}: ${costSentence([c], amount)}`); continue; }
        if (n > 0) milledNow.push(...millCards(seat, n));
        continue;
      }
      if (c.kind === 'remove_counters') {
        const n = amount(c.amount);
        const among = n === null ? [] : counterHolders(c, seat, n);
        // "From among creatures you control": spread over several of them as that player likes (122.1).
        if (n && among.length && (isPooled(c.from) || c.counter === 'any')) {
          const one = isPooled(c.from) || among.length === 1 ? among : ask({ kind: 'choose_objects', seat, among, min: 1, max: 1, text: `${seatName(seat)}: ${srcName} — remove ${n} counters from which?`, ask: askKey('removeCounters', { card: srcName, n }) }) as string[] | undefined;
          const got = one && pickCounters(one.filter((x) => among.includes(x)).map((x) => holderOf(x, (k) => c.counter === 'any' || k === c.counter)), n, { seat, who: seatName(seat), src: srcName, verb: 'remove' }, ask);
          if (!got) { manual(`${seatName(seat)}: ${costSentence([c], amount)}`); continue; }
          for (const g of got) out.tableEvents.push({ type: 'counter', seat, iid: g.iid, kind: g.kind, delta: -g.n });
          continue;
        }
        const a = among.length > 1 ? ask({ kind: 'choose_objects', seat, among, min: 1, max: 1, text: `${seatName(seat)}: ${srcName} — remove ${n === 1 ? `a ${c.counter} counter` : `${n} ${c.counter} counters`} from which?`, ask: askKey('removeFrom', { n: n ?? 0, counter: c.counter }, { src: srcName }) }) : among;
        const iid = (a as string[] | undefined)?.find((x) => among.includes(x));
        if (!iid || n === null) { manual(`${seatName(seat)}: ${costSentence([c], amount)}`); continue; }
        if (n > 0) out.tableEvents.push({ type: 'counter', seat, iid, kind: c.counter, delta: -n });
        continue;
      }
      const w = payWith(c, seat);
      // A cost only the words give (or one the engine has no way to take): the player said it was paid, so the table is told to do it.
      if (!w) { manual(`${seatName(seat)} pays for ${item.source.name}: ${costSentence([c], amount)}`); continue; }
      const words = costSentence([c], amount);
      if (w.among.length <= w.n) tellForced(seat, w.among);
      const a = w.among.length <= w.n ? w.among : ask({ kind: 'choose_objects', seat, among: w.among, min: w.n, max: w.n, ...givesUp(c.kind), text: `${seatName(seat)}: ${srcName} — ${words}`, ask: askKey('payCost', { cost: costsParam(words, [c], amount) }, { src: srcName }) });
      if (a === undefined) { manual(`${seatName(seat)}: ${words}`); continue; }
      const picked = [...new Set((a as string[]).filter((x) => w.among.includes(x)))].slice(0, w.n);
      if (picked.length < Math.min(w.n, w.among.length)) throw new Error(`${item.source.name}: ${words}: choose ${w.n === 1 ? 'one' : w.n}`);
      if (c.kind === 'tap_other' || c.kind === 'untap_other') { out.tableEvents.push({ type: 'tap', seat, iids: picked, tapped: c.kind === 'tap_other' }); continue; }
      if (c.kind === 'reveal') { out.tableEvents.push({ type: 'reveal', seat, iids: picked } as TableEvent); continue; }
      if (c.kind === 'exile') { moveEach(picked, 'exile'); continue; }
      if (c.kind === 'return_to_hand') { moveEach(picked, 'hand'); continue; }
      if (c.kind === 'sacrifice') {
        moveEach(picked, 'graveyard', undefined, { sacrifice: true });
        tally.sacrificed_this_way += picked.length;
        continue;
      }
      if (c.kind === 'discard') {
        moveEach(picked, 'graveyard');
        tally.cards_discarded_this_way += picked.length;
        tally.discarded.push(...picked);
      }
    }
  };
  const say = (line: string): void => { (out.notes ??= []).push(line); };
  /**
   * What of these can be sacrificed for this item (101.2: "can't be sacrificed", "opponents can't cause you to sacrifice", also when
   * the player would choose to). When that is what leaves fewer than are needed, it is said, with what stops it: the choice isn't
   * offered, and a choice that is missing without a word looks like a fault.
   */
  const canGive = (iids: string[], seat: SeatId, needed = 1): string[] => {
    const by = new Set<string>(), left = iids.filter((x) => { const no = ctx.rules?.cantSacrifice(x, me); if (no) by.add(no); return !no; });
    if (left.length < needed && left.length < iids.length) {
      const line = `${item.source.name}: ${seatName(seat)} can't sacrifice ${left.length ? 'enough' : iids.length === 1 ? publicName(table, iids[0]) : 'anything'} for it (${[...by].join(', ')})`;
      if (!out.notes?.includes(line)) say(line);
    }
    return left;
  };
  /** The words for everyone once a payment is settled: the same line whether the player declined or couldn't pay. */
  const sayPaid = (seat: SeatId, costs: Cost[], r: PaidFact) => {
    const words = costSentence(costs, amount).replace(/\{X\}/g, r.paid ? `{${r.x ?? 'X'}}` : '{X}');
    if (!r.paid) say(`${seatName(seat)} didn't ${words} for ${item.source.name}`);
    else if (r.self) say(`${seatName(seat)} says they paid ${(manaOf(costs) ?? '').replace(/\{X\}/gi, `{${r.x ?? 'X'}}`)} themselves for ${item.source.name}; the engine took no mana`);
    else if (words.startsWith('pay ')) say(`${seatName(seat)} paid ${words.slice(4)} for ${item.source.name}`);
  };
  const payment = (seat: SeatId, asked0: Cost[], q: PaymentWords): boolean | undefined => {
    if (!ctx.answers) return undefined;
    let costs = asked0;
    let words = q;
    // "Pay {2} or discard a card": which one first, when one of them is mana (its sheet comes next).
    const either = costs.find((c): c is Extract<Cost, { kind: 'one_of' }> => c.kind === 'one_of' && c.options.some((o) => o.some((x) => x.kind === 'mana' || x.kind === 'mana_amount')));
    if (either && !isPaidFact(ctx.answers[asked])) {
      const rest = costs.filter((c) => c !== either);
      const options = either.options.map((o) => [...rest, ...o]);
      // None of them payable: not asked (118.3).
      if (asked >= ctx.answers.length && options.every((o) => !canPayRest(o, seat) || (!!manaOf(o) && ctx.mana?.(seat, manaOf(o)!, { exclude: [], life: lifeNow(seat) }) === 'no'))) {
        keep({ paid: false }, idOf('pay', seat, q.ask));
        sayPaid(seat, costs, { paid: false });
        return false;
      }
      const a = ask({ kind: 'choose_option', seat, options: [...options.map((o) => costSentence(o, amount)), "Don't pay"], text: q.text, ask: q.ask, optionAsks: [...options.map((o) => askKey('payCost', { cost: costsParam(costSentence(o, amount), o, amount) })), askKey('opt.dontPay')] });
      const pick = options[Number(a)];
      if (!pick) { sayPaid(seat, costs, { paid: false }); return false; }
      costs = pick;
      words = { ...q, costs: costSentence(pick, amount), text: `${seatName(seat)}: ${srcName} — ${costSentence(pick, amount)}?`, ask: askKey('may', { do: costsParam(costSentence(pick, amount), pick, amount) }, { src: srcName }) };
    }
    const done = (r: PaidFact): boolean => {
      told.push({ by: effectNow, pass: passNo, seat, kind: 'pay', words: bare({ kind: 'pay', seat, costs: '', text: words.text }), yes: r.paid });
      if (r.x !== undefined) { xValue = r.x; context.x = r.x; }
      if (!q.never) sayPaid(seat, costs, r);
      if (r.paid && !r.self && manaOf(costs) === null) manual(`${seatName(seat)} pays ${costText(costs, amount)}`);
      // What is sacrificed, discarded … to pay is an event of its own (118.12: paid first, then what it buys, 608.2c).
      if (r.paid && !looping && !within && costs.some((c) => c.kind !== 'mana' && c.kind !== 'mana_amount')) { if (startsEvent('cost', verbs)) newEvent(); verbs.add('cost'); }
      if (r.paid) payRest(costs, seat);
      return r.paid;
    };
    const id = idOf('pay', seat, words.ask);
    notItsOwn(id);
    const next = asked < ctx.answers.length ? ctx.answers[asked] : undefined;
    // Settled earlier in this resolution: a fact.
    if (isPaidFact(next) && !next.fresh) { asked++; return done(next); }
    if (isPaidFact(next)) {
      // Its mana was taken just now (a source may have cost life or a permanent): the rest must still be payable, else none of it is (118.3).
      if (next.paid && !canPayRest(costs, seat)) throw new Error(`${item.source.name}: after making that mana, you can't ${costSentence(costs.filter((c) => c.kind !== 'mana' && c.kind !== 'mana_amount'), amount)} too (118.3)`);
      const { fresh: _f, ...fact } = next;
      void _f;
      keep(fact, id);
      return done(fact);
    }
    const mana = manaOf(costs);
    const lifePart = costs.reduce((n, c) => n + (c.kind === 'pay_life' ? Math.max(0, amount(c.amount) ?? 0) : 0), 0);
    const spare = ctx.rules?.cantPayLife?.(seat, 1) ? 0 : Math.max(0, lifeNow(seat) - lifePart);
    const used = [...new Set(out.tableEvents.flatMap((ev) => (ev.type === 'move' || (ev.type === 'tap' && ev.tapped) ? ev.iids : [])))];
    const again = !!ctx.reask && next === undefined;
    let cover: 'covered' | 'unsure' | 'no' = mana && ctx.mana ? ctx.mana(seat, mana, { exclude: used, life: spare }) : 'covered';
    if (cover === 'no' && again) cover = 'unsure';
    // 118.3, 608.2d, 119.4: what can't be paid isn't offered; 800.4f: nor is anything to a player who has left.
    if (q.never || !table.players[seat] || table.players[seat].lost || cover === 'no' || (!again && !canPayRest(costs, seat))) {
      // (In place of a "yes" that can't be kept: left there, it would answer the next question.)
      keep({ paid: false }, id);
      return done({ paid: false });
    }
    if (next === undefined) {
      const rest = costs.filter((c) => c.kind !== 'mana' && c.kind !== 'mana_amount');
      // (With what this resolution drew, milled or revealed before it.)
      throw new NeedsAnswer(known({
        kind: 'pay', seat, costs: words.costs, text: words.text, ask: words.ask, ...(q.buys ? { buys: q.buys } : {}),
        ...(mana && ctx.mana ? { mana: { cost: mana, source: item.source.name, iid: item.source.iid, ...(rest.length ? { also: costSentence(rest, amount).replace(/^pay /, '') } : {}), life: spare, ...(used.length ? { exclude: used } : {}), cover } } : {}),
      }), id);
    }
    const fact: PaidFact = { paid: next === true };
    keep(fact, id);
    return done(fact);
  };
  /**
   * 608.2g: "you may cast that card" as this resolves, with its cost to pay: the player's answer, or null when it isn't
   * cast (declined, or it can't be cast or paid for: 118.3, 601.2). The mana is taken as the spell is cast (601.2h).
   */
  /** 712.8b: which face of a modal double-faced card is being cast, asked before its cost is paid (601.2b). */
  const formFor = (seat: SeatId, iid: string, only?: (0 | 1)[]): { face?: 1 } => {
    const def = table.defs[defIdOf(table.cards[iid])];
    const forms = isModalDfc(def) ? castForms(def).filter((f) => !only || only.includes(f.k)) : [];
    if (!forms.length) return {};
    if (forms.length === 1) return forms[0].k === 1 ? { face: 1 } : {};
    const a = ask({ kind: 'choose_option', seat, options: forms.map((f) => `${f.name}${f.manaCost ? ` ${f.manaCost}` : ''}`), text: `${seatName(seat)}: cast which face of ${def!.name}? (712.8b)`, ask: askKey('castWhich', { side: word('face'), card: def!.name }) });
    return forms[Number(a)]?.k === 1 ? { face: 1 } : {};
  };
  const castPayment = (seat: SeatId, iid: string, after = '', alt?: CastFor, face?: 1, /** What casting it sets off ("if you do, …"). */ then?: Effect[]): PaidFact | null | undefined => {
    if (!ctx.answers) return undefined;
    // (A card cast for its miracle cost was revealed: named.)
    const name = zoneNow(iid) === 'hand' && !alt ? 'that card' : (face ? table.defs[defIdOf(table.cards[iid])]?.faces?.[1]?.name : undefined) ?? called(iid, 'that card');
    const settled = (r: PaidFact): PaidFact | null => {
      if (r.paid) return r;
      say(r.why ? `${name} isn't cast: ${r.why}` : `${seatName(seat)} didn't cast ${name}${name === item.source.name ? '' : ` for ${item.source.name}`}`);
      return null;
    };
    const id = questionId('cast', seat, askKey('castNow', { card: name }), `${passNo}|${JSON.stringify(effectNow)}`);
    notItsOwn(id);
    const next = asked < ctx.answers.length ? ctx.answers[asked] : undefined;
    if (isPaidFact(next)) { asked++; return settled(next); }
    const used = [...new Set([...out.tableEvents.flatMap((ev) => (ev.type === 'move' || (ev.type === 'tap' && ev.tapped) ? ev.iids : [])), ...(out.casts ?? []).flatMap((c) => (c.pay?.sources ?? []).map((s) => s.iid))])];
    const about = ctx.castCost?.(seat, iid, used, alt, face);
    const refuse = (why?: string) => { const r: PaidFact = { paid: false, ...(why ? { why } : {}) }; keep(r, id); return settled(r); };
    if (about && 'why' in about) return refuse(about.why);
    const again = !!ctx.reask && next === undefined;
    if (!table.players[seat] || table.players[seat].lost || (about?.cover === 'no' && !again)) return refuse();
    if (next === undefined) {
      const text = `${seatName(seat)}: ${srcName} — cast ${name} now, paying its costs?${after}${then?.length ? ` If you do: ${effectsWords(then)}.` : ''}`;
      const data = askKey(after ? 'castNowExiled' : 'castNow', { card: name === 'that card' ? word('thatCard') : name, more: { said: then?.length ? [askKey('ifDo', { do: doing(then) })] : [] } }, { src: srcName });
      if (!about?.cost) throw new NeedsAnswer({ kind: 'may', seat, text, ask: data }, id);
      throw new NeedsAnswer({ kind: 'pay', seat, costs: about.cost, text, ask: data, buys: { pay: true, words: `cast ${name}`, say: { do: 'cast', name } }, mana: { cost: about.cost, source: name, iid, spell: true, life: about.life, ...(used.length ? { exclude: used } : {}), cover: about.cover === 'covered' ? 'covered' : 'unsure' } }, id);
    }
    const fact: PaidFact = { paid: next === true };
    ctx.answers[asked++] = fact;
    return settled(fact);
  };
  /**
   * The cards of these a player may be offered to cast now (101.2: not one a rule keeps them from casting), with the reason said
   * for the ones left out. One without a legal target stays in: a spell cast before it can bring one (608.2g), and the question says so.
   * `land`: it may be played as a land instead. `owner`: each is cast by its owner. A card the others can't see stays in too:
   * leaving it out would tell them of it, and the reason is beside it in the question only its player reads.
   */
  const offered = (seat: SeatId, cards: string[], zone: ZoneId, land = false, owner = false): string[] => {
    const why = new Map<string, string[]>();
    const kept = cards.filter((x) => {
      if (zone === 'hand' || zone === 'library' || table.cards[x].faceDown) return true;
      if (land && landForms(table.defs[defIdOf(table.cards[x])]).length) return true;
      const no = ctx.castBarred?.(owner ? table.cards[x].owner : seat, x, zone);
      if (no) why.set(no, [...(why.get(no) ?? []), publicName(table, x, 'a card')]);
      return !no;
    });
    for (const [no, names] of why) say(`${[...new Set(names)].join(', ')} can't be cast now: ${no}`);
    return kept;
  };
  /** One of the common outcomes, for the phone to say in its own language. */
  const sayOf = (effects: Effect[], payer: SeatId): PayBuys['say'] | undefined => {
    if (effects.length !== 1) return undefined;
    const e = effects[0];
    const num = 'amount' in e && e.amount !== undefined ? amountIfKnown(e.amount as Amount) : 1;
    const mine = 'who' in e && (e.who === 'you' ? payer === me : e.who === 'that_player' || e.who === 'its_controller');
    if (e.kind === 'draw' && mine && num) return { do: 'draw', n: num };
    if (e.kind === 'lose_life' && mine && num) return { do: 'lose_life', n: num };
    if (e.kind === 'create_token' && num === 1 && e.token.name && !e.token.copyOf) return { do: 'token', name: e.token.name, ...(e.who === 'you' && payer !== me ? { by: seatName(me) } : {}) };
    if (e.kind === 'sacrifice' && e.what.quantifier === 'this' && payer === me) return { do: 'sacrificed', name: item.source.name };
    return undefined;
  };
  /** An amount for the words of a question: never asks. */
  const amountIfKnown = (a: Amount): number | undefined => { const k = knownAmounts({ amount: a }).amount; return typeof k === 'number' ? k : undefined; };
  /** What effects do, in a few words, said to the player who pays ("draw a card", "You: create a Treasure token"). */
  const effectsFor = (effects: Effect[], payer: SeatId, who: Who, word: (w: string) => string = (w) => w): string => effects.map((x) => {
    // (What the player who pays does or suffers is said to them: "lose 3 life", not "that player loses 3 life".)
    if (who !== 'you' && 'who' in x && x.who === who) return effectsWords([x], { known: knownAmounts, that: thatNow(), actor: who, you: seatName(me), it: word }).replace(/^you may /, '').replace(/\b(draw|mill|discard) 1 card\b/, '$1 a card');
    const w = word(effectWords(knownAmounts(x))).replace(/\b(draw|mill|discard) 1 card\b/, '$1 a card');
    const own = `${String(who).replace(/_/g, ' ')}: `;
    if (who !== 'you' && w.startsWith(own)) return w.slice(own.length);
    // ("Ana may draw a card", not "Ana: you may draw a card": the player who reads it is not the one who may.)
    if (payer !== me && 'who' in x && x.who === 'you' && /^you may /.test(w) && !/\byour?\b/.test(w.slice(3))) return `${seatName(me)}${w.slice(3)}`;
    return payer !== me && !/^[a-z ]+: /.test(w) && 'who' in x && x.who === 'you' ? `${seatName(me)}: ${w}` : w;
  }).join(', then ');

  /** The same as data; none when it is said to a player other than the one it is about (names are put in front then). */
  const buysData = (effects: Effect[], payer: SeatId, who: Who, words: string, it?: string): EffectsParam => doing(effects, { known: knownAmounts, that: thatNow(), ...(who !== 'you' ? { actor: who, ...(payer !== me ? { you: seatName(me) } : {}) } : {}) }, it, words);

  /** "Each player searches their library": the player searching now, while each does it in turn. */
  let searching: SeatId | null = null;
  // Effects inside a branch keep their parent's index, so they find its target slot.
  let parent = -1;
  /** Which part of the item the running "for each player" is. */
  let loopAt = -1;
  let looping = 0; // inside "for each …": all its passes are one event (608.2f)
  let within = 0; // inside one instruction that is itself made of effects ("amass 2" creates, then puts counters)
  /** What follows is a later instruction than what this resolution did before it (608.2c). */
  // (What an instruction changed beside the table counts too: "creatures lose all abilities", then "destroy all creatures".)
  const nextStep = () => { const before = [...out.tableEvents, ...(out.gameEvents ?? []), ...out.overlayEvents]; if (before.length) mark(before, STEP, step++); };
  /** Inside an "if …" part: an effect before this one in it had a target of its own (it is in this slot). */
  let afterOwnTarget = false;
  /** 610.3: what was exiled until something leaves that just left comes back now, before the next instruction. True when something did. */
  const backAtOnce = (): boolean => {
    let any = false;
    for (const dl of returnsNow(ctx.overlay?.delayed, caughtUp?.happened ?? [])) {
      const back = cameBack(dl, table);
      // (610.3d: all of them together.)
      if (back.events.length && !any) nextStep();
      out.overlayEvents.push({ type: 'delayed_remove', id: dl.id });
      out.tableEvents.push(...back.events);
      back.notes.forEach(say);
      any = true;
    }
    return any;
  };
  const run = (effects: Effect[], top: boolean, of?: Effect) => {
    const frame: Frame = { effects, at: 0, ...(of ? { of } : {}) };
    frames.push(frame);
    effects.forEach((e, i) => runOne(effects, e, i, top, frame));
    frames.pop();
  };
  const runOne = (effects: Effect[], e: Effect, i: number, top: boolean, frame: Frame) => {
    cantPrevent = false;
    const savedOwn = afterOwnTarget;
    afterOwnTarget = !top && effects.slice(0, i).some((x) => 'what' in x && !!x.what && typeof x.what === 'object' && 'quantifier' in x.what && TARGETED_OBJECT.has((x.what as ObjectSpec).quantifier));
    tick(`resolving ${item.text || 'an ability'}`);
    const saved = parent;
    if (top) parent = i;
    // ("… Put both onto the battlefield": one event with the part before it, so it meets the same board.)
    if (!('together' in e && e.together)) { catchUp(); if (backAtOnce()) catchUp(); }
    // 603.2c, 608.2c: another instruction is another event: the record says so, the next chosen mode begins (700.2), or
    // it does something else than what this event did so far. ("For each …" is judged as a whole, 608.2f.)
    const modeNext = top && !!item.modeStarts?.includes(i);
    const apart = ('newEvent' in e && !!e.newEvent) || modeNext;
    const own = verbOf(e);
    const does = looping || within ? [] : own ? [own] : e.kind === 'for_each' ? verbsIn(e) : [];
    if (apart || (does.length && does.every((v) => startsEvent(v, verbs)))) newEvent();
    for (const v of does) verbs.add(v);
    // "Destroy target creature and target land" is one instruction written as two effects of one kind.
    // ("… Put both onto the battlefield": what this part moves enters together with what the one before it did.)
    if (apart || (!looping && effects[i - 1]?.kind !== e.kind && !('together' in e && e.together))) nextStep();
    if (e.kind === 'for_each') looping++;
    if (own) within++;
    effectAfter = effects[i + 1] ?? null;
    frame.at = i;
    one(e, top ? i : parent);
    if (own) within--;
    if (e.kind === 'for_each') { looping--; for (const v of does) verbs.add(v); }
    parent = saved;
    afterOwnTarget = savedOwn;
  };

  /**
   * 608.2d: several things chosen together ("sacrifice an artifact and discard a card") can't be chosen when one of them can't
   * be done. After the first, only what is plainly given up is judged: anything else may depend on what came before it.
   */
  const cantDo = (effects: Effect[], seat: SeatId, i: number): boolean => {
    for (const [k, x] of effects.entries()) {
      if (k && !(x.kind === 'discard' || x.kind === 'mill' || (x.kind === 'sacrifice' && !['this', 'that', 'one_of_those'].includes(x.what.quantifier)))) return false;
      if (impossible(x, seat, i)) return true;
      if (x.kind !== 'discard' && x.kind !== 'sacrifice' && x.kind !== 'mill' && x.kind !== 'tap') return false;
    }
    return false;
  };
  /** 608.2d: something a player can't choose to do, because it can't be done: nothing to discard, nothing to sacrifice, nothing that fits. */
  const impossible = (first: Effect, seat: SeatId, i: number): boolean => {
    if (first.kind === 'choose_one') return first.options.length > 0 && first.options.every((o) => cantDo(o, seat, i));
    // "You may tap two untapped creatures you control": with fewer, it can't be done.
    if (first.kind === 'tap' && first.what.controller === 'you' && ['a', 'chosen', 'another'].includes(first.what.quantifier)) {
      const w = payWith({ kind: 'tap_other', what: first.what }, seat);
      if (w && w.among.length < w.n) return true;
    }
    const doer = first.kind === 'discard' || first.kind === 'sacrifice' || first.kind === 'mill' ? players(first.who, i) : null;
    // 701.17b: more cards than the library has can't be milled by choice.
    if (first.kind === 'mill') return doer?.length === 1 && (amountIfKnown(first.amount) ?? 0) > (library[doer[0]]?.length ?? 0);
    if (doer?.length === 1) {
      // (All of what it says: "sacrifice two creatures" can't be chosen with one. "Any number of" and "up to" need one to be worth asking.)
      const count = first.kind === 'sacrifice' && ['a', 'chosen', 'another'].includes(first.what.quantifier) ? (typeof first.what.count === 'number' ? first.what.count : amountIfKnown(first.what.countAmount ?? (first.what.count === 'X' ? 'X' : 1)) ?? 1) : 1;
      // (Discarding a whole hand can always be done, a hand of no cards included: only a counted discard needs a card.)
      const able = first.kind === 'discard'
        ? first.amount === 'hand' || cardsIn(doer[0], 'hand').length >= (amountIfKnown(first.amount) ?? 1)
        : first.kind !== 'sacrifice' || ['this', 'that', 'each', 'another_each'].includes(first.what.quantifier) || canGive(table.players.flatMap((p) => p.zones.battlefield).filter((x) => zoneNow(x) === 'battlefield' && controllerNow(x) === doer[0] && !(first.what.quantifier === 'another' && x === item.source.iid) && fits(x, { ...first.what, quantifier: 'a', controller: 'you' }, doer[0])), doer[0], count).length >= count;
      if (!able) return true;
    }
    return nothingFor(first, seat);
  };
  /**
   * 608.2d, 614.17: "you may put a counter on it" when no counter can be put there (or that player can't get any): it can't
   * be chosen, so it isn't asked. Said, with the card that stops it. Only when every object it is about is known and barred.
   */
  const countersStopped = (x: Extract<Effect, { kind: 'add_counters' }>, chooser: SeatId): boolean => {
    if (typeof x.what === 'string') {
      const who = players(x.what, -1);
      const by = (who ?? []).map((seat) => ctx.rules?.playerCountersBarred?.(seat, x.counter));
      if (!who?.length || !by.every(Boolean)) return false;
      say(`${who.map(seatName).join(', ')} can't get ${x.counter} counters (${by[0]})`);
      return true;
    }
    const q = x.what.quantifier;
    const on = q === 'this' || q === 'that' ? objects(x.what, -1, chooser) : TARGETED_OBJECT.has(q) && slots.length === 1 ? legalTargets() : null;
    const by = (on ?? []).map((iid) => (zoneNow(iid) === 'battlefield' ? ctx.rules?.countersBarred?.(iid, x.counter) : null));
    if (!on?.length || !by.every(Boolean)) return false;
    say(`${on.map((iid) => publicName(table, iid)).join(', ')} can't have ${x.counter} counters put on ${on.length > 1 ? 'them' : 'it'} (${by[0]})`);
    return true;
  };
  /**
   * 608.2d, 118.3: is this an instruction to act on something chosen in a public zone, or on "this" / "it", with not
   * enough there that fits? (A hidden zone never says so: false.)
   */
  const nothingFor = (x: Effect, chooser: SeatId): boolean => {
    if (x.kind === 'add_counters') return (typeof x.what !== 'string' && x.what.quantifier === 'equipped' && objects(x.what, -1, chooser)?.length === 0) || countersStopped(x, chooser);
    // Tapping what is already tapped, or untapping what isn't, can't be done (701.26a-b), so it can't be chosen (608.2d).
    if (x.kind === 'tap' || x.kind === 'untap') {
      if (x.what.quantifier !== 'this' && x.what.quantifier !== 'that') return false;
      const it = objects(x.what, -1, chooser);
      return !!it && !it.some((iid) => zoneNow(iid) === 'battlefield' && tappedNow(iid) === (x.kind === 'untap'));
    }
    // (Nothing there to attach, "you may attach an Equipment you control to it": not asked.)
    if (x.kind === 'attach' && x.what.quantifier === 'a' && !x.what.zone) {
      const spec = { ...x.what, zone: 'battlefield' as const };
      return !table.players.some((p) => p.zones.battlefield.some((c) => zoneNow(c) === 'battlefield' && fits(c, spec, chooser) !== false));
    }
    if (x.kind !== 'remove_counters' && x.kind !== 'exile' && x.kind !== 'bounce' && x.kind !== 'return_from_graveyard' && x.kind !== 'move' && x.kind !== 'turn_face_up' && !(x.kind === 'choose' && x.choice === 'object')) return false;
    const spec = x.what as ObjectSpec | undefined;
    // (A move that doesn't say from where takes the card from wherever it is.)
    // ("One of them": of what the instruction before moved, those that fit.)
    if (spec?.quantifier === 'one_of_those') return x.kind !== 'remove_counters' && !!(spec.zone ?? ('from' in x ? x.from : undefined)) && !oneOfThose({ ...spec, zone: spec.zone ?? (x as { from?: Zone }).from }, chooser).those.length;
    if (!spec?.quantifier || (x.kind === 'move' && !spec.zone && !x.from)) return false;
    const zone = spec.zone ?? (x.kind === 'return_from_graveyard' ? 'graveyard' : (x.kind === 'move' && x.from) || 'battlefield');
    // (How many cards a hand holds is everybody's to see, 402.3: from an empty one nothing can be chosen.)
    // (A player who skips what they can't do isn't asked when no card in it fits, rules/engine/asks.ts.)
    if (zone === 'hand' && (spec.quantifier === 'a' || spec.quantifier === 'chosen')) {
      const whose = handsOf(spec, chooser);
      return !whose.length || (skipped(table, [chooser, ...whose]) && !whose.some((s) => cardsIn(s, 'hand').some((c) => fits(c, { ...spec, quantifier: 'a', zone }, chooser) !== false)));
    }
    // (A hand or a library is not everybody's to see: with nothing there that fits, it is asked all the same.)
    if (zone !== 'battlefield' && zone !== 'graveyard' && zone !== 'exile') return false;
    // (Every counter it asks for: "remove two counters" isn't done with one. "All" and "any number" need one.)
    const least = x.kind !== 'remove_counters' ? 0 : typeof x.amount === 'number' ? x.amount : x.amount === 'all' || x.amount === 'any_number' ? 1 : amount(x.amount) ?? 0;
    const able = (iid: string) => x.kind !== 'remove_counters' || countersNow(iid, x.counter) >= least;
    if (spec.quantifier === 'this' || spec.quantifier === 'that') {
      const outer = effectKind;
      effectKind = x.kind;
      try { const it = objects(x.kind === 'return_from_graveyard' || x.kind === 'move' ? { ...spec, zone } : spec, -1, chooser); return !!it && !it.some(able); } finally { effectKind = outer; }
    }
    if (spec.quantifier !== 'a' && spec.quantifier !== 'chosen' && spec.quantifier !== 'another') return false;
    // ("You may choose a creature you control, then …" with none: nothing it says can be done. Of several, one is enough to ask.)
    const n = typeof spec.count === 'number' && x.kind !== 'choose' ? spec.count : 1;
    const there = zone === 'battlefield' ? table.players.flatMap((p) => p.zones.battlefield).filter((c) => zoneNow(c) === 'battlefield') : table.players.flatMap((p) => cardsIn(p.seat, zone));
    return there.filter((c) => !((spec.quantifier === 'another' || spec.notThis) && c === item.source.iid) && fits(c, { ...spec, quantifier: 'a', zone }, chooser) !== false && able(c)).length < n;
  };
  /** Whose hands it chooses from, those with a card in them. */
  const handsOf = (spec: ObjectSpec, chooser: SeatId): SeatId[] => table.players.filter((p) => cardsIn(p.seat, 'hand').some((c) => fits(c, { quantifier: 'a', zone: 'hand', controller: spec.controller }, chooser) !== false)).map((p) => p.seat);
  /** A choice from a hand that nothing there fits: asked all the same (rules/engine/asks.ts), unless everybody sees why not: no cards there. */
  const asksNone = (spec: ObjectSpec, chooser: SeatId): boolean => {
    const whose = handsOf(spec, chooser);
    return whose.length > 0 && asksAnyway(table, [chooser, ...whose]);
  };
  // The goldfish (a solo table's dummy opponent) only takes damage and loses life: it has no hand, library or permanents.
  let effectKind = '';
  const players = (w: Who, i: number): SeatId[] | null => {
    // 101.4: whoever they are, in turn order from the active player (targets were picked in any order).
    const all = playersAll(w, i), r = all && all.length > 1 ? [...all].sort((a, b) => apnap(a) - apnap(b)) : all;
    if (!r || !r.includes(GOLDFISH) || effectKind === 'damage' || effectKind === 'lose_life') return r;
    return r.filter((x) => x !== GOLDFISH);
  };

  /** The card a draw is said to come from: this item's source, where everybody sees which card it is. */
  const drawnBy = (): { by?: string } => {
    const iid = item.source.iid, zone = iid ? zoneOf(table, iid)?.zone : undefined;
    return iid && !table.cards[iid]?.faceDown && !item.cast?.faceDown && (item.kind === 'spell' || (zone && zone !== 'hand' && zone !== 'library')) ? { by: iid } : {};
  };
  /** Later effects of this item see the drawn / milled cards where they went (Growth Spiral); `catchUp` then sets right what a replacement effect changed. */
  const drawCards = (seat: SeatId, n: number) => {
    out.tableEvents.push({ type: 'draw', seat, count: n, ...drawnBy() });
    for (const iid of library[seat].slice(0, n)) { moved[iid] = 'hand'; drawnNow.add(iid); }
    library[seat] = library[seat].slice(n);
    tally.cards_drawn_this_way += n;
    tally.drawnBy[seat] = (tally.drawnBy[seat] ?? 0) + n;
  };
  const millCards = (seat: SeatId, n: number): string[] => {
    // 614.1a, 701.17c: "twice that many instead": said now, so the cards milled this way are all of them.
    const mills = ctx.millCount?.(seat, n, done.table || done.overlay ? { table, overlay: ctx.overlay } : undefined) ?? undefined, count = mills ?? n;
    out.tableEvents.push({ type: 'mill', seat, count, ...(mills !== undefined ? { asked: true as const } : {}) });
    const milled = library[seat].slice(0, count);
    for (const iid of milled) moved[iid] = 'graveyard';
    library[seat] = library[seat].slice(count);
    return milled;
  };

  // Helpers the keyword actions use (rules/engine/keywordActions.ts).
  const kh: KeywordHelpers = {
    get table() { return table; }, get ctx() { return ctx; }, me, item, out, library, moved, legal,
    ask, manual, say, amount, players, objects, moveEach, zoneNow: (iid) => (isReplaced(iid) && !moved[iid] ? 'gone' : zoneNow(iid)), cardsIn, mintTokens, countersNow, sinceTable, charsNow, controllerNow, nowBoard, catchUp, isTwin: (iid) => twins.has(iid), draw: (seat, n) => { drawCards(seat, n); catchUp(); }, itIs: (iids) => { lastAffected = [...iids]; ownThat = [...iids]; }, keywordEvent, payment, castPayment: (seat, iid, alt) => castPayment(seat, iid, '', alt),
    fits: (iid, spec, controller) => fits(iid, spec, controller),
    madeNow: (spec, controller) => madeFitting(spec, controller).map((iid) => ({ iid, name: madeSoFar.find((m) => m.iid === iid)!.def.name })), tellForced,
    // 701.36a: the token a keyword action made is what "that token" means afterwards (608.2c), as for "create".
    copyToken: (seat, iid) => {
      const before = out.tableEvents.reduce((k, ev) => k + (ev.type === 'token_create' ? Math.max(1, ev.count) : ev.type === 'copy' ? 1 : 0), 0);
      out.tableEvents.push({ type: 'copy', seat, iid });
      lastAffected = '@created';
      createdNow = [`c${table0.nextIid + before}`];
      return createdNow[0];
    },
  };

  /**
   * New targets for a spell or ability on the stack, chosen by `seat` (115.7, 707.10c): asked target by
   * target, only legal ones; choosing nothing keeps that target (115.7d), so the number of targets
   * never changes. The new set is legal as a whole (115.7e, 115.3): no object twice for one "target"
   * word, "another target" never the same as the other one. `must` (115.7a, "change the target"): the
   * target is changed when another legal target exists. Returns the whole new set, null when nothing
   * changed, undefined when the choice couldn't be asked.
   */
  const newTargetsFor = (target: StackItem, seat: SeatId, rule: string, what = target.source.name, must = false, /** "Change the target … to this creature": the one target it can get. */ only?: string): Record<string, Target[]> | null | undefined => {
    let changed = false;
    const next: Record<string, Target[]> = { ...target.targets };
    // The copy is its new controller's: legality is judged for them ("target creature you control"). A spell whose targets
    // are only changed stays its controller's: "you don't control" is read from there (109.5, 115.7d).
    const whose = rule === '115.7' ? target.controller : seat;
    // (115.5: a spell never targets itself; its copy is another object, which may target the very spell it was copied from, 707.10.)
    const self = rule === '115.7' ? target.id : '';
    const asMine: StackItem = { ...target, id: self, controller: whose };
    const idOf = (x: Target) => ('seat' in x ? `p${x.seat}` : 'stackId' in x ? x.stackId : x.iid);
    const wordsOf = (x: Target) => ('seat' in x ? seatName(x.seat) : 'stackId' in x ? ctx.stackItems?.find((it) => it.id === x.stackId)?.source.name ?? 'that spell' : table.cards[x.iid]?.faceDown ? 'the face-down permanent' : publicName(table, x.iid, 'that target'));
    const isOther = (sl: TargetSlot) => sl.kind === 'object' && (sl.spec?.quantifier === 'another_target' || sl.spec?.quantifier === 'up_to_another_target');
    const slots = targetSlots(target.effects);
    // (Several parts with a target each: the question says what this one's target is for; a share of what is divided goes with it, 601.2d.)
    const several = slots.filter((sl) => next[sl.slot]?.length).length > 1;
    const shareOf = (sl: TargetSlot, j: number) => ((next[sl.slot]?.length ?? 0) > 1 && target.division?.[sl.slot]?.[j] !== undefined ? ` (${target.division[sl.slot][j]})` : '');
    // 115.7b: "change a target of … to this creature": one of them, and with a choice the player says which.
    let just: { slot: string; j: number } | null = null;
    if (only !== undefined && !must) {
      const places = slots.flatMap((sl) => ((next[sl.slot] ?? []).some((x) => idOf(x) === only) || !targetLegal(table, asMine, sl, { iid: only }, live, ctx.onStack ?? [], { overlay: ctx.overlay, charsOf: ctx.charsOf, rules: ctx.rules }) ? [] : (next[sl.slot] ?? []).map((x, j) => ({ sl, j, was: wordsOf(x) + shareOf(sl, j), what: target.effects[sl.effectIndex] }))));
      if (places.length > 1) {
        const a = ask({ kind: 'choose_option', seat, options: places.map((x) => (several ? `${x.was}: ${effectWords(x.what)}` : x.was)), text: `${seatName(seat)}: change which target of ${what}? (115.7b)`, ask: askKey('whichTarget', { card: what }), optionAsks: places.map((x) => (several ? askKey('targetPart', { was: x.was, what: doing([x.what], {}, undefined, effectWords(x.what)) }) : askKey('targetWas', { was: x.was }))) });
        if (a === undefined) return undefined;
        const at = places[a as number] ?? places[0];
        just = { slot: at.sl.slot, j: at.j };
      }
    }
    for (let k = 0; k < slots.length; k++) {
      const sl = slots[k];
      const current = [...(next[sl.slot] ?? [])];
      if (!current.length) continue;
      const stackNoun = sl.kind === 'object' && STACK_NOUNS.has(sl.spec?.noun ?? '');
      // What its words name on the stack: all of them, or some of their alternatives ("target instant spell, activated ability, or triggered ability").
      const onStackWords = sl.kind !== 'object' ? [] : stackNoun ? [sl.spec!] : stackAlts(sl.spec);
      const pool: Target[] = onStackWords.length ? (ctx.stackItems ?? []).filter((x) => x.id !== self && onStackWords.some((w) => stackItemFits(table, x, w, whose, ctx.charsOf))).map((x) => ({ stackId: x.id })) : [];
      if (!stackNoun) pool.push(
        ...(sl.kind !== 'object' || sl.spec?.orPlayer ? live.map((s) => ({ seat: s })) : []),
        ...(sl.kind !== 'player' ? table.players.flatMap((p) => p.zones[(sl.spec?.zone ?? 'battlefield') as ZoneId] ?? []).map((iid) => ({ iid })) : []),
      );
      const ok = pool.filter((x) => targetLegal(table, asMine, sl, x, live, ctx.onStack ?? [], { overlay: ctx.overlay, charsOf: ctx.charsOf, rules: ctx.rules }));
      // 115.3 / 115.7e: the targets settled so far for the other "target" words this one must differ from.
      const taken = new Set(slots.slice(0, k).filter((o) => isOther(sl) || isOther(o)).flatMap((o) => (next[o.slot] ?? []).map(idOf)));
      for (let j = 0; j < current.length; j++) {
        if (just && (just.slot !== sl.slot || just.j !== j)) continue;
        const mine = idOf(current[j]);
        const others = new Set(current.filter((_, n) => n !== j).map(idOf));
        const ids = ok.map(idOf).filter((x) => !taken.has(x) && !others.has(x) && x !== mine && (only === undefined || x === only));
        // A target an earlier change made illegal ("another target" is now the same object) has to move.
        const clash = taken.has(mine);
        if (!ids.length) {
          if (clash) { manual(`${what}: the engine kept all its targets, the new ones weren't a legal set (115.7e)`); return null; }
          if (only !== undefined) { if (mine !== only) say(`${what} keeps its target: ${srcName} isn't a legal target for it (115.7a)`); continue; }
          if (must) manual(`${what} keeps its target: the engine finds no other legal target (115.7a)`);
          continue;
        }
        // Already that one, or no choice to make: nothing to ask.
        if (only !== undefined && !clash) { current[j] = { iid: only }; next[sl.slot] = [...current]; changed = true; continue; }
        const forced = clash || must;
        const many = current.length > 1 || slots.length > 1, was = wordsOf(current[j]) + shareOf(sl, j);
        const part = several ? target.effects[sl.effectIndex] : undefined, does = part ? effectWords(part) : '';
        const a = ask({ kind: 'choose_objects', seat, among: ids, min: forced ? 1 : 0, max: 1, ...(forced ? {} : { none: 'Keep the target' }), text: `${seatName(seat)}: new target for ${what}${many || forced ? ` in place of ${was}` : ''}${does ? `, for this part: ${does}` : ''}? (${rule})`, ask: part && does ? askKey('newTargetPart', { card: what, was, what: doing([part], {}, undefined, does) }) : askKey(many || forced ? 'newTargetFor' : 'newTarget', { card: what, ...(many || forced ? { was } : {}) }) });
        if (a === undefined) return undefined;
        const pick = (a as string[]).filter((x) => ids.includes(x)).slice(0, 1);
        if (!pick.length) {
          if (clash) { manual(`${what}: the engine kept all its targets, the new ones weren't a legal set (115.7e)`); return null; }
          if (must) manual(`${what}: its target has to change to another legal target (115.7a) and none was chosen: change it on the stack by hand`);
          continue;
        }
        current[j] = /^p-?\d+$/.test(pick[0]) ? { seat: Number(pick[0].slice(1)) } : (ctx.onStack ?? []).includes(pick[0]) ? { stackId: pick[0] } : { iid: pick[0] };
        next[sl.slot] = [...current];
        changed = true;
      }
    }
    return changed ? next : null;
  };

  /** Is there an object this item is about besides its own (the one that set the trigger off)? */
  function hasTriggerObject(): boolean { return item.context?.iid !== undefined || !!item.context?.iids?.length || context.iid !== undefined || !!context.iids?.length; }
  /** After an instruction: the object it spoke of is what "it" means from here on (see `ownThat`). */
  function speaksOf(e: Effect, i: number, affectedBefore: typeof lastAffected, sacrificedBefore: number): void {
    const what = objectOf(e);
    if (what && (what.noun === 'spell' || what.noun === 'ability')) return;
    const acted = lastAffected !== affectedBefore;
    if (what && ('what' in e || e.kind === 'keyword_action') && TARGETED_OBJECT.has(what.quantifier)) { ownThat = i < 0 ? null : (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : [])); return; }
    if (e.kind === 'sacrifice') { if (what && what.quantifier !== 'this' && what.quantifier !== 'that' && (e.who === 'you' || (e.who === 'that_player' && pass))) ownThat = sacrificedNow.slice(sacrificedBefore); return; }
    if (acted && lastAffected === '@created') { if (e.kind !== 'create_token' || !e.token.types.length || e.token.types.some((t) => /^creature$/i.test(t))) ownThat = '@created'; return; }
    if (what && PICKED.has(what.quantifier) && PUTS.has(e.kind)) { ownThat = acted && Array.isArray(lastAffected) ? [...lastAffected] : []; return; }
    if (acted && Array.isArray(lastAffected) && ((what && PICKED.has(what.quantifier) && e.kind === 'gain_control') || e.kind === 'search_library' || e.kind === 'reveal_until')) ownThat = [...lastAffected];
  }
  /** "You may tap target creature. If you don't, you may untap it": the target was named all the same. */
  function ifNot(e: Extract<Effect, { kind: 'may' }>, i: number): void {
    if (!e.ifNot) return;
    if (i >= 0 && e.effects.some((x) => 'what' in x && TARGETED_OBJECT.has(objectOf(x)?.quantifier ?? '') && objectOf(x)?.noun !== 'spell')) ownThat = (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : []));
    run(e.ifNot, false);
  }
  /**
   * An instruction that speaks of "it" after this item spoke of an object of its own: while it is carried out, that
   * object stands where the trigger's own stood (every part reads it there). Returns what puts the trigger's back.
   * Not for "that spell", nor when the words say what it is and only the trigger's object is one ("that land").
   */
  function aboutOwn(e: Effect): () => void {
    const own = ownThat;
    if (own === null || (context.iid === undefined && !context.iids?.length && eachPlayerNow === undefined)) return () => {};
    const specs = thatSpecs(e);
    if (!specs.length || specs.some((x) => x.noun === 'spell')) return () => {};
    if (Array.isArray(own)) {
      if (own.length === 1 && own[0] === context.iid) return () => {};
      const is = (x: string, spec: ObjectSpec) => fits(x, { quantifier: 'a', ...(spec.types ? { types: spec.types } : {}), ...(spec.anyTypes ? { anyTypes: spec.anyTypes } : {}), ...(spec.subtypes ? { subtypes: spec.subtypes } : {}), zone: zoneNow(x) as Zone }, me);
      if (context.iid && specs.some((x) => (x.types || x.anyTypes || x.subtypes) && e.kind !== 'if' && own.length && !own.some((o) => is(o, x)) && is(context.iid!, x))) return () => {};
    }
    const was = { iid: context.iid, iids: context.iids, lki: context.lki, lkis: context.lkis, left: context.left, returned: context.returned, costChosen: context.costChosen };
    const wasNone = ownIsNone, wasNothing = thatIsNothing, affected = lastAffected;
    const now = Array.isArray(own) ? own : [];
    for (const k of Object.keys(was) as (keyof typeof was)[]) delete context[k];
    if (now.length) context.iid = now[0];
    if (now.length > 1) context.iids = now;
    if (Array.isArray(own) && !own.length) { ownIsNone = true; thatIsNothing = true; lastAffected = []; }
    const empty = lastAffected;
    return () => {
      ownIsNone = wasNone;
      thatIsNothing = wasNothing;
      if (lastAffected === empty) lastAffected = affected;
      if (context.iid !== now[0]) return; // it chose something new: that is "it" now
      for (const k of Object.keys(was) as (keyof typeof was)[]) { if (was[k] === undefined) delete context[k]; else (context as Record<string, unknown>)[k] = was[k]; }
    };
  }

  function one(e: Effect, i: number): void {
    // A half-read ability: what "it" is was said by a part the engine can't do. Doing the rest to something else (its own
    // source, what set it off) would be a guess: that part is by hand too.
    if (thatUnread && !('effects' in e && e.kind !== 'delayed' && e.kind !== 'reflexive') && !('then' in e && e.kind === 'if') && SAYS_THAT.test(JSON.stringify(e))) return manual(effectWords(e) || e.kind.replace(/_/g, ' '));
    const outerKind = effectKind, outerEffect = effectNow, affectedBefore = lastAffected;
    effectKind = e.kind;
    effectNow = e;
    watch.effect?.(item, e);
    createdOk = e.kind === 'grant' || e.kind === 'pump' || e.kind === 'add_counters' || e.kind === 'rule' || (e.kind === 'attach' && e.to.quantifier === 'that');
    if (out.shuffles?.length && readsLibrary(e)) shuffleNow();
    const sacrificedBefore = sacrificedNow.length, itBefore = context.iid;
    const giveBack = aboutOwn(e);
    // "For each of them": inside the loop "it" is the one the loop is at.
    const outerOwn = ownThat; if (e.kind === 'for_each') ownThat = null;
    try { oneEffect(e, i); } finally { giveBack(); if (e.kind === 'for_each') ownThat = outerOwn; else { speaksOf(e, i, affectedBefore, sacrificedBefore); if (context.iid !== itBefore && ownThat === outerOwn) ownThat = null; /* a card it revealed or chose stands there now */ } effectKind = outerKind; effectNow = outerEffect; if (Array.isArray(lastAffected) && lastAffected !== affectedBefore && lastAffected.length) { if (!('effects' in e) && !('then' in e)) { thatIsNothing = false; thatUnread = false; } const cards = lastAffected.filter((x) => moved[x] && moved[x] !== 'battlefield' && moved[x] !== 'gone' && !table.cards[x]?.isToken); if (cards.length) lastCards = cards; } if (keepAffected) { lastAffected = keepAffected; keepAffected = null; } }
  }

  function oneEffect(e: Effect, i: number): void {
    switch (e.kind) {
      case 'draw':
      case 'mill': {
        const who = players(e.who, i);
        const all = howMany(e.amount, e);
        if (!who || all === null) return manual(`${e.kind} ${amountWords(e.amount)} (choose who / how many)`);
        const milled: string[] = [];
        for (const seat of who) {
          if (!hasCards(seat)) continue;
          const instead = e.kind === 'draw' && all > 0 ? ctx.drawInstead?.(seat) : null;
          if (instead) {
            // 121.2, 614.11a: card by card, so what comes next in this resolution finds the cards that are really there.
            let drew = 0;
            const draw = (k: number) => {
              out.tableEvents.push({ type: 'draw', seat, count: k, asked: true, ...drawnBy() });
              for (const iid of library[seat].slice(0, k)) { moved[iid] = 'hand'; drawnNow.add(iid); }
              library[seat] = library[seat].slice(k);
              drew += k;
            };
            for (let left = all; left > 0; left--) {
              const { q, means } = drawQuestion(instead, seat, seatName(seat), left);
              const so = [...drawnNow, ...foundNow].filter((x) => table.cards[x]?.owner === seat).map((x) => called(x)).filter(Boolean);
              const a = ask(so.length ? { ...q, drawn: so } : q);
              if (a === undefined) { draw(left); manual(`${instead.source}: replace the draws by hand if you want to`); break; }
              const way = typeof a === 'number' ? means[a] : 'draw';
              if (way === 'all') { draw(left); break; }
              if (typeof way !== 'number') { draw(1); continue; }
              const { until, rest: under } = instead.ways[way], got = revealTo(table, seat, library[seat], until);
              if (got.unsure) { manual(`${instead.source}: a revealed card can't be judged: reveal and put the cards by hand`); continue; }
              const away = got.revealed.filter((x) => x !== got.hit);
              const o = under === 'bottom_any_order' && away.length > 1 ? ask({ kind: 'dig', seat, cards: away, fit: [], min: 0, max: 0, to: 'none', rest: 'bottom_any_order', reveal: true, text: `${seatName(seat)}: order the rest for the bottom`, ask: askKey('orderBottom') }) : null;
              const said = o && typeof o === 'object' && 'away' in o ? o.away.filter((x) => away.includes(x)) : [];
              const order = under === 'bottom_random' ? ctx.shuffle?.(away) ?? away : [...said, ...away.filter((x) => !said.includes(x))];
              out.tableEvents.push(...insteadEvents(seat, got.revealed, got.hit, order, under === 'bottom_random' && away.length > 1));
              if (got.hit) { moved[got.hit] = 'hand'; foundNow.add(got.hit); }
              else say(`${instead.source}: ${seatName(seat)} revealed the whole library and found ${specWords(until).replace(/^an? /, 'no ')}`);
              library[seat] = [...library[seat].slice(got.revealed.length), ...order];
            }
            tally.cards_drawn_this_way += drew; tally.drawnBy[seat] = (tally.drawnBy[seat] ?? 0) + drew; didBy[seat] = drew > 0;
            continue;
          }
          if (e.kind === 'draw') { drawCards(seat, all); didBy[seat] = all > 0; continue; }
          milled.push(...millCards(seat, all).filter((x) => !table.cards[x]?.isToken));
        }
        // "… from among the cards milled this way": those cards are what this item acted on (608.2c).
        if (milled.length) lastAffected = milled;
        milledNow.push(...milled);
        return;
      }
      case 'discard': {
        const who = players(e.who, i);
        if (!who) return manual('discard (choose who)');
        for (const seat of who) {
          // 608.2c: in printed order. "Draw two cards, then discard two cards": the hand includes the
          // cards this item just drew (still on top of the library until its events are applied), never a spell on the stack (601.2a).
          const hand = cardsIn(seat, 'hand');
          const discardedNow = (ids: string[]) => { tally.discarded.push(...ids); tally.discardedBy[seat] = (tally.discardedBy[seat] ?? 0) + ids.length; didBy[seat] = ids.length > 0; if (who.length === 1) tally.did = ids.length > 0; /* 701.9a: nothing discarded = not done */ };
          if (e.amount === 'hand') { moveEach(hand, 'graveyard'); tally.cards_discarded_this_way += hand.length; discardedNow(hand); continue; }
          const n = howMany(e.amount);
          if (n === null) { manual(`discard ${amountWords(e.amount)}`); continue; }
          if (hand.length <= n) { moveEach(hand, 'graveyard'); tally.cards_discarded_this_way += hand.length; discardedNow(hand); continue; }
          if (e.random) {
            // 701.9b: at random. The engine has no dice: the table rolls for each card (which one of those left).
            const left = [...hand];
            const gone: string[] = [];
            let failed = false;
            for (let k = 0; k < n && left.length; k++) {
              const r = left.length === 1 ? 1 : ask({ kind: 'roll', seat, sides: left.length, text: `${seatName(seat)}: discard a card at random (1 of ${left.length})`, ask: askKey('discardRandom', { of: left.length }) });
              if (typeof r !== 'number') { failed = true; break; }
              gone.push(...left.splice(Math.min(left.length, Math.max(1, r)) - 1, 1));
            }
            if (failed) { manual(`${seatName(seat)} discards ${n} at random`); continue; }
            moveEach(gone, 'graveyard');
            tally.cards_discarded_this_way += gone.length;
            discardedNow(gone);
            continue;
          }
          const a = ask({ kind: 'choose_objects', seat, among: hand, min: n, max: n, gives: 'discard', text: `${seatName(seat)}: discard ${n === 1 ? 'a card' : `${n} cards`}`, ask: askKey(n === 1 ? 'discardCard' : 'discardCards', n === 1 ? undefined : { n }) });
          if (a === undefined) { manual(`${seatName(seat)} discards ${n}`); continue; }
          const picked = (a as string[]).filter((x) => hand.includes(x)).slice(0, n);
          moveEach(picked, 'graveyard');
          tally.cards_discarded_this_way += picked.length;
          discardedNow(picked);
        }
        return;
      }
      case 'gain_life':
      case 'lose_life': {
        const who = players(e.who, i);
        const n = howMany(e.amount, e);
        if (!who || n === null) return manual(`${e.kind.replace('_', ' ')} ${amountWords(e.amount)}`);
        for (const seat of who) life(seat, e.kind === 'gain_life' ? n : -n);
        return;
      }
      case 'damage': {
        // (Records write "to each creature and each opponent" as two damage effects in a row: still one event.)
        if (i <= 0 || item.effects[i - 1]?.kind !== 'damage') { damageBatch++; damageFrom = out.tableEvents.length; }
        cantPrevent = !!e.unpreventable;
        // 120.1: the source is this card, or the objects the card names ("each creature you control deals damage
        // equal to its power to …"): each deals its own amount ("its power" is that source's).
        if (e.source && e.source.quantifier !== 'this') {
          // (Both the source and what it damages targeted: the source is the second slot, `u`.)
          const sources = TARGETED_OBJECT.has(e.source.quantifier)
            ? (legal[typeof e.to === 'object' && TARGETED_OBJECT.has(e.to.quantifier) ? `u${i}` : `t${i}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : []))
            : objects(e.source, i);
          if (sources === null) return manual(`${describeSpec(e.source)} deals ${amountWords(e.amount)} damage — do it by hand`);
          // 608.2h, 113.7a: "that creature deals damage" after it left the battlefield: the damage is still dealt,
          // by the creature as it last existed there (its name, colours, keywords, power, controller).
          let was: ObjInfo | undefined;
          const it = e.source.quantifier === 'that' && !sources.length ? itNow() : undefined;
          const gone = it !== undefined && zoneNow(it) !== 'battlefield' ? it : undefined;
          if (gone !== undefined) {
            // As it left: what the turn remembers of it leaving; if this very item moved it, as it is on the table now.
            const left = ctx.memory?.turn === table.turn ? [...ctx.memory.events].reverse().find((ev) => ev.kind === 'leaves' && ev.obj.iid === gone) : undefined;
            was = leftHere[gone]?.info ?? (zoneOf(table, gone)?.zone === 'battlefield' ? (ctx.charsOf?.(gone) ?? objInfo(table, gone, { keywords: kw(gone) }) ?? undefined) : left?.kind === 'leaves' ? left.obj : undefined);
            if (!was) return manual(`${called(gone, 'the creature')} left the battlefield: it still deals ${amountWords(e.amount)} damage, as it last existed (608.2h) — do it by hand`);
          }
          const savedIid = context.iid;
          const savedLki = context.lki;
          for (const src of gone !== undefined ? [gone] : sources) {
            context.iid = src;
            // "Damage equal to its power": its power as it last existed.
            if (was && !context.lki) context.lki = lastKnown(was);
            const dealt = howMany(e.amount);
            if (dealt === null) { manual(`${src ? publicName(table, src, 'it') : 'it'} deals ${amountWords(e.amount)} damage — do it by hand`); continue; }
            let to: Target[] | null;
            if (typeof e.to === 'object') {
              const spec = e.to;
              const iids = TARGETED_OBJECT.has(spec.quantifier) ? (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : [])) : objects(spec, i);
              // "each other creature": other than the one dealing the damage.
              to = iids === null ? null : iids.filter((x) => !(/another|other/.test(spec.quantifier) || spec.notThat || spec.notThis) || x !== src).map((iid) => ({ iid }));
            } else if (e.to === 'any_target' || e.to === 'target_player_or_planeswalker') to = legal[`t${i}`] ?? [];
            else { context.iid = savedIid; const who = players(e.to, i); context.iid = src; to = who ? who.map((seat) => ({ seat })) : null; }
            if (to === null) { manual(`deal ${dealt} damage (choose to what)`); continue; }
            for (const t of to) damageTo(t, dealt, src, was);
          }
          context.iid = savedIid;
          if (was) { if (savedLki === undefined) delete context.lki; else context.lki = savedLki; }
          return;
        }
        const n = howMany(e.amount);
        if (n === null) return manual(`deal ${amountWords(e.amount)} damage`);
        let targets: Target[];
        if (typeof e.to === 'object' && e.to.orPlayer && TARGETED_OBJECT.has(e.to.quantifier)) {
          // A target that may be a player or an object: whichever was chosen (still there).
          targets = (legal[`t${i}`] ?? []).filter((t) => 'seat' in t || ('iid' in t && table.cards[t.iid] && zoneNow(t.iid) !== 'gone'));
        } else if (typeof e.to === 'object') {
          const iids = objects(e.to, i);
          if (iids === null) return manual(`deal ${n} damage (choose to what)`);
          targets = iids.map((iid) => ({ iid }));
        } else if (e.to === 'any_target' || e.to === 'target_player_or_planeswalker') targets = legal[`t${i}`] ?? [];
        else {
          const who = players(e.to, i);
          if (!who) return manual(`deal ${n} damage to ${e.to.replace(/_/g, ' ')}`);
          targets = who.map((seat) => ({ seat }));
        }
        if (e.divided) {
          // "Divided as you choose among …" (601.2d): each target at least 1.
          const shares = announcedShares(item, `t${i}`, targets) ?? divideAmong(n, targets.map((t) => ('seat' in t ? { id: `p${t.seat}`, label: seatName(t.seat) } : { id: (t as { iid: string }).iid, label: called((t as { iid: string }).iid, 'it') })), 'damage');
          if (shares === null) return manual(`deal ${n} damage divided among ${targets.length} — do it by hand`);
          targets.forEach((t, k) => { if (shares[k] > 0) damageTo(t, shares[k]); });
        } else for (const t of targets) damageTo(t, n);
        // "If a permanent dealt damage this way would die this turn, exile it instead" (614.6).
        if (e.exileIfWouldDie) for (const t of targets) if ('iid' in t && zoneNow(t.iid) === 'battlefield') out.overlayEvents.push({ type: 'effect', effect: { kind: 'exile_if_dies', iid: t.iid, until: 'end_of_turn', by: me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'destroy': {
        let iids = objects(e.what, i);
        if (iids === null) return manual('destroy (choose which)');
        // "Destroy one of them at random": a die everyone sees picks which (the table rolls; the engine has no dice).
        if (e.random && iids.length > 1) {
          const list = iids;
          const r = ask({ kind: 'roll', seat: me, sides: list.length, text: `${seatName(me)}: ${srcName} — roll to destroy one of ${list.length} at random: ${list.map((x, k) => `${k + 1} ${publicName(table, x)}`).join(', ')}`, ask: askKey('randomDestroy', { x: list.length, list: list.map((x, k) => `${k + 1} ${publicName(table, x)}`).join(', ') }, { src: srcName }) });
          if (typeof r !== 'number') return manual(`destroy one of ${list.map((x) => publicName(table, x)).join(', ')} at random`);
          const k = Math.min(list.length, Math.max(1, Math.floor(r))) - 1;
          out.tableEvents.push({ type: 'dice', seat: me, sides: list.length, result: k + 1, pick: true });
          out.manual.push(`${item.source.name}: rolled ${k + 1} of ${list.length} — the engine destroys ${publicName(table, list[k])}, picked at random`);
          iids = [list[k]];
        }
        if (!ctx.keywordsOf && iids.length > 1) return manual('destroy each matching permanent (check indestructible)');
        // 701.8: destroyed (regeneration may replace it, 701.15; "can't be regenerated" stops that).
        const dying = iids.filter((iid) => !kw(iid).includes('indestructible'));
        moveEach(dying, 'graveyard', undefined, { destroy: true, destroyBy: me, ...(e.noRegenerate ? { noRegen: true } : {}) });
        destroyedNow.push(...dying);
        tally.destroyed_this_way += dying.length;
        tally.did = dying.length > 0;
        return;
      }
      case 'sacrifice': {
        const who = players(e.who, i);
        if (!who) return manual('sacrifice (choose who)');
        for (const seat of who) {
          // "Sacrifice it / this": that object; otherwise the player chooses one of theirs.
          const keep = e.what.quantifier === 'this' || e.what.quantifier === 'that';
          // "Sacrifice another creature": the source isn't one of the choices. "Sacrifice any number of lands" /
          // "up to two creatures": from none to all (or that many), the player's choice (701.21a).
          const q = e.what.quantifier;
          const spec: ObjectSpec = { ...e.what, controller: 'you', quantifier: keep || q === 'another' || q === 'any_number' || q === 'up_to' ? q : 'a' };
          // "Sacrifices all creatures they control": every one of that player's, no choice (701.21a).
          const all = e.what.quantifier === 'each' || e.what.quantifier === 'another_each';
          const iids = all
            ? table.players.flatMap((p) => p.zones.battlefield).filter((iid) => zoneNow(iid) === 'battlefield' && !twins.has(iid) && controllerNow(iid) === seat && !(e.what.quantifier === 'another_each' && iid === item.source.iid) && fits(iid, { ...e.what, quantifier: 'a', controller: 'you' }, seat))
            : objects(spec, i, seat, 'sacrifice');
          if (iids === null) { manual(`${seatName(seat)} sacrifices ${describeSpec(e.what)}`); continue; }
          // Its controller as this item's own effects left it ("exchange control …, then sacrifice that creature").
          const mine = canGive(iids.filter((iid) => controllerNow(iid) === seat), seat);
          // 701.21a: "sacrifice it" by a player who no longer controls it (a blitzed creature someone took): nothing happens.
          if (keep) for (const iid of iids) if (!mine.includes(iid) && zoneNow(iid) === 'battlefield' && controllerNow(iid) !== seat) out.manual.push(`${publicName(table, iid)}: ${seatName(seat)} doesn't control it, so the engine doesn't sacrifice it (701.21a)`);
          // Marked as sacrificed (701.21), for "whenever you sacrifice …".
          moveEach(mine, 'graveyard', undefined, { sacrifice: true });
          sacrificedNow.push(...mine);
          tally.sacrificed_this_way += mine.length;
          tally.did = mine.length > 0;
          didBy[seat] = mine.length > 0;
        }
        return;
      }
      case 'sacrifice_rest': {
        // Each player chooses what they keep among their own (one choice per `keep`, each with its own
        // limits), all choosing before anything is sacrificed; then everything else of that kind goes at once.
        const who = players(e.who, i);
        if (!who) return manual('each player keeps some permanents and sacrifices the rest (choose who)');
        const gone: string[] = [];
        // 101.4b: each player knows what the ones before them keep, a permanent they had no choice about too.
        const before: NonNullable<AskData['others']> = [];
        for (const seat of who) {
          const mine = table.players.flatMap((p) => p.zones.battlefield).filter((iid) => zoneNow(iid) === 'battlefield' && !twins.has(iid) && controllerNow(iid) === seat && fits(iid, { ...e.among, quantifier: 'a', controller: 'you' }, seat));
          const kept = new Set<string>();
          for (const k of e.keep) {
            // (A permanent of two of the kinds may be chosen as either or both: an artifact creature as the artifact and the creature.)
            const among = mine.filter((iid) => fits(iid, { ...k, quantifier: 'a', controller: 'you' }, seat));
            if (!among.length) continue;
            const max = k.quantifier === 'any_number' ? among.length : typeof k.count === 'number' ? k.count : 1;
            const limit = k.totalPower ? (typeof k.totalPower.value === 'number' ? k.totalPower.value : amount(k.totalPower.value)) : undefined;
            if (limit === null) return manual(`${seatName(seat)} chooses what to keep, then sacrifices the rest`);
            const power = (iid: string) => statOf(charsNow(iid), 'power') ?? currentPT(table.cards[iid], table.defs[defIdOf(table.cards[iid])], ctx.overlay)?.power ?? 0;
            const total: ChoiceTotal | undefined = k.totalPower && limit !== undefined ? { stat: 'power', op: k.totalPower.op, value: limit, of: Object.fromEntries(among.map((x) => [x, power(x)])) } : undefined;
            const alreadyKept = (q: Ask): Ask => (kept.size ? askKey('alreadyKept', { ask: { said: [q], sep: '' }, names: [...kept].map((x) => publicName(table, x)).join(', ') }) : q);
            const words = `${seatName(seat)}: ${srcName} — keep ${k.quantifier === 'any_number' ? 'any number of' : max === 1 ? 'one' : `up to ${max}`} ${specWords({ ...k, quantifier: 'a', controller: undefined, totalPower: undefined }, max !== 1 || k.quantifier === 'any_number')}${k.totalPower && limit !== undefined ? ` with total power ${k.totalPower.op === '<=' ? `${limit} or less` : `${k.totalPower.op} ${limit}`}` : ''}; the rest are sacrificed${kept.size ? ` (already kept: ${[...kept].map((x) => publicName(table, x)).join(', ')})` : ''}`;
            // "Chooses an artifact, a creature, …": one of each kind they have must be kept; with no more than that many, nothing to choose.
            const must = k.quantifier === 'a' ? Math.min(max, among.length) : 0;
            const a = must && among.length <= max ? among : ask({ kind: 'choose_objects', seat, among, min: must, max, keep: true, ...(before.length ? { others: [...before] } : {}), ...(total ? { total } : {}), text: must && max === 1 ? words.replace(' keep one ', ' keep ') : words, ask: alreadyKept(askKey(limit !== undefined ? 'keepPower' : 'keep', { what: { en: (k.quantifier === 'any_number' ? 'any number of ' : max === 1 ? must ? '' : 'one ' : `up to ${max} `) + specWords({ ...k, quantifier: 'a', controller: undefined, totalPower: undefined }, max !== 1 || k.quantifier === 'any_number'), spec: { ...k, quantifier: k.quantifier === 'any_number' ? 'any_number' : must && max === 1 ? 'a' : 'up_to', controller: undefined, totalPower: undefined, count: max } }, ...(limit !== undefined ? { x: limit } : {}) }, { src: srcName })) });
            if (a === undefined) return manual(`${seatName(seat)} chooses what to keep, then sacrifices the rest`);
            let picked = [...new Set((a as string[]).filter((x) => among.includes(x)))].slice(0, max);
            for (const x of among) if (picked.length < must && !picked.includes(x)) picked.push(x);
            // 608.2d: a choice over the limit can't be made: refused, and the question stays.
            if (total && picked.length) checkTotal(picked, total);
            picked.forEach((x) => kept.add(x));
          }
          const lose = mine.filter((iid) => !kept.has(iid) && !ctx.rules?.cantSacrifice(iid, me));
          gone.push(...lose);
          if (mine.length) before.push({ who: seatName(seat), chose: [...kept].map((x) => publicName(table, x)) });
          didBy[seat] = lose.length > 0;
        }
        moveEach(gone, 'graveyard', undefined, { sacrifice: true });
        tally.sacrificed_this_way += gone.length;
        return;
      }
      case 'exile':
      case 'bounce': {
        // A whole graveyard: "exile target player's graveyard", "exile all graveyards".
        if (e.kind === 'exile' && e.what.noun === 'graveyard') {
          const seats = e.what.owner === 'target_player' ? (legal[`p${i}`] ?? []).flatMap((t) => ('seat' in t ? [t.seat] : []))
            : e.what.quantifier === 'each' ? live : e.what.owner === 'you' ? [me] : null;
          if (!seats) return manual('exile a graveyard (choose whose)');
          for (const seat of seats.filter(hasCards)) moveEach(cardsIn(seat, 'graveyard'), 'exile');
          return;
        }

        // "Exile target spell": it leaves the stack without being countered (so "can't be countered" doesn't help),
        // and its card goes to exile, linked to this source like any card it exiles. A copy just ceases to exist.
        // "Return target spell to its owner's hand" / "put target spell on top of its owner's library" the same way (it
        // isn't countered either). "Target spell or nonland permanent": the stack targets here, the permanents below.
        if ((e.kind === 'bounce' || !e.until) && TARGETED_OBJECT.has(e.what.quantifier) && (STACK_NOUNS.has(e.what.noun ?? '') || stackAlts(e.what).length > 0)) {
          const goes: ZoneId = e.kind === 'exile' ? 'exile' : e.to === 'hand' ? 'hand' : 'library';
          const spot = e.kind === 'bounce' && e.to !== 'hand' ? (e.to === 'library_top' ? 'top' as const : 'bottom' as const) : undefined;
          let any = false;
          for (const t of legal[`t${i}`] ?? []) {
            if (!('stackId' in t)) continue;
            const it = ctx.stackItems?.find((x) => x.id === t.stackId);
            if (!it) continue;
            any = true;
            // 702.34a: a spell cast with flashback is exiled instead of going anywhere else.
            const to: ZoneId = it.kind === 'spell' && !it.copy && exiledAnywhere(it.cast) ? 'exile' : goes, where = to === goes ? spot : undefined;
            if (to !== goes) say(`${it.source.name} is exiled instead of ${goes === 'hand' ? "returning to its owner's hand" : "going to its owner's library"} (${offStackRule(it.cast)})`);
            out.stackEvents.push({ type: 'counter', id: t.stackId, by: me, exiled: true, with: item.source.name, ...(to !== 'exile' ? { reason: to === 'hand' ? "returned to its owner's hand" : "put into its owner's library" } : {}) });
            // 707.10a: a copy of a spell just ceases to exist; the card of a real spell goes where the effect says.
            const card = it.kind === 'spell' && !it.copy ? it.source.iid : null;
            if (card && table.cards[card] && zoneNow(card) !== 'battlefield') {
              // (A spell's card waits in the zone it was cast from: cast from the hand, it is already there.)
              // (A commander's owner may put it into the command zone instead, 903.9b: moved, so that it is asked.)
              if (!(to === 'hand' && zoneNow(card) === 'hand') || table.cards[card].commander) out.tableEvents.push({ type: 'move', seat: table.cards[card].owner, iids: [card], to, ...(where ? { where } : {}), resolved: true });
              // (The table log shows no move then: said, so everyone sees the spell went back.)
              else say(`${it.source.name} leaves the stack and returns to ${seatName(table.cards[card].owner)}'s hand`);
              moved[card] = to;
              offStack();
              if (to === 'exile' && !exiledNow.includes(card)) exiledNow.push(card);
              lastAffected = [card];
            }
          }
          if (any) tally.did = true;
          if (!(legal[`t${i}`] ?? []).some((t) => 'iid' in t)) return;
        }
        const iids = objects(e.what, i);
        if (iids === null) return manual(`${e.kind} (choose which)`);
        if (e.kind === 'exile' && e.until) {
          // "Exile … until this leaves the battlefield" (610.3) / "until the next end step": comes back then.
          // 610.3b: if the source already left before this resolved (even if it is back: a new object, 400.7), nothing is exiled at all.
          if (e.until === 'source_leaves' && item.source.iid && !sourceOnBattlefield()) return;
          // The same for "until target enchantment leaves": gone, or no legal target any more, and nothing is exiled.
          const watched = typeof e.until === 'object' ? (legal[`u${i}`] ?? []).flatMap((t) => ('iid' in t && zoneNow(t.iid) === 'battlefield' ? [t.iid] : []))[0] : undefined;
          if (typeof e.until === 'object' && !watched) return;
          moveEach(iids, 'exile');
          // Nothing exiled: nothing to return later (another player's card, exiled just before, comes back by its own).
          if (!iids.length) { tally.did = false; return; }
          // 610.3: it comes back to the zone it was in (a card exiled from a hand returns to its owner's hand).
          const fromZone = e.what.zone && e.what.zone !== 'battlefield' ? e.what.zone : 'battlefield';
          const back: Effect[] = [fromZone === 'battlefield' ? { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' } : { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: fromZone as Zone }];
          if (e.until === 'source_leaves' || watched) {
            registerDelayed({ on: 'leaves', what: { quantifier: 'this' } }, back, i);
            // 610.3: the return is a second one-shot effect right after the event, not a triggered ability.
            const made = out.overlayEvents[out.overlayEvents.length - 1];
            if (made?.type === 'delayed_add') { made.delayed.atOnce = true; if (watched) { made.delayed.exiledBy = made.delayed.source; made.delayed.source = watched; delete made.delayed.sourceLeft; } }
          }
          else registerDelayed({ on: 'step', step: 'end', whose: 'next' }, back, i);
          return;
        }
        tally.did = iids.length > 0;
        if (e.kind === 'exile') { tally.exiled_this_way = (tally.exiled_this_way ?? 0) + iids.length; exiledSo.push(...iids); moveEach(iids, 'exile', undefined, e.faceDown ? { faceDown: true } : {}); }
        else if (e.to === 'hand') moveEach(iids, 'hand');
        else moveEach(arranged(iids, e.to === 'library_top'), 'library', e.to === 'library_top' ? 'top' : 'bottom');
        return;
      }
      case 'turn_face_up': {
        // "Then turn it face up" (Yarus returning a dead face-down creature; "turn target face-down creature face up").
        const iids = objects(e.what, i);
        if (iids === null) return manual('turn it face up');
        for (const iid of iids) {
          if (!table.cards[iid]?.faceDown && moved[iid] !== 'battlefield') continue;
          const stopped = table.cards[iid].faceDown ? ctx.rules?.cantTurnFaceUp?.(iid) : null;
          if (stopped) { say(`The face-down permanent can't be turned face up (${stopped})`); continue; }
          // 701.40g, 701.58g: an instant or sorcery card that would turn face up is revealed and stays face down (nothing "turned face up").
          const real = table.defs[table.cards[iid].defId];
          if (table.cards[iid].faceDown && /\b(Instant|Sorcery)\b/.test(cardFront(real).typeLine.split(' — ')[0])) { manual(`the face-down card is revealed: ${real.name}. An instant or sorcery card stays face down (701.40g): the engine left it so`); continue; }
          out.tableEvents.push({ type: 'flip', seat: controllerNow(iid), iid, faceDown: false });
          (out.gameEvents ??= []).push({ kind: 'turned_face_up', obj: { ...objInfo(table, iid)!, faceDown: false } });
        }
        return;
      }
      case 'tap':
      case 'untap': {
        const iids = objects(e.what, i);
        if (iids === null) return manual(`${e.kind} (choose which)`);
        if (iids.length) out.tableEvents.push({ type: 'tap', seat: me, iids, tapped: e.kind === 'tap' });
        // 701.26a: only an untapped permanent can be tapped; "tap two" was done only when two were (603.12).
        // (122.1d: with a stun counter it didn't untap.)
        const really = (x: string) => (nowBoard()?.table.cards[x] ? !!nowBoard()!.table.cards[x].tapped : tappedNow(x)) === (e.kind === 'tap');
        tally.did = iids.filter((x) => !!table.cards[x]?.tapped !== (e.kind === 'tap') && really(x)).length >= (['a', 'chosen', 'another'].includes(e.what.quantifier) && typeof e.what.count === 'number' ? Math.max(1, e.what.count) : 1);
        return;
      }
      case 'add_counters': {
        const n = howMany(e.amount);
        if (typeof e.what === 'string') {
          const who = players(e.what, i);
          if (!who || n === null) return manual(`give ${amountWords(e.amount)} ${e.counter} counter(s)`);
          // 122.1: poison is the table's own; energy, experience and the like are kept by kind.
          for (const seat of who) out.tableEvents.push(e.counter === 'poison' ? { type: 'poison', seat, delta: n, ...(n > 0 ? { by: me } : {}) } : { type: 'player_counter', seat, kind: e.counter, delta: n, ...(n > 0 ? { by: me } : {}) });
          return;
        }
        const iids = objects(e.what, i);
        // "Put X counters on target creature, where X is that creature's power": each target's own number.
        const perTarget = iids !== null && TARGETED_OBJECT.has(e.what.quantifier) && typeof e.amount === 'object' && 'stat' in e.amount && 'of' in e.amount && e.amount.of.quantifier === 'that' && e.amount.of.noun !== 'permanent';
        // "Exile target artifact. Put X counters on target creature, where X is THAT PERMANENT's mana value": what the effect
        // before this one acted on, as it last was on the battlefield (608.2h); 0 when it was an illegal target.
        if (iids !== null && i > 0 && typeof e.amount === 'object' && 'stat' in e.amount && 'of' in e.amount && e.amount.of.quantifier === 'that' && e.amount.of.noun === 'permanent') {
          const was = (legal[`t${i - 1}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : []))[0];
          const k = was ? statOf(charsNow(was) ?? objInfo(table, was), e.amount.stat) ?? 0 : 0;
          if (k > 0) for (const iid of iids) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.counter, delta: k });
          return;
        }
        if (perTarget) {
          const saved = context.iid;
          for (const iid of iids!) {
            context.iid = iid;
            const k = howMany(e.amount);
            if (k === null) manual(`put ${amountWords(e.amount)} ${e.counter} counter(s)`);
            else if (k > 0) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.counter, delta: k });
          }
          context.iid = saved;
          return;
        }
        if (iids === null || n === null) return manual(`put ${amountWords(e.amount)} ${e.counter} counter(s)`);
        if (e.distribute) {
          // "Distribute N counters among …" (601.2d): each one chosen gets at least one; how they're split is its controller's choice.
          const shares = announcedShares(item, `t${i}`, iids.map((iid) => ({ iid }))) ?? divideAmong(n, iids.map((iid) => ({ id: iid, label: called(iid, 'it') })), `${e.counter} counters`);
          if (shares === null) return manual(`distribute ${n} ${e.counter} counters among ${iids.length} — do it by hand`);
          iids.forEach((iid, k) => { if (shares[k] > 0) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.counter, delta: shares[k] }); });
          return;
        }
        for (const iid of iids) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.counter, delta: n });
        // "Put a counter on each creature you control. Those creatures gain flying …": "those" are the ones that got counters.
        if (iids.length && !TARGETED_OBJECT.has(e.what.quantifier) && e.what.quantifier !== 'this' && e.what.quantifier !== 'that') lastAffected = iids;
        return;
      }
      case 'attach': {
        // An Aura attached to a player (303.4): remembered on the Aura as its player.
        if (e.player) {
          const who = players(e.player, i);
          const src = sourceOnBattlefield();
          if (who?.length === 1 && src) out.tableEvents.push({ type: 'choose', seat: me, iid: src, key: 'player', value: String(who[0]) });
          return;
        }
        // ("Choose a Dwarf you control. Attach any number of Equipment to it": with none chosen there is nothing to attach to, so nothing is asked.)
        if (e.to.quantifier === 'that' && !e.to.exiledWith && !TARGETED_OBJECT.has(e.what.quantifier) && objects(e.to, i)?.length === 0) return;
        // 701.3a: attach the source (or what `what` names) to the target, if it's still legal.
        const what = e.what.quantifier === 'this' ? (item.source.iid && !sourceReplaced ? [item.source.iid] : []) : objects(e.what, i);
        const to = TARGETED_OBJECT.has(e.to.quantifier) ? (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : [])) : objects(e.to, i);
        if (!what || !to) return manual('attach it by hand');
        const dest = to[0];
        for (const iid of what) {
          if (!dest || !table.cards[iid] || zoneOf(table, iid)?.zone !== 'battlefield') continue;
          if (dest === iid) continue; // 701.3c: it can't be attached to itself
          out.tableEvents.push({ type: 'attach', seat: me, iid, to: dest });
        }
        return;
      }
      case 'create_token': {
        const who = players(e.who, i);
        const n = howMany(e.amount);
        if (who && n !== null && e.token.copyOf) {
          if (n <= 0) return; // no copies at all
          // "a token that's a copy of …" (707.2): the token is that card, from wherever it is now (it may have died).
          const q = e.token.copyOf.quantifier;
          const attached = srcHost();
          const from = q === 'this' ? [item.source.iid] : q === 'that' ? [itNow()]
            : q === 'equipped' || q === 'enchanted' ? [attached]
            : TARGETED_OBJECT.has(q) ? (legal[`t${i}`] ?? []).map((t) => ('iid' in t ? t.iid : null)) : [null];
          const src = from.filter((x): x is string => !!x && !!copiable(x));
          // 608.2c, 707.2: a copy of a token this resolution made a moment ago (not on the table yet): the same token again.
          const justMade = src.length || e.token.attacking ? [] : madeSoFar.filter((m) => from.includes(m.iid));
          if (justMade.length) {
            for (const m of justMade) for (const seat of who) { mintTokens(seat, m.def, n, !!e.token.tapped); if (e.token.exceptions && Object.keys(e.token.exceptions).length) (out.copies ??= []).push({ defId: m.def.id, seat, exceptions: e.token.exceptions }); }
            if (e.token.except && !e.token.exceptions) manual(`token copy "except ${e.token.except}": apply that by hand`);
            return;
          }
          // "A copy of it" about this card when it has moved on since (back in a hand or library it is a new object,
          // 400.7): the copy uses its copiable values as it last existed (707.2, 608.2h), the printed card's.
          if (!src.length && q === 'this' && !e.token.attacking && item.kind !== 'spell' && item.source.oracleId && !item.copy) {
            const was = Object.values(table.defs).find((d) => d.oracleId === item.source.oracleId && d.name === item.source.name);
            if (was) {
              for (const seat of who) {
                out.tableEvents.push({ type: 'token_create', seat, def: was, count: n, ...(e.token.tapped ? { tapped: true } : {}) });
                if (e.token.exceptions && Object.keys(e.token.exceptions).length) (out.copies ??= []).push({ defId: was.id, seat, exceptions: e.token.exceptions });
                lastAffected = '@created';
              }
              if (e.token.except && !e.token.exceptions) manual(`token copy "except ${e.token.except}": apply that by hand`);
              return;
            }
          }
          if (!src.length) return manual(`create ${n} token copies of ${describeSpec(e.token.copyOf)}`);
          // The ids the copies will get (game/core mints them in order), for "it gains haste" right after (707.2: the token, not its original).
          const madeBefore = out.tableEvents.reduce((k, ev) => k + (ev.type === 'token_create' ? Math.max(1, ev.count) : ev.type === 'copy' ? 1 : 0), 0);
          const madeIds: string[] = [];
          for (const iid of src) {
            const card = cardNow(iid)!, from = copiable(iid)!, left = !!wasOf(iid)?.was;
            // 707.2 / 708.2: a copy of a face-down permanent copies what it is while face down: a 2/2 creature with
            // no name, types or abilities. Never the hidden card (nobody learns what it is from the copy).
            const hiddenNow = from.down && (left || zoneNow(iid) === 'battlefield');
            const def = hiddenNow ? customTokenDef({ name: 'Face-down creature', power: '2', toughness: '2', colors: [], typeLine: `Token ${from.line ?? 'Creature'}` }) : from.down ? table.defs[defIdOf(card)] : from.def;
            const exceptions: CopyExceptions = mergeCopyExceptions(hiddenNow ? undefined : from.exceptions, e.token.exceptions);
            for (const seat of who) {
              // 707.8: a copy of a transformed permanent copies the face that's up (the table's own copy keeps the face).
              if (!hiddenNow && !left && card.faceIndex !== 0 && zoneNow(iid) === 'battlefield' && zoneOf(table, iid)?.zone === 'battlefield' && !e.token.tapped) for (let k = 0; k < n; k++) out.tableEvents.push({ type: 'copy', seat, iid });
              else
              out.tableEvents.push({ type: 'token_create', seat, def, count: n, ...(e.token.tapped ? { tapped: true } : {}), ...(!hiddenNow && left && from.face ? { faceIndex: from.face } : {}) });
              if (Object.keys(exceptions).length) (out.copies ??= []).push({ defId: def.id, seat, exceptions });
              lastAffected = '@created';
              for (let k = 0; k < n; k++) madeIds.push(`c${table0.nextIid + madeBefore + madeIds.length}`);
            }
          }
          createdNow = madeIds;
          copiedTarget = TARGETED_OBJECT.has(q);
          if (e.token.except && !e.token.exceptions) manual(`token copy "except ${e.token.except}": apply that by hand`);
          if (e.token.attacking) for (const iid of src) for (const seat of who) tokensEnterAttacking(copiable(iid)!.def.id, seat, e.token.attackTarget, 'copy', n ?? 1);
          return;
        }
        // "an X/1 … where X is the number of oil counters on this" (Urabrask's Forge): the size counted now.
        const size = e.token.sizeAmount !== undefined ? amount(e.token.sizeAmount) : undefined;
        if (!who || n === null || e.token.copyOf || size === null) return manual(`create ${amountWords(e.amount)} ${e.token.name} token(s)${size === null && e.token.sizeAmount !== undefined ? ` (its power and toughness: ${amountWords(e.token.sizeAmount)})` : ''}`);
        // Treasure, Food, Clue… (111.10): the engine knows their abilities.
        const pre = !e.token.power && predefinedTokenDef(e.token.name);
        if (pre) {
          for (const seat of who) { mintTokens(seat, pre, n, !!e.token.tapped); if (e.token.attacking) tokensEnterAttacking(pre.id, seat, e.token.attackTarget, e.token.name, n); }
          return;
        }
        const sized = (v: string | undefined) => (v === 'X' && size !== undefined ? String(size) : v ?? null);
        const def = customTokenDef({
          name: e.token.name,
          power: sized(e.token.power),
          toughness: sized(e.token.toughness),
          ...(e.token.abilities?.length ? { abilities: e.token.abilities } : {}),
          colors: (e.token.colors ?? []).map((c) => ({ white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' })[c] ?? '').filter(Boolean),
          // 111.4: card types before the dash, subtypes after it; the name is not a subtype.
          typeLine: tokenTypeLine(e.token),
          ...(e.token.keywords?.length ? { keywords: e.token.keywords } : {}),
        });
        // (Counted before the tokens exist: "X, the creatures you control" doesn't count the token itself.)
        const withCounters = (e.token.counters ?? []).map((c) => amount(c.amount));
        for (const seat of who) {
          const eventsBefore = out.tableEvents.length;
          const made = mintTokens(seat, def, n, !!e.token.tapped);
          // "… with X +1/+1 counters on it": part of how it's created (111.4), on each token.
          for (const [ci, c] of (e.token.counters ?? []).entries()) {
            const k = withCounters[ci];
            if (k === null) manual(`the ${e.token.name} token${n > 1 ? 's' : ''} get${n > 1 ? '' : 's'} ${amountWords(c.amount)} ${c.counter} counters`);
            else if (k > 0) for (const iid of made) out.tableEvents.push({ type: 'counter', seat, iid, kind: c.counter, delta: k });
          }
          if (e.token.attacking) tokensEnterAttacking(def.id, seat, e.token.attackTarget, e.token.name, n);
        }
        return;
      }
      case 'counter_spell': {
        // "Counter that spell or ability" on a trigger: the one its event was about, if it is still on the stack (it has no target).
        const thatOne = context.stackId ?? (context.castIid ? ctx.stackItems?.find((x) => x.kind === 'spell' && !x.copy && x.source.iid === context.castIid)?.id : undefined);
        const those: Target[] = e.what.quantifier === 'that' ? (thatOne && ctx.stackItems?.some((x) => x.id === thatOne) ? [{ stackId: thatOne }] : []) : legal[`t${i}`] ?? [];
        for (const t of those) {
          if (!('stackId' in t)) continue;
          // 101.2: a spell that can't be countered stays on the stack.
          const safe = ctx.rules?.uncounterable(t.stackId);
          if (safe) { out.manual.push(`${ctx.stackItems?.find((x) => x.id === t.stackId)?.source.name ?? 'That spell'} can't be countered (${safe}): it stays on the stack`); continue; }
          out.stackEvents.push({ type: 'counter', id: t.stackId, by: me, with: item.source.name });
          tally.did = true;
          // A countered ability (701.5): its source, for "that permanent" after it.
          const gone = ctx.stackItems?.find((x) => x.id === t.stackId);
          if (gone && gone.kind !== 'spell' && gone.source.iid && zoneNow(gone.source.iid) === 'battlefield') counteredSources = [...counteredSources, gone.source.iid];
          // 701.6a, 608.2c: the countered spell's card goes to its owner's graveyard now, before the instructions after this one (a
          // card drawn, a creature returned from that graveyard). A copy just ceases to exist (707.10a).
          const card = gone?.kind === 'spell' && !gone.copy ? gone.source.iid : null, to: ZoneId = gone && ctx.exiledOffStack?.(gone) ? 'exile' : 'graveyard';
          if (card && table.cards[card] && zoneNow(card) !== to && zoneNow(card) !== 'battlefield') {
            out.tableEvents.push({ type: 'move', seat: table.cards[card].owner, iids: [card], to, resolved: true });
            moved[card] = to;
          }
        }
        return;
      }
      case 'pump': {
        const iids = objects(e.what, i);
        const p = amount(e.power), t = amount(e.toughness);
        if (iids === null || p === null || t === null) {
          return manual(`${amountWords(e.power)}/${amountWords(e.toughness)} ${e.duration.replace(/_/g, ' ')}`);
        }
        // 611.2c: an "each" pump affects only what's there now; one overlay entry per object.
        for (const iid of iids) out.overlayEvents.push({ type: 'pump', iid, power: p, toughness: t, until: e.duration, by: me, turn: table.turn, source: item.source.name });
        return;
      }
      case 'double': {
        // 701.10e: doubling the counters on a permanent puts that many more on it: as many as are there then, so
        // counters this resolution put just before count as the doublers left them (rules/engine/replace.ts, `double`).
        if (e.what === 'counters' && typeof e.of !== 'string') {
          const iids = objects(e.of, i);
          if (iids === null || !e.counter) return manual(`double the ${e.counter ?? ''} counters`);
          for (const iid of iids) { const n = countersNow(iid, e.counter); if (n > 0) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.counter, delta: n, double: true }); }
          return;
        }
        // 701.10d-e: doubling a creature's power gives it +X/+0, X its power (as it is now); the same for toughness.
        if (e.what !== 'power' && e.what !== 'power_and_toughness') return manual(`double ${e.what.replace(/_/g, ' ')}`);
        const iids = typeof e.of === 'string' ? null : objects(e.of, i);
        if (iids === null || !ctx.charsOf) return manual(`double ${e.what.replace(/_/g, ' and ')}`);
        for (const iid of iids) {
          const ch = charsNow(iid);
          if (ch?.power === undefined) continue;
          const p = ch.power, t = e.what === 'power_and_toughness' ? ch.toughness ?? 0 : 0;
          if (p || t) out.overlayEvents.push({ type: 'pump', iid, power: p, toughness: t, until: e.duration ?? 'end_of_turn', by: me, turn: table.turn, source: item.source.name });
        }
        return;
      }
      case 'grant': {
        // 702.62a: "exile it with two time counters on it; it gains suspend": the exiled card remembers it (its triggers: engine/keywordAbilities.ts).
        if (e.keywords.includes('suspend')) {
          const cards = (objects({ ...e.what, zone: 'exile' }, i) ?? []).filter((x) => table.cards[x] && !table.cards[x].isToken);
          for (const x of cards) out.tableEvents.push({ type: 'choose', seat: table.cards[x].owner, iid: x, key: 'suspend', value: '1' });
          if (cards.length) return;
        }
        const iids = objects(e.what, i);
        if (iids === null || e.keywordCost) return manual(`gains ${e.keywords.join(', ') || 'an ability'} ${e.duration.replace(/_/g, ' ')}`);
        // "It gains …" that found nothing while this item's own target is still there: said, never dropped silently.
        if (!iids.length && e.what.quantifier === 'that' && !(e.what.notThis && legalTargets().includes(item.source.iid ?? '')) && legalTargets().some((x) => zoneNow(x) === 'battlefield')) return manual(`gains ${e.keywords.join(', ') || 'an ability'} ${e.duration.replace(/_/g, ' ')} (the engine can't tell which permanent "it" is)`);
        // "Protection from the color of your choice" / "from the chosen color": the colour chosen as this resolves.
        const CHOICE = /the (?:chosen )?(color|colour|creature type|card type)(?: of your choice)?$/i;
        const keywords: string[] = [];
        for (const k of e.keywords) {
          const m = CHOICE.exec(k);
          if (!m || !/\b(chosen|of your choice)\b/i.test(k)) { keywords.push(k); continue; }
          const key = m[1].toLowerCase().replace('colour', 'color').replace(' ', '_');
          let value = chosenNow[key];
          if (value === undefined) {
            const options = choiceOptions(table, key, me);
            const a = options.length ? ask({ kind: 'choose_option', seat: me, options, text: `${seatName(me)}: ${srcName} — choose a ${m[1].toLowerCase()}`, ask: askKey(`choose_${key}`, undefined, { src: srcName }), optionAsks: key === 'color' ? options.map(colourAsk) : undefined }) : undefined;
            if (typeof a === 'number' && options[a]) { value = options[a]; chosenNow[key] = value; }
          }
          if (value === undefined) { manual(`gains ${k} ${e.duration.replace(/_/g, ' ')}: choose it and apply it by hand`); continue; }
          keywords.push(k.replace(CHOICE, value));
        }
        if (!keywords.length && e.keywords.length && !e.abilities?.length) return;
        // 400.7a: "that spell gains haste": the trigger is about a spell still on the stack: the effect is kept for the permanent it becomes.
        // (`castIid`: "whenever you cast a … spell, it gains …" names its spell so.)
        const itsSpell = context.iid ?? context.castIid;
        const onStack = !iids.length && e.what.quantifier === 'that' && itsSpell ? ctx.stackItems?.find((x) => x.kind === 'spell' && x.source.iid === itsSpell && (context.stackId ? x.id === context.stackId : !x.copy)) : undefined;
        if (onStack && itsSpell && zoneNow(itsSpell) !== 'battlefield') { out.overlayEvents.push({ type: 'effect', effect: { kind: 'grant', iid: itsSpell, keywords, ...(e.abilities?.length ? { abilities: e.abilities } : {}), until: e.duration, by: me, turn: table.turn, source: item.source.iid, spell: true } }); return; }
        // Quoted abilities ("gains 'Whenever this attacks, …'") come with it for the same time (613.1f).
        for (const iid of iids) out.overlayEvents.push({ type: 'effect', effect: { kind: 'grant', iid, keywords, ...(e.abilities?.length ? { abilities: e.abilities } : {}), ...(e.remove ? { remove: e.remove } : {}), ...(e.removeAll ? { removeAll: true } : {}), ...(e.whileCounter ? { whileCounter: e.whileCounter } : {}), until: e.duration, by: me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'becomes': {
        const iids = objects(e.what, i);
        const p = e.power === undefined ? undefined : amount(e.power), t = e.toughness === undefined ? undefined : amount(e.toughness);
        if (iids === null || p === null || t === null) return manual(`becomes … ${e.duration.replace(/_/g, ' ')}`);
        if (e.copyOf) {
          // 707.2: it becomes a copy of that object: its copiable values, with this effect's own "except" (707.9).
          const q = e.copyOf.quantifier;
          const from = TARGETED_OBJECT.has(q) && !TARGETED_OBJECT.has(e.what.quantifier) ? (legal[`t${i}`] ?? []).flatMap((x) => ('iid' in x ? [x.iid] : []))
            : q === 'that' && thatUnchosen(i) ? []
            : q === 'that' ? (Array.isArray(lastAffected) && lastAffected.length ? lastAffected.slice(0, 1) : context.iid ? [context.iid] : firstTargetIid() ? [firstTargetIid()!] : [])
            : objects(e.copyOf, i, me, 'copy');
          if (from === null) return manual(`becomes a copy of ${describeSpec(e.copyOf)}`);
          const src = from.find((x) => copiable(x));
          if (!src) return;
          // 707.2 / 708.2: of a face-down permanent, the nameless 2/2 it is; 707.8: of a double-faced one, the face that is up.
          // (Of one that left, what it was as it did, 608.2h.)
          const what = copiable(src)!;
          if (what.line) manual(`the copy is ${what.line} too: the face-down permanent is that (707.2, 708.2a)`);
          const defId = what.def.id;
          const upFace = !what.down && what.def.faces?.length ? { face: what.face } : {};
          for (const iid of iids) {
            if (zoneNow(iid) !== 'battlefield' || !table.cards[iid]) continue;
            out.tableEvents.push({ type: 'become_copy', seat: me, iid, of: defId, ...upFace });
            // The copied object's own exceptions come along (707.3), then this effect's.
            const ex: CopyExceptions = mergeCopyExceptions(what.exceptions, e.exceptions);
            out.overlayEvents.push({ type: 'copy_exceptions', iid, exceptions: Object.keys(ex).length ? ex : null });
            // A copy for a while: when the time is over it is what it was (the engine turns it back).
            if (e.duration !== 'permanent') out.overlayEvents.push({ type: 'effect', effect: { kind: 'copy', iid, was: table.cards[iid].copyOf ?? null, wasExceptions: ctx.overlay?.copyExceptions?.[iid] ?? null, until: e.duration, by: me, turn: table.turn, source: item.source.iid } });
          }
          if (e.except && !e.exceptions) manual(`a copy "except ${e.except}": apply that by hand`);
          return;
        }
        if (e.exceptions || e.except) return manual(`becomes … ${e.duration.replace(/_/g, ' ')}`);
        // "Becomes the creature type of your choice" / "the chosen type": what this item or its source chose.
        let setSubtypes = Array.isArray(e.setSubtypes) ? e.setSubtypes : undefined;
        if (e.setSubtypes === 'chosen_type') {
          let type = chosenNow.creature_type;
          if (type === undefined) {
            const options = choiceOptions(table, 'creature_type', me);
            const a = options.length ? ask({ kind: 'choose_option', seat: me, options, text: `${seatName(me)}: ${srcName} — choose a creature type`, ask: askKey('creatureType', { card: srcName }) }) : undefined;
            if (typeof a === 'number' && options[a]) { type = options[a]; chosenNow.creature_type = type; }
          }
          if (type === undefined) return manual('becomes the creature type of your choice: choose it and apply it by hand');
          setSubtypes = [type];
        }
        for (const iid of iids) {
          out.overlayEvents.push({ type: 'effect', effect: {
            kind: 'becomes', iid, until: e.duration, by: me, turn: table.turn, source: item.source.iid, ...(e.whileCounter ? { whileCounter: e.whileCounter } : {}),
            // "Return it face down. It's a Forest land": that is what the face-down permanent is (708.2), until it is turned face up.
            ...(e.duration === 'permanent' && e.setTypes && out.tableEvents.some((x) => x.type === 'move' && x.to === 'battlefield' && x.faceDown && x.iids.includes(iid)) ? { whileFaceDown: true as const } : {}),
            ...(p !== undefined ? { power: p } : {}), ...(t !== undefined ? { toughness: t } : {}),
            ...(e.addTypes ? { addTypes: e.addTypes } : {}), ...(e.setTypes ? { setTypes: e.setTypes } : {}), ...(e.addSubtypes ? { addSubtypes: e.addSubtypes } : {}),
            ...(e.colors ? { colors: e.colors } : {}), ...(e.keywords ? { keywords: e.keywords } : {}), ...(e.loseAbilities ? { loseAbilities: true } : {}),
            ...(setSubtypes ? { setSubtypes } : {}), ...(e.setSupertypes ? { setSupertypes: e.setSupertypes } : {}), ...(e.addColors ? { addColors: e.addColors } : {}),
            ...(e.name ? { name: e.name } : {}), ...(e.abilities?.length ? { abilities: e.abilities } : {}),
          } });
        }
        return;
      }
      case 'gain_control': {
        const iids = objects(e.what, i);
        if (iids === null) return manual(`gain control ${e.duration.replace(/_/g, ' ')}`);
        for (const iid of iids) { out.overlayEvents.push({ type: 'effect', effect: { kind: 'control', iid, controller: me, until: e.duration, by: me, turn: table.turn, source: item.source.iid } }); controlNow[iid] = me; }
        // "Gain control of a creature of your choice. Tap it": "it" is the one just chosen (608.2c).
        if (iids.length && !TARGETED_OBJECT.has(e.what.quantifier) && e.what.quantifier !== 'this' && e.what.quantifier !== 'that') { lastAffected = iids; if (iids.length === 1) { context.iid = iids[0]; delete context.iids; } }
        return;
      }
      case 'prevent_damage': {
        if (e.next) {
          // 615.6-7: "The next time a source of your choice would deal damage to you this turn, prevent that
          // damage": a shield for one event, from the source chosen as this resolves (609.7a).
          const tos = typeof e.to === 'string' ? players(e.to, i) : null;
          if (!tos) return manual('prevent the next damage (to whom?)');
          let fromIid: string | undefined;
          if (e.from && TARGETED_OBJECT.has(e.from.quantifier)) fromIid = (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : []))[0];
          else if (e.from) {
            // 609.7a: a permanent, a spell on the stack, what an ability there came from, or a commander face up in the command zone.
            const onField = table.players.flatMap((p) => p.zones.battlefield).filter((x) => zoneNow(x) === 'battlefield');
            const others = (ctx.stackItems ?? []).filter((it) => it.id !== item.id && it.source.iid && !onField.includes(it.source.iid));
            const among = [...others.map((it) => it.id), ...onField, ...table.players.flatMap((p) => p.zones.command).filter((x) => table.cards[x]?.commander && !table.cards[x].faceDown && !others.some((it) => it.source.iid === x))];
            const a = ask({ kind: 'choose_objects', seat: me, among, min: 1, max: 1, text: `${seatName(me)}: ${srcName} — choose a source: the next damage it would deal ${tos.length === 1 && tos[0] === me ? 'to you ' : ''}this turn is prevented${e.then?.length ? `. Then: ${effectsWords(e.then)}.` : ''}`, ask: afterwards(askKey(tos.length === 1 && tos[0] === me ? 'preventSourceYou' : 'preventSource', undefined, { src: srcName }), e.then) });
            if (a === undefined) return manual('choose a source; the next damage it would deal is prevented');
            const pick = (a as string[]).find((x) => among.includes(x)) ?? among[0];
            fromIid = others.find((it) => it.id === pick)?.source.iid ?? pick;
          }
          // "… deals that much damage to that source's controller": the one follow-up the engine does itself.
          const back = e.then?.length === 1 && e.then[0].kind === 'damage' && e.then[0].to === 'its_controller' && typeof e.then[0].amount === 'object' && 'ref' in e.then[0].amount && e.then[0].amount.ref === 'damage_prevented';
          if (e.then?.length && !back) manual('when that damage is prevented, do what the card says next by hand');
          for (const seat of tos) out.overlayEvents.push({ type: 'effect', effect: { kind: 'prevent', iid: '', until: e.duration, by: me, turn: table.turn, source: item.source.iid, amount: 'all', toSeat: seat, once: true, ...(fromIid ? { fromIid } : {}), ...(back ? { reflect: item.source.name } : {}), ...(e.combatOnly ? { combatOnly: true } : {}), ...(e.noncombatOnly ? { noncombatOnly: true } : {}) } });
          return;
        }
        // 615: a shield for a while. "All": every such damage; a number: the next N, used up as it prevents (615.7).
        const amount = e.amount === 'all' ? 'all' as const : amount_(e.amount);
        if (amount === null) return manual('prevent damage (how much?)');
        const base = {
          until: e.duration, by: me, turn: table.turn, source: item.source.iid, sourceName: item.source.name, amount,
          ...(e.combatOnly ? { combatOnly: true } : {}), ...(e.noncombatOnly ? { noncombatOnly: true } : {}),
          // "For each 1 damage prevented this way, …" (615.5): done each time it prevents.
          ...(e.then?.length ? { then: e.then } : {}),
        };
        // The sources it stops: a target, "that creature" / this, or a description ("creatures you don't control").
        // (One target per shield: with a target on both ends the engine can't tell them apart.)
        if (e.from && TARGETED_OBJECT.has(e.from.quantifier) && e.to && typeof e.to === 'object' && TARGETED_OBJECT.has(e.to.quantifier)) return manual('prevent that damage (from one target to another)');
        let from: ({ fromIid: string } | { fromSpec: ObjectSpec } | Record<string, never>)[] = [{}];
        if (e.from && TARGETED_OBJECT.has(e.from.quantifier)) from = (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t ? [{ fromIid: t.iid }] : []));
        else if (e.from && (e.from.quantifier === 'that' || e.from.quantifier === 'this')) { const o = objects(e.from, i); if (o === null) return manual('prevent damage (from what?)'); from = o.map((x) => ({ fromIid: x })); }
        else if (e.from) from = [{ fromSpec: e.from }];
        let tos: ({ toSeat: SeatId } | { toIid: string } | Record<string, never>)[] = [{}];
        if (typeof e.to === 'string') { const w = players(e.to, i); if (!w) return manual('prevent damage (to whom?)'); tos = w.map((x) => ({ toSeat: x })); }
        else if (e.to) { const o = objects(e.to, i); if (o === null) return manual('prevent damage (to what?)'); tos = o.map((x) => ({ toIid: x })); }
        for (const f of from) for (const to of tos) out.overlayEvents.push({ type: 'effect', effect: { kind: 'prevent', iid: '', ...base, ...to, ...f } });
        return;
      }
      case 'shuffle': {
        // "Shuffle it into its owner's library" (Green Sun's Zenith), "shuffle your graveyard into your library".
        const who = players(e.who, i);
        if (!who) return manual('shuffle (whose library?)');
        const into: string[] = [];
        if (e.what) {
          const objs = e.what.quantifier === 'this' ? (item.source.iid && !sourceReplaced ? [item.source.iid] : []) : objects(e.what, i);
          if (objs === null) return manual(`shuffle ${describeSpec(e.what)} into the library`);
          // 400.7: "shuffle this card into your library from your graveyard" finds it only there (not once it was exiled in response).
          const fromZone = e.what.quantifier === 'this' ? e.what.zone : undefined;
          into.push(...objs.filter((x) => table.cards[x] && (!fromZone || zoneNow(x) === fromZone)));
        }
        for (const seat of who) for (const z of e.zones ?? []) into.push(...cardsIn(seat, z as 'hand'));
        // (It goes to no place in it: the log says it is shuffled in, not that it was ever on top.)
        if (into.length) { const from = out.tableEvents.length; moveEach(into, 'library'); for (const ev of out.tableEvents.slice(from)) if (ev.type === 'move' && ev.to === 'library') ev.shuffled = true; }
        for (const seat of new Set([...who, ...into.map((x) => table.cards[x].owner)])) (out.shuffles ??= []).push({ seat });
        return;
      }
      case 'search_library': {
        const who = searching !== null ? [searching] : players(e.who, i);
        if (!who?.length) return manual('search a library (whose?)');
        // "Each player searches their library": one after another in turn order (101.4), each asked their own question.
        if (who.length > 1) {
          let any = false;
          for (const s of who) { searching = s; one(e, i); any = tally.did || any; }
          searching = null;
          tally.did = any;
          return;
        }
        const seat = who[0];
        const limit = ctx.rules?.search(seat) ?? null;
        // "That player may search their library …, then shuffle" (608.2d): not searching is a choice of its own, with no
        // shuffle, unlike a search that finds nothing (701.23b). Not asked again inside a "you may" that player said yes to.
        if (e.optional && mayBy !== seat && !(item.optional && seat === me)) {
          if (limit && limit.top <= 0 && !e.alsoFrom?.length) { out.manual.push(`${seatName(seat)} can't search libraries (${limit.source})`); tally.did = false; return; }
          const does: Effect[] = [{ ...e, optional: undefined }], to = { actor: e.who, you: seatName(me), known: knownAmounts, that: thatNow() };
          const yes = ask({ kind: 'may', seat, text: `${seatName(seat)}: ${srcName} — ${effectsWords(does, to)}?`, ask: askKey('may', { do: doing(does, to), more: { said: [] } }, { src: srcName }) });
          if (yes === undefined) return manual(`${seatName(seat)} may search for ${describeSpec(e.what)}`);
          if (!yes) { tally.did = false; return; }
        }
        // "Any number of …" (Protean Hulk): no count of its own; the limit is the total, if any (asked below).
        // (Told as "each", all of them: the same, since cards with a stated quality need never be found, 701.23b.)
        const anyNumber = e.what.quantifier === 'any_number' || (e.what.quantifier === 'each' && e.countAmount === undefined && typeof e.what.count !== 'number');
        let n = e.countAmount !== undefined ? amount(e.countAmount) : typeof e.what.count === 'number' ? e.what.count : 1;
        if (n === null) return manual(`search for ${describeSpec(e.what)}`);
        const tmv = e.what.totalManaValue;
        const tmvLimit = tmv ? amount(tmv.value) : undefined;
        if (tmvLimit === null) return manual(`search for ${describeSpec(e.what)} with total mana value ${tmv!.op} ${amountWords(tmv!.value)}`);
        // "with mana value X or less" (Green Sun's Zenith): X is the number chosen as it was cast.
        const st = e.what.stat && typeof e.what.stat.value !== 'number' ? amount(e.what.stat.value) : undefined;
        // "Search your library and/or graveyard" (Finale of Devastation): the other zones' cards are offered too.
        // "And/or": which of them is the player's choice (608.2d); a library that isn't searched isn't shuffled.
        // (701.23a: each of those zones is searched or not; the library alone is a choice too.)
        let ofLibrary = true, alsoFrom = e.alsoFrom ?? [];
        if (e.alsoFrom?.length) {
          const others = e.alsoFrom.join(' and '), also = { all: e.alsoFrom.map((z) => word(`from_${z}`)) };
          const where = ask({ kind: 'choose_option', seat, options: [`Library and ${others}`, `Only the ${others} (no shuffle)`, 'Only the library'], text: `${seatName(seat)}: ${srcName} — search where?`, ask: askKey('searchWhere', undefined, { src: srcName }), optionAsks: [askKey('opt.searchBoth', { also }), askKey('opt.searchOnly', { also }), askKey('opt.searchLibrary')] });
          if (where === undefined) return manual(`search your library and/or ${e.alsoFrom.join(' and/or ')} for ${describeSpec(e.what)}`);
          ofLibrary = where !== 1;
          if (where === 2) alsoFrom = [];
        }
        const zonesToSearch = [...(ofLibrary ? ['library'] : []), ...alsoFrom] as ZoneId[];
        const all = searchCandidates(table, seat, st !== undefined && st !== null && e.what.stat ? { ...e.what, stat: { ...e.what.stat, value: st } } : e.what, zonesToSearch, (ctx.charsOf as { everyType?: Set<string> } | undefined)?.everyType);
        // Cards an earlier part of this item already took aren't there any more.
        // "Searches the top four cards instead" / "can't search libraries": only those cards of the library can be found.
        const topCards = limit ? new Set((zonesOf(seat).library ?? []).slice(0, limit.top)) : null;
        if (limit && ofLibrary) out.manual.push(limit.top > 0 ? `${seatName(seat)} searches only the top ${limit.top} cards of the library (${limit.source})` : `${seatName(seat)} can't search libraries (${limit.source})`);
        const still = (x: string) => zonesToSearch.includes(zoneNow(x) as ZoneId) && (zoneNow(x) !== 'library' || !topCards || topCards.has(x));
        // "With total mana value 6 or less": a card that alone is over the limit can never be one of them (not offered).
        const canFit = (x: string) => !tmv || tmvLimit === undefined || !(tmv.op === '<=' || tmv.op === '<') || (() => { const mv = objInfo(table, x)?.manaValue; return mv === undefined || (tmv.op === '<=' ? mv <= tmvLimit : mv < tmvLimit); })();
        const c = { fit: all.fit.filter(still).filter(canFit), unsure: all.unsure.filter(still).filter(canFit) };
        const to = e.to === 'library_top' ? 'library' : e.to;
        if (anyNumber) n = c.fit.length + c.unsure.length;
        // 701.23d: a search for simply "a card" / "three cards" (no stated quality) must find that many, or as many as there are.
        const must = !e.upTo && !anyNumber && (e.what.noun ?? 'card') === 'card' && Object.keys(e.what).every((k) => ['quantifier', 'count', 'noun', 'zone', 'owner', 'controller'].includes(k)) ? Math.min(n, c.fit.length + c.unsure.length) : 0;
        const total = tmv && tmvLimit !== undefined ? choiceTotal([...c.fit, ...c.unsure], tmv.op, tmvLimit) : undefined;
        const distinct: ChoiceDistinct | undefined = e.what.differentNames ? { by: 'name', of: Object.fromEntries([...c.fit, ...c.unsure].map((x) => [x, called(x) || x])) } : e.what.differentManaValues ? { by: 'mana_value', of: Object.fromEntries([...c.fit, ...c.unsure].map((x) => [x, String(objInfo(table, x)?.manaValue ?? x)])) } : undefined;
        // What is looked for, with its limits as numbers ("with mana value 4", Birthing Pod: 1 plus the sacrificed creature's), and where it goes.
        const looked = knownAmounts(st !== undefined && st !== null && e.what.stat ? { ...e.what, stat: { ...e.what.stat, value: st } } : e.what);
        const count = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);
        const searchText = anyNumber ? `any number of ${cardWords(looked, true)}` : n > 1 ? `${must === n ? '' : 'up to '}${count} ${cardWords(looked, true)}` : e.upTo ? `up to one ${cardWords(looked).replace(/^an? /, '')}` : cardWords(looked);
        const goes = (z: string | undefined, tapped?: boolean) => (z === 'battlefield' ? `onto the battlefield${tapped ? ' tapped' : ''}` : z === 'library_top' || z === 'library' ? 'on top of the library' : z === 'exile' ? 'into exile' : `into your ${z}`);
        const landUp = !!e.orTo && e.to === 'hand' && e.orTo.to === 'battlefield' && !!e.orTo.tapped && e.orTo.what.types?.join() === 'land';
        const dest = e.orTo ? ` (${cardWords({ ...e.orTo.what, quantifier: 'a', noun: 'card' })} goes ${goes(e.orTo.to, e.orTo.tapped)}, any other ${goes(e.to, e.tapped)})` : e.restTo ? ` (the first one goes ${goes(e.to, e.tapped)}, the rest ${goes(e.restTo)})` : ` and put ${n > 1 || anyNumber ? 'them' : 'it'} ${goes(e.to, e.tapped)}`;
        // "Searches the top four cards instead": told in the question, before they choose.
        const told = limit && ofLibrary ? (limit.top > 0 ? `only the top ${limit.top} cards of the library are searched (${limit.source})` : `libraries can't be searched (${limit.source})`) : '';
        // "Up to that many" with none (Scapeshift after sacrificing no land): still a search (and the shuffle), nothing to find or ask.
        const a = n <= 0 && !anyNumber ? [] : ask({ kind: 'search', seat, among: [...c.fit, ...c.unsure], unsure: c.unsure, max: n, ...(must > 0 ? { min: must } : {}), to: e.to, ...(e.restTo ? { restTo: e.restTo } : {}), ...(total ? { total } : {}), ...(distinct ? { distinct } : {}), text: `${seatName(seat)}: ${srcName} — search your ${alsoFrom.length ? `${ofLibrary ? 'library and/or ' : ''}${alsoFrom.join(' and/or ')}` : 'library'} for ${searchText}${total ? ` with ${totalWords(total)}` : ''}${dest}${told ? ` (${told})` : ''}`,
          ask: total || (e.orTo && !landUp) || e.restTo && e.restTo !== 'hand' ? undefined : askKey(!ofLibrary ? 'searchOnly' : alsoFrom.length ? 'searchAlso' : 'search', {
            ...(alsoFrom.length ? { also: { all: alsoFrom.map((z) => word(`from_${z}`)) } } : {}),
            what: { en: searchText, spec: { ...looked, quantifier: anyNumber ? 'any_number' : must < n && (n > 1 || e.upTo) ? 'up_to' : 'a', count: anyNumber ? undefined : n, noun: looked.noun === 'permanent' || !looked.noun ? 'card' : looked.noun, zone: undefined, controller: undefined, owner: undefined, countAmount: undefined, totalManaValue: undefined } },
            goes: { said: [askKey(landUp ? 'goes_landUp' : `goes_${e.restTo ? 'split' : n > 1 || anyNumber ? 'many' : 'one'}_${e.to}${e.tapped ? '_tapped' : ''}`)], sep: '' },
          }, { src: srcName, ...(told ? { told } : {}) }) });
        if (a === undefined) return manual(`search your library for ${describeSpec(e.what)} → ${e.to.replace('_', ' ')}${e.tapped ? ' tapped' : ''}${e.shuffle ? ', then shuffle' : ''}`);
        const picked = (a as string[]).filter((iid) => c.fit.includes(iid) || c.unsure.includes(iid)).slice(0, n);
        if (total) checkTotal(picked, total);
        // "That each have different names": two with the same name can't both be found (608.2d): refused, and the question stays.
        const same = distinct ? sameTwice(picked, distinct) : null;
        if (same) throw new Error(`${item.source.name}: they must all have different ${distinct!.by === 'name' ? 'names' : 'mana values'}, and two of those are ${same}`);
        const found = picked.map((iid, k) => {
          // "Put it onto the battlefield tapped if it's a land card. Otherwise, into your hand": where it goes depends on what was found.
          if (e.orTo && fits(iid, { ...e.orTo.what, quantifier: 'a', noun: undefined, zone: 'library' }, seat)) return { iid, to: e.orTo.to as ZoneId, ...(e.orTo.tapped && e.orTo.to === 'battlefield' ? { tapped: true } : {}) };
          const dest = (k > 0 && e.restTo ? e.restTo : to) as ZoneId;
          return { iid, to: dest, ...(dest === 'battlefield' && e.tapped && !(k > 0 && e.restTo) ? { tapped: true } : {}) };
        });
        // "then shuffle and put the card on top": it stays in the library and goes on top after the shuffle.
        const onTop = e.to === 'library_top' ? picked : [];
        // Found outside the library (a graveyard): an ordinary move; the library search is its own event.
        const elsewhere = found.filter((f) => zoneNow(f.iid) !== 'library');
        const inLibrary = found.filter((f) => !elsewhere.includes(f));
        // (A card that goes on top after the shuffle was found too: it is in the event, staying in the library, so
        // the line never says "found nothing" and a revealed card is named to everyone, 701.20a.)
        if (ofLibrary) out.tableEvents.push({ type: 'search_library', seat, found: inLibrary, ...(e.reveal ? { reveal: true } : {}) });
        // 701.19: that player searched their library ("whenever an opponent searches their library").
        if (ofLibrary && (!limit || limit.top > 0)) (out.gameEvents ??= []).push({ kind: 'searched', seat });
        for (const f of elsewhere) {
          out.tableEvents.push({ type: 'move', seat, iids: [f.iid], to: f.to, ...(f.to === 'battlefield' ? { put: true } : {}) });
          if ('tapped' in f && f.tapped) out.tableEvents.push({ type: 'tap', seat, iids: [f.iid], tapped: true, enters: true });
        }
        for (const f of found) if (!onTop.includes(f.iid)) moved[f.iid] = f.to;
        if (found.length) lastAffected = found.map((f) => f.iid);
        // "Search … If you do, …": whether a card was found.
        tally.did = found.length > 0;
        if (ofLibrary && e.shuffle !== false) (out.shuffles ??= []).push({ seat, ...(onTop.length ? { thenTop: onTop } : {}) });
        return;
      }
      case 'return_from_graveyard': {
        if (e.to !== 'battlefield' && e.to !== 'hand' && e.to !== 'library' && e.to !== 'exile') return manual(`return ${describeSpec(e.what)} to ${e.to}`);
        const iids = objects({ ...e.what, zone: e.what.zone ?? 'graveyard' }, i, me, 'return');
        if (iids === null) return manual(`return ${describeSpec(e.what)} from a graveyard to ${e.to}`);
        if (e.to === 'battlefield') toBattlefield(iids, e, i);
        else moveEach(iids, e.to as ZoneId);
        tally.did = iids.length > 0;
        return;
      }
      case 'move': {
        // "Put a land card from your hand onto the battlefield", "return it from exile", "put it on the bottom".
        // "Return it to the battlefield" with no zone named: from wherever that card is now (a graveyard or exile).
        const thatNow = e.what.quantifier === 'that' && !e.from && !e.what.zone ? zoneNow(context.iid ?? (!firstTargetIid() && Array.isArray(lastAffected) ? lastAffected[0] : undefined) ?? '') : undefined;
        // (400.7: a card that has since moved on — a commander its owner put into the command zone — isn't "it" any more.)
        const from = e.from ?? e.what.zone ?? (thatNow && thatNow !== 'battlefield' && thatNow !== 'gone' && !(e.nthFromTop && thatNow !== 'graveyard' && thatNow !== 'exile') ? (thatNow as Zone) : undefined);
        const to = e.to === 'library_top' || e.to === 'library_bottom' ? 'library' : e.to;
        // 603.7c, 400.7: "return it to the battlefield" when it is there already (another such trigger returned it):
        // that permanent is a new object, not the card this is about; nothing happens to it.
        if (thatNow === 'battlefield' && to === 'battlefield') { if (e.optional) tally.did = false; return; }
        // 401.4: several cards put on top together: their owner chooses the order, by the order they are picked in (said in the question).
        orderPicked = false;
        pickOrder = e.nthFromTop || effectAfter?.kind === 'shuffle' ? null : e.to === 'library_bottom' ? 'bottom' : e.to === 'library_top' ? (typeof e.what.count === 'number' && e.what.count > 1 ? 'said' : 'top') : null;
        const iids = objects({ ...e.what, ...(from ? { zone: from } : {}) }, i, me, e.to === 'library_top' && typeof e.what.count === 'number' && e.what.count > 1 ? 'put back on top of the library (the last one you pick ends on top):' : e.to === 'library_bottom' ? 'put on the bottom of the library' : e.to === 'library_top' ? 'put on top of the library' : to === 'hand' ? 'put into the hand' : to === 'battlefield' ? `put onto the battlefield${e.tapped ? ' tapped' : ''}${e.attacking ? `${e.tapped ? ' and' : ''} attacking` : ''}` : `put into ${String(to)}`, !!e.optional);
        pickOrder = null;
        if (iids === null) return manual(`move ${describeSpec(e.what)} to ${e.to.replace(/_/g, ' ')}`);
        // "You may put it onto the battlefield": "it" is no choice among cards, so the "may" itself is asked (608.2d).
        if (e.optional && e.what.quantifier === 'that' && iids.length) {
          const what = iids.map((x) => (zoneNow(x) === 'library' && x !== revealedTop ? 'that card' : called(x, 'that card'))).join(', ');
          const where = to === 'battlefield' ? `onto the battlefield${e.tapped ? ' tapped' : ''}` : e.to === 'library_bottom' ? 'on the bottom of the library' : e.to === 'library_top' ? 'on top of the library' : `into ${to === 'hand' ? 'the hand' : to === 'graveyard' ? 'the graveyard' : String(to)}`;
          const a = ask({ kind: 'may', seat: me, text: `${seatName(me)}: ${srcName} — put ${what} ${where}?`, ask: askKey('may', { do: { en: `put ${what} ${where}`, effects: [{ kind: 'move', what: { quantifier: 'that' }, to: e.to, ...(e.tapped ? { tapped: true } : {}) } as Effect], it: what, itFor: 1 } }, { src: srcName }) });
          if (a === undefined) return manual(`${seatName(me)} may put ${what} ${where}`);
          if (!a) { tally.did = false; return; }
        }
        // "You may put …. If you do, …": whether a card was actually moved.
        if (e.optional) tally.did = iids.length > 0;
        // "Put them into the graveyard, then deal that much damage": "that much" is how many cards were moved
        // (608.2c), when the event that set this off gave no number of its own.
        // (Also "put any number of cards from your hand on the bottom, then draw that many plus one".)
        if (context.amount === undefined && (e.what.quantifier === 'each' || e.what.quantifier === 'any_number' || e.what.quantifier === 'up_to')) context.amount = iids.length;
        // 401.4: several cards that go there at once without having been picked in order: their owner says the order.
        if ((e.to === 'library_top' || e.to === 'library_bottom') && !e.nthFromTop && !orderPicked) iids.splice(0, iids.length, ...arranged(iids, e.to === 'library_top'));
        if (to === 'battlefield') toBattlefield(iids, e, i);
        else if (to === 'library' && e.nthFromTop && e.nthFromTop > 1) {
          // "Third from the top": on top, then the cards that were above it go back on top in their order
          // (a library with fewer cards than that: it ends up on the bottom).
          for (const iid of iids) {
            const seat = table.cards[iid].owner;
            const above = library[seat].filter((x) => x !== iid).slice(0, e.nthFromTop - 1);
            const from = out.tableEvents.length;
            moveEach([iid], 'library', 'top');
            for (const ev of out.tableEvents.slice(from)) if (ev.type === 'move' && ev.to === 'library' && above.length) ev.under = above.length;
            library[seat] = [...above, iid, ...library[seat].filter((x) => x !== iid && !above.includes(x))];
          }
        }
        else if (to === 'library') moveEach(iids, 'library', e.to === 'library_bottom' ? 'bottom' : 'top');
        else moveEach(iids, to as ZoneId);
        tally.did = iids.length > 0;
        return;
      }
      case 'scry':
      case 'surveil': {
        const who = players(e.who, i);
        const n = howMany(e.amount);
        if (!who || who.length !== 1 || n === null) return manual(`${e.kind} ${amountWords(e.amount)}`);
        const seat = who[0];
        const cards = library[seat].slice(0, n);
        if (!cards.length) return;
        const away = e.kind === 'scry' ? 'bottom' : 'graveyard';
        const a = ask({ kind: 'order_library', seat, cards, away, text: `${seatName(seat)}: ${e.kind} ${n}`, ask: askKey(e.kind, { n }) });
        if (a === undefined) return manual(`${e.kind} ${n}`);
        const { top, away: gone } = a as { top: string[]; away: string[] };
        if (gone.length) {
          out.tableEvents.push(away === 'bottom'
            ? { type: 'move', seat, iids: gone, to: 'library', where: 'bottom' }
            : { type: 'move', seat, iids: gone, to: 'graveyard' });
          if (away === 'graveyard') for (const x of gone) moved[x] = 'graveyard';
        }
        if (top.length) out.tableEvents.push({ type: 'move', seat, iids: top, to: 'library', where: 'top', kept: { by: e.kind, of: cards.length } });
        library[seat] = [...top, ...library[seat].slice(n), ...(away === 'bottom' ? gone : [])];
        return;
      }
      case 'pay': {
        // (Paying as the whole of a "you may pay …" is asked and taken by the "may", below.)
        const who = players(e.who, i);
        const costs = e.costs;
        if (!who) return manual(costSentence(costs, amount));
        for (const seat of who) {
          // A mandatory loss written as a payment ("pays 2 life"): simply done.
          if (costs.every((c) => c.kind === 'pay_life')) { payRest(costs, seat); continue; }
          const words = costSentence(costs, amount);
          const r = payment(seat, costs, { costs: words, text: `${seatName(seat)}: ${srcName} — ${words}?`, ask: askKey('may', { do: costsParam(words, costs, amount) }, { src: srcName }) });
          if (r === undefined) { manual(words); continue; }
          tally.did = r;
          didBy[seat] = r;
        }
        return;
      }
      case 'unless_pays': {
        const who = players(e.who, i);
        const words = costSentence(e.costs, amount);
        if (!who) return manual(`unless ${e.who.replace(/_/g, ' ')} ${words}`);
        // 800.4f: the one player who would pay has left the game: the cost is not paid, so the effect happens.
        if (!who.length && (e.who === 'that_player' || e.who === 'defending_player') && context.player !== undefined && table.players[context.player]?.lost) { tally.did = false; run(e.effects, false); return; }
        // "Each opponent … unless they pay": each decides in turn order (101.4); the effect happens for
        // each one who doesn't ("that player" inside it is that one).
        const savedPlayer = context.player;
        for (const seat of who) {
          // "Counter it unless its controller pays" (ward, 702.21a; "counter target spell unless …", 118.12a): the question says what is at stake, by name.
          const counters = e.effects.length === 1 && e.effects[0].kind === 'counter_spell' ? e.effects[0] : undefined;
          const atStake = !counters ? [] : counters.what.quantifier === 'that' ? [context.stackId] : (legal[`t${i}`] ?? []).flatMap((t) => ('stackId' in t ? [t.stackId] : []));
          const stake = atStake.length === 1 ? ctx.stackItems?.find((x) => x.id === atStake[0]) : undefined;
          const energy = e.costs.some(isEnergy) ? ` (you have ${energyNow(seat)} {E})` : '';
          const mana = e.costs.some((c) => c.kind === 'mana' || c.kind === 'mana_amount');
          // ("If not: return Lab Bear to its owner's hand": the one card "it" is, by name, when everyone sees it.)
          const about = e.effects.length === 1 && objectOf(e.effects[0])?.quantifier === 'that' ? objects({ ...objectOf(e.effects[0])!, zone: objectOf(e.effects[0])!.zone ?? (e.effects[0].kind === 'return_from_graveyard' ? 'graveyard' : undefined) }, i) : null;
          const itIs = about?.length === 1 && about[0] !== item.source.iid && ['battlefield', 'graveyard', 'exile'].includes(zoneNow(about[0]) ?? '') && !table.cards[about[0]]?.faceDown ? publicName(table, about[0]) : undefined;
          const otherwise = stake ? '' : effectsFor(e.effects, seat, e.who, itIs ? (w) => w.replace(/\bit\b/, itIs) : undefined);
          const buys: PayBuys = stake ? { pay: false, words: `${stake.source.name} is countered`, say: { do: 'countered', name: stake.source.name } } : { pay: false, words: otherwise, data: buysData(e.effects, seat, e.who, otherwise, itIs), ...(sayOf(e.effects, seat) ? { say: sayOf(e.effects, seat) } : {}) };
          const paid = payment(seat, e.costs, {
            costs: words.startsWith('pay ') && !(stake && !mana) ? words.slice(4) : words, buys, ...(stake && ctx.rules?.uncounterable(stake.id) ? { never: true } : {}),
            text: stake ? `${seatName(seat)}: ${srcName} — ${words}, or ${stake.source.name} is countered` : `${seatName(seat)}: ${srcName} — ${words}? If not: ${otherwise}${energy}`,
            ask: stake ? askKey('payOrCountered', { cost: costsParam(words, e.costs, amount), spell: stake.source.name }, { src: srcName })
              : askKey(energy ? 'payElseEnergy' : 'payElse', { cost: costsParam(words, e.costs, amount), else: buysData(e.effects, seat, e.who, otherwise, itIs), have: energy ? energyNow(seat) : 0 }, { src: srcName }),
          });
          if (paid === undefined) { manual(`unless ${seatName(seat)} ${words.replace(/^(\w+)/, (m) => (/(s|sh|ch|x)$/.test(m) ? `${m}es` : `${m}s`))}`); continue; }
          tally.did = paid;
          didBy[seat] = paid;
          if (who.length > 1) context.player = seat;
          if (!paid) run(e.effects, false);
        }
        context.player = savedPlayer;
        return;
      }
      case 'may': {
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual(`${e.who.replace(/_/g, ' ')} may …`);
        // "Do this only once each turn": remembered for the turn, per ability of this object.
        const once = e.oncePerTurn ? onceKey('may', ctx.overlay, item.source.iid ?? item.source.name, item.ability ? `${item.ability.face}:${item.ability.index}` : 'x', seqOf(wasOf(item.source.iid))) : null;
        if (once && ctx.memory?.turn === table.turn && (ctx.memory.seen[once] ?? 0) > 0) { tally.did = false; return; }
        if (once && !ctx.memory && !ctx.overlay) return manual('may (once each turn: check whether it was used)');
        // "You may cast it without paying its mana cost. If you don't, …": casting is the one thing decided, asked once, by the
        // cast itself, and only when the card can be cast at all (a land or too great a mana value: not cast, 608.2d).
        if (e.effects.length === 1 && e.effects[0].kind === 'cast_free' && !e.ifDo && !once) {
          const casts = out.casts?.length ?? 0, byHand = out.manual.length;
          run(e.effects, false);
          tally.did = (out.casts?.length ?? 0) > casts;
          if (!tally.did && out.manual.length === byHand) ifNot(e, i);
          // 601.2c: chosen to be cast, but it has no legal target: it isn't cast, so "if you don't, put it into your hand" applies.
          const instead = e.ifNot?.length === 1 ? e.ifNot[0] : null;
          if (tally.did && instead?.kind === 'move' && instead.to === 'hand' && instead.what.quantifier === 'that') for (const c of (out.casts ?? []).slice(casts)) c.otherwise ??= 'hand';
          return;
        }
        // 608.2d: an impossible option can't be chosen: nothing to discard, nothing to sacrifice. Not asked; "if you don't" applies.
        const first = e.effects[0];
        // (Nor one of several things, when none of them can be done: "you may sacrifice an artifact or discard a card".)
        if (first && cantDo(e.effects, who[0], i)) {
          if ('what' in first && typeof first.what === 'object' && first.what?.zone === 'hand' && !handsOf(first.what, who[0]).length && impossible(first, who[0], i)) say(`${item.source.name}: that hand is empty, so there is nothing to choose`);
          tally.did = false; ifNot(e, i); return;
        }
        // "Put it on the bottom?": "it" named when it is one card everyone may see (revealed by this item, or in a public
        // zone); every number the engine knows now said as a number ("mana value less than 5").
        const thatEff = e.effects.find((x) => objectOf(x)?.quantifier === 'that');
        const thatSpec = thatEff ? { ...objectOf(thatEff)!, zone: objectOf(thatEff)!.zone ?? ((thatEff as { from?: Zone }).from) } : null;
        const thatOne = thatSpec ? (() => { const r = objects(thatSpec, i); return r && r.length === 1 ? r[0] : null; })() : null;
        const shownNow = thatOne && (out.tableEvents.some((ev) => ev.type === 'reveal' && ev.iids.includes(thatOne)) || ['battlefield', 'graveyard', 'exile'].includes(zoneNow(thatOne) ?? '')) && !table.cards[thatOne]?.faceDown;
        // "Suspect one of them?": them named, when they are permanents everyone sees (Frantic Scapegoat).
        const thoseEff = e.effects.find((x) => objectOf(x)?.quantifier === 'one_of_those');
        const those = thoseEff ? oneOfThose(objectOf(thoseEff)!, who[0]).those.filter((x) => zoneNow(x) === 'battlefield' && !table.cards[x]?.faceDown) : [];
        // ("One of them (A, B)" has names the data doesn't give apart: said in English.)
        // (A token made a moment ago, inside "for each of those tokens": by its name.)
        const madeNow = !shownNow && context.iid ? madeSoFar.find((m) => m.iid === context.iid)?.def.name : undefined;
        const itName = shownNow ? publicName(table, thatOne!) : madeNow;
        const itWords = (w: string) => {
          const named = itName ? w.replace(/\bit\b/, itName) : w;
          const them = /\bone of them\b|\b(?:an?|another) [a-z -]+ from among them\b/;
          if (!those.length || !them.test(named)) return named;
          return named.replace(them, those.length === 1 ? publicName(table, those[0]) : `one of them (${those.map((x) => publicName(table, x)).join(', ')})`);
        };
        // "You may pay {G}. If you do, …" (118.12): one payment question, saying what it buys; offered only when it can be
        // paid (118.3, 608.2d) and really taken.
        if (first?.kind === 'pay') {
          const payer = players(first.who, i);
          if (!payer || payer.length !== 1) return manual(`${seatName(who[0])} may ${costSentence(first.costs, amount)}`);
          const rest = e.effects.slice(1);
          // ("You may pay {X}. When you do, …": the question says what it buys, without the "when you do".)
          const bought = [...rest, ...(e.ifDo ?? [])];
          const buys = bought.length === 1 && bought[0].kind === 'reflexive' ? bought[0].effects : bought;
          const what = buys.length ? effectsFor(buys, payer[0], e.who, itWords) : '';
          const words = costSentence(first.costs, amount);
          // (A payment that buys nothing but avoids something, "if you don't, …": that is what the question says.)
          const without = e.ifNot?.length ? effectsFor(e.ifNot, payer[0], e.who, itWords) : '';
          const say = sayOf(what ? buys : e.ifNot ?? [], payer[0]);
          const stakes: PayBuys | undefined = what || without ? { pay: !!what, words: what || without, data: what ? buysData(buys, payer[0], e.who, what, itName) : buysData(e.ifNot ?? [], payer[0], e.who, without, itName), ...(say ? { say } : {}), ...(what && without ? { ifNot: { words: without, data: buysData(e.ifNot!, payer[0], e.who, without, itName) } } : {}) } : undefined;
          const paid = payment(payer[0], first.costs, { costs: words.replace(/^pay /, ''), ...(stakes ? { buys: stakes } : {}), text: `${seatName(payer[0])}: ${srcName} — ${words}${what ? ` to ${what}` : ''}?${without ? ` If not: ${without}` : ''}${once ? ' (only once each turn)' : ''}`,
            ask: askKey(what ? 'payTo' : without ? 'payElse' : 'may', { [what || without ? 'cost' : 'do']: costsParam(words, first.costs, amount), ...(what ? { to: stakes!.data! } : {}), ...(without && !what ? { else: stakes!.data! } : {}), more: { said: [...(what && without ? [askKey('ifNot', { do: stakes!.ifNot!.data! })] : []), ...(once ? [askKey('onceEachTurn')] : [])] } }, { src: srcName }) });
          if (paid === undefined) return manual(`${seatName(who[0])} may ${words}${what ? `: ${what}` : ''}`);
          tally.did = paid;
          if (!paid) { ifNot(e, i); return; }
          if (once) out.overlayEvents.push({ type: 'seen', key: once, turn: table.turn });
          const mayBefore = mayBy; mayBy = who[0]; run(rest, false, { ...e, effects: rest }); mayBy = mayBefore;
          if (e.ifDo) run(e.ifDo, false);
          return;
        }
        // Addressed to the asked player: what they do is said plainly ("discard your hand"), and what follows from the answer.
        const to = { actor: e.who, you: seatName(me), that: thatNow() };
        const does = effectsWords(e.effects, { ...to, known: knownAmounts, it: itWords });
        // "Each player may …. For each opponent who does, …": what a yes sets off comes in the next part: said to the one deciding.
        const later = !e.ifDo?.length && looping && item.effects[loopAt]?.kind === 'for_each' ? item.effects[loopAt + 1] : undefined;
        const loopOf = later?.kind === 'for_each' && typeof later.of === 'string' ? players(later.of as Who, i) : null;
        const sets = later?.kind === 'for_each' && loopOf?.includes(who[0]) && later.effects.length === 1 && later.effects[0].kind === 'if' && typeof later.effects[0].condition === 'object' && later.effects[0].condition.kind === 'did' ? later.effects[0].then.map(knownAmounts) : [];
        const after = `${e.ifDo?.length ? ` If you do: ${effectsWords(e.ifDo, to)}.` : sets.length ? ` If you do: ${effectsWords(sets, to)}.` : ''}${e.ifNot?.length ? ` If you don't: ${effectsWords(e.ifNot, { ...to, known: knownAmounts })}.` : ''}`;
        // (701.59a: what the evidence is for is said with it: the parts after the choice of X and the exile.)
        const evidence = collectsEvidence(e.effects) ? e.effects.filter((x) => !(x.kind === 'choose' && x.choice === 'number') && !(x.kind === 'exile' && x.what.zone === 'graveyard')) : [];
        const gives = evidence.length ? ` Then: ${effectsWords(evidence, to)}.` : '';
        const a = ask({ kind: 'may', seat: who[0], text: collectsEvidence(e.effects) ? `${seatName(who[0])}: ${srcName} — collect evidence X (choose X, then exile cards from your graveyard with total mana value X or more)?${gives}${after}` : `${seatName(who[0])}: ${srcName} — ${does}?${after}${once ? ' (only once each turn)' : ''}`,
          ask: those.length ? undefined : collectsEvidence(e.effects) ? (evidence.length ? askKey('thenAfter', { ask: { said: [askKey('collectEvidence')], sep: '' }, do: doing(evidence, to) }, { src: srcName }) : e.ifDo?.length ? askKey('thenAfter', { ask: { said: [askKey('collectEvidence')], sep: '' }, do: doing(e.ifDo, to) }, { src: srcName }) : askKey('collectEvidence', undefined, { src: srcName })) : askKey('may', { do: doing(e.effects, { ...to, known: knownAmounts, it: itWords }, itName, does), more: { said: [
            ...(e.ifDo?.length ? [askKey('ifDo', { do: doing(e.ifDo, to) })] : sets.length ? [askKey('ifDo', { do: doing(sets, to) })] : []), ...(e.ifNot?.length ? [askKey('ifNot', { do: doing(e.ifNot, { ...to, known: knownAmounts }) })] : []), ...(once ? [askKey('onceEachTurn')] : []),
          ] } }, { src: srcName }) });
        if (a === undefined) return manual(`${seatName(who[0])} may: ${does}`);
        tally.did = a === true;
        if (a && once) out.overlayEvents.push({ type: 'seen', key: once, turn: table.turn });
        if (a) {
          const discardedBefore = tally.cards_discarded_this_way;
          // "That player may … they may copy this spell": what they do under the "may", they do (707.10); what follows "if they do" is the controller's again.
          const mayBefore = mayBy; mayBy = who[0]; run(e.effects, false, e); mayBy = mayBefore;
          // "If you do" is true only when the action was done (a search that finds nothing was still a search).
          // ("For each opponent who searches this way": so did the one who found nothing.)
          if ((first?.kind === 'discard' && first.amount === 'hand') || first?.kind === 'search_library') tally.did = true;
          else if (first?.kind === 'discard' && tally.cards_discarded_this_way === discardedBefore) tally.did = false;
          if (tally.did !== false || first?.kind === 'search_library') { if (e.ifDo) run(e.ifDo, false); } else ifNot(e, i);
        }
        else ifNot(e, i);
        return;
      }
      case 'if': {
        const c = condition(e.condition);
        if (c === null) return manual(`if ${conditionWords(e.condition)}: …`);
        run(c ? e.then : e.else ?? [], false);
        return;
      }
      case 'for_each': {
        if (typeof e.of !== 'string') {
          // "For each creature you control, …": once per object, "it" being that object.
          // "For each of them / for each token that entered" (707.2): the objects the trigger is about, not every permanent.
          const keepQ = TARGETED_OBJECT.has(e.of.quantifier) || e.of.quantifier === 'this' || e.of.quantifier === 'chosen_this_way';
          let objs: string[] | null;
          if (e.of.quantifier === 'that') {
            // "Them": the trigger's objects, else this item's targets, else what its last effect acted on —
            // as they last were (a creature this item just exiled still counts: "its controller searches …").
            const them = context.iids?.length ? context.iids : context.iid ? [context.iid] : Object.values(item.targets).flat().some((t) => 'iid' in t) ? legalTargets() : Array.isArray(lastAffected) ? lastAffected : lastAffected === '@created' ? [...createdNow] : [];
            const { quantifier: _q, zone: _z, ...filter } = e.of;
            void _q; void _z;
            const fits = Object.keys(filter).length ? { ...filter, quantifier: 'a', noun: undefined, controller: undefined } as ObjectSpec : null, mine = lastAffected === '@created' && madeSoFar.length ? madeSoFar.filter((m) => them.includes(m.iid) && (!fits || madeFitting(fits, me).includes(m.iid))).map((m) => m.iid) : [];
            objs = them.filter((x) => {
              if (mine.includes(x)) return true; // (a token made a moment ago: not on the table yet)
              const was = whatLeft(table, context, x);
              const o = (was?.was ? { ...(objInfo(table, x) ?? { typeLine: '', controller: me }), ...was, iid: x } : charsNow(x)) ?? objInfo(table, x);
              if (!o || Object.keys(filter).length === 0) return !!o;
              const fit = fitsObject({ ...filter, quantifier: 'a', noun: undefined, controller: undefined } as ObjectSpec, o, { controller: me, sourceIid: item.source.iid, chosen: chosenNow });
              if (fit === null) manual(`the engine can't tell whether ${publicName(table, x)} is ${specWords({ ...filter, quantifier: 'a' } as ObjectSpec)}, so nothing was done for it: if it is, do it by hand`);
              return fit === true;
            });
          } else objs = objects(keepQ ? e.of : { ...e.of, quantifier: 'each' }, i);
          // 608.2c: the tokens this resolution made before this part are among them ("for each token you control that entered this turn").
          if (objs && !keepQ && madeSoFar.length) { const had = objs; objs = [...had, ...madeFitting(e.of, me).filter((x) => !had.includes(x))]; }
          if (objs === null) return manual('for each object …');
          // 101.4, 608.2f: what can't be done for all of them at once is done for the active player's first, then in turn order.
          objs = inTurnOrder(objs, (x) => (table.cards[x] ? controllerNow(x) : madeSoFar.find((m) => m.iid === x)?.seat), apnap);
          // "For each of those cards, pay 4 life or put the card on top of your library", of cards in a hand: one question that
          // shows the cards to that player only, instead of one about each that would have to say which card it means.
          const or = e.effects.length === 1 && e.effects[0].kind === 'unless_pays' ? e.effects[0] : null;
          const top = or?.effects.length === 1 && or.effects[0].kind === 'move' && or.effects[0].what.quantifier === 'that' && or.effects[0].to === 'library_top';
          const price = or && or.costs.length === 1 && or.costs[0].kind === 'pay_life' ? amount(or.costs[0].amount) : null;
          if (or && or.who === 'you' && top && price && objs.length && objs.every((x) => zoneNow(x) === 'hand')) {
            let kept = 0;
            while (kept < objs.length && canPayRest([{ kind: 'pay_life', amount: price * (kept + 1) }], me)) kept++; // 119.4
            const text = `${seatName(me)}: ${srcName} — which do you put on top of your library (the last one you pick ends on top)? You pay ${price} life for each of the others`;
            const a = ask({ kind: 'choose_objects', seat: me, among: objs, min: objs.length - kept, max: objs.length, text, ask: askKey('topOrPay', { n: price }, { src: srcName }) });
            if (a === undefined) return manual(`for each of those cards, pay ${price} life or put it on top of the library`);
            const back = (a as string[]).filter((x) => objs!.includes(x));
            for (const x of objs) if (!back.includes(x)) payRest(or.costs, me);
            if (back.length) moveEach(back, 'library', 'top');
            return;
          }
          const of: Record<string, LastKnown | undefined> = Object.fromEntries(objs.map((x) => [x, context.lkis?.[x] ?? (x === context.iid ? context.lki : undefined)]));
          const saved = { iid: context.iid, iids: context.iids, lki: context.lki, returned: context.returned }, savedParent = parent;
          parent = -1; // a target inside "for each …" is chosen per object: not held on the stack yet
          const put = (now: Partial<typeof saved>) => { for (const k of Object.keys(saved) as (keyof typeof saved)[]) { if (now[k] === undefined) delete context[k]; else (context as Record<string, unknown>)[k] = now[k]; } };
          // (Each pass is about that one alone: its own last-known information, not the first one's nor all of theirs, 608.2h.)
          for (const iid of objs) {
            const lki = of[iid];
            put({ iid, ...(saved.iids ? { iids: [iid] } : {}), ...(lki ? { lki } : {}), ...(lki && zoneOf(table, iid)?.zone === 'battlefield' ? { returned: iid } : {}) });
            ownThat = null;
            run(e.effects, false);
          }
          put(saved);
          parent = savedParent;
          return;
        }
        const who = players(e.of, i);
        if (!who) return manual(`for each ${e.of.replace(/_/g, ' ')} …`);
        const saved = context.player, savedParent = parent;
        const loopBefore = loopAt, at = item.effects.indexOf(e);
        if (at >= 0) loopAt = at;
        // Its targets were chosen together as it went on the stack: each player's part takes its own.
        const shared = !!perPlayerTarget(e);
        parent = shared ? i : -1;
        // "Each player who did / didn't": inside the loop, "did" is that player's own (from the effect before).
        const savedDid = tally.did;
        // And what each one chose inside the loop ("each player may … Then each player who did …") is kept for a later loop.
        const mayInside = e.effects.some((x) => x.kind === 'may');
        const loopSlot = slots.find((sl) => sl.effectIndex === i && sl.slot === `t${i}` && sl.spec?.differentControllers);
        // 608.2c: in a player's pass "this way" is what was done in that pass, and "it" what that pass spoke of.
        const outerPass = pass, does = JSON.stringify(e.effects);
        const own = (Object.keys(TALLIED) as (keyof typeof TALLIED)[]).filter((k) => TALLIED[k].test(does));
        // 608.2c: "that creature" in one player's part is that player's own: nothing of it is there for the next player's.
        const allLegal = legal[`t${i}`], before = { affected: lastAffected, iid: context.iid, iids: context.iids, nothing: thatIsNothing }, theirs = shared ? perPlayerTarget(e) : null;
        for (const seat of who) {
          catchUp();
          context.player = seat;
          ownThat = null;
          pass = { from: Object.fromEntries(own.map((k) => [k, tally[k]])), discarded: own.includes('cards_discarded_this_way') ? tally.discarded.length : 0 };
          lastAffected = before.affected;
          thatIsNothing = before.nothing;
          for (const k of ['iid', 'iids'] as const) if (before[k] === undefined) delete context[k]; else (context as Record<string, unknown>)[k] = before[k];
          if (theirs && allLegal) legal[`t${i}`] = allLegal.filter((t) => 'iid' in t && (theirs.owner === 'that_player' ? table.cards[t.iid]?.owner : aimedUnder(t.iid)) === seat);
          if (shared) eachPlayerNow = seat;
          if (didBy[seat] !== undefined) tally.did = didBy[seat];
          else if (mayInside) tally.did = undefined;
          loopTargets = loopSlot ? { slot: loopSlot.slot, seat } : null;
          run(e.effects, false);
          if (mayInside && tally.did !== undefined) didBy[seat] = tally.did;
        }
        pass = outerPass;
        if (theirs && allLegal) legal[`t${i}`] = allLegal;
        loopTargets = null;
        eachPlayerNow = undefined;
        loopAt = loopBefore;
        tally.did = savedDid;
        context.player = saved;
        parent = savedParent;
        return;
      }
      case 'piles': {
        const by = players(e.by, i), who = players(e.who, i);
        const all = objects({ ...e.what, quantifier: e.what.quantifier === 'that' ? 'that' : 'each' }, i);
        if (!by || by.length !== 1 || !who || who.length !== 1 || all === null) return manual(`separate ${describeSpec(e.what)} into two piles, then choose one`);
        // Nothing to separate: two empty piles, and whichever is chosen nothing happens (700.3d).
        if (!all.length) return;
        const nameIt = (x: string) => publicName(table, x);
        // (What becomes of the piles is said to the one who makes them too: that is all there is to weigh.)
        const fate = (to: SeatId, words = (x: Effect[]) => (to === who[0] ? effectsFor(x, to, 'that_player') : effectsWords(x, { known: knownAmounts, that: thatNow() }).replace(/\bthat player\b/g, seatName(who[0])))) => `${words(e.chosen)}${e.rest?.length ? `; the other pile: ${words(e.rest)}` : ''}`;
        const chooses = who[0] === by[0] ? 'you' : seatName(who[0]);
        const a = ask({ kind: 'choose_objects', seat: by[0], among: all, min: 0, max: all.length, text: `${seatName(by[0])}: ${srcName} — separate these into two piles: which go in the first pile? The rest are the second (either may be empty). Then ${chooses} ${chooses === 'you' ? 'choose' : 'chooses'} a pile: ${fate(by[0])}`,
          ask: askKey(chooses === 'you' ? 'pilesFateYou' : 'pilesFate', { ask: { said: [askKey('pilesSplit')], sep: '' }, who: chooses, do: buysData(e.chosen, who[0], 'that_player', fate(by[0])) }, { src: srcName }) });
        if (a === undefined) return manual(`separate ${describeSpec(e.what)} into two piles, then choose one`);
        const first = all.filter((x) => (a as string[]).includes(x)), piles = [first, all.filter((x) => !first.includes(x))];
        const does = fate(who[0]);
        const b = ask({ kind: 'choose_option', seat: who[0], piles, options: piles.map((p, k) => `Pile ${k + 1}: ${p.length ? p.map(nameIt).join(', ') : 'nothing'}`), text: `${seatName(who[0])}: ${srcName} — choose a pile: ${does}`,
          ask: askKey('pileChoose', { do: buysData(e.chosen, who[0], 'that_player', does) }, { src: srcName }), optionAsks: piles.map((p, k) => (p.length ? askKey('opt.pile', { k: k + 1, names: p.map(nameIt).join(', ') }) : askKey('opt.pileEmpty', { k: k + 1 }))) });
        const took = b === 1 ? 1 : 0;
        const kept = { player: context.player, iid: context.iid, iids: context.iids };
        for (const [pile, then] of [[piles[took], e.chosen], [piles[1 - took], e.rest ?? []]] as const) {
          if (!pile.length || !then.length) continue;
          context.player = who[0]; context.iid = pile[0]; context.iids = [...pile];
          run(then, false);
        }
        for (const k of ['player', 'iid', 'iids'] as const) if (kept[k] === undefined) delete context[k]; else (context as Record<string, unknown>)[k] = kept[k];
        return;
      }
      case 'choose_one': {
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual('choose one …');
        // The card's own bullet lines when there's one per option; else what each option does, in words.
        const srcCard = item.source.iid ? table.cards[item.source.iid] : undefined;
        const srcDef = srcCard ? table.defs[defIdOf(srcCard)] : undefined;
        // Said to whoever chooses: "draw 2 cards", "sacrifice a creature", and the ability's controller by name.
        const said = who[0] !== me && (e.who ?? 'you') !== 'you' ? { actor: e.who, you: seatName(me) } : {};
        const options = optionWords((item.kind === 'spell' ? castPart(srcDef, item.cast)?.text : undefined) ?? srcDef?.faces?.[srcCard?.faceIndex ?? 0]?.oracleText ?? srcDef?.oracleText, e.options, said);
        // 608.2d: only what that player can do is offered; with nothing they can do, nothing happens; the one thing left is done.
        const open = options.map((_, k) => k).filter((k) => !e.options[k]?.[0] || !cantDo(e.options[k], who[0], i));
        if (!open.length) { tally.did = false; return; }
        const picked = open.length === 1 && options.length > 1? 0 : ask({ kind: 'choose_option', seat: who[0], options: open.map((k) => options[k]), text: `${seatName(who[0])}: ${srcName} — choose one`, ask: askKey('chooseOne', { card: srcName }), optionAsks: open.map((k) => (options[k] === effectsWords(e.options[k], said) ? askKey('do', { do: doing(e.options[k], said, undefined, options[k]) }) : null)) });
        if (picked === undefined) return manual(`choose one: ${options.join(' / ')}`);
        const a = open[picked as number] ?? open[0];
        // An option with a target nobody was asked for (the options name different targets): said, never a silent nothing.
        if (!(`t${i}` in item.targets) && (e.options[a as number] ?? []).some((x) => { const o = objectOf(x); return !!o && TARGETED_OBJECT.has(o.quantifier); })) return manual(`${item.source.name}: ${options[a as number]} (choose its target)`);
        run(e.options[a as number] ?? [], false);
        return;
      }
      case 'delayed':
        registerDelayed(e.event, e.effects, i, !!e.repeatsUntil, e.repeatsUntil ?? e.expires, !!e.holdsExiled);
        return;
      case 'dig': {
        const who = players(e.who, i);
        const n = howMany(e.amount);
        if (!who || who.length !== 1 || n === null) return manual(`look at the top ${amountWords(e.amount)} cards`);
        const seat = who[0];
        const cards = library[seat].slice(0, n);
        if (!cards.length) return;
        // (Everyone sees them before anything is chosen, 701.20a.)
        if (e.reveal) out.tableEvents.push({ type: 'reveal', seat, iids: cards });
        // "Reveal the top X cards. You may cast a spell with mana value X or less from among them without paying
        // its mana cost. Put the rest on the bottom" (Sunbird's Invocation): the free cast is chosen from the revealed
        // cards themselves, in this same question, before the rest go away (608.2c); it is cast from the library.
        const at = item.effects.indexOf(e);
        const next = at >= 0 ? item.effects[at + 1] : undefined;
        const castOne = !e.take && next?.kind === 'cast_free' && next.what.quantifier === 'one_of_those' && (!next.what.zone || next.what.zone === 'library') ? next : null;
        if (castOne) {
          const st = castOne.what.stat;
          const limit = st?.stat === 'mana_value' ? amount(st.value) : null;
          if (st && st.stat === 'mana_value' && limit === null) return manual(`reveal the top ${cards.length}; you may cast one with mana value up to X without paying its mana cost; the rest ${e.rest.replace(/_/g, ' ')}`);
          const castable = cards.filter((x) => {
            return !!objInfo(table, x) && castAs(table, x, (t) => !!fitsSpec(t, x, { ...castOne.what, zone: 'library', stat: undefined, quantifier: 'a', noun: undefined }, seat, zoneNow), st && limit !== null ? (v) => compareNums(v, st.op, limit) : undefined).length > 0;
          });
          freeCastDone.add(castOne);
          const q = ask({ kind: 'dig', seat, cards, fit: castable, min: castOne.optional === false && castable.length ? 1 : 0, max: castable.length ? 1 : 0, to: 'cast', rest: e.rest, reveal: !!e.reveal, text: `${seatName(seat)}: ${srcName} — ${castable.length ? `cast one of these${limit !== null ? ` (mana value ${limit} or less)` : ''} without paying its mana cost?` : 'nothing here can be cast'} The rest go ${e.rest.replace(/_/g, ' ')}.`, ask: askKey(!castable.length ? 'castFromNone' : limit !== null ? 'castFromTheseMax' : 'castFromThese', { x: limit ?? 0, rest: word(`rest_${e.rest}`) }, { src: srcName }), casts: Object.fromEntries(castable.map((x) => [x, 'library'])) });
          if (q === undefined) return manual(`reveal the top ${cards.length}; you may cast one${limit !== null ? ` with mana value ${limit} or less` : ''} without paying its mana cost; the rest ${e.rest.replace(/_/g, ' ')}`);
          const chosen = (q as { top: string[] }).top.find((x) => castable.includes(x));
          // (In the order the player gave for them, 401.4.)
          const away = (q as { away?: string[] }).away ?? [], left = cards.filter((x) => x !== chosen);
          const rest = e.rest === 'stay' || e.rest === 'top_any_order' ? left : [...away.filter((x) => left.includes(x)), ...left.filter((x) => !away.includes(x))];
          library[seat] = library[seat].filter((x) => !cards.includes(x));
          if (chosen) {
            (out.casts ??= []).push({ seat, iid: chosen, info: { free: true, from: 'library' } });
            castFromLibrary.push(chosen);
            lastAffected = [chosen];
          }
          if (e.rest === 'bottom_random' && rest.length > 1) (out.bottomRandom ??= []).push({ seat, iids: rest });
          else if ((e.rest === 'bottom_random' || e.rest === 'bottom_any_order') && rest.length) out.tableEvents.push({ type: 'move', seat, iids: rest, to: 'library', where: 'bottom' });
          else if (e.rest === 'graveyard' || e.rest === 'exile' || e.rest === 'hand') moveEach(rest, e.rest);
          else if (e.rest === 'shuffle') (out.shuffles ??= []).push({ seat });
          else library[seat] = [...rest, ...library[seat]];
          if (e.rest === 'bottom_random' || e.rest === 'bottom_any_order') library[seat] = [...library[seat], ...rest];
          return;
        }
        // (A number in the words — "mana value 1 more than the sacrificed creature's" — is worked out as this item sees it.)
        const fit = e.take?.what ? searchCandidates({ ...table, players: table.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, library: cards } } : p)) }, seat, e.take.what, undefined, undefined, amount_) : { fit: cards, unsure: [] };
        const pool = [...fit.fit, ...fit.unsure];
        const max = !e.take ? 0 : e.take.upTo === 'any' ? pool.length : Math.min(e.take.upTo, pool.length);
        const min = !e.take ? 0 : e.take.all || e.take.exactly ? max : e.take.optional || e.take.upTo === 'any' ? 0 : Math.min(1, max);
        // Only looking (Birthing Ritual's first step): nothing in the list can be picked, and the order stays.
        const onlyLook = !e.take && e.rest === 'stay';
        // The same cards, already looked at earlier in this item, with nothing to take now (Birthing Ritual when no
        // creature was sacrificed): they aren't shown again, they just go where the rest goes.
        const seenAll = !e.take && e.rest !== 'top_any_order' && cards.length > 0 && cards.every((x) => lookedAt.has(x));
        // Nothing to take and the rest go where their order doesn't matter (the hand, a graveyard, exile): no question
        // with nothing to choose (Risen Reef with a nonland on top); what happened is said, without naming the cards.
        // (The others see whether it was asked: skipped only where the cards are shown to everybody, or by a player who chose so.)
        const plain = e.take && max === 0 && (!!e.reveal || !asksAnyway(table, [seat])) && (e.rest === 'hand' || e.rest === 'graveyard' || e.rest === 'exile');
        const digSpec = (what: ObjectSpec) => { const w = { ...what, quantifier: 'a' as const, zone: undefined }; const v = w.stat && typeof w.stat.value !== 'number' ? amount_(w.stat.value) : null; const spec = v !== null && w.stat ? { ...w, stat: { ...w.stat, value: v } } : knownAmounts(w); return { en: specWords(spec), spec }; };
        // How what is taken arrives, when that isn't plainly face up and untapped.
        const how = e.take && e.take.to === 'battlefield' ? (e.take.faceDown ? (e.take.as === 'cloak' ? 'digCloak' : 'digFaceDown') : e.take.tapped ? 'digTapped' : '') : '';
        const HOW: Record<string, string> = { digCloak: 'put onto the battlefield face down as a 2/2 creature with ward {2}', digFaceDown: 'put onto the battlefield face down as a 2/2 creature', digTapped: 'put onto the battlefield tapped' };
        // 401.2: the words for a number to take. The others read them with the numbers printed, not those the cards allow: "none of
        // them can be taken" would tell what they are.
        const digWords = (least: number, most: number, of: number): { text: string; ask: Ask | undefined } => ({
          text: `${seatName(seat)}: ${onlyLook ? `${srcName} — look at the top ${of} card${of === 1 ? '' : 's'} of your library (nothing is taken now; they stay in this order)` : `look at the top ${of}${e.take ? (most === 0 ? ' (none of them can be taken)' : `, take ${least === most ? most : `up to ${most}`}`) : ''}${e.take?.what && most > 0 ? ` (${digSpec(e.take.what).en})` : ''}`}${e.take?.oneOfEach && e.take.what?.anyTypes ? ` (at most one ${e.take.what.anyTypes.join(' and one ')})` : ''}${most > 0 && how ? `, ${HOW[how]}` : ''}`,
          ask: onlyLook ? askKey('lookTop', { n: of }, { src: srcName }) : e.take?.oneOfEach ? undefined
            : ((q: Ask) => (most > 0 && how ? askKey('withHow', { ask: { said: [q], sep: '' }, how: word(how) }) : q))(askKey(!e.take ? 'digLook' : most === 0 ? 'digNone' : least === most ? 'digTake' : 'digUpTo', { x: of, max: most, kind: { said: e.take?.what && most > 0 ? [askKey('kindOf', { what: digSpec(e.take.what) })] : [] } })),
        });
        const most = !e.take ? 0 : e.take.upTo === 'any' ? cards.length : Math.min(e.take.upTo, cards.length);
        const least = !e.take ? 0 : e.take.all || e.take.exactly ? most : e.take.optional || e.take.upTo === 'any' ? 0 : Math.min(1, most);
        const a = seenAll || plain ? { top: [], away: cards } : ask({ kind: 'dig', seat, cards, fit: onlyLook ? [] : pool, min, max, to: e.take?.to ?? 'none', rest: e.rest, reveal: !!e.reveal, ...digWords(min, max, cards.length), ...(e.take && !e.reveal ? { quiet: digWords(least, most, cards.length) } : {}) } as Question);
        // Nothing taken, and the rest went to the hand, the graveyard or exile: the same words whether nothing could be or nothing was.
        const tookNone = !!e.take && (!e.reveal || plain) && (e.rest === 'hand' || e.rest === 'graveyard' || e.rest === 'exile') && !!a && typeof a === 'object' && 'top' in a && !(a as { top: string[] }).top.length;
        if (tookNone) out.manual.push(`${item.source.name}: ${seatName(seat)} looked at the top ${cards.length === 1 ? 'card' : `${cards.length} cards`} and put nothing ${e.take!.to === 'battlefield' ? 'onto the battlefield' : `into ${String(e.take!.to).replace(/_/g, ' ')}`}: ${cards.length === 1 ? 'it goes' : 'they go'} to ${e.rest === 'hand' ? 'their hand' : e.rest === 'graveyard' ? 'the graveyard' : 'exile'}`);
        if (a !== undefined) for (const x of cards) lookedAt.add(x);
        if (onlyLook && a !== undefined) { library[seat] = [...cards, ...library[seat].filter((x) => !cards.includes(x))]; return; }
        if (a === undefined) return manual(`look at the top ${n}: ${e.take ? `take up to ${e.take.upTo} to ${e.take.to}, ` : ''}the rest ${e.rest.replace(/_/g, ' ')}`);
        const ans = a as { top: string[]; away: string[] };
        let taken = ans.top.filter((x) => pool.includes(x)).slice(0, max);
        if (e.take?.oneOfEach && e.take.what?.anyTypes) {
          // "A creature card and/or a land card": one card for each type at most (a card fills the first type it has).
          taken = oneOfEachType(taken, e.take.what.anyTypes, (x) => objInfo(table, x)?.typeLine ?? '');
        }
        const others = cards.filter((x) => !taken.includes(x));
        let restOrder = [...ans.away.filter((x) => others.includes(x)), ...others.filter((x) => !ans.away.includes(x))];
        // "Put them back in any order" (608.2d): with more than one card going back on top, the player says the order.
        if (e.rest === 'top_any_order' && restOrder.length > 1) {
          const o = ask({ kind: 'order_items', seat, items: restOrder.map((x) => ({ id: x, label: called(x, 'a card') })), top: true, text: `${seatName(seat)}: ${srcName} — put them back on top in which order? (the first ends on top)`, ask: askKey('orderTop', { card: srcName }) });
          if (Array.isArray(o)) restOrder = [...(o as string[]).filter((x) => restOrder.includes(x)), ...restOrder.filter((x) => !(o as string[]).includes(x))];
        }
        const shown = !e.reveal && e.take?.reveal ? taken : [];
        if (shown.length) out.tableEvents.push({ type: 'reveal', seat, iids: shown });
        if (taken.length && e.take) {
          const to = e.take.to === 'library_top' ? 'library' : e.take.to;
          if (to === 'battlefield' && e.take.faceDown) {
            // 701.40 / 701.58: manifested or cloaked: face down as 2/2 creatures (cloak: with ward {2}); nobody else sees which.
            const how = e.take.as === 'cloak' ? 'cloak' : 'manifest';
            for (const iid of taken) {
              out.tableEvents.push({ type: 'move', seat, iids: [iid], to: 'battlefield', faceDown: true });
              out.overlayEvents.push({ type: 'cast_info', iid, info: { faceDown: how } });
              moved[iid] = 'battlefield';
              keywordEvent(seat, how, iid);
            }
            lastAffected = taken;
          } else if (to === 'battlefield') toBattlefield(taken, { tapped: e.take.tapped }, i);
          else moveEach(taken, to as ZoneId, to === 'library' ? 'top' : undefined);
        }
        library[seat] = library[seat].filter((x) => !cards.includes(x));
        switch (e.rest) {
          case 'top_any_order': if (restOrder.length) out.tableEvents.push({ type: 'move', seat, iids: restOrder, to: 'library', where: 'top' }); library[seat] = [...restOrder, ...library[seat]]; break;
          case 'bottom_any_order': case 'bottom_random':
            // "In a random order": the caller orders them (the engine has no randomness).
            if (e.rest === 'bottom_random' && restOrder.length > 1) (out.bottomRandom ??= []).push({ seat, iids: restOrder });
            else if (restOrder.length) out.tableEvents.push({ type: 'move', seat, iids: restOrder, to: 'library', where: 'bottom' });
            library[seat] = [...library[seat], ...restOrder];
            break;
          case 'graveyard': case 'exile': case 'hand': moveEach(restOrder, e.rest); break;
          case 'shuffle': (out.shuffles ??= []).push({ seat }); break;
          case 'stay': library[seat] = [...restOrder, ...library[seat]]; break;
        }
        return;
      }
      case 'reveal_until': {
        const who = players(e.who, i);
        // "… X creature cards of the chosen type, where X is the number of creatures you control of that type":
        // counted with what this item chose a moment ago.
        const counted = e.count !== undefined && typeof e.count === 'object' && 'countOf' in e.count && (e.count.countOf.ofChosen || e.count.countOf.notOfChosen) ? objects({ ...e.count.countOf, quantifier: 'each' }, i)?.length ?? null : undefined;
        const want = counted !== undefined ? counted : e.count === undefined ? 1 : amount(e.count);
        // 800.4a: "that player" has left the game (this very damage): there is nothing to do, not something left to do.
        if (who && !who.length) { lastAffected = []; return; }
        if (!who || want === null) return manual('reveal cards until …');
        // "Each player exiles cards from the top of their library until …" (Etali): each in turn, in APNAP order (101.4);
        // the cards every one of them put away are "those cards" for what comes next.
        const allPut: string[] = [];
        for (const seat of who) {
        // The library order is known, so the revealed run is too (701.20).
        const lib = library[seat];
        const hits: string[] = [];
        let k = 0;
        let unsureHere = false;
        for (; k < lib.length && hits.length < want; k++) {
          const one = e.until.ofChosen || e.until.notOfChosen
            ? { fit: fits(lib[k], { ...e.until, quantifier: 'a', zone: 'library', noun: undefined, controller: undefined, owner: undefined }, seat) ? [lib[k]] : [], unsure: [] }
            : searchCandidates({ ...table, players: table.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, library: [lib[k]] } } : p)) }, seat, e.until, undefined, undefined, amount_);
          if (one.unsure.length) { unsureHere = true; break; }
          if (one.fit.length) hits.push(lib[k]);
        }
        if (unsureHere) { manual(`${who.length > 1 ? `${seatName(seat)}: ` : ''}reveal until ${describeSpec(e.until)} (the engine can't judge one of the cards)`); continue; }
        const revealed = lib.slice(0, k);
        // The whole library went by without (enough of) what was looked for: said, not left to be inferred.
        // ("Mana value less than its mana value": the number it was looking for.)
        const less = e.until.stat && typeof e.until.stat.value === 'object' ? amount(e.until.stat.value) : null;
        const sought = less === null ? knownAmounts(e.until) : { ...knownAmounts(e.until), stat: { ...e.until.stat!, value: less } };
        if (hits.length < want) out.manual.push(`${item.source.name}: ${seatName(seat)} revealed ${revealed.length ? `all ${revealed.length} card${revealed.length === 1 ? '' : 's'} of the library` : 'nothing (the library is empty)'} and found ${hits.length ? `only ${hits.length}` : 'no'} ${specWords({ ...sought, quantifier: 'a', zone: undefined, noun: e.until.noun ?? 'card' }, true).replace(/^((?:\S+ )*?)(artifact|creature|enchantment|land|planeswalker|instant|sorcery|battle)s$/, '$1$2 cards')}`);
        // (701.24d: shuffled all the same when nothing was revealed.)
        if (!revealed.length) { if (e.rest === 'shuffle') (out.shuffles ??= []).push({ seat }); continue; }
        out.tableEvents.push({ type: 'reveal', seat, iids: revealed });
        let put = hits;
        if (e.optional && hits.length) {
          const them = hits.map((x) => called(x, 'it')).join(' and '), where = e.to === 'battlefield' ? `onto the battlefield${e.tapped ? ' tapped' : ''}` : e.to === 'library_top' ? 'on top of your library' : `into your ${e.to}`;
          const puts = askKey('may', { do: { en: `put ${them} ${where}`, effects: [{ kind: 'move', what: { quantifier: 'that' }, to: e.to, ...(e.tapped ? { tapped: true } : {}) } as Effect], it: them, itFor: 1 } });
          const a = ask({ kind: 'may', seat, text: `${seatName(seat)}: ${srcName} — put ${them} ${where}? Every other card revealed ${REST_GOES[e.rest] ?? 'goes with the rest'}.`, ask: askKey('restToo', { ask: { said: [puts], sep: '' }, rest: word(`rest_${e.rest}`) }, { src: srcName }) });
          if (a === undefined) { manual(`reveal until ${describeSpec(e.until)}; you may put it ${e.to}`); continue; }
          if (!a) put = [];
        }
        const to = e.to === 'library_top' ? 'library' : e.to;
        if (to === 'battlefield') toBattlefield(put, { tapped: e.tapped, attacking: e.attacking }, i);
        else moveEach(put, to as ZoneId);
        allPut.push(...put);
        const rest = revealed.filter((x) => !put.includes(x));
        library[seat] = lib.slice(k);
        if (e.rest === 'graveyard' || e.rest === 'exile') moveEach(rest, e.rest);
        else if (e.rest === 'shuffle') { (out.shuffles ??= []).push({ seat }); }
        else if (rest.length) {
          if (e.rest === 'bottom_random' && rest.length > 1) (out.bottomRandom ??= []).push({ seat, iids: rest });
          else if (e.rest === 'bottom_any_order' && rest.length > 1) {
            const a = ask({ kind: 'dig', seat, cards: rest, fit: [], min: 0, max: 0, to: 'none', rest: 'bottom_any_order', reveal: true, text: `${seatName(seat)}: order the rest for the bottom`, ask: askKey('orderBottom') });
            const order = a && typeof a === 'object' && 'away' in a ? [...a.away.filter((x) => rest.includes(x)), ...rest.filter((x) => !a.away.includes(x))] : rest;
            out.tableEvents.push({ type: 'move', seat, iids: order, to: 'library', where: 'bottom' });
          } else out.tableEvents.push({ type: 'move', seat, iids: rest, to: 'library', where: 'bottom' });
        }
        }
        // "It" / "those cards" afterwards: what was put `to` (not the rest), for every player.
        if (allPut.length) lastAffected = allPut;
        return;
      }
      case 'flip_coins': {
        // 705.1-2: each flips their own coin; what a tails does is done once the coins of that round are all known.
        const flippers = [...new Set(e.players.flatMap((w) => players(w, i) ?? [-2]))];
        if (flippers.includes(-2)) return manual('flip the coins');
        const wasPlayer = context.player;
        for (let round = 1; round <= 100 && flippers.length; round++) {
          const tails: SeatId[] = [];
          for (const seat of flippers) {
            const r = ask({ kind: 'roll', seat, sides: 2, text: `${seatName(seat)}: ${srcName} — flip a coin`, ask: askKey('flipCoin', undefined, { src: srcName }) });
            if (typeof r !== 'number') { if (wasPlayer === undefined) delete context.player; else context.player = wasPlayer; return manual('flip the coins'); }
            out.tableEvents.push({ type: 'dice', seat, sides: 2, result: r });
            if (r !== 1) tails.push(seat);
          }
          for (const seat of tails) { context.player = seat; run(e.tails, false); }
          if (!e.untilAllHeads || !tails.length) break;
        }
        if (wasPlayer === undefined) delete context.player; else context.player = wasPlayer;
        return;
      }
      case 'roll_die': {
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual(`roll a d${e.sides}`);
        const r = ask({ kind: 'roll', seat: who[0], sides: e.sides, text: `${seatName(who[0])}: roll a d${e.sides}`, ask: askKey('roll', { sides: e.sides }), ...(rollThen(item.effects.slice(i + 1)) ? { then: rollThen(item.effects.slice(i + 1))! } : {}) });
        if (typeof r !== 'number') return manual(`roll a d${e.sides}`);
        out.tableEvents.push({ type: 'dice', seat: who[0], sides: e.sides, result: r });
        tally.die_result = r;
        for (const row of e.results ?? []) if (r >= row.min && r <= row.max) run(row.effects, false);
        return;
      }
      case 'cast_now': {
        // "You may cast that card" as this resolves, paying its costs (608.2g): the caller casts it, charges it, and then does the "if you do".
        const who = players(e.who, i);
        const those = objects(e.what, i);
        if (!who || who.length !== 1 || those === null) return manual('cast that card now, paying its costs');
        const seat = who[0];
        tally.did = false;
        const card = those[0];
        const at = card && table.cards[card] ? zoneNow(card) : undefined;
        if (!card || !at || at === 'battlefield' || at === 'gone') return;
        const o = objInfo(table, card);
        if (o && onlyLand(table, card)) return; // 305.9
        const form = formFor(seat, card);
        const cost = table.defs[defIdOf(table.cards[card])]?.manaCost;
        if (!form.face && cost === '' && !o?.manaValue) { out.manual.push(`${o?.name ?? 'That card'} isn't cast: it has no mana cost (118.6)`); return; }
        const paid = castPayment(seat, card, e.exileAfter ? ' (it is exiled instead of going to the graveyard)' : '', undefined, form.face, e.then);
        if (paid === undefined) return manual(`${seatName(seat)} may cast ${o?.name || 'that card'} now, paying its costs`);
        if (!paid) return;
        (out.casts ??= []).push({ seat, iid: card, info: { from: at as ZoneId, ...form, ...(e.exileAfter ? { exileAfter: true } : {}) }, pay: paid, ...(e.then?.length ? { then: e.then } : {}) });
        tally.did = true;
        return;
      }
      case 'cast_free': {
        // (Already offered by the reveal before it: "cast one of those", Sunbird's Invocation.)
        if (freeCastDone.has(e)) return;
        // "You may cast a spell with mana value X or less from your hand without paying its mana cost."
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual('cast a spell for free (who?)');
        const seat = who[0];
        const zone = (e.what.zone ?? 'hand') as ZoneId;
        // "You may cast this card from exile without paying its mana cost" (suspend's last time counter, 702.62a):
        // only if it is still exiled; if not cast, it stays there.
        if (e.what.quantifier === 'this' && zone === 'exile') {
          const card = item.source.iid;
          if (!card || !table.cards[card] || zoneNow(card) !== 'exile') return;
          const o = objInfo(table, card);
          // Cast transformed (712.11): it is the back face that is cast, and named.
          const back = e.transformed ? table.defs[table.cards[card].defId]?.faces?.[1]?.name : undefined, called = back ?? o?.name;
          const a = e.optional === false ? true : ask({ kind: 'may', seat, text: `${seatName(seat)}: cast ${called || 'it'} from exile without paying its mana cost?${e.alt === 'suspend' && /\bCreature\b/.test(o?.typeLine ?? '') ? ' (it will have haste)' : ''}`, ask: askKey(e.alt === 'suspend' && /\bCreature\b/.test(o?.typeLine ?? '') ? 'castExileFreeHaste' : 'castExileFree', { card: called || word('it') }), ...(e.transformed ? { castFace: 1 } : {}), casts: { [card]: 'exile' } });
          if (a === undefined) return manual(`${seatName(seat)} may cast ${called || 'it'} from exile without paying its mana cost`);
          if (a) (out.casts ??= []).push({ seat, iid: card, info: { free: true, from: 'exile', ...(e.alt ? { alt: e.alt } : {}), ...(e.transformed ? { face: 1 } : {}) } });
          return;
        }
        // Hideaway (702.75): "play the exiled card": only the card this permanent exiled, a land too.
        let hiddenCard = item.source.iid ? ctx.overlay?.hidden?.[item.source.iid] : undefined;
        // (Hideaway twice on one permanent: the other card it hid is linked as exiled with it; "play one of them" asks which.)
        const hiddenToo = hiddenCard && item.source.iid ? Object.entries(ctx.overlay?.exiledWith ?? {}).filter(([x, src]) => src === item.source.iid && x !== hiddenCard && zoneNow(x) === 'exile').map(([x]) => x) : [];
        const hiddenFirst = hiddenCard;
        if (hiddenCard && hiddenToo.length && zoneNow(hiddenCard) !== 'exile') hiddenCard = hiddenToo.shift();
        else if (hiddenCard && hiddenToo.length && zone === 'exile') {
          // Asked of its controller alone (the cards are face down: the question is private).
          const which = ask({ kind: 'choose_objects', seat, among: [hiddenCard, ...hiddenToo], min: 1, max: 1, text: `${seatName(seat)}: ${srcName} — which of the cards it hid?`, ask: askKey('hidWhich', undefined, { src: srcName }) });
          if (which === undefined) return manual('you may play one of the cards it exiled without paying its mana cost');
          const picked = (which as string[]).find((x) => x === hiddenCard || hiddenToo.includes(x)) ?? hiddenCard;
          if (picked !== hiddenCard) { hiddenToo.splice(hiddenToo.indexOf(picked), 1, hiddenCard); hiddenCard = picked; }
        }
        // "Its owner may cast the exiled card without paying its mana cost" (607.2a): the cards this permanent's
        // ability exiled (as it left the battlefield: the ones it held then).
        // ("Exile …. You may cast any number of spells from among those cards": only the ones this resolution exiled, 608.2c, never an earlier one's.)
        const putAway = item.effects.slice(0, Math.max(0, item.effects.indexOf(e))).some((x) => x.kind === 'exile' || x.kind === 'impulse' || ('to' in x && x.to === 'exile'));
        const held = !hiddenCard && e.what.exiledWith === 'this' && item.source.iid
          // (With the cards this very resolution exiled: "exile … until …; you may cast any number of spells from among them".)
          ? [...new Set([...(putAway ? [] : context.exiledWith ?? Object.entries(ctx.overlay?.exiledWith ?? {}).filter(([, s]) => s === item.source.iid).map(([x]) => x)), ...exiledNow])].filter((x) => table.cards[x] && zoneNow(x) === 'exile')
          : [];
        if (held.length) {
          // 608.2g: several spells cast while this resolves are cast in the order their player likes: one question, picked in that order.
          const spells = offered(seat, held.filter((x) => e.mode === 'play' || !onlyLand(table, x)), 'exile', e.mode === 'play', e.who === 'its_owner');
          if (e.who !== 'its_owner' && spells.length > 1) {
            const max = e.what.quantifier === 'a' ? 1 : spells.length;
            const a = ask({ kind: 'choose_objects', seat, among: spells, min: e.optional === false ? max : 0, max, ...(max > 1 ? { inOrder: true as const } : {}), text: `${seatName(seat)}: ${srcName} — cast ${max === 1 ? 'one' : 'any'} of them now without paying?${max > 1 ? ' (the first one you pick is cast first)' : ''}`, ask: askKey(max === 1 ? 'castOfOneFree' : 'castOfAnyFree', undefined, { src: srcName }), casts: Object.fromEntries(spells.map((x) => [x, 'exile'])) });
            if (a === undefined) return manual(`${seatName(seat)} may cast the exiled cards without paying their mana costs`);
            for (const card of (a as string[]).filter((x) => spells.includes(x)).slice(0, max)) (out.casts ??= []).push({ seat, iid: card, info: { free: true, from: 'exile' } });
            return;
          }
          // The same for each owner with several of their own, the owners in turn order (101.4, 608.2g).
          const each = e.who === 'its_owner' ? inTurnOrder(held, (x) => table.cards[x].owner, apnap) : held;
          const several = new Set<SeatId>();
          if (e.who === 'its_owner' && e.optional !== false) for (const owner of new Set(each.map((x) => table.cards[x].owner))) {
            const own = spells.filter((x) => table.cards[x].owner === owner);
            if (own.length < 2) continue;
            several.add(owner);
            const a = ask({ kind: 'choose_objects', seat: owner, among: own, min: 0, max: own.length, inOrder: true, text: `${seatName(owner)}: ${srcName} — cast any of them now without paying? (the first one you pick is cast first)`, ask: askKey('castOfAnyFree', undefined, { src: srcName }), casts: Object.fromEntries(own.map((x) => [x, 'exile'])) });
            if (a === undefined) { manual(`${seatName(owner)} may cast the exiled cards without paying their mana costs`); continue; }
            for (const card of (a as string[]).filter((x) => own.includes(x))) (out.casts ??= []).push({ seat: owner, iid: card, info: { free: true, from: 'exile' } });
          }
          for (const card of each) {
            if (several.has(table.cards[card].owner)) continue;
            const caster = e.who === 'its_owner' ? table.cards[card].owner : seat;
            const o = objInfo(table, card);
            if (o && onlyLand(table, card) && e.mode !== 'play') continue;
            if (!spells.includes(card)) continue;
            const a = e.optional === false ? true : ask({ kind: 'may', seat: caster, text: `${seatName(caster)}: cast ${o?.name || 'the exiled card'} without paying its mana cost?`, ask: askKey('castFree', { card: o?.name || word('exiledCard') }), casts: { [card]: 'exile' } });
            if (a === undefined) { manual(`${seatName(caster)} may cast ${o?.name || 'the exiled card'} without paying its mana cost`); continue; }
            if (a) (out.casts ??= []).push({ seat: caster, iid: card, info: { free: true, from: 'exile' } });
          }
          return;
        }
        // (Rebound's delayed trigger, 702.88a: "cast this card from exile": the card itself, by the trigger's "it".)
        const thatExiled = zone === 'exile' && e.what.quantifier === 'that' && !e.what.exiledWith && !hiddenCard && !!context.iid && table.cards[context.iid] && zoneNow(context.iid) === 'exile' ? context.iid : undefined;
        if (thatExiled) {
          if (e.optional !== false && !offered(seat, [thatExiled], 'exile').length) return;
          const o = objInfo(table, thatExiled);
          const a = e.optional === false ? true : ask({ kind: 'may', seat, text: `${seatName(seat)}: ${srcName} — cast ${o?.name || 'that card'} from exile without paying its mana cost?`, ask: askKey('castExileFree', { card: o?.name || word('thatCard') }, { src: srcName }), casts: { [thatExiled]: 'exile' } });
          if (a === undefined) return manual(`${seatName(seat)} may cast ${o?.name || 'that card'} from exile without paying its mana cost`);
          if (a) (out.casts ??= []).push({ seat, iid: thatExiled, info: { free: true, from: 'exile' } });
          return;
        }
        if (zone === 'exile' && (e.what.exiledWith === 'this' || e.what.quantifier === 'that') && item.source.iid) {
          if (!hiddenCard || zoneNow(hiddenCard) !== 'exile') return;
          const o = objInfo(table, hiddenCard);
          // What the card really is (it is face down in exile: only this decision reads it, nothing of it is told to the table).
          const real = table.defs[defIdOf(table.cards[hiddenCard])];
          // (712.12, 716.3: one that is a land and a spell is either: which is asked once it is played.)
          const either = landAndSpell(table, hiddenCard);
          const isLand = !either && /\bland\b/i.test((real?.faces?.[0]?.typeLine ?? real?.typeLine ?? '').split(' — ')[0]);
          // 305.2b, 305.3, 101.2: an effect that says to play a land is ignored when that player can't play one
          // (not their turn, no land play left, "you can't play lands"). The reason is in the answer only that
          // player sees; the question everyone reads is the same as for any hidden card.
          const noLand = isLand ? ctx.rules?.cantPlayLand?.(seat) : null;
          if (noLand) {
            const ok = ask({ kind: 'choose_option', seat, options: [`It is a land and you can't play a land now (${noLand}): leave it exiled`], text: `${seatName(seat)}: play the exiled card without paying its mana cost?`, ask: askKey('playFree', { card: word('exiledCard') }), optionAsks: [askKey('opt.landLeft', { why: noLand ?? '' })] });
            if (ok === undefined) manual('you may play the exiled card without paying its mana cost (a land only if you could play a land now: 305.2b, 305.3)');
            return;
          }
          const a = e.optional === false ? true : ask({ kind: 'may', seat, text: `${seatName(seat)}: play ${o?.name || 'the exiled card'} without paying its mana cost?`, ask: askKey('playFree', { card: o?.name || word('exiledCard') }), ...(isLand ? {} : { casts: { [hiddenCard]: 'exile' } }) });
          if (a === undefined) return manual('you may play the exiled card without paying its mana cost');
          if (!a) return;
          if (isLand) {
            // Playing a land (305.1): it's your land for the turn.
            out.tableEvents.push({ type: 'flip', seat, iid: hiddenCard, faceDown: false }, { type: 'move', seat, iids: [hiddenCard], to: 'battlefield', played: true });
            moved[hiddenCard] = 'battlefield';
          } else {
            out.tableEvents.push({ type: 'flip', seat, iid: hiddenCard, faceDown: false });
            (out.casts ??= []).push({ seat, iid: hiddenCard, info: { free: true, from: 'exile' }, ...(either ? { play: true as const } : {}) });
          }
          // (The other card it hid, if any, is now the one it holds.)
          if (hiddenCard === hiddenFirst || !hiddenToo.length) out.overlayEvents.push({ type: 'hidden', source: item.source.iid, iid: hiddenToo[0] ?? null });
          return;
        }
        // "You may cast target instant card from your graveyard": the target, if it is still legal (608.2b).
        const aimed = TARGETED_OBJECT.has(e.what.quantifier) ? objects(e.what, i) : null;
        if (aimed && !aimed.length) return;
        const after = e.exileAfter ? { exileAfter: true as const } : {};
        // Spells only (not lands), within the mana value limit ("X or less") once X is known.
        const st = e.what.stat;
        const limit = st?.stat === 'mana_value' ? amount(st.value) : null;
        if (st && st.stat === 'mana_value' && limit === null) return manual(`cast ${describeSpec(e.what)} without paying its mana cost (mana value limit unknown)`);
        // "Reveal the top card of your library. You may cast that card without paying its mana cost": that one
        // card, from where it is (608.2g) — never a card from the hand.
        if (aimed || (e.what.quantifier === 'that' && !e.what.exiledWith && (!e.what.zone || e.what.zone === 'library'))) {
          // ("Discard a card. You may cast the discarded card": the one this resolution discarded, 608.2c.)
          const gaveUp = item.effects.some((x) => x.kind === 'discard') && !item.effects.some((x) => x.kind === 'reveal');
          if (gaveUp && !revealedTop && !tally.discarded.length) return;
          const card = aimed?.[0] ?? revealedTop ?? (gaveUp ? tally.discarded[tally.discarded.length - 1] : context.iid);
          const at = card && table.cards[card] ? zoneNow(card) : undefined;
          if (!card || !at || at === 'battlefield' || at === 'gone') {
            // (A reveal that found no card — an empty library — leaves nothing to cast.)
            if (!item.effects.some((x) => x.kind === 'reveal')) manual('you may cast that card without paying its mana cost (which card?)');
            return;
          }
          const o = objInfo(table, card);
          // A land can't be cast (305.1); "play" lets it be played as the land for the turn (the caller checks 305.2b).
          const { stat: _s, ...asked } = e.what;
          void _s;
          const ks = castAs(table, card, (t) => !!fitsSpec(t, card, { ...asked, quantifier: 'a', zone: at as Zone, noun: undefined, controller: undefined, owner: undefined }, seat, zoneNow), st && limit !== null ? (v) => compareNums(v, st.op, limit) : undefined);
          if (!ks.length && !(e.mode === 'play' && landForms(table.defs[defIdOf(table.cards[card])]).length)) return;
          if (e.optional !== false && !offered(seat, [card], at as ZoneId, e.mode === 'play').length) return;
          const a = e.optional === false ? true : ask({ kind: 'may', seat, text: `${seatName(seat)}: ${srcName} — ${e.mode === 'play' ? 'play' : 'cast'} ${o?.name || 'that card'} without paying its mana cost?`, ask: askKey(e.mode === 'play' ? 'playFree' : 'castFree', { card: o?.name || word('thatCard') }, { src: srcName }), ...(o && /\bland\b/i.test(o.typeLine.split(' — ')[0]) ? {} : { casts: { [card]: at } }) });
          if (a === undefined) return manual(`${seatName(seat)} may ${e.mode === 'play' ? 'play' : 'cast'} ${o?.name || 'that card'} without paying its mana cost`);
          if (!a) return;
          (out.casts ??= []).push({ seat, iid: card, info: { free: true, from: at as ZoneId, ...after }, ...(st && limit !== null ? mostOf(st.op, limit) : {}), ...(ks.length ? partsLeft(table, card, ks) : {}), ...(e.mode === 'play' && landAndSpell(table, card) ? { play: true as const } : {}) });
          // It leaves the library as it is cast: no longer "on top" for what follows (608.2c).
          if (at === 'library') { const own = table.cards[card].owner; library[own] = library[own].filter((x) => x !== card); castFromLibrary.push(card); }
          return;
        }
        // 608.2c: cards this same resolution already put into the hand ("draw cards … then you may cast a spell from your hand") are in it.
        const cameToHand = zone === 'hand' ? Object.entries(moved).filter(([iid, z]) => z === 'hand' && table.cards[iid]?.owner === seat && !(table.players[seat]?.zones.hand ?? []).includes(iid)).map(([iid]) => iid) : [];
        const asParts: Record<string, (0 | 1)[]> = {};
        // "Cast target instant or sorcery card from a graveyard …": the card it targeted, whoever's graveyard it is in; "a card from a graveyard": any of them.
        const from = aimed ?? (zone === 'graveyard' ? table.players.flatMap((p) => p.zones.graveyard) : table.players[seat]?.zones[zone] ?? []);
        const pool = offered(seat, [...from, ...cameToHand].filter((iid) => zoneNow(iid) === zone).filter((iid) => {
          // 601.2a, 608.2n: a spell on the stack (this one, while it resolves) isn't a card in the hand.
          if (iid === item.source.iid || onStackCards().has(iid)) return false;
          if (!objInfo(table, iid)) return false;
          asParts[iid] = castAs(table, iid, (t) => !!fitsSpec(t, iid, { ...e.what, zone, stat: undefined, quantifier: 'a', noun: undefined }, seat, zoneNow), st && limit !== null ? (v) => compareNums(v, st.op, limit) : undefined);
          return asParts[iid].length > 0;
        }), zone as ZoneId);
        // (Nothing in the hand can be cast: asked all the same, unless the hand holds no other card.)
        if (!pool.length && !(zone === 'hand' && !aimed && asksNone({ quantifier: 'a', zone: 'hand', controller: 'you' }, seat))) return;
        const a = ask({ kind: 'choose_objects', seat, among: pool, min: 0, max: 1, text: `${seatName(seat)}: cast one of these without paying its mana cost?`, ask: askKey('castOneFree'), casts: Object.fromEntries(pool.map((x) => [x, zone])) });
        if (a === undefined) return manual(`cast ${describeSpec(e.what)} without paying its mana cost`);
        for (const iid of (a as string[]).filter((x) => pool.includes(x)).slice(0, 1)) (out.casts ??= []).push({ seat, iid, info: { free: true, from: zone }, ...(st && limit !== null ? mostOf(st.op, limit) : {}), ...partsLeft(table, iid, asParts[iid]) });
        return;
      }
      case 'impulse': {
        // Exile the top cards; the player may play / cast them until a time (the table shows the permission).
        const from = players(e.from, i);
        const n = howMany(e.amount);
        const who = players(e.who, i);
        // "Exile the top card of each player's library": several libraries, when the cards simply stay exiled afterwards.
        // The player whose library it names has left the game (800.4a): nothing to exile.
        if (from && !from.length) return;
        if (!from || n === null || !who || who.length !== 1 || (from.length > 1 && e.rest)) return manual('exile the top cards; they may be played');
        const cards = from.filter(hasCards).flatMap((seat) => library[seat].slice(0, n));
        // "Exile … face down": only the player allowed to play them may look (406.3).
        moveEach(cards, 'exile', undefined, e.faceDown ? { faceDown: true } : {});
        for (const seat of from) library[seat] = library[seat].slice(n);
        // "You may cast an instant or sorcery spell from among them": only the cards that fit (a land is never cast).
        const spec: ObjectSpec | undefined = e.what && { ...e.what, quantifier: 'a', zone: 'exile', noun: undefined, controller: undefined, owner: undefined };
        const asPart = (x: string) => castAs(table, x, (t) => !spec || !!fitsSpec(t, x, spec, who[0], zoneNow));
        // 305.2b, 305.3: a land is offered only to a player who can play one now (when it is now that they are played).
        const noLand = e.until === 'resolution' && e.mode === 'play' ? ctx.rules?.cantPlayLand?.(who[0]) : null;
        const canLand = (x: string) => e.mode === 'play' && !noLand && !!landForms(table.defs[defIdOf(table.cards[x])]).length && (!e.what || fits(x, { ...e.what, quantifier: 'a', zone: 'exile', noun: undefined, controller: undefined, owner: undefined }, who[0]));
        const isLand = (x: string) => onlyLand(table, x);
        const playable = cards.filter((x) => canLand(x) || asPart(x).length > 0);
        const putRest = (rest: string[]) => {
          if (!e.rest || !rest.length) return;
          if (e.rest === 'graveyard') moveEach(rest, 'graveyard');
          else if (e.rest === 'bottom_random' && rest.length > 1) (out.bottomRandom ??= []).push({ seat: from[0], iids: rest });
          else out.tableEvents.push({ type: 'move', seat: from[0], iids: rest, to: 'library', where: 'bottom' });
          for (const x of rest) if (e.rest !== 'graveyard') moved[x] = 'library';
        };
        /** "Cast Lab Ox now?", "play any of them now?", and where the ones not played go. */
        const nowOrNever = (among: string[], max: number, verb: 'play' | 'cast', free: boolean, rest?: string) => {
          const only = among.length === 1 ? called(among[0]) : '';
          const q = askKey(only ? `${verb}ItNow${free ? 'Free' : ''}` : `${verb}Of${max === 1 ? 'One' : 'Any'}${free ? 'Free' : ''}`, only ? { card: only } : undefined, { src: srcName });
          const goes = rest ? ` Every other one ${REST_GOES[rest] ?? 'goes with the rest'}.` : '';
          return { text: `${seatName(who[0])}: ${srcName} — ${verb} ${only || `${max === 1 ? 'one' : 'any'} of them`} now${free ? ' without paying' : ''}?${max > 1 ? ' (the first one you pick is cast first)' : ''}${goes}`, ask: rest ? askKey('restToo', { ask: { said: [q], sep: '' }, rest: word(`rest_${rest}`) }) : q };
        };
        if (e.until === 'resolution') {
          const max = e.what?.quantifier === 'a' || typeof e.what?.count === 'number' ? Math.min(playable.length, typeof e.what?.count === 'number' ? e.what.count : 1) : playable.length;
          const pick = playable.length ? ask({ kind: 'choose_objects', seat: who[0], among: playable, min: 0, max, ...(max > 1 ? { inOrder: true as const } : {}), ...(noLand && cards.some((x) => landForms(table.defs[defIdOf(table.cards[x])]).length && !playable.includes(x)) ? { left: Object.fromEntries(cards.filter((x) => !playable.includes(x) && landForms(table.defs[defIdOf(table.cards[x])]).length).map((x) => [x, `you can't play a land now (${noLand})`])) } : {}), ...nowOrNever(playable, max, e.mode === 'play' && playable.some(canLand) ? 'play' : 'cast', !!e.free, e.rest) }) : [];
          if (pick === undefined) return manual(`you may cast the exiled cards now${e.free ? ' without paying their mana costs' : ''}${e.rest ? `; the rest: ${e.rest.replace(/_/g, ' ')}` : ''}`);
          const chosen = (pick as string[]).filter((x) => playable.includes(x)).slice(0, max);
          // Without "without paying its mana cost", each is paid for (608.2g); one that isn't is not cast.
          const picked = chosen.filter((iid) => {
            const land = isLand(iid); // (Played, not cast.)
            const form = e.free || land ? {} : formFor(who[0], iid, asPart(iid));
            const paid = e.free || land ? null : castPayment(who[0], iid, '', undefined, form.face);
            if (!e.free && !land && !paid) return false;
            (out.casts ??= []).push({ seat: who[0], iid, info: { from: 'exile', ...(e.free ? { free: true } : {}), ...form }, ...(paid ? { pay: paid } : {}), ...(land ? {} : partsLeft(table, iid, asPart(iid))), ...(e.free && canLand(iid) && landAndSpell(table, iid) ? { play: true as const } : {}) });
            return true;
          });
          putRest(cards.filter((x) => !picked.includes(x)));
          // "If you don't, …" (608.2d): whether a card was cast this way.
          tally.did = picked.length > 0;
          return;
        }
        const until = e.until === 'end_of_next_turn' ? 'until_end_of_your_next_turn' : e.until;
        // "If you cast a spell this way, pay life equal to its mana value rather than paying its mana cost" (118.9).
        const lifeForCost = e.altCosts?.length === 1 && e.altCosts[0].kind === 'pay_life' && typeof e.altCosts[0].amount === 'object' && 'stat' in e.altCosts[0].amount && e.altCosts[0].amount.stat === 'mana_value';
        if (e.altCosts?.length && !lifeForCost) manual('a spell cast this way has another cost: pay it by hand');
        const tied = (until === 'while_source_on_battlefield' || until === 'while_you_control_source') && item.source.iid ? { source: item.source.iid } : {};
        if (playable.length) out.overlayEvents.push({ type: 'may_play', grant: { iids: playable, seat: who[0], mode: e.mode, until, by: me, turn: table.turn, zone: 'exile', ...tied, ...(e.free ? { free: true } : {}), ...(e.anyManaType ? { anyManaType: e.anyManaType } : {}), ...(e.limit !== undefined ? { limit: e.limit, sourceName: item.source.name } : {}), ...(e.during !== undefined ? { when: e.during } : {}), ...(lifeForCost ? { lifeForCost: true } : {}) } });
        if (e.rest) manual(`the cards not played go ${e.rest.replace(/_/g, ' ')} when the time to play them is over — do that by hand`);
        return;
      }
      case 'may_play': {
        const who = players(e.who, i);
        // ("A creature spell from among cards exiled with this": those are in exile.)
        // "You may cast that card for as long as it remains exiled" (after exiling it): wherever that card is now.
        // "That card" is what the effect before moved (the card just exiled), not the permanent the trigger was about.
        const justMoved = e.what.quantifier === 'that' && !e.what.zone && Array.isArray(lastAffected) ? lastAffected.filter((x) => moved[x] && moved[x] !== 'battlefield' && moved[x] !== 'gone') : [];
        const thatZone = e.what.quantifier === 'that' ? zoneNow(context.iid ?? firstTargetIid() ?? '') : undefined;
        const iids = justMoved.length ? justMoved : objects({ ...e.what, zone: e.what.zone ?? (e.what.exiledWith ? 'exile' : thatZone && thatZone !== 'battlefield' && thatZone !== 'gone' ? (thatZone as Zone) : 'graveyard') }, i);
        if (!who || who.length !== 1 || iids === null) return manual(`may ${e.mode} ${describeSpec(e.what)}`);
        // "A spell cast (by an opponent) this way costs {2} more": part of the permission, added when the cost is worked out (601.2f).
        const more = e.costChange && /^\+(\{[^}]+\})+$/.test(e.costChange) && (e.costChangeFor !== 'opponent' || who[0] !== me) ? e.costChange.slice(1) : undefined;
        // (Where the cards are now: one that leaves that zone is a new object, 400.7, and the permission is over.)
        const zones = [...new Set(iids.map((x) => zoneNow(x)))];
        const at = zones.length === 1 && (zones[0] === 'exile' || zones[0] === 'graveyard' || zones[0] === 'hand') ? { zone: zones[0] as 'exile' | 'graveyard' | 'hand' } : {};
        const tiedTo = (e.until === 'while_source_on_battlefield' || e.until === 'while_you_control_source') && item.source.iid ? { source: item.source.iid } : {};
        const among = e.what.exiledWith === 'this' && item.source.iid && !sourceReplaced && zoneNow(item.source.iid) === 'battlefield' ? { with: { source: item.source.iid, fits: e.what }, zone: 'exile' as const } : {};
        if (iids.length || 'with' in among) out.overlayEvents.push({ type: 'may_play', grant: { iids, seat: who[0], mode: e.mode, until: e.until, by: me, turn: table.turn, ...at, ...among, ...tiedTo, ...(e.free ? { free: true } : {}), ...(e.anyManaType ? { anyManaType: e.anyManaType } : {}), ...(e.limit !== undefined ? { limit: e.limit, sourceName: item.source.name } : {}), ...(e.during !== undefined ? { when: e.during } : {}), ...(more ? { extra: more } : {}) } });
        if (e.costChange && !more && !(e.costChangeFor === 'opponent' && who[0] === me)) manual(`it costs ${e.costChange.replace(/^\+/, '')} more to cast this way — pay that by hand`);
        return;
      }
      case 'copy_spell': {
        // 707.10: copies go on the stack with the same choices (modes, targets, X).
        const times = e.times === undefined ? 1 : amount(e.times);
        if (times === null) return manual('copy the spell (how many times?)');
        const q = e.what.quantifier;
        const originals: StackItem[] = [];
        // 707.9: the copy's "except …" rides on the copy and shapes the token a permanent spell's copy becomes.
        const ex = e.exceptions ? { exceptions: e.exceptions } : {};
        // The copies this effect makes are numbered after the ones this item already made.
        const copiesBefore = out.stackEvents.reduce((k, ev) => k + (ev.type === 'copy' ? ev.times : 0), 0);
        // 707.10: the copy is controlled by the player who put it on the stack: the one the words say copies
        // (`who`, else the player an enclosing "that player may …" is about), else this item's controller.
        const copier = e.who ? players(e.who, i) : [mayBy ?? me];
        if (!copier || copier.length !== 1) return manual('copy the spell (who copies it?)');
        const by = copier[0];
        // "Whenever you cast a … spell, copy it": the spell the trigger is about, while it is still on the stack.
        const thatSpell = context.stackId ?? (q === 'that' && context.castIid ? (ctx.stackItems ?? []).find((x) => x.kind === 'spell' && !x.copy && x.source.iid === context.castIid)?.id : undefined);
        if (q === 'this' && item.kind !== 'spell') {
          // "When you cast this spell, copy it": the trigger copies the spell it came from (still on the stack
          // below it), not itself; countered meanwhile, it is copied as it last was there (608.2h).
          const cast = (x: StackItem) => x.kind === 'spell' && !x.copy && x.source.iid === item.source.iid;
          const spell = (ctx.stackItems ?? []).find(cast), gone = spell ? undefined : (ctx.goneItems?.() ?? []).filter(cast).pop();
          if (spell) { out.stackEvents.push({ type: 'copy', id: spell.id, times, by, ...ex }); originals.push(spell); }
          else if (gone) { out.stackEvents.push({ type: 'copy', item: gone, times, by, ...ex }); originals.push(gone); }
        }
        else if (q === 'this') { out.stackEvents.push({ type: 'copy', item, times, by, ...ex }); originals.push(item); }
        else if (q === 'that' && thatSpell) {
          const here = ctx.stackItems?.find((x) => x.id === thatSpell);
          const o = here ?? (ctx.goneItems?.() ?? []).filter((x) => x.id === thatSpell).pop();
          // (Who resolves without saying what is on the stack, a sandbox, looks it up by its id.)
          if (!o && (ctx.goneItems || ctx.stackItems)) return manual('copy that spell (it left the stack long ago)');
          out.stackEvents.push({ type: 'copy', ...(here || !o ? { id: thatSpell } : { item: o }), times, by, ...ex });
          if (o) originals.push(o);
        }
        else {
          const ids = (legal[`t${i}`] ?? []).flatMap((t) => ('stackId' in t ? [t.stackId] : []));
          if (!ids.length) return manual(`copy ${describeSpec(e.what)}`);
          for (const id of ids) { out.stackEvents.push({ type: 'copy', id, times, by, ...ex }); const o = ctx.stackItems?.find((x) => x.id === id); if (o) originals.push(o); }
        }
        // 707.10c: "You may choose new targets for the copy": asked for each copy, as it's made.
        if (e.newTargets) {
          let nth = copiesBefore;
          ask_each: for (const original of originals) {
            for (let k = 0; k < times; k++, nth++) {
              if (!targetSlots(original.effects).length) continue;
              const next = newTargetsFor(original, by, '707.10c', `${times > 1 ? `copy ${k + 1} of ` : 'the copy of '}${original.source.name}`);
              if (next === undefined) { manual('the copies may have new targets: change them on the stack if you want'); break ask_each; }
              if (next) (out.copyTargets ??= []).push({ nth, targets: next });
            }
          }
        }
        return;
      }
      case 'fight': {
        // 701.14: each deals damage equal to its power to the other, at the same time.
        const pick = (spec: ObjectSpec, slot: string): string | null | undefined => {
          if (TARGETED_OBJECT.has(spec.quantifier)) {
            const t = (legal[slot] ?? []).find((x) => 'iid' in x);
            return t && 'iid' in t ? t.iid : null;
          }
          const got = objects(spec, i);
          return got === null ? undefined : got[0] ?? null;
        };
        const a = pick(e.a, `t${i}`);
        const b = pick(e.b, TARGETED_OBJECT.has(e.a.quantifier) ? `u${i}` : `t${i}`);
        if (a === undefined || b === undefined) return manual('fight (choose which creatures)');
        const creature = (iid: string | null): iid is string => !!iid && zoneNow(iid) === 'battlefield' && /\bcreature\b/i.test(charsNow(iid)?.typeLine ?? typeLineOf(table, iid));
        // 701.14b: if either isn't a creature on the battlefield any more, no damage is dealt to or by it.
        if (!creature(a) || !creature(b)) return;
        const power = (iid: string) => {
          const c = charsNow(iid)?.power;
          if (c !== undefined) return c;
          const card = table.cards[iid];
          return currentPT(card, table.defs[defIdOf(card)], ctx.overlay)?.power ?? 0;
        };
        const pa = Math.max(0, power(a)), pb = Math.max(0, power(b));
        // 701.14c: a creature fighting itself deals damage to itself twice.
        damageFrom = out.tableEvents.length;
        if (a === b) { damageTo({ iid: a }, pa * 2, a); return; }
        damageTo({ iid: b }, pa, a);
        damageTo({ iid: a }, pb, b);
        return;
      }
      case 'keyword_action': {
        // 614.1a: "if you would proliferate, proliferate twice instead": the replacing actions are done instead; each such
        // effect applies once to the event (614.5), so the ones done instead are not replaced by it again.
        const already = (e as { replacedBy?: string[] }).replacedBy ?? [];
        const doers = players(e.who ?? 'you', i);
        const inst = doers?.length === 1 ? ctx.rules?.actionInstead?.(doers[0], e.name, already) : null;
        if (inst) {
          if (!inst.effects.every((x) => x.kind === 'keyword_action' && x.name.toLowerCase() === e.name.toLowerCase())) return manual(`${inst.source}: replaces ${e.name} — do what it says instead by hand`);
          run(inst.effects.map((x) => ({ ...x, replacedBy: [...already, inst.sourceIid] }) as unknown as Effect), false);
          return;
        }
        // 701.40, 701.58, 701.62: "… the creatures manifested this way": what this item put face down so far is its "those" (a repeat adds up).
        const faceDownMade = /^(manifest|manifest dread|cloak)$/.test(e.name);
        const onField = faceDownMade ? new Set(Object.keys(moved).filter((x) => moved[x] === 'battlefield')) : null;
        const done = keywordAction(e, i, kh);
        if (onField) { manifestedHere = [...manifestedHere, ...Object.keys(moved).filter((x) => moved[x] === 'battlefield' && !onField.has(x))]; if (manifestedHere.length) lastAffected = manifestedHere; }
        // "Goad all creatures your opponents control. Until your next turn, those creatures can't block": "those" are the ones just goaded.
        if (e.name === 'goad' && e.what && typeof e.what === 'object' && e.what.quantifier === 'each') { const got = objects(e.what, i); if (got?.length) lastAffected = got; }
        return done;
      }
      case 'repeat': {
        const n = amount(e.times);
        if (n === null) return manual('repeat …');
        // (More passes than a step may ever do: given up now, not after seconds of a screen that doesn't answer.)
        if (n > BUDGET.rounds && e.effects.length) throw new EngineStuck(`resolving ${item.text || 'an ability'}`);
        // One at a time: each pass is an event of its own (603.2c).
        for (let k = 0; k < n; k++) { if (k) { newEvent(); nextStep(); passNo++; } run(e.effects, false); }
        return;
      }
      case 'extra_combat': {
        // 500.8: "there's an additional combat phase after this one" (Aurelia, Karlach).
        if (e.untap) { const iids = objects(e.untap, i); if (iids?.length) out.tableEvents.push({ type: 'tap', seat: me, iids, tapped: false }); }
        // "After this main phase, an additional combat phase followed by an additional main phase" (500.8).
        out.overlayEvents.push({ type: 'extra_combat', ...(srcName ? { source: srcName } : {}), ...(e.thenMainPhase ? { thenMain: true } : {}), ...(e.only ? { only: { what: e.only, by: me, ...(srcName ? { source: srcName } : {}) } } : {}) });
        return;
      }
      case 'extra_turn': {
        const who = players(e.who, i);
        if (!who) return manual('an extra turn (whose?)');
        for (const seat of who) out.overlayEvents.push({ type: 'extra_turn', seat, ...(srcName ? { source: srcName } : {}), ...(e.noPowerUp ? { noPowerUp: true } : {}) });
        return;
      }
      case 'rule': {
        // A one-shot rule on objects for a while (611.2): "target creature can't block this turn".
        const what = 'what' in e.rule ? (e.rule as { what?: ObjectSpec }).what : undefined;
        // "Target opponent gains control of …", "each player gains control of all creatures they own": an effect that
        // changes control (613.1b, layer 2), like "gain control", with somebody other than "you" getting it.
        if (e.rule.kind === 'control' && what) {
          const iids = objects(what, i);
          if (iids === null) return manual('a change of control (of what?)');
          const to = e.rule.who === 'its_owner' ? null : players(e.rule.who, i);
          if (e.rule.who !== 'its_owner' && to?.length !== 1) return to && !to.length ? undefined : manual('a change of control (who gets it?)');
          for (const iid of iids) {
            const controller = to ? to[0] : table.cards[iid].owner;
            // Already that player's, with nothing that could ever change it back: nothing to keep track of.
            if (controllerNow(iid) === controller && table.cards[iid].owner === controller && !(ctx.overlay?.effects ?? []).some((x) => x.kind === 'control' && x.iid === iid) && !Object.values(table.cards).some((c) => c.attachedTo === iid)) continue;
            out.overlayEvents.push({ type: 'effect', effect: { kind: 'control', iid, controller, until: e.duration, by: me, turn: table.turn, source: item.source.iid } });
            controlNow[iid] = controller;
          }
          return;
        }
        // A rule about players ("your life total can't change", "target player can't cast spells this turn"):
        // kept beside the table for its duration, from each affected player's own point of view.
        const ruleWho = 'who' in e.rule ? (e.rule as { who?: Who }).who : undefined;
        // ("Your opponents can't cast noncreature spells this turn" names the players and describes the spells:
        // still a rule about players. "Spells you control can't be countered this turn": about its controller's spells.)
        const aboutSpells = !!what && typeof what === 'object' && what.noun === 'spell';
        // 615.12: "damage can't be prevented this turn": a rule about the game, not about any object or player; kept for its duration.
        if (!what && !ruleWho && e.rule.kind === 'cant' && e.rule.action === 'have_damage_prevented') { out.overlayEvents.push({ type: 'player_effect', effect: { seat: me, rule: e.rule as never, until: e.duration, by: me, turn: table.turn, source: item.source.name } }); return; }
        if (!ruleWho && aboutSpells) { out.overlayEvents.push({ type: 'player_effect', effect: { seat: me, rule: e.rule as never, until: e.duration, by: me, turn: table.turn, source: item.source.name, ...(e.next ? { next: true } : {}) } }); return; }
        if ((!what || typeof what !== 'object' || aboutSpells) && ruleWho) {
          // 601.2f: a cost change's "who" says whose spells it is about (yours, your opponents', everyone's): nobody is chosen.
          const who = e.rule.kind === 'cost_change' && (ruleWho as string) === 'opponent' ? opponents : e.rule.kind === 'cost_change' && (ruleWho as string) === 'any' ? live : players(ruleWho, i);
          if (!who) return manual(`${e.rule.kind.replace(/_/g, ' ')} ${e.duration.replace(/_/g, ' ')} (who?)`);
          // "… can't cast spells with the same name as that creature": the name is the one it had now (Reflector Mage), kept on the rule.
          const thatName = aboutSpells && (what as ObjectSpec).sameNameAs === 'that' ? (() => { const t = firstTargetIid() ?? context.iid; const c = t ? table.cards[t] : undefined; return c && !c.faceDown ? charsNow(t!)?.name || objInfo(table, t!)?.name : undefined; })() : undefined;
          const rule = thatName ? { ...e.rule, what: { ...(what as ObjectSpec), sameNameAs: undefined, named: [thatName] } } : e.rule;
          if (aboutSpells && (what as ObjectSpec).sameNameAs === 'that' && !thatName) return manual(`${e.rule.kind.replace(/_/g, ' ')} spells with that name (which name?)`);
          for (const seat of who) out.overlayEvents.push({ type: 'player_effect', effect: { seat, rule: { ...rule, who: 'you' } as never, until: e.duration, by: me, turn: table.turn, source: item.source.name, ...(e.next ? { next: true } : {}) } });
          return;
        }
        if (!what || typeof what !== 'object') return manual(`${e.rule.kind.replace(/_/g, ' ')} ${e.duration.replace(/_/g, ' ')}`);
        // 611.2c: an untargeted "creatures can't block this turn" changes no characteristic and no controller: a rule
        // of the game for its duration, so it also binds the ones that arrive later. Kept like a rule about a player.
        // (Also "creatures your opponents control attack each combat if able", ruling on Kardur, Doomscourge.)
        if (((e.rule.kind === 'cant' && (e.rule.action === 'block' || e.rule.action === 'attack')) || (e.rule.kind === 'must' && e.rule.action === 'attack')) && what.quantifier === 'each' && e.duration !== 'until_controllers_next_untap' && !/"(target|that|chosen)/.test(JSON.stringify(what))) {
          out.overlayEvents.push({ type: 'player_effect', effect: { seat: me, rule: e.rule as never, until: e.duration, by: me, turn: table.turn, source: item.source.name } });
          return;
        }
        const iids = objects(what, i);
        if (iids === null) return manual(`${e.rule.kind.replace(/_/g, ' ')} ${e.duration.replace(/_/g, ' ')}`);
        // 608.2h, 107.3: "base power and toughness X/X": the numbers are worked out once, now. The lasting rule keeps
        // them as numbers: later nothing knows this ability's X.
        let rule = e.rule;
        if (rule.kind === 'set_pt' || rule.kind === 'pump_all') {
          const [power, toughness] = [rule.power, rule.toughness].map((n) => (n === undefined ? undefined : amount(n)));
          if (power === null || toughness === null) return manual(`${rule.kind === 'set_pt' ? 'base power and toughness' : 'power and toughness change'} ${e.duration.replace(/_/g, ' ')} (the engine can't work out the numbers)`);
          rule = { ...rule, ...(power !== undefined ? { power } : {}), ...(toughness !== undefined ? { toughness } : {}) } as typeof rule;
        }
        // "During its controller's next untap step": timed by that permanent's controller, not this effect's.
        for (const iid of iids) out.overlayEvents.push({ type: 'effect', effect: { kind: 'rule', iid, rule, until: e.duration, by: e.duration === 'until_controllers_next_untap' ? (table.cards[iid] ? controllerNow(iid) : me) : me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'change_targets': {
        // 115.7: the controller of this effect may choose new legal targets for the targeted spell or
        // ability (one at a time, each staying legal). Choosing nothing keeps a target as it is.
        // ("For each other spell and ability", "any number of other spells": not targeted, each of them in turn.)
        const those = TARGETED_OBJECT.has(e.what.quantifier) ? (legal[`t${i}`] ?? []).flatMap((t) => ('stackId' in t ? [t.stackId] : []))
          : (ctx.stackItems ?? []).filter((x) => x.id !== item.id && Object.values(x.targets).some((ts) => ts.length) && stackItemFits(table, x, { ...e.what, quantifier: 'a' }, me, ctx.charsOf)).map((x) => x.id);
        for (const id of those) {
          const target = ctx.stackItems?.find((x) => x.id === id);
          if (!target) continue;
          if (e.what.singleTarget && targetSlots(target.effects).reduce((n, sl) => n + (target.targets[sl.slot]?.length ?? 0), 0) !== 1) { manual(`${target.source.name} has more than one target`); continue; }
          const next = newTargetsFor(target, me, '115.7', target.source.name, !!e.what.singleTarget, e.to?.quantifier === 'this' ? item.source.iid ?? '' : undefined);
          if (next === undefined) return manual(`change the target of ${target.source.name}`);
          if (next) out.stackEvents.push({ type: 'fix_targets', own: true, seat: me, id: target.id, targets: next, reason: `new targets from ${item.source.name} (115.7)` });
        }
        return;
      }
      case 'add_mana': {
        // A spell or ability that adds mana as it resolves (a ritual): into that player's floating mana.
        const who = e.who ? players(e.who, i) : [me];
        if (!who) return manual('add mana (who?)');
        // "That much mana", "an amount equal to that spell's mana value": numbers only this resolution knows.
        const n = e.amount !== undefined && typeof e.amount !== 'number' ? amount(e.amount) : undefined;
        if (n === 0) return; // "add that much": none when the number is 0
        // The player is settled here ("target player adds …"), so the mana itself is plain.
        const plain = { ...e, ...(n !== undefined && n !== null ? { amount: n } : {}) };
        delete (plain as { who?: Who }).who;
        const total = typeof plain.amount === 'number' ? plain.amount : plain.amount === undefined ? 1 : null;
        const syms = e.produces.flatMap((p) => p.match(/\{[WUBRGC]\}/g) ?? []);
        for (const seat of who) {
          // 106.1b, 608.2d: "one mana of any color", "{R} or {G}": which one is chosen as this resolves, and everybody knows it.
          // ("One of these" and "any one color" are asked where the mana is made, rules/engine/manaBoost.ts.)
          const kinds = e.choice === 'any_color' ? COLOURS : [];
          if (kinds.length && total && !e.produces.some((p) => !/^\{[WUBRG]\}$/.test(p))) {
            const a = ask({ kind: 'choose_option', seat, options: kinds, text: `${seatName(seat)}: ${srcName} — add ${total === 1 ? 'one mana' : `${total} mana`} of which color?`, ask: askKey('manaColour', { count: total }, { src: srcName }), optionAsks: kinds.map(colourAsk) });
            const sym = typeof a === 'number' && kinds[a] ? `{${'WUBRG'[COLOURS.indexOf(kinds[a])]}}` : null;
            if (sym) { (out.mana ??= []).push({ seat, effect: { ...plain, produces: [sym], amount: total, choice: undefined } as typeof e }); continue; }
          }
          // "In any combination of {R} and/or {G}": the player says how much of each.
          if (e.choice === 'any_combination' && total !== null && syms.length >= 2 && syms.length === e.produces.length) {
            // Three colors or more: one question that splits it, an even split to begin with (any of them may get none).
            if (syms.length > 2 && total > 0) {
              const d = ask({ kind: 'divide', seat, total, split: true, parts: syms.map((sym) => ({ id: sym, label: sym })), preset: syms.map((_, k) => Math.floor(total / syms.length) + (k < total % syms.length ? 1 : 0)),
                text: `${seatName(seat)}: ${srcName} — ${total} mana in any combination of ${syms.join(' and/or ')}: how much of each?`, ask: askKey('manaSplitAll', { x: total, syms: { all: syms, or: true } }, { src: srcName }) });
              if (Array.isArray(d)) { (d as number[]).forEach((k, n) => { if (k > 0) (out.mana ??= []).push({ seat, effect: { ...plain, produces: [syms[n]], amount: k, choice: undefined } as typeof e }); }); continue; }
              (out.mana ??= []).push({ seat, effect: plain as typeof e });
              continue;
            }
            let left = total;
            const parts: [string, number][] = [];
            for (const sym of syms.slice(0, -1)) {
              if (left <= 0) break;
              const a = ask({ kind: 'number', max: left, seat, text: `${seatName(seat)}: ${srcName} — ${left} mana in any combination of ${syms.join(' and/or ')}: how many ${sym}?`, ask: askKey('manaSplit', { x: left, syms: { all: syms, or: true }, sym }, { src: srcName }) });
              if (typeof a !== 'number') { parts.length = 0; left = -1; break; }
              const k = Math.max(0, Math.min(left, Math.floor(a)));
              parts.push([sym, k]);
              left -= k;
            }
            if (left >= 0) {
              if (left > 0) parts.push([syms[syms.length - 1], left]);
              for (const [sym, k] of parts) if (k > 0) (out.mana ??= []).push({ seat, effect: { ...plain, produces: [sym], amount: k, choice: undefined } as typeof e });
              continue;
            }
          }
          (out.mana ??= []).push({ seat, effect: plain as typeof e });
        }
        return;
      }
      case 'join_attack': {
        // 508.4: it becomes an attacking creature without having attacked (no attack triggers, no costs or restrictions).
        const iids = objects(e.what, i);
        const combat = combatNow ?? ctx.overlay?.combat;
        if (iids === null || !combat) return iids?.length === 0 ? undefined : manual(effectWords(e));
        // 506.3b: only a creature of the attacking player can be an attacking creature; one that already attacks stays as it is.
        const join = iids.filter((iid) => zoneNow(iid) === 'battlefield' && controllerNow(iid) === combat.attackingSeat
          && !combat.attackers.some((a) => a.iid === iid) && /\bcreature\b/i.test(charsNow(iid)?.typeLine ?? typeLineOf(table, iid)));
        if (!join.length) return;
        const whom = attackWhomEach(e.whom, join);
        if (!whom) return manual(effectWords(e));
        combatNow = { ...combat, attackers: [...combat.attackers, ...join.map((iid, k) => ({ iid, ...whom[k], blockedBy: [], blocked: false }))] };
        out.overlayEvents.push({ type: 'combat', combat: combatNow });
        return;
      }
      case 'phase_out': {
        // 702.26: they phase out (with what's attached to them), treated as though they don't exist
        // until their controller's next untap step. Not a zone change: nothing triggers.
        const iids = objects(e.what, i);
        if (iids === null) return manual('phase out (choose which)');
        const here = iids.filter((x) => zoneNow(x) === 'battlefield');
        if (here.length) out.tableEvents.push({ type: 'phase', seat: me, iids: here, out: true });
        for (const x of here) moved[x] = 'phased' as ZoneId;
        return;
      }
      case 'exile_if_dies': {
        // 614.1a: "if it would die this turn, exile it instead": a replacement effect on those permanents
        // for a while (rules/engine/replace.ts sends them to exile instead of the graveyard).
        const iids = objects(e.what, i);
        if (iids === null) return manual('if it would die this turn, exile it instead');
        for (const iid of iids) out.overlayEvents.push({ type: 'effect', effect: { kind: e.leaves ? 'exile_if_leaves' : 'exile_instead', iid, until: e.duration, by: me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'regenerate': {
        // 701.15a: a shield until end of turn: the next time it would be destroyed, instead it's tapped,
        // its damage is removed and it leaves combat (rules/engine/run.ts applies it).
        const iids = objects(e.what, i);
        if (iids === null) return manual('regenerate (choose which)');
        for (const iid of iids) out.overlayEvents.push({ type: 'effect', effect: { kind: 'regen', iid, until: 'end_of_turn', by: me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'transform': {
        // 701.28: only a transforming double-faced card can; anything else stays as it is (701.28c).
        const iids = objects(e.what, i);
        if (iids === null) return manual('transform (choose which)');
        for (const iid of iids) {
          const c = table.cards[iid];
          if (!c || zoneNow(iid) !== 'battlefield' || (table.defs[c.defId]?.faces?.length ?? 0) < 2) continue;
          // 701.27e: a face that is an instant or sorcery can't be turned up on the battlefield (a modal card's other half).
          if (/\b(instant|sorcery)\b/i.test((table.defs[c.defId]?.faces?.[c.faceIndex === 0 ? 1 : 0]?.typeLine ?? '').split(' — ')[0])) continue;
          // 701.27g: its own ability doesn't transform it when it has transformed since that ability went on the stack.
          if (iid === item.source.iid && item.kind !== 'spell' && (item.sourceTransformed || out.tableEvents.some((x) => x.type === 'transform' && x.iid === iid))) continue;
          out.tableEvents.push({ type: 'transform', seat: c.controller, iid });
          // "As this transforms into …": part of the transformation itself (no trigger, nothing to respond to).
          const extra = ctx.asTransforms?.(iid) ?? [];
          if (extra.length) run(extra, false);
        }
        return;
      }
      case 'reflexive': {
        // 603.12: "When you do, …" triggers when the action before it was done; it goes on the stack
        // with its own targets, chosen then.
        if (tally.did === false && e.amount === undefined) return;
        // "When you discard one or more nonland cards this way, … that many": the number goes with the new trigger.
        const carried = e.amount !== undefined ? amount(e.amount) : undefined;
        if (carried === null) return manual('a "when you do" trigger whose number the engine can\'t work out');
        if (carried !== undefined && carried <= 0) return;
        // "When you create a … token this way": one trigger for each token made (603.2c, 603.12a).
        // (As many as really were made: a doubled one too, and none for a token of another kind made instead, 614.1a.)
        const made = e.each ? wholeBoard() : undefined;
        const times = !e.each ? 1 : made ? made.table.players.flatMap((p) => p.zones.battlefield).filter((x) => { const o = table0.cards[x] ? null : made.charsOf(x); return !!o && fitsObject({ ...e.each!, quantifier: 'a' }, o, { controller: me, sourceIid: item.source.iid }) === true; }).length : madeFitting(e.each, me).length;
        // "That creature" in it is what the action was done to (the creature sacrificed), as it last was (608.2h);
        // on a trigger about its own source too, where the source would be "this".
        const own = ownThat === '@created' ? (twins.size ? [] : createdNow) : ownThat ?? [];
        const acted = own.length ? own : Array.isArray(lastAffected) && lastAffected.length && (context.iid === undefined || (context.iid === item.source.iid && !lastAffected.includes(context.iid))) ? lastAffected : null;
        const was = acted && moved[acted[0]] && moved[acted[0]] !== 'battlefield' ? charsNow(acted[0]) ?? objInfo(table, acted[0]) : null;
        const lki = was ? { lki: lastKnown(zoneOf(table, acted![0])?.zone === 'battlefield' ? asItLeft(table, ctx.overlay, acted![0], was) : was) } : {};
        for (let n = 0; n < times; n++) (out.reflexive ??= []).push({ effects: e.effects, context: { ...context, reflexive: true, ...(tally.die_result !== undefined ? { die: tally.die_result } : {}), ...(carried !== undefined ? { amount: carried } : {}), ...(acted ? { iid: acted[0], ...(context.iid === undefined ? { iids: acted } : {}), ...lki } : {}) } });
        return;
      }
      case 'remove_counters': {
        // The record's object is `what`; older records say `from` (as the cost does).
        const spec = (e.what ?? (e as unknown as { from?: ObjectSpec }).from) as ObjectSpec | undefined;
        const iids = spec ? objects(spec, i) : null;
        if (iids === null) return manual(`remove ${e.amount === 'all' ? 'all' : e.amount === 'any_number' ? 'any number of' : amountWords(e.amount)} ${e.counter} counter(s)`);
        // "If you do" (118.12): done when every counter it says came off as many objects as it says.
        const took: number[] = [];
        const done = (each: number) => { tally.did = took.filter((k) => k >= each).length >= (['a', 'chosen', 'another'].includes(spec!.quantifier) && typeof spec!.count === 'number' ? Math.max(1, spec!.count) : 1); };
        if (e.amount === 'any_number') {
          // "Remove any number of counters from …": how many of each kind is the controller's choice.
          for (const iid of iids) {
            const kinds = (e.counter === 'any' ? Object.keys(table.cards[iid]?.counters ?? {}) : [e.counter]).filter((k) => countersNow(iid, k) > 0);
            for (const k of kinds) {
              const have = countersNow(iid, k);
              const a = ask({ kind: 'number', max: have, seat: me, text: `${seatName(me)}: ${srcName} — remove how many ${k} counters from ${called(iid, 'it')}? (it has ${have})`, ask: askKey('removeHowMany', { counter: k, card: called(iid) || word('it'), x: have }, { src: srcName }) });
              if (typeof a !== 'number') { manual(`remove any number of ${k} counters from ${called(iid, 'it')}`); continue; }
              const take = Math.max(0, Math.min(have, Math.floor(a)));
              if (take) { took.push(take); out.tableEvents.push({ type: 'counter', seat: me, iid, kind: k, delta: -take }); }
            }
          }
          done(1);
          return;
        }
        const n = e.amount === 'all' ? Infinity : amount(e.amount);
        if (n === null) return manual(`remove ${amountWords(e.amount as Amount)} ${e.counter} counter(s)`);
        for (const iid of iids) {
          const kinds = e.counter === 'any' ? Object.keys(table.cards[iid]?.counters ?? {}).filter((k) => countersNow(iid, k) > 0) : [e.counter];
          if (e.counter === 'any' && n !== Infinity && kinds.length > 1) {
            // 122.1: which kinds, and how many of each, is the controller's choice.
            const got = pickCounters([holderOf(iid)], n, { seat: me, who: seatName(me), src: srcName, verb: 'remove' }, ask);
            if (got === undefined) { manual(`remove ${n} counter(s) of your choice`); continue; }
            for (const c of got) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: c.kind, delta: -c.n });
            took.push(got.reduce((t, c) => t + c.n, 0));
            continue;
          }
          let off = 0;
          for (const k of kinds) {
            const take = Math.min(n, countersNow(iid, k));
            if (take > 0) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: k, delta: -take });
            off += take;
          }
          took.push(off);
        }
        done(n === Infinity ? 1 : n);
        return;
      }
      case 'move_counters': {
        // "Put those counters on this" about a permanent that left the battlefield: the counters it had as it
        // last existed there (608.2h) are put on the other; nothing is left to remove.
        if (e.from.quantifier === 'that' && context.iid && context.lki && !context.left?.includes(context.iid) && (context.returned === context.iid || zoneNow(context.iid) !== 'battlefield')) {
          const onto = objects(e.to, i, me, 'put the counters onto');
          if (onto === null) return manual(`put the counters it had onto ${describeSpec(e.to)}`);
          for (const [k, n] of Object.entries(context.lki.counters ?? {})) if (onto[0] && n > 0 && (e.counter === 'any' || e.counter === k)) out.tableEvents.push({ type: 'counter', seat: me, iid: onto[0], kind: k, delta: n });
          return;
        }
        // 122.5: remove from one, put the same number on the other (it's putting counters: doublers apply).
        // "If one or more counters are moved this way, … that much": the number moved is this ability's "that much", 0 with nothing to move or nowhere to.
        context.amount = 0;
        const fromIds = objects(e.from, i);
        // (Two targets: the second is its own slot, still legal or nothing moves, 608.2b.)
        const twoTargets = TARGETED_OBJECT.has(e.from.quantifier) && TARGETED_OBJECT.has(e.to.quantifier);
        const toIds = twoTargets ? (legal[`u${i}`] ?? []).flatMap((x) => ('iid' in x ? [x.iid] : [])) : objects(e.to, i, me, e.amount === 'any_number' ? 'move counters onto' : 'move the counters onto');
        if (fromIds === null || toIds === null) return manual(`move ${e.counter} counters`);
        let to = toIds[0];
        if (!to) return;
        // "Any number of counters onto other creatures" (a receiver chosen as it resolves): asked again while counters are left.
        const several = e.amount === 'any_number' && e.to.quantifier === 'chosen';
        for (let round = 0; to && round < 50; round++) {
        const movedBefore: number = context.amount ?? 0;
        for (const from of fromIds) {
          if (from === to) continue;
          const kinds = e.counter === 'any' ? Object.keys(table.cards[from]?.counters ?? {}).filter((k) => countersNow(from, k) > 0) : [e.counter];
          // 122.5: "move a counter" is one counter: with several kinds there, which is its controller's choice.
          const oneBy = e.counter === 'any' && e.amount !== 'all' && e.amount !== 'any_number' && kinds.length > 1 ? amount(e.amount) : null;
          const picked = oneBy === null ? null : pickCounters([holderOf(from, (k) => !ctx.rules?.countersBarred?.(to, k))], oneBy, { seat: me, who: seatName(me), src: srcName, verb: 'move' }, ask);
          if (picked === undefined) { manual(`move ${amountWords(e.amount as Amount)} counter(s) of your choice`); continue; }
          for (const k of kinds) {
            const have = countersNow(from, k);
            if (have <= 0 || (picked && !picked.some((c) => c.kind === k) && !ctx.rules?.countersBarred?.(to, k))) continue;
            // 122.5: a counter that can't be put on the second permanent isn't moved: it stays where it is.
            const barred = ctx.rules?.countersBarred?.(to, k);
            if (barred) { say(`${called(to, 'it')} can't have ${k} counters put on it (${barred}): none are moved, they stay on ${called(from, 'it')} (122.5)`); continue; }
            let n: number | null = e.amount === 'all' ? have : e.amount === 'any_number' ? null : picked ? picked.find((c) => c.kind === k)?.n ?? 0 : amount(e.amount);
            if (e.amount === 'any_number') {
              const a = ask({ kind: 'number', max: have, seat: me, text: `${seatName(me)}: move how many ${k} counters from ${called(from, 'it')} (it has ${have})?`, ask: askKey('moveHowMany', { counter: k, card: called(from) || word('it'), x: have }) });
              if (typeof a !== 'number') { manual(`move any number of ${k} counters`); continue; }
              n = a;
            }
            if (n === null) { manual(`move ${k} counters`); continue; }
            const take = Math.max(0, Math.min(have, n));
            if (!take) continue;
            context.amount += take;
            out.tableEvents.push({ type: 'counter', seat: me, iid: from, kind: k, delta: -take }, { type: 'counter', seat: me, iid: to, kind: k, delta: take });
          }
        }
        if (!several || context.amount === movedBefore || !fromIds.some((from) => countersNow(from, e.counter) > 0)) break;
        to = (objects(e.to, i, me, 'move more counters onto', true) ?? [])[0];
        }
        return;
      }
      case 'grant_player': {
        const who = players(e.who, i);
        if (!who) return manual(`${e.who.replace(/_/g, ' ')} gains ${e.keywords.join(', ')}`);
        for (const seat of who) out.overlayEvents.push({ type: 'player_effect', effect: { seat, keywords: e.keywords, until: e.duration ?? 'end_of_turn', by: me, turn: table.turn, source: item.source.name } });
        return;
      }
      case 'random_counter': {
        // "Choose a kind of counter at random that this doesn't have on it from among …": the kinds it lacks
        // are numbered and a die picks one (the engine has no randomness of its own: the table rolls).
        const iids = objects(e.what, i);
        if (!iids) return manual(`put a counter chosen at random (${e.among.join(', ')}) on it`);
        for (const iid of iids) {
          const kinds = e.among.filter((k) => countersNow(iid, k) <= 0);
          if (!kinds.length) continue;
          let k = 0;
          if (kinds.length > 1) {
            const r = ask({ kind: 'roll', seat: me, sides: kinds.length, text: `${seatName(me)}: ${srcName} — a counter at random: roll a d${kinds.length} (${kinds.map((x, n) => `${n + 1} ${x}`).join(', ')})`, ask: askKey('randomCounter', { x: kinds.length, list: kinds.map((x, n) => `${n + 1} ${x}`).join(', ') }, { src: srcName }) });
            if (typeof r !== 'number') { manual(`choose at random among ${kinds.join(', ')} and put a counter of that kind on it`); continue; }
            k = Math.min(kinds.length, Math.max(1, Math.floor(r))) - 1;
            out.tableEvents.push({ type: 'dice', seat: me, sides: kinds.length, result: k + 1, pick: true });
          }
          out.tableEvents.push({ type: 'counter', seat: me, iid, kind: kinds[k], delta: 1 });
        }
        lastAffected = iids;
        return;
      }
      case 'next_spell': {
        // "The next spell they cast this turn has cascade": kept on the player until they cast a spell (or the turn ends).
        const who = players(e.who, i);
        if (!who) return manual(`the next spell ${e.who.replace(/_/g, ' ')} casts this turn has ${e.keywords.join(', ')}`);
        for (const seat of who) out.overlayEvents.push({ type: 'player_effect', effect: { seat, nextSpell: e.keywords, until: 'end_of_turn', by: me, turn: table.turn, source: item.source.name } });
        return;
      }
      case 'multiply_damage': {
        // "Until your next turn, if a source would deal damage to that player or a permanent that player
        // controls, it deals double that damage instead": a replacement effect for a while (614.1a), kept on the player.
        const who = players(e.who, i);
        if (!who) return manual(`damage to ${e.who.replace(/_/g, ' ')} is multiplied by ${e.factor} ${e.duration.replace(/_/g, ' ')}`);
        for (const seat of who) out.overlayEvents.push({ type: 'player_effect', effect: { seat, damageFactor: e.factor, ...(e.permanentsToo ? { damagePermanentsToo: true } : {}), until: e.duration, by: me, turn: table.turn, source: item.source.name } });
        return;
      }
      case 'exile_not_graveyard': {
        // 614.1a, 614.6: for a while, those cards are exiled instead of going to the graveyard.
        out.overlayEvents.push({ type: 'player_effect', effect: { seat: me, exiledInstead: e.what, until: e.duration, by: me, turn: table.turn, source: item.source.name } });
        return;
      }
      case 'enter_tapped': {
        // 614.1c, 614.12: for a while, those permanents enter tapped ("you control" is this effect's controller).
        out.overlayEvents.push({ type: 'player_effect', effect: { seat: me, entersTapped: e.what, until: e.duration, by: me, turn: table.turn, source: item.source.name } });
        return;
      }
      case 'extra_land': {
        const who = players(e.who, i);
        if (!who) return manual('an additional land play (whose?)');
        for (const seat of who) out.overlayEvents.push({ type: 'player_effect', effect: { seat, extraLands: e.amount, until: e.duration ?? 'end_of_turn', by: me, turn: table.turn, source: item.source.name } });
        return;
      }
      case 'skip': {
        // 614.10: skipping is a replacement effect on the next such step, phase or turn.
        const who = players(e.who, i);
        if (!who) return manual(`skip the next ${e.step} (whose?)`);
        // (A skipped main phase isn't something the turn does by itself yet: said, not stored in silence.)
        if (e.step === 'main') return manual('skip that main phase by hand (614.10)');
        for (const seat of who) out.overlayEvents.push({ type: 'skip', seat, what: e.step, ...(srcName ? { source: srcName } : {}) });
        return;
      }
      case 'win_game':
      case 'lose_game': {
        const who = players(e.who, i);
        if (!who) return manual(e.kind === 'win_game' ? 'a player wins the game' : 'a player loses the game');
        // 104.2b / 104.3e: winning the game makes every opponent lose.
        // "Your opponents can't win the game" (104.3e doesn't happen for them).
        const barred = e.kind === 'win_game' ? who.map((x) => ctx.rules?.cantWin(x)).find(Boolean) : undefined;
        if (barred) return void out.manual.push(`${who.map(seatName).join(', ')} can't win the game (${barred})`);
        const losers = e.kind === 'lose_game' ? who : live.filter((x) => !who.includes(x));
        for (const seat of losers) {
          if (seat === GOLDFISH || !table.players[seat] || table.players[seat].lost) continue;
          out.tableEvents.push({ type: 'player_lost', seat, reason: e.kind === 'win_game' ? 'other_won' : 'card_effect' });
        }
        return;
      }
      case 'set_life': {
        // 119.5: becoming N life is gaining or losing the difference.
        const who = players(e.who, i);
        const n = amount(e.amount);
        if (!who || n === null) return manual(`life total becomes ${amountWords(e.amount)}`);
        for (const seat of who) {
          const now = lifeNow(seat);
          if (n !== now) life(seat, n - now);
        }
        return;
      }
      case 'level_up': {
        // 716.2: the Class becomes that level (it remembers it; abilities of that level and lower work).
        const src = sourceOnBattlefield();
        if (!src) return;
        out.tableEvents.push({ type: 'choose', seat: me, iid: src, key: 'level', value: String(e.to) });
        (out.gameEvents ??= []).push({ kind: 'level', obj: objInfo(table, src)!, level: e.to });
        return;
      }
      case 'trade_blocks': {
        // 509.1b, 506.4: each leaves combat and then blocks what the other was blocking, if each could block all of that now.
        // The attackers never stop being blocked; a creature that was out of combat for that moment does start to block (509.3a).
        const combat = combatNow ?? ctx.overlay?.combat, two = objects(e.what, i);
        if (two === null) return manual(effectWords(e));
        if (!combat || two.length < 2 || two.some((x) => !combat.blockers[x])) return say(`${srcName}: the two creatures aren't both blocking any more, so nothing changes`);
        const [a, b] = two, held = (x: string) => combat.blockers[x].filter((at) => combat.attackers.some((y) => y.iid === at));
        const why = ctx.rules?.cantBlockAll?.(a, held(b)) ?? ctx.rules?.cantBlockAll?.(b, held(a)) ?? null;
        if (why) return say(`${srcName}: nothing changes. ${why}`);
        const now = { [a]: held(b), [b]: held(a) }, { [a]: _a, [b]: _b, ...rest } = combat.blockers;
        const blockers = { ...rest, ...Object.fromEntries(Object.entries(now).filter(([, l]) => l.length)) };
        combatNow = { ...combat, blockers, attackers: combat.attackers.map((at) => ({ ...at, blockedBy: [...at.blockedBy.filter((x) => x !== a && x !== b), ...[a, b].filter((x) => now[x].includes(at.iid))] })) };
        out.overlayEvents.push({ type: 'combat', combat: combatNow });
        for (const x of [a, b]) {
          now[x].forEach((at, k) => { const obj = charsNow(x), attacker = charsNow(at); if (obj && attacker) (out.gameEvents ??= []).push({ kind: 'blocks', obj, attacker, ...(k ? { first: false } : {}) }); });
          (out.notes ??= []).push(now[x].length ? `${called(x)} now blocks ${now[x].map((at) => called(at)).join(', ')}` : `${called(x)} no longer blocks anything`);
        }
        return;
      }
      case 'remove_from_combat': {
        const iids = objects(e.what, i);
        if (iids === null) return manual('remove from combat (choose which)');
        if (iids.length) out.overlayEvents.push({ type: 'leave_combat', iids });
        return;
      }
      case 'reveal': {
        // 701.20: shown to everyone; nothing moves.
        const who = 'who' in e && e.who ? players(e.who, i) : [me];
        if (!who) return manual('reveal (who?)');
        for (const seat of who) {
          if (!hasCards(seat)) continue;
          if (e.what === 'hand') { const hand = cardsIn(seat, 'hand'); if (hand.length) out.tableEvents.push({ type: 'reveal', seat, iids: hand }); continue; }
          if (e.what === 'top_of_library') { const top = library[seat][0]; if (top) { out.tableEvents.push({ type: 'reveal', seat, iids: [top] }); lastAffected = [top]; /* "that card" from here on is the card just revealed, not the permanent the trigger was about */ context.iid = top; revealedTop = top; } continue; }
          const spec = e.what;
          // 701.20a: "reveal target face-down permanent": everyone is told what it is; it stays as it is.
          if (TARGETED_OBJECT.has(spec.quantifier) && (spec.zone === undefined || spec.zone === 'battlefield')) {
            for (const x of objects(spec, i) ?? []) if (zoneNow(x) === 'battlefield' && table.cards[x]?.faceDown) manual(`the engine shows everyone the face-down permanent: it is ${table.defs[table.cards[x].defId]?.name ?? 'a card'} (revealed, 701.20a)`);
            continue;
          }
          // "Reveal it" (608.2c, 701.20a): the one card an earlier step looked at or acted on, from where it is; never
          // a choice among the cards in hand (402.3). Unknown: left by hand.
          if (spec.quantifier === 'that') {
            const card = context.iid ?? (Array.isArray(lastAffected) && lastAffected.length === 1 ? lastAffected[0] : undefined);
            const at = card && table.cards[card] ? zoneNow(card) : undefined;
            if (!card || !at) { manual('reveal that card (which card?)'); continue; }
            if (at === 'library' || at === 'hand') { out.tableEvents.push({ type: 'reveal', seat, iids: [card] }); lastAffected = [card]; if (at === 'library') revealedTop = card; }
            continue;
          }
          // "Reveal a card from your hand or the top card of your library" (608.2d): first which of the two, asked without
          // showing the top card (401.2), when there is a card in both.
          const places = (spec.anyOf ?? []).filter((x) => x.zone === 'hand' || (x.zone === 'library' && x.position === 'top')).filter((x) => (x.zone === 'hand' ? cardsIn(seat, 'hand').length > 0 : library[seat].length > 0));
          let place = places[0];
          if (places.length > 1) {
            const a = ask({ kind: 'choose_option', seat, options: places.map((x) => (x.zone === 'hand' ? 'A card from your hand' : 'The top card of your library')), text: `${seatName(seat)}: ${srcName} — reveal which card?`, ask: askKey('revealWhich', undefined, { src: srcName }), optionAsks: places.map((x) => askKey(x.zone === 'hand' ? 'opt.fromHand' : 'opt.fromTop')) });
            if (a === undefined) { manual('reveal a card from your hand or the top card of your library'); continue; }
            place = places[a as number] ?? places[0];
          }
          if (spec.anyOf?.length && !place) { tally.did = false; thatIsNothing = true; continue; }
          // "Reveal a card from your hand": the player's choice among the cards that fit.
          const zone = place?.zone ?? spec.zone ?? 'hand', top = (place ?? spec).position === 'top';
          if (zone !== 'hand' && zone !== 'library') { manual('reveal it'); continue; }
          const pool = zone === 'hand' ? cardsIn(seat, 'hand') : library[seat].slice(0, top ? 1 : library[seat].length);
          const fit = pool.filter((x) => fitsSpec(table, x, { ...spec, anyOf: place ? undefined : spec.anyOf, zone, quantifier: 'a', controller: undefined, owner: undefined, noun: undefined, position: undefined }, seat, zoneNow, { chosen: chosenNow }));
          if (!fit.length && !(zone === 'hand' && pool.length && asksAnyway(table, [seat]))) { tally.did = false; thatIsNothing = true; continue; }
          const n = typeof spec.count === 'number' ? spec.count : 1;
          const a = fit.length <= n && zone === 'library' ? fit : ask({ kind: 'choose_objects', seat, among: fit, min: place ? Math.min(n, fit.length) : 0, max: n, reveal: true, text: `${seatName(seat)}: ${srcName} — reveal ${n === 1 ? 'a card' : `up to ${n} cards`}`, ask: askKey(n === 1 ? 'revealOne' : 'revealUpTo', { x: n }, { src: srcName }) });
          if (a === undefined) { manual('reveal a card'); continue; }
          const picked = (a as string[]).filter((x) => fit.includes(x)).slice(0, n);
          tally.did = picked.length > 0;
          if (picked.length) {
            out.tableEvents.push({ type: 'reveal', seat, iids: picked });
            lastAffected = picked;
            // "That card" from here on is the card just revealed (as for the top card above), unless the item is about another object.
            if (picked.length === 1 && (context.iid === undefined || context.iid === item.source.iid) && !firstTargetIid()) context.iid = picked[0];
            if (zone === 'library') revealedTop = picked[0];
          } else thatIsNothing = true;
        }
        return;
      }
      case 'search_player': {
        // 701.23a: whoever searches looks at all the cards of those zones; in a library, in no order that means anything.
        const who = players(e.who, i), of = players(e.of, i);
        const named = e.chosenName ? chosenNow.name : undefined;
        const most = e.upTo === 'all' ? Infinity : amount(e.upTo);
        if (!who || who.length !== 1 || !of || of.length !== 1 || most === null) return manual(`search a player's ${e.zones.join(', ')} for ${describeSpec(e.what)}`);
        const [seat, owner] = [who[0], of[0]];
        // "An opponent searching a library searches the top four cards instead": the rest of it isn't seen (701.23f).
        const limit = e.zones.includes('library') ? ctx.rules?.search(seat) ?? null : null;
        if (limit) out.manual.push(limit.top > 0 ? `${seatName(seat)} searches only the top ${limit.top} cards of the library (${limit.source})` : `${seatName(seat)} can't search libraries (${limit.source})`);
        const nameOf = (x: string) => called(x);
        const inZone = (z: Zone) => {
          const all = z === 'library' ? library[owner] : cardsIn(owner, z as 'hand' | 'graveyard');
          return z === 'library' ? (limit ? all.slice(0, limit.top) : [...all]).sort((a, b) => nameOf(a).localeCompare(nameOf(b))) : all;
        };
        const cards = e.zones.flatMap(inZone);
        // (An object with several names has the chosen one if one of them is it: 201.4d, 709.4a.)
        const judged = searchCandidates(table, owner, e.what, e.zones as ZoneId[], (ctx.charsOf as { everyType?: Set<string> } | undefined)?.everyType);
        const fit = e.chosenName && !named ? [] : cards.filter((x) => {
          const def = table.defs[table.cards[x].defId];
          return (!named || [def?.name, ...namesOf(def)].some((n) => n?.toLowerCase() === named.toLowerCase())) && (judged.fit.includes(x) || judged.unsure.includes(x));
        });
        const max = Math.min(most, fit.length);
        const min = e.upTo === 'all' ? fit.filter((x) => zoneNow(x) === 'graveyard').length : 0;
        const things = named ? (max === 1 ? `a card named ${named}` : `cards named ${named}`) : cardWords(e.what, true);
        const a = !cards.length ? { top: [] } : ask({ kind: 'dig', seat, cards, fit, min, max, to: e.to, rest: 'stay', reveal: false, text: `${seatName(seat)}: ${srcName} — search ${seatName(owner)}'s ${e.zones.join(', ')}${max ? `: take up to ${max} ${named ? things.replace(/^a card/, 'card') : `of the ${things}`}` : ': nothing there can be taken'} (${e.to})`,
          ask: askKey(max ? (named ? 'searchPlayerNamed' : 'searchPlayer') : 'searchPlayerNone', { whose: seatName(owner), zones: { all: e.zones.map((z) => word(`from_${z}`)) }, n: max, ...(named ? { name: named } : {}) }, { src: srcName }) });
        if (a === undefined) return manual(`search ${seatName(owner)}'s ${e.zones.join(', ')} for ${things}`);
        const found = ((a as { top?: string[] }).top ?? []).filter((x) => fit.includes(x)).slice(0, max);
        if (min) for (const x of fit) if (zoneNow(x) === 'graveyard' && !found.includes(x) && found.length < max) found.push(x);
        moveEach(found, e.to as ZoneId);
        if (e.zones.includes('library')) {
          if (!limit || limit.top > 0) (out.gameEvents ??= []).push({ kind: 'searched', seat, of: owner });
          (out.shuffles ??= []).push({ seat: owner });
        }
        lastAffected = found;
        tally.did = found.length > 0;
        return;
      }
      case 'look_at': {
        // 701.16-style: only the looking player sees the cards (nothing moves, nothing is revealed).
        const who = players(e.who, i);
        const of = e.of ? players(e.of, i) : who;
        if (!who || who.length !== 1 || !of || of.length !== 1) return manual('look at the cards');
        if (typeof e.what !== 'string') {
          // "Exile it face down and look at it" (406.3): the card this ability just moved, shown to that player alone.
          const seen = lastAffected, about = (e.what.quantifier === 'that' && Array.isArray(seen) ? seen : objects(e.what, i) ?? []).filter((x) => table.cards[x]);
          if (!about.length) { if (e.what.quantifier !== 'that' || Array.isArray(seen) && seen.length) return manual('look at the cards'); return; }
          const a = ask({ kind: 'dig', seat: who[0], cards: about, fit: [], min: 0, max: 0, to: 'none', rest: 'stay', reveal: false, text: `${seatName(who[0])}: ${srcName} — look at the face-down card${about.length === 1 ? '' : 's'}`, ask: askKey('lookFaceDown', undefined, { src: srcName }) });
          lastAffected = seen;
          if (a === undefined) return manual('look at the face-down card');
          return;
        }
        const cards = e.what === 'hand' ? cardsIn(of[0], 'hand') : e.what === 'top_of_library' ? library[of[0]].slice(0, 1) : null;
        if (cards === null) return manual('look at the cards');
        if (!cards.length) return;
        const a = ask({ kind: 'dig', seat: who[0], cards, fit: [], min: 0, max: 0, to: 'none', rest: 'stay', reveal: false, text: `${seatName(who[0])}: ${srcName} — look at ${e.what === 'hand' ? `${seatName(of[0])}'s hand` : `the top card of ${of[0] === who[0] ? 'your' : `${seatName(of[0])}'s`} library`}`, ask: askKey(e.what === 'hand' ? 'lookHand' : of[0] === who[0] ? 'lookTopYours' : 'lookTopOf', { whose: seatName(of[0]) }, { src: srcName }) });
        if (a === undefined) return manual(`look at ${e.what === 'hand' ? 'that hand' : 'the top card'}`);
        // 608.2c: "it" / "that card" in the steps after this is the card just looked at, ahead of the object the
        // trigger was about (as for a reveal of the top card).
        if (e.what === 'top_of_library') { lastAffected = cards; context.iid = cards[0]; delete context.iids; }
        return;
      }
      case 'choose': {
        const who = players(e.who, i);
        // "Each player chooses a creature type": every choice counts ("of a type chosen this way").
        if (who && who.length > 1 && ['color', 'creature_type', 'card_type', 'card_name', 'basic_land_type'].includes(e.choice)) {
          const picks: string[] = [];
          for (const seat of who) {
            if (!table.players[seat]) continue;
            const options = choiceOptions(table, e.choice, seat);
            const a = ask({ kind: 'choose_option', seat, options, ...(e.choice === 'card_name' ? { names: true as const } : {}), text: `${seatName(seat)}: ${srcName} — choose a ${e.choice.replace(/_/g, ' ')}`, ask: askKey(`choose_${e.choice}`, undefined, { src: srcName }), optionAsks: e.choice === 'color' ? options.map(colourAsk) : undefined });
            if (a === undefined) return manual(`each player chooses a ${e.choice.replace(/_/g, ' ')}`);
            const v = optionSaid(options, a);
            if (v && !picks.includes(v)) picks.push(v);
          }
          chosenNow[e.choice === 'card_name' ? 'name' : e.choice] = picks.join('|');
          return;
        }
        if (who && e.choice === 'number' && e.secret) {
          // Each in turn order, no one told what the others chose (their answers stay with the engine), then all at once (101.4).
          const chose: Record<number, number> = {};
          for (const seat of who) {
            const a = ask({ kind: 'number', seat, secret: true, text: `${seatName(seat)}: ${srcName} — choose a number in secret (all are revealed together)`, ask: askKey('secretNumber', undefined, { src: srcName }) });
            if (typeof a !== 'number') return manual('each player chooses a number in secret');
            chose[seat] = a;
          }
          tally.secretNumbers = chose;
          (out.notes ??= []).push(`${item.source.name}: ${who.map((s) => `${seatName(s)} chose ${chose[s]}`).join(', ')}`);
          return;
        }
        if (!who || who.length !== 1) return manual(`choose a ${e.choice.replace(/_/g, ' ')}`);
        const seat = who[0];
        if (e.choice === 'object') {
          // "Choose a creature": that object is "it" for the rest of this ability (not a target).
          if (!e.what) return manual('choose an object');
          // ("Choose a card in your graveyard. Exile it.": the question says what will become of it.)
          const next = effectAfter && 'what' in effectAfter && (effectAfter.what as ObjectSpec | undefined)?.quantifier === 'that' && ['exile', 'destroy', 'bounce', 'phase_out'].includes(effectAfter.kind) ? effectAfter : null;
          const own = e.what.controller === 'that_player' && context.player === seat && (e.what.zone === 'graveyard' || e.what.zone === 'hand') ? { ...e.what, controller: 'you' as const } : e.what.owner === 'that_player' && context.player === seat ? { ...e.what, owner: 'you' as const } : e.what;
          const picked = objects(TARGETED_OBJECT.has(e.what.quantifier) ? e.what : { ...own, quantifier: own.quantifier === 'up_to' || own.quantifier === 'any_number' ? own.quantifier : 'chosen' }, i, seat, next ? choiceVerb(next, { quantifier: 'that' }) : 'choose');
          if (picked === null) return manual(`choose ${describeSpec(e.what)}`);
          if (picked.length) { context.iid = picked[0]; context.iids = picked; lastAffected = picked; chosenThisWay.push(...picked.filter((x) => !chosenThisWay.includes(x))); }
          // Nothing to choose: "it" in the effects after this is nothing (not an object chosen earlier).
          else { delete context.iid; delete context.iids; lastAffected = []; thatIsNothing = true; }
          return;
        }
        if (e.choice === 'number') {
          // Collect evidence X (701.59a), written "choose a number; exile cards with total mana value that number or more":
          // the question says so, with what the graveyard holds.
          const text = collectsEvidence(item.effects)
            ? `${seatName(seat)}: ${srcName} — collect evidence X: choose X, then exile cards from your graveyard with total mana value X or more (your graveyard's cards add up to ${zonesOf(seat).graveyard.filter((x) => zoneNow(x) === 'graveyard').reduce((n, x) => n + (objInfo(table, x)?.manaValue ?? 0), 0)})`
            : `${seatName(seat)}: ${srcName} — choose a number`;
          // (701.59b: no more than its cards add up to: a cost that can't be paid can't be chosen.)
          const most = collectsEvidence(item.effects) ? zonesOf(seat).graveyard.filter((x) => zoneNow(x) === 'graveyard').reduce((n, x) => n + (objInfo(table, x)?.manaValue ?? 0), 0) : undefined;
          const a = ask({ kind: 'number', seat, text, ...(most !== undefined ? { max: most } : {}), ask: most !== undefined ? askKey('collectEvidenceX', { n: most }, { src: srcName }) : askKey('chooseNumber', undefined, { src: srcName }) });
          if (typeof a !== 'number') return manual('choose a number');
          tally.number_chosen = a;
          return;
        }
        if (e.choice === 'player' || e.choice === 'opponent') {
          const among = (e.choice === 'opponent' ? live.filter((x) => x !== seat) : live).filter((x) => x !== GOLDFISH || table.players.length === 1);
          if (!among.length) return;
          let pick = among[0];
          if (among.length > 1) {
            const a = ask({ kind: 'choose_objects', seat, among: among.map((x) => `p${x}`), min: 1, max: 1, text: `${seatName(seat)}: ${srcName} — choose ${e.choice === 'opponent' ? 'an opponent' : 'a player'}`, ask: askKey(e.choice === 'opponent' ? 'chooseOpponent' : 'choosePlayer', { card: srcName }) });
            if (a === undefined) return manual(`choose ${e.choice === 'opponent' ? 'an opponent' : 'a player'}`);
            const n = Number(((a as string[])[0] ?? '').slice(1));
            if (among.includes(n)) pick = n;
          }
          chosenSeat = pick;
          context.player = pick;
          chosenNow.player = String(pick);
          if (sourceOnBattlefield()) out.tableEvents.push({ type: 'choose', seat: me, iid: item.source.iid!, key: 'player', value: String(pick) });
          return;
        }
        const options = choiceOptions(table, e.choice, seat);
        const a = ask({ kind: 'choose_option', seat, options, ...(e.choice === 'card_name' ? { names: true as const } : {}), text: `${seatName(seat)}: ${srcName} — choose a ${e.choice.replace(/_/g, ' ')}`, ask: askKey(`choose_${e.choice}`, undefined, { src: srcName }), optionAsks: e.choice === 'color' ? options.map(colourAsk) : undefined });
        if (a === undefined) return manual(`choose a ${e.choice.replace(/_/g, ' ')}`);
        const value = optionSaid(options, a) ?? options[0] ?? '';
        const key = e.choice === 'card_name' ? 'name' : e.choice;
        chosenNow[key] = value;
        // A permanent remembers what was chosen for it ("the chosen type", 607.2d); a spell only while it resolves.
        const holder = sourceReplaced ? null : item.source.iid;
        if (holder && table.cards[holder] && zoneNow(holder)) out.tableEvents.push({ type: 'choose', seat: me, iid: holder, key, value });
        return;
      }
      case 'emblem': {
        // 114: an emblem in the command zone with these abilities, for the rest of the game.
        const who = players(e.who, i);
        if (!who) return manual('you get an emblem');
        const abilities = e.abilities.map((a) => (a.kind === 'triggered' || a.kind === 'static' || a.kind === 'activated' ? { ...a, zone: 'command' as const } : a));
        const def = { ...customTokenDef({ name: `${item.source.name} emblem`, typeLine: 'Emblem', abilities }), power: null, toughness: null };
        for (const seat of who) if (table.players[seat]) out.tableEvents.push({ type: 'token_create', seat, def, count: 1, emblem: true });
        return;
      }
      case 'must_attack_each_other': {
        // 508.1d, 611.2c: a requirement on whatever creatures each of them controls as attackers are declared, later ones too.
        // Each of the players still a legal target is bound (608.2b); "the other chosen player" is whoever was chosen with them.
        const bound = (legal[`p${i}`] ?? []).flatMap((t) => ('seat' in t ? [t.seat] : []));
        const chosen = (item.targets[`p${i}`] ?? []).flatMap((t) => ('seat' in t ? [t.seat] : []));
        for (const seat of bound) for (const other of chosen) {
          if (other === seat || !live.includes(other)) continue;
          out.overlayEvents.push({ type: 'player_effect', effect: { seat, rule: { kind: 'must', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, action: 'attack', whom: { seat: other } }, until: e.duration, by: me, turn: table.turn, source: item.source.name } });
          say(`Creatures ${seatName(seat)} controls attack ${seatName(other)} each combat if able`);
        }
        return;
      }
      case 'target': {
        // "Choose target opponent": nothing happens to them yet; they are "that player" from here on.
        const who = players(e.who, i);
        if (who?.length === 1) { context.player = who[0]; chosenSeat = who[0]; }
        return;
      }
      case 'turn_face_down': {
        // 708.2a: it becomes a 2/2 face-down creature with no name, types or abilities (it may be turned
        // face up for a morph or disguise cost it has). Not a zone change: counters and Auras stay.
        const iids = objects(e.what, i);
        if (iids === null) return manual('turn it face down');
        for (const iid of iids) {
          const c = table.cards[iid];
          if (!c || c.faceDown || zoneNow(iid) !== 'battlefield') continue;
          // 712.13: a double-faced permanent can't be turned face down: nothing happens.
          if ((table.defs[c.defId]?.faces?.length ?? 0) > 1) continue;
          out.tableEvents.push({ type: 'flip', seat: c.controller, iid, faceDown: true });
        }
        return;
      }
      case 'exchange_life': {
        let who = players(e.who, i);
        // "Two target players exchange life totals": both, or nothing happens (701.12a).
        const pair = e.who === 'target_player' && e.with === 'target_player' ? who : null;
        if (pair && pair.length !== 2) return;
        if (pair) who = [pair[0]];
        if (!who || who.length !== 1) return manual('exchange life totals (who?)');
        if (typeof e.with === 'string') {
          // 701.12c: each player gains or loses the life needed to reach the other's total.
          const other = pair ? [pair[1]] : players(e.with, i);
          if (!other || other.length !== 1) return manual('exchange life totals (with whom?)');
          const a = lifeNow(who[0]), b = lifeNow(other[0]);
          if (a === b || who[0] === other[0]) return;
          // 701.12a / 119.7–8: a player who can't gain (or lose) the life needed can't make the exchange: none of it happens.
          const stuck = [who[0], other[0]].find((p) => ctx.rules?.cantChangeLife?.(p, p === who[0] ? b - a : a - b));
          if (stuck !== undefined) { tally.did = false; return manual(`nothing is exchanged: ${seatName(stuck)}'s life total can't go ${(stuck === who[0]) === (b > a) ? 'up' : 'down'} (${ctx.rules!.cantChangeLife!(stuck, stuck === who[0] ? b - a : a - b)}, 701.12a)`); }
          life(who[0], b - a);
          life(other[0], a - b);
          return;
        }
        // 701.12g-style: the life total becomes the creature's toughness (a gain or loss of life), and its
        // toughness becomes the former life total (a toughness-setting effect, layer 7b, with no end).
        const iids = objects(e.with, i);
        if (iids === null) return manual('exchange your life total with its toughness');
        const iid = iids[0];
        const tough = iid ? (charsNow(iid)?.noPt ? undefined : charsNow(iid)?.toughness ?? (table.cards[iid] ? currentPT(table.cards[iid], table.defs[defIdOf(table.cards[iid])], ctx.overlay)?.toughness : undefined)) : undefined;
        if (!iid || zoneNow(iid) !== 'battlefield') return; // 701.12b: no exchange without both
        if (charsNow(iid)?.noPt) return; // 208.3, 701.12b: it has no toughness to exchange
        if (tough === undefined) return manual('exchange your life total with its toughness');
        const was = lifeNow(who[0]);
        if (was === tough) return;
        const stopped = ctx.rules?.cantChangeLife?.(who[0], tough - was);
        if (stopped) { tally.did = false; return manual(`nothing is exchanged: a life total can't go ${tough > was ? 'up' : 'down'} (${stopped}, 701.12g)`); }
        life(who[0], tough - was);
        out.overlayEvents.push({ type: 'effect', effect: { kind: 'becomes', iid, toughness: was, until: 'permanent', by: me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'trade_for_card': {
        // One of them no longer legal: neither happens. Both at once otherwise: no event between them.
        const at = (slot: string) => { const t = (legal[slot] ?? []).find((x) => 'iid' in x); return t && 'iid' in t ? t.iid : null; };
        const a = at(`t${i}`), b = at(`u${i}`);
        tally.did = false;
        if (!a || !b) return;
        if (!ctx.rules?.cantSacrifice(a, me)) { moveEach([a], 'graveyard', undefined, { sacrifice: true }); tally.sacrificed_this_way = (tally.sacrificed_this_way ?? 0) + 1; }
        toBattlefield([b], {}, i);
        tally.did = true;
        lastAffected = [b];
        return;
      }
      case 'exchange_control': {
        // 701.12b: both permanents change controllers at once, or nothing happens.
        const pick = (spec: ObjectSpec, slot: string): string | null | undefined => {
          if (TARGETED_OBJECT.has(spec.quantifier)) { const t = (legal[slot] ?? []).find((x) => 'iid' in x); return t && 'iid' in t ? t.iid : null; }
          const got = objects(spec, i);
          return got === null ? undefined : got[0] ?? null;
        };
        const a = pick(e.a, `t${i}`);
        const b = pick(e.b, TARGETED_OBJECT.has(e.a.quantifier) ? `u${i}` : `t${i}`);
        if (a === undefined || b === undefined) return manual('exchange control (choose which permanents)');
        tally.did = false;
        if (!a || !b || zoneNow(a) !== 'battlefield' || zoneNow(b) !== 'battlefield') return;
        const ca = controllerNow(a), cb = controllerNow(b);
        if (ca === cb) return;
        out.overlayEvents.push(
          { type: 'effect', effect: { kind: 'control', iid: a, controller: cb, until: 'permanent', by: me, turn: table.turn, source: null } },
          { type: 'effect', effect: { kind: 'control', iid: b, controller: ca, until: 'permanent', by: me, turn: table.turn, source: null } },
        );
        tally.did = true;
        controlNow[a] = cb; controlNow[b] = ca;
        // "That creature" from here on: the one that came the other way (to this effect's controller, when it was theirs to give).
        const got = ca === me ? b : cb === me ? a : b;
        lastAffected = [got];
        context.iid = got;
        return;
      }
      case 'end_combat':
      case 'end_turn': {
        // "End the combat phase": all attackers and blockers leave combat, and every spell and ability
        // on the stack is exiled, this one included. The rest of the combat steps have nothing in them.
        // "End the turn" (725.1b-d): the same, in any step, and the game goes straight to the cleanup step.
        if (e.kind === 'end_combat' && !ctx.overlay?.combat && !/combat|attackers|blockers/.test(String(table.step ?? ''))) return;
        out.overlayEvents.push({ type: 'end_combat', skip: e.kind === 'end_turn' ? 'turn' : 'set' });
        for (const it of ctx.stackItems ?? []) {
          if (it.id === item.id) continue;
          out.stackEvents.push({ type: 'fix_remove', own: true, seat: me, id: it.id, reason: `${item.source.name} ended the ${e.kind === 'end_turn' ? 'turn' : 'combat phase'}` });
          if (it.kind === 'spell' && it.source.iid && table.cards[it.source.iid] && !table.cards[it.source.iid].isToken && zoneNow(it.source.iid) !== 'battlefield') moveEach([it.source.iid], 'exile');
        }
        if (item.kind === 'spell' && item.source.iid && table.cards[item.source.iid]) moveEach([item.source.iid], 'exile');
        return;
      }
      case 'reselect_attack_target': {
        // 508.7-style: the attacking creature now attacks another player, or a planeswalker, of its
        // controller's opponents. It doesn't "attack" again (no triggers), and stays blocked if it was.
        const combat = combatNow ?? ctx.overlay?.combat;
        const iids = objects(e.what, i);
        if (iids === null || !combat) return iids === null ? manual('reselect what it attacks') : undefined;
        let next = combat;
        for (const iid of iids) {
          const at = next.attackers.find((x) => x.iid === iid);
          if (!at) continue;
          const owner = controllerNow(iid);
          const options = live.filter((s) => s !== owner).flatMap((s) => [`p${s}`, ...walkersOf(s)]);
          const current = at.planeswalker ?? `p${at.defender}`;
          const others = options.filter((x) => x !== current);
          if (!others.length) continue;
          const a = ask({ kind: 'choose_objects', seat: me, among: others, min: e.optional ? 0 : 1, max: 1, none: 'Leave it as it is', text: `${seatName(me)}: ${srcName} — ${called(iid, 'it')} now attacks which player or planeswalker?`, ask: askKey('nowAttacks', { card: called(iid) || word('it') }, { src: srcName }) });
          if (a === undefined) { manual('reselect what it attacks'); continue; }
          const pick = (a as string[]).find((x) => others.includes(x));
          if (!pick) continue;
          const walker = /^p-?\d+$/.test(pick) ? undefined : pick;
          const defender = walker ? attackedSeat(table, walker, charsNow(walker)?.typeLine) ?? controllerNow(walker) : Number(pick.slice(1));
          next = { ...next, attackers: next.attackers.map((x) => (x.iid === iid ? { iid: x.iid, defender, blockedBy: x.blockedBy, blocked: x.blocked, ...(walker ? { planeswalker: walker } : {}) } : x)) };
        }
        if (next !== combat) { combatNow = next; out.overlayEvents.push({ type: 'combat', combat: next }); }
        return;
      }
      default:
        if (e.kind === 'unparsed' && NAMES_OBJECT.test(e.text)) thatUnread = true;
        if (e.kind === 'unparsed') {
          // (The one chosen, by name: whoever does it by hand needs no memory of the question.)
          const chosen = [...item.targets[`p${i}`] ?? [], ...item.targets[`t${i}`] ?? []].map((t) => ('seat' in t ? seatName(t.seat) : 'iid' in t ? called(t.iid) : '')).filter(Boolean);
          return manual(chosen.length ? e.text.replace(/\btarget (?:player|opponent|(?:[\w'-]+ ){0,3}?(?:creature|artifact|enchantment|land|planeswalker|permanent))\b/i, chosen.join(', ')) : e.text);
        }
        return manual(`${e.kind.replace(/_/g, ' ')} — do it by hand`);
    }
  }

  try {
    // 608.2d: "you may return it": an option that can't be done isn't offered (the card has gone somewhere else since).
    if (item.optional && item.effects[0]?.kind === 'add_counters' && nothingFor(item.effects[0], me)) optionalDeclined = true;
    else if (item.optional && item.effects.length && nothingFor(item.effects[0], me) && item.effects.slice(1).every((x) => objectOf(x)?.quantifier === 'that')) {
      optionalDeclined = true;
      const it = objectOf(item.effects[0])?.quantifier === 'that' && context.iid && table.cards[context.iid] ? publicName(table, context.iid) : '';
      say(it ? `${item.source.name}: ${it} isn't there any more, so there is nothing to choose` : `${item.source.name}: nothing there fits, so there is nothing to choose`);
    } else if (item.optional) {
      // Which object "it" is, when the trigger is about another one (several creatures died at once: one question each).
      const about = context.iid && context.iid !== item.source.iid && table.cards[context.iid] ? publicName(table, context.iid, '') : '';
      // The targets chosen as it went on the stack, by name ("return target creature …?" said nothing of which one).
      const aimed = [...new Set(slots.flatMap((s) => legal[s.slot] ?? []).map((t) => ('iid' in t ? (table.cards[t.iid] ? publicName(table, t.iid) : '') : 'seat' in t ? seatName(t.seat) : '')).filter(Boolean))];
      const a = ask({ kind: 'may', seat: me, text: `${seatName(me)}: ${srcName}${about ? ` (${about})` : ''} — ${effectsWords(item.effects, { known: knownAmounts, that: thatNow() })}${aimed.length ? ` (target: ${aimed.join(', ')})` : ''}?`,
        ask: askKey('mayAbout', { do: doing(item.effects, { known: knownAmounts, that: thatNow() }), aimed: { said: aimed.length ? [askKey('aimed', { names: aimed.join(', ') })] : [] } }, { src: about ? `${srcName} (${about})` : srcName }) });
      if (a === undefined) manual('optional ("you may"): the controller decides');
      else if (!a) optionalDeclined = true;
    }
    if (!optionalDeclined) run(item.effects, true);
    // 608.2n: all of it is done before the spell itself is put into the graveyard.
    if (ctx.overlay?.delayed?.some((dl) => dl.atOnce)) { catchUp(); backAtOnce(); }
    if (out.shuffles?.length) shuffleNow(true);
    // 607.2a: what a permanent's ability exiled stays linked to that permanent while both stay where they are.
    const src = item.source.iid;
    const held = exiledNow.filter((x) => zoneNow(x) === 'exile');
    if (held.length && item.kind !== 'spell' && src && !sourceReplaced && zoneNow(src) === 'battlefield') {
      out.overlayEvents.push({ type: 'exiled_with', source: src, iids: held });
      // "Until end of turn, you may cast a creature spell from among cards exiled with this": the ones exiled since are among them.
      for (const m of ctx.overlay?.mayPlay ?? []) if (m.with?.source === src && m.seq !== undefined) {
        const more = held.filter((x) => fitsSpec(table, x, { ...m.with!.fits, quantifier: 'a', noun: undefined, exiledWith: undefined, zone: 'exile' }, m.seat, zoneNow));
        if (more.length) out.overlayEvents.push({ type: 'may_play_more', grant: m.seq, iids: more });
      }
    }
    // 611.2b: "for as long as this remains on the battlefield" of a source that already left doesn't begin (what has its id now is a new object).
    if (sourceReplaced) out.overlayEvents = out.overlayEvents.filter((ev) => !((ev.type === 'effect' && lastsWithSource(ev.effect) && ev.effect.source === src) || (ev.type === 'may_play' && lastsWithSource(ev.grant) && ev.grant.source === src)));
    const all = [...out.tableEvents, ...(out.gameEvents ?? [])];
    if (part) mark(all, PART, part);
    if (age) mark(all, AGE, age);
    // (Only when a card moved: with the same permanents there all along, the instructions hear the same abilities.)
    if (step) { const steps = [...all, ...out.overlayEvents]; if (all.some((e) => 'type' in e && (e.type === 'move' || e.type === 'mill' || e.type === 'search_library')) || (all.some((e) => 'type' in e && (e.type === 'counter' || e.type === 'token_create')) && out.overlayEvents.some((e) => e.type === 'effect'))) mark(steps, STEP, step); else unmark(steps, STEP); }
  } catch (err) {
    if (err instanceof NeedsAnswer) {
      return { outcome: 'needs_answer', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [], question: err.question, questionId: err.id, soFar: out.tableEvents };
    }
    throw err;
  }
  return out;
}

/**
 * Storm (702.40): "When you cast this spell, copy it for each other spell cast before it this turn."
 * A trigger on the stack above the spell; it copies the spell when it resolves.
 */
export function stormTrigger(spell: StackItem, spellsBefore: number): NewItem {
  return {
    kind: 'triggered', controller: spell.controller,
    source: { ...spell.source }, ability: null,
    // 702.40a storm, 702.56a replicate (and conspire, 702.78a): "you may choose new targets for the copies" (707.10c).
    effects: [{ kind: 'copy_spell', what: { quantifier: 'that' }, times: spellsBefore, newTargets: true }],
    targets: {}, text: `${spell.source.name} — storm ×${spellsBefore}`, origin: 'engine',
    context: { player: spell.controller, stackId: spell.id },
  };
}
