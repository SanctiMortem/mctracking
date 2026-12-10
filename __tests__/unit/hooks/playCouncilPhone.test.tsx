jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * Play council (docs/PLAY_COUNCIL.md), on the phone's own hook.
 * PC-02: the pay sheet doesn't offer (or suggest) a mana source whose "activate only if …" doesn't
 * hold (602.5b): the engine would refuse the whole cast.
 */
import { act } from '@testing-library/react-native';

import { def, game } from './countedManaTable';

const TEMPLE = def('Old Temple', 'Land', '{T}: Add {C}{C}. Activate only if you control five or more lands.', null, '');

it('PC-02: a land that taps "only if you control five or more lands" is no source with three lands, and is one with five', async () => {
  const t = await game([TEMPLE]);
  const [temple] = t.onto('Old Temple', 'Forest', 'Forest');
  t.nextTurn();
  const bear = t.take('Grizzly Bears');
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [bear], to: 'hand' }); });
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: bear }); });
  const ask = t.r().payAsk!;
  expect(ask.sources.map((s) => s.iid)).not.toContain(temple);
  expect(ask.suggested).not.toContain(temple);
  expect(ask.suggested).toHaveLength(2);
  act(() => { t.r().closePay(); });
  // Five lands: now it is a source.
  t.onto('Forest', 'Forest');
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: bear }); });
  expect(t.r().payAsk!.sources.map((s) => s.iid)).toContain(temple);
});
