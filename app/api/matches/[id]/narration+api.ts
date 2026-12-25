/**
 * /api/matches/:id/narration — LABS: the AI recap, per-event causes and the
 * review around them.
 *
 *   GET   → the narration as the caller may see it (`data` null when there is
 *           none, or it is a draft they may not see yet)
 *   POST  → one review action, answered with the fresh narration:
 *             { action: 'flag', kind, key }   hide a part for everyone
 *             { action: 'unflag_mine' }       bring back the parts I hid
 *             { action: 'approve' | 'unapprove' }
 *             { action: 'publish' }          M2: the recording player, 24 h after the draft
 *             { action: 'report', kind, key }  M2 (R-A4): tell the developer; no text sent
 *             { action: 'correct', correction }  fix facts and recap text (overlay; services/recording/plays.ts),
 *                                                one or a list; works on a published recap
 *                                                insist: true = the player saw what contradicts it;
 *                                                asks: true = this version can show it (409 CONTRADICTED)
 *             { action: 'check_fixes', correction }  what each fix rests on; stores nothing
 *             { action: 'derive', plays }        lines read out of an older recap that has none
 *             { action: 'undo_correction', target? }  undo my last fix, or the newest one of that line / debate
 *             { action: 'rewrite', headline, narrative, key_moments }  older app versions only (draft)
 *             { action: 'rulings', rulings: [{ id, question, ruling }] }  what the rules say per debate
 *   PUT   → M2: the recording player's phone stores the draft it just wrote
 *           with its own Claude key (replaces an earlier draft; JSON only)
 *
 * ANL-006, RCP-001, RCP-003 (experimental)
 */
import { getAuth } from '@/services/auth';
import {
  FLAG_KINDS,
  type FlagKind,
  REPORT_KINDS,
  type ReportKind,
  checkFixes,
  correctNarration,
  publishNarrationEarly,
  rewriteNarrationText,
  saveLinesFromRecap,
  saveRulings,
  undoNarrationCorrection,
  reportNarrationPart,
  flagNarrationPart,
  getNarration,
  setNarrationApproval,
  unflagMyNarrationParts,
} from '@/services/narration';
import { narrationWriteResponse } from '@/services/narrationResponse';
import { readJsonBody, recordingResponse } from '@/services/recordingResponse';
import { parseRecapPayload, saveRecapFromPhone } from '@/services/recordings';
import { getRouteParam } from '@/services/route-params';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });

  const result = await getNarration(userId, id);
  if ('notFound' in result) {
    return Response.json({ error: 'NOT_FOUND', message: 'Match not found' }, { status: 404 });
  }

  return Response.json({ success: true, data: result.data });
}

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });

  let body: { action?: unknown; kind?: unknown; key?: unknown; correction?: unknown; plays?: unknown; headline?: unknown; narrative?: unknown; key_moments?: unknown; rulings?: unknown; insist?: unknown; asks?: unknown; target?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'BAD_REQUEST', message: 'Body must be JSON' }, { status: 400 });
  }

  switch (body.action) {
    case 'flag': {
      const kind = body.kind as FlagKind;
      const key = typeof body.key === 'string' ? body.key.trim() : '';
      if (!FLAG_KINDS.includes(kind) || !key || key.length > 64) {
        return Response.json({ error: 'BAD_REQUEST', message: 'flag needs a valid kind and key' }, { status: 400 });
      }
      return narrationWriteResponse(await flagNarrationPart(userId, id, kind, key));
    }
    case 'report': {
      const kind = body.kind as ReportKind;
      const key = typeof body.key === 'string' ? body.key.trim() : '';
      if (!REPORT_KINDS.includes(kind) || !key || key.length > 64) {
        return Response.json({ error: 'BAD_REQUEST', message: 'report needs a valid kind and key' }, { status: 400 });
      }
      return narrationWriteResponse(await reportNarrationPart(userId, id, kind, key));
    }
        case 'unflag_mine':
      return narrationWriteResponse(await unflagMyNarrationParts(userId, id));
    case 'publish':
      return narrationWriteResponse(await publishNarrationEarly(userId, id));
    // Fix a fact of the recap (docs/ROAST_ACCURACY_DEC24.md): one correction or a list.
    case 'correct':
      return narrationWriteResponse(await correctNarration(userId, id, body.correction, { insist: body.insist === true, asks: body.asks === true }));
    case 'check_fixes': {
      const result = await checkFixes(userId, id, body.correction);
      return 'checks' in result ? Response.json({ success: true, data: { checks: result.checks } }) : narrationWriteResponse(result);
    }
    case 'derive':
      return narrationWriteResponse(await saveLinesFromRecap(userId, id, body.plays));
    case 'undo_correction':
      return narrationWriteResponse(await undoNarrationCorrection(userId, id, typeof body.target === 'string' && body.target ? body.target.slice(0, 64) : undefined));
    // What the rules say about the debates, checked on a phone against /api/rules/lookup.
    case 'rulings':
      return narrationWriteResponse(await saveRulings(userId, id, body.rulings));
    // The recap text rewritten on a phone from the corrected facts (draft only).
    case 'rewrite': {
      if (typeof body.headline !== 'string' || typeof body.narrative !== 'string') {
        return Response.json({ error: 'BAD_REQUEST', message: 'headline and narrative are required' }, { status: 400 });
      }
      const moments = Array.isArray(body.key_moments) ? body.key_moments.filter((k): k is string => typeof k === 'string') : [];
      return narrationWriteResponse(
        await rewriteNarrationText(userId, id, { headline: body.headline, narrative: body.narrative, key_moments: moments }),
      );
    }
    case 'approve':
      return narrationWriteResponse(await setNarrationApproval(userId, id, true));
    case 'unapprove':
      return narrationWriteResponse(await setNarrationApproval(userId, id, false));
    default:
      return Response.json({ error: 'BAD_REQUEST', message: 'Unknown action' }, { status: 400 });
  }
}

export async function PUT(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });

  const read = await readJsonBody(req);
  if ('error' in read) return read.error;
  const payload = parseRecapPayload(read.body);
  if (typeof payload === 'string') return Response.json({ error: 'BAD_REQUEST', message: payload }, { status: 400 });
  return recordingResponse(await saveRecapFromPhone(userId, id, payload));
}
