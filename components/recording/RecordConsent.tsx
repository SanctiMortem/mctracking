/**
 * M2 — the "Record this match?" popup (R-C4, R-C7; copy: docs/legal/APP_REVIEW_NOTES_1_1_0.md §5).
 *
 * Says what is recorded, where it goes, how long the text stays and who can be quoted, asks the
 * user to tell the table, and has ONE unticked box ("…knows… agrees… 16 or older"). *Start
 * recording* works only once it is ticked. Nobody has to read anything aloud (R-C8 dropped);
 * the suggested words are small and optional.
 *
 * After the tick, the first time only, the one-button microphone pre-screen (§4, R-C3) and the
 * system prompt; Android also asks for notifications (the microphone foreground service shows one).
 * Then `onConsented(consentedAt)`. Used by match setup (the "Record for AI recap" toggle) and by the
 * tracker's header Record button (app/match/[id]/record.tsx).
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { PRIVACY_URL } from '@/services/legal/terms';
import { audioModule } from '@/services/recording/native';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

type Stage = 'consent' | 'mic' | 'working' | 'denied';

export function RecordConsent({
  onConsented,
  onCancel,
  note,
}: {
  onConsented: (consentedAt: number) => void;
  onCancel: () => void;
  /** Optional line above the title (e.g. "confirm again"). */
  note?: string | null;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const [stage, setStage] = useState<Stage>('consent');
  const [ticked, setTicked] = useState(false);
  const [deniedText, setDeniedText] = useState('');
  const [consentedAt, setConsentedAt] = useState(0);

  const askPermissions = useCallback(
    async (at: number) => {
      const audio = audioModule();
      if (!audio) return onCancel();
      setStage('working');
      const mic = await audio.requestRecordingPermissionsAsync();
      if (!mic.granted) {
        setDeniedText(t('recording.micDenied'));
        return setStage('denied');
      }
      if (Platform.OS === 'android') {
        const notif = await audio.requestNotificationPermissionsAsync();
        if (!notif.granted) {
          setDeniedText(t('recording.notifDenied'));
          return setStage('denied');
        }
      }
      onConsented(at);
    },
    [onCancel, onConsented, t],
  );

  const onStart = useCallback(async () => {
    if (!ticked) return;
    const at = Date.now();
    setConsentedAt(at);
    const audio = audioModule();
    if (!audio) return onCancel();
    const current = await audio.getRecordingPermissionsAsync();
    // First time: explain before the system prompt (one button; the system alert can still say no).
    if (!current.granted && current.canAskAgain) setStage('mic');
    else void askPermissions(at);
  }, [ticked, askPermissions, onCancel]);

  return (
    <ScrollView contentContainerStyle={styles.body}>
      {stage === 'consent' && (
        <>
          {note ? <Text style={styles.note}>{note}</Text> : null}
          <Text style={styles.title} accessibilityRole="header">
            {t('recording.consentTitle')}
          </Text>
          <Text style={styles.intro}>{t('recording.consentBody')}</Text>
          <Text style={styles.intro}>
            <Text style={styles.bold}>{t('recording.consentTell')}</Text>
            {t('recording.consentTellWhy')}
          </Text>
          <Pressable
            style={styles.row}
            onPress={() => setTicked((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked }}
          >
            <View style={[styles.box, ticked && styles.boxOn]}>{ticked && <Text style={styles.tick}>✓</Text>}</View>
            <Text style={styles.boxText}>{t('recording.consentBox')}</Text>
          </Pressable>
          <Pressable
            style={[styles.primary, !ticked && styles.disabled]}
            onPress={() => void onStart()}
            disabled={!ticked}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ticked }}
          >
            <Text style={styles.primaryText}>{t('recording.consentStart')}</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={onCancel} accessibilityRole="button">
            <Text style={styles.secondaryText}>{t('recording.consentCancel')}</Text>
          </Pressable>
          <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL)}>
            {t('recording.consentPrivacy')}
          </Text>
          <Text style={styles.small}>
            {t('recording.consentSuggestedLabel')} {t('recording.consentSuggested')}
          </Text>
        </>
      )}

      {stage === 'mic' && (
        <>
          <Text style={styles.title}>{t('recording.micTitle')}</Text>
          <Text style={styles.intro}>{t('recording.micBody')}</Text>
          <Pressable style={styles.primary} onPress={() => void askPermissions(consentedAt)} accessibilityRole="button">
            <Text style={styles.primaryText}>{t('recording.micContinue')}</Text>
          </Pressable>
        </>
      )}

      {stage === 'working' && (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      )}

      {stage === 'denied' && (
        <>
          <Text style={styles.intro}>{deniedText}</Text>
          <Pressable style={styles.secondary} onPress={() => void Linking.openSettings()} accessibilityRole="button">
            <Text style={styles.secondaryText}>{t('settings.title')}</Text>
          </Pressable>
          <Pressable style={styles.primary} onPress={onCancel} accessibilityRole="button">
            <Text style={styles.primaryText}>{t('recording.tellDecline')}</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const createStyles = (t: AppTheme) => ({
  body: { padding: spacing[4], gap: spacing[4] },
  center: { alignItems: 'center' as const, paddingTop: spacing[8] },
  note: { color: t.colors.status.warning, fontSize: t.typography.size['body-md'] },
  title: { color: t.colors.text.primary, fontSize: t.typography.size['heading-lg'], fontWeight: t.typography.weight.bold },
  intro: { color: t.colors.text.secondary, fontSize: t.typography.size['body-lg'], lineHeight: 26 },
  bold: { color: t.colors.text.primary, fontWeight: t.typography.weight.bold },
  row: { flexDirection: 'row' as const, gap: spacing[3], alignItems: 'flex-start' as const },
  box: {
    width: 26,
    height: 26,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: t.colors.border.strong,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginTop: 2,
  },
  boxOn: { backgroundColor: t.colors.status.error, borderColor: t.colors.status.error },
  tick: { color: t.colors.text.primary, fontSize: 16, lineHeight: 18 },
  boxText: { flex: 1, color: t.colors.text.primary, fontSize: t.typography.size['body-lg'], lineHeight: 26 },
  primary: {
    backgroundColor: t.colors.status.error,
    borderRadius: t.radius.lg,
    paddingVertical: spacing[4],
    alignItems: 'center' as const,
  },
  disabled: { opacity: 0.4 },
  primaryText: { color: t.colors.text.primary, fontSize: t.typography.size['body-lg'], fontWeight: t.typography.weight.bold },
  secondary: {
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    paddingVertical: spacing[3],
    alignItems: 'center' as const,
  },
  secondaryText: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'] },
  link: { color: '#4ea1ff', textDecorationLine: 'underline' as const, fontSize: t.typography.size['body-md'], textAlign: 'center' as const },
  small: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'] },
});
