/** The general facts of the answer key (rules/scripts/answer-key/general.ts) say so when something is wrong: each is shown a play that was tampered with. */
import type { TableEvent } from '../../../game/types';
import { askedWrong, generalOf, noteWrong } from '../../../rules/scripts/answer-key/general';
import { playItem, type Trace } from '../../../rules/scripts/answer-key/trace';
import { snapshotOf } from '../../../rules/engine/live';

jest.setTimeout(60000);
const nothing = { asked: [], log: [], notes: [] };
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
