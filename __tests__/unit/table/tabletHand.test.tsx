/**
 * Gabo's iPad, 2026-12-12: the hand's cards were phone-sized, the lifted one no bigger; in landscape the turn
 * buttons stuck out of the right column over the table. Tablets (shorter side ≥ 600 pt) size from the screen;
 * phones are unchanged.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {}, Easing: { bezier: () => 0 } }));
jest.mock('@/components/table/HandTrack', () => ({
  useHandScroll: () => ({ scroll: {}, scrollTo: () => {} }),
  HandTrack: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/components/table/DragLayer', () => ({
  DraggableCard: ({ children }: { children: unknown }) => children,
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('@/components/table/BoardCard', () => ({
  CARD_RATIO: 680 / 488,
  // (The hand reads a card's name with it, for a screen reader.)
  faceOf: (def: { name: string }) => def,
  BoardCard: ({ card, width }: { card: { iid: string }; width: number }) => require('react').createElement(require('react-native').View, { testID: `bc-${card.iid}`, width }),
}));

import { render, screen } from '@testing-library/react-native';

import { HandFan } from '@/components/table/HandFan';
import { isTablet } from '@/components/table/GoldfishTable';
import { fanCardWidth, liftScale, TABLET_HAND_SIZE, TABLET_LIFT_SCALE } from '@/components/table/tableLayout';
import { createTable } from '@/game';
import type { CardDef } from '@/game';

const BEAR = { id: 'b', name: 'Bear', typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] } as unknown as CardDef;

it('phones keep their sizes; tablets get bigger hand cards in both orientations', () => {
  expect(isTablet(390, 844)).toBe(false);
  expect(isTablet(844, 390)).toBe(false);
  expect(isTablet(1024, 768)).toBe(true);
  expect(isTablet(768, 1024)).toBe(true);
  // iPhone portrait / landscape: as before.
  expect(fanCardWidth(390, 844, false)).toBe(Math.round(Math.min(150, 390 * 0.34, (844 * 0.24) / (680 / 488))));
  expect(fanCardWidth(390, 844, false, false)).toBe(fanCardWidth(390, 844, false));
  // iPad landscape (the hand's width between the rails) and portrait: well over the phone cap of 150.
  // iPad landscape about 170 pt (Gabo: 200 was too big), portrait scaled the same way.
  expect(fanCardWidth(1024 - 64 - 300, 768, true, true)).toBe(Math.round(Math.min(660 * 0.34, (768 * 0.36) / (680 / 488)) * TABLET_HAND_SIZE));
  expect(fanCardWidth(1024 - 64 - 300, 768, true, true)).toBeGreaterThanOrEqual(165);
  expect(fanCardWidth(1024 - 64 - 300, 768, true, true)).toBeLessThanOrEqual(175);
  expect(fanCardWidth(768, 1024, false, true)).toBe(Math.round(((1024 * 0.24) / (680 / 488)) * TABLET_HAND_SIZE));
  expect(liftScale(false)).toBe(1);
  expect(liftScale(true)).toBe(TABLET_LIFT_SCALE);
});

function hand(n: number) {
  let t = createTable([{ name: 'You', deck: { deckId: 'd', name: 'd', commanders: [], library: [{ def: BEAR, quantity: 20 }] } }]);
  const ids = t.players[0].zones.library.slice(0, n);
  t = { ...t, players: [{ ...t.players[0], zones: { ...t.players[0].zones, library: t.players[0].zones.library.slice(n), hand: ids } }] };
  return { t, ids };
}
const widthOf = (iid: string) => screen.getByTestId(`bc-${iid}`).props.width as number;

it('on an iPad the lifted card (only it) is drawn bigger than its neighbours; on a phone it is the same size', () => {
  const RN = require('react-native');
  const { t, ids } = hand(7);
  const dims = jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width: 1024, height: 768, scale: 2, fontScale: 1 });
  const a = render(<HandFan state={t} seat={0} selected={ids[3]} picks={null} locked={false} onSelect={() => {}} onPick={() => {}} onMore={() => {}} width={660} wide />);
  expect(widthOf(ids[2])).toBeGreaterThan(160);
  expect(widthOf(ids[3]) / widthOf(ids[2])).toBeCloseTo(TABLET_LIFT_SCALE, 1);
  a.unmount();
  // A question or sheet up: the lifted card rests at the others' size (it covered the table and the sheet).
  const r = render(<HandFan state={t} seat={0} selected={ids[3]} picks={null} locked={false} onSelect={() => {}} onPick={() => {}} onMore={() => {}} width={660} wide rest />);
  expect(widthOf(ids[3])).toBe(widthOf(ids[2]));
  r.unmount();
  dims.mockReturnValue({ width: 390, height: 844, scale: 3, fontScale: 1 });
  render(<HandFan state={t} seat={0} selected={ids[3]} picks={null} locked={false} onSelect={() => {}} onPick={() => {}} onMore={() => {}} />);
  expect(widthOf(ids[3])).toBe(widthOf(ids[2]));
  dims.mockRestore();
});

it('the turn label always says the turn, the step and where Next step goes (Gabo: "I can\'t find what phase I am in")', () => {
  const { turnLabelWords } = require('@/components/table/TurnLabel');
  const base = createTable([{ name: 'You', deck: { deckId: 'd', name: 'd', commanders: [], library: [{ def: BEAR, quantity: 20 }] } }]);
  const snapOf = { stack: { items: [], priority: 0 }, pending: null, holds: [], overlay: {}, private: {} };
  const t = { ...base, phase: 'playing', turn: 3, step: 'main1', rules: snapOf } as unknown as typeof base;
  const live = require('@/rules/engine/live');
  const spy = jest.spyOn(live, 'snapshotOf').mockReturnValue(snapOf);
  expect(turnLabelWords(t).step).toBe('Turn 3 · Main 1 · next: Beginning of combat');
  expect(turnLabelWords({ ...t, step: 'end' }).step).toBe('Turn 3 · End step · next: end of turn');
  spy.mockReturnValue({ ...snapOf, stack: { items: [{}], priority: 0 } });
  expect(turnLabelWords(t).step).toBe('Turn 3 · Main 1');
  spy.mockRestore();
});
