/**
 * "Dragonfire Hoard" — a dragon's lair theme.
 *
 * Charcoal warmed with ember red for the surfaces, molten gold for the one
 * accent (the turn colour), deep crimson for outlines and chips, ivory text.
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
      primary: '#140c0d',         // the lair — charcoal with an ember cast
      secondary: '#1c1112',       // player zones, sections
      surface: '#261618',         // cards
      elevated: '#331d20',        // list items, sheets, secondary buttons
      overlay: 'rgba(20,12,13,0.88)',
    },
    text: {
      primary: '#f7ece3',         // warm ivory
      secondary: '#e0bfae',       // pale copper — labels
      tertiary: '#cdbcb2',        // ash — detail
      muted: '#a0867e',           // dimmed metadata, placeholders (still AA)
      inverse: '#140c0d',
      link: '#ffb224',
    },
    accent: {
      primary: '#ffb224',         // molten gold — CTA, highlights, whose turn it is
      primaryAlt: '#f07f1c',      // ember orange — gradient end
      primaryContainer: '#7a2e12', // cooled metal — pressed/active
      onPrimary: '#1c0d06',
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
      zero: '#8f1d24',            // dead — dried crimson
    },
    status: {
      success: '#62bd82',
      warning: '#ff9a3d',
      error: '#ff7480',
      info: '#74ace0',
    },
    border: {
      subtle: '#8a323830',        // crimson at ~19% — section dividers
      default: '#8a323866',       // crimson at 40% — card outlines
      strong: '#8a3238',          // full crimson — prominent separators
      focus: '#ffb224',
    },
    surfaceVariant: '#3a1b1f',    // chips, tags — dark crimson
    onSurfaceVariant: '#bda297',
    priority: '#bd93ff',          // virtual table: priority / owes an action — violet, apart from gold and the five colours
    onPriority: '#140c0d',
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
    shine: { color: '#fff3d6', opacity: 0.38 },
  },
};
