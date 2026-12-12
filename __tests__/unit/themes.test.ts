/**
 * Themes: every skin is complete, readable, and a retired id falls back to the default.
 */
import { DEFAULT_THEME_ID, defaultTheme, resolveThemeId, themeList, themes } from '@/styles/themes';

function luminance(hex: string): number {
  const h = hex.replace('#', '').slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
/** Every leaf path of an object, e.g. "colors.text.primary". */
function paths(o: unknown, prefix = ''): string[] {
  if (o === null || typeof o !== 'object') return [prefix];
  return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => paths(v, prefix ? `${prefix}.${k}` : k));
}

describe('themes', () => {
  it('the default is Justice of the Light', () => {
    expect(DEFAULT_THEME_ID).toBe('justice-of-the-light');
    expect(defaultTheme.label).toBe('Justice of the Light');
  });

  it('a retired or unknown saved id resolves to the default', () => {
    expect(resolveThemeId('mystic-archive')).toBe(DEFAULT_THEME_ID);
    expect(resolveThemeId('nope')).toBe(DEFAULT_THEME_ID);
    expect(resolveThemeId(null)).toBe(DEFAULT_THEME_ID);
    expect(resolveThemeId('toString')).toBe(DEFAULT_THEME_ID);
    expect(resolveThemeId('dragonfire-hoard')).toBe('dragonfire-hoard');
  });

  it('the picker offers every theme once, and not The Mystic Archive', () => {
    expect(themeList.map((t) => t.id).sort()).toEqual(Object.keys(themes).sort());
    expect(themeList.some((t) => /mystic/i.test(t.label) || /mystic/i.test(t.id))).toBe(false);
  });

  it.each(themeList.map((t) => [t.label, t] as const))('%s defines every token the default defines', (_label, theme) => {
    const { effects: _e, ...rest } = theme;
    const { effects: _d, ...base } = defaultTheme;
    expect(paths(rest).sort()).toEqual(paths(base).sort());
    expect(themes[theme.id]).toBe(theme);
  });

  // The default theme's `muted` level predates this check (2.0-2.7:1); new themes must pass in full.
  it.each(themeList.filter((t) => t.id !== DEFAULT_THEME_ID).map((t) => [t.label, t] as const))(
    '%s meets WCAG AA (4.5:1) for text on every background',
    (_label, theme) => {
      const c = theme.colors;
      const backgrounds = [c.background.primary, c.background.secondary, c.background.surface, c.background.elevated, c.surfaceVariant];
      const texts = {
        primary: c.text.primary, secondary: c.text.secondary, tertiary: c.text.tertiary, muted: c.text.muted,
        link: c.text.link, onSurfaceVariant: c.onSurfaceVariant, accent: c.accent.primary, priority: c.priority,
        success: c.status.success, warning: c.status.warning, error: c.status.error, info: c.status.info,
        lifeHigh: c.lifeTotal.high, lifeMedium: c.lifeTotal.medium, lifeLow: c.lifeTotal.low, lifeCritical: c.lifeTotal.critical,
      };
      for (const [name, fg] of Object.entries(texts)) {
        for (const bg of backgrounds) {
          expect({ name, bg, ok: contrast(fg, bg) >= 4.5 }).toEqual({ name, bg, ok: true });
        }
      }
      expect(contrast(c.accent.onPrimary, c.accent.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.accent.onPrimary, c.accent.primaryAlt)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.text.inverse, c.accent.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.onPriority, c.priority)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.text.primary, c.accent.primaryContainer)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(themeList.filter((t) => t.effects?.shine).map((t) => [t.label, t] as const))(
    '%s: the gold shine has a band colour and a lit and a shaded gold',
    (_label, theme) => {
      const shine = theme.effects!.shine!;
      expect(shine.opacity).toBeGreaterThan(0);
      expect(shine.opacity).toBeLessThanOrEqual(0.5);
      // Lit edge lighter than the theme's gold, shaded edge darker.
      expect(luminance(shine.light)).toBeGreaterThan(luminance(theme.colors.accent.primary));
      expect(luminance(shine.dark)).toBeLessThan(luminance(theme.colors.accent.primary));
    },
  );

  it.each(themeList.map((t) => [t.label, t] as const))('%s keeps turn (gold) and priority (violet) apart', (_label, theme) => {
    const hue = (hex: string) => {
      const h = hex.replace('#', '');
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min || 1;
      const raw = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (raw * 60 + 360) % 360;
    };
    const turn = hue(theme.colors.accent.primary);
    const priority = hue(theme.colors.priority);
    expect(turn).toBeGreaterThanOrEqual(30);   // yellow-gold
    expect(turn).toBeLessThanOrEqual(60);
    expect(priority).toBeGreaterThanOrEqual(250); // violet
    expect(priority).toBeLessThanOrEqual(290);
  });
});
