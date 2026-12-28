/**
 * Questions the player can answer knowing what they do (See-and-use council, A3–A8, A10, A12, A13, A7b): what the last
 * button really does, the order of a scry and of the cards on the bottom, "the first goes first", limits on a number,
 * a card one tap away, a grey button that says why, notes one at a time. In English and Spanish. Made-up cards.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => {} }));
jest.mock('@/components/table/DragLayer', () => ({ DragProvider: ({ children }: { children: unknown }) => children, DraggableCard: ({ children }: { children: unknown }) => children, useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }) }));
jest.mock('@/components/table/TableCamera', () => ({ useCamera: () => ({}), TableViewport: ({ children }: { children: unknown }) => children }));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { fireEvent, render, screen, within } from '@testing-library/react-native';
import i18n from 'i18next';

import { optionWords } from '@/components/table/askData';
import { alsoLabel, mainEngineAction, otherCasts } from '@/components/table/focusActions';
import { HandCardButtons, NoteBanner } from '@/components/table/GoldfishTable';
import { draftKeyOf } from '@/components/table/questionDraft';
import { costLine, QuestionBody, QuestionPrompt } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import type { Question } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Hound: ['Creature — Dog', 'When Hound enters, Hound deals 1 damage to any target.', ['1', '1']],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Rock: ['Artifact', ''],
  Wisp: ['Creature — Spirit', '', ['1', '1']],
};
beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
afterEach(async () => { await i18n.changeLanguage('en'); });

const controls = (g: LiveTable, more: object = {}) => ({ snap: g.snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), abilitiesOf: () => [], showPeek: jest.fn(), ...more }) as unknown as RulesControls;
function body(q: Question, g: LiveTable) {
  const answer = jest.fn();
  render(<QuestionBody q={q} state={g.t} answer={answer} />);
  return answer;
}
const table = () => new LiveTable(CARDS, [['Hound', 'Bear', 'Rock', 'Wisp'], ['Bear']]);

function houndAsks(seat = 0) {
  const g = new LiveTable(CARDS, seat ? [['Bear'], ['Hound']] : [['Hound'], ['Bear']]);
  g.t = { ...g.t, activeSeat: seat };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat, iid: g.hand('Hound', seat), pay: { self: true } });
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  return g;
}

it("a trigger's target: it has to be chosen (603.3d), so nothing says it is taken back; what it does is in Spanish", async () => {
  const g = houndAsks();
  expect(g.snap.pending?.kind).toBe('targets');
  const v = render(<QuestionPrompt state={g.t} rules={controls(g)} />);
  expect(screen.getByTestId('must-target')).toHaveTextContent("Its target has to be chosen. It can't be taken back.");
  expect(screen.queryByText('Take it back')).toBeNull();
  v.unmount();
  await i18n.changeLanguage('es');
  render(<QuestionPrompt state={g.t} rules={controls(g, { abilitiesOf: () => [{ index: 0, face: 0, label: 'When Hound enters, Hound deals 1 damage to any target.' }] })} />);
  expect(screen.getByTestId('must-target')).toHaveTextContent('Hay que elegir su objetivo. No se puede cancelar.');
  expect(within(screen.getByTestId('prompt-context')).getByText(/hacer 1 de daño a cualquier objetivo/)).toBeTruthy();
  expect(screen.queryByText(/deals 1 damage/)).toBeNull();
});

it('scry: the ones kept are put in order, and the bottom takes them as tapped', () => {
  const g = table();
  const [hound, bear, rock, wisp] = ['Hound', 'Bear', 'Rock', 'Wisp'].map((n) => g.hand(n));
  const answer = body({ kind: 'order_library', seat: 0, cards: [hound, bear, rock, wisp], away: 'bottom', text: 'Gabo: scry 4' }, g);
  fireEvent.press(screen.getByLabelText('Wisp'));
  fireEvent.press(screen.getByLabelText('Hound'));
  fireEvent.press(screen.getByText('Next: order them'));
  expect(answer).not.toHaveBeenCalled();
  expect(screen.getByText('Tap them in the order you want to draw them. The first one ends on top.')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Rock'));
  fireEvent.press(screen.getByLabelText('Bear'));
  fireEvent.press(screen.getByText('Confirm'));
  expect(answer).toHaveBeenCalledWith({ top: [rock, bear], away: [wisp, hound] });
});

it('scry 1 is still one tap', () => {
  const g = table();
  const answer = body({ kind: 'order_library', seat: 0, cards: [g.hand('Bear')], away: 'bottom', text: 'Gabo: scry 1' }, g);
  fireEvent.press(screen.getByText('Done'));
  expect(answer).toHaveBeenCalledWith({ top: [g.hand('Bear')], away: [] });
});

it('the rest on the bottom in any order: the order is asked', async () => {
  await i18n.changeLanguage('es');
  const g = table();
  const [hound, bear, rock] = ['Hound', 'Bear', 'Rock'].map((n) => g.hand(n));
  const answer = body({ kind: 'dig', seat: 0, cards: [hound, bear, rock], fit: [bear], min: 0, max: 1, to: 'hand', rest: 'bottom_any_order', text: 'x' } as Question, g);
  fireEvent.press(screen.getByLabelText('Bear'));
  fireEvent.press(screen.getByText('Listo'));
  expect(screen.getByText('Tócalas en el orden en que van al fondo. La última queda hasta abajo.')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Rock'));
  fireEvent.press(screen.getByText('Dejar este orden (el resto después)'));
  expect(answer).toHaveBeenCalledWith({ top: [bear], away: [rock, hound] });
});

it('things done one after another: the first tapped goes first, with no word of the stack', () => {
  const g = table();
  const answer = body({ kind: 'order_items', first: true, seat: 0, items: [{ id: 'a', label: 'Hound' }, { id: 'b', label: 'Bear' }], text: 'x' }, g);
  expect(screen.getByText('Tap them in order: the first goes first.')).toBeTruthy();
  fireEvent.press(screen.getByText('Bear'));
  expect(screen.getByText('#1')).toBeTruthy();
  expect(screen.queryByText(/stack/)).toBeNull();
  fireEvent.press(screen.getByText('Keep this order (rest after)'));
  expect(answer).toHaveBeenCalledWith(['b', 'a']);
});

it('a number: its limit is written and − / + stay inside it', () => {
  const answer = body({ kind: 'number', seat: 0, max: 2, text: 'x' }, table());
  expect(screen.getByText('From 0 to 2')).toBeTruthy();
  for (let i = 0; i < 4; i++) fireEvent.press(screen.getByLabelText('Plus 1'));
  fireEvent.press(screen.getByText('OK'));
  expect(answer).toHaveBeenCalledWith(2);
});

it('a question nothing on the stack asks shows its card with a tap (a commander going to the command zone)', () => {
  const g = table().put(0, 'Bear').act({ kind: 'start' });
  const question: Question = { kind: 'may', seat: 0, text: 'Gabo: put Bear in the command zone instead?', ask: { key: 'commandInstead', p: { card: 'Bear' } } };
  const snap = { ...g.snap, pending: { kind: 'replay', seat: 0, text: question.text, ask: question.ask, action: { kind: 'pass', seat: 0 }, answers: [] }, private: { '0': { question } } };
  const showPeek = jest.fn();
  render(<QuestionPrompt state={g.t} rules={controls(g, { snap, showPeek })} />);
  fireEvent.press(screen.getByText('Tap to see Bear'));
  expect(showPeek).toHaveBeenCalledWith({ iid: g.field('Bear')[0] });
  // Asked as the game moved on: dropping it only asked it again. (What the player chose to do can still be dropped.)
  expect(screen.queryByText('Cancel')).toBeNull();
  const chosen = { ...snap, pending: { ...snap.pending, action: { kind: 'activate', seat: 0, iid: g.field('Bear')[0], index: 0 } } };
  screen.rerender(<QuestionPrompt state={g.t} rules={controls(g, { snap: chosen, showPeek })} />);
  expect(screen.getByText('Cancel')).toBeTruthy();
});

it('what a cost adds up to is in the player\'s language, card names as they are', async () => {
  const lines = ['{B}{R}{G}', '+ 2 (commander tax)', '+ 1 (cast this way)', '+ 1 (Trinisphere: at least 3)', '= 6'];
  expect(lines.map(costLine)).toEqual(lines);
  await i18n.changeLanguage('es');
  expect(lines.map(costLine)).toEqual(['{B}{R}{G}', '+ 2 (impuesto de comandante)', '+ 1 (por lanzarlo así)', '+ 1 (Trinisphere: mínimo 3)', '= 6']);
});

it('an answer for choosing nothing, and what each replacement does, are in Spanish', async () => {
  await i18n.changeLanguage('es');
  const g = table();
  body({ kind: 'choose_objects', seat: 0, among: [g.hand('Bear')], min: 0, max: 1, none: "Don't cast it", text: 'x' } as Question, g);
  expect(screen.getByText('No lanzarla')).toBeTruthy();
  expect(optionWords('Shield (prevent the next 3)')).toBe('Shield (evita los próximos 3)');
  expect(optionWords('Season (×2) then Maker (+1): 3 Treasure')).toBe('Season (×2), luego Maker (+1): 3 Treasure');
  await i18n.changeLanguage('en');
  expect(optionWords('Shield (prevent the next 3)')).toBe('Shield (prevent the next 3)');
});

it("the lifted card's grey button says why when tapped; a working one works", async () => {
  const onWhy = jest.fn(), onPress = jest.fn();
  const v = render(<HandCardButtons main={{ label: 'Cast', disabled: 'no legal target for it (601.2c)', onPress }} onMore={() => {}} onWhy={onWhy} />);
  fireEvent.press(screen.getByText('Cast'));
  expect(onPress).not.toHaveBeenCalled();
  expect(onWhy).toHaveBeenCalledWith('Cast: no legal target');
  v.rerender(<HandCardButtons main={{ label: 'Cast', onPress }} onMore={() => {}} onWhy={onWhy} />);
  fireEvent.press(screen.getByText('Cast'));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('the other ways to cast stand beside Cast, not behind More (Cyclonic Rift: Cast and Overload)', () => {
  const cast = jest.fn(), overload = jest.fn(), onWhy = jest.fn();
  const rows = [
    { label: 'Cast', hint: '{1}{U}', onPress: cast },
    { label: 'Cast · Overload {6}{U}', hint: 'no targets: each one', onPress: overload },
    { label: 'Activate', hint: 'Equip {2}', onPress: () => {} },
    { label: 'Cast · Dash {2}{R}', disabled: 'only at sorcery speed', onPress: () => {} },
    { label: 'Cast face down · {3}', onPress: () => {} },
  ];
  const main = mainEngineAction(rows);
  const also = otherCasts(rows, main);
  // Only casts, in the order they came, two at most; never the main one again, never another kind of action.
  expect(also.map((a) => a.label)).toEqual(['Cast · Overload {6}{U}', 'Cast · Dash {2}{R}']);
  expect(alsoLabel(also[0])).toBe('Overload {6}{U}');
  expect(otherCasts([rows[0]], main)).toEqual([]);
  render(<HandCardButtons main={main} also={also} onMore={() => {}} onWhy={onWhy} />);
  expect(screen.getAllByTestId('hand-card-also')).toHaveLength(2);
  fireEvent.press(screen.getAllByTestId('hand-card-also')[0]);
  expect(overload).toHaveBeenCalledTimes(1);
  expect(cast).not.toHaveBeenCalled();
  // One that can't be done now is there, grey, and says why.
  fireEvent.press(screen.getAllByTestId('hand-card-also')[1]);
  expect(onWhy).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByText('Cast'));
  expect(cast).toHaveBeenCalledTimes(1);
});

it('notes to do by hand: one at a time, each with its card', async () => {
  await i18n.changeLanguage('es');
  const g = table().put(0, 'Bear', 'Rock');
  const onSee = jest.fn(), onDone = jest.fn();
  render(<NoteBanner byHand={['Bear: draw by hand', 'nothing known here: check it']} state={g.t} onSee={onSee} onDone={onDone} />);
  expect(screen.getByText('1 de 2 · Te toca hacerlo a mano: Bear: draw by hand')).toBeTruthy();
  fireEvent.press(screen.getByText('Ver carta'));
  expect(onSee).toHaveBeenCalledWith(g.field('Bear')[0]);
  fireEvent.press(screen.getByText('Siguiente'));
  expect(screen.queryByText('Ver carta')).toBeNull();
  expect(onDone).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText('OK'));
  expect(onDone).toHaveBeenCalled();
});

it('a board wipe: each of the like triggers says which it is, what set it off and what it does; a pick stays in its own question', async () => {
  const g = new LiveTable({ ...CARDS, Leech: ['Creature — Vampire', 'Whenever a creature dies, target player loses 1 life.', ['0', '1']], Wrath: ['Sorcery', 'Destroy all creatures.', undefined, 1, '{G}'] }, [['Leech', 'Bear', 'Wisp', 'Wrath'], ['Bear']]);
  g.put(0, 'Leech', 'Bear', 'Wisp').act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Wrath'), pay: { self: true } });
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  await i18n.changeLanguage('es');
  const said: string[] = [], keys = new Set<string | null>();
  for (let i = 0; i < 6 && (g.snap.private['0']?.question as Question | undefined)?.trig; i++) {
    const v = render(<QuestionPrompt state={g.t} rules={controls(g)} />);
    said.push([screen.getByTestId('prompt-trig').props.children].flat().join(''));
    keys.add(draftKeyOf(g.snap));
    fireEvent.press(screen.getByText(g.t.players[1].name));
    v.unmount();
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
  }
  expect(said.map((x) => x.split(' · ').slice(0, 2).join(' · ')).sort()).toEqual(['1 de 3 · por Leech', '2 de 3 · por Bear', '3 de 3 · por Wisp']);
  expect(said[0]).toMatch(/pierde una vida/);
  expect(keys.size).toBe(3);
});
