/**
 * How the live tracker looks on this phone: the classic one (default) or the centre-button one.
 * Also remembers that the "drag to hit" tip was seen.
 */
import * as SecureStore from 'expo-secure-store';

export type TrackerDesign = 'classic' | 'centre';

const DESIGN_KEY = 'tracker_design';
const HIT_KEY = 'tracker_hit_drag';
const TIP_KEY = 'tracker_hit_tip_seen';

export async function loadTrackerDesign(): Promise<TrackerDesign> {
  try {
    return (await SecureStore.getItemAsync(DESIGN_KEY)) === 'centre' ? 'centre' : 'classic';
  } catch {
    return 'classic';
  }
}

export async function saveTrackerDesign(design: TrackerDesign): Promise<void> {
  try {
    await SecureStore.setItemAsync(DESIGN_KEY, design);
  } catch {
    // The choice still holds until the tracker closes.
  }
}

export async function hitTipSeen(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(TIP_KEY)) === 'true';
  } catch {
    return true;
  }
}

export async function markHitTipSeen(): Promise<void> {
  try {
    await SecureStore.setItemAsync(TIP_KEY, 'true');
  } catch {
    // Shown again next time.
  }
}

/** Settings → "Swipe gestures": dragging from one panel to another to hit. On unless switched off. */
export async function loadHitDragEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(HIT_KEY)) !== 'false';
  } catch {
    return true;
  }
}

export async function saveHitDragEnabled(on: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(HIT_KEY, String(on));
  } catch {
    // The setting is also in the account; it is saved here again next time.
  }
}
