/**
 * The `Table` Durable Object: one per match (plan §3.1–§3.9, Phase 2).
 *
 * - The game itself is `TableEngine` from game/engine.ts. Every message to
 *   a phone comes out of the engine, which builds it from `viewFor` /
 *   `redact`; this file only routes them to sockets.
 * - Storage: SQLite in the object. `kv` holds the setup (initial table,
 *   seats), peeks and recent request ids; `events` holds the log, with a
 *   `synced` flag for the copy to Neon.
 * - Sockets use the hibernation API: the object sleeps between messages and
 *   each socket remembers its seat in its attachment.
 * - One alarm does three jobs: flush to Neon ~10 s after activity, abandon
 *   the match after 14 idle days, and send a due push notification.
 * - Push (src/push.ts): each phone registers its Expo token over its socket;
 *   tokens live in this object's storage only (no Neon table).
 * - Retention (src/retention.ts, G15): once the table has ended or was abandoned
 *   and everything is copied to Neon, the alarm deletes this object's storage,
 *   leaving only a tombstone with no personal data. Tokens unused for 30 days go.
 */
import { DurableObject } from 'cloudflare:workers';

import { AliasedTable } from '../../game/alias';
import { TableEngine, type ClientAction, type LogEntry, type ServerMessage } from '../../game/engine';
import type { TableDeck, TableState } from '../../game/types';
import RECORDS from '../../rules/data/records.json';
import { buildCatalog, type CouncilRecords } from '../../rules/engine/catalog';
import { rulesPlug } from '../../rules/engine/server';

import { devAuthAllowed, sameSecret, userIdFromToken } from './auth';
import type { Env } from './env';
import { IDLE_MS, nextTokenExpiry, pruneTokens, storageStep, type SeatPushUsed, type Tombstone } from './retention';
import { abandonMatch, writeInitialState, writeSeatConnections, writeTableEvents, type SeatConnection } from './neon';
import {
  decidePush,
  EXPO_PUSH_URL,
  expoMessage,
  expoSender,
  parseRegistration,
  trackWait,
  waitOf,
  type SeatPush,
  type SeatSent,
  type TrackedWait,
} from './push';
import { awayAfter, awayInfo, presentSeatsOf } from './presence';
import { ACT_FOR_WAIT_MS } from '../../rules/engine/actFor';

const FLUSH_MS = 10_000;
const RETRY_MS = 60_000;
const HELLO_TIMEOUT_MS = 10_000;
const MAX_MESSAGE_BYTES = 64 * 1024;
const ACKS_KEPT = 100;

interface Attachment {
  authed: boolean;
  seat: number | null;
  device: string | null;
  devAuth: boolean;
  openedAt: number;
  /** The app is in the foreground (the phone says so; true until it says otherwise). */
  fg?: boolean;
  /** It was sent the table in names of its own (game/alias.ts). Not set: let in before the server did that. */
  aliased?: boolean;
}

interface Meta {
  matchId: string;
  createdAt: string;
  lastActivity: number;
  status: 'live' | 'abandoned' | 'ended';
  initialSynced: boolean;
}

export interface SetupSeat {
  name: string;
  userId: string;
  participationId: string;
  playerId: string;
  deck: TableDeck;
}

/** What a phone sends. */
type ClientMessage =
  | { t: 'hello'; token: string; lastSeq?: number; device?: string; seat?: number }
  | { t: 'act'; id: string; action: ClientAction }
  | { t: 'ping' }
  /** Push notifications for this seat (build 1.1.0+): an Expo token, or off. */
  | { t: 'push'; token?: string; locale?: string; enabled?: boolean }
  /** The app went to the background or came back. */
  | { t: 'app'; state: 'active' | 'background' };

/** Messages that are not table updates. */
type ControlMessage =
  /** `away`: seats whose phone closed or went to the background (the host may act for them after a wait, rules/engine/actFor.ts). */
  | {
      t: 'presence'; connected: number[]; away?: number[];
      /** When each away seat went away, on the server's clock (ms); `now`: the server's clock as it sent this; `waitMs`: the wait before the host may act for one. The phone only displays these. */
      awaySince?: Record<string, number>; now?: number; waitMs?: number;
    }
  | { t: 'replaced' }
  | { t: 'dup'; ack: string }
  | { t: 'pong' }
  | { t: 'ended'; reason: string }
  | { t: 'error'; code: string; message: string };

const secureRng = () => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
};

export class Table extends DurableObject<Env> {
  private sql: SqlStorage;
  private engine: TableEngine | null = null;
  /** The gate every message goes through: no phone reads the table's own card ids (game/alias.ts). */
  private gate: AliasedTable | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.createTables();
    // Answer pings without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  // ─── storage ────────────────────────────────────────────────────────────────

  private get<T>(key: string): T | null {
    const row = this.sql.exec<{ value: string }>('SELECT value FROM kv WHERE key = ?', key).toArray()[0];
    return row ? (JSON.parse(row.value) as T) : null;
  }

  private put(key: string, value: unknown) {
    this.sql.exec(
      'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      JSON.stringify(value),
    );
  }

  private meta(): Meta | null {
    return this.get<Meta>('meta');
  }

  private createTables() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, entry TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0)',
    );
  }

  /** Set after the storage was deleted: no names, no decks, no log, no tokens. */
  private tombstone(): Tombstone | null {
    return this.get<Tombstone>('tombstone');
  }

  /**
   * G15: everything this table stored goes (Durable Object storage and alarm), then a tombstone
   * is written so reconnecting phones hear "ended" and a late /setup cannot recreate it.
   */
  private async wipe(status: Tombstone['status']) {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.engine = null;
    this.gate = null;
    this.createTables();
    this.put('tombstone', { status, deletedAt: new Date().toISOString() } satisfies Tombstone);
  }

  /**
   * The rules engine for this table's cards (it stays idle until the host switches it on). Built
   * from the table's own card definitions and the council's records bundled with the server.
   */
  private rules(initial: TableState) {
    const bySeat = new Map<number, TableState['defs'][string][]>();
    for (const c of Object.values(initial.cards)) {
      const def = initial.defs[c.defId];
      if (def) bySeat.set(c.owner, [...(bySeat.get(c.owner) ?? []), def]);
    }
    // The host may act for a seat away for a while (A-11): when the server saw it leave. A seat with no phone here
    // and no time noted (never came back after a restart of this object) counts as away for long.
    const awaySince = (s: number): number | undefined => {
      const at = (this.get<Record<string, number>>('pushAway') ?? {})[s];
      if (at !== undefined) return at;
      return this.connectedSeats().includes(s) ? undefined : 0;
    };
    return rulesPlug(buildCatalog([...bySeat].map(([seat, defs]) => ({ seat, defs })), RECORDS as unknown as CouncilRecords), undefined, { awaySince, now: () => Date.now(), waitMs: this.actForWaitMs() });
  }

  /** How long a seat must be away before the host may act for it (the server's setting; phones are told it). */
  private actForWaitMs(): number {
    return Number(this.env.ACT_FOR_WAIT_MS) > 0 ? Number(this.env.ACT_FOR_WAIT_MS) : ACT_FOR_WAIT_MS;
  }

  private load(): TableEngine | null {
    if (this.engine) return this.engine;
    if (!this.meta()) return null;
    const log = this.sql
      .exec<{ entry: string }>('SELECT entry FROM events ORDER BY seq')
      .toArray()
      .map((r) => JSON.parse(r.entry) as LogEntry);
    this.engine = new TableEngine(
      {
        initial: this.get('initial')!,
        seats: this.get('seats')!,
        peeks: this.get('peeks') ?? {},
        log,
      },
      secureRng,
      this.rules(this.get('initial')!),
    );
    this.gate = new AliasedTable(this.engine, secureRng, this.get('aliases') ?? {});
    return this.engine;
  }

  private saveEntries(entries: LogEntry[], replace: boolean) {
    for (const e of entries) {
      if (replace) {
        this.sql.exec('UPDATE events SET entry = ?, synced = 0 WHERE seq = ?', JSON.stringify(e), e.seq);
      } else {
        this.sql.exec('INSERT INTO events (seq, entry, synced) VALUES (?, ?, 0)', e.seq, JSON.stringify(e));
      }
    }
  }

  // ─── HTTP: setup and WebSocket upgrade ─────────────────────────────────────

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const matchId = url.pathname.split('/')[2]?.toLowerCase();

    if (url.pathname.endsWith('/setup')) {
      if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
      if (!sameSecret(req.headers.get('x-table-secret'), this.env.TABLE_SETUP_SECRET)) {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (this.tombstone()) return Response.json({ error: 'ENDED', message: 'This table has ended' }, { status: 409 });
      return this.setup(matchId, (await req.json()) as { seats: SetupSeat[] });
    }

    if (url.pathname.endsWith('/end')) {
      if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
      if (!sameSecret(req.headers.get('x-table-secret'), this.env.TABLE_SETUP_SECRET)) {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
      const body = (await req.json().catch(() => ({}))) as { reason?: string };
      return this.end(typeof body.reason === 'string' ? body.reason.slice(0, 40) : 'completed');
    }

    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const meta = this.meta();
    const gone = this.tombstone();
    if (!meta && !gone) return new Response('No such table', { status: 404 });
    if (!meta || meta.status !== 'live') {
      // Tell the phone in words it understands, so it stops reconnecting.
      const pair = new WebSocketPair();
      const server = pair[1];
      server.accept();
      server.send(JSON.stringify({ t: 'ended', reason: meta?.status ?? gone!.status }));
      server.close(4410, 'Table ended');
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const att: Attachment = { authed: false, seat: null, device: null, devAuth: devAuthAllowed(this.env, url), openedAt: Date.now() };
    server.serializeAttachment(att);
    // A socket that never says hello is closed (best effort: lost if the object sleeps).
    setTimeout(() => {
      const a = server.deserializeAttachment() as Attachment | null;
      if (a && !a.authed) server.close(4401, 'No hello');
    }, HELLO_TIMEOUT_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  private async setup(matchId: string, body: { seats: SetupSeat[] }): Promise<Response> {
    if (this.meta()) return Response.json({ ok: true, already: true });
    const seats = body?.seats;
    if (!Array.isArray(seats) || seats.length < 2 || seats.length > 6) {
      return Response.json({ error: 'BAD_REQUEST', message: '2 to 6 seats' }, { status: 400 });
    }
    for (const s of seats) {
      if (!s?.userId || !s.deck || !Array.isArray(s.deck.library) || !Array.isArray(s.deck.commanders)) {
        return Response.json({ error: 'BAD_REQUEST', message: 'Each seat needs a user and a deck' }, { status: 400 });
      }
    }
    const engine = TableEngine.create(
      seats.map((s) => ({
        name: s.name,
        userId: s.userId,
        participationId: s.participationId,
        playerId: s.playerId,
        deck: s.deck,
      })),
      secureRng,
    );
    engine.start();
    const now = Date.now();
    this.put('initial', engine.initial);
    this.put('seats', engine.seats);
    this.put('peeks', {});
    this.saveEntries(engine.log, false);
    this.put('meta', {
      matchId,
      createdAt: new Date(now).toISOString(),
      lastActivity: now,
      status: 'live',
      initialSynced: false,
    } satisfies Meta);
    // Reloaded from storage on first use, with the rules engine plugged in.
    this.engine = null;
    await this.ctx.storage.setAlarm(now + FLUSH_MS);
    return Response.json({ ok: true, seats: engine.seats.length });
  }

  /** The match was closed in the app (a winner, a draw or abandoned): send everyone home. */
  private async end(reason: string): Promise<Response> {
    const meta = this.meta();
    if (!meta) return Response.json({ ok: true, missing: true });
    if (meta.status === 'live') this.put('meta', { ...meta, status: 'ended' });
    const done = await this.flush();
    for (const sock of this.ctx.getWebSockets()) {
      this.send(sock, { t: 'ended', reason });
      try {
        sock.close(4410, 'Table ended');
      } catch {
        // Already closed.
      }
    }
    // G15: copied to Neon → the storage goes now; otherwise the alarm retries the copy, then deletes.
    if (done) await this.wipe(meta.status === 'abandoned' ? 'abandoned' : 'ended');
    else await this.ctx.storage.setAlarm(Date.now() + RETRY_MS);
    return Response.json({ ok: true });
  }

  // ─── WebSocket messages ─────────────────────────────────────────────────────

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
    if (text.length > MAX_MESSAGE_BYTES) return ws.close(1009, 'Too big');
    let msg: ClientMessage;
    try {
      msg = JSON.parse(text);
    } catch {
      return ws.close(1003, 'Not JSON');
    }
    const att = ws.deserializeAttachment() as Attachment;

    if (!att.authed) {
      if (msg.t !== 'hello') return ws.close(4401, 'Say hello first');
      return this.hello(ws, att, msg);
    }
    if (msg.t === 'act') return this.act(ws, att.seat!, msg);
    if (msg.t === 'ping') return this.send(ws, { t: 'pong' });
    if (msg.t === 'push') return this.registerPush(att.seat!, msg);
    if (msg.t === 'app') return this.appState(ws, att, msg.state === 'background');
  }

  private async hello(ws: WebSocket, att: Attachment, msg: Extract<ClientMessage, { t: 'hello' }>) {
    const engine = this.load();
    if (!engine) return ws.close(4404, 'No such table');
    const userId = await userIdFromToken(msg.token, this.env, att.devAuth);
    if (!userId) {
      this.send(ws, { t: 'error', code: 'unauthorized', message: 'Sign in again' });
      return ws.close(4401, 'Unauthorized');
    }
    const mine = engine.seats.filter((s) => s.userId === userId);
    const seat = mine.find((s) => s.seat === msg.seat) ?? mine[0];
    if (!seat) {
      this.send(ws, { t: 'error', code: 'not_seated', message: 'You do not have a seat at this table' });
      return ws.close(4403, 'Not seated');
    }

    // Taking over a seat: the newest connection wins (plan §3.6).
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      const o = other.deserializeAttachment() as Attachment | null;
      if (o?.authed && o.seat === seat.seat) {
        this.send(other, { t: 'replaced' });
        other.serializeAttachment({ ...o, authed: false, seat: null });
        other.close(4001, 'Moved to another device');
      }
    }

    const device = typeof msg.device === 'string' ? msg.device.slice(0, 100) : null;
    ws.serializeAttachment({ ...att, authed: true, seat: seat.seat, device, fg: true, aliased: true } satisfies Attachment);
    // Reconnect = a fresh view of the table (always right, whatever was missed).
    const welcome = this.gate!.welcome(seat.seat);
    this.put('aliases', this.gate!.book);
    this.send(ws, welcome);

    const dirty = this.get<Record<string, SeatConnection>>('seatsDirty') ?? {};
    dirty[seat.seat] = { seat: seat.seat, connectedAt: new Date().toISOString(), device };
    this.put('seatsDirty', dirty);
    await this.scheduleFlush();
    this.setAway(seat.seat, null);
    this.broadcastPresence();
    await this.pushUpdate();
  }

  private async act(ws: WebSocket, seat: number, msg: Extract<ClientMessage, { t: 'act' }>) {
    const engine = this.load()!;
    // A phone let in before this server gave out names of its own holds the table's ids: it is sent the table anew first.
    for (const sock of this.ctx.getWebSockets()) {
      const a = sock.deserializeAttachment() as Attachment | null;
      if (!a?.authed || a.seat === null || a.aliased) continue;
      sock.serializeAttachment({ ...a, aliased: true } satisfies Attachment);
      const welcome = this.gate!.welcome(a.seat);
      this.put('aliases', this.gate!.book);
      this.send(sock, welcome);
    }
    const id = typeof msg.id === 'string' ? msg.id.slice(0, 80) : '';
    // A phone resends what it had in flight after a reconnect: do it once.
    const acks = this.get<Record<string, string[]>>('acks') ?? {};
    const seen = acks[seat] ?? [];
    if (id && seen.includes(id)) return this.send(ws, { t: 'dup', ack: id });

    const { messages, entries } = this.gate!.handle(seat, msg.action, id);
    const rejected = messages.get(seat)?.t === 'reject';
    if (!rejected) {
      this.saveEntries(entries, msg.action?.kind === 'undo');
      this.put('peeks', engine.peeksData);
      this.put('aliases', this.gate!.book);
      const meta = this.meta()!;
      this.put('meta', { ...meta, lastActivity: Date.now() });
      if (id) {
        acks[seat] = [...seen, id].slice(-ACKS_KEPT);
        this.put('acks', acks);
      }
      if (entries.length) await this.scheduleFlush();
    }
    // Stored before anything is sent: an ack means it is saved.
    for (const sock of this.ctx.getWebSockets()) {
      const a = sock.deserializeAttachment() as Attachment | null;
      if (!a?.authed || a.seat === null) continue;
      const out = messages.get(a.seat);
      if (out) this.send(sock, out);
    }
    if (!rejected) await this.pushUpdate();
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code, 'Bye');
    } catch {
      // Already closed.
    }
    this.broadcastPresence(ws);
    // The last phone left: copy to Neon now rather than in 10 s.
    if (this.connectedSeats(ws).length === 0) await this.flush();
    await this.seatLeft(ws);
    // Again, now that the seat is marked away (the host's "act for them" offer counts from here).
    this.broadcastPresence(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcastPresence(ws);
    await this.seatLeft(ws);
    this.broadcastPresence(ws);
  }

  private connectedSeats(except?: WebSocket): number[] {
    const seats = new Set<number>();
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === except) continue;
      const a = sock.deserializeAttachment() as Attachment | null;
      if (a?.authed && a.seat !== null) seats.add(a.seat);
    }
    return [...seats].sort();
  }

  private broadcastPresence(except?: WebSocket) {
    const connected = this.connectedSeats(except);
    // Away seats with the server's time each left, and the server's clock: phones show the countdown from these.
    const info = awayInfo(this.get<Record<string, number>>('pushAway') ?? {}, Date.now(), this.actForWaitMs());
    for (const sock of this.ctx.getWebSockets()) {
      if (sock === except) continue;
      const a = sock.deserializeAttachment() as Attachment | null;
      if (a?.authed) this.send(sock, { t: 'presence', connected, ...info });
    }
  }

  private send(ws: WebSocket, msg: ServerMessage | ControlMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // The socket closed under us; the phone will reconnect and resync.
    }
  }

  // ─── Neon copy and idle timeout ─────────────────────────────────────────────

  private async scheduleFlush() {
    await this.lowerAlarm(Date.now() + FLUSH_MS);
  }

  /** The alarm rings at `at` or earlier. */
  private async lowerAlarm(at: number) {
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > at) await this.ctx.storage.setAlarm(at);
  }

  /** Sets the alarm, but never later than a push that is due. */
  private async setAlarmKeepingPush(at: number) {
    const due = this.get<number>('pushDue');
    await this.ctx.storage.setAlarm(due ? Math.min(at, due) : at);
  }

  // ─── Push notifications (src/push.ts) ───────────────────────────────────────

  private registerPush(seat: number, msg: unknown) {
    const reg = parseRegistration(msg);
    if (!reg) return;
    const regs = this.get<Record<string, SeatPushUsed>>('pushRegs') ?? {};
    regs[seat] = { ...reg, usedAt: Date.now() };
    this.put('pushRegs', regs);
  }

  private async appState(ws: WebSocket, att: Attachment, background: boolean) {
    ws.serializeAttachment({ ...att, fg: !background } satisfies Attachment);
    // Away only when every phone on this seat is in the background or closed (one of two going to the background is not).
    this.syncAway(att.seat!);
    this.broadcastPresence();
    await this.pushTick();
  }

  /** A socket closed: if that seat has no other phone here in the foreground, it is away (from when it last was here). */
  private async seatLeft(ws: WebSocket) {
    const a = ws.deserializeAttachment() as Attachment | null;
    if (!a?.authed || a.seat === null) return;
    this.syncAway(a.seat, ws);
    if (this.connectedSeats(ws).includes(a.seat)) return;
    await this.pushTick(Date.now(), ws);
  }

  /** The seat's away mark from all its connections now (`except`: a socket that is closing). */
  private syncAway(seat: number, except?: WebSocket) {
    const prev = (this.get<Record<string, number>>('pushAway') ?? {})[seat];
    const next = awayAfter(prev, this.presentSeats(except).has(seat), Date.now());
    if (next !== prev) this.setAway(seat, next ?? null);
  }

  private setAway(seat: number, since: number | null) {
    const away = this.get<Record<string, number>>('pushAway') ?? {};
    if (since === null) {
      if (!(seat in away)) return;
      delete away[seat];
    } else {
      away[seat] = since;
    }
    this.put('pushAway', away);
  }

  /** Seats with a phone connected and in the foreground. */
  private presentSeats(except?: WebSocket): Set<number> {
    return presentSeatsOf(this.ctx.getWebSockets().filter((sock) => sock !== except).map((sock) => (sock.deserializeAttachment() as Attachment | null) ?? { authed: false, seat: null }));
  }

  /** The table changed: whom does it wait on now? Then send or schedule. */
  private async pushUpdate() {
    const engine = this.load();
    if (!engine) return;
    const prev = this.get<TrackedWait>('pushWait');
    const epoch = this.get<number>('pushEpoch') ?? 0;
    const next = trackWait(prev, waitOf(engine.state), Date.now(), epoch);
    if (next !== prev) {
      this.put('pushWait', next);
      if (next) this.put('pushEpoch', next.epoch);
    }
    await this.pushTick();
  }

  /** Sends the notification for the current wait if it is due, or sets the alarm for when it will be. */
  private async pushTick(now = Date.now(), except?: WebSocket) {
    const meta = this.meta();
    const wait = this.get<TrackedWait>('pushWait');
    if (this.get<number>('pushDue') !== null) this.put('pushDue', null);
    if (!meta || meta.status !== 'live' || !wait || this.env.PUSH_OFF === 'true') return;
    const regs = this.get<Record<string, SeatPush>>('pushRegs') ?? {};
    const sent = this.get<Record<string, SeatSent>>('pushSent') ?? {};
    const away = this.get<Record<string, number>>('pushAway') ?? {};
    const reg = regs[wait.seat];
    const decision = decidePush({
      now,
      wait,
      reg,
      present: this.presentSeats(except).has(wait.seat),
      awaySince: away[wait.seat],
      last: sent[wait.seat],
    });
    if (decision.do === 'later') {
      this.put('pushDue', decision.at);
      await this.lowerAlarm(decision.at);
      return;
    }
    if (decision.do !== 'send' || !reg) return;
    // Written down before sending: a retried alarm never sends the same wait twice.
    sent[wait.seat] = { at: now, turn: wait.turn, epoch: wait.epoch };
    this.put('pushSent', sent);
    const host = this.load()?.seats.find((s) => s.seat === 0)?.name;
    const send = expoSender((input, init) => fetch(input, init), this.env.PUSH_URL || EXPO_PUSH_URL, this.env.EXPO_ACCESS_TOKEN);
    const result = await send(expoMessage(meta.matchId, reg, decision.kind, host));
    if (result === 'gone') {
      // DeviceNotRegistered: the app was removed or the token replaced. Forget it.
      const latest = this.get<Record<string, SeatPush>>('pushRegs') ?? {};
      if (latest[wait.seat]?.token === reg.token) {
        delete latest[wait.seat];
        this.put('pushRegs', latest);
      }
    } else if (result === 'error') {
      console.warn(`[table ${meta.matchId}] push to seat ${wait.seat} failed`);
    }
  }

  /** Returns true when nothing is left to copy. */
  private async flush(): Promise<boolean> {
    const meta = this.meta();
    const url = this.env.DATABASE_URL;
    if (!meta) return true;
    const pending = this.sql
      .exec<{ entry: string }>('SELECT entry FROM events WHERE synced = 0 ORDER BY seq LIMIT 500')
      .toArray()
      .map((r) => r.entry);
    const dirty = this.get<Record<string, SeatConnection>>('seatsDirty') ?? {};
    if (!url) {
      if (pending.length) console.log(`[table ${meta.matchId}] no DATABASE_URL: ${pending.length} events kept here only`);
      return true;
    }
    try {
      if (!meta.initialSynced) {
        await writeInitialState(url, meta.matchId, this.get('initial')!, meta.createdAt);
        this.put('meta', { ...this.meta()!, initialSynced: true });
      }
      await writeTableEvents(url, meta.matchId, pending.map((e) => JSON.parse(e) as LogEntry));
      // Only rows unchanged since we read them: an undo during the write stays pending.
      for (const entry of pending) {
        const seq = (JSON.parse(entry) as LogEntry).seq;
        this.sql.exec('UPDATE events SET synced = 1 WHERE seq = ? AND entry = ?', seq, entry);
      }
      const seats = Object.values(dirty);
      if (seats.length) {
        await writeSeatConnections(url, meta.matchId, seats);
        const now = this.get<Record<string, SeatConnection>>('seatsDirty') ?? {};
        for (const s of seats) if (JSON.stringify(now[s.seat]) === JSON.stringify(s)) delete now[s.seat];
        this.put('seatsDirty', now);
      }
      const left = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM events WHERE synced = 0').one().n;
      return left === 0;
    } catch (e) {
      console.error(`[table ${meta.matchId}] Neon copy failed`, e);
      return false;
    }
  }

  async alarm(): Promise<void> {
    const meta = this.meta();
    if (!meta) return;
    const pushDue = this.get<number>('pushDue');
    if (pushDue !== null && pushDue <= Date.now()) await this.pushTick();
    const done = await this.flush();
    const now = Date.now();

    // R-PUSH3: tokens not used for 30 days are dropped.
    const regs = this.get<Record<string, SeatPushUsed>>('pushRegs') ?? {};
    const sent = this.get<Record<string, SeatSent>>('pushSent') ?? {};
    const pruned = pruneTokens(regs, sent, now);
    if (pruned.changed) this.put('pushRegs', pruned.regs);

    const step = storageStep({ status: meta.status, lastActivity: meta.lastActivity, now, synced: done });
    if (step.do === 'abandon') {
      if (this.env.DATABASE_URL) {
        try {
          await abandonMatch(this.env.DATABASE_URL, meta.matchId);
        } catch (e) {
          console.error(`[table ${meta.matchId}] could not abandon the match`, e);
          await this.setAlarmKeepingPush(now + RETRY_MS);
          return;
        }
      }
      this.put('meta', { ...meta, status: 'abandoned' });
      for (const sock of this.ctx.getWebSockets()) {
        this.send(sock, { t: 'ended', reason: 'idle' });
        sock.close(4410, 'Table ended');
      }
      // G15: delete once everything is in Neon (now, or on a retry).
      if (done) await this.wipe('abandoned');
      else await this.ctx.storage.setAlarm(now + RETRY_MS);
      return;
    }
    if (step.do === 'delete') {
      await this.wipe(meta.status === 'abandoned' ? 'abandoned' : 'ended');
      return;
    }
    if (step.do === 'retry') {
      await this.ctx.storage.setAlarm(now + RETRY_MS);
      return;
    }
    const tokenExpiry = nextTokenExpiry(pruned.regs, sent);
    const next = done ? step.nextCheck : now + RETRY_MS;
    await this.setAlarmKeepingPush(tokenExpiry ? Math.min(next, tokenExpiry) : next);
  }
}
