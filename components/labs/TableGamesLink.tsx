/**
 * LABS — "Table games" link under the Virtual table switch (Phase 2 of
 * docs/VIRTUAL_TABLE_PLAN.md): play your pod remotely, one phone per seat.
 */
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function TableGamesLink() {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity
      style={styles.button}
      activeOpacity={0.8}
      accessibilityRole="button"
      onPress={() => router.push('/table/games' as never)}
    >
      <View style={styles.text}>
        <Text style={styles.title}>✦ Table games</Text>
        <Text style={styles.hint}>Play with your pod remotely: 2–4 players, each on their own phone. Hands stay hidden.</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </TouchableOpacity>
  );
}

const createStyles = (t: AppTheme) => ({
  button: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    marginTop: spacing[3],
    borderTopWidth: 1,
    borderTopColor: t.colors.border.strong,
    paddingTop: spacing[3],
  },
  text: { flex: 1, gap: 2 },
  title: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },
  hint: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  chevron: { color: t.colors.accent.primary, fontSize: t.typography.size['heading-md'] },
});
