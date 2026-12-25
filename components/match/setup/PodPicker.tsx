/** The pod chip in the setup header. It switches the app's active pod, the same one as on Home. */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { useGroupContext } from '@/contexts/GroupContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function PodPicker({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { activeContext, setActiveContext, userGroups } = useGroupContext();
  const [open, setOpen] = useState(false);
  if (userGroups.length === 0) return <View style={styles.spacer} />;

  const options = [
    { id: 'personal', label: t('home.contextPersonal') },
    ...userGroups.map((g) => ({ id: g.group.id, label: g.group.name })),
  ];
  const current = options.find((o) => o.id === activeContext)?.label ?? options[0].label;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        style={styles.touch}
        accessibilityRole="button"
        accessibilityLabel={t('quickSetup.podA11y', { name: current })}
        accessibilityState={{ disabled }}
      >
        <View style={styles.chip}>
          <Text style={styles.chipText} numberOfLines={1}>
            {current}
          </Text>
          <Feather name="chevron-down" size={14} color={theme.colors.text.secondary} />
        </View>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        />
        <View style={styles.center} pointerEvents="box-none">
          <View style={styles.sheet}>
            <Text style={styles.title}>{t('quickSetup.podTitle')}</Text>
            <ScrollView>
              {options.map((o) => {
                const on = o.id === activeContext;
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => {
                      setOpen(false);
                      if (!on) setActiveContext(o.id);
                    }}
                    style={styles.option}
                    accessibilityRole="radio"
                    accessibilityLabel={o.label}
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.optionText, on && styles.optionOn]} numberOfLines={2}>
                      {o.label}
                    </Text>
                    {on ? <Feather name="check" size={18} color={theme.colors.accent.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const createStyles = (t: AppTheme) => ({
  spacer: { width: 44 },
  touch: { minHeight: 44, minWidth: 44, maxWidth: '42%' as const, flexShrink: 1, justifyContent: 'center' as const },
  chip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: t.radius.round,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.surface,
  },
  chipText: {
    flexShrink: 1,
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size.caption,
  },
  backdrop: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: t.colors.background.overlay,
  },
  center: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, padding: spacing[6] },
  sheet: {
    width: '100%' as const,
    maxWidth: 380,
    maxHeight: '70%' as const,
    padding: spacing[4],
    borderRadius: t.radius.xxl,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.elevated,
  },
  title: {
    marginBottom: spacing[2],
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
  },
  option: { minHeight: 48, flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[2] },
  optionText: {
    flex: 1,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
  },
  optionOn: { color: t.colors.accent.primary },
});
