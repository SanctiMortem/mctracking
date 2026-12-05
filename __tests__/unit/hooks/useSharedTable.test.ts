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
  constructor() {
    this.engine.start(new Date(0));
  }
  flush() {
    while (this.queue.length) this.queue.shift()!();
  }
  toClient(ws: FakeSocket, msg: unknown) {
    this.queue.push(() => ws.readyState === 1 && ws.onmessage?.({ data: JSON.stringify(msg) }));
  }
  fromClient(ws: FakeSocket, raw: string) {
    this.queue.push(() => {
      const msg = JSON.parse(raw);
      if (msg.t === 'ping') return;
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
