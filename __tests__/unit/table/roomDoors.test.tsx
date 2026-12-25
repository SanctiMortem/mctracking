/**
 * Gabo, 2026-12-13: a Room's locked door showed only as words at the top of the card. Each locked half
 * is now covered by a shade and a big red lock (the first door is the picture's bottom half, the second
 * its top half); unlocked halves show as printed; inspecting the card, the lock is tapped to look.
 * Made-up Room.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { fireEvent, render, screen } from '@testing-library/react-native';

import { BoardCard, CARD_RATIO } from '@/components/table/BoardCard';
import type { CardDef, CardInstance } from '@/game';

const room: CardDef = {
  id: 'r', name: 'Dusty Hall // Grand Vault', typeLine: 'Enchantment — Room // Enchantment — Room',
  oracleText: 'When you unlock this door, you gain 1 life.\n//\nWhen you unlock this door, you gain 5 life.',
  imageNormal: null, imageSmall: null, faces: null, colors: ['W'], power: null, toughness: null, manaCost: '{1}{W} // {4}{W}{W}', manaValue: 8,
};
const inst = (chosen?: Record<string, string>): CardInstance => ({ iid: 'c1', defId: 'r', owner: 0, controller: 0, tapped: false, faceDown: false, faceIndex: 0, counters: {}, ...(chosen ? { chosen } : {}) } as CardInstance);
const W = 100;
const flat = (testID: string) => Object.assign({}, ...[screen.getByTestId(testID).props.style].flat(3).filter(Boolean));

it('covers only the locked door: the second door, on the top half', () => {
  render(<BoardCard def={room} card={inst({ door0: '1' })} width={W} doors />);
  expect(screen.queryByTestId('room-door-0')).toBeNull();
  const top = flat('room-door-1');
  expect(top.top).toBe(0);
  expect(top.height).toBeCloseTo((W * CARD_RATIO) / 2);
  expect(screen.getByLabelText('Locked: Grand Vault')).toBeTruthy();
});

it('the first door is the bottom half; both covered when both are locked', () => {
  render(<BoardCard def={room} card={inst()} width={W} doors />);
  expect(flat('room-door-0').top).toBeCloseTo((W * CARD_RATIO) / 2);
  expect(screen.getByTestId('room-door-1')).toBeTruthy();
});

it('no locks once both doors are open, nor off the battlefield, nor on another card', () => {
  render(<BoardCard def={room} card={inst({ door0: '1', door1: '1' })} width={W} doors />);
  expect(screen.queryByTestId('room-door-0')).toBeNull();
  expect(screen.queryByTestId('room-door-1')).toBeNull();
  screen.unmount();
  render(<BoardCard def={room} card={inst()} width={W} />);
  expect(screen.queryByTestId('room-door-1')).toBeNull();
  screen.unmount();
  render(<BoardCard def={{ ...room, name: 'Plain Thing', typeLine: 'Enchantment', manaCost: '{W}' }} card={inst()} width={W} doors />);
  expect(screen.queryByTestId('room-door-1')).toBeNull();
});

it('inspecting it, tapping the lock shows that door and its cost, and tapping again shuts it', () => {
  render(<BoardCard def={room} card={inst({ door0: '1' })} width={240} large doors />);
  expect(screen.getByText(/Locked: Grand Vault · tap to look/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('room-door-1'));
  expect(screen.getByLabelText('Locked: Grand Vault · {4}{W}{W}')).toBeTruthy();
  fireEvent.press(screen.getByTestId('room-door-1'));
  expect(screen.getByText(/tap to look/)).toBeTruthy();
});
