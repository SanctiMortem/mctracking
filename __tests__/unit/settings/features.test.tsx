/**
 * Settings → Features (build 1.1.0): the former Labs switches keep each device's current value,
 * because they are the same SecureStore keys; frames, new stats and Killed by are on for a new install;
 * AI features opens the consent screen on its first switch-on; sign-out forgets the AI keys.
 */
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('i18next', () => ({ t: (k: string) => k, language: 'en' }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ signOut: mockSignOut, getToken: jest.fn(async () => 't') }) }));
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  router: { push: (p: string) => mockRouter.push(p), replace: (p: string) => mockRouter.replace(p) },
}));
const mockSignOut = jest.fn(async () => {});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('@/hooks/useSettings', () => ({
  useSettings: () => ({
    settings: { swipeGesturesEnabled: true, requireCommander: false, defaultLifeTotal: 40, language: 'auto' },
    loading: false,
    error: null,
    saving: false,
    refresh: jest.fn(),
    patchSetting: jest.fn(),
  }),
}));
jest.mock('@/hooks/useResponsive', () => ({ useResponsive: () => ({ contentMaxWidth: null, contentPadding: 16 }) }));
jest.mock('@/contexts/AccountPlayerContext', () => ({ useAccountPlayer: () => ({ accountPlayer: null, setAccountPlayer: jest.fn() }) }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn() }));
jest.mock('@/constants/i18n', () => ({ __esModule: true, default: { changeLanguage: jest.fn() }, resolveLanguage: (l: string) => l }));
const mockSaveHitDrag = jest.fn(async (_on: boolean) => {});
jest.mock('@/services/trackerDesign', () => ({ saveHitDragEnabled: (on: boolean) => mockSaveHitDrag(on) }));
const mockPurge = jest.fn(async () => {});
jest.mock('@/services/recording/purge', () => ({ purgeRecordingData: () => mockPurge() }));
jest.mock('@/services/recording/recorder', () => ({ stopRecording: jest.fn(async () => {}) }));
const mockForgetPush = jest.fn(async () => {});
jest.mock('@/services/push', () => ({ forgetPushOnThisPhone: () => mockForgetPush() }));
jest.mock('@/components/recording/RecordingStorageRow', () => ({ RecordingStorageRow: () => null }));

import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import SettingsScreen from '@/app/settings';
import { AI_CONSENT_VERSION, answerAiConsent, ensureAiConsent } from '@/services/aiConsent';
import { forgetAiOnThisPhone, setSeatClaimsEnabled } from '@/services/labs/aiKeys';
import { FEATURE_SWITCHES } from '@/services/featureSwitches';

// The keys each switch used in Labs before 1.1.0 (services/labs/aiKeys.ts).
const OLD_KEYS = { frames: 'labs_frame_experiment', new_stats: 'labs_new_stats', killed_by: 'labs_killed_by', ai: 'labs_enabled' } as const;

beforeEach(() => {
  mockStore.clear();
  mockRouter.push.mockReset();
  mockSignOut.mockClear();
});

// The consent screen answers through answerAiConsent; these stand in for its two buttons.
const consentScreenAnswers = (yes: boolean) =>
  mockRouter.push.mockImplementation((path: string) => {
    if (path === '/ai-consent') answerAiConsent(yes);
  });

// Switches on for a new install (1.1.0); AI features stays off until consent.
const DEFAULT_ON = { frames: true, new_stats: true, killed_by: true, ai: false } as const;

describe('feature switches are the old Labs flags', () => {
  it('fresh install: frames, new stats and Killed by on; AI features off', async () => {
    for (const f of FEATURE_SWITCHES) {
      mockStore.clear();
      expect(await f.read()).toBe(DEFAULT_ON[f.id]);
    }
  });

  it('reads what a device already had: a stored on stays on, a stored off stays off', async () => {
    for (const f of FEATURE_SWITCHES) {
      mockStore.set(OLD_KEYS[f.id], '1');
      expect(await f.read()).toBe(true);
      await f.write(false);
      expect(await f.read()).toBe(false);
    }
  });

  it('writes the same key the rest of the app reads; off is remembered for default-on switches', async () => {
    for (const f of FEATURE_SWITCHES) {
      await f.write(true);
      expect(mockStore.get(OLD_KEYS[f.id])).toBe('1');
      await f.write(false);
      if (DEFAULT_ON[f.id]) expect(mockStore.get(OLD_KEYS[f.id])).toBe('0');
      else expect(mockStore.has(OLD_KEYS[f.id])).toBe(false);
    }
  });
});

describe('AI features consent', () => {
  it('opens the consent screen once; only its yes is remembered', async () => {
    consentScreenAnswers(false);
    expect(await ensureAiConsent()).toBe(false);
    expect(mockRouter.push).toHaveBeenCalledWith('/ai-consent');
    expect(mockStore.has('ai_consent_version')).toBe(false);
    consentScreenAnswers(true);
    expect(await ensureAiConsent()).toBe(true);
    expect(mockStore.get('ai_consent_version')).toBe(AI_CONSENT_VERSION);
    mockRouter.push.mockClear();
    expect(await ensureAiConsent()).toBe(true);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it('a yes to the old placeholder does not count', async () => {
    mockStore.set('ai_consent_version', 'placeholder-1');
    consentScreenAnswers(false);
    expect(await ensureAiConsent()).toBe(false);
    expect(mockRouter.push).toHaveBeenCalledWith('/ai-consent');
  });
});

describe('sign-out forgets the AI keys', () => {
  it('forgetAiOnThisPhone deletes both keys and the consent', async () => {
    mockStore.set('labs_anthropic_api_key', 'sk-ant-x');
    mockStore.set('labs_deepgram_api_key', 'dg-x');
    mockStore.set('ai_consent_version', AI_CONSENT_VERSION);
    await forgetAiOnThisPhone();
    expect(mockStore.has('labs_anthropic_api_key')).toBe(false);
    expect(mockStore.has('labs_deepgram_api_key')).toBe(false);
    expect(mockStore.has('ai_consent_version')).toBe(false);
  });

  it('signing out from Settings removes the keys before Clerk signs out', async () => {
    mockStore.set('labs_anthropic_api_key', 'sk-ant-x');
    mockStore.set('labs_deepgram_api_key', 'dg-x');
    let keysAtSignOut: boolean[] = [];
    mockSignOut.mockImplementationOnce(async () => {
      keysAtSignOut = [mockStore.has('labs_anthropic_api_key'), mockStore.has('labs_deepgram_api_key')];
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => void buttons?.[1]?.onPress?.());
    render(<SettingsScreen />);
    await act(async () => {});
    await act(async () => {
      fireEvent.press(screen.getByText('settings.signOut'));
    });
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(keysAtSignOut).toEqual([false, false]);
    expect(mockPurge).toHaveBeenCalled(); // R-D4: local audio and transcripts too
    expect(mockForgetPush).toHaveBeenCalled(); // R-PUSH3: the push token is invalidated
    alert.mockRestore();
  });
});

describe('Settings screen', () => {
  const switchOf = (label: string) => screen.getByLabelText(label);

  it('shows each device’s current values; key cards only with AI features on', async () => {
    mockStore.set('labs_new_stats', '1');
    mockStore.set('labs_killed_by', '0');
    render(<SettingsScreen />);
    await act(async () => {});
    expect(switchOf('settings.featureNewStats').props.value).toBe(true);
    expect(switchOf('settings.featureKilledBy').props.value).toBe(false);
    expect(switchOf('settings.featureFrames').props.value).toBe(true); // nothing stored: on
    expect(switchOf('settings.featureAi').props.value).toBe(false);
    expect(screen.queryByText('aiKeys.anthropicName')).toBeNull();
  });

  it('copies the account’s swipe switch to the phone when it loads; "Commander required" is gone', async () => {
    render(<SettingsScreen />);
    await act(async () => {});
    expect(switchOf('settings.swipeGestures').props.value).toBe(true);
    expect(screen.getByText('quickFixes.swipeHint')).toBeTruthy();
    expect(mockSaveHitDrag).toHaveBeenCalledWith(true);
    expect(screen.queryByText('settings.commanderRequired')).toBeNull();
  });

  it('turning AI features on asks for consent first, then shows the two key cards', async () => {
    consentScreenAnswers(true);
    render(<SettingsScreen />);
    await act(async () => {});
    await act(async () => {
      fireEvent(switchOf('settings.featureAi'), 'valueChange', true);
    });
    expect(mockRouter.push).toHaveBeenCalledWith('/ai-consent');
    expect(mockStore.get('labs_enabled')).toBe('1');
    expect(screen.getByText('aiKeys.anthropicName')).toBeTruthy();
    expect(screen.getByText('aiKeys.deepgramName')).toBeTruthy();
  });

  it('declining the consent leaves AI features off', async () => {
    consentScreenAnswers(false);
    render(<SettingsScreen />);
    await act(async () => {});
    await act(async () => {
      fireEvent(switchOf('settings.featureAi'), 'valueChange', true);
    });
    expect(mockStore.has('labs_enabled')).toBe(false);
    expect(switchOf('settings.featureAi').props.value).toBe(false);
  });
});

describe('"I have a seat code"', () => {
  it('shows only while Labs > Claim your seat is on, also when it changes underneath', async () => {
    render(<SettingsScreen />);
    await act(async () => {});
    expect(screen.queryByText('seat.settingsRow')).toBeNull();
    await act(() => setSeatClaimsEnabled(true));
    expect(screen.getByText('seat.settingsRow')).toBeTruthy();
    await act(() => setSeatClaimsEnabled(false));
    expect(screen.queryByText('seat.settingsRow')).toBeNull();
  });
});
