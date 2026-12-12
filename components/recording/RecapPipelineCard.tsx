/**
 * M2 — "AI recap" progress on the results screen and in match detail (ANL-004).
 *
 * On the recording phone it runs the pipeline (resumable: opening the screen again continues where
 * it stopped) and shows Transcribing n of m → Writing the recap → Draft ready, with Retry and
 * Delete audio. On other phones it shows "Recap in progress" while the server says a recording of
 * the match is being processed. Renders nothing for matches without a recording.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { useRecorder } from '@/hooks/useRecorder';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import { recordingSupported } from '@/services/recording/native';
import {
  type PipelineProgress,
  deleteLocalForMatch,
  localRecordingsForMatch,
  processMatch,
  progressOf,
  subscribePipeline,
} from '@/services/recording/pipeline';
import type { PipelineError } from '@/services/recording/rules';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const ERROR_KEYS: Record<PipelineError, string> = {
  key_deepgram: 'recording.errKeyDeepgram',
  key_anthropic: 'recording.errKeyAnthropic',
  network: 'recording.errNetwork',
  server: 'recording.errServer',
  analysis: 'recording.errAnalysis',
};

export function RecapPipelineCard({
  matchId,
  matchStatus,
  onDraftReady,
}: {
  matchId: string;
  matchStatus: string | undefined;
  onDraftReady?: () => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const { getToken, isSignedIn } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const onDraftRef = useRef(onDraftReady);
  onDraftRef.current = onDraftReady;
  const recorder = useRecorder();
  const recordingHere = recorder.matchId === matchId && recorder.phase !== 'idle';

  const [local, setLocal] = useState<PipelineProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [otherInProgress, setOtherInProgress] = useState(false);

  const run = useCallback(
    async (force: boolean) => {
      if (!recordingSupported() || matchStatus !== 'completed') return;
      const recs = await localRecordingsForMatch(matchId);
      if (recs.length === 0) return;
      setLocal(progressOf(recs[0]));
      setBusy(true);
      try {
        const p = await processMatch(matchId, () => getTokenRef.current(), force);
        setLocal(p);
        if (p.step === 'done') onDraftRef.current?.();
      } finally {
        setBusy(false);
      }
    },
    [matchId, matchStatus],
  );

  useEffect(() => subscribePipeline((id, p) => id === matchId && setLocal(p)), [matchId]);

  useEffect(() => {
    if (!recordingHere) void run(false);
  }, [run, recordingHere]);

  // Other phones: is someone's recording of this match still being processed?
  useEffect(() => {
    if (!isSignedIn) return;
    let alive = true;
    (async () => {
      try {
        const token = (await getTokenRef.current()) ?? undefined;
        const res = await apiFetch<{ data: { status: string; mine: boolean }[] }>(
          `/api/matches/${matchId}/recordings`,
          'GET',
          undefined,
          token,
        );
        if (!alive) return;
        setOtherInProgress(
          res.data.some((r) => !r.mine && ['recording', 'transcribing', 'analyzing'].includes(r.status)),
        );
      } catch {
        // Older server or offline: show nothing.
      }
    })();
    return () => {
      alive = false;
    };
  }, [matchId, isSignedIn]);

  const confirmDelete = () =>
    Alert.alert(t('recording.deleteAudio'), t('recording.deleteAudioConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('recording.deleteAudio'),
        style: 'destructive',
        onPress: async () => {
          await deleteLocalForMatch(matchId, () => getTokenRef.current());
          setLocal(null);
        },
      },
    ]);

  if (recordingHere) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t('recording.pipelineTitle')}</Text>
        <Text style={styles.line}>{t('recording.pipelineStillRecording')}</Text>
      </View>
    );
  }

  if (!local) {
    if (!otherInProgress) return null;
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t('recording.pipelineTitle')}</Text>
        <Text style={styles.line}>{t('recording.pipelineOther')}</Text>
      </View>
    );
  }

  const line =
    local.step === 'error' && local.error
      ? t(ERROR_KEYS[local.error])
      : local.step === 'analyzing'
        ? t('recording.pipelineAnalyzing')
        : local.step === 'done'
          ? t('recording.pipelineDone')
          : local.step === 'waiting'
            ? t('recording.pipelineWaiting')
            : t('recording.pipelineTranscribing', { done: local.segmentsDone, total: local.segmentsTotal });

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('recording.pipelineTitle')}</Text>
      <View style={styles.row}>
        {busy && <ActivityIndicator size="small" />}
        <Text style={[styles.line, local.step === 'error' && styles.error]}>{line}</Text>
      </View>
      {local.step !== 'done' && <Text style={styles.hint}>{t('recording.pipelinePrivacy')}</Text>}
      {!busy && local.step !== 'done' && (
        <View style={styles.row}>
          <Pressable style={styles.button} onPress={() => void run(true)} accessibilityRole="button">
            <Text style={styles.buttonText}>{t('recording.retry')}</Text>
          </Pressable>
          <Pressable style={styles.button} onPress={confirmDelete} accessibilityRole="button">
            <Text style={styles.buttonText}>{t('recording.deleteAudio')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  card: {
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.subtle,
    padding: spacing[4],
    gap: spacing[2],
    marginVertical: spacing[2],
  },
  title: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[2], flexWrap: 'wrap' as const },
  line: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], flexShrink: 1 },
  error: { color: t.colors.status.error },
  hint: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  button: {
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    borderRadius: t.radius.md,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  buttonText: { color: t.colors.text.primary, fontSize: t.typography.size['body-sm'] },
});
