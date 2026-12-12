/**
 * Design tokens that no theme changes: Magic's five colours, spacing, motion.
 *
 * Colours, fonts, radii and shadows are NOT here. They belong to the active
 * theme (`styles/themes/`, read with `useTheme()` / `useThemedStyles()`); the
 * default is "Justice of the Light". The first palette, "The Mystic Archive"
 * (amber on brown), used to be exported from this file and has been retired.
 *
 * ADR-001: StyleSheet nativo — tokens imported as TS constants.
 */

// ─── MTG WUBRG Palette ──────────────────────────────────────────────────────
export const mtgColors = {
  white: '#f5f0d0',
  blue: '#3a7bd5',
  black: '#6b6b7e',
  red: '#d4380d',
  green: '#2d7d2d',
  colorless: '#9ca3af',
  gold: '#eebf73',         // Multicolor (3+ colors)
} as const;

// ─── Spacing (4px base grid) ─────────────────────────────────────────────────
export const spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  6: 24,
  8: 32,
  12: 48,
  16: 64,
} as const;

// ─── Motion Profile ──────────────────────────────────────────────────────────
// Crisp + Premium (MTG Arena feel)
export const motion = {
  duration: {
    instant: 0,
    fast: 150,
    normal: 250,
    slow: 400,
    glacial: 600,
  },
  easing: {
    standard: 'cubic-bezier(0.4, 0, 0.2, 1)',
    enter: 'cubic-bezier(0, 0, 0.2, 1)',
    exit: 'cubic-bezier(0.4, 0, 1, 1)',
    bounce: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  },
} as const;
