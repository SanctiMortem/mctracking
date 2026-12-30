/**
 * The damage moment (combatBlow.ts, blowClock.ts), from the real engine: who struck whom, beat by beat, who fell, the
 * lives after each, and the approved times.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { BeatPlan } from '@/components/table/blowPlan';
import { type BlowNow, blowTimes, useStill, HeldLives, useBlow, useBlowLife, useBlowNow } from '@/components/table/blowClock';
import { beatAt, blowOf } from '@/components/table/combatBlow';
import { nextStepSub } from '@/components/table/steps';
import { snapshotOf } from '@/rules/engine/live';
import { COMBAT_TIMES as T } from '@/components/table/combatTimes';
import { blowWords } from '@/components/table/laneWords';
import type { StageModel } from '@/components/table/stageModel';
import type { TableState } from '@/game';

import { LiveTable, type CardSpec } from '../rules/liveTable';

const c = (text: string, pt: [string, string]): CardSpec => ['Creature — Bear', text, pt];
const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Oak: c('', ['2', '2']), Elm: c('', ['3', '3']), Knight: c('First strike', ['2', '2']), Ash: c('', ['3', '3']), Wall: c('Defender', ['0', '4']) };

/** Gabo (seat 0) attacks with `mine`; `blocks`: theirs → mine. The table just before the damage (or the blocks) and after it. */
function fight(mine: string[], theirs: string[], blocks: Record<string, string>) {
  const g = new LiveTable(CARDS, [mine, theirs]).put(0, ...mine).put(1, ...theirs);
  g.act({ kind: 'start' });
  const one = (n: string, seat: number) => g.field(n, seat)[0];
  let before = g.t, attacked = false;
  for (let i = 0; i < 80 && !(g.snap.overlay.lastCombat?.dealt?.length && !g.snap.overlay.combat); i++) {
    const q = g.snap.pending as { seat: number; kind: string; text: string } | null | undefined;
    if (g.t.activeSeat === 0 && q?.kind === 'combat') {
      before = g.t;
      const blocker = Object.keys(blocks).find((b) => q.text.includes(b));
      if (q.seat === 0 && !attacked) { attacked = true; g.act({ kind: 'answer', seat: 0, answer: mine.map((n) => one(n, 0)) }); continue; }
      if (q.seat === 1 && blocker && /which/.test(q.text) && !/creatures/.test(q.text)) { g.act({ kind: 'answer', seat: 1, answer: mine.indexOf(blocks[blocker]) }); continue; }
      if (q.seat === 1) { g.act({ kind: 'answer', seat: 1, answer: Object.keys(blocks).map((b) => one(b, 1)) }); continue; }
    }
    if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else if (g.snap.stack.priority !== null && g.snap.stack.priority !== undefined) g.act({ kind: 'pass', seat: g.snap.stack.priority }); else g.act({ kind: 'advance', seat: g.t.activeSeat });
  }
  return { before, now: g.t, g };
}
/** The same, and the table as it was drawn before and after each time damage was dealt. */
function play(g: LiveTable, mine: string[], blocks: Record<string, string>) {
  g.act({ kind: 'start' }).act({ kind: 'hold', seat: 0, mode: 'all' });
  const steps: TableState[] = [], dealt = () => (g.snap.overlay.combat ?? g.snap.overlay.lastCombat)?.dealt?.length ?? 0;
  let attacked = false;
  for (let i = 0; i < 80 && steps.length < 3; i++) {
    const was = g.t, n = dealt(), q = g.snap.pending as { seat: number; kind: string; text: string } | null | undefined, one = (x: string, seat: number) => g.field(x, seat)[0];
    if (g.t.activeSeat === 0 && q?.kind === 'combat') {
      const blocker = Object.keys(blocks).find((b) => q.text.includes(b));
      if (q.seat === 0 && !attacked) { attacked = true; g.act({ kind: 'answer', seat: 0, answer: mine.map((x) => one(x, 0)) }); }
      else if (q.seat === 1 && blocker && /which/.test(q.text) && !/creatures/.test(q.text)) g.act({ kind: 'answer', seat: 1, answer: mine.indexOf(blocks[blocker]) });
      else g.act(q.seat === 0 ? { kind: 'answer', seat: 0, answer: [] } : { kind: 'answer', seat: 1, answer: Object.keys(blocks).map((b) => one(b, 1)) });
    } else if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] });
    else if (g.snap.stack.priority !== null && g.snap.stack.priority !== undefined) g.act({ kind: 'pass', seat: g.snap.stack.priority });
    else g.act({ kind: 'advance', seat: g.t.activeSeat });
    if (dealt() > n && attacked) { if (!steps.length) steps.push(was); steps.push(g.t); }
  }
  return { steps };
}
const named = (s: TableState, iid: string) => (iid.startsWith('p') && !s.cards[iid] ? iid : s.defs[s.cards[iid].defId].name);

it('each hit by itself, both ways in a fight; the dead and the lives', () => {
  const { before, now } = fight(['Oak', 'Elm'], ['Ash', 'Wall'], { Ash: 'Oak' });
  const b = blowOf(before, now)!;
  expect(b.beats).toHaveLength(1);
  expect(b.beats[0].strokes.map((s) => [named(before, s.from), named(before, s.to), s.n])).toEqual(expect.arrayContaining([['Elm', 'p1', 3], ['Oak', 'Ash', 2], ['Ash', 'Oak', expect.any(Number)]]));
  expect(b.beats[0].strokes.map((s) => [named(before, s.from), s.attack])).toEqual(expect.arrayContaining([['Oak', true], ['Ash', false]]));
  expect([...b.beats[0].dead].map((x) => named(before, x))).toEqual(['Oak']);
  expect(b.beats[0].lives[1]).toBe(before.players[1].life - 3);
  // Its blocks came with it (nobody could answer them): they step in first.
  expect(b.late).toBe(true);
  expect(b.combat.attackers.find((a) => named(before, a.iid) === 'Oak')!.blockedBy.map((x) => named(before, x))).toEqual(['Ash']);
  expect(blowWords(b, 0, false)).toEqual({ title: 'Combat damage', does: 'Each blow, where it lands' });
  const name = before.players[1].name, life = before.players[1].life;
  expect(blowWords(b, 0, true)).toEqual({ title: `${name} ${life} → ${life - 3}`, does: 'You lose Oak' });
  // The same combat is not told twice.
  expect(blowOf(now, now)).toBeNull();
});

it('first strike is a beat of its own: who falls in it falls first', () => {
  const { before, now } = fight(['Knight', 'Elm'], ['Oak'], { Oak: 'Knight' });
  const b = blowOf(before, now)!;
  expect(b.beats.map((x) => x.firstStrike)).toEqual([true, false]);
  expect([...b.beats[0].dead].map((x) => named(before, x))).toEqual(['Oak']);
  expect(b.beats[1].strokes.map((s) => [named(before, s.from), s.to])).toEqual([['Elm', 'p1']]);
  expect(b.beats[0].lives[1]).toBe(before.players[1].life);
  expect(blowWords(b, 0, false)).toEqual({ title: 'First strike', does: 'Knight strikes Oak' });
});

it('the damage after first strike, when the table stopped in between: who fell in the first is not there again, and Next step says what comes', () => {
  const g = new LiveTable(CARDS, [['Knight', 'Elm'], ['Oak', 'Ash']]).put(0, 'Knight', 'Elm').put(1, 'Oak', 'Ash');
  const { steps } = play(g, ['Knight', 'Elm'], { Oak: 'Knight', Ash: 'Elm' });
  const [a, b, c] = steps, first = blowOf(a, b)!, second = blowOf(b, c)!;
  expect([first.beats.length, second.beats.length]).toEqual([1, 1]);
  expect([...first.beats[0].dead].map((x) => named(a, x))).toEqual(['Oak']);
  const blocked = (x: typeof first) => x.combat.attackers.map((f) => [named(a, f.iid), f.blockedBy.map((y) => named(a, y))]);
  expect(blocked(first)).toEqual([['Knight', ['Oak']], ['Elm', ['Ash']]]);
  expect(blocked(second)).toEqual([['Knight', []], ['Elm', ['Ash']]]);
  expect([...second.beats[0].dead].map((x) => named(a, x)).sort()).toEqual(['Ash', 'Elm']);
  // Landing while the first is still held, on the table drawn then: the dead lie there, and stay down all the while.
  expect(blocked(blowOf(b, c, a)!)).toEqual([['Knight', ['Oak']], ['Elm', ['Ash']]]);
  const sub = (t: TableState) => nextStepSub(t.step, { table: t, overlay: snapshotOf(t)!.overlay });
  expect([sub(b), b.step]).toEqual(['to combat damage', 'combat_damage']);
  let seen: BlowNow | null = null;
  function Phone({ state }: { state: TableState }) {
    useBlow(state, true, () => ({ cards: new Map(), input: { parts: [] } }) as unknown as StageModel);
    return <Now />;
  }
  const Now = () => { seen = useBlowNow(); return null; };
  jest.useFakeTimers();
  const s = render(<Phone state={a} />);
  s.rerender(<Phone state={b} />);
  act(() => { jest.advanceTimersByTime(T.blowIn + T.blow + 50); });
  s.rerender(<Phone state={c} />);
  const at = seen as unknown as BlowNow;
  expect(at.landed).toBe(-1);
  expect([...beatAt(at.phase.blow, at.landed)!.dead].map((x) => named(a, x))).toEqual(['Oak']);
  s.unmount();
  jest.useRealTimers();
});

it('the approved times: the pause, the beat, the hold', () => {
  const beat = { firstStrike: false, strokes: [], dead: new Set<string>(), lives: [], hurt: {} };
  const plan = (n: number, step: number = T.arrowStep) => ({ arrows: Array(n).fill(null), step }) as unknown as BeatPlan;
  const times = (beats: number, n: number[], steps?: number[]) => blowTimes({ late: false, beats: Array(beats).fill(beat) }, n.map((x, i) => plan(x, steps?.[i])));
  // Three arrows, each landing 200 after it starts; the whole no longer than ever.
  expect(times(1, [3]).map((x) => [x.at, x.hits, x.landed])).toEqual([[350, 0, -1], [550, 1, -1], [670, 2, -1], [790, 3, 0], [2195, 0, 0]]);
  expect(times(1, [8]).slice(-2).map((x) => x.at)).toEqual([1390, 2195]);
  expect(times(1, [0]).map((x) => x.at)).toEqual([350, 550, 2195]);
  // First strike: its last lands within 800, the second beat starts where it did.
  const two = times(2, [8, 1], [85, 120]);
  expect(two.filter((x) => x.beat === 0).at(-1)!.at).toBe(1145);
  expect(two.filter((x) => x.beat === 1).map((x) => x.at)).toEqual([1550, 1750]);
  expect(two.at(-1)!.at).toBe(3395);
  const one = [plan(1)];
  expect(blowTimes({ late: true, beats: [beat] }, one)[0].at).toBe(T.grow.edge + T.blowIn);
  // The lane was folded away: it comes back first. With blockers nobody had seen yet, both at once.
  expect(blowTimes({ late: false, wait: T.fold.edge, beats: [beat] }, one)[0].at).toBe(T.fold.edge + T.blowIn);
  expect(blowTimes({ late: true, wait: T.fold.edge, beats: [beat] }, one)[0].at).toBe(T.grow.edge + T.blowIn);
  expect([T.fold.cards, T.fold.edge, T.unfoldLift.cards, T.unfoldLift.edge]).toEqual([280, 280, 200, 200]);
});

describe('on the screen', () => {
  const { before, now } = fight(['Oak', 'Elm'], ['Ash', 'Wall'], { Ash: 'Oak' });
  let ended = () => {}, tables = 0;
  let touch: (down: boolean) => void = () => {};
  const Board = ({ state }: { state: TableState }) => { tables++; return <Text testID="board">{state.players[1].zones.battlefield.length + state.players[0].zones.battlefield.length}</Text>; };
  function Phone({ state, open }: { state: TableState; open: boolean }) {
    const b = useBlow(state, open, () => ({ cards: new Map(), input: { parts: [] } }) as unknown as StageModel);
    ended = b.end; touch = b.finger;
    const still = useStill(b.holding);
    return <>{still(<Board state={state} />)}<HeldLives on={b.holding} state={state} draw={(s) => <Life was={s.players[1].life} />} /><Beat /></>;
  }
  const Life = ({ was }: { was: number }) => <Text testID="life">{useBlowLife(1, was)}</Text>;
  const Beat = () => { const b = useBlowNow(); return <Text testID="beat">{b ? `${b.phase.beat}/${b.landed}` : '-'}</Text>; };
  const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
  const says = (id: string) => screen.getByTestId(id).props.children as string | number;
  beforeEach(() => { jest.useFakeTimers(); tables = 0; });
  afterEach(() => { jest.useRealTimers(); });

  it('the table stands still until the lane lets go; the life changes with the blow', () => {
    const s = render(<Phone state={before} open />);
    const cards = says('board'), life = before.players[1].life;
    s.rerender(<Phone state={now} open={false} />);
    expect([says('board'), says('life'), says('beat')]).toEqual([cards, life, '-1/-1']);
    wait(T.grow.edge + T.blowIn);
    expect([says('life'), says('beat')]).toEqual([life, '0/-1']);
    wait(T.blow);
    expect([says('board'), says('life'), says('beat')]).toEqual([cards, life - 3, '0/0']);
    expect(tables).toBe(1);
    wait(T.hold);
    expect([says('board'), says('beat')]).toEqual([(cards as number) - 1, '-']);
    expect(tables).toBe(2);
  });

  it('a finger ends it as it lifts: until then nothing on the table changes, not even when its time is up', () => {
    const s = render(<Phone state={before} open />), cards = says('board') as number;
    s.rerender(<Phone state={now} open={false} />);
    wait(T.grow.edge + T.blowIn);
    act(() => touch(true));
    wait(T.blow + T.hold + 100);
    expect(says('board')).toBe(cards);
    act(() => touch(false));
    // (The tap itself is heard first, on the card it was on.)
    expect(says('board')).toBe(cards);
    wait(80);
    expect([says('board'), says('beat')]).toEqual([cards - 1, '-']);
  });

  it('a finger nobody saw lift holds it for three seconds at most', () => {
    const s = render(<Phone state={before} open />), cards = says('board') as number;
    s.rerender(<Phone state={now} open={false} />);
    act(() => touch(true));
    wait(3100);
    expect(says('board')).toBe(cards - 1);
  });

  it('a tap ends it at once', () => {
    const s = render(<Phone state={before} open />);
    s.rerender(<Phone state={now} open={false} />);
    act(() => ended());
    expect([says('life'), says('beat')]).toEqual([before.players[1].life - 3, '-']);
  });

  it('with no lane on screen there is nothing to hold', () => {
    const s = render(<Phone state={before} open={false} />);
    s.rerender(<Phone state={now} open={false} />);
    expect(says('beat')).toBe('-');
    expect(says('life')).toBe(before.players[1].life - 3);
  });
});
