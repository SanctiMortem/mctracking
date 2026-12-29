/**
 * No dead ends: seeded games of three and four players with cards that ask everybody something, where a player may
 * concede at any moment (their own question, somebody else's, in the middle of a combat or a resolution), a turn is
 * undone, the engine gives up and is started again. After every step somebody must be able to move the game on.
 */
import { apply } from '@/game';
import type { TableState } from '@/game/types';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { wayForward } from '@/rules/engine/wayForward';
import type { Answer, Question } from '@/rules/stack/resolve';
import { wayOnFrom } from '../../../rules/scripts/invariants/wayOn';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{0}'],
  Runner: ['Creature — Bear', 'Haste\nTrample', ['5', '5'], 2, '{0}'],
  Edict: ['Sorcery', 'Each player sacrifices a creature.', undefined, 0, '{0}'],
  Grief: ['Sorcery', 'Each opponent discards a card.', undefined, 0, '{0}'],
  Study: ['Sorcery', 'Draw two cards, then discard a card.', undefined, 0, '{0}'],
  Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 0, '{0}'],
  Tax: ['Instant', 'Counter target spell unless its controller pays {1}.', undefined, 0, '{0}'],
  Ghoul: ['Creature — Zombie', 'When this creature enters, each opponent sacrifices a creature.', ['1', '1'], 1, '{0}'],
  Mourner: ['Creature — Cleric', 'Whenever another creature dies, you may draw a card.', ['1', '1'], 1, '{0}'],
  Thief: ['Creature — Rogue', 'When this creature enters, gain control of target creature.', ['1', '1'], 1, '{0}'],
  Charm: ['Instant', 'Choose one —\n• Draw a card.\n• You gain 2 life.\n• Destroy target creature.', undefined, 0, '{0}'],
  Tide: ['Creature — Elemental', 'As this creature enters, choose a color.\nWhen this creature dies, each player discards a card.', ['3', '3'], 1, '{0}'],
  Split: ['Sorcery', 'Split deals 4 damage divided as you choose among any number of target creatures.', undefined, 0, '{0}'],
};
const NAMES = Object.keys(CARDS).filter((n) => n !== 'Forest');

export function dice(seed: number) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; }; }

/** An answer picked at random where that is easy, else the engine's plain one. */
function someAnswer(q: Question, r: () => number): Answer {
  if (q.kind === 'may') return r() < 0.5;
  if (q.kind === 'choose_objects' && q.among.length) {
    const n = Math.min(q.among.length, Math.max(q.min ?? 0, Math.floor(r() * ((q.max ?? 1) + 1))));
    return [...q.among].sort(() => r() - 0.5).slice(0, n) as Answer;
  }
  return defaultAnswer(q);
}

/** When the players left, over all the games. */
const left: Record<string, number> = {};
/** By the kind of question, the cards moved by hand while it was open. */
const moved: Record<string, number> = {};

function walk(seed: number, seats: number, steps: number) {
  const r = dice(seed);
  const g = new LiveTable(CARDS, Array.from({ length: seats }, () => Array.from({ length: 9 }, () => NAMES[Math.floor(r() * NAMES.length)])));
  let t: TableState = g.t;
  const past: TableState[] = [];
  const trail: string[] = [];
  const step = (a: RulesAction) => {
    const out = rulesStep(t, a, g.behaviourOf, r);
    if (out.error) return false;
    past.push(t);
    t = out.events.reduce(apply, t);
    trail.push(JSON.stringify(a).slice(0, 160));
    return true;
  };
  step({ kind: 'start', flow: r() < 0.5 ? 'auto' : undefined });
  let conceded = 0;
  for (let i = 0; i < steps; i++) {
    const way = wayForward(t, g.behaviourOf), on = wayOnFrom(t, g.behaviourOf);
    if (on && 'why' in on) throw new Error(`seed ${seed}: no way on: ${on.why}\n${trail.slice(-4).join('\n')}`);
    const s = snapshotOf(t);
    if (!way) throw new Error(`seed ${seed}: nobody can act. turn ${t.turn} ${t.step} active ${t.activeSeat} lost ${t.players.map((p) => p.lost ?? '-')} priority ${s?.stack.priority} stuck ${s?.stuck?.what} pending ${JSON.stringify(s?.pending)?.slice(0, 300)}\n${trail.slice(-8).join('\n')}`);
    if (way.by === 'over') return { conceded, turn: t.turn };
    const live = t.players.filter((p) => !p.lost);
    if (r() < (s?.pending || s?.stuck ? 0.1 : 0.01) && live.length > 2) {
      const who = s?.pending && r() < 0.6 ? s.pending.seat : live[Math.floor(r() * live.length)].seat;
      const during = s?.stuck ? 'stuck' : !s?.pending ? 'priority' : `${s.pending.seat === who ? 'own' : 'other'} ${s.pending.kind}`;
      if (!t.players[who].lost && step({ kind: 'manual', seat: who, events: [{ type: 'player_lost', seat: who, reason: 'conceded' }] })) { conceded++; left[during] = (left[during] ?? 0) + 1; continue; }
    }
    if (r() < 0.01 && s && !s.stuck) { past.push(t); t = { ...t, rules: { ...s, pending: undefined, private: {}, stuck: { what: 'a test', action: 'pass' } } as never }; trail.push('stuck'); continue; }
    if (r() < 0.02 && past.length > 3) { t = past[past.length - 1 - Math.floor(r() * 3)]; trail.push('undo'); continue; }
    const seat = s?.stack.priority;
    if (s && !s.pending && !s.stuck && seat !== null && seat !== undefined && r() < 0.5) {
      const hand = t.players[seat].zones.hand;
      if (hand.length && step({ kind: 'cast', seat, iid: hand[Math.floor(r() * hand.length)], pay: { self: true } })) continue;
    }
    // A move by hand while something is asked, of a card that may set something off (Mourner, Tide): the question must not be left over it.
    if (s?.pending && !s.stuck && r() < 0.15) {
      const who = s.pending.seat, field = t.players[who].zones.battlefield;
      if (field.length && step({ kind: 'manual', seat: who, events: [{ type: 'move', seat: who, iids: [field[Math.floor(r() * field.length)]], to: 'graveyard' }] })) { moved[s.pending.kind] = (moved[s.pending.kind] ?? 0) + 1; continue; }
    }
    const q = s?.pending ? s.private[String(s.pending.seat)]?.question : undefined;
    if (q && r() < 0.7 && step({ kind: 'answer', seat: s!.pending!.seat, answer: someAnswer(q, r) })) continue;
    if (way.by === 'engine') step(way.action);
    else { past.push(t); t = way.events.reduce(apply, t); }
  }
  return { conceded, turn: t.turn };
}

it.each([3, 4])('%i players, conceding, undoing, the engine giving up: somebody can always move the game on', (seats) => {
  let conceded = 0, turns = 0;
  const bad: string[] = [];
  for (let seed = 1; seed <= Number(process.env.WALKS ?? 12); seed++) {
    try { const out = walk(seed * 97 + seats, seats, 150); conceded += out.conceded; turns += out.turn; } catch (e) { bad.push((e as Error).message); }
  }
  expect(bad.slice(0, 5).join('\n\n')).toBe('');
  expect(conceded).toBeGreaterThan(3);
  expect(turns).toBeGreaterThan(20);
  expect(Object.values(moved).reduce((n, x) => n + x, 0)).toBeGreaterThan(20);
  if (process.env.WALKS) console.log(left, moved);
}, 120_000);

describe('a player leaves while the engine is stopped, then "Try again"', () => {
  it.each([[0, 'priority is theirs'], [1, 'another player']])('seat %i (%s): priority goes to a player in the game, and what they own leaves with them (800.4a)', (gone) => {
    const g = new LiveTable(CARDS, [['Bear'], ['Bear'], ['Bear']]).put(0, 'Bear').put(1, 'Bear').put(2, 'Bear').act({ kind: 'start' });
    expect(g.snap.stack.priority).toBe(0);
    g.t = { ...g.t, rules: { ...g.snap, stuck: { what: 'a test', action: 'pass' } } as never };
    g.act({ kind: 'manual', seat: gone, events: [{ type: 'player_lost', seat: gone, reason: 'conceded' }] });
    const other = gone === 0 ? 1 : 0;
    g.act({ kind: 'resume', seat: other });
    expect(g.snap.stack.seats).toEqual([0, 1, 2].filter((x) => x !== gone));
    expect(g.snap.stack.priority).toBe(other);
    expect(g.t.players[gone].zones.battlefield).toEqual([]);
    expect(g.t.players[other].zones.battlefield).toHaveLength(1);
    expect(wayForward(g.t, g.behaviourOf)).not.toBeNull();
    for (let i = 0; i < 6; i++) { const w = wayForward(g.t, g.behaviourOf); if (w?.by === 'engine') g.act(w.action); }
    expect(g.t.players[g.t.activeSeat].lost).toBeUndefined();
  });
});
