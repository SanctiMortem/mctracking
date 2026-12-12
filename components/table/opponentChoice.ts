/**
 * LABS — the computer's last deck per deck you play, so "Play against the computer"
 * opens on the same choice next time. Kept on this phone only (secure storage, a few bytes).
 */
import * as SecureStore from 'expo-secure-store';

/** The computer plays your own deck. */
export const MIRROR = 'mirror';

const keyFor = (deckId: string) => `table_ai_pick_${deckId.replace(/[^A-Za-z0-9._-]/g, '')}`;

/** MIRROR, a deck id, or null when nothing was picked for this deck yet. */
export async function loadOpponentChoice(deckId: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(keyFor(deckId));
  } catch {
    return null;
  }
}

export async function saveOpponentChoice(deckId: string, choice: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(keyFor(deckId), choice);
  } catch {
    // Not remembered: next time opens on the mirror match.
  }
}
