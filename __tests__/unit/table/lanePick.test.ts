/** What a card let go on the lane does to the picks (lanePick.ts), where the rules of who may go where are given by hand. */
import type { TableState } from '@/game';
import type { CombatAsk } from '@/components/table/combatPick';
import { dropOn } from '@/components/table/lanePick';

const card = (iid: string) => ({ iid, defId: iid, controller: 0, owner: 0, counters: {}, tapped: false });
const state = { cards: { wall: card('wall'), oak: card('oak') }, defs: { wall: { name: 'Wall' }, oak: { name: 'Oak' } }, players: [{ seat: 0, zones: { battlefield: ['wall', 'oak'] } }] } as unknown as TableState;
const ask = { kind: 'block', key: 'k', among: ['wall', 'oak'], targets: [{ key: 'a1' }, { key: 'a2' }, { key: 'a3' }], options: { wall: ['a1', 'a2', 'a3'], oak: ['a1', 'a2'] }, room: { wall: 2 } } as unknown as CombatAsk;

it('a creature that may block two: a second line adds, a third has no room', () => {
  const one = dropOn(state, ask, new Map(), 'wall', null, ['a1']);
  expect([...one.pairs]).toEqual([['wall', ['a1']]]);
  const two = dropOn(state, ask, one.pairs, 'wall', 'a1', ['a2']);
  expect([...two.pairs]).toEqual([['wall', ['a1', 'a2']]]);
  // Taken home from the second it still blocks the first.
  expect([...dropOn(state, ask, two.pairs, 'wall', 'a2', null).pairs]).toEqual([['wall', ['a1']]]);
  // Both taken: from one of them to a third it moves.
  expect(dropOn(state, ask, two.pairs, 'wall', 'a2', ['a3']).pairs.get('wall')!.slice().sort()).toEqual(['a1', 'a3']);
});

it('any other creature moves; one it may not block refuses', () => {
  const one = dropOn(state, ask, new Map(), 'oak', null, ['a1']);
  expect([...dropOn(state, ask, one.pairs, 'oak', 'a1', ['a2']).pairs]).toEqual([['oak', ['a2']]]);
  expect(dropOn(state, ask, one.pairs, 'oak', 'a1', ['a3'])).toMatchObject({ refused: true, moved: [] });
});
