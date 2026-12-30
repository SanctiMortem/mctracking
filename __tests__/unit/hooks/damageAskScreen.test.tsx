/**
 * Dividing combat damage in the lane on the real table screen (docs/design/combat step 6a), three players, the first
 * seat's phone fed as over the line, engine on: a double block puts a number on each blocker under the attacker, a tap
 * moves one, and no sheet opens. And what a tap draws again.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: ({ name, testID, accessibilityLabel }: { name: string; testID?: string; accessibilityLabel?: string }) => require('react').createElement(require('react-native').Text, { testID, accessibilityLabel }, `<${name}>`) }));
const mockTaps: Record<string, (iid: string) => void> = {};
const mockDrags: Record<string, boolean> = {};
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap, draggable }: { children: unknown; iid: string; onTap: (iid: string) => void; draggable?: boolean }) => { mockTaps[iid] = onTap; mockDrags[iid] = draggable !== false; return children; },
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
const mockDrawn = { cards: 0 };
jest.mock('@/components/table/combatLook', () => { const real = jest.requireActual('@/components/table/combatLook'); return { ...real, useHit: (id: string) => { mockDrawn.cards++; return real.useHit(id); } }; });

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { StyleSheet } from 'react-native';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { applyPatch, swapSeats } from '@/game/view';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { snapshotOf, swapSnapshotSeats, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { rngOf } from '@/rules/ai/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const ME = 0;
const NAMES = Array.from({ length: 14 }, (_, k) => `Beast ${k}`);
const CARDS = Object.fromEntries(NAMES.map((n): [string, Spec] => [n, ['Creature — Beast', '{1}{G}', ['2', '2'], '']]));
const none = async () => [];
const DECK = { name: 'D', commanders: [] };
const undo = () => {};
const dispatch = () => true;

function phone() {
  const t = new JudgeTable(CARDS, [0, 1, 2].map(() => ({ battlefield: [...NAMES, 'Forest', 'Forest', 'Forest', 'Island', 'Island'], hand: ['Forest', 'Island'] })));
  const gate = new AliasedTable(t.engine, rngOf(9));
  for (const s of [1, 2]) gate.welcome(s);
  let view = JSON.parse(JSON.stringify((gate.welcome(ME) as Extract<ServerMessage, { t: 'welcome' }>).view)) as TableState;
  let shown: TableState = view;
  function Phone() {
    const s = swapSeats(view, ME, 0), snap = snapshotOf(s);
    const state = snap ? { ...s, rules: swapSnapshotSeats(snap, ME, 0) as unknown as TableState['rules'] } : s;
    shown = state;
    const game: BoardGame = { state, log: [], canUndo: false, undo, dispatch };
    const { game: wrapped, rules } = useRulesEngine(game, t.catalog);
    return <TableBoard game={wrapped} deck={DECK} onExit={undo} searchTokens={none} rules={rules} />;
  }
  const s = render(<Phone />);
  return {
    t,
    get shown() { return shown; },
    async settle() { await act(async () => {}); fireEvent(screen.getByTestId('table-wrap'), 'layout', { nativeEvent: { layout: { height: 640, width: 390, x: 0, y: 0 } } }); },
    /** One action of `seat`, in the table's ids, as this phone hears of it: how many cards it drew again. */
    send(seat: number, action: RulesAction) {
      const names = gate.book[String(seat)];
      const said = JSON.parse(JSON.stringify({ kind: 'rules', action }).replace(/"(c\d+)"/g, (_m, id: string) => `"${names[id]?.name ?? id}"`));
      const { messages } = gate.handle(seat, said);
      const rej = [...messages.values()].find((m) => m.t === 'reject') as { reason: string } | undefined;
      if (rej) throw new Error(rej.reason);
      const m = messages.get(ME);
      mockDrawn.cards = 0;
      if (m?.t === 'update') act(() => { view = applyPatch(view, JSON.parse(JSON.stringify(m.patch))); s.rerender(<Phone />); });
      return mockDrawn.cards;
    },
    /** A tap on a card of the phone's own view (its ids). */
    tap(iid: string) { mockDrawn.cards = 0; act(() => mockTaps[iid](iid)); return mockDrawn.cards; },
  };
}

it('your attacker is double-blocked: the division stands under it in the lane; a tap moves one damage', async () => {
  const p = phone();
  await p.settle();
  const snap = () => p.t.t.rules as unknown as RulesSnapshot;
  const beasts = (seat: number) => p.t.t.players[seat].zones.battlefield.filter((id) => /Beast/.test(p.t.t.defs[p.t.t.cards[id].defId].name));
  const attacker = beasts(ME)[0];
  p.send(ME, { kind: 'advance', seat: ME, attackers: [{ iid: attacker, defender: 1 }] } as RulesAction);
  const divide = () => snap().pending?.seat === ME && p.t.question?.kind === 'divide';
  for (let i = 0; i < 30 && !divide(); i++) {
    const q = snap().pending;
    if (q?.seat === 1 && q.kind === 'combat' && p.t.question?.kind === 'choose_objects') p.send(1, { kind: 'answer', seat: 1, answer: beasts(1).slice(0, 2) } as RulesAction);
    else if (q) p.send(q.seat, { kind: 'answer', seat: q.seat, answer: p.t.question?.kind === 'choose_option' ? 0 : [] } as RulesAction);
    else if (snap().stack.priority !== null) p.send(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    else break;
  }
  expect(divide()).toBe(true);
  // On the lane, not in a sheet: the bar names it, the two blockers carry the numbers.
  expect(screen.getByTestId('damage-ask')).toBeTruthy();
  expect(screen.getByTestId('damage-buttons')).toHaveTextContent(/Deal damage/);
  const mine = (p.shown.rules as unknown as RulesSnapshot).overlay.combat!.attackers[0].iid;
  const part = (k: number) => screen.getByTestId(`lane-part-${mine}-${k}`);
  const preset = (p.t.question as { preset: number[] }).preset;
  const amount = (k: number) => screen.getByTestId(`lane-amount-${mine}-${k}`);
  // A skull (the owner, 2026-12-28: no dagger for "it dies"): it has what kills it, trample or not.
  const parts = (p.t.question as { parts: { need?: number }[] }).parts;
  const said = (k: number, n: number) => `${n}${n >= parts[k].need! ? '<skull>' : ''}`;
  expect(parts.every((x) => x.need !== undefined)).toBe(true);
  expect(amount(0)).toHaveTextContent(said(0, preset[0]));
  expect(amount(0)).toHaveTextContent(/<skull>/);
  expect(screen.getByTestId(`lane-dies-${mine}-0`).props.accessibilityLabel).toBe('it dies');
  expect(part(0).props.accessibilityLabel).toMatch(/, it dies$/);
  // The hint names the mark in words, for the eye and read aloud; no dagger anywhere.
  expect(screen.getByTestId('damage-hint')).toHaveTextContent('Tap who takes one more · <skull> it dies');
  expect(screen.getByTestId('damage-hint').props.accessibilityLabel).toBe('Tap who takes one more. A skull marks what dies.');
  expect(amount(1)).toHaveTextContent(said(1, preset[1]));
  mockDrawn.cards = 0;
  fireEvent.press(part(1));
  const drawn = mockDrawn.cards;
  expect(amount(1)).toHaveTextContent(said(1, preset[1] + 1));
  expect(amount(0)).toHaveTextContent(said(0, preset[0] - 1));
  // A tap draws the lane's fight again (the attacker and its two blockers there), no card on either board.
  expect(drawn).toBeLessThanOrEqual(3);
  // eslint-disable-next-line no-console
  console.log('DIVIDE REDRAWS', JSON.stringify({ tap: drawn }));
  // (Sending it to the engine is damageAskPhone.test's: this phone's line to the table is cut in this test.)
  // Dealt: the numbers are part of the lane's plan, they give way to the blow with the totals and are no buttons any more.
  const worn = (id: string) => (StyleSheet.flatten(screen.getByTestId(id).props.style) as { planOut?: unknown }).planOut;
  p.send(ME, { kind: 'answer', seat: ME, answer: preset } as unknown as RulesAction);
  expect([0, 1].map((k) => worn(`lane-part-${mine}-${k}`))).toEqual([expect.any(Number), expect.any(Number)]);
  expect(part(0).props.accessibilityRole).toBeUndefined();
});
