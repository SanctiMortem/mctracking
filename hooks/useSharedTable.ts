/**
 * useSharedTable — this phone's seat at a table game (virtual table Phase 2,
 * docs/VIRTUAL_TABLE_PLAN.md §3.6, §3.9).
 *
 * - Opens the table server's WebSocket and sends the Clerk token as the first
 *   message (never in the URL).
 * - Keeps the server's view of the table (`confirmed`) plus this phone's
 *   requests still in flight (`pending`). Public actions (tap, move, life…)
 *   are applied at once on top of the confirmed view; draws, shuffles,
 *   searches and looks wait for the server, which alone holds hidden cards.
 * - Shows its own seat as seat 0 (`swapSeats`), so the Phase 1 board draws it
 *   unchanged, and swaps back before sending.
 * - Reconnects on its own and gets a fresh view; requests that were in
 *   flight are sent again with the same ids, and the server does each once.
 *   A second device taking the seat ends this one ("replaced").
 * - A line can go dead without closing (wifi to mobile data): the board would keep
 *   taking drags while everything the server decides went nowhere. So whatever is
 *   sent has to be answered in SILENT_MS, or the line is dropped and opened again.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';

import {
  apply,
  applyPatch,
  swapEventSeats,
  swapSeats,
  type TableEvent,
  type TableState,
} from '@/game';
import { withActor } from '@/game/describe';
import type { ClientAction, LogLine as ServerLogLine, SeatInfo, ServerMessage } from '@/game/engine';
import type { BoardGame } from '@/components/table/GoldfishTable';
import { snapshotOf, swapActionSeats, swapSnapshotSeats, type RulesAction } from '@/rules/engine/live';
import type { PushRegistration } from '@/hooks/usePushToken';
import { tw } from '@/components/table/words';
import { standInFrom } from '@/components/table/AwaySeatBar';
import { ACT_FOR_WAIT_MS } from '@/rules/engine/actFor';

export type TableStatus = 'connecting' | 'live' | 'reconnecting' | 'replaced' | 'ended' | 'error';

/** Applied on the phone before the server answers. Everything else waits. */
const PREDICTED: ReadonlySet<TableEvent['type']> = new Set([
  'tap', 'untap_all', 'arrange', 'attach', 'move', 'flip', 'transform', 'counter',
  'token_create', 'copy', 'top_revealed', 'life', 'poison', 'keep', 'token_art',
]);

const RETRY_MS = [500, 1000, 2000, 4000, 8000, 15000];
/** Nothing heard for this long after something was sent (or since the line was asked for): the line is dead. */
const SILENT_MS = 12_000;
/** A request sent this many times without its answer is given up, so it can't hold the table. */
const MAX_SENDS = 3;
/** The server refuses longer messages by closing the line (table-server MAX_MESSAGE_BYTES). */
const MAX_MESSAGE = 64 * 1024;

/**
 * The away times the server stamped, on this phone's clock: the server sends when each seat left on ITS clock
 * and its clock as it sent the message; the difference to this phone's clock moves them over. The phone only
 * displays the countdown; the server decides whether the host may act (rules/engine/actFor.ts).
 */
export function awayOnPhoneClock(msg: { awaySince?: Record<string, number>; now?: number }, phoneNow: number): Record<string, number> {
  if (!msg.awaySince || typeof msg.now !== 'number') return {};
  const shift = phoneNow - msg.now;
  return Object.fromEntries(Object.entries(msg.awaySince).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, v + shift]));
}

type ControlMessage =
  | { t: 'presence'; connected: number[]; away?: number[]; awaySince?: Record<string, number>; now?: number; waitMs?: number }
  | { t: 'replaced' }
  | { t: 'dup'; ack: string }
  | { t: 'pong' }
  | { t: 'ended'; reason: string }
  | { t: 'error'; code: string; message: string };

interface Pending {
  id: string;
  action: ClientAction;
  /** Server-seat events applied locally until the server answers. */
  predicted: TableEvent[] | null;
  /** Times sent, and when last. */
  sends: number;
  sentAt: number;
}

export interface SharedTable extends BoardGame {
  status: TableStatus;
  /** Why the table could not be joined, or the last refused action. */
  message: string | null;
  seats: Omit<SeatInfo, 'userId'>[];
  /** This phone's seat at the server (on the board it is always seat 0). */
  mySeat: number;
  /** Seats with a phone connected, in server numbering. */
  connected: number[];
  /** Seats whose phone closed or went to the background, in server numbering (the host may act for them after a wait). */
  away: number[];
  /** When each away seat left (server numbering), the server's stamp moved to this phone's clock; and the server's wait. */
  awayAt: Record<string, number>;
  awayWaitMs?: number;
  /** This phone is open and what it shows is the table now; false while it sleeps, or the line is down, until the server has answered again. */
  here: boolean;
  /** Since when it is not (null: it is). */
  leftAt: number | null;
  ready: boolean;
  /** Push for this seat (build 1.1.0+): sent now and again after every reconnect. */
  setPush: (reg: PushRegistration | null) => void;
}

function newDeviceId() {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function useSharedTable(url: string | null): SharedTable {
  const { getToken } = useAuth();
  // Clerk's getToken identity is unstable — hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [status, setStatus] = useState<TableStatus>('connecting');
  const [message, setMessage] = useState<string | null>(null);
  const [seats, setSeats] = useState<Omit<SeatInfo, 'userId'>[]>([]);
  const [connected, setConnected] = useState<number[]>([]);
  const [away, setAway] = useState<number[]>([]);
  const [awayAt, setAwayAt] = useState<Record<string, number>>({});
  const [awayWaitMs, setAwayWaitMs] = useState<number | undefined>(undefined);
  const [log, setLog] = useState<ServerLogLine[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  // Bumped whenever confirmed/pending change, to recompute the board.
  const [version, setVersion] = useState(0);

  // (Stamped as it happens: a phone may freeze the app before anything is drawn again.)
  const [leftAt, setLeftAt] = useState<number | null>(null);
  const leave = useCallback(() => { const at = Date.now(); setLeftAt((v) => v ?? at); }, []);
  const asleep = useRef(false);

  const wsRef = useRef<WebSocket | null>(null);
  const confirmed = useRef<TableState | null>(null);
  const pending = useRef<Pending[]>([]);
  const mySeat = useRef(0);
  const logSeq = useRef(0);
  const counter = useRef(0);
  const device = useRef(newDeviceId());
  const waiters = useRef(new Map<string, () => void>());
  const stopped = useRef(false);
  const attempt = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The line on which the server said welcome: nothing but hello goes out before it. */
  const welcomed = useRef<WebSocket | null>(null);
  /** Since when an answer is owed on this line (hello, ping); null: none. */
  const owed = useRef<number | null>(null);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  // Push registration and app state for the table server (table-server/src/push.ts).
  const pushReg = useRef<PushRegistration | null>(null);
  const sendRaw = useCallback((m: object) => {
    const ws = wsRef.current;
    if (ws && ws === welcomed.current && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  }, []);
  const ping = useCallback(() => {
    if (!wsRef.current || wsRef.current !== welcomed.current) return;
    sendRaw({ t: 'ping' });
    owed.current ??= Date.now();
  }, [sendRaw]);
  const sendPush = useCallback(() => {
    if (pushReg.current) sendRaw({ t: 'push', ...pushReg.current });
  }, [sendRaw]);
  const setPush = useCallback((reg: PushRegistration | null) => {
    pushReg.current = reg;
    sendPush();
  }, [sendPush]);

  const settle = useCallback((id: string | undefined) => {
    if (!id) return;
    pending.current = pending.current.filter((p) => p.id !== id);
    waiters.current.get(id)?.();
    waiters.current.delete(id);
  }, []);

  const send = useCallback((p: Pending) => {
    const ws = wsRef.current;
    if (!ws || ws !== welcomed.current || ws.readyState !== WebSocket.OPEN) return;
    p.sends += 1;
    p.sentAt = Date.now();
    ws.send(JSON.stringify({ t: 'act', id: p.id, action: p.action }));
  }, []);

  /** Requests that will never be answered: let go, with a word. */
  const giveUp = useCallback((which: (p: Pending) => boolean, why: string) => {
    const gone = pending.current.filter(which);
    if (!gone.length) return;
    for (const p of gone) settle(p.id);
    setMessage(why);
    bump();
  }, [bump, settle]);

  const onMessage = useCallback(
    (msg: ServerMessage | ControlMessage) => {
      switch (msg.t) {
        case 'welcome':
          confirmed.current = msg.view;
          mySeat.current = msg.seat;
          logSeq.current = msg.logSeq;
          attempt.current = 0;
          setSeats(msg.seats);
          setLog(msg.log);
          setCanUndo(msg.canUndo);
          setStatus('live');
          if (!asleep.current) setLeftAt(null);
          setMessage(null);
          giveUp((p) => p.sends >= MAX_SENDS, tw('live.noAnswer'));
          // What was in flight when the line dropped: the server does each once.
          for (const p of pending.current) send(p);
          sendPush();
          bump();
          break;
        case 'update': {
          if (!confirmed.current) return;
          confirmed.current = applyPatch(confirmed.current, msg.patch);
          logSeq.current = msg.logSeq;
          setCanUndo(msg.canUndo);
          if (msg.lines.length || msg.undone) {
            const undone = new Set(msg.undone ?? []);
            setLog((l) => [...l.map((x) => (undone.has(x.seq) ? { ...x, undone: true } : x)), ...msg.lines]);
          }
          const roll = msg.events.find((e) => e.type === 'dice' && e.seat === mySeat.current);
          if (roll?.type === 'dice') {
            setLastRoll(roll.sides === 2 ? (roll.result === 1 ? 'Heads' : 'Tails') : `d${roll.sides}: ${roll.result}`);
          }
          settle(msg.ack);
          bump();
          break;
        }
        case 'reject':
          settle(msg.ack);
          setMessage(msg.reason);
          bump();
          break;
        case 'dup':
          settle(msg.ack);
          bump();
          break;
        case 'presence':
          setConnected(msg.connected);
          setAway(Array.isArray(msg.away) ? msg.away : []);
          setAwayAt(awayOnPhoneClock(msg, Date.now()));
          setAwayWaitMs(typeof msg.waitMs === 'number' && msg.waitMs > 0 ? msg.waitMs : undefined);
          break;
        // (Asked as the app came back: everything the table sent meanwhile is here.)
        case 'pong':
          if (!asleep.current) setLeftAt(null);
          break;
        case 'replaced':
          stopped.current = true;
          setStatus('replaced');
          setMessage('This seat moved to another device.');
          break;
        case 'ended':
          stopped.current = true;
          setStatus('ended');
          setMessage(
            msg.reason === 'completed'
              ? 'The game is over.'
              : msg.reason === 'idle'
                ? 'This table closed after two weeks without play.'
                : 'This table has ended.',
          );
          break;
        case 'error':
          setMessage(msg.message);
          if (msg.code === 'not_seated') {
            stopped.current = true;
            setStatus('error');
          }
          break;
      }
    },
    [bump, giveUp, send, settle, sendPush],
  );

  const connect = useCallback(() => {
    if (!url || stopped.current) return;
    if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) return;
    const ws = new WebSocket(url);
    wsRef.current = ws;
    owed.current = Date.now();
    ws.onopen = async () => {
      const token = await getTokenRef.current().catch(() => null);
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ t: 'hello', token, lastSeq: logSeq.current, device: device.current }));
    };
    ws.onmessage = (ev) => {
      if (wsRef.current !== ws) return;
      try {
        const msg = JSON.parse(String(ev.data)) as ServerMessage | ControlMessage;
        if (msg.t === 'welcome') welcomed.current = ws;
        // (Before the welcome only the welcome will do: the others don't mean we are seated.)
        if (welcomed.current === ws) owed.current = null;
        onMessage(msg);
      } catch (e) {
        // What this phone shows is no longer the table: a fresh view.
        console.warn('[table] bad message', e);
        drop.current();
      }
    };
    ws.onclose = (ev) => {
      // One that was dropped already has its successor.
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      if (ev.code === 4001) {
        stopped.current = true;
        setStatus('replaced');
        setMessage('This seat moved to another device.');
      } else if (ev.code === 4403 || ev.code === 4404 || ev.code === 4410) {
        stopped.current = true;
        setStatus(ev.code === 4410 ? 'ended' : 'error');
      }
      if (stopped.current) return;
      setStatus('reconnecting');
      leave();
      const delay = RETRY_MS[Math.min(attempt.current, RETRY_MS.length - 1)];
      attempt.current += 1;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(connect, delay);
    };
  }, [url, onMessage, leave]);

  /** Leaves a line that is dead (its own close may take minutes to come) and opens another. */
  const drop = useRef(() => {});
  drop.current = () => {
    const ws = wsRef.current;
    if (!ws) return;
    ws.onclose?.({ code: 1006 } as CloseEvent);
    try { ws.close(); } catch { /* already gone */ }
  };

  useEffect(() => {
    stopped.current = false;
    connect();
    // Back from the background: reconnect now instead of waiting out a retry.
    const sub = AppState.addEventListener('change', (s) => {
      // The table server sends "your turn" only while the app is not open.
      if (s === 'active' || s === 'background') sendRaw({ t: 'app', state: s });
      if (s === 'background') { asleep.current = true; leave(); }
      if (s === 'active') asleep.current = false;
      if (s !== 'active' || stopped.current) return;
      if (!wsRef.current) {
        if (retryTimer.current) clearTimeout(retryTimer.current);
        attempt.current = 0;
        connect();
        return;
      }
      // The line may have died while the app slept: asked now, and the wait counts from now.
      const now = Date.now();
      if (owed.current !== null) owed.current = now;
      for (const p of pending.current) p.sentAt = now;
      ping();
    });
    // Keep the line warm through proxies (answered without waking the server).
    const warm = setInterval(ping, 25_000);
    const watch = setInterval(() => {
      const late = (at: number) => Date.now() - at > SILENT_MS;
      if (!wsRef.current) return;
      if ((owed.current !== null && late(owed.current)) || (welcomed.current === wsRef.current && pending.current.some((p) => late(p.sentAt)))) drop.current();
    }, 1000);
    return () => {
      stopped.current = true;
      sub.remove();
      clearInterval(warm);
      clearInterval(watch);
      if (retryTimer.current) clearTimeout(retryTimer.current);
      wsRef.current?.close(1000);
      wsRef.current = null;
    };
  }, [connect, ping, sendRaw, leave]);

  // ── What the board shows ──────────────────────────────────────────────────
  const serverState = useMemo(() => {
    let s = confirmed.current;
    if (!s) return null;
    for (const p of pending.current) {
      if (!p.predicted) continue;
      try {
        for (const e of p.predicted) s = apply(s, e);
      } catch {
        // The server will say no; skip it until then.
      }
    }
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  const serverStateRef = useRef(serverState);
  serverStateRef.current = serverState;

  const state = useMemo(() => {
    if (!serverState) return null;
    const s = swapSeats(serverState, mySeat.current, 0);
    // The rules engine's state, in the board's numbering too.
    const snap = snapshotOf(s);
    return snap ? { ...s, rules: swapSnapshotSeats(snap, mySeat.current, 0) as unknown as TableState['rules'] } : s;
  }, [serverState]);

  const request = useCallback(
    (action: ClientAction, predicted: TableEvent[] | null): Promise<void> => {
      const id = `${device.current}-${++counter.current}`;
      const p: Pending = { id, action, predicted, sends: 0, sentAt: Date.now() };
      if (JSON.stringify(action).length > MAX_MESSAGE - 200) {
        setMessage(tw('live.tooBig'));
        return Promise.resolve();
      }
      pending.current = [...pending.current, p];
      const done = new Promise<void>((resolve) => waiters.current.set(id, resolve));
      send(p);
      bump();
      return done;
    },
    [bump, send],
  );

  const dispatch = useCallback(
    (input: TableEvent | TableEvent[] | null) => {
      if (!input) return false;
      const local = Array.isArray(input) ? input : [input];
      if (local.length === 0 || !serverStateRef.current) return false;
      const events = local.map((e) => swapEventSeats(e, 0, mySeat.current));
      const predict = events.every((e) => PREDICTED.has(e.type));
      if (predict) {
        try {
          let s = serverStateRef.current;
          for (const e of events) s = apply(s, e);
        } catch (err) {
          console.warn('[table]', (err as Error).message);
          return false;
        }
      }
      setMessage(null);
      void request({ kind: 'events', events }, predict ? events : null);
      return true;
    },
    [request],
  );

  const undo = useCallback(() => {
    void request({ kind: 'undo' }, null);
  }, [request]);

  const peek = useCallback((what: { top: number } | 'all' | null) => request({ kind: 'peek', what }, null), [request]);

  // Rules engine: the server runs it; the phone sends what its player did.
  const rules = useCallback((action: RulesAction) => {
    if (!serverStateRef.current) return false;
    setMessage(null);
    void request({ kind: 'rules', action: swapActionSeats(action, 0, mySeat.current) }, null);
    return true;
  }, [request]);

  const boardLog = useMemo(() => {
    const names = new Map(seats.map((s) => [s.seat, s.name]));
    return log
      .filter((l) => !l.undone && l.text)
      .map((l) => ({
        seq: l.seq,
        turn: l.turn,
        text: l.actor === 'server' || l.actor === mySeat.current ? l.text : withActor(l.text, names.get(l.actor) ?? 'Someone', [...names.values()]),
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, seats, mySeat.current]); // (Not on every message: most say nothing in the log, and it is long late in a game.)

  // The host, or their stand-in once they have been away long enough (rules/engine/actFor.ts): somebody can always start the engine.
  const from = state ? standInFrom(state, { mySeat: mySeat.current, connected, away, awayAt, awayWaitMs }, awayWaitMs ?? ACT_FOR_WAIT_MS) : null;
  const rulesHost = from !== null && from <= Date.now();
  const [, hostTick] = useState(0);
  useEffect(() => {
    if (from === null || rulesHost) return;
    const t = setTimeout(() => hostTick((n) => n + 1), Math.max(0, from - Date.now()) + 500);
    return () => clearTimeout(t);
  }, [from, rulesHost]);

  return {
    state: state as TableState,
    ready: !!state,
    log: boardLog,
    canUndo,
    dispatch,
    undo,
    peek,
    rules,
    rulesHost,
    lastRoll,
    status,
    message,
    seats,
    mySeat: mySeat.current,
    connected,
    away,
    awayAt,
    awayWaitMs,
    here: leftAt === null,
    leftAt,
    setPush,
  };
}
