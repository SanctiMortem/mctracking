/**
 * M2 — "Before you record — tell your table" (REC-003, R-C3..R-C6; copy from
 * docs/legal/APP_REVIEW_NOTES_1_1_0.md §4–5).
 *
 * Shown full-screen on the tracker phone every time a recording starts (and so again after the app
 * was restarted mid-match, and on a takeover phone). Recording starts only on the deliberate
 * "Everyone at the table agrees" tap; then the screen asks everyone to say yes out loud, so the
 * table's agreement is on the recording (5-second banner, docs/legal/APP_REVIEW_NOTES_1_1_0.md §5).
 *
 * Before the first system microphone prompt a one-button explanation is shown (HIG pre-alert).
 * Android also needs notifications on, because its microphone foreground service shows one.
 * Both keys are tested right before starting; a failing key starts nothing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { getAiKey, testAiKey } from '@/services/labs/aiKeys';
import { readRecordingGate } from '@/services/recording/gate';
import { audioModule } from '@/services/recording/native';
import { startRecording } from '@/services/recording/recorder';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

type Stage = 'tell' | 'mic' | 'working' | 'sayYes' | 'error';

export default function RecordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  const { userId, getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [stage, setStage] = useState<Stage>('tell');
  const [message, setMessage] = useState<string | null>(null);
  const [openSettings, setOpenSettings] = useState(false);

  const close = useCallback(() => {
    if (router.canDismiss()) router.dismiss();
    else router.replace(`/match/${id}/tracker` as never);
  }, [router, id]);

  // "Say yes out loud now" stays 5 seconds, then the tracker comes back (the button skips the wait).
  useEffect(() => {
    if (stage !== 'sayYes') return;
    const timer = setTimeout(close, 5000);
    return () => clearTimeout(timer);
  }, [stage, close]);

  // The gate can close while this screen is open (keys removed elsewhere): leave.
  useEffect(() => {
    readRecordingGate(true).then((g) => {
      if (!g.ok) close();
    });
  }, [close]);

  const fail = (text: string, settings = false) => {
    setMessage(text);
    setOpenSettings(settings);
    setStage('error');
  };

  const begin = useCallback(async () => {
    const audio = audioModule();
    if (!audio || !userId || !id) return close();
    setStage('working');

    const mic = await audio.requestRecordingPermissionsAsync();
    if (!mic.granted) return fail(t('recording.micDenied'), true);
    if (Platform.OS === 'android') {
      // expo-audio's microphone foreground service needs it to keep recording with the screen locked.
      const notif = await audio.requestNotificationPermissionsAsync();
      if (!notif.granted) return fail(t('recording.notifDenied'), true);
    }

    for (const provider of ['deepgram', 'anthropic'] as const) {
      const key = await getAiKey(provider);
      const ok = key ? (await testAiKey(provider, key)).ok : false;
      if (!ok) return fail(t('recording.keysFailed', { provider: provider === 'deepgram' ? 'Deepgram' : 'Claude' }));
    }

    const res = await startRecording({ matchId: id, userId, getToken: () => getTokenRef.current() });
    if (res.ok) return setStage('sayYes');
    fail(
      res.reason === 'server'
        ? t('recording.startFailedServer')
        : res.reason === 'busy'
          ? t('recording.busy')
          : t('recording.startFailedMic'),
    );
  }, [id, userId, close, t]);

  const onAgree = useCallback(async () => {
    const audio = audioModule();
    if (!audio) return close();
    const current = await audio.getRecordingPermissionsAsync();
    // First time: explain before the system prompt (one button; the system alert can still say no).
    if (!current.granted && current.canAskAgain) setStage('mic');
    else void begin();
  }, [begin, close]);

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={[styles.body, { paddingTop: insets.top + spacing[4] }]}>
        {stage === 'tell' && (
          <>
            <Text style={styles.title}>{t('recording.tellTitle')}</Text>
            <Text style={styles.intro}>{t('recording.tellIntro')}</Text>
            <Text style={styles.quote}>{t('recording.tellQuote')}</Text>
            {(['tellRule1', 'tellRule2', 'tellRulePrivacy', 'tellRule3', 'tellRule4'] as const).map((k) =>
              k === 'tellRulePrivacy' ? (
                // R-A8: the notice links the privacy policy.
                <Text
                  key={k}
                  style={[styles.rule, { textDecorationLine: 'underline' }]}
                  onPress={() => void Linking.openURL('https://mctracker-about-agency.vercel.app/privacy')}
                  accessibilityRole="link"
                >
                  • {t(`recording.${k}`)}
                </Text>
              ) : (
                <Text key={k} style={styles.rule}>
                  • {t(`recording.${k}`)}
                </Text>
              ),
            )}
            <Pressable style={styles.primary} onPress={onAgree} accessibilityRole="button">
              <Text style={styles.primaryText}>{t('recording.tellAgree')}</Text>
            </Pressable>
            <Pressable style={styles.secondary} onPress={close} accessibilityRole="button">
              <Text style={styles.secondaryText}>{t('recording.tellDecline')}</Text>
            </Pressable>
          </>
        )}

        {stage === 'mic' && (
          <>
            <Text style={styles.title}>{t('recording.micTitle')}</Text>
            <Text style={styles.intro}>{t('recording.micBody')}</Text>
            <Pressable style={styles.primary} onPress={() => void begin()} accessibilityRole="button">
              <Text style={styles.primaryText}>{t('recording.micContinue')}</Text>
            </Pressable>
          </>
        )}

        {stage === 'working' && (
          <View style={styles.center}>
            <ActivityIndicator />
            <Text style={styles.intro}>{t('recording.checkingKeys')}</Text>
          </View>
        )}

        {stage === 'sayYes' && (
          <>
            <View style={styles.liveDot} />
            <Text style={styles.title}>{t('recording.sayYesTitle')}</Text>
            <Text style={styles.big}>{t('recording.sayYesBody')}</Text>
            <Pressable style={styles.primary} onPress={close} accessibilityRole="button">
              <Text style={styles.primaryText}>{t('recording.sayYesDone')}</Text>
            </Pressable>
          </>
        )}

        {stage === 'error' && (
          <>
            <Text style={styles.intro}>{message}</Text>
            {openSettings && (
              <Pressable style={styles.secondary} onPress={() => void Linking.openSettings()} accessibilityRole="button">
                <Text style={styles.secondaryText}>{t('settings.title')}</Text>
              </Pressable>
            )}
            <Pressable style={styles.primary} onPress={close} accessibilityRole="button">
              <Text style={styles.primaryText}>{t('recording.tellDecline')}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  safe: { flex: 1, backgroundColor: t.colors.background.primary },
  body: { padding: spacing[4], gap: spacing[4] },
  center: { alignItems: 'center' as const, gap: spacing[3], paddingTop: spacing[8] },
  title: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-lg'],
    fontWeight: t.typography.weight.bold,
  },
  intro: { color: t.colors.text.secondary, fontSize: t.typography.size['body-lg'], lineHeight: 26 },
  big: { color: t.colors.text.primary, fontSize: t.typography.size['heading-md'], lineHeight: 32 },
  quote: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-lg'],
    lineHeight: 28,
    borderLeftWidth: 3,
    borderLeftColor: t.colors.accent.primary,
    paddingLeft: spacing[3],
  },
  rule: { color: t.colors.text.secondary, fontSize: t.typography.size['body-md'], lineHeight: 22 },
  primary: {
    marginTop: spacing[2],
    backgroundColor: t.colors.status.error,
    borderRadius: t.radius.lg,
    paddingVertical: spacing[4],
    paddingHorizontal: spacing[4],
    alignItems: 'center' as const,
  },
  primaryText: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.bold,
    textAlign: 'center' as const,
  },
  secondary: {
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    paddingVertical: spacing[3],
    alignItems: 'center' as const,
  },
  secondaryText: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'] },
  liveDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: t.colors.status.error,
  },
});
