import { commandersOf } from '@/components/table/OpponentStrip';
import type { TableState } from '@/game';

const card = (iid: string, more: object) => ({ iid, defId: iid, owner: 0, controller: 0, faceDown: false, isToken: false, ...more });

it("a player's commanders are found wherever they are; copies, tokens and face-down cards are left out", () => {
  const state = { cards: {
    a: card('a', { owner: 1, commander: true }),
    b: card('b', { owner: 1, commander: true, controller: 0 }),
    c: card('c', { owner: 1 }),
    d: card('d', { owner: 2, commander: true }),
    e: card('e', { owner: 1, commander: true, isToken: true }),
    f: card('f', { owner: 1, commander: true, faceDown: true }),
  } } as unknown as TableState;
  expect(commandersOf(state, 1)).toEqual(['a', 'b']);
  expect(commandersOf(state, 2)).toEqual(['d']);
  expect(commandersOf(state, 0)).toEqual([]);
});
