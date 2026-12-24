/**
 * The attack / block question on the phone with creatures a rule binds (508.1d, 509.1c): they open
 * picked, each card says it is required, the reasons are listed above the cards, and the player can
 * still take one out (the engine then refuses with the reason).
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { createTable, type CardDef } from '@/game';
import { QuestionBody } from '@/components/table/RulesPanel';

const def = (id: string, name: string): CardDef => ({ id, name, typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2', manaValue: 2 });

it('forced attackers open picked, marked "Required", with the reason; one can still be taken out', () => {
  const t = createTable([{ name: 'Gabo', deck: { deckId: 'd', name: 'd', commanders: [], library: [{ def: def('bear', 'Bear'), quantity: 1 }, { def: def('cub', 'Cub'), quantity: 1 }, { def: def('elf', 'Elf'), quantity: 1 }] } }]);
  const lib = t.players[0].zones.library;
  const id = (n: string) => lib.find((x) => t.defs[t.cards[x].defId].name === n)!;
  const answer = jest.fn();
  render(<QuestionBody q={{ kind: 'choose_objects', seat: 0, among: lib, min: 0, max: lib.length, preset: [id('Bear'), id('Cub')], forced: { [id('Bear')]: 'Bear attacks each combat if able (Warlord)', [id('Cub')]: 'Cub attacks each combat if able (Warlord)' }, text: 'Gabo: attack with which creatures?' }} state={t} answer={answer} />);
  expect(screen.getByTestId('choice-forced')).toBeTruthy();
  expect(screen.getByText('⚔ Bear attacks each combat if able (Warlord)')).toBeTruthy();
  expect(screen.getAllByText('Required · picked')).toHaveLength(2);
  fireEvent.press(screen.getByText('Attack with 2'));
  expect(answer).toHaveBeenLastCalledWith([id('Bear'), id('Cub')]);
  // Taken out: its mark says so, and the declaration goes to the engine as the player made it.
  fireEvent.press(screen.getByLabelText('Cub'));
  expect(screen.getByText('Required · tap to pick')).toBeTruthy();
  fireEvent.press(screen.getByText('Attack with 1'));
  expect(answer).toHaveBeenLastCalledWith([id('Bear')]);
});
