/**
 * M2 — start recording a match (REC-003, R-C3..R-C7; copy: docs/legal/APP_REVIEW_NOTES_1_1_0.md §4–5).
 *
 * Opened by the tracker's header Record button (recording after the match began, on a takeover
 * phone, or after the app restarted mid-match: R-C5), and right after match setup when the
 * "Record for AI recap" toggle was confirmed there (`?consentedAt=` — the box was ticked in setup,
 * so the popup is not shown twice unless that tick is older than CONSENT_MAX_AGE_MS).
 *
 * The "Record this match?" popup (components/recording/RecordConsent) → both keys tested → the
 * recorder starts → back to the tracker, which shows the 5-second notice (R-A8). Nobody has to read
 * anything aloud (R-C8 dropped). A failing key starts nothing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { RecordConsent } from '@/components/recording/RecordConsent';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { getAiKey, testAiKey } from '@/services/labs/aiKeys';
import { readRecordingGate } from '@/services/recording/gate';
import { startRecording } from '@/services/recording/recorder';
import { consentStillFresh } from '@/services/recording/rules';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

type Stage = 'consent' | 'working' | 'error';

export default function RecordScreen() {
  const { id, consentedAt: consentedParam } = useLocalSearchParams<{ id: string; consentedAt?: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  const { userId, getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const fromSetup = consentedParam ? Number(consentedParam) : null;
  const fresh = consentStillFresh(fromSetup);
  const [stage, setStage] = useState<Stage>(fresh ? 'working' : 'consent');
  const [message, setMessage] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);

  const close = useCallback(() => {
    if (router.canDismiss()) router.dismiss();
    else router.replace(`/match/${id}/tracker` as never);
  }, [router, id]);

  // The gate can close while this screen is open (keys removed elsewhere): leave.
  useEffect(() => {
    readRecordingGate(true).then((g) => {
      if (!g.ok) close();
    });
  }, [close]);

  const start = useCallback(
    async (consentedAt: number) => {
      if (!userId || !id) return close();
      setStage('working');
      for (const provider of ['deepgram', 'anthropic'] as const) {
        const key = await getAiKey(provider);
        const ok = key ? (await testAiKey(provider, key)).ok : false;
        if (!ok) {
          setMessage(t('recording.keysFailed', { provider: provider === 'deepgram' ? 'Deepgram' : 'Claude' }));
          return setStage('error');
        }
      }
      const res = await startRecording({ matchId: id, userId, getToken: () => getTokenRef.current(), consentedAt });
      if (res.ok) return close();
      setMessage(
        res.reason === 'server'
          ? t('recording.startFailedServer')
          : res.reason === 'busy'
            ? t('recording.busy')
            : t('recording.startFailedMic'),
      );
      // The technical reason, small, so a failure on a real phone can be reported and diagnosed.
      setDetail(res.reason === 'busy' ? null : [res.step, res.detail].filter(Boolean).join(': ') || null);
      setStage('error');
    },
    [id, userId, close, t],
  );

  // Confirmed in match setup a moment ago: start straight away (permissions were asked there).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!fresh || autoStarted.current || fromSetup === null) return;
    autoStarted.current = true;
    void start(fromSetup);
  }, [fresh, fromSetup, start]);

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <View style={[styles.fill, { paddingTop: insets.top + spacing[2] }]}>
        {stage === 'consent' && (
          <RecordConsent
            onConsented={(at) => void start(at)}
            onCancel={close}
            note={fromSetup !== null ? t('recording.setupConsentExpired') : null}
          />
        )}
        {stage === 'working' && (
          <View style={styles.center}>
            <ActivityIndicator />
            <Text style={styles.intro}>{t('recording.checkingKeys')}</Text>
          </View>
        )}
        {stage === 'error' && (
          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.intro}>{message}</Text>
            {detail ? (
              <Text style={styles.detail} selectable>
                {detail}
              </Text>
            ) : null}
            <Pressable style={styles.primary} onPress={close} accessibilityRole="button">
              <Text style={styles.primaryText}>{t('recording.tellDecline')}</Text>
            </Pressable>
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  safe: { flex: 1, backgroundColor: t.colors.background.primary },
  fill: { flex: 1 },
  body: { padding: spacing[4], gap: spacing[4] },
  center: { alignItems: 'center' as const, gap: spacing[3], paddingTop: spacing[8] },
  intro: { color: t.colors.text.secondary, fontSize: t.typography.size['body-lg'], lineHeight: 26 },
  detail: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'] },
  primary: {
    backgroundColor: t.colors.status.error,
    borderRadius: t.radius.lg,
    paddingVertical: spacing[4],
    alignItems: 'center' as const,
  },
  primaryText: { color: t.colors.text.primary, fontSize: t.typography.size['body-lg'], fontWeight: t.typography.weight.bold },
});
