/**
 * LoadError — "Couldn't load. Check your connection." with a Try again button.
 * Full: fills the space where the data would be. `banner`: one line above data
 * that stays on screen because only the refresh failed.
 */
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function LoadError({ onRetry, banner = false }: { onRetry: () => void; banner?: boolean }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={banner ? styles.banner : styles.full} accessibilityLiveRegion="polite">
      <Text style={[styles.text, banner && styles.bannerText]}>{t('quickFixes.loadError')}</Text>
      <Pressable
        onPress={onRetry}
        style={styles.button}
        accessibilityRole="button"
        accessibilityLabel={t('quickFixes.tryAgain')}
      >
        <Text style={styles.buttonText}>{t('quickFixes.tryAgain')}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  full: {
    flexGrow: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: spacing[4],
    padding: spacing[6],
  },
  banner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    backgroundColor: t.colors.background.elevated,
  },
  text: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-lg'],
    textAlign: 'center' as const,
  },
  bannerText: { flex: 1, fontSize: t.typography.size['body-sm'], textAlign: 'left' as const },
  button: {
    minHeight: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[4],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  buttonText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
  },
});
