/**
 * What a busy table draws again for each thing that happens (docs/PERFORMANCE.md): the number of components React runs,
 * counted for real (helpers/renders.ts). A number over its limit means a change made the board heavier: find what is
 * drawn that did not change (a new function or object handed down on every draw, most often) before raising the limit.
 */
import '../../helpers/renders';
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (iid: string) => void }) => require('react').createElement(require('react-native').Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, tx: { value: 0 }, ty: { value: 0 }, fit: () => {}, keepAbove: () => {}, look: () => {} }), []),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
import { cleanup, fireEvent } from '@testing-library/react-native';

import { busyPhone } from '../../helpers/busyPhone';
import { busyTable } from '../../helpers/busyTable';
import type { Drawn } from '../../helpers/renders';

/**
 * [components at a table of three, of four, cards on the battlefield]. The first two may be up to ten over (28 December
 * 2026: exactly these, since a place in the rows is drawn only when it changes; before the performance pass a tap was 319 and
 * 337, a land 638 and 674).
 */
const TODAY: Record<string, [number, number, number]> = {
  'a card tapped': [245, 263, 2],
  'an opponent taps a card': [245, 263, 2],
  'a life total': [219, 237, 0],
  'a counter': [245, 263, 2],
  'a land': [242, 260, 3],
  'a token pile grows': [227, 245, 2],
  'a card opened to read': [204, 213, 0],
  'the menu opened': [273, 273, 0],
  'a spell cast': [244, 266, 0],
  'priority passed': [241, 263, 0],
  'a question opens': [330, 352, 0],
  'a question answered': [245, 267, 0],
  'the end of the step': [302, 338, 6],
};
const ROOM = 10;
const got: Record<string, number[]> = {};
function check(players: number, what: string, d: Drawn) {
  if (process.env.SHOW) (got[what] ??= []).push(d.total, d.of('FieldCard'));
  else {
    const [three, four, cards] = TODAY[what];
    expect({ what, drawn: d.total, over: d.total > (players === 3 ? three : four) + ROOM }).toEqual({ what, drawn: d.total, over: false });
    // Only the cards that changed: never the whole board.
    expect({ what, cards: d.of('FieldCard') }).toEqual({ what, cards: Math.min(cards, d.of('FieldCard')) });
  }
}
// (`SHOW=1 npx jest tableRenders` prints today's numbers in place of checking them.)
afterAll(() => { if (process.env.SHOW) process.stdout.write(Object.entries(got).map(([k, n]) => `  '${k}': [${n[0]}, ${n[2]}, ${Math.max(n[1], n[3])}],\n`).join('')); });

describe.each([3, 4])('a busy table of %i players', (players) => {
  afterEach(cleanup);
  /** Somebody else's phone: seat 1's, while seat 0 has the turn. */
  test('what happens on the table', async () => {
    const t = busyTable(players);
    const p = busyPhone(t, 1);
    await p.settle();
    check(players, 'a card tapped', p.step(1, { type: 'tap', seat: 1, iids: [t.field(1, 'Tall Ogre')], tapped: true }));
    check(players, 'an opponent taps a card', p.step(0, { type: 'tap', seat: 0, iids: [t.field(0, 'Tall Ogre')], tapped: true }));
    check(players, 'a life total', p.step(0, { type: 'life', seat: 0, delta: -1 }));
    check(players, 'a counter', p.step(1, { type: 'counter', seat: 1, iid: t.field(1, 'Tall Ogre'), kind: '+1/+1', delta: 1 }));
    check(players, 'a land', p.step(1, { type: 'move', seat: 1, iids: [t.hand(1, 'Forest')], to: 'battlefield' }));
    check(players, 'a token pile grows', p.step(1, { type: 'copy', seat: 1, iid: t.field(1, 'Soldier') }));
    check(players, 'a card opened to read', p.here(() => fireEvent.press(p.screen.getByTestId(`card-${p.state().players[0].zones.battlefield[7]}`))));
    check(players, 'the menu opened', p.here(() => fireEvent.press(p.screen.getAllByLabelText('More')[0])));
  });
  /** The active player's own phone. */
  test('a spell, a step, a question', async () => {
    const t = busyTable(players);
    const p = busyPhone(t, 0);
    await p.settle();
    check(players, 'a spell cast', p.say(0, { kind: 'cast', seat: 0, iid: t.hand(0, 'Small Study') }));
    for (let k = 0; k < players; k++) { const s = t.snap.stack.priority!; check(players, k < players - 1 ? 'priority passed' : 'a question opens', p.say(s, { kind: 'pass', seat: s })); }
    const { cards } = t.question as { cards: string[] };
    check(players, 'a question answered', p.say(0, { kind: 'answer', seat: 0, answer: { top: cards, away: [] } }));
    check(players, 'the end of the step', p.say(0, { kind: 'advance', seat: 0 }));
  });
});
