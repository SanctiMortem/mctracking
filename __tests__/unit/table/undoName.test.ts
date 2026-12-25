/** What the Undo button says it takes back ("Undo: Bolt"), and that it never names a card this phone can't see. */
import { apply, createTable, type CardDef, type TableState } from '@/game';
import { undoName } from '@/components/table/undoName';

const def = (id: string, typeLine: string): CardDef => ({ id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const deck = (id: string, cards: string[]) => ({ deckId: id, name: id, commanders: [], library: cards.map((n) => ({ def: def(n, n === 'Forest' ? 'Basic Land — Forest' : 'Instant'), quantity: 5 })) });
function table(): TableState {
  let t = createTable([{ name: 'Gabo', deck: deck('a', ['Bolt', 'Forest']) }, { name: 'Ana', deck: deck('b', ['Secret']) }]);
  t = { ...t, phase: 'playing', turn: 1 };
  t = apply(t, { type: 'draw', seat: 0, count: 10 });
  return apply(t, { type: 'draw', seat: 1, count: 3 });
}
const find = (t: TableState, seat: number, name: string, n = 0) => t.players[seat].zones.hand.filter((i) => t.cards[i].defId === name)[n];

it('a card played, two at once, one tapped, a spell put on the stack', () => {
  const t = table();
  const forest = find(t, 0, 'Forest');
  const a = apply(t, { type: 'move', seat: 0, iids: [forest], to: 'battlefield' });
  expect(undoName(t, a)).toBe('Forest');
  expect(undoName(a, apply(a, { type: 'tap', seat: 0, iids: [forest], tapped: true }))).toBe('Forest');
  expect(undoName(a, apply(a, { type: 'move', seat: 0, iids: [find(a, 0, 'Bolt'), find(a, 0, 'Bolt', 1)], to: 'graveyard' }))).toBe('Bolt +1');
  const cast = { ...a, rules: { stack: { items: [{ id: 's1', source: { name: 'Bolt' } }] } } } as unknown as TableState;
  expect(undoName(a, cast)).toBe('Bolt');
});

it('a turn, a life change, nothing to name', () => {
  const t = table();
  expect(undoName(t, { ...t, turn: 2 })).toBe('turn 2');
  expect(undoName(t, { ...t, players: t.players.map((p, i) => (i ? { ...p, life: 12 } : p)) })).toBe('life');
  expect(undoName(t, t)).toBeNull();
});

it("another player's drawn card and a face-down one are never named", () => {
  const t = table();
  expect(undoName(t, apply(t, { type: 'draw', seat: 1, count: 1 }))).toBeNull();
  const secret = find(t, 1, 'Secret');
  const down = apply(t, { type: 'move', seat: 1, iids: [secret], to: 'exile' });
  const hidden = { ...down, cards: { ...down.cards, [secret]: { ...down.cards[secret], faceDown: true } } };
  expect(undoName(t, hidden)).toBeNull();
});
