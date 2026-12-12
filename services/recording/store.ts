/**
 * M2 — where recorded audio and not-yet-stored transcript text live on the phone.
 *
 * Folder: the app's private cache directory, `match-recordings/` (R-D8). It is private to the app and
 * excluded from device backups on both platforms (iOS never backs up Library/Caches; Android auto
 * backup leaves the cache dir out). The OS may clear it under storage pressure, which can only delete
 * audio sooner, never keep it longer.
 *
 *   match-recordings/manifest.json          what is recorded, per recording (no audio, no text)
 *   match-recordings/<recording id>/seg-N.m4a  audio of segment N
 *   match-recordings/<recording id>/seg-N.json transcript text of segment N until the server stored it
 *
 * Every function here is a no-op without the native file system (web, 1.0.2 binary).
 */
import type { TranscriptUtterance } from '@/db/schema';
import { fileSystemModule } from '@/services/recording/native';
import type { LocalRecording } from '@/services/recording/rules';

const FOLDER = 'match-recordings/';

function root(): string | null {
  const fs = fileSystemModule();
  return fs?.cacheDirectory ? `${fs.cacheDirectory}${FOLDER}` : null;
}

export const recordingDir = (id: string) => `${root()}${id}/`;
export const audioPath = (id: string, index: number) => `${recordingDir(id)}seg-${index}.m4a`;
const textPath = (id: string, index: number) => `${recordingDir(id)}seg-${index}.json`;

let cache: LocalRecording[] | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Runs file work one at a time, so two writers never interleave on the manifest. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

async function ensureDir(path: string): Promise<void> {
  const fs = fileSystemModule();
  if (!fs) return;
  const info = await fs.getInfoAsync(path);
  if (!info.exists) await fs.makeDirectoryAsync(path, { intermediates: true });
}

async function readManifest(): Promise<LocalRecording[]> {
  if (cache) return cache;
  const fs = fileSystemModule();
  const dir = root();
  if (!fs || !dir) return (cache = []);
  try {
    const info = await fs.getInfoAsync(`${dir}manifest.json`);
    if (!info.exists) return (cache = []);
    const parsed = JSON.parse(await fs.readAsStringAsync(`${dir}manifest.json`));
    cache = Array.isArray(parsed) ? (parsed as LocalRecording[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

async function writeManifest(list: LocalRecording[]): Promise<void> {
  cache = list;
  const fs = fileSystemModule();
  const dir = root();
  if (!fs || !dir) return;
  await ensureDir(dir);
  await fs.writeAsStringAsync(`${dir}manifest.json`, JSON.stringify(list));
}

export function listRecordings(): Promise<LocalRecording[]> {
  return serial(readManifest);
}

export function getRecording(id: string): Promise<LocalRecording | null> {
  return serial(async () => (await readManifest()).find((r) => r.id === id) ?? null);
}

/** Read-modify-write of one recording. `fn` returning null removes the entry (not the files). */
export function putRecording(id: string, fn: (prev: LocalRecording | null) => LocalRecording | null): Promise<LocalRecording | null> {
  return serial(async () => {
    const list = await readManifest();
    const prev = list.find((r) => r.id === id) ?? null;
    const next = fn(prev);
    const rest = list.filter((r) => r.id !== id);
    await writeManifest(next ? [...rest, next] : rest);
    return next;
  });
}

export async function prepareRecordingDir(id: string): Promise<void> {
  if (root()) await ensureDir(recordingDir(id));
}

/** Moves the file the recorder wrote into our folder. */
export async function adoptAudio(fromUri: string, id: string, index: number): Promise<void> {
  const fs = fileSystemModule();
  if (!fs) return;
  await prepareRecordingDir(id);
  await fs.moveAsync({ from: fromUri, to: audioPath(id, index) });
}

export async function deleteFile(uri: string): Promise<void> {
  const fs = fileSystemModule();
  if (!fs) return;
  await fs.deleteAsync(uri, { idempotent: true });
}

export const deleteAudio = (id: string, index: number) => deleteFile(audioPath(id, index));

export async function writeText(id: string, index: number, utterances: TranscriptUtterance[]): Promise<void> {
  const fs = fileSystemModule();
  if (!fs) return;
  await prepareRecordingDir(id);
  await fs.writeAsStringAsync(textPath(id, index), JSON.stringify(utterances));
}

export async function readText(id: string, index: number): Promise<TranscriptUtterance[] | null> {
  const fs = fileSystemModule();
  if (!fs) return null;
  try {
    return JSON.parse(await fs.readAsStringAsync(textPath(id, index))) as TranscriptUtterance[];
  } catch {
    return null;
  }
}

export const deleteText = (id: string, index: number) => deleteFile(textPath(id, index));

/** Every file of a recording and its manifest entry. */
export async function dropRecording(id: string): Promise<void> {
  if (!root()) return;
  await deleteFile(recordingDir(id));
  await putRecording(id, () => null);
}

/** Bytes of audio and text on this phone (Settings line, R-D7). */
export async function bytesOnPhone(): Promise<number> {
  const fs = fileSystemModule();
  const dir = root();
  if (!fs || !dir) return 0;
  let total = 0;
  try {
    const info = await fs.getInfoAsync(dir);
    if (!info.exists) return 0;
    for (const sub of await fs.readDirectoryAsync(dir)) {
      if (sub === 'manifest.json') continue;
      const subInfo = await fs.getInfoAsync(`${dir}${sub}`);
      if (!subInfo.exists || !subInfo.isDirectory) continue;
      for (const f of await fs.readDirectoryAsync(`${dir}${sub}/`)) {
        const fi = await fs.getInfoAsync(`${dir}${sub}/${f}`);
        if (fi.exists && !fi.isDirectory) total += fi.size ?? 0;
      }
    }
  } catch {
    // A file vanished mid-count: the total is a hint, not a promise.
  }
  return total;
}

/** Everything: all audio, all text, the manifest. */
export async function deleteEverything(): Promise<void> {
  cache = [];
  const dir = root();
  if (!dir) return;
  await serial(() => deleteFile(dir));
}
