/**
 * "Dragonfire Hoard" — a dragon's lair theme.
 *
 * Charcoal for the surfaces, molten gold for the one accent (the turn colour),
 * dark bronze for outlines and chips, ivory text. Red is kept for danger only
 * (low life, errors), after the first, redder version was turned down.
 * Colour and an original name only: no card art, frames, logos or symbols
 * (docs/legal/CONTENT_RIGHTS.md).
 *
 * Fonts, sizes and corners are the same as Justice of the Light, so the two
 * themes differ in colour and glow, not in layout.
 *
 * Contrast (WCAG 2.1, checked 2026-12-11): every text level is at least 4.5:1
 * on all four backgrounds and on the chip surface (the weakest pair is `muted`
 * on `elevated`, 4.6:1); dark text on the gold accent is 10.5:1 and on the
 * violet priority colour 8.1:1. Gold (turn) and violet (priority) are told
 * apart by hue, as in the default theme.
 */
import type { AppTheme } from './types';
import { justiceOfTheLight } from './justiceOfTheLight';
import { mtgColors } from '../tokens';

export const dragonfireHoard: AppTheme = {
  id: 'dragonfire-hoard',
  label: 'Dragonfire Hoard',

  colors: {
    background: {
      primary: '#121110',         // the lair — warm charcoal
      secondary: '#181615',       // player zones, sections
      surface: '#201d1a',         // cards
      elevated: '#2b2622',        // list items, sheets, secondary buttons
      overlay: 'rgba(18,17,16,0.88)',
    },
    text: {
      primary: '#f5efe6',         // warm ivory
      secondary: '#d9cbb8',       // pale copper — labels
      tertiary: '#c8beb2',        // ash — detail
      muted: '#9c9085',           // dimmed metadata, placeholders (still AA)
      inverse: '#121110',
      link: '#ffb224',
    },
    accent: {
      primary: '#ffb224',         // molten gold — CTA, highlights, whose turn it is
      primaryAlt: '#f07f1c',      // ember orange — gradient end
      primaryContainer: '#7a2e12', // cooled metal — pressed/active
      onPrimary: '#1a1206',
      blue: mtgColors.blue,
      red: mtgColors.red,
      green: mtgColors.green,
      white: mtgColors.white,
      black: mtgColors.black,
      colorless: mtgColors.colorless,
    },
    lifeTotal: {
      high: '#d3f8c4',            // safe — pale green
      medium: '#ffb224',          // caution — molten gold
      low: '#ff9a3d',             // danger — ember orange
      critical: '#ff7480',        // critical — hot coral
      zero: '#e5484f',            // dead — crimson, readable over dark art
    },
    status: {
      success: '#62bd82',
      warning: '#ff9a3d',
      error: '#ff7480',
      info: '#74ace0',
    },
    border: {
      subtle: '#6b5a3e30',        // bronze at ~19% — section dividers
      default: '#6b5a3e66',       // bronze at 40% — card outlines
      strong: '#6b5a3e',          // full bronze — prominent separators
      focus: '#ffb224',
    },
    surfaceVariant: '#2e2a24',    // chips, tags — dark bronze
    onSurfaceVariant: '#b8ab9b',
    priority: '#bd93ff',          // virtual table: priority / owes an action — violet, apart from gold and the five colours
    onPriority: '#121110',
  },

  shadows: {
    sm: {
      shadowColor: '#ff7a1a',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
      elevation: 2,
    },
    md: {
      shadowColor: '#ff7a1a',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.1,
      shadowRadius: 12,
      elevation: 6,
    },
    lg: {
      // Ember glow — large blur
      shadowColor: '#ff7a1a',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.16,
      shadowRadius: 30,
      elevation: 12,
    },
    glow: {
      shadowColor: '#ffb224',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.55,
      shadowRadius: 16,
      elevation: 8,
    },
    glowAlert: {
      shadowColor: '#ff5a3d',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.3,
      shadowRadius: 16,
      elevation: 8,
    },
  },

  typography: justiceOfTheLight.typography,
  radius: justiceOfTheLight.radius,

  effects: {
    shine: { color: '#fff3d6', opacity: 0.38, light: '#ffe6a8', dark: '#c2600f' },
  },
};
