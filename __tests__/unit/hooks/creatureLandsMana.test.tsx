jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/** PC-68 on the phone: a land that is a creature (earthbent) is the last one the pay sheet and the Mana sheet tap. */
import { act } from '@testing-library/react-native';

import { def, game } from './countedManaTable';

const LESSON = def('Earthbending Lesson', 'Sorcery', '', null, '{3}{G}');

async function earthbent() {
  const t = await game([LESSON]);
  const forests = t.onto('Forest', 'Forest', 'Forest');
  t.nextTurn();
  const card = (name: string) => { const iid = t.take(name); act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [iid], to: 'hand' }); }); return iid; };
  const lesson = card('Earthbending Lesson');
  act(() => { t.r().act({ kind: 'cast', seat: 0, iid: lesson, pay: { self: true } }); });
  for (let i = 0; i < 6 && (t.r().snap.pending || t.r().snap.stack.items.length); i++) {
    act(() => { t.r().act(t.r().snap.pending ? { kind: 'answer', seat: 0, answer: [forests[0]] } : { kind: 'pass', seat: 0 }); });
  }
  expect(t.g().state.cards[forests[0]].counters['+1/+1']).toBe(4);
  return { ...t, forests, card };
}

it('the pay sheet suggests the other Forests; the earthbent one only when it takes all three', async () => {
  const t = await earthbent();
  const bears = t.card('Grizzly Bears');
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: bears }); });
  expect(t.r().payAsk?.suggested?.slice().sort()).toEqual(t.forests.slice(1).sort());
  act(() => { t.r().closePay(); });
  const druid = t.card('Elvish Archdruid');
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: druid }); });
  // (All three are needed: paid with them at once, no sheet.)
  expect(t.r().payAsk).toBeNull();
  expect(t.forests.every((f) => t.g().state.cards[f].tapped)).toBe(true);
});

it('the Mana sheet: the earthbent Forest is a row of its own after the plain ones, so it is tapped last', async () => {
  const t = await earthbent();
  expect(t.r().floatSources().filter((f) => f.name === 'Forest').map((f) => [f.iids.length, !!f.alive])).toEqual([[2, false], [1, true]]);
  for (let n = 1; n <= 3; n++) {
    act(() => { t.r().floatMana(t.r().floatSources().find((f) => f.name === 'Forest')!); });
    expect([t.pool().G, !!t.g().state.cards[t.forests[0]].tapped]).toEqual([n, n === 3]);
  }
});
