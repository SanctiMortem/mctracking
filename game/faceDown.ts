/**
 * Face-down cards' public names (708.2, 708.5): everyone but the controller sees "Face-down creature 1",
 * "Face-down creature 2" … in every shared line: the log, the engine's notes and questions, the stack,
 * the combat lines. The number is the card's own from when it was put face down (`faceNo`, the same on every
 * phone): it doesn't change as others leave or are turned up. The board shows the controller the real card.
 */
import type { CardDef, TableState, ZoneId } from './types';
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
const byOrder = (a: string, b: string) => order(a) - order(b) || a.localeCompare(b);

/** Where the card is (its zone), or null. */
function zoneOf(state: TableState, iid: string): ZoneId | 'phased' | null {
  for (const p of state.players) for (const z of Object.keys(p.zones) as ZoneId[]) if (p.zones[z]?.includes(iid)) return z;
  return null;
}

/**
 * (For a table saved before cards had their own number.) The face-down cards in these zones, every player's, in the order they came into the game. Every phone has
 * the same list (the battlefield and exile are tracked by everyone, face down or not), so the numbers match
 * from phone to phone; a face-down spell waits in its caster's hand, which only that phone has, so it is
 * never counted.
 */
function faceDownIn(state: TableState, zones: (ZoneId | 'phased')[]): string[] {
  return state.players.flatMap((p) => zones.flatMap((z) => (z === 'phased' ? p.zones.phased : p.zones[z]) ?? [])).filter((iid) => state.cards[iid]?.faceDown).sort(byOrder);
}

/**
 * A face-down permanent an effect made a land and not a creature (Yedora, Grave Gardener: "face down as a Forest
 * land"): the newest effect that set its card types, read from the rules engine's overlay on the table. Then it has
 * no power and toughness (208.3) and is "Face-down land N", not a creature.
 */
export function faceDownLand(state: TableState, iid: string): boolean {
  if (!state.cards[iid]?.faceDown) return false;
  const effects = (state.rules as { overlay?: { effects?: { kind: string; iid: string; seq?: number; setTypes?: string[] }[] } } | undefined)?.overlay?.effects ?? [];
  let last: string[] | undefined, at = -Infinity;
  for (const e of effects) if (e.kind === 'becomes' && e.iid === iid && e.setTypes?.length && (e.seq ?? 0) >= at) { last = e.setTypes; at = e.seq ?? 0; }
  const types = (last ?? []).map((t) => t.toLowerCase());
  return types.includes('land') && !types.includes('creature');
}

/**
 * "Face-down creature 2" on the battlefield ("Face-down land 2" when an effect made it a land only), "Face-down spell" on the stack (its card waits in the hand),
 * "Face-down card 1" in exile (hideaway, foretell: not a creature there); null when the card isn't face down.
 */
export function faceDownName(state: TableState, iid: string): string | null {
  if (!state.cards[iid]?.faceDown) return null;
  const zone = zoneOf(state, iid);
  if (zone === 'battlefield' || zone === 'phased') return `Face-down ${faceDownLand(state, iid) ? 'land' : 'creature'} ${state.cards[iid].faceNo ?? (faceDownIn(state, ['battlefield', 'phased']).indexOf(iid) + 1 || 1)}`;
  // A face-down spell: its card waits where it was cast from (a hand, the command zone) while it is on the stack.
  const stack = (state.rules as { stack?: { items?: { kind: string; source: { iid: string | null } }[] } } | undefined)?.stack?.items ?? [];
  if (zone === 'hand' || zone === 'command' || stack.some((i) => i.kind === 'spell' && i.source.iid === iid)) return 'Face-down spell';
  if (zone === 'exile') return `Face-down card ${state.cards[iid].faceNo ?? (faceDownIn(state, ['exile']).indexOf(iid) + 1 || 1)}`;
  return 'Face-down card';
}

/**
 * The card a permanent shows: the card it is a copy of (707.2: Clone, Scion of the Ur-Dragon) when
 * that def is at hand, else its own. Face-down cards show their own (hidden) def.
 */
export function shownDef(state: TableState, card: { defId: string; copyOf?: string; faceDown?: boolean } | undefined) {
  if (!card) return undefined;
  return (card.copyOf && !card.faceDown ? state.defs[card.copyOf] : undefined) ?? state.defs[card.defId];
}

/** The name a face-up card has now: the card it is a copy of (707.2), the face that is up when that is the back one (712.6). */
function nameNow(state: TableState, c: { defId: string; copyOf?: string; faceIndex?: number }): string | undefined {
  const d = shownDef(state, c);
  return (c.faceIndex ? d?.faces?.[c.faceIndex]?.name : undefined) ?? d?.name;
}

/** The name everyone may read: the name the card has now, or "Face-down creature N". */
export function publicName(state: TableState, iid: string, fallback = 'a card'): string {
  const c = state.cards[iid];
  if (!c) return fallback;
  return faceDownName(state, iid) ?? nameNow(state, c) ?? fallback;
}

/**
 * The name on this phone (its own copy of the table): an opponent's face-down card is "Face-down
 * creature N"; your own says what it is too ("Face-down creature 1 (Hidden Strings)").
 */
export function viewerName(state: TableState, iid: string, fallback = 'a card'): string {
  const c = state.cards[iid];
  if (!c) return fallback;
  const fd = faceDownName(state, iid);
  if (!fd) return nameNow(state, c) ?? fallback;
  const real = state.defs[c.defId];
  return real && real.id !== HIDDEN_DEF_ID ? `${fd} (${real.name})` : fd;
}

const CARD_TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'];
/**
 * What an effect said this face-down permanent is (708.2a: "it's a Forest land", "they're 2/2 Cyberman artifact
 * creatures"), as a type line; null for the plain 2/2 creature. These are its copiable values (708.2).
 */
export function faceDownTypeLine(effects: readonly { kind: string; iid: string; whileFaceDown?: true; setTypes?: string[] }[] | undefined, iid: string): string | null {
  const set = effects?.filter((e) => e.kind === 'becomes' && e.iid === iid && !!e.whileFaceDown && !!e.setTypes?.length).at(-1)?.setTypes;
  if (!set) return null;
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  const types = set.filter((t) => CARD_TYPES.includes(t.toLowerCase())).map(cap), subs = set.filter((t) => !CARD_TYPES.includes(t.toLowerCase())).map(cap);
  return `${types.join(' ')}${subs.length ? ` — ${subs.join(' ')}` : ''}`;
}
