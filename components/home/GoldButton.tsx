/** The one filled gold button of a screen, with the theme's gold finish. */
import { Pressable, Text } from 'react-native';

import { GoldFill, useGoldGlow } from '@/components/ui/GoldFinish';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

interface GoldButtonProps {
  label: string;
  onPress: () => void;
  /** Taller, for a button that stands alone on the page. */
  big?: boolean;
}

export function GoldButton({ label, onPress, big }: GoldButtonProps) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const glow = useGoldGlow();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.button, big && styles.big, glow, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[styles.text, big && styles.textBig]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
      <GoldFill borderRadius={theme.radius.md} />
    </Pressable>
  );
}

const createStyles = (t: AppTheme) => ({
  button: {
    minHeight: 46,
    borderRadius: t.radius.md,
    backgroundColor: t.colors.accent.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[4],
  },
  big: { minHeight: 54 },
  text: {
    color: t.colors.accent.onPrimary,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.headline,
  },
  textBig: { fontSize: t.typography.size['body-lg'], fontFamily: t.typography.fontFamily.display },
});
