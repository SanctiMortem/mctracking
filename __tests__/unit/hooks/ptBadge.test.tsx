/** The board's P/T badge: one total ("3/3"), not "+1×2"; other counters stay chips. */
import { render, screen } from '@testing-library/react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { MANA_GLYPHS } from '@/components/table/manaGlyphs';
import type { CardDef, CardInstance } from '@/game';

const def: CardDef = { id: 'sk', name: 'Skullbriar', typeLine: 'Legendary Creature — Zombie', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '1', toughness: '1' };
const card: CardInstance = { iid: 'c1', defId: 'sk', owner: 0, controller: 0, tapped: false, faceDown: false, faceIndex: 0, counters: { '+1/+1': 2, charge: 1 }, attachedTo: null, pos: null, isToken: false };

it('shows the total and keeps other counters as chips', () => {
  render(<BoardCard def={def} card={card} width={80} pt={{ power: 3, toughness: 3, tone: 'up', damage: 1 }} />);
  // One damage on it: what is left of its toughness, and no label beside it.
  expect(screen.getByText('3/2')).toBeTruthy();
  expect(screen.getByLabelText('3/2, 1 damage marked this turn')).toBeTruthy();
  expect(screen.queryByText('+1×2')).toBeNull();
  expect(screen.getByText(`${MANA_GLYPHS['counter-charge']}1`)).toBeTruthy();
  // The total is the one number on the card: no "+2/+2" pill beside it (it would read as extra).
    expect(screen.queryByText('+2/+2')).toBeNull();
  expect(screen.queryByText(/dmg/)).toBeNull();
});
