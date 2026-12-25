/** Section title with an optional link on the right. Used by Home and the pod page. */
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

interface SectionHeadProps {
  title: string;
  link?: string;
  onLink?: () => void;
}

export function SectionHead({ title, link, onLink }: SectionHeadProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>{title}</Text>
      {link && onLink ? (
        <Pressable
          onPress={onLink}
          style={({ pressed }) => [styles.linkBox, pressed && { opacity: 0.6 }]}
          hitSlop={{ left: 12, right: 12 }}
          accessibilityRole="link"
          accessibilityLabel={link}
        >
          <Text style={styles.link}>{link}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing[3],
    minHeight: 44,
  },
  title: {
    flexShrink: 1,
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.headline,
  },
  linkBox: { minHeight: 44, justifyContent: 'center' as const },
  link: {
    color: t.colors.text.link,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.bodyMedium,
  },
});
