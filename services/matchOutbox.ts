/**
 * matchOutbox — the tracker's unsent changes. Nothing typed is ever dropped for lack of signal.
 *
 * Every write of one match (a flush of taps, a death, a turn, an undo) goes through one queue, first
 * in, first out, and stays in it until the server has answered. The queue lives outside React, so it
 * keeps sending after the tracker closes, and it is kept on the phone, so it survives the app closing.
 *
 * Sending the same item twice is safe: each write carries a group id the server recognises, and an
 * undo names its exact events. Only an answer that can never succeed (the match is over, the item is
 * refused) takes an unsent item out.
 */
import type { FlushChange } from '@/services/undoGroups';

export type OutboxWrite = {
  kind: 'write';
  /** Also the server's debounce group id. */
  id: string;
  participationId: string;
  /** A flush of counters, or… */
  changes?: FlushChange[];
  /** …one marker event. */
  eventType?: 'player_died' | 'turn_passed';
  turnDurationSeconds?: number;
  /** This phone's clock when it was made. */
  at?: number;
  /** Undone here after it may already have reached the server: undo it there once it is confirmed. */
  cancelled?: boolean;
};

export type OutboxUndo = {
  kind: 'undo';
  id: string;
  eventIds: string[];
  /** Players it touches, and whether it takes back a turn or a death (see `touches`). */
  participationIds: string[];
  types: string[];
  /** The second half of a cancelled write; not something the player is waiting for. */
  silent?: boolean;
};

export type OutboxItem = OutboxWrite | OutboxUndo;

export type OutboxKind = 'turn_passed' | 'player_died';

export interface OutboxStore {
  read(key: string): Promise<string | null>;
  write(key: string, text: string): void;
  remove(key: string): void;
}

export interface OutboxHandlers<R> {
  send: (item: OutboxItem) => Promise<R>;
  /** Server event ids created by a write, to undo a cancelled one. */
  eventIdsOf: (result: R) => string[];
  onSent?: (item: OutboxItem, result: R) => void;
  /** The server refused the item for good. */
  onRejected?: (item: OutboxItem, error: unknown) => void;
}

const RETRY_MS = [400, 1000, 2000, 4000, 8000];
const SEND_TIMEOUT_MS = 20_000;

/** True when sending again cannot help. No answer, timeouts, sign-in and server trouble all can. */
export function isPermanentError(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 && ![401, 408, 425, 429].includes(status);
}

function parseItems(text: string | null): OutboxItem[] {
  if (!text) return [];
  try {
    const items = JSON.parse(text) as unknown;
    if (!Array.isArray(items)) return [];
    return items.filter(
      (i): i is OutboxItem => !!i && typeof i.id === 'string' && (i.kind === 'write' || i.kind === 'undo'),
    );
  } catch {
    return [];
  }
}

export class MatchOutbox<R = unknown> {
  private items: OutboxItem[] = [];
  private handlers: OutboxHandlers<R> | null = null;
  private listeners = new Set<() => void>();
  private waiters = new Map<string, (() => void)[]>();
  private running = false;
  private started = false;
  /** The head has been handed to the network at least once. */
  private headTried = false;
  private failures = 0;
  private wake: (() => void) | null = null;
  /** Device clock when an item touching this key last left the queue. */
  private settledAt = new Map<string, number>();

  constructor(
    private readonly key: string,
    private readonly store: OutboxStore | null,
    private readonly timeoutMs: number = SEND_TIMEOUT_MS,
  ) {}

  /** What was still unsent when the app last closed. Call once, before `start`. */
  async restore(): Promise<readonly OutboxItem[]> {
    if (!this.started && this.items.length === 0 && this.store) {
      const saved = parseItems(await this.store.read(this.key).catch(() => null));
      this.items = [...saved, ...this.items];
      // The app may have closed with the first one on its way.
      this.headTried = saved.length > 0;
    }
    return this.items;
  }

  setHandlers(handlers: OutboxHandlers<R>): void {
    this.handlers = handlers;
  }

  start(): void {
    this.started = true;
    this.changed();
    void this.pump();
  }

  get all(): readonly OutboxItem[] {
    return this.items;
  }

  /** Changes the player made that the server does not have yet. */
  get unsentCount(): number {
    return this.items.filter((i) => (i.kind === 'write' ? !i.cancelled : !i.silent)).length;
  }

  /** Sending has failed more than once in a row: worth telling the player. */
  get stuck(): boolean {
    return this.failures > 1 && this.items.length > 0;
  }

  add(item: OutboxItem): Promise<void> {
    this.items = [...this.items, item];
    this.changed();
    const done = new Promise<void>((resolve) => {
      this.waiters.set(item.id, [...(this.waiters.get(item.id) ?? []), resolve]);
    });
    void this.pump();
    return done;
  }

  /** The newest change made here that the server has not confirmed. */
  newestWrite(): OutboxWrite | null {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.kind === 'write' && !item.cancelled) return item;
    }
    return null;
  }

  /** Take back an unconfirmed write: removed if it was never sent, else undone once confirmed. */
  cancel(id: string): void {
    const index = this.items.findIndex((i) => i.id === id && i.kind === 'write');
    if (index < 0) return;
    const maybeSent = index === 0 && this.headTried;
    if (maybeSent) {
      this.items = this.items.map((i) => (i.id === id ? { ...(i as OutboxWrite), cancelled: true } : i));
    } else {
      const [item] = this.items.slice(index, index + 1);
      this.items = this.items.filter((i) => i.id !== id);
      this.settle(item);
    }
    this.changed();
  }

  /** Drop writes the loaded match already contains; a cancelled one becomes its undo. */
  reconcile(eventIdsByGroup: ReadonlyMap<string, string[]>): void {
    const next: OutboxItem[] = [];
    for (const item of this.items) {
      const ids = item.kind === 'write' ? eventIdsByGroup.get(item.id) : undefined;
      if (!ids) next.push(item);
      else if (item.kind === 'write' && item.cancelled) next.push(this.undoOf(item, ids));
    }
    this.items = next;
    this.changed();
  }

  /** Unconfirmed work touching a player's counters, or the match's turns or deaths. */
  touches(key: string): boolean {
    return this.items.some((i) => keysOf(i).includes(key));
  }

  /**
   * May a poll sent at `requestedAtMs` speak for this player / turns / deaths? Only when nothing of
   * ours is waiting and the poll left after our last answer came back. Both times are this phone's.
   */
  covers(key: string, requestedAtMs: number): boolean {
    return !this.touches(key) && (this.settledAt.get(key) ?? 0) < requestedAtMs;
  }

  /** Nothing of ours is waiting, and the last answer came back before `requestedAtMs`. */
  quietSince(requestedAtMs: number): boolean {
    return this.items.length === 0 && [...this.settledAt.values()].every((at) => at < requestedAtMs);
  }

  /** Resolves true once nothing is waiting, or false after `ms`. */
  async drained(ms: number): Promise<boolean> {
    if (this.items.length === 0) return true;
    this.kick();
    return new Promise((resolve) => {
      const finish = (ok: boolean) => {
        clearTimeout(timer);
        off();
        resolve(ok);
      };
      const off = this.subscribe(() => {
        if (this.items.length === 0) finish(true);
      });
      const timer = setTimeout(() => finish(false), ms);
    });
  }

  /** Signal is back (a poll landed, the app came to the front): try now instead of waiting. */
  kick(): void {
    this.wake?.();
    void this.pump();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private changed(): void {
    if (this.store) {
      try {
        if (this.items.length === 0) this.store.remove(this.key);
        else this.store.write(this.key, JSON.stringify(this.items));
      } catch {
        // Keeping it on disk is a second safety net; the queue in memory goes on.
      }
    }
    for (const fn of this.listeners) fn();
  }

  private settle(item: OutboxItem): void {
    const now = Date.now();
    for (const key of keysOf(item)) this.settledAt.set(key, now);
    for (const resolve of this.waiters.get(item.id) ?? []) resolve();
    this.waiters.delete(item.id);
  }

  private undoOf(item: OutboxWrite, eventIds: string[]): OutboxUndo {
    return {
      kind: 'undo',
      id: `undo-${item.id}`,
      eventIds,
      participationIds: [item.participationId],
      types: item.eventType ? [item.eventType] : [],
      silent: true,
    };
  }

  private async pump(): Promise<void> {
    if (this.running || !this.started || !this.handlers) return;
    this.running = true;
    try {
      while (this.items.length > 0) {
        const sentId = this.items[0].id;
        this.headTried = true;
        let result: R;
        try {
          result = await withTimeout(this.handlers.send(this.items[0]), this.timeoutMs);
        } catch (error) {
          if (isPermanentError(error)) {
            const [dead] = this.items;
            this.items = this.items.slice(1);
            this.headTried = false;
            this.settle(dead);
            this.changed();
            if (!(dead.kind === 'write' && dead.cancelled)) this.handlers.onRejected?.(dead, error);
            continue;
          }
          this.failures += 1;
          this.changed();
          await this.pause(RETRY_MS[Math.min(this.failures - 1, RETRY_MS.length - 1)]);
          continue;
        }
        // Read the head again: it may have been cancelled while the request was out.
        const head = this.items[0];
        if (!head || head.id !== sentId) continue;
        this.failures = 0;
        this.headTried = false;
        if (head.kind === 'write' && head.cancelled) {
          this.items = [this.undoOf(head, this.handlers.eventIdsOf(result)), ...this.items.slice(1)];
        } else {
          this.items = this.items.slice(1);
          this.handlers.onSent?.(head, result);
        }
        this.settle(head);
        this.changed();
      }
    } finally {
      this.running = false;
    }
  }

  private pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.wake = null;
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.wake = done;
    });
  }
}

function keysOf(item: OutboxItem): string[] {
  if (item.kind === 'undo') return [...item.participationIds, ...item.types];
  return item.eventType ? [item.participationId, item.eventType] : [item.participationId];
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// ─── One queue per match, on this phone ──────────────────────────────────────

const outboxes = new Map<string, MatchOutbox<unknown>>();

export function outboxFor<R>(matchId: string): MatchOutbox<R> {
  let box = outboxes.get(matchId);
  if (!box) {
    box = new MatchOutbox<unknown>(matchId, deviceStore());
    outboxes.set(matchId, box);
  }
  return box as MatchOutbox<R>;
}

function deviceStore(): OutboxStore | null {
  try {
    // Loaded lazily: a build or a test without the module still queues in memory.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const dir = new Directory(Paths.document, 'match-outbox');
    const file = (key: string) => new File(dir, `${key.replace(/[^a-zA-Z0-9-]/g, '')}.json`);
    return {
      async read(key) {
        const f = file(key);
        return f.exists ? f.text() : null;
      },
      write(key, text) {
        if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
        const f = file(key);
        if (!f.exists) f.create();
        f.write(text);
      },
      remove(key) {
        const f = file(key);
        if (f.exists) f.delete();
      },
    };
  } catch {
    return null;
  }
}
