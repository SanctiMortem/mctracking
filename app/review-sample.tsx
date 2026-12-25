/**
 * R-P4 fallback — the App Review sample recap (fixed text about made-up players, no AI call, no
 * keys). Reached only from Settings when the server lists this account in REVIEW_USER_IDS.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text } from 'react-native';
import { Stack } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { NarrationRecap, type NarrationReview } from '@/components/labs/MatchNarration';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import type { Narration } from '@/services/narration';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const noop = () => {};
const READ_ONLY: NarrationReview = {
  busy: false,
  error: null,
  flag: noop,
  unflagMine: noop,
  setApproved: noop,
  publish: noop,
  roast: noop,
  checkRules: noop,
  deleteRoast: noop,
  report: noop,
  correct: noop,
  undoCorrection: noop,
  rewrite: noop,
  understand: async () => ({ error: '' }),
  acceptTell: async () => ({ error: '' }),
  understandDebate: async () => ({ error: '' }),
  acceptDebate: async () => ({ error: '' }),
  derive: noop,
  notice: null,
};

export default function ReviewSampleScreen() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [narration, setNarration] = useState<Narration | null>(null);
  const [failed, setFailed] = useState(false);
  const lang = i18n.language?.startsWith('es') ? 'es' : 'en';

  useEffect(() => {
    void (async () => {
      try {
        const token = await getTokenRef.current();
        const res = await apiFetch<{ data: Narration }>(`/api/legal/review-sample?lang=${lang}`, 'GET', undefined, token ?? undefined);
        setNarration(res.data);
      } catch {
        setFailed(true);
      }
    })();
  }, [lang]);

  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Stack.Screen options={{ title: t('legal.reviewSampleTitle') }} />
      <Text style={styles.note}>{t('legal.reviewSampleNote')}</Text>
      {failed ? (
        <Text style={styles.note}>{t('legal.reviewSampleUnavailable')}</Text>
      ) : narration ? (
        <NarrationRecap narration={narration} review={READ_ONLY} log={[]} />
      ) : (
        <ActivityIndicator />
      )}
    </ScrollView>
  );
}

const createStyles = (theme: AppTheme) => ({
  body: { padding: spacing[4], gap: spacing[4], backgroundColor: theme.colors.background.primary, flexGrow: 1 },
  note: { color: theme.colors.text.secondary, fontSize: theme.typography.size['body-sm'] },
});
