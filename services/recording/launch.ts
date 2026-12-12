/**
 * M2 — what happens to recordings when the app starts (REC-007, R-D3).
 *
 * 1. A recording that was running when the app was killed is closed (it cannot continue: a new
 *    recording needs the table's consent again).
 * 2. Everything 72 hours old, or finished, is deleted without asking.
 * 3. What is left is returned so the app can offer "Transcribe now" / "Delete".
 */
import { sweepLocal } from '@/services/recording/pipeline';
import { activeRecordingId } from '@/services/recording/recorder';
import { type LocalRecording, closeDangling, leftovers } from '@/services/recording/rules';
import { listRecordings, putRecording } from '@/services/recording/store';
import { recordingSupported } from '@/services/recording/native';

export async function runLaunchSweep(userId: string | null, now = Date.now()): Promise<LocalRecording[]> {
  if (!recordingSupported()) return [];
  const active = activeRecordingId();
  for (const rec of await listRecordings()) {
    const closed = closeDangling(rec, active, now);
    if (closed !== rec) await putRecording(rec.id, () => closed);
  }
  const left = await sweepLocal(now);
  // Another account's leftovers on a shared phone are not offered (sign-out purges them anyway).
  return leftovers(left, active).filter((r) => !userId || r.userId === userId);
}
