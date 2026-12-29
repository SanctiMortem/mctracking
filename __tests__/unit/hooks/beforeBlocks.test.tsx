/**
 * Before you block, on the real screen (the owner, 2026-12-29: he passed after attackers, then used High Market "before
 * anything", and what came back could not block). The stop after attackers says it is the last moment to act before blocks and where
 * the pass leads; with the block question open, an ability says to block first. Against the computer and on a second seat's phone.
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

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { RulesAction } from '@/rules/engine/live';
import i18n from '@/services/i18n';
import { busySeat } from '../../helpers/busySeat';
import { soloPhone } from '../../helpers/soloPhone';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

jest.setTimeout(180_000);
const YARUS = 'Yarus, Roar of the Old Gods', MARKET = 'High Market';
const CARDS: Record<string, Spec> = {
  [MARKET]: ['Land', null], [YARUS]: ['Legendary Creature — Centaur Druid', '{2}{R}{G}', ['4', '4']],
  Font: ['Artifact', '{1}', undefined, '{0}: You gain 1 life.'],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''], Ox: ['Creature — Ox', '{1}{G}', ['2', '4'], ''],
};
const text = () => JSON.stringify(screen.toJSON());

/** The computer attacks with the Ox and this phone is stopped in the attackers step. `tapped`: the face-down Bear and Yarus are tapped. */
async function attacked(tapped: boolean, more = false) {
  const t = new JudgeTable(CARDS, [{ battlefield: [MARKET, YARUS, 'Bear', ...(more ? ['Font'] : [])], hand: ['Forest'] }, { battlefield: ['Ox'], hand: ['Forest'] }]);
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


afterEach(async () => { await i18n.changeLanguage('en'); });
const FIRST = 'Choose your blocks first, or none. You can act again right after.';

/** The same attack at a table: this phone is the second seat's. */
async function seat(tapped: boolean) {
  const t = new JudgeTable(CARDS, [{ battlefield: ['Ox'], hand: ['Forest'] }, { battlefield: [MARKET, YARUS, 'Bear'], hand: ['Forest'] }]);
  if (tapped) t.manual(1, [{ type: 'tap', seat: 1, iids: [t.field(1, 'Bear'), t.field(1, YARUS)], tapped: true }]);
  const s = busySeat(t, 1), v = render(<s.Phone at={0} />);
  let at = 0;
  for (let i = 0; i < 9 && t.t.step !== 'declare_attackers'; i++) {
    const q = t.snap.pending, who = q?.seat ?? t.snap.stack.priority!;
    const m = s.message(who, (q ? { kind: 'answer', seat: who, answer: [t.field(0, 'Ox')] } : { kind: 'pass', seat: who }) as RulesAction);
    act(() => { s.hear(m); v.rerender(<s.Phone at={++at} />); });
  }
  await act(async () => {});
  fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } });
  expect([t.t.step, t.snap.stack.priority]).toEqual(['declare_attackers', 1]);
}

describe.each([['against the computer', attacked], ['on a second seat\'s phone', seat]] as const)('the stop after attackers, %s', (_n, at) => {
  it('something of yours can block: the last moment, and the pass leads to your blocks', async () => {
    await at(false);
    expect(screen.getByTestId('lane-says')).toHaveTextContent('Last moment before blocksAct now, or pass to choose your blocks');
    expect(screen.getByText('to your blocks')).toBeTruthy();
  });
  it('nothing can: the last moment, and passing means no blocks', async () => {
    await at(true);
    expect(screen.getByTestId('lane-says')).toHaveTextContent('Last moment before blocksNothing of yours can block now. Pass: no blocks');
    expect(screen.getByText('without blocks')).toBeTruthy();
  });
});

it('blocks are being asked: High Market opened says to block first, and so does turning the face-down creature up', async () => {
  const { p, bear, market, on } = await attacked(false);
  on(() => p.snap().pending?.seat === 0);
  await p.settle();
  act(() => mockTaps[market](market));
  await act(async () => {});
  fireEvent.press(screen.getAllByLabelText('Use {T} ability')[0]);
  await act(async () => {});
  expect(screen.getAllByText(FIRST).length).toBeGreaterThan(0);
  expect(p.actions(bear).find((x) => /^Turn face up/.test(x.label))?.disabled).toMatch(/^Choose your blocks first/);
  expect(p.snap().pending?.seat).toBe(0);
});

it.each([['something left to use', true], ['nothing left to use', false]])('he acts and still nothing of his can block, %s: the phone stops again before blocks only if he could do more', async (_w, more) => {
  const { p, market, yarus, on } = await attacked(true, more);
  p.say(0, { kind: 'activate', seat: 0, iid: market, index: 1 } as RulesAction);
  p.say(0, { kind: 'answer', seat: 0, answer: [yarus] } as RulesAction);
  p.say(0, { kind: 'pass', seat: 0 } as RulesAction);
  on(() => p.snap().stack.priority === 0 && !p.snap().stack.items.length || p.state().step !== 'declare_attackers');
  expect(p.state().step).toBe(more ? 'declare_attackers' : 'declare_blockers');
});
