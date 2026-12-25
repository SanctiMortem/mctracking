/** On a guest's page: hand the seat, with all its games, to the person it stands for (services/seatClaims.ts). */
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Share, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/contexts/ThemeContext';
import { useSeatClaims } from '@/hooks/useSeatClaims';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

type SeatCode = { code: string; expires_at: string };

export function GiveSeat({ playerId, name }: { playerId: string; name: string }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { getToken } = useAuth();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [seat, setSeat] = useState<SeatCode | null>(null);
  const [failed, setFailed] = useState<'retry' | 'unavailable' | null>(null);
  const enabled = useSeatClaims();

  const load = async () => {
    setOpen(true);
    setSeat(null);
    setFailed(null);
    try {
      const token = await getToken();
      const res = await apiFetch<{ success: true; data: SeatCode }>(
        `/api/players/${playerId}/claim-code`, 'POST', {}, token ?? undefined,
      );
      setSeat(res.data);
    } catch (e) {
      setFailed((e as { code?: string }).code === 'UNAVAILABLE' ? 'unavailable' : 'retry');
    }
  };
  const share = async () => {
    if (!seat) return;
    try {
      await Share.share({ message: t('seat.shareMessage', { name, code: seat.code }) });
    } catch {
      // Share sheet closed: nothing to do.
    }
  };

  if (!enabled) return null;

  return (
    <>
      <Pressable onPress={load} style={styles.card} accessibilityRole="button">
        <View style={styles.cardText}>
          <Text style={styles.cardTitle}>{t('seat.giveTitle', { name })}</Text>
          <Text style={styles.body}>{t('seat.giveHint')}</Text>
        </View>
        <Text style={styles.cardTitle}>›</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel={t('common.close')} />
        <View style={styles.sheet}>
          <Text style={styles.title} accessibilityRole="header">{t('seat.sheetTitle', { name })}</Text>
          <Text style={styles.body}>{t('seat.sheetBody', { name })}</Text>
          {seat ? (
            <>
              <Text style={styles.code} selectable>{seat.code}</Text>
              <Text style={styles.body}>
                {t('seat.expires', { date: new Date(seat.expires_at).toLocaleDateString() })}
              </Text>
              <Pressable style={[styles.button, styles.primary]} onPress={share} accessibilityRole="button">
                <Text style={styles.primaryText}>{t('seat.send')}</Text>
              </Pressable>
            </>
          ) : failed === 'unavailable' ? (
            <Text style={styles.body}>{t('seat.errors.UNAVAILABLE')}</Text>
          ) : failed ? (
            <Pressable style={styles.button} onPress={load} accessibilityRole="button">
              <Text style={styles.buttonText}>{t('seat.codeError')}</Text>
            </Pressable>
          ) : (
            <ActivityIndicator color={theme.colors.accent.primary} size="large" style={styles.waiting} />
          )}
          <Pressable style={styles.button} onPress={() => setOpen(false)} accessibilityRole="button">
            <Text style={styles.buttonText}>{t('common.close')}</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const createStyles = (t: AppTheme) => ({
  card: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    marginBottom: spacing[6],
    padding: spacing[4],
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.surface,
  },
  cardText: { flex: 1, gap: 2 },
  cardTitle: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
  },
  body: { color: t.colors.text.secondary, fontFamily: t.typography.fontFamily.body, fontSize: t.typography.size['body-sm'] },
  backdrop: { flex: 1, backgroundColor: t.colors.background.overlay },
  sheet: {
    padding: spacing[6],
    paddingBottom: spacing[8],
    gap: spacing[3],
    borderTopLeftRadius: t.radius.xxl,
    borderTopRightRadius: t.radius.xxl,
    backgroundColor: t.colors.background.elevated,
  },
  title: { color: t.colors.text.primary, fontFamily: t.typography.fontFamily.headline, fontSize: t.typography.size['heading-md'] },
  code: {
    padding: spacing[4],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    backgroundColor: t.colors.background.surface,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
    textAlign: 'center' as const,
  },
  waiting: { paddingVertical: spacing[6] },
  button: {
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  buttonText: { color: t.colors.text.secondary, fontFamily: t.typography.fontFamily.bodyMedium, fontSize: t.typography.size['body-md'] },
  primary: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  primaryText: { color: t.colors.accent.onPrimary, fontFamily: t.typography.fontFamily.headline, fontSize: t.typography.size['body-md'] },
});
