/**
 * R-K9: where acceptances are stored — the Clerk user's public metadata, key `terms`
 * (TermsRecord). Public metadata can be read by the user's own app but written only with the
 * secret key, so the phone cannot fake a date or a version: the server sets both. No database
 * table and no migration. Logs user ids and versions only.
 */
import {
  type AcceptanceContext,
  recordAcceptance,
  TERMS_VERSION,
  type TermsRecord,
} from '@/services/legal/terms';

const CLERK_API = 'https://api.clerk.com/v1';

function secret(): string {
  const s = process.env.CLERK_SECRET_KEY;
  if (!s) throw new Error('CLERK_SECRET_KEY is not configured');
  return s;
}

export async function readTermsRecord(userId: string, fetcher: typeof fetch = fetch): Promise<TermsRecord | null> {
  const res = await fetcher(`${CLERK_API}/users/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${secret()}` },
  });
  if (!res.ok) throw new Error(`Clerk user read failed: ${res.status}`);
  const user = (await res.json()) as { public_metadata?: { terms?: TermsRecord } };
  return user.public_metadata?.terms ?? null;
}

export async function acceptTerms(
  userId: string,
  context: AcceptanceContext,
  now = new Date(),
  fetcher: typeof fetch = fetch,
): Promise<TermsRecord> {
  const prev = await readTermsRecord(userId, fetcher);
  const next = recordAcceptance(prev, { version: TERMS_VERSION, context, at: now.toISOString() });
  // PATCH …/metadata deep-merges; `terms` is replaced as a whole.
  const res = await fetcher(`${CLERK_API}/users/${encodeURIComponent(userId)}/metadata`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${secret()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ public_metadata: { terms: next } }),
  });
  if (!res.ok) throw new Error(`Clerk metadata write failed: ${res.status}`);
  console.log('[terms] accepted', userId, context, TERMS_VERSION);
  return next;
}
