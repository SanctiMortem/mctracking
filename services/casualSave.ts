/**
 * The casual (guest) game in play, kept on this phone so that closing the app does not lose it.
 * One game: starting another replaces it, and a finished one is removed.
 */
import type { GuestEvent, GuestParticipation } from '@/hooks/useGuestTracker';
import { type PhoneFolder, phoneFolder } from '@/services/phoneFiles';

export interface CasualSetupChoice {
  names: string[];
  startingLife: number;
  layoutVariant: string;
  slotRotations: number[];
  tracksTurns: boolean;
}

/** What the tracker holds besides the counters. */
export interface CasualTable {
  deadIds: string[];
  cameBackIds: string[];
  elapsed: Record<string, number>;
  turnCounts: Record<string, number>;
  /** Whose turn it is; its clock is stopped when a game is resumed. */
  turnId: string | null;
}

export interface SavedCasual {
  v: 1;
  savedAt: string;
  setup: CasualSetupChoice;
  participations: GuestParticipation[];
  events: GuestEvent[];
  table: CasualTable;
}

const KEY = 'current';
let folder: PhoneFolder | null | undefined;
const store = () => (folder === undefined ? (folder = phoneFolder('casual-game')) : folder);

/** For tests. */
export function setCasualStore(next: PhoneFolder | null | undefined): void {
  folder = next;
}

export async function loadCasual(): Promise<SavedCasual | null> {
  try {
    const text = await store()?.read(KEY);
    const saved = text ? (JSON.parse(text) as SavedCasual) : null;
    return saved?.v === 1 && Array.isArray(saved.participations) && saved.participations.length > 0 ? saved : null;
  } catch {
    return null;
  }
}

/** False when it could not be kept: the player is then warned before leaving. */
export function saveCasual(game: Omit<SavedCasual, 'v' | 'savedAt'>): boolean {
  const s = store();
  if (!s) return false;
  try {
    s.write(KEY, JSON.stringify({ v: 1, savedAt: new Date().toISOString(), ...game } satisfies SavedCasual));
    return true;
  } catch {
    return false;
  }
}

export function clearCasual(): void {
  try {
    store()?.remove(KEY);
  } catch {
    // Offered again next time; starting a new game replaces it.
  }
}
