/**
 * Looking at another player's hand on the phone (A-17): Ana's by-hand sheet has "Show my hand to" with a chip per
 * player; a tap shows it to that player only (one engine step, logged) and the same chip stops it. Gabo's phone
 * then draws her hand in her strip (tap a card to read it) and an eye on her chip in the players row. Nothing of
 * it on a phone it isn't shown to. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: ({ testID }: { testID?: string }) => (testID ? require('react').createElement(require('react-native').View, { testID }) : null) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import { fireEvent, render } from '@testing-library/react-native';

import { PlayerByHandSheet } from '@/components/table/ByHandSheet';
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { PlayersRow } from '@/components/table/PlayersRow';
import { swapSeats, viewFor } from '@/game/view';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { BASE, LiveTable } from '../rules/newDecksHelpers';

/** Gabo (seat 0), Ana (seat 1), Cara (seat 2); Ana holds a Bear and a Wolf. */
function game() {
  const g = new LiveTable({ ...BASE }, [['Elf'], ['Bear', 'Wolf'], ['Ogre']]);
  g.act({ kind: 'start' });
  return g;
}
/** Ana's phone: her seat drawn as seat 0 (as the shared table swaps it), each act swapped back to her real seat. */
function anaControls(g: LiveTable): RulesControls {
  const { swapActionSeats } = require('@/rules/engine/live') as typeof import('@/rules/engine/live');
  return {
    get snap() { return g.snap; },
    act: (a: Parameters<RulesControls['act']>[0]) => { g.act(swapActionSeats(a, 0, 1)); return true; },
  } as unknown as RulesControls;
}

it("Ana shows her hand to Gabo from her sheet; Gabo's phone draws it; Cara's doesn't; the same chip stops it", () => {
  const g = game();
  const r = anaControls(g);
  const ana = () => swapSeats(viewFor(g.t, 1), 0, 1);
  const sheet = render(<PlayerByHandSheet state={ana()} rules={r} seat={0} onClose={() => {}} />);
  expect(sheet.getByText("Show my hand to (only them; it's in the log):")).toBeTruthy();
  fireEvent.press(sheet.getByText('Gabo'));
  expect(g.t.players[1].handShownTo).toEqual([0]);
  expect(g.log.some((e) => e.type === 'hand_shown' && e.seat === 1)).toBe(true);
  sheet.rerender(<PlayerByHandSheet state={ana()} rules={r} seat={0} onClose={() => {}} />);
  expect(sheet.getByText('Gabo sees it')).toBeTruthy();

  // Gabo's phone: her strip shows both cards, a tap reads one; the players row has the eye on her chip.
  const gabo = viewFor(g.t, 0);
  const onRead = jest.fn();
  const strip = render(<OpponentStrip state={gabo} mySeat={0} connected={[0, 1, 2]} onRead={onRead} only={1} />);
  expect(strip.getByText("Ana's hand, shown to you · 2")).toBeTruthy();
  fireEvent.press(strip.getByLabelText("Ana's card in hand: Wolf. Read it"));
  expect(onRead).toHaveBeenCalledWith(g.hand('Wolf', 1));
  strip.unmount();
  const row = render(<PlayersRow state={gabo} deckName="d" watching={null} onWatch={() => {}} onDetails={() => {}} onLife={() => {}} />);
  expect(row.queryByTestId('hand-eye-1')).toBeTruthy();
  expect(row.queryByTestId('hand-eye-2')).toBeNull();
  row.unmount();

  // Cara's phone (her seat drawn as 0): no cards of Ana's, no eye.
  const cara = swapSeats(viewFor(g.t, 2), 0, 2);
  const c = render(<OpponentStrip state={cara} mySeat={2} connected={[0, 1, 2]} only={1} />);
  expect(c.queryByTestId('shown-hand-1')).toBeNull();
  expect(c.queryByText(/Bear|Wolf/)).toBeNull();
  c.unmount();

  // Ana taps the chip again: stopped, and Gabo's view has placeholders again.
  const again = render(<PlayerByHandSheet state={ana()} rules={r} seat={0} onClose={() => {}} />);
  fireEvent.press(again.getByText('Gabo sees it'));
  expect(g.t.players[1].handShownTo).toBeUndefined();
  expect(viewFor(g.t, 0).players[1].zones.hand.every((iid) => iid.startsWith('?'))).toBe(true);
});
