/**
 * The lost block on the solo screen itself (the owner, 2026-12-29: "I sacrificed the creature with High Market's ability, and
 * it was against the computer"): the phone's own hooks, stops and board, lateBlocker.test.tsx's cards. When the
 * computer attacks, the phone stops in the attackers step because High Market could be used; what it brings back can block.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
const mockTaps: Record<string, (iid: string) => void> = {};
const mockDrags: Record<string, boolean> = {};
const mockDrag: { onDrop?: (d: unknown) => void; carry?: { not: (i: string) => boolean } | null } = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children, onDrop, carry }: { children: unknown; onDrop: (d: unknown) => void; carry?: null }) => { mockDrag.onDrop = onDrop; mockDrag.carry = carry; return children; },
  DraggableCard: ({ children, iid, onTap, draggable }: { children: unknown; iid: string; onTap: (iid: string) => void; draggable?: boolean }) => { mockTaps[iid] = onTap; mockDrags[iid] = draggable !== false; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  useZoneRef: () => ({ ref: () => {}, onLayout: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, follow: { value: true }, fit: () => {}, glide: () => {}, keepAbove: () => {}, look: () => {} }), []),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));

import { act, fireEvent, screen } from '@testing-library/react-native';

import type { RulesAction } from '@/rules/engine/live';
import { soloPhone } from '../../helpers/soloPhone';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

jest.setTimeout(180_000);
const YARUS = 'Yarus, Roar of the Old Gods', MARKET = 'High Market';
const CARDS: Record<string, Spec> = {
  [MARKET]: ['Land', null], [YARUS]: ['Legendary Creature — Centaur Druid', '{2}{R}{G}', ['4', '4']],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''], Ox: ['Creature — Ox', '{1}{G}', ['2', '4'], ''],
};
const text = () => JSON.stringify(screen.toJSON());

/** The computer attacks with the Ox and this phone is stopped in the attackers step. `tapped`: the face-down Bear and Yarus are tapped. */
async function attacked(tapped: boolean) {
  const t = new JudgeTable(CARDS, [{ battlefield: [MARKET, YARUS, 'Bear'], hand: ['Forest'] }, { battlefield: ['Ox'], hand: ['Forest'] }]);
  const bear = t.field(0, 'Bear'), market = t.field(0, MARKET), ox = t.field(1, 'Ox'), yarus = t.field(0, YARUS);
  t.manual(0, [{ type: 'flip', seat: 0, iid: bear, faceDown: true }]);
  const p = await soloPhone(t);
  let turned = !tapped;
  const on = (there: () => boolean) => {
    for (let i = 0; i < 40 && !there(); i++) {
      const q = p.snap().pending;
      if (!turned && p.state().activeSeat === 1) { turned = true; p.say(0, { kind: 'manual', seat: 0, events: [{ type: 'tap', seat: 0, iids: [bear, yarus], tapped: true }] } as RulesAction); }
      if (q) p.say(q.seat, { kind: 'answer', seat: q.seat, answer: q.seat === 1 && q.kind === 'combat' ? [ox] : [] } as RulesAction);
      else p.say(p.snap().stack.priority!, { kind: 'pass', seat: p.snap().stack.priority! } as RulesAction);
    }
    if (!there()) throw new Error('Never got there');
  };
  on(() => p.state().activeSeat === 1 && p.state().step === 'declare_attackers');
  await p.settle();
  // Its own stop: High Market could be used.
  expect([p.snap().stack.priority, p.snap().pending]).toEqual([0, undefined]);
  const use = () => {
    p.say(0, { kind: 'activate', seat: 0, iid: market, index: 1 } as RulesAction);
    p.say(0, { kind: 'answer', seat: 0, answer: [bear] } as RulesAction);
    const step = p.state().step;
    on(() => !p.snap().stack.items.length);
    expect([p.state().cards[bear].faceDown, p.state().cards[bear].tapped, p.state().players[0].zones.battlefield.includes(bear)]).toEqual([false, false, true]);
    return step;
  };
  const among = () => (p.snap().private['0']?.question as { among?: string[] } | undefined)?.among ?? [];
  return { p, bear, market, yarus, ox, on, use, among };
}

it.each([['untapped', false], ['tapped, so nothing of yours could block before', true]])('High Market used when the attack is declared, the creature %s: blocks are asked with what came back, and it blocks', async (_n, tapped) => {
  const { p, bear, ox, use, on, among } = await attacked(tapped);
  use();
  on(() => p.snap().pending?.seat === 0);
  expect(p.snap().pending!.kind).toBe('combat');
  expect(among()).toContain(bear);
  await p.settle();
  expect(screen.getByTestId('pick-buttons')).toBeTruthy();
  act(() => mockTaps[bear](bear));
  act(() => mockTaps[`lane:${ox}`](`lane:${ox}`));
  expect(screen.getByTestId('pick-buttons')).toHaveTextContent(/Block with 1/);
  fireEvent.press(screen.getByText(/Block with 1/));
  expect(p.snap().overlay.combat!.attackers[0].blockedBy).toEqual([bear]);
  expect(text()).not.toContain('"No blocks"');
  expect(p.state().players[0].life).toBe(41);
});

it('passed first with nothing that could block: the screen said so, and High Market used after it is too late (509.1), said too', async () => {
  const { p, bear, use, on } = await attacked(true);
  expect(text()).toContain('Nothing of yours can block now');
  on(() => p.state().step === 'declare_blockers' && p.snap().stack.priority === 0);
  await p.settle();
  expect(text()).toContain('"No blocks"');
  expect(text()).not.toContain('Blocks declared');
  expect(text()).toContain('next: combat damage');
  use();
  on(() => p.state().step !== 'declare_blockers');
  expect(p.state().cards[bear].faceDown).toBe(false);
  expect(p.state().players[0].life).toBe(39);
});

it('used while blocks are being asked: refused, nothing spent, and the question stays (nobody has priority, 509.1)', async () => {
  const { p, bear, market, on, among } = await attacked(false);
  on(() => p.snap().pending?.seat === 0);
  const before = JSON.stringify(p.state().cards);
  expect(p.refused({ kind: 'activate', seat: 0, iid: market, index: 1 } as RulesAction)).not.toBeNull();
  expect(JSON.stringify(p.state().cards)).toBe(before);
  expect(among()).toContain(bear);
});
