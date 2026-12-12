/**
 * M2 — "Record for AI recap" in account match setup (R-C4, R-O3; never guest or casual).
 *
 * Shown only when the recording gate is open (AI features on + consent + both keys). Off by
 * default. Turning it on opens the "Record this match?" popup; it only stays on once the box was
 * ticked (and, the first time, the microphone allowed). The tick time goes to the tracker, which
 * starts the recording as soon as the match exists (app/match/[id]/record.tsx).
 */
import { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { RecordConsent } from '@/components/recording/RecordConsent';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { readRecordingGate } from '@/services/recording/gate';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function RecordSetupToggle({
  consentedAt,
  onChange,
}: {
  consentedAt: number | null;
  onChange: (consentedAt: number | null) => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [gateOpen, setGateOpen] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let alive = true;
    readRecordingGate(true).then((g) => alive && setGateOpen(g.ok));
    return () => {
      alive = false;
    };
  }, []);

  if (!gateOpen) return null;
  const on = consentedAt !== null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{t('recording.setupToggle')}</Text>
      <View style={styles.row}>
        {([true, false] as const).map((value) => {
          const selected = on === value;
          return (
            <Pressable
              key={String(value)}
              onPress={() => (value ? !on && setAsking(true) : onChange(null))}
              style={[styles.chip, selected && styles.chipOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${t('recording.setupToggle')}: ${t(value ? 'recording.setupOn' : 'recording.setupOff')}`}
            >
              <Text style={[styles.chipText, selected && styles.chipTextOn]}>
                {t(value ? 'recording.setupOn' : 'recording.setupOff')}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>{t('recording.setupHint')}</Text>
      <Modal visible={asking} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setAsking(false)}>
        <SafeAreaView style={styles.modal} edges={['left', 'right', 'bottom']}>
          <View style={{ flex: 1, paddingTop: insets.top + spacing[2] }}>
            <RecordConsent
              onConsented={(at) => {
                setAsking(false);
                onChange(at);
              }}
              onCancel={() => setAsking(false)}
            />
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  wrap: { gap: spacing[2] },
  label: { color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  row: { flexDirection: 'row' as const, gap: spacing[2] },
  chip: {
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    borderRadius: t.radius.round,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  chipOn: { backgroundColor: t.colors.status.error, borderColor: t.colors.status.error },
  chipText: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'] },
  chipTextOn: { fontWeight: t.typography.weight.bold },
  hint: { color: t.colors.text.muted, fontSize: t.typography.size['body-sm'] },
  modal: { flex: 1, backgroundColor: t.colors.background.primary },
});
