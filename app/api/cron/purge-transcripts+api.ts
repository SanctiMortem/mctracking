/**
 * GET /api/cron/purge-transcripts — M2: daily hard cap on temporary transcripts (D1, R-D5).
 *
 * Vercel Cron calls it (vercel.json "crons") with `Authorization: Bearer $CRON_SECRET`. Reads purge
 * expired rows too; this makes sure a transcript nobody looks at is still gone after 10 days.
 */
import { purgeExpiredTranscripts } from '@/services/recordings';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await purgeExpiredTranscripts();
  return Response.json({ success: true });
}
