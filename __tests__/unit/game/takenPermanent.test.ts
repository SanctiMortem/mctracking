/** Whose battlefield a taken permanent lies on (110.2), where it goes when it leaves (400.3), and a table saved before that was so. */
import { changedSince } from '@/components/table/awayRecap';
import { apply } from '@/game/core';
import type { TableEvent, TableState } from '@/game/types';
import { Scene } from '@/rules/scripts/judge-sim/scene';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Bear: ['Creature — Bear', '', ['2', '2']], Elf: ['Creature — Elf', '', ['1', '1']] };
const table = () => {
  const g = new LiveTable(CARDS, [['Bear'], ['Elf'], ['Bear']]).put(0, 'Bear').put(1, 'Elf').put(2, 'Bear').act({ kind: 'start' });
  return { t: g.t, elf: g.field('Elf', 1)[0] };
};
const take = (t: TableState, iid: string, by = 0) => apply(t, { type: 'control', seat: by, iid, controller: by } as TableEvent);
const lies = (t: TableState, iid: string) => t.players.flatMap((p) => Object.entries(p.zones).filter(([, l]) => (l as string[]).includes(iid)).map(([z]) => `${z}:${p.seat}`));

it('it lies on its controller\'s battlefield, moves on when a third player takes it, and nothing about it resets', () => {
  const { t, elf } = table();
  const marked = apply(apply(t, { type: 'counter', seat: 1, iid: elf, kind: '+1/+1', delta: 2 }), { type: 'tap', seat: 1, iids: [elf], tapped: true });
  const mine = take(marked, elf), third = take(mine, elf, 2), home = take(third, elf, 1);
  expect([lies(mine, elf), lies(third, elf), lies(home, elf)]).toEqual([['battlefield:0'], ['battlefield:2'], ['battlefield:1']]);
  expect(home.cards[elf]).toEqual({ ...marked.cards[elf], pos: home.cards[elf].pos });
});

it.each(['graveyard', 'hand', 'exile', 'library'] as const)('taken and then put into the %s: its owner\'s (400.3)', (to) => {
  const { t, elf } = table();
  for (const seat of [0, 1]) {
    const after = apply(take(t, elf), { type: 'move', seat, iids: [elf], to });
    expect(lies(after, elf)).toEqual([`${to}:1`]);
    expect(after.cards[elf].controller).toBe(1);
  }
});

it('phased out and in while taken: with its controller, both ways (702.26)', () => {
  const { t, elf } = table();
  const out = apply(take(t, elf), { type: 'phase', seat: 0, iids: [elf], out: true });
  expect(lies(out, elf)).toEqual(['phased:0']);
  expect(lies(apply(out, { type: 'phase', seat: 0, iids: [elf], out: false }), elf)).toEqual(['battlefield:0']);
});

it('a table saved while a taken card was kept in its owner\'s list is put right as the next turn begins', () => {
  const { t, elf } = table();
  const old = { ...t, cards: { ...t.cards, [elf]: { ...t.cards[elf], controller: 0 } } } as TableState;
  expect(lies(old, elf)).toEqual(['battlefield:1']);
  const next = apply(old, { type: 'begin_turn', seat: 1 });
  expect(lies(next, elf)).toEqual(['battlefield:0']);
  // One with nothing to put right keeps every list as it was.
  expect(apply(t, { type: 'begin_turn', seat: 1 }).players.map((p) => p.zones.battlefield)).toEqual(t.players.map((p) => p.zones.battlefield));
});

it('the recap after an absence: a card you had taken died, not "left"; yours that died while another had it is told; one only taken is neither', () => {
  const { t, elf } = table();
  const bear = t.players[0].zones.battlefield[0];
  const mine = take(t, elf), dead = apply(mine, { type: 'move', seat: 1, iids: [elf], to: 'graveyard' });
  expect(changedSince(mine, { ...dead, seq: mine.seq + 5 })).toMatchObject({ dies: [elf], leaves: [] });
  const theirs = take(t, bear, 1), gone = apply(theirs, { type: 'move', seat: 0, iids: [bear], to: 'graveyard' });
  expect(changedSince(theirs, { ...gone, seq: theirs.seq + 5 })).toMatchObject({ dies: [bear], leaves: [] });
  expect(changedSince(t, { ...take(t, elf), seq: t.seq + 5 })).toBeNull();
});

it('the scripts of the answer key name a card by whose it was: found wherever it lies now, each player\'s own first', () => {
  const { t } = table();
  const [mine, , theirs] = t.players.map((p) => p.zones.battlefield[0]);
  const on = (x: TableState, seat: number) => Scene.prototype.onField.call({ t: x } as Scene, (i) => x.defs[x.cards[i].defId].name === 'Bear', seat);
  expect([on(t, 0), on(t, 1), on(t, 2)]).toEqual([mine, undefined, theirs]);
  // Taken: still seat 2's Bear, and seat 0's own is still the one meant by seat 0's.
  const taken = take(t, theirs, 0);
  expect([on(taken, 0), on(taken, 2)]).toEqual([mine, theirs]);
  // Taken by a player with none of their own: found by either name.
  const other = take(t, theirs, 1);
  expect([on(other, 1), on(other, 2)]).toEqual([theirs, theirs]);
});
