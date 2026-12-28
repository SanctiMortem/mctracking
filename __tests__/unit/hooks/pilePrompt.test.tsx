/**
 * A pile of identical tokens in a "choose creatures" question (attackers, blockers): one card with its count;
 * a tap picks one of them and opens the stepper for more, and the answer names that many tokens.
 * Also the Sunbird reveal question: tap a revealed card to cast it, or "Don't cast".
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { apply, createTable, type CardDef } from '@/game';
import { CountPrompt, pickOnTable, QuestionBody } from '@/components/table/RulesPanel';
import { draftKeyOf, draftPicks } from '@/components/table/questionDraft';

const def = (id: string, name: string, typeLine: string): CardDef => ({ id, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '1', toughness: '1' });

function table() {
  let t = createTable([{ name: 'Gabo', deck: { deckId: 'd', name: 'd', commanders: [], library: [{ def: def('bear', 'Bear', 'Creature — Bear'), quantity: 3 }] } }, { name: 'Ana', deck: { deckId: 'e', name: 'e', commanders: [], library: [] } }]);
  t = apply(t, { type: 'token_create', seat: 0, def: def('token:soldier', 'Soldier', 'Token Creature — Soldier'), count: 5 });
  t = apply(t, { type: 'move', seat: 0, iids: [t.players[0].zones.library[0]], to: 'battlefield' });
  return t;
}

it('five identical tokens are one pile; the stepper picks how many; the answer has that many tokens', () => {
  const t = table();
  const field = t.players[0].zones.battlefield;
  const answer = jest.fn();
  render(<QuestionBody q={{ kind: 'choose_objects', seat: 0, among: field, min: 0, max: field.length, text: 'Gabo: attack Ana with which creatures?' }} state={t} answer={answer} />);
  // One pile and the Bear: two cards, not six.
  expect(screen.getByLabelText('Soldier ×5')).toBeTruthy();
  expect(screen.getAllByLabelText(/Soldier/)).toHaveLength(1);
  fireEvent.press(screen.getByLabelText('Soldier ×5'));
  expect(screen.getByTestId('pile-stepper')).toBeTruthy();
  // The tap picked one already.
  expect(screen.getByLabelText('1 of 5')).toBeTruthy();
  fireEvent.press(screen.getByText('+'));
  fireEvent.press(screen.getByText('+'));
  expect(screen.getByLabelText('3 of 5')).toBeTruthy();
  fireEvent.press(screen.getByText('−'));
  fireEvent.press(screen.getByLabelText('Bear'));
  fireEvent.press(screen.getByText('Attack with 3'));
  const picked = answer.mock.calls[0][0] as string[];
  expect(picked).toHaveLength(3);
  expect(picked.filter((x) => t.cards[x].isToken)).toHaveLength(2);
  // "All" takes the whole pile.
});

it('All takes the whole pile', () => {
  const t = table();
  const field = t.players[0].zones.battlefield;
  const answer = jest.fn();
  render(<QuestionBody q={{ kind: 'choose_objects', seat: 0, among: field, min: 0, max: field.length, text: 'Gabo: attack Ana with which creatures?' }} state={t} answer={answer} />);
  fireEvent.press(screen.getByLabelText('Soldier ×5'));
  fireEvent.press(screen.getByText('All'));
  fireEvent.press(screen.getByText('Attack with 5'));
  expect((answer.mock.calls[0][0] as string[]).every((x) => t.cards[x].isToken)).toBe(true);
});

it('the reveal-and-cast question: tap a card to cast it, or cast none', () => {
  const t = table();
  const cards = t.players[0].zones.library;
  const answer = jest.fn();
  const v = render(<QuestionBody q={{ kind: 'dig', seat: 0, cards, fit: [cards[0]], min: 0, max: 1, to: 'cast', rest: 'bottom_random', reveal: true, text: 'cast one of these?' }} state={t} answer={answer} />);
  expect(screen.getByText("Don't cast")).toBeTruthy();
  fireEvent.press(screen.getAllByLabelText('Bear')[0]);
  fireEvent.press(screen.getByText('Cast Bear'));
  expect(answer).toHaveBeenCalledWith({ top: [cards[0]], away: [cards[1]] });
  v.unmount();
});

const give = (min: number, max: number, among: string[]) => ({ kind: 'choose_objects' as const, seat: 0, among, min, max, gives: 'sacrifice' as const, text: 'Gabo: Marauder — sacrifice a creature' });

it('sacrifice one: a tap on the pile picks one of it, says so, and sends one', () => {
  const t = table();
  const answer = jest.fn();
  render(<QuestionBody q={give(1, 1, t.players[0].zones.battlefield)} state={t} answer={answer} />);
  expect(screen.getAllByLabelText(/Soldier/)).toHaveLength(1);
  fireEvent.press(screen.getByLabelText('Soldier ×5'));
  expect(screen.getByText('You sacrifice: 1 of your 5 Soldier tokens')).toBeTruthy();
  expect(screen.queryByTestId('pile-stepper')).toBeNull();
  fireEvent.press(screen.getByText('Confirm (1)'));
  expect(answer.mock.calls).toEqual([[[expect.any(String)]]]);
});

it('sacrifice two: each tap is one more, never past what is asked, and one can be taken back', () => {
  const t = table();
  const answer = jest.fn();
  render(<QuestionBody q={give(2, 2, t.players[0].zones.battlefield)} state={t} answer={answer} />);
  const tap = () => fireEvent.press(screen.getAllByLabelText('Soldier ×5')[0]);
  tap();
  expect(screen.getByLabelText('1 of 5')).toBeTruthy();
  fireEvent.press(screen.getByText('+'));
  expect(screen.getByLabelText('2 of 5')).toBeTruthy();
  fireEvent.press(screen.getByText('+'));
  expect(screen.getByLabelText('2 of 5')).toBeTruthy();
  fireEvent.press(screen.getByText('−'));
  expect(screen.getByText('You sacrifice: 1 of your 5 Soldier tokens')).toBeTruthy();
  fireEvent.press(screen.getByText('+'));
  fireEvent.press(screen.getByText('Confirm (2)'));
  expect(new Set(answer.mock.calls[0][0]).size).toBe(2);
});

it('tapped on the table: one of the pile per tap, up to what the question allows', () => {
  const t = table();
  const among = t.players[0].zones.battlefield;
  const lead = among.find((x) => t.cards[x].isToken)!;
  const snap = (text: string, min: number, max: number, of = among) => ({ stack: { seq: 1, items: [] }, pending: { kind: 'resolve', seat: 0, itemId: 's1', text, answers: [] }, private: { '0': { question: give(min, max, of) } } }) as never;
  const picks = (s: never) => draftPicks(draftKeyOf(s))!;
  const one = snap('one', 1, 1), two = snap('two', 2, 2);
  for (let i = 0; i < 3; i++) expect(pickOnTable(one, lead, t)).toBe(true);
  expect(picks(one)).toEqual([lead]);
  pickOnTable(two, lead, t);
  expect(picks(two)).toHaveLength(1);
  pickOnTable(two, lead, t); pickOnTable(two, lead, t);
  expect(new Set(picks(two)).size).toBe(2);
  // The card the pile is drawn as may be the one that isn't offered.
  const rest = snap('rest', 1, 1, among.filter((x) => x !== lead));
  expect(pickOnTable(rest, lead, t)).toBe(true);
  expect(picks(rest)).toHaveLength(1);
  expect(picks(rest)).not.toContain(lead);
});

it('"Sacrifice some…" and "Activate ×N" of something given up start at one; other abilities at all of them', () => {
  const start = (ask: object) => { const doCount = jest.fn(); const v = render(<CountPrompt rules={{ countAsk: ask, askCount: jest.fn(), doCount } as never} />); const label = screen.getByLabelText(/^\d of 3$/).props.accessibilityLabel; v.unmount(); return label; };
  expect(start({ iid: 'x', max: 3, what: 'sacrifice' })).toBe('1 of 3');
  expect(start({ iid: 'x', max: 3, what: 'activate', index: 0, gives: true })).toBe('1 of 3');
  expect(start({ iid: 'x', max: 3, what: 'activate', index: 0 })).toBe('3 of 3');
});
