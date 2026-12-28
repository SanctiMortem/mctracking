/** The update bar: when it checks, what it shows, and that it only restarts by itself right after an untouched launch. */
const mockEn = require('../../../locales/en.json');
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k.split('.').reduce((o: any, p) => o?.[p], mockEn) ?? k }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => {
  const same = (v: unknown) => v;
  return {
    __esModule: true,
    default: { View: require('react-native').View },
    cancelAnimation: () => {}, Easing: { inOut: same, quad: same },
    useAnimatedStyle: (f: () => object) => f(), useSharedValue: (value: number) => ({ value }), withRepeat: same, withTiming: same,
  };
});
let mockSegments = ['(tabs)'];
jest.mock('expo-router', () => ({ useSegments: () => mockSegments }));
const mockIdle = { isDownloading: false, isUpdatePending: false, restartCount: 0, downloadProgress: 0 };
let mockState: Record<string, unknown> = mockIdle;
const mockUpdates = {
  isEnabled: true,
  useUpdates: () => mockState,
  checkForUpdateAsync: jest.fn(async () => ({ isAvailable: true, manifest: { id: 'new' } })),
  fetchUpdateAsync: jest.fn(async () => ({})),
  reloadAsync: jest.fn(async () => {}),
};

import { AppState, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { UpdateBar } from '@/components/UpdateBar';
import { barAllowed, barView, canApplyQuietly, CHECK_EVERY_MS, launchState, noteTouch, shouldCheck } from '@/services/appUpdate';

const load = jest.fn(async () => mockUpdates as any);
const pending = { ...mockIdle, isUpdatePending: true, downloadedUpdate: { updateId: 'u1' } };
const show = async () => {
  render(<UpdateBar enabled load={load} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};
let onAppState: (s: string) => void;

beforeEach(() => {
  jest.clearAllMocks();
  mockSegments = ['(tabs)'];
  mockState = mockIdle;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: any) => {
    onAppState = fn;
    return { remove: jest.fn() };
  }) as any);
});

describe('rules', () => {
  it('checks at most every 30 minutes', () => {
    expect(shouldCheck(5, null)).toBe(true);
    expect(shouldCheck(CHECK_EVERY_MS - 1, 0)).toBe(false);
    expect(shouldCheck(CHECK_EVERY_MS, 0)).toBe(true);
  });

  it('restarts by itself only within 3 s of an untouched cold launch, outside a match', () => {
    const ok = { now: 2900, launchedAt: 0, touched: false, restartCount: 0, segments: ['(tabs)'] };
    expect(canApplyQuietly(ok)).toBe(true);
    for (const change of [{ now: 3001 }, { touched: true }, { restartCount: 1 }, { segments: ['match', '[id]', 'tracker'] }, { segments: ['guest'] }, { segments: ['table'] }]) {
      expect(canApplyQuietly({ ...ok, ...change })).toBe(false);
    }
  });

  it('stays hidden outside the tabs', () => {
    expect(barAllowed(['(tabs)', 'decks'])).toBe(true);
    for (const s of [['match', 'casual'], ['guest'], ['table', 'live'], ['auth'], []]) expect(barAllowed(s)).toBe(false);
  });

  it('while it downloads, says so', () => {
    expect(
      barView({ allowed: true, isDownloading: true, isUpdatePending: false, readyId: 'x', dismissedId: null }),
    ).toEqual({ kind: 'downloading' });
  });
});

describe('UpdateBar', () => {
  it('does nothing in development', async () => {
    render(<UpdateBar load={load} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it('a phone without the native module: no bar, no crash', async () => {
    load.mockRejectedValueOnce(new Error("Cannot find native module 'ExpoUpdates'"));
    await show();
    expect(screen.queryByTestId('update-bar')).toBeNull();
  });

  it('ready at once after an untouched launch: applies by itself', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(launchState().launchedAt + 2000);
    mockState = pending;
    await show();
    now.mockRestore();
    expect(mockUpdates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it('a cold launch: expo-updates is already looking, so the bar does not ask a second time', async () => {
    mockState = { ...mockIdle, isStartupProcedureRunning: true };
    await show();
    await act(async () => onAppState('active'));
    screen.unmount();
    mockState = { ...mockIdle, lastCheckForUpdateTimeSinceRestart: new Date() };
    await show();
    expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it('a download that failed is tried again on the next return, not half an hour later', async () => {
    mockState = { ...mockIdle, isStartupProcedureRunning: true, isDownloading: true };
    await show();
    mockState = { ...mockIdle, downloadError: new Error('timed out') };
    screen.rerender(<UpdateBar enabled load={load} />);
    expect(mockUpdates.fetchUpdateAsync).not.toHaveBeenCalled();
    await act(async () => onAppState('active'));
    expect(mockUpdates.fetchUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it('a check that failed is tried again on the next return', async () => {
    mockUpdates.checkForUpdateAsync.mockRejectedValueOnce(new Error('offline'));
    await show();
    await act(async () => onAppState('active'));
    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });

  it('an update already on the phone is not downloaded again; a newer one is', async () => {
    noteTouch();
    mockState = pending;
    mockUpdates.checkForUpdateAsync.mockResolvedValueOnce({ isAvailable: true, manifest: { id: 'u1' } } as any);
    await show();
    expect(mockUpdates.fetchUpdateAsync).not.toHaveBeenCalled();
    screen.unmount();
    mockUpdates.checkForUpdateAsync.mockResolvedValueOnce({ isAvailable: true, manifest: { id: 'u2' } } as any);
    await show();
    expect(mockUpdates.fetchUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it('checks and downloads on launch, and not again when the app comes straight back', async () => {
    await show();
    expect(mockUpdates.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    await act(async () => onAppState('active'));
    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    const later = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + CHECK_EVERY_MS);
    await act(async () => onAppState('active'));
    expect(mockUpdates.checkForUpdateAsync).toHaveBeenCalledTimes(2);
    later.mockRestore();
  });

  it('shows the download above the tab bar and lets taps through', async () => {
    mockState = { ...mockIdle, isDownloading: true, downloadProgress: 0.97 };
    await show();
    // The number expo-updates gives is not how far the download is: it is never shown.
    expect(screen.getByTestId('update-line').props.accessibilityValue).toBeUndefined();
    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.getByText(/Keep the app open/)).toBeTruthy();
    const bar = screen.getByTestId('update-bar');
    expect(bar.props.pointerEvents).toBe('none');
    expect(StyleSheet.flatten(bar.props.style).bottom).toBeGreaterThanOrEqual(34 + 49);
  });

  // Order matters from here: noteTouch() cannot be undone within the module.
  it('ready after a touch: waits for Restart; Later hides it', async () => {
    noteTouch();
    mockState = pending;
    await show();
    expect(mockUpdates.reloadAsync).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText('Later'));
    expect(screen.queryByText('Update ready')).toBeNull();
    screen.unmount();
    await show();
    await act(async () => { fireEvent.press(screen.getByText('Restart')); });
    expect(mockUpdates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it('ready during a match: shows only after it', async () => {
    mockSegments = ['match', '[id]', 'tracker'];
    mockState = pending;
    await show();
    expect(screen.queryByText('Update ready')).toBeNull();
    mockSegments = ['(tabs)'];
    screen.rerender(<UpdateBar enabled load={load} />);
    expect(screen.queryByText('Update ready')).toBeTruthy();
  });
});
