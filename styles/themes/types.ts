/**
 * AppTheme — shared type for all skins.
 *
 * Every theme exports an object conforming to this interface.
 * Colours, fonts, radii and shadows live only in the themes. `styles/tokens.ts`
 * keeps what no theme changes: spacing, motion and Magic's five colours.
 */

// ─── Color Tokens ────────────────────────────────────────────────────────────

export interface ThemeColors {
  background: {
    primary: string;
    secondary: string;
    surface: string;
    elevated: string;
    overlay: string;
  };
  text: {
    primary: string;
    secondary: string;
    tertiary: string;
    muted: string;
    inverse: string;
    link: string;
  };
  accent: {
    primary: string;
    primaryAlt: string;
    primaryContainer: string;
    onPrimary: string;
    blue: string;
    red: string;
    green: string;
    white: string;
    black: string;
    colorless: string;
  };
  lifeTotal: {
    high: string;
    medium: string;
    low: string;
    critical: string;
    zero: string;
  };
  status: {
    success: string;
    warning: string;
    error: string;
    info: string;
  };
  border: {
    subtle: string;
    default: string;
    strong: string;
    focus: string;
  };
  surfaceVariant: string;
  onSurfaceVariant: string;
  /**
   * Virtual table: who holds priority or owes an action (a pass, an answer, blockers). Violet, so it
   * isn't read as one of Magic's five colours nor as the turn highlight (accent.primary).
   */
  priority: string;
  onPriority: string;
}

// ─── Shadow Token ────────────────────────────────────────────────────────────

export interface ThemeShadow {
  shadowColor: string;
  shadowOffset: { width: number; height: number };
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
}

export interface ThemeShadows {
  sm: ThemeShadow;
  md: ThemeShadow;
  lg: ThemeShadow;
  glow: ThemeShadow;
  glowAlert: ThemeShadow;
}

// ─── Typography ──────────────────────────────────────────────────────────────

export interface ThemeTypography {
  fontFamily: {
    lifeTotal: string;
    lifeTotalBold: string;
    display: string;
    headline: string;
    body: string;
    bodyMedium: string;
    /** Italic serif for stats screen titles + large display numbers (e.g. "62%"). */
    displayItalic: string;
    /** Italic serif (regular weight) for subtitles. */
    bodyItalic: string;
  };
  size: {
    'display-lg': number;
    'display-md': number;
    'display-sm': number;
    'heading-xl': number;
    'heading-lg': number;
    'heading-md': number;
    'body-lg': number;
    'body-md': number;
    'body-sm': number;
    caption: number;
    label: number;
  };
  weight: {
    regular: '400';
    medium: '500';
    semibold: '600';
    bold: '700';
    black: '900';
  };
  lineHeight: {
    tight: number;
    normal: number;
    relaxed: number;
  };
  letterSpacing: {
    tight: number;
    normal: number;
    wide: number;
    wider: number;
  };
}

// ─── Radius ──────────────────────────────────────────────────────────────────

export interface ThemeRadius {
  xs: number;
  sm: number;
  md: number;
  lg: number;
  xl: number;
  xxl: number;
  round: number;
}

// ─── Full Theme ──────────────────────────────────────────────────────────────

export interface AppTheme {
  /** Unique key stored in AsyncStorage */
  id: ThemeId;
  /** Display name shown in settings picker */
  label: string;
  colors: ThemeColors;
  shadows: ThemeShadows;
  typography: ThemeTypography;
  radius: ThemeRadius;
  /** Optional extras a theme can switch on. Absent means off. */
  effects?: ThemeEffects;
}

// ─── Effects ─────────────────────────────────────────────────────────────────

export interface ThemeEffects {
  /**
   * How the theme's gold catches light. Only for themes whose accent is a
   * metal. Nothing is drawn unless the player picks a look in Labs ("Gold
   * shine"): Feathered is static (a gradient from `light` to `dark` on gold
   * fills and outlines plus a soft glow), Moving band is a slow band of
   * `color` crossing a few key elements (never with "reduce motion" on).
   * See components/ui/GoldFinish and components/ui/ShineSweep.
   */
  shine?: {
    /** Colour of the moving light band (drawn with a soft transparent edge). */
    color: string;
    /** Peak opacity of the band, 0-1. */
    opacity: number;
    /** Feathered look: the lit edge of the metal. */
    light: string;
    /** Feathered look: the shaded edge of the metal. */
    dark: string;
  };
}

/** The player's choice for ThemeEffects.shine (Labs > Gold shine). */
export type GoldShineMode = 'off' | 'feathered' | 'band';

export type ThemeId = 'justice-of-the-light' | 'dragonfire-hoard';
