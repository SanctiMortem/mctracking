/**
 * M2 — R-A8: when a recording of this match starts, the tracker shows for 5 seconds, large:
 * "● This table is being recorded for an AI recap · Say stop to pause · <privacy URL>".
 * Then only the small red header indicator ("● Recording · tap to pause") stays until recording
 * ends. This is how people at the table without an account are told before their words reach
 * our server. Shown once per recording (a new recording id), not on every Resume. Tap to close.
 */
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useRecorder } from '@/hooks/useRecorder';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { PRIVACY_URL } from '@/services/legal/terms';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

export const START_BANNER_MS = 5000;

export function RecordingStartBanner({ matchId }: { matchId: string }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const snap = useRecorder();
  const seen = useRef<string | null>(null);
  const [visible, setVisible] = useState(false);

  const recordingId = snap.matchId === matchId && snap.phase === 'recording' ? snap.recordingId : null;
  useEffect(() => {
    if (!recordingId || seen.current === recordingId) return;
    seen.current = recordingId;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), START_BANNER_MS);
    return () => clearTimeout(timer);
  }, [recordingId]);

  if (!visible) return null;
  const text = t('recording.banner');
  const host = PRIVACY_URL.replace(/^https:\/\//, '');
  const at = text.indexOf(host);
  return (
    <Pressable style={styles.banner} onPress={() => setVisible(false)} accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <Text style={styles.text}>
        {at >= 0 ? text.slice(0, at) : text}
        {at >= 0 && (
          <Text style={styles.link} onPress={() => void Linking.openURL(PRIVACY_URL)} accessibilityRole="link">
            {host}
          </Text>
        )}
      </Text>
    </Pressable>
  );
}

const createStyles = (t: AppTheme) => ({
  banner: {
    position: 'absolute' as const,
    left: spacing[4],
    right: spacing[4],
    top: '30%' as const,
    zIndex: 50,
    elevation: 50,
    padding: spacing[6],
    borderRadius: t.radius.lg,
    backgroundColor: t.colors.status.error,
  },
  text: {
    color: '#ffffff',
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.bold,
    textAlign: 'center' as const,
    lineHeight: 34,
  },
  link: { textDecorationLine: 'underline' as const },
});
