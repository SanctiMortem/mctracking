/**
 * M2 — the recording control in the tracker header (REC-005, R-I1..R-I3, R-I6).
 *
 * Not recording: a small "● Record" button, only when the gate is open (services/recording/gate.ts).
 * It opens the "Record this match?" popup (app/match/[id]/record.tsx); recording never starts from here.
 * Recording / paused: a compact red (or grey) pill ("● REC 12:34") that is visible the whole time the
 * microphone is open; it is short on purpose so the header buttons always fit on a narrow phone. One tap pauses or resumes; a long press, or tapping while paused, offers Stop and
 * Stop-and-delete. The header does not rotate with the seats, so every player can read it.
 * When the match ends the recording stops by itself; when it is abandoned the audio is deleted.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useNow, useRecorder } from '@/hooks/useRecorder';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { readRecordingGate } from '@/services/recording/gate';
import {
  cancelRecording,
  endRecordingForMatch,
  pauseRecording,
  resumeRecording,
  stopRecording,
} from '@/services/recording/recorder';
import { LONG_PAUSE_MS } from '@/services/recording/rules';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h > 0 ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};

export function RecordingControl({ matchId, matchStatus }: { matchId: string; matchStatus: string | undefined }) {
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const snap = useRecorder();
  const mine = snap.matchId === matchId && snap.phase !== 'idle';
  const now = useNow(mine && snap.phase === 'recording');
  const [gateOpen, setGateOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      readRecordingGate(true).then((g) => alive && setGateOpen(g.ok));
      return () => {
        alive = false;
      };
    }, []),
  );

  // R-I6: the match ended on this phone or another one.
  const endedRef = useRef(false);
  useEffect(() => {
    if (endedRef.current) return;
    if (matchStatus === 'completed' || matchStatus === 'abandoned') {
      endedRef.current = true;
      void endRecordingForMatch(matchId, matchStatus);
    }
  }, [matchStatus, matchId]);

  const resume = useCallback(async () => {
    const ok = await resumeRecording();
    if (!ok) Alert.alert(t('recording.menuTitle'), t('recording.resumeFailed'));
  }, [t]);

  const askResume = useCallback(() => {
    if (snap.pausedAt && Date.now() - snap.pausedAt > LONG_PAUSE_MS) {
      Alert.alert(t('recording.longPauseTitle'), t('recording.longPauseBody'), [
        { text: t('recording.longPauseStay'), style: 'cancel' },
        { text: t('recording.longPauseResume'), onPress: () => void resume() },
      ]);
    } else {
      void resume();
    }
  }, [snap.pausedAt, resume, t]);

  const openMenu = useCallback(() => {
    Alert.alert(t('recording.menuTitle'), undefined, [
      snap.phase === 'paused'
        ? { text: t('recording.menuResume'), onPress: askResume }
        : { text: t('recording.menuPause'), onPress: () => void pauseRecording() },
      { text: t('recording.menuStop'), onPress: () => void stopRecording() },
      {
        text: t('recording.menuStopDelete'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('recording.menuStopDelete'), t('recording.menuStopDeleteConfirm'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('recording.menuStopDelete'), style: 'destructive', onPress: () => void cancelRecording() },
          ]),
      },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  }, [snap.phase, askResume, t]);

  if (mine) {
    const recording = snap.phase === 'recording';
    const elapsed = snap.closedMs + (recording && snap.segmentStartedAt ? now - snap.segmentStartedAt : 0);
    const label =
      snap.phase === 'starting' || snap.phase === 'stopping'
        ? t('recording.indicatorStarting')
        : recording
          ? t('recording.indicatorRecording')
          : snap.interrupted
            ? t('recording.indicatorInterrupted')
            : t('recording.indicatorPaused');
    const short =
      snap.phase === 'starting' || snap.phase === 'stopping'
        ? '…'
        : recording
          ? `${t('recording.indicatorShortRecording')} ${mmss(elapsed)}`
          : snap.interrupted
            ? t('recording.indicatorShortInterrupted')
            : t('recording.indicatorShortPaused');
    return (
      <Pressable
        onPress={recording ? () => void pauseRecording() : snap.phase === 'paused' ? openMenu : undefined}
        onLongPress={openMenu}
        style={[styles.pill, recording ? styles.pillOn : styles.pillOff]}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      >
        <Text style={styles.pillText} numberOfLines={1} allowFontScaling={false}>
          {short}
        </Text>
      </Pressable>
    );
  }

  // REC-006: another phone took over the recording; this one stopped and keeps its files for upload.
  if (snap.phase === 'idle' && snap.handedOffMatchId === matchId) {
    return (
      <Text style={styles.notice} numberOfLines={2}>
        {t('recording.handedOff')}
      </Text>
    );
  }

  if (!gateOpen || snap.phase !== 'idle') return null;
  return (
    <Pressable
      onPress={() => router.push(`/match/${matchId}/record` as never)}
      style={styles.recordBtn}
      accessibilityRole="button"
      accessibilityLabel={t('recording.recordLabel')}
    >
      <Text style={styles.recordBtnText}>{t('recording.recordBtn')}</Text>
    </Pressable>
  );
}

const createStyles = (t: AppTheme) => ({
  // 28pt tall + 10pt hit slop above and below = a 48pt touch target.
  pill: {
    height: 28,
    justifyContent: 'center' as const,
    paddingHorizontal: spacing[2],
    borderRadius: t.radius.round,
    maxWidth: 124,
    flexShrink: 1,
  },
  pillOn: { backgroundColor: t.colors.status.error },
  pillOff: { backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.border.strong },
  pillText: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.bold,
    fontVariant: ['tabular-nums' as const],
  },
  notice: { color: t.colors.text.muted, fontSize: t.typography.size.caption, maxWidth: 120, flexShrink: 1 },
  recordBtn: {
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[2],
    flexShrink: 1,
    borderRadius: t.radius.round,
    borderWidth: 1,
    borderColor: t.colors.status.error,
  },
  recordBtnText: {
    color: t.colors.status.error,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
});
