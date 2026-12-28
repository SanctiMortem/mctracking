/**
 * Gabo, 2026-12-28: "when you select a card.. if you tap the image it should open the image in big so you can read it".
 * The card panel's picture opens the table's own large view (CardPeek), and closing it comes back to the panel. Made-up
 * cards, but for the busy board that counts what is drawn.
 */
import '../../helpers/renders';
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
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
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { apply, createTable, type CardDef, type TableDeck, type TableEvent, type TableState } from '@/game';
import { viewFor } from '@/game/view';
import { FocusPanel } from '@/components/table/FocusPanel';
import { TableBoard } from '@/components/table/GoldfishTable';
import i18n from '@/services/i18n';

import { busyPhone } from '../../helpers/busyPhone';
import { busyTable } from '../../helpers/busyTable';

const at = (x: number, y = 100) => ({ nativeEvent: { pageX: x, pageY: y } });
/** A finger down on the picture and up again, `dx` further. */
const tapPicture = (dx = 0) => { const v = screen.getByTestId('focus-picture'); fireEvent(v, 'responderGrant', at(50)); fireEvent(v, 'responderRelease', at(50 + dx)); };
/** The large view's own ✕ (the panel's has an icon). */
const closeLarge = () => fireEvent.press(screen.getByText('✕'));

describe('a table game, engine on', () => {
  test.each([3, 4])('%i players: the picture opens the large view, closing it keeps the card selected; what each draws', async (n) => {
    const p = busyPhone(busyTable(n), 1);
    await p.settle();
    const iid = p.state().players[0].zones.battlefield[7];
    const select = p.here(() => fireEvent.press(screen.getByTestId(`card-${iid}`)));
    expect(screen.getByLabelText('Read Quiet Bear').props.accessibilityRole).toBe('imagebutton');
    expect(screen.queryByTestId('peek-status')).toBeNull();
    const open = p.here(() => tapPicture());
    expect(screen.getByTestId('peek-status')).toBeTruthy();
    expect(screen.getAllByText('Quiet Bear').length).toBeGreaterThan(1);
    const close = p.here(closeLarge);
    expect(screen.queryByTestId('peek-status')).toBeNull();
    expect(screen.getByLabelText('Read Quiet Bear')).toBeTruthy();
    if (process.env.SHOW) process.stdout.write(`${n} players: select ${select.total}, open ${open.total}, close ${close.total}\n`);
    // The panel is drawn for real here: 321 and 330 to select a card before its picture could be tapped.
    expect(select.total).toBeLessThanOrEqual(n === 3 ? 321 : 330);
    expect([open.of('FieldCard'), close.of('FieldCard')]).toEqual([0, 0]);
    // A swipe is not a tap.
    tapPicture(30);
    expect(screen.queryByTestId('peek-status')).toBeNull();
    // A screen reader's double tap.
    fireEvent(screen.getByTestId('focus-picture'), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(screen.getByTestId('peek-status')).toBeTruthy();
    screen.unmount();
  });
});

const d = (name: string, more: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine: 'Creature — Shade', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], ...more });
const face = (name: string) => ({ name, typeLine: 'Creature — Shade', oracleText: `${name} words`, imageNormal: `https://x/${name}.jpg`, imageSmall: `https://x/${name}-s.jpg` });
const deck = (c: CardDef): TableDeck => ({ deckId: c.name, name: c.name, commanders: [], library: [{ def: c, quantity: 3 }] });
const TWO = d('Day Shade // Night Shade', { faces: [face('Day'), face('Night')] as unknown as CardDef['faces'] });
const ROOM = d('Dusty Hall // Grand Vault', { typeLine: 'Enchantment — Room // Enchantment — Room', manaCost: '{2}{W} // {3}{U}', oracleText: 'Hall words\n//\nVault words' });

/** Mine on the battlefield, and Ana's face down. */
function table(my: CardDef) {
  let s = createTable([{ name: 'Gabo', deck: deck(my) }, { name: 'Ana', deck: deck(d('Secret Owl', { oracleText: 'Owl words' })) }]);
  for (const p of s.players) s = apply(s, { type: 'keep', seat: p.seat } as TableEvent);
  const mine = s.players[0].zones.library[0], theirs = s.players[1].zones.library[0];
  s = apply(s, { type: 'move', seat: 0, iids: [mine], to: 'battlefield' });
  s = apply(s, { type: 'move', seat: 1, iids: [theirs], to: 'battlefield' });
  s = apply(s, { type: 'flip', seat: 1, iid: theirs, faceDown: true });
  return { s, mine, theirs };
}
const panel = (state: TableState, iid: string, onRead = jest.fn()) => {
  render(<FocusPanel state={state} iid={iid} mySeat={0} locked={false} maxHeight={600} dispatch={() => true} onFocus={() => {}} onMore={() => {}} onCounters={() => {}} onRead={onRead} />);
  return onRead;
};

test('engine off: the same large view, with the words; Spanish says Leer', async () => {
  const { s, mine } = table(d('Quiet Shade', { oracleText: 'Shade words' }));
  render(<TableBoard game={{ state: viewFor(s, 0), log: [], canUndo: false, dispatch: () => true, undo: () => {} }} deck={deck(d('Quiet Shade'))} onExit={() => {}} searchTokens={async () => []} />);
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } });
  // (With the engine off a long press selects.)
  fireEvent(screen.getByTestId(`card-${mine}`), 'longPress');
  tapPicture();
  expect(screen.getByTestId('peek-status')).toBeTruthy();
  closeLarge();
  expect(screen.queryByTestId('peek-status')).toBeNull();
  expect(screen.getByLabelText('Read Quiet Shade')).toBeTruthy();
  screen.unmount();
  await i18n.changeLanguage('es');
  panel(s, mine);
  expect(screen.getByLabelText('Leer Quiet Shade')).toBeTruthy();
  await i18n.changeLanguage('en');
});

// `s` whole: a solo game's phone knows every card, so only the panel and the large view keep the secret.
test.each([['as the server sends it', true], ['the whole state', false]])("an opponent's face-down card, %s: never its name or words", (_, cut) => {
  const { s, theirs } = table(d('Quiet Shade'));
  render(<TableBoard game={{ state: cut ? viewFor(s, 0) : s, log: [], canUndo: false, dispatch: () => true, undo: () => {} }} deck={deck(d('Quiet Shade'))} onExit={() => {}} searchTokens={async () => []} />);
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } });
  fireEvent(screen.getByTestId(`card-${theirs}`), 'longPress');
  expect(screen.getByLabelText('Read Face-down creature')).toBeTruthy();
  tapPicture();
  expect(screen.getByTestId('peek-status')).toBeTruthy();
  expect(screen.queryByText(/Owl/)).toBeNull();
  expect(screen.queryByLabelText(/Owl/)).toBeNull();
});

test("a card in another player's hand: its picture opens nothing the large view would show", () => {
  const { s } = table(d('Quiet Shade'));
  const theirs = s.players[1].zones.library[0];
  panel(apply(s, { type: 'move', seat: 1, iids: [theirs], to: 'hand' }), theirs);
  expect(screen.getByText('Hidden card')).toBeTruthy();
  expect(screen.queryByTestId('focus-picture')).toBeNull();
});

test('a double-faced card opens on the side the panel shows', () => {
  const { s, mine } = table(TWO);
  const onRead = panel(s, mine);
  tapPicture();
  expect(onRead).toHaveBeenLastCalledWith(mine, false);
  fireEvent.press(screen.getByTestId('focus-other-side'));
  tapPicture();
  expect(onRead).toHaveBeenLastCalledWith(mine, true);
  expect(screen.getByLabelText('Read Night')).toBeTruthy();
});

test('…and there too it turns back over', async () => {
  const { s, mine } = table(TWO);
  render(<TableBoard game={{ state: viewFor(s, 0), log: [], canUndo: false, dispatch: () => true, undo: () => {} }} deck={deck(TWO)} onExit={() => {}} searchTokens={async () => []} />);
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } });
  fireEvent(screen.getByTestId(`card-${mine}`), 'longPress');
  fireEvent.press(screen.getByTestId('focus-other-side'));
  tapPicture();
  expect(screen.getByText('Night words')).toBeTruthy();
  fireEvent.press(screen.getAllByText(/side/i).at(-1)!);
  expect(screen.queryByText('Night words')).toBeNull();
});

test("a Room's locked doors stay buttons of their own", () => {
  const { s, mine } = table(ROOM);
  panel(s, mine);
  expect(screen.getByTestId('focus-picture').props.accessible).toBe(false);
  expect(screen.getByTestId('room-door-0')).toBeTruthy();
});
