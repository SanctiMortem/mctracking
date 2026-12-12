export type { AppTheme, ThemeId, ThemeColors, ThemeShadows, ThemeTypography, ThemeRadius, ThemeEffects, GoldShineMode } from './types';
export { justiceOfTheLight } from './justiceOfTheLight';
export { dragonfireHoard } from './dragonfireHoard';

import type { AppTheme, ThemeId } from './types';
import { justiceOfTheLight } from './justiceOfTheLight';
import { dragonfireHoard } from './dragonfireHoard';

/** The theme used on first launch, before the saved choice loads, and when a saved id is no longer offered. */
export const DEFAULT_THEME_ID: ThemeId = 'justice-of-the-light';

export const themes: Record<ThemeId, AppTheme> = {
  'justice-of-the-light': justiceOfTheLight,
  'dragonfire-hoard': dragonfireHoard,
};

export const defaultTheme: AppTheme = themes[DEFAULT_THEME_ID];

export const themeList: AppTheme[] = [justiceOfTheLight, dragonfireHoard];

/**
 * Turns whatever was saved into a theme the app still has. "The Mystic Archive"
 * (id `mystic-archive`) was retired; anyone who had it gets the default.
 */
export function resolveThemeId(stored: string | null | undefined): ThemeId {
  return stored && Object.prototype.hasOwnProperty.call(themes, stored) ? (stored as ThemeId) : DEFAULT_THEME_ID;
}
