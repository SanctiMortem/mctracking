/** One plain text field of a seat: a small label on top, the text under it, the whole box tappable. */
import { forwardRef, type ReactNode } from 'react';
import { Text, TextInput, type TextInputProps, View } from 'react-native';

import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

interface SeatFieldProps extends Pick<
  TextInputProps,
  'value' | 'onChangeText' | 'onFocus' | 'onBlur' | 'onSubmitEditing' | 'placeholder' | 'editable'
> {
  label: string;
  accessibilityLabel: string;
  focused: boolean;
  /** Drawn at the right end of the label line (mana symbols). */
  right?: ReactNode;
  flex: number;
}

export const SeatField = forwardRef<TextInput, SeatFieldProps>(function SeatField(
  { label, focused, right, flex, ...input },
  ref,
) {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={[styles.box, { flex }, focused && styles.boxFocused]}>
      <TextInput
        ref={ref}
        style={styles.input}
        placeholderTextColor={theme.colors.onSurfaceVariant}
        autoCorrect={false}
        autoCapitalize="words"
        maxLength={120}
        returnKeyType="next"
        blurOnSubmit={false}
        selectTextOnFocus
        {...input}
      />
      <View style={styles.top} pointerEvents="none">
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {right}
      </View>
    </View>
  );
});

const createStyles = (t: AppTheme) => ({
  box: {
    minWidth: 0,
    height: 60,
    backgroundColor: t.colors.background.surface,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    borderRadius: t.radius.lg,
  },
  boxFocused: { borderColor: t.colors.border.focus },
  input: {
    flex: 1,
    paddingTop: 24,
    paddingBottom: spacing[1],
    paddingHorizontal: 10,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: 16, // under 16, iOS Safari zooms the page on focus
  },
  top: {
    position: 'absolute' as const,
    top: 7,
    left: 10,
    right: 8,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 4,
  },
  label: {
    flexShrink: 1,
    color: t.colors.onSurfaceVariant,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size.caption,
  },
});
