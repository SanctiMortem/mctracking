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

it('stopped, and told why: the reason is there whole; what gives way is the step, then who cast it, then the target', () => {
  const g = bolt(), said = (why: string, fits?: (s: string) => boolean) => tableEvent(g.t, controls(g), { why, fits })!.detail;
  const why = 'Stopped for you: it targets you', upTo = (n: number) => (s: string) => s.length <= n;
  expect(said(why)).toBe(`Ana casts it → you · respond or pass · ${why}`);
  expect(said(why, upTo(58))).toBe(`→ you · respond or pass · ${why}`);
  expect(said(why, upTo(50))).toBe(`respond or pass · ${why}`);
  expect(said(why, upTo(40))).toBe(why);
  expect(said(why, upTo(15))).toBe('It targets you');
});

it("another player's spell: its name, who cast it at whom, what you can do; a tap shows the card, the button the stack", () => {
  const g = bolt();
  const rules = controls(g);
  const f = fns();
  render(line(g, rules, [], f));
  const violet = border();
  expect(screen.getByLabelText("Bolt. Ana casts it → you · in Ana's main 1: respond or pass. Show the card.")).toBeTruthy();
  fireEvent.press(screen.getByTestId('event-stack-item'));
  expect(rules.showPeek).toHaveBeenCalledWith(expect.objectContaining({ name: 'Bolt', caption: 'Bolt (Ana) → you' }));
  fireEvent.press(screen.getByTestId('event-stack'));
  expect(f.onStack).toHaveBeenCalled();
  expect(screen.queryByTestId('event-log')).toBeNull();
  // "Pass this turn" answers by itself: nothing waits for you, so it is grey and asks nothing.
  screen.rerender(line(g, rules, [], f, true));
  expect(border()).not.toBe(violet);
  expect(screen.queryByText(/respond or pass/)).toBeNull();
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
    expect(tableEvent(g.t, rules)).toMatchObject({ kind: 'stack', tone: 'act', title: 'Reaper', detail: 'Bear died, so you lose 1 life (40 → 39) · in your main 1: respond or pass' });
  });

  it('its text without what set it off, when the comma is surely the end of that', () => {
    expect(withoutWhen('Whenever Reaper attacks, draw a card.', 'Reaper')).toBe('Draw a card.');
    expect(withoutWhen('When Ana, Queen of Ink enters, draw a card.', 'Ana, Queen of Ink')).toBe('Draw a card.');
    for (const whole of ['Whenever an artifact, creature, or land enters, draw a card.', 'At the beginning of your upkeep, if you have no cards in hand, draw a card.', '{T}: Draw a card, then discard a card.']) expect(withoutWhen(whole, 'Reaper')).toBe(whole);
  });

  it('a card that is in a hand by now is not named', () => {
    const { g, rules } = dying('hand');
    expect(tableEvent(g.t, rules)!.detail).toBe('you lose 1 life (40 → 39) · in your main 1: respond or pass');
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
  expect(tableEvent(g.t, rules)!.detail).toBe('Last moment to act before blocks, or pass. · 6 damage · Bear, Secret');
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
    // Its 1.3 seconds, a breath, and the slide out.
    for (const ms of [800, 800, 300]) act(() => { jest.advanceTimersByTime(ms); });
    expect(screen.queryByText('Resolved')).toBeNull();
  });

  it('your own spell resolving is no news: the table shows it', () => {
    const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal'), pay: { self: true } });
    render(line(g));
    const top = g.snap.stack.items[0];
    screen.rerender(line(g, controls(g, { pending: undefined, stack: { ...g.snap.stack, priority: 0, items: [], history: [{ item: top, outcome: 'resolved', by: 'engine' }] } as never })));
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

  it("the others' plays one after the other, each for its moment: the last is not left standing; they wait while something matters more", () => {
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
    act(() => { jest.advanceTimersByTime(3600); });
    expect(f.onPlayDone).toHaveBeenLastCalledWith('b');
    screen.rerender(line(g, quiet, [], f));
    // A breath, so it doesn't blink before the next thing; then nothing, still Ana's turn.
    act(() => { jest.advanceTimersByTime(500); });
    expect(screen.getByText('Ana played a face-down card')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(300); });
    act(() => { jest.advanceTimersByTime(300); });
    expect(screen.queryByTestId('event-line')).toBeNull();
    // Behind an attack a play keeps its place in the queue.
    const { g: h, rules } = attack('Bear');
    const f2 = fns();
    screen.unmount();
    render(line(h, rules, [two[0]], f2));
    act(() => { jest.advanceTimersByTime(5000); });
    expect(f2.onPlayDone).not.toHaveBeenCalled();
  });
});

it('nothing going on: no line, on your turn or on theirs', () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
  const free = controls(g, { pending: undefined, stack: { ...g.snap.stack, items: [], priority: 0 } });
  expect(tableEvent(g.t, free)).toBeNull();
  const anas = { ...g.t, activeSeat: 1, rules: { ...g.snap, pending: undefined, stack: { ...g.snap.stack, items: [], priority: 1 } } } as unknown as TableState;
  expect(tableEvent(anas, controls(g, { pending: undefined, stack: { ...g.snap.stack, items: [], priority: 1 } }))).toBeNull();
  const { toJSON } = render(line({ ...g } as LiveTable, free));
  expect(toJSON()).toBeNull();
});

describe('when it comes and goes', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const wait = (ms: number) => { for (let left = ms; left > 0; left -= 100) act(() => { jest.advanceTimersByTime(100); }); };
  const recap = { from: 2, key: '2-2', title: 'What Ana did', detail: 'Cast Bolt · land: Forest', players: 1 };
  const mine = (over: Partial<TableState> = {}, stack: object = {}) => {
    const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
    const snap = { ...g.snap, pending: undefined, stack: { ...g.snap.stack, items: [], priority: 0, ...stack } };
    const t = { ...g.t, step: 'main1', ...over, rules: snap } as unknown as TableState;
    return { g, t, rules: controls(g, snap as never) };
  };

  it('what waits for you stays as long as it waits, and leaves no violet behind once answered', () => {
    const g = bolt();
    const rules = controls(g);
    const v = render(line(g, rules));
    const violet = border();
    wait(60000);
    expect(screen.getByText('Bolt')).toBeTruthy();
    expect(border()).toBe(violet);
    const empty = controls(g, { stack: { ...g.snap.stack, items: [], priority: 1 } });
    v.rerender(line(g, empty));
    wait(2300);
    expect(screen.queryByTestId('event-line')).toBeNull();
  });

  it('your own spell with nobody to answer it brings no line, unless it is still there in a moment', () => {
    const top = { ...bolt().snap.stack.items[0], controller: 0 };
    const { t, rules } = mine({}, { items: [top] });
    render(<EventLine state={t} rules={rules} plays={[]} {...fns()} />);
    wait(400);
    expect(screen.queryByTestId('event-line')).toBeNull();
    wait(200);
    expect(screen.getByTestId('event-stack-item')).toBeTruthy();
  });

  it('the recap is up as your turn begins, goes by itself and does not come back', () => {
    const { t, rules } = mine();
    const f = fns();
    const heights = jest.fn();
    render(<EventLine state={t} rules={rules} plays={[]} recap={recap} onHeight={heights} {...f} />);
    fireEvent(screen.getByTestId('event-line').parent!, 'layout', { nativeEvent: { layout: { height: 58 } } });
    fireEvent.press(screen.getByTestId('event-recap'));
    expect(f.onLog).toHaveBeenCalledWith(2);
    wait(8500);
    expect(screen.getByText('What Ana did')).toBeTruthy();
    wait(1800);
    expect(screen.queryByTestId('event-line')).toBeNull();
    // The table has its foot back.
    expect(heights).toHaveBeenLastCalledWith(0);
    screen.rerender(<EventLine state={{ ...t }} rules={rules} plays={[]} recap={{ ...recap }} onHeight={heights} {...f} />);
    expect(screen.queryByTestId('event-line')).toBeNull();
  });

  it('something over the recap costs it none of its time; playing a card or going past the main phase ends it', () => {
    const { g, t, rules } = mine();
    const at = (state: TableState, r = rules) => <EventLine state={state} rules={r} plays={[]} recap={recap} {...fns()} />;
    render(at(t));
    wait(1000);
    const over = mine({}, { items: [{ ...bolt().snap.stack.items[0], controller: 1 }] });
    screen.rerender(at(over.t, over.rules));
    expect(screen.queryByText('What Ana did')).toBeNull();
    wait(30000);
    screen.rerender(at(t));
    wait(6000);
    expect(screen.getByText('What Ana did')).toBeTruthy();
    const played = { ...t, players: t.players.map((p, i) => (i ? p : { ...p, zones: { ...p.zones, hand: p.zones.hand.slice(1) } })) };
    screen.rerender(at(played));
    wait(1200);
    expect(screen.queryByText('What Ana did')).toBeNull();
    screen.unmount();
    render(at({ ...t, step: 'main2' } as TableState));
    wait(1200);
    expect(screen.queryByText('What Ana did')).toBeNull();
    void g;
  });
});

it('while another player is asked something, the line says who is choosing and what', () => {
  const g = new LiveTable(CARDS, [['Heal'], ['Heal']]).act({ kind: 'start' });
  const asked = { ...g.snap, pending: { kind: 'resolve', seat: 1, text: 'Sacrifice a creature' }, stack: { ...g.snap.stack, items: [], priority: null } } as never;
  const t = { ...g.t, rules: asked } as TableState;
  expect(tableEvent(t, controls(g, asked))!.detail).toBe('Ana is choosing: “Sacrifice a creature”');
  expect(tableEvent(t, controls(g, asked), { play: { id: 'a', iid: null, caption: 'Ana played Forest' } })!.detail).toContain('Ana is choosing');
  // (The turn label leaves it to the line.)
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
  expect(tableEvent(low, rules)).toMatchObject({ kind: 'attack', tone: 'attack', detail: expect.stringMatching(/^Last moment to act before blocks, or pass\. · .*· 2 damage · lethal$/) });
});

it('its words exist in English and Spanish, with the same values', () => {
  const vars = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => [k, (v.match(/\{\{\w+\}\}/g) ?? []).sort()]).sort();
  expect(vars((es as any).table.event)).toEqual(vars((en as any).table.event));
});
