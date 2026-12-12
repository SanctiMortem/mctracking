/**
 * Face-down cards' public names (708.2, 708.5): everyone but the controller sees "Face-down creature 1",
 * "Face-down creature 2" … in every shared line: the log, the engine's notes and questions, the stack,
 * the combat lines. Numbered by the order the cards came into the game (stable while they stay face
 * down); the board shows the controller the real card.
 */
import type { CardDef, TableState } from './types';
import { HIDDEN_DEF_ID } from './view';

/**
 * What a copy of a face-down permanent is (707.2, 708.2a): its copiable values are the face-down
 * ones, a 2/2 creature with no name, text, types, colour or cost. Never the hidden card.
 */
export const FACE_DOWN_COPY_DEF: CardDef = {
  id: 'token:face-down-copy', name: 'Nameless creature', typeLine: 'Creature', oracleText: null, imageNormal: null, imageSmall: null,
  faces: null, manaCost: null, manaValue: 0, power: '2', toughness: '2', colors: [],
};

const order = (iid: string) => Number(iid.replace(/\D/g, '')) || 0;

/** The face-down cards at the table now (on the battlefield, or a face-down spell waiting in a hand). */
function faceDownCards(state: TableState): string[] {
  return Object.keys(state.cards).filter((iid) => state.cards[iid]?.faceDown).sort((a, b) => order(a) - order(b) || a.localeCompare(b));
}

/** "Face-down creature 2", or null when the card isn't face down. */
export function faceDownName(state: TableState, iid: string): string | null {
  if (!state.cards[iid]?.faceDown) return null;
  const n = faceDownCards(state).indexOf(iid) + 1;
  return `Face-down creature ${n || 1}`;
}

/**
 * The card a permanent shows: the card it is a copy of (707.2: Clone, Scion of the Ur-Dragon) when
 * that def is at hand, else its own. Face-down cards show their own (hidden) def.
 */
export function shownDef(state: TableState, card: { defId: string; copyOf?: string; faceDown?: boolean } | undefined) {
  if (!card) return undefined;
  return (card.copyOf && !card.faceDown ? state.defs[card.copyOf] : undefined) ?? state.defs[card.defId];
}

/** The name everyone may read: the card's name, or "Face-down creature N". */
export function publicName(state: TableState, iid: string, fallback = 'a card'): string {
  const c = state.cards[iid];
  if (!c) return fallback;
  return faceDownName(state, iid) ?? state.defs[c.defId]?.name ?? fallback;
}

/**
 * The name on this phone (its own copy of the table): an opponent's face-down card is "Face-down
 * creature N"; your own says what it is too ("Face-down creature 1 (Hidden Strings)").
 */
export function viewerName(state: TableState, iid: string, fallback = 'a card'): string {
  const c = state.cards[iid];
  if (!c) return fallback;
  const fd = faceDownName(state, iid);
  if (!fd) return state.defs[c.defId]?.name ?? fallback;
  const real = state.defs[c.defId];
  return real && real.id !== HIDDEN_DEF_ID ? `${fd} (${real.name})` : fd;
}
