/**
 * R-K9 (3) — "Agree and connect": the sheet shown before a key is saved. An unticked box links the
 * provider's terms and ours, each separately; the button stays disabled until the box is ticked.
 * The parent records the acceptance on the server (POST /api/legal/terms) and then saves the key.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AiProvider } from '@/services/labs/aiKeys';
import { PROVIDER_TERMS_URLS, TERMS_URL } from '@/services/legal/terms';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function ConnectKeySheet({
  provider,
  visible,
  busy,
  error,
  onAgree,
  onCancel,
}: {
  provider: AiProvider;
  visible: boolean;
  busy: boolean;
  error: string | null;
  onAgree: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const [ticked, setTicked] = useState(false);
  useEffect(() => {
    if (visible) setTicked(false);
  }, [visible]);

  const providerTerms = provider === 'anthropic' ? t('legal.anthropicTerms') : t('legal.deepgramTerms');
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          <Pressable
            style={styles.row}
            onPress={() => setTicked((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked }}
          >
            <View style={[styles.box, ticked && styles.boxOn]}>{ticked && <Text style={styles.tick}>✓</Text>}</View>
            <Text style={styles.body}>
              {t('legal.connectBefore')}
              <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(PROVIDER_TERMS_URLS[provider])}>
                {providerTerms}
              </Text>
              {t('legal.and')}
              <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(TERMS_URL)}>
                {t('legal.ourTerms')}
              </Text>
              {t('legal.connectAfter')}
            </Text>
          </Pressable>
          {error && <Text style={styles.error}>{error}</Text>}
          <Pressable
            style={[styles.primary, (!ticked || busy) && styles.disabled]}
            onPress={onAgree}
            disabled={!ticked || busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ticked || busy }}
          >
            {busy ? <ActivityIndicator /> : <Text style={styles.primaryText}>{t('legal.agreeAndConnect')}</Text>}
          </Pressable>
          <Pressable style={styles.secondary} onPress={onCancel} disabled={busy} accessibilityRole="button">
            <Text style={styles.secondaryText}>{t('common.cancel')}</Text>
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
  row: { flexDirection: 'row' as const, gap: spacing[3], alignItems: 'flex-start' as const },
  box: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: theme.colors.border.strong,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginTop: 2,
  },
  boxOn: { backgroundColor: theme.colors.accent.primary, borderColor: theme.colors.accent.primary },
  tick: { color: theme.colors.accent.onPrimary, fontSize: 16, lineHeight: 18 },
  body: { flex: 1, color: theme.colors.text.primary, fontSize: theme.typography.size['body-md'], lineHeight: 22 },
  link: { color: '#4ea1ff', textDecorationLine: 'underline' as const },
  error: { color: theme.colors.status.error, fontSize: theme.typography.size['body-sm'] },
  primary: { backgroundColor: theme.colors.accent.primary, paddingVertical: spacing[3], borderRadius: theme.radius.md, alignItems: 'center' as const },
  disabled: { opacity: 0.4 },
  primaryText: { color: theme.colors.accent.onPrimary, fontFamily: theme.typography.fontFamily.bodyMedium, fontSize: theme.typography.size['body-md'] },
  secondary: { alignItems: 'center' as const, paddingVertical: spacing[2] },
  secondaryText: { color: theme.colors.text.secondary, fontSize: theme.typography.size['body-sm'] },
});
