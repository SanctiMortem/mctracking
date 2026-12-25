/**
 * WinConditionPicker — CMP-009.
 * Reason chips for SCR-009 Close Match. The reason is optional: tapping the
 * chosen chip clears it, and no reason is stored as 'other'.
 *
 * MATCH-006 (EPIC-02)
 */
import { useGoldHalo } from '@/components/ui/GoldFinish';
import { Pressable, Text, View } from 'react-native';

import { useTranslation } from 'react-i18next';

import { spacing } from '@/styles/tokens';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';

interface WinConditionPickerProps {
  selected: string | null;
  onSelect: (value: string | null) => void;
}

// scoop/concede are shown as one.
const REASONS = ['combat_damage', 'commander_damage', 'combo', 'infect', 'mill', 'scoop'] as const;

export function WinConditionPicker({ selected, onSelect }: WinConditionPickerProps) {
  const styles = useThemedStyles(createStyles);
  const halo = useGoldHalo('faint', true); // Labs Gold shine, Feathered: a faint glow when chosen

  const { t } = useTranslation();

  return (
    <View style={styles.grid}>
      {REASONS.map((reason) => {
        const isActive = selected === reason || (reason === 'scoop' && selected === 'concede');
        const label = t(`finish.chip.${reason}`);
        return (
          <Pressable
            key={reason}
            onPress={() => onSelect(isActive ? null : reason)}
            style={[styles.chip, isActive && styles.chipActive, isActive && halo]}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={label}
          >
            <Text style={[styles.label, isActive && styles.labelActive]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
    borderRadius: t.radius.round,
    backgroundColor: t.colors.background.surface,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  chipActive: {
    borderColor: t.colors.accent.primary,
    backgroundColor: t.colors.accent.primary + '1A',
  },
  label: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size['body-md'],
  },
  labelActive: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.bodyMedium,
  },
})
