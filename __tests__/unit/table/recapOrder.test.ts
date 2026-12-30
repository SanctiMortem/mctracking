/** A recap tells its moments as they came (moments.ts `inOrder`): by the turn's own events, on the real engine. */
import { momentsBetween } from '@/components/table/moments';
import type { TableState } from '@/game';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const PING = (name: string): Spec => ['Creature — Human Wizard', '{2}{R}', ['1', '1'], `{T}: ${name} deals 1 damage to any target.`];
const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''], Lion: ['Creature — Cat', '{W}', ['2', '1'], ''],
  Pinger: PING('Pinger'), 'Late Pinger': PING('Late Pinger'),
  Charger: ['Creature — Beast', '{2}{R}', ['3', '3'], 'Whenever Charger attacks, you gain 1 life.'],
};
const story = () => new JudgeTable(CARDS, [0, 1, 2, 3].map((s) => ({ battlefield: s === 0 ? ['Pinger', 'Late Pinger', 'Charger'] : ['Lion', 'Bear'], library: ['Bear', 'Bear', 'Bear'] })) as never);
const events = (t: JudgeTable) => t.snap.overlay.memory?.events ?? [];
function ping(t: JudgeTable, name: string, target: string) {
  t.act(0, { kind: 'activate', seat: 0, iid: t.field(0, name), index: 0 } as never);
  t.answer([target]);
  t.passAll();
}
/** The Charger attacks Ana, her Bear blocks and dies. */
function fight(t: JudgeTable) {
  const charger = t.field(0, 'Charger'), bear = t.field(1, 'Bear');
  t.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' } as never);
  for (let i = 0; i < 60 && !events(t).some((e) => e.kind === 'damage' && e.combat); i++) {
    const q = t.question, s = t.snap.stack.priority;
    if (q) t.answer(q.kind === 'choose_option' ? 0 : q.seat === 1 ? [bear] : [charger]);
    else if (s !== null) t.act(s, { kind: 'pass', seat: s });
  }
}
const told = (before: TableState, t: JudgeTable) => momentsBetween(before, t.view(1), { long: true }).map((m) => m.name && m.kind !== 'combat' ? m.name : m.kind);

it('a kill before the fight, what the attack set off, the fight, a kill after it', () => {
  const t = story(), before = t.view(1);
  ping(t, 'Pinger', t.field(1, 'Lion'));
  fight(t);
  ping(t, 'Late Pinger', t.field(2, 'Lion'));
  expect(events(t).flatMap((e) => (e.kind === 'damage' ? [e.combat ? 'fight' : e.source.name] : e.kind === 'life' ? ['life'] : []))).toEqual(['Pinger', 'life', 'fight', 'fight', 'Late Pinger']);
  expect(told(before, t)).toEqual(['Pinger', 'Charger', 'combat', 'Late Pinger']);
});

it('only kills after the fight: the fight first', () => {
  const t = story(), before = t.view(1);
  fight(t);
  ping(t, 'Pinger', t.field(1, 'Lion'));
  expect(told(before, t).filter((x) => x !== 'Charger')).toEqual(['combat', 'Pinger']);
});

// ── By hand: what the engine leaves without a cause of its own ──
const E = {
  fight: { kind: 'damage', combat: true, amount: 1, source: { iid: 'x', controller: 0 }, toSeat: 1 },
  dies: (iid: string) => ({ kind: 'dies', obj: { iid } }),
  hit: (iid: string, toSeat: number) => ({ kind: 'damage', combat: false, amount: 2, source: { iid, controller: 0 }, toSeat }),
};
function by(list: (g: JudgeTable) => { events: unknown[]; dead?: string[]; life?: Record<number, number>; did?: unknown[] }) {
  const t = story(), before = t.view(1), f = list(t), r = before.rules as never as { stack: { history: unknown[] }; overlay: { memory?: object } };
  const off = new Set(f.dead ?? []);
  const after = { ...before, seq: before.seq + 5,
    players: before.players.map((p) => ({ ...p, life: p.life + (f.life?.[p.seat] ?? 0), zones: { ...p.zones, battlefield: p.zones.battlefield.filter((i) => !off.has(i)) } })),
    rules: { ...r, stack: { ...r.stack, history: [...r.stack.history, ...(f.did ?? [])] }, overlay: { ...r.overlay, memory: { turn: before.turn, fired: {}, seen: {}, events: f.events } } } } as never as TableState;
  return momentsBetween({ ...before, rules: { ...r, overlay: { ...r.overlay, memory: { turn: before.turn, fired: {}, seen: {}, events: [] } } } } as never, after, { long: true });
}

it('a death nobody explains, and damage with no stack item, stand on their side of the fight', () => {
  const kinds = (order: (lion: string, pinger: string, charger: string) => unknown[]) => by((t) => {
    const lion = t.field(1, 'Lion'), pinger = t.field(0, 'Pinger'), charger = t.field(0, 'Charger');
    return { events: order(lion, pinger, charger), dead: [lion], life: { 1: -1, 2: -2 } };
  }).map((m) => (m.kind === 'activated' ? m.name : m.kind));
  const fight = (iid: string) => ({ ...E.fight, source: { iid, controller: 0 } });
  expect(kinds((l, p, c) => [E.dies(l), E.hit(p, 2), fight(c)])).toEqual(['deaths', 'Pinger', 'combat']);
  expect(kinds((l, p, c) => [E.hit(p, 2), fight(c), E.dies(l)])).toEqual(['Pinger', 'combat', 'deaths']);
  expect(kinds((l, p, c) => [fight(c), E.dies(l), E.hit(p, 2)])).toEqual(['combat', 'deaths', 'Pinger']);
});

it('nothing says when a life changed for certain: it is not moved', () => {
  const gain = { outcome: 'resolved', by: 'engine', item: { id: 'g', kind: 'triggered', controller: 0, source: { iid: null, name: 'Font', oracleId: null }, ability: null, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }], targets: {}, text: '' } };
  const at = (life: (c: string) => unknown[]) => by((t) => ({ events: life(t.field(0, 'Charger')), life: { 0: 1, 1: -1 }, did: [gain] })).map((m) => m.kind);
  const fight = (iid: string) => ({ ...E.fight, source: { iid, controller: 0 } }), up = { kind: 'life', seat: 0, delta: 1 }, down = { kind: 'life', seat: 0, delta: -1 };
  expect(at((c) => [up, fight(c)])).toEqual(['triggered', 'combat']);
  expect(at((c) => [up, fight(c), down, up])).toEqual(['combat', 'triggered']);
});
