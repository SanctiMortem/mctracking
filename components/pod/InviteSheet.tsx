/** A pod's invite code, to read out or share. Opened from My pods and from the pod page (owner only). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Share, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/contexts/ThemeContext';
import type { InviteData } from '@/hooks/useGroups';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

export type InvitePod = { id: string; name: string };

interface InviteSheetProps {
  /** Open while set. */
  pod: InvitePod | null;
  getInvite: (groupId: string) => Promise<InviteData>;
  onClose: () => void;
}

export function InviteSheet({ pod, getInvite, onClose }: InviteSheetProps) {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [invite, setInvite] = useState<InviteData | null>(null);
  const [failed, setFailed] = useState(false);
  const podId = pod?.id ?? null;
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    setInvite(null);
    setFailed(false);
    if (!podId) return;
    try {
      const data = await getInvite(podId);
      if (loadId.current === id) setInvite(data);
    } catch {
      if (loadId.current === id) setFailed(true);
    }
  }, [podId, getInvite]);
  useEffect(() => {
    void load();
    return () => { loadId.current++; };
  }, [load]);

  const share = async () => {
    if (!invite || !pod) return;
    try {
      await Share.share({
        message: t('groups.shareMessage', { code: invite.invite_code }),
        title: t('groups.shareTitle', { name: pod.name }),
      });
    } catch {
      // Share sheet closed: nothing to do.
    }
  };

  return (
    <Modal visible={!!pod} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.title} accessibilityRole="header">{t('groups.inviteTo', { name: pod?.name ?? '' })}</Text>
        {invite ? (
          <>
            <Text style={styles.label}>{t('groups.inviteCode')}</Text>
            <View style={styles.codeBox}>
              <Text style={styles.code} selectable>{invite.invite_code}</Text>
            </View>
            <Text style={styles.expiry}>
              {t('groups.inviteExpires', { date: new Date(invite.invite_expires_at).toLocaleDateString(i18n.language) })}
            </Text>
            <Pressable style={[styles.button, styles.primary]} onPress={share} accessibilityRole="button">
              <Text style={styles.primaryText}>{t('groups.shareInvite')}</Text>
            </Pressable>
          </>
        ) : failed ? (
          <>
            <Text style={styles.expiry}>{t('groups.inviteGetError')}</Text>
            <Pressable style={styles.button} onPress={load} accessibilityRole="button">
              <Text style={styles.buttonText}>{t('common.retry')}</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={theme.colors.accent.primary} size="large" style={styles.waiting} />
        )}
        <Pressable style={styles.button} onPress={onClose} accessibilityRole="button">
          <Text style={styles.buttonText}>{t('common.close')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const createStyles = (t: AppTheme) => ({
  backdrop: { flex: 1, backgroundColor: t.colors.background.overlay },
  sheet: {
    backgroundColor: t.colors.background.elevated,
    borderTopLeftRadius: t.radius.xxl,
    borderTopRightRadius: t.radius.xxl,
    padding: spacing[6],
    paddingBottom: spacing[8],
    gap: spacing[3],
  },
  handle: { width: 40, height: 4, borderRadius: t.radius.round, backgroundColor: t.colors.border.strong, alignSelf: 'center' as const },
  title: { color: t.colors.text.primary, fontSize: t.typography.size['heading-md'], fontFamily: t.typography.fontFamily.headline },
  label: { color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'], fontFamily: t.typography.fontFamily.bodyMedium },
  codeBox: {
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    padding: spacing[4],
    alignItems: 'center' as const,
  },
  code: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-md'],
    fontFamily: t.typography.fontFamily.bodyMedium,
    letterSpacing: 2,
  },
  expiry: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
    textAlign: 'center' as const,
  },
  waiting: { paddingVertical: spacing[8] },
  button: {
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  buttonText: { color: t.colors.text.secondary, fontSize: t.typography.size['body-md'], fontFamily: t.typography.fontFamily.bodyMedium },
  primary: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  primaryText: { color: t.colors.accent.onPrimary, fontSize: t.typography.size['body-md'], fontFamily: t.typography.fontFamily.headline },
});
