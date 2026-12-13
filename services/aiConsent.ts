/**
 * AI FEATURES CONSENT: the one place that asks before anything is sent to Anthropic or Deepgram.
 *
 * The screen is app/ai-consent.tsx, with the copy of docs/legal/APP_REVIEW_NOTES_1_1_0.md §3
 * (locales `aiConsent.*`), revision of 2026-12-11: no age line; "What we keep" names the transcript
 * (on our server, at most 10 days) and the short quotes in approved explanations. It names both companies and what each receives, has two
 * real choices, and resolves true only on the "Turn on AI features" tap; Not now, back, a swipe
 * down or leaving the screen any other way is a no.
 *
 * 2026-12-12: the Anthropic line names the computer's game plan (LABS Smart AI) as another use of the decklists it
 * already lists; same company, same data, so the version was not bumped (the lead was told).
 *
 * Asked: on turning AI features on in Settings, and before a stats report or a roast, on a device
 * that has not accepted AI_CONSENT_VERSION. Bumping the version asks everyone again (it was
 * 'placeholder-1' before the real copy, so everyone who said yes to the placeholder is asked again).
 */
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';

// '2' (2026-12-11): one consent flow with the final legal copy (APP_REVIEW_NOTES_1_1_0.md §3, recorder
// branch merged). Anyone who accepted '1' on a test build is asked again.
export const AI_CONSENT_VERSION = '2';
const STORE_KEY = 'ai_consent_version';

export async function hasAiConsent(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(STORE_KEY)) === AI_CONSENT_VERSION;
  } catch {
    return false;
  }
}

async function recordAiConsent(): Promise<void> {
  await SecureStore.setItemAsync(STORE_KEY, AI_CONSENT_VERSION);
}

/** Forget the consent (sign-out, account deletion): the next person on this phone is asked. */
export async function clearAiConsent(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(STORE_KEY);
  } catch {
    // nothing stored
  }
}

let pending: ((yes: boolean) => void) | null = null;

/**
 * Called by the consent screen: true only from its affirmative button. A second call, or a call
 * with nothing waiting, does nothing.
 */
export function answerAiConsent(yes: boolean): void {
  const resolve = pending;
  pending = null;
  resolve?.(yes);
}

/** Open the consent screen and wait for its answer. */
function askAiConsent(): Promise<boolean> {
  answerAiConsent(false); // a screen left open from before counts as a no
  return new Promise((resolve) => {
    pending = resolve;
    router.push('/ai-consent');
  });
}

/** Call before turning AI features on or sending anything to an AI. True: go ahead. */
export async function ensureAiConsent(): Promise<boolean> {
  if (await hasAiConsent()) return true;
  const yes = await askAiConsent();
  if (yes) await recordAiConsent();
  return yes;
}
