import * as SecureStore from 'expo-secure-store';

const COMBAT_DAMAGE_DISPLAY = 'labs_combat_damage_display';

/**
 * Virtual table: how combat damage is drawn on the table. 'calm' (default): theme-gold frames and a damage
 * number that floats up and fades on what was hit; 'classic': the red frames and badges from before
 * 2026-12-12. Both keep the combat table as the lasting record.
 */
export type CombatDamageDisplay = 'calm' | 'classic';

export async function getCombatDamageDisplay(): Promise<CombatDamageDisplay> {
  try {
    return (await SecureStore.getItemAsync(COMBAT_DAMAGE_DISPLAY)) === 'classic' ? 'classic' : 'calm';
  } catch {
    return 'calm';
  }
}

export async function setCombatDamageDisplay(display: CombatDamageDisplay): Promise<void> {
  if (display === 'classic') await SecureStore.setItemAsync(COMBAT_DAMAGE_DISPLAY, 'classic');
  else await SecureStore.deleteItemAsync(COMBAT_DAMAGE_DISPLAY);
}
