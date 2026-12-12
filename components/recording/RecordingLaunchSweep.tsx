/**
 * M2 — mounted once at the app root (app/_layout.tsx).
 *
 * - On every start while signed in: closes a recording the app was killed in, deletes leftovers
 *   older than 72 hours, and offers "Transcribe now" / "Delete" for younger ones (REC-007, R-D3).
 * - When the user signs out (or their account is deleted, which signs out): deletes every recorded
 *   audio file and transcript text on the phone (R-D4), whatever screen they signed out from.
 */
import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useTranslation } from 'react-i18next';

import { runLaunchSweep } from '@/services/recording/launch';
import { recordingSupported } from '@/services/recording/native';
import { deleteLocalForMatch } from '@/services/recording/pipeline';
import { purgeRecordingData } from '@/services/recording/purge';

export function RecordingLaunchSweep({ active }: { active: boolean }) {
  const { userId, isSignedIn, getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const router = useRouter();
  const { t } = useTranslation();
  const wasSignedIn = useRef(false);
  const swept = useRef(false);

  useEffect(() => {
    if (!recordingSupported()) return;
    if (isSignedIn) wasSignedIn.current = true;
    else if (wasSignedIn.current) {
      wasSignedIn.current = false;
      swept.current = false;
      void purgeRecordingData();
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (!active || !userId || swept.current || !recordingSupported()) return;
    swept.current = true;
    (async () => {
      const left = await runLaunchSweep(userId);
      const first = left[0];
      if (!first) return;
      Alert.alert(t('recording.leftoverTitle'), t('recording.leftoverBody'), [
        {
          text: t('recording.leftoverDelete'),
          style: 'destructive',
          onPress: () => void deleteLocalForMatch(first.matchId, () => getTokenRef.current()),
        },
        { text: t('recording.leftoverTranscribe'), onPress: () => router.push(`/match/${first.matchId}` as never) },
      ]);
    })();
  }, [active, userId, router, t]);

  return null;
}
