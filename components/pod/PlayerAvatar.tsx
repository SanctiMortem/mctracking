/** A player's initial in a soft gold circle. Decorative: the name is always written beside it. */
import { Text, View } from 'react-native';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';

export function PlayerAvatar({ name, size = 44 }: { name: string; size?: number }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.circle, { width: size, height: size }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Text style={[styles.letter, { fontSize: size * 0.42 }]} allowFontScaling={false}>
        {(name.trim().charAt(0) || '?').toUpperCase()}
      </Text>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  circle: {
    borderRadius: t.radius.round,
    backgroundColor: t.colors.accent.primary + '2e',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexShrink: 0,
  },
  letter: { color: t.colors.accent.primary, fontFamily: t.typography.fontFamily.headline },
});
