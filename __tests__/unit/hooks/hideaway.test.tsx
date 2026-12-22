jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
/**
 * The Mana sheet on the board (the phone's path: useGoldfish + useRulesEngine, records by name, the

/**
 * Hideaway (702.75), the phone's path (records by name, useGoldfish + useRulesEngine, the board):
 * Mosswort Bridge enters: look at the top 4, exile one face down linked to it (shown tucked under it,
 * its owner sees it), the rest to the bottom in a random order; with creatures of total power 10 or more,
 * {G},{T} plays that card without paying its mana cost.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { def, game } from './countedManaTable';

const BRIDGE = def('Mosswort Bridge', 'Land', 'Hideaway 4 (When this land enters, look at the top four cards of your library, exile one face down, then put the rest on the bottom in a random order.)\nThis land enters tapped.\n{T}: Add {G}.\n{G}, {T}: You may play the exiled card without paying its mana cost if creatures you control have total power 10 or greater.', null, '');
const DREADMAW = def('Colossal Dreadmaw', 'Creature — Dinosaur', 'Trample', ['6', '6'], '{4}{G}{G}');

it('Mosswort Bridge: hides a card face down under it; with 12 power out, {G},{T} plays it free', async () => {
  const t = await game([BRIDGE, DREADMAW]);
  const [bridge] = t.onto('Mosswort Bridge');
  // Its hideaway trigger: choose one of the top four.
  const top4 = t.g().state.players[0].zones.library.slice(0, 4);
  for (let i = 0; i < 3 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  const q = t.r().snap.private['0']?.question as { kind: string; among: string[]; text: string };
  expect(q.kind).toBe('choose_objects');
  expect(q.among).toEqual(top4);
  expect(q.text).toMatch(/hideaway — exile one face down under Mosswort Bridge/);
  const pick = top4.find((x) => t.g().state.defs[t.g().state.cards[x].defId].name !== 'Mosswort Bridge') ?? top4[0];
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [pick] }); });
  expect(t.g().state.players[0].zones.exile).toContain(pick);
  expect(t.g().state.cards[pick].faceDown).toBe(true);
  expect(t.r().snap.overlay.hidden?.[bridge]).toBe(pick);
  // The log says only "a face-down card" (at a table, the other phones read the same log).
  const log = (t.g().log ?? []) as { text: string }[];
  expect(log.some((l) => /^a face-down card: library → exile$/i.test(l.text))).toBe(true);
  expect(new Set(t.g().state.players[0].zones.library.slice(-3))).toEqual(new Set(top4.filter((x) => x !== pick)));
  // Tucked under the Bridge on the board; its owner sees which card.
  render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  // A back on the mat for everyone; a tap shows its controller the card large (702.75a).
  expect(screen.getByLabelText('A card hidden under it: tap to look at it')).toBeTruthy();
  expect(screen.queryByLabelText(`Hidden under it: ${t.g().state.defs[t.g().state.cards[pick].defId].name}`)).toBeNull();

  // 12 power, a Forest for {G}; next turn the Bridge is untapped.
  t.onto('Colossal Dreadmaw', 'Colossal Dreadmaw', 'Forest');
  t.nextTurn();
  const forest = t.g().state.players[0].zones.battlefield.find((i) => t.g().state.defs[t.g().state.cards[i].defId].name === 'Forest')!;
  t.tapFor(forest);
  const index = t.catalog.behaviourOf(BRIDGE.id)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
  act(() => { t.r().act({ kind: 'activate', seat: 0, iid: bridge, index }); });
  act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  const may = t.r().snap.private['0']?.question as { kind: string; text: string };
  expect(may.kind).toBe('may');
  expect(may.text).toMatch(/without paying its mana cost/);
  // The question shows the hidden card it would play: one tap opens it.
  render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  expect(screen.getAllByTestId(`linked-${pick}`).length).toBeGreaterThan(0);
  // The back tucked under the Bridge: a tap shows it large to its controller.
  act(() => { fireEvent.press(screen.getByTestId(`tucked-${bridge}`)); });
  expect(t.r().peek?.iid).toBe(pick);
  act(() => { t.r().showPeek(null); });
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: true }); });
  expect(t.g().state.cards[pick].faceDown).toBe(false);
  expect(t.g().state.players[0].zones.exile.includes(pick) && !t.r().snap.stack.items.some((i) => i.source.iid === pick)).toBe(false);
  expect(t.r().snap.overlay.hidden?.[bridge]).toBeUndefined();
});
