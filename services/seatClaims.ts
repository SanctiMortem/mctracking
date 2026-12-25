/**
 * Claim your seat: somebody who was added as a guest installs the app and takes over their games.
 *
 * The person who added the guest makes a code for that seat and sends it. Whoever holds the code and
 * is signed in can look at what it is for, and take it: every game of the guest becomes theirs. The
 * guest is then removed from the list of the person who added them, who keeps seeing the player
 * (services/players.ts `listPlayers`) and every match, and can keep recording them.
 *
 * The code is signed, not stored: it names the guest and an end date. It works once, because the
 * guest is gone afterwards. Taking a seat cannot be undone.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm';

import type { Player } from '@/db/index';
import { matches, participations, players } from '@/db/schema';
import { db } from '@/services/db';
import { isPlayerInActiveMatch } from '@/services/matches';
import { getAccountPlayer, getOrCreateAccountPlayer, getPlayerById } from '@/services/players';

/** Off unless the server says otherwise: with SEAT_CLAIMS unset both routes answer 503. */
export const seatClaimsOn = () => process.env.SEAT_CLAIMS === 'on';

export const CLAIM_DAYS = 7;
const SIGNATURE_BYTES = 12;

/** Null when the server has no secret to sign with: then no seat can be given or taken. */
function sign(body: Buffer): Buffer | null {
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret) return null;
  return createHmac('sha256', `seat-claim:${secret}`).update(body).digest().subarray(0, SIGNATURE_BYTES);
}

/** 16 bytes of player id, 4 of end time (seconds), 12 of signature. */
export function makeClaimCode(playerId: string, expiresAt: Date): string | null {
  const body = Buffer.alloc(20);
  Buffer.from(playerId.replace(/-/g, ''), 'hex').copy(body, 0);
  body.writeUInt32BE(Math.floor(expiresAt.getTime() / 1000), 16);
  const signature = sign(body);
  return signature && Buffer.concat([body, signature]).toString('base64url');
}

export function readClaimCode(code: string): { playerId: string; expiresAt: Date } | null {
  const bytes = Buffer.from(code.trim(), 'base64url');
  if (bytes.length !== 20 + SIGNATURE_BYTES) return null;
  const body = bytes.subarray(0, 20);
  const signature = sign(body);
  if (!signature || !timingSafeEqual(signature, bytes.subarray(20))) return null;
  const hex = body.subarray(0, 16).toString('hex');
  const playerId = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  return { playerId, expiresAt: new Date(body.readUInt32BE(16) * 1000) };
}

export type GiveSeatResult =
  | { data: { code: string; expiresAt: Date } }
  | { notFound: true }
  | { forbidden: true }
  /** Already a player with an account. */
  | { notGuest: true }
  | { unavailable: true };

/** A code for a guest you added. */
export async function giveSeat(userId: string, playerId: string): Promise<GiveSeatResult> {
  const player = await getPlayerById(playerId);
  if (!player) return { notFound: true };
  if (player.createdBy !== userId) return { forbidden: true };
  if (player.accountUserId) return { notGuest: true };
  const expiresAt = new Date(Date.now() + CLAIM_DAYS * 24 * 60 * 60 * 1000);
  const code = makeClaimCode(player.id, expiresAt);
  return code ? { data: { code, expiresAt } } : { unavailable: true };
}

export type SeatPreview = {
  playerId: string;
  name: string;
  /** Who added the guest; null when they have no player of their own. */
  hostName: string | null;
  matches: number;
  wins: number;
};

type Refusal =
  | { invalidCode: true }
  | { expired: true }
  /** The seat was taken, or the guest was removed. */
  | { gone: true }
  /** The person who added the guest cannot take the seat themselves. */
  | { ownGuest: true }
  /** Both sat in the same match, so they are two people. */
  | { sharedMatches: number };

type Seat = { guest: Player; mine: Player | null; matchIds: string[] };

async function openSeat(userId: string, code: string): Promise<Seat | Refusal> {
  const claim = readClaimCode(code);
  if (!claim) return { invalidCode: true };
  if (claim.expiresAt.getTime() < Date.now()) return { expired: true };
  const guest = await getPlayerById(claim.playerId);
  if (!guest || guest.accountUserId) return { gone: true };
  if (guest.createdBy === userId) return { ownGuest: true };

  const mine = await getAccountPlayer(userId);
  const matchIds = await matchesOf(guest.id);
  if (mine && matchIds.length > 0) {
    const [both] = await db
      .select({ n: count() })
      .from(participations)
      .where(and(eq(participations.playerId, mine.id), inArray(participations.matchId, matchIds)));
    if (both.n > 0) return { sharedMatches: both.n };
  }
  return { guest, mine, matchIds };
}

async function matchesOf(playerId: string): Promise<string[]> {
  const rows = await db
    .select({ id: participations.matchId })
    .from(participations)
    .where(eq(participations.playerId, playerId));
  return rows.map((r) => r.id);
}

/** What a code is for, before taking it. */
export async function previewSeat(userId: string, code: string): Promise<{ data: SeatPreview } | Refusal> {
  const seat = await openSeat(userId, code);
  if (!('guest' in seat)) return seat;
  const { guest } = seat;
  const [host, [totals]] = await Promise.all([
    getAccountPlayer(guest.createdBy),
    db
      .select({
        matches: count(),
        wins: sql<number>`count(*) filter (where ${participations.result} = 'win')`.mapWith(Number),
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(and(eq(participations.playerId, guest.id), eq(matches.status, 'completed'))),
  ]);
  return { data: { playerId: guest.id, name: guest.name, hostName: host?.name ?? null, ...totals } };
}

/**
 * Take the seat. There are no transactions here, so the order matters: the games move first, in one
 * statement, and the guest is closed last. Asked again after a failure in between, it finishes.
 */
export async function takeSeat(
  userId: string,
  code: string,
): Promise<{ data: { player: Player; matches: number } } | Refusal | { activeMatch: true }> {
  const seat = await openSeat(userId, code);
  if (!('guest' in seat)) return seat;
  const { guest, matchIds } = seat;
  if (await isPlayerInActiveMatch(guest.id)) return { activeMatch: true };

  const me = seat.mine ?? (await getOrCreateAccountPlayer(userId, guest.name)).data;
  if (matchIds.length > 0) {
    // The seat arrangement of a match names its players too.
    await db
      .update(matches)
      .set({ layout: sql`replace(${matches.layout}::text, ${guest.id}, ${me.id})::jsonb` })
      .where(and(inArray(matches.id, matchIds), sql`${matches.layout} is not null`));
    await db.update(participations).set({ playerId: me.id }).where(eq(participations.playerId, guest.id));
  }
  await db.update(players).set({ deletedAt: new Date() }).where(and(eq(players.id, guest.id), isNull(players.deletedAt)));
  console.log(`[seatClaims] guest ${guest.id} → player ${me.id}: matches ${matchIds.join(',')}`);
  return { data: { player: me, matches: matchIds.length } };
}
