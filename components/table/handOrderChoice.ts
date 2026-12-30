/**
 * How your own hand is ordered (Gabo, 2026-12-29: "one or the other"): 'cost' (as it comes), lands first and then by mana
 * value; 'drawn', the order the cards came in, the newest always on the right. Kept on this phone, for every kind of table.
 * One value for all that draws the hand, so no two of them disagree; only those (and the menu's row) redraw as it changes.
 */
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

export type HandOrder = 'cost' | 'drawn';
const KEY = 'table_hand_order';

let now: HandOrder | null = null;
const heard = new Set<() => void>();

/** Read once, the first time a hand is drawn, and at once: a hand that opens in one order never jumps to the other. */
export function handOrderNow(): HandOrder {
  if (now === null) {
    try { now = SecureStore.getItem(KEY) === 'drawn' ? 'drawn' : 'cost'; } catch { now = 'cost'; }
  }
  return now;
}

export function setHandOrder(order: HandOrder): void {
  if (order === handOrderNow()) return;
  now = order;
  heard.forEach((f) => f());
  void (async () => {
    try { await (order === 'cost' ? SecureStore.deleteItemAsync(KEY) : SecureStore.setItemAsync(KEY, order)); } catch { /* It stays until the app closes; the phone just doesn't remember it. */ }
  })();
}

const listen = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
export const useHandOrderChoice = (): HandOrder => useSyncExternalStore(listen, handOrderNow, handOrderNow);
