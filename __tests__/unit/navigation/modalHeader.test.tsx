/**
 * A screen that opens as a modal must not switch its native header on or off once it is open. On iOS
 * react-native-screens then rebuilds the whole screen; the rebuilt screen has lost the switch, sets it
 * again, and so on for ever: New match with Labs "New match setup" on crashed the phone that way
 * (develop d77734c5). The web preview has no native header, so it never shows there.
 *
 * These tests use the real router and native stack. The header belongs in app/_layout.tsx.
 */
import fs from 'node:fs';
import path from 'node:path';

import { Text } from 'react-native';
import { act } from '@testing-library/react-native';
import { router, Stack } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';

let mockNewSetup = true;
const mockReads = jest.fn();
jest.mock('@/services/labs/aiKeys', () => ({
  // Read once each time the screen is built. Stops answering after 50, so a loop fails instead of hanging.
  isNewSetupEnabled: () => {
    mockReads();
    return mockReads.mock.calls.length > 50 ? new Promise(() => {}) : Promise.resolve(mockNewSetup);
  },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/contexts/GroupContext', () => ({ useGroupContext: () => ({ contextReady: true }) }));
jest.mock('@/components/match/setup/useAgainMatch', () => ({
  useAgainMatch: () => ({ state: 'none', match: null, retry: jest.fn(), skip: jest.fn() }),
}));
jest.mock('@/services/matchLayout', () => ({ saveMatchLayout: jest.fn() }));
jest.mock('@/components/match/setup/QuickSetupForm', () => {
  const { Text: T } = require('react-native');
  return { QuickSetupForm: () => <T>new form</T> };
});
jest.mock('@/components/match/MatchSetupForm', () => {
  const { Text: T } = require('react-native');
  return { MatchSetupForm: () => <T>current form</T> };
});

import MatchSetupScreen from '@/app/match/setup';

async function openSetup(headerShown: boolean) {
  renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="match/setup" options={{ headerShown, presentation: 'fullScreenModal' }} />
      </Stack>
    ),
    index: () => <Text>home</Text>,
    'match/setup': MatchSetupScreen,
  });
  act(() => router.push('/match/setup' as never));
  for (let i = 0; i < 120; i++) await act(async () => {});
}

beforeEach(() => mockReads.mockClear());

// With the native header on is how the route was set up when it crashed.
test.each([
  [true, false, 'new form'],
  [true, true, 'new form'],
  [false, false, 'current form'],
  [false, true, 'current form'],
])('match setup (new: %s, native header: %s) opens once and stays', async (newSetup, header, text) => {
  mockNewSetup = newSetup;
  await openSetup(header);
  expect(screen.getByText(text)).toBeTruthy();
  expect(mockReads).toHaveBeenCalledTimes(1);
});

const root = path.resolve(__dirname, '../../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
/** [route, options] of every screen app/_layout.tsx opens as anything but a normal page. */
const modals = [...read('app/_layout.tsx').matchAll(/<Stack\.Screen\s+name="([^"]+)"\s+options=\{\{([\s\S]*?)\}\}\s*\/>/g)]
  .filter(([, , options]) => /presentation: '(?!card)/.test(options))
  .map(([, route, options]) => [route, options] as const);

test('the modals are found', () => {
  expect(modals.map(([route]) => route)).toEqual(
    expect.arrayContaining(['match/setup', 'match/casual', 'match/[id]/tracker', 'match/[id]/close', 'match/[id]/record', 'guest']),
  );
});

test.each(modals)('%s: no native header, and the screen never touches it', (route, options) => {
  expect(options).toContain('headerShown: false');
  expect(read(`app/${route}.tsx`)).not.toMatch(/<Stack\.Screen|setOptions\(/);
});
