/**
 * The checker of hidden information itself (rules/scripts/stability/leaks.ts, `faceDownNamed`): each kind of line it lets through because
 * it is public, next to a true leak of the same shape, which it has to report. The true ones are made by hand: the engine sends none.
 */
import type { TableState } from '../../../game/types';
import { CREATURE_TYPES } from '../../../rules/data/creatureTypes';
import { snapshotOf } from '../../../rules/engine/live';
import { Watch } from '../../../rules/scripts/invariants';
import { faceDownNamed } from '../../../rules/scripts/invariants/sentences';
import { LeakCheck } from '../../../rules/scripts/stability/leaks';
import { Stage, stageWatch } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

type Rules = Record<string, unknown>;
const withRules = (t: TableState, more: Rules): TableState => ({ ...t, rules: { ...(t.rules as unknown as Rules), ...more } as unknown as TableState['rules'] });
/** What seat 1 is reported to have been told, when `after` is what it is sent and nothing more is shown for as long as the checker waits. */
function reported(before: TableState, after: TableState, seat = 1): string[] {
  const c = new LeakCheck(before).withApply((t) => t), out = c.step(before, [], after);
  // (And the same when the game ends right there.)
  const e = new LeakCheck(before).withApply((t) => t), at = [...e.step(before, [], after), ...e.end(after)];
  for (let i = 0; i < 15; i++) out.push(...c.step(after, [], after));
  expect([...new Set(at)].sort()).toEqual([...new Set(out)].sort());
  return out.filter((x) => x.startsWith(`seat ${seat}:`));
}
const named = (before: TableState, after: TableState, s: Stage) => new Watch(s.behaviourOf, [faceDownNamed]).step(before, null, [], after).map((v) => v.what);
const say = (t: TableState, ...lines: string[]) => withRules(t, { recent: lines });

describe('a list of land types', () => {
  const t = () => new Stage('t', [{ hand: ['Island', 'Swamp'] }, {}]).t;
  it('is the words of a land token', () => {
    expect(reported(t(), say(t(), 'Overlord of the Hauntwoods (trigger) — create a tapped colorless Everywhere land token that is a Plains, Island, Swamp, Mountain and Forest'))).toEqual([]);
    expect(reported(t(), say(t(), 'It becomes a Swamp land.'))).toEqual([]);
  });
  it.each(['Ana has a Swamp and Island', 'Ana draws a Swamp, Island', 'the top cards are a Plains, Island and Swamp', 'a land token that is a Forest; Ana holds Island'])('but cards of a hand all the same: "%s"', (line) => {
    expect(reported(t(), say(t(), line)).join()).toMatch(/it reads "Island", a card hidden from it/);
  });
});

describe('a creature type that is a card too', () => {
  const t = () => new Stage('t', [{ hand: ['Vulcan'] }, {}]).t;
  const asked = (options: string[]) => withRules(t(), { private: { 1: { question: { kind: 'choose_option', text: 'choose one', options } } } });
  it('is no card in the list of every type, in whatever order', () => {
    expect(CREATURE_TYPES).toContain('Vulcan');
    expect(reported(t(), asked([...CREATURE_TYPES]))).toEqual([]);
    expect(reported(t(), asked(['Vulcan', ...CREATURE_TYPES.filter((x) => x !== 'Vulcan')]))).toEqual([]);
  });
  it('is one in any shorter list, or beside the list', () => {
    for (const options of [['Vulcan'], ['Elf', 'Vulcan'], CREATURE_TYPES.slice(CREATURE_TYPES.indexOf('Vulcan') - 200 < 0 ? 0 : CREATURE_TYPES.indexOf('Vulcan') - 200), [...CREATURE_TYPES, 'Lab Bear']])
      expect(reported(t(), asked(options)).join()).toMatch(/it reads "Vulcan", a card hidden from it/);
    expect(reported(t(), say(asked([...CREATURE_TYPES]), 'Ana holds Vulcan')).join()).toMatch(/it reads "Vulcan"/);
  });
});

describe('a face-down permanent', () => {
  /** Ana's two face-down permanents: Lab Dragon and Lab Bear underneath. */
  const stage = () => {
    const s = new Stage('t', [{ battlefield: ['Hauntwoods Shrieker', 'Lab Dragon', 'Lab Bear', 'Forest', 'Forest'] }, {}]);
    for (const n of ['Lab Dragon', 'Lab Bear']) { const x = s.find(n, 0, 'battlefield')!; s.t = { ...s.t, cards: { ...s.t.cards, [x]: { ...s.t.cards[x], faceDown: true } } }; }
    return s;
  };
  const line = (n: string) => `Hauntwoods Shrieker: the engine shows everyone the face-down permanent: it is ${n} (revealed, 701.20a)`;

  it('is shown to everyone by "reveal target face-down permanent", played on the engine', () => {
    const s = stage(), dragon = s.find('Lab Dragon', 0, 'battlefield')!;
    s.will(/./, (q) => (q.kind === 'choose_objects' ? [dragon] : false), 0);
    s.use('Hauntwoods Shrieker', 1, 0, { hold: true });
    const before = s.t;
    expect(snapshotOf(before)!.stack.items).toHaveLength(1);
    s.resolveTop();
    const after = s.t;
    expect(snapshotOf(after)!.recent).toContain(line('Lab Dragon'));
    expect(reported(before, after)).toEqual([]);
    expect(named(before, after, s)).toEqual([]);
    // The very same moment, but the line names the other one, which nobody revealed.
    const wrong = say(after, line('Lab Bear'));
    expect(reported(before, wrong).join()).toMatch(/it reads "Lab Bear", a card hidden from it/);
    expect(named(before, wrong, s).join()).toMatch(/names Lab Bear/);
  });
  it('is not shown by the line alone: nothing on the stack reveals it', () => {
    const s = stage(), wrong = say(s.t, line('Lab Dragon'));
    expect(reported(s.t, wrong).join()).toMatch(/it reads "Lab Dragon", a card hidden from it/);
    expect(named(s.t, wrong, s).join()).toMatch(/names Lab Dragon/);
  });
  it('is no source of an ability by its name, unless everybody saw its face before', () => {
    for (const l of ['Lab Dragon (ability): fizzled, no legal targets (608.2b)', 'Lab Dragon (trigger): fizzled', 'Lab Dragon: draws a card']) {
      const s = stage(), wrong = say(s.t, l);
      expect(named(s.t, wrong, s).join()).toMatch(/names Lab Dragon/);
      // Face up in a graveyard first, then put back face down: its ability on the stack is known.
      const x = s.find('Lab Dragon', 0, 'battlefield')!, up = { ...s.t, cards: { ...s.t.cards, [x]: { ...s.t.cards[x], faceDown: false } } }, w = new Watch(s.behaviourOf, [faceDownNamed]);
      w.step(up, null, [], up); w.step(up, null, [], s.t);
      expect(w.step(s.t, null, [], wrong)).toEqual([]);
      // But a line that says which face-down permanent it is, in other words, still counts.
      expect(w.step(s.t, null, [], say(s.t, 'Ana turns Lab Dragon sideways')).map((v) => v.what).join()).toMatch(/names Lab Dragon/);
    }
  });
});

describe('a name read just before the game ends', () => {
  const told = (t: TableState, line: string) => { const c = new LeakCheck(t).withApply((x) => x), after = say(t, line); return [...c.step(t, [], after), ...c.end(after)].filter((x) => x.startsWith('seat 1: it reads')).join(); };
  const hand = () => new Stage('t', [{ hand: ['Lab Dragon'] }, {}]).t;
  /** That card on the stack as a spell, still lying in the hand (601.2a). */
  const spell = (t: TableState, faceDown: boolean): TableState => {
    const iid = t.players[0].zones.hand[0], r = t.rules as unknown as { stack: object };
    return withRules(faceDown ? { ...t, cards: { ...t.cards, [iid]: { ...t.cards[iid], faceDown: true } } } : t, { stack: { ...r.stack, items: [{ id: 's1', kind: 'spell', controller: 0, source: { iid, oracleId: null, name: faceDown ? 'Face-down spell' : 'Lab Dragon' }, ability: null, targets: {}, effects: [], text: '', cast: { from: 'hand', ...(faceDown ? { faceDown: 'morph' } : {}) } }] } });
  };
  it('is a leak, though nothing follows', () => { expect(told(hand(), 'Gabo cast Lab Dragon')).toMatch(/it reads "Lab Dragon"/); });
  it('is none for a spell on the stack, and one for a spell cast face down', () => {
    expect(told(spell(hand(), false), 'Gabo cast Lab Dragon')).toBe('');
    expect(told(spell(hand(), true), 'Gabo cast Lab Dragon')).toMatch(/it reads "Lab Dragon"/);
  });
  it('is none for a spell announced and taken back, and one for the same announced face down', () => {
    const asked = (faceDown?: string) => {
      const t = hand(), then = withRules(t, { pending: { kind: 'replay', seat: 0, text: 'Gabo: choose 1 for Lab Dragon', answers: [], action: { kind: 'cast', seat: 0, iid: t.players[0].zones.hand[0], ...(faceDown ? { info: { from: 'hand', faceDown } } : {}) } } });
      const c = new LeakCheck(t).withApply((x) => x);
      return [...c.step(t, [], then), ...c.step(then, [], t), ...c.end(t)].filter((x) => x.startsWith('seat 1: it reads')).join();
    };
    expect(asked()).toBe('');
    expect(asked('morph')).toMatch(/it reads "Lab Dragon"/);
  });
  it('is none of a player who has left the game, unless somebody still playing holds the same card', () => {
    const out = (t: TableState) => ({ ...t, players: t.players.map((p) => (p.seat === 0 ? { ...p, lost: true } : p)) }) as unknown as TableState;
    expect(told(out(hand()), 'Gabo cast Lab Dragon')).toBe('');
    expect(told(out(new Stage('t', [{ hand: ['Lab Dragon'] }, {}, { hand: ['Lab Dragon'] }]).t), 'Gabo cast Lab Dragon')).toMatch(/it reads "Lab Dragon"/);
  });
});
