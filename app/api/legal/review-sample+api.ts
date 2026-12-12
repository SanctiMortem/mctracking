/**
 * GET /api/legal/review-sample?lang=en|es — the App Review sample recap (services/legal/reviewSample.ts).
 * 404 for every account not in REVIEW_USER_IDS, so nobody else can tell it exists.
 */
import { getAuth } from '@/services/auth';
import { isReviewAccount, sampleNarration } from '@/services/legal/reviewSample';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isReviewAccount(userId)) return Response.json({ error: 'NOT_FOUND' }, { status: 404 });
  const lang = new URL(req.url).searchParams.get('lang') === 'es' ? 'es' : 'en';
  return Response.json({ data: sampleNarration(lang) });
}
