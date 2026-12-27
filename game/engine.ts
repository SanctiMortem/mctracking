/**
 * Virtual table — the authoritative table (Phase 2, plan §3.5, §3.9).
 *
 * Plain TypeScript with no Cloudflare or network code: the table server's
 * Durable Object wraps one engine per table, and the unit tests drive it
 * directly. The engine:
 *
 *  - turns a seat's request into events, making every random choice itself
 *    (shuffles, mulligans, dice) with the secure random source it is given;
 *  - validates and applies them, and keeps the event log;
 *  - builds every outgoing message from `viewFor` / `diffView` / `redact`, so
 *    nothing else can put a hidden card into a message.
 */
import { diceEvent, mulliganEvent, shuffleEvent, type Rng } from './actions';
import { apply, createTable, locate, OPENING_HAND, replay, TableError, seatAfter } from './core';
import { describe } from './describe';
import type { SeatId, TableDeck, TableEvent, TableState } from './types';
import { validate } from './validate';
import { bothViews, diffView, redact, viewFor, type Viewer, type ViewPatch } from './view';

// ─── Protocol ─────────────────────────────────────────────────────────────────

/** What a phone may ask for. */
export type ClientAction =
  /**
   * One step (several events undo together). Random parts the phone filled in
   * — shuffle orders, dice results — are ignored and redone here.
   */
  | { kind: 'events'; events: TableEvent[] }
  /** Look at the top N, search the whole library, or stop looking (null). */
  | { kind: 'peek'; what: { top: number } | 'all' | null }
  /** Undo my last step, if the newest step at the table is mine. */
  | { kind: 'undo' }
  /** Rules engine (when the table has it): a cast, a pass, an answer, moves by hand… (rules/engine/live.ts). */
  | { kind: 'rules'; action: unknown };

/**
 * The rules engine, plugged in by the table server (game/ doesn't depend on rules/). It turns a
 * seat's rules action into table events, made by the server and trusted like the deal. Moves by
 * hand inside the action (`manualEvents`) are checked like any phone's events first.
 */
export interface RulesPlug {
  /** `manual`: the action's own moves, checked and with random parts redone by the server. */
  step(state: TableState, action: unknown, seat: SeatId, manual: TableEvent[]): {
    events: TableEvent[];
    error?: string;
    /** Library cards a seat may now see (the cards of the question it's being asked). */
    peeks?: Record<number, string[]>;
  };
  /** Events typed by the player inside the action, to validate as theirs. */
  manualEvents(action: unknown): TableEvent[];
}

export interface SeatInfo {
  seat: SeatId;
  name: string;
  deckName: string;
  /** Def ids of this seat's commanders (for the command-zone tax label). */
  commanderDefIds: string[];
  participationId?: string;
  playerId?: string;
  userId?: string;
}

export interface LogLine {
  seq: number;
  turn: number;
  actor: SeatId | 'server';
  text: string;
  undone?: boolean;
}

export type ServerMessage =
  | {
      t: 'welcome';
      seat: SeatId;
      seats: SeatInfo[];
      view: TableState;
      logSeq: number;
      log: LogLine[];
      canUndo: boolean;
    }
  | {
      t: 'update';
      logSeq: number;
      patch: ViewPatch;
      /** New log lines, as this seat may read them. */
      lines: LogLine[];
      /** The new events, redacted for this seat. */
      events: TableEvent[];
      /** Seqs that were just undone. */
      undone?: number[];
      canUndo: boolean;
      /** The request of this seat that this update answers. */
      ack?: string;
    }
  | { t: 'reject'; ack: string; reason: string };

/** One event in the log. Several events from one request share a `group`. */
export interface LogEntry {
  seq: number;
  group: number;
  at: string;
  actor: SeatId | 'server';
  turn: number;
  event: TableEvent;
  /** Library cards the actor saw (look at top N, search). Never sent to a phone. */
  seen?: string[];
  undone: boolean;
  undoneAt?: string;
  /** The event as a spectator may see it: what `table_events.public` stores. */
  public: TableEvent;
  /** The log line each seat reads, by seat; `spectator` for everyone else. */
  text: Record<string, string>;
}

export interface EngineData {
  initial: TableState;
  log: LogEntry[];
  seats: SeatInfo[];
  /** Library cards each seat is looking at, by seat. */
  peeks?: Record<string, string[]>;
}

const LOG_LINES_ON_WELCOME = 2000;

// ─── Engine ───────────────────────────────────────────────────────────────────

/**
 * " (Ana)": whose card was revealed, or went from a library to exile or a graveyard, when it isn't the player the line is
 * attributed to (whoever's action it was): "exile the top card of each player's library" is one player's action, on everyone's cards.
 */
function ofWhom(state: TableState, event: TableEvent, actor: SeatId | 'server'): string {
  const first = event.type === 'reveal' || (event.type === 'move' && (event.to === 'exile' || event.to === 'graveyard') && !event.leftGame) ? event.iids[0] : undefined;
  const at = first === undefined ? null : locate(state, first);
  if (!at || state.players.length < 2 || at.seat === actor || (event.type === 'move' && at.zone !== 'library')) return '';
  return ` (${state.players[at.seat].name})`;
}

export class TableEngine {
  readonly initial: TableState;
  readonly seats: SeatInfo[];
  log: LogEntry[];
  state: TableState;
  /** Library cards each seat may see right now. */
  private peeks = new Map<SeatId, Set<string>>();

  constructor(data: EngineData, private rng: Rng, private rules?: RulesPlug) {
    this.initial = data.initial;
    this.seats = data.seats;
    this.log = data.log;
    this.state = replay(
      data.initial,
      data.log.filter((e) => !e.undone).map((e) => e.event),
    );
    for (const [seat, ids] of Object.entries(data.peeks ?? {})) this.peeks.set(Number(seat), new Set(ids));
  }

  /** A new table: libraries in deck order; `start()` shuffles and deals. */
  static create(
    seats: (Omit<SeatInfo, 'seat' | 'commanderDefIds' | 'deckName'> & { deck: TableDeck })[],
    rng: Rng,
    rules?: RulesPlug,
  ): TableEngine {
    const initial = createTable(seats.map((s) => ({ name: s.name, deck: s.deck })));
    initial.hiddenIds = true;
    const info: SeatInfo[] = seats.map(({ deck, ...s }, seat) => ({
      ...s,
      seat,
      deckName: deck.name,
      commanderDefIds: deck.commanders.map((c) => c.id),
    }));
    return new TableEngine({ initial, log: [], seats: info }, rng, rules);
  }

  get logSeq(): number {
    return this.log.length ? this.log[this.log.length - 1].seq : 0;
  }

  get data(): EngineData {
    return { initial: this.initial, log: this.log, seats: this.seats, peeks: this.peeksData };
  }

  get peeksData(): Record<string, string[]> {
    return Object.fromEntries([...this.peeks].map(([seat, set]) => [String(seat), [...set]]));
  }

  peekOf(seat: SeatId): ReadonlySet<string> | undefined {
    return this.peeks.get(seat);
  }

  view(viewer: Viewer): TableState {
    return viewFor(this.state, viewer, viewer === null ? undefined : this.peeks.get(viewer));
  }

  canUndo(seat: SeatId): boolean {
    const last = this.lastGroup();
    return !!last && last[0].actor === seat;
  }

  welcome(seat: SeatId): ServerMessage {
    return {
      t: 'welcome',
      seat,
      // Clerk user ids stay on the server.
      seats: this.seats.map(({ userId: _u, ...rest }) => rest),
      view: this.view(seat),
      logSeq: this.logSeq,
      log: this.log.slice(-LOG_LINES_ON_WELCOME).map((e) => this.line(e, seat)),
      canUndo: this.canUndo(seat),
    };
  }

  /** Shuffle every library and deal opening hands. Called once, by the server. */
  start(now: Date = new Date()): Map<Viewer, ServerMessage> {
    const events: TableEvent[] = [];
    for (const p of this.state.players) {
      events.push(shuffleEvent(this.state, p.seat, this.rng));
      events.push({ type: 'draw', seat: p.seat, count: OPENING_HAND });
    }
    return this.commit('server', events, now).messages;
  }

  /**
   * Handle one request from `seat`. Returns the message for every seat (and
   * `null` for spectators), or a rejection for the sender alone.
   */
  handle(
    seat: SeatId,
    action: ClientAction,
    ack?: string,
    now: Date = new Date(),
  ): { messages: Map<Viewer, ServerMessage>; entries: LogEntry[] } {
    const reject = (reason: string) => ({
      messages: new Map<Viewer, ServerMessage>([[seat, { t: 'reject', ack: ack ?? '', reason }]]),
      entries: [] as LogEntry[],
    });
    try {
      if (!this.state.players[seat]) return reject('No such seat');
      if (action.kind === 'undo') return this.undo(seat, ack, now) ?? reject('Only your own last action can be undone');
      if (action.kind === 'peek') return this.peek(seat, action.what, ack, now);
      if (action.kind === 'rules') return this.rulesAction(seat, action.action, ack, now) ?? reject('The rules engine is off at this table');
      if (!Array.isArray(action.events) || action.events.length === 0 || action.events.length > 20) {
        return reject('Nothing to do');
      }
      return this.commit(seat, action.events, now, ack);
    } catch (e) {
      return reject(e instanceof TableError ? e.message : 'That did not work');
    }
  }

  // ─── internals ──────────────────────────────────────────────────────────────

  /** Replace whatever the phone sent for random or server-decided parts. */
  private normalize(state: TableState, seat: SeatId | 'server', event: TableEvent): TableEvent {
    if (seat === 'server') return event;
    switch (event.type) {
      case 'shuffle':
        return shuffleEvent(state, seat, this.rng);
      case 'mulligan':
        return mulliganEvent(state, seat, this.rng);
      case 'dice':
        return diceEvent(seat, Math.round(event.sides), this.rng);
      case 'next_turn': {
        // "Next turn" passes to the next seat; only the active seat passes.
        // (Its player left with the rules engine off: anybody passes it on.)
        if (state.phase === 'playing' && state.activeSeat !== seat && !state.players[state.activeSeat]?.lost) {
          throw new TableError('Only the active player can pass the turn');
        }
        const next = state.phase === 'playing' ? seatAfter(state, state.activeSeat) : seat;
        return { type: 'next_turn', seat: next };
      }
      case 'token_create':
        if (!event.def?.id?.startsWith('token:')) throw new TableError('Not a token');
        return event;
      default:
        return { ...event, seat: event.type === 'life' || event.type === 'poison' ? event.seat : seat };
    }
  }

  private commit(
    actor: SeatId | 'server',
    requested: TableEvent[],
    now: Date,
    ack?: string,
    extra: { seen?: string[]; trusted?: boolean; peeks?: Record<number, string[]> } = {},
  ): { messages: Map<Viewer, ServerMessage>; entries: LogEntry[] } {
    const before = this.state;
    const peeksBefore = this.clonePeeks();
    let state = before;
    const entries: LogEntry[] = [];
    const group = this.logSeq + 1;
    const viewers = this.viewers();
    // What each viewer saw after the event before this one: the same table, so the same view (a step of 500 events
    // on a crowded table spent most of its time making each view twice). Dropped when what they may peek at changes.
    let after = new Map<Viewer, TableState>();
    for (const raw of requested) {
      // Events the rules engine made on the server are taken as they are.
      const event = extra.trusted ? raw : this.normalize(state, actor, raw);
      if (actor !== 'server' && !extra.trusted) {
        const why = validate(state, event, actor);
        if (why) throw new TableError(why);
      }
      const next = apply(state, event);
      const text: Record<string, string> = {};
      const views = new Map<Viewer, TableState>();
      for (const v of viewers) {
        // Name cards the viewer sees before or after (a card played from a hand).
        const vb = after.get(v) ?? viewFor(state, v, this.peekFor(v));
        const va = viewFor(next, v, this.peekFor(v));
        views.set(v, va);
        const known = bothViews(vb, va);
        // A revealed card is named to everyone (701.20), though it stays in a hand or library.
        if (event.type === 'reveal') {
          for (const iid of event.iids) {
            const c = state.cards[iid];
            if (c && !c.faceDown) { known.cards = { ...known.cards, [iid]: c }; if (state.defs[c.defId]) known.defs = { ...known.defs, [c.defId]: state.defs[c.defId] }; }
          }
        }
        // A search that says to reveal what it found (701.20): everyone reads the name, though it goes to a hand.
        if (event.type === 'search_library' && event.reveal) {
          for (const { iid } of event.found) {
            const c = state.cards[iid];
            if (c && !c.faceDown) { known.cards = { ...known.cards, [iid]: c }; if (state.defs[c.defId]) known.defs = { ...known.defs, [c.defId]: state.defs[c.defId] }; }
          }
        }
        // A card that moved from a hidden zone into a public one (a land played, a spell cast) is named:
        // everyone sees it now. Its id is hidden only while it's in the hand or library.
        let seen = redact(event, v, state, this.peekFor(v));
        if (seen.type === 'move' && event.type === 'move') {
          const was = seen.iids;
          const ids = was.map((x, k) => (x === '?' && va.cards[event.iids[k]] && !va.cards[event.iids[k]].faceDown ? event.iids[k] : x));
          if (ids.some((x, k) => x !== was[k])) seen = { ...seen, iids: ids };
        }
        text[String(v ?? 'spectator')] = describe(known, seen, event.type === 'move' ? locate(state, event.iids[0]) : null) + ofWhom(state, event, actor);
      }
      entries.push({
        seq: this.logSeq + entries.length + 1,
        group,
        at: now.toISOString(),
        actor,
        turn: next.turn,
        event,
        undone: false,
        public: redact(event, null, state),
        text,
        ...(extra.seen ? { seen: extra.seen } : {}),
      });
      const peeked = this.peeksData;
      this.afterEvent(event, next);
      after = JSON.stringify(peeked) === JSON.stringify(this.peeksData) ? views : new Map();
      state = next;
    }
    this.state = state;
    this.log = [...this.log, ...entries];
    // The rules engine is asking a seat about library cards: that seat sees them now.
    for (const [s, ids] of Object.entries(extra.peeks ?? {})) this.peeks.set(Number(s), new Set(ids));
    return { messages: this.updates(before, peeksBefore, entries, { ack, ackSeat: actor }), entries };
  }

  /** A rules engine step: the seat's own moves are checked, then the engine's events are applied as one step. */
  private rulesAction(seat: SeatId, action: unknown, ack: string | undefined, now: Date) {
    if (!this.rules) return null;
    let check = this.state;
    const manual: TableEvent[] = [];
    for (const raw of this.rules.manualEvents(action)) {
      const e = this.normalize(check, seat, raw);
      const why = validate(check, e, seat);
      if (why) throw new TableError(why);
      check = apply(check, e);
      manual.push(e);
    }
    const r = this.rules.step(this.state, action, seat, manual);
    if (r.error) throw new TableError(r.error);
    if (!r.events.length) throw new TableError('Nothing to do');
    return this.commit(seat, r.events, now, ack, { trusted: true, peeks: r.peeks });
  }

  private afterEvent(event: TableEvent, next: TableState) {
    advancePeeks(this.peeks, event, next);
  }

  private peek(
    seat: SeatId,
    what: { top: number } | 'all' | null,
    ack: string | undefined,
    now: Date,
  ) {
    const lib = this.state.players[seat].zones.library;
    if (what === null) {
      const before = this.clonePeeks();
      this.peeks.delete(seat);
      return { messages: this.updates(this.state, before, [], { ack, ackSeat: seat, only: [seat] }), entries: [] };
    }
    const seen = what === 'all' ? [...lib] : lib.slice(0, Math.max(1, Math.min(99, Math.floor(what.top))));
    const event: TableEvent =
      what === 'all' ? { type: 'search', seat } : { type: 'look_top', seat, count: seen.length };
    // The peek starts with this event, so the actor's update already shows the cards.
    const before = this.state;
    const peeksBefore = this.clonePeeks();
    const result = this.commit(seat, [event], now, ack, { seen });
    this.peeks.set(seat, new Set(seen));
    return { messages: this.updates(before, peeksBefore, result.entries, { ack, ackSeat: seat }), entries: result.entries };
  }

  private lastGroup(): LogEntry[] | null {
    // A token's picture (`token_art`) is looks only: never an undo step, and it stays when the step before it is undone.
    const counts = (e: LogEntry) => !e.undone && e.event.type !== 'token_art';
    const live = this.log.filter((e) => counts(e) && e.actor !== 'server');
    if (live.length === 0) return null;
    const lastLive = this.log.filter(counts);
    const newest = lastLive[lastLive.length - 1];
    // The newest step at the table must be a player's, not the deal.
    if (newest.actor === 'server') return null;
    return lastLive.filter((e) => e.group === newest.group);
  }

  private undo(seat: SeatId, ack: string | undefined, _now: Date) {
    const group = this.lastGroup();
    if (!group || group[0].actor !== seat) return null;
    const before = this.state;
    const peeksBefore = this.clonePeeks();
    const seqs = new Set(group.map((e) => e.seq));
    this.log = this.log.map((e) => (seqs.has(e.seq) ? { ...e, undone: true, undoneAt: _now.toISOString() } : e));
    this.state = replay(
      this.initial,
      this.log.filter((e) => !e.undone).map((e) => e.event),
    );
    // Undo ends any peek: the library may be back in an order the seat never saw.
    this.peeks.clear();
    return {
      messages: this.updates(before, peeksBefore, [], { ack, ackSeat: seat, undone: [...seqs] }),
      entries: this.log.filter((e) => seqs.has(e.seq)),
    };
  }

  private updates(
    before: TableState,
    peeksBefore: Map<SeatId, Set<string>>,
    entries: LogEntry[],
    opts: { ack?: string; ackSeat?: SeatId | 'server'; only?: SeatId[]; undone?: number[] },
  ): Map<Viewer, ServerMessage> {
    const out = new Map<Viewer, ServerMessage>();
    // Redact each event against the table (and peeks) just before it.
    const redacted = new Map<Viewer, TableEvent[]>();
    let replayState = before;
    const replayPeeks = new Map([...peeksBefore].map(([k, v]) => [k, new Set(v)]));
    for (const e of entries) {
      for (const v of this.viewers()) {
        const list = redacted.get(v) ?? [];
        list.push(redact(e.event, v, replayState, v === null ? undefined : replayPeeks.get(v)));
        redacted.set(v, list);
      }
      replayState = apply(replayState, e.event);
      advancePeeks(replayPeeks, e.event, replayState);
    }
    for (const v of this.viewers()) {
      if (opts.only && (v === null || !opts.only.includes(v))) continue;
      const prev = viewFor(before, v, v === null ? undefined : peeksBefore.get(v));
      const next = this.view(v);
      out.set(v, {
        t: 'update',
        logSeq: this.logSeq,
        patch: diffView(prev, next),
        lines: entries.map((e) => this.line(e, v)),
        events: redacted.get(v) ?? [],
        ...(opts.undone ? { undone: opts.undone } : {}),
        canUndo: v === null ? false : this.canUndo(v),
        ...(opts.ack && v !== null && v === opts.ackSeat ? { ack: opts.ack } : {}),
      });
    }
    return out;
  }

  private line(e: LogEntry, viewer: Viewer): LogLine {
    return {
      seq: e.seq,
      turn: e.turn,
      actor: e.actor,
      text: e.text[String(viewer ?? 'spectator')] ?? e.text.spectator ?? '',
      ...(e.undone ? { undone: true } : {}),
    };
  }

  private viewers(): Viewer[] {
    return [...this.state.players.map((p) => p.seat), null];
  }

  private peekFor(v: Viewer) {
    return v === null ? undefined : this.peeks.get(v);
  }

  private clonePeeks(): Map<SeatId, Set<string>> {
    return new Map([...this.peeks].map(([s, set]) => [s, new Set(set)]));
  }
}

/** A shuffle or mulligan ends that seat's peek; cards that left a library leave its peek. */
function advancePeeks(peeks: Map<SeatId, Set<string>>, event: TableEvent, next: TableState) {
  if (event.type === 'shuffle' || event.type === 'mulligan') peeks.delete(event.seat);
  for (const [seat, set] of peeks) {
    const lib = new Set(next.players[seat]?.zones.library ?? []);
    for (const iid of set) if (!lib.has(iid)) set.delete(iid);
  }
}
