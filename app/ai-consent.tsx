/**
 * AI features consent (build 1.1.0). Opened only by services/aiConsent.ts `ensureAiConsent`.
 * Copy: docs/legal/APP_REVIEW_NOTES_1_1_0.md §3 (revision of 2026-12-11: no age line, the transcript
 * kept at most 10 days, short quotes disclosed). Back ≠ yes: leaving the screen without the
 * "Turn on AI features" tap answers no.
 */
import { useCallback, useEffect, useRef } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { answerAiConsent } from '@/services/aiConsent';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const PRIVACY_URL = 'https://mctracker-about-agency.vercel.app/privacy';
// public/terms.html, served at /terms: drafted in docs/legal/TERMS_DRAFT.md, not published yet.
const TERMS_URL = 'https://mctracker-about-agency.vercel.app/terms';

export default function AiConsentScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  const answered = useRef(false);

  const close = useCallback(
    (yes: boolean) => {
      if (!answered.current) {
        answered.current = true;
        answerAiConsent(yes);
      }
      if (router.canDismiss()) router.dismiss();
      else router.back();
    },
    [router],
  );

  // Swipe down, hardware back or any other way out: no.
  useEffect(() => () => {
    if (!answered.current) answerAiConsent(false);
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing[4] }]}>
        <Text style={styles.title} accessibilityRole="header">{t('aiConsent.title')}</Text>
        <Text style={styles.body}>{t('aiConsent.intro')}</Text>
        <View style={styles.list}>
          <Text style={styles.body}>{'• '}{t('aiConsent.anthropic')}</Text>
          <Text style={styles.body}>{'• '}{t('aiConsent.deepgram')}</Text>
        </View>
        <Text style={styles.body}>{t('aiConsent.keys')}</Text>
        <Text style={styles.body}>
          <Text style={styles.strong}>{t('aiConsent.never')}</Text> {t('aiConsent.neverAudio')}
        </Text>
        <Text style={[styles.body, styles.strong]}>{t('aiConsent.keepTitle')}</Text>
        <View style={styles.list}>
          <Text style={styles.body}>{'\u2022 '}{t('aiConsent.keepTranscript')}</Text>
          <Text style={styles.body}>{'\u2022 '}{t('aiConsent.keepRecap')}</Text>
        </View>
        <Text style={styles.body}>{t('aiConsent.providerTerms')}</Text>
        <Text style={styles.body}>{t('aiConsent.offAnyTime')}</Text>

        <Pressable
          testID="ai-consent-accept"
          accessibilityRole="button"
          style={styles.primary}
          onPress={() => close(true)}
        >
          <Text style={styles.primaryText}>{t('aiConsent.accept')}</Text>
        </Pressable>
        <Pressable
          testID="ai-consent-decline"
          accessibilityRole="button"
          style={styles.secondary}
          onPress={() => close(false)}
        >
          <Text style={styles.secondaryText}>{t('aiConsent.decline')}</Text>
        </Pressable>
        <View style={styles.links}>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(PRIVACY_URL)} hitSlop={8}>
            <Text style={styles.link}>{t('aiConsent.privacy')}</Text>
          </Pressable>
          <Text style={styles.link}>{'\u00b7'}</Text>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(TERMS_URL)} hitSlop={8}>
            <Text style={styles.link}>{t('aiConsent.terms')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  safe: { flex: 1, backgroundColor: t.colors.background.primary },
  content: { padding: spacing[6], gap: spacing[4] },
  title: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.bold,
  },
  body: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], lineHeight: 22 },
  strong: { fontWeight: t.typography.weight.semibold },
  list: { gap: spacing[2], paddingLeft: spacing[2] },
  primary: {
    marginTop: spacing[2],
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.lg,
    paddingVertical: spacing[4],
    alignItems: 'center' as const,
  },
  primaryText: {
    color: t.colors.accent.onPrimary,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  secondary: {
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    paddingVertical: spacing[4],
    alignItems: 'center' as const,
  },
  secondaryText: { color: t.colors.text.primary, fontSize: t.typography.size['body-lg'] },
  links: { flexDirection: 'row' as const, justifyContent: 'center' as const, gap: spacing[2] },
  link: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'], textAlign: 'center' as const, textDecorationLine: 'underline' as const },
});
