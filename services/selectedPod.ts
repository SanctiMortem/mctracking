/**
 * The pod chosen on Home, remembered on this phone across launches. Kept with the account that chose
 * it, so another person signing in here never starts on someone else's pod.
 */
import * as SecureStore from 'expo-secure-store';

const KEY = 'mtg_selected_pod';

/** The pod saved for this account; null for none ("Personal") or someone else's. */
export function parseSelectedPod(raw: string | null, userId: string): string | null {
  const [owner, pod] = (raw ?? '').split('|');
  return owner === userId && pod ? pod : null;
}

export async function readSelectedPod(userId: string): Promise<string | null> {
  try {
    return parseSelectedPod(await SecureStore.getItemAsync(KEY), userId);
  } catch {
    return null;
  }
}

export async function saveSelectedPod(userId: string, context: 'personal' | string): Promise<void> {
  try {
    if (context === 'personal') await SecureStore.deleteItemAsync(KEY);
    else await SecureStore.setItemAsync(KEY, `${userId}|${context}`);
  } catch {
    // Not remembered this time.
  }
}
