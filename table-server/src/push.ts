/**
 * Push notifications for live table games: "your turn", "waiting for you", "declare blockers".
 *
 * Pure on purpose (no Durable Object, no network): `table.ts` keeps the state in the object's own
 * storage and calls these; the sender is passed in. Unit tested in __tests__/unit/table/push.test.ts.
 *
 * Whom the table waits on comes from the same place the phones read it: the rules engine's
 * snapshot (`stack.priority`, `pending.seat`, `stack.mustOrder`), after the engine's own auto-pass
 * has run, or, with the engine off, the active seat. Nothing is re-derived here.
 *
 * No spam:
 *  - nothing for a seat whose phone is connected and in the foreground;
 *  - a wait must last DELAY_MS (and the phone be away that long) before anything is sent, so quick
 *    auto-resolves and a glance at another app send nothing;
 *  - one notification per wait, and on the phone the same collapse id / tag per table, so a new one
 *    replaces the last instead of stacking;
 *  - at most one per seat per RATE_MS, unless it is that seat's new turn.
 * Texts never name a card or say what is on the stack: nothing hidden leaks to a lock screen.
 */
import type { SeatId, TableState } from '../../game/types';
import { snapshotOf } from '../../rules/engine/live';

export const DELAY_MS = 8_000;
export const RATE_MS = 30_000;
export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export type WaitKind = 'turn' | 'priority' | 'question' | 'blockers';
export type PushLocale = 'en' | 'es';

/** What the table is waiting for right now. `key` changes whenever it is a different wait. */
export interface Wait {
  seat: SeatId;
  kind: WaitKind;
  turn: number;
  key: string;
}

/** A wait as the table server keeps it: when it began, and a number that never repeats. */
export interface TrackedWait extends Wait {
  since: number;
  epoch: number;
}

/** A seat's phone, as it registered itself over the table socket. */
export interface SeatPush {
  token: string;
  locale: PushLocale;
  enabled: boolean;
}

/** The last notification sent to a seat. */
export interface SeatSent {
  at: number;
  turn: number;
  epoch: number;
}

// ─── Whom the table waits on ─────────────────────────────────────────────────

export function waitOf(state: TableState): Wait | null {
  // The opening hands: the phones show "waiting for X to keep" themselves; no push for it.
  if (state.phase !== 'playing') return null;
  const turn = state.turn;
  const snap = snapshotOf(state);
  const out = (seat: SeatId, kind: WaitKind, key: string): Wait | null =>
    state.players[seat] && !state.players[seat].lost ? { seat, kind, turn, key } : null;

  // The rules engine is off: the table only waits for the active player to take their turn.
  if (!snap) return out(state.activeSeat, 'turn', `turn:${turn}:${state.activeSeat}`);

  // A question for one seat (blockers, a target, a choice, an answer while something resolves).
  if (snap.pending) {
    const seat = snap.pending.seat;
    const kind: WaitKind = snap.pending.kind === 'combat' && seat !== state.activeSeat ? 'blockers' : 'question';
    return out(seat, kind, `ask:${turn}:${state.step ?? ''}:${snap.pending.kind}:${seat}:${snap.pending.text}`);
  }
  const stack = snap.stack;
  if (stack.priority === null) {
    // Triggers wait for their controllers to order them (603.3b).
    const seat = stack.mustOrder?.[0];
    return seat === undefined ? null : out(seat, 'question', `order:${turn}:${state.step ?? ''}:${seat}:${stack.pendingTriggers.length}`);
  }
  const seat = stack.priority;
  // Your own turn with nothing on the stack: it is simply your turn (one notification per turn).
  if (seat === state.activeSeat && stack.items.length === 0) return out(seat, 'turn', `turn:${turn}:${seat}`);
  const top = stack.items[stack.items.length - 1];
  return out(seat, 'priority', `pri:${turn}:${state.step ?? ''}:${seat}:${stack.items.length}:${top?.id ?? ''}`);
}

/** The wait to keep after a change: the same one (same `since`), a new one (new epoch) or none. */
export function trackWait(prev: TrackedWait | null, next: Wait | null, now: number, lastEpoch: number): TrackedWait | null {
  if (!next) return null;
  if (prev && prev.key === next.key) return prev;
  return { ...next, since: now, epoch: lastEpoch + 1 };
}

// ─── Whether to send, and when ───────────────────────────────────────────────

export interface PushInput {
  now: number;
  wait: TrackedWait | null;
  /** The waited-on seat's registration, if its phone sent one. */
  reg: SeatPush | undefined;
  /** That seat has a connected socket whose app is in the foreground. */
  present: boolean;
  /** When that seat's phone went to the background or disconnected (undefined: unknown / never here). */
  awaySince: number | undefined;
  /** The last notification sent to that seat. */
  last: SeatSent | undefined;
}

export type PushDecision =
  | { do: 'send'; seat: SeatId; kind: WaitKind }
  | { do: 'later'; at: number }
  | { do: 'nothing'; why: 'no_wait' | 'no_token' | 'off' | 'present' | 'sent' };

export function decidePush(i: PushInput): PushDecision {
  const { wait, reg, last, now } = i;
  if (!wait) return { do: 'nothing', why: 'no_wait' };
  if (!reg?.token) return { do: 'nothing', why: 'no_token' };
  if (!reg.enabled) return { do: 'nothing', why: 'off' };
  if (i.present) return { do: 'nothing', why: 'present' };
  if (last && last.epoch === wait.epoch) return { do: 'nothing', why: 'sent' };

  // The wait, and the phone's absence, must both have lasted the delay.
  const due = Math.max(wait.since, i.awaySince ?? 0) + DELAY_MS;
  if (now < due) return { do: 'later', at: due };

  const newTurn = wait.kind === 'turn' && last?.turn !== wait.turn;
  if (last && !newTurn && now - last.at < RATE_MS) return { do: 'later', at: last.at + RATE_MS };
  // "Your turn" once per turn; the turn coming back to you later is "waiting for you".
  const kind: WaitKind = wait.kind === 'turn' && !newTurn ? 'priority' : wait.kind;
  return { do: 'send', seat: wait.seat, kind };
}

// ─── The words ───────────────────────────────────────────────────────────────

const BODY: Record<PushLocale, Record<WaitKind, string>> = {
  en: {
    turn: 'Your turn',
    priority: 'Waiting for you',
    question: 'A choice is waiting for you',
    blockers: 'You are being attacked: declare blockers',
  },
  es: {
    turn: 'Te toca',
    priority: 'Te están esperando',
    question: 'Tienes una decisión pendiente',
    blockers: 'Te están atacando: declara bloqueadores',
  },
};

/** Title: the host's table ("Gabo's table"); body: the wait. No card, no hidden information. */
export function pushText(kind: WaitKind, locale: PushLocale, hostName: string | undefined): { title: string; body: string } {
  const host = (hostName ?? '').trim().slice(0, 40);
  const title = locale === 'es' ? (host ? `Mesa de ${host}` : 'Tu mesa') : host ? `${host}'s table` : 'Your table';
  return { title, body: BODY[locale][kind] };
}

// ─── What a phone may register ───────────────────────────────────────────────

const TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;

/** The `{t:'push', token, locale, enabled}` message from a phone, checked; null when malformed. */
export function parseRegistration(msg: unknown): SeatPush | null {
  if (!msg || typeof msg !== 'object') return null;
  const m = msg as { token?: unknown; locale?: unknown; enabled?: unknown };
  const enabled = m.enabled !== false;
  const token = typeof m.token === 'string' && TOKEN.test(m.token) ? m.token : '';
  if (enabled && !token) return null;
  return { token, locale: m.locale === 'es' ? 'es' : 'en', enabled };
}

// ─── Sending (Expo push API, plain fetch) ────────────────────────────────────

export type SendResult = 'ok' | 'gone' | 'error';
export type PushSender = (message: ExpoMessage) => Promise<SendResult>;

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data: { type: 'table'; matchId: string; url: string };
  sound: 'default';
  priority: 'high';
  channelId: string;
  collapseId: string;
  tag: string;
  ttl: number;
}

export function expoMessage(matchId: string, reg: SeatPush, kind: WaitKind, hostName: string | undefined): ExpoMessage {
  const { title, body } = pushText(kind, reg.locale, hostName);
  const collapse = `table-${matchId}`;
  return {
    to: reg.token,
    title,
    body,
    data: { type: 'table', matchId, url: `/table/live/${matchId}` },
    sound: 'default',
    priority: 'high',
    channelId: 'table',
    // iOS replaces the shown notification with the same collapse id; Android with the same tag.
    collapseId: collapse,
    tag: collapse,
    // A stale "your turn" is worse than none.
    ttl: 60 * 60,
  };
}

/** The real sender: one message, one ticket. 'gone' = the token is dead (DeviceNotRegistered). */
export function expoSender(fetchFn: typeof fetch, url = EXPO_PUSH_URL, accessToken?: string): PushSender {
  return async (message) => {
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify([message]),
      });
      if (!res.ok) return 'error';
      const json = (await res.json()) as { data?: { status?: string; details?: { error?: string } }[] };
      const ticket = json.data?.[0];
      if (ticket?.status === 'ok') return 'ok';
      return ticket?.details?.error === 'DeviceNotRegistered' ? 'gone' : 'error';
    } catch {
      return 'error';
    }
  };
}
