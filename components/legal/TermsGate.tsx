/**
 * R-K9 — the one-time "Agree and continue" sheet (Terms of Use + Privacy Policy).
 *
 * Mounted once at the app root for signed-in accounts (not guests). Shows when the account has not
 * accepted TERMS_VERSION: new accounts after their first sign-in, existing accounts on the first
 * launch of 1.1.0, everyone again when the version is bumped. The server stores the version and
 * the time (Clerk public metadata). The only ways on are the tap or signing out.
 *
 * If the server cannot answer (offline, or a server older than this build), nothing is shown and
 * the next launch asks again: a phone that cannot reach the server cannot do anything that needs
 * the Terms either. A version accepted on this phone is remembered locally, so the check costs no
 * request on later launches.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import { PRIVACY_URL, TERMS_URL, TERMS_VERSION } from '@/services/legal/terms';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const localKey = (userId: string) => `terms_accepted_${userId.replace(/[^A-Za-z0-9._-]/g, '_')}`;

export function TermsGate({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { userId, getToken, signOut } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!active || !userId) {
      setShow(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        if ((await SecureStore.getItemAsync(localKey(userId))) === TERMS_VERSION) return;
      } catch {
        // no local record
      }
      try {
        const token = await getTokenRef.current();
        const res = await apiFetch<{ needsSheet: boolean }>('/api/legal/terms', 'GET', undefined, token ?? undefined);
        if (cancelled) return;
        if (res.needsSheet) setShow(true);
        else await SecureStore.setItemAsync(localKey(userId), TERMS_VERSION).catch(() => {});
      } catch {
        // Server unreachable or older: ask again next launch.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, userId]);

  const agree = useCallback(async () => {
    if (!userId) return;
    setBusy(true);
    setError(false);
    try {
      const token = await getTokenRef.current();
      await apiFetch('/api/legal/terms', 'POST', { context: 'sheet' }, token ?? undefined);
      await SecureStore.setItemAsync(localKey(userId), TERMS_VERSION).catch(() => {});
      setShow(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [userId]);

  if (!show) return null;
  return (
    <Modal visible animationType="slide" transparent onRequestClose={() => undefined}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">{t('legal.sheetTitle')}</Text>
          <Text style={styles.body}>
            {t('legal.sheetBefore')}
            <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(TERMS_URL)}>
              {t('legal.termsLink')}
            </Text>
            {t('legal.and')}
            <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL)}>
              {t('legal.privacyLink')}
            </Text>
            {t('legal.sheetAfter')}
          </Text>
          {error && <Text style={styles.error}>{t('legal.saveFailed')}</Text>}
          <Pressable style={styles.primary} onPress={agree} disabled={busy} accessibilityRole="button">
            {busy ? <ActivityIndicator /> : <Text style={styles.primaryText}>{t('legal.agreeAndContinue')}</Text>}
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => void signOut()} disabled={busy} accessibilityRole="button">
            <Text style={styles.secondaryText}>{t('legal.signOutInstead')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: AppTheme) => ({
  backdrop: { flex: 1, justifyContent: 'flex-end' as const, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: theme.colors.background.surface,
    padding: spacing[6],
    paddingBottom: spacing[12],
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    gap: spacing[4],
  },
  title: { color: theme.colors.text.primary, fontSize: theme.typography.size['heading-md'], fontFamily: theme.typography.fontFamily.headline },
  body: { color: theme.colors.text.primary, fontSize: theme.typography.size['body-md'], lineHeight: 22 },
  // Blue and underlined, body size (R-K9: conspicuous links).
  link: { color: '#4ea1ff', textDecorationLine: 'underline' as const },
  error: { color: theme.colors.status.error, fontSize: theme.typography.size['body-sm'] },
  primary: { backgroundColor: theme.colors.accent.primary, paddingVertical: spacing[3], borderRadius: theme.radius.md, alignItems: 'center' as const },
  primaryText: { color: theme.colors.accent.onPrimary, fontFamily: theme.typography.fontFamily.bodyMedium, fontSize: theme.typography.size['body-md'] },
  secondary: { alignItems: 'center' as const, paddingVertical: spacing[2] },
  secondaryText: { color: theme.colors.text.secondary, fontSize: theme.typography.size['body-sm'] },
});
