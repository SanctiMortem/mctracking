/** The live show's moments (moments.ts): who did what in one step, never a guess, never a hidden card. */
import { momentsBetween, enqueue, MAX_WAITING, type Moment } from '@/components/table/moments';
import { arrow, onPane } from '@/components/table/showSpots';
import type { TableState } from '@/game';
import { viewFor } from '@/game/view';
import { behaviourOfGame, logOf, readCards, readFile } from '@/rules/scripts/replay/library';
import { replayLog } from '@/rules/scripts/solo-log/replay';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''], Bear: ['Creature — Bear', '', ['2', '2']], Elf: ['Creature — Elf', '', ['1', '1']],
  Artist: ['Creature — Vampire', 'Whenever a creature dies, each opponent loses 1 life and you gain 1 life.', ['0', '1']],
};
/** A table of four with these on the battlefield, and one step of a story told by hand on top of it. */
function table() {
  const g = new LiveTable(CARDS, [['Bear', 'Bear'], ['Artist', 'Elf'], ['Bear'], []]).put(0, 'Bear', 'Bear').put(1, 'Artist', 'Elf').put(2, 'Bear').act({ kind: 'start' });
  return { g, t: { ...g.t, activeSeat: 1 } as TableState };
}
type Fake = { life?: Record<number, number>; dead?: string[]; did?: { id: string; kind?: string; by: number; iid: string; name: string; effects?: unknown[]; targets?: unknown[] }[]; events?: unknown[]; turn?: number };
function step(t: TableState, f: Fake): TableState {
  const r = t.rules as unknown as { stack: { history: unknown[] }; overlay: { memory?: { turn: number; events: unknown[] } } };
  const dead = new Set(f.dead ?? []);
  const memory = r.overlay.memory ?? { turn: t.turn, events: [] };
  return {
    ...t, seq: t.seq + 1, turn: f.turn ?? t.turn,
    players: t.players.map((p) => ({ ...p, life: p.life + (f.life?.[p.seat] ?? 0), zones: { ...p.zones, battlefield: p.zones.battlefield.filter((i) => !dead.has(i)), graveyard: [...p.zones.graveyard, ...p.zones.battlefield.filter((i) => dead.has(i))] } })),
    rules: {
      ...r,
      stack: { ...r.stack, history: [...r.stack.history, ...(f.did ?? []).map((d) => ({ outcome: 'resolved', by: 'engine', item: { id: d.id, kind: d.kind ?? 'triggered', controller: d.by, source: { iid: d.iid, name: d.name, oracleId: null }, ability: { face: 0, index: 0 }, effects: d.effects ?? [], targets: d.targets ? { a: d.targets } : {}, text: d.name } }))] },
      overlay: { ...r.overlay, memory: { ...memory, events: [...memory.events, ...(f.dead ?? []).map((iid) => ({ kind: 'dies', obj: { iid, controller: 0, typeLine: 'Creature' } })), ...(f.events ?? [])] } },
    } as never,
  };
}
const DRAIN = [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }, { kind: 'gain_life', who: 'you', amount: 1 }];

it('the same trigger sixteen times is one moment, with the life added up', () => {
  const { g, t } = table();
  const artist = g.field('Artist', 1)[0];
  const [m, ...more] = momentsBetween(t, step(t, { did: Array.from({ length: 16 }, (_, i) => ({ id: `x${i}`, by: 1, iid: artist, name: 'Artist', effects: DRAIN })), life: { 0: -16, 1: 16, 2: -16, 3: -16 } }));
  expect(more).toEqual([]);
  expect(m).toMatchObject({ kind: 'triggered', name: 'Artist', by: 1, times: 16, sources: [{ iid: artist, gone: false }] });
  expect(m.life).toHaveLength(4);
  expect(m.life).toEqual(expect.arrayContaining([{ seat: 0, n: -16 }, { seat: 1, n: 16 }]));
});

it('a board wipe and what triggers off it: each has its own, and a dead card still did it', () => {
  const { g, t } = table();
  const [artist] = g.field('Artist', 1), [elf] = g.field('Elf', 1), bears = g.field('Bear', 0), spell = g.hand('Forest', 1) ?? g.t.players[1].zones.library[0];
  const ms = momentsBetween(t, step(t, {
    dead: [artist, elf, ...bears], life: { 0: -4, 1: 4, 2: -4, 3: -4 },
    did: [{ id: 'w', kind: 'spell', by: 1, iid: spell, name: 'Wrath', effects: [{ kind: 'destroy', what: {} }] }, ...[1, 2, 3, 4].map((i) => ({ id: `a${i}`, by: 1, iid: artist, name: 'Artist', effects: DRAIN }))],
  }));
  expect(ms.map((m) => [m.kind, m.times, m.dies.length, m.life.length])).toEqual([['spell', 1, 4, 0], ['triggered', 4, 0, 4]]);
  expect(ms[1].sources).toEqual([{ iid: artist, gone: true }]);
});

it('two causes it can tell apart are told apart; two it can’t are told together, with no blame', () => {
  const { g, t } = table();
  const [artist] = g.field('Artist', 1), [elf] = g.field('Elf', 1);
  const two = (effects: unknown[]) => [{ id: 'a', by: 1, iid: artist, name: 'Artist', effects: DRAIN }, { id: 'b', by: 1, iid: elf, name: 'Elf', effects }];
  const known = momentsBetween(t, step(t, { did: two([{ kind: 'lose_life', who: 'each_opponent', amount: 2 }]), life: { 0: -3, 1: 1, 2: -3, 3: -3 } }));
  expect(known.map((m) => m.life.find((l) => l.seat === 0)?.n)).toEqual([-1, -2]);
  const unknown = momentsBetween(t, step(t, { did: two([{ kind: 'lose_life', who: 'each_opponent', amount: 'X' }]), life: { 0: -6, 1: 1, 2: -6, 3: -6 } }));
  expect(unknown.filter((m) => m.life.length).map((m) => [m.kind, m.by, m.sources.length])).toEqual([['life', null, 2]]);
});

it('life nobody can explain, and deaths nobody can explain, blame no card', () => {
  const { g, t } = table();
  expect(momentsBetween(t, step(t, { life: { 1: -3 } }))).toEqual([]);
  const [m] = momentsBetween(t, step(t, { dead: g.field('Elf', 1) }));
  expect(m).toMatchObject({ kind: 'deaths', by: null, sources: [], dies: g.field('Elf', 1) });
});

it('an attack: who hit whom, and lifelink', () => {
  const { g, t } = table();
  const [elf] = g.field('Elf', 1), [artist] = g.field('Artist', 1);
  const hit = (iid: string, toSeat: number, amount: number, keywords: string[] = []) => ({ kind: 'damage', combat: true, amount, toSeat, source: { iid, controller: 1, typeLine: 'Creature', keywords } });
  const next = step(t, { events: [hit(elf, 0, 3, ['lifelink']), hit(artist, 2, 2)], life: { 0: -3, 2: -2, 1: 3 } });
  (next.rules as never as { overlay: { combat: unknown } }).overlay.combat = { attackingSeat: 1, attackers: [], blockers: {}, struckFirst: [], damageSteps: 1 };
  const [m] = momentsBetween(t, next);
  expect(m).toMatchObject({ kind: 'combat', by: 1, hits: [{ iid: elf, seat: 0 }, { iid: artist, seat: 2 }], life: [{ seat: 0, n: -3 }, { seat: 2, n: -2 }, { seat: 1, n: 3 }] });
});

it('says nothing after an undo, after a long absence, and of your own bare trigger on your turn', () => {
  const { g, t } = table();
  const [bear] = g.field('Bear', 0), [elf] = g.field('Elf', 1);
  const next = step(t, { did: [{ id: 'z', by: 1, iid: elf, name: 'Elf' }] });
  expect(momentsBetween(t, next)).toHaveLength(1);
  expect(momentsBetween(next, t)).toEqual([]);
  expect(momentsBetween(t, { ...next, turn: t.turn + 2 })).toEqual([]);
  const mine = { ...t, activeSeat: 0 } as TableState;
  expect(momentsBetween(mine, step(mine, { did: [{ id: 'z', by: 0, iid: bear, name: 'Bear' }] }))).toEqual([]);
});

it('keeps to now: a few wait, the bare ones go first', () => {
  const m = (id: string, life = 1) => ({ moment: { id, life: life ? [{ seat: 0, n: -1 }] : [], dies: [], leaves: [], aims: [], aimsAt: [] } as unknown as Moment });
  const q = enqueue([m('a')], [m('b', 0), m('c'), m('d', 0), m('e'), m('f'), m('g')]);
  expect(q.map((x) => x.moment.id)).toEqual(['a', 'e', 'f', 'g']);
  expect(q).toHaveLength(MAX_WAITING + 1);
});

it('knows when a card is panned out of its board, and an arrow ends where it points', () => {
  const pane = { box: { x: 0, y: 100, width: 300, height: 200 }, tx: 10, ty: 5, scale: 0.5 };
  expect(onPane({ x: 100, y: 100 }, { width: 80, height: 112 }, pane)).toEqual({ x: 60, y: 155, width: 40, height: 56 });
  expect(onPane({ x: 100, y: 900 }, { width: 80, height: 112 }, pane)).toBeNull();
  const a = arrow({ x: 0, y: 0 }, { x: 100, y: 100 });
  expect(a.head.startsWith('M100 100')).toBe(true);
  expect(a.length).toBeGreaterThan(141);
});

it('in recorded games: every number is the real change, and no name the seat wasn’t sent', () => {
  const cards = readCards();
  let told = 0;
  // (One, to keep the suite quick: the four-player ones were read by eye when this was written.)
  for (const file of ['two-5002.jsonl.gz']) {
    const [game] = readFile(file);
    let was: TableState | null = null;
    let raw: TableState | null = null;
    replayLog(logOf(game, cards), behaviourOfGame(game, cards), { onEntry: (_e, _i, t) => {
      if (t === raw) return;
      raw = t;
      const now = viewFor(t, 0);
      if (was) for (const m of momentsBetween(was, now)) {
        told++;
        for (const iid of [...m.sources.map((s) => s.iid), ...m.dies, ...m.leaves, ...m.aims]) expect(now.cards[iid] ?? was.cards[iid]).toBeDefined();
        expect(m.name).not.toMatch(/^\?$|undefined/);
      }
      if (was) for (const p of now.players) {
        const change = p.life - was.players[p.seat].life;
        const said = momentsBetween(was, now).flatMap((m) => m.life.filter((l) => l.seat === p.seat)).reduce((n, l) => n + l.n, 0);
        expect([0, change]).toContain(said);
      }
      was = now;
    } });
  }
  expect(told).toBeGreaterThan(3);
});
