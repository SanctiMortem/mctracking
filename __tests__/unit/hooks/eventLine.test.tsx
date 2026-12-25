/**
 * The one line above the buttons (EventLine.tsx, option B): an attack on you in red, another player's spell or trigger in
 * violet with what you can do, everything else in grey; what just resolved or was stopped; nothing a face-down card hides.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { EventLine } from '@/components/table/EventLine';
import { tableEvent, withoutWhen } from '@/components/table/eventWords';
import { TurnLabel } from '@/components/table/TurnLabel';
import type { Play } from '@/components/table/PlayFeed';
import { apply, type TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { StackItem } from '@/rules/stack/stack';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''],
  Heal: ['Instant', 'You gain 5 life.'],
  Bolt: ['Instant', 'Bolt deals 3 damage to any target.'],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Secret: ['Creature — Spy', '', ['4', '4']],
  Reaper: ['Creature — Spirit', 'Whenever another creature dies, target opponent loses 1 life and you gain 1 life.', ['1', '1']],
};
const fns = () => ({ onPlayDone: jest.fn(), onStack: jest.fn(), onLog: jest.fn(), onCard: jest.fn(), onCombat: jest.fn() });
const controls = (g: LiveTable, over: Partial<RulesControls['snap']> = {}) => ({ snap: { ...g.snap, ...over }, act: jest.fn(), showPeek: jest.fn(), reopenPrompt: jest.fn(), abilitiesOf: () => [], catalog: { behaviourOf: g.behaviourOf } } as unknown as RulesControls);
const line = (g: LiveTable, rules = controls(g), plays: Play[] = [], f = fns(), passing = false) => <EventLine state={g.t} rules={rules} plays={plays} passing={passing} {...f} />;
const border = () => StyleSheet.flatten(screen.getByTestId('event-line').props.style).borderTopColor;

/** Ana's turn, her Bolt aimed at you, your priority. */
function bolt() {
  const g = new LiveTable(CARDS, [['Heal'], ['Bolt', 'Forest']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Bolt', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
  if (g.snap.stack.priority !== 0) g.act({ kind: 'pass', seat: 1 });
  return g;
}

it("another player's spell: its name, who cast it at whom, what you can do; a tap shows the card, the button the log", () => {
  const g = bolt();
  const rules = controls(g);
  const f = fns();
  render(line(g, rules, [], f));
  const violet = border();
  expect(screen.getByLabelText('Bolt. Ana casts it → you · answer or pass. Show the card.')).toBeTruthy();
  fireEvent.press(screen.getByTestId('event-stack-item'));
  expect(rules.showPeek).toHaveBeenCalledWith(expect.objectContaining({ name: 'Bolt', caption: 'Bolt (Ana) → you' }));
  fireEvent.press(screen.getByTestId('event-log'));
  expect(f.onLog).toHaveBeenCalled();
  expect(screen.queryByTestId('event-stack')).toBeNull();
  // "Pass this turn" answers by itself: nothing waits for you, so it is grey and asks nothing.
  screen.rerender(line(g, rules, [], f, true));
  expect(border()).not.toBe(violet);
  expect(screen.queryByText(/answer or pass/)).toBeNull();
});

it('two things on the stack: the button is the stack and its count', () => {
  const g = bolt();
  const top = g.snap.stack.items[0];
  const f = fns();
  render(line(g, controls(g, { stack: { ...g.snap.stack, items: [top, { ...top, id: 'two' }] } }), [], f));
  fireEvent.press(screen.getByText('Stack 2 ›'));
  expect(f.onStack).toHaveBeenCalled();
});

it('an item with no card at the table (a copy, an ability whose source left) still opens, with its name and words', () => {
  const g = bolt();
  const top = g.snap.stack.items[0];
  const rules = controls(g, { stack: { ...g.snap.stack, items: [{ ...top, source: { ...top.source, iid: 'gone' }, copy: true } as StackItem] } });
  render(line(g, rules));
  fireEvent.press(screen.getByTestId('event-stack-item'));
  expect(rules.showPeek).toHaveBeenLastCalledWith(expect.objectContaining({ iid: '', name: 'Bolt', ability: top.text }));
});

describe('a trigger', () => {
  const drain = [{ kind: 'lose_life', who: 'target_opponent', amount: 1 }, { kind: 'gain_life', who: 'you', amount: 1 }];
  function dying(where: 'graveyard' | 'hand') {
    const g = new LiveTable(CARDS, [['Bear'], ['Reaper']], { Reaper: { name: 'Reaper', faces: [{ name: 'Reaper', abilities: [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another' } }, effects: drain }] }] } as never });
    g.put(0, 'Bear').put(1, 'Reaper');
    g.act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    const reaper = g.field('Reaper', 1)[0];
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [bear], to: where });
    const item = { id: 'r1', kind: 'triggered', controller: 1, source: { iid: reaper, oracleId: null, name: 'Reaper' }, ability: { face: 0, index: 0 }, effects: drain, targets: { t0: [{ seat: 0 }] }, text: 'Reaper (trigger)', origin: 'engine', edited: false, context: { iid: bear } } as unknown as StackItem;
    return { g, rules: controls(g, { stack: { ...g.snap.stack, items: [item], priority: 0 }, pending: undefined }) };
  }

  it('says what set it off and what it does to you, with your life before and after', () => {
    const { g, rules } = dying('graveyard');
    expect(tableEvent(g.t, rules)).toMatchObject({ kind: 'stack', tone: 'act', title: 'Reaper', detail: 'Bear died, so you lose 1 life (40 → 39)' });
  });

  it('its text without what set it off, when the comma is surely the end of that', () => {
    expect(withoutWhen('Whenever Reaper attacks, draw a card.', 'Reaper')).toBe('Draw a card.');
    expect(withoutWhen('When Ana, Queen of Ink enters, draw a card.', 'Ana, Queen of Ink')).toBe('Draw a card.');
    for (const whole of ['Whenever an artifact, creature, or land enters, draw a card.', 'At the beginning of your upkeep, if you have no cards in hand, draw a card.', '{T}: Draw a card, then discard a card.']) expect(withoutWhen(whole, 'Reaper')).toBe(whole);
  });

  it('a card that is in a hand by now is not named', () => {
    const { g, rules } = dying('hand');
    expect(tableEvent(g.t, rules)!.detail).toBe('you lose 1 life (40 → 39)');
  });
});

/** Ana attacks you with these. */
function attack(...names: string[]) {
  const g = new LiveTable(CARDS, [['Bear'], names]);
  for (const n of names) g.put(1, n);
  g.put(0, 'Bear');
  g.act({ kind: 'start' });
  const iids = names.map((n) => g.field(n, 1)[0]);
  const combat = { attackingSeat: 1, attackers: iids.map((iid) => ({ iid, defender: 0, blocked: false, blockedBy: [] })), blockers: {}, damageSteps: 0, struckFirst: [], dealt: [] };
  const rulesState = { ...g.snap, pending: undefined, stack: { ...g.snap.stack, priority: 0 }, overlay: { ...g.snap.overlay, combat } };
  g.t = { ...g.t, activeSeat: 1, step: 'declare_attackers', rules: rulesState } as unknown as TableState;
  return { g, iids, rules: controls(g) };
}

it('an attack on you: red, who and how much; a tap reads the attacker', () => {
  const { g, iids, rules } = attack('Bear', 'Secret');
  const f = fns();
  render(line(g, rules, [], f));
  expect(screen.getByText('Ana attacks you')).toBeTruthy();
  expect(tableEvent(g.t, rules)!.detail).toBe('6 damage · Bear, Secret');
  expect(tableEvent(g.t, rules)!.tone).toBe('attack');
  // Each name opens its own card; with a single attacker the whole line does.
  fireEvent.press(screen.getByLabelText('Tap to see Secret'));
  expect(f.onCard).toHaveBeenLastCalledWith(iids[1]);
  const one = attack('Bear');
  screen.rerender(line(one.g, one.rules, [], f));
  fireEvent.press(screen.getByTestId('event-attack'));
  expect(f.onCard).toHaveBeenLastCalledWith(one.iids[0]);
});

it("a face-down attacker is never named, nor drawn, to the player it attacks", () => {
  const { g, iids, rules } = attack('Secret');
  g.t = { ...g.t, cards: { ...g.t.cards, [iids[0]]: { ...g.t.cards[iids[0]], faceDown: true } }, defs: { ...g.t.defs } };
  // As the phone gets it: the real card is hidden in its view of the game (game/view.ts).
  const { viewFor } = require('@/game/view');
  const seen = { ...g, t: viewFor(g.t, 0) } as LiveTable;
  render(line(seen, { ...rules, snap: { ...rules.snap } } as RulesControls));
  expect(screen.getByText('Ana attacks you')).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toContain('Secret');
});

describe('what just left the stack', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('"Resolved" for a moment, on its own time even when the table changes again meanwhile (UX-10)', () => {
    const g = bolt();
    render(line(g));
    g.act({ kind: 'pass', seat: 0 });
    screen.rerender(line(g));
    expect(screen.getByText('Resolved')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(600); });
    screen.rerender(line(g, controls(g, { stack: { ...g.snap.stack, items: [...g.snap.stack.items], history: [...g.snap.stack.history] } })));
    expect(screen.getByText('Resolved')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(900); });
    expect(screen.queryByText('Resolved')).toBeNull();
  });

  it('a spell that was countered is the news, not that the counterspell resolved (UX-09)', () => {
    const g = bolt();
    const spell = g.snap.stack.items[0];
    const counter = { ...spell, id: 'counter', text: 'Nope', source: { ...spell.source, iid: 'x', name: 'Nope' } };
    const at = (items: unknown[], history: unknown[]) => controls(g, { stack: { ...g.snap.stack, items, history } as never });
    render(line(g, at([spell, counter], [])));
    screen.rerender(line(g, at([], [{ item: spell, outcome: 'countered' }, { item: counter, outcome: 'resolved' }])));
    expect(screen.getByLabelText(/^Bolt\. .*ountered/)).toBeTruthy();
  });

  it("the others' plays one after the other; the last stays the news of that turn, and waits while something matters more", () => {
    const g = new LiveTable(CARDS, [['Heal'], ['Forest']]);
    g.t = { ...g.t, activeSeat: 1 };
    g.act({ kind: 'start' });
    const quiet = controls(g, { pending: undefined, stack: { ...g.snap.stack, items: [], priority: 1 } });
    const two: Play[] = [{ id: 'a', iid: null, caption: 'Ana played Forest' }, { id: 'b', iid: null, caption: 'Ana played a face-down card' }];
    const f = fns();
    render(line(g, quiet, two, f));
    expect(screen.getByText('Ana played Forest')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(1500); });
    expect(f.onPlayDone).toHaveBeenLastCalledWith('a');
    screen.rerender(line(g, quiet, [two[1]], f));
    act(() => { jest.advanceTimersByTime(2600); });
    expect(f.onPlayDone).toHaveBeenLastCalledWith('b');
    screen.rerender(line(g, quiet, [], f));
    expect(screen.getByText('Ana played a face-down card')).toBeTruthy();
    // Behind an attack a play keeps its place in the queue.
    const { g: h, rules } = attack('Bear');
    const f2 = fns();
    screen.unmount();
    render(line(h, rules, [two[0]], f2));
    act(() => { jest.advanceTimersByTime(5000); });
    expect(f2.onPlayDone).not.toHaveBeenCalled();
  });
});

it('nothing going on: a table keeps the line and its place; alone at the table there is none', () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
  const free = controls(g, { pending: undefined, stack: { ...g.snap.stack, items: [], priority: 0 } });
  expect(tableEvent(g.t, free, { steady: true })).toMatchObject({ kind: 'turn', tone: 'calm', title: 'Your turn' });
  expect(tableEvent(g.t, free)).toBeNull();
  // Ana has priority in it: the line says whom the table waits for.
  const anas = { ...g.t, rules: { ...g.snap, pending: undefined, stack: { ...g.snap.stack, items: [], priority: 1 } } } as unknown as TableState;
  expect(tableEvent(anas, controls(g, { pending: undefined, stack: { ...g.snap.stack, items: [], priority: 1 } }), { steady: true })!.detail).toBe('waiting for Ana');
  const solo = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
  expect(tableEvent(solo.t, controls(solo), { steady: true })).toBeNull();
});

it('while another player is asked something, the line says who is choosing and what', () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
  const asked = { ...g.snap, pending: { kind: 'resolve', seat: 1, text: 'Sacrifice a creature' }, stack: { ...g.snap.stack, items: [], priority: null } } as never;
  const t = { ...g.t, rules: asked } as TableState;
  expect(tableEvent(t, controls(g, asked), { steady: true })!.detail).toBe('Ana is choosing: “Sacrifice a creature”');
  expect(tableEvent(t, controls(g, asked), { steady: true, play: { id: 'a', iid: null, caption: 'Ana played Forest' } })!.detail).toContain('Ana is choosing');
  // A short screen, where the line comes and goes, shows it for this; the turn label leaves it to the line.
  expect(tableEvent(t, controls(g, asked))!.detail).toContain('Ana is choosing');
  const label = render(<TurnLabel state={t} noActing />);
  expect(screen.queryByText(/is choosing/)).toBeNull();
  label.unmount();
  // Over a spell on the stack too: that is what the table waits for.
  const b = bolt();
  const during = { ...b.snap, pending: { kind: 'resolve', seat: 1, itemId: b.snap.stack.items[0].id, text: 'Sacrifice a creature' } } as never;
  expect(tableEvent({ ...b.t, rules: during }, controls(b, during))!.detail).toContain('Ana is choosing: “Sacrifice a creature”');
});

it('an attack that would kill you says so', () => {
  const { g, rules } = attack('Bear');
  const low = { ...g.t, players: g.t.players.map((p, i) => (i === 0 ? { ...p, life: 1 } : p)) };
  expect(tableEvent(low, rules)).toMatchObject({ kind: 'attack', tone: 'attack', detail: expect.stringMatching(/· 2 damage · lethal$/) });
});

it('its words exist in English and Spanish, with the same values', () => {
  const vars = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => [k, (v.match(/\{\{\w+\}\}/g) ?? []).sort()]).sort();
  expect(vars((es as any).table.event)).toEqual(vars((en as any).table.event));
});
