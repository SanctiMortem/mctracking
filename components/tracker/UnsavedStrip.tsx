/** Shown while changes made here have not reached the server: nothing is lost, keep playing. */
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function UnsavedStrip({ count }: { count: number }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  if (count === 0) return null;
  return (
    <View style={styles.strip} accessibilityLiveRegion="polite">
      <Text style={styles.count}>⟳ {t('trackerPlus.unsaved', { count })}</Text>
      <Text style={styles.text}>{t('trackerPlus.unsavedHint')}</Text>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  strip: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    columnGap: spacing[2],
    paddingVertical: spacing[1],
    paddingHorizontal: spacing[3],
    backgroundColor: t.colors.status.warning + '26',
  },
  count: { color: t.colors.status.warning, fontSize: t.typography.size.caption, fontWeight: t.typography.weight.semibold },
  text: { color: t.colors.text.secondary, fontSize: t.typography.size.caption },
});
