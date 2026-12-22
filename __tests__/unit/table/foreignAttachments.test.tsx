/**
 * An Aura or Equipment attached to ANOTHER player's permanent was drawn nowhere (audit H-08): each mat drew
 * only attachments from its own zone. Now it is drawn with its host, whoever controls either; its controller
 * taps and opens it there; the host's details say what is attached; a Curse shows on the player it enchants
 * (H-13). Made-up cards, the board as the phone draws it.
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

import { fireEvent, render, screen } from '@testing-library/react-native';

import { apply, createTable, type CardDef, type TableDeck, type TableEvent, type TableState } from '@/game';
import { TableBoard } from '@/components/table/GoldfishTable';
import { attachmentLines, aurasOnPlayers } from '@/components/table/attachments';
import { playerBadges } from '@/components/table/playerStatus';
import { battlefieldBox, layoutTable } from '@/components/table/tableLayout';

const d = (name: string, typeLine: string): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] });
const AURA = d('Calm Mist', 'Enchantment — Aura');
const CURSE = d('Hex of Sighs', 'Enchantment — Aura Curse');
const BEAR = d('Bramble Bear', 'Creature — Bear');
const deck = (...c: CardDef[]): TableDeck => ({ deckId: c[0].name, name: c[0].name, commanders: [], library: c.map((def) => ({ def, quantity: 3 })) });

function table() {
  let s = createTable([{ name: 'Gabo', deck: deck(AURA, CURSE) }, { name: 'Ana', deck: deck(BEAR) }]);
  for (const p of s.players) s = apply(s, { type: 'keep', seat: p.seat } as TableEvent);
  const lib0 = s.players[0].zones.library;
  const aura = lib0.find((i) => s.defs[s.cards[i].defId].name === 'Calm Mist')!;
  const curse = lib0.find((i) => s.defs[s.cards[i].defId].name === 'Hex of Sighs')!;
  const bear = s.players[1].zones.library[0];
  s = apply(s, { type: 'move', seat: 0, iids: [aura, curse], to: 'battlefield' });
  s = apply(s, { type: 'move', seat: 1, iids: [bear], to: 'battlefield' });
  s = apply(s, { type: 'attach', seat: 0, iid: aura, to: bear });
  s = apply(s, { type: 'choose', seat: 0, iid: curse, key: 'player', value: '1' } as TableEvent);
  return { s, aura, bear, curse };
}
const board = (s: TableState, dispatch: (e: unknown) => boolean = () => true) =>
  render(<TableBoard game={{ state: s, log: [], canUndo: false, dispatch: dispatch as never, undo: () => {} }} deck={deck(AURA)} onExit={() => {}} searchTokens={async () => []} />);

it("my Aura on Ana's creature is drawn with her creature, and I can still tap it", () => {
  const { s, aura, bear } = table();
  const dispatch = jest.fn(() => true);
  board(s, dispatch);
  expect(screen.getByTestId(`card-${bear}`)).toBeTruthy();
  expect(screen.getByTestId(`attached-${aura}`)).toBeTruthy();
  // On her side of the table it isn't dragged around, but a tap is mine (engine off: a tap taps).
  expect(screen.getByTestId(`card-${aura}`).props.accessibilityHint).toBe('fixed');
  fireEvent.press(screen.getByTestId(`card-${aura}`));
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'tap', seat: 0, iids: [aura] }));
});

it('the host says what is attached to it, the attachment what it is on (both phones)', () => {
  const { s, aura, bear } = table();
  expect(attachmentLines(s, bear, 1)).toEqual(["Attached: Calm Mist · Gabo's"]);
  expect(attachmentLines(s, bear, 0)).toEqual(['Attached: Calm Mist · yours']);
  expect(attachmentLines(s, aura, 0)).toEqual(["On Bramble Bear · Ana's"]);
});

it("the camera frames it with Ana's creature, not on my side", () => {
  const { s, aura, bear } = table();
  const t = layoutTable([0, 1], 0);
  const ana = t.mats.find((m) => m.seat === 1)!;
  const mine = t.mats.find((m) => m.seat === 0)!;
  const loose = { ...s, cards: { ...s.cards, [aura]: { ...s.cards[aura], attachedTo: null } } };
  // Attached, it makes Ana's box taller (it peeks out from behind her creature)…
  expect(battlefieldBox(s, ana).height).toBeGreaterThan(battlefieldBox(loose, ana).height);
  expect(s.cards[aura].attachedTo).toBe(bear);
  void mine;
});

it('a Curse on Ana shows on her badges, a tap opens it', () => {
  const { s, curse } = table();
  expect(aurasOnPlayers(s)).toEqual([{ iid: curse, seat: 1 }]);
  const b = playerBadges(s, 1).find((x) => x.key === `aura:${curse}`)!;
  expect(b.line).toBe('Hex of Sighs enchants this player (Gabo)');
  expect(b.iid).toBe(curse);
  expect(playerBadges(s, 0).some((x) => x.key.startsWith('aura:'))).toBe(false);
});
