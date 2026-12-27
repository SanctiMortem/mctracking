/**
 * What the rules engine tracks next to the table, without touching game/:
 * damage marked on permanents (120.3e, removed at cleanup 514.2) and power/
 * toughness changes with a duration (613.4c). `game/core` keeps zones, counters,
 * tapping and life; this keeps the rest, event-sourced the same way.
 *
 * A permanent that leaves the battlefield is a new object (400.7), so its
 * entries are dropped by `pruneOverlay` after each table change.
 */
import type { CardDef, CardInstance, CastInfo, SeatId, TableState } from '@/game/types';
import type { CopyExceptions, Duration, Effect, TriggerEvent } from '../behaviour/types';
import type { TurnMemory } from '../stack/triggers';
import { isSpent, lastLeft, type SourceLeft } from './delayed';
import { phasesToCome, withoutCombat, withPhases, type ExtraPhase } from './phases';

export interface Pump {
  iid: string;
  power: number;
  toughness: number;
  until: Duration;
  /** Who controlled the effect, for "until your next turn" (611.2b). */
  by?: SeatId;
  /** Turn it was made, for "until the end of your next turn". */
  turn?: number;
  /** Event number that made it, so "last applied" order is kept (613.7). */
  seq: number;
  /** The card whose spell or ability made it, by name (for the power/toughness breakdown). */
  source?: string;
}

export interface RulesOverlay {
  /** 606.3: loyalty abilities activated this turn, per planeswalker (`entered`: which time it's been on the battlefield). */
  loyaltyUsed?: Record<string, { turn: number; n: number; entered: number }>;
  /**
   * "Choose one that hasn't been chosen this turn" (Galadriel, Light of Valinor): the modes of each ability of a
   * permanent chosen this turn, by permanent, then `face:index`; `words` are the modes as shown. Kept for that
   * permanent only (`entered`: which time it's been on the battlefield): one that left and came back is a new
   * object with no memory of them (400.7). Whoever chose them doesn't matter.
   */
  modesUsed?: Record<string, { turn: number; entered: number; used: Record<string, { modes: number[]; words: string[] }>; /** Of an ability whose modes can each be chosen once, ever: kept past the turn. */ ever?: Record<string, { modes: number[]; words: string[] }> }>;
  /** Damage marked on each permanent this turn. */
  damage: Record<string, number>;
  /** Permanents dealt damage by a source with deathtouch since the last check (704.5h). */
  deathtouch: Record<string, true>;
  pumps: Pump[];
  /** What happened this turn (rules/stack/triggers.ts), for once-each-turn and "this turn" conditions. */
  memory?: TurnMemory;
  /** Hideaway (702.75): the card each permanent exiled face down "underneath" it, by the permanent. */
  hidden?: Record<string, string>;
  /**
   * Cards a permanent's ability exiled (607.2a, linked abilities): exiled card → the permanent, for
   * "the exiled card" / "cards exiled with this". Kept while the card stays in exile; a permanent that
   * enters with that id later is a new object and starts with none (400.7).
   */
  exiledWith?: Record<string, string>;
  /** When each permanent entered the battlefield: turn (summoning sickness, 302.6) and order (timestamps, 613.7). */
  entered?: Record<string, { turn: number; seq: number; /** The event it entered in: equal for permanents that entered together (704.5k's tie). */ at?: number }>;
  /** The current combat (rules/engine/combat.ts). */
  combat?: CombatState | null;
  /** The combat that ended this turn, kept until cleanup so every phone can still see what it dealt. */
  lastCombat?: CombatState | null;
  /** The last combat in which each player was attacked, by seat, until the end of that player's next turn: `lastCombat` goes with the turn's cleanup, often before the attacked player could read it. */
  attackedIn?: Record<string, CombatState>;
  /** 725.2d: an effect ended this combat phase: the game goes straight to the next phase (no end of combat step). */
  combatEnded?: boolean;
  /** An effect ended the turn (725.1): the game goes straight to the cleanup step. */
  turnEnded?: boolean;
  /** Combat damage the goldfish took from each commander (seat -1). Real players keep theirs on the table (PlayerState.commanderDamage). */
  commanderDamage?: Record<SeatId, Record<string, number>>;
  /** The player who last dealt damage to or took life from each player ("Killed by"). */
  hurtBy?: Record<SeatId, SeatId>;
  /** One-shot effects that change a permanent for a while: keywords, control, "becomes" (layers 2-7). */
  effects?: Continuous[];
  /** Turn a permanent last changed controller (summoning sickness, 302.6). */
  controlSince?: Record<string, number>;
  /** The turn number on which each player's most recent turn began (302.6), from when the engine saw it. */
  turnStarts?: Record<string, number>;
  /** … and the one before it (702.30a: "since the beginning of your last upkeep", asked in this one). */
  turnStartsBefore?: Record<string, number>;
  /** Who controlled a permanent before any control effect (the table's controller is the layered result). */
  baseController?: Record<string, SeatId>;
  /** "Except …" parts of copy effects (707.9), part of the copy's copiable values (layer 1). */
  copyExceptions?: Record<string, CopyExceptions>;
  /** Delayed triggered abilities waiting for their moment (603.7). */
  delayed?: Delayed[];
  /** How each permanent on the battlefield was cast, if it was ("if it was kicked", "if you cast it"). */
  castOf?: Record<string, CastInfo>;
  /**
   * Timestamps a permanent got after it entered (613.7): `seq` when it became attached to something (613.7e),
   * was turned face up or down or transformed (613.7f–g); `counters`: when the newest counter of each kind was
   * put on it (613.7c). `at`, `face`, `n`: what it was attached to, its face and its counters when last looked at.
   */
  stamps?: Record<string, { at?: string; face?: string; seq?: number; counters?: Record<string, number>; n?: Record<string, number> }>;
  /** Cards a player may play from where they are (impulse draw, "you may cast it this turn"), until a time. */
  mayPlay?: MayPlay[];
  /** Permissions with a limit that were used up ("you may play one of those cards", Nashi): the other cards, so a refusal can say why. Ends like `mayPlay`. */
  mayPlaySpent?: MayPlay[];
  /**
   * The goldfish: a dummy opponent at a solo table (seat GOLDFISH = -1), so attacks, damage,
   * lifelink and commander damage have somewhere to go. Not a player of the table.
   */
  goldfish?: { life: number; poison: number };
  /** Unspent mana each seat has floating now (pool and tied mana together), for "as long as you have six or more unspent mana". Kept by the live engine. */
  unspent?: Record<string, number>;
  /** The cards of the spells on the stack: each waits at this table in the zone it was cast from, but isn't a card there any more (601.2a). Kept by the live engine with the stack. */
  spells?: string[];
  /** Additional combat phases still to come this turn (500.8: Aurelia, Karlach). */
  extraCombats?: number;
  /** The cards that gave the additional combat phases still to come, oldest first. */
  extraCombatFrom?: string[];
  /** What only can attack in each of `extraCombats` ("only land creatures can attack during that combat phase"), in the order they were made; null: no such rule. */
  extraCombatOnly?: (CombatOnly | null)[];
  /** … and in the combat phase going on now. */
  combatOnly?: CombatOnly;
  /** The additional phases still to come, next first; the counts above are worked out from it (rules/state/phases.ts). */
  extraPhases?: ExtraPhase[];
  /** While additional phases run: where the turn goes on once there are none left. */
  afterExtras?: 'beginning_of_combat' | 'main2' | 'end';
  /** Main phases after the first begun this turn (505.1b: "your second main phase" is the first of them only). */
  mainPhases?: number;
  /** Extra turns to be taken, in order: the seat that takes each (500.7, Final Fortune). */
  extraTurns?: SeatId[];
  /** Beside `extraTurns`: the card that gave each (null: none known, or by hand). */
  extraTurnFrom?: (string | null)[];
  /** Beside `extraTurns`: a number for each, and the one of the extra turn going on ("at the beginning of that turn's end step", 603.7). */
  extraTurnIds?: (number | null)[];
  extraTurnNow?: number;
  /** While extra turns are being taken: the player whose turn (not an extra one) came last; the turn order carries on after them (500.7). */
  orderFrom?: SeatId;
  /** Beside `extraTurns`: whether power-up abilities can't be activated during that extra turn; and the turn that holds for once it began. */
  extraTurnNoPowerUp?: boolean[];
  noPowerUpNext?: boolean;
  noPowerUpTurn?: number;
  /** Effects on a player for a while: keywords ("you gain protection from everything"), rules ("your life total can't change"), extra land plays. */
  playerEffects?: PlayerEffect[];
  /** Steps, phases or turns a player skips the next time they come up (614.10: Blinding Angel's "skips their next combat phase"). */
  skips?: { seat: SeatId; what: 'untap' | 'upkeep' | 'draw' | 'combat' | 'main' | 'turn'; /** The card that said so, by name. */ source?: string }[];
  /** Effects of a prevention or replacement that are done right after it applied (615.5), in order. */
  pendingThen?: PendingThen[];
  /** 616.1: the order a player chose for a set of replacement effects (their source permanents) on a kind of event, reused while the set is the same. By `kind|seat`. */
  orderChoice?: Record<string, { set: string; order: string[] }>;
  /** Players who have the city's blessing (ascend, 702.131c), for the rest of the game. */
  cityBlessing?: Record<string, true>;
  /** How many times the Ring has tempted each player this game (701.54c). */
  ringTempted?: Record<string, number>;
  seq: number;
}

/** The goldfish's seat number (never a real seat). */
export const GOLDFISH = -1;

export type OverlayEvent =
  | { type: 'damage'; iid: string; amount: number; deathtouch?: boolean }
  | { type: 'pump'; iid: string; power: number; toughness: number; until: Duration; by?: SeatId; turn?: number; source?: string }
  /** Cleanup step (514.2) of `seat`'s turn `turn`: damage is removed and "until end of turn" effects end. */
  | { type: 'cleanup'; seat?: SeatId; turn?: number }
  /** End of combat step (511.3): "this combat" effects end. */
  | { type: 'end_combat'; /** 725.2: an effect ended the combat phase ('set'): the rest of its steps are skipped; 'done' once the turn has moved on. */ skip?: 'set' | 'done' | /** 725.1: an effect ended the turn: straight to cleanup. */ 'turn' }
  /** `seat`'s turn began: their "until your next turn" effects end (611.2b). */
  | { type: 'turn_started'; seat?: SeatId; turn?: number; /** 500.7: an extra turn begins: the seat the turn order carries on after (null: a turn in the normal order begins). */ orderFrom?: SeatId | null }
  /** A main phase after the turn's first began (505.1b). */
  | { type: 'main_phase' }
  /** `seat`'s end step began (513.1): their "until your next end step" effects end (611.2b). */
  | { type: 'end_step'; seat: SeatId }
  /** Replace the turn's memory. */
  | { type: 'memory'; memory: TurnMemory }
  /** 616.1: remember the order chosen for a set of replacement effects on a kind of event. */
  | { type: 'order_choice'; key: string; set: string; order: string[] }
  | { type: 'entered'; iids: string[]; turn: number }
  | { type: 'combat'; combat: CombatState | null }
  | { type: 'commander_damage'; to: SeatId; commander: string; amount: number }
  | { type: 'hurt'; seat: SeatId; by: SeatId }
  | { type: 'effect'; effect: DistributiveOmit<Continuous, 'seq'> }
  | { type: 'control_changed'; iids: string[]; turn: number; base?: Record<string, SeatId> }
  | { type: 'copy_exceptions'; iid: string; exceptions: CopyExceptions | null }
  | { type: 'delayed_add'; delayed: Delayed }
  /** The tokens a delayed trigger is about, once they exist ("sacrifice it at the next end step"). */
  | { type: 'delayed_bind'; id: string; iids: string[] }
  | { type: 'delayed_remove'; id: string }
  /** These permanents left the battlefield (400.7): delayed triggers that were about them as permanents lose them. */
  | { type: 'delayed_forget'; iids: string[] }
  | { type: 'cast_info'; iid: string; info: CastInfo }
  /** Hideaway: `iid` was exiled face down with `source` (null: no longer linked). */
  | { type: 'hidden'; source: string; iid: string | null }
  /** `source`'s ability exiled these cards (607.2a); with no `iids`: a new object has that id, the old links end. */
  | { type: 'exiled_with'; source: string; iids?: string[] }
  | { type: 'may_play'; grant: MayPlay }
  | { type: 'may_play_used'; iid: string }
  /** Cards exiled since with the permanent a permission speaks of: that permission (`grant`: its `seq`) covers them too. */
  | { type: 'may_play_more'; grant: number; iids: string[] }
  /** Life or poison for the goldfish (solo table). */
  | { type: 'goldfish'; life?: number; poison?: number }
  /** An additional combat phase right after this phase (500.8); `used` when the first additional phase to come starts (or is skipped). */
  | { type: 'extra_combat'; used?: boolean; /** Only these can attack in it. */ only?: CombatOnly; /** The card that gave it, by name. */ source?: string; /** "… followed by an additional main phase". */ thenMain?: boolean; /** With `used`: where the turn goes on after them all. */ resume?: RulesOverlay['afterExtras']; /** None left: the turn goes on. */ over?: boolean; /** By hand: one fewer. */ removed?: boolean }
  /** An extra turn for `seat` after this one (500.7); `used` when it starts. */
  | { type: 'extra_turn'; seat: SeatId; used?: boolean; /** The card that gave it, by name. */ source?: string; /** With `used`: dropped, not taken (its player left the game). */ gone?: boolean; /** "During that turn, power-up abilities can't be activated." */ noPowerUp?: boolean }
  /** `seat` gets the city's blessing for the rest of the game (ascend, 702.131). */
  | { type: 'city_blessing'; seat: SeatId }
  /** The Ring tempts `seat` (701.54), or by hand: `delta` times more or fewer. */
  | { type: 'ring_tempted'; seat: SeatId; delta?: number }
  | { type: 'player_effect'; effect: Omit<PlayerEffect, 'seq'> }
  /** A one-shot effect on a player is used up ("the next spell you cast this turn costs less"): by its `seq`. */
  | { type: 'player_effect_remove'; seq: number }
  /** `seat` skips their next `what` (614.10); `used` when it was skipped. */
  | { type: 'skip'; seat: SeatId; what: 'untap' | 'upkeep' | 'draw' | 'combat' | 'main' | 'turn'; used?: boolean; /** The card that said so, by name. */ source?: string }
  /** A regeneration shield on `iid` was used up (701.15): the oldest one goes. */
  | { type: 'regen_used'; iid: string }
  /** Remove a permanent from combat (506.4: "remove target creature from combat", regeneration). */
  | { type: 'leave_combat'; iids: string[] }
  /** Damage marked on `iid` is removed (regeneration, 701.15a). */
  | { type: 'heal'; iid: string }
  /** Something that may be done only once each turn was done ("do this only once each turn"): counted in the turn's memory. */
  | { type: 'seen'; key: string; turn: number }
  /** A one-shot effect is over before its time (a prevention shield used up, "exile it instead" applied): by its `seq`. */
  | { type: 'effect_remove'; seq: number }
  /** A prevention shield with a number ("prevent the next 3 damage") prevented `amount` of it (615.7). */
  | { type: 'prevent_used'; seq: number; amount: number }
  /** Something a replacement or prevention effect does right after it applied (615.5); `then_done` once the engine did the first one. */
  | { type: 'then_add'; then: PendingThen }
  | { type: 'then_done' }
  /** A one-shot effect was used up ("the next time … would deal damage, prevent it"): the effect numbered `seq` ends. */
  | { type: 'effect_used'; seq: number }
  /** A one-shot effect on a player was used up ("the next spell they cast this turn has cascade"): the one numbered `seq` ends. */
  | { type: 'player_effect_used'; seq: number };

/** "For each 1 damage prevented this way, …": effects waiting to be done at once, outside the stack (615.5). */
export interface PendingThen {
  effects: Effect[];
  /** `{ ref: 'damage_prevented' }`. */
  amount: number;
  controller: SeatId;
  source: string | null;
  sourceName: string;
  /** What the damage would have been dealt to ("that creature", "that player"). */
  iid?: string;
  seat?: SeatId;
  /** The rest of a replacement ("exile it instead and …", 614.6), not of a prevention: `amount` is "that many" of what was replaced. */
  instead?: true;
}

/** An effect on a player that lasts a while (611.2): keywords they gain, a rule about them, extra land plays. */
/** "Only land creatures can attack during that combat phase": what can, whose effect it is ("you"), and the card that said so. */
export interface CombatOnly { what: import('../behaviour/types').ObjectSpec; by: SeatId; source?: string }

export interface PlayerEffect {
  seat: SeatId;
  until: Duration;
  by?: SeatId;
  turn?: number;
  seq: number;
  /** The card that made it, by name (for notes). */
  source?: string;
  /** "You gain hexproof / protection from everything." */
  keywords?: string[];
  /** "Your life total can't change", "can't cast spells": a `cant` rule about this player. */
  rule?: import('../behaviour/types').StaticEffect;
  /** "You may play an additional land this turn." */
  extraLands?: number;
  /** Damage dealt to this player is multiplied by this ("deals double that damage instead"), for as long as the effect lasts. */
  damageFactor?: number;
  /** … and damage dealt to permanents this player controls too. */
  damagePermanentsToo?: boolean;
  /** "The next … spell you cast this turn costs less": the effect ends with the first spell it applies to. */
  next?: boolean;
  /** "The next spell they cast this turn has cascade": keywords the next spell this player casts has; used up by that cast. */
  nextSpell?: string[];
  /** "Lands you control enter tapped this turn": permanents fitting this (seen from this player) enter tapped while the effect lasts. */
  entersTapped?: import('../behaviour/types').ObjectSpec;
  /** "If a card would be put into your graveyard this turn, exile it instead": cards fitting this (seen from this player). */
  exiledInstead?: import('../behaviour/types').ObjectSpec;
}

/** "You may play / cast that card this turn" (impulse draw): a permission the table shows next to the card. */
export interface MayPlay {
  iids: string[];
  seat: SeatId;
  mode: 'play' | 'cast';
  until: Duration;
  by?: SeatId;
  turn?: number;
  free?: boolean;
  /** What it costs instead of its mana cost ("{2}" for a card exiled by airbend, 701.65a). */
  cost?: string;
  /** "You may spend mana as though it were mana of any type to cast it." */
  anyManaType?: boolean | 'color';
  /** Only while this holds ("during any turn you attacked with a token"): see `mayPlayNow`. */
  when?: import('../behaviour/types').Condition;
  /** How many of these cards may be played this way in all ("you may play one of them"). */
  limit?: number;
  /** The name of the card whose effect gave a limited permission (for "that one play was already used"). */
  sourceName?: string;
  /** A spell cast this way is paid for with life equal to its mana value rather than its mana cost (118.9). */
  lifeForCost?: boolean;
  /** A spell cast this way costs this much more ("{2}"). */
  extra?: string;
  /** 702.185a: the card was exiled by its own warp ability on turn `turn`: its owner may cast it while it stays exiled, once that turn has ended. */
  warped?: boolean;
  /** Where the cards were when the permission was given ("that card" in exile): one that leaves that zone is a new object (400.7) and loses it. */
  zone?: import('@/game/types').ZoneId;
  /** "For as long as you control this creature": the permanent the permission lasts with (611.2b). */
  source?: string;
  /** Which time that permanent had been on the battlefield (`entered` seq): one that left and came back is another object (400.7). */
  sourceSeq?: number;
  /** "… from among cards exiled with this" (607.2a): the permanent, and what a card has to be; one it exiles later while this lasts is among them too (`may_play_more`). */
  with?: { source: string; fits: import('../behaviour/types').ObjectSpec };
  /** Given by hand at the table (the "Let me play it" tool), not by a card the engine read. */
  byHand?: boolean;
  /** 702.170d: the card became plotted on turn `turn`: its owner may cast it free, at sorcery speed, on a later turn. */
  plotted?: boolean;
  /** When it was given (the overlay's count): a card that changes zones after that is a new object and loses it (400.7, `newObjects`). */
  seq?: number;
}

/** "At the beginning of the next end step, sacrifice it": made by a resolving effect, triggers once later (603.7). */
export interface Delayed {
  id: string;
  controller: SeatId;
  /** The card whose effect made it (for its name; "until this leaves" watches it). */
  source: string | null;
  sourceName: string;
  /** With `atOnce`, when what it waits for isn't its own permanent ("until target enchantment you control leaves", Calix): the permanent that exiled the cards. `source` is the one watched. */
  exiledBy?: string | null;
  /** What it is, for its name on the stack and in "order your triggers" ("blitz: sacrifice it"); "delayed" when unset. */
  label?: string;
  event: TriggerEvent;
  effects: Effect[];
  /** What "it" / "them" means: the objects the creating effect was about. */
  objects: string[];
  /** "The exiled card": what the creating resolution exiled, when the trigger's event is about something else (607.2a). */
  held?: string[];
  /**
   * The ones that were on the battlefield when it was made: once one leaves the battlefield it is a new
   * object wherever it goes (400.7), and "it" no longer means that card ("sacrifice it at the next end step"
   * misses a creature that was flickered meanwhile).
   */
  tracked?: string[];
  /** Its source left the battlefield since (400.7): "this" no longer means that card, even if it came back. */
  sourceLeft?: SourceLeft;
  /** Waiting for the tokens the same resolution created. */
  bindCreated?: boolean;
  /** When it was made, so "the next end step" isn't the current one. */
  turn: number;
  step?: string;
  /** "That turn": the extra turn it is about, by its number (`extraTurnIds`). It never happens when that turn is never taken. */
  extraTurn?: number;
  /** Triggers every time until then instead of once. */
  repeats?: boolean;
  /** How long a repeating one lasts (603.7c); "this turn" when absent. */
  until?: Duration;
  /** The player the creating effect was about ("whenever a creature deals combat damage to that player this turn"). */
  player?: SeatId;
  /** "Exile … until this leaves the battlefield" (610.3): not a trigger; the cards return right after the source leaves, without the stack. */
  atOnce?: true;
}

/** A one-shot effect that lasts (611.2): what it changes on one permanent. */
export type Continuous = {
  iid: string;
  until: Duration;
  by?: SeatId;
  turn?: number;
  /** For "for as long as …" durations: the source that must stay. */
  source?: string | null;
  /** … and which time it had been on the battlefield (`entered` seq): one that left and came back is another object (400.7). */
  sourceSeq?: number;
  /** "For as long as it has a … counter on it": applies only while `iid` has a counter of this kind. */
  whileCounter?: string;
  /** What a face-down permanent is ("it's a Forest land", Yedora): over for good once it is turned face up. */
  whileFaceDown?: true;
  /** 400.7a: made for a permanent spell on the stack: it waits for the permanent that spell becomes (the mark comes off as it enters). */
  spell?: true;
  seq: number;
} & (
  | { kind: 'grant'; keywords: string[]; remove?: string[]; removeAll?: boolean; /** Quoted abilities it gains ("gains 'Whenever this attacks, …'"). */ abilities?: import('../behaviour/types').Ability[] }
  /** A regeneration shield (701.15): the next time this permanent would be destroyed this turn, it's tapped, healed and removed from combat instead. */
  | { kind: 'regen' }
  /** "If it would die this turn, exile it instead" (614.1a). */
  | { kind: 'exile_instead' }
  /** "If it would leave the battlefield, exile it instead of putting it anywhere else" (unearth, 702.84a). */
  | { kind: 'exile_if_leaves' }
  | { kind: 'control'; controller: SeatId; /** It entered the battlefield under that player's control: no effect ends when they leave the game, it is exiled (800.4a). */ entered?: true }
  /** A one-shot rule on this permanent for a while ("target creature can't block this turn"): a static on it. */
  | { kind: 'rule'; rule: import('../behaviour/types').StaticEffect }
  | {
      kind: 'becomes'; power?: number; toughness?: number; addTypes?: string[]; setTypes?: string[]; addSubtypes?: string[]; colors?: string[]; keywords?: string[]; loseAbilities?: boolean;
      /** Subtypes that replace the ones it had ("becomes a Treasure artifact": its creature types go, 205.1a). */
      setSubtypes?: string[];
      /** Supertypes that replace the ones it had ("becomes a legendary …"). */
      setSupertypes?: string[];
      /** Colours it has as well as its own ("becomes blue in addition to its other colors"). */
      addColors?: string[];
      /** A new name (layer 3 in practice: "becomes a legendary Equipment artifact named Excalibur"). */
      name?: string;
      /** Abilities it has after losing the others ("… with '{T}, Sacrifice this: Add one mana of any color'"). */
      abilities?: import('../behaviour/types').Ability[];
    }
  /**
   * Damage prevention from a resolved spell or ability (615). `iid` is '' when it isn't about one permanent.
   * `fromSpec`: only damage from sources that fit (as `by` sees them). `then`: what happens each time
   * damage is prevented this way (`sourceName` names the card for it).
   */
  | { kind: 'prevent'; toSeat?: SeatId; toIid?: string; fromIid?: string; /** That permanent left the battlefield since: what it still deals as it last existed is prevented (609.7a), what enters with its id isn't it (400.7). */ fromLeft?: true; fromSpec?: import('../behaviour/types').ObjectSpec; amount?: number | 'all'; combatOnly?: boolean; noncombatOnly?: boolean; then?: Effect[]; sourceName?: string;
      /** "The next time …": used up by the first damage it prevents (the `effect_used` event removes it). */
      once?: boolean;
      /** "… deals that much damage to that source's controller": the card that deals it back, by name. */
      reflect?: string }
  /** It became a copy of something for a while (707.2, layer 1): when this ends it is `was` again (null: itself). */
  | { kind: 'copy'; was: string | null; /** The copy exceptions it had before (613.2a: the earlier copy effect, exceptions and all, applies again). */ wasExceptions?: import('../behaviour/types').CopyExceptions | null }
  /** "If it would die this turn, exile it instead" (614.6): a replacement on this one object. */
  | { kind: 'exile_if_dies' }
);

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

/** Who attacks whom, who blocks whom, and what has dealt damage (506-511). */
export interface CombatState {
  attackingSeat: SeatId;
  /** `lost`: the planeswalker or battle it attacks was removed from combat (506.4): it attacks nothing any more, even if that permanent is back (506.4c). */
  /** Creatures were declared as attackers or put onto the battlefield attacking (508.8). */
  joined?: true;
  attackers: { iid: string; defender: SeatId; planeswalker?: string; lost?: true; blockedBy: string[]; blocked: boolean }[];
  /** Blocker → the attackers it blocks. */
  blockers: Record<string, string[]>;
  /** Creatures that dealt damage in the first-strike step (510.4). */
  struckFirst: string[];
  /** Combat damage steps done this combat (0, 1 or 2). */
  damageSteps: number;
  /** Combat damage dealt so far this combat, as assigned (rules/engine/combat.ts DamageLine), with names. */
  dealt?: DealtLine[];
  /** The attackers as they were when damage was dealt: one that died of it has left `attackers` (506.4). */
  fought?: CombatState['attackers'];
  /** Those of this combat no longer on the battlefield when it ended. */
  gone?: string[];
}

/** `lastCombat` kept for the players attacked in it, as a turn ends (`seat`: whose; what they were keeping goes). */
function keepAttacked(o: RulesOverlay, seat?: SeatId): Pick<RulesOverlay, 'attackedIn'> {
  const { [String(seat)]: _over, ...kept } = o.attackedIn ?? {};
  void _over;
  for (const a of o.lastCombat?.fought ?? []) if (a.defender !== GOLDFISH) kept[String(a.defender)] = o.lastCombat!;
  return o.attackedIn || Object.keys(kept).length ? { attackedIn: kept } : {};
}

export interface DealtLine {
  source: string;
  to: { seat: SeatId } | { iid: string };
  amount: number;
  kind: 'unblocked' | 'blocked' | 'trample' | 'blocker';
  /** Which damage step (1 or 2), and whether it was the first-strike one. */
  step: number;
  firstStrike: boolean;
  sourceName: string;
  toName?: string;
}

/** Does an effect with this duration end at this moment? */
function ends(p: { until: Duration; by?: SeatId; turn?: number }, at: { type: 'cleanup'; seat?: SeatId; turn?: number } | { type: 'end_combat' } | { type: 'turn_started'; seat?: SeatId } | { type: 'end_step'; seat: SeatId }): boolean {
  switch (at.type) {
    case 'end_step':
      return p.until === 'until_your_next_end_step' && (p.by === undefined || p.by === at.seat);
    case 'cleanup':
      if (p.until === 'end_of_turn' || p.until === 'this_combat') return true;
      // "until the end of your next turn": the cleanup of a later turn of the same player.
      // "During its controller's next untap step" (`by` is that controller): over once a later turn of theirs ends.
      return (p.until === 'until_end_of_your_next_turn' || p.until === 'until_controllers_next_untap') && at.seat !== undefined && at.seat === p.by && (at.turn ?? 0) > (p.turn ?? 0);
    case 'end_combat':
      return p.until === 'this_combat';
    case 'turn_started':
      return p.until === 'until_your_next_turn' && (at.seat === undefined || p.by === undefined || p.by === at.seat);
  }
}

/** Copies made for a while that end at this moment (cleanup, a turn starting): each turns back into `was` (rules/engine/turn.ts). */
export function endingCopies(o: RulesOverlay | undefined, at: { type: 'cleanup'; seat?: SeatId; turn?: number } | { type: 'turn_started'; seat?: SeatId }): { iid: string; was: string | null; wasExceptions: import('../behaviour/types').CopyExceptions | null }[] {
  return (o?.effects ?? []).flatMap((x) => (x.kind === 'copy' && ends(x, at) ? [{ iid: x.iid, was: x.was, wasExceptions: x.wasExceptions ?? null }] : []));
}

export function emptyOverlay(): RulesOverlay {
  return { damage: {}, deathtouch: {}, pumps: [], seq: 0 };
}

type Lasting = { until: Duration; source?: string | null; sourceSeq?: number };
/** 611.2b: a duration that lasts with its source ("for as long as this remains on the battlefield", "for as long as you control this"). */
export const lastsWithSource = (x: Lasting): boolean => (x.until === 'while_source_on_battlefield' || x.until === 'while_you_control_source') && !!x.source;
/** The object such an effect is made to last with: its source as it is on the battlefield now (400.7). */
const tiedTo = (o: RulesOverlay, x: Lasting): { sourceSeq?: number } => (lastsWithSource(x) ? { sourceSeq: o.entered?.[x.source!]?.seq ?? 0 } : {});
/** Is the source of such an effect no longer that object? (Effects saved before the engine kept this have no `sourceSeq`: by id only.) */
const sourceChanged = (o: RulesOverlay, x: Lasting): boolean => x.sourceSeq !== undefined && lastsWithSource(x) && (o.entered?.[x.source!]?.seq ?? 0) !== x.sourceSeq;

/** "At the beginning of that turn's end step" for an extra turn that will never come (skipped, taken off by hand, ended early): forgotten. */
export function withoutTurns(o: RulesOverlay, gone: (id: number) => boolean): Pick<RulesOverlay, 'delayed'> {
  return o.delayed?.some((d) => d.extraTurn !== undefined && gone(d.extraTurn)) ? { delayed: o.delayed.filter((d) => d.extraTurn === undefined || !gone(d.extraTurn)) } : {};
}
/** A turn begins: `extra` says whether it is the extra turn just taken from the list; the ones before it are over. */
function extraTurnBegan(o: RulesOverlay, extra: boolean): Partial<RulesOverlay> {
  const now = extra ? o.extraTurnNow : undefined;
  return { ...(o.extraTurnNow !== undefined && !extra ? { extraTurnNow: undefined } : {}), ...withoutTurns(o, (id) => id !== now && !o.extraTurnIds?.includes(id)) };
}

export function applyOverlay(o: RulesOverlay, e: OverlayEvent): RulesOverlay {
  const seq = o.seq + 1;
  switch (e.type) {
    case 'damage':
      if (e.amount <= 0 && !e.deathtouch) return { ...o, seq };
      return {
        ...o, seq,
        damage: e.amount > 0 ? { ...o.damage, [e.iid]: (o.damage[e.iid] ?? 0) + e.amount } : o.damage,
        deathtouch: e.deathtouch ? { ...o.deathtouch, [e.iid]: true } : o.deathtouch,
      };
    case 'pump':
      return { ...o, seq, pumps: [...o.pumps, { iid: e.iid, power: e.power, toughness: e.toughness, until: e.until, by: e.by, turn: e.turn, seq, ...(e.source ? { source: e.source } : {}) }] };
    case 'end_step':
      return {
        ...o, seq,
        pumps: o.pumps.filter((p) => !ends(p, e)),
        ...(o.effects ? { effects: o.effects.filter((x) => !ends(x, e)) } : {}),
        ...(o.mayPlay ? { mayPlay: o.mayPlay.filter((x) => !ends(x, e)) } : {}),
        ...(o.mayPlaySpent ? { mayPlaySpent: o.mayPlaySpent.filter((x) => !ends(x, e)) } : {}),
        ...(o.playerEffects ? { playerEffects: o.playerEffects.filter((x) => !ends(x, e)) } : {}),
      };
    case 'cleanup':
      return {
        ...o, seq, damage: {}, deathtouch: {}, ...(o.lastCombat ? { lastCombat: null } : {}), ...keepAttacked(o, e.seat),
        pumps: o.pumps.filter((p) => !ends(p, e)),
        ...(o.effects ? { effects: o.effects.filter((x) => !ends(x, e)) } : {}),
        ...(o.mayPlay ? { mayPlay: o.mayPlay.filter((x) => !ends(x, e)) } : {}),
        ...(o.mayPlaySpent ? { mayPlaySpent: o.mayPlaySpent.filter((x) => !ends(x, e)) } : {}),
        ...(o.playerEffects ? { playerEffects: o.playerEffects.filter((x) => !ends(x, e)) } : {}),
        ...(o.extraCombats ? { extraCombats: 0 } : {}),
        ...(o.extraCombatFrom?.length ? { extraCombatFrom: [] } : {}),
        ...(o.extraCombatOnly?.length ? { extraCombatOnly: [] } : {}),
        ...(o.combatOnly ? { combatOnly: undefined } : {}),
        ...(o.extraPhases?.length ? { extraPhases: [] } : {}),
        ...(o.afterExtras ? { afterExtras: undefined } : {}),
      };
    case 'player_effect':
      return { ...o, seq, playerEffects: [...(o.playerEffects ?? []), { ...e.effect, seq }] };
    case 'player_effect_remove':
      return { ...o, playerEffects: (o.playerEffects ?? []).filter((x) => x.seq !== e.seq) };
    case 'effect_used':
      return { ...o, effects: (o.effects ?? []).filter((x) => x.seq !== e.seq) };
    case 'player_effect_used':
      return { ...o, playerEffects: (o.playerEffects ?? []).filter((x) => x.seq !== e.seq) };
    case 'skip': {
      const skips = [...(o.skips ?? [])];
      if (e.used) { const k = skips.findIndex((x) => x.seat === e.seat && x.what === e.what); if (k >= 0) skips.splice(k, 1); } else skips.push({ seat: e.seat, what: e.what, ...(e.source ? { source: e.source } : {}) });
      return { ...o, seq, skips };
    }
    case 'regen_used': {
      const k = (o.effects ?? []).findIndex((x) => x.kind === 'regen' && x.iid === e.iid);
      return k < 0 ? { ...o, seq } : { ...o, seq, effects: (o.effects ?? []).filter((_, i) => i !== k) };
    }
    case 'seen': {
      const m = o.memory && o.memory.turn === e.turn ? o.memory : { turn: e.turn, events: [], fired: {}, seen: {} };
      return { ...o, seq, memory: { ...m, seen: { ...m.seen, [e.key]: (m.seen[e.key] ?? 0) + 1 } } };
    }
    case 'then_add':
      return { ...o, seq, pendingThen: [...(o.pendingThen ?? []), e.then] };
    case 'then_done':
      return { ...o, seq, pendingThen: (o.pendingThen ?? []).slice(1) };
    case 'order_choice':
      return { ...o, seq, orderChoice: { ...(o.orderChoice ?? {}), [e.key]: { set: e.set, order: e.order } } };
    case 'effect_remove':
      return { ...o, seq, effects: (o.effects ?? []).filter((x) => x.seq !== e.seq) };
    case 'prevent_used':
      return { ...o, seq, effects: (o.effects ?? []).flatMap((x) => {
        if (x.seq !== e.seq || x.kind !== 'prevent' || typeof x.amount !== 'number') return [x];
        const left = x.amount - e.amount;
        return left > 0 ? [{ ...x, amount: left }] : [];
      }) };
    case 'heal': {
      const { [e.iid]: _d, ...damage } = o.damage;
      const { [e.iid]: _t, ...deathtouch } = o.deathtouch;
      void _d; void _t;
      return { ...o, seq, damage, deathtouch };
    }
    case 'leave_combat': {
      if (!o.combat) return { ...o, seq };
      const gone = new Set(e.iids);
      return { ...o, seq, combat: {
        ...o.combat,
        attackers: o.combat.attackers.filter((a) => !gone.has(a.iid)).map((a) => ({ ...a, ...(a.planeswalker && gone.has(a.planeswalker) ? { lost: true as const } : {}), blockedBy: a.blockedBy.filter((b) => !gone.has(b)) })),
        blockers: Object.fromEntries(Object.entries(o.combat.blockers).filter(([b]) => !gone.has(b)).map(([b, at]) => [b, at.filter((x) => !gone.has(x))])),
      } };
    }
    case 'extra_combat': {
      if (e.over) return { ...o, seq, afterExtras: undefined, ...(o.combatOnly ? { combatOnly: undefined } : {}) };
      const list = phasesToCome(o);
      if (e.removed) return { ...withPhases(o, withoutCombat(list)), seq };
      if (e.used) return { ...withPhases(o, list.slice(1)), seq, ...(list[0]?.only || o.combatOnly ? { combatOnly: list[0]?.only } : {}), ...(e.resume && !o.afterExtras ? { afterExtras: e.resume } : {}) };
      const made = { ...(e.only ? { only: e.only } : {}), ...(e.source ? { source: e.source } : {}) };
      return { ...withPhases(o, [{ phase: 'combat', ...made }, ...(e.thenMain ? [{ phase: 'main' as const }] : []), ...list]), seq };
    }
    case 'extra_turn': {
      const from = !e.source && !o.extraTurnFrom ? {} : { extraTurnFrom: e.used ? (o.extraTurnFrom ?? []).slice(1) : [e.source ?? null, ...(o.extraTurns ?? []).map((_, k) => o.extraTurnFrom?.[k] ?? null)] };
      // (Each extra turn has a number of its own: "that turn's end step" means that one, whatever comes before it.)
      const ids = (o.extraTurns ?? []).map((_, k) => o.extraTurnIds?.[k] ?? null);
      const id = e.used ? { extraTurnIds: ids.slice(1), ...(e.gone ? withoutTurns(o, (id) => id === ids[0]) : { extraTurnNow: ids[0] ?? undefined }) } : { extraTurnIds: [seq, ...ids] };
      // 500.7: the most recently created extra turn is taken first.
      // (A rule that comes with an extra turn is kept beside it, and holds for the turn once it starts.)
      if (e.noPowerUp || o.extraTurnNoPowerUp?.some(Boolean)) {
        const flags = (o.extraTurns ?? []).map((_, k) => !!o.extraTurnNoPowerUp?.[k]);
        return e.used ? { ...o, ...from, ...id, seq, extraTurns: (o.extraTurns ?? []).slice(1), extraTurnNoPowerUp: flags.slice(1), ...(flags[0] && !e.gone ? { noPowerUpNext: true } : {}) }
          : { ...o, ...from, ...id, seq, extraTurns: [e.seat, ...(o.extraTurns ?? [])], extraTurnNoPowerUp: [!!e.noPowerUp, ...flags] };
      }
      return { ...o, ...from, ...id, seq, extraTurns: e.used ? (o.extraTurns ?? []).slice(1) : [e.seat, ...(o.extraTurns ?? [])] };
    }
    case 'main_phase':
      return { ...o, seq, mainPhases: (o.mainPhases ?? 0) + 1, ...(o.combatOnly ? { combatOnly: undefined } : {}) };
    case 'city_blessing':
      return { ...o, seq, cityBlessing: { ...(o.cityBlessing ?? {}), [String(e.seat)]: true } };
    case 'ring_tempted':
      return { ...o, seq, ringTempted: { ...(o.ringTempted ?? {}), [String(e.seat)]: Math.max(0, (o.ringTempted?.[String(e.seat)] ?? 0) + (e.delta ?? 1)) } };
    case 'turn_started':
      return { ...o, seq, ...(e.seat !== undefined && e.turn !== undefined ? { turnStarts: { ...(o.turnStarts ?? {}), [String(e.seat)]: e.turn }, ...(o.turnStarts?.[String(e.seat)] !== undefined ? { turnStartsBefore: { ...(o.turnStartsBefore ?? {}), [String(e.seat)]: o.turnStarts[String(e.seat)] } } : {}) } : {}), pumps: o.pumps.filter((p) => !ends(p, e)), ...(o.effects ? { effects: o.effects.filter((x) => !ends(x, e)) } : {}), ...(o.playerEffects ? { playerEffects: o.playerEffects.filter((x) => !ends(x, e)) } : {}), ...(o.noPowerUpNext && e.turn !== undefined ? { noPowerUpNext: false, noPowerUpTurn: e.turn } : {}), ...(e.orderFrom !== undefined ? { orderFrom: e.orderFrom ?? undefined } : {}), ...(e.turn !== undefined ? extraTurnBegan(o, typeof e.orderFrom === 'number') : {}), ...(e.turn !== undefined && o.mainPhases ? { mainPhases: 0 } : {}) };
    case 'effect':
      return { ...o, seq, effects: [...(o.effects ?? []), { ...e.effect, ...tiedTo(o, e.effect), seq } as Continuous] };
    case 'control_changed': {
      const cs = { ...(o.controlSince ?? {}) };
      for (const iid of e.iids) cs[iid] = e.turn;
      return { ...o, seq, controlSince: cs, baseController: { ...(e.base ?? {}), ...(o.baseController ?? {}) } };
    }
    case 'memory':
      return { ...o, seq, memory: e.memory };
    case 'may_play':
      return { ...o, seq, mayPlay: [...(o.mayPlay ?? []), { ...e.grant, ...tiedTo(o, e.grant), seq }] };
    case 'may_play_more':
      return { ...o, seq, mayPlay: (o.mayPlay ?? []).map((m) => (m.seq === e.grant && m.limit !== 0 ? { ...m, iids: [...m.iids, ...e.iids.filter((x) => !m.iids.includes(x))] } : m)) };
    case 'may_play_used':
      // "You may play one of those cards": a permission with a limit is used up with the card (the others stay exiled).
    {
      const spent = (o.mayPlay ?? []).filter((m) => m.iids.includes(e.iid) && m.limit !== undefined && m.limit <= 1 && m.iids.length > 1).map((m) => ({ ...m, iids: m.iids.filter((x) => x !== e.iid), limit: 0, with: undefined }));
      return { ...o, seq, mayPlay: (o.mayPlay ?? []).map((m) => (m.iids.includes(e.iid) ? { ...m, iids: m.limit !== undefined && m.limit <= 1 ? [] : m.iids.filter((x) => x !== e.iid), ...(m.limit !== undefined ? { limit: m.limit - 1 } : {}) } : m)).filter((m) => m.iids.length), ...(spent.length || o.mayPlaySpent ? { mayPlaySpent: [...(o.mayPlaySpent ?? []), ...spent] } : {}) };
    }
    case 'cast_info':
      return { ...o, seq, castOf: { ...(o.castOf ?? {}), [e.iid]: e.info } };
    case 'hidden': {
      const hidden = { ...(o.hidden ?? {}) };
      if (e.iid) hidden[e.source] = e.iid; else delete hidden[e.source];
      return { ...o, seq, hidden };
    }
    case 'exiled_with': {
      const kept = Object.entries(o.exiledWith ?? {}).filter(([, s]) => e.iids || s !== e.source);
      return { ...o, seq, exiledWith: Object.fromEntries([...kept, ...(e.iids ?? []).map((iid) => [iid, e.source] as const)]) };
    }
    case 'delayed_forget': {
      const gone = new Set(e.iids);
      const about = (d: Delayed) => !!d.tracked?.some((x) => gone.has(x)) || (!!d.source && gone.has(d.source));
      if (!o.delayed?.some(about)) return o;
      const delayed = o.delayed.flatMap((d) => {
        if (!about(d)) return [d];
        const lost = new Set((d.tracked ?? []).filter((x) => gone.has(x)));
        const objects = d.objects.filter((x) => !lost.has(x));
        const sourceLeft = d.sourceLeft ?? (d.source && gone.has(d.source) ? lastLeft(o.memory, d.source) : null);
        // With nothing left to be about, or to wait for, it would do nothing: dropped. The rest still happens (603.7).
        if (isSpent(d, { source: !!sourceLeft, objects: !!lost.size && !objects.length })) return [];
        return [{ ...d, objects, ...(d.tracked ? { tracked: d.tracked.filter((x) => !lost.has(x)) } : {}), ...(sourceLeft ? { sourceLeft } : {}) }];
      });
      return { ...o, seq, delayed };
    }
    case 'delayed_add':
      // ("Take an extra turn after this one. At the beginning of that turn's end step, …": the one just made.)
      return { ...o, seq, delayed: [...(o.delayed ?? []), e.delayed.event.on === 'step' && e.delayed.event.whose === 'that_turn' && o.extraTurnIds?.[0] != null ? { ...e.delayed, extraTurn: o.extraTurnIds[0] } : e.delayed] };
    case 'delayed_bind':
      return { ...o, seq, delayed: (o.delayed ?? []).map((d) => (d.id === e.id ? { ...d, objects: [...d.objects, ...e.iids], bindCreated: false } : d)) };
    case 'delayed_remove':
      return { ...o, seq, delayed: (o.delayed ?? []).filter((d) => d.id !== e.id) };
    case 'copy_exceptions': {
      const ce = { ...(o.copyExceptions ?? {}) };
      if (e.exceptions) ce[e.iid] = e.exceptions; else delete ce[e.iid];
      return { ...o, seq, copyExceptions: ce };
    }
    case 'entered': {
      const entered = { ...(o.entered ?? {}) };
      e.iids.forEach((iid, k) => { entered[iid] = { turn: e.turn, seq: seq * 100 + k, at: seq }; });
      // 400.7: a prevention effect about the permanent that had this id before isn't about this one.
      const other = (x: Continuous) => x.kind === 'prevent' && !!x.fromLeft && e.iids.includes(x.fromIid!);
      return { ...o, seq, entered, ...(o.effects?.some(other) ? { effects: o.effects.filter((x) => !other(x)) } : {}) };
    }
    case 'combat':
      // 508.8: once something attacks, the combat has its later steps, whatever becomes of the attackers.
      return { ...o, seq, combat: e.combat?.attackers.length ? { ...e.combat, joined: true } : e.combat };
    case 'goldfish': {
      const g = o.goldfish ?? { life: 40, poison: 0 };
      return { ...o, seq, goldfish: { life: g.life + (e.life ?? 0), poison: g.poison + (e.poison ?? 0) } };
    }
    case 'commander_damage': {
      const cd = { ...(o.commanderDamage ?? {}) };
      cd[e.to] = { ...(cd[e.to] ?? {}), [e.commander]: (cd[e.to]?.[e.commander] ?? 0) + e.amount };
      return { ...o, seq, commanderDamage: cd };
    }
    case 'hurt':
      return { ...o, seq, hurtBy: { ...(o.hurtBy ?? {}), [e.seat]: e.by } };
    case 'end_combat': {
      if (e.skip === 'done') { const { combatEnded: _c, turnEnded: _t, ...rest } = o; void _c; void _t; return { ...rest, seq }; }
      return { ...o, seq, ...(e.skip === 'set' ? { combatEnded: true } : {}), ...(e.skip === 'turn' ? { turnEnded: true } : {}), ...(o.playerEffects ? { playerEffects: o.playerEffects.filter((x) => !ends(x, e)) } : {}), combat: null, lastCombat: o.combat && (o.combat.attackers.length || o.combat.dealt?.length) ? o.combat : null, pumps: o.pumps.filter((p) => !ends(p, e)), ...(o.effects ? { effects: o.effects.filter((x) => !ends(x, e)) } : {}) };
    }
  }
}

/**
 * A permanent's turn facts, kept by the engine and never shown as counters:
 * - `enteredThisTurn`: it entered the battlefield this turn ("that entered this turn").
 * - `controlledThisTurn`: it came under its controller's control this turn (entering or a control change).
 * - `sick`: it hasn't been under its controller's control continuously since their most recent turn
 *   began (302.6, "summoning sickness"): a creature can't attack or use {T}/{Q} abilities (haste aside).
 * All reset when it leaves the battlefield and comes back (400.7). Permanents the engine never saw
 * enter (there before it was switched on, or put out by hand as setup) count as long-standing.
 */
export function turnMeta(table: TableState, o: RulesOverlay | undefined, iid: string): { enteredThisTurn: boolean; controlledThisTurn: boolean; sick: boolean } {
  const entered = o?.entered?.[iid]?.turn;
  const control = o?.controlSince?.[iid];
  const since = entered === undefined ? control : control === undefined ? entered : Math.max(entered, control);
  const card = table.cards[iid];
  const seat = card?.controller;
  // When its controller's most recent turn began: now, if it's their turn; else as the engine saw it.
  const began = seat === undefined ? undefined : seat === table.activeSeat ? table.turn : o?.turnStarts?.[String(seat)];
  return {
    enteredThisTurn: entered === table.turn,
    controlledThisTurn: since === table.turn,
    // A turn the engine never saw begin is earlier than anything it saw enter.
    sick: since !== undefined && (began === undefined || since >= began),
  };
}

/**
 * 400.7: these permanents left the battlefield and came back in one batch (a flicker keeps its id
 * at a solo table): they are new objects. Drop what was about the old ones — damage, P/T changes and
 * effects made before `since` (an overlay seq; ones made in this batch are for the new object), effects
 * and permissions that lasted with them (611.2b), when they entered or changed controller, how they were
 * cast and what they copied (400.7d), their place in combat (506.4).
 */
export function forgetObjects(o: RulesOverlay, iids: Set<string>, since = Infinity): RulesOverlay {
  if (!iids.size) return o;
  const keep = <T,>(r: Record<string, T> | undefined) => (r ? Object.fromEntries(Object.entries(r).filter(([k]) => !iids.has(k))) : r);
  const combat = o.combat && {
    ...o.combat,
    attackers: o.combat.attackers.filter((a) => !iids.has(a.iid)).map((a) => ({ ...a, ...(a.planeswalker && iids.has(a.planeswalker) ? { lost: true as const } : {}), blockedBy: a.blockedBy.filter((b) => !iids.has(b)) })),
    blockers: Object.fromEntries(Object.entries(o.combat.blockers).filter(([b]) => !iids.has(b)).map(([b, at]) => [b, at.filter((x) => !iids.has(x))])),
  };
  return {
    ...o,
    damage: keep(o.damage)!, deathtouch: keep(o.deathtouch)!, pumps: o.pumps.filter((p) => !iids.has(p.iid) || p.seq > since),
    ...(o.mayPlay ? { mayPlay: o.mayPlay.filter((m) => !(lastsWithSource(m) && iids.has(m.source!))).map((m) => (m.with && iids.has(m.with.source) ? { ...m, with: undefined } : m)) } : {}),
    ...(o.mayPlaySpent ? { mayPlaySpent: o.mayPlaySpent.filter((m) => !(lastsWithSource(m) && iids.has(m.source!))) } : {}),
    ...(o.castOf ? { castOf: keep(o.castOf) } : {}),
    ...(o.copyExceptions ? { copyExceptions: keep(o.copyExceptions) } : {}),
    ...(o.effects ? { effects: o.effects.filter((x) => !(lastsWithSource(x) && iids.has(x.source!))).filter((x) => x.seq > since || (x.kind === 'prevent' ? !(x.toIid && iids.has(x.toIid)) : !iids.has(x.iid))) } : {}),
    ...(o.entered ? { entered: keep(o.entered) } : {}),
    ...(o.stamps ? { stamps: keep(o.stamps) } : {}),
    ...(o.controlSince ? { controlSince: keep(o.controlSince) } : {}),
    ...(o.baseController ? { baseController: keep(o.baseController) } : {}),
    ...(o.modesUsed ? { modesUsed: keep(o.modesUsed) } : {}),
    ...(o.combat ? { combat } : {}),
  };
}

/** These permanents left the battlefield: the prevention effects made before (`since`, an overlay seq) about what they would deal are about the old objects (400.7). */
export function sourcesLeft(o: RulesOverlay, iids: Set<string>, since: number): RulesOverlay {
  const of = (x: Continuous) => x.kind === 'prevent' && !!x.fromIid && !x.fromLeft && iids.has(x.fromIid) && x.seq <= since;
  return o.effects?.some(of) ? { ...o, effects: o.effects.map((x) => (of(x) ? { ...x, fromLeft: true } as Continuous : x)) } : o;
}

/** Drop entries for objects no longer on the battlefield (they became new objects, 400.7). */
export function pruneOverlay(o: RulesOverlay, table: TableState): RulesOverlay {
  const inPlay = new Set(table.players.flatMap((p) => p.zones.battlefield));
  // 702.26: a phased-out permanent is the same object when it phases in: what's known about it stays
  // (when it entered, effects with a duration, how it was cast). Only combat forgets it (506.4).
  const here = new Set([...inPlay, ...table.players.flatMap((p) => p.zones.phased ?? [])]);
  const keep = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => here.has(k)));
  const inExile = new Set(o.exiledWith ? table.players.flatMap((p) => p.zones.exile) : []);
  const combat = o.combat && {
    ...o.combat,
    // 506.4: a permanent that leaves the battlefield (or phases out) is removed from combat.
    attackers: o.combat.attackers.filter((a) => inPlay.has(a.iid)).map((a) => ({ ...a, ...(a.planeswalker && !inPlay.has(a.planeswalker) ? { lost: true as const } : {}), blockedBy: a.blockedBy.filter((b) => inPlay.has(b)) })),
    blockers: Object.fromEntries(Object.entries(o.combat.blockers).filter(([b]) => inPlay.has(b))),
    ...(o.combat.fought ? { gone: [...new Set([...o.combat.fought.flatMap((a) => [a.iid, ...a.blockedBy]), ...(o.combat.gone ?? [])])].filter((iid) => !here.has(iid)) } : {}),
  };
  // 613.7c, 613.7e–g: a new timestamp for a permanent that became attached, changed face, or got a counter
  // since the last look (later than every effect made so far, earlier than the next one).
  const stamps: NonNullable<RulesOverlay['stamps']> = {};
  const ts = o.seq * 100 + 99;
  for (const iid of here) {
    const c = table.cards[iid];
    if (!c) continue;
    const was = o.stamps?.[iid];
    const face = c.faceDown ? 'down' : c.faceIndex ? String(c.faceIndex) : undefined;
    const seq = (c.attachedTo && c.attachedTo !== was?.at) || face !== was?.face ? ts : was?.seq;
    const kinds = Object.keys(c.counters).filter((k) => c.counters[k] > 0 && !k.includes('/'));
    if (!c.attachedTo && !face && seq === undefined && !kinds.length) continue;
    stamps[iid] = {
      ...(c.attachedTo ? { at: c.attachedTo } : {}), ...(face ? { face } : {}), ...(seq !== undefined ? { seq } : {}),
      ...(kinds.length ? { n: Object.fromEntries(kinds.map((k) => [k, c.counters[k]])), counters: Object.fromEntries(kinds.map((k) => [k, c.counters[k] > (was?.n?.[k] ?? 0) ? ts : was?.counters?.[k] ?? 0])) } : {}),
    };
  }
  return {
    ...o, damage: keep(o.damage), deathtouch: keep(o.deathtouch), pumps: o.pumps.filter((p) => here.has(p.iid)),
    ...(o.stamps || Object.keys(stamps).length ? { stamps } : {}),
    ...(o.entered ? { entered: keep(o.entered) } : {}),
    ...(o.controlSince ? { controlSince: keep(o.controlSince) } : {}),
    ...(o.baseController ? { baseController: keep(o.baseController) } : {}),
    ...(o.copyExceptions ? { copyExceptions: keep(o.copyExceptions) } : {}),
    ...(o.castOf ? { castOf: keep(o.castOf) } : {}),
    ...(o.modesUsed ? { modesUsed: keep(o.modesUsed) } : {}),
    // A card that left exile is no longer "the exiled card" (400.7).
    ...(o.exiledWith ? { exiledWith: Object.fromEntries(Object.entries(o.exiledWith).filter(([k]) => inExile.has(k))) } : {}),
    // 611.2b: "for as long as …" ends when its source leaves; effects on objects that left are gone (400.7).
    // 702.26f: it also ends, for good, when the permanent it tracks phases out (its source; for "as long as it has a
    // counter", the permanent itself): a phased-out permanent is treated as though it does not exist.
    // (400.7a: an effect on a permanent spell waits for the permanent it becomes, and is then an effect like any other.)
    ...(o.effects ? { effects: o.effects.map((x) => (x.spell && here.has(x.iid) ? (({ spell: _s, ...rest }) => rest as Continuous)(x) : x)).filter((x) => (x.kind === 'prevent' ? !x.toIid || here.has(x.toIid) : here.has(x.iid) || (!!x.spell && !!table.cards[x.iid])) &&!((x.until === 'while_source_on_battlefield' || x.until === 'while_you_control_source') && x.source && !inPlay.has(x.source)) && !sourceChanged(o, x) && !(x.whileCounter && !inPlay.has(x.iid) && here.has(x.iid)) && !(x.until === 'while_you_control_source' && x.source && x.by !== undefined && table.cards[x.source] && table.cards[x.source].controller !== x.by)) } : {}),
    ...(o.combat !== undefined ? { combat } : {}),
    // 400.7: a card that left the zone it was given in ("you may cast that card") is a new object: the permission is gone.
    // 611.2b: "for as long as you control this" ends when that permanent leaves or changes controller.
    ...(o.mayPlay ? { mayPlay: pruneMayPlay(o, o.mayPlay, table, inPlay) } : {}),
    ...(o.mayPlaySpent ? { mayPlaySpent: pruneMayPlay(o, o.mayPlaySpent, table, inPlay) } : {}),
  };
}

/**
 * 400.7, 406.7: `iids` moved on in the events just applied (to another zone, or were exiled again from exile), so what
 * was tied to the card where it was ends, wherever it is now: a permission to play it (whatever kind: airbend, plot,
 * warp, an impulse draw, one given by hand), "exiled with" this or that, "exile it until …" (610.3) and rebound. What
 * the same events gave the new object stays: `before` is the overlay as it was before them. `left`: those of them that were in exile
 * ("when it dies or is exiled, return it" is about the permanent: it goes on). `buried`: those that were in a graveyard:
 * a delayed trigger about the card there ("return it at the beginning of the next end step") lost it (603.7c).
 */
export function newObjects(o: RulesOverlay, iids: Set<string>, left: Set<string>, before: RulesOverlay, buried: Set<string> = new Set()): RulesOverlay {
  if (!iids.size) return o;
  // (One the same events added to a permission that was there, `may_play_more`: it stays.)
  const had = (m: MayPlay, x: string) => iids.has(x) && (m.seq ?? 0) <= before.seq && (!m.with || !!before.mayPlay?.some((b) => b.seq === m.seq && b.iids.includes(x)));
  const grants = (list: MayPlay[]) => list.map((m) => (m.iids.some((x) => had(m, x)) ? { ...m, iids: m.iids.filter((x) => !had(m, x)) } : m)).filter((m) => m.iids.length || m.with);
  const old = new Set((before.delayed ?? []).map((d) => d.id));
  const inExile = (d: Delayed) => d.effects.some((e) => ('from' in e && e.from === 'exile') || ('what' in e && (e.what as { zone?: string } | undefined)?.zone === 'exile'));
  const kept = (d: Delayed): Delayed => (old.has(d.id) && d.held?.some((x) => left.has(x)) ? { ...d, held: d.held.filter((x) => !left.has(x)) } : d);
  const dug = (d: Delayed, x: string) => old.has(d.id) && buried.has(x) && !d.tracked?.includes(x);
  const withoutDug = (d: Delayed): Delayed[] => {
    if (!d.objects.some((x) => dug(d, x))) return [d];
    const objects = d.objects.filter((x) => !dug(d, x));
    return !objects.length && isSpent(d, { source: !!d.sourceLeft, objects: true }) ? [] : [{ ...d, objects }];
  };
  const lost = (d: Delayed) => old.has(d.id) && d.objects.some((x) => left.has(x)) && inExile(d);
  return {
    ...o,
    ...(o.mayPlay ? { mayPlay: grants(o.mayPlay) } : {}),
    ...(o.mayPlaySpent ? { mayPlaySpent: grants(o.mayPlaySpent) } : {}),
    ...(o.exiledWith ? { exiledWith: Object.fromEntries(Object.entries(o.exiledWith).filter(([x, by]) => !(iids.has(x) && before.exiledWith?.[x] === by))) } : {}),
    ...(o.delayed?.some((d) => lost(d) || kept(d) !== d || d.objects.some((x) => dug(d, x))) ? { delayed: o.delayed.map(kept).flatMap(withoutDug).flatMap((d) => { if (!lost(d)) return [d]; const objects = d.objects.filter((x) => !left.has(x)); return objects.length ? [{ ...d, objects }] : []; }) } : {}),
  };
}

function pruneMayPlay(o: RulesOverlay, grants: MayPlay[], table: TableState, inPlay: Set<string>): MayPlay[] {
  const zoneSets = new Map<string, Set<string>>();
  const inZone = (z: string) => {
    let set = zoneSets.get(z);
    if (!set) { set = new Set(table.players.flatMap((p) => (p.zones as Record<string, string[]>)[z] ?? [])); zoneSets.set(z, set); }
    return set;
  };
  const out = grants.map((m) => (m.zone ? { ...m, iids: m.iids.filter((i) => inZone(m.zone!).has(i)) } : m)).filter((m) => {
    if (!m.iids.length && !m.with) return false;
    if (!m.source || (m.until !== 'while_source_on_battlefield' && m.until !== 'while_you_control_source')) return true;
    if (!inPlay.has(m.source) || sourceChanged(o, m)) return false;
    return m.until !== 'while_you_control_source' || m.by === undefined || table.cards[m.source]?.controller === m.by;
  });
  return out.length === grants.length && out.every((m, i) => m === grants[i]) ? grants : out;
}

function printed(v: string | null | undefined): number | null {
  return v != null && /^-?\d+$/.test(v.trim()) ? Number(v) : null;
}

/**
 * 722.2b: the number of charge counters from which a station card is a creature with the power and toughness in
 * its box. The card data keeps the box as the card's power and toughness; which station symbol it sits with is
 * what the card's own reminder says ("creature at N+"), or its only symbol. Null: not such a card. 'unknown': a
 * box, several symbols and nothing that says which.
 */
export function stationCreatureAt(def: Pick<CardDef, 'typeLine' | 'oracleText' | 'power' | 'toughness'> | null | undefined): number | 'unknown' | null {
  if (!def || def.power == null || def.toughness == null || !def.oracleText || !/^station\b/im.test(def.oracleText)) return null;
  if (/\bcreature\b/i.test((def.typeLine ?? '').split(/ — | - /)[0])) return null;
  const symbols = [...def.oracleText.matchAll(/^(\d+)\+ \|/gm)].map((m) => Number(m[1]));
  if (!symbols.length) return null;
  const said = def.oracleText.match(/^station \([^)\n]*\bcreature at (\d+)\+/im);
  return said ? Number(said[1]) : symbols.length === 1 ? symbols[0] : 'unknown';
}

/**
 * Power and toughness now: printed value, then counters (613.4c), then
 * pumps. Null when the printed value isn't a plain number ("*", back faces).
 */
export function currentPT(card: CardInstance, def: CardDef, o?: RulesOverlay): { power: number; toughness: number } | null {
  // 712.8: the face that's up has its own power and toughness (a back face's, when the table's card data has them).
  const face = card.faceIndex !== 0 ? def.faces?.[card.faceIndex] : undefined;
  if (card.faceIndex !== 0 && !face) return null;
  // 722.2: a station card's box is part of its station symbol's ability, not a power and toughness of the card
  // (722.2c: none off the battlefield; on it, the layers give them from that many counters on).
  if (!face && stationCreatureAt(def) !== null) return null;
  const p = printed(face ? face.power : def.power), t = printed(face ? face.toughness : def.toughness);
  if (p === null || t === null) return null;
  const c = (card.counters['+1/+1'] ?? 0) - (card.counters['-1/-1'] ?? 0);
  let power = p + c, toughness = t + c;
  for (const x of o?.pumps ?? []) if (x.iid === card.iid) { power += x.power; toughness += x.toughness; }
  return { power, toughness };
}

/**
 * "Choose one that hasn't been chosen this turn": the modes of this permanent's ability (`face:index`) chosen this
 * turn, with their words; none for a permanent that left and came back since (400.7) or on a later turn.
 */
export function modesUsedThisTurn(o: Partial<RulesOverlay> | undefined, turn: number, iid: string, key?: string): { modes: number[]; words: string[] }[] {
  const u = o?.modesUsed?.[iid];
  if (!u || u.turn !== turn || u.entered !== (o?.entered?.[iid]?.seq ?? 0)) return [];
  return key === undefined ? Object.values(u.used) : u.used[key] ? [u.used[key]] : [];
}

/** "Choose one that hasn't been chosen": the modes of this ability chosen since this object entered (400.7), on any turn. */
export function modesEverUsed(o: Partial<RulesOverlay> | undefined, iid: string, key: string): number[] {
  return modesEver(o, iid)[key]?.modes ?? [];
}
/** … of all its abilities, with their words. */
export function modesEver(o: Partial<RulesOverlay> | undefined, iid: string): Record<string, { modes: number[]; words: string[] }> {
  const u = o?.modesUsed?.[iid];
  return u && u.entered === (o?.entered?.[iid]?.seq ?? 0) ? u.ever ?? {} : {};
}

/** Remember that these modes of this permanent's ability were chosen this turn (`ever`: and can't be again, on any turn). */
export function withModesUsed(o: RulesOverlay, turn: number, iid: string, key: string, modes: number[], words: string[], ever = false): RulesOverlay {
  const was = modesUsedThisTurn(o, turn, iid);
  const entered = o.entered?.[iid]?.seq ?? 0;
  const prev = was.length ? o.modesUsed![iid].used : {};
  const kept = modesEver(o, iid);
  const cur = (ever ? kept[key] : prev[key]) ?? { modes: [], words: [] };
  const add = modes.map((m, i) => [m, words[i] ?? `mode ${m + 1}`] as const).filter(([m]) => !cur.modes.includes(m));
  const now = { modes: [...cur.modes, ...add.map((x) => x[0])], words: [...cur.words, ...add.map((x) => x[1])] };
  const past = ever ? { ...kept, [key]: now } : kept;
  return { ...o, modesUsed: { ...(o.modesUsed ?? {}), [iid]: { turn, entered, used: ever ? prev : { ...prev, [key]: now }, ...(Object.keys(past).length ? { ever: past } : {}) } } };
}
