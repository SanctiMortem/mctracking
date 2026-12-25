/**
 * PadShell — the sheet of the tracker's number pads: turned toward the player
 * using it and scaled to fit, so it reads right from any seat.
 */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const PAD_W = 336;

interface PadShellProps {
  rotation: number;
  bounds: { w: number; h: number };
  title: string;
  /** Right of the title: "40 → 27". */
  summary?: React.ReactNode;
  onCancel: () => void;
  children: React.ReactNode;
}

export function PadShell({ rotation: degrees, bounds, title, summary, onCancel, children }: PadShellProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createPadStyles);
  const [height, setHeight] = useState(300);
  const rotation = ((Math.round(degrees / 90) * 90) % 360 + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;
  const scale = Math.min(
    1,
    (bounds.w - 16) / (sideways ? height : PAD_W),
    (bounds.h - 16) / (sideways ? PAD_W : height),
  );
  return (
    <View style={styles.root}>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel={t('common.cancel')} />
      <View
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        style={[styles.pad, { transform: [{ rotate: `${rotation}deg` }, { scale }] }]}
      >
        <View style={styles.head}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          {summary}
          <Pressable onPress={onCancel} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>
        {children}
      </View>
    </View>
  );
}

export const createPadStyles = (t: AppTheme) => ({
  root: {
    position: 'absolute' as const,
    top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  backdrop: {
    position: 'absolute' as const,
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  pad: {
    width: PAD_W,
    padding: spacing[4],
    gap: spacing[3],
    borderRadius: 14,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '88',
    backgroundColor: t.colors.background.elevated,
  },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[2] },
  title: {
    flex: 1,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },
  life: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
    fontVariant: ['tabular-nums' as const],
  },
  lifeAfter: { color: t.colors.accent.primary, fontWeight: t.typography.weight.bold },
  lethal: { color: t.colors.status.error },
  close: { width: 28, height: 28, alignItems: 'center' as const, justifyContent: 'center' as const },
  closeText: { color: t.colors.text.secondary, fontSize: t.typography.size['body-lg'] },
  keys: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  key: {
    width: 55,
    height: 48,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: t.colors.background.secondary,
  },
  keyOn: { backgroundColor: t.colors.accent.primary },
  keyText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  keyWide: { width: 116 },
  keyTextOn: { color: t.colors.accent.onPrimary },
  typed: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const },
  typedText: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.bold,
  },
  back: { width: 44, height: 36, alignItems: 'center' as const, justifyContent: 'center' as const },
  with: {
    minHeight: 44,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  withOn: { borderColor: t.colors.accent.primary, backgroundColor: t.colors.accent.primary + '1a' },
  withText: { flexShrink: 1, color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'] },
  withTextOn: { color: t.colors.text.primary },
  withTotal: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontVariant: ['tabular-nums' as const],
  },
  go: {
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: 8,
    backgroundColor: t.colors.accent.primary,
  },
  goOff: { opacity: 0.45 },
  goText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.bold,
  },
});
