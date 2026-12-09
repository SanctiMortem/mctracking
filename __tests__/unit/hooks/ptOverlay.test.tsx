/**
 * The P/T total over the card's printed P/T box, everywhere the card is drawn: on the battlefield
 * (the board passes the layered total), and in hand or the command zone (Skullbriar keeps its
 * counters: printed + counters). +1/+1 counters are one "+2/+2" chip, never "+1×2".
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { render, screen } from '@testing-library/react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { cardPt } from '@/components/table/pt';
import type { CardDef, CardInstance } from '@/game';

const skullbriar: CardDef = { id: 's', name: 'Skullbriar, the Walking Grave', typeLine: 'Legendary Creature — Zombie Elemental', oracleText: 'Haste', imageNormal: null, imageSmall: null, faces: null, colors: ['B', 'G'], power: '1', toughness: '1' };
const inHand: CardInstance = { iid: 'c1', defId: 's', owner: 0, controller: 0, tapped: false, faceDown: false, faceIndex: 0, counters: { '+1/+1': 2 }, attachedTo: null, pos: null, isToken: false };

describe('P/T on the card face', () => {
  it('in hand or the command zone, counters still count: 3/3 over the printed 1/1, with no "+2/+2" chip beside it', () => {
    render(<BoardCard def={skullbriar} card={inHand} width={90} peek />);
    expect(screen.getByLabelText('3/3')).toBeTruthy();
    // The total is the one number on the card: no "+2/+2" pill beside it (it would read as extra).
    expect(screen.queryByText('+2/+2')).toBeNull();
    expect(screen.queryByText(/×/)).toBeNull();
    expect(screen.queryByText('1/1')).toBeNull();
  });

  it('no counters: no badge off the battlefield (the printed box says it)', () => {
    expect(cardPt(skullbriar, { ...inHand, counters: {} })).toBeNull();
    expect(cardPt(skullbriar, { ...inHand, counters: { '-1/-1': 1 } })).toMatchObject({ power: 0, toughness: 0, tone: 'down' });
  });

  it('on the battlefield the board passes the total: a doubled 7/7 shows 14/14 in the "up" colour', () => {
    const wurm: CardDef = { ...skullbriar, id: 'w', name: 'Wurm', power: '7', toughness: '7' };
    render(<BoardCard def={wurm} card={{ ...inHand, counters: {} }} width={90} pt={{ power: 14, toughness: 14, tone: 'up', damage: 0 }} />);
    expect(screen.getByLabelText('14/14')).toBeTruthy();
  });

  it('a land on the battlefield (the board passes null): no badge', () => {
    render(<BoardCard def={{ ...skullbriar, power: null, toughness: null }} card={{ ...inHand, counters: {} }} width={90} pt={null} />);
    expect(screen.queryByLabelText(/\d+\/\d+/)).toBeNull();
  });
});
