/**
 * useThemedStyles — compute StyleSheet from active theme.
 *
 * Usage:
 *   const styles = useThemedStyles((t) => ({
 *     container: { backgroundColor: t.colors.background.primary },
 *   }));
 */
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';

import { useTheme } from '@/contexts/ThemeContext';
import type { AppTheme } from '@/styles/themes/types';

/**
 * One stylesheet per theme and factory, shared by every copy of a component on the screen: a table shows the same
 * small pieces a hundred times, and each used to build the whole stylesheet of its file for itself.
 */
const made = new WeakMap<AppTheme, WeakMap<object, unknown>>();

function stylesOf(factory: (theme: AppTheme) => Record<string, any>, theme: AppTheme): unknown {
  let ofTheme = made.get(theme);
  if (!ofTheme) made.set(theme, (ofTheme = new WeakMap()));
  let styles = ofTheme.get(factory);
  if (!styles) ofTheme.set(factory, (styles = StyleSheet.create(factory(theme) as any)));
  return styles;
}

export function useThemedStyles<T extends Record<string, any>>(
  factory: (theme: AppTheme) => T,
): { [K in keyof T]: any } {
  const { theme } = useTheme();
  return useMemo(
    () => stylesOf(factory, theme) as { [K in keyof T]: any },
    [theme], // eslint-disable-line react-hooks/exhaustive-deps
  );
}
