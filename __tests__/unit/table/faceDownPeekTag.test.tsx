/**
 * Your own face-down permanents were identical backs on the board (audit H-10): you tapped each to learn
 * which was which. Now each carries its name in a small tag on YOUR phone only (708.5: only its controller
 * may look); another player's face-down permanent never does, on any phone. Made-up cards.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap, draggable }: { children: unknown; iid: string; onTap: (i: string) => void; draggable: boolean }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, accessibilityHint: draggable ? 'draggable' : 'fixed', onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { render, screen } from '@testing-library/react-native';

import { apply, createTable, type CardDef, type TableDeck, type TableEvent, type TableState } from '@/game';
import { viewFor } from '@/game/view';
import { TableBoard } from '@/components/table/GoldfishTable';

const d = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Shade', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] });
const deck = (c: CardDef): TableDeck => ({ deckId: c.name, name: c.name, commanders: [], library: [{ def: c, quantity: 3 }] });

function table() {
  let s = createTable([{ name: 'Gabo', deck: deck(d('Quiet Shade')) }, { name: 'Ana', deck: deck(d('Secret Owl')) }]);
  for (const p of s.players) s = apply(s, { type: 'keep', seat: p.seat } as TableEvent);
  const mine = s.players[0].zones.library[0];
  const theirs = s.players[1].zones.library[0];
  s = apply(s, { type: 'move', seat: 0, iids: [mine], to: 'battlefield' });
  s = apply(s, { type: 'flip', seat: 0, iid: mine, faceDown: true });
  s = apply(s, { type: 'move', seat: 1, iids: [theirs], to: 'battlefield' });
  s = apply(s, { type: 'flip', seat: 1, iid: theirs, faceDown: true });
  return { s, mine, theirs };
}
const board = (s: TableState) => render(<TableBoard game={{ state: s, log: [], canUndo: false, dispatch: () => true, undo: () => {} }} deck={deck(d('Quiet Shade'))} onExit={() => {}} searchTokens={async () => []} />);

it('my face-down permanent: its name in a small tag on my phone', () => {
  const { s, mine, theirs } = table();
  board(viewFor(s, 0));
  expect(screen.getByTestId(`peek-tag-${mine}`)).toBeTruthy();
  expect(screen.getByText('◉ Quiet Shade')).toBeTruthy();
  expect(screen.queryByTestId(`peek-tag-${theirs}`)).toBeNull();
  expect(screen.queryByText(/Secret Owl/)).toBeNull();
});

it("solo, unredacted state: the other seat's face-down card still has no tag", () => {
  const { s, theirs } = table();
  board(s);
  expect(screen.queryByTestId(`peek-tag-${theirs}`)).toBeNull();
  expect(screen.queryByText(/Secret Owl/)).toBeNull();
});
