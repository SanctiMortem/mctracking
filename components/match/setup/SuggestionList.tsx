/** The list under an active field. Plain rows inside the form's own scroll, so nothing nests or floats. */
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { ManaIdentityRow } from '@/components/ui/ManaSymbol';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export type Suggestion = {
  id: string;
  title: string;
  subtitle?: string;
  /** Short word at the right end: "yours", "new", a pod member's name. */
  tag?: string;
  colors?: string[];
  onPick: () => void;
};

export function SuggestionList({ items, loading, note }: { items: Suggestion[]; loading?: boolean; note?: string }) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  if (items.length === 0 && !loading && !note) return null;
  return (
    <View style={styles.list}>
      {items.map((s, i) => (
        <Pressable
          key={s.id}
          onPress={s.onPick}
          style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && styles.rowPressed]}
          accessibilityRole="button"
          accessibilityLabel={[s.title, s.subtitle, s.tag].filter(Boolean).join(', ')}
        >
          {s.colors ? <ManaIdentityRow colors={s.colors} size="xs" gap={2} /> : null}
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={1}>
              {s.title}
            </Text>
            {s.subtitle ? (
              <Text style={styles.sub} numberOfLines={1}>
                {s.subtitle}
              </Text>
            ) : null}
          </View>
          {s.tag ? (
            <Text style={styles.tag} numberOfLines={1}>
              {s.tag}
            </Text>
          ) : null}
        </Pressable>
      ))}
      {loading ? (
        <View style={[styles.row, items.length > 0 && styles.rowBorder]}>
          <ActivityIndicator size="small" color={theme.colors.accent.primary} />
        </View>
      ) : note ? (
        <Text style={[styles.note, items.length > 0 && styles.rowBorder]}>{note}</Text>
      ) : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  list: {
    marginTop: 6,
    marginLeft: 22,
    backgroundColor: t.colors.background.elevated,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    borderRadius: t.radius.lg,
    overflow: 'hidden' as const,
  },
  row: {
    minHeight: 48,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: 6,
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: t.colors.border.default },
  rowPressed: { backgroundColor: t.colors.background.surface },
  text: { flex: 1, minWidth: 0 },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
  },
  sub: {
    color: t.colors.onSurfaceVariant,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size.caption,
    marginTop: 1,
  },
  tag: {
    maxWidth: '35%' as const,
    color: t.colors.onSurfaceVariant,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size.caption,
  },
  note: {
    padding: spacing[3],
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-sm'],
  },
});
