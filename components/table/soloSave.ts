/**
 * A solo game survives closing the app: the table as it stands (cards, zones, life, and the rules
 * engine's snapshot: the stack, effects, the question being asked) and its log, saved on this
 * phone as the game goes. One game per deck, the latest; reopening that deck's table offers
 * "Resume game" or "New game". A finished game (you lost) or one you abandon (New game) is cleared.
 *
 * Stored as files in the app's documents folder (expo-file-system, part of every Expo build). If
 * the file system can't be reached, nothing is saved and nothing breaks.
 */
import type { TableState } from '@/game';

import type { LogLine } from '@/hooks/useGoldfish';

export interface SavedSolo {
  v: 1;
  deckId: string;
  savedAt: string;
  state: TableState;
  log: LogLine[];
  /** Against the computer: this game's debug log on this phone (soloLog.ts), to go on with it. */
  logId?: string;
}

/** Where saves go: files by default; tests may swap in their own. */
export interface SoloStore {
  read(key: string): Promise<string | null>;
  write(key: string, text: string): void;
  remove(key: string): void;
}

const fileName = (key: string) => `${key.replace(/[^A-Za-z0-9_-]/g, '_')}.json`;

export function fileStore(folder = 'solo-games'): SoloStore | null {
  try {
    // Loaded lazily, so a build or test without the module just doesn't save.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
    const dir = new Directory(Paths.document, folder);
    const file = (key: string) => new File(dir, fileName(key));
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

let store: SoloStore | null | undefined;
const theStore = () => (store === undefined ? (store = fileStore()) : store);

/** Tests: use this store instead of files (null: no storage at all). */
export function setSoloStore(s: SoloStore | null | undefined) {
  store = s;
}

/** A solo game is over when its player has lost: nothing to resume. */
export const soloFinished = (state: TableState) => !!state.players[0]?.lost || (state.players.length > 1 && state.players.every((p) => p.seat === 0 || p.lost));

/** The saved game for this deck, or null (none, unreadable, or finished). */
export async function loadSoloGame(deckId: string): Promise<SavedSolo | null> {
  try {
    const text = await theStore()?.read(deckId);
    if (!text) return null;
    const saved = JSON.parse(text) as SavedSolo;
    if (saved?.v !== 1 || saved.deckId !== deckId || !saved.state?.players?.length || soloFinished(saved.state)) return null;
    return saved;
  } catch (e) {
    console.warn('[table] could not read the saved game', (e as Error).message);
    return null;
  }
}

export function saveSoloGame(deckId: string, state: TableState, log: LogLine[], logId?: string): void {
  try {
    const s = theStore();
    if (!s) return;
    if (soloFinished(state)) { s.remove(deckId); return; }
    const saved: SavedSolo = { v: 1, deckId, savedAt: new Date().toISOString(), state, log: log.slice(-3000), ...(logId ? { logId } : {}) };
    s.write(deckId, JSON.stringify(saved));
  } catch (e) {
    console.warn('[table] could not save the game', (e as Error).message);
  }
}

export function clearSoloGame(deckId: string): void {
  try {
    theStore()?.remove(deckId);
  } catch (e) {
    console.warn('[table] could not clear the saved game', (e as Error).message);
  }
}
