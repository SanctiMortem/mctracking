/**
 * "X started a table with you" (Labs table games): one push to each other account seated at a new
 * table, sent by POST /api/tables right after the table server has set the game up.
 *
 * Who: the seats' account players other than the creator (every seat has an account: guests
 * cannot sit at a table game), on their phones that registered with "Table invites" on
 * (services/pushDevices.ts). Never the creator.
 * Once: the send happens in the request that created the match, after setup succeeded, so one
 * table sends at most one invite per phone; and a player the same creator already invited to a
 * table in the last INVITE_COOLDOWN_MS (a table abandoned and made again) is not invited again.
 * Words: the inviter's name only, in the recipient phone's language. No deck, no card.
 * Never fails table creation, never logs a token.
 */
import { and, eq, gte, inArray, ne } from 'drizzle-orm';

import { matches, participations, players } from '@/db/schema';
import { db } from '@/services/db';
import { deleteDeadTokens, inviteDevicesOf, type InviteDevice, type PushLocale } from '@/services/pushDevices';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
export const INVITE_COOLDOWN_MS = 10 * 60 * 1000;
const SEND_TIMEOUT_MS = 4000;

export function inviteText(locale: PushLocale, inviterName: string): { title: string; body: string } {
  const name = inviterName.trim().slice(0, 40);
  if (locale === 'es') {
    return { title: name ? `${name} empezó una mesa contigo` : 'Empezaron una mesa contigo', body: 'Toca para sentarte.' };
  }
  return { title: name ? `${name} started a table with you` : 'A table was started with you', body: 'Tap to take your seat.' };
}

export interface InviteMessage {
  to: string;
  title: string;
  body: string;
  data: { type: 'table'; kind: 'invite'; matchId: string; url: string };
  sound: 'default';
  priority: 'high';
  channelId: 'table';
  collapseId: string;
  tag: string;
  ttl: number;
}

export function inviteMessage(matchId: string, device: InviteDevice, inviterName: string): InviteMessage {
  const { title, body } = inviteText(device.locale, inviterName);
  const collapse = `invite-${matchId}`;
  return {
    to: device.token,
    title,
    body,
    // The same shape as the "your turn" pushes: a tap opens /table/live/<matchId>
    // (hooks/useTableNotificationRouting.ts).
    data: { type: 'table', kind: 'invite', matchId, url: `/table/live/${matchId}` },
    sound: 'default',
    priority: 'high',
    channelId: 'table',
    collapseId: collapse,
    tag: collapse,
    ttl: 12 * 60 * 60,
  };
}

/** Whom to invite: seated accounts other than the creator, without the recently invited, deduped. */
export function inviteRecipients(seatUserIds: (string | null | undefined)[], creatorUserId: string, recentlyInvited: Set<string>): string[] {
  const out = new Set<string>();
  for (const id of seatUserIds) {
    if (!id || id === creatorUserId || recentlyInvited.has(id)) continue;
    out.add(id);
  }
  return [...out];
}

export type PushPost = (url: string, init: RequestInit) => Promise<Response>;

/** Sends the messages in one request; returns the tokens Expo says are dead. Never throws. */
export async function postInvites(messages: InviteMessage[], post: PushPost, url = EXPO_PUSH_URL, accessToken?: string): Promise<{ sent: number; dead: string[] }> {
  if (!messages.length) return { sent: 0, dead: [] };
  try {
    const res = await post(url, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(messages),
    });
    if (!res.ok) return { sent: 0, dead: [] };
    const json = (await res.json()) as { data?: { status?: string; details?: { error?: string } }[] };
    const tickets = json.data ?? [];
    let sent = 0;
    const dead: string[] = [];
    tickets.forEach((t, i) => {
      if (t?.status === 'ok') sent++;
      else if (t?.details?.error === 'DeviceNotRegistered' && messages[i]) dead.push(messages[i].to);
    });
    return { sent, dead };
  } catch {
    return { sent: 0, dead: [] };
  }
}

/** Accounts this creator already invited to another table game in the cooldown window. */
async function recentlyInvitedBy(creatorUserId: string, matchId: string, userIds: string[], now: number): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const rows = await db
    .select({ userId: players.accountUserId })
    .from(matches)
    .innerJoin(participations, eq(participations.matchId, matches.id))
    .innerJoin(players, eq(participations.playerId, players.id))
    .where(
      and(
        eq(matches.createdBy, creatorUserId),
        eq(matches.mode, 'table'),
        ne(matches.id, matchId),
        gte(matches.createdAt, new Date(now - INVITE_COOLDOWN_MS)),
        inArray(players.accountUserId, userIds),
      ),
    );
  return new Set(rows.map((r) => r.userId).filter((x): x is string => !!x));
}

export interface SendInvitesInput {
  matchId: string;
  creatorUserId: string;
  inviterName: string;
  seatUserIds: (string | null | undefined)[];
  /** Tests pass a fake endpoint; the default is fetch with a timeout. */
  post?: PushPost;
  now?: number;
}

/** Best effort: never throws, never blocks creation for more than SEND_TIMEOUT_MS. */
export async function sendTableInvites(i: SendInvitesInput): Promise<{ sent: number }> {
  try {
    if (process.env.PUSH_OFF === 'true') return { sent: 0 };
    const now = i.now ?? Date.now();
    const candidates = inviteRecipients(i.seatUserIds, i.creatorUserId, new Set());
    if (!candidates.length) return { sent: 0 };
    const devices = await inviteDevicesOf(candidates);
    if (!devices.length) return { sent: 0 };
    const recent = await recentlyInvitedBy(i.creatorUserId, i.matchId, candidates, now);
    const to = devices.filter((d) => !recent.has(d.userId));
    const messages = to.map((d) => inviteMessage(i.matchId, d, i.inviterName));
    const post: PushPost =
      i.post ??
      ((url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) }));
    const r = await postInvites(messages, post, EXPO_PUSH_URL, process.env.EXPO_ACCESS_TOKEN);
    if (r.dead.length) await deleteDeadTokens(r.dead);
    return { sent: r.sent };
  } catch (e) {
    console.error('[sendTableInvites] failed', (e as Error).message);
    return { sent: 0 };
  }
}
