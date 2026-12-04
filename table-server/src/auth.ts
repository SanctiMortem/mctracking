/**
 * Who is this phone? The first WebSocket message carries a Clerk session
 * token (never the URL, so it stays out of logs — plan §3.6).
 */
import { verifyToken } from '@clerk/backend';

import type { Env } from './env';

/** Local development only: `wrangler dev` on localhost with DEV_AUTH=true. */
export function devAuthAllowed(env: Env, url: URL): boolean {
  return env.DEV_AUTH === 'true' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
}

export async function userIdFromToken(token: unknown, env: Env, devAllowed: boolean): Promise<string | null> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 8192) return null;
  if (devAllowed && token.startsWith('dev:')) return token.slice(4) || null;
  if (!env.CLERK_SECRET_KEY && !env.CLERK_JWT_KEY) return null;
  try {
    const payload = await verifyToken(token, {
      secretKey: env.CLERK_SECRET_KEY,
      jwtKey: env.CLERK_JWT_KEY,
    });
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Constant-time string comparison for the setup secret. */
export function sameSecret(a: string | null, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
