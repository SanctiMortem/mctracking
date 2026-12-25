/**
 * Keeps the log of a solo game against the computer on this phone (soloLogFormat.ts says what is in it), so a game
 * where the computer did something odd can be sent and replayed.
 *
 * - On this phone only: a file per game in the app's documents folder, the last `KEEP_GAMES` of them, `MAX_CHARS`
 *   each. Nothing here sends anything; the player shares a log himself (SoloLogEntry.tsx).
 * - Only a game against the computer makes one (useGoldfish): a table game never has a recorder.
 * - It never slows or breaks the game: during a move it only notes references (the tables never change in place);
 *   the text is made and added to the file a moment later, for all the moves since. Anything that fails turns
 *   the log off for this game, and the game goes on.
 */
import { defaultRng } from '@/game/actions';
import type { CardDef, TableDeck, TableEvent, TableState } from '@/game/types';
import { rngOf, type Rng } from '@/rules/ai/types';
import type { AiStep } from '@/rules/ai/driver';
import type { GamePlan } from '@/rules/ai/plan';
import { clockCuts } from '@/rules/engine/budget';
import type { RulesAction } from '@/rules/engine/live';

import {
  bare, bareDeck, diff, fingerprint, hashText, lineOf, LOG_KIND, LOG_VERSION, parseLog, snapLike, startOf,
  type LogEntry, type LogHeader, type Who,
} from './soloLogFormat';

export const KEEP_GAMES = 10;
/** The longest a log gets. Measured (docs/ENGINE_HANDOFF.md, "Solo game logs"): a long game is well under it. */
export const MAX_CHARS = 2_000_000;
/** How long after a move the log is written (all the moves since, at once). */
export const LOG_DELAY_MS = 1500;
/** The exact table is written at each turn, and after this many lines in one turn. */
const KEY_EVERY = 80;
/** useGoldfish keeps this many steps to undo. */
const UNDO_DEPTH = 300;

/** Where logs go: files by default; tests may swap in their own. All of it may throw. */
export interface LogStore {
  /** Ids of the logs here. */
  list(): string[];
  read(id: string): string | null;
  /** Replace the whole log. */
  write(id: string, text: string): void;
  append(id: string, text: string): void;
  remove(id: string): void;
  /** The file's address, for the share sheet. */
  uri(id: string): string;
}

function fileStore(): LogStore {
  // Loaded lazily, so a build or test without the module just doesn't log.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new Directory(Paths.document, 'solo-logs');
  // `.txt`: opens anywhere it is sent (each line is JSON).
  const file = (id: string) => new File(dir, `${id}.txt`);
  return {
    list: () => (dir.exists ? dir.list().map((f) => decodeURIComponent(f.uri.split('/').filter(Boolean).pop() ?? '')).filter((n) => /^solo-.*\.txt$/.test(n)).map((n) => n.slice(0, -4)) : []),
    read: (id) => { const f = file(id); return f.exists ? f.textSync() : null; },
    write(id, text) {
      if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
      const f = file(id);
      if (!f.exists) f.create();
      f.write(text);
    },
    append: (id, text) => file(id).write(text, { append: true }),
    remove(id) { const f = file(id); if (f.exists) f.delete(); },
    uri: (id) => file(id).uri,
  };
}

let store: LogStore | null | undefined;
function theStore(): LogStore | null {
  if (store === undefined) { try { store = fileStore(); } catch { store = null; } }
  return store;
}
/** Tests: use this store instead of files (null: no storage at all; undefined: files again). */
export function setLogStore(s: LogStore | null | undefined) { store = s; }

/** The app that is playing, as far as it can say. */
function appInfo(): Record<string, string> {
  const out: Record<string, string> = {};
  /* eslint-disable @typescript-eslint/no-require-imports */
  try {
    const U = require('expo-updates') as typeof import('expo-updates');
    if (U.updateId) out.update = U.updateId;
    if (U.runtimeVersion) out.runtime = U.runtimeVersion;
    if (U.channel) out.channel = U.channel;
    if (U.createdAt) out.updatedAt = U.createdAt.toISOString();
  } catch { /* unknown */ }
  try {
    const C = require('expo-constants') as typeof import('expo-constants');
    const v = C.default?.expoConfig?.version;
    if (v) out.version = v;
  } catch { /* unknown */ }
  try {
    const { Platform } = require('react-native') as typeof import('react-native');
    out.os = `${Platform.OS} ${Platform.Version ?? ''}`.trim();
  } catch { /* unknown */ }
  /* eslint-enable @typescript-eslint/no-require-imports */
  return out;
}

/** `solo-2026-12-24-153012-x4f2`: sorts by when the game began. */
const newId = () => `solo-${new Date().toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '')}-${Math.floor(defaultRng() * 36 ** 4).toString(36).padStart(4, '0')}`;

/** Chance for one engine step, from a seed the log can keep. */
export interface Dice { seed: number; used: boolean; rng: Rng; /** `clockCuts` as it was handed out. */ cuts: number }

/** What is about to be done to the table (told just before the dispatch that does it). */
export interface Intent { by: Who; action?: RulesAction | null; dice?: Dice; ms?: number; step?: AiStep }

interface Pending { entry: LogEntry; after: TableState; before?: TableState; /** The exact table must go with it. */ key?: boolean; from?: 'start' }

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export interface NewLog {
  seats: { name: string; deck: TableDeck }[];
  /** The table as dealt, and the events that dealt it. */
  state: TableState;
  events: TableEvent[];
}

export class SoloRecorder {
  id: string;
  private dead = false;
  private opened = false;
  private pending: Pending[] = [];
  private next: Intent | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private header: LogHeader | null = null;
  private t0 = Date.now();
  /** The table the log starts from, and the one of the last key, without pictures. */
  private start: TableState | null = null;
  private last: TableState | null = null;
  private lastTurn = 0;
  private sinceKey = 0;
  /** Steps the log can take back from here without being told the table. */
  private depth = 0;
  private size = 0;
  /** Where the log can be cut: just after a key, with its table; `since`: steps it could take back since (below 0: something before it was undone, so no cutting there). */
  private marks: { at: number; turn: number; state: TableState; since: number }[] = [];
  private catalog: ((defId: string) => unknown) | null = null;
  private plan: GamePlan | null = null;

  /** `game`: a new game; or `resume`: a saved one, going on with its log (`id`) when that is still here. `random`: where the seeds of its dice come from (a headless game gives its own, to be the same each time). */
  constructor(private readonly from: { game: NewLog } | { resume: { id?: string; state: TableState } }, private readonly max = MAX_CHARS, private readonly random: Rng = defaultRng) {
    this.id = ('resume' in from && from.resume.id) || newId();
  }

  private safely<T>(fn: () => T): T | undefined {
    if (this.dead) return undefined;
    try { return fn(); } catch (e) {
      // The log is a help, never a condition: it stops, the game doesn't.
      this.dead = true;
      this.pending = [];
      if (this.timer) clearTimeout(this.timer);
      console.warn('[solo-log] off for this game:', (e as Error)?.message);
      return undefined;
    }
  }

  // ── What the game tells it ──

  /** Chance for the next engine step; undefined (the engine then uses its own) when the log is off. */
  dice(): Dice | undefined {
    return this.safely(() => {
      const seed = Math.floor(this.random() * 2 ** 32);
      const next = rngOf(seed);
      const d: Dice = { seed, used: false, cuts: clockCuts(), rng: () => { d.used = true; return next(); } };
      return d;
    });
  }

  /** The next dispatch does this. */
  intent(i: Intent) { this.next = i; }

  /** The table took the events (useGoldfish). */
  applied(before: TableState, after: TableState, events: TableEvent[]) {
    this.safely(() => {
      const i = this.next;
      this.next = null;
      const entry: LogEntry = { k: i?.action ? 'do' : 'ev', ...this.when(before), by: i?.by ?? 'you' };
      if (i?.action) { entry.a = i.action; if (i.dice?.used) entry.seed = i.dice.seed; }
      // The clock stopped the step (or one near it) before its end: the action again, on a faster machine, would go further.
      if (!i?.action || (i.dice && i.dice.cuts !== clockCuts())) entry.ev = events;
      if (i?.ms !== undefined) entry.ms = Math.round(i.ms);
      if (i?.step) {
        entry.why = cut(i.step.why, 300);
        if (i.step.considered?.length) entry.considered = i.step.considered.slice(0, 6).map((c) => ({ ...c, what: cut(c.what, 160), ...(typeof c.value === 'number' ? { value: Math.round(c.value * 100) / 100 } : {}), ...(c.why ? { why: cut(c.why, 160) } : {}) }));
        if (i.step.stayedHome?.length) entry.stayedHome = i.step.stayedHome.slice(0, 20).map((c) => ({ what: cut(c.what, 160), why: cut(c.why, 200) }));
        if (i.step.refusals?.length) entry.refusals = i.step.refusals.slice(0, 6).map((r) => ({ action: r.action, error: cut(r.error, 200) }));
      }
      this.push({ entry, before, after });
    });
  }

  /** The table refused the events of the intent just told. */
  failed(state: TableState, error: string) {
    const i = this.next;
    this.next = null;
    this.refused(state, i?.by ?? 'you', i?.action ?? null, `the table refused it: ${error}`);
  }

  /** The engine refused an action (or threw). */
  refused(state: TableState, by: Who, action: RulesAction | null, error: string, ms?: number) {
    this.safely(() => this.push({ entry: { k: 'no', ...this.when(state), by, ...(action ? { a: action } : {}), error: cut(error, 400), ...(ms === undefined ? {} : { ms: Math.round(ms) }) }, after: state }));
  }

  undone(after: TableState) {
    this.safely(() => this.push({ entry: { k: 'undo', ...this.when(after), by: 'you' }, after }));
  }

  note(state: TableState, words: string) {
    this.safely(() => this.push({ entry: { k: 'note', ...this.when(state), why: cut(words, 600) }, after: state }));
  }

  /** What each card does, as this phone has it (its records may be other than the ones a replay reads), and the computer's plan. */
  knows(behaviourOf: (defId: string) => unknown, plan: GamePlan | null) { this.catalog = behaviourOf; this.plan = plan; }

  // ── Writing ──

  private when(s: TableState): Pick<LogEntry, 'at' | 't' | 'st'> {
    return { at: Math.round((Date.now() - this.t0) / 100) / 10, t: s.turn, st: s.step ?? s.phase };
  }

  private push(p: Pending) {
    this.pending.push(p);
    if (!this.timer) this.timer = setTimeout(() => this.flush(), LOG_DELAY_MS);
  }

  /** Write what happened since the last time. Called on a timer, when the app leaves the screen, and before sharing. */
  flush(evenIfNew = false) {
    this.safely(() => {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      if (!this.pending.length && (this.opened || !evenIfNew)) return;
      const s = theStore();
      if (!s) { this.dead = true; this.pending = []; return; }
      if (!this.opened) this.open(s);
      const todo = this.pending;
      this.pending = [];
      let text = '';
      if (this.catalog) { text += lineOf({ k: 'cards', cards: this.cardsKnown(this.catalog) }); this.catalog = null; }
      for (const p of todo) {
        const [line, mark] = this.line(p);
        text += line;
        if (mark) this.marks.push({ at: this.size + text.length, turn: p.after.turn, state: mark, since: 0 });
      }
      s.append(this.id, text);
      this.size += text.length;
      if (this.size > this.max) this.shorten(s);
    });
  }

  private cardsKnown(behaviourOf: (defId: string) => unknown) {
    const out: Record<string, string> = {};
    for (const d of Object.values(this.start?.defs ?? {}) as CardDef[]) if (!d.id.startsWith('token:')) out[d.id] = hashText(JSON.stringify(behaviourOf(d.id) ?? null));
    return out;
  }

  /** One entry as text, and the table of its key when it carries one. */
  private line({ entry, before, after, key, from }: Pending): [string, TableState | null] {
    const e: LogEntry = { ...entry };
    if (before) {
      const now = snapLike(after);
      const was = snapLike(before);
      if (now?.stuck && !was?.stuck) e.stuck = now.stuck.what;
      if (now?.recent?.length && now.recent !== was?.recent) e.said = now.recent.slice(-3).map((x) => cut(x, 200));
    }
    if (e.k === 'no' || e.k === 'note') return [lineOf(e), null];
    e.fp = fingerprint(after);
    this.sinceKey++;
    let must = !!key;
    const back = e.k === 'undo';
    if (back && !this.depth) must = true;
    if (e.k !== 'resume') {
      this.depth = Math.max(0, Math.min(UNDO_DEPTH, this.depth + (back ? -1 : 1)));
      for (const m of this.marks) if (m.since >= 0) m.since += back ? -1 : 1;
    }
    if (!must && after.turn === this.lastTurn && this.sinceKey < KEY_EVERY) return [lineOf(e), null];
    const table = bare(after);
    e.key = { from: from ?? 'last', diff: diff(from ? this.start : this.last, table) };
    this.last = table;
    this.lastTurn = after.turn;
    this.sinceKey = 0;
    return [lineOf(e), table];
  }

  private open(s: LogStore) {
    this.opened = true;
    const f = this.from;
    const old = 'resume' in f && f.resume.id ? s.read(f.resume.id) : null;
    if (old && 'resume' in f) {
      let was: LogHeader | null = null;
      try { was = parseLog(old.slice(0, old.indexOf('\n') + 1)).header; } catch { /* a new log below */ }
      if (was) {
        this.header = was;
        this.t0 = Date.parse(was.startedAt) || this.t0;
        this.start = startOf(was);
        this.last = this.start;
        const nl = old.endsWith('\n') ? '' : '\n';
        if (nl) s.append(this.id, nl);
        this.size = old.length + nl.length;
        this.pending.unshift({ entry: { k: 'resume', ...this.when(f.resume.state) }, after: f.resume.state, key: true, from: 'start' });
        return;
      }
    }
    const state = 'resume' in f ? f.resume.state : f.game.state;
    this.header = {
      kind: LOG_KIND, v: LOG_VERSION, id: this.id, startedAt: new Date(this.t0).toISOString(), app: appInfo(),
      ...('resume' in f
        ? { seats: state.players.map((p) => ({ name: p.name, deck: { deckId: '', name: p.name, commanders: [], library: [] } })), table: bare(state) }
        : { seats: f.game.seats.map((x) => ({ name: x.name, deck: bareDeck(x.deck) })) }),
      ...(this.plan ? { plan: this.plan } : {}),
    };
    this.start = startOf(this.header);
    this.last = this.start;
    this.lastTurn = this.start.turn;
    const head = lineOf(this.header);
    s.write(this.id, head);
    this.size = head.length;
    if ('game' in f) this.pending.unshift({ entry: { k: 'ev', ...this.when(this.start), at: 0, by: 'you', ev: f.game.events }, after: f.game.state });
    this.prune(s);
  }

  /** Only the last games are kept (their ids sort by date). */
  private prune(s: LogStore) {
    try {
      const others = s.list().filter((id) => id !== this.id).sort();
      for (const id of others.slice(0, Math.max(0, others.length - (KEEP_GAMES - 1)))) s.remove(id);
    } catch (e) { console.warn('[solo-log] old logs stay:', (e as Error)?.message); }
  }

  /** Too long: the older half goes (what looked odd is usually what just happened), and the log says so. */
  private shorten(s: LogStore) {
    const good = this.marks.filter((m) => m.since >= 0);
    const mark = good.find((m) => m.at >= this.size / 2) ?? good[good.length - 1];
    // (None yet: at the next turn there is one.)
    const text = mark && this.header && this.start ? s.read(this.id) : null;
    if (!text || !this.header || !mark) return;
    const known = text.split('\n').filter((l) => l.startsWith('{"k":"cards"')).pop();
    const line = lineOf({
      k: 'cut', t: mark.turn, why: `The log reached its size limit (${this.max} characters): what came before this point in turn ${mark.turn} was dropped.`,
      fp: fingerprint(mark.state), key: { from: 'start', diff: diff(this.start, mark.state) },
    });
    const head = lineOf(this.header) + (known ? `${known}\n` : '') + line;
    s.write(this.id, head + text.slice(mark.at));
    this.size = head.length + text.length - mark.at;
    this.marks = this.marks.filter((m) => m.at > mark.at).map((m) => ({ ...m, at: m.at - mark.at + head.length }));
    this.depth = Math.min(UNDO_DEPTH, mark.since); // an undo to before it says the table it goes back to
  }

  // ── Sharing (SoloLogEntry.tsx; only when the player asks) ──

  /** The log up to now: its file and its text. Null when there is none. */
  share(): { uri: string; text: string } | null {
    this.flush(true);
    try {
      const s = theStore();
      const text = this.opened && s ? s.read(this.id) : null;
      return s && text ? { uri: s.uri(this.id), text } : null;
    } catch { return null; }
  }

  /** The game goes away (closed, or a new one dealt): write what is left. */
  close() { this.flush(); if (this.timer) clearTimeout(this.timer); this.timer = null; }
}
