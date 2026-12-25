jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap, onLongPress }: { children: unknown; iid: string; onTap: (i: string) => void; onLongPress?: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid), onLongPress: () => onLongPress?.(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * The Mana sheet on the board (the phone's path: useGoldfish + useRulesEngine, records by name, the

/**
 * Gabo tapped Fabled Passage and it only tapped: the focus panel's main button was a plain "Tap",
 * and he did the rest by hand (searched his library: "to hand or battlefield?", sacrificed it last).
 * With the rules engine on, the panel leads with the card's {T} ability; "Just tap" stays as the escape hatch.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { def, game } from './countedManaTable';

const PASSAGE = def('Fabled Passage', 'Land', '{T}, Sacrifice Fabled Passage: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle. Then if you control four or more lands, untap that land.', null, '');

it("tapping Fabled Passage on the board offers its ability first: Activate → sacrificed, then the search (basic, to the battlefield, no 'hand or battlefield')", async () => {
  const t = await game([PASSAGE]);
  const [passage] = t.onto('Fabled Passage', 'Forest', 'Forest', 'Forest');
  t.nextTurn();
  const ui = render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  const redraw = () => ui.rerender(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { width: 400, height: 800 } } });
  fireEvent.press(screen.getByTestId(`card-${passage}`));
  redraw();
  expect(screen.getByText(/^Just tap/)).toBeTruthy();
  fireEvent.press(screen.getByText("Activate"));
  redraw();
  expect(t.g().state.players[0].zones.graveyard).toContain(passage);
  expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Fabled Passage']);
  act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  const q = t.r().snap.private['0']?.question as { kind: string; to: string; among: string[] };
  expect(q).toMatchObject({ kind: 'search', to: 'battlefield' });
  const island = q.among[0];
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [island] }); });
  expect(t.g().state.players[0].zones.battlefield).toContain(island);
  expect(t.g().state.cards[island].tapped).toBe(false); // 3 Forests + it = 4 lands
});

it('a Forest held open leads with Mana (into the floating pool); Just tap is still there', async () => {
  const t = await game();
  const [forest] = t.onto('Forest');
  const ui = render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { width: 400, height: 800 } } });
  fireEvent(screen.getByTestId(`card-${forest}`), 'longPress');
  ui.rerender(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  expect(screen.getByText(/^Just tap/)).toBeTruthy();
  // The step line (under the table) has "Mana" too; the focus panel's comes before it.
  const manas = screen.getAllByText("Mana");
  expect(manas).toHaveLength(2);
  fireEvent.press(manas[0]);
  expect(t.r().manaSheet).toBe(forest);
});

it('a pile of Forests: one tap each for mana, the next untapped one always in front; a tap on a tapped one takes it back, mana too', async () => {
  const t = await game();
  const forests = t.onto('Forest', 'Forest', 'Forest');
  const board = () => <TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />;
  const ui = render(board());
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { width: 400, height: 800 } } });
  const tapped = () => forests.filter((id) => t.g().state.cards[id].tapped);
  const green = () => t.r().snap.pool?.['0']?.G ?? 0;
  const press = (want: boolean) => {
    // Drawn back to front: the last one of that kind is the one the finger meets.
    const drawn = screen.getAllByTestId(/^card-/).map((e) => String(e.props.testID).slice(5)).filter((id) => forests.includes(id) && t.g().state.cards[id].tapped === want);
    fireEvent.press(screen.getByTestId(`card-${drawn[drawn.length - 1]}`));
    ui.rerender(board());
  };
  for (const n of [1, 2, 3]) { press(false); expect([tapped().length, green()]).toEqual([n, n]); }
  press(true);
  expect([tapped().length, green()]).toEqual([2, 2]);
  press(true);
  expect([tapped().length, green()]).toEqual([1, 1]);
  expect(screen.queryByText(/^Just tap/)).toBeNull();
});
