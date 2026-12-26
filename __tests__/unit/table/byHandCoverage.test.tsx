/**
 * The by-hand controls that came with the coverage work (gate 1): how often the Ring has tempted a player, who the
 * Ring-bearer is, and a Case solved. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { CardByHandSheet, PlayerByHandSheet } from '@/components/table/ByHandSheet';
import { OptionList } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { bearerOf, ringOf } from '@/rules/engine/ring';
import { BASE, LiveTable } from '../rules/newDecksHelpers';

const controls = (g: LiveTable) => ({ get snap() { return g.snap; }, act: (a: Parameters<RulesControls['act']>[0]) => { g.act(a); return true; }, pickAbility: () => {} }) as unknown as RulesControls;

it('the Ring by hand: the emblem and the count, then a bearer, and only one at a time', () => {
  const g = new LiveTable({ ...BASE }, [['Bear', 'Wolf'], ['Ogre']]).put(0, 'Bear').put(0, 'Wolf');
  g.act({ kind: 'start' });
  const [bear] = g.field('Bear'), [wolf] = g.field('Wolf');
  const none = render(<CardByHandSheet state={g.t} rules={controls(g)} iid={bear} onClose={() => {}} />);
  expect(screen.queryByText('Ring-bearer')).toBeNull(); // nobody has the emblem yet
  none.unmount();
  const p = render(<PlayerByHandSheet state={g.t} rules={controls(g)} seat={0} onClose={() => {}} />);
  fireEvent.press(screen.getByLabelText('Times the Ring tempted them +1'));
  expect(ringOf(g.t, 0)).toBeTruthy();
  expect(g.snap.overlay.ringTempted).toEqual({ '0': 1 });
  p.unmount();
  for (const iid of [bear, wolf]) {
    const c = render(<CardByHandSheet state={g.t} rules={controls(g)} iid={iid} onClose={() => {}} />);
    fireEvent.press(screen.getByText('Ring-bearer'));
    expect(bearerOf(g.t, 0)).toBe(iid);
    c.unmount();
  }
  expect(g.t.cards[bear].chosen?.ringBearer).toBeUndefined();
});

it('a Case can be marked solved, and unmarked', () => {
  const g = new LiveTable({ ...BASE, File: ['Enchantment — Case', '', undefined, 2] }, [['File'], ['Ogre']]).put(0, 'File');
  g.act({ kind: 'start' });
  const [file] = g.field('File');
  const c = render(<CardByHandSheet state={g.t} rules={controls(g)} iid={file} onClose={() => {}} />);
  fireEvent.press(screen.getByText('Solved'));
  expect(g.t.cards[file].chosen?.solved).toBeTruthy();
  c.rerender(<CardByHandSheet state={g.t} rules={controls(g)} iid={file} onClose={() => {}} />);
  fireEvent.press(screen.getAllByText('Solved')[0]);
  expect(g.t.cards[file].chosen?.solved).toBeFalsy();
});

it('naming a card: one of the list, or any other typed (201.4)', () => {
  const g = new LiveTable({ ...BASE }, [['Bear'], ['Ogre']]);
  const answer = jest.fn();
  render(<OptionList names options={['Bear', 'Wolf']} state={g.t} answer={answer} />);
  expect(screen.queryByText(/Any card/)).toBeNull();
  fireEvent.changeText(screen.getByTestId('option-search'), 'wolf');
  expect(screen.queryByText(/Any card/)).toBeNull(); // it is on the list
  fireEvent.press(screen.getByText('Wolf'));
  expect(answer).toHaveBeenLastCalledWith(1);
  fireEvent.changeText(screen.getByTestId('option-search'), ' Ogre ');
  fireEvent.press(screen.getByText('Any card: name “Ogre”'));
  expect(answer).toHaveBeenLastCalledWith(['Ogre']);
});
