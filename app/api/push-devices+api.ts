/**
 * This phone's push token, for "X started a table with you" (Labs table games).
 *
 * POST   /api/push-devices  { token, locale: 'en'|'es', table_invites: boolean }
 *   Upserts the phone for the signed-in user (on launch / sign-in). → { stored }
 *   `stored: false` while migration 0021 is not applied: the feature is simply off.
 * DELETE /api/push-devices  { token }
 *   Sign-out: forgets this phone for this user.
 *
 * Tokens are never logged.
 */
import { getAuth } from '@/services/auth';
import { parseDeviceRegistration, registerDevice, unregisterDevice } from '@/services/pushDevices';

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const reg = parseDeviceRegistration(await req.json().catch(() => null));
  if (!reg) return Response.json({ error: 'BAD_REQUEST', message: 'token, locale, table_invites' }, { status: 400 });
  try {
    return Response.json({ success: true, data: { stored: await registerDevice(userId, reg) } });
  } catch (e) {
    console.error('[POST /api/push-devices]', (e as Error).message);
    return Response.json({ error: 'INTERNAL', message: 'Could not save this phone' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  if (typeof body?.token !== 'string' || body.token.length > 300) {
    return Response.json({ error: 'BAD_REQUEST', message: 'token' }, { status: 400 });
  }
  try {
    await unregisterDevice(userId, body.token);
    return Response.json({ success: true });
  } catch (e) {
    console.error('[DELETE /api/push-devices]', (e as Error).message);
    return Response.json({ error: 'INTERNAL', message: 'Could not forget this phone' }, { status: 500 });
  }
}
