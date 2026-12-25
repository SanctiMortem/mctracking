/** Starting life: the usual totals, and a field for any other number. */
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const COMMON = [20, 25, 30, 40];

export function LifePicker({ value, onChange }: { value: number; onChange: (life: number) => void }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const common = COMMON.includes(value);
  const [typed, setTyped] = useState(common ? '' : String(value));
  // Follows a value set from outside (the account's default, a rematch), not what is being typed.
  useEffect(() => {
    setTyped((prev) => (common ? '' : Number(prev) === value ? prev : String(value)));
  }, [common, value]);

  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t('match.startingLifeSection')}>
      {COMMON.map((life) => {
        const selected = life === value;
        return (
          <Pressable
            key={life}
            onPress={() => onChange(life)}
            style={[styles.chip, selected && styles.chipOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={t('match.lifeOption', { life })}
          >
            <Text style={[styles.text, selected && styles.textOn]}>{life}</Text>
          </Pressable>
        );
      })}
      <TextInput
        value={typed}
        onChangeText={(text) => {
          const digits = text.replace(/\D/g, '').slice(0, 3);
          setTyped(digits);
          if (Number(digits) > 0) onChange(Number(digits));
        }}
        // Left empty or at 0: back to the number in force.
        onBlur={() => setTyped(common ? '' : String(value))}
        keyboardType="number-pad"
        placeholder={t('match.lifeOther')}
        placeholderTextColor={theme.colors.text.tertiary}
        style={[styles.chip, styles.text, styles.field, !common && styles.fieldOn]}
        accessibilityLabel={t('match.lifeOtherLabel')}
        maxFontSizeMultiplier={1.2}
      />
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  row: { flexDirection: 'row' as const, gap: spacing[2] },
  chip: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.surface,
  },
  chipOn: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  text: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
  },
  textOn: { color: t.colors.accent.onPrimary },
  field: { flex: 1.35, textAlign: 'center' as const, paddingHorizontal: 4, paddingVertical: 0 },
  fieldOn: { borderColor: t.colors.accent.primary, borderWidth: 2 },
});
