/**
 * /api/matches/:id/transcripts — M2: the TEMPORARY transcript text (TRN-002, decision D1).
 *
 *   POST   { recording_id, segment_index, utterances } → the recording owner stores one segment
 *   GET    → all segments of the match merged in time order; only for players who recorded it
 *   DELETE → the recording owner deletes the transcript now
 *
 * Deleted automatically when the recap is published, and at the latest 10 days after the match
 * (services/narration.ts, services/recordings.ts, /api/cron/purge-transcripts).
 * Text only: no audio is accepted (JSON bodies, 2 MB cap). Never logged.
 */
import { getAuth } from '@/services/auth';
import { validateUtterances } from '@/services/recording/transcriptRules';
import { readJsonBody, recordingResponse } from '@/services/recordingResponse';
import { deleteTranscriptAsOwner, getMatchTranscript, saveTranscript } from '@/services/recordings';
import { getRouteParam } from '@/services/route-params';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });
  return recordingResponse(await getMatchTranscript(userId, id));
}

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });
  const read = await readJsonBody(req);
  if ('error' in read) return read.error;
  const { recording_id, segment_index } = read.body;
  if (typeof recording_id !== 'string' || !Number.isInteger(segment_index) || (segment_index as number) < 0) {
    return Response.json({ error: 'BAD_REQUEST', message: 'recording_id and segment_index are required' }, { status: 400 });
  }
  const utterances = validateUtterances(read.body.utterances);
  if (typeof utterances === 'string') return Response.json({ error: 'BAD_REQUEST', message: utterances }, { status: 400 });
  return recordingResponse(await saveTranscript(userId, id, recording_id, segment_index as number, utterances));
}

export async function DELETE(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });
  return recordingResponse(await deleteTranscriptAsOwner(userId, id));
}
