/**
 * LABS — bring-your-own API keys for AI match narration (KEY-001).
 *
 * Everything under services/labs and app/labs.tsx is experimental and meant
 * to be deleted or promoted once narration is tuned.
 *
 * Keys live only on this phone, in its secure storage (expo-secure-store:
 * the iOS Keychain, Android Keystore-backed storage). They are never
 * sent to our backend, never logged, and never put in an error message. The
 * phone calls Deepgram and Anthropic directly with them (ADR-009).
 *
 * Anthropic is called over plain HTTP here on purpose: the official
 * TypeScript SDK does not support React Native.
 */
import * as SecureStore from 'expo-secure-store';

import { clearAiConsent } from '@/services/aiConsent';

export type AiProvider = 'anthropic' | 'deepgram';

const KEY_NAMES: Record<AiProvider, string> = {
  anthropic: 'labs_anthropic_api_key',
  deepgram: 'labs_deepgram_api_key',
};
const LABS_ENABLED = 'labs_enabled';

/** Where each key is created — opened in the browser from the Labs screen. */
export const KEY_CONSOLE_URLS: Record<AiProvider, string> = {
  anthropic: 'https://platform.claude.com/settings/keys',
  deepgram: 'https://console.deepgram.com/',
};

export async function getAiKey(provider: AiProvider): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY_NAMES[provider]);
  } catch {
    return null;
  }
}

export async function saveAiKey(provider: AiProvider, key: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_NAMES[provider], key.trim());
}

export async function removeAiKey(provider: AiProvider): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_NAMES[provider]);
}

/**
 * Sign-out and account deletion: delete both keys and the AI consent from this phone, so the next
 * person signed in here starts with none. Never throws (a key that is not there is fine).
 * On iPhone, Keychain items can outlive an uninstall; this runs only on sign-out / deletion.
 */
export async function forgetAiOnThisPhone(): Promise<void> {
  for (const provider of Object.keys(KEY_NAMES) as AiProvider[]) {
    try {
      await removeAiKey(provider);
    } catch {
      // nothing stored
    }
  }
  await clearAiConsent();
}

/** "…a1B2" — enough to recognise a key without showing it. */
export function maskKey(key: string): string {
  return `…${key.slice(-4)}`;
}

export async function isLabsEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(LABS_ENABLED)) === '1';
  } catch {
    return false;
  }
}

export async function setLabsEnabled(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.setItemAsync(LABS_ENABLED, '1');
  else await SecureStore.deleteItemAsync(LABS_ENABLED);
}

/**
 * Switches that are ON for a new install (1.1.0): no stored value means on.
 * Turning one off stores '0' (not a delete), so a stored off stays off.
 * '1' still means on, as 1.0.2 wrote it.
 * Edge: 1.0.2 deleted the key when a switch went off, so a phone that turned
 * one off on 1.0.2 has nothing stored and reads as on after 1.1.0.
 */
async function readDefaultOn(key: string): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(key)) !== '0';
  } catch {
    return true;
  }
}

async function writeDefaultOn(key: string, enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(key, enabled ? '1' : '0');
}

/** Labs: experimental player frames (casual matches and account matches). */
const FRAME_EXPERIMENT = 'labs_frame_experiment';

export async function isFrameExperimentEnabled(): Promise<boolean> {
  return readDefaultOn(FRAME_EXPERIMENT);
}

export async function setFrameExperimentEnabled(enabled: boolean): Promise<void> {
  await writeDefaultOn(FRAME_EXPERIMENT, enabled);
}

/** Labs: stats v2 (services/stats2) on the stats screens of this device. */
const NEW_STATS = 'labs_new_stats';

export async function isNewStatsEnabled(): Promise<boolean> {
  return readDefaultOn(NEW_STATS);
}

export async function setNewStatsEnabled(enabled: boolean): Promise<void> {
  await writeDefaultOn(NEW_STATS, enabled);
}

/**
 * Labs: "Killed by" panel in a dead player's frame (account matches only).
 * Needs migration 0016 on the server; without it the panel stays hidden.
 */
const KILLED_BY = 'labs_killed_by';

export async function isKilledByEnabled(): Promise<boolean> {
  return readDefaultOn(KILLED_BY);
}

export async function setKilledByEnabled(enabled: boolean): Promise<void> {
  await writeDefaultOn(KILLED_BY, enabled);
}

/**
 * Labs: virtual table — play a deck solo on a virtual board (goldfish).
 * Phase 1 of docs/VIRTUAL_TABLE_PLAN.md; adds a button on the deck screen.
 */
const VIRTUAL_TABLE = 'labs_virtual_table';

export async function isVirtualTableEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(VIRTUAL_TABLE)) === '1';
  } catch {
    return false;
  }
}

export async function setVirtualTableEnabled(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.setItemAsync(VIRTUAL_TABLE, '1');
  else await SecureStore.deleteItemAsync(VIRTUAL_TABLE);
}

const RULES_ENGINE = 'labs_rules_engine';

/** Virtual table: the rules engine proposes what cards do (stack, triggers, questions). Off by default. */
export async function isRulesEngineEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(RULES_ENGINE)) === '1';
  } catch {
    return false;
  }
}

export async function setRulesEngineEnabled(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.setItemAsync(RULES_ENGINE, '1');
  else await SecureStore.deleteItemAsync(RULES_ENGINE);
}

const AI_OPPONENT = 'labs_ai_opponent';

/** Virtual table, with the rules engine: "Play this deck solo" offers a computer opponent. Off by default. */
export async function isAiOpponentEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(AI_OPPONENT)) === '1';
  } catch {
    return false;
  }
}

export async function setAiOpponentEnabled(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.setItemAsync(AI_OPPONENT, '1');
  else await SecureStore.deleteItemAsync(AI_OPPONENT);
}

const NEW_SETUP = 'labs_new_setup';

/** Match setup with a row per seat (components/match/setup). Off by default: the current setup stays. */
export async function isNewSetupEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(NEW_SETUP)) === '1';
  } catch {
    return false;
  }
}

export async function setNewSetupEnabled(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.setItemAsync(NEW_SETUP, '1');
  else await SecureStore.deleteItemAsync(NEW_SETUP);
}

const SEAT_CLAIMS = 'labs_seat_claims';
const seatClaimsListeners = new Set<() => void>();

/** "Claim your seat": both ends of it, sending a code and pasting one. Off by default. */
export async function isSeatClaimsEnabled(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(SEAT_CLAIMS)) === '1';
  } catch {
    return false;
  }
}

export async function setSeatClaimsEnabled(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.setItemAsync(SEAT_CLAIMS, '1');
  else await SecureStore.deleteItemAsync(SEAT_CLAIMS);
  seatClaimsListeners.forEach((listener) => listener());
}

export function onSeatClaimsChange(listener: () => void): () => void {
  seatClaimsListeners.add(listener);
  return () => void seatClaimsListeners.delete(listener);
}

/** `code` lets a translated screen word the failure; `message` is the English text (Labs, logs). */
export type KeyTestFailure = 'empty' | 'rejected' | 'rate_limited' | 'http' | 'timeout' | 'network';
export type KeyTestResult = { ok: true } | { ok: false; code: KeyTestFailure; message: string; status?: number; reason?: string };

const TEST_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks a key with a request that costs nothing: listing one model for
 * Anthropic, listing projects for Deepgram.
 */
export async function testAiKey(provider: AiProvider, key: string): Promise<KeyTestResult> {
  const trimmed = key.trim();
  if (!trimmed) return { ok: false, code: 'empty', message: 'Enter a key first.' };

  try {
    const res =
      provider === 'anthropic'
        ? await fetchWithTimeout('https://api.anthropic.com/v1/models?limit=1', {
            headers: { 'x-api-key': trimmed, 'anthropic-version': '2026-10-21' },
          })
        : await fetchWithTimeout('https://api.deepgram.com/v1/projects', {
            headers: { Authorization: `Token ${trimmed}` },
          });

    if (res.ok) return { ok: true };
    if (res.status === 401 || res.status === 403) {
      return { ok: false, code: 'rejected', message: 'The key was rejected. Check that it was copied in full.' };
    }
    if (res.status === 429) {
      return { ok: false, code: 'rate_limited', message: 'Rate limited. The key may be fine — try again in a minute.' };
    }
    // Show the provider's own reason (e.g. "credit balance too low", "invalid header"), never the key.
    let reason = '';
    try {
      const body = (await res.json()) as { error?: { type?: string; message?: string }; err_msg?: string; message?: string };
      const raw = body?.error?.message ?? body?.err_msg ?? body?.message ?? body?.error?.type ?? '';
      reason = String(raw).split(trimmed).join('***').slice(0, 160);
    } catch {
      // not JSON: an edge error page, often a malformed request (stray characters in the pasted key)
      reason = 'The request was not accepted as sent. Check the key has no spaces, line breaks or extra text.';
    }
    return {
      ok: false,
      code: 'http',
      status: res.status,
      reason: reason || undefined,
      message: `The service answered with an error (HTTP ${res.status}).${reason ? ` ${reason}` : ''}`,
    };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return {
      ok: false,
      code: aborted ? 'timeout' : 'network',
      message: aborted ? 'The request timed out. Check your connection.' : 'Could not reach the service. Check your connection.',
    };
  }
}
