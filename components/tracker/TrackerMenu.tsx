/** TrackerMenu — everything behind ⋯ in the "Centre button" tracker. */
import { Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

interface TrackerMenuProps {
  visible: boolean;
  /** Match clock. */
  time: string;
  onClose: () => void;
  onLog: () => void;
  onLayout: () => void;
  onLeave: () => void;
  onFinish: () => void;
  /** The recording button, when this phone may record. */
  recording?: React.ReactNode;
}

export function TrackerMenu({ visible, time, onClose, onLog, onLayout, onLeave, onFinish, recording }: TrackerMenuProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const item = (label: string, onPress: () => void, look?: 'main') => (
    <Pressable
      onPress={() => {
        onClose();
        onPress();
      }}
      style={({ pressed }) => [styles.item, look === 'main' && styles.itemMain, pressed && styles.pressed]}
      accessibilityRole="button"
    >
      <Text style={[styles.itemText, look === 'main' && styles.itemTextMain]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.close')} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing[4] }]}>
        <View style={styles.head}>
          <Text style={styles.title}>{t('trackerPlus.match')}</Text>
          <Text style={styles.time}>{time}</Text>
        </View>
        {item(t('trackerPlus.finish'), onFinish, 'main')}
        {item(t('tracker.logBtn'), onLog)}
        {item(t('trackerPlus.layoutAndDesign'), onLayout)}
        {recording ? <View style={styles.recording}>{recording}</View> : null}
        {item(t('trackerPlus.leave'), onLeave)}
      </View>
    </Modal>
  );
}

const createStyles = (t: AppTheme) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    padding: spacing[4],
    gap: spacing[2],
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    backgroundColor: t.colors.background.elevated,
  },
  head: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'center' as const, marginBottom: spacing[1] },
  title: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  time: { color: t.colors.text.secondary, fontSize: t.typography.size['body-md'], fontVariant: ['tabular-nums' as const] },
  item: {
    minHeight: 50,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[4],
    borderRadius: 10,
    backgroundColor: t.colors.background.surface,
  },
  itemMain: { backgroundColor: t.colors.accent.primary },
  pressed: { opacity: 0.7 },
  itemText: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], fontWeight: t.typography.weight.medium },
  itemTextMain: { color: t.colors.accent.onPrimary, fontWeight: t.typography.weight.bold },
  recording: { alignItems: 'flex-start' as const },
});
