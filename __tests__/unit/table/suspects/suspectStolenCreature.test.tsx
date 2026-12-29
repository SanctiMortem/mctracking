/**
 * Suspect 2: an opponent's creature that you control (it stays on their side of the table): from its card panel, can you
 * tap it, and can you move it (destroy, exile, return it)? The same creature before you took it, and one of your own, show
 * that the test finds both.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap, onLongPress }: { children: unknown; iid: string; onTap: (iid: string) => void; onLongPress: (iid: string) => void }) => require('react').createElement(require('react-native').Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid), onLongPress: () => onLongPress?.(iid) }, children),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain = (): unknown => new Proxy({}, { get: () => () => chain() });
  return { Gesture: { Pan: () => chain() }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, tx: { value: 0 }, ty: { value: 0 }, fit: () => {}, keepAbove: () => {}, look: () => {} }), []),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));

import { fireEvent, screen, within } from '@testing-library/react-native';

import type { RulesAction } from '@/rules/engine/live';
import { suspectPhone } from '../../../helpers/suspectPhone';
import { JudgeTable, type Spec } from '../../rules/judgeSimTable';

jest.setTimeout(180_000);
const CARDS: Record<string, Spec> = {
  Ogre: ['Creature — Ogre', '{3}{G}', ['5', '4'], ''],
  Wolf: ['Creature — Wolf', '{1}{G}', ['3', '3'], ''],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
};

async function phone(stolen: boolean) {
  const t = new JudgeTable(CARDS, [{ battlefield: ['Bear'], hand: ['Forest'] }, { battlefield: ['Ogre', 'Wolf'], hand: ['Forest'] }]);
  const p = suspectPhone(t);
  await p.settle();
  const ogre = t.field(1, 'Ogre');
  if (stolen) {
    p.say(0, { kind: 'by_hand', seat: 0, edit: { what: 'control', iid: ogre, to: 0, until: 'permanent' } } as RulesAction);
    expect(t.t.cards[ogre].controller).toBe(0);
    expect(t.t.players[1].zones.battlefield).toContain(ogre);
  }
  return { ...p, ogre, wolf: t.field(1, 'Wolf'), bear: t.field(0, 'Bear') };
}
/** The panel open on this card, and everything it offers. */
function open(iid: string, by?: string) {
  // (A tap on a creature you took taps it, see the last test: its panel is one step from the card beside it, `by`.)
  fireEvent.press(screen.getByTestId(`card-${by ?? iid}`));
  if (by) fireEvent.press(screen.getByLabelText('Next card'));
  expect(screen.getByTestId('focus-panel')).toHaveTextContent(by ? /Ogre/ : /Ogre|Bear/);
  const panel = within(screen.getByTestId('focus-actions'));
  return { panel, offers: panel.getAllByRole('button').map((b) => String(b.props.accessibilityLabel ?? within(b).queryAllByText(/./).map((x) => x.props.children).join(''))) };
}
/** The ways to tap it from its panel: a button there, or in the sheet behind "By hand…". */
function tapWays(iid: string, by?: string) {
  const { panel, offers } = open(iid, by);
  const direct = panel.queryByText(/^(Tap|Just tap)/);
  if (direct) return direct;
  fireEvent.press(screen.getByTestId('focus-by-hand'));
  return screen.queryByTestId('hand-tap');
}
function moveWays(iid: string, by?: string) {
  open(iid, by);
  fireEvent.press(screen.getByTestId('focus-by-hand'));
  return screen.queryByTestId('hand-exile');
}

it('before you take it: "By hand…" taps it', async () => {
  const p = await phone(false);
  fireEvent.press(tapWays(p.ogre)!);
  expect(p.t.t.cards[p.ogre].tapped).toBe(true);
});

it('before you take it: "By hand…" exiles it', async () => {
  const p = await phone(false);
  fireEvent.press(moveWays(p.ogre)!);
  expect(p.t.t.players[1].zones.exile).toContain(p.ogre);
});

it('your own creature: its panel taps it', async () => {
  const p = await phone(false);
  fireEvent.press(tapWays(p.bear)!);
  expect(p.t.t.cards[p.bear].tapped).toBe(true);
});

it('one you took: a long press on the board taps it', async () => {
  const p = await phone(true);
  fireEvent(screen.getByTestId(`card-${p.ogre}`), 'longPress');
  expect(p.t.t.cards[p.ogre].tapped).toBe(true);
});

// SKIPPED, it fails today (2026-12-29). FocusPanel's `mine` goes by the side it lies on (no Tap), ByHandSheet's by who
// controls it (no "Tap" either). A fix must put a way to tap it in one of the two.
it.skip('one you took: its panel, or "By hand…" behind it, taps it', async () => {
  const p = await phone(true);
  const way = tapWays(p.ogre, p.wolf);
  expect({ wayToTap: !!way }).toEqual({ wayToTap: true });
  fireEvent.press(way!);
  expect(p.t.t.cards[p.ogre].tapped).toBe(true);
});

// SKIPPED, it fails today (2026-12-29). As above for "Move it". A fix must put a way to move it (destroy, exile, return) in one of the two.
it.skip('one you took: its panel, or "By hand…" behind it, exiles it', async () => {
  const p = await phone(true);
  const way = moveWays(p.ogre, p.wolf);
  expect({ wayToMove: !!way }).toEqual({ wayToMove: true });
  fireEvent.press(way!);
  expect(p.t.t.players[1].zones.exile).toContain(p.ogre);
});

// SKIPPED, it fails today (2026-12-29). Found on the way: a card on another player's side gets the long press for its tap
// (GoldfishTable, FieldCard's onTap), and on one you control that taps it. A fix must make a tap open the panel and tap nothing.
it.skip('one you took: a tap opens its panel, as on any other card', async () => {
  const p = await phone(true);
  fireEvent.press(screen.getByTestId(`card-${p.ogre}`));
  expect({ panel: !!screen.queryByTestId('focus-panel'), tapped: !!p.t.t.cards[p.ogre].tapped }).toEqual({ panel: true, tapped: false });
});
