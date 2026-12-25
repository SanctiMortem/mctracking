/**
 * LABS — "Play this deck solo" on the deck screen: opens the virtual table
 * (docs/VIRTUAL_TABLE_PLAN.md, Phase 1). Renders nothing unless the
 * "Virtual table" Labs switch is on for this device. A deck with no card list says so instead.
 */
import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';

import { tw } from '@/components/table/words';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { isVirtualTableEnabled } from '@/services/labs/aiKeys';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function PlaySoloButton({ deckId, playable }: { deckId: string; /** It has a card list (services/playableDeck.ts). */ playable: boolean }) {
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    isVirtualTableEnabled().then((on) => {
      if (!cancelled) setEnabled(on);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!enabled) return null;
  if (!playable) return <Text style={styles.hint} testID="solo-no-list">{tw('pickDeck.thisNoList')}</Text>;

  return (
    <TouchableOpacity
      style={styles.button}
      activeOpacity={0.8}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/table/[deckId]', params: { deckId } } as never)}
    >
      <View style={styles.text}>
        <Text style={styles.title}>✦ Play this deck solo</Text>
        <Text style={styles.hint}>Labs · virtual table: shuffle, draw and play your list by hand</Text>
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
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.accent.primary,
    padding: spacing[4],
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
