/**
 * The AI consent screen (app/ai-consent.tsx): only its "Turn on AI features" tap is a yes; Not now
 * or leaving the screen is a no. Nothing goes to Claude (stats report, roast) without that yes.
 */
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const mockRouter = { push: jest.fn(), dismiss: jest.fn(), back: jest.fn(), canDismiss: () => true };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  router: { push: (p: string) => mockRouter.push(p) },
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import AiConsentScreen from '@/app/ai-consent';
import { AI_CONSENT_VERSION, ensureAiConsent } from '@/services/aiConsent';
import { runRoast } from '@/services/labs/roast';
import { runStatsReport, runSummary } from '@/services/labs/statsReport';

beforeEach(() => {
  mockStore.clear();
  mockRouter.push.mockReset();
  (global as any).fetch = jest.fn();
});

it('names both companies and has two real choices', () => {
  render(<AiConsentScreen />);
  for (const k of ['aiConsent.anthropic', 'aiConsent.deepgram', 'aiConsent.accept', 'aiConsent.decline']) {
    expect(screen.getByText(new RegExp(k.replace('.', '\\.')))).toBeTruthy();
  }
});

it('the accept tap is a yes and is remembered', async () => {
  mockRouter.push.mockImplementation(() => {
    render(<AiConsentScreen />);
    fireEvent.press(screen.getByTestId('ai-consent-accept'));
  });
  expect(await ensureAiConsent()).toBe(true);
  expect(mockStore.get('ai_consent_version')).toBe(AI_CONSENT_VERSION);
});

it('Not now is a no', async () => {
  mockRouter.push.mockImplementation(() => {
    render(<AiConsentScreen />);
    fireEvent.press(screen.getByTestId('ai-consent-decline'));
  });
  expect(await ensureAiConsent()).toBe(false);
  expect(mockStore.has('ai_consent_version')).toBe(false);
});

it('leaving the screen without a tap (back, swipe) is a no', async () => {
  mockRouter.push.mockImplementation(() => {
    render(<AiConsentScreen />).unmount();
  });
  expect(await ensureAiConsent()).toBe(false);
});

it('without consent the stats report and the roast send nothing, even with a key', async () => {
  mockStore.set('labs_anthropic_api_key', 'sk-ant-test');
  expect(await runStatsReport({} as never, 'en')).toEqual({ ok: false, reason: 'no_consent' });
  expect(await runSummary({} as never, 'en')).toBeNull();
  expect(await runRoast({} as never, [], 'short', 'en')).toEqual({ ok: false, reason: 'no_consent' });
  expect((global as any).fetch).not.toHaveBeenCalled();
});
