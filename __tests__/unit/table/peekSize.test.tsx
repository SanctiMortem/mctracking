/**
 * Gabo, 2026-12-28: the large card view "nearly full and on iPad the same size as a nearly full on iPhone". Its size on
 * each screen, and its large image: asked for as the view opens, over the one that is here. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
let mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => mockInsets, SafeAreaView: ({ children }: { children: unknown }) => children }));
let mockWin = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWin }));

import { fireEvent, render, screen } from '@testing-library/react-native';
import { Image, StyleSheet } from 'react-native';

import { BoardCard, CARD_RATIO } from '@/components/table/BoardCard';
import { LEAST_CARD_W, peekCardWidth, peekSheetHeight, TABLET_CARD_W } from '@/components/table/peekSize';
import { came, forgetPictures } from '@/components/table/pictures';
import { CardPeek } from '@/components/table/RulesPanel';
import { apply, createTable, type CardDef, type TableEvent } from '@/game';

const SCREENS: [string, number, number, number, number, number][] = [
  ['iPhone 375 x 812', 375, 812, 50, 34, 343],
  ['iPhone 375 x 667', 375, 667, 20, 0, 343],
  ['iPhone 320 x 568', 320, 568, 20, 0, 288],
  ['iPhone 430 x 932', 430, 932, 59, 34, 398],
  ['iPad upright', 820, 1180, 24, 20, TABLET_CARD_W],
  ['iPad sideways', 1180, 820, 24, 20, TABLET_CARD_W],
  ['iPad mini sideways', 1133, 744, 24, 20, TABLET_CARD_W],
  ['a phone sideways 812 x 375', 812, 375, 0, 21, LEAST_CARD_W],
  ['a phone sideways 667 x 375', 667, 375, 0, 0, LEAST_CARD_W],
  ['a phone sideways 932 x 430', 932, 430, 0, 21, LEAST_CARD_W],
];
test.each(SCREENS)('%s', (_, width, height, top, bottom, want) => {
  const room = { width, height, top, bottom, title: 'Quiet Shade' };
  const w = peekCardWidth(room);
  expect(w).toBe(want);
  // The ✕ and the first lines under the card stay on the screen (sideways the lines are a scroll away).
  if (w > LEAST_CARD_W) expect(w * CARD_RATIO + 59 + 48 + 12 + bottom).toBeLessThanOrEqual(peekSheetHeight(room));
});
test('a long line under the title (what a spell answers) takes its room from the card only where there is none left', () => {
  const caption = 'x'.repeat(200);
  expect(peekCardWidth({ width: 375, height: 812, top: 50, bottom: 34, caption })).toBe(343);
  expect(peekCardWidth({ width: 375, height: 667, top: 20, caption })).toBeLessThan(343);
});

const URL = (size: string, name: string) => `https://cards.scryfall.io/${size}/front/a/b/${name}.jpg?1`;
const d = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Shade', oracleText: `${name} words`, imageNormal: URL('normal', name), imageSmall: URL('small', name), faces: null, colors: [] });
function table() {
  let s = createTable([{ name: 'Gabo', deck: { deckId: 'd', name: 'd', commanders: [], library: [{ def: d('Shade'), quantity: 1 }, { def: d('Owl'), quantity: 1 }] } }]);
  s = apply(s, { type: 'keep', seat: 0 } as TableEvent);
  const id = (n: string) => Object.values(s.cards).find((c) => c.defId === n)!.iid;
  s = apply(s, { type: 'move', seat: 0, iids: [id('Shade'), id('Owl')], to: 'battlefield' });
  return { s, shade: id('Shade'), owl: id('Owl') };
}
const { s: T, shade, owl } = table();
const view = (peek: Parameters<typeof CardPeek>[0]['rules']['peek']) => <CardPeek state={T} rules={{ peek, showPeek: () => {} }} />;
const asked = () => screen.UNSAFE_queryAllByType(Image).map((i) => (i.props.source as { uri: string }).uri);
const drawnWidth = () => StyleSheet.flatten(screen.UNSAFE_getAllByType(Image)[0].props.style).width;
beforeEach(() => { forgetPictures(); });

test.each(SCREENS)('%s: the view draws it so, from the stack with its line and words too', (_, width, height, top, bottom, want) => {
  mockWin = { ...mockWin, width, height };
  mockInsets = { top, bottom, left: 0, right: 0 };
  render(view({ iid: shade }));
  expect(drawnWidth()).toBe(want);
  screen.rerender(view({ iid: shade, caption: 'Spell on the stack · Ana', ability: 'Its ability words' }));
  expect(drawnWidth()).toBe(want);
  expect(screen.getByText('Spell on the stack · Ana')).toBeTruthy();
  expect(screen.getByText('Its ability words')).toBeTruthy();
  expect(screen.getByText('Shade words')).toBeTruthy();
});

test('the large image is asked for only as the view opens, over the one that is here; no name in between', () => {
  // What the panel draws.
  const panel = render(<BoardCard def={d('Shade')} card={T.cards[shade]} width={187} large peek />);
  expect(asked().some((u) => u.includes('/large/'))).toBe(false);
  panel.unmount();
  came(URL('normal', 'Shade'));
  render(view(null));
  expect(asked()).toEqual([]);
  screen.rerender(view({ iid: shade }));
  expect(asked()).toEqual([URL('normal', 'Shade'), URL('large', 'Shade')]);
  // Come: it lies over the other, which stays.
  fireEvent(screen.UNSAFE_getAllByType(Image)[1], 'load', { nativeEvent: {} });
  expect(asked()).toEqual([URL('normal', 'Shade'), URL('large', 'Shade')]);
  // Another card opened from its words: its own picture.
  screen.rerender(view({ iid: owl }));
  expect(asked().every((u) => u.includes('Owl'))).toBe(true);
});
test('only the small one is here (from the board): the large one over it, the middle size not fetched', () => {
  came(URL('small', 'Shade'));
  render(view({ iid: shade }));
  expect(asked()).toEqual([URL('small', 'Shade'), URL('large', 'Shade')]);
});
