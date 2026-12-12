/**
 * /api/matches/:id/recordings — M2: recording metadata for a match (REC-002, REC-004).
 *
 *   GET   → every recording of the match: id, status, whether it is the caller's
 *           (other players see "Recap in progress")
 *   POST  { consented_at }                       → start one (seated players / creator only)
 *   PATCH { recording_id, status?, segments? }   → the owner reports status and segment times
 *
 * No audio is ever sent here; the body must be JSON (services/recordingResponse.ts).
 */
import { getAuth } from '@/services/auth';
import { readJsonBody, recordingResponse } from '@/services/recordingResponse';
import {
  RECORDING_STATUSES,
  type RecordingStatus,
  type SegmentInput,
  createRecording,
  listRecordings,
  updateRecording,
} from '@/services/recordings';
import { getRouteParam } from '@/services/route-params';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });
  return recordingResponse(await listRecordings(userId, id));
}

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });
  const read = await readJsonBody(req);
  if ('error' in read) return read.error;
  const consentedAt = new Date(String(read.body.consented_at ?? ''));
  if (Number.isNaN(consentedAt.getTime()) || Math.abs(consentedAt.getTime() - Date.now()) > 10 * 60_000) {
    return Response.json({ error: 'BAD_REQUEST', message: 'consented_at must be about now' }, { status: 400 });
  }
  return recordingResponse(await createRecording(userId, id, consentedAt));
}

export async function PATCH(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });
  const read = await readJsonBody(req);
  if ('error' in read) return read.error;
  const { recording_id, status, segments } = read.body;
  if (typeof recording_id !== 'string') {
    return Response.json({ error: 'BAD_REQUEST', message: 'recording_id is required' }, { status: 400 });
  }
  if (status !== undefined && !RECORDING_STATUSES.includes(status as RecordingStatus)) {
    return Response.json({ error: 'BAD_REQUEST', message: 'Unknown status' }, { status: 400 });
  }
  if (segments !== undefined && (!Array.isArray(segments) || segments.length > 500)) {
    return Response.json({ error: 'BAD_REQUEST', message: 'segments must be an array' }, { status: 400 });
  }
  return recordingResponse(
    await updateRecording(userId, id, recording_id, {
      status: status as RecordingStatus | undefined,
      segments: segments as SegmentInput[] | undefined,
    }),
  );
}
