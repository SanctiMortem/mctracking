/**
 * The table as this player left it (docs/design/table-recap/BUILD_PLAN.md, part 2), so the phone can say what changed when
 * they are back, even after the app was closed. It is this seat's own view, already cut to what it may see, and stays on
 * the phone: one file per table game, the last few games.
 */
import type { TableState } from '@/game';

import { fileStore, type SoloStore } from './soloSave';

export interface Bookmark {
  v: 1;
  /** This phone's seat at the server: someone else on this phone (another account) must not see it. */
  seat: number;
  at: number;
  state: TableState;
}

const KEPT = 6;
const INDEX = 'index';

let store: SoloStore | null | undefined;
const theStore = () => (store === undefined ? (store = fileStore('table-bookmarks')) : store);
/** Tests: use this store instead of files. */
export function setBookmarkStore(s: SoloStore | null | undefined) { store = s; }

const ids = async (s: SoloStore): Promise<string[]> => { try { const l = JSON.parse((await s.read(INDEX)) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };

export function saveBookmark(id: string, mark: Omit<Bookmark, 'v'>): void {
  try {
    const s = theStore();
    if (!s) return;
    // (Written at once: the phone may be about to stop the app.)
    s.write(id, JSON.stringify({ v: 1, ...mark }));
    void ids(s).then((l) => {
      const all = [id, ...l.filter((x) => x !== id)];
      all.slice(KEPT).forEach((x) => s.remove(x));
      s.write(INDEX, JSON.stringify(all.slice(0, KEPT)));
    }).catch(() => { /* An old file stays a while longer. */ });
  } catch (e) {
    console.warn('[table] could not remember the table', (e as Error).message);
  }
}

export async function loadBookmark(id: string, seat: number): Promise<Bookmark | null> {
  try {
    const text = await theStore()?.read(id);
    const b = text ? (JSON.parse(text) as Bookmark) : null;
    return b?.v === 1 && b.seat === seat && b.state?.players?.length ? b : null;
  } catch {
    return null;
  }
}

export function clearBookmark(id: string): void {
  try { theStore()?.remove(id); } catch { /* Not there. */ }
}
