/**
 * Virtual table — shared game types (docs/VIRTUAL_TABLE_PLAN.md §3.3).
 *
 * Plain TypeScript, no React and no network: the phone runs this for solo
 * play (Phase 1) and the table server will run the same code as the
 * authority (Phase 2). There is no rules engine — nothing here decides what
 * is legal in Magic, only what is possible (the card is in that zone, the
 * library is not empty…).
 */

export type SeatId = number;

export type ZoneId = 'library' | 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'command';

export const ZONES: readonly ZoneId[] = [
  'library',
  'hand',
  'battlefield',
  'graveyard',
  'exile',
  'command',
];

/** One face of a double-faced card (transform, modal DFC…). */
export interface CardFace {
  name: string;
  typeLine: string | null;
  oracleText: string | null;
  imageNormal: string | null;
  imageSmall: string | null;
  /** Rules engine: this face's own printed values (712.8: a back face's power, toughness, loyalty, mana cost). Absent on tables made before they were kept. */
  power?: string | null;
  toughness?: string | null;
  loyalty?: string | null;
  /** This face's own mana cost ("{1}{R}"), when known: a modal double-faced card's back face is cast for it (712.11b). */
  manaCost?: string | null;
  /** This face's own colours (from its mana cost or colour indicator), when known: a back face is not the front's colour (712.6). */
  colors?: string[];
}

/** What a card is — shared by every copy of it in the game. */
export interface CardDef {
  /** cards.id for a real card; `token:…` for a token made during the game. */
  id: string;
  name: string;
  typeLine: string | null;
  oracleText: string | null;
  imageNormal: string | null;
  imageSmall: string | null;
  /** Set only for cards with a separate back image (transform, modal DFC). */
  faces: CardFace[] | null;
  /** Mana cost as printed ("{2}{G}{G}"), when known: the rules engine's pay sheet. */
  manaCost?: string | null;
  /** Mana value (202.3), when known; the rules engine needs it for "mana value 3 or less". */
  manaValue?: number | null;
  /** Shown on tokens without an image ("2/2"). */
  power?: string | null;
  toughness?: string | null;
  /** Starting loyalty of a planeswalker, when known (rules engine). */
  loyalty?: string | null;
  /** Scryfall oracle id: the key of the card's rules record (rules engine). */
  oracleId?: string | null;
  colors: string[];
  /** The card's colour identity as the card data gives it (903.4: both faces, colour indicators included), when known. */
  colorIdentity?: string[];
  /**
   * Tokens the rules engine made: the name of the card whose spell or ability made them (public: it
   * resolved on the stack). The phone uses it to find the token printing that card links to.
   */
  madeBy?: string;
}

/** One physical card in this game. */
export interface CardInstance {
  /**
   * This card in this game. In multiplayer (Phase 2) a card gets a new id
   * each time it enters a hidden zone, so nobody can follow it.
   */
  iid: string;
  defId: string;
  owner: SeatId;
  controller: SeatId;
  tapped: boolean;
  faceDown: boolean;
  /** The number in its public name while it is face down ("Face-down creature 3"): its own for as long as it stays so, and never given to another. */
  faceNo?: number;
  /** Exiled face down by an effect that lets nobody look at it (406.3): hidden from every seat, its owner's too, while it stays in exile. */
  unseen?: boolean;
  /**
   * Exiled face down under a hideaway permanent: players who controlled that permanent and stopped (it was
   * stolen back, it left the battlefield). 406.3: once allowed to look, they keep looking while it stays in exile.
   */
  lookers?: SeatId[];
  /** 0 = front, 1 = back. */
  faceIndex: number;
  /** '+1/+1', '-1/-1', 'loyalty', 'charge', or a custom label → amount. */
  counters: Record<string, number>;
  /** The battlefield card this one is attached to (auras, equipment). */
  attachedTo: string | null;
  /** Battlefield position as fractions (0–1) of the battlefield, so it fits any screen. */
  pos: { x: number; y: number } | null;
  isToken: boolean;
  /** Set on a player's commanders when the table is created (903.3); stays through zone changes. */
  commander?: boolean;
  /**
   * It's a copy of this card definition (707.2): it looks like and is that card. Set by
   * `become_copy` (Clone) or when a token copies a copy; cleared when it changes zones.
   */
  copyOf?: string;
  /** Rules engine: the face this card itself had up before it took the face of the double-faced permanent it copies (707.8); it comes back when the copy ends. */
  ownFace?: number;
  /** Rules engine: it became monstrous (701.37b); stays until it leaves the battlefield. */
  monstrous?: true;
  /** Goaded by these seats (701.15): until each one's next turn, it attacks each combat if able, and not them if able. */
  goadedBy?: SeatId[];
  /**
   * Rules engine: choices made for this permanent and what it remembers while it stays (607): the
   * creature type, colour, card type, card name, player or number chosen as it entered or as an
   * ability resolved ("creature_type" → "Elf"), and a Class's level ("level" → "2"). Cleared when it changes zones.
   */
  chosen?: Record<string, string>;
}

export interface PlayerState {
  seat: SeatId;
  name: string;
  life: number;
  poison: number;
  /** Rules engine: this player lost or conceded (104.3, 800.4); they take no more part. */
  lost?: LossReason;
  /** Counters this player has other than poison (energy, experience…), by kind. */
  counters?: Record<string, number>;
  /** How many times this player tried to draw from an empty library, over the game (for 704.5b). */
  failedDraws?: number;
  /** Venturing (701.49): the dungeon this player is in and the room they are on. */
  dungeon?: { name: string; room: string };
  /** Dungeons this player completed (309.7), for "if you've completed a dungeon". */
  dungeonsDone?: string[];
  /**
   * Card ids per zone. Library: index 0 is the top card.
   * `phased` (rules engine, present only once something phased out): this player's phased-out
   * permanents (702.26). They keep everything about them (counters, attachments, tapped) but are in
   * no real zone: treated as though they don't exist until they phase in.
   */
  zones: Record<ZoneId, string[]> & { phased?: string[] };
  /**
   * Combat damage this player took from each commander over the game (903.10a), keyed
   * `${ownerSeat}:${defId}` (rules/sba/commander.ts `commanderKey`). 21 from one → they lose (704.6c).
   */
  commanderDamage?: Record<string, number>;
  /** How many times each commander left the command zone to be cast (tax = 2 × this). */
  commanderCasts: Record<string, number>;
  /** "Play with the top card of your library revealed". */
  topRevealed: boolean;
  /**
   * Seats this player shows their hand to, by hand ("Show my hand to Ana": only the hand's owner sets it; logged).
   * Absent when nobody. Those seats get the hand's cards in their view (game/view.ts) until the owner stops.
   */
  handShownTo?: SeatId[];
  mulligans: number;
  /** Mulligan phase: kept the hand; `toBottom` cards still to put on the bottom. */
  kept: boolean;
  toBottom: number;
}

export type Phase = 'mulligan' | 'playing';

/**
 * Steps of a turn, in order (500.1). The combat steps are placeholders until
 * combat is modelled (rules engine phase E4); main1/main2 are the main phases.
 */
export type Step =
  | 'untap' | 'upkeep' | 'draw'
  | 'main1'
  | 'beginning_of_combat' | 'declare_attackers' | 'declare_blockers' | 'combat_damage' | 'end_of_combat'
  | 'main2'
  | 'end' | 'cleanup';

export const STEPS: readonly Step[] = [
  'untap', 'upkeep', 'draw', 'main1',
  'beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat',
  'main2', 'end', 'cleanup',
];

/**
 * How a spell was cast (601.2), as the player tells the table. Every field is optional:
 * casting stays one tap, and the rules engine asks for what it needs and wasn't given.
 * Public once the spell is cast.
 */
export interface CastInfo {
  /** Cards exiled as a cost of this spell (behold and exile): "the exiled card" of the permanent it becomes (607.2). */
  costExiled?: string[];
  /** Zone it was cast from (default: hand). 'library' = from the top of the library. */
  from?: ZoneId;
  /** The value chosen for X (107.3). */
  x?: number;
  /** Times kicked: 1 for kicker, more for multikicker (702.33). */
  kicked?: number;
  /** An alternative or additional cost it was cast with. */
  alt?: 'flashback' | 'overload' | 'evoke' | 'dash' | 'buyback' | 'escape' | 'madness' | 'foretell' | 'miracle' | 'emerge' | 'spectacle' | 'surge' | 'blitz' | 'plot' | 'disturb' | 'retrace' | 'aftermath' | 'warp' | 'impending' | 'cleave' | 'other' | 'bestow' | 'prototype' | 'sneak' | /** 702.133a: cast from the graveyard by discarding a card (exiled as it leaves the stack). */ 'jump-start' | /** 702.62a: cast from exile as its last time counter was removed. */ 'suspend' | /** 702.196a: an instant or sorcery cast from the graveyard, returning a creature its player controls to hand (exiled as it leaves the stack). */ 'beam me up';
  /** Without paying its mana cost (118.9). */
  free?: boolean;
  /** Mana spent to cast it, and its colours if the player entered them (W U B R G C). */
  manaSpent?: number;
  manaColors?: string[];
  /** Commander tax paid (903.8). */
  commanderTax?: number;
  /** A split card (709.3): the half cast (0 or 1), or 'fuse' for both (702.102). */
  half?: 0 | 1 | 'fuse';
  /**
   * Cast face down for {3} (morph 702.37c, megamorph, disguise 702.168a), or put onto the battlefield
   * face down (manifest 701.40, cloak 701.58): how, for turning it face up and for disguise/cloak's ward {2}.
   */
  faceDown?: 'morph' | 'megamorph' | 'disguise' | 'manifest' | 'cloak';
  /**
   * Rules engine: type lines of the permanents whose mana abilities paid for it ("mana from a Treasure
   * was spent to cast it"), and their ids. `manaFromUnsure`: other mana was floating too and not all of
   * it was spent, so the engine can't say which mana paid.
   */
  manaFrom?: string[];
  manaFromIds?: string[];
  manaFromUnsure?: boolean;
  /** How much mana each of `manaFrom` made, and how much of the floating mana the spell took (for "each mana from a Treasure spent to cast it"). */
  manaFromCounts?: number[];
  manaFromSpent?: number;
  /** Rules engine: the effect that let it be cast says "if that spell would be put into a graveyard, exile it instead"; the engine's word, never the phone's. */
  exileAfter?: boolean;
  /** Bargained (702.166a): whether the optional sacrifice was paid as it was cast (absent: the engine didn't ask). */
  bargained?: boolean;
  /** Gift (702.174): the opponent promised a gift as it was cast; null: asked, and no gift was promised. */
  gift?: SeatId | null;
  /** Rules engine: a modal double-faced card cast as its back face (712.11b); it enters with that face up. */
  face?: number;
  /** Rules engine: mana spent on it says it can't be countered (Cavern of Souls, 106.6). */
  cantBeCountered?: boolean;
  /** Rules engine: counters the mana spent on it says it enters with (Opal Palace, 106.6); each amount is worked out as it enters. */
  entersWith?: { counter: string; amount: unknown }[];
  /** Rules engine: the creatures tapped to convoke it (702.51), and each one's creature types as it was cast (['*']: every type). */
  convoked?: string[];
  convokedTypes?: Record<string, string[]>;
  /** Rules engine: cast for the card's own printed "you may pay … rather than pay this spell's mana cost" (118.9). */
  ownAlt?: boolean;
  /** Rules engine: cast from a graveyard or exile through the card's own "you may cast this card from …" (601.3). */
  ownPermission?: boolean;
  /** With `alt`, when the card has that way of casting at more than one cost (printed warp and a granted warp): the cost chosen (118.9a). */
  altCost?: string;
  /** Rules engine: an effect gave it split second as it was cast (702.61a); the engine's word, never the phone's. */
  splitSecond?: boolean;
  /** Replicate (702.56a): how many times its replicate cost was paid (absent: not asked yet). */
  replicated?: number;
  /** Squad (702.157a): how many times its squad cost was paid (absent: not asked yet). */
  squad?: number;
  /** Offspring (702.175a): whether its offspring cost was paid as it was cast (absent: the engine didn't ask). */
  offspring?: boolean;
  /** Rules engine: cast for its sneak cost (702.190b): what the unblocked creature returned to pay it was attacking. */
  sneakAttacks?: { defender: SeatId; planeswalker?: string };
  /** How many permanents were sacrificed for its "sacrifice any number of …" additional cost (601.2b); the engine's word. */
  sacrificed?: number;
  /** 601.2b: which way a "discard a card or pay {5}" additional cost is paid (its option's number), chosen before the total is worked out. */
  costChoice?: number;
  /** Emerge (702.119c): the permanent chosen to sacrifice as the emerge cost was announced; its mana value comes off the total. */
  emergeWith?: string;
}

export type LossReason = 'life' | 'poison' | 'commander_damage' | 'empty_library' | 'conceded' | 'card_effect' | 'other_won';

/** The rules engine's own state, as plain JSON (rules/engine/live.ts). */
export type EngineSnapshot = { readonly [key: string]: unknown };

export interface TableState {
  defs: Record<string, CardDef>;
  cards: Record<string, CardInstance>;
  players: PlayerState[];
  phase: Phase;
  turn: number;
  activeSeat: SeatId;
  /**
   * Rules engine only: the current step. Undefined when the engine is off
   * (solo goldfish play), where "Next turn" untaps and draws in one go.
   */
  step?: Step;
  /** The monarch (724) and who has the initiative (725), when someone does. */
  monarch?: SeatId;
  initiative?: SeatId;
  /**
   * Rules engine state (the stack, effects beside the table, the question being asked), set
   * whole by `rules` events so it syncs and undoes like the table. Opaque here: rules/ owns it.
   */
  rules?: EngineSnapshot;
  /** How many cards were put face down so far, on the battlefield and in exile (`CardInstance.faceNo`). */
  faceDownCount?: { field: number; exile: number };
  /** Next number used to mint a card id. */
  nextIid: number;
  /** Number of events applied so far. */
  seq: number;
  /**
   * Multiplayer (Phase 2): a card gets a new id each time it enters a hand or
   * a library, so nobody can follow it into a hidden zone (plan §3.4). Off
   * for solo play, where nothing is hidden.
   */
  hiddenIds?: boolean;
}

/**
 * Something that happened at the table. Events carry every random outcome
 * (shuffle orders, dice) so applying them is deterministic: the same events
 * always rebuild the same state, which is what undo, rewind and reconnect
 * rely on.
 */
export type TableEvent =
  | { type: 'shuffle'; seat: SeatId; order: string[] }
  | { type: 'draw'; seat: SeatId; count: number; /** The card that said to draw, for the line in the log: only one everybody can see (never face down, nor in a hand or library). */ by?: string; /** The player already chose to draw these rather than replace each (614.11): not asked again. */ asked?: true }
  | {
      type: 'move';
      seat: SeatId;
      iids: string[];
      to: ZoneId;
      /** Rules engine: a commander's owner already chose that it goes there, not to the command zone (903.9b): not asked again. */
      asked?: true;
      /** Library only: where the cards go. The first id ends up highest. */
      where?: 'top' | 'bottom';
      /** Library only, from the top: so many cards stay above it ("third from the top": 2). */
      under?: number;
      /** Rules engine: the cards of a player who left the game leave with them (800.4a); the log says so, not where the table keeps them. */
      leftGame?: boolean;
      /** Rules engine: the cards enter the battlefield tapped (the event after this one taps them): said in this line. */
      entersTapped?: true;
      /** Rules engine: a scry or surveil (701.22, 701.25) that keeps these on top, of the `of` cards looked at. */
      kept?: { by: 'scry' | 'surveil'; of: number };
      /** Rules engine: a card that already moved in the same step (a countered commander going on to the command zone): it left the stack before. */
      again?: true;
      /** Rules engine, to a library that is shuffled right after ("shuffle it into its owner's library"): no place in it to tell. */
      shuffled?: boolean;
      /** Rules engine: put there in a random order (cascade's rest, 702.85a): the log names them in alphabetical order, never in the order they lie. */
      random?: boolean;
      /** Battlefield only, one per card. */
      positions?: ({ x: number; y: number } | null)[];
      /** Rules engine: these permanents were sacrificed (701.21), not just put there. */
      sacrifice?: boolean;
      /** Rules engine: these permanents are being destroyed (701.8): regeneration can replace it; `noRegen`: "can't be regenerated". */
      destroy?: boolean;
      /** With `destroy`: whose spell or ability destroys them (Karmic Justice). */
      destroyBy?: SeatId;
      noRegen?: boolean;
      /** Rules engine, to exile: a spell cast from a library, on the stack (601.2a); the table keeps its card in exile meanwhile. */
      asSpell?: boolean;
      /** Rules engine: a land played from hand as the turn's land drop (305.1), not put onto the battlefield. */
      played?: boolean;
      /** Rules engine, with `faceDown` to exile: no player may look at the card, its owner included (406.3). */
      unseen?: boolean;
      /** Rules engine: put there by a spell's or ability's effect (Kaalia), not played or cast. */
      put?: boolean;
      /** This move is a spell being cast (601), with how it was cast. All of it optional. */
      cast?: CastInfo;
      /** Rules engine: these cards were discarded (701.9), though a replacement effect puts them somewhere other than the graveyard (madness, 702.35a). */
      discarded?: boolean;
      /** Rules engine: a spell leaving the stack (it resolved, fizzled or was countered); its cast was already reported. */
      resolved?: boolean;
      /** Rules engine: the cards keep their counters (Skullbriar: "counters remain on it as it moves…"); never to hand or library. */
      keepCounters?: boolean;
      /**
       * Battlefield only: the cards enter face down as 2/2 creatures (manifest 701.40, cloak 701.58).
       * Phase 2: only their controller may see what they are (708.5).
       */
      faceDown?: boolean;
    }
  | { type: 'mill'; seat: SeatId; count: number; /** What replaces the number was already applied to it (614.5): not again. */ asked?: true }
  | {
      type: 'tap'; seat: SeatId; iids: string[]; tapped: boolean;
      /** Rules engine: tapped to pay mana (a mana ability, 605), so "whenever … is tapped for mana" triggers. */
      forMana?: boolean;
      /** Rules engine: the permanent enters tapped (614.1d, 110.5b); nothing tapped it. */
      enters?: true;
      /** With `enters`: the line of its entering says so already. */
      told?: true;
    }
  | { type: 'untap_all'; seat: SeatId }
  | { type: 'flip'; seat: SeatId; iid: string; faceDown: boolean }
  | { type: 'transform'; seat: SeatId; iid: string; /** It comes onto the battlefield with that face up: it didn't transform (701.27a, 712.14a). */ enters?: true }
  | { type: 'counter'; seat: SeatId; iid: string; kind: string; delta: number; /** Rules engine: put as a cost (a loyalty ability's +N), not by an effect ("if an effect would put counters" doesn't see it). */ cost?: boolean; /** Rules engine: put by a turn-based action (715.3c), not by an effect either. */ turnBased?: true; /** Rules engine: doubling (701.10e): `delta` is set to what is there when it happens, after the replacements of the counters put just before. Never in a recorded event. */ double?: true }
  | { type: 'attach'; seat: SeatId; iid: string; to: string | null }
  /** Rules engine: a cast taken back (734.1): these public cards are again just as they were, each in its zone at its place (a Treasure sacrificed for mana). */
  | { type: 'put_back'; seat: SeatId; cards: { card: CardInstance; seat: SeatId; zone: ZoneId; at: number }[] }
  | { type: 'arrange'; seat: SeatId; iid: string; pos: { x: number; y: number } }
  | {
      type: 'token_create';
      seat: SeatId;
      def: CardDef;
      count: number;
      positions?: ({ x: number; y: number } | null)[];
      /** Rules engine: the tokens enter tapped ("create a tapped Treasure token"), however many replacement effects make. */
      tapped?: boolean;
      /** Rules engine: an emblem (114): made in the command zone, where it stays for the rest of the game. */
      emblem?: boolean;
      /** Rules engine: a copy of a permanent spell becoming a token as it resolves: it isn't "created" (111.13, 608.3f). */
      notCreated?: boolean;
      /** Rules engine: a copy of a double-faced permanent whose back face was up as it left (707.8a): the token has that face up. */
      faceIndex?: number;
    }
  | { type: 'copy'; seat: SeatId; iid: string; pos?: { x: number; y: number } | null }
  /**
   * The picture of a kind of token (every token with this def, at every seat): set by the phone of a
   * player who controls one, after looking it up on Scryfall or picking it ("Change art…"). Looks
   * only: nothing about the game changes, it's no undo step, and null images go back to the plain card.
   */
  | { type: 'token_art'; seat: SeatId; defId: string; imageNormal: string | null; imageSmall: string | null }
  | { type: 'top_revealed'; seat: SeatId; on: boolean }
  /** `seat` shows its hand to these seats from now on (replaces the earlier list; empty: to nobody). */
  | { type: 'hand_shown'; seat: SeatId; to: SeatId[] }
  | { type: 'life'; seat: SeatId; delta: number }
  // Rules engine: turn structure. `seat` is the active player. The untap and draw
  // of a turn are their own events (untap_all, draw), made by the engine in those steps.
  | { type: 'begin_turn'; seat: SeatId }
  | { type: 'step'; seat: SeatId; step: Step }
  | { type: 'player_lost'; seat: SeatId; reason: LossReason }
  /**
   * A seat searched its own library (701.19) and took these cards out: each goes to `to`
   * (tapped onto the battlefield when the card says so). An empty list means it found
   * nothing, which is always allowed. A shuffle is its own event, after this one.
   * Phase 2: only the searching seat sees the library; others see the found cards only
   * when `reveal` is set or they go somewhere public.
   */
  | { type: 'search_library'; seat: SeatId; found: { iid: string; to: ZoneId; tapped?: boolean }[]; reveal?: boolean }
  /**
   * A seat shows cards from its hand or library to everyone (701.20). Nothing moves; it's
   * the record that these cards were seen. Phase 2: every seat may see these ids now.
   */
  | { type: 'reveal'; seat: SeatId; iids: string[] }
  /** A permanent becomes a copy of a card definition (Clone, 707.2); `of: null` stops it being one. */
  | { type: 'become_copy'; seat: SeatId; iid: string; of: string | null; /** The face that is up on the double-faced permanent it copies (707.8). */ face?: number }
  /** Rules engine: a continuous effect changed who controls a permanent (layer 2). */
  | { type: 'control'; seat: SeatId; iid: string; controller: SeatId }
  /**
   * Phasing (702.26): these permanents phase out (with everything attached to them, 702.26h) or
   * phase back in. Not a zone change: nothing triggers, counters and attachments stay.
   */
  | { type: 'phase'; seat: SeatId; iids: string[]; out: boolean }
  /** A choice remembered on a permanent ("creature_type" → "Elf"; "level" → "2"); `value: null` forgets it. */
  | { type: 'choose'; seat: SeatId; iid: string; key: string; value: string | null }
  /** `seat` goads these creatures (701.15): they're goaded until `seat`'s next turn. */
  | { type: 'goad'; seat: SeatId; iids: string[]; /** Rules engine: these stop being goaded by `seat` (800.4m: the goading player left and their next turn would have begun). */ end?: boolean }
  /** A permanent becomes monstrous (701.37); its +1/+1 counters are their own event. */
  | { type: 'monstrous'; seat: SeatId; iid: string; /** By hand: it is no longer monstrous (a mark set by mistake). */ off?: true }
  /** `seat` becomes the monarch (724) or takes the initiative (725). */
  | { type: 'designation'; seat: SeatId; which: 'monarch' | 'initiative' }
  /**
   * Venture (701.49): `seat` moves to `room` of `dungeon` (entering it when starting a new one).
   * `completed`: the dungeon is finished and leaves the game (309.7, 704.5t).
   */
  | { type: 'venture'; seat: SeatId; dungeon: string; room: string }
  | { type: 'dungeon_completed'; seat: SeatId }
  /** The rules engine's state after a step (null: the engine was switched off). Never sent by a phone. */
  | { type: 'rules'; seat: SeatId; state: EngineSnapshot | null }
  | { type: 'poison'; seat: SeatId; delta: number; /** Rules engine: the player who gives the counters ("if you would put counters on a player"). */ by?: SeatId }
  /** Counters a player has other than poison (122.1: energy, experience, rad, ticket…). */
  | { type: 'player_counter'; seat: SeatId; kind: string; delta: number; /** Rules engine: the player who gives the counters. */ by?: SeatId }
  /**
   * Commander damage `to` took from one commander (`commander` = `${ownerSeat}:${defId}`), entered by
   * hand or dealt in combat by the rules engine. Reaching 21 makes `to` lose (704.6c).
   */
  | { type: 'commander_damage'; seat: SeatId; to: SeatId; commander: string; delta: number; /** Rules engine: the player can't lose the game right now (104.3), so 21 doesn't mark them lost here; the engine's own check does when that ends. */ noLoss?: boolean }
  | { type: 'mulligan'; seat: SeatId; order: string[] }
  | { type: 'keep'; seat: SeatId }
  | { type: 'dice'; seat: SeatId; sides: number; result: number; /** One of `sides` things picked at random (never a coin, though there may be two). */ pick?: true }
  /**
   * Who takes the first turn (103.1), decided by a roll when the rules engine starts a table of two
   * or more: `seat` won. `rounds` are the rolls (a d20 each), one round per entry as [seat, result]
   * pairs; a tie for the highest rolls again, among the tied seats only. Made by the engine, never by a phone.
   */
  | { type: 'starting_player'; seat: SeatId; rounds: [SeatId, number][][] }
  | { type: 'next_turn'; seat: SeatId }
  /**
   * Rules engine, by hand (rules/engine/byHand.ts): the game log's line for something a player did by hand to
   * another player's things or turn ("By hand, on Ana's Grizzly Bears: destroyed"); `seat` did it. Changes
   * nothing. Written by the engine, never sent by a phone. Names public things only.
   */
  | { type: 'hand_note'; seat: SeatId; text: string; /** Rules engine: a spell becoming cast (601.2i), or its cast taken back: said as it happens, before anything answers it. */ cast?: true }
  /** A correction by hand of how many times a commander was cast from the command zone (903.8: its tax is 2 × this). */
  | { type: 'commander_casts'; seat: SeatId; defId: string; delta: number }
  // Multiplayer log entries (Phase 2): nothing changes on the board, but the
  // table records that a seat looked at its library. The server alone knows
  // which cards were seen; it keeps them out of every message.
  | { type: 'look_top'; seat: SeatId; count: number }
  | { type: 'search'; seat: SeatId };

export type TableEventType = TableEvent['type'];

/** A deck ready to sit down with: what the table needs to build a library. */
export interface TableDeck {
  deckId: string;
  name: string;
  /** Cards that start in the library, with how many copies. */
  library: { def: CardDef; quantity: number }[];
  /** Cards that start in the command zone. */
  commanders: CardDef[];
}
