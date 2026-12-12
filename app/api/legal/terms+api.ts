/**
 * R-K9 — Terms acceptance records (services/legal/termsServer.ts).
 *
 *   GET  → { version, accepted: TermsRecord | null, needsSheet }
 *   POST { context: 'sheet' | 'key:anthropic' | 'key:deepgram' } → { accepted }
 *        The server sets the version (TERMS_VERSION) and the time.
 */
import { getAuth } from '@/services/auth';
import { ACCEPTANCE_CONTEXTS, type AcceptanceContext, needsSheet, TERMS_VERSION } from '@/services/legal/terms';
import { acceptTerms, readTermsRecord } from '@/services/legal/termsServer';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const accepted = await readTermsRecord(userId);
    return Response.json({ version: TERMS_VERSION, accepted, needsSheet: needsSheet(accepted) });
  } catch (e) {
    console.warn('[terms] read failed', userId, (e as Error).message);
    return Response.json({ error: 'TERMS_UNAVAILABLE' }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  let body: { context?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'BAD_REQUEST', message: 'Body must be JSON' }, { status: 400 });
  }
  const context = body?.context as AcceptanceContext;
  if (!ACCEPTANCE_CONTEXTS.includes(context)) {
    return Response.json({ error: 'BAD_REQUEST', message: 'Unknown context' }, { status: 400 });
  }
  try {
    return Response.json({ accepted: await acceptTerms(userId, context) });
  } catch (e) {
    console.warn('[terms] write failed', userId, (e as Error).message);
    return Response.json({ error: 'TERMS_UNAVAILABLE' }, { status: 503 });
  }
}
