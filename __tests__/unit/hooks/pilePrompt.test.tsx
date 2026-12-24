/**
 * A pile of identical tokens in a "choose creatures" question (attackers, blockers): one card with its count;
 * a tap opens the "how many" stepper (as Sacrifice some… does), and the answer names that many tokens.
 * Also the Sunbird reveal question: tap a revealed card to cast it, or "Don't cast".
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { apply, createTable, type CardDef } from '@/game';
import { QuestionBody } from '@/components/table/RulesPanel';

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
  fireEvent.press(screen.getByText('+'));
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
