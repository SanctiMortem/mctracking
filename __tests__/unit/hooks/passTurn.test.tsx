/** "Pass this turn" (usePassTurn) against the real engine: it passes on an opponent's turn, waits when the player is concerned, and ends with the turn. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { TurnButtons } from '@/components/table/RulesPanel';
import { PASS_TURN_MS, passTurnStop, usePassTurn } from '@/components/table/usePassTurn';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { BUDGET } from '@/rules/engine/budget';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''], Heal: ['Instant', 'You gain 5 life.'], Zap: ['Instant', 'Zap deals 2 damage to target creature.'], Ash: ['Creature — Bear', '', ['2', '2']], Oak: ['Creature — Bear', '', ['2', '3']],
};
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** Ana's first main phase; Gabo stops whenever he could respond, as against the computer. */
function anasTurn() {
  const g = new LiveTable(CARDS, [['Oak', 'Heal'], ['Ash', 'Heal', 'Zap']]).put(0, 'Oak').put(1, 'Ash').act({ kind: 'start', flow: 'auto' }).act({ kind: 'pass_level', seat: 0, level: 'respond' });
  g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
  for (let i = 0; i < 20 && !(g.t.activeSeat === 1 && g.t.step === 'main1'); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  return g;
}
function phone(g: LiveTable) {
  const sent: string[] = [];
  const build = () => ({ snap: g.snap, catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), act: (a: Parameters<LiveTable['act']>[0]) => { sent.push(a.kind); g.act(a); return true; } }) as unknown as RulesControls;
  const h = renderHook(({ state, r }: { state: LiveTable['t']; r: RulesControls }) => usePassTurn(state, r), { initialProps: { state: g.t, r: build() } });
  const sync = () => { for (let i = 0; i < 6; i++) { act(() => h.rerender({ state: g.t, r: build() })); act(() => { jest.advanceTimersByTime(PASS_TURN_MS + 1); }); } };
  return { sent, sync, build, now: () => h.result.current, tap: () => { act(() => h.result.current.toggle()); sync(); } };
}

it("offered on an opponent's turn only; on, a spell that doesn't concern the player goes by; the setting stays", () => {
  const g = anasTurn();
  const p = phone(g);
  expect(p.now().offered).toBe(true);
  p.tap();
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1) } as never);
  for (let i = 0; i < 3 && g.snap.stack.priority === 1 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: 1 });
  expect(g.snap.stack.priority).toBe(0); // the engine stops: he could respond
  p.sync();
  expect(g.snap.stack.items).toHaveLength(0);
  expect(g.t.players[1].life).toBe(45);
  expect(g.snap.passLevel?.['0']).toBe('respond');
});

it('a spell aimed at his creature: it waits for him, still on', () => {
  const g = anasTurn();
  const p = phone(g);
  p.tap();
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Zap', 1) } as never);
  if (g.snap.pending) g.act({ kind: 'answer', seat: 1, answer: [g.field('Oak')[0]] } as never);
  for (let i = 0; i < 3 && g.snap.stack.priority === 1 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: 1 });
  const before = p.sent.length;
  p.sync();
  expect(passTurnStop(g.t, g.snap)).toBe('targeted');
  expect(p.sent).toHaveLength(before);
  expect(p.now()).toMatchObject({ on: true, passing: false });
});

it('attacked: it waits; the block is asked, never answered; it is off once the turn ends', () => {
  const g = anasTurn();
  const p = phone(g);
  p.tap();
  for (let i = 0; i < 10 && !g.snap.pending; i++) { if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 }); p.sync(); }
  g.act({ kind: 'answer', seat: 1, answer: g.field('Ash', 1) });
  for (let i = 0; i < 4 && g.snap.stack.priority === 1 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 1 });
  p.sync();
  expect(g.t.step).toBe('declare_attackers');
  expect(passTurnStop(g.t, g.snap)).toBe('attacked');
  g.act({ kind: 'pass', seat: 0 });
  p.sync();
  expect(g.snap.pending?.text).toMatch(/block/);
  g.act({ kind: 'answer', seat: 0, answer: [] });
  if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 });
  p.sync();
  // After blocks (509.4) he still could respond to the attack: it waits there too, and goes on once he passes.
  expect([g.t.step, g.snap.stack.priority, passTurnStop(g.t, g.snap)]).toEqual(['declare_blockers', 0, 'attacked']);
  g.act({ kind: 'pass', seat: 0 });
  for (let i = 0; i < 30 && g.t.activeSeat === 1; i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 }); p.sync(); }
  expect(g.t.activeSeat).toBe(0);
  expect(p.now()).toMatchObject({ offered: false, on: false });
});

it('a long pile of her triggers that pauses between two ("more on the stack"): it goes on passing until the pile is gone', () => {
  const g = new LiveTable({ ...CARDS, Healer: ['Creature — Cleric', 'Whenever another creature you control enters, you gain 1 life.', ['1', '1']] }, [['Oak', 'Heal'], ['Healer', 'Ash']])
    .put(0, 'Oak').put(1, 'Healer').act({ kind: 'start', flow: 'auto' }).act({ kind: 'pass_level', seat: 0, level: 'respond' });
  g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
  for (let i = 0; i < 20 && !(g.t.activeSeat === 1 && g.t.step === 'main1'); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  const p = phone(g);
  p.tap();
  const was = BUDGET.pause;
  BUDGET.pause = { active: 0, other: 0, answer: 0 };
  try {
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'token_create', seat: 1, def: { ...g.t.defs.Ash, id: 'token:bear' }, count: 5 }] });
    expect(g.snap.stack.items.length).toBeGreaterThan(1);
    const before = p.sent.length;
    for (let i = 0; i < 20 && g.snap.stack.items.length; i++) { if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 }); p.sync(); }
    expect(p.sent.length).toBeGreaterThan(before);
  } finally { BUDGET.pause = was; }
  expect(g.snap.stack.items).toHaveLength(0);
  expect(g.snap.stuck).toBeUndefined();
  expect(g.t.players[1].life).toBe(45);
});

/** Plays Ana's turn on (she attacks with nothing) while the phone does its passing. */
function finishTurn(g: LiveTable, p: ReturnType<typeof phone>) {
  for (let i = 0; i < 40 && g.t.activeSeat === 1; i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 }); p.sync(); }
}

it('Hold every priority stays on under it: every held stop of this turn goes by, and from the next turn it holds again by itself', () => {
  const g = anasTurn();
  g.act({ kind: 'hold', seat: 0, mode: 'all' });
  const p = phone(g);
  p.tap();
  expect(g.snap.holdAll).toEqual([0]);
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1) } as never);
  g.act({ kind: 'pass', seat: 1 });
  expect(g.snap.stack.priority).toBe(0); // held, and the phone passes it
  p.sync();
  expect(g.snap.stack.items).toHaveLength(0);
  finishTurn(g, p);
  expect(g.t.activeSeat).toBe(0);
  expect(p.now()).toMatchObject({ offered: false, on: false, passing: false });
  expect(p.sent).not.toContain('hold');
  expect(g.snap.holdAll).toEqual([0]);
  // His own turn: a held stop in his upkeep, which the table would pass without the hold.
  expect([g.t.step, g.snap.stack.priority]).toEqual(['upkeep', 0]);
});

it('Hold every priority under it: what targets him still waits for him', () => {
  const g = anasTurn();
  g.act({ kind: 'hold', seat: 0, mode: 'all' });
  const p = phone(g);
  p.tap();
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Zap', 1) } as never);
  if (g.snap.pending) g.act({ kind: 'answer', seat: 1, answer: [g.field('Oak')[0]] } as never);
  g.act({ kind: 'pass', seat: 1 });
  const before = p.sent.length;
  p.sync();
  expect(p.sent).toHaveLength(before);
  expect([g.snap.stack.priority, p.now().on, p.now().passing]).toEqual([0, true, false]);
});

it('attacked under Hold every priority: he is waited for before and after blocks, not once more after the damage', () => {
  const g = anasTurn();
  g.act({ kind: 'hold', seat: 0, mode: 'all' });
  const p = phone(g);
  p.tap();
  for (let i = 0; i < 10 && !g.snap.pending; i++) { if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 }); p.sync(); }
  g.act({ kind: 'answer', seat: 1, answer: g.field('Ash', 1) });
  const waited: string[] = [];
  for (let i = 0; i < 40 && g.t.activeSeat === 1; i++) {
    const q = g.question;
    if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: (q?.kind === 'choose_option' ? 0 : []) as never });
    else if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 });
    else { p.sync(); if (g.t.activeSeat === 1 && !g.snap.pending && g.snap.stack.priority === 0) { waited.push(g.t.step!); g.act({ kind: 'pass', seat: 0 }); } }
  }
  expect(waited).toEqual(['declare_attackers', 'declare_blockers']);
  expect(g.t.players[0].life).toBe(38);
  expect(g.snap.holdAll).toEqual([0]);
});

it('Hold when I could answer under it: the same, on and paused, and it stops him again next turn', () => {
  const g = anasTurn();
  g.act({ kind: 'hold', seat: 0, mode: 'could' });
  const p = phone(g);
  p.tap();
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Heal', 1) } as never);
  g.act({ kind: 'pass', seat: 1 });
  expect(g.snap.stack.priority).toBe(0); // he holds an instant that costs nothing
  render(<TurnButtons state={g.t} rules={p.build()} passTurn={p.now()} />);
  expect(screen.getByTestId('pass-setting-name').props.children).toBe('If I can (paused)');
  p.sync();
  expect(g.snap.stack.items).toHaveLength(0);
  finishTurn(g, p);
  expect(g.snap.holdCould).toEqual([0]);
  expect([g.t.step, g.snap.stack.priority]).toEqual(['upkeep', 0]);
});

it('Hold next comes down with the tap, as before', () => {
  const g = anasTurn();
  g.act({ kind: 'hold', seat: 0, mode: 'next' });
  const p = phone(g);
  p.tap();
  expect(g.snap.holds).toBeUndefined();
  expect(p.now().on).toBe(true);
});

it('the button sits where End turn is and says it is passing; the pass setting says Hold all is on, paused for this turn', () => {
  const g = anasTurn();
  g.act({ kind: 'hold', seat: 0, mode: 'all' });
  const p = phone(g);
  const v = render(<TurnButtons state={g.t} rules={p.build()} passTurn={p.now()} />);
  expect(screen.getByText('Pass this turn')).toBeTruthy();
  expect(screen.queryByText('End turn')).toBeNull();
  expect(screen.getByTestId('pass-setting-name').props.children).toBe('Hold all');
  p.tap();
  v.rerender(<TurnButtons state={g.t} rules={p.build()} passTurn={p.now()} />);
  expect(screen.getByText('Passing')).toBeTruthy();
  expect(screen.getByTestId('pass-setting-name').props.children).toBe('Hold all (paused)');
  fireEvent.press(screen.getByTestId('pass-setting'));
  expect(screen.getByLabelText('Hold every priority').props.accessibilityState.selected).toBe(true);
  expect(screen.getByText(/paused while this turn passes/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('pass-pop-close'));
  act(() => { fireEvent.press(screen.getByText('Passing')); });
  expect(p.now().on).toBe(false);
  v.rerender(<TurnButtons state={g.t} rules={p.build()} passTurn={p.now()} />);
  expect(screen.getByTestId('pass-setting-name').props.children).toBe('Hold all');
});

it('Hold before the turn ends still stops him under it, once everything else went by; Hold every priority under both', () => {
  const g = anasTurn();
  g.act({ kind: 'hold', seat: 0, mode: 'all' }).act({ kind: 'hold_end', seat: 0, when: 'once' });
  const p = phone(g);
  p.tap();
  for (let i = 0; i < 20 && g.t.step !== 'end'; i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 }); p.sync(); }
  if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 });
  p.sync();
  expect([g.t.step, g.t.activeSeat, g.snap.stack.priority]).toEqual(['end', 1, 0]);
  expect(passTurnStop(g.t, g.snap)).toBe('end');
  expect(p.now()).toMatchObject({ on: true, passing: false });
  g.act({ kind: 'pass', seat: 0 });
  expect(g.t.activeSeat).toBe(0);
  expect([g.snap.holdEnd, g.snap.holdAll]).toEqual([undefined, [0]]);
});

it('Hold next over Hold every priority: only the first comes down with the tap', () => {
  const g = anasTurn();
  g.act({ kind: 'hold', seat: 0, mode: 'all' }).act({ kind: 'hold', seat: 0, mode: 'next' });
  const p = phone(g);
  p.tap();
  expect([g.snap.holds, g.snap.holdAll]).toEqual([undefined, [0]]);
});
