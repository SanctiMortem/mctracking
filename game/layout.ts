/**
 * Battlefield layout in fractions of the battlefield (0–1), so a board looks
 * the same on a phone and a tablet.
 *
 * Five fixed rows. The three in the middle are the home lines: creatures on
 * top, artifacts / enchantments / planeswalkers / battles in the middle,
 * lands at the bottom. The outer two are overflow: creatures spill upward,
 * lands downward. Each line fills from the centre outward (centre, right,
 * left, right, left …) with a fixed gap, so an early board sits in a compact
 * block in the middle of the mat instead of along its edges.
 *
 * Placement runs inside the event reducer on every phone and on the table
 * server, so it depends on the table state alone (never the screen). A card
 * is placed once, as it enters; nothing already on the battlefield is ever
 * moved, and a card the player dragged keeps its spot and blocks that slot.
 */
import type { CardDef, SeatId } from './types';

/** Top edge of each row. */
export const ROWS = [0.02, 0.215, 0.41, 0.605, 0.8] as const;
export const LAND_ROW = ROWS.length - 1;
/** Card width as a fraction of the battlefield width. */
export const CARD_WIDTH = 0.085;
/** Card height as a fraction of the battlefield height (a 1700 × 1050 mat, card ratio 680:488). */
export const CARD_HEIGHT = (CARD_WIDTH * 1700 * (680 / 488)) / 1050;
/** Left edge of the centre slot. */
export const CENTER_X = 0.5 - CARD_WIDTH / 2;
/** Horizontal step between neighbouring slots: a card and a gap (a tapped neighbour still fits). */
export const COL_STEP = 0.105;
/** Slots on each side of the centre one. */
export const SIDE_SLOTS = 4;
export const COLUMNS = SIDE_SLOTS * 2 + 1;
/** Offset of each card on a pile (same land, identical tokens), and how many offsets a pile shows. */
export const STACK_OFFSET = 0.01;
export const STACK_MAX = 3;

/** Home line of each lane, then the overflow lines it may use, best first. */
const LANE_ROWS: Record<Lane, number[]> = {
  creature: [1, 0],
  other: [2, 0, LAND_ROW],
  land: [3, LAND_ROW],
};

export function isLand(def: CardDef | undefined, faceIndex = 0): boolean {
  return /\bLand\b/.test(typeLineOf(def, faceIndex));
}

function typeLineOf(def: CardDef | undefined, faceIndex = 0): string {
  return def?.faces?.[faceIndex]?.typeLine ?? def?.typeLine?.split('//')[faceIndex]?.trim() ?? def?.typeLine?.split('//')[0] ?? '';
}

export type Lane = 'creature' | 'other' | 'land';

/**
 * Which lane a card goes to, by the face it enters on. A land creature (Dryad Arbor) counts as a land;
 * a face-down card is always a creature (it is a 2/2 to everyone: its real type must not show, 708.2).
 */
export function laneOf(def: CardDef | undefined, faceIndex = 0, faceDown = false): Lane {
  if (faceDown) return 'creature';
  if (isLand(def, faceIndex)) return 'land';
  return /\bCreature\b/.test(typeLineOf(def, faceIndex)) ? 'creature' : 'other';
}

/** Left edge of slot `k` of a line: 0 is the centre, then right, left, right, left … */
export function slotX(k: number): number {
  const side = Math.ceil(k / 2) * (k % 2 === 1 ? 1 : -1);
  return round(CENTER_X + side * COL_STEP);
}

function round(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function clampX(x: number): number {
  return round(Math.min(Math.max(x, 0), 1 - CARD_WIDTH));
}

/** Rows a dragged card may rest on between two lines: a quarter of a line apart, so a card can sit just above or below another. */
const ROW_SNAPS = 4;

/**
 * Nearest neat spot for a dragged card: columns snap to half a slot from the centre; rows snap to a
 * quarter of a line (cards placed by the table itself always start on a full line).
 */
export function snapPosition(pos: { x: number; y: number }): { x: number; y: number } {
  const top = ROWS[0];
  const bottom = ROWS[ROWS.length - 1];
  const step = (ROWS[1] - ROWS[0]) / ROW_SNAPS;
  const y = round(Math.min(Math.max(top + Math.round((pos.y - top) / step) * step, top), bottom));
  const half = COL_STEP / 2;
  return { x: clampX(CENTER_X + Math.round((pos.x - CENTER_X) / half) * half), y };
}

/** The part of a table placement looks at. */
interface PlaceState {
  cards: Record<string, { iid: string; defId: string; pos: { x: number; y: number } | null; attachedTo: string | null; isToken: boolean; faceDown: boolean; copyOf?: string }>;
  defs: Record<string, CardDef>;
  players: { zones: { battlefield: string[]; phased?: string[] } }[];
}

export interface PlaceOptions {
  /** It enters face down: creature lane, never on a pile (its identity is hidden). */
  faceDown?: boolean;
  /** The face it enters on (a modal double-faced card's back). */
  faceIndex?: number;
  /** A token: joins a pile of identical tokens. */
  token?: boolean;
  /** For a token copy: what it copies (identical tokens copy the same thing). */
  copyOf?: string;
  /** Cards to leave out when looking for room (a host that is leaving). */
  ignore?: string[];
}

/** Two cards closer than this horizontally on the same row share a slot. */
const SAME_SLOT_X = 0.07;
const SAME_ROW_Y = 0.12;

/**
 * Where a card goes when it is put onto the battlefield without being dragged to a spot: a land joins a
 * pile of the same land, a token joins identical tokens, anything else takes the centre-most free slot of
 * its lane's home line, then of its overflow lines. Room is read from the mat the card is drawn on (the
 * seat's battlefield and phased-out cards, by zone; a stolen card stays on its owner's mat).
 */
export function autoPlace(state: PlaceState, seat: SeatId, defId: string, opts: PlaceOptions = {}): { x: number; y: number } {
  const ignore = new Set(opts.ignore ?? []);
  const zones = state.players[seat]?.zones;
  const ids = zones ? [...zones.battlefield, ...(zones.phased ?? [])] : [];
  const here = ids
    .map((id) => state.cards[id])
    .filter((c): c is PlaceState['cards'][string] & { pos: { x: number; y: number } } => !!c && !!c.pos && !c.attachedTo && !ignore.has(c.iid));
  const lane = laneOf(state.defs[defId], opts.faceIndex ?? 0, !!opts.faceDown);

  // Piles: the same land, or identical tokens (one slot, drawn as one card with a count when grouped).
  if (!opts.faceDown && (lane === 'land' || opts.token)) {
    const twins = here.filter((c) => c.defId === defId && !c.faceDown && (opts.token
      ? c.isToken && (c.copyOf ?? '') === (opts.copyOf ?? '')
      : !c.isToken));
    if (twins.length > 0) {
      const base = twins[0];
      const onPile = twins.filter((c) => Math.abs(c.pos.y - base.pos.y) < 0.02 && c.pos.x >= base.pos.x - 0.001 && c.pos.x - base.pos.x <= STACK_OFFSET * STACK_MAX + 0.001);
      return { x: clampX(base.pos.x + Math.min(onPile.length, STACK_MAX) * STACK_OFFSET), y: base.pos.y };
    }
  }

  const taken = (x: number, y: number) => here.some((c) => Math.abs(c.pos.y - y) < SAME_ROW_Y && Math.abs(c.pos.x - x) < SAME_SLOT_X);
  const rows = LANE_ROWS[lane];
  for (const r of rows) {
    for (let k = 0; k < COLUMNS; k++) {
      const x = slotX(k);
      if (!taken(x, ROWS[r])) return { x, y: ROWS[r] };
    }
  }
  // Every line it may use is full: pile on the outermost slot of its home line.
  const r = rows[0];
  const count = here.filter((c) => Math.abs(c.pos.y - ROWS[r]) < SAME_ROW_Y).length;
  return { x: clampX(slotX(COLUMNS - 1) + (count % (STACK_MAX + 1)) * STACK_OFFSET), y: ROWS[r] };
}
