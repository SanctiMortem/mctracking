/**
 * Playtest findings of 2026-12-25 on a 320x568 phone: the pass settings keep their title and ✕, a card being cast
 * says so in the hand, a long question is read whole, the engine's own choice of targets isn't "edited".
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 320, height: 568, scale: 2, fontScale: 1 }) }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('@/components/table/HandTrack', () => ({
  useHandScroll: () => ({ scroll: {}, scrollTo: () => {} }),
  HandTrack: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/components/table/DragLayer', () => ({
  DraggableCard: ({ children }: { children: unknown }) => children,
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import i18n from 'i18next';
import { StyleSheet } from 'react-native';

import { castFromHand } from '@/components/table/castFromHand';
import { HandFan } from '@/components/table/HandFan';
import { revealBetween, useReveals } from '@/components/table/reveals';
import { QuestionPrompt, TurnButtons } from '@/components/table/RulesPanel';
import { CardMenu } from '@/components/table/TableSheets';
import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { applyStack } from '@/rules/stack/stack';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Heal: ['Instant', 'You gain 5 life.'], Zap: ['Instant', 'Zap deals 3 damage to any target.'] };

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
afterEach(async () => { jest.useRealTimers(); await i18n.changeLanguage('en'); });

it('the pass settings never grow taller than the screen; the title and ✕ stay, the options scroll', () => {
  const g = new LiveTable(CARDS, [['Heal'], []]).act({ kind: 'start', flow: 'auto' });
  render(<TurnButtons state={g.t} rules={{ snap: g.snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn() } as unknown as RulesControls} />);
  fireEvent.press(screen.getByTestId('pass-setting'));
  const pop = StyleSheet.flatten(screen.getByTestId('pass-pop').props.style);
  expect(pop.maxHeight + pop.bottom + 20).toBeLessThanOrEqual(568);
  fireEvent.press(screen.getByTestId('pass-pop-close'));
  expect(screen.queryByTestId('pass-pop')).toBeNull();
});

it('a spell being cast says "on the stack" in the hand, in both languages, and its menu has no hand moves', async () => {
  const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
  const heal = g.hand('Heal');
  expect(castFromHand(g.t, 0).size).toBe(0);
  g.act({ kind: 'cast', seat: 0, iid: heal, pay: { self: true } });
  const t: TableState = snapState(g);
  expect([...castFromHand(t, 0)]).toEqual([heal]);
  const fan = <HandFan state={t} seat={0} selected={null} picks={null} locked={false} onSelect={jest.fn()} onPick={jest.fn()} onMore={jest.fn()} />;
  const v = render(fan);
  expect(screen.getByText('on the stack')).toBeTruthy();
  v.unmount();
  await i18n.changeLanguage('es');
  render(fan);
  expect(screen.getByText('en la pila')).toBeTruthy();
  screen.unmount();
  render(<CardMenu {...({ state: t, iid: heal, dispatch: jest.fn(), onClose: jest.fn(), onCounters: jest.fn(), commanderDefIds: new Set() } as unknown as Parameters<typeof CardMenu>[0])} />);
  expect(screen.getByText('La estás lanzando. Sale de tu mano cuando se resuelva.')).toBeTruthy();
  expect(screen.queryByText('Descartar')).toBeNull();
});
/** The table with the engine's snapshot in it, as the phone holds it. */
const snapState = (g: LiveTable): TableState => ({ ...g.t, rules: g.snap as unknown as TableState['rules'] });

it('a long question is read whole: smaller and up to five lines, or all of it in the scrolling body', () => {
  const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
  const show = (text: string) => {
    const question = { kind: 'choose_option' as const, seat: 0 as const, text, options: ['This', 'That'] };
    render(<QuestionPrompt state={g.t} rules={{ snap: { ...g.snap, pending: { kind: 'resolve', seat: 0, text } as never, private: { '0': { question } } }, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPeek: jest.fn(), abilitiesOf: () => [] } as unknown as RulesControls} />);
  };
  const mid = "Divide Goreclaw's 5 damage — trample: lethal to each blocker first, then the rest";
  show(mid);
  expect(screen.getByText(mid).props.numberOfLines).toBe(5);
  screen.unmount();
  const long = `${mid}. ${mid}. ${mid}`;
  show(long);
  expect(screen.getByTestId('panel-title-whole').props.numberOfLines).toBeUndefined();
  expect(screen.getByTestId('panel-title-whole')).toHaveTextContent(long);
  expect(screen.getByText('That')).toBeTruthy();
});

it("targets the game chose aren't an edit; a person's correction is, and stays one", () => {
  const g = new LiveTable(CARDS, [['Zap']]).act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), pay: { self: true } });
  const item = g.snap.stack.items[0];
  const fix = { type: 'fix_targets' as const, seat: 0 as const, id: item.id, targets: { t0: [{ seat: 0 as const }] }, reason: 'x' };
  const base = { ...g.snap.stack, items: [{ ...item, edited: false }] };
  expect(applyStack(base, { ...fix, own: true }).items[0].edited).toBeFalsy();
  const byHand = applyStack(base, fix);
  expect(byHand.items[0].edited).toBe(true);
  expect(applyStack(byHand, { ...fix, own: true }).items[0].edited).toBe(true);
});

it('a reveal goes by itself once its step is over, never before 8 s; its cards stay for the log', () => {
  jest.useFakeTimers();
  const g = new LiveTable(CARDS, [['Heal'], ['Zap']]).act({ kind: 'start' });
  const before = snapState(g);
  const shown = { ...before, seq: before.seq + 1, rules: { ...g.snap, revealed: { n: 1, seat: 1, iids: [g.hand('Zap', 1)] } } as unknown as TableState['rules'] };
  expect(revealBetween(before, shown)).not.toBeNull();
  const h = renderHook(({ s }: { s: TableState }) => useReveals(s, true), { initialProps: { s: before } });
  h.rerender({ s: shown });
  act(() => { jest.advanceTimersByTime(20000); });
  expect(h.result.current.notice?.n).toBe(1); // its step is still on
  h.unmount();
  const k = renderHook(({ s }: { s: TableState }) => useReveals(s, true), { initialProps: { s: before } });
  k.rerender({ s: shown });
  k.rerender({ s: { ...shown, seq: shown.seq + 1, turn: shown.turn + 1 } });
  act(() => { jest.advanceTimersByTime(7000); });
  expect(k.result.current.notice?.n).toBe(1);
  act(() => { jest.advanceTimersByTime(1500); });
  expect(k.result.current.notice).toBeNull();
  expect(k.result.current.reveal?.n).toBe(1);
});
