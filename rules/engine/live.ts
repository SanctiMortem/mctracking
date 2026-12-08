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
import { publicName } from '@/game/faceDown';
import { faceUpCost } from './faceDown';
import { apply, commanderTax } from '@/game/core';
import { defaultRng, shuffled } from '@/game/actions';
import type { CastInfo, SeatId, Step, TableEvent, TableState, ZoneId } from '@/game/types';
import { applyOverlay, emptyOverlay, type CombatState, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import {
  orPlayerCovers, resolveItem, stackItemFits, stackItemFrom, stormTrigger, targetLegal, targetSlots, triggerItems,
  type Answer, type Question, type Resolution, type TargetSlot,
} from '../stack/resolve';
import { applyStack, emptyStack, topItem, type NewItem, type StackItem, type StackEvent, type StackState, type Target } from '../stack/stack';
import { castsThisTurn, emptyMemory, listenersOf, type GameEvent, type Triggered } from '../stack/triggers';
import { conditionWords } from '../stack/words';
import { unknownNote } from './unknown';
import { charsFor, summoningSick } from './characteristics';
import { modifyDamage, revealFromHand, revealWords } from './replace';
import { enchantSpec, splitHalves } from './catalog';
import { altCosts, overloaded } from './altCosts';
import { activeStatics, withGrantedAbilities } from './statics';
import { detectAndRemember, isSaga, keywordsOf, recording, settle, type BehaviourOf } from './run';
import { defaultAnswer } from './sandbox';
import { shuffleEvents } from './search';
import { canAdvance, hasPriority, startNextStep } from './turn';
import { activationKey, activationProblem, restrictionHolds, timingProblem, type TimedAction } from './timing';
import { canAct } from './autopass';
import { compare as compareNumbers, creatureTypes, fitsObject, groupWords, objInfo } from './objects';
import type { CardBehaviour, Cost, Effect, ObjectSpec } from '../behaviour/types';
import { costTotal, parseCost, partsText, payFromPool, poolText, type CostParts } from './mana';
import { spellCost } from './costs';
import { addPool, manaCostValue, poolTotal, spendPool, type ManaKey, type ManaPool } from './mana';
import { damagePlan, damageWords, declareAttackers, declareBlockers, needsSecondDamageStep, type AttackDecl, type Assignment, type BlockDecl } from './combat';
import { GOLDFISH } from '../state/overlay';
import { STEPS } from '@/game/types';
import { EngineStuck, tick, withBudget } from './budget';
import { abilityMana, manaFromTapping, needsChosenColor } from './manaBoost';
import { loyaltyUsedThisTurn } from './timing';

/** Combat steps that pass by themselves when nothing happens in them (once attackers are declared). */
const AUTO_PASS = new Set<Step>(['declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat']);
const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s, i])) as Record<Step, number>;
const nameOfCard = (t: TableState, iid: string) => publicName(t, iid);

// ─── State ────────────────────────────────────────────────────────────────────

/** What the engine is waiting for. The full question (it may show hidden cards) is in `private[seat]`. */
export type Pending =
  | { kind: 'resolve'; seat: SeatId; itemId: string; answers: Answer[]; text: string }
  | { kind: 'step'; seat: SeatId; answers: Answer[]; text: string }
  | { kind: 'targets'; seat: SeatId; itemId: string; slot: string; text: string }
  /**
   * A choice the rules give a player in the middle of an action (pay 2 life or it enters tapped,
   * order replacement effects, the commander's zone, modes, X): nothing of the action happened
   * yet; the answer replays it from the start with this answer added (the engine is pure, so the
   * replay reaches the same question and takes the answer instead of guessing).
   */
  | { kind: 'replay'; seat: SeatId; text: string; action: RulesAction; answers: Answer[]; under?: Pending }
  /**
   * Declaring attackers or blockers (508.1, 509.1) as the next step starts: everything before it
   * stays done; the answers so far plus the next one start the step.
   */
  | { kind: 'combat'; seat: SeatId; text: string; answers: Answer[] };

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
  private: Record<string, { question: Question }>;
  /** Spells cast this turn per seat (type lines), for "first spell each turn". */
  casts: Record<string, string[]>;
  /** What this step left to the players (the newest of `notes`), shown on the board until dismissed. */
  recent?: string[];
  /** The active player chose End turn in this turn: they pass for the rest of it (others still get their stops). */
  endingTurn?: number;
  /** Floating mana per seat (106.4): added by mana abilities, spent on costs, emptied every step. */
  pool?: Record<string, ManaPool>;
  /**
   * The cards revealed by the last step (701.20: "Gabo revealed Forest"), from a hand or library:
   * every phone sees them for that moment only (game/view.ts), until the next engine step.
   */
  revealed?: { n: number; seat: SeatId; iids: string[] };
  /** The engine got stuck on a step (rules/engine/budget.ts): it proposes nothing until resumed; moves by hand go through. */
  stuck?: { what: string; action: string };
}

export type RulesAction =
  /** Switch the engine on at this table (from the current turn). */
  | { kind: 'start' }
  | { kind: 'stop' }
  /** Moves made by hand on the board: always applied; the engine settles what follows. */
  | { kind: 'manual'; seat: SeatId; events: TableEvent[] }
  | { kind: 'cast'; seat: SeatId; iid: string; targets?: Record<string, Target[]>; info?: CastInfo; modes?: number[]; pay?: Payment }
  /** The `index`th ability of the card's record (face 0 unless given). */
  /** `x`: X for an ability with {X} in its cost (set on the pay sheet; asked when absent). */
  | { kind: 'activate'; seat: SeatId; iid: string; index: number; face?: number; targets?: Record<string, Target[]>; pay?: Payment; x?: number; /** A mana ability: the colour it makes ("any colour", {B} or {G}, Nykthos's chosen colour). */ color?: ManaKey }
  | { kind: 'pass'; seat: SeatId }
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
  /**
   * Put an ability on the stack by hand, for anything the engine missed: the `index`th ability of
   * the card's record (resolved by the engine), or free `text` (resolved by the players). No costs.
   */
  | { kind: 'put_ability'; seat: SeatId; iid: string; index?: number; face?: number; text?: string }
  /** Solo: resolve the whole stack (every item and what it triggers), stopping at the first question. */
  | { kind: 'resolve_all'; seat: SeatId }
  /** After the engine got stuck: let it run again (from the table as it is now). */
  | { kind: 'resume'; seat: SeatId }
  /** Drop the choice being asked mid-action: the action doesn't happen (a move made by hand happens as it was made). */
  | { kind: 'cancel'; seat: SeatId };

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
}

export interface RulesStepResult {
  /** Apply these in order as one step. Empty with `error` when nothing can happen. */
  events: TableEvent[];
  error?: string;
}

const MAX_NOTES = 40;
const MAX_HISTORY = 40;

/**
 * The words of each mode (700.2): the card's bullet lines when they line up with the modes, else
 * what each mode does in a few words ("draw · gain life") — never just "Mode 1".
 */
export function modeWords(oracleText: string | null | undefined, modes: Effect[][]): string[] {
  const lines = (oracleText ?? '').split('\n').filter((l) => /^\s*[•●]/.test(l)).map((l) => l.replace(/^\s*[•●]\s*/, '').replace(/^\{[^}]+\}\s*—\s*/, ''));
  if (lines.length === modes.length) return lines;
  return modes.map((m, k) => m.map((e) => (e.kind === 'unparsed' ? e.text : e.kind.replace(/_/g, ' '))).join(' · ') || `Mode ${k + 1}`);
}

/** A permanent's ward cost ("{2}", "Pay 3 life"), from its printed ward or a granted "ward {N}"; null without ward. */
export function wardCost(table: TableState, behaviourOf: BehaviourOf, iid: string, keywords: string[]): string | null {
  const kws = keywords.map((k) => k.toLowerCase());
  if (!kws.some((k) => k === 'ward' || k.startsWith('ward '))) return null;
  const c = table.cards[iid];
  const b = c ? behaviourOf(c.copyOf ?? c.defId) : null;
  const printed = (b?.faces[c!.faceIndex]?.abilities ?? []).find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'ward');
  const param = printed && printed.kind === 'keyword' ? printed.param : undefined;
  const granted = kws.find((k) => k.startsWith('ward '))?.slice(5);
  return (param ?? granted ?? '').trim() || '{0}';
}

export function snapshotOf(table: TableState): RulesSnapshot | null {
  const r = table.rules as unknown as RulesSnapshot | undefined;
  return r && r.v === 1 ? r : null;
}

function liveSeats(table: TableState): SeatId[] {
  return table.players.filter((p) => !p.lost).map((p) => p.seat);
}

export function startSnapshot(table: TableState): RulesSnapshot {
  // A solo table gets a goldfish to attack (40 life, Commander).
  const overlay = table.players.length === 1 ? { ...emptyOverlay(), goldfish: { life: 40, poison: 0 } } : emptyOverlay();
  return { v: 1, stack: emptyStack(table.activeSeat, liveSeats(table)), overlay, notes: [], private: {}, casts: {} };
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

/** Does this answer fit that question? (A replay after the table changed could misalign them.) */
function fits(q: Question, a: Answer): boolean {
  switch (q.kind) {
    case 'may': case 'pay': return typeof a === 'boolean';
    case 'choose_option': case 'number': case 'roll': return typeof a === 'number';
    case 'choose_objects': case 'search': case 'choose_modes': case 'order_items': return Array.isArray(a);
    case 'divide': return Array.isArray(a) && a.length === q.parts.length && a.every((n) => typeof n === 'number');
    case 'order_library': case 'dig': return typeof a === 'object' && a !== null && !Array.isArray(a);
  }
}

class Live {
  table: TableState;
  snap: RulesSnapshot;
  constructor(table: TableState, snap: RulesSnapshot, readonly behaviourOf: BehaviourOf, private readonly replay: Answer[] = []) {
    this.table = table;
    this.snap = { ...snap, notes: [], private: {} };
  }

  get view() { return { table: this.table, overlay: this.snap.overlay }; }
  get stack() { return this.snap.stack; }
  set stack(s: StackState) { this.snap = { ...this.snap, stack: s }; }

  note(...lines: string[]) { this.snap.notes.push(...lines.filter(Boolean)); }

  /**
   * A choice the rules give a player while the engine works (pay to enter untapped, the order of
   * replacement effects, the commander's zone, modes, X): asked, never guessed. The first time
   * through it stops the action and asks; the replay with the answer takes it from here.
   */
  readonly choose = (q: Question): Answer => {
    if (this.replay.length) {
      const a = this.replay.shift()!;
      if (fits(q, a)) return a;
      this.note(`${q.text}: the table changed since you were asked; the engine took the plain choice, fix it by hand if needed`);
      return defaultAnswer(q);
    }
    throw new AskNeeded(q);
  };

  private settleWith(tableEvents: TableEvent[], overlayEvents: Parameters<typeof settle>[2], extraEvents: GameEvent[] = [], copies?: Resolution['copies']) {
    const s = settle(this.view, tableEvents, overlayEvents, this.behaviourOf, { extraEvents, choose: this.choose, ...(copies ? { copies } : {}) });
    this.table = s.table;
    this.snap = { ...this.snap, overlay: s.overlay };
    this.note(...s.notes, ...s.pendingSba.map((p) => `${p.rule}: ${p.reason}`));
    for (const seat of s.lost) this.stack = applyStack(this.stack, { type: 'player_left', seat });
    // A card the engine doesn't know (fully) entered: say so, once (never for a face-down one).
    for (const e of s.happened) if (e.kind === 'enters' && e.obj.iid) this.sayIfUnknown(e.obj.iid);
    this.pushTriggers(s.triggered);
    this.sacrificeFinishedSagas();
  }

  /** "<Card>: the engine doesn't know this card yet — do what it says by hand", for a card it can't run as written. */
  private sayIfUnknown(iid: string, b?: CardBehaviour | null) {
    const card = this.table.cards[iid];
    if (!card || card.faceDown || card.isToken) return;
    const id = card.copyOf ?? card.defId;
    const n = unknownNote(this.table.defs[id], b === undefined ? this.behaviourOf(id) : b);
    if (n) this.note(n);
  }

  /**
   * 714.4 (704.5s): a Saga with as many lore counters as its last chapter, and no chapter ability of
   * it waiting on the stack, is sacrificed.
   */
  private sacrificeFinishedSagas() {
    let busy: Set<string> | null = null;
    const done: TableEvent[] = [];
    for (const p of this.table.players) for (const iid of p.zones.battlefield) {
      if (!isSaga(this.table, iid)) continue;
      const c = this.table.cards[iid];
      const b = this.behaviourOf(c.copyOf ?? c.defId);
      const last = Math.max(0, ...(b?.faces[c.faceIndex]?.abilities ?? []).flatMap((a) => (a.kind === 'triggered' && a.event.on === 'chapter' ? a.event.chapters : [])));
      if (!last || (c.counters.lore ?? 0) < last) continue;
      busy ??= new Set([...this.stack.items, ...this.stack.pendingTriggers].flatMap((i) => (i.kind === 'triggered' && i.source.iid ? [i.source.iid] : [])));
      if (busy.has(iid)) continue;
      done.push({ type: 'move', seat: c.controller, iids: [iid], to: 'graveyard', sacrifice: true });
      this.note(`${nameOfCard(this.table, iid)}: its last chapter is done, so it's sacrificed (714.4)`);
    }
    if (done.length) this.settleWith(done, []);
  }

  /** Why these chosen objects break a limit on the whole choice (a shared creature type, a total mana value), or null. */
  private groupProblem(spec: ObjectSpec, ids: string[], item: StackItem): string | null {
    const cards = ids.filter((x) => this.table.cards[x]);
    if (cards.length < 1) return null;
    const chars = charsFor(this.view, this.behaviourOf);
    const info = (x: string) => (this.zoneOf(x) === 'battlefield' ? chars(x) : null) ?? objInfo(this.table, x);
    if (spec.shareCreatureType && cards.length > 1) {
      const sets = cards.map((x) => { const o = info(x); return o ? creatureTypes(o) : []; });
      const named = sets.filter((s) => !s.includes('*'));
      const common = named.length ? named[0].filter((t) => named.every((s) => s.includes(t))) : ['*'];
      if (!common.length || sets.some((s) => !s.length)) return 'they must share a creature type';
    }
    if (spec.totalManaValue) {
      const v = spec.totalManaValue.value;
      const limit = typeof v === 'number' ? v : v === 'X' ? item.cast?.x ?? null : null;
      const total = cards.reduce((n, x) => n + (info(x)?.manaValue ?? 0), 0);
      if (limit === null) this.note(`${item.source.name}: ${groupWords({ quantifier: 'a', totalManaValue: spec.totalManaValue })} — check it by hand (chosen: ${total})`);
      else if (!compareNumbers(total, spec.totalManaValue.op, limit)) return `their mana values add up to ${total}; it must be ${spec.totalManaValue.op} ${limit}`;
    }
    return null;
  }

  /** Which trigger events the cards on the table listen for (so the engine skips reporting what nobody hears). */
  private heard: { table: TableState; on: Set<string> } | null = null;
  private hears(on: string): boolean {
    if (this.heard?.table !== this.table) {
      const set = new Set<string>();
      for (const l of listenersOf(this.table, this.behaviourOf)) if (l.behaviour) for (const k of eventKinds(l.behaviour)) set.add(k);
      this.heard = { table: this.table, on: set };
    }
    return this.heard.on.has(on);
  }

  /** Things that happen off the table log (an ability activated, a target chosen, a spell copied): what triggers on them. */
  private fire(events: GameEvent[]) {
    if (!events.length) return;
    const ls = listenersOf(this.table, this.behaviourOf);
    const d = detectAndRemember(this.view, events, ls, ls, this.behaviourOf);
    this.snap = { ...this.snap, overlay: d.overlay };
    this.pushTriggers(d.triggered);
  }

  /** 601.2c / 603.3d: these targets were just chosen for an item: "whenever this becomes the target of …" triggers. */
  private targeted(itemId: string, targets: Target[]) {
    if (!targets.length || !this.hears('becomes_target')) return;
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!item) return;
    const chars = charsFor(this.view, this.behaviourOf);
    const by = item.kind === 'spell' ? 'spell' as const : 'ability' as const;
    const events: GameEvent[] = [];
    for (const t of targets) {
      if ('seat' in t) events.push({ kind: 'targeted', seat: t.seat, by, bySeat: item.controller, stackId: item.id });
      else if ('iid' in t && this.zoneOf(t.iid) === 'battlefield') { const obj = chars(t.iid); if (obj) events.push({ kind: 'targeted', obj, by, bySeat: item.controller, stackId: item.id }); }
    }
    this.fire(events);
  }

  /** Remember that something limited to once a turn was used (an ability, a "play one land from your graveyard"). */
  private markUsed(key: string) {
    const o = this.snap.overlay;
    const memory = o.memory?.turn === this.table.turn ? o.memory : emptyMemory(this.table.turn);
    this.snap = { ...this.snap, overlay: applyOverlay(o, { type: 'memory', memory: { ...memory, fired: { ...memory.fired, [key]: true } } }) };
  }
  private wasUsed(key: string): boolean {
    const m = this.snap.overlay.memory;
    return !!m && m.turn === this.table.turn && !!m.fired[key];
  }

  /** The permission an earlier effect gave `seat` to play this card ("you may play that card this turn"), if any. A land needs one that says "play". */
  private grantFor(seat: SeatId, iid: string, mode: 'cast' | 'play' = 'cast') {
    return (this.snap.overlay.mayPlay ?? []).find((m) => m.seat === seat && m.iids.includes(iid) && (mode === 'cast' || m.mode === 'play'));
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
  private permissionFor(seat: SeatId, iid: string, zone: ZoneId, mode: 'cast' | 'play') {
    const name = nameOfCard(this.table, iid);
    const granted = !!this.grantFor(seat, iid, mode);
    if (zone === 'library' && !granted && this.table.players[seat].zones.library[0] !== iid) throw new Error('Only the top card of your library can be played from there, when a card lets you');
    if (granted) return;
    const me = objInfo(this.table, iid);
    const zones = zone === 'library' ? ['library_top', 'library'] : [zone];
    let usedUp: string | null = null;
    const covering: { key: string; once: boolean }[] = [];
    for (const s of me ? activeStatics(this.view, this.behaviourOf) : []) {
      const e = s.effect;
      if (e.kind !== 'play_from' || s.controller !== seat || !(e.who === 'you' || e.who === 'each_player') || !zones.includes(e.zone)) continue;
      if (mode === 'play' && e.mode !== 'play') continue;
      if (e.ownTurnOnly && this.table.activeSeat !== seat) continue;
      if (fitsObject({ ...e.what, quantifier: 'a', zone: undefined, noun: undefined, controller: undefined, owner: undefined, position: undefined, count: undefined }, me!, { controller: seat, sourceIid: s.sourceIid }) === false) continue;
      const key = `playfrom:${s.sourceIid}`;
      if (e.oncePerTurn && this.wasUsed(key)) { usedUp = nameOfCard(this.table, s.sourceIid); continue; }
      covering.push({ key, once: !!e.oncePerTurn });
    }
    if (covering.length) {
      const free = covering.find((c) => !c.once);
      if (!free) this.markUsed(covering[0].key);
      return;
    }
    if (usedUp) throw new Error(`${name}: ${usedUp} lets you do that only once each turn`);
    const where = zone === 'library' ? 'the top of the library' : zone === 'graveyard' ? 'the graveyard' : zone === 'exile' ? 'exile' : `the ${zone}`;
    this.note(`${this.table.players[seat]?.name} ${mode === 'cast' ? 'cast' : 'played'} ${name} from ${where}: the engine doesn't see what allows it — check that a card does (done by hand)`);
  }

  private pushTriggers(triggered: Triggered[]) {
    if (!triggered.length) return;
    // (An "if" the engine couldn't judge is asked of the controller as the trigger resolves, 603.4: no note for it here.)
    this.note(...triggered.flatMap((t) => t.caveats.filter((c) => !c.startsWith('only if:')).map((c) => `${t.behaviour.name}: ${c}`)));
    const before = new Set(this.stack.items.map((i) => i.id));
    // 603.3c: a modal trigger's modes are chosen as it's put on the stack.
    const modesOf = (t: Triggered): number[] | undefined => {
      const ab = t.behaviour.faces[t.face]?.abilities[t.index];
      const modal = ab?.kind === 'triggered' ? ab.effects.find((e) => e.kind === 'choose_modes') : undefined;
      if (!modal || modal.kind !== 'choose_modes') return undefined;
      const def = t.sourceIid ? this.table.defs[this.table.cards[t.sourceIid]?.defId] : undefined;
      const options = modeWords(def?.oracleText, modal.modes);
      // 700.2a: a mode with no legal target can't be chosen (shown greyed, with why).
      const unavailable = this.unavailableModes(t.behaviour, t.face, t.index, t.sourceIid, t.controller, modal.modes.length);
      const free = modal.modes.length - Object.keys(unavailable).length;
      if (free < modal.min) { this.note(`${t.behaviour.name}: no mode has a legal target, so the trigger does nothing (700.2a, 603.3c)`); return []; }
      const a = this.choose({ kind: 'choose_modes', seat: t.controller, options, min: modal.min, max: modal.max, text: `${this.table.players[t.controller]?.name}: choose ${modal.min === modal.max ? modal.min : `${modal.min} to ${modal.max}`} for ${t.behaviour.name}'s trigger`, ...(free < modal.modes.length ? { unavailable } : {}) }) as string[];
      return a.map(Number).filter((n) => n >= 0 && n < modal.modes.length && !unavailable[String(n)]);
    };
    // Object targets are left unset here: they're asked once the trigger is on the stack (603.3d).
    // "Target player" may be you; "target opponent" may not (115.1).
    const anyPlayer = (t: Triggered, slot: TargetSlot) => {
      const ab = t.behaviour.faces[t.face]?.abilities[t.index];
      const eff = ab && 'effects' in ab ? (ab.effects as unknown[])[slot.effectIndex] : undefined;
      return !JSON.stringify(eff ?? {}).includes('target_opponent');
    };
    this.stack = applyStack(this.stack, { type: 'trigger', items: triggerItems(triggered, (t, slot) => (slot.kind === 'player' ? this.choosePlayer(t.controller, `${t.behaviour.name}: ${anyPlayer(t, slot) ? 'which player?' : 'which opponent?'}`, anyPlayer(t, slot)) : undefined), modesOf) });
    // 603.3b: in APNAP order, each player puts their own simultaneous triggers on the stack in the order they choose.
    for (const seat of [...this.stack.mustOrder]) {
      const mine = this.stack.pendingTriggers.filter((x) => x.controller === seat);
      let ids = mine.map((x) => x.id);
      // Identical triggers (same ability, same targets): any order is the same, so don't ask.
      if (new Set(mine.map((x) => `${x.text}|${JSON.stringify(x.targets)}`)).size > 1) {
        const a = this.choose({ kind: 'order_items', seat, items: mine.map((x) => ({ id: x.id, label: x.text })), text: `${this.table.players[seat]?.name}: order your triggers` }) as string[];
        if (a.length === ids.length && ids.every((id) => a.includes(id))) ids = a;
      }
      this.stack = applyStack(this.stack, { type: 'order_triggers', seat, ids });
    }
    void before;
    // A new trigger with an object target nobody picked yet ("up to one" included): ask its controller.
    this.askNextTargets();
  }

  /**
   * 601.2c / 603.3d: the next item on the stack with an object target slot nobody chose yet (unset,
   * not "chose none") gets asked. A required target with no legal choice removes a trigger.
   */
  askNextTargets() {
    for (const was of [...this.stack.items].reverse()) {
      if (this.snap.pending) return;
      // Asking (or removing) an earlier one may have taken this one off the stack already.
      const item = this.stack.items.find((i) => i.id === was.id);
      if (!item) continue;
      const slot = targetSlots(item.effects).find((s) => s.kind !== 'player' && item.targets[s.slot] === undefined);
      if (slot) { this.askTargets(item.id, slot); if (this.snap.pending) return; }
    }
  }

  /**
   * 601.2c: the targets of an item just put on the stack. Player targets first ("target player":
   * you or an opponent, the goldfish at a solo table; "target opponent"), asked when there's a
   * choice; then the first object target nobody picked yet (asked with the board).
   */
  chooseTargets(itemId: string) {
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!item) return;
    let targets = item.targets;
    // "Target player draws two cards and loses 2 life": one target, named again by each effect.
    const chosen: Partial<Record<'player' | 'opponent', SeatId>> = {};
    for (const slot of targetSlots(item.effects)) {
      if (slot.kind !== 'player' || targets[slot.slot]?.length) continue;
      const opponentOnly = JSON.stringify(item.effects[slot.effectIndex] ?? {}).includes('target_opponent');
      const again = chosen[opponentOnly ? 'opponent' : 'player'];
      if (again !== undefined) { targets = { ...targets, [slot.slot]: [{ seat: again }] }; continue; }
      const among = opponentOnly ? opponentsOf(this.table, item.controller) : [item.controller, ...opponentsOf(this.table, item.controller)];
      let seat = among[0];
      if (among.length > 1) {
        const a = this.choose({ kind: 'choose_objects', seat: item.controller, among: among.map((s) => `p${s}`), min: 1, max: 1, text: `${this.table.players[item.controller]?.name}: ${item.source.name}, target which player?` }) as string[];
        const n = Number((a[0] ?? '').slice(1));
        if (among.includes(n)) seat = n;
      }
      if (seat !== undefined) { targets = { ...targets, [slot.slot]: [{ seat }] }; chosen[opponentOnly ? 'opponent' : 'player'] = seat; }
    }
    if (targets !== item.targets) {
      this.stack = applyStack(this.stack, { type: 'fix_targets', seat: item.controller, id: item.id, targets, reason: 'targets chosen' });
      this.targeted(item.id, Object.entries(targets).flatMap(([k, v]) => (item.targets[k]?.length ? [] : v)));
    }
    if (this.snap.pending) return;
    const now = this.stack.items.find((i) => i.id === itemId)!;
    void now;
    this.askNextTargets();
  }

  /** "Target opponent / player" on a trigger: the only opponent without asking, else the controller picks. */
  private choosePlayer(controller: SeatId, text: string, includeSelf = false): Target[] {
    const opps = [...(includeSelf ? [controller] : []), ...opponentsOf(this.table, controller)];
    if (opps.length <= 1) return opps.map((seat) => ({ seat }));
    const a = this.choose({ kind: 'choose_objects', seat: controller, among: opps.map((s) => `p${s}`), min: 1, max: 1, text: `${this.table.players[controller]?.name} — ${text}` }) as string[];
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
    return item ? this.candidatesOf(item, slot) : [];
  }

  /** Candidates for a slot of an item, on the stack or not yet (a mode being weighed). */
  private candidatesOf(item: StackItem, slot: TargetSlot): string[] {
    const live = liveSeats(this.table);
    const onStack = this.stack.items.map((i) => i.id);
    if (slot.kind === 'object' && slot.spec && ['spell', 'spell_or_ability', 'ability'].includes(slot.spec.noun ?? '')) {
      return this.stack.items.filter((it) => it.id !== item.id && stackItemFits(this.table, it, slot.spec!, item.controller) && targetLegal(this.table, item, slot, { stackId: it.id }, live, onStack)).map((it) => it.id);
    }
    const zone = slot.spec?.zone ?? 'battlefield';
    const pool = this.table.players.flatMap((p) => p.zones[zone as 'battlefield'] ?? []);
    const chars = charsFor(this.view, this.behaviourOf);
    // A part of the words the engine can't check leaves the object in, and says so (the chooser judges it).
    const unsure = (why: string) => this.note(`${item.source.name}: the engine can't check ${why} — check by hand that your choice fits`);
    const objects = pool.filter((iid) => targetLegal(this.table, item, slot, { iid }, live, onStack, { overlay: this.snap.overlay, charsOf: chars, unsure }));
    if (slot.kind === 'object' && slot.spec?.orPlayer) {
      const seats = [...live, ...(this.table.players.length === 1 ? [GOLDFISH] : [])].filter((s) => orPlayerCovers(slot.spec!.orPlayer, s, item.controller));
      return [...seats.map((s) => `p${s}`), ...objects];
    }
    if (slot.kind !== 'any') return objects;
    // "Any target": players too (the goldfish at a solo table).
    const seats = [...live, ...(this.table.players.length === 1 ? [GOLDFISH] : [])];
    return [...seats.map((s) => `p${s}`), ...objects];
  }

  /**
   * Ward (702.21a): a permanent with ward that an opponent's spell or ability targets counters it
   * unless that player pays the ward cost. Asked at once (the ward trigger would resolve before the
   * spell anyway); "no" counters the item. Returns false when it was countered.
   */
  private ward(itemId: string, targetIds: string[]): boolean {
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!item) return false;
    const chars = charsFor(this.view, this.behaviourOf);
    for (const iid of targetIds) {
      const c = this.table.cards[iid];
      if (!c || c.controller === item.controller || !this.table.players.some((p) => p.zones.battlefield.includes(iid))) continue;
      const cost = wardCost(this.table, this.behaviourOf, iid, chars(iid)?.keywords ?? []);
      if (cost === null) continue;
      const who = this.table.players[item.controller]?.name;
      const paid = this.choose({ kind: 'pay', seat: item.controller, costs: cost, text: `${who}: ${nameOfCard(this.table, iid)} has ward. Pay ${cost}, or ${item.source.name} is countered (702.21a)` });
      if (paid === true) {
        const mana = /^(\{[^}]+\})+$/.test(cost) ? cost : null;
        if (mana) this.payMana(item.controller, mana, manaCostValue(mana), `Ward (${nameOfCard(this.table, iid)})`);
        else this.note(`${who} pays ward (${cost}) for ${item.source.name}: do it by hand`);
        continue;
      }
      this.stack = applyStack(this.stack, { type: 'counter', id: item.id, by: c.controller });
      const src = item.kind === 'spell' ? item.source.iid : null;
      if (src && this.zoneOf(src) && this.zoneOf(src) !== 'graveyard') this.settleWith([{ type: 'move', seat: this.table.cards[src].owner, iids: [src], to: 'graveyard', resolved: true }], []);
      this.note(`${item.source.name}: countered by ward (${nameOfCard(this.table, iid)})`);
      return false;
    }
    return true;
  }

  /**
   * Ninjutsu (702.49a): pay, return an unblocked attacker you control to its owner's hand, and put
   * this card onto the battlefield tapped and attacking the same player. Simplification: done at
   * once rather than as an ability on the stack (nobody can respond to it here).
   */
  private ninjutsu(seat: SeatId, iid: string, costs: Cost[], name: string, pay?: Payment) {
    if (!this.table.players[seat].zones.hand.includes(iid)) throw new Error(`${name}: ninjutsu is activated from your hand`);
    const combat = this.snap.overlay.combat;
    const unblocked = (combat?.attackers ?? []).filter((a) => !a.blocked && this.table.cards[a.iid]?.controller === seat);
    if (!combat || !unblocked.length) throw new Error(`${name}: you need an unblocked attacker to return (702.49a)`);
    const back = unblocked.length === 1 ? unblocked[0].iid
      : ((this.choose({ kind: 'choose_objects', seat, among: unblocked.map((a) => a.iid), min: 1, max: 1, text: `${this.table.players[seat]?.name}: ninjutsu, return which unblocked attacker?` }) as string[])[0] ?? unblocked[0].iid);
    const was = unblocked.find((a) => a.iid === back)!;
    this.tapSources(seat, pay);
    for (const c of costs) if (c.kind === 'mana') this.payMana(seat, c.mana, manaCostValue(c.mana), `${name} (ninjutsu)`, { self: pay?.self });
    const owner = this.table.cards[back].owner;
    this.settleWith([
      { type: 'move', seat: owner, iids: [back], to: 'hand' },
      { type: 'move', seat, iids: [iid], to: 'battlefield' },
      { type: 'tap', seat, iids: [iid], tapped: true },
    ], []);
    const now = this.snap.overlay.combat;
    if (now) {
      const attackers = [...now.attackers.filter((a) => a.iid !== back), { iid, defender: was.defender, ...(was.planeswalker ? { planeswalker: was.planeswalker } : {}), blockedBy: [], blocked: false }];
      this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'combat', combat: { ...now, attackers } }) };
    }
    this.note(`${name}: ninjutsu — returned ${nameOfCard(this.table, back)}, it's attacking (702.49a)`);
  }

  /**
   * 601.2c / 602.2b: a spell or activated ability that needs a target can't be cast or activated
   * without a legal one for every required target. Checked once, as it's put on the stack (never
   * while a player answers a later target, which would leave them stuck on the question).
   */
  private requireTargets(itemId: string) {
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!item || (item.kind !== 'spell' && item.kind !== 'activated') || item.origin === 'player') return;
    for (const slot of targetSlots(item.effects)) {
      if (slot.kind === 'player' || slot.min <= 0 || item.targets[slot.slot]?.length) continue;
      if (!this.candidates(itemId, slot).length) throw new Error(`${item.source.name}: no legal target for it (601.2c)`);
    }
  }

  /** An answer id back to a target: `p<seat>` a player, a stack item id, else a card. */
  private targetOf(id: string): Target {
    if (/^p-?\d+$/.test(id)) return { seat: Number(id.slice(1)) };
    if (this.stack.items.some((i) => i.id === id)) return { stackId: id };
    return { iid: id };
  }

  private askTargets(itemId: string, slot: TargetSlot) {
    const item = this.stack.items.find((i) => i.id === itemId);
    if (!item) return;
    const among = this.candidates(itemId, slot);
    if (!among.length) {
      // 603.3d: a trigger with a required target and none legal is removed; "up to" just has none.
      if (slot.min > 0 && item.kind === 'triggered') {
        this.stack = applyStack(this.stack, { type: 'fix_remove', seat: item.controller, id: item.id, reason: 'no legal target (603.3d)' });
        this.note(`${item.source.name}: no legal target, so the trigger is removed (603.3d)`);
      } else {
        this.stack = applyStack(this.stack, { type: 'fix_targets', seat: item.controller, id: item.id, targets: { ...item.targets, [slot.slot]: [] }, reason: 'no legal target' });
        if (slot.min > 0) this.note(`${item.source.name}: no legal target`);
      }
      this.askNextTargets();
      return;
    }
    // A trigger with one required target and one legal choice: no choice to make (All Will Be One with only
    // the goldfish to hit, a hundred times over), so it's taken without asking.
    if (item.kind === 'triggered' && among.length === 1 && slot.min === 1 && slot.max === 1) {
      this.stack = applyStack(this.stack, { type: 'fix_targets', seat: item.controller, id: item.id, targets: { ...item.targets, [slot.slot]: [this.targetOf(among[0])] }, reason: 'the only legal target' });
      this.targeted(item.id, [this.targetOf(among[0])]);
      this.askNextTargets();
      return;
    }
    const group = slot.kind === 'object' ? groupWords(slot.spec) : '';
    const text = `${this.table.players[item.controller]?.name}: choose a target for ${item.source.name}${group ? ` (${group})` : ''}`;
    this.snap.pending = { kind: 'targets', seat: item.controller, itemId, slot: slot.slot, text };
    this.snap.private[String(item.controller)] = { question: { kind: 'choose_objects', seat: item.controller, among, min: slot.min, max: slot.max, text } };
  }

  private ask(p: Pending, q: Question) {
    this.snap.pending = p;
    this.snap.private[String(q.seat)] = { question: q };
  }

  /** Add mana to a seat's floating pool. */
  addMana(seat: SeatId, add: ManaPool) {
    this.snap = { ...this.snap, pool: { ...(this.snap.pool ?? {}), [String(seat)]: addPool(this.snap.pool?.[String(seat)], add) } };
  }

  /** Pay `amount` generic-counted mana from the pool when it covers it; otherwise the player paid by hand. */
  /** Tap the chosen mana sources (each a mana ability: its mana goes into the pool). */
  tapSources(seat: SeatId, pay?: Payment) {
    for (const s of pay?.sources ?? []) {
      const before = this.snap.pool?.[String(seat)]?.any ?? 0;
      this.activate(seat, s.iid, s.index, undefined, {}, false, undefined, undefined, s.color);
      // A colour chosen on the pay sheet: the mana it made is that colour, not "any" (106.4).
      const pool = this.snap.pool?.[String(seat)];
      const made = (pool?.any ?? 0) - before;
      if (s.color && s.color !== 'any' && made > 0 && pool) {
        this.snap = { ...this.snap, pool: { ...(this.snap.pool ?? {}), [String(seat)]: { ...pool, any: pool.any! - made, [s.color]: (pool[s.color] ?? 0) + made } } };
      }
    }
  }

  /** Pay a mana cost ("{2}{G}{G}", or a plain amount when the card's cost isn't known) from the pool, colour by colour. */
  payMana(seat: SeatId, cost: string | null, amount: number, what: string, opts: { x?: number; extra?: number; self?: boolean; parts?: CostParts; short?: Payment['short'] } = {}) {
    if (opts.self) return;
    const parts: CostParts = opts.parts ?? (cost ? parseCost(cost, opts.x ?? 0, opts.extra ?? 0) : { generic: amount + (opts.x ?? 0) + (opts.extra ?? 0), colored: {}, hybrid: [] });
    if (!costTotal(parts)) return;
    const now = this.snap.pool?.[String(seat)];
    const left = payFromPool(now, parts);
    if (left) { this.snap = { ...this.snap, pool: { ...(this.snap.pool ?? {}), [String(seat)]: left } }; return; }
    if (opts.short) {
      // Paid less on purpose: the pool gives what it can (up to the total) and everyone sees the difference.
      const give = Math.min(poolTotal(now), costTotal(parts));
      this.snap = { ...this.snap, pool: { ...(this.snap.pool ?? {}), [String(seat)]: spendPool(now, give) ?? {} } };
      this.note(`${what}: cast for ${opts.short.paid} (engine expected ${opts.short.expected})`);
      return;
    }
    if (poolTotal(now) > 0) this.note(`${what}: the floating mana (${poolText(now)}) doesn't cover ${partsText(parts)}${opts.x !== undefined && /\{X\}/.test(cost ?? '') ? ` (X=${opts.x})` : ''}; pay it by hand`);
  }

  spendMana(seat: SeatId, amount: number, what: string) {
    if (amount <= 0) return;
    const now = this.snap.pool?.[String(seat)];
    const left = spendPool(now, amount);
    if (left) this.snap = { ...this.snap, pool: { ...(this.snap.pool ?? {}), [String(seat)]: left } };
    else if (poolTotal(now) > 0) this.note(`${what}: the floating mana (${poolTotal(now)}) doesn't cover ${amount}; pay it by hand`);
  }

  /** Refuse an action the timing rules don't allow now (the card menu greys it out with the same words). */
  /**
   * 700.2a / 601.2c: the modes that can't be chosen now, each with why: a mode whose required target
   * has no legal choice. By mode number.
   */
  private unavailableModes(b: CardBehaviour, face: number, index: number, sourceIid: string | null, controller: SeatId, count: number, cast?: CastInfo): Record<string, string> {
    const out: Record<string, string> = {};
    for (let m = 0; m < count; m++) {
      const item = { ...stackItemFrom({ behaviour: b, face, index, sourceIid, controller, targets: {}, modes: [m], ...(cast ? { cast } : {}) }), id: '__mode' } as StackItem;
      for (const slot of targetSlots(item.effects)) {
        if (slot.kind === 'player' || slot.min <= 0) continue;
        if (!this.candidatesOf(item, slot).length) { out[String(m)] = 'no legal target'; break; }
      }
    }
    return out;
  }

  private checkTiming(seat: SeatId, iid: string, what: TimedAction) {
    const p = timingProblem(this.view, { stack: this.stack, pending: this.snap.pending, cleanupAgain: this.snap.cleanupAgain }, this.behaviourOf, seat, iid, what);
    if (p) throw new Error(p);
  }

  // ── Actions ──

  cast(seat: SeatId, iid: string, targets: Record<string, Target[]> = {}, info: CastInfo = {}, modes?: number[], duringResolution = false, pay?: Payment) {
    const card = this.table.cards[iid];
    if (!card) throw new Error('That card is not at the table');
    if (!duringResolution) this.checkTiming(seat, iid, { kind: 'cast' });
    // "You may cast that card" (an impulse draw, a card exiled from someone's library): a grant covers it wherever it is.
    const grant = this.grantFor(seat, iid);
    const zone = (Object.keys(this.table.players[seat].zones) as (keyof TableState['players'][number]['zones'])[])
      .find((z) => this.table.players[seat].zones[z].includes(iid)) ?? (grant ? this.whereIs(iid)?.zone : undefined);
    if (!zone || zone === 'battlefield') throw new Error('Cast it from your hand, command zone, graveyard, exile or the top of your library');
    if (this.stack.items.some((i) => i.source.iid === iid && i.kind === 'spell')) throw new Error('It is already on the stack');
    // 601.3: from the top of the library only when something lets you ("you may cast spells from the top of your library").
    if (zone === 'library' && !duringResolution) this.permissionFor(seat, iid, zone, 'cast');
    const def = this.table.defs[card.defId];
    const b = this.behaviourOf(card.copyOf ?? card.defId);
    if (info.faceDown === 'morph' || info.faceDown === 'megamorph' || info.faceDown === 'disguise') { this.castFaceDown(seat, iid, info.faceDown, zone, pay); return; }
    const cast: CastInfo = { ...info, from: zone, ...(zone === 'command' ? { commanderTax: commanderTax(this.table, seat, card.defId) } : {}) };
    // "… without paying its mana cost" (118.9): the grant says so.
    if (grant?.free && !info.alt) cast.free = true;
    const who = this.table.players[seat]?.name;
    // 709.3: a split card: which half (or both, fused from the hand, 702.102a).
    const halves = splitHalves(def);
    const isSplit = !!halves && !!b && b.faces.length === 2 && b.faces.every((f) => f.abilities.some((a) => a.kind === 'spell'));
    if (isSplit && cast.half === undefined && !duringResolution) {
      const canFuse = zone === 'hand' && b!.faces.some((f) => f.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'fuse'));
      const options = [...halves!.map((h) => `${h.name}${h.manaCost ? ` ${h.manaCost}` : ''}`), ...(canFuse ? [`Both (fused)${halves!.every((h) => h.manaCost) ? ` ${halves!.map((h) => h.manaCost).join('')}` : ''}`] : [])];
      const a = Number(this.choose({ kind: 'choose_option', seat, options, text: `${who}: cast which half of ${def.name}? (709.3)` }));
      cast.half = a === 2 && canFuse ? 'fuse' : a === 1 ? 1 : 0;
    }
    const face = isSplit && cast.half !== undefined && cast.half !== 'fuse' ? cast.half : 0;
    const idx = b?.faces[face].abilities.findIndex((a) => a.kind === 'spell') ?? -1;
    // 601.2b: modes, X and optional costs are chosen as the spell is cast, so ask them now.
    const spell = b && idx >= 0 ? b.faces[face].abilities[idx] : null;
    if (spell?.kind === 'spell') {
      const modal = spell.effects.find((e) => e.kind === 'choose_modes');
      if (modal && modal.kind === 'choose_modes') {
        // 700.2a / 601.2c: a mode whose target has no legal choice can't be chosen; without enough
        // choosable modes the spell can't be cast at all.
        const options = modeWords(def.oracleText, modal.modes);
        const unavailable = this.unavailableModes(b!, face, idx, iid, seat, modal.modes.length, cast);
        const free = modal.modes.length - Object.keys(unavailable).length;
        if (free < modal.min) throw new Error(`${def.name}: ${modal.min > 1 ? `${modal.min} of its modes need` : 'every mode needs'} a legal target and ${free ? `only ${free} has one` : 'none has one'} (700.2a, 601.2c)`);
        if (!modes) {
          const a = this.choose({ kind: 'choose_modes', seat, options, min: modal.min, max: modal.max, text: `${who}: choose ${modal.min === modal.max ? modal.min : `${modal.min} to ${modal.max}`} for ${def.name}`, ...(free < modal.modes.length ? { unavailable } : {}) }) as string[];
          modes = [...new Set(a.map(Number).filter((n) => n >= 0 && n < modal.modes.length))];
        }
        const bad = modes.find((m) => unavailable[String(m)]);
        if (bad !== undefined) throw new Error(`${def.name}: "${options[bad] ?? `mode ${bad + 1}`}" has no legal target, choose another mode (700.2a, 601.2c)`);
      }
      // 700.2a: at least the minimum number of modes (and no more than the maximum).
      if (modal && modal.kind === 'choose_modes' && modes && (modes.length < modal.min || (!modal.allIf && modes.length > modal.max))) {
        throw new Error(`${def.name}: choose ${modal.min === modal.max ? modal.min : `${modal.min} to ${modal.max}`} mode${modal.max === 1 ? '' : 's'} (700.2a)`);
      }
    }
    // 601.2b / 107.3: X is chosen as it's cast — for any spell with {X} in its cost or X in its effects (a Hydra too).
    if (cast.x === undefined && !duringResolution && (/\{X\}/.test(def.manaCost ?? '') || (spell?.kind === 'spell' && JSON.stringify(spell.effects).includes('"X"')))) {
      cast.x = Math.max(0, Number(this.choose({ kind: 'number', seat, text: `${who}: choose X for ${def.name}` })) || 0);
    }
    // "X can't be 0" (Lair of the Hydra, some X spells): refused as it's cast.
    if (cast.x === 0 && !duringResolution && /\{X\}/.test(def.manaCost ?? '') && xCantBeZero(def)) throw new Error(`${def.name}: X can't be 0`);
    const kicker = b?.faces[0].abilities.find((a) => a.kind === 'keyword' && /^(multi)?kicker$/.test(a.name.toLowerCase()));
    if (kicker && cast.kicked === undefined) {
      const multi = kicker.kind === 'keyword' && kicker.name.toLowerCase() === 'multikicker';
      cast.kicked = multi
        ? Math.max(0, Number(this.choose({ kind: 'number', seat, text: `${who}: how many times is ${def.name} kicked?` })) || 0)
        : this.choose({ kind: 'pay', seat, costs: `the kicker${kicker.kind === 'keyword' && kicker.param ? ` ${kicker.param}` : ''}`, text: `${who}: kick ${def.name}?` }) ? 1 : 0;
    }
    // 118.9: an alternative cost chosen as it's cast (overload, dash, "rather than pay its mana cost").
    const ALT = ['overload', 'dash', 'other', 'flashback'];
    const halfCost = isSplit && cast.half !== undefined ? (cast.half === 'fuse' ? halves!.map((h) => h.manaCost ?? '').join('') : halves![cast.half].manaCost) : null;
    // "… by paying {2} rather than its mana cost": the grant's own cost (118.9).
    const grantCost = (grant as { cost?: string } | undefined)?.cost;
    const altPick = cast.alt && ALT.includes(cast.alt) && !duringResolution ? altCosts(this.view, this.behaviourOf, seat, iid).find((a) => a.alt === cast.alt)
      : halfCost ? { alt: 'other' as const, label: def.name, mana: halfCost, costs: [] }
      : grantCost && !cast.free ? { alt: 'other' as const, label: def.name, mana: grantCost, costs: [] } : undefined;
    if (cast.alt && ALT.includes(cast.alt) && !duringResolution && !altPick) throw new Error(`${def.name}: it can't be cast that way now`);
    if (altPick && altPick.mana === '{0}' && !altPick.costs.length) cast.free = true;
    const altExtra = altPick?.costs.length ? this.payCosts(seat, iid, altPick.costs, def.name) : [];
    // The mana spent to cast it (601.2h), for "if no mana was spent to cast it" (Satoru): the cost the
    // engine works out, unless it's free or the player paid their own way (then their word: unknown).
    if (cast.manaSpent === undefined && !duringResolution) {
      if (cast.free) cast.manaSpent = 0;
      else if (!pay?.self) { const t = spellCost(this.view, this.behaviourOf, seat, iid, cast.x ?? 0, altPick); if (t) cast.manaSpent = costTotal(t.parts); }
    }
    // 601.2b / 601.2h: additional costs ("as an additional cost to cast this, sacrifice a creature"):
    // chosen and paid as it's cast; without a way to pay them it can't be cast. What was sacrificed
    // is "that creature" for the spell (Life's Legacy draws its power).
    const additional = spell?.kind === 'spell' && spell.additionalCosts?.length && !duringResolution ? this.payCosts(seat, iid, spell.additionalCosts, def.name, undefined, cast.x) : [];
    const paidWith = additional.flatMap((e) => (e.type === 'move' && e.sacrifice ? e.iids : []))[0];
    // An Aura spell targets what it will enchant (303.4a, 601.2c).
    const enchant = idx < 0 ? enchantSpec(b) : null;
    const built = b && idx >= 0 ? stackItemFrom({ behaviour: b, face, index: idx, sourceIid: iid, controller: seat, targets, cast, ...(modes ? { modes } : {}) }) : null;
    // 702.102c: fused, both halves' instructions, the left one first (each with its own targets).
    if (built && isSplit && cast.half === 'fuse') {
      const other = b!.faces[1].abilities.find((a) => a.kind === 'spell');
      if (other?.kind === 'spell') { built.effects = [...built.effects, ...other.effects]; built.source = { ...built.source, name: def.name }; }
    }
    // 702.96b: overloaded, "target" becomes "each" (no targets).
    if (built && cast.alt === 'overload') { built.effects = overloaded(built.effects); built.targets = {}; }
    const item: NewItem = built
      ? { ...built, ...(paidWith ? { context: { iid: paidWith, player: seat } } : {}) }
      : { kind: 'spell', controller: seat, source: { iid, oracleId: def.oracleId ?? null, name: def.name }, ability: null, effects: enchant ? [{ kind: 'attach', what: { quantifier: 'this' }, to: enchant }] : [], targets, text: def.name, origin: 'engine', cast };
    // 601.2g-h: the mana is paid from the floating pool when it covers it (else the player paid by hand).
    if (!cast.free && !duringResolution) {
      this.tapSources(seat, pay);
      // 601.2f: the total cost, with the reductions and taxes the engine knows.
      const total = spellCost(this.view, this.behaviourOf, seat, iid, cast.x ?? 0, altPick);
      this.payMana(seat, altPick ? altPick.mana : def.manaCost ?? null, def.manaValue ?? 0, def.name, { x: cast.x, extra: cast.commanderTax, self: pay?.self, ...(total ? { parts: total.parts } : {}), short: pay?.short });
    }
    // 601.2a: a spell cast from the library leaves it at once (it isn't the top card any more): it waits
    // in exile, in everyone's sight, until it resolves or is countered.
    if (zone === 'library') this.settleWith([{ type: 'move', seat: card.owner, iids: [iid], to: 'exile' }], []);
    if (grant) this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'may_play_used', iid }) };
    this.stack = applyStack(this.stack, { type: 'push', seat, item });
    // A spell the engine has nothing for (no record, pieces it can't read, an instant or sorcery with no effects): say so.
    if (!duringResolution || !built) {
      if (b && idx < 0 && !enchant && !this.isPermanentCard(iid) && !unknownNote(def, b)) this.note(`${def.name}: the engine doesn't know this card yet — do what it says by hand`);
      else if (!this.isPermanentCard(iid)) this.sayIfUnknown(iid, b);
    }
    if (additional.length || altExtra.length) this.settleWith([...altExtra, ...additional], []);
    if (b?.faces[0].abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'storm')) {
      const before = castsThisTurn(this.snap.overlay.memory, this.table.turn).length;
      if (before > 0) this.stack = applyStack(this.stack, { type: 'trigger', items: [stormTrigger(topItem(this.stack)!, before)] });
    }
    const prior = this.snap.casts[String(seat)] ?? [];
    this.snap = { ...this.snap, casts: { ...this.snap.casts, [String(seat)]: [...prior, def.typeLine ?? ''] } };
    const ls = listenersOf(this.table, this.behaviourOf);
    const d = detectAndRemember(this.view,
      [{ kind: 'cast', seat, iid, obj: { iid, name: def.name, controller: seat, owner: card.owner, typeLine: def.typeLine ?? '', colors: def.colors ?? [], ...(typeof def.manaValue === 'number' ? { manaValue: def.manaValue + (cast.x ?? 0) * ((def.manaCost ?? '').match(/\{X\}/g)?.length ?? 0) } : {}), ...(charsFor(this.view, this.behaviourOf).everyType?.has(iid) ? { allCreatureTypes: true } : {}) }, priorCasts: prior, info: cast }],
      ls, ls, b ? { iid, controller: seat, zone: 'stack', behaviour: b, face } : undefined);
    this.snap = { ...this.snap, overlay: d.overlay };
    this.pushTriggers(d.triggered);
    // A spell with a target slot left empty: ask now (601.2c).
    const top = this.stack.items.find((i) => i.source.iid === iid && i.kind === 'spell');
    if (top && !duringResolution) this.requireTargets(top.id);
    if (top) this.targeted(top.id, Object.values(top.targets).flat());
    if (top) this.chooseTargets(top.id);
  }

  /**
   * 702.37c / 702.168a: cast face down from the hand as a 2/2 creature spell with no name, text,
   * subtypes or mana cost, for {3}. The card is turned face down first, so nobody else reads it
   * (on the stack it's "Face-down creature N"); it enters face down; nothing of the real card triggers.
   */
  private castFaceDown(seat: SeatId, iid: string, how: 'morph' | 'megamorph' | 'disguise', zone: ZoneId, pay?: Payment) {
    const card = this.table.cards[iid];
    if (zone !== 'hand') throw new Error('Cast it face down from your hand (702.37c)');
    if (!faceUpCost(this.table, this.behaviourOf, iid)) throw new Error(`${this.table.defs[card.defId]?.name}: it has no morph or disguise`);
    this.checkTiming(seat, iid, { kind: 'cast' });
    this.settleWith([{ type: 'flip', seat, iid, faceDown: true }], []);
    const name = publicName(this.table, iid);
    const cast: CastInfo = { from: 'hand', faceDown: how, ...(pay?.self ? {} : { manaSpent: 3 }) };
    this.tapSources(seat, pay);
    this.payMana(seat, '{3}', 3, name, { self: pay?.self, short: pay?.short });
    this.stack = applyStack(this.stack, { type: 'push', seat, item: { kind: 'spell', controller: seat, source: { iid, oracleId: null, name }, ability: null, effects: [], targets: {}, text: name, origin: 'engine', cast } });
    const prior = this.snap.casts[String(seat)] ?? [];
    this.snap = { ...this.snap, casts: { ...this.snap.casts, [String(seat)]: [...prior, 'Creature'] } };
    const ls = listenersOf(this.table, this.behaviourOf);
    const d = detectAndRemember(this.view, [{ kind: 'cast', seat, iid, obj: { iid, name: '', controller: seat, owner: card.owner, typeLine: 'Creature', power: 2, toughness: 2 }, priorCasts: prior, info: cast }], ls, ls);
    this.snap = { ...this.snap, overlay: d.overlay };
    this.pushTriggers(d.triggered);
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
   * Turn a face-down permanent face up (116.2b: a special action, any time you have priority; no stack):
   * its morph / megamorph / disguise cost (702.37e, 702.168d), or a manifested or cloaked creature card's
   * mana cost (701.40b, 701.58c). Megamorph puts a +1/+1 counter on it. "When this is turned face up" triggers.
   */
  turnFaceUp(seat: SeatId, iid: string, pay?: Payment) {
    const card = this.table.cards[iid];
    if (!card || !card.faceDown || this.zoneOf(iid) !== 'battlefield') throw new Error("That isn't a face-down permanent");
    if (card.controller !== seat) throw new Error('Only its controller can turn it face up');
    if (this.snap.pending) throw new Error('Answer the question first');
    if (this.stack.priority !== seat) throw new Error('Wait until you have priority (116.2b)');
    const up = faceUpCost(this.table, this.behaviourOf, iid, this.snap.overlay.castOf?.[iid]?.faceDown);
    if (!up) throw new Error(`${publicName(this.table, iid)} can't be turned face up: it has no morph or disguise and isn't a creature card (701.40b)`);
    const was = publicName(this.table, iid);
    this.tapSources(seat, pay);
    this.payMana(seat, up.cost, manaCostValue(up.cost), was, { self: pay?.self, short: pay?.short });
    const events: TableEvent[] = [{ type: 'flip', seat, iid, faceDown: false }];
    if (up.how === 'megamorph') events.push({ type: 'counter', seat, iid, kind: '+1/+1', delta: 1 });
    this.settleWith(events, [], [{ kind: 'turned_face_up', obj: objInfo(this.table, iid)! }]);
    this.note(`${was} was turned face up: ${this.table.defs[this.table.cards[iid].defId]?.name}`);
  }

  /**
   * Pay an activated ability's costs (602.2b, 601.2g-h), all of them before the ability exists:
   * {T} / {Q}, mana from the floating pool, life, sacrifices, discards, exiling, counters,
   * loyalty, milling, tapping other permanents. Choices (which creature to sacrifice, which card to
   * discard) are asked. Returns the table events that pay them; what the engine can't pay is noted.
   */
  private payCosts(seat: SeatId, iid: string, costs: Cost[], name: string, pay?: Payment, x?: number): TableEvent[] {
    const out: TableEvent[] = [];
    const who = this.table.players[seat]?.name;
    const card = this.table.cards[iid];
    const chars = charsFor(this.view, this.behaviourOf);
    const num = (a: unknown, what: string): number => {
      if (typeof a === 'number') return a;
      if (a === 'X' && x !== undefined) return x;
      return Math.max(0, Number(this.choose({ kind: 'number', seat, text: `${who}: ${name}, how much ${what}?` })) || 0);
    };
    /** Cards of `seat` in `zone` fitting `spec` (not `iid` itself unless the spec says so). */
    // Spells on the stack wait in their owner's hand (601.2a): they aren't in the hand to pay with.
    const onStackCards = new Set(this.stack.items.flatMap((it) => (it.kind === 'spell' && it.source.iid ? [it.source.iid] : [])));
    const fitting = (spec: ObjectSpec, zone: ZoneId) => (this.table.players[seat].zones[zone] ?? []).filter((x) => {
      if (spec.quantifier === 'another' && x === iid) return false;
      if (zone === 'hand' && (x === iid || onStackCards.has(x))) return false;
      const o = zone === 'battlefield' ? chars(x) : objInfo(this.table, x);
      if (!o || (zone === 'battlefield' && this.table.cards[x].controller !== seat)) return false;
      return fitsObject({ ...spec, quantifier: 'a', count: undefined, zone: undefined, controller: undefined, noun: spec.noun === 'card' ? undefined : spec.noun }, o, { controller: seat, sourceIid: iid }) !== false;
    });
    const pick = (spec: ObjectSpec, zone: ZoneId, n: number, verb: string): string[] => {
      const among = fitting(spec, zone);
      if (among.length <= n) return among;
      const a = this.choose({ kind: 'choose_objects', seat, among, min: n, max: n, text: `${who}: ${verb} for ${name}` }) as string[];
      return a.filter((x) => among.includes(x)).slice(0, n);
    };
    const manual: string[] = [];
    for (const c of costs) {
      switch (c.kind) {
        case 'tap':
          if (card.tapped) throw new Error(`${name}: it is already tapped`);
          if (summoningSick(this.view, chars, iid)) throw new Error(`${name}: ${nameOfCard(this.table, iid)} has summoning sickness, so it can't use {T} abilities yet (302.6)`);
          out.push({ type: 'tap', seat, iids: [iid], tapped: true });
          break;
        case 'untap':
          if (!card.tapped) throw new Error(`${name}: it is already untapped`);
          if (summoningSick(this.view, chars, iid)) throw new Error(`${name}: ${nameOfCard(this.table, iid)} has summoning sickness, so it can't use {Q} abilities yet (302.6)`);
          out.push({ type: 'tap', seat, iids: [iid], tapped: false });
          break;
        case 'mana': this.payMana(seat, c.mana, manaCostValue(c.mana), name, { x, self: pay?.self, short: pay?.short }); break;
        case 'mana_amount': if (!pay?.self) this.spendMana(seat, num(c.amount, 'mana'), name); break;
        case 'pay_life': {
          const n = num(c.amount, 'life');
          if (n > 0) out.push({ type: 'life', seat, delta: -n });
          break;
        }
        case 'sacrifice': {
          if (c.what.quantifier === 'this') { out.push({ type: 'move', seat, iids: [iid], to: 'graveyard', sacrifice: true }); break; }
          const n = typeof c.what.count === 'number' ? c.what.count : 1;
          const ids = pick(c.what, 'battlefield', n, `sacrifice ${n}`);
          if (ids.length < n) throw new Error(`${name}: nothing to sacrifice for it`);
          out.push({ type: 'move', seat, iids: ids, to: 'graveyard', sacrifice: true });
          break;
        }
        case 'discard': {
          if (c.what?.quantifier === 'this') { out.push({ type: 'move', seat, iids: [iid], to: 'graveyard' }); break; }
          const n = num(c.amount, 'cards to discard');
          const ids = pick(c.what ?? { quantifier: 'a', noun: 'card' }, 'hand', n, `discard ${n}`);
          if (ids.length < n) throw new Error(`${name}: not enough cards to discard`);
          if (ids.length) out.push({ type: 'move', seat, iids: ids, to: 'graveyard' });
          break;
        }
        case 'exile': {
          if (c.what.quantifier === 'this') { out.push({ type: 'move', seat, iids: [iid], to: 'exile' }); break; }
          const zone = (c.what.zone ?? 'graveyard') as ZoneId;
          const n = c.amount !== undefined ? num(c.amount, 'cards to exile') : typeof c.what.count === 'number' ? c.what.count : 1;
          const ids = pick(c.what, zone, n, `exile ${n}`);
          if (ids.length < n) throw new Error(`${name}: not enough cards to exile`);
          if (ids.length) out.push({ type: 'move', seat, iids: ids, to: 'exile' });
          break;
        }
        case 'remove_counters': {
          if (c.from.quantifier !== 'this') { manual.push('remove the counters'); break; }
          const n = num(c.amount, `${c.counter} counters to remove`);
          if ((card.counters[c.counter] ?? 0) < n) throw new Error(`${name}: it hasn't ${n} ${c.counter} counters`);
          out.push({ type: 'counter', seat, iid, kind: c.counter, delta: -n });
          break;
        }
        case 'loyalty': {
          const n = typeof c.amount === 'number' ? c.amount : (c.amount === '-X' ? -1 : 1) * num('X', 'X');
          if (n < 0 && (card.counters.loyalty ?? 0) < -n) throw new Error(`${name}: not enough loyalty`);
          if (n) out.push({ type: 'counter', seat, iid, kind: 'loyalty', delta: n });
          break;
        }
        case 'tap_other': {
          const n = typeof c.what.count === 'number' ? c.what.count : 1;
          const ids = pick({ ...c.what, quantifier: 'another' }, 'battlefield', n, `tap ${n}`).filter((x) => !this.table.cards[x].tapped);
          if (ids.length < n) throw new Error(`${name}: not enough untapped permanents to tap`);
          out.push({ type: 'tap', seat, iids: ids, tapped: true });
          break;
        }
        case 'mill': out.push({ type: 'mill', seat, count: num(c.amount, 'cards to mill') }); break;
        case 'reveal': {
          // "Reveal a … card from your hand" as a cost (701.20): only fitting cards; it stays in hand.
          if (c.what.zone && c.what.zone !== 'hand') { manual.push('reveal the card'); break; }
          const r = revealFromHand(this.table, seat, iid, c.what, `for ${name}`, "I can't (cancel)", { choose: this.choose });
          if (r === 'none') throw new Error(`${name}: you have no ${revealWords(c.what)} in hand to reveal`);
          if (r === 'unasked' || !r.length) throw new Error(`${name}: reveal ${revealWords(c.what, true)} to pay for it`);
          out.push({ type: 'reveal', seat, iids: r });
          break;
        }
        case 'return_to_hand':
          if (c.what.quantifier === 'this') out.push({ type: 'move', seat, iids: [iid], to: 'hand' });
          else manual.push('return a permanent to your hand');
          break;
        default: manual.push(c.kind === 'unparsed' ? c.text : c.kind.replace(/_/g, ' '));
      }
    }
    if (manual.length) this.note(`${name}: pay the rest of the cost by hand (${manual.join(', ')})`);
    return out;
  }

  activate(seat: SeatId, iid: string, index: number, faceAsked?: number, targets: Record<string, Target[]> = {}, byHand = false, pay?: Payment, xGiven?: number, color?: ManaKey) {
    const card = this.table.cards[iid];
    if (!card) throw new Error('That card is not at the table');
    // 708.2: a face-down permanent has no abilities (only the special action of turning it face up).
    if (card.faceDown && this.zoneOf(iid) === 'battlefield') throw new Error('A face-down permanent has no abilities (708.2): turn it face up first');
    // The face that's up (a modal double-faced land played as its back face, 712.12).
    const face = faceAsked ?? card.faceIndex;
    // Its own abilities, then the ones other permanents grant it (Goldspan's Treasures).
    const b = withGrantedAbilities(this.view, this.behaviourOf, iid, this.behaviourOf(card.copyOf ?? card.defId));
    const a = b?.faces[face]?.abilities[index];
    if (!b || !a || a.kind !== 'activated') throw new Error('That card has no such ability');
    if (!byHand) this.checkTiming(seat, iid, { kind: 'activate', index, face });
    const selfInfo = charsFor(this.view, this.behaviourOf)(iid) ?? objInfo(this.table, iid);
    if (a.keyword === 'ninjutsu') { this.ninjutsu(seat, iid, a.costs, b.name, pay); return; }
    // 107.3 / 602.2b: X in an ability's cost is chosen as it's activated (on the pay sheet, else asked);
    // the ability's effects use the same X.
    const needsX = !a.isManaAbility && a.costs.some((c) => /"X"|\{X\}/.test(JSON.stringify(c)));
    let x = needsX ? xGiven : undefined;
    if (needsX && x === undefined) x = Math.max(0, Number(this.choose({ kind: 'number', seat, text: `${this.table.players[seat]?.name}: choose X for ${b.name}` })) || 0);
    if (needsX && x === 0 && xCantBeZero(this.table.defs[card.defId])) throw new Error(`${b.name}: X can't be 0`);
    // 602.5b: "Activate only if …" and "activate only once each turn" (the card menu greys it out with the same words).
    if (!byHand) {
      const problem = activationProblem(this.view, this.behaviourOf, seat, iid, face, index, a, b.name, x);
      if (problem) throw new Error(problem);
      // A restriction the engine can't judge is the player's to answer, never assumed.
      if (a.restriction !== undefined && restrictionHolds(this.view, this.behaviourOf, seat, iid, a, x) === null) {
        const ok = this.choose({ kind: 'may', seat, text: `${this.table.players[seat]?.name}: ${b.name} can be activated only if ${conditionWords(a.restriction)}. Is that so now?` });
        if (!ok) throw new Error(`${b.name}: activate only if ${conditionWords(a.restriction)} (602.5b)`);
      }
    }
    const item: NewItem = { ...stackItemFrom({ behaviour: b, face, index, sourceIid: iid, controller: seat, targets, ...(x !== undefined ? { cast: { x } } : {}) }), ...(byHand ? { origin: 'player' as const } : {}) };
    // 602.2b: the costs are paid as it's activated; the ability exists even if its source is gone by then.
    if (!a.isManaAbility) this.tapSources(seat, pay);
    const costs = this.payCosts(seat, iid, a.costs, b.name, pay, x);
    if (a.oncePerTurn && !byHand) this.markUsed(activationKey(this.view, iid, face, index));
    // 606.3: count this planeswalker's loyalty activation for the turn.
    if (a.costs.some((c) => c.kind === 'loyalty')) {
      const entered = this.snap.overlay.entered?.[iid]?.seq ?? 0;
      const n = loyaltyUsedThisTurn(this.view, iid) + 1;
      this.snap = { ...this.snap, overlay: { ...this.snap.overlay, loyaltyUsed: { ...(this.snap.overlay.loyaltyUsed ?? {}), [iid]: { turn: this.table.turn, n, entered } } } };
    }
    // A mana ability doesn't use the stack (605.3): it just happens.
    if (a.isManaAbility) {
      // "Choose a color" (Nykthos): asked now, before the amount is counted.
      let colour = color;
      if (needsChosenColor(a.effects) && (!colour || colour === 'any' || colour === 'C')) {
        const names = ['White', 'Blue', 'Black', 'Red', 'Green'];
        const k = Number(this.choose({ kind: 'choose_option', seat, options: names, text: `${this.table.players[seat]?.name}: ${b.name}, choose a colour` }));
        colour = (['W', 'U', 'B', 'R', 'G'] as const)[Number.isInteger(k) && k >= 0 && k < 5 ? k : 4];
      }
      // Counted as it's activated, on the table before its costs (a Treasure is still there; Archdruid counts itself).
      const made = abilityMana(this.view, this.behaviourOf, seat, iid, a.effects, colour);
      // Tapped for mana: Mana Reflection / Nyxbloom multiply it, Mirari's Wake & co. add to it (605.1b,
      // no stack). Worked out before the costs are paid (a Treasure is gone after).
      const boosted = made && a.costs.some((c) => c.kind === 'tap') ? manaFromTapping(this.view, this.behaviourOf, seat, iid, made) : null;
      this.settleWith(costs.map((e) => (e.type === 'tap' ? { ...e, forMana: true } : e)), []);
      if (boosted) for (const [k, pool] of Object.entries(boosted.pools)) this.addMana(Number(k), pool);
      else if (made) this.addMana(seat, made);
      else this.note(`${b.name}: add the mana by hand`);
      // "When that mana is spent to cast …": the pool doesn't remember where mana came from.
      if (b.faces[face].abilities.some((t) => t.kind === 'triggered' && t.event.on === 'mana_spent')) this.note(`${b.name}: when that mana is spent the way the card says, its ability triggers — put it on the stack by hand (the card's menu)`);
      if (selfInfo && this.hears('activates')) this.fire([{ kind: 'activated', seat, obj: selfInfo, mana: true }]);
      return;
    }
    this.stack = applyStack(this.stack, byHand ? { type: 'fix_add', seat, item, reason: 'activated by hand' } : { type: 'push', seat, item });
    const top = topItem(this.stack);
    if (top && !byHand) this.requireTargets(top.id);
    if (costs.length) this.settleWith(costs, []);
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
    this.checkTiming(seat, iid, { kind: 'land' });
    // 305.1: from somewhere other than the hand only when something lets you (a Crucible, "play lands from the top of your library").
    if (zone !== 'hand') this.permissionFor(seat, iid, zone, 'play');
    if (grant) this.snap = { ...this.snap, overlay: applyOverlay(this.snap.overlay, { type: 'may_play_used', iid }) };
    const turn = want !== card.faceIndex ? [{ type: 'transform', seat, iid } as TableEvent] : [];
    this.settleWith([{ type: 'move', seat, iids: [iid], to: 'battlefield', played: true }, ...turn], []);
  }

  /** "Put a trigger on the stack" from a card's menu: the escape hatch for what the engine missed. */
  putAbility(seat: SeatId, iid: string, index?: number, face?: number, text?: string) {
    const card = this.table.cards[iid];
    if (!card) throw new Error('That card is not at the table');
    const def = this.table.defs[card.defId];
    const b = this.behaviourOf(card.copyOf ?? card.defId);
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

  pass(seat: SeatId) {
    if (this.stack.priority !== seat) throw new Error('You don\'t have priority');
    this.stack = applyStack(this.stack, { type: 'pass', seat });
    if (this.stack.priority !== null && this.stack.passed.length < this.stack.seats.length) return;
    if (this.stack.items.length) this.resolveTop([]);
    else if (this.stack.stepEnded) this.nextStep([]);
  }

  answer(seat: SeatId, answer: Answer) {
    const p = this.snap.pending;
    if (!p) throw new Error('Nothing is being asked');
    if (p.seat !== seat) throw new Error('That question is for another player');
    delete this.snap.pending;
    if (p.kind === 'targets') {
      const item = this.stack.items.find((i) => i.id === p.itemId);
      if (!item) return;
      const ids = (answer as string[]) ?? [];
      // Limits on the whole choice ("that share a creature type", "with total mana value X or less").
      const spec = targetSlots(item.effects).find((s) => s.slot === p.slot)?.spec;
      const problem = spec ? this.groupProblem(spec, ids, item) : null;
      if (problem) throw new Error(`${item.source.name}: ${problem}`);
      this.stack = applyStack(this.stack, { type: 'fix_targets', seat, id: item.id, targets: { ...item.targets, [p.slot]: ids.map((x) => this.targetOf(x)) }, reason: 'targets chosen' });
      // Strive (702.?, 601.2f): it costs more for each target beyond the first; paid from the floating mana.
      const strive = item.source.iid ? this.behaviourOf(this.table.cards[item.source.iid]?.copyOf ?? this.table.cards[item.source.iid]?.defId ?? '')?.faces[0].abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'strive') : undefined;
      if (strive?.kind === 'keyword' && strive.param && ids.length > 1) {
        const extra = Array.from({ length: ids.length - 1 }, () => strive.param).join('');
        this.payMana(seat, extra, manaCostValue(extra), `${item.source.name} (strive ×${ids.length - 1})`);
        this.note(`${item.source.name}: strive, ${extra} more for ${ids.length} targets`);
      }
      // "Whenever this becomes the target of a spell or ability" (the item's controller chose them, 601.2c).
      this.targeted(item.id, ids.map((x) => this.targetOf(x)));
      if (!this.ward(item.id, ids)) return;
      // Any other slot (of this item or another new one) still to choose?
      this.askNextTargets();
      return;
    }
    if (p.kind === 'combat') { this.nextStep([], {}, [...p.answers, answer]); return; }
    if (p.kind === 'resolve') this.resolveTop([...p.answers, answer]);
    else this.nextStep([...p.answers, answer]);
  }

  resolveTop(answers: Answer[]) {
    const top = topItem(this.stack);
    if (!top) return;
    // "the number of times this ability has resolved this turn" (this time included): counted once per resolution.
    if (!answers.length && top.source.iid && top.kind !== 'spell') {
      const o = this.snap.overlay;
      const memory = o.memory?.turn === this.table.turn ? o.memory : emptyMemory(this.table.turn);
      const key = `res:${top.source.iid}`;
      this.snap = { ...this.snap, overlay: applyOverlay(o, { type: 'memory', memory: { ...memory, seen: { ...memory.seen, [key]: (memory.seen[key] ?? 0) + 1 } } }) };
    }
    const ctx = () => ({
      keywordsOf: keywordsOf(this.table, this.behaviourOf, this.snap.overlay), charsOf: charsFor(this.view, this.behaviourOf),
      damageMod: (src: Parameters<typeof modifyDamage>[0], to: Parameters<typeof modifyDamage>[1], n: number) => modifyDamage(src, to, n, false, { view: this.view, behaviourOf: this.behaviourOf, choose: this.choose, notes: this.snap.notes }),
      onStack: this.stack.items.map((i) => i.id), stackItems: this.stack.items, overlay: this.snap.overlay, answers, memory: this.snap.overlay.memory,
      charsAfter: (evs: OverlayEvent[]) => { let o = this.snap.overlay; for (const e of evs) o = applyOverlay(o, e); return { overlay: o, charsOf: charsFor({ table: this.table, overlay: o }, this.behaviourOf) }; },
      // 800.4a: a player who left the game isn't "each opponent" / "each player" any more (the goldfish is one at a solo table).
      live: [...liveSeats(this.table), ...(this.table.players.length === 1 ? [GOLDFISH] : [])],
    });
    const r = resolveItem(this.table, top, ctx());
    if (r.outcome === 'needs_answer') {
      this.ask({ kind: 'resolve', seat: r.question!.seat, itemId: top.id, answers, text: r.question!.text }, r.question!);
      return;
    }
    this.note(...r.manual.map(asInstruction));
    if (top.kind === 'manual' && !top.effects.length) this.note(`${top.text} — do it by hand`);
    if (r.outcome === 'fizzled') this.note(`${top.text}: fizzled, no legal targets (608.2b)`);
    this.stack = applyStack(this.stack, { type: 'resolve', id: top.id, outcome: r.outcome as 'resolved' | 'fizzled' });
    const wereOnStack = new Set(this.stack.items.map((i) => i.id));
    for (const e of r.stackEvents) this.stack = applyStack(this.stack, e);
    // 707.10: spell copies this resolution made ("whenever you cast or copy an instant or sorcery spell").
    const copied = r.stackEvents.some((e) => e.type === 'copy') ? this.stack.items.filter((i) => !wereOnStack.has(i.id) && i.kind === 'spell') : [];
    const src = top.source.iid;
    const where = src ? this.zoneOf(src) : null;
    let tableEvents = r.tableEvents;
    if (top.kind === 'spell' && src && where && where !== 'battlefield') {
      // Only a permanent card goes onto the battlefield (a spell with no record is still an instant or sorcery, 608.2n).
      const permanent = this.isPermanentCard(src);
      if (permanent && r.outcome === 'resolved') {
        tableEvents = [{ type: 'move', seat: top.controller, iids: [src], to: 'battlefield', resolved: true, ...(top.cast ? { cast: top.cast } : {}), ...(top.cast?.faceDown ? { faceDown: true } : {}) }];
        // An Aura spell enters attached to its target (303.4b).
        const onto = top.effects[0]?.kind === 'attach' ? (top.targets.t0 ?? []).find((t): t is { iid: string } => 'iid' in t) : undefined;
        if (onto) tableEvents.push({ type: 'attach', seat: top.controller, iid: src, to: onto.iid });
      }
      // An instant or sorcery goes to its owner's graveyard as it finishes (608.2n), unless its effects moved it.
      // Flashback (702.34a): exiled instead.
      else if (!tableEvents.some((e) => e.type === 'move' && e.iids.includes(src))) tableEvents = [...tableEvents, { type: 'move', seat: this.table.cards[src].owner, iids: [src], to: top.cast?.alt === 'flashback' ? 'exile' : 'graveyard', resolved: true }];
    }
    this.settleWith(tableEvents, r.overlayEvents, r.gameEvents, r.copies);
    if (copied.length && this.hears('cast+copy')) {
      this.fire(copied.map((i): GameEvent => {
        const d = i.source.iid ? this.table.defs[this.table.cards[i.source.iid]?.defId] : undefined;
        return { kind: 'spell_copied', seat: i.controller, stackId: i.id, obj: { name: i.source.name, controller: i.controller, typeLine: d?.typeLine ?? '', colors: d?.colors ?? [], ...(typeof d?.manaValue === 'number' ? { manaValue: d.manaValue } : {}) } };
      }));
    }
    // What a resolution changed that the table log can't show (pumps, granted keywords, one-shot rules): said in words.
    const said: string[] = [];
    const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
    const until = (d: unknown) => (d === 'end_of_turn' ? ' until end of turn' : d === 'permanent' ? '' : ` (${String(d).replace(/_/g, ' ')})`);
    for (const ev of r.overlayEvents) {
      if (ev.type === 'pump') said.push(`${nameOfCard(this.table, ev.iid)} gets ${sign(ev.power)}/${sign(ev.toughness)}${until(ev.until)}`);
      if (ev.type === 'effect' && ev.effect.kind === 'grant' && ev.effect.keywords.length) said.push(`${nameOfCard(this.table, ev.effect.iid)} gains ${ev.effect.keywords.join(', ')}${until(ev.effect.until)}`);
      if (ev.type === 'effect' && ev.effect.kind === 'rule' && ev.effect.rule.kind === 'cant') said.push(`${nameOfCard(this.table, ev.effect.iid)} can't ${String(ev.effect.rule.action).replace(/_/g, ' ')}${until(ev.effect.until)}`);
    }
    if (said.length) this.note(`${top.source.name}: ${said.join('; ')}`);
    // 702.109a: dashed, it has haste and returns to its owner's hand at the beginning of the next end step.
    if (top.kind === 'spell' && top.cast?.alt === 'dash' && src && this.zoneOf(src) === 'battlefield' && r.outcome === 'resolved') {
      let o = applyOverlay(this.snap.overlay, { type: 'effect', effect: { kind: 'grant', iid: src, keywords: ['haste'], until: 'permanent', by: top.controller, turn: this.table.turn, source: src } });
      o = applyOverlay(o, { type: 'delayed_add', delayed: { id: `${top.id}:dash`, controller: top.controller, source: src, sourceName: top.source.name, event: { on: 'step', step: 'end', whose: 'next' } as never, effects: [{ kind: 'bounce', what: { quantifier: 'that' }, to: 'hand' }], objects: [src], turn: this.table.turn, ...(this.table.step ? { step: this.table.step } : {}) } });
      this.snap = { ...this.snap, overlay: o };
    }
    // Countered spells (by this resolution) go to the graveyard.
    for (const e of r.stackEvents) {
      if (e.type !== 'counter') continue;
      const gone = this.stack.history.find((h) => h.item.id === e.id)?.item;
      const iid = gone?.kind === 'spell' ? gone.source.iid : null;
      if (iid && this.zoneOf(iid) && this.zoneOf(iid) !== 'graveyard') this.settleWith([{ type: 'move', seat: this.table.cards[iid].owner, iids: [iid], to: 'graveyard', resolved: true }], []);
    }
    if (r.shuffles?.length) this.settleWith(shuffleEvents(this.table, r.shuffles), []);
    // 702.85a: cascade's rest go to the bottom in a random order (recorded in the move, so a replay is the same).
    for (const b of r.bottomRandom ?? []) {
      const iids = shuffled(b.iids.filter((x) => this.zoneOf(x) === 'exile' || this.zoneOf(x) === 'library'), defaultRng);
      if (iids.length) this.settleWith([{ type: 'move', seat: b.seat, iids, to: 'library', where: 'bottom' }], []);
    }
    // Combat damage and end of combat: once their triggers are done, the step carries on by itself.
    if ((this.table.step === 'combat_damage' || this.table.step === 'end_of_combat') && !this.stack.items.length && !this.snap.pending && !(r.casts ?? []).length) this.autoPass();
    for (const c of r.casts ?? []) if (this.table.cards[c.iid]) this.cast(c.seat, c.iid, {}, c.info, undefined, true);
  }

  nextStep(answers: Answer[], combat: { attackers?: AttackDecl[]; blockers?: BlockDecl[]; assign?: Record<string, Assignment> } = {}, combatAnswers: Answer[] = []) {
    if (!canAdvance(this.table, this.stack)) throw new Error('Finish the stack first');
    // 508.1: the active player declares attackers as the step starts; 509.1: each defender declares blockers.
    this.combatQueue = [...combatAnswers];
    this.combatUsed = [];
    try {
      // Ending the turn: nobody attacks.
      if (this.table.step === 'beginning_of_combat' && !combat.attackers && this.snap.endingTurn === this.table.turn) combat = { ...combat, attackers: [] };
      if (this.table.step === 'beginning_of_combat' && !combat.attackers) combat = { ...combat, attackers: this.askAttackers() };
      if (this.table.step === 'declare_attackers' && !combat.blockers) combat = { ...combat, blockers: this.askBlockers() };
      // 510.1: damage is assigned as the combat damage step starts (again for the regular step after first strike).
      const damageNext = this.table.step === 'declare_blockers' || (this.table.step === 'combat_damage' && needsSecondDamageStep(this.view));
      if (damageNext && !combat.assign) combat = { ...combat, assign: this.askDamage() };
    } catch (e) {
      if (!(e instanceof CombatAsk)) throw e;
      this.ask({ kind: 'combat', seat: e.question.seat, text: e.question.text, answers: [...this.combatUsed] }, e.question);
      return;
    }
    const r = startNextStep(this.view, this.stack, this.behaviourOf, { answers, again: this.snap.cleanupAgain, combat: { ...combat, choose: this.choose } });
    if ('question' in r) { this.ask({ kind: 'step', seat: r.question.seat, answers, text: r.question.text }, r.question); return; }
    if ('problems' in r) throw new Error(r.problems.join('; '));
    this.note(...r.advance.warnings, ...r.advance.manual, ...r.notes, ...r.pendingSba.map((p) => `${p.rule}: ${p.reason}`));
    this.table = r.table;
    // 106.4: mana pools empty at the end of each step and phase.
    if (this.snap.pool) this.snap = { ...this.snap, pool: {} };
    this.snap = { ...this.snap, overlay: r.overlay, cleanupAgain: false, ...(r.advance.newTurn ? { casts: {} } : {}) };
    this.stack = r.stack;
    for (const seat of r.lost) this.stack = applyStack(this.stack, { type: 'player_left', seat });
    // 502.4: nobody gets priority in the untap step; the turn goes straight on to upkeep.
    if (r.advance.step === 'untap') { this.snap = { ...this.snap, held: [...(this.snap.held ?? []), ...r.triggered] }; this.nextStep([]); return; }
    const triggered = r.advance.step === 'upkeep' ? [...(this.snap.held ?? []), ...r.triggered] : r.triggered;
    if (r.advance.step === 'upkeep') this.snap = { ...this.snap, held: [] };
    this.pushTriggers(triggered);
    if (r.advance.step === 'cleanup' && (triggered.length || r.sba.length)) this.snap = { ...this.snap, cleanupAgain: true };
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
  skipIdle() {
    for (let guard = 0; guard < 80; guard++) {
      tick('passing priority');
      if (this.snap.pending || this.stack.items.length || this.stack.pendingTriggers.length) return;
      const seat = this.stack.priority;
      const step = this.table.step;
      if (seat === null || step === undefined) return;
      if (seat === this.table.activeSeat && (step === 'main1' || step === 'main2') && this.snap.endingTurn !== this.table.turn) return;
      // AUTO_PASS_DESIGN §2.1: your own upkeep and draw step don't stop you (a trigger there uses the stack, which does).
      const ownBeginning = seat === this.table.activeSeat && (step === 'upkeep' || step === 'draw');
      if (!ownBeginning && this.snap.endingTurn !== this.table.turn && canAct(this.view, this.behaviourOf, seat)) return;
      if (!ownBeginning && this.snap.endingTurn === this.table.turn && seat !== this.table.activeSeat && canAct(this.view, this.behaviourOf, seat)) return;
      this.pass(seat);
    }
  }

  /** The attack and block answers being replayed into the step that's starting (Pending 'combat'). */
  private combatQueue: Answer[] = [];
  private combatUsed: Answer[] = [];
  private askCombat(q: Question): Answer {
    if (this.combatQueue.length) {
      const a = this.combatQueue.shift()!;
      this.combatUsed.push(a);
      return fits(q, a) ? a : defaultAnswer(q);
    }
    throw new CombatAsk(q);
  }

  /** Everyone passes in an empty step (nothing on the stack, nothing asked): the step ends. */
  private autoPass() {
    tick('passing through empty steps');
    if (this.snap.pending || this.stack.items.length || this.stack.pendingTriggers.length || this.stack.priority === null) return;
    for (let k = 0; k < this.stack.seats.length && this.stack.priority !== null && !this.stack.stepEnded; k++) this.stack = applyStack(this.stack, { type: 'pass', seat: this.stack.priority });
    if (this.stack.stepEnded) this.nextStep([]);
  }

  /** Creatures that could attack now, each checked on its own (untapped, no summoning sickness, no defender…). */
  private possibleAttackers(seat: SeatId, defender: SeatId): string[] {
    const mine = this.table.players.flatMap((p) => p.zones.battlefield).filter((iid) => this.table.cards[iid]?.controller === seat);
    const chars = charsFor(this.view, this.behaviourOf);
    return mine.filter((iid) => /\bcreature\b/i.test(chars(iid)?.typeLine ?? '') && !declareAttackers(this.view, this.behaviourOf, [{ iid, defender }], chars).problems.length);
  }

  /** Ask the active player which creatures attack, and whom (only when there's a choice). */
  private askAttackers(): AttackDecl[] {
    const seat = this.table.activeSeat;
    const opps = opponentsOf(this.table, seat);
    if (!opps.length) return [];
    const can = this.possibleAttackers(seat, opps[0]);
    if (!can.length) return [];
    const who = this.table.players[seat]?.name;
    const vs = opps.length === 1 ? (opps[0] === GOLDFISH ? 'the goldfish' : this.table.players[opps[0]]?.name) : null;
    const picked = (this.askCombat({ kind: 'choose_objects', seat, among: can, min: 0, max: can.length, text: `${who}: attack${vs ? ` ${vs}` : ''} with which creatures?` }) as string[]).filter((iid) => can.includes(iid));
    if (!picked.length) return [];
    if (opps.length === 1) return picked.map((iid) => ({ iid, defender: opps[0] }));
    // 2+ opponents (508.1b): all at one of them, or each creature its own.
    const names = opps.map((s) => this.table.players[s]?.name ?? `Seat ${s + 1}`);
    const all = picked.length === 1 ? -1 : Number(this.askCombat({ kind: 'choose_option', seat, options: [...names.map((n) => `All attack ${n}`), 'Split them up'], text: `${who}: attack whom?` }));
    if (all >= 0 && all < opps.length) return picked.map((iid) => ({ iid, defender: opps[all] }));
    return picked.map((iid) => {
      const k = Number(this.askCombat({ kind: 'choose_option', seat, options: names, text: `${who}: ${nameOfCard(this.table, iid)} attacks whom?` }));
      return { iid, defender: opps[Math.min(Math.max(0, k), opps.length - 1)] };
    });
  }

  /** Ask each defending player (in turn order) which of their creatures block, and what. */
  private askBlockers(): BlockDecl[] {
    const combat = this.snap.overlay.combat;
    if (!combat?.attackers.length) return [];
    const chars = charsFor(this.view, this.behaviourOf);
    const out: BlockDecl[] = [];
    const defenders = [...new Set(combat.attackers.map((a) => a.defender))].filter((d) => d !== GOLDFISH && this.table.players[d] && !this.table.players[d].lost);
    for (const d of defenders) {
      const at = combat.attackers.filter((a) => a.defender === d).map((a) => a.iid);
      // 509.1a: only untapped creatures that could block at least one attacker (flying, menace alone aside) are offered; none → no question.
      const theirs = this.table.players.flatMap((p) => p.zones.battlefield)
        .filter((iid) => this.table.cards[iid]?.controller === d && !this.table.cards[iid].tapped && /\bcreature\b/i.test(chars(iid)?.typeLine ?? ''))
        .filter((b) => at.some((a) => !declareBlockers(this.view, this.behaviourOf, [{ blocker: b, attacker: a }], chars).problems.some((p) => !/menace|two or more/i.test(p))));
      if (!theirs.length || !at.length) continue;
      const who = this.table.players[d].name;
      // Each blocker is checked against the blocks so far, menace aside (it needs the whole
      // declaration, 702.111b); the whole declaration is checked at the end and asked again if illegal.
      let problems: string[] = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        const mine: BlockDecl[] = [];
        const again = problems.length ? `Not allowed: ${problems.join('; ')}. ` : '';
        const blockers = (this.askCombat({ kind: 'choose_objects', seat: d, among: theirs, min: 0, max: theirs.length, none: 'No blocks', text: `${again}${who}: block with which creatures?` }) as string[]).filter((iid) => theirs.includes(iid));
        for (const b of blockers) {
          const legal = at.filter((a) => !declareBlockers(this.view, this.behaviourOf, [...out, ...mine, { blocker: b, attacker: a }], chars).problems.some((p) => !/menace/i.test(p)));
          if (!legal.length) { this.note(`${nameOfCard(this.table, b)} can't block any attacker`); continue; }
          const label = (a: string) => {
            const c = chars(a);
            const n = mine.filter((x) => x.attacker === a).length;
            return `${nameOfCard(this.table, a)}${c?.power !== undefined ? ` ${c.power}/${c.toughness}` : ''}${c?.keywords.includes('menace') ? ' (menace)' : ''}${n ? ` · ${n} blocking` : ''}`;
          };
          const k = legal.length === 1 ? 0 : Number(this.askCombat({ kind: 'choose_option', seat: d, options: legal.map(label), text: `${who}: ${nameOfCard(this.table, b)} blocks which attacker?` }));
          mine.push({ blocker: b, attacker: legal[Math.min(Math.max(0, k), legal.length - 1)] });
        }
        problems = declareBlockers(this.view, this.behaviourOf, [...out, ...mine], chars).problems;
        if (!problems.length) { out.push(...mine); break; }
        if (attempt === 2) {
          // Still illegal after asking again: keep the blocks that are fine on their own (menace ones dropped).
          const menaced = new Set(mine.filter((x) => problems.some((p) => p.startsWith(`${nameOfCard(this.table, x.attacker)} has menace`))).map((x) => x.attacker));
          out.push(...mine.filter((x) => !menaced.has(x.attacker)));
          this.note(...problems.map((p) => `${p}: that block was dropped`));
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
   * blocker blocking several divides too). With no division to make, the attacking player sees
   * the plan and deals it, so every phone sees the blocks and the damage before it happens.
   */
  private askDamage(): Record<string, Assignment> {
    const combat = this.snap.overlay.combat;
    if (!combat?.attackers.length || !combat.attackers.some((a) => a.blocked)) return {};
    const chars = charsFor(this.view, this.behaviourOf);
    const name = (iid: string) => nameOfCard(this.table, iid);
    const seatName = (s: SeatId) => (s === GOLDFISH ? 'the goldfish' : this.table.players[s]?.name ?? `Seat ${s + 1}`);
    const words = (lines: ReturnType<typeof damagePlan>['lines']) => lines.map((l) => damageWords(l, name, seatName));
    const assign: Record<string, Assignment> = {};
    let asked = false;
    const tries: Record<string, number> = {};
    for (let guard = 0; guard < 24; guard++) {
      tick('dividing combat damage');
      const plan = damagePlan(this.view, this.behaviourOf, { chars, assign });
      const next = plan.choices.find((c) => !(c.iid in assign));
      if (!next) break;
      const who = this.table.players[next.seat]?.name ?? '';
      const problem = tries[next.iid] ? damagePlan(this.view, this.behaviourOf, { chars, assign: { ...assign, [next.iid]: this.lastDivide! } }).problems[0] : null;
      const parts = next.options.map((to, i) => ('seat' in to
        ? { id: `p${to.seat}`, label: seatName(to.seat), past: true }
        : { id: to.iid, label: `${name(to.iid)}${chars(to.iid)?.toughness !== undefined ? ` (${chars(to.iid)!.power}/${chars(to.iid)!.toughness})` : ''}`, ...(next.trample && i < next.lethal.length ? { need: next.lethal[i] } : {}), ...(next.trample && i >= next.lethal.length ? { past: true } : {}) }));
      const rule = next.trample ? 'trample: lethal to each blocker first, the rest as you like (702.19b)' : 'in any amounts you like (510.1c)';
      const a = this.askCombat({
        kind: 'divide', seat: next.seat, total: next.power, parts, preset: next.preset,
        text: `${problem ? `Not allowed: ${problem}. ` : ''}${who}: divide ${name(next.iid)}'s ${next.power} damage — ${rule}`,
        plan: words(plan.lines.filter((l) => l.source !== next.iid)),
      }) as number[];
      asked = true;
      const asg: Assignment = next.options.map((to, i) => ({ to, amount: Math.max(0, Math.floor(Number(a[i]) || 0)) }));
      const ok = !damagePlan(this.view, this.behaviourOf, { chars, assign: { ...assign, [next.iid]: asg } }).problems.length;
      tries[next.iid] = (tries[next.iid] ?? 0) + 1;
      if (ok) assign[next.iid] = asg;
      else if (tries[next.iid] >= 3) { assign[next.iid] = next.options.map((to, i) => ({ to, amount: next.preset[i] })); this.note(`${name(next.iid)}: its damage was divided the usual way`); }
      else this.lastDivide = asg;
    }
    if (!asked) {
      // Nothing to divide: the attacking player sees the plan and deals it.
      const plan = damagePlan(this.view, this.behaviourOf, { chars, assign });
      this.askCombat({ kind: 'choose_option', seat: combat.attackingSeat, options: ['Deal combat damage'], text: `Combat damage${plan.firstStrike ? ' (first strike)' : ''}: ${words(plan.lines).join(' · ') || 'none'}` });
    }
    return assign;
  }
  private lastDivide: Assignment | null = null;

  /** Everyone passes until `until` (or the next turn's main phase), stopping as soon as a player is needed. */
  advance(seat: SeatId, until: Step | 'next_turn' = 'next_turn', combat: { attackers?: AttackDecl[]; blockers?: BlockDecl[] } = {}) {
    const startTurn = this.table.turn;
    if (this.table.players.length > 1 && seat !== this.table.activeSeat) throw new Error('Only the active player moves the turn on');
    if (until === 'next_turn' && !combat.attackers && this.table.step !== undefined) {
      // End turn: the active player passes through the rest of it; step triggers still fire and
      // anyone who could act still gets their real stop (then the turn carries on by itself).
      this.snap = { ...this.snap, endingTurn: startTurn };
      for (let guard = 0; guard < 80; guard++) {
        tick('moving to the next turn');
        if (this.snap.pending || this.stack.items.length || this.stack.pendingTriggers.length) return;
        if (this.table.turn > startTurn) { this.skipIdle(); return; }
        const p = this.stack.priority;
        if (p === null) { this.nextStep([]); continue; }
        if (p !== this.table.activeSeat && canAct(this.view, this.behaviourOf, p)) return;
        this.pass(p);
      }
      return;
    }
    for (let guard = 0; guard < 30; guard++) {
      tick('moving to the next step');
      if (this.snap.pending || this.stack.items.length || this.stack.pendingTriggers.length) return;
      const step = this.table.step;
      if (step !== undefined && (hasPriority(step) || this.snap.cleanupAgain) && !this.stack.stepEnded) {
        // Every seat passes in turn order, starting with whoever has priority.
        for (let k = 0; k < this.stack.seats.length && this.stack.priority !== null; k++) this.stack = applyStack(this.stack, { type: 'pass', seat: this.stack.priority });
      }
      const next = this.table.step;
      // Walking past combat ("Next turn") attacks with nobody unless attackers were given.
      const skip = until === 'next_turn' || STEP_INDEX[until] <= STEP_INDEX.beginning_of_combat || until === 'main2' || STEP_INDEX[until] > STEP_INDEX.end_of_combat;
      this.nextStep([], next === 'beginning_of_combat' ? { attackers: combat.attackers ?? (skip ? [] : undefined) } : next === 'declare_attackers' ? { blockers: combat.blockers ?? (skip ? [] : undefined) } : {});
      const now = this.table.step;
      if (until === 'next_turn' ? this.table.turn > startTurn && now === 'main1' : now === until) return;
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

  /** A single card that isn't a permanent, moved by hand onto the battlefield from where it could be cast. */
  spellDrag(events: TableEvent[]): boolean {
    if (events.length !== 1 || events[0].type !== 'move' || events[0].to !== 'battlefield' || events[0].iids.length !== 1) return false;
    const iid = events[0].iids[0];
    const z = this.zoneOf(iid);
    return !!z && z !== 'battlefield' && z !== 'library' && !this.isPermanentCard(iid) && !this.table.cards[iid]?.isToken;
  }

  isPermanentCard(iid: string) {
    const d = this.table.defs[this.table.cards[iid]?.defId];
    const tl = (d?.faces?.[0]?.typeLine ?? d?.typeLine ?? '').split(' — ')[0];
    return /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(tl) && !/\b(Instant|Sorcery)\b/.test(tl);
  }
}

/**
 * One engine step. Returns the events to apply as one undoable step (the last is the `rules`
 * event with the engine's new state), or an error and no events.
 */
export function rulesStep(table: TableState, action: RulesAction, behaviourOf: BehaviourOf): RulesStepResult {
  if (action.kind === 'stop') return { events: [{ type: 'rules', seat: table.activeSeat, state: null }] };
  const current = snapshotOf(table);
  if (current?.stuck) {
    if (action.kind === 'resume' || action.kind === 'start') {
      const { stuck: _s, ...rest } = current;
      void _s;
      return { events: [{ type: 'rules', seat: action.kind === 'resume' ? action.seat : table.activeSeat, state: { ...rest, recent: [] } as unknown as NonNullable<TableState['rules']> }] };
    }
    // Moves by hand happen as they are; the engine doesn't follow them while it's stuck.
    if (action.kind === 'manual') return { events: action.events };
    return { events: [], error: stuckWords(current.stuck.what) };
  }
  if (action.kind === 'resume') return { events: [], error: 'The rules engine is running' };
  // Everyone is out (a solo game you lost): nothing for the engine to do; moves by hand still go.
  if (current && table.players.length && table.players.every((p) => p.lost) && action.kind !== 'manual' && action.kind !== 'start') return { events: [], error: 'The game is over' };
  if (action.kind === 'cancel') {
    const p = current?.pending;
    // A question asked while something resolves (or in combat) can't be dropped on its own: skipping
    // it pauses the engine, and the players carry on by hand.
    if (current && p && p.kind !== 'replay') return stuckStep(table, current, action, `the question "${p.text}"`);
    if (!current || p?.kind !== 'replay') return { events: [], error: 'Nothing to cancel' };
    const { pending: _p, ...rest } = current;
    void _p;
    const snap: RulesSnapshot = { ...rest, private: {}, ...(p.under ? { pending: p.under } : {}) };
    const raw = p.action.kind === 'manual' ? p.action.events : [];
    return { events: [...raw, { type: 'rules', seat: action.seat, state: snap as unknown as NonNullable<TableState['rules']> }] };
  }
  // The answer to a choice asked mid-action: replay that action with the answer.
  if (action.kind === 'answer' && current?.pending?.kind === 'replay') {
    const p = current.pending;
    if (p.seat !== action.seat) return { events: [], error: 'That question is for another player' };
    const { pending: _asked, ...rest } = current;
    void _asked;
    const under: RulesSnapshot = { ...rest, private: {}, ...(p.under ? { pending: p.under } : {}) };
    return runStep({ ...table, rules: under as unknown as NonNullable<TableState['rules']> }, p.action, behaviourOf, [...p.answers, action.answer], current);
  }
  // While a player is being asked mid-action, only answers, hand moves, stack fixes and stop go through.
  if ((current?.pending?.kind === 'replay' || current?.pending?.kind === 'combat') && !['manual', 'fix', 'start', 'answer'].includes(action.kind)) return { events: [], error: 'Answer the question first' };
  return runStep(table, action, behaviourOf, [], current);
}

function runStep(table: TableState, action: RulesAction, behaviourOf: BehaviourOf, answers: Answer[], asked: RulesSnapshot | null): RulesStepResult {
  if (action.kind === 'stop') return { events: [{ type: 'rules', seat: table.activeSeat, state: null }] };
  const prior = action.kind === 'start' ? startSnapshot(table) : snapshotOf(table);
  if (!prior) return { events: [], error: 'The rules engine is off at this table' };
  const live = new Live(table, prior, behaviourOf, [...answers]);
  const lead: TableEvent[] = [];
  try {
    const { events } = withBudget(() => recording(() => {
      switch (action.kind) {
        case 'start':
          // The engine takes over in the current turn's first main phase.
          if (live.table.phase === 'playing' && live.table.step === undefined) {
            // 103.8c: in a multiplayer game nobody skips the draw of their first turn (103.8a: two players, the first does).
            const firstDraw = live.table.turn <= 1 && live.table.players.filter((p) => !p.lost).length > 2;
            const evs: TableEvent[] = [
              ...(firstDraw ? [{ type: 'step', seat: live.table.activeSeat, step: 'draw' } as TableEvent, { type: 'draw', seat: live.table.activeSeat, count: 1 } as TableEvent] : []),
              { type: 'step', seat: live.table.activeSeat, step: 'main1' },
            ];
            for (const e of evs) { live.table = apply(live.table, e); lead.push(e); }
          }
          break;
        case 'manual': {
          if (prior.pending) live.snap.pending = prior.pending;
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
          } else live.settleManual(action.events);
          break;
        }
        case 'cast': live.cast(action.seat, action.iid, action.targets, action.info, action.modes, false, action.pay); break;
        case 'activate': live.activate(action.seat, action.iid, action.index, action.face, action.targets, false, action.pay, action.x, action.color); break;
        case 'pass': live.pass(action.seat); live.skipIdle(); break;
        case 'resolve_all': {
          // At a table every player gets priority for each item (117.3d): solo only.
          if (live.table.players.length > 1) throw new Error('Resolve all is for a solo table: everyone gets priority for each item');
          for (let guard = 0; guard < 5000 && live.stack.items.length && !live.snap.pending && live.stack.priority === action.seat; guard++) {
            tick('resolving the whole stack');
            live.pass(action.seat);
          }
          live.skipIdle();
          break;
        }
        case 'answer':
          live.snap.pending = prior.pending;
          live.answer(action.seat, action.answer);
          live.skipIdle();
          break;
        case 'advance': live.advance(action.seat, action.until, { attackers: action.attackers, blockers: action.blockers }); break;
        case 'fix': live.fix(action.event); break;
        case 'play_land': live.playLand(action.seat, action.iid, action.face); break;
        case 'cancel': break;
        case 'activate_many': for (const iid of action.iids) live.activate(action.seat, iid, action.index, action.face); break;
        case 'turn_face_up': live.turnFaceUp(action.seat, action.iid, action.pay); break;
        case 'modify': live.modify(action.seat, action.iids, action.power ?? 0, action.toughness ?? 0, action.keywords ?? [], action.until); break;
        case 'put_ability': live.putAbility(action.seat, action.iid, action.index, action.face, action.text); break;
      }
    }));
    // A note already said recently isn't said again (a static's "check whether it affects …" every step).
    const said = new Set((prior.notes ?? []).slice(-30));
    const warning = (n: string) => /check whether|— check it|can't tell whether|the order best for|the engine doesn't know (this card|part of this card)|when that mana is spent/.test(n);
    const fresh = [...new Set(live.snap.notes)].filter((n) => !(warning(n) && said.has(n)));
    // The stack's history and fixes keep the recent ones only (the board shows the last few): a long
    // turn of triggers otherwise grows the snapshot by hundreds of KB, copied on every step.
    const st = live.snap.stack;
    const stack = st.history.length > MAX_HISTORY || st.fixes.length > MAX_HISTORY ? { ...st, history: st.history.slice(-MAX_HISTORY), fixes: st.fixes.slice(-MAX_HISTORY) } : st;
    const snap: RulesSnapshot = { ...live.snap, stack, notes: [...(prior.notes ?? []), ...fresh].slice(-MAX_NOTES), recent: fresh.slice(-8) };
    // What this step revealed is public now, and only now (701.20).
    const shown = events.flatMap((e) => (e.type === 'reveal' ? [e] : []));
    if (shown.length) snap.revealed = { n: (prior.revealed?.n ?? 0) + 1, seat: shown[shown.length - 1].seat, iids: [...new Set(shown.flatMap((e) => e.iids))] };
    else delete snap.revealed;
    // Keep the private question of a still-pending ask.
    if (!snap.pending) snap.private = {};
    return { events: [...lead, ...events, { type: 'rules', seat: action.kind === 'start' || action.kind === 'manual' ? table.activeSeat : action.seat, state: snap as unknown as NonNullable<TableState['rules']> }] };
  } catch (err) {
    if (err instanceof AskNeeded) {
      // Nothing of the action happens yet: ask, and replay it with the answer (Pending 'replay').
      const q = err.question;
      const base = asked ?? prior;
      const pending: Pending = { kind: 'replay', seat: q.seat, text: q.text, action, answers, ...(prior.pending ? { under: prior.pending } : {}) };
      const { revealed: _shown, ...kept } = base;
      void _shown;
      const snap: RulesSnapshot = { ...kept, pending, private: { [String(q.seat)]: { question: q } } };
      return { events: [{ type: 'rules', seat: q.seat, state: snap as unknown as NonNullable<TableState['rules']> }] };
    }
    if (err instanceof EngineStuck) return stuckStep(table, prior, action, err.what);
    // Scripts: ENGINE_DEBUG=1 prints where a refusal came from (process is absent on the phone and the worker).
    if (typeof process !== 'undefined' && process.env?.ENGINE_DEBUG) console.error((err as Error).stack);
    return { events: [], error: (err as Error).message };
  }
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
 * A step the resolver left to the players reads as an instruction: "<Card>: <what> — do it by hand"
 * (unless it already says so, or is only telling them what the engine did or what to check).
 */
export function asInstruction(note: string): string {
  if (/by hand|check|the engine |if you want|decides|\?$|more than one target|limits on|a different cost/i.test(note)) return note;
  return `${note} — do it by hand`;
}

/** What the phone says when the engine gave up on a step. */
export const stuckWords = (what: string) => `The rules engine got stuck on ${what}: continue by hand`;

/**
 * The engine got stuck (a loop it can't get out of, or a step far too long): nothing of the action
 * happens, the question being asked is dropped, and the engine stops proposing until a player
 * taps "Try the engine again" (`resume`). Moves by hand still go through, as they are.
 */
function stuckStep(table: TableState, prior: RulesSnapshot, action: RulesAction, what: string): RulesStepResult {
  const { pending: _p, revealed: _r, ...rest } = prior;
  void _p; void _r;
  const words = stuckWords(what);
  const snap: RulesSnapshot = { ...rest, private: {}, stuck: { what, action: action.kind }, notes: [...(prior.notes ?? []), words].slice(-MAX_NOTES), recent: [words] };
  return { events: [{ type: 'rules', seat: 'seat' in action ? action.seat : table.activeSeat, state: snap as unknown as NonNullable<TableState['rules']> }] };
}

// Manual moves: applied as they are, then the engine settles what follows.
declare module './live' {}
Live.prototype.settleManual = function settleManual(this: Live, events: TableEvent[]) {
  (this as unknown as { settleWith: (e: TableEvent[], o: []) => void }).settleWith(events, []);
};
interface Live { settleManual(events: TableEvent[]): void }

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
 * draws from the overlay: combat (who attacks whom, damage dealt) and when each turn began are swapped;
 * the rest of the overlay is left as it is.
 */
export function swapSnapshotSeats(snap: RulesSnapshot, a: SeatId, b: SeatId): RulesSnapshot {
  if (a === b) return snap;
  const sw = (s: SeatId) => swapSeat(s, a, b);
  const item = <T extends { controller: SeatId; targets: Record<string, Target[]> }>(i: T): T => ({ ...i, controller: sw(i.controller), targets: swapTargets(i.targets, a, b) });
  const stack = snap.stack;
  const q = (x: { question: Question }) => {
    const qq = { ...x.question, seat: sw(x.question.seat) } as Question;
    return { question: qq.kind === 'choose_objects' ? { ...qq, among: swapPlayerIds(qq.among, a, b) as string[] } : qq };
  };
  return {
    ...snap,
    stack: {
      ...stack,
      items: stack.items.map(item), pendingTriggers: stack.pendingTriggers.map(item),
      history: stack.history.map((h) => ({ ...h, item: item(h.item), by: h.by === 'engine' ? h.by : sw(h.by) })),
      mustOrder: stack.mustOrder.map(sw), priority: stack.priority === null ? null : sw(stack.priority),
      passed: stack.passed.map(sw), activeSeat: sw(stack.activeSeat), seats: stack.seats.map(sw),
    },
    ...(snap.pending ? { pending: { ...snap.pending, seat: sw(snap.pending.seat) } } : {}),
    private: Object.fromEntries(Object.entries(snap.private).map(([k, v]) => [String(sw(Number(k))), q(v)])),
    casts: Object.fromEntries(Object.entries(snap.casts).map(([k, v]) => [String(sw(Number(k))), v])),
    ...(snap.pool ? { pool: Object.fromEntries(Object.entries(snap.pool).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
    ...(snap.revealed ? { revealed: { ...snap.revealed, seat: sw(snap.revealed.seat) } } : {}),
    overlay: swapOverlaySeats(snap.overlay, sw),
  };
}

function swapOverlaySeats(o: RulesOverlay, sw: (s: SeatId) => SeatId): RulesOverlay {
  const to = (t: { seat: SeatId } | { iid: string }) => ('seat' in t ? { seat: sw(t.seat) } : t);
  const combat = (c: CombatState): CombatState => ({
    ...c, attackingSeat: sw(c.attackingSeat), attackers: c.attackers.map((a) => ({ ...a, defender: sw(a.defender) })),
    ...(c.dealt ? { dealt: c.dealt.map((d) => ({ ...d, to: to(d.to) })) } : {}),
  });
  return {
    ...o,
    ...(o.combat ? { combat: combat(o.combat) } : {}),
    ...(o.lastCombat ? { lastCombat: combat(o.lastCombat) } : {}),
    // When each player's turn began (summoning sickness, 302.6), by seat.
    ...(o.turnStarts ? { turnStarts: Object.fromEntries(Object.entries(o.turnStarts).map(([k, v]) => [String(sw(Number(k))), v])) } : {}),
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
    case 'pass': return { ...action, seat: sw(action.seat) };
    case 'answer': return { ...action, seat: sw(action.seat), answer: swapPlayerIds(action.answer, a, b) as Answer };
    case 'advance': return { ...action, seat: sw(action.seat), ...(action.attackers ? { attackers: action.attackers.map((x) => ({ ...x, defender: sw(x.defender) })) } : {}) };
    case 'fix': return { ...action, seat: sw(action.seat), event: { ...action.event, ...('seat' in action.event ? { seat: sw(action.event.seat) } : {}) } as StackEvent };
    case 'play_land': case 'cancel': case 'put_ability': case 'activate_many': case 'resume': case 'resolve_all': case 'turn_face_up': case 'modify': return { ...action, seat: sw(action.seat) };
  }
}

/** "X can't be 0" in the card's words (Lair of the Hydra, Stonecoil Serpent's kin). */
export function xCantBeZero(def: { oracleText?: string | null; faces?: { oracleText?: string | null }[] | null } | undefined): boolean {
  return /\bX can(?:'|’)t be 0\b/i.test([def?.oracleText ?? '', ...(def?.faces ?? []).map((f) => f.oracleText ?? '')].join('\n'));
}
