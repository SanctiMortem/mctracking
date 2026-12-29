/** The general facts of the answer key (rules/scripts/answer-key/general.ts) say so when something is wrong: each is shown a play that was tampered with. */
import type { TableEvent } from '../../../game/types';
import { askedWrong, blocksWrong, generalOf, jumpWrong, lastingWrong, letGoAfter, noteWrong, twiceAsked, wayWrong, windowWrong } from '../../../rules/scripts/answer-key/general';
import { playItem, type Trace } from '../../../rules/scripts/answer-key/trace';
import { snapshotOf } from '../../../rules/engine/live';

jest.setTimeout(60000);
const nothing = { asked: [], log: [], notes: [], jump: [], window: [], blocks: [], way: [], lasting: [] };
const good = (id: string): Trace => { const t = playItem(id); expect(generalOf(t).bad).toEqual(nothing); return t; };
const noted = (t: Trace, re: RegExp) => { const s = t.steps.find((x) => snapshotOf(x.after)?.recent?.some((n) => re.test(n)))!; return { s, note: snapshotOf(s.after)!.recent!.find((n) => re.test(n))! }; };

it('a question to the wrong seat, to a player who is out, or that can\'t be answered', () => {
  const t = good('R5-090'), a = t.asked.find((x) => x.q.kind === 'choose_objects')!;
  expect(askedWrong(a.t, a.seat, a.q)).toEqual([]);
  expect(askedWrong(a.t, 1, a.q).join()).toMatch(/waits on Opp/);
  expect(askedWrong({ ...a.t, players: a.t.players.map((p) => ({ ...p, lost: 'life' })) } as never, a.seat, a.q).join()).toMatch(/left the game/);
  expect(askedWrong(a.t, a.seat, { ...a.q, among: [] } as never).join()).toMatch(/must be chosen/);
  expect(askedWrong(a.t, a.seat, { ...a.q, among: [...(a.q as { among: string[] }).among, (a.q as { among: string[] }).among[0]] } as never).join()).toMatch(/twice/);
});

it('a log line for something that did not change', () => {
  const t = good('R5-090'), s = t.steps.find((x) => x.events.some((e) => e.type === 'tap' && e.tapped))!, tap = s.events.find((e) => e.type === 'tap') as TableEvent;
  const k = s.events.indexOf(tap), twice = { ...s, events: [...s.events.slice(0, k + 1), tap, ...s.events.slice(k + 1)] };
  expect(generalOf({ ...t, steps: t.steps.map((x) => (x === s ? twice : x)) }).bad.log.join()).toMatch(/already so/);
});

it('a question nobody can go on from', () => {
  const t = good('R11-019'), s = t.steps.find((x) => (x.after.rules as unknown as { pending?: { kind: string; seat: number } }).pending?.seat === 1)!;
  expect(wayWrong(s, new Set())).toEqual([]);
  // (What it did until 28 December 2026: the block question open, and a trigger over it that only a pass resolves. A pass is refused while it is asked.)
  const rules = s.after.rules as unknown as Record<string, unknown> & { pending: object };
  const dead = { ...s, after: { ...s.after, rules: { ...rules, pending: { ...rules.pending, kind: 'replay', action: { kind: 'pass', seat: 1 }, answers: [] } } } } as never;
  expect(wayWrong(dead, new Set()).join()).toMatch(/block with which creatures\?": every answer is refused/);
});

it('a note the table does not bear out', () => {
  const stun = noted(good('R5-090'), /stun counter comes off/);
  expect(noteWrong(stun.s, stun.note)).toEqual([]);
  expect(noteWrong({ ...stun.s, events: [] }, stun.note)).toEqual(['no stun counter came off']);
  const all = noted(good('R2-129'), /has every creature type/);
  expect(noteWrong(all.s, all.note)).toEqual([]);
  expect(noteWrong({ ...all.s, after: all.s.before }, all.note)).not.toEqual([]);
  // (Not read: null, never "right".)
  expect(noteWrong(stun.s, 'Something else happened')).toBeNull();
});

it('a jump to a step that runs into the next turn, passes over the step, or ends where nobody is needed', () => {
  const t = good('R1-052'), s = t.steps.find((x) => x.action.kind === 'advance' && x.action.until === 'combat_damage')!;
  expect(jumpWrong(s)).toEqual([]);
  // (What it did on 28 December 2026: on into the next player's combat.)
  expect(jumpWrong({ ...s, after: { ...s.after, turn: s.after.turn + 1 } }).join()).toMatch(/turn 4 is on/);
  expect(jumpWrong({ ...s, action: { ...s.action, until: 'main2' } as never, after: { ...s.after, step: 'end' }, events: s.events.filter((e) => e.type !== 'step' || e.step !== 'main2') }).join()).toMatch(/main2 was passed over/);
});

it('a moment after combat damage that came and went though somebody had a use for it', () => {
  const t = good('R11-004'), k = t.steps.findIndex((x) => x.events.some((e) => e.type === 'step' && e.step === 'combat_damage')), s = t.steps[k];
  expect(windowWrong(s)).toEqual([]);
  // (What it did until 28 December 2026: from the damage straight on.)
  const on = { ...s, events: [...s.events, { type: 'step', seat: 0, step: 'end_of_combat' }, { type: 'step', seat: 0, step: 'main2' }] } as never;
  expect(windowWrong(on).join()).toMatch(/Reconnaissance in combat_damage.*Reconnaissance in end_of_combat/);
  expect(windowWrong({ ...(on as typeof s), action: { kind: 'advance', seat: 0, until: 'next_turn' } })).toEqual([]);
});

it('blocks that were never asked for, though somebody could block', () => {
  const t = good('R11-017'), s = t.steps.find((x) => x.events.some((e) => e.type === 'step' && e.step === 'declare_blockers'))!;
  expect(blocksWrong(s, true)).toEqual([]);
  expect(blocksWrong(s, false).join()).toMatch(/could block with Ambush Viper and was not asked/);
  // (A jump over the step is no way around it, attackers named in it or not: until 28 December 2026 it declared no blocks for them, R3-028.)
  for (const more of [{}, { attackers: [] }]) expect(blocksWrong({ ...s, action: { kind: 'advance', seat: 0, until: 'main2', ...more } } as never, false).join()).toMatch(/was not asked/);
  // (Nothing of theirs could, as the step began: nothing to ask.)
  const none = good('R11-018');
  expect(none.steps.flatMap((x) => blocksWrong(x, false))).toEqual([]);
});

it('asked at end of combat for the very card let go by after the damage, with nothing done since', () => {
  const t = good('R11-015'), k = t.steps.findIndex((x) => x.action.kind === 'pass' && x.before.step === 'combat_damage'), s = t.steps[k];
  const letGo = letGoAfter(s, new Map());
  expect([...letGo.keys()]).toEqual([0]);
  expect(s.after.step).toBe('main2');
  expect(twiceAsked(s, letGo)).toEqual([]);
  // (What it did until 28 December 2026: the same stop once more.)
  const rules = s.before.rules as { stack: object }, again = { ...s, after: { ...s.before, step: 'end_of_combat', rules: { ...rules, stack: { ...rules.stack, priority: 0, passed: [] } } } } as never;
  expect(twiceAsked(again, letGo).join()).toMatch(/let go by after the damage/);
  // (After anything but a pass there is nothing left of it.)
  expect(letGoAfter({ ...s, action: { kind: 'cast', seat: 1, iid: 'x' } } as never, letGo).size).toBe(0);
});

it('a note about something that ends, without its end', () => {
  const { s, note } = noted(good('R12-039'), /copy it/);
  expect(note).toMatch(/^Cursed Recording: the next time you cast an instant or sorcery spell this turn, copy it/);
  expect(lastingWrong(s)).toEqual([]);
  // (What it said until 28 December 2026.)
  const rules = s.after.rules as unknown as { state: Record<string, unknown> } & Record<string, unknown>;
  const shorter = (o: unknown): unknown => JSON.parse(JSON.stringify(o).split(' this turn, copy it').join(', copy it'));
  expect(lastingWrong({ ...s, after: { ...s.after, rules: shorter(rules) } } as never).join()).toMatch(/delayed trigger of Cursed Recording ends \(end of turn\)/);
});
