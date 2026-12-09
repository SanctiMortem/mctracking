jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * A mana ability with a mana cost of its own ("{1}, {T}: Add {R}{G}", a Signet): the phone asks
 * for the {1} first (the pay sheet), from the tap picker and from the Mana sheet alike, and the
 * mana it makes arrives only once that is paid. A plain "{T}: Add {G}" still needs no sheet.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { PaySheet } from '@/components/table/RulesPanel';

import { def, game } from './countedManaTable';

const SIGNET = def('Twin Signet', 'Artifact', '{1}, {T}: Add {R}{G}.', null, '{2}');

it('the tap picker and the Mana sheet both ask for the {1} before the Signet makes mana', async () => {
  const t = await game([SIGNET]);
  const [signet, forest] = t.onto('Twin Signet', 'Forest');
  t.nextTurn();
  const tap = t.r().tapAbilities(signet).find((a) => a.mana)!;
  expect(tap.cost).toBe('{1}');
  // From the Mana sheet's row for it.
  const src = t.r().floatSources(signet)[0];
  expect(src.cost).toBe('{1}');
  act(() => { t.r().floatMana(src); });
  expect(t.r().payAsk).toMatchObject({ kind: 'activate', iid: signet, total: 1 });
  expect(t.g().state.cards[signet].tapped).toBe(false);
  expect(t.pool()).toEqual({});
  // Pay it with the Forest: the Signet taps and its two mana float; the Forest's green is spent.
  const sheet = render(<PaySheet state={t.g().state} rules={t.r()} />);
  fireEvent.press(screen.getByText(/^Tap 1 and /));
  sheet.unmount();
  expect(t.r().error).toBeNull();
  expect(t.g().state.cards[forest].tapped).toBe(true);
  expect(t.g().state.cards[signet].tapped).toBe(true);
  expect(t.pool()).toEqual({ R: 1, G: 1 });
});

it('a plain "{T}: Add {G}" source still taps straight away', async () => {
  const t = await game([SIGNET]);
  const [forest] = t.onto('Forest');
  t.nextTurn();
  const src = t.r().floatSources(forest)[0];
  expect(src.cost).toBeUndefined();
  act(() => { t.r().floatMana(src); });
  expect(t.r().payAsk).toBeNull();
  expect(t.pool()).toEqual({ G: 1 });
});
