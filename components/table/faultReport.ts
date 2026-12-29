/**
 * "This was wrong": a player's report of something the game got wrong, with what they saw at that moment, kept on this
 * phone until they share it themselves. Nothing here sends anything.
 *
 * What a report holds, and no more:
 * - what the player pointed at (a log line, a card, a spell, a question), a plain reason and an optional note;
 * - the table AS THIS SEAT SEES IT (the board gets a view, game/view.ts: no other hand, no library, nobody's order), without
 *   picture addresses, and the last lines of the log as this seat read them;
 * - how the card pictures came or didn't, in numbers (pictureRoads.ts);
 * - where the whole game is, for whoever replays it:
 *   - a game against the computer: the id of its log on this phone (soloLog.ts), which gets a note at this very step and is
 *     what is shared: decks, deal, every action and seed (rules/scripts/replay-solo-log.ts);
 *   - a table game: the table's id, this seat and the log's number. The whole record is the server's (table_events); the
 *     phone never had it, so a report can't leak it;
 *   - a game alone: the table above is all there is.
 */
import type { TableState } from '@/game';
import type { LogLine } from '@/hooks/useGoldfish';

import { pictureHealth } from './pictureRoads';
import type { SoloRecorder } from './soloLog';
import { bare } from './soloLogFormat';

/** "This was wrong" (the owner picked R1, the menu row, on 2026-12-27): one switch for its three ways in. */
export const REPORT_ENABLED = true;
export const REPORT_KIND = 'sliver-fault-report';
export const REPORT_VERSION = 1;
export const KEEP_REPORTS = 30;
/** The lines of the log that go with a report: what led up to it. */
export const REPORT_LINES = 40;
/** What Android passes between apps is held to about 1 MB, two bytes a character (SoloLogEntry.tsx). */
export const MAX_SHARED_TEXT = 400_000;

export const REASONS = ['shouldnt', 'notAsked', 'wrongPlayer', 'text', 'other'] as const;
export type Reason = (typeof REASONS)[number];

/** What the player pointed at. `text`: the words they saw. */
export interface About { kind: 'line' | 'card' | 'stack' | 'question' | 'moment'; text: string; seq?: number; turn?: number; iid?: string; name?: string }

export interface FaultReport {
  kind: typeof REPORT_KIND;
  v: number;
  id: string;
  at: string;
  about: About;
  reason: Reason;
  note?: string;
  /** Where the whole game is. `seat`: the reporter's seat as the server numbers it (on the board it is always 0). */
  game: { kind: 'solo'; logId: string } | { kind: 'table'; tableId: string; seat: number } | { kind: 'alone' };
  turn: number;
  step: string;
  seq: number;
  lines: { seq: number; turn: number; text: string }[];
  app: Record<string, string>;
  /** When the share sheet was last opened with it. */
  shared?: string;
  /** The table as this seat saw it. Not in the list kept in memory (`summary`), only in the file. */
  view?: TableState;
}

/** Where reports go: files by default; tests swap in their own. All of it may throw. */
export interface ReportStore {
  list(): string[];
  read(id: string): string | null;
  write(id: string, text: string): void;
  remove(id: string): void;
  uri(id: string): string;
}

function fileStore(): ReportStore {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new Directory(Paths.document, 'fault-reports');
  const file = (id: string) => new File(dir, `${id}.txt`);
  return {
    list: () => (dir.exists ? dir.list().map((f) => decodeURIComponent(f.uri.split('/').filter(Boolean).pop() ?? '')).filter((n) => /^report-.*\.txt$/.test(n)).map((n) => n.slice(0, -4)) : []),
    read: (id) => { const f = file(id); return f.exists ? f.textSync() : null; },
    write(id, text) {
      if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
      const f = file(id);
      if (!f.exists) f.create();
      f.write(text);
    },
    remove(id) { const f = file(id); if (f.exists) f.delete(); },
    uri: (id) => file(id).uri,
  };
}

let store: ReportStore | null | undefined;
function theStore(): ReportStore | null {
  if (store === undefined) { try { store = fileStore(); } catch { store = null; } }
  return store;
}
/** Tests: use this store instead of files (null: none at all; undefined: files again). */
export function setReportStore(s: ReportStore | null | undefined) { store = s; }

function appInfo(): Record<string, string> {
  const out: Record<string, string> = {};
  /* eslint-disable @typescript-eslint/no-require-imports */
  try {
    const U = require('expo-updates') as typeof import('expo-updates');
    if (U.updateId) out.update = U.updateId;
    if (U.runtimeVersion) out.runtime = U.runtimeVersion;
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
  out.pictures = pictureHealth();
  return out;
}

/** `report-2026-12-27-153012-x4f2`: sorts by when it was made. */
const newId = (now: Date) => `report-${now.toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '')}-${Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, '0')}`;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

export interface Moment {
  /** The table as the board draws it: this seat's view. Never the whole state of a game against the computer. */
  view: TableState;
  log: LogLine[];
  /** A game against the computer. */
  soloLog?: SoloRecorder | null;
  /** A table game. */
  table?: { id: string; seat: number } | null;
}

/** The report of this moment. It reads the table, changes nothing, and asks the game for nothing. */
export function makeReport(m: Moment, about: About, reason: Reason, note?: string, now = new Date()): FaultReport {
  const words = note?.trim();
  return {
    kind: REPORT_KIND,
    v: REPORT_VERSION,
    id: newId(now),
    at: now.toISOString(),
    about: { ...about, text: cut(about.text, 400) },
    reason,
    ...(words ? { note: cut(words, 600) } : {}),
    game: m.soloLog ? { kind: 'solo', logId: m.soloLog.id } : m.table ? { kind: 'table', tableId: m.table.id, seat: m.table.seat } : { kind: 'alone' },
    turn: m.view.turn,
    step: String(m.view.step ?? m.view.phase ?? ''),
    seq: m.view.seq,
    lines: m.log.slice(-REPORT_LINES).map((l) => ({ seq: l.seq, turn: l.turn, text: l.text })),
    app: appInfo(),
    view: bare(m.view),
  };
}

/** Without the table: what the list shows. */
export const summary = (r: FaultReport): FaultReport => { const { view: _view, ...rest } = r; return rest; };

/**
 * Keep it on this phone, and mark the game's own log at this step (a game against the computer). False when the phone
 * couldn't keep it. Never throws: a report is a help, the game goes on.
 */
export function saveReport(r: FaultReport, m: Pick<Moment, 'view' | 'soloLog'>): boolean {
  try { m.soloLog?.note(m.view, `REPORT ${r.id} · ${r.reason} · ${r.about.kind}: ${r.about.text}${r.note ? ` · ${r.note}` : ''}`); } catch { /* the report still stands */ }
  try {
    const s = theStore();
    if (!s) return false;
    s.write(r.id, JSON.stringify(r));
    for (const old of s.list().sort().reverse().slice(KEEP_REPORTS)) s.remove(old);
    return true;
  } catch {
    return false;
  }
}

/** The reports on this phone, newest first, without their tables. */
export function listReports(): FaultReport[] {
  try {
    const s = theStore();
    if (!s) return [];
    const out: FaultReport[] = [];
    for (const id of s.list().sort().reverse()) {
      try {
        const r = JSON.parse(s.read(id) ?? 'null') as FaultReport | null;
        if (r?.kind === REPORT_KIND) out.push(summary(r));
      } catch { /* a file cut short: left out */ }
    }
    return out;
  } catch {
    return [];
  }
}

export function removeReport(id: string) { try { theStore()?.remove(id); } catch { /* it stays */ } }

/** A few lines anybody can read: what goes when the whole thing can't. */
export function shortText(r: FaultReport): string {
  const where = r.game.kind === 'table' ? `table ${r.game.tableId} seat ${r.game.seat} log ${r.seq}` : r.game.kind === 'solo' ? `solo log ${r.game.logId} step ${r.seq}` : `alone step ${r.seq}`;
  return [
    `Sliver table report ${r.id}`,
    `${r.at} · turn ${r.turn} ${r.step} · ${where}`,
    `Reason: ${r.reason}`,
    `About (${r.about.kind}): ${r.about.text}`,
    ...(r.note ? [`Note: ${r.note}`] : []),
    `App: ${Object.entries(r.app).map(([k, v]) => `${k} ${v}`).join(', ')}`,
    'Last lines:',
    ...r.lines.slice(-12).map((l) => `T${l.turn} ${l.text}`),
  ].join('\n');
}

export interface Parcel { /** A file to hand to the share sheet (iOS). */ uri?: string; /** The same as text (Android shares text only). */ text: string }
/** The one file a report and its game's log are put together in to be shared (written over each time). */
const BUNDLE = 'share-report-with-game';

/**
 * What to hand the share sheet for this report: a file (iOS), or its text when that is short enough for Android, else
 * the few lines of `shortText`. `soloLog`: the recorder of the game it came from, while that game is still the one on the
 * table: the report then goes with the game's whole log under it (line 1 the report, the rest the log, each line JSON),
 * which is what a replay needs. Once that game is gone the report goes alone and names the log.
 */
export function parcelOf(id: string, platform: string, soloLog?: SoloRecorder | null): Parcel | null {
  try {
    const s = theStore();
    const text = s?.read(id);
    if (!s || !text) return null;
    const r = JSON.parse(text) as FaultReport;
    const game = r.game.kind === 'solo' && soloLog?.id === r.game.logId ? soloLog.share() : null;
    const whole = game ? `${text}\n${game.text}` : text;
    if (platform !== 'ios') return { text: whole.length <= MAX_SHARED_TEXT ? whole : text.length <= MAX_SHARED_TEXT ? text : shortText(r) };
    if (!game) return { uri: s.uri(id), text };
    s.write(BUNDLE, whole);
    return { uri: s.uri(BUNDLE), text: whole };
  } catch {
    return null;
  }
}

/** Several reports as one thing to share: one a line. (Each without its game's log: that goes with a report shared alone.) */
export function parcelOfAll(ids: string[], platform: string): Parcel | null {
  try {
    const s = theStore();
    if (!s) return null;
    const texts = ids.map((id) => s.read(id)).filter((t): t is string => !!t);
    if (!texts.length) return null;
    const whole = texts.join('\n');
    if (platform !== 'ios') return { text: whole.length <= MAX_SHARED_TEXT ? whole : texts.map((t) => shortText(JSON.parse(t) as FaultReport)).join('\n\n') };
    s.write(BUNDLE, whole);
    return { uri: s.uri(BUNDLE), text: whole };
  } catch {
    return null;
  }
}

/** The share sheet was opened with it. */
export function markShared(id: string, now = new Date()) {
  try {
    const s = theStore();
    const text = s?.read(id);
    if (!s || !text) return;
    s.write(id, JSON.stringify({ ...(JSON.parse(text) as FaultReport), shared: now.toISOString() }));
  } catch { /* it stays "on this phone" */ }
}
