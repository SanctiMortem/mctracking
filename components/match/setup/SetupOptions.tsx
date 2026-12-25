/** The collapsed Options line of the new setup: life, turn timers, recording, seats and layout. */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { LayoutPreview } from '@/components/match/LayoutPreview';
import { RecordSetupToggle } from '@/components/recording/RecordSetupToggle';
import { useTheme } from '@/contexts/ThemeContext';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { lifeOptions } from '@/services/quickSetup';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import type { useQuickSetup } from './useQuickSetup';

export function SetupOptions({ form }: { form: ReturnType<typeof useQuickSetup> }) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);

  const summary = [
    t('quickSetup.lifeSummary', { life: form.life }),
    t(form.tracksTurns ? 'quickSetup.timersOn' : 'quickSetup.timersOff'),
    t(`quickSetup.layouts.${form.layoutVariant}`),
    ...(form.recordConsentedAt !== null ? [t('quickSetup.recordingOn')] : []),
  ].join(' · ');

  const chips = <T extends number | boolean>(
    label: string,
    options: readonly { value: T; text: string }[],
    current: T,
    onPick: (v: T) => void,
  ) => (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const selected = o.value === current;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onPick(o.value)}
            style={[styles.chip, selected && styles.chipOn]}
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${o.text}`}
            accessibilityState={{ selected }}
          >
            <Text style={[styles.chipText, selected && styles.chipTextOn]}>{o.text}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View>
      <Text style={styles.section}>{t('quickSetup.options')}</Text>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        style={styles.line}
        accessibilityRole="button"
        accessibilityLabel={`${t('quickSetup.options')}: ${summary}`}
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.summary} numberOfLines={2}>
          {summary}
        </Text>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.colors.onSurfaceVariant} />
      </Pressable>

      {open ? (
        <View style={styles.body}>
          <View>
            <Text style={styles.label}>{t('match.startingLifeSection')}</Text>
            {chips(
              t('match.startingLifeSection'),
              lifeOptions(form.life).map((value) => ({ value, text: String(value) })),
              form.life,
              form.setLife,
            )}
          </View>
          <View>
            <Text style={styles.label}>{t('match.turnTimersSection')}</Text>
            {chips(
              t('match.turnTimersSection'),
              [
                { value: true, text: t('match.turnTimersOn') },
                { value: false, text: t('match.turnTimersOff') },
              ],
              form.tracksTurns,
              form.setTracksTurns,
            )}
            <Text style={styles.hint}>{t('match.turnTimersHint')}</Text>
          </View>
          <RecordSetupToggle consentedAt={form.recordConsentedAt} onChange={form.setRecordConsentedAt} />
          <View>
            <Text style={styles.label}>{t('match.arrangePositions')}</Text>
            <LayoutPreview
              players={form.rows.map((r, i) => ({
                id: r.key,
                name: r.playerText.trim() || t('quickSetup.seat', { seat: i + 1 }),
              }))}
              rotations={Object.fromEntries(form.rows.map((r, i) => [r.key, form.slotRotations[i] ?? 0]))}
              layoutVariant={form.layoutVariant}
              onReorder={(next) => form.reorder(next.map((p) => p.id))}
              onRotate={form.setRotation}
              onLayoutChange={form.setLayoutVariant}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  section: {
    marginBottom: spacing[2],
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: 14,
  },
  line: {
    minHeight: 48,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.background.surface,
  },
  summary: {
    flex: 1,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.body,
    fontSize: 14,
  },
  body: { gap: spacing[6], paddingTop: spacing[4] },
  label: {
    marginBottom: spacing[2],
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.bodyMedium,
    fontSize: t.typography.size['body-sm'],
  },
  chips: { flexDirection: 'row' as const, gap: spacing[2] },
  chip: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.background.surface,
  },
  chipOn: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  chipText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
  },
  chipTextOn: { color: t.colors.accent.onPrimary },
  hint: {
    marginTop: spacing[2],
    color: t.colors.onSurfaceVariant,
    fontFamily: t.typography.fontFamily.body,
    fontSize: t.typography.size.caption,
  },
});
