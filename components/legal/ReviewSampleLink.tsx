/**
 * R-P4 fallback: a "Sample AI recap" row in Settings → AI features, shown only when the server
 * says this account is the review account (GET /api/legal/review-sample answers 200). Everyone
 * else gets 404 and sees nothing.
 */
import { useEffect, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function ReviewSampleLink() {
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const { isSignedIn, getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await getTokenRef.current();
        await apiFetch('/api/legal/review-sample', 'GET', undefined, token ?? undefined);
        if (!cancelled) setVisible(true);
      } catch {
        // 404 for every account but the review account.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSignedIn]);

  if (!visible) return null;
  return (
    <TouchableOpacity style={styles.button} onPress={() => router.push('/review-sample' as never)} accessibilityRole="button">
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{t('legal.reviewSampleTitle')}</Text>
        <Text style={styles.hint}>{t('legal.reviewSampleHint')}</Text>
      </View>
      <Text style={styles.title}>›</Text>
    </TouchableOpacity>
  );
}

const createStyles = (theme: AppTheme) => ({
  button: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    marginTop: spacing[3],
    padding: spacing[3],
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.accent.primary,
  },
  title: { color: theme.colors.text.primary, fontSize: theme.typography.size['body-md'], fontFamily: theme.typography.fontFamily.bodyMedium },
  hint: { color: theme.colors.text.secondary, fontSize: theme.typography.size['body-sm'] },
});
