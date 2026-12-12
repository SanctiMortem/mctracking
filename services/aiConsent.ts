/**
 * AI FEATURES CONSENT: the one place the first switch-on of "AI features" asks for consent.
 *
 * PLACEHOLDER. The real consent screen and its copy come from docs/planning/M2/PRIVACY_REQUIREMENTS.md
 * and docs/legal/ (being written in another session). When they land:
 *   1. replace `askAiConsent` with the real screen (it must resolve true only on an explicit yes);
 *   2. bump AI_CONSENT_VERSION so everyone who accepted the placeholder is asked again.
 *
 * Who is asked: only someone turning AI features ON whose device has not accepted this version.
 * People who already had AI features on before 1.1.0 are not asked until they switch it off and on
 * again, or until the version is bumped (decide that with the real copy).
 */
import { Alert } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import i18n from 'i18next';

export const AI_CONSENT_VERSION = 'placeholder-1';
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

/** The placeholder consent: a plain explanation with Cancel / Turn on. */
function askAiConsent(): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      i18n.t('settings.aiConsentTitle'),
      i18n.t('settings.aiConsentBody'),
      [
        { text: i18n.t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
        { text: i18n.t('settings.aiConsentAccept'), onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Call before turning AI features on. True: go ahead (consent given now or before). */
export async function ensureAiConsent(): Promise<boolean> {
  if (await hasAiConsent()) return true;
  const yes = await askAiConsent();
  if (yes) await recordAiConsent();
  return yes;
}
