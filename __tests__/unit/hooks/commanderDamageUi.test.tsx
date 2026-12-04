/**
 * Commander damage on the board: the opponents' strip shows "⚔ 12 from Kaalia"; tapping a player
 * opens ± steppers per enemy commander that dispatch the table's commander_damage event.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { OpponentStrip } from '@/components/table/OpponentStrip';
import { apply, createTable, type CardDef, type TableState } from '@/game';

const def = (name: string, typeLine = 'Legendary Creature — Human'): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] });
function table(): TableState {
  const t = createTable([
    { name: 'Gabo', deck: { deckId: 'a', name: 'a', commanders: [def('Kaalia of the Vast')], library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: 10 }] } },
    { name: 'Ana', deck: { deckId: 'b', name: 'b', commanders: [def('Ghalta')], library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: 10 }] } },
  ]);
  return apply({ ...t, phase: 'playing', turn: 1 }, { type: 'commander_damage', seat: 0, to: 1, commander: '0:Kaalia of the Vast', delta: 12 });
}

it("shows what each opponent took, and its steppers add commander damage", () => {
  const dispatch = jest.fn();
  render(<OpponentStrip state={table()} mySeat={0} connected={[0, 1]} dispatch={dispatch} />);
  expect(screen.getByText('⚔ 12 from Kaalia of the Vast')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Ana: commander damage'));
  expect(screen.getByText('Ana: commander damage')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Kaalia of the Vast commander damage plus 1'));
  expect(dispatch).toHaveBeenCalledWith({ type: 'commander_damage', seat: 0, to: 1, commander: '0:Kaalia of the Vast', delta: 1 });
});

it('nothing shows while it is 0', () => {
  const t = createTable([
    { name: 'Gabo', deck: { deckId: 'a', name: 'a', commanders: [def('Kaalia of the Vast')], library: [] } },
    { name: 'Ana', deck: { deckId: 'b', name: 'b', commanders: [], library: [] } },
  ]);
  render(<OpponentStrip state={t} mySeat={0} connected={[0, 1]} />);
  expect(screen.queryByText(/⚔/)).toBeNull();
});
