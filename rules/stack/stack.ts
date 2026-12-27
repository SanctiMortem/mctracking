/**
 * The stack and priority (docs/STACK_DESIGN.md).
 *
 * Event-sourced like `game/`: `applyStack(state, event)` is the only way the
 * stack changes, so every action — including every FIX a player makes — is
 * an event in the log: visible to everyone, attributable, and undoable by
 * replaying without it.
 *
 * Rules implemented (Comprehensive Rules 2026-11-06):
 *   117.3b  after a spell or ability resolves, the active player gets priority
 *   117.3c  after casting / activating, the same player gets priority again
 *   117.3d  passing gives priority to the next player in turn order
 *   117.4 / 405.5  all players pass in succession → the top item resolves;
 *           with an empty stack the step ends
 *   603.3b  simultaneous triggers go on the stack in APNAP order, each player
 *           ordering their own (so the last non-active player's end up on top)
 *   608.2b  targets are re-checked on resolution (rules/stack/resolve.ts)
 *
 * Mana abilities never use the stack (605.3); callers apply them directly.
 */
import { keptDivision } from './division';
import type { Condition, CopyExceptions } from '../behaviour/types';
import type { CastInfo, SeatId, TableState } from '@/game/types';
import type { Effect } from '../behaviour/types';
import { tick } from '../engine/budget';
import { mergeCopyExceptions } from '../engine/copyExceptions';

export type StackItemKind = 'spell' | 'activated' | 'triggered' | 'manual';

/** A chosen target: a card on the table, a player seat, or another item on the stack (for counterspells). */
export type Target = { iid: string; /** 400.7: the object left the zone it was targeted in: an illegal target from then on, even if the card comes back. */ gone?: true } | { seat: SeatId } | { stackId: string };

const targetKey = (t: Target) => ('seat' in t ? `p${t.seat}` : 'iid' in t ? t.iid : t.stackId);

/** The targets in `chosen` that are new to an item that already had `had` (each once): what just became its target (603.2c, 702.21a). */
export function newTargets(chosen: Target[], had: Record<string, Target[]> = {}): Target[] {
  const known = new Set(Object.values(had).flat().filter((t) => !('iid' in t && t.gone)).map(targetKey));
  return chosen.filter((t) => { const k = targetKey(t); if (known.has(k)) return false; known.add(k); return true; });
}

export interface StackItem {
  id: string;
  kind: StackItemKind;
  controller: SeatId;
  /** The card it comes from. `iid` null for a manual item with no card. */
  source: { iid: string | null; oracleId: string | null; name: string };
  /** Which ability of the card's behaviour record, when it came from one. */
  ability: { face: number; index: number } | null;
  /** What it will do. Copied from the behaviour record when created; a fix can replace it. */
  effects: Effect[];
  /** Chosen targets per slot (see `targetSlots`). */
  targets: Record<string, Target[]>;
  /** 601.2d: how its damage or counters are divided among those targets, announced with them: one number per target, by slot (rules/stack/division.ts). */
  division?: Record<string, number[]>;
  /** One line for the stack list: "Lightning Bolt → Ana's Birds of Paradise". */
  text: string;
  /** 'engine' = the rules engine put it here; 'player' = a player did by hand. */
  origin: 'engine' | 'player';
  /** True once any fix touched it, so the list can mark it. */
  edited: boolean;
  /** For triggers: what set it off ("that player", "that creature", "that much"). */
  context?: TriggerContext;
  /** Intervening "if" of a trigger, checked again on resolution (603.4). */
  condition?: Condition;
  /** What the engine couldn't check about it, for the stack list. */
  caveats?: string[];
  /** "You may …" trigger: its controller chooses on resolution (603.5). */
  optional?: boolean;
  /** For a spell: how it was cast (X, kicker, from where, for free, mana spent). */
  cast?: CastInfo;
  /** A modal spell or ability: the modes chosen as it was put on the stack (700.2a), by number, in the card's order. */
  modes?: number[];
  /** Where in `effects` the second and later chosen modes (or the other half of a fused card) begin: each is an event of its own (603.2c, 608.2c). */
  modeStarts?: number[];
  /**
   * A copy of a spell (707.10): it wasn't cast, it isn't the card. As it resolves the card stays put;
   * a copy of a permanent spell becomes a token (707.10f).
   */
  copy?: boolean;
  /** For a copy: how it differs from the spell it copies ("except it isn't legendary", 707.10): the token a copy of a permanent spell becomes has these. */
  copyExceptions?: import('../behaviour/types').CopyExceptions;
  /** An ability whose source permanent transformed while this was on the stack (701.27g): it won't transform it again. */
  sourceTransformed?: boolean;
  /**
   * A ninjutsu ability (702.49a): its costs (the returned attacker) are paid; as it resolves the card, if it is still in
   * that zone, enters tapped and attacking what the returned creature attacked (702.49c). The card stays revealed while
   * this is on the stack (702.49b): every phone sees it. The engine's word only (a phone can't set it).
   */
  ninjutsu?: { from: 'hand' | 'command'; defender: SeatId; planeswalker?: string; returned: string };
}

/** The context with `returned` set when the object that left is back on the battlefield on this table (400.7, 608.2h). (One a cost chose hasn't left while the context still names it.) */
export function withReturned<C extends TriggerContext | undefined>(table: TableState, context: C): C {
  const iid = context?.lki && !context.costChosen ? context.iid : undefined;
  return iid && table.players.some((p) => p.zones.battlefield.includes(iid)) ? ({ ...context, returned: iid } as C) : context;
}

/** The event a triggered ability is about (603.2): the player, object and number it refers back to. */
export interface TriggerContext {
  player?: SeatId;
  /** "Becomes blocked": the defending player (the blockers' controller), where `player` is the attacker's controller. */
  defender?: SeatId;
  /** A spell on the stack the trigger is about (storm: "copy it"). */
  stackId?: string;
  /** For a "whenever … casts a spell" trigger: the card of that spell ("copy that spell" finds it on the stack by this). */
  castIid?: string;
  /** Several objects ("sacrifice them"): a delayed trigger about the tokens it made. */
  iids?: string[];
  /** The object involved; for a death, the card now in the graveyard. */
  iid?: string;
  amount?: number;
  /**
   * The object as it last was on the battlefield (608.2h, last known information): "draw cards equal
   * to the sacrificed creature's power" reads this once the creature is gone.
   */
  lki?: { power?: number; toughness?: number; /** It had none (208.3): 0 as a number, and no "with power …". */ noPt?: true; manaValue?: number; /** Its keywords as it left (deathtouch, lifelink of a "when this dies, it deals damage", 702.2, 702.15b). */ keywords?: string[]; /** The counters it had ("if it had one or more +1/+1 counters on it"). */ counters?: Record<string, number>; /** Whether it was attacking / blocking as it left (603.10a: "if it was attacking"). */ attacking?: boolean; blocking?: boolean; /** It was a token (a token that left the battlefield is gone from the table, 704.5d / 111.7: "if it's not a token" asks what it was). */ isToken?: boolean; /** What it was, for "if it was a Hamster" (608.2h). */ typeLine?: string; colors?: string[] };
  /**
   * The object that left (`lki`) is back on the battlefield, by its card id: it returned before this resolves (or as it
   * left), as a new object (400.7). What this ability asks about it is still answered by `lki` (608.2h).
   */
  returned?: string;
  /** A spell's own cost chose this object ("choose a creature you control"): if it leaves the battlefield, `iid` goes and `lki` keeps it as it last was (608.2h, 400.7). */
  costChosen?: boolean;
  /** The one card a spell's own cost discarded ("if the discarded card wasn't a land card"), as it was; it is public (701.9). */
  paidCard?: import('../engine/objects').ObjInfo;
  /** For a "one or more" batch: each object's last known information, by the iid in `iids` (608.2h: "the total power of those creatures"). */
  lkis?: Record<string, NonNullable<TriggerContext['lki']>>;
  /**
   * 113.7a: the ability's own source as it last was on the battlefield, once it left while the ability was on the stack.
   * Set, the source is gone for good: a permanent back on the battlefield with its id is a new object (400.7).
   */
  srcLki?: { power?: number; toughness?: number; noPt?: true; counters?: Record<string, number>; keywords?: string[]; /** Its colours and types, for the damage it still deals. */ colors?: string[]; typeLine?: string; /** How it was cast ("if you cast it", its X): what enters with its id later was cast its own way or not at all (400.7d). */ cast?: CastInfo; /** What it was attached to ("equipped creature", 608.2h). */ host?: string };
  /** When that was (400.7): "this" isn't the card that came back, and what the old object did ends there. */
  srcLeft?: import('../state/delayed').SourceLeft;
  /** Objects it is about that left the graveyard since it triggered: the card is a new object now, and "it" no longer finds it (603.6, 400.7). */
  gone?: string[];
  /** Permanents it is about that left the battlefield while it waited: one there with that id again is a new object (400.7, 603.7c). */
  left?: string[];
  /** The cards its source had exiled when it left the battlefield (607.2a): "return the exiled card". */
  exiledWith?: string[];
  /** The die result rolled just before this "when you do" ability triggered (706, 603.12): "X is the result". */
  die?: number;
  /** A "when you do" trigger (603.12): "it" right after its own targeted effect is that target. */
  reflexive?: boolean;
  /** On a delayed trigger: the player the effect that made it was about ("its controller may draw … at the beginning of the next turn's upkeep"). */
  aboutPlayer?: SeatId;
  /** The X paid for the cycling ability that triggered this (107.3e, 702.29c): "when you cycle this card, create X …". */
  x?: number;
  /** On a spell's own cast trigger: how the spell was cast ("if it was kicked", 702.33d: known, never asked). */
  cast?: CastInfo;
  /** On a cast trigger: the spell as it was cast ("if that spell is a …", 608.2h: still known once the spell has left the stack). */
  spell?: import('../engine/objects').ObjInfo;
}

export type Outcome = 'resolved' | 'fizzled' | 'countered' | 'removed';

export interface StackState {
  /** Bottom → top. The last item resolves first. */
  items: StackItem[];
  /** Triggered abilities waiting to go on the stack, until their controllers order them (603.3b). */
  pendingTriggers: StackItem[];
  /** Seats that must still order their pending triggers. */
  mustOrder: SeatId[];
  /** Who has priority now; null while triggers wait to be ordered. */
  priority: SeatId | null;
  /**
   * 117.3c, 116.3: the player who cast a spell, activated an ability or took a special action since the
   * last pass or resolution: they receive priority afterwards, also once the triggers it caused are on the stack.
   */
  actor?: SeatId;
  /** Seats that passed since the last action; all live seats → resolve or end step. */
  passed: SeatId[];
  activeSeat: SeatId;
  /** Seats still in the game, in turn order. */
  seats: SeatId[];
  /** Left the stack: resolved, fizzled, countered or removed, newest last. */
  history: { item: StackItem; outcome: Outcome; by: SeatId | 'engine'; reason?: string; /** Countered: the name of the spell or ability that countered it. */ with?: string }[];
  /** Set when all players passed with an empty stack: the caller moves to the next step. */
  stepEnded: boolean;
  nextId: number;
  seq: number;
  /** Every fix, for the game log. */
  fixes: { seq: number; by: SeatId; what: string }[];
}

export type StackEvent =
  /** A player casts a spell or activates an ability (or adds something by hand). */
  | { type: 'push'; seat: SeatId; item: NewItem; /** Cast while a spell or ability resolves (608.2g): no priority is needed, and the active player has it afterwards (117.3b). */ during?: boolean; /** With `during`: where in the stack it goes (below the triggers this resolution already put there, 603.3b). */ at?: number }
  /** Abilities triggered at the same time (from the engine or added by hand). */
  | { type: 'trigger'; items: NewItem[] }
  /** A player orders their own pending triggers: first id goes on the stack first (lowest). */
  | { type: 'order_triggers'; seat: SeatId; ids: string[] }
  | { type: 'pass'; seat: SeatId }
  /**
   * A player took a special action (116.2: played a land, turned a permanent face up, unlocked a door, foretold,
   * suspended, plotted). It is an action (117.4: passes before it aren't "in succession"), and the player
   * receives priority afterwards (116.3), also once the triggers it caused are on the stack.
   */
  | { type: 'special_action'; seat: SeatId }
  /** The top item left the stack. The caller computed its table events (rules/stack/resolve.ts). */
  | { type: 'resolve'; id: string; outcome: 'resolved' | 'fizzled'; /** It isn't on top any more (something was put above it by hand while it was resolving). */ mid?: true; /** Fizzled: why, in words ("no legal targets, 608.2b"). */ reason?: string }
  /** Countered by a spell or ability (counter_spell effect). */
  /**
   * `exiled`: the spell was removed from the stack by the effect itself, not countered ("exile target spell": works on
   * one that can't be countered); the effect moves its card. `reason`: where it went when not exile ("returned to its
   * owner's hand").
   */
  | { type: 'counter'; id: string; by: SeatId; exiled?: boolean; reason?: string; /** The name of the spell or ability that countered or exiled it. */ with?: string }
  // ── Fixes: any seat may make them; each is logged with who and why ──
  | { type: 'fix_remove'; seat: SeatId; id: string; reason: string; /** The game removes it (603.3d, 724), nobody fixed anything: who has priority doesn't change by it. */ own?: true }
  | { type: 'fix_move'; seat: SeatId; id: string; /** New index, 0 = bottom. */ to: number; reason: string }
  | { type: 'fix_targets'; seat: SeatId; id: string; targets: Record<string, Target[]>; reason: string; /** The game chose them (casting, a trigger, a copy), nobody corrected it: not shown as edited. */ own?: true }
  /** 601.2d: the division of its damage or counters among its targets, as announced. */
  | { type: 'divide'; id: string; division: Record<string, number[]> }
  | { type: 'fix_effects'; seat: SeatId; id: string; effects: Effect[]; text?: string; reason: string }
  | { type: 'fix_controller'; seat: SeatId; id: string; controller: SeatId; reason: string }
  /** Add a forgotten trigger (or anything) at a position; default on top. */
  | { type: 'fix_add'; seat: SeatId; item: NewItem; at?: number; reason: string }
  /** Give priority to a seat (e.g. "wait, I wanted to respond"). */
  | { type: 'fix_priority'; seat: SeatId; to: SeatId; reason: string }
  /** The step changed: clear passes, active player gets priority (117.3a). */
  | { type: 'new_step'; activeSeat: SeatId; seats?: SeatId[] }
  /** A player lost or conceded (800.4a): their spells and abilities leave the stack, they stop getting priority. */
  /** A permanent transformed (701.27g): its abilities already on the stack won't transform it again. */
  | { type: 'transformed'; iid: string }
  | { type: 'player_left'; seat: SeatId; /** The cards that player owns: a spell that is one of them leaves the stack too, whoever cast it. */ owned?: string[] }
  /** These objects left the zone they were in (400.7): items that target them keep the target, marked as gone (608.2b). */
  | { type: 'targets_left'; iids: string[]; /** The ones that left a graveyard: a trigger about one no longer finds that card (603.6, 400.7). */ fromYard?: string[] }
  /**
   * Copy a spell or ability onto the stack (707.10): `times` copies of the item with `id` (still on the
   * stack) or of `item` (the one resolving), controlled by `by`, with the same targets. Copies aren't cast.
   */
  | { type: 'copy'; id?: string; item?: StackItem; times: number; by: SeatId; /** "Copy it, except …": what the copies differ in. */ exceptions?: import('../behaviour/types').CopyExceptions };

export type NewItem = Omit<StackItem, 'id' | 'edited'> & { edited?: boolean };

export class StackError extends Error {}

export function emptyStack(activeSeat: SeatId, seats: SeatId[]): StackState {
  return {
    items: [], pendingTriggers: [], mustOrder: [], priority: activeSeat, passed: [], activeSeat, seats: [...seats],
    history: [], stepEnded: false, nextId: 1, seq: 0, fixes: [],
  };
}

/**
 * What a triggered ability on the stack, or waiting to go there, remembers once these objects changed zones
 * (`fromYard`: those that left a graveyard). The same context when none of it is about them.
 */
export function contextLeft(was: TriggerContext | undefined, source: string | null, iids: string[], fromYard: string[] = []): TriggerContext | undefined {
  let context = was;
  // 400.7, 603.7c: a permanent the ability is about left the battlefield while it waited: one that comes back is another object.
  const left = [context?.iid, ...(context?.iids ?? [])].filter((x): x is string => !!x && iids.includes(x) && !fromYard.includes(x) && !context?.left?.includes(x));
  if (left.length) context = { ...context, left: [...(context?.left ?? []), ...new Set(left)] };
  const gone = [source, context?.iid, ...(context?.iids ?? [])].filter((x): x is string => !!x && fromYard.includes(x) && !context?.gone?.includes(x));
  return gone.length ? { ...context, gone: [...(context?.gone ?? []), ...new Set(gone)] } : context;
}

/** Seats in APNAP order: the active player, then the others in turn order (101.4). */
export function apnap(s: Pick<StackState, 'activeSeat' | 'seats'>): SeatId[] {
  let i = s.seats.indexOf(s.activeSeat);
  // 800.4j: the active player left the game: the order starts with the next player in turn order.
  if (i < 0) i = s.seats.findIndex((x) => x > s.activeSeat);
  return i < 0 ? [...s.seats] : [...s.seats.slice(i), ...s.seats.slice(0, i)];
}

/**
 * Who gets priority when the rules say "the active player" (117.3a-b). 800.4j: when the active player
 * has left the game, the next player in turn order gets it instead.
 */
function activePriority(s: Pick<StackState, 'activeSeat' | 'seats'>): SeatId {
  return s.seats.includes(s.activeSeat) || !s.seats.length ? s.activeSeat : apnap(s)[0];
}

function nextSeat(s: StackState, seat: SeatId): SeatId {
  const order = s.seats;
  const i = order.indexOf(seat);
  return order[(i + 1) % order.length];
}

export function topItem(s: StackState): StackItem | null {
  return s.items[s.items.length - 1] ?? null;
}

/** True when every live seat passed in succession: the top item should resolve now. */
export function shouldResolve(s: StackState): boolean {
  return s.items.length > 0 && s.priority !== null && s.seats.every((x) => s.passed.includes(x));
}

function find(s: StackState, id: string): number {
  const i = s.items.findIndex((x) => x.id === id);
  if (i < 0) throw new StackError(`No stack item ${id}`);
  return i;
}

function mint(s: StackState, n: NewItem): StackItem {
  return { ...n, id: `s${s.nextId++}`, edited: n.edited ?? false };
}

/**
 * Put pending triggers on the stack once nobody has an order left to choose:
 * APNAP — the active player's first, so a non-active player's end up on top (603.3b).
 */
function flushTriggers(s: StackState) {
  if (s.mustOrder.length || !s.pendingTriggers.length) return;
  for (const seat of apnap(s)) {
    s.items.push(...s.pendingTriggers.filter((t) => t.controller === seat));
  }
  // Triggers controlled by a seat no longer in the game are dropped (800.4a).
  s.pendingTriggers = [];
  s.priority = s.actor !== undefined && s.seats.includes(s.actor) ? s.actor : activePriority(s);
  s.passed = [];
}

function fixed(s: StackState, seat: SeatId, what: string) {
  s.fixes.push({ seq: s.seq, by: seat, what });
  // A fix is an action: everyone gets a new chance to respond, starting with the fixer (117.3c by analogy).
  s.passed = [];
  if (s.priority !== null) s.priority = s.actor !== undefined && s.seats.includes(s.actor) ? s.actor : seat;
}

export function applyStack(state: StackState, event: StackEvent): StackState {
  const s: StackState = {
    ...state,
    items: [...state.items],
    pendingTriggers: [...state.pendingTriggers],
    mustOrder: [...state.mustOrder],
    passed: [...state.passed],
    seats: [...state.seats],
    history: [...state.history],
    fixes: [...state.fixes],
    seq: state.seq + 1,
    stepEnded: false,
  };
  const edit = (id: string, patch: Partial<StackItem>) => {
    const i = find(s, id);
    s.items[i] = { ...s.items[i], ...patch, edited: true };
    return s.items[i];
  };

  switch (event.type) {
    case 'push': {
      if (!event.during && s.priority !== event.seat) throw new StackError('Only the player with priority can cast or activate');
      if (event.during && event.at !== undefined && event.at >= 0 && event.at < s.items.length) s.items.splice(event.at, 0, mint(s, event.item));
      else s.items.push(mint(s, event.item));
      s.priority = event.during ? s.activeSeat : event.seat; // 117.3c; 117.3b after a resolution
      if (!event.during) s.actor = event.seat;
      s.passed = [];
      break;
    }
    case 'trigger': {
      const items = event.items.filter((t) => s.seats.includes(t.controller)).map((t) => mint(s, t));
      s.pendingTriggers.push(...items);
      // A player with two or more pending triggers chooses their order.
      const counts = new Map<SeatId, number>();
      for (const t of s.pendingTriggers) counts.set(t.controller, (counts.get(t.controller) ?? 0) + 1);
      s.mustOrder = apnap(s).filter((seat) => (counts.get(seat) ?? 0) > 1);
      if (s.mustOrder.length) s.priority = null;
      flushTriggers(s);
      break;
    }
    case 'order_triggers': {
      const mine = s.pendingTriggers.filter((t) => t.controller === event.seat);
      if (!s.mustOrder.includes(event.seat)) throw new StackError('No triggers to order for this seat');
      if (mine.length !== event.ids.length || !mine.every((t) => event.ids.includes(t.id))) {
        throw new StackError('Order every one of your pending triggers exactly once');
      }
      const others = s.pendingTriggers.filter((t) => t.controller !== event.seat);
      s.pendingTriggers = [...others, ...event.ids.map((id) => mine.find((t) => t.id === id)!)];
      s.mustOrder = s.mustOrder.filter((x) => x !== event.seat);
      flushTriggers(s);
      break;
    }
    case 'pass': {
      if (s.priority !== event.seat) throw new StackError('Only the player with priority can pass');
      delete s.actor;
      if (!s.passed.includes(event.seat)) s.passed.push(event.seat);
      if (s.seats.every((x) => s.passed.includes(x))) {
        if (s.items.length === 0) {
          s.stepEnded = true; // 117.4: the step ends
          s.priority = null;
        }
        // Otherwise the caller resolves the top item (shouldResolve) and sends 'resolve'.
      } else {
        s.priority = nextSeat(s, event.seat); // 117.3d
      }
      break;
    }
    case 'special_action': {
      // Only with priority (116.2); without it (never from the table) nothing changes.
      if (s.priority !== event.seat) break;
      s.actor = event.seat;
      s.passed = [];
      break;
    }
    case 'resolve': {
      const at = s.items.findIndex((i) => i.id === event.id);
      // (`mid`: it was already resolving when something was put above it by hand; it finishes, 608.2.)
      if (at < 0 || (!event.mid && at !== s.items.length - 1)) throw new StackError('Only the top of the stack resolves');
      const [top] = s.items.splice(at, 1);
      s.history.push({ item: top, outcome: event.outcome, by: 'engine', ...(event.reason ? { reason: event.reason } : {}) });
      s.priority = activePriority(s); // 117.3b
      delete s.actor;
      s.passed = [];
      break;
    }
    case 'counter': {
      const i = find(s, event.id);
      const [item] = s.items.splice(i, 1);
      const w = event.with ? { with: event.with } : {};
      s.history.push(event.exiled ? { item, outcome: 'removed', by: event.by, reason: event.reason ?? 'exiled', ...w } : { item, outcome: 'countered', by: event.by, ...w });
      break;
    }
    case 'fix_remove': {
      const i = find(s, event.id);
      const [item] = s.items.splice(i, 1);
      s.history.push({ item, outcome: 'removed', by: event.seat, reason: event.reason });
      // (603.3d, 117.3b: a trigger without a legal target never was on the stack: whoever had priority has it.)
      if (event.own) s.fixes.push({ seq: s.seq, by: event.seat, what: `removed "${item.text}": ${event.reason}` });
      else fixed(s, event.seat, `removed "${item.text}": ${event.reason}`);
      break;
    }
    case 'fix_move': {
      const i = find(s, event.id);
      const [item] = s.items.splice(i, 1);
      const to = Math.max(0, Math.min(event.to, s.items.length));
      s.items.splice(to, 0, { ...item, edited: true });
      fixed(s, event.seat, `moved "${item.text}" to position ${to + 1} from the bottom: ${event.reason}`);
      break;
    }
    case 'divide': {
      const i = find(s, event.id);
      s.items[i] = { ...s.items[i], division: { ...(s.items[i].division ?? {}), ...event.division } };
      break;
    }
    case 'fix_targets': {
      const was = s.items[find(s, event.id)];
      const item = edit(event.id, { targets: event.targets, division: keptDivision(was.division, event.targets) });
      if (event.own) item.edited = was.edited;
      if (!item.division) delete item.division;
      // 603.3d, 117.3b: choosing targets as the game asks is part of putting it there; who has priority doesn't change by it.
      if (event.own) s.fixes.push({ seq: s.seq, by: event.seat, what: `changed targets of "${item.text}": ${event.reason}` });
      else fixed(s, event.seat, `changed targets of "${item.text}": ${event.reason}`);
      break;
    }
    case 'fix_effects': {
      const item = edit(event.id, { effects: event.effects, ...(event.text ? { text: event.text } : {}) });
      fixed(s, event.seat, `changed what "${item.text}" does: ${event.reason}`);
      break;
    }
    case 'fix_controller': {
      if (!s.seats.includes(event.controller)) throw new StackError('That seat is not in the game');
      const item = edit(event.id, { controller: event.controller });
      fixed(s, event.seat, `gave "${item.text}" to seat ${event.controller}: ${event.reason}`);
      break;
    }
    case 'fix_add': {
      const item = { ...mint(s, event.item), edited: true };
      const at = event.at === undefined ? s.items.length : Math.max(0, Math.min(event.at, s.items.length));
      s.items.splice(at, 0, item);
      fixed(s, event.seat, `added "${item.text}": ${event.reason}`);
      break;
    }
    case 'fix_priority': {
      if (!s.seats.includes(event.to)) throw new StackError('That seat is not in the game');
      s.fixes.push({ seq: s.seq, by: event.seat, what: `gave priority to seat ${event.to}: ${event.reason}` });
      s.priority = event.to;
      s.passed = [];
      break;
    }
    case 'new_step': {
      if (s.items.length) throw new StackError('The stack must be empty to change step');
      s.activeSeat = event.activeSeat;
      if (event.seats) s.seats = [...event.seats];
      s.priority = activePriority(s); // 117.3a
      delete s.actor;
      s.passed = [];
      break;
    }
    case 'copy': {
      const original = event.item ?? (event.id ? s.items.find((x) => x.id === event.id) : undefined);
      if (!original) throw new StackError('Nothing to copy');
      for (let k = 0; k < event.times; k++) {
        tick('copying a spell');
        s.items.push(mint(s, {
          ...original, controller: event.by, origin: 'engine', edited: false,
          text: `${original.text} (copy)`, source: { ...original.source },
          // 707.10: the copy keeps the decisions made for the original (X, which half, kicked); it wasn't cast.
          cast: original.kind === 'spell' && original.cast ? { ...(original.cast.x !== undefined ? { x: original.cast.x } : {}), ...(original.cast.half !== undefined ? { half: original.cast.half } : {}), ...(original.cast.face !== undefined ? { face: original.cast.face } : {}), ...(original.cast.kicked !== undefined ? { kicked: original.cast.kicked } : {}) } : undefined,
          ...(original.kind === 'spell' ? { copy: true } : {}),
          ...(original.kind === 'spell' && (event.exceptions || original.copyExceptions) ? { copyExceptions: mergeCopyExceptions(original.copyExceptions, event.exceptions) } : {}),
        }));
      }
      s.passed = [];
      if (s.priority !== null) s.priority = activePriority(s);
      break;
    }
    case 'transformed': {
      s.items = s.items.map((x) => (x.kind !== 'spell' && x.source.iid === event.iid && !x.sourceTransformed ? { ...x, sourceTransformed: true } : x));
      break;
    }
    case 'player_left': {
      if (!s.seats.includes(event.seat)) break;
      const after = nextSeat(s, event.seat);
      s.seats = s.seats.filter((x) => x !== event.seat);
      const theirs = (x: StackItem) => x.controller === event.seat || (x.kind === 'spell' && !x.copy && !!x.source.iid && !!event.owned?.includes(x.source.iid));
      for (const it of s.items.filter(theirs)) s.history.push({ item: it, outcome: 'removed', by: 'engine', reason: it.controller === event.seat ? 'its controller left the game (800.4a)' : 'its owner left the game (800.4a)' });
      s.items = s.items.filter((x) => !theirs(x));
      s.pendingTriggers = s.pendingTriggers.filter((x) => x.controller !== event.seat);
      s.mustOrder = s.mustOrder.filter((x) => x !== event.seat);
      s.passed = [];
      if (s.priority === event.seat) s.priority = s.seats.length ? after : null;
      flushTriggers(s);
      // Everyone had passed with an empty stack (the next step was being set up, e.g. blockers asked): still so.
      if (state.stepEnded && !s.items.length && !s.pendingTriggers.length) s.stepEnded = true;
      break;
    }
    case 'targets_left': {
      const mark = <T extends { targets: Record<string, Target[]> }>(it: T): T => (Object.values(it.targets).flat().some((t) => 'iid' in t && !t.gone && event.iids.includes(t.iid))
        ? { ...it, targets: Object.fromEntries(Object.entries(it.targets).map(([k, ts]) => [k, ts.map((t) => ('iid' in t && event.iids.includes(t.iid) ? { ...t, gone: true as const } : t))])) } : it);
      const about = (it: StackItem): StackItem => {
        if (it.kind !== 'triggered') return it;
        const context = contextLeft(it.context, it.source.iid, event.iids, event.fromYard);
        return context === it.context ? it : { ...it, context };
      };
      s.items = s.items.map(mark).map(about);
      s.pendingTriggers = s.pendingTriggers.map(mark).map(about);
      break;
    }
    default: {
      const never: never = event;
      throw new StackError(`Unknown stack event ${(never as { type: string }).type}`);
    }
  }
  return s;
}

export function replayStack(initial: StackState, events: StackEvent[]): StackState {
  return events.reduce(applyStack, initial);
}
