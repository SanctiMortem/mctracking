/**
 * ConfirmPanel — a yes/no question drawn inside a Modal that is already open.
 * Unlike Alert it also works on web, and it never stacks a second native modal.
 */
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

interface ConfirmPanelProps {
  title: string;
  message: string;
  cancelLabel: string;
  confirmLabel: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmPanel({
  title,
  message,
  cancelLabel,
  confirmLabel,
  destructive = false,
  onCancel,
  onConfirm,
}: ConfirmPanelProps) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.fill} accessibilityViewIsModal>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityRole="button" accessibilityLabel={cancelLabel} />
      <View style={styles.card}>
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
        <Text style={styles.message}>{message}</Text>
        <View style={styles.actions}>
          <Pressable style={styles.button} onPress={onCancel} accessibilityRole="button">
            <Text style={styles.cancelText}>{cancelLabel}</Text>
          </Pressable>
          <Pressable
            style={[styles.button, destructive ? styles.destructive : styles.primary]}
            onPress={onConfirm}
            accessibilityRole="button"
          >
            <Text style={destructive ? styles.destructiveText : styles.primaryText}>{confirmLabel}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  fill: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    padding: spacing[6],
  },
  backdrop: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: t.colors.background.overlay,
  },
  card: {
    width: '100%' as const,
    maxWidth: 380,
    padding: spacing[4],
    gap: spacing[3],
    borderRadius: t.radius.xxl,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.elevated,
  },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
  },
  message: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
  },
  actions: { flexDirection: 'row' as const, gap: spacing[3], marginTop: spacing[1] },
  button: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[2],
    borderRadius: t.radius.md,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  primary: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  destructive: { borderColor: t.colors.status.error },
  cancelText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
    textAlign: 'center' as const,
  },
  primaryText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
    textAlign: 'center' as const,
  },
  destructiveText: {
    color: t.colors.status.error,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-md'],
    textAlign: 'center' as const,
  },
});
