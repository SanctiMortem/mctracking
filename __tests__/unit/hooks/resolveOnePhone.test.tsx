jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * The phone's side of "Resolve one" (Scion of the Ur-Dragon activated twice, Gabo 2026-12-22):
 *   - with two or more items on the stack at a table with the auto-pass, the big button resolves the top item
 *     only (`pass` with `one`) and the small one, "All N", lets the whole stack go (a plain pass);
 *   - with one item it stays a plain Pass / Resolve, and End turn is back;
 *   - the stack card lists what waits under the top item, numbered, with whose it is;
 *   - after the first activation made Scion a copy of a Dragon, the second item still reads as Scion's
 *     ability (its search), not the Dragon's ability with the same number.
 * Scion's council record by name; the Dragons are made up.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { EventLine } from '@/components/table/EventLine';
import type { TableState } from '@/game';
import { StackSheet, TurnButtons, resolveOneByOne } from '@/components/table/RulesPanel';
import { apply } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable, type CardSpec } from '../rules/liveTable';
import { def, game } from './countedManaTable';

const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
const NAME = 'Scion of the Ur-Dragon';
const record = Object.values(RECORDS).find((r) => r.name === NAME)!;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  [NAME]: ['Legendary Creature — Dragon Avatar', '', ['4', '4']],
  'Ember Wyrm': ['Creature — Dragon', 'Flying\n{R}: Ember Wyrm gets +1/+0 until end of turn.', ['5', '5']],
  'Rot Wyrm': ['Creature — Dragon', 'Flying, infect', ['4', '4']],
};
const controls = (g: LiveTable, act = jest.fn()) => ({ snap: g.snap, act, catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), abilitiesOf: () => [], showPeek: jest.fn() } as unknown as RulesControls);

/** The line above the buttons, on its own. */
const Line = ({ state, rules }: { state: TableState; rules: RulesControls }) => <EventLine state={state} rules={rules} plays={[]} onPlayDone={() => {}} onStack={() => {}} onLog={() => {}} onCard={() => {}} onCombat={() => {}} />;

function twoActivations() {
  const g = new LiveTable(CARDS, [[NAME, 'Ember Wyrm', 'Rot Wyrm'], []], { [NAME]: { name: NAME, faces: record.faces } as CardBehaviour });
  g.put(0, NAME);
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand('Ember Wyrm'), g.hand('Rot Wyrm')], to: 'library', where: 'top' });
  g.start = g.t;
  g.act({ kind: 'start', flow: 'auto' });
  const scion = g.field(NAME)[0];
  const index = g.behaviourOf(g.t.cards[scion].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
  g.act({ kind: 'activate', seat: 0, iid: scion, index, pay: { self: true } });
  g.act({ kind: 'activate', seat: 0, iid: scion, index, pay: { self: true } });
  return { g, scion };
}

it('two of my items on the stack: the big button resolves the top one only, "All 2" lets the stack go', () => {
  const { g } = twoActivations();
  expect(resolveOneByOne(g.t, g.snap)).toBe(true);
  const act = jest.fn();
  render(<TurnButtons state={g.t} rules={controls(g, act)} />);
  fireEvent.press(screen.getByLabelText('Resolve the top item only: you get priority again before the next one'));
  expect(act).toHaveBeenLastCalledWith({ kind: 'pass', seat: 0, one: true });
  expect(screen.getByText('All 2')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Resolve all 2: pass until the stack is empty or something stops you'));
  expect(act).toHaveBeenLastCalledWith({ kind: 'pass', seat: 0 });
  // The big button's words are still the short one.
  expect(screen.getByText('Resolve')).toBeTruthy();
});

it('the engine then stops after the first resolution with the second still there; one item left is a plain Resolve with End turn greyed', () => {
  const { g } = twoActivations();
  g.act({ kind: 'pass', seat: 0, one: true });
  const q = g.question as { among: string[] };
  g.act({ kind: 'answer', seat: 0, answer: [q.among.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Ember Wyrm')!] });
  expect(g.snap.stack.items).toHaveLength(1);
  expect(g.snap.stack.priority).toBe(0);
  expect(resolveOneByOne(g.t, g.snap)).toBe(false);
  const act = jest.fn();
  render(<TurnButtons state={g.t} rules={controls(g, act)} />);
  expect(screen.queryByText('All 1')).toBeNull();
  expect(screen.getByLabelText('End turn').props.accessibilityState?.disabled).toBe(true);
  fireEvent.press(screen.getByText('Resolve'));
  expect(act).toHaveBeenLastCalledWith({ kind: 'pass', seat: 0 });
});

it('no Resolve one while someone else has priority, while a question waits, or solo', () => {
  const { g } = twoActivations();
  expect(resolveOneByOne(g.t, { ...g.snap, stack: { ...g.snap.stack, priority: 1 } })).toBe(false);
  g.act({ kind: 'pass', seat: 0, one: true });
  expect(g.snap.pending).toBeTruthy();
  expect(resolveOneByOne(g.t, g.snap)).toBe(false);
  const solo = { ...g.t, players: g.t.players.slice(0, 1) };
  expect(resolveOneByOne(solo, { ...g.snap, pending: undefined, stack: { ...g.snap.stack, priority: 0 } })).toBe(false);
});

it('two things on the stack: the line says how many and opens the list with both', () => {
  const { g } = twoActivations();
  render(<Line state={g.t} rules={controls(g)} />);
  expect(screen.getByText('Stack 2 ›')).toBeTruthy();
  expect(screen.queryByTestId('event-log')).toBeNull();
  render(<StackSheet visible state={g.t} rules={controls(g)} onClose={() => {}} />);
  expect(screen.getAllByLabelText(/: show the card$/)).toHaveLength(2);
});

it("after the first copy resolved, the second item still reads as Scion's ability (its search), not the Dragon's pump", async () => {
  const SCION = def(NAME, 'Legendary Creature — Dragon Avatar', '', ['4', '4'], '{W}{U}{B}{R}{G}');
  const EMBER = def('Ember Wyrm', 'Creature — Dragon', 'Flying\n{R}: Ember Wyrm gets +1/+0 until end of turn.', ['5', '5'], '{4}{R}{R}');
  const t = await game([SCION, EMBER]);
  const [scion] = t.onto(NAME);
  const own = t.r().abilitiesOf(scion).find((a) => a.kind === 'activated')!;
  act(() => { t.r().act({ kind: 'activate', seat: 0, iid: scion, index: own.index, face: own.face, pay: { self: true } }); });
  act(() => { t.r().act({ kind: 'activate', seat: 0, iid: scion, index: own.index, face: own.face, pay: { self: true } }); });
  act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  const q = t.r().snap.private['0']?.question as { among: string[] };
  const s = t.g().state;
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [q.among.find((i) => s.defs[s.cards[i].defId].name === 'Ember Wyrm')!] }); });
  const state = t.g().state;
  expect(state.defs[state.cards[scion].copyOf!].name).toBe('Ember Wyrm');
  expect(t.r().snap.stack.items).toHaveLength(1);
  render(<Line state={state} rules={t.r()} />);
  expect(screen.queryByText(/Ember Wyrm gets \+1\/\+0/)).toBeNull();
  // (Alone on the stack and yours, it comes up only if it is still there in a moment.)
  expect(await screen.findByText(/Dragon/i, { exact: false })).toBeTruthy();
  // The menu itself offers the copied Dragon's ability now (707.2).
  expect(t.r().abilitiesOf(scion).filter((a) => a.kind === 'activated')[0].label).toMatch(/^\{R\}: Ember Wyrm/);
});

it('on the phone: both activations paid on the pay sheet by tapping Forests (mana abilities while paying, 601.2g), both on the stack', async () => {
  const SCION = def(NAME, 'Legendary Creature — Dragon Avatar', '', ['4', '4'], '{W}{U}{B}{R}{G}');
  const t = await game([SCION]);
  const [scion, ...forests] = t.onto(NAME, 'Forest', 'Forest', 'Forest', 'Forest');
  const own = t.r().abilitiesOf(scion).find((a) => a.kind === 'activated')!;
  for (let k = 1; k <= 2; k++) {
    act(() => { t.r().castOrActivate({ kind: 'activate', iid: scion, index: own.index, face: own.face }); });
    const ask = t.r().payAsk!;
    expect(ask.total).toBe(2);
    expect(ask.suggested).toHaveLength(2);
    act(() => { t.r().pay(ask, { sources: ask.suggested! }); });
    expect(t.r().snap.stack.items).toHaveLength(k);
    expect(forests.filter((f) => t.g().state.cards[f].tapped)).toHaveLength(2 * k);
  }
  // 117.3c: still his priority with both on the stack.
  expect(t.r().snap.stack.priority).toBe(0);
});
