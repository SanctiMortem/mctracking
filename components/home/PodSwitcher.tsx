/** Choose whose games Home shows: your own or one pod's. Also the way to a pod's page and My pods. */
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/contexts/ThemeContext';
import type { GroupWithRole } from '@/hooks/useGroups';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

interface PodSwitcherProps {
  visible: boolean;
  selected: 'personal' | string;
  pods: GroupWithRole[];
  onSelect: (context: 'personal' | string) => void;
  onOpenPod: (id: string) => void;
  onOpenPods: () => void;
  onClose: () => void;
}

export function PodSwitcher({ visible, selected, pods, onSelect, onOpenPod, onOpenPods, onClose }: PodSwitcherProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);

  const pick = (then: () => void) => () => {
    onClose();
    then();
  };
  const choice = (id: 'personal' | string, label: string) => (
    <View key={id} style={[styles.option, selected === id && styles.optionOn]}>
      <Pressable
        onPress={pick(() => onSelect(id))}
        style={({ pressed }) => [styles.choose, pressed && { opacity: 0.7 }]}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected === id }}
        accessibilityLabel={label}
      >
        <Ionicons
          name={selected === id ? 'radio-button-on' : 'radio-button-off'}
          size={18}
          color={selected === id ? theme.colors.accent.primary : theme.colors.onSurfaceVariant}
        />
        <Text style={[styles.label, selected === id && styles.labelOn]} numberOfLines={1}>{label}</Text>
      </Pressable>
      {id !== 'personal' ? (
        <Pressable
          onPress={pick(() => onOpenPod(id))}
          style={({ pressed }) => [styles.open, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={t('home.openPodA11y', { name: label })}
        >
          <Text style={styles.openText}>{t('home.openPod')}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.screen, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + spacing[4] }]}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} />
        <View style={styles.sheet}>
          <Text style={styles.title} accessibilityRole="header">{t('home.switcherTitle')}</Text>
          <ScrollView style={styles.list} bounces={false}>
            {choice('personal', t('home.contextPersonal'))}
            {pods.map((p) => choice(p.group.id, p.group.name))}
          </ScrollView>
          <Pressable
            onPress={pick(onOpenPods)}
            style={({ pressed }) => [styles.manage, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={t('home.managePods')}
          >
            <Text style={styles.openText}>{t('home.managePods')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (t: AppTheme) => ({
  screen: { flex: 1, paddingHorizontal: spacing[4] },
  backdrop: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.colors.background.overlay },
  sheet: {
    flexShrink: 1,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center' as const,
    borderRadius: t.radius.xl,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.elevated,
    overflow: 'hidden' as const,
  },
  title: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.bodyMedium,
    paddingHorizontal: spacing[4],
    paddingTop: spacing[4],
    paddingBottom: spacing[2],
  },
  list: { flexGrow: 0, flexShrink: 1 },
  option: { flexDirection: 'row' as const, alignItems: 'center' as const },
  optionOn: { backgroundColor: t.colors.background.surface },
  choose: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    paddingLeft: spacing[4],
    paddingRight: spacing[2],
  },
  label: {
    flexShrink: 1,
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.bodyMedium,
  },
  labelOn: { color: t.colors.accent.primary },
  open: { minHeight: 50, justifyContent: 'center' as const, paddingHorizontal: spacing[4] },
  openText: { color: t.colors.text.link, fontSize: t.typography.size['body-sm'], fontFamily: t.typography.fontFamily.bodyMedium },
  manage: {
    minHeight: 50,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[4],
    borderTopWidth: 1,
    borderTopColor: t.colors.border.default,
  },
});
