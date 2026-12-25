/**
 * quickSetup — the pure rules behind the new match setup (Labs "New match
 * setup") and behind /match/setup?again=<matchId>, which both setups use.
 *
 * WHO OWNS A NEW DECK. The server creates a deck for the signed-in user only
 * (POST /api/decks) and lets any deck of a pod member sit in front of any
 * player of that pod's match (services/matches.ts, createMatch). So a deck
 * typed for a guest or for another member is created in the account of the
 * person who starts the match, as today, and carries the player's name:
 * "Krenko, Mob Boss (Luis)". That name is also how it is found again.
 */
import type { MatchLayout } from '@/db/schema';
import type { ScryfallCommander } from '@/services/scryfall';
import { counterDeltas, type OrderedEvent } from '@/services/undoGroups';

export const MIN_SEATS = 2;
export const MAX_SEATS = 4; // BR-MATCH-01
export const LIFE_OPTIONS = [25, 30, 40];

// ─────────────────────────────────────────────
// Shapes (the few fields these rules read)
// ─────────────────────────────────────────────

export type SetupPlayer = { id: string; name: string; accountUserId: string | null };

type DeckCommander = { name: string; scryfallId?: string | null };
export type SetupDeck = {
  id: string;
  name: string;
  createdBy: string;
  commander: DeckCommander;
  commander2: DeckCommander | null;
};

export type SetupMatch = {
  match: { id: string; groupId: string | null; layout?: MatchLayout | null; tracksTurns?: boolean };
  participations: {
    id: string;
    playerId: string;
    deckId: string;
    lifeTotal: number;
    player: { name: string };
  }[];
  events?: (Pick<OrderedEvent, 'participationId' | 'eventType' | 'delta' | 'commanderIdSource'> & {
    isUndone: boolean;
  })[];
};

export type CommanderPick =
  | { kind: 'deck'; deckId: string }
  | { kind: 'card'; card: ScryfallCommander; partner: ScryfallCommander | null };

/** One seat of the form. `playerId` is set only when a suggestion was tapped or prefilled. */
export type SeatRow = {
  key: string;
  playerText: string;
  playerId: string | null;
  commanderText: string;
  pick: CommanderPick | null;
  partnerText: string;
};

export function emptyRow(key: string): SeatRow {
  return { key, playerText: '', playerId: null, commanderText: '', pick: null, partnerText: '' };
}

export function isEmptyRow(row: SeatRow): boolean {
  return !row.playerText.trim() && !row.commanderText.trim() && !row.pick;
}

// ─────────────────────────────────────────────
// Names
// ─────────────────────────────────────────────

/** Same comparison as the server's unique player name (lower(), trimmed). */
const nameKey = (s: string) => s.trim().toLowerCase();

/** For searching only: also ignores accents. */
const searchKey = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

export function deckCommanders(deck: SetupDeck): string {
  return deck.commander2 ? `${deck.commander.name} / ${deck.commander2.name}` : deck.commander.name;
}

/** Name of a deck created from the form; someone else's carries their name. */
export function newDeckName(cardNames: string[], playerName: string, isMe: boolean): string {
  const cards = cardNames.join(' / ');
  return isMe ? cards : `${cards} (${playerName.trim()})`;
}

function isDeckMadeFor(deck: SetupDeck, playerName: string): boolean {
  return !!playerName.trim() && nameKey(deck.name).endsWith(` (${nameKey(playerName)})`);
}

/** Who sits here: a known player, a new name, or nobody yet. */
export function resolvePlayer<P extends SetupPlayer>(
  row: Pick<SeatRow, 'playerId' | 'playerText'>,
  players: P[],
): { player: P | null; newName: string | null } {
  const picked = row.playerId ? players.find((p) => p.id === row.playerId) : undefined;
  if (picked) return { player: picked, newName: null };
  const typed = nameKey(row.playerText);
  if (!typed) return { player: null, newName: null };
  const known = players.find((p) => nameKey(p.name) === typed);
  return known ? { player: known, newName: null } : { player: null, newName: row.playerText.trim() };
}

// ─────────────────────────────────────────────
// Suggestions
// ─────────────────────────────────────────────

/** Players of recent matches first (newest first); then the order given. */
export function suggestPlayers<P extends SetupPlayer>(
  query: string,
  players: P[],
  takenIds: Set<string>,
  recentIds: string[] = [],
): P[] {
  const q = searchKey(query);
  const rank = (id: string) => {
    const i = recentIds.indexOf(id);
    return i < 0 ? recentIds.length : i;
  };
  return players
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !takenIds.has(p.id) && searchKey(p.name).includes(q))
    .sort((a, b) => rank(a.p.id) - rank(b.p.id) || a.i - b.i)
    .map(({ p }) => p);
}

/** own = this player's deck; played = borrowed before; other = any other deck allowed here. */
export type DeckSource = 'own' | 'played' | 'other';

export function suggestDecks<D extends SetupDeck>(input: {
  query: string;
  playerName: string;
  accountUserId: string | null;
  decks: D[];
  takenDeckIds: Set<string>;
  /** Decks this player brought to recent matches, newest first. */
  recentDeckIds: string[];
  /** Every known player's name, to tell apart decks made for somebody else. */
  playerNames: string[];
}): { deck: D; source: DeckSource }[] {
  const { playerName, accountUserId, recentDeckIds } = input;
  const q = searchKey(input.query);
  const others = input.playerNames.filter((n) => nameKey(n) !== nameKey(playerName));
  const sourceOf = (deck: D): DeckSource => {
    if (isDeckMadeFor(deck, playerName)) return 'own';
    if (accountUserId && deck.createdBy === accountUserId && !others.some((n) => isDeckMadeFor(deck, n))) return 'own';
    return recentDeckIds.includes(deck.id) ? 'played' : 'other';
  };
  const order: Record<DeckSource, number> = { own: 0, played: 1, other: 2 };
  const recency = (id: string) => {
    const i = recentDeckIds.indexOf(id);
    return i < 0 ? recentDeckIds.length : i;
  };
  return input.decks
    .filter(
      (d) =>
        !input.takenDeckIds.has(d.id) &&
        (searchKey(deckCommanders(d)).includes(q) || searchKey(d.name).includes(q)),
    )
    .map((deck) => ({ deck, source: sourceOf(deck) }))
    .sort(
      (a, b) =>
        order[a.source] - order[b.source] ||
        recency(a.deck.id) - recency(b.deck.id) ||
        deckCommanders(a.deck).localeCompare(deckCommanders(b.deck)) ||
        a.deck.name.localeCompare(b.deck.name),
    );
}

/** Card names from Scryfall: the ones that start with the text first, without `hide`. */
export function suggestCards(query: string, names: string[], hide: string[]): string[] {
  const q = searchKey(query);
  const hidden = new Set(hide.map(searchKey));
  const starts = (n: string) => (searchKey(n).startsWith(q) ? 0 : 1);
  return names.filter((n) => !hidden.has(searchKey(n))).sort((a, b) => starts(a) - starts(b));
}

/** What recent matches (newest first) say: who played, and with which decks. */
export function recentPlay(matches: SetupMatch[]): { playerIds: string[]; decksByPlayer: Record<string, string[]> } {
  const playerIds: string[] = [];
  const decksByPlayer: Record<string, string[]> = {};
  for (const m of matches) {
    for (const p of m.participations) {
      if (!playerIds.includes(p.playerId)) playerIds.push(p.playerId);
      const list = (decksByPlayer[p.playerId] ??= []);
      if (!list.includes(p.deckId)) list.push(p.deckId);
    }
  }
  return { playerIds, decksByPlayer };
}

// ─────────────────────────────────────────────
// What is missing
// ─────────────────────────────────────────────

export type Missing = { kind: 'commander' | 'partner' | 'player' | 'emptySeat' | 'samePlayer' | 'sameDeck'; key: string; seat: number; name: string };

/** The first thing to fix before the match can start, top to bottom; null = ready. */
export function findMissing(rows: SeatRow[], players: SetupPlayer[], decks: SetupDeck[]): Missing | null {
  const seenPlayers = new Set<string>();
  const seenDecks = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const at = (kind: Missing['kind'], name = ''): Missing => ({ kind, key: row.key, seat: i + 1, name });
    if (isEmptyRow(row)) return at('emptySeat');
    const { player, newName } = resolvePlayer(row, players);
    const name = player?.name ?? newName;
    if (!name) return at('player');
    const id = player?.id ?? `new:${nameKey(name)}`;
    if (seenPlayers.has(id)) return at('samePlayer', name);
    seenPlayers.add(id);
    const pick = row.pick;
    if (!pick || (pick.kind === 'deck' && !decks.some((d) => d.id === pick.deckId))) return at('commander', name);
    if (pick.kind === 'deck') {
      if (seenDecks.has(pick.deckId)) return at('sameDeck', name);
      seenDecks.add(pick.deckId);
    } else if (row.partnerText.trim() && !pick.partner) {
      return at('partner', name);
    }
  }
  return null;
}

// ─────────────────────────────────────────────
// Prefill from an earlier match
// ─────────────────────────────────────────────

/** Participations in seat order: the saved layout's order, then anyone it does not name. */
export function seatOrder(m: SetupMatch): SetupMatch['participations'] {
  const order = m.match.layout?.playerOrder ?? [];
  const seat = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  return m.participations
    .map((p, i) => ({ p, i }))
    .sort((a, b) => seat(a.p.playerId) - seat(b.p.playerId) || a.i - b.i)
    .map(({ p }) => p);
}

/**
 * The life everyone started at. It is not stored, so take each life total and
 * undo the match's own changes; the most common answer wins. Null if unknown.
 */
export function startingLifeOf(m: SetupMatch): number | null {
  if (!m.events) return null;
  const deltas = counterDeltas(m.events.filter((e) => !e.isUndone));
  const votes = new Map<number, number>();
  for (const p of m.participations) {
    const life = p.lifeTotal - (deltas.get(p.id)?.life ?? 0);
    votes.set(life, (votes.get(life) ?? 0) + 1);
  }
  const [best] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  return best !== undefined && best >= 1 && best <= 999 ? best : null;
}

export type Prefill = {
  /** Null = gone, archived, or not available in this pod: left empty. */
  seats: { playerId: string | null; deckId: string | null }[];
  layoutVariant: string | null;
  /** Rotation per seat, in the order of `seats`; null when the match saved none. */
  slotRotations: number[] | null;
  startingLife: number | null;
  tracksTurns: boolean;
  /** Something of the old match could not be filled in. */
  incomplete: boolean;
};

export function prefillFromMatch(m: SetupMatch, players: { id: string }[], decks: { id: string }[]): Prefill {
  const parts = seatOrder(m).slice(0, MAX_SEATS);
  const playerIds = new Set(players.map((p) => p.id));
  const deckIds = new Set(decks.map((d) => d.id));
  const layout = m.match.layout ?? null;
  const seats = parts.map((p) => ({
    playerId: playerIds.has(p.playerId) ? p.playerId : null,
    deckId: deckIds.has(p.deckId) ? p.deckId : null,
  }));
  const rotations = parts.map((p) => layout?.rotations?.[p.playerId]);
  return {
    seats,
    layoutVariant: layout?.layoutVariant ?? null,
    slotRotations: rotations.every((r) => typeof r === 'number') ? (rotations as number[]) : null,
    startingLife: startingLifeOf(m),
    tracksTurns: m.match.tracksTurns !== false,
    incomplete: seats.some((s) => !s.playerId || !s.deckId),
  };
}

/** The pod a rematch belongs to; 'personal' when it had none or you are not in it. */
export function contextForMatch(groupId: string | null, myGroupIds: string[]): string {
  return groupId && myGroupIds.includes(groupId) ? groupId : 'personal';
}

/** The life choices, plus the current value when it is not one of them. */
export function lifeOptions(current: number): number[] {
  return LIFE_OPTIONS.includes(current) ? LIFE_OPTIONS : [...LIFE_OPTIONS, current].sort((a, b) => a - b);
}

// ─────────────────────────────────────────────
// Start: create what does not exist yet
// ─────────────────────────────────────────────

export type SetupApi = {
  listPlayers: () => Promise<SetupPlayer[]>;
  createPlayer: (name: string) => Promise<SetupPlayer>;
  /** Your own decks; new decks are always yours. */
  listDecks: () => Promise<SetupDeck[]>;
  /** Safe to repeat: the server answers with the existing card (by Scryfall id). */
  createCommander: (card: ScryfallCommander, isPartner: boolean) => Promise<{ id: string }>;
  createDeck: (input: { name: string; commanderId: string; commanderId2: string | null }) => Promise<{ id: string }>;
};

/** Ids created by earlier attempts, kept while the form is open. */
export type SetupMemory = { players: Record<string, string>; decks: Record<string, string> };
export const newMemory = (): SetupMemory => ({ players: {}, decks: {} });

/** A commander with "Partner" that the server will not accept alone. */
export class PartnerNeededError extends Error {
  constructor(
    readonly rowKey: string,
    readonly cardName: string,
  ) {
    super(`${cardName} needs a partner`);
  }
}

/**
 * Creates the missing players and decks, one after another (Neon has no
 * transactions), and returns the ids of every seat in order. After a failure
 * call it again with the same `memory`: what exists is reused.
 */
export async function createMissing(
  rows: SeatRow[],
  players: SetupPlayer[],
  myUserId: string | null,
  api: SetupApi,
  memory: SetupMemory,
): Promise<{ playerId: string; deckId: string }[]> {
  const seats: { row: SeatRow; playerId: string; playerName: string; isMe: boolean }[] = [];

  for (const row of rows) {
    const { player, newName } = resolvePlayer(row, players);
    let playerId = player?.id ?? null;
    if (!playerId) {
      if (!newName) throw new Error('A seat has no player');
      const key = nameKey(newName);
      playerId = memory.players[key] ?? null;
      if (!playerId) {
        try {
          playerId = (await api.createPlayer(newName)).id;
        } catch (e) {
          // The name is taken: an earlier attempt created it but its answer got lost.
          if ((e as { status?: number }).status !== 409) throw e;
          const existing = (await api.listPlayers()).find((p) => nameKey(p.name) === key);
          if (!existing) throw e;
          playerId = existing.id;
        }
        memory.players[key] = playerId;
      }
    }
    seats.push({
      row,
      playerId,
      playerName: player?.name ?? newName ?? '',
      isMe: !!myUserId && player?.accountUserId === myUserId,
    });
  }

  const used = new Set<string>();
  for (const { row } of seats) if (row.pick?.kind === 'deck') used.add(row.pick.deckId);

  let myDecks: SetupDeck[] | null = null;
  const out: { playerId: string; deckId: string }[] = [];
  for (const { row, playerId, playerName, isMe } of seats) {
    const pick = row.pick;
    if (!pick) throw new Error('A seat has no commander');
    if (pick.kind === 'deck') {
      out.push({ playerId, deckId: pick.deckId });
      continue;
    }
    const cards = pick.partner ? [pick.card, pick.partner] : [pick.card];
    const key = [playerId, ...cards.map((c) => c.id)].join('|');
    let deckId: string | null = memory.decks[key] ?? null;
    if (!deckId) {
      const name = newDeckName(cards.map((c) => c.name), playerName, isMe);
      // Fresh list on every attempt: finds a deck whose answer got lost, even after the app closed.
      myDecks ??= await api.listDecks();
      deckId =
        myDecks.find(
          (d) =>
            !used.has(d.id) &&
            nameKey(d.name) === nameKey(name) &&
            nameKey(d.commander.name) === nameKey(pick.card.name) &&
            nameKey(d.commander2?.name ?? '') === nameKey(pick.partner?.name ?? ''),
        )?.id ?? null;
      if (!deckId) {
        const first = await api.createCommander(pick.card, !!pick.partner);
        const second = pick.partner ? await api.createCommander(pick.partner, true) : null;
        try {
          deckId = (await api.createDeck({ name, commanderId: first.id, commanderId2: second?.id ?? null })).id;
        } catch (e) {
          const err = e as { status?: number; code?: string };
          if (!pick.partner && err.status === 400 && err.code === 'VALIDATION_ERROR') {
            throw new PartnerNeededError(row.key, pick.card.name);
          }
          throw e;
        }
      }
      memory.decks[key] = deckId;
    }
    used.add(deckId);
    out.push({ playerId, deckId });
  }
  return out;
}
