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
  /** Shown on tokens without an image ("2/2"). */
  power?: string | null;
  toughness?: string | null;
  colors: string[];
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
  /** 0 = front, 1 = back. */
  faceIndex: number;
  /** '+1/+1', '-1/-1', 'loyalty', 'charge', or a custom label → amount. */
  counters: Record<string, number>;
  /** The battlefield card this one is attached to (auras, equipment). */
  attachedTo: string | null;
  /** Battlefield position as fractions (0–1) of the battlefield, so it fits any screen. */
  pos: { x: number; y: number } | null;
  isToken: boolean;
}

export interface PlayerState {
  seat: SeatId;
  name: string;
  life: number;
  poison: number;
  /** Card ids per zone. Library: index 0 is the top card. */
  zones: Record<ZoneId, string[]>;
  /** How many times each commander left the command zone to be cast (tax = 2 × this). */
  commanderCasts: Record<string, number>;
  /** "Play with the top card of your library revealed". */
  topRevealed: boolean;
  mulligans: number;
  /** Mulligan phase: kept the hand; `toBottom` cards still to put on the bottom. */
  kept: boolean;
  toBottom: number;
}

export type Phase = 'mulligan' | 'playing';

export interface TableState {
  defs: Record<string, CardDef>;
  cards: Record<string, CardInstance>;
  players: PlayerState[];
  phase: Phase;
  turn: number;
  activeSeat: SeatId;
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
  | { type: 'draw'; seat: SeatId; count: number }
  | {
      type: 'move';
      seat: SeatId;
      iids: string[];
      to: ZoneId;
      /** Library only: where the cards go. The first id ends up highest. */
      where?: 'top' | 'bottom';
      /** Battlefield only, one per card. */
      positions?: ({ x: number; y: number } | null)[];
    }
  | { type: 'mill'; seat: SeatId; count: number }
  | { type: 'tap'; seat: SeatId; iids: string[]; tapped: boolean }
  | { type: 'untap_all'; seat: SeatId }
  | { type: 'flip'; seat: SeatId; iid: string; faceDown: boolean }
  | { type: 'transform'; seat: SeatId; iid: string }
  | { type: 'counter'; seat: SeatId; iid: string; kind: string; delta: number }
  | { type: 'attach'; seat: SeatId; iid: string; to: string | null }
  | { type: 'arrange'; seat: SeatId; iid: string; pos: { x: number; y: number } }
  | {
      type: 'token_create';
      seat: SeatId;
      def: CardDef;
      count: number;
      positions?: ({ x: number; y: number } | null)[];
    }
  | { type: 'copy'; seat: SeatId; iid: string; pos?: { x: number; y: number } | null }
  | { type: 'top_revealed'; seat: SeatId; on: boolean }
  | { type: 'life'; seat: SeatId; delta: number }
  | { type: 'poison'; seat: SeatId; delta: number }
  | { type: 'mulligan'; seat: SeatId; order: string[] }
  | { type: 'keep'; seat: SeatId }
  | { type: 'dice'; seat: SeatId; sides: number; result: number }
  | { type: 'next_turn'; seat: SeatId }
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
