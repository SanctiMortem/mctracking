/**
 * M2 — "Recorded audio on this phone: X MB · Delete all" (REC-007, R-D7).
 *
 * For Settings → AI features. Not mounted here: app/settings.tsx belongs to the 1.1.0 settings
 * session, which mounts it (`<RecordingStorageRow />`). Renders nothing where recording does not
 * exist (web, 1.0.2 binary).
 */
import { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { recordingSupported } from '@/services/recording/native';
import { purgeRecordingData } from '@/services/recording/purge';
import { bytesOnPhone } from '@/services/recording/store';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(0, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function RecordingStorageRow() {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const [bytes, setBytes] = useState<number | null>(null);

  const refresh = useCallback(() => {
    if (!recordingSupported()) return;
    void bytesOnPhone().then(setBytes);
  }, []);
  useFocusEffect(refresh);

  if (!recordingSupported() || bytes === null) return null;
  return (
    <View style={styles.row}>
      <Text style={styles.text}>
        {bytes > 0 ? t('recording.storageLine', { size: formatBytes(bytes) }) : t('recording.storageNone')}
      </Text>
      {bytes > 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            Alert.alert(t('recording.storageDeleteAll'), t('recording.storageDeleteAllConfirm'), [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('recording.storageDeleteAll'),
                style: 'destructive',
                onPress: async () => {
                  await purgeRecordingData();
                  refresh();
                },
              },
            ])
          }
        >
          <Text style={styles.action}>{t('recording.storageDeleteAll')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[3], paddingVertical: spacing[2] },
  text: { flex: 1, color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'] },
  action: { color: t.colors.status.error, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
});
