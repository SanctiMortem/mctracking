/**
 * Unit tests — hooks/useSharedTable.ts (virtual table Phase 2).
 *
 * The hook talks to a fake WebSocket wired to a real TableEngine, which does
 * what the Durable Object does (hello → welcome, act → engine, request ids
 * done once, newest connection takes the seat). Server traffic is queued and
 * delivered only on `flush()`, so each test sees the board before and after
 * the server answers.
 */
const mockGetToken = jest.fn(async () => 'token-user1');
jest.mock('@clerk/clerk-expo', () => ({
  useAuth: () => ({ getToken: mockGetToken }),
}));

import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { isPlaceholder, swapSeats, type CardDef, type TableDeck } from '@/game';
import { TableEngine, type ClientAction } from '@/game/engine';
import { useSharedTable } from '@/hooks/useSharedTable';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
const def = (id: string): CardDef => ({ id, name: id, typeLine: 'Creature — Bear', oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const deck = (seat: number): TableDeck => ({
  deckId: `d${seat}`,
  name: `Deck ${seat}`,
  commanders: [def(`s${seat}-cmd`)],
  library: Array.from({ length: 20 }, (_, i) => ({ def: def(`s${seat}-c${i}`), quantity: 1 })),
});

// ─── fake server + socket ─────────────────────────────────────────────────────

class FakeServer {
  engine = TableEngine.create(
    [0, 1, 2].map((i) => ({ name: `P${i}`, userId: `user${i}`, deck: deck(i) })),
    seeded(3),
  );
  sockets: FakeSocket[] = [];
  queue: (() => void)[] = [];
  done = new Set<string>();
  /** The line is open but nothing gets through (a phone that changed from wifi to mobile data). */
  silent = false;
  /** Requests the server loses while working on them (it threw, or was restarted): never answered. */
  lose = 0;
  /** What the next update carries instead of its patch. */
  spoil = 0;
  constructor() {
    this.engine.start(new Date(0));
  }
  flush() {
    while (this.queue.length) this.queue.shift()!();
  }
  toClient(ws: FakeSocket, msg: unknown) {
    if (this.spoil > 0 && (msg as { t: string }).t === 'update') { this.spoil--; msg = { ...(msg as object), patch: null }; }
    this.queue.push(() => ws.readyState === 1 && ws.onmessage?.({ data: JSON.stringify(msg) }));
  }
  fromClient(ws: FakeSocket, raw: string) {
    if (this.silent) return;
    this.queue.push(() => {
      if (raw.length > 64 * 1024) return ws.serverClose(1009);
      const msg = JSON.parse(raw);
      if (msg.t === 'ping') return this.toClient(ws, { t: 'pong' });
      // As the table does: nothing before hello.
      if (msg.t !== 'hello' && ws.seat === null) return ws.serverClose(4401);
      if (msg.t === 'hello') {
        const seat = Number(String(msg.token).replace('token-user', ''));
        for (const other of this.sockets) {
          if (other !== ws && other.seat === seat && other.readyState === 1) {
            this.toClient(other, { t: 'replaced' });
            this.queue.push(() => other.serverClose(4001));
          }
        }
        ws.seat = seat;
        this.toClient(ws, this.engine.welcome(seat));
        return;
      }
      if (msg.t === 'act') {
        if (this.lose > 0) { this.lose--; return; }
        if (this.done.has(msg.id)) return this.toClient(ws, { t: 'dup', ack: msg.id });
        const { messages } = this.engine.handle(ws.seat!, msg.action as ClientAction, msg.id);
        if (messages.get(ws.seat!)?.t !== 'reject') this.done.add(msg.id);
        for (const s of this.sockets) {
          const out = s.seat !== null ? messages.get(s.seat) : undefined;
          if (out && s.readyState === 1) this.toClient(s, out);
        }
      }
    });
  }
}

let server: FakeServer;

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = 0;
  seat: number | null = null;
  onopen?: () => void;
  onmessage?: (ev: { data: string }) => void;
  onclose?: (ev: { code: number }) => void;
  constructor(public url: string) {
    server.sockets.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    }, 0);
  }
  send(raw: string) {
    if (this.readyState !== 1) throw new Error('not open');
    server.fromClient(this, raw);
  }
  close(code = 1000) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    setTimeout(() => this.onclose?.({ code }), 0);
  }
  /** The line drops (airplane mode) or the server closes it. */
  serverClose(code = 1006) {
    this.close(code);
  }
}

const tick = (ms = 0) => act(async () => {
  await new Promise((r) => setTimeout(r, ms));
});
async function settle() {
  for (let i = 0; i < 4; i++) {
    await tick();
    await act(async () => server.flush());
  }
}

beforeEach(() => {
  server = new FakeServer();
  (global as unknown as { WebSocket: unknown }).WebSocket = FakeSocket;
  mockGetToken.mockImplementation(async () => 'token-user1');
});

// ─── tests ────────────────────────────────────────────────────────────────────

describe('useSharedTable', () => {
  it('shows my seat as seat 0 and the others as counts only', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await settle();
    const t = result.current;
    expect(t.status).toBe('live');
    expect(t.mySeat).toBe(1);
    expect(t.state.players[0].name).toBe('P1');
    expect(t.state.players[0].zones.hand.every((id) => !isPlaceholder(id))).toBe(true);
    // Server seat 0 now sits at board index 1.
    expect(t.state.players[1].name).toBe('P0');
    expect(t.state.players[1].zones.hand.every(isPlaceholder)).toBe(true);
    expect(t.state).toEqual(swapSeats(server.engine.view(1), 1, 0));
  });

  it('applies a public move at once, then agrees with the server', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await settle();
    const iid = result.current.state.players[0].zones.hand[0];
    act(() => {
      expect(result.current.dispatch({ type: 'move', seat: 0, iids: [iid], to: 'battlefield' })).toBe(true);
    });
    // Before the server answers.
    expect(result.current.state.players[0].zones.battlefield).toContain(iid);
    expect(server.engine.state.players[1].zones.battlefield).not.toContain(iid);
    await settle();
    expect(server.engine.state.players[1].zones.battlefield).toContain(iid);
    expect(result.current.state).toEqual(swapSeats(server.engine.view(1), 1, 0));
  });

  it('a draw waits for the server, which alone knows the card', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await settle();
    act(() => {
      result.current.dispatch({ type: 'draw', seat: 0, count: 1 });
    });
    expect(result.current.state.players[0].zones.hand).toHaveLength(7);
    await settle();
    expect(result.current.state.players[0].zones.hand).toHaveLength(8);
    expect(result.current.state.players[0].zones.hand.every((id) => !isPlaceholder(id))).toBe(true);
  });

  it('look at the top: the cards appear once the server shows them, and hide again after', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await settle();
    let resolved = false;
    act(() => {
      result.current.peek!({ top: 3 }).then(() => {
        resolved = true;
      });
    });
    expect(result.current.state.players[0].zones.library.every(isPlaceholder)).toBe(true);
    await settle();
    expect(resolved).toBe(true);
    const top = result.current.state.players[0].zones.library.slice(0, 3);
    expect(top.every((id) => !isPlaceholder(id) && result.current.state.cards[id])).toBe(true);
    act(() => {
      result.current.peek!(null);
    });
    await settle();
    expect(result.current.state.players[0].zones.library.every(isPlaceholder)).toBe(true);
  });

  it('reconnects after the line drops, resends what was in flight, and it happens once', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await settle();
    const ws = server.sockets[0];
    // A move is sent, then the line drops before the server answers…
    const iid = result.current.state.players[0].zones.hand[0];
    act(() => {
      result.current.dispatch({ type: 'move', seat: 0, iids: [iid], to: 'graveyard' });
    });
    await act(async () => server.flush()); // the server does it, but the answer is lost:
    server.queue.length = 0;
    ws.serverClose(1006);
    await tick();
    expect(result.current.status).toBe('reconnecting');
    // …meanwhile someone else changes the table.
    server.engine.handle(0, { kind: 'events', events: [{ type: 'life', seat: 1, delta: -4 }] });
    await tick(600);
    await settle();
    expect(result.current.status).toBe('live');
    expect(server.sockets).toHaveLength(2);
    expect(result.current.state.players[0].life).toBe(36);
    expect(result.current.state.players[0].zones.graveyard).toEqual([iid]);
    expect(server.engine.state.players[1].zones.graveyard).toEqual([iid]);
    expect(result.current.state).toEqual(swapSeats(server.engine.view(1), 1, 0));
  });

  it('knows when what it shows is the table now: not while the app sleeps or the line is down, until the server has answered', async () => {
    const heard: ((s: string) => void)[] = [];
    const real = AppState.addEventListener;
    AppState.addEventListener = ((_: string, f: (s: string) => void) => { heard.push(f); return { remove: () => {} }; }) as never;
    const { result, unmount } = renderHook(() => useSharedTable('wss://x'));
    await settle();
    expect(result.current.here).toBe(true);
    await act(async () => heard.forEach((f) => f('background')));
    expect(result.current.here).toBe(false);
    await act(async () => heard.forEach((f) => f('active')));
    expect(result.current.here).toBe(false);
    await settle();
    expect(result.current.here).toBe(true);
    await act(async () => server.sockets[0].serverClose());
    await tick();
    expect(result.current.here).toBe(false);
    await tick(600);
    await settle();
    expect(result.current.here).toBe(true);
    unmount();
    AppState.addEventListener = real;
  });

  it('a second device takes the seat; the first one stops', async () => {
    const first = renderHook(() => useSharedTable('ws://table/t/x'));
    await settle();
    const second = renderHook(() => useSharedTable('ws://table/t/x'));
    await settle();
    await tick(10);
    expect(first.result.current.status).toBe('replaced');
    expect(second.result.current.status).toBe('live');
    await tick(700);
    // The first device does not fight back.
    expect(server.sockets.filter((s) => s.readyState === 1)).toHaveLength(1);
  });

  it('undo goes to the server and the log hides the undone step', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await settle();
    act(() => {
      result.current.dispatch({ type: 'life', seat: 0, delta: -3 });
    });
    await settle();
    expect(result.current.canUndo).toBe(true);
    expect(result.current.log.at(-1)?.text).toBe('Life −3 (P1)');
    act(() => result.current.undo());
    await settle();
    expect(result.current.state.players[0].life).toBe(40);
    expect(result.current.log.some((l) => l.text === 'Life −3 (P1)')).toBe(false);
  });
});

describe('a request is never left without an answer (the board would take drags and refuse every tap that needs the server)', () => {
  /** Lets time pass with the server answering at once. */
  const pass = async (ms: number) => {
    for (let t = 0; t < ms; t += 100) await act(async () => { await jest.advanceTimersByTimeAsync(100); server.flush(); });
  };
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const life = (t: { state: { players: { life: number }[] } }) => t.state.players[0].life;

  it('the line goes silent without closing: a new one is opened and the request is done, once', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(300);
    server.silent = true;
    act(() => { result.current.dispatch({ type: 'draw', seat: 0, count: 1 }); });
    await pass(1000);
    expect(result.current.status).toBe('live');
    await pass(15_000);
    expect(result.current.status).not.toBe('live');
    server.silent = false;
    await pass(16_000);
    expect(result.current.status).toBe('live');
    expect(result.current.state.players[0].zones.hand).toHaveLength(8);
    expect(server.engine.state.players[1].zones.hand).toHaveLength(8);
  });

  it('a silent line is found out with nobody playing too', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(300);
    server.silent = true;
    await pass(40_000);
    expect(result.current.status).toBe('reconnecting');
    server.silent = false;
    await pass(16_000);
    expect(result.current.status).toBe('live');
  });

  it('a quiet table with a good line stays on it', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(120_000);
    expect(result.current.status).toBe('live');
    expect(server.sockets).toHaveLength(1);
  });

  it('the server loses one request: it is sent again', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(300);
    server.lose = 1;
    act(() => { result.current.dispatch({ type: 'draw', seat: 0, count: 1 }); });
    await pass(20_000);
    expect(result.current.status).toBe('live');
    expect(result.current.state.players[0].zones.hand).toHaveLength(8);
  });

  it('the server never answers one request: it is given up with a word, and the next one works', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(300);
    server.lose = 1000;
    let settled = false;
    act(() => { void result.current.peek!({ top: 1 }).then(() => { settled = true; }); });
    await pass(80_000);
    expect(settled).toBe(true);
    expect(result.current.message).toMatch(/did not answer/);
    server.lose = 0;
    const sockets = server.sockets.length;
    await pass(30_000);
    expect(server.sockets).toHaveLength(sockets);
    act(() => { result.current.dispatch({ type: 'draw', seat: 0, count: 1 }); });
    await pass(500);
    expect(result.current.state.players[0].zones.hand).toHaveLength(8);
  });

  it('a move made while the new line has not said hello yet does not close it', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(300);
    // Signing in takes a while on the new line.
    mockGetToken.mockImplementation(() => new Promise((r) => { setTimeout(() => r('token-user1'), 1000); }));
    server.sockets[0].serverClose(1006);
    await pass(700);
    act(() => { result.current.dispatch({ type: 'life', seat: 0, delta: -2 }); });
    await pass(2000);
    expect(server.sockets).toHaveLength(2);
    expect(result.current.status).toBe('live');
    expect(server.engine.state.players[1].life).toBe(38);
    expect(life(result.current)).toBe(38);
  });

  it('signing in never comes back: tried again', async () => {
    mockGetToken.mockImplementation(() => new Promise(() => undefined));
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(5000);
    mockGetToken.mockImplementation(async () => 'token-user1');
    await pass(30_000);
    expect(result.current.status).toBe('live');
  });

  it("an update the phone can't read: a fresh view of the table", async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(300);
    server.spoil = 1;
    act(() => { result.current.dispatch({ type: 'draw', seat: 0, count: 1 }); });
    await pass(3000);
    expect(result.current.status).toBe('live');
    expect(result.current.state.players[0].zones.hand).toHaveLength(8);
  });

  it('a request too big for the server is dropped, not sent again for ever', async () => {
    const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
    await pass(300);
    act(() => { result.current.rules!({ kind: 'put_ability', seat: 0, text: 'x'.repeat(70_000) }); });
    await pass(20_000);
    expect(result.current.status).toBe('live');
    expect(server.sockets.length).toBeLessThan(4);
  });
});

it('the host is gone before the engine started: this phone, next in line, becomes the one that starts it', async () => {
  jest.useFakeTimers();
  const pass = async (ms: number) => { for (let t = 0; t < ms; t += 500) await act(async () => { await jest.advanceTimersByTimeAsync(500); server.flush(); }); };
  const { result } = renderHook(() => useSharedTable('ws://table/t/x'));
  await pass(1000);
  expect(result.current.rulesHost).toBe(false); // nobody said yet who is here
  const now = Date.now();
  await act(async () => { server.toClient(server.sockets[0], { t: 'presence', connected: [1, 2], away: [0], awaySince: { 0: now }, now, waitMs: 60_000 }); server.flush(); });
  expect(result.current.rulesHost).toBe(false);
  await pass(62_000);
  expect(result.current.rulesHost).toBe(true);
  await act(async () => { server.toClient(server.sockets[0], { t: 'presence', connected: [0, 1, 2], away: [], awaySince: {}, now: Date.now(), waitMs: 60_000 }); server.flush(); });
  expect(result.current.rulesHost).toBe(false);
  jest.useRealTimers();
});
