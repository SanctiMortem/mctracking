/**
 * What a seat may call a card (400.7, 406.3, 708.2).
 *
 * The table knows every card by one id (`c33`) for as long as it is one object to the engine. To the others that id says
 * too much: a creature returned to a hand and played face down next turn would still be `c33`. So no phone ever sees it.
 * Each seat has names of its own for the cards it can follow, random numbers of the same form:
 *
 *  - the same card keeps its name for a seat as long as that seat can follow it (from the hand to the battlefield, for its owner);
 *  - once it has been where that seat can't see it, it comes back under a new one.
 *
 * It is one gate at the edge of the table server, both ways: everything sent goes through `AliasedTable.welcome` or `handle`, and
 * so does everything a phone asks for. The state, undo, saved games and the rules engine keep the table's own ids.
 */
import type { Rng } from './actions';
import { apply, replay } from './core';
import type { ClientAction, LogEntry, ServerMessage, TableEngine } from './engine';
import type { SeatId, TableState } from './types';
import { canTrack, HIDDEN_DEF_ID, viewFor, type Viewer } from './view';

/** What the table had written down when a name was given: the number of its next stack item, the turn, and how much of the turn it remembered. */
type Since = [stack: number, turn: number, events: number];
type Names = Record<string, { name: string; since: Since }>;
/** By seat ("spectator" for the others): the table's id → what that seat calls it. Kept with the table (a restart must not change them), sent to nobody, logged nowhere. */
export type AliasBook = Record<string, Names>;

const FIRST = 1e8, SPAN = 8e8;
/** What a seat reads for a card it can't see and has no name for: numbered as they come up in one message, so two of them stay two. */
const UNSEEN = 'c9900';
/** No card: what a name nobody was given is turned into. */
const NOBODY = 'c0';
/** An id by itself or inside a key put together from several ("c25:16900:0:0", "res:c12@4"); never part of a longer word. */
const ID = /(?<![A-Za-z0-9-])c\d+(?![A-Za-z0-9-])/g;
/** Words and other services' data: no card id is in them. */
const WORDS = new Set(['defs', 'def', 'name', 'typeLine', 'oracleText', 'imageNormal', 'imageSmall', 'deckName', 'participationId', 'playerId']);

/**
 * `x` with every card id in it, in values and keys, run through `f`. The same object where nothing changed.
 * Keys that are ids are put in the order of what they became: the order they were written down in is the table's own.
 */
export function mapIds<T>(x: T, f: (iid: string) => string): T {
  if (typeof x === 'string') return (x.includes('c') ? x.replace(ID, f) : x) as T;
  if (Array.isArray(x)) {
    let out: unknown[] | null = null;
    x.forEach((v, k) => { const w = mapIds(v, f); if (w !== v) (out ??= [...x])[k] = w; });
    return (out ?? x) as T;
  }
  if (!x || typeof x !== 'object') return x;
  let changed = false;
  const list: [string, unknown][] = [], ids: [string, unknown][] = [];
  for (const [k, v] of Object.entries(x)) {
    if (WORDS.has(k)) { list.push([k, v]); continue; }
    const key = k.includes('c') ? k.replace(ID, f) : k, w = mapIds(v, f);
    if (key !== k || w !== v) changed = true;
    (key !== k ? ids : list).push([key, w]);
  }
  return (changed ? Object.fromEntries([...list, ...ids.sort((a, b) => (a[0] < b[0] ? -1 : 1))]) : x) as T;
}

type Remembered = { stack?: { nextId?: number; history?: { item: { id?: string } }[] }; overlay?: { memory?: { turn?: number; events?: object[]; fired?: Record<string, true>; seen?: Record<string, number>; last?: { turn?: number; events: object[] } } } };
const written = (t: TableState): Since => {
  const r = t.rules as Remembered | undefined, m = r?.overlay?.memory;
  return [r?.stack?.nextId ?? 0, m?.turn ?? 0, m?.events?.length ?? 0];
};
const nameKey = (v: Viewer) => String(v ?? 'spectator');

export class AliasedTable {
  constructor(readonly engine: TableEngine, private rng: Rng, readonly book: AliasBook = {}) {}

  private namesOf(v: Viewer): Names {
    return (this.book[nameKey(v)] ??= {});
  }
  /** A name nobody has at this seat. */
  private fresh(taken: Set<string>): string {
    for (;;) {
      const a = `c${FIRST + Math.floor(this.rng() * SPAN)}`;
      if (!taken.has(a)) { taken.add(a); return a; }
    }
  }
  /** Names for the cards of `view`: those it has, new ones for the rest and for `lost`. `before`: the table as it was at its last message. */
  private named(v: Viewer, view: TableState, before: TableState, lost: Set<string> = new Set()): Names {
    const had = this.namesOf(v), taken = new Set(Object.values(had).map((n) => n.name)), out: Names = {};
    const at = written(before), now = written(this.engine.state);
    const give = (iid: string) => { out[iid] ??= had[iid] && !lost.has(iid) ? had[iid] : { name: this.fresh(taken), since: lost.has(iid) ? now : at }; };
    Object.keys(view.cards).forEach(give);
    // (A question may name a card its seat's table doesn't hold: the answer has to find it again.)
    const mine = (view.rules as { private?: object } | undefined)?.private;
    if (mine) mapIds(mine, (iid) => { if (this.engine.state.cards[iid]) give(iid); return iid; });
    return out;
  }
  /** `x` as whoever has these names reads it. */
  private told<T>(x: T, names: Names, unseen = new Map<string, string>()): T {
    return mapIds(x, (iid) => {
      if (names[iid]) return names[iid].name;
      if (!unseen.has(iid)) unseen.set(iid, `${UNSEEN}${unseen.size}`);
      return unseen.get(iid)!;
    });
  }
  /**
   * The rules engine's state in these names. What it wrote down of a card before this seat was given its present name was about
   * the card in an earlier place (a spell countered back to a hand keeps its id): said of no card now.
   */
  private rulesTold(rules: TableState['rules'], names: Names, view: TableState): TableState['rules'] {
    if (!rules) return rules;
    // (What triggered this turn is kept by card, with no moment: of one lying face down to this seat it isn't said.)
    const open = <T>(by?: Record<string, T>) => by && Object.fromEntries(Object.entries(by).filter(([k]) => view.cards[k.split(':')[0]]?.defId !== HIDDEN_DEF_ID));
    const unseen = new Map<string, string>(), r = rules as unknown as Remembered;
    const { stack, overlay, ...rest } = r, m = overlay?.memory;
    const upTo = <T>(x: T, older: (s: Since) => boolean): T => mapIds(x, (iid) => {
      const n = names[iid];
      return n && older(n.since) ? '?' : iid;
    });
    const out = {
      ...rest,
      ...(stack ? { stack: { ...stack, ...(stack.history ? { history: stack.history.map((h) => upTo(h, (s) => Number(h.item.id?.slice(1)) < s[0])) } : {}) } } : {}),
      ...(overlay ? { overlay: !m ? overlay : { ...overlay, memory: {
        ...m, ...(m.fired ? { fired: open(m.fired) } : {}), ...(m.seen ? { seen: open(m.seen) } : {}),
        ...(m.events ? { events: m.events.map((e, k) => upTo(e, (s) => (m.turn ?? 0) < s[1] || (m.turn === s[1] && k < s[2]))) } : {}),
        ...(m.last ? { last: { ...m.last, events: m.last.events.map((e, k) => upTo(e, (s) => (m.last!.turn ?? (m.turn ?? 0) - 1) < s[1] || (m.last!.turn === s[1] && k < s[2]))) } } : {}),
      } } } : {}),
    };
    return this.told(out, names, unseen) as unknown as TableState['rules'];
  }
  private viewTold(view: TableState, names: Names): TableState {
    const { rules, ...rest } = view;
    return { ...this.told(rest, names), ...(rules ? { rules: this.rulesTold(rules, names, view) } : {}) } as TableState;
  }

  /** The whole table for a seat that connects (or comes back: its names are the same as before). */
  welcome(seat: SeatId): ServerMessage {
    const msg = this.engine.welcome(seat);
    if (msg.t !== 'welcome') return msg;
    const names = this.named(seat, msg.view, this.engine.state);
    this.book[nameKey(seat)] = names;
    // (The log is words: no ids in it.)
    return { ...msg, view: this.viewTold(msg.view, names) };
  }

  /** One request, in this seat's own names; what comes back is in each seat's. */
  handle(seat: SeatId, action: ClientAction, ack?: string, now?: Date): { messages: Map<Viewer, ServerMessage>; entries: LogEntry[] } {
    const before = this.engine.state, peeks = this.engine.peeksData;
    const asked = this.asked(seat, action);
    const r = this.engine.handle(seat, asked, ack, now);
    const messages: typeof r.messages = new Map();
    const steps = this.steps(before, asked, r.entries);
    for (const [v, msg] of r.messages) {
      // (A refusal may say which card it was about.)
      if (msg.t !== 'update') { messages.set(v, this.told(msg, this.namesOf(v))); continue; }
      const view = this.engine.view(v), had = this.namesOf(v);
      const lost = v === null || peeks[nameKey(v)] === undefined ? this.lostSight(v, before, view, had, steps) : this.lostSight(v, before, view, had, steps, new Set(peeks[nameKey(v)]));
      const names = this.named(v, view, before, lost), both = { ...had, ...names };
      const { rules, ...rest } = msg.patch;
      const patch = { ...this.told(rest, both), ...(rules ? { rules: this.rulesTold(rules, names, view) } : {}) };
      // One that comes back under a new name: the old one is gone, and whoever holds the zone it lies in is sent again.
      if (lost.size) {
        patch.cards = { ...patch.cards };
        patch.players = { ...patch.players };
        for (const iid of lost) {
          patch.cards[had[iid].name] = null;
          patch.cards[names[iid].name] = this.told(view.cards[iid], names);
        }
        // (Others may point at it: what it's attached to, say.)
        for (const [iid, c] of Object.entries(view.cards)) patch.cards[names[iid].name] ??= this.told(c, names);
        view.players.forEach((p, k) => { patch.players![k] = this.told(p, names); });
      }
      // What happened, in the same names; one lost sight of on the way is said of no card (its old name and its new one would be told together).
      const events = mapIds(msg.events, (iid) => (lost.has(iid) ? '?' : iid));
      this.book[nameKey(v)] = names;
      messages.set(v, { ...msg, patch, events: this.told(events, both) });
    }
    return { messages, entries: r.entries };
  }

  /**
   * What a phone asked for, in the table's ids. A name this seat wasn't given is no card. One exception: a card it sees face up and
   * owns, by the table's id. A phone that plays a step before the answer is there counts the next id itself (a token made and tapped at once).
   */
  private asked(seat: SeatId, action: ClientAction): ClientAction {
    const mine = new Map(Object.entries(this.namesOf(seat)).map(([iid, n]) => [n.name, iid]));
    let view: TableState | null = null;
    return mapIds(action, (a) => {
      const iid = mine.get(a);
      if (iid) return iid;
      view ??= this.engine.view(seat);
      const c = view.cards[a];
      return c && c.owner === seat && !c.faceDown ? a : NOBODY;
    });
  }

  /** The table after each event of a step, for whoever has to know what was seen on the way. */
  private steps(before: TableState, asked: ClientAction, entries: LogEntry[]): TableState[] {
    if (!entries.length) return [];
    if (asked.kind !== 'undo') { let t = before; return entries.map((e) => (t = apply(t, e.event))); }
    // An undo goes back over its events: the same tables, the other way round.
    let t = replay(this.engine.initial, this.engine.log.filter((e) => !e.undone && e.seq < entries[0].seq).map((e) => e.event));
    const over = [t, ...entries.map((e) => (t = apply(t, e.event)))];
    return over.reverse();
  }

  /** Cards this seat sees before and after a step that were moved, and that it couldn't see somewhere on the way. */
  private lostSight(v: Viewer, was: TableState, view: TableState, had: Names, steps: TableState[], peek?: ReadonlySet<string>): Set<string> {
    const lost = new Set<string>();
    if (!steps.length) return lost;
    const from = placesOf(was), to = placesOf(steps[steps.length - 1]);
    const moved = Object.keys(view.cards).filter((iid) => had[iid] && from.get(iid) !== to.get(iid));
    if (!moved.length) return lost;
    const all = [was, ...steps], views = new Map<TableState, TableState>();
    // (A spell waits in its owner's hand while it is on the stack, where everybody sees it: the view says so, not the zone.)
    const sees = (t: TableState, iid: string) => canTrack(t, iid, v, peek) || !!(views.get(t) ?? (views.set(t, viewFor(t, v, peek)), views.get(t)!)).cards[iid];
    for (const iid of moved) if (all.some((t, k) => (k === 0 || t !== all[k - 1]) && t.cards[iid] && !sees(t, iid))) lost.add(iid);
    return lost;
  }
}

/** Where every card lies, and which way up. */
function placesOf(t: TableState): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of t.players) for (const [zone, list] of Object.entries(p.zones)) for (const iid of list as string[]) out.set(iid, `${zone}${t.cards[iid]?.faceDown ? ' down' : ''}`);
  return out;
}
