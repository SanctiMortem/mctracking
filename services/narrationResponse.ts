/** LABS — turns a narration write result into the HTTP answer. Shared by the narration and roast routes. */
import type { CorrectionResult } from '@/services/narration';

export function narrationWriteResponse(result: CorrectionResult): Response {
  if ('unavailable' in result) {
    // Migration 0022 not applied yet: fixes cannot be stored.
    return Response.json({ error: 'CORRECTIONS_UNAVAILABLE', message: 'Fixing lines is not available yet' }, { status: 409 });
  }
  if ('notFound' in result) {
    return Response.json({ error: 'NOT_FOUND', message: 'No narration for this match' }, { status: 404 });
  }
  if ('forbidden' in result) {
    return Response.json({ error: 'FORBIDDEN', message: 'Only players in this match can do that' }, { status: 403 });
  }
  if ('needs_insist' in result) {
    // Not stored: the recording, the log or the decks say otherwise. `checks` has one answer per fix sent.
    return Response.json(
      { error: 'CONTRADICTED', message: 'That is not what was recorded', details: { checks: result.needs_insist } },
      { status: 409 },
    );
  }
  if ('invalid' in result) {
    return Response.json({ error: 'BAD_REQUEST', message: result.invalid }, { status: 400 });
  }
  return Response.json({ success: true, data: result.data });
}
