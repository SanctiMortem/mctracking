/**
 * Settings → Features (build 1.1.0): the former Labs switches keep each device's current value,
 * because they are the same SecureStore keys; AI features asks for consent on its first switch-on.
 */
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('i18next', () => ({ t: (k: string) => k, language: 'en' }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ signOut: jest.fn(), getToken: jest.fn(async () => 't') }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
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

import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import SettingsScreen from '@/app/settings';
import { AI_CONSENT_VERSION, ensureAiConsent } from '@/services/aiConsent';
import { FEATURE_SWITCHES } from '@/services/featureSwitches';

// The keys each switch used in Labs before 1.1.0 (services/labs/aiKeys.ts).
const OLD_KEYS = { frames: 'labs_frame_experiment', new_stats: 'labs_new_stats', killed_by: 'labs_killed_by', ai: 'labs_enabled' } as const;

beforeEach(() => mockStore.clear());

describe('feature switches are the old Labs flags', () => {
  it('reads what a device already had, for every switch', async () => {
    for (const f of FEATURE_SWITCHES) {
      mockStore.clear();
      expect(await f.read()).toBe(false); // new installs: off, as before
      mockStore.set(OLD_KEYS[f.id], '1');
      expect(await f.read()).toBe(true);
    }
  });

  it('writes the same key the rest of the app reads', async () => {
    for (const f of FEATURE_SWITCHES) {
      await f.write(true);
      expect(mockStore.get(OLD_KEYS[f.id])).toBe('1');
      await f.write(false);
      expect(mockStore.has(OLD_KEYS[f.id])).toBe(false);
    }
  });
});

describe('AI features consent (placeholder)', () => {
  it('asks once; a yes is remembered, a no turns nothing on', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    alert.mockImplementationOnce((_t, _m, buttons) => buttons?.[0]?.onPress?.()); // Cancel
    expect(await ensureAiConsent()).toBe(false);
    expect(mockStore.has('ai_consent_version')).toBe(false);
    alert.mockImplementationOnce((_t, _m, buttons) => buttons?.[1]?.onPress?.()); // Turn on
    expect(await ensureAiConsent()).toBe(true);
    expect(mockStore.get('ai_consent_version')).toBe(AI_CONSENT_VERSION);
    alert.mockClear();
    expect(await ensureAiConsent()).toBe(true);
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });
});

describe('Settings screen', () => {
  const switchOf = (label: string) => screen.getByLabelText(label);

  it('shows each device’s current values; key cards only with AI features on', async () => {
    mockStore.set('labs_new_stats', '1');
    mockStore.set('labs_killed_by', '1');
    render(<SettingsScreen />);
    await act(async () => {});
    expect(switchOf('settings.featureNewStats').props.value).toBe(true);
    expect(switchOf('settings.featureKilledBy').props.value).toBe(true);
    expect(switchOf('settings.featureFrames').props.value).toBe(false);
    expect(switchOf('settings.featureAi').props.value).toBe(false);
    expect(screen.queryByText('aiKeys.anthropicName')).toBeNull();
  });

  it('turning AI features on asks for consent first, then shows the two key cards', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    render(<SettingsScreen />);
    await act(async () => {});
    await act(async () => {
      fireEvent(switchOf('settings.featureAi'), 'valueChange', true);
    });
    expect(alert).toHaveBeenCalledTimes(1);
    expect(mockStore.get('labs_enabled')).toBe('1');
    expect(screen.getByText('aiKeys.anthropicName')).toBeTruthy();
    expect(screen.getByText('aiKeys.deepgramName')).toBeTruthy();
    alert.mockRestore();
  });

  it('declining the consent leaves AI features off', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[0]?.onPress?.());
    render(<SettingsScreen />);
    await act(async () => {});
    await act(async () => {
      fireEvent(switchOf('settings.featureAi'), 'valueChange', true);
    });
    expect(mockStore.has('labs_enabled')).toBe(false);
    expect(switchOf('settings.featureAi').props.value).toBe(false);
    alert.mockRestore();
  });
});
