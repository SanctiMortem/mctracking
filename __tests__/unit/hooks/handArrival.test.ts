/**
 * "As drawn" (components/table/handOrderChoice.ts) is the hand as the game keeps it: checked on the engine, over the line
 * a phone reads, that every card which comes to a hand comes at its end, and that a phone which reconnects reads the same.
 */
import { AliasedTable } from '@/game/alias';
import type { ServerMessage } from '@/game/engine';
import type { TableState } from '@/game/types';
import { rngOf } from '@/rules/ai/types';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{0}', ['2', '2'], ''], Ox: ['Creature — Ox', '{5}', ['1', '4'], ''], Elk: ['Creature — Elk', '{3}', ['3', '3'], ''],
  Unsummon: ['Instant', '{0}', null, "Return target creature to its owner's hand."],
};
const hand = (t: JudgeTable, seat = 0) => t.t.players[seat].zones.hand.map((x) => t.t.defs[t.t.cards[x].defId].name);

it('a creature the engine returns to the hand comes at the end', () => {
  const t = new JudgeTable(CARDS, [{ hand: ['Bear', 'Ox', 'Elk'] }, { hand: ['Unsummon'] }]);
  const mine = () => hand(t).filter((n) => /Bear|Ox|Elk/.test(n));
  t.manual(0, [{ type: 'move', seat: 0, iids: [t.hand(0, 'Bear')], to: 'battlefield' }]);
  expect(mine()).toEqual(['Ox', 'Elk']);
  t.act(0, { kind: 'pass', seat: 0 });
  t.act(1, { kind: 'cast', seat: 1, iid: t.hand(1, 'Unsummon') } as never);
  t.answer([t.field(0, 'Bear')]);
  t.passAll();
  expect(mine()).toEqual(['Ox', 'Elk', 'Bear']);
});

it('over the line: draws at the right, one gone from the middle, and the same after a reconnect; the other seat reads only backs', () => {
  const t = new JudgeTable(CARDS, [{ hand: ['Ox', 'Bear', 'Elk'] }, { hand: ['Ox'] }]);
  const gate = new AliasedTable(t.engine, rngOf(9));
  const read = (seat: number) => (JSON.parse(JSON.stringify((gate.welcome(seat) as Extract<ServerMessage, { t: 'welcome' }>).view)) as TableState);
  const seen = (v: TableState) => v.players[0].zones.hand.map((x) => v.defs[v.cards[x]?.defId]?.name ?? '?');
  const first = read(0);
  const n = first.players[0].zones.hand.length;
  t.manual(0, [{ type: 'draw', seat: 0, count: 2 }]);
  const drew = read(0);
  expect(drew.players[0].zones.hand.slice(0, n)).toEqual(first.players[0].zones.hand);
  t.manual(0, [{ type: 'move', seat: 0, iids: [t.hand(0, 'Bear')], to: 'graveyard' }]);
  const now = read(0), again = read(0);
  expect(now.players[0].zones.hand).toEqual(drew.players[0].zones.hand.filter((x) => x !== drew.players[0].zones.hand[1]));
  expect(again.players[0].zones.hand).toEqual(now.players[0].zones.hand);
  expect(seen(now)).toEqual(hand(t));
  expect(seen(read(1)).every((x) => x === '?')).toBe(true);
});
