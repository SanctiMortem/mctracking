/**
 * When the table's pictures stop coming: who asks again, when, and by which way.
 *
 * The system loads every picture over one connection to Scryfall's host. When that one dies without a word (the phone went
 * from Wi-Fi to mobile data, say), what is asked for goes on over it and nothing comes, however often it is asked: from
 * that moment every new card stayed without its picture. (Tried with Apple's own networking: asked again every 20 s, 83 s;
 * left to its time limit, still nothing after 135 s; over another connection, at once.) So a picture that doesn't come is
 * asked for the other way every second time: downloaded to a file by expo-file-system, which has connections of its own.
 *
 * And they wait together. When none comes, one card asks at a time, less and less often; the first that comes wakes the rest.
 */
import { AppState, Platform } from 'react-native';

import { imageSource } from '@/components/ui/imageSource';

/** How long after a failure one card asks again, while others come; the last from then on. */
export const AGAIN_MS = [1500, 5000, 15_000, 45_000, 120_000];
/** None comes: one card asks, this long after the one before; the last from then on. */
export const PROBE_MS = [1500, 3000, 6000, 12_000, 20_000, 30_000];
/** So many cards lost since one last came: it isn't the picture. */
const NONE_COMES = 3;
/** The other way worked when the system's didn't: it is taken first for this long. */
const OTHER_FIRST_MS = 5 * 60_000;
/** Downloads at once the other way, and how long one is waited for (it can't be called off: the system ends it at 60 s, so 16 at most hang). */
export const AT_ONCE = 4;
export const OTHER_LIMIT_MS = 15_000;
/** Files kept the other way: some 20 MB (a small picture is about 0.02 MB, a normal one 0.1, a large one 0.2). In the cache folder: the system may clear it. */
export const KEEP_FILES = 200;

// ─── How it goes ──────────────────────────────────────────────────────────────

const none = () => ({ came: 0, failed: 0, silent: 0, otherWay: 0, codes: {} as Record<string, number> });
let count = none();
/** The cards lost since a picture last came. */
const lostSince = new Set<Tile>();
/** The host said it is asked too much (429). */
let refused = false;
let otherUntil = 0;

export const noneComes = () => refused || lostSince.size >= NONE_COMES;

/** For a report ("This was wrong"): how the pictures went since the app started. No addresses, no names. */
export function pictureHealth(): string {
  const codes = Object.entries(count.codes).map(([c, n]) => `${c} x${n}`).join(', ');
  return `came ${count.came}, failed ${count.failed}${codes ? ` (${codes})` : ''}, silent ${count.silent}, other way ${count.otherWay}, waiting ${waiting.size}`;
}

/** One came: whoever was lost while none came asks again now. */
export function roadCame(way: Way) {
  count.came++;
  if (way === 'other') {
    count.otherWay++;
    if (lostSince.size && Date.now() >= otherUntil) otherUntil = Date.now() + OTHER_FIRST_MS;
  }
  lostSince.clear();
  refused = false;
  probes = 0;
  const now = [...waiting].filter((w) => w.sinceCame && w.tile.woken < 2);
  for (const w of waiting) w.sinceCame = false;
  for (const w of now) { w.tile.woken++; release(w); }
  arm();
}

// ─── Asking again ─────────────────────────────────────────────────────────────

/** What a card's picture keeps between its tries. */
export interface Tile { bad: number; woken: number; lostOn?: Way; /** The host answered that it has no such picture. */ lacks?: boolean }
interface Waiter { tile: Tile; go: () => void; due: number; sinceCame: boolean }
const waiting = new Set<Waiter>();
let probes = 0;
let probeAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let listening: { remove(): void } | undefined;

function release(w: Waiter) { if (waiting.delete(w)) w.go(); }

function tick() {
  timer = undefined;
  if (AppState.currentState === 'background') return;
  const now = Date.now();
  if (!noneComes()) for (const w of [...waiting]) { if (w.due <= now) release(w); }
  else if (now >= probeAt && waiting.size) {
    probeAt = now + PROBE_MS[Math.min(++probes, PROBE_MS.length - 1)];
    // The one that waits longest, so every card has its turn.
    release(waiting.values().next().value as Waiter);
  }
  arm();
}

function arm() {
  clearTimeout(timer);
  timer = undefined;
  const at = !waiting.size ? Infinity : noneComes() ? probeAt : Math.min(...[...waiting].map((w) => w.due));
  if (at < Infinity) timer = setTimeout(tick, Math.max(0, at - Date.now()));
}

/** The app is open again, perhaps on another network: everything is worth asking for. */
function opened() {
  probes = 0;
  probeAt = 0;
  for (const w of [...waiting]) { w.tile.bad = 0; w.tile.woken = 0; release(w); }
  arm();
}

/** A picture didn't come. `go` asks for it again, when its turn is there. Gives back how to leave the queue. */
export function askAgain(tile: Tile, why: 'failed' | 'silent', code: number | undefined, go: () => void): () => void {
  const healthy = !noneComes();
  count[why]++;
  if (code) count.codes[code] = (count.codes[code] ?? 0) + 1;
  lostSince.add(tile);
  if (code === 429) refused = true;
  if (healthy && noneComes()) { probes = 0; probeAt = Date.now() + PROBE_MS[0]; }
  // (Of one that was only silent the system may know nothing: it is asked for the other way at once.)
  const wait = why === 'silent' && !tile.bad ? 0 : AGAIN_MS[Math.min(tile.bad, AGAIN_MS.length - 1)];
  if (healthy) tile.bad++;
  const w: Waiter = { tile, go, due: Date.now() + wait, sinceCame: true };
  waiting.add(w);
  listening ??= AppState.addEventListener('change', (s) => { if (s === 'active') opened(); });
  arm();
  return () => { if (waiting.delete(w)) arm(); };
}

// ─── The two ways ─────────────────────────────────────────────────────────────

export type Way = 'system' | 'other';
/** Fetches an address into a file and gives back the file's. */
export type OtherWay = (uri: string) => Promise<string>;

/** Which way a try goes: never the one it was just lost on; else the system's, or the other while that is the one that works. */
export function wayOf(lostOn: Way | undefined): Way {
  if (!other()) return 'system';
  if (lostOn) return lostOn === 'system' ? 'other' : 'system';
  return Date.now() < otherUntil ? 'other' : 'system';
}

let chosen: OtherWay | null | undefined;
function other(): OtherWay | null {
  if (chosen === undefined) { try { chosen = byFile(); } catch { chosen = null; } }
  return chosen;
}
/** Tests: this instead of files (null: there is no other way; undefined: files again). */
export function setOtherWay(o: OtherWay | null | undefined) { chosen = o; }

/** "small-front-a-b-….jpg": the address without its host. */
export const fileName = (uri: string) => {
  const [path, version] = uri.replace(/^https?:\/\/[^/]+\//, '').split('?');
  const dot = path.lastIndexOf('.');
  return `${path.slice(0, dot)}${version ? `-${version}` : ''}`.replace(/[^A-Za-z0-9]+/g, '-') + path.slice(dot);
};

function byFile(): OtherWay | null {
  if (Platform.OS === 'web') return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  if (typeof File?.downloadFileAsync !== 'function') return null;
  const dir = new Directory(Paths.cache, 'table-pictures');
  let names: string[] | undefined;
  return async (uri) => {
    if (!names) {
      if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
      names = dir.list().map((f) => decodeURIComponent(f.uri.split('/').filter(Boolean).pop() ?? ''));
    }
    const name = fileName(uri), file = new File(dir, name);
    await File.downloadFileAsync(uri, file, { idempotent: true, headers: imageSource(uri).headers });
    names = [...names.filter((n) => n !== name), name];
    while (names.length > KEEP_FILES) { const old = new File(dir, names.shift()!); if (old.exists) old.delete(); }
    return file.uri;
  };
}

/** Files that came while the app runs, and those on their way. */
const files = new Map<string, string>();
const coming = new Map<string, Promise<string>>();
/** Small ones and heavier ones, half the places each: a sharper picture never keeps a card white that has none. */
const lane = () => ({ line: [] as (() => void)[], running: 0 });
let light = lane(), heavy = lane();

/** The address of its file. Fails with "silent" or what the download said. */
export function theOtherWay(uri: string): Promise<string> {
  const here = files.get(uri), soon = coming.get(uri);
  if (here) return Promise.resolve(here);
  if (soon) return soon;
  const at = uri.includes('/small/') ? light : heavy;
  const p = (async () => {
    // (Who is called from the line takes the place of the one that left.)
    if (at.running >= AT_ONCE / 2) await new Promise<void>((go) => { at.line.push(go); });
    else at.running++;
    let limit: ReturnType<typeof setTimeout> | undefined;
    try {
      const file = await Promise.race([
        // (One that comes too late is here for the next try.)
        other()!(uri).then((f) => { files.set(uri, f); return f; }),
        new Promise<string>((_, no) => { limit = setTimeout(() => no(new Error('silent')), OTHER_LIMIT_MS); }),
      ]);
      return file;
    } finally {
      clearTimeout(limit);
      coming.delete(uri);
      const next = at.line.shift();
      if (next) next(); else at.running--;
    }
  })();
  coming.set(uri, p);
  return p;
}
export const hasFile = (uri: string) => files.has(uri);
/** Its file turned out not to be a picture (cut short, or the system cleared it away): it is fetched anew. */
export const forgetFile = (uri: string) => { files.delete(uri); };

/** For tests: as when the app starts. */
export function forgetRoads() {
  clearTimeout(timer);
  timer = undefined;
  listening?.remove();
  listening = undefined;
  waiting.clear(); files.clear(); coming.clear(); light = lane(); heavy = lane();
  count = none(); lostSince.clear(); refused = false; otherUntil = 0; probes = 0; probeAt = 0; chosen = undefined;
}
