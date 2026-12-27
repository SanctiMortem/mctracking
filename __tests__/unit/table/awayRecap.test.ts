/** The recap for a player who comes back (awayRecap.ts, tableBookmark.ts): what is told, and that it never guesses. */
import { awayRecap, AWAY_MS, changedSince } from '@/components/table/awayRecap';
import { momentWords } from '@/components/table/BoardShow';
import { momentsBetween } from '@/components/table/moments';
import { clearBookmark, loadBookmark, saveBookmark, setBookmarkStore } from '@/components/table/tableBookmark';
import type { TableState } from '@/game';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''], Bear: ['Creature — Bear', '', ['2', '2']], Elf: ['Creature — Elf', '', ['1', '1']],
};
function table() {
  const g = new LiveTable(CARDS, [['Bear', 'Bear', 'Bear', 'Bear'], ['Elf', 'Elf', 'Forest'], ['Bear'], []]).put(0, 'Bear', 'Bear', 'Bear', 'Bear').put(1, 'Elf', 'Elf', 'Forest').put(2, 'Bear').act({ kind: 'start' });
  return { g, t: { ...g.t, activeSeat: 1 } as TableState };
}
interface F { life?: Record<number, number>; dead?: string[]; gone?: string[]; did?: { id: string; kind?: string; by: number; iid: string; name: string; effects?: unknown[]; targets?: unknown[] }[]; events?: unknown[]; turn?: number; out?: number[] }
function later(t: TableState, f: F): TableState {
  const r = t.rules as unknown as { stack: { history: unknown[] }; overlay: { memory?: { turn: number; events: unknown[] } } };
  const off = new Set([...(f.dead ?? []), ...(f.gone ?? [])]);
  const memory = r.overlay.memory ?? { turn: t.turn, events: [] };
  return {
    ...t, seq: t.seq + 5, turn: f.turn ?? t.turn,
    players: t.players.map((p) => ({ ...p, lost: f.out?.includes(p.seat) ? 'life' : p.lost, life: p.life + (f.life?.[p.seat] ?? 0), zones: { ...p.zones, battlefield: p.zones.battlefield.filter((i) => !off.has(i)), graveyard: [...p.zones.graveyard, ...p.zones.battlefield.filter((i) => f.dead?.includes(i))] } })),
    rules: { ...r,
      stack: { ...r.stack, history: [...r.stack.history, ...(f.did ?? []).map((d) => ({ outcome: 'resolved', by: 'engine', item: { id: d.id, kind: d.kind ?? 'triggered', controller: d.by, source: { iid: d.iid, name: d.name, oracleId: null }, ability: { face: 0, index: 0 }, effects: d.effects ?? [], targets: d.targets ? { a: d.targets } : {}, text: d.name } }))].slice(-40) },
      overlay: { ...r.overlay, memory: { ...memory, events: [...memory.events, ...(f.dead ?? []).map((iid) => ({ kind: 'dies', obj: { iid, controller: 0, typeLine: 'Creature' } })), ...(f.events ?? [])] } } } as never,
  } as TableState;
}
const LONG = AWAY_MS + 1;
const lose = (amount: unknown) => [{ kind: 'lose_life', who: 'each_opponent', amount }];

it('nothing after a glance elsewhere, when nothing happened, or after an undo', () => {
  const { t } = table();
  const next = later(t, { life: { 0: -3 } });
  expect(awayRecap(t, next, AWAY_MS - 1)).toEqual([]);
  expect(awayRecap(t, t, LONG)).toEqual([]);
  expect(awayRecap(next, t, LONG)).toEqual([]);
  expect(awayRecap(t, { ...t, seq: t.seq + 9 }, LONG)).toEqual([]);
});

it('blames a card only when it adds up: a life paid beside a trigger is in the total, not on the trigger', () => {
  const { g, t } = table();
  const [elf] = g.field('Elf', 1);
  const did = [{ id: 'a', by: 1, iid: elf, name: 'Elf', effects: lose(1) }];
  const sure = momentsBetween(t, later(t, { did, life: { 0: -1, 2: -1, 3: -1 } }), { long: true });
  expect(sure[0].life).toEqual(expect.arrayContaining([{ seat: 0, n: -1 }]));
  const after = later(t, { did, life: { 0: -5, 2: -1, 3: -1 } });
  const [m] = momentsBetween(t, after, { long: true });
  expect(m.life.find((l) => l.seat === 0)).toBeUndefined();
  expect(m.life.find((l) => l.seat === 2)).toEqual({ seat: 2, n: -1 });
  expect(awayRecap(t, after, LONG).pop()).toMatchObject({ kind: 'away', life: expect.arrayContaining([{ seat: 0, n: -5 }]) });
  // An amount nobody can read from here: no number on it.
  expect(momentsBetween(t, later(t, { did: [{ ...did[0], effects: lose('X') }], life: { 0: -2 } }), { long: true }).flatMap((x) => x.life)).toEqual([]);
});

it('a death nobody explains blames nobody; a wipe is the spell’s; a pump on a creature that died later didn’t kill it', () => {
  const { g, t } = table();
  const bears = g.field('Bear', 0), [elf] = g.field('Elf', 1), spell = g.t.players[1].zones.library[0] ?? elf;
  const wipe = { id: 'w', kind: 'spell', by: 1, iid: spell, name: 'Wrath', effects: [{ kind: 'destroy', what: {} }] };
  const loose = momentsBetween(t, later(t, { dead: bears, did: [wipe] }), { long: true });
  expect(loose.map((m) => m.kind)).toEqual(['deaths']);
  const said = momentsBetween(t, later(t, { dead: bears, did: [wipe], events: bears.map((iid) => ({ kind: 'destroyed', seat: 1, obj: { iid } })) }), { long: true });
  expect(said.map((m) => [m.kind, m.dies.length])).toEqual([['spell', bears.length]]);
  const pumped = momentsBetween(t, later(t, { gone: [bears[0]], did: [{ id: 'p', by: 1, iid: elf, name: 'Elf', effects: [{ kind: 'pump' }], targets: [{ iid: bears[0] }] }] }), { long: true });
  expect(pumped.flatMap((m) => m.leaves)).toEqual([]);
});

it('more resolved than the engine keeps: only the totals', () => {
  const { g, t } = table();
  const [elf] = g.field('Elf', 1);
  const did = Array.from({ length: 45 }, (_, i) => ({ id: `n${i}`, by: 1, iid: elf, name: 'Elf', effects: lose(1) }));
  expect(awayRecap(t, later(t, { did, life: { 0: -45 } }), LONG).map((m) => m.kind)).toEqual(['away']);
});

it('several turns later: the change only, yours first in words', () => {
  const { g, t } = table();
  const bears = g.field('Bear', 0);
  const after = later(t, { turn: t.turn + 5, dead: bears.slice(0, 3), life: { 0: -7, 1: 4 }, out: [3] });
  const list = awayRecap(t, after, LONG);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ kind: 'away', dies: bears.slice(0, 3), out: [3] });
  const words = momentWords(list[0], { before: t, after });
  expect(words.rest).toContain(after.players[3].name);
  expect(words.rest).toContain('Bear, Bear');
  // Out yourself: that, not a list of your whole board.
  const over = later(t, { turn: t.turn + 5, gone: bears, life: { 0: -40 }, out: [0] });
  expect(awayRecap(t, over, LONG)[0]).toMatchObject({ out: [0], dies: [], leaves: [] });
});

it('new cards of the others are told, lands and your own are not', () => {
  const { g, t } = table();
  const elves = g.field('Elf', 1), forest = g.field('Forest', 1), bears = g.field('Bear', 0);
  const before = { ...t, players: t.players.map((p) => ({ ...p, zones: { ...p.zones, battlefield: p.zones.battlefield.filter((i) => ![...elves, ...forest, bears[0]].includes(i)) } })) } as TableState;
  expect(changedSince(before, { ...t, seq: t.seq + 1 })?.arrives).toEqual(elves);
});

it('at most four moments, those that matter most to you, in order; one thing that was all is told once', () => {
  const { g, t } = table();
  const [, elf2] = g.field('Elf', 1), bears = g.field('Bear', 0);
  const at = (id: string, iid: string) => ({ id, kind: 'spell', by: 1, iid: null as never, name: id, effects: [{ kind: 'exile' }], targets: [{ iid }] });
  const one = later(t, { gone: [bears[0]], did: [at('Path', bears[0])] });
  expect(awayRecap(t, one, LONG).map((m) => m.name)).toEqual(['Path']);
  const [b2] = g.field('Bear', 2);
  const many = later(t, { gone: [...bears, b2, elf2], did: [at('x', elf2), at('a', bears[0]), at('b', bears[1]), at('y', b2), at('c', bears[2]), at('d', bears[3])] });
  expect(awayRecap(t, many, LONG).map((m) => m.name || m.kind)).toEqual(['a', 'b', 'c', 'd']);
  expect(awayRecap(t, { ...many, players: many.players.map((p) => ({ ...p, life: p.life - 1 })) }, LONG).map((m) => m.name || m.kind)).toEqual(['a', 'b', 'c', 'd', 'away']);
});

it('the bookmark is for that seat of that table only, and only the last few are kept', async () => {
  const files = new Map<string, string>();
  setBookmarkStore({ read: async (k) => files.get(k) ?? null, write: (k, v) => { files.set(k, v); }, remove: (k) => { files.delete(k); } });
  const { t } = table();
  for (let i = 0; i < 8; i++) { saveBookmark(`g${i}`, { seat: 2, at: i, state: t }); await new Promise((r) => setTimeout(r, 0)); }
  expect((await loadBookmark('g7', 2))?.at).toBe(7);
  expect(await loadBookmark('g7', 1)).toBeNull();
  expect(await loadBookmark('g0', 2)).toBeNull();
  expect(files.size).toBe(7);
  clearBookmark('g7');
  expect(await loadBookmark('g7', 2)).toBeNull();
  setBookmarkStore(undefined);
});
