/**
 * Client-side API fetch helper.
 * Resolves the base URL for Expo Router API Routes from the native client.
 *
 * Resolution order:
 *   1. EXPO_PUBLIC_API_URL (baked at build time in preview/prod).
 *   2. Metro dev server via expo-constants hostUri (only in __DEV__).
 *   3. Hard-coded production fallback — protects release builds where the
 *      env var wasn't baked in, otherwise requests would go to
 *      http://localhost:8081 and fail with "Network request failed".
 */
import Constants from 'expo-constants';

import { forgetAnswers } from '@/services/apiMemory';

const PRODUCTION_API_URL = 'https://mctracker-about-agency.vercel.app';

function getBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }
  if (__DEV__) {
    const host = Constants.expoConfig?.hostUri?.split(':').shift() ?? 'localhost';
    return `http://${host}:8081`;
  }
  return PRODUCTION_API_URL;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * Questions on their way, by account token and address: two parts of the app asking the same thing at the same moment
 * share one answer (Home, its pods and a tab opened together each ask for the pods). Nothing is kept once it is
 * answered, and nothing asked before a write is shared after it.
 */
const onTheWay = new Map<string, Promise<unknown>>();

export function apiFetch<T = unknown>(
  path: string,
  method: Method = 'GET',
  body?: unknown,
  token?: string,
): Promise<T> {
  if (method !== 'GET') {
    onTheWay.clear();
    return ask<T>(path, method, body, token).finally(() => onTheWay.clear());
  }
  const key = `${token ?? ''} ${path}`;
  const same = onTheWay.get(key);
  if (same) return same as Promise<T>;
  const answer = ask<T>(path, method, body, token).finally(() => { if (onTheWay.get(key) === answer) onTheWay.delete(key); });
  onTheWay.set(key, answer);
  return answer;
}

async function ask<T>(path: string, method: Method, body: unknown, token: string | undefined): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${getBaseUrl()}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  // Something may have changed on the server: nothing remembered is safe to show.
  if (method !== 'GET') forgetAnswers();

  if (!res.ok) {
    const error = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw Object.assign(new Error(error.message ?? error.error ?? `HTTP ${res.status}`), {
      status: res.status,
      code: error.error,
      details: error.details,
    });
  }

  return res.json();
}
