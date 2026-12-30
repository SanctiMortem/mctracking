import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

const FIGHT_FRAME = 'table_fight_frame';

/** What stands around an attacker and all that block it in the combat lane: a filled plate (as it comes), or only its four corners. */
export type FightFrame = 'plate' | 'corners';

let frame: FightFrame | null = null;
const tell = new Set<() => void>();
/** Read once, the first time it is asked for: the lane never shows one and then the other. */
export function getFightFrame(): FightFrame {
  if (frame === null) { try { frame = SecureStore.getItem(FIGHT_FRAME) === 'corners' ? 'corners' : 'plate'; } catch { frame = 'plate'; } }
  return frame ?? 'plate';
}
/** A change shows at once, the lane open or not. */
export function setFightFrame(next: FightFrame): void {
  frame = next;
  for (const f of [...tell]) f();
  void (next === 'plate' ? SecureStore.deleteItemAsync(FIGHT_FRAME) : SecureStore.setItemAsync(FIGHT_FRAME, next)).catch(() => { /* It stays for now; the phone just doesn't remember it. */ });
}
export const useFightFrame = (): FightFrame => useSyncExternalStore((f) => { tell.add(f); return () => { tell.delete(f); }; }, getFightFrame);
