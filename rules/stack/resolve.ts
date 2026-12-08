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
import { customTokenDef } from '@/game/actions';
import type { CardDef, CastInfo, SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import type { Ability, Amount, CardBehaviour, Condition, Cost, CopyExceptions, Effect, ObjectSpec, Who } from '../behaviour/types';
import { currentPT, GOLDFISH, turnMeta, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import type { NewItem, StackEvent, StackItem, StackItemKind, Target, TriggerContext } from './stack';
import type { GameEvent, Triggered } from './triggers';
import { compare as compareNums, creatureTypes, defIdOf, fitsObject, objInfo, type ObjInfo } from '../engine/objects';
import { evalAmount, evalCondition } from '../engine/conditions';
import { searchCandidates } from '../engine/search';
import { predefinedTokenDef } from '../engine/tokens';
import { keywordAction } from '../engine/keywordActions';
import type { TurnMemory } from './triggers';
import { amountWords, conditionWords, effectWords, specWords } from './words';
import { tick } from '../engine/budget';

// ─── Target slots ─────────────────────────────────────────────────────────────

export interface TargetSlot {
  slot: string;
  effectIndex: number;
  kind: 'object' | 'player' | 'any';
  spec?: ObjectSpec;
  min: number;
  max: number;
}

const TARGETED_OBJECT = new Set(['target', 'up_to_target', 'another_target', 'any_number_target']);
type WhoLike = Who | 'any_target' | 'target_player_or_planeswalker';

function objectOf(e: Effect): ObjectSpec | null {
  // "Create a token that's a copy of target creature" (Kiki-Jiki): the target is the copied object.
  if (e.kind === 'create_token' && e.token.copyOf) return e.token.copyOf;
  // Equip, "attach it to target creature": the target is where it goes.
  if (e.kind === 'attach' && TARGETED_OBJECT.has(e.to.quantifier)) return e.to;
  if ('what' in e && e.what && typeof e.what === 'object') return e.what as ObjectSpec;
  if (e.kind === 'damage' && typeof e.to === 'object') return e.to;
  // "Target creature can't block this turn": the object the one-shot rule is about.
  if (e.kind === 'rule' && 'what' in e.rule && e.rule.what && typeof e.rule.what === 'object') return e.rule.what as ObjectSpec;
  // "Double target creature's power" (Bulk Up): the doubled object.
  if (e.kind === 'double' && typeof e.of === 'object') return e.of;
  if (e.kind === 'fight') return TARGETED_OBJECT.has(e.a.quantifier) ? e.a : e.b;
  return null;
}

function whoOf(e: Effect): WhoLike | null {
  if (e.kind === 'damage' && typeof e.to === 'string') return e.to;
  if ('who' in e && typeof e.who === 'string') return e.who;
  return null;
}

/** Effects inside "if … / otherwise …", "you may …", "unless … pays": they share their parent's target (one per top-level effect). */
function branches(e: Effect): Effect[] {
  if (e.kind === 'if') return [...e.then, ...(e.else ?? [])];
  if (e.kind === 'may') return [...e.effects, ...(e.ifDo ?? []), ...(e.ifNot ?? [])];
  if (e.kind === 'unless_pays') return e.effects;
  return [];
}

/** The choices an item needs, one slot per targeted effect, in text order. */
export function targetSlots(effects: Effect[]): TargetSlot[] {
  const out: TargetSlot[] = [];
  effects.forEach((top, i) => {
    // A target inside a branch ("if it was kicked, … target creature") is the parent's slot.
    // (An object target inside "you may …" counts, though the "may" itself names a player.)
    const e = objectOf(top) ? top : branches(top).find((b) => objectOf(b)) ?? (whoOf(top) ? top : branches(top).find((b) => whoOf(b)) ?? top);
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
      out.push({ slot: `t${i}`, effectIndex: i, kind: 'object', spec: o, min: o.quantifier === 'up_to_target' || o.quantifier === 'any_number_target' ? 0 : n, max: n });
    }
    // "Target creature you control fights target creature you don't control": a second slot.
    if (e.kind === 'fight' && TARGETED_OBJECT.has(e.a.quantifier) && TARGETED_OBJECT.has(e.b.quantifier)) {
      out.push({ slot: `u${i}`, effectIndex: i, kind: 'object', spec: e.b, min: e.b.quantifier === 'up_to_target' ? 0 : 1, max: 1 });
    }
    const w = whoOf(e);
    if (w === 'target_player' || w === 'target_opponent') out.push({ slot: `p${i}`, effectIndex: i, kind: 'player', min: 1, max: 1 });
    if (w === 'any_target' || w === 'target_player_or_planeswalker') out.push({ slot: `t${i}`, effectIndex: i, kind: 'any', min: 1, max: 1 });
  });
  return out;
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
  // Modes are chosen when the item is put on the stack (700.2a); keep only the chosen ones.
  effects = effects.flatMap((e) =>
    e.kind === 'choose_modes' ? (input.modes ?? []).flatMap((m) => e.modes[m] ?? []) : [e],
  );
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
    // Intervening "if": checked again on resolution (603.4).
    ...(ability.kind === 'triggered' && ability.condition !== undefined ? { condition: ability.condition } : {}),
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
    const item = stackItemFrom({ behaviour: t.behaviour, face: t.face, index: t.index, sourceIid: t.sourceIid, controller: t.controller, targets, context: t.context, ...(modes ? { modes } : {}) });
    return t.caveats.length ? { ...item, caveats: t.caveats } : item;
  });
}

// ─── Questions ────────────────────────────────────────────────────────────────

export type Question =
  | { kind: 'may'; seat: SeatId; text: string }
  | { kind: 'pay'; seat: SeatId; costs: string; text: string }
  | { kind: 'choose_objects'; seat: SeatId; among: string[]; min: number; max: number; text: string; /** The words for choosing none ("No blocks"). */ none?: string; /** Cards from the asker's hand to reveal: every player sees the one picked (701.20). */ reveal?: boolean }
  /** Scry / surveil: the top cards; answer which stay on top (in order) and which go away. */
  | { kind: 'order_library'; seat: SeatId; cards: string[]; away: 'bottom' | 'graveyard'; text: string }
  | { kind: 'choose_option'; seat: SeatId; options: string[]; text: string }
  /**
   * Search a library (701.19): pick up to `max` of `among` (the cards that fit; `unsure` ones
   * the engine couldn't judge). Answer with the chosen ids; the first goes to `to`, the rest
   * to `restTo` when there is one (Cultivate). Picking none is always allowed.
   */
  | { kind: 'search'; seat: SeatId; among: string[]; unsure: string[]; max: number; to: string; restTo?: string; text: string }
  /** "X": the value chosen when it was cast or activated (the table doesn't record casting). */
  | { kind: 'number'; seat: SeatId; text: string }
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
  | { kind: 'choose_modes'; seat: SeatId; options: string[]; min: number; max: number; text: string; unavailable?: Record<string, string> }
  /**
   * Put these in order (simultaneous triggers, 603.3b): answer with every id, the first one put
   * on the stack first (so it resolves last).
   */
  | { kind: 'order_items'; seat: SeatId; items: { id: string; label: string }[]; text: string }
  /**
   * Divide `total` among `parts` (combat damage, 510.1c-d / 702.19b): answer with one whole number
   * per part, adding up to `total`. A part's `need` is what it takes before the parts marked `past`
   * may get any (a trampler: lethal to each blocker first). `preset` is the engine's division.
   * Part ids: a permanent's id, or `p<seat>` for a player.
   */
  | { kind: 'divide'; seat: SeatId; total: number; parts: { id: string; label: string; need?: number; past?: boolean }[]; preset: number[]; text: string; /** The plan for the rest of combat, in words, to show beside it. */ plan?: string[] };

export type Answer = boolean | number | string[] | number[] | { top: string[]; away: string[] };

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
  amount: (a: Amount) => number | null;
  players: (w: Who, i: number) => SeatId[] | null;
  objects: (spec: ObjectSpec, i: number, chooser?: SeatId, verb?: string, optional?: boolean) => string[] | null;
  moveEach: (iids: string[], to: ZoneId, where?: 'top' | 'bottom') => void;
  zoneNow: (iid: string) => string | undefined;
  mintTokens: (seat: SeatId, def: CardDef, count: number) => string[];
  countersNow: (iid: string, kind: string) => number;
  keywordEvent: (seat: SeatId, name: string, iid?: string) => void;
  fits: (iid: string, spec: ObjectSpec, controller: SeatId) => boolean;
}

class NeedsAnswer {
  constructor(readonly question: Question) {}
}

// ─── Resolution ───────────────────────────────────────────────────────────────

export interface ResolveContext {
  /** Seats still in the game. Default: every seat. */
  live?: SeatId[];
  /** Keywords a permanent has right now (indestructible, deathtouch, lifelink). Without it, "destroy each…" stays manual. */
  keywordsOf?: (iid: string) => string[];
  /** Ids of items still on the stack, for counterspell targets. */
  onStack?: string[];
  /**
   * Characteristics with this item's own effects so far applied (608.2c: "it becomes a Bear … then
   * if you control three or more Bears" counts it). Without it, conditions see the board as it was.
   */
  charsAfter?: (overlayEvents: OverlayEvent[]) => { overlay: RulesOverlay; charsOf: (iid: string) => ObjInfo | null };
  /** The items on the stack themselves, for "change the target of target spell" (115.7). */
  stackItems?: StackItem[];
  /** Damage and P/T changes so far (for "its power" and the like). */
  overlay?: RulesOverlay;
  /** Answers to this item's questions so far, in the order asked. Omit to turn every choice into a manual step. */
  answers?: Answer[];
  /** What happened this turn, for conditions like "if you gained life this turn". */
  memory?: TurnMemory;
  /** Characteristics after layers, for "its power" (rules/engine/characteristics.ts). */
  charsOf?: (iid: string) => ObjInfo | null;
  /** Damage after prevention and doubling (rules/engine/replace.ts `modifyDamage`). */
  damageMod?: (source: ObjInfo, to: { seat: SeatId } | { iid: string }, amount: number) => number;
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
  /** Damage dealt, for "whenever … deals damage" triggers (applied with `settle`'s extraEvents). */
  gameEvents?: GameEvent[];
  /**
   * Libraries to shuffle after the table events (the caller makes the shuffle event, which holds
   * the random order). `thenTop`: cards put on top after shuffling (Worldly Tutor).
   */
  shuffles?: { seat: SeatId; thenTop?: string[] }[];
  /** Spells this resolution lets a player cast now (cast_free): the caller casts them with this info. */
  casts?: { seat: SeatId; iid: string; info: CastInfo }[];
  /** Cards to put on the bottom of a library in a random order (cascade's rest, 702.85a): the engine has no randomness, the caller orders them. */
  bottomRandom?: { seat: SeatId; iids: string[] }[];
  /** Token copies made: tokens of `defId` for `seat` this resolution created get these "except …" values (pass to `settle`). */
  copies?: { defId: string; seat: SeatId; exceptions: CopyExceptions }[];
}

function zoneOf(table: TableState, iid: string): { seat: SeatId; zone: ZoneId } | null {
  for (const p of table.players) {
    for (const z of Object.keys(p.zones) as ZoneId[]) if (p.zones[z].includes(iid)) return { seat: p.seat, zone: z };
  }
  return null;
}

function typeLineOf(table: TableState, iid: string): string {
  const c = table.cards[iid];
  const d = c && table.defs[defIdOf(c)];
  if (!c || !d || c.faceDown) return '';
  return d.faces?.[c.faceIndex]?.typeLine ?? d.typeLine ?? '';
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
  extra: { overlay?: RulesOverlay; charsOf?: (iid: string) => ObjInfo | null; sourceIid?: string | null; /** How the item was cast (its X). */ cast?: CastInfo; /** What the item's trigger was about ("that creature's mana value"). */ context?: TriggerContext; /** Told each part of the words the engine couldn't check (said once, by the caller). */ unsure?: (why: string) => void } = {},
): boolean {
  const zone = zoneNow ? zoneNow(iid) : zoneOf(table, iid)?.zone;
  if (!zone || zone !== (spec.zone ?? 'battlefield')) return false;
  const card = table.cards[iid];
  if (!card) return false;
  const here = zone === 'battlefield';
  const base = (here ? extra.charsOf?.(iid) : null) ?? objInfo(table, iid);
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
  if (spec.attackedThisTurn && extra.overlay) info.attackedThisTurn = !!memory && memory.turn === table.turn && memory.events.some((e) => e.kind === 'attacks' && e.obj.iid === iid);
  // "the top card of your library".
  if (zone === 'library') { const lib = table.players[card.owner]?.zones.library ?? []; info.libraryPosition = lib[0] === iid ? 'top' : lib[lib.length - 1] === iid ? 'bottom' : 'middle'; }
  // "cards exiled with this": the links the engine keeps (hideaway, "exile until this leaves").
  if (zone === 'exile' && spec.exiledWith && extra.overlay) {
    const by = [...Object.entries(extra.overlay.hidden ?? {}).filter(([, x]) => x === iid).map(([s]) => s), ...(extra.overlay.delayed ?? []).filter((d) => d.source && d.objects.includes(iid)).map((d) => d.source!)];
    if (by.length) info.exiledWith = by;
  }
  const quantifier = /another/.test(spec.quantifier) ? 'another' : 'a';
  // What isn't about one object (how many, where, an "or player" part) is the caller's; every other part goes
  // to the matcher. A part nobody can check is said out loud, never dropped quietly.
  const dropped = Object.entries(spec).filter(([k, v]) => v !== undefined && !FITS_KEYS.has(k) && !NOT_PER_OBJECT.has(k)).map(([k, v]) => (k === 'other' ? `"${String(v)}"` : `"${k.replace(/([A-Z])/g, ' $1').toLowerCase()}"`));
  const checked = Object.fromEntries(Object.entries({ ...spec, quantifier, zone: undefined, count: undefined, min: undefined }).filter(([k, v]) => v !== undefined && FITS_KEYS.has(k))) as unknown as ObjectSpec;
  if (checked.is) checked.is = checked.is.filter((x) => x !== 'attacking' && x !== 'blocking');
  const unsure: string[] = [];
  const env = { table, overlay: extra.overlay, controller, sourceIid: extra.sourceIid ?? null, ...(extra.context ? { context: extra.context } : {}), ...(memory ? { memory } : {}), ...(extra.charsOf ? { infoOf: extra.charsOf } : {}), ...(extra.cast ? { cast: extra.cast } : {}) };
  const typesOf = (x: string | null | undefined): string[] | null => {
    const o = x ? ((zoneOf(table, x)?.zone === 'battlefield' ? extra.charsOf?.(x) : null) ?? objInfo(table, x)) : null;
    return o ? creatureTypes(o) : null;
  };
  const fit = fitsObject(checked, info, {
    controller, sourceIid: extra.sourceIid ?? null, unsure,
    amount: (a) => evalAmount(a, env),
    creatureTypesOf: (which) => {
      if (which === 'this') { const t = typesOf(extra.sourceIid); return t ? [t] : null; }
      if (which === 'that') return null;
      // 903.3: your commander(s), wherever they are.
      const cmd = Object.keys(table.cards).filter((x) => table.cards[x].commander && table.cards[x].owner === controller).flatMap((x) => { const t = typesOf(x); return t ? [t] : []; });
      return cmd.length ? cmd : null;
    },
  });
  if (extra.unsure) for (const why of [...dropped, ...(fit === null ? unsure : [])]) extra.unsure(why);
  return fit !== false;
}

/** The parts of a description fitsObject knows; the others are said out loud (never dropped quietly). */
const FITS_KEYS = new Set([
  'quantifier', 'types', 'anyTypes', 'notTypes', 'noun', 'subtypes', 'notSubtypes', 'supertypes', 'notSupertypes',
  'controller', 'owner', 'is', 'stat', 'hasCounter', 'noCounters', 'named', 'hasKeyword', 'lacksKeyword', 'anyOf',
  'colors', 'notColors', 'enteredThisTurn', 'controlledThisTurn',
  'notThis', 'hasKeywordAny', 'attackedThisTurn', 'sharesCreatureTypeWith', 'attackingWhom', 'exiledWith', 'position', 'castFrom', 'notCastFrom', 'hasXInCost',
]);
/** Parts that aren't about one object: how many, where, the "or a player" part, limits on the whole choice (asked with the choice). */
const NOT_PER_OBJECT = new Set(['zone', 'count', 'min', 'orPlayer', 'notThat', 'shareCreatureType', 'totalManaValue', 'singleTarget', 'abilityKind', 'targets']);

/**
 * Is a chosen target still legal (608.2b)? An object must still be in the
 * zone and still fit the description (a card that changed zones has a new
 * identity in Phase 2, and here it's simply not where it was). A player must
 * still be in the game.
 */
/** Target nouns that name something on the stack ("counter target spell", "… activated ability"). */
const STACK_NOUNS = new Set(['spell', 'spell_or_ability', 'ability']);

/**
 * Whether a permanent can't be targeted by `by`'s spells and abilities: shroud (702.18a), hexproof
 * when `by` is an opponent (702.11b). Keywords as they are now (granted ones included) when known.
 */
export function shielded(table: TableState, iid: string, by: SeatId, charsOf?: (iid: string) => ObjInfo | null): boolean {
  const c = table.cards[iid];
  if (!c || !table.players.some((p) => p.zones.battlefield.includes(iid))) return false;
  const kws = (charsOf?.(iid)?.keywords ?? []).map((k) => k.toLowerCase());
  if (kws.includes('shroud')) return true;
  return c.controller !== by && kws.includes('hexproof');
}

/**
 * Does a stack item fit a spell target's words ("target instant or sorcery spell", "target creature
 * spell", "target noncreature spell", "target spell an opponent controls", "activated ability")?
 */
export function stackItemFits(table: TableState, it: StackItem, spec: ObjectSpec, controller: SeatId): boolean {
  const isSpell = it.kind === 'spell';
  if (spec.noun === 'spell' && !isSpell) return false;
  if (spec.noun === 'ability' && isSpell) return false;
  if (spec.controller === 'you' && it.controller !== controller) return false;
  if (spec.controller === 'opponent' && it.controller === controller) return false;
  // "target activated ability" / "target triggered ability"; "with a single target".
  if (spec.abilityKind && it.kind !== spec.abilityKind) return false;
  if (!isSpell) return !spec.types?.length && !spec.anyTypes?.length && !(spec.singleTarget && Object.values(it.targets).flat().length !== 1);
  const card = it.source.iid ? table.cards[it.source.iid] : undefined;
  const front = (card ? typeLineOf(table, it.source.iid!) : '').split(' — ')[0].toLowerCase();
  const has = (x: string) => new RegExp(`\\b${x.toLowerCase()}\\b`).test(front);
  if (spec.types && !spec.types.every(has)) return false;
  if (spec.anyTypes && !spec.anyTypes.some(has)) return false;
  if (spec.notTypes && spec.notTypes.some(has)) return false;
  // Where it was cast from, {X} in its cost (for a spell).
  const from = it.cast?.from ?? 'hand';
  if (spec.castFrom && !spec.castFrom.includes(from as never)) return false;
  if (spec.notCastFrom && spec.notCastFrom.includes(from as never)) return false;
  if (spec.hasXInCost && !/\{X\}/.test((card ? table.defs[card.defId]?.manaCost : '') ?? '')) return false;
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
  extra: { overlay?: RulesOverlay; charsOf?: (iid: string) => ObjInfo | null; unsure?: (why: string) => void } = {},
): boolean {
  if ('stackId' in t) return slot.kind === 'object' && STACK_NOUNS.has(slot.spec?.noun ?? '') && onStack.includes(t.stackId) && t.stackId !== item.id;
  if (STACK_NOUNS.has(slot.spec?.noun ?? '')) return false;
  // 702.11b, 702.18a: hexproof (an opponent's spells and abilities) and shroud (anyone's).
  if ('iid' in t && shielded(table, t.iid, item.controller, extra.charsOf)) return false;
  const e = item.effects[slot.effectIndex];
  if ('seat' in t) {
    if (!live.includes(t.seat)) return false;
    // "target opponent, creature an opponent controls, or planeswalker an opponent controls" (All Will Be One).
    if (slot.kind === 'object') return orPlayerCovers(slot.spec?.orPlayer, t.seat, item.controller);
    return !(whoOf(e) === 'target_opponent' && t.seat === item.controller);
  }
  if (slot.kind === 'player') return false;
  if (slot.kind === 'any') {
    if (!('iid' in t)) return false;
    const tl = typeLineOf(table, t.iid).toLowerCase();
    const kinds = whoOf(e) === 'target_player_or_planeswalker' ? /\bplaneswalker\b/ : /\b(creature|planeswalker|battle)\b/;
    return zoneOf(table, t.iid)?.zone === 'battlefield' && kinds.test(tl);
  }
  return 'iid' in t && fitsSpec(table, t.iid, slot.spec!, item.controller, undefined, { ...extra, sourceIid: item.source.iid, ...(item.cast ? { cast: item.cast } : {}), ...(item.context ? { context: item.context } : {}) });
}

function costText(costs: Cost[], amount: (a: Amount) => number | null): string {
  return costs.map((c) => {
    if (c.kind === 'mana') return c.mana;
    if (c.kind === 'mana_amount') { const n = amount(c.amount); return n === null ? '{X}' : `{${n}}`; }
    if (c.kind === 'pay_life') return `${amount(c.amount) ?? 'X'} life`;
    return c.kind.replace(/_/g, ' ');
  }).join(', ');
}

function describeSpec(s: ObjectSpec): string {
  const what = [...(s.types ?? []), ...(s.anyTypes ?? [])].join(' or ') || s.noun || 'permanent';
  return `${s.quantifier === 'a' || s.quantifier === 'chosen' ? 'a' : s.quantifier} ${what}`;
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
}

export function resolveItem(table: TableState, item: StackItem, ctx: ResolveContext = {}): Resolution {
  const live = ctx.live ?? table.players.map((p) => p.seat);
  const slots = targetSlots(item.effects);
  const legal: Record<string, Target[]> = {};
  for (const s of slots) legal[s.slot] = (item.targets[s.slot] ?? []).filter((t) => targetLegal(table, item, s, t, live, ctx.onStack ?? [], { overlay: ctx.overlay, charsOf: ctx.charsOf }));

  // 608.2b: if every target is illegal, the whole thing doesn't resolve ("fizzles").
  const chosen = slots.flatMap((s) => item.targets[s.slot] ?? []);
  if (chosen.length > 0 && slots.every((s) => legal[s.slot].length === 0)) {
    return { outcome: 'fizzled', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [] };
  }

  const out: Resolution = { outcome: 'resolved', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [] };
  const me = item.controller;
  let optionalDeclined = false;
  const opponents = live.filter((x) => x !== me);
  const context: TriggerContext = { ...(item.context ?? {}) };
  const tally: Tally = { life_lost_this_way: 0, life_gained_this_way: 0, damage_dealt_this_way: 0, cards_drawn_this_way: 0 };
  const manual = (why: string) => { out.manual.push(`${item.source.name}: ${why}`); };
  const kw = (iid: string | null | undefined) => (iid ? ctx.keywordsOf?.(iid) ?? [] : []);
  // Libraries change as this item resolves (draws, scry); track them so later effects see the new top.
  const library: Record<number, string[]> = { [GOLDFISH]: [], ...Object.fromEntries(table.players.map((p) => [p.seat, [...p.zones.library]])) };
  // A seat with no player entry (the goldfish at a solo table, GOLDFISH = -1) has no cards anywhere:
  // zone effects on it do nothing, and it's named "the goldfish".
  const EMPTY: TableState['players'][number]['zones'] = { library: [], hand: [], battlefield: [], graveyard: [], exile: [], command: [] };
  const zonesOf = (seat: SeatId) => table.players[seat]?.zones ?? EMPTY;
  const seatName = (seat: SeatId) => table.players[seat]?.name ?? 'the goldfish';
  const hasCards = (seat: SeatId) => !!table.players[seat] && !table.players[seat].lost;

  let asked = 0;
  /** The next answer; undefined (→ manual step) when no answers were passed at all. */
  const ask = (q: Question): Answer | undefined => {
    if (!ctx.answers) return undefined;
    if (asked < ctx.answers.length) return ctx.answers[asked++];
    throw new NeedsAnswer(q);
  };

  // 603.4: an intervening "if" is checked again; if it's false now, the ability does nothing. When the
  // engine can't tell, its controller says (never taken as true).
  if (item.condition !== undefined) {
    let ok = evalCondition(item.condition, { table, overlay: ctx.overlay, controller: me, sourceIid: item.source.iid, context: item.context, memory: ctx.memory, ...(ctx.charsOf ? { infoOf: ctx.charsOf } : {}), ...(item.cast ? { cast: item.cast } : {}) });
    if (ok === null) {
      try {
        const a = ask({ kind: 'may', seat: me, text: `${seatName(me)}: ${item.source.name} — is it true that ${conditionWords(item.condition)}? (603.4)` });
        if (a === undefined) out.manual.push(`${item.source.name}: only if ${conditionWords(item.condition)} — check it`);
        else ok = a === true;
      } catch (err) {
        if (err instanceof NeedsAnswer) return { outcome: 'needs_answer', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [], question: err.question };
        throw err;
      }
    }
    if (ok === false) return out;
  }

  const sourceOnBattlefield = () => (item.source.iid && zoneOf(table, item.source.iid)?.zone === 'battlefield' ? item.source.iid : null);
  const legalTargets = (): string[] => Object.values(legal).flat().flatMap((t) => ('iid' in t ? [t.iid] : []));
  const firstTargetIid = (): string | null => {
    for (const s of slots) for (const t of item.targets[s.slot] ?? []) if ('iid' in t) return t.iid;
    return null;
  };

  const amount_ = (a: Amount): number | null => amount(a);
  let xValue: number | null | undefined;
  const amount = (a: Amount): number | null => {
    if (typeof a === 'number') return a;
    // "the number of oil counters on this", counting the ones this item already put there (608.2c).
    if (typeof a === 'object' && 'counters' in a && a.on.quantifier === 'this' && item.source.iid && table.cards[item.source.iid]) return countersNow(item.source.iid, a.counters);
    if (a === 'X') {
      // Recorded when it was cast; otherwise ask.
      if (xValue === undefined && item.cast?.x !== undefined) xValue = item.cast.x;
      if (xValue === undefined) {
        const q = ask({ kind: 'number', seat: me, text: `${seatName(me)}: what was X for ${item.source.name}?` });
        xValue = typeof q === 'number' ? q : null;
      }
      return xValue;
    }
    if (typeof a !== 'object') return null;
    // Arithmetic over this resolution's own numbers ("twice the cards discarded this way").
    if ('multiply' in a) { const v = amount(a.multiply); return v === null ? null : (a.round === 'up' ? Math.ceil : Math.floor)(v * a.by); }
    if ('sum' in a) { const vs = a.sum.map((x) => amount(x)); return vs.some((v) => v === null) ? null : (vs as number[]).reduce((x, y) => x + y, 0); }
    if ('ref' in a) {
      if (a.ref === 'that_much') return context.amount ?? null;
      if (a.ref in tally) return tally[a.ref as keyof Tally] as number;
      // "this way" numbers are this resolution's own (the tally above); the rest come from the table and the turn's memory.
      // On a trigger, "the cards discarded this way" is what its event counted ("whenever you discard one or more cards, … for each").
      if (/_this_way$/.test(a.ref)) return item.kind === 'triggered' && item.context?.amount !== undefined ? item.context.amount : null;
      if (a.ref === 'number_chosen' || a.ref === 'die_result' || a.ref === 'damage_prevented') return null;
    }
    if ('stat' in a && 'of' in a && a.stat === 'mana_value') {
      const iid = a.of.quantifier === 'this' ? item.source.iid : a.of.quantifier === 'that' ? context.iid ?? firstTargetIid() : TARGETED_OBJECT.has(a.of.quantifier) ? firstTargetIid() : null;
      const mv = iid ? objInfo(table, iid)?.manaValue : undefined;
      return mv ?? null;
    }
    if ('stat' in a && 'of' in a && (a.stat === 'power' || a.stat === 'toughness')) {
      const iid = a.of.quantifier === 'this' ? item.source.iid : a.of.quantifier === 'that' ? context.iid ?? firstTargetIid() : TARGETED_OBJECT.has(a.of.quantifier) ? firstTargetIid() : null;
      const c = iid ? table.cards[iid] : null;
      const layered = iid && ctx.charsOf ? ctx.charsOf(iid) : null;
      if (layered && layered[a.stat] !== undefined) return layered[a.stat]!;
      const pt = c ? currentPT(c, table.defs[c.defId], ctx.overlay) : null;
      return pt ? pt[a.stat] : null;
    }
    if ('countPlayers' in a) return a.countPlayers === 'opponents' ? opponents.length : live.length;
    // Everything else the condition engine can count: "the number of …", "the greatest power among …", counters, distinct names.
    return evalAmount(a, { table, overlay: ctx.overlay, controller: me, sourceIid: item.source.iid, context, memory: ctx.memory, ...(ctx.charsOf ? { infoOf: ctx.charsOf } : {}), ...(item.cast ? { cast: item.cast } : {}) });
  };

  const playersAll = (w: Who, i: number): SeatId[] | null => {
    switch (w) {
      case 'you': return [me];
      case 'each_opponent': return opponents;
      case 'each_player': return live;
      case 'each_other_player': return live.filter((x) => x !== me);
      case 'that_player': return context.player !== undefined && live.includes(context.player) ? [context.player] : null;
      // "defending player" / "the player it's attacking": the player the attack trigger is about.
      case 'defending_player': return context.player !== undefined && live.includes(context.player) ? [context.player] : null;
      case 'target_player':
      case 'target_opponent': return (legal[`p${i}`] ?? []).flatMap((t) => ('seat' in t ? [t.seat] : []));
      case 'its_controller': {
        const iid = context.iid ?? firstTargetIid();
        const c = iid ? table.cards[iid] : null;
        return c ? [c.controller] : null;
      }
      // "its owner": of the object this is about, else of the source itself ("shuffle it into its owner's library").
      case 'its_owner': {
        const iid = context.iid ?? firstTargetIid() ?? item.source.iid;
        const c = iid ? table.cards[iid] : null;
        return c ? [c.owner] : null;
      }
      case 'controller_of_target':
      case 'owner_of_target': {
        const iid = firstTargetIid();
        const c = iid ? table.cards[iid] : null;
        return c ? [w === 'owner_of_target' ? c.owner : c.controller] : null;
      }
      default: return null;
    }
  };

  // Where each card is as this item's own effects move it ("exile it, then return it").
  const moved: Record<string, ZoneId | 'gone'> = {};
  /** What the last effect acted on: "it" for a delayed trigger made after it. '@created': tokens it made. */
  let lastAffected: string[] | '@created' = [];
  const registerDelayed = (event: Extract<Effect, { kind: 'delayed' }>['event'], effects: Effect[], i: number, repeats = false, until?: Extract<Effect, { kind: 'delayed' }>['repeatsUntil']) => {
    // "That creature" / "it": what the last effect moved; else the item's own targets; else the object its trigger was about.
    const objs = lastAffected !== '@created' && !lastAffected.length ? (legalTargets().length ? legalTargets() : context.iid ? [context.iid] : []) : lastAffected;
    out.overlayEvents.push({ type: 'delayed_add', delayed: {
      id: `${item.id}:${i}:${out.overlayEvents.length}`, controller: me, source: item.source.iid, sourceName: item.source.name,
      event, effects, objects: objs === '@created' ? [] : objs, ...(objs === '@created' ? { bindCreated: true } : {}),
      turn: table.turn, ...(table.step ? { step: table.step } : {}), ...(repeats ? { repeats: true } : {}), ...(until ? { until } : {}),
    } });
  };
  const zoneNow = (iid: string): string | undefined => moved[iid] ?? zoneOf(table, iid)?.zone;
  const unsureSaid = new Set<string>();
  /** A part of a description the engine couldn't check: said once, as something for the players to check. */
  const unsureFilter = (why: string) => { if (!unsureSaid.has(why)) { unsureSaid.add(why); out.manual.push(`${item.source.name}: the engine can't check ${why} — check by hand that what it affects fits`); } };
  const fits = (iid: string, spec: ObjectSpec, controller: SeatId) => fitsSpec(table, iid, spec, controller, zoneNow, { overlay: ctx.overlay, charsOf: ctx.charsOf, sourceIid: item.source.iid, unsure: unsureFilter, ...(item.cast ? { cast: item.cast } : {}), ...(item.context ? { context: item.context } : {}) });

  /**
   * Objects an effect acts on: chosen targets, "this", "that", every matching object, or a choice
   * — on the battlefield, or in the zone the description names (a graveyard, a hand, exile).
   * `optional`: the player may choose fewer ("up to", "you may put …").
   */
  const objects = (spec: ObjectSpec, i: number, chooser: SeatId = me, verb = 'choose', optional = false): string[] | null => {
    const zone = spec.zone ?? 'battlefield';
    const inZone = (iid: string | null | undefined): iid is string => !!iid && zoneNow(iid) === zone;
    if (TARGETED_OBJECT.has(spec.quantifier)) {
      // A target inside "for each …" / "you may …": chosen per part, which the stack doesn't hold yet.
      if (i < 0) return null;
      return (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t && table.cards[t.iid] && zoneNow(t.iid) !== 'gone' ? [t.iid] : []));
    }
    if (spec.quantifier === 'this') return inZone(item.source.iid) ? [item.source.iid!] : [];
    if (spec.quantifier === 'that' && context.iids?.length) return context.iids.filter((x) => inZone(x));
    if (spec.quantifier === 'that') {
      // "that creature" / "it": the object the trigger is about, else the one this item targeted.
      const that = context.iid ?? firstTargetIid();
      // An activated ability or spell with no target: "that land" is what this item's last effect acted on
      // (Fabled Passage: "search … put it onto the battlefield tapped … untap that land").
      if (!that && Array.isArray(lastAffected) && lastAffected.length) return lastAffected.filter((x) => inZone(x));
      return inZone(that) && (!legalTargets().length || legalTargets().includes(that) || that === context.iid || zone !== 'battlefield') ? [that] : [];
    }
    const pool = table.players.flatMap((p) => p.zones[zone as ZoneId] ?? []).filter((iid) => zoneNow(iid) === zone)
      .concat(Object.entries(moved).filter(([iid, z]) => z === zone && zoneOf(table, iid)?.zone !== zone).map(([iid]) => iid));
    if (spec.quantifier === 'each' || spec.quantifier === 'another_each') {
      return pool.filter((iid) => fits(iid, { ...spec, zone }, me) && !(spec.quantifier === 'another_each' && iid === item.source.iid));
    }
    if (['a', 'chosen', 'another', 'up_to', 'one_or_more', 'any_number'].includes(spec.quantifier)) {
      const among = pool.filter((iid) => fits(iid, { ...spec, zone }, chooser) && !(spec.quantifier === 'another' && iid === item.source.iid));
      const n = spec.quantifier === 'any_number' ? among.length : typeof spec.count === 'number' ? spec.count : 1;
      const min = optional || spec.quantifier === 'up_to' || spec.quantifier === 'any_number' ? 0 : Math.min(n, among.length);
      // Nothing to choose: everything (701.21a: sacrifice what you can). Hidden zones always ask.
      if (among.length <= n && min === among.length && zone !== 'hand' && zone !== 'library') return among;
      if (!among.length) return [];
      const a = ask({ kind: 'choose_objects', seat: chooser, among, min, max: n, text: `${seatName(chooser)}: ${item.source.name} — ${verb} ${min === 0 ? 'up to ' : ''}${n === 1 ? specWords({ ...spec, quantifier: 'a', controller: undefined }) : `${n} ${specWords({ ...spec, quantifier: 'a', controller: undefined }, true)}`}` });
      if (a === undefined) return null;
      return (a as string[]).filter((x) => among.includes(x)).slice(0, n);
    }
    return null;
  };

  const moveEach = (iids: string[], to: ZoneId, where?: 'top' | 'bottom') => {
    // One move per card, as its owner's action, so each lands in its owner's zone.
    for (const iid of iids) {
      out.tableEvents.push({ type: 'move', seat: table.cards[iid].owner, iids: [iid], to, ...(where ? { where } : {}), ...(to === 'battlefield' ? { put: true } : {}) });
      // A token that leaves the battlefield stops existing (111.7); it can't come back.
      moved[iid] = table.cards[iid].isToken && to !== 'battlefield' ? 'gone' : to;
    }
    if (iids.length) lastAffected = iids;
  };
  let combatNow: NonNullable<RulesOverlay['combat']> | undefined;
  /** Put cards onto the battlefield with the usual riders: tapped, under someone's control, with counters. */
  const toBattlefield = (iids: string[], e: { tapped?: boolean; underControlOf?: Who; withCounters?: { counter: string; amount: Amount; if?: ObjectSpec }; attacking?: string; faceDown?: boolean; transformed?: boolean }, i: number) => {
    moveEach(iids, 'battlefield');
    if (!iids.length) return;
    if (e.tapped) out.tableEvents.push({ type: 'tap', seat: me, iids, tapped: true });
    if (e.underControlOf) {
      const who = players(e.underControlOf, i);
      const seat = who?.length === 1 ? who[0] : null;
      if (seat === null) manual(`it enters under ${e.underControlOf.replace(/_/g, ' ')}'s control`);
      else for (const iid of iids) if (table.cards[iid].owner !== seat) out.overlayEvents.push({ type: 'effect', effect: { kind: 'control', iid, controller: seat, until: 'permanent', by: me, turn: table.turn, source: null } });
    }
    if (e.withCounters) {
      const n = amount(e.withCounters.amount);
      for (const iid of iids) {
        if (e.withCounters.if && !fitsSpec(table, iid, { ...e.withCounters.if, zone: zoneOf(table, iid)?.zone as never }, me)) continue;
        if (n === null) manual(`it enters with ${amountWords(e.withCounters.amount)} ${e.withCounters.counter} counters`);
        else out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.withCounters.counter, delta: n });
      }
    }
    if (e.attacking) {
      // 508.4: put onto the battlefield attacking: in combat, attacking that player, but it never "attacked" (no attack triggers).
      const combat = combatNow ?? ctx.overlay?.combat;
      const defender = e.attacking === 'that_player' || e.attacking === 'defending_player' ? context.player : undefined;
      if (!combat || defender === undefined) manual('it enters attacking: add it to combat by hand');
      else {
        combatNow = { ...combat, attackers: [...combat.attackers, ...iids.map((iid) => ({ iid, defender, blockedBy: [], blocked: false }))] };
        out.overlayEvents.push({ type: 'combat', combat: combatNow });
      }
    }
    if (e.faceDown || e.transformed) manual(`it enters ${e.faceDown ? 'face down' : 'transformed'}: do that by hand`);
  };
  const life = (seat: SeatId, delta: number) => {
    out.tableEvents.push({ type: 'life', seat, delta });
    if (delta < 0 && seat !== me && !out.overlayEvents.some((e) => e.type === 'hurt' && e.seat === seat)) out.overlayEvents.push({ type: 'hurt', seat, by: me });
    if (delta < 0) tally.life_lost_this_way += -delta; else tally.life_gained_this_way += delta;
  };
  /** Damage to a player or object; from this item's source unless `from` names another object (fight). */
  const damageTo = (t: Target, dealt: number, from?: string) => {
    let n = dealt;
    const src = from ?? item.source.iid;
    if ('stackId' in t) return;
    const srcInfo = (src && objInfo(table, src, { keywords: kw(src) })) || { controller: me, typeLine: '', name: from ? table.defs[table.cards[from]?.defId]?.name ?? '' : item.source.name };
    if (ctx.damageMod) n = ctx.damageMod(srcInfo, 'seat' in t ? { seat: t.seat } : { iid: t.iid }, n);
    if (n <= 0) return;
    const ev: GameEvent = { kind: 'damage', source: srcInfo, combat: false, amount: n, ...('seat' in t ? { toSeat: t.seat } : { toObj: objInfo(table, t.iid) ?? undefined }) };
    (out.gameEvents ??= []).push(ev);
    if ('seat' in t && t.seat !== me) out.overlayEvents.push({ type: 'hurt', seat: t.seat, by: me });
    if ('seat' in t) life(t.seat, -n);
    else {
      const tl = typeLineOf(table, t.iid).toLowerCase();
      // 120.3c: damage to a planeswalker removes loyalty; 120.3e: damage to a creature is marked.
      if (/\bplaneswalker\b/.test(tl)) out.tableEvents.push({ type: 'counter', seat: me, iid: t.iid, kind: 'loyalty', delta: -n });
      if (/\b(creature|battle)\b/.test(tl)) {
        out.overlayEvents.push({ type: 'damage', iid: t.iid, amount: n, ...(kw(src).includes('deathtouch') ? { deathtouch: true } : {}) });
      }
    }
    tally.damage_dealt_this_way += n;
    if (kw(src).includes('lifelink')) { out.tableEvents.push({ type: 'life', seat: me, delta: n }); tally.life_gained_this_way += n; } // 702.15b
  };

  /**
   * Make `count` tokens of `def` for `seat`; returns the ids they'll get (game/core mints ids in
   * order, so the next ones are known — unless a replacement effect makes more tokens first).
   */
  const mintTokens = (seat: SeatId, def: CardDef, count: number): string[] => {
    const before = out.tableEvents.reduce((k, ev) => k + (ev.type === 'token_create' ? Math.max(1, ev.count) : ev.type === 'copy' ? 1 : 0), 0);
    out.tableEvents.push({ type: 'token_create', seat, def, count });
    lastAffected = '@created';
    return Array.from({ length: count }, (_, k) => `c${table.nextIid + before + k}`);
  };
  /** Counters on an object, counting the ones this item already put there. */
  const countersNow = (iid: string, kind: string) => (table.cards[iid]?.counters[kind] ?? 0)
    + out.tableEvents.reduce((k, ev) => k + (ev.type === 'counter' && ev.iid === iid && ev.kind === kind ? ev.delta : 0), 0);
  const keywordEvent = (seat: SeatId, name: string, iid?: string) => {
    (out.gameEvents ??= []).push({ kind: 'keyword_action', seat, name, ...(iid && table.cards[iid] ? { obj: objInfo(table, iid) ?? undefined } : {}) });
  };

  const condition = (c: Condition): boolean | null => {
    const local = localCondition(c);
    if (local !== undefined) return local;
    // "if it …" in a spell: "it" is the spell's target.
    const ctxForIf = context.iid === undefined && firstTargetIid() ? { ...context, iid: firstTargetIid()! } : context;
    const now = ctx.charsAfter && out.overlayEvents.length ? ctx.charsAfter(out.overlayEvents) : null;
    const infoOf = now?.charsOf ?? ctx.charsOf;
    const known = evalCondition(c, { table, overlay: now?.overlay ?? ctx.overlay, controller: me, sourceIid: item.source.iid, context: ctxForIf, memory: ctx.memory, ...(infoOf ? { infoOf } : {}), ...(item.cast ? { cast: item.cast } : {}) });
    if (known !== null) return known;
    // The engine can't tell: the controller says (asked, never assumed; no answers at all → a by-hand note).
    const a = ask({ kind: 'may', seat: me, text: `${seatName(me)}: ${item.source.name} — is it true that ${conditionWords(c)}?` });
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
    if (c.kind === 'did' || c.kind === 'did_not') return tally.did === undefined ? null : c.kind === 'did' ? tally.did : !tally.did;
    if (c.kind === 'controls') {
      const who = players(c.who, -1);
      if (!who || who.length !== 1) return null;
      // As things are now, this item's own changes so far included (608.2c).
      const now = ctx.charsAfter && out.overlayEvents.length ? ctx.charsAfter(out.overlayEvents) : null;
      // Its own moves too (608.2c): a land it just put onto the battlefield counts, one it sacrificed doesn't.
      const field = zonesOf(who[0]).battlefield.filter((iid) => (zoneNow(iid) ?? 'battlefield') === 'battlefield')
        .concat(Object.entries(moved).filter(([iid, z]) => z === 'battlefield' && table.cards[iid]?.owner === who[0] && !zonesOf(who[0]).battlefield.includes(iid)).map(([iid]) => iid));
      const n = field.filter((iid) => fitsSpec(table, iid, { ...c.what, controller: 'you' }, who[0], zoneNow, { overlay: now?.overlay ?? ctx.overlay, charsOf: now?.charsOf ?? ctx.charsOf, sourceIid: item.source.iid })).length;
      if (c.atLeast !== undefined) return n >= c.atLeast;
      if (c.exactly !== undefined) return n === c.exactly;
      if (c.fewerThan !== undefined) return n < c.fewerThan;
      return n > 0;
    }
    return undefined;
  };

  // Effects inside a branch keep their parent's index, so they find its target slot.
  let parent = -1;
  const run = (effects: Effect[], top: boolean) => effects.forEach((e, i) => {
    tick(`resolving ${item.text || 'an ability'}`);
    const saved = parent;
    if (top) parent = i;
    one(e, top ? i : parent);
    parent = saved;
  });

  // The goldfish (a solo table's dummy opponent) only takes damage and loses life: it has no hand, library or permanents.
  let effectKind = '';
  const players = (w: Who, i: number): SeatId[] | null => {
    const r = playersAll(w, i);
    if (!r || !r.includes(GOLDFISH) || effectKind === 'damage' || effectKind === 'lose_life') return r;
    return r.filter((x) => x !== GOLDFISH);
  };

  // Helpers the keyword actions use (rules/engine/keywordActions.ts).
  const kh: KeywordHelpers = {
    table, me, item, ctx, out, library, moved, legal,
    ask, manual, amount, players, objects, moveEach, zoneNow, mintTokens, countersNow, keywordEvent,
    fits: (iid, spec, controller) => fits(iid, spec, controller),
  };

  function one(e: Effect, i: number): void {
    const outerKind = effectKind;
    effectKind = e.kind;
    try { oneEffect(e, i); } finally { effectKind = outerKind; }
  }

  function oneEffect(e: Effect, i: number): void {
    switch (e.kind) {
      case 'draw':
      case 'mill': {
        const who = players(e.who, i);
        const n = amount(e.amount);
        if (!who || n === null) return manual(`${e.kind} ${amountWords(e.amount)} (choose who / how many)`);
        for (const seat of who) {
          if (!hasCards(seat)) continue;
          out.tableEvents.push({ type: e.kind, seat, count: n });
          // Later effects of this item see the drawn / milled cards where they went (Growth Spiral).
          for (const iid of library[seat].slice(0, n)) moved[iid] = e.kind === 'draw' ? 'hand' : 'graveyard';
          library[seat] = library[seat].slice(n);
          if (e.kind === 'draw') tally.cards_drawn_this_way += n;
        }
        return;
      }
      case 'discard': {
        const who = players(e.who, i);
        if (!who) return manual('discard (choose who)');
        for (const seat of who) {
          // 608.2c: in printed order. "Draw two cards, then discard two cards": the hand includes the
          // cards this item just drew (still on top of the library until its events are applied).
          const drawnNow = Object.entries(moved).filter(([iid, z]) => z === 'hand' && table.cards[iid]?.owner === seat && !zonesOf(seat).hand.includes(iid)).map(([iid]) => iid);
          // A spell's card waits in its owner's hand while it's on the stack (this one too): not in the hand (601.2a).
          const onStackCards = new Set([item.source.iid, ...(ctx.stackItems ?? []).flatMap((it) => (it.kind === 'spell' && it.source.iid ? [it.source.iid] : []))]);
          const hand = [...zonesOf(seat).hand.filter((x) => zoneNow(x) === 'hand' && !onStackCards.has(x)), ...drawnNow];
          if (e.amount === 'hand') { moveEach(hand, 'graveyard'); continue; }
          const n = amount(e.amount);
          if (n === null || e.random) { manual(`discard ${e.random ? 'at random' : amountWords(e.amount)}`); continue; }
          if (hand.length <= n) { moveEach(hand, 'graveyard'); continue; }
          const a = ask({ kind: 'choose_objects', seat, among: hand, min: n, max: n, text: `${seatName(seat)}: discard ${n}` });
          if (a === undefined) { manual(`${seatName(seat)} discards ${n}`); continue; }
          moveEach((a as string[]).slice(0, n), 'graveyard');
        }
        return;
      }
      case 'gain_life':
      case 'lose_life': {
        const who = players(e.who, i);
        const n = amount(e.amount);
        if (!who || n === null) return manual(`${e.kind.replace('_', ' ')} ${amountWords(e.amount)}`);
        for (const seat of who) life(seat, e.kind === 'gain_life' ? n : -n);
        return;
      }
      case 'damage': {
        const n = amount(e.amount);
        if (n === null) return manual(`deal ${amountWords(e.amount)} damage`);
        if (e.source && e.source.quantifier !== 'this') return manual(`deal ${n} damage (from another source)`);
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
        for (const t of targets) damageTo(t, n);
        return;
      }
      case 'destroy': {
        const iids = objects(e.what, i);
        if (iids === null) return manual('destroy (choose which)');
        if (!ctx.keywordsOf && iids.length > 1) return manual('destroy each matching permanent (check indestructible)');
        moveEach(iids.filter((iid) => !kw(iid).includes('indestructible')), 'graveyard');
        return;
      }
      case 'sacrifice': {
        const who = players(e.who, i);
        if (!who) return manual('sacrifice (choose who)');
        for (const seat of who) {
          // "Sacrifice it / this": that object; otherwise the player chooses one of theirs.
          const keep = e.what.quantifier === 'this' || e.what.quantifier === 'that';
          // "Sacrifice another creature": the source isn't one of the choices.
          const spec: ObjectSpec = { ...e.what, controller: 'you', quantifier: keep ? e.what.quantifier : e.what.quantifier === 'another' ? 'another' : 'a' };
          const iids = objects(spec, i, seat, 'sacrifice');
          if (iids === null) { manual(`${seatName(seat)} sacrifices ${describeSpec(e.what)}`); continue; }
          const mine = iids.filter((iid) => table.cards[iid].controller === seat);
          moveEach(mine, 'graveyard');
          // Mark them as sacrificed (701.21), for "whenever you sacrifice …".
          for (const ev of out.tableEvents) if (ev.type === 'move' && ev.to === 'graveyard' && ev.iids.length === 1 && mine.includes(ev.iids[0])) ev.sacrifice = true;
        }
        return;
      }
      case 'exile':
      case 'bounce': {
        // A whole graveyard: "exile target player's graveyard", "exile all graveyards".
        if (e.kind === 'exile' && e.what.noun === 'graveyard') {
          const seats = e.what.owner === 'target_player' ? (legal[`p${i}`] ?? []).flatMap((t) => ('seat' in t ? [t.seat] : []))
            : e.what.quantifier === 'each' ? live : e.what.owner === 'you' ? [me] : null;
          if (!seats) return manual('exile a graveyard (choose whose)');
          for (const seat of seats.filter(hasCards)) moveEach(zonesOf(seat).graveyard.filter((x) => zoneNow(x) === 'graveyard'), 'exile');
          return;
        }

        const iids = objects(e.what, i);
        if (iids === null) return manual(`${e.kind} (choose which)`);
        if (e.kind === 'exile' && e.faceDown) manual('exiled face down: turn them over by hand');
        if (e.kind === 'exile' && e.until) {
          // "Exile … until this leaves the battlefield" (610.3) / "until the next end step": comes back then.
          moveEach(iids, 'exile');
          const back: Effect[] = [{ kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }];
          if (e.until === 'source_leaves') registerDelayed({ on: 'leaves', what: { quantifier: 'this' } }, back, i);
          else registerDelayed({ on: 'step', step: 'end', whose: 'next' }, back, i);
          if (e.until === 'end_of_turn') manual('returns at end of turn: the engine returns it at the next end step');
          return;
        }
        if (e.kind === 'exile') return moveEach(iids, 'exile');
        if (e.to === 'hand') return moveEach(iids, 'hand');
        return moveEach(iids, 'library', e.to === 'library_top' ? 'top' : 'bottom');
      }
      case 'turn_face_up': {
        // "Then turn it face up" (Yarus returning a dead face-down creature; "turn target face-down creature face up").
        const iids = objects(e.what, i);
        if (iids === null) return manual('turn it face up');
        for (const iid of iids) {
          if (!table.cards[iid]?.faceDown && moved[iid] !== 'battlefield') continue;
          out.tableEvents.push({ type: 'flip', seat: table.cards[iid].controller, iid, faceDown: false });
          (out.gameEvents ??= []).push({ kind: 'turned_face_up', obj: { ...objInfo(table, iid)!, faceDown: false } });
        }
        return;
      }
      case 'tap':
      case 'untap': {
        const iids = objects(e.what, i);
        if (iids === null) return manual(`${e.kind} (choose which)`);
        if (iids.length) out.tableEvents.push({ type: 'tap', seat: me, iids, tapped: e.kind === 'tap' });
        return;
      }
      case 'add_counters': {
        const n = amount(e.amount);
        if (typeof e.what === 'string') {
          const who = players(e.what, i);
          if (!who || n === null || e.counter !== 'poison') return manual(`give ${amountWords(e.amount)} ${e.counter} counter(s)`);
          for (const seat of who) out.tableEvents.push({ type: 'poison', seat, delta: n });
          return;
        }
        const iids = objects(e.what, i);
        if (iids === null || n === null) return manual(`put ${amountWords(e.amount)} ${e.counter} counter(s)`);
        for (const iid of iids) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.counter, delta: n });
        return;
      }
      case 'attach': {
        // 701.3a: attach the source (or what `what` names) to the target, if it's still legal.
        const what = e.what.quantifier === 'this' ? (item.source.iid ? [item.source.iid] : []) : objects(e.what, i);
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
        const n = amount(e.amount);
        if (who && n !== null && e.token.copyOf) {
          // "a token that's a copy of …" (707.2): the token is that card, from wherever it is now (it may have died).
          const q = e.token.copyOf.quantifier;
          const attached = item.source.iid ? table.cards[item.source.iid]?.attachedTo ?? null : null;
          const from = q === 'this' ? [item.source.iid] : q === 'that' ? [context.iid ?? firstTargetIid()]
            : q === 'equipped' || q === 'enchanted' ? [attached]
            : TARGETED_OBJECT.has(q) ? (legal[`t${i}`] ?? []).map((t) => ('iid' in t ? t.iid : null)) : [null];
          const src = from.filter((x): x is string => !!x && !!table.cards[x]);
          if (!src.length) return manual(`create ${n} token copies of ${describeSpec(e.token.copyOf)}`);
          for (const iid of src) {
            const card = table.cards[iid];
            const def = table.defs[defIdOf(card)];
            const exceptions: CopyExceptions = { ...(ctx.overlay?.copyExceptions?.[iid] ?? {}), ...(e.token.exceptions ?? {}) };
            for (const seat of who) {
              out.tableEvents.push({ type: 'token_create', seat, def, count: n });
              if (Object.keys(exceptions).length) (out.copies ??= []).push({ defId: def.id, seat, exceptions });
              lastAffected = '@created';
            }
          }
          if (e.token.except && !e.token.exceptions) manual(`token copy "except ${e.token.except}": apply that by hand`);
          return;
        }
        // "an X/1 … where X is the number of oil counters on this" (Urabrask's Forge): the size counted now.
        const size = e.token.sizeAmount !== undefined ? amount(e.token.sizeAmount) : undefined;
        if (!who || n === null || e.token.copyOf || size === null) return manual(`create ${amountWords(e.amount)} ${e.token.name} token(s)`);
        // Treasure, Food, Clue… (111.10): the engine knows their abilities.
        const pre = !e.token.power && predefinedTokenDef(e.token.name);
        if (pre) {
          for (const seat of who) mintTokens(seat, pre, n);
          if (e.token.tapped) manual(`the ${e.token.name} token${n > 1 ? 's' : ''} enter tapped`);
          return;
        }
        const types = e.token.types.filter((t) => t !== e.token.name);
        const sized = (v: string | undefined) => (v === 'X' && size !== undefined ? String(size) : v ?? null);
        const def = customTokenDef({
          name: e.token.name,
          power: sized(e.token.power),
          toughness: sized(e.token.toughness),
          ...(e.token.abilities?.length ? { abilities: e.token.abilities } : {}),
          colors: (e.token.colors ?? []).map((c) => ({ white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' })[c] ?? '').filter(Boolean),
          typeLine: `Token ${types.map((t) => t[0].toUpperCase() + t.slice(1)).join(' ')} — ${e.token.name}`,
          ...(e.token.keywords?.length ? { keywords: e.token.keywords } : {}),
        });
        for (const seat of who) {
          const made = mintTokens(seat, def, n);
          if (e.token.tapped) out.tableEvents.push({ type: 'tap', seat, iids: made, tapped: true });
        }
        const extras = [
          e.token.attacking && 'enter attacking',

        ].filter(Boolean);
        if (extras.length) manual(`the ${e.token.name} token${n > 1 ? 's' : ''}: ${extras.join('; ')}`);
        return;
      }
      case 'counter_spell': {
        for (const t of legal[`t${i}`] ?? []) if ('stackId' in t) out.stackEvents.push({ type: 'counter', id: t.stackId, by: me });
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
        // 701.10f: doubling the counters on a permanent puts that many more on it.
        if (e.what === 'counters' && typeof e.of !== 'string') {
          const iids = objects(e.of, i);
          if (iids === null || !e.counter) return manual(`double the ${e.counter ?? ''} counters`);
          for (const iid of iids) { const n = countersNow(iid, e.counter); if (n > 0) out.tableEvents.push({ type: 'counter', seat: me, iid, kind: e.counter, delta: n }); }
          return;
        }
        // 701.10d-e: doubling a creature's power gives it +X/+0, X its power (as it is now); the same for toughness.
        if (e.what !== 'power' && e.what !== 'power_and_toughness') return manual(`double ${e.what.replace(/_/g, ' ')}`);
        const iids = typeof e.of === 'string' ? null : objects(e.of, i);
        if (iids === null || !ctx.charsOf) return manual(`double ${e.what.replace(/_/g, ' and ')}`);
        for (const iid of iids) {
          const ch = ctx.charsOf(iid);
          if (ch?.power === undefined) continue;
          const p = ch.power, t = e.what === 'power_and_toughness' ? ch.toughness ?? 0 : 0;
          if (p || t) out.overlayEvents.push({ type: 'pump', iid, power: p, toughness: t, until: e.duration ?? 'end_of_turn', by: me, turn: table.turn, source: item.source.name });
        }
        return;
      }
      case 'grant': {
        const iids = objects(e.what, i);
        if (iids === null || e.abilities?.length || e.keywordCost) return manual(`gains ${e.keywords.join(', ')} ${e.duration.replace(/_/g, ' ')}`);
        for (const iid of iids) out.overlayEvents.push({ type: 'effect', effect: { kind: 'grant', iid, keywords: e.keywords, ...(e.remove ? { remove: e.remove } : {}), ...(e.removeAll ? { removeAll: true } : {}), until: e.duration, by: me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'becomes': {
        const iids = objects(e.what, i);
        const p = e.power === undefined ? undefined : amount(e.power), t = e.toughness === undefined ? undefined : amount(e.toughness);
        if (iids === null || e.copyOf || e.exceptions || e.except || p === null || t === null) return manual(`becomes … ${e.duration.replace(/_/g, ' ')}`);
        for (const iid of iids) {
          out.overlayEvents.push({ type: 'effect', effect: {
            kind: 'becomes', iid, until: e.duration, by: me, turn: table.turn, source: item.source.iid,
            ...(p !== undefined ? { power: p } : {}), ...(t !== undefined ? { toughness: t } : {}),
            ...(e.addTypes ? { addTypes: e.addTypes } : {}), ...(e.setTypes ? { setTypes: e.setTypes } : {}), ...(e.addSubtypes ? { addSubtypes: e.addSubtypes } : {}),
            ...(e.colors ? { colors: e.colors } : {}), ...(e.keywords ? { keywords: e.keywords } : {}), ...(e.loseAbilities ? { loseAbilities: true } : {}),
          } });
        }
        return;
      }
      case 'gain_control': {
        const iids = objects(e.what, i);
        if (iids === null) return manual(`gain control ${e.duration.replace(/_/g, ' ')}`);
        for (const iid of iids) out.overlayEvents.push({ type: 'effect', effect: { kind: 'control', iid, controller: me, until: e.duration, by: me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'prevent_damage': {
        if (e.then?.length || (e.from && e.from.quantifier !== 'target')) return manual('prevent damage (by hand)');
        const amount = e.amount === 'all' ? 'all' as const : amount_(e.amount);
        if (amount === null) return manual('prevent damage (how much?)');
        const base = { until: e.duration, by: me, turn: table.turn, source: item.source.iid, amount, ...(e.combatOnly ? { combatOnly: true } : {}), ...(e.noncombatOnly ? { noncombatOnly: true } : {}) };
        const from = e.from ? (legal[`t${i}`] ?? []).flatMap((t) => ('iid' in t ? [t.iid] : [])) : [undefined];
        let tos: ({ toSeat: SeatId } | { toIid: string } | Record<string, never>)[] = [{}];
        if (typeof e.to === 'string') { const w = players(e.to, i); if (!w) return manual('prevent damage (to whom?)'); tos = w.map((x) => ({ toSeat: x })); }
        else if (e.to) { const o = objects(e.to, i); if (o === null) return manual('prevent damage (to what?)'); tos = o.map((x) => ({ toIid: x })); }
        for (const f of from) for (const to of tos) out.overlayEvents.push({ type: 'effect', effect: { kind: 'prevent', iid: '', ...base, ...to, ...(f ? { fromIid: f } : {}) } });
        return;
      }
      case 'shuffle': {
        // "Shuffle it into its owner's library" (Green Sun's Zenith), "shuffle your graveyard into your library".
        const who = players(e.who, i);
        if (!who) return manual('shuffle (whose library?)');
        const into: string[] = [];
        if (e.what) {
          const objs = e.what.quantifier === 'this' ? (item.source.iid ? [item.source.iid] : []) : objects(e.what, i);
          if (objs === null) return manual(`shuffle ${describeSpec(e.what)} into the library`);
          into.push(...objs.filter((x) => table.cards[x]));
        }
        for (const seat of who) for (const z of e.zones ?? []) into.push(...(zonesOf(seat)[z as ZoneId] ?? []).filter((x) => zoneNow(x) === z));
        if (into.length) moveEach(into, 'library');
        for (const seat of new Set([...who, ...into.map((x) => table.cards[x].owner)])) (out.shuffles ??= []).push({ seat });
        return;
      }
      case 'search_library': {
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual('search a library (whose?)');
        const seat = who[0];
        const n = e.countAmount !== undefined ? amount(e.countAmount) : typeof e.what.count === 'number' ? e.what.count : 1;
        if (n === null || e.alsoFrom?.length) return manual(`search for ${describeSpec(e.what)}${e.alsoFrom?.length ? ' (also another zone)' : ''}`);
        // "with mana value X or less" (Green Sun's Zenith): X is the number chosen as it was cast.
        const st = e.what.stat && typeof e.what.stat.value !== 'number' ? amount(e.what.stat.value) : undefined;
        const all = searchCandidates(table, seat, st !== undefined && st !== null && e.what.stat ? { ...e.what, stat: { ...e.what.stat, value: st } } : e.what, ['library'], (ctx.charsOf as { everyType?: Set<string> } | undefined)?.everyType);
        // Cards an earlier part of this item already took aren't in the library any more.
        const still = (x: string) => zoneNow(x) === 'library';
        const c = { fit: all.fit.filter(still), unsure: all.unsure.filter(still) };
        const to = e.to === 'library_top' ? 'library' : e.to;
        const a = ask({ kind: 'search', seat, among: [...c.fit, ...c.unsure], unsure: c.unsure, max: n, to: e.to, ...(e.restTo ? { restTo: e.restTo } : {}), text: `${seatName(seat)}: search for ${n > 1 ? `up to ${n}` : e.upTo ? 'up to one' : 'one'} ${describeSpec(e.what)}` });
        if (a === undefined) return manual(`search your library for ${describeSpec(e.what)} → ${e.to.replace('_', ' ')}${e.tapped ? ' tapped' : ''}${e.shuffle ? ', then shuffle' : ''}`);
        const picked = (a as string[]).filter((iid) => c.fit.includes(iid) || c.unsure.includes(iid)).slice(0, n);
        const found = picked.map((iid, k) => {
          const dest = (k > 0 && e.restTo ? e.restTo : to) as ZoneId;
          return { iid, to: dest, ...(dest === 'battlefield' && e.tapped && !(k > 0 && e.restTo) ? { tapped: true } : {}) };
        });
        // "then shuffle and put the card on top": it stays in the library and goes on top after the shuffle.
        const onTop = e.to === 'library_top' ? picked : [];
        out.tableEvents.push({ type: 'search_library', seat, found: found.filter((f) => !onTop.includes(f.iid)), ...(e.reveal ? { reveal: true } : {}) });
        for (const f of found) if (!onTop.includes(f.iid)) moved[f.iid] = f.to;
        if (found.length) lastAffected = found.map((f) => f.iid);
        if (e.shuffle !== false) (out.shuffles ??= []).push({ seat, ...(onTop.length ? { thenTop: onTop } : {}) });
        return;
      }
      case 'return_from_graveyard': {
        if (e.to !== 'battlefield' && e.to !== 'hand' && e.to !== 'library' && e.to !== 'exile') return manual(`return ${describeSpec(e.what)} to ${e.to}`);
        const iids = objects({ ...e.what, zone: e.what.zone ?? 'graveyard' }, i, me, 'return');
        if (iids === null) return manual(`return ${describeSpec(e.what)} from a graveyard to ${e.to}`);
        if (e.to === 'battlefield') toBattlefield(iids, e, i);
        else moveEach(iids, e.to as ZoneId);
        return;
      }
      case 'move': {
        // "Put a land card from your hand onto the battlefield", "return it from exile", "put it on the bottom".
        const from = e.from ?? e.what.zone;
        const to = e.to === 'library_top' || e.to === 'library_bottom' ? 'library' : e.to;
        const iids = objects({ ...e.what, ...(from ? { zone: from } : {}) }, i, me, `put onto ${String(to)}`, !!e.optional);
        if (iids === null) return manual(`move ${describeSpec(e.what)} to ${e.to.replace(/_/g, ' ')}`);
        if (to === 'battlefield') toBattlefield(iids, e, i);
        else if (to === 'library') moveEach(iids, 'library', e.to === 'library_bottom' ? 'bottom' : 'top');
        else moveEach(iids, to as ZoneId);
        return;
      }
      case 'scry':
      case 'surveil': {
        const who = players(e.who, i);
        const n = amount(e.amount);
        if (!who || who.length !== 1 || n === null) return manual(`${e.kind} ${amountWords(e.amount)}`);
        const seat = who[0];
        const cards = library[seat].slice(0, n);
        if (!cards.length) return;
        const away = e.kind === 'scry' ? 'bottom' : 'graveyard';
        const a = ask({ kind: 'order_library', seat, cards, away, text: `${seatName(seat)}: ${e.kind} ${n}` });
        if (a === undefined) return manual(`${e.kind} ${n}`);
        const { top, away: gone } = a as { top: string[]; away: string[] };
        if (gone.length) {
          out.tableEvents.push(away === 'bottom'
            ? { type: 'move', seat, iids: gone, to: 'library', where: 'bottom' }
            : { type: 'move', seat, iids: gone, to: 'graveyard' });
        }
        if (top.length) out.tableEvents.push({ type: 'move', seat, iids: top, to: 'library', where: 'top' });
        library[seat] = [...top, ...library[seat].slice(n), ...(away === 'bottom' ? gone : [])];
        return;
      }
      case 'pay': {
        const who = players(e.who, i);
        for (const c of e.costs) {
          if (c.kind === 'pay_life' && who) {
            const n = amount(c.amount);
            if (n !== null) { for (const s of who) life(s, -n); continue; }
          }
          if (c.kind === 'mana' || c.kind === 'mana_amount') continue; // mana isn't tracked: paying is the player's word
          manual(`pay ${costText([c], amount)}`);
        }
        return;
      }
      case 'unless_pays': {
        const who = players(e.who, i);
        const costs = costText(e.costs, amount);
        if (!who || who.length !== 1) return manual(`unless ${e.who.replace(/_/g, ' ')} pays ${costs}`);
        const a = ask({ kind: 'pay', seat: who[0], costs, text: `${seatName(who[0])}: pay ${costs}?` });
        if (a === undefined) return manual(`unless ${seatName(who[0])} pays ${costs}`);
        tally.did = a === true;
        if (!a) run(e.effects, false);
        return;
      }
      case 'may': {
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual(`${e.who.replace(/_/g, ' ')} may …`);
        if (e.oncePerTurn) return manual('may (once each turn: check whether it was used)');
        const a = ask({ kind: 'may', seat: who[0], text: `${seatName(who[0])}: ${item.source.name} — ${e.effects.map(effectWords).join(', then ')}?` });
        if (a === undefined) return manual(`${seatName(who[0])} may: ${e.effects.map((x) => x.kind.replace(/_/g, ' ')).join(', ')}`);
        tally.did = a === true;
        if (a) { run(e.effects, false); if (e.ifDo) run(e.ifDo, false); }
        else if (e.ifNot) run(e.ifNot, false);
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
          const objs = objects({ ...e.of, quantifier: e.of.quantifier === 'target' ? 'target' : 'each' }, i);
          if (objs === null) return manual('for each object …');
          const saved = context.iid, savedParent = parent;
          parent = -1; // a target inside "for each …" is chosen per object: not held on the stack yet
          for (const iid of objs) { context.iid = iid; run(e.effects, false); }
          context.iid = saved;
          parent = savedParent;
          return;
        }
        const who = players(e.of, i);
        if (!who) return manual(`for each ${e.of.replace(/_/g, ' ')} …`);
        const saved = context.player, savedParent = parent;
        parent = -1;
        for (const seat of who) { context.player = seat; run(e.effects, false); }
        context.player = saved;
        parent = savedParent;
        return;
      }
      case 'choose_one': {
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual('choose one …');
        const options = e.options.map((o) => o.map((x) => x.kind.replace(/_/g, ' ')).join(', '));
        const a = ask({ kind: 'choose_option', seat: who[0], options, text: `${seatName(who[0])}: choose one` });
        if (a === undefined) return manual(`choose one: ${options.join(' / ')}`);
        run(e.options[a as number] ?? [], false);
        return;
      }
      case 'delayed':
        registerDelayed(e.event, e.effects, i, !!e.repeatsUntil, e.repeatsUntil);
        return;
      case 'dig': {
        const who = players(e.who, i);
        const n = amount(e.amount);
        if (!who || who.length !== 1 || n === null || e.take?.faceDown || e.take?.as) return manual(`look at the top ${amountWords(e.amount)} cards`);
        const seat = who[0];
        const cards = library[seat].slice(0, n);
        if (!cards.length) return;
        const fit = e.take?.what ? searchCandidates({ ...table, players: table.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, library: cards } } : p)) }, seat, e.take.what) : { fit: cards, unsure: [] };
        const pool = [...fit.fit, ...fit.unsure];
        const max = !e.take ? 0 : e.take.upTo === 'any' ? pool.length : Math.min(e.take.upTo, pool.length);
        const min = !e.take ? 0 : e.take.all ? pool.length : e.take.optional || e.take.upTo === 'any' ? 0 : Math.min(1, max);
        const a = ask({ kind: 'dig', seat, cards, fit: pool, min, max, to: e.take?.to ?? 'none', rest: e.rest, reveal: !!e.reveal, text: `${seatName(seat)}: look at the top ${cards.length}${e.take ? ', take up to ' + max : ''}` });
        if (a === undefined) return manual(`look at the top ${n}: ${e.take ? `take up to ${e.take.upTo} to ${e.take.to}, ` : ''}the rest ${e.rest.replace(/_/g, ' ')}`);
        const ans = a as { top: string[]; away: string[] };
        const taken = ans.top.filter((x) => pool.includes(x)).slice(0, max);
        const others = cards.filter((x) => !taken.includes(x));
        const restOrder = [...ans.away.filter((x) => others.includes(x)), ...others.filter((x) => !ans.away.includes(x))];
        const shown = e.reveal ? cards : e.take?.reveal ? taken : [];
        if (shown.length) out.tableEvents.push({ type: 'reveal', seat, iids: shown });
        if (taken.length && e.take) {
          const to = e.take.to === 'library_top' ? 'library' : e.take.to;
          if (to === 'battlefield') toBattlefield(taken, { tapped: e.take.tapped }, i);
          else moveEach(taken, to as ZoneId, to === 'library' ? 'top' : undefined);
        }
        library[seat] = library[seat].filter((x) => !cards.includes(x));
        switch (e.rest) {
          case 'top_any_order': if (restOrder.length) out.tableEvents.push({ type: 'move', seat, iids: restOrder, to: 'library', where: 'top' }); library[seat] = [...restOrder, ...library[seat]]; break;
          case 'bottom_any_order': case 'bottom_random':
            if (e.rest === 'bottom_random') manual('the rest go on the bottom in a random order');
            if (restOrder.length) out.tableEvents.push({ type: 'move', seat, iids: restOrder, to: 'library', where: 'bottom' });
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
        const want = e.count === undefined ? 1 : amount(e.count);
        if (!who || who.length !== 1 || want === null) return manual('reveal cards until …');
        const seat = who[0];
        // The library order is known, so the revealed run is too (701.20).
        const lib = library[seat];
        const hits: string[] = [];
        let k = 0;
        for (; k < lib.length && hits.length < want; k++) {
          const one = searchCandidates({ ...table, players: table.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, library: [lib[k]] } } : p)) }, seat, e.until);
          if (one.unsure.length) return manual(`reveal until ${describeSpec(e.until)} (the engine can't judge one of the cards)`);
          if (one.fit.length) hits.push(lib[k]);
        }
        const revealed = lib.slice(0, k);
        if (!revealed.length) return;
        out.tableEvents.push({ type: 'reveal', seat, iids: revealed });
        let put = hits;
        if (e.optional && hits.length) {
          const a = ask({ kind: 'may', seat, text: `${seatName(seat)}: put ${hits.length > 1 ? 'them' : 'it'} ${e.to === 'battlefield' ? 'onto the battlefield' : `into your ${e.to}`}?` });
          if (a === undefined) return manual(`reveal until ${describeSpec(e.until)}; you may put it ${e.to}`);
          if (!a) put = [];
        }
        const to = e.to === 'library_top' ? 'library' : e.to;
        if (to === 'battlefield') toBattlefield(put, { tapped: e.tapped }, i);
        else moveEach(put, to as ZoneId);
        const rest = revealed.filter((x) => !put.includes(x));
        library[seat] = lib.slice(k);
        if (e.rest === 'graveyard' || e.rest === 'exile') moveEach(rest, e.rest);
        else if (e.rest === 'shuffle') { (out.shuffles ??= []).push({ seat }); }
        else if (rest.length) {
          if (e.rest === 'bottom_random') manual('the rest go on the bottom in a random order');
          if (e.rest === 'bottom_any_order' && rest.length > 1) {
            const a = ask({ kind: 'dig', seat, cards: rest, fit: [], min: 0, max: 0, to: 'none', rest: 'bottom_any_order', reveal: true, text: `${seatName(seat)}: order the rest for the bottom` });
            const order = a && typeof a === 'object' && 'away' in a ? [...a.away.filter((x) => rest.includes(x)), ...rest.filter((x) => !a.away.includes(x))] : rest;
            out.tableEvents.push({ type: 'move', seat, iids: order, to: 'library', where: 'bottom' });
          } else out.tableEvents.push({ type: 'move', seat, iids: rest, to: 'library', where: 'bottom' });
        }
        return;
      }
      case 'roll_die': {
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual(`roll a d${e.sides}`);
        const r = ask({ kind: 'roll', seat: who[0], sides: e.sides, text: `${seatName(who[0])}: roll a d${e.sides}`, ...(rollThen(item.effects.slice(i + 1)) ? { then: rollThen(item.effects.slice(i + 1))! } : {}) });
        if (typeof r !== 'number') return manual(`roll a d${e.sides}`);
        out.tableEvents.push({ type: 'dice', seat: who[0], sides: e.sides, result: r });
        tally.die_result = r;
        for (const row of e.results ?? []) if (r >= row.min && r <= row.max) run(row.effects, false);
        return;
      }
      case 'cast_free': {
        // "You may cast a spell with mana value X or less from your hand without paying its mana cost."
        const who = players(e.who, i);
        if (!who || who.length !== 1) return manual('cast a spell for free (who?)');
        const seat = who[0];
        const zone = (e.what.zone ?? 'hand') as ZoneId;
        // Hideaway (702.75): "play the exiled card": only the card this permanent exiled, a land too.
        const hiddenCard = item.source.iid ? ctx.overlay?.hidden?.[item.source.iid] : undefined;
        if (zone === 'exile' && (e.what.exiledWith === 'this' || e.what.quantifier === 'that') && item.source.iid) {
          if (!hiddenCard || zoneNow(hiddenCard) !== 'exile') return;
          const o = objInfo(table, hiddenCard);
          const a = e.optional === false ? true : ask({ kind: 'may', seat, text: `${seatName(seat)}: play ${o?.name || 'the exiled card'} without paying its mana cost?` });
          if (a === undefined) return manual('you may play the exiled card without paying its mana cost');
          if (!a) return;
          if (o && /\bland\b/i.test(o.typeLine.split(' — ')[0])) {
            // Playing a land (305.1): it's your land for the turn.
            out.tableEvents.push({ type: 'flip', seat, iid: hiddenCard, faceDown: false }, { type: 'move', seat, iids: [hiddenCard], to: 'battlefield', played: true });
            moved[hiddenCard] = 'battlefield';
          } else {
            out.tableEvents.push({ type: 'flip', seat, iid: hiddenCard, faceDown: false });
            (out.casts ??= []).push({ seat, iid: hiddenCard, info: { free: true, from: 'exile' } });
          }
          out.overlayEvents.push({ type: 'hidden', source: item.source.iid, iid: null });
          return;
        }
        // Spells only (not lands), within the mana value limit ("X or less") once X is known.
        const st = e.what.stat;
        const limit = st?.stat === 'mana_value' ? amount(st.value) : null;
        if (st && st.stat === 'mana_value' && limit === null) return manual(`cast ${describeSpec(e.what)} without paying its mana cost (mana value limit unknown)`);
        const pool = (table.players[seat]?.zones[zone] ?? []).filter((iid) => zoneNow(iid) === zone).filter((iid) => {
          const o = objInfo(table, iid);
          if (!o || /\bland\b/i.test(o.typeLine.split(' — ')[0])) return false;
          if (!fitsSpec(table, iid, { ...e.what, zone, stat: undefined, quantifier: 'a', noun: undefined }, seat, zoneNow)) return false;
          return st && limit !== null && o.manaValue !== undefined ? compareNums(o.manaValue, st.op, limit) : true;
        });
        if (!pool.length) return;
        const a = ask({ kind: 'choose_objects', seat, among: pool, min: 0, max: 1, text: `${seatName(seat)}: cast one of these without paying its mana cost?` });
        if (a === undefined) return manual(`cast ${describeSpec(e.what)} without paying its mana cost`);
        for (const iid of (a as string[]).filter((x) => pool.includes(x)).slice(0, 1)) (out.casts ??= []).push({ seat, iid, info: { free: true, from: zone } });
        return;
      }
      case 'impulse': {
        // Exile the top cards; the player may play / cast them until a time (the table shows the permission).
        const from = players(e.from, i);
        const n = amount(e.amount);
        const who = players(e.who, i);
        if (!from || from.length !== 1 || n === null || !who || who.length !== 1 || e.faceDown) return manual('exile the top cards; they may be played');
        const cards = library[from[0]].slice(0, n);
        moveEach(cards, 'exile');
        library[from[0]] = library[from[0]].slice(n);
        if (e.until === 'resolution') {
          const pick = ask({ kind: 'choose_objects', seat: who[0], among: cards, min: 0, max: cards.length, text: `${seatName(who[0])}: cast any of them now${e.free ? ' for free' : ''}?` });
          if (pick === undefined) return manual(`you may cast the exiled cards now${e.free ? ' without paying their mana costs' : ''}`);
          for (const iid of (pick as string[]).filter((x) => cards.includes(x))) (out.casts ??= []).push({ seat: who[0], iid, info: { from: 'exile', ...(e.free ? { free: true } : {}) } });
          return;
        }
        const until = e.until === 'end_of_next_turn' ? 'until_end_of_your_next_turn' : e.until;
        if (cards.length) out.overlayEvents.push({ type: 'may_play', grant: { iids: cards, seat: who[0], mode: e.mode, until, by: me, turn: table.turn, ...(e.free ? { free: true } : {}) } });
        if (e.what || e.anyManaType || e.rest) manual('limits on playing them (which cards, mana, where the rest go): check by hand');
        return;
      }
      case 'may_play': {
        const who = players(e.who, i);
        const iids = objects({ ...e.what, zone: e.what.zone ?? 'graveyard' }, i);
        if (!who || who.length !== 1 || iids === null) return manual(`may ${e.mode} ${describeSpec(e.what)}`);
        if (iids.length) out.overlayEvents.push({ type: 'may_play', grant: { iids, seat: who[0], mode: e.mode, until: e.until, by: me, turn: table.turn, ...(e.free ? { free: true } : {}) } });
        if (e.costChange || e.anyManaType) manual('a different cost or mana rule applies to playing it');
        return;
      }
      case 'copy_spell': {
        // 707.10: copies go on the stack with the same targets; new targets are the players' to pick (a fix).
        const times = e.times === undefined ? 1 : amount(e.times);
        if (times === null) return manual('copy the spell (how many times?)');
        const q = e.what.quantifier;
        if (q === 'this') out.stackEvents.push({ type: 'copy', item, times, by: me });
        else if (q === 'that' && context.stackId) out.stackEvents.push({ type: 'copy', id: context.stackId, times, by: me });
        else {
          const ids = (legal[`t${i}`] ?? []).flatMap((t) => ('stackId' in t ? [t.stackId] : []));
          if (!ids.length) return manual(`copy ${describeSpec(e.what)}`);
          for (const id of ids) out.stackEvents.push({ type: 'copy', id, times, by: me });
        }
        if (e.newTargets) manual('the copies may have new targets: change them on the stack if you want');
        if (e.exceptions) manual('the copies have an exception: apply it by hand');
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
        const creature = (iid: string | null): iid is string => !!iid && zoneNow(iid) === 'battlefield' && /\bcreature\b/i.test(ctx.charsOf?.(iid)?.typeLine ?? typeLineOf(table, iid));
        // 701.14b: if either isn't a creature on the battlefield any more, no damage is dealt to or by it.
        if (!creature(a) || !creature(b)) return;
        const power = (iid: string) => {
          const c = ctx.charsOf?.(iid)?.power;
          if (c !== undefined) return c;
          const card = table.cards[iid];
          return currentPT(card, table.defs[defIdOf(card)], ctx.overlay)?.power ?? 0;
        };
        const pa = Math.max(0, power(a)), pb = Math.max(0, power(b));
        // 701.14c: a creature fighting itself deals damage to itself twice.
        if (a === b) { damageTo({ iid: a }, pa * 2, a); return; }
        damageTo({ iid: b }, pa, a);
        damageTo({ iid: a }, pb, b);
        return;
      }
      case 'keyword_action':
        return keywordAction(e, i, kh);
      case 'repeat': {
        const n = amount(e.times);
        if (n === null) return manual('repeat …');
        for (let k = 0; k < n; k++) run(e.effects, false);
        return;
      }
      case 'extra_combat': {
        // 500.8: "there's an additional combat phase after this one" (Aurelia, Karlach).
        if (e.untap) { const iids = objects(e.untap, i); if (iids?.length) out.tableEvents.push({ type: 'tap', seat: me, iids, tapped: false }); }
        out.overlayEvents.push({ type: 'extra_combat' });
        if (e.thenMainPhase) manual('an additional main phase after it: play it by hand');
        return;
      }
      case 'extra_turn': {
        const who = players(e.who, i);
        if (!who) return manual('an extra turn (whose?)');
        for (const seat of who) out.overlayEvents.push({ type: 'extra_turn', seat });
        return;
      }
      case 'rule': {
        // A one-shot rule on objects for a while (611.2): "target creature can't block this turn".
        const what = 'what' in e.rule ? (e.rule as { what?: ObjectSpec }).what : undefined;
        if (!what || typeof what !== 'object') return manual(`${e.rule.kind.replace(/_/g, ' ')} ${e.duration.replace(/_/g, ' ')}`);
        const iids = objects(what, i);
        if (iids === null) return manual(`${e.rule.kind.replace(/_/g, ' ')} ${e.duration.replace(/_/g, ' ')}`);
        for (const iid of iids) out.overlayEvents.push({ type: 'effect', effect: { kind: 'rule', iid, rule: e.rule, until: e.duration, by: me, turn: table.turn, source: item.source.iid } });
        return;
      }
      case 'change_targets': {
        // 115.7: the controller of this effect may choose new legal targets for the targeted spell or
        // ability (one at a time, each staying legal). Choosing nothing keeps a target as it is.
        for (const t of legal[`t${i}`] ?? []) {
          if (!('stackId' in t)) continue;
          const target = ctx.stackItems?.find((x) => x.id === t.stackId);
          if (!target) continue;
          const slots = targetSlots(target.effects);
          if (e.what.singleTarget && slots.reduce((n, sl) => n + (target.targets[sl.slot]?.length ?? 0), 0) !== 1) { manual(`${target.source.name} has more than one target`); continue; }
          let changed = false;
          const next: Record<string, Target[]> = { ...target.targets };
          for (const sl of slots) {
            const pool: Target[] = [
              ...(sl.kind !== 'object' ? live.map((seat) => ({ seat })) : []),
              ...(sl.kind !== 'player' ? table.players.flatMap((p) => p.zones[(sl.spec?.zone ?? 'battlefield') as ZoneId] ?? []).map((iid) => ({ iid })) : []),
            ];
            const ok = pool.filter((x) => targetLegal(table, target, sl, x, live, ctx.onStack ?? [], { overlay: ctx.overlay, charsOf: ctx.charsOf }));
            if (!ok.length) continue;
            const ids = ok.map((x) => ('seat' in x ? `p${x.seat}` : (x as { iid: string }).iid));
            const a = ask({ kind: 'choose_objects', seat: me, among: ids, min: 0, max: sl.max, none: 'Keep the target', text: `${seatName(me)}: new target for ${target.source.name}? (115.7)` });
            if (a === undefined) return manual(`change the target of ${target.source.name}`);
            const pick = (a as string[]).filter((x) => ids.includes(x));
            if (!pick.length) continue;
            next[sl.slot] = pick.map((x) => (/^p-?\d+$/.test(x) ? { seat: Number(x.slice(1)) } : { iid: x }));
            changed = true;
          }
          if (changed) out.stackEvents.push({ type: 'fix_targets', seat: me, id: target.id, targets: next, reason: `new targets from ${item.source.name} (115.7)` });
        }
        return;
      }
      default:
        return manual(e.kind === 'unparsed' ? e.text : e.kind.replace(/_/g, ' '));
    }
  }

  try {
    if (item.optional) {
      const a = ask({ kind: 'may', seat: me, text: `${seatName(me)}: ${item.source.name} — ${item.effects.map(effectWords).join(', then ')}?` });
      if (a === undefined) manual('optional ("you may"): the controller decides');
      else if (!a) optionalDeclined = true;
    }
    if (!optionalDeclined) run(item.effects, true);
  } catch (err) {
    if (err instanceof NeedsAnswer) {
      return { outcome: 'needs_answer', tableEvents: [], overlayEvents: [], stackEvents: [], manual: [], question: err.question };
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
    effects: [{ kind: 'copy_spell', what: { quantifier: 'that' }, times: spellsBefore }],
    targets: {}, text: `${spell.source.name} — storm ×${spellsBefore}`, origin: 'engine',
    context: { player: spell.controller, stackId: spell.id },
  };
}
