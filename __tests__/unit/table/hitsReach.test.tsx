/** "−3" floats over what was hit: only that card is drawn, when the number comes and when it goes; the players' row hears of all. */
import { act, render, screen } from '@testing-library/react-native';
import { memo, useState } from 'react';
import { Text } from 'react-native';

import { DamageHits, type Hits, useHit, useHits } from '@/components/table/combatLook';

const drawn: Record<string, number> = {};
const Card = memo(function Card({ id }: { id: string }) {
  drawn[id] = (drawn[id] ?? 0) + 1;
  const hit = useHit(id);
  return <Text testID={id}>{hit ? `−${hit.n}` : 'calm'}</Text>;
});
const Row = memo(function Row() { return <Text testID="row">{[...useHits().keys()].join(',')}</Text>; });
let set: (h: Hits) => void = () => {};
function Table({ more }: { more?: boolean }) {
  const [hits, setHits] = useState<Hits>(new Map());
  set = setHits;
  return <DamageHits.Provider value={hits}><Card id="c1" /><Card id="c2" /><Card id="c3" />{more ? <Card id="c4" /> : null}<Row /></DamageHits.Provider>;
}
const says = (id: string) => screen.getByTestId(id).props.children;

test('the number comes and goes on the card that was hit, and only there', () => {
  const s = render(<Table />);
  act(() => set(new Map([['c2', { n: 3, key: 'a' }], ['seat:1', { n: 2, key: 'b' }]])));
  expect([says('c1'), says('c2'), says('c3'), says('row')]).toEqual(['calm', '−3', 'calm', 'c2,seat:1']);
  expect(drawn).toEqual({ c1: 1, c2: 2, c3: 1 });
  // A second hit on the same card is a new number.
  act(() => set(new Map([['c2', { n: 1, key: 'c' }]])));
  expect(says('c2')).toBe('−1');
  act(() => set(new Map()));
  expect([says('c2'), says('row')]).toEqual(['calm', '']);
  expect(drawn).toEqual({ c1: 1, c2: 4, c3: 1 });
  // A card that comes while a number floats reads the one of now.
  act(() => set(new Map([['c4', { n: 5, key: 'd' }]])));
  s.rerender(<Table more />);
  expect(says('c4')).toBe('−5');
});

test('without a table around it a card has no number', () => {
  render(<Card id="c9" />);
  expect(says('c9')).toBe('calm');
});
