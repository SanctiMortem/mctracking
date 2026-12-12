/**
 * M2 — leave nothing behind: every recorded audio file and every bit of transcript text on this phone.
 *
 * `purgeRecordingData()` is the one function sign-out and account deletion call (R-D4). It stops a
 * running recording without uploading anything, then deletes the whole recordings folder (audio,
 * not-yet-stored text, the manifest). Safe to call any time, on any platform, any number of times;
 * on web and the 1.0.2 binary it does nothing.
 *
 * The transcript copy on our server belongs to the match review and is deleted by the server when
 * the recap is published or after 10 days; account deletion's server side should delete the
 * user's `match_recordings` / `match_transcripts` rows too (see docs/BUILD_1_1_0.md).
 */
import { cancelRecording } from '@/services/recording/recorder';
import { deleteEverything } from '@/services/recording/store';

export async function purgeRecordingData(): Promise<void> {
  try {
    // tellServer false: after sign-out there is no token to tell it with.
    await cancelRecording({ tellServer: false });
  } catch {
    // keep going: the files must go whatever state the recorder was in
  }
  try {
    await deleteEverything();
  } catch {
    console.warn('[recording] purge failed');
  }
}
