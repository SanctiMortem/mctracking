/**
 * What the player sees when a spell put creatures from the library onto the battlefield and their triggers are to be ordered:
 * the cards revealed, as pictures with where each went, above the question; and each trigger beside the picture of its card.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react-native';
import i18n from 'i18next';

import { DivideBody, QuestionPrompt } from '@/components/table/RulesPanel';
import { useReveals } from '@/components/table/reveals';
import { createTable, type CardDef, type TableDeck, type TableState } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { buildCatalog } from '@/rules/engine/catalog';
import type { ShownGroup } from '@/rules/engine/shown';
import type { Question } from '@/rules/stack/resolve';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
afterEach(async () => { await i18n.changeLanguage('en'); });

const card = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Elf', oracleText: `${name} text.`, imageNormal: null, imageSmall: null, faces: null, colors: [], power: '1', toughness: '1', manaCost: '{1}', manaValue: 1 });
const deck = (seat: number, names: string[]): { name: string; deck: TableDeck } => ({ name: ['Gabo', 'Ana'][seat], deck: { deckId: `d${seat}`, name: 'd', commanders: [], library: names.map((n) => ({ def: card(n), quantity: 1 })) } });
const table = () => createTable([deck(0, ['Elf Singer', 'Elf Reader', 'Old Forest']), deck(1, ['Ana Bear'])]);
const told = (t: TableState, n: number, groups?: ShownGroup[], doer?: number, seq = 5): TableState =>
  ({ ...t, seq: t.seq + seq, rules: { v: 1, stack: { items: [], seats: [0, 1] }, ...(groups ? { shownBy: { n, groups, ...(doer === undefined ? {} : { doer }) } } : {}) } as never });

function ask(make: (t: TableState) => { question: Question; groups?: ShownGroup[] }) {
  const h = renderHook(() => useRulesEngine(useGoldfish(deck(0, Array(20).fill('Elf Singer') as string[]).deck, 'Gabo'), buildCatalog([{ seat: 0, defs: [card('Elf Singer')] }], {})));
  act(() => { h.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  const rules = h.result.current.rules!, t = table(), { question, groups } = make(t), answers: unknown[] = [];
  const snap = { ...rules.snap, ...(groups ? { shownBy: { n: 1, groups } } : {}), pending: { kind: 'replay', seat: 0, text: question.text, action: { kind: 'answer', seat: 0 }, answers: [] } as never, private: { '0': { question } } };
  render(<QuestionPrompt state={{ ...t, rules: snap as never }} rules={{ ...rules, snap, act: ((a: { answer?: unknown }) => { answers.push(a.answer); return true; }) as never }} />);
  return { t, answers };
}
const [SINGER, READER, FOREST] = table().players[0].zones.library;
const ORDER = { kind: 'order_items', seat: 0, text: 'Gabo: order your triggers — the first you pick goes on the stack first', items: [
  { id: 's1', label: 'Elf Singer (trigger) — gain 1 life', iid: SINGER }, { id: 's2', label: 'Elf Reader (trigger) — draw 1 card', iid: READER }, { id: 's3', label: 'Token (trigger) — gain 1 life', iid: 'c999' }] } as unknown as Question;
const GROUPS: ShownGroup[] = [{ seat: 0, by: 0, how: 'revealed', iids: [FOREST, SINGER, READER], to: { [FOREST]: 'shuffled', [SINGER]: 'battlefield', [READER]: 'battlefield' } }];

it('the cards revealed stand above the order of the triggers, the ones that entered first, each with where it went', async () => {
  ask(() => ({ question: { ...ORDER, shownBy: [{ seat: 0, how: 'revealed', names: ['Old Forest', 'Elf Singer', 'Elf Reader'] }] } as Question, groups: GROUPS }));
  const row = within(screen.getByTestId('question-shown-revealed-0'));
  expect(row.getByText('You revealed · 3')).toBeTruthy();
  expect(row.getAllByTestId(/^revealed-c/).map((x) => x.props.testID)).toEqual([SINGER, READER, FOREST].map((x) => `revealed-${x}`));
  expect(screen.getByTestId(`revealed-to-${SINGER}`)).toHaveTextContent('onto the battlefield');
  expect(screen.getByTestId(`revealed-to-${FOREST}`)).toHaveTextContent('shuffled into the library');
  // (Not said twice, in words.)
  expect(screen.queryByTestId('told-revealed-0')).toBeNull();
  // A tap reads one large.
  fireEvent.press(row.getByTestId(`revealed-${FOREST}`));
  expect(row.getAllByText('Old Forest text.').length).toBeGreaterThan(0);
});

it('every trigger has its card\'s picture; a tap on it shows it large and picks nothing; the words pick; no picture, only the words', () => {
  const { answers } = ask(() => ({ question: ORDER }));
  expect(screen.getAllByTestId(/^row-card-/).map((x) => x.props.testID)).toEqual([`row-card-${SINGER}`, `row-card-${READER}`]);
  fireEvent.press(screen.getByTestId(`row-card-${READER}`));
  expect(screen.getByLabelText('Elf Reader: put it back')).toBeTruthy();
  expect(screen.getByText('Keep this order')).toBeTruthy();
  fireEvent.press(screen.getByText('Elf Reader (trigger) — draw 1 card'));
  fireEvent.press(screen.getByText('Token (trigger) — gain 1 life'));
  fireEvent.press(screen.getByText('Elf Singer (trigger) — gain 1 life'));
  fireEvent.press(screen.getByText('Confirm'));
  expect(answers).toEqual([['s2', 's3', 's1']]);
});

it('an older table server: no cards in the question, the names in words as before', () => {
  ask(() => ({ question: { ...ORDER, items: [{ id: 's1', label: 'Elf Singer (trigger)' }], shownBy: [{ seat: 0, how: 'revealed', names: ['Old Forest'] }] } as Question }));
  expect(screen.getByTestId('told-revealed-0')).toHaveTextContent('You revealed: Old Forest');
  expect(screen.queryByTestId(/^row-card-/)).toBeNull();
});

it('in Spanish; and the cards the question itself offers are not shown a second time', async () => {
  await i18n.changeLanguage('es');
  ask(() => ({ question: { kind: 'choose_objects', seat: 0, among: [SINGER], min: 0, max: 1, text: 'Gabo: cast it?' } as unknown as Question, groups: GROUPS }));
  const row = within(screen.getByTestId('question-shown-revealed-0'));
  expect(row.queryByTestId(`revealed-${SINGER}`)).toBeNull();
  expect(row.getByTestId(`revealed-to-${READER}`)).toHaveTextContent('al campo de batalla');
});

it('dividing damage among permanents shows each one; another player\'s face-down permanent stays a back', () => {
  const t = table(), bear = t.players[1].zones.library[0];
  const state = { ...t, cards: { ...t.cards, [bear]: { ...t.cards[bear], faceDown: true } } } as TableState;
  render(<DivideBody q={{ kind: 'divide', seat: 0, total: 2, text: 'x', preset: [1, 1, 0], parts: [{ id: SINGER, label: 'Elf Singer' }, { id: bear, label: 'a face-down creature' }, { id: 'p1', label: 'Ana' }] } as never} state={state} answer={() => {}} />);
  expect(screen.getAllByTestId(/^row-card-/)).toHaveLength(2);
  expect(screen.queryByText('Ana Bear')).toBeNull();
});

describe('when nothing is asked (useReveals)', () => {
  const hook = (asking = false) => renderHook(({ state }: { state: TableState }) => useReveals(state, true, asking), { initialProps: { state: told(table(), 0) } });
  const t = table();

  it('the sheet opens by itself for whoever did it, not for the others, who keep a notice until they look', () => {
    jest.useFakeTimers();
    const mine = hook(), theirs = hook(), shown = (doer: number) => ({ ...told(t, 1, GROUPS, doer, 9), turn: 3, step: 'main1' } as TableState);
    mine.rerender({ state: shown(0) });
    theirs.rerender({ state: shown(1) });
    expect([mine.result.current.open, theirs.result.current.open]).toEqual([true, false]);
    // Later steps, long after: his sheet is still there, their notice too.
    for (const h of [mine, theirs]) h.rerender({ state: { ...told(t, 0, undefined, undefined, 20), turn: 3, step: 'end' } as TableState });
    act(() => { jest.advanceTimersByTime(120_000); });
    expect(mine.result.current.open).toBe(true);
    expect(theirs.result.current.notice).not.toBeNull();
    // Looked at: then it goes by itself as before.
    act(() => theirs.result.current.setOpen(true));
    act(() => theirs.result.current.setOpen(false));
    act(() => { jest.advanceTimersByTime(120_000); });
    expect(theirs.result.current.notice).toBeNull();
    act(() => mine.result.current.dismiss());
    expect([mine.result.current.open, mine.result.current.notice]).toEqual([false, null]);
    jest.useRealTimers();
  });

  it('a second reveal while the first is open waits its turn', () => {
    const h = hook(), two: ShownGroup[] = [{ seat: 0, by: 0, how: 'revealed', iids: [FOREST], to: { [FOREST]: 'hand' } }];
    h.rerender({ state: told(t, 1, GROUPS, 0, 9) });
    h.rerender({ state: told(t, 2, two, 0, 12) });
    expect(h.result.current.reveal?.cards).toHaveLength(3);
    act(() => h.result.current.dismiss());
    expect(h.result.current.open).toBe(true);
    expect(h.result.current.reveal?.cards).toHaveLength(1);
    act(() => h.result.current.dismiss());
    expect([h.result.current.open, h.result.current.notice]).toEqual([false, null]);
  });

  it('shown above the question already: no sheet opens, and the step\'s end only fills in where the cards went', () => {
    const h = hook(true), before: ShownGroup[] = [{ ...GROUPS[0], to: undefined }];
    h.rerender({ state: told(t, 1, before, 0, 9) });
    expect([h.result.current.open, h.result.current.reveal?.cards[0].to]).toEqual([false, undefined]);
    act(() => h.result.current.dismiss());
    h.rerender({ state: told(t, 1, GROUPS, 0, 12) });
    expect([h.result.current.open, h.result.current.notice, h.result.current.reveal?.cards[0].to]).toEqual([false, null, 'battlefield']);
  });
});
