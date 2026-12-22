/**
 * A search or choice limited by a total ("any number of creature cards with total mana value 6 or less", collect
 * evidence 4): the question shows the running total, cards that would go over it can't be picked, and Confirm
 * waits until the choice keeps to it.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { createTable, type CardDef } from '@/game';
import { QuestionBody } from '@/components/table/RulesPanel';

const def = (id: string, name: string, mv: number): CardDef => ({ id, name, typeLine: 'Creature — Beast', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '1', toughness: '1', manaValue: mv });

function table() {
  return createTable([{ name: 'Gabo', deck: { deckId: 'd', name: 'd', commanders: [], library: [{ def: def('giant', 'Giant', 4), quantity: 1 }, { def: def('bear', 'Bear', 2), quantity: 1 }, { def: def('elf', 'Elf', 1), quantity: 1 }] } }]);
}

it('search with a total at most 6: running total, over-the-total cards disabled, confirm with a legal set', () => {
  const t = table();
  const lib = t.players[0].zones.library;
  const mv = Object.fromEntries(lib.map((x) => [x, t.defs[t.cards[x].defId].manaValue ?? 0]));
  const id = (n: string) => lib.find((x) => t.defs[t.cards[x].defId].name === n)!;
  const answer = jest.fn();
  render(<QuestionBody q={{ kind: 'search', seat: 0, among: lib, unsure: [], max: lib.length, to: 'battlefield', total: { stat: 'mana_value', op: '<=', value: 6, of: mv }, text: 'Gabo: search for any number of creature cards with total mana value 6 or less' }} state={t} answer={answer} />);
  expect(screen.getByTestId('choice-total').props.children).toBe('Total mana value: 0 (6 or less)');
  fireEvent.press(screen.getByLabelText('Giant'));
  fireEvent.press(screen.getByLabelText('Bear'));
  expect(screen.getByTestId('choice-total').props.children).toBe('Total mana value: 6 (6 or less)');
  // The Elf would make 7: it can't be picked now.
  fireEvent.press(screen.getByLabelText('Elf'));
  expect(screen.getByTestId('choice-total').props.children).toBe('Total mana value: 6 (6 or less)');
  fireEvent.press(screen.getByText('Confirm (2)'));
  expect(answer).toHaveBeenCalledWith([id('Giant'), id('Bear')]);
});

it('a choice with a total at least 4: Confirm waits until the total is reached; none is allowed', () => {
  const t = table();
  const lib = t.players[0].zones.library;
  const mv = Object.fromEntries(lib.map((x) => [x, t.defs[t.cards[x].defId].manaValue ?? 0]));
  const answer = jest.fn();
  render(<QuestionBody q={{ kind: 'choose_objects', seat: 0, among: lib, min: 0, max: lib.length, total: { stat: 'mana_value', op: '>=', value: 4, of: mv }, text: 'Gabo: exile any number of cards with total mana value 4 or more' }} state={t} answer={answer} />);
  fireEvent.press(screen.getByLabelText('Bear'));
  fireEvent.press(screen.getByLabelText('Elf'));
  expect(screen.getByTestId('choice-total').props.children).toBe('Total mana value: 3 (4 or more)');
  fireEvent.press(screen.getByText('Confirm (2)'));
  expect(answer).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText('Giant'));
  fireEvent.press(screen.getByText('Confirm (3)'));
  expect(answer).toHaveBeenCalledTimes(1);
});
