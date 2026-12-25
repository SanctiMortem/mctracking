/**
 * The stack says what each phone needs to respond (council audit 2026-12-22): the chosen modes (A-02), how a
 * spell was cast (X, kicked, the alternative cost, where from), the card that gave an ability (A-18), and who
 * countered an item or why it fizzled, with a counterspell's target named (A-10). Made-up cards only.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { EventLine } from '@/components/table/EventLine';
import type { TableState } from '@/game';
import { StackSheet, targetWords } from '@/components/table/RulesPanel';
import { castChips, leftWords, stackInfo } from '@/components/table/stackInfo';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { StackItem } from '@/rules/stack/stack';
import { LiveTable } from '../rules/liveTable';

const CARDS = {
  Forest: ['Basic Land — Forest', ''] as [string, string],
  Choice: ['Sorcery', 'Choose one —\n• Draw a card.\n• You gain 3 life.'] as [string, string],
  Zap: ['Instant', 'Zap deals 3 damage to any target.'] as [string, string],
  Nope: ['Instant', 'Counter target spell.'] as [string, string],
  Pup: ['Creature — Dog', '', ['1', '1']] as [string, string, [string, string]],
};
const controls = (g: LiveTable, snap = g.snap) => ({ snap, act: jest.fn(), showPeek: jest.fn(), abilitiesOf: () => [], catalog: { behaviourOf: g.behaviourOf } } as unknown as RulesControls);

/** The line above the buttons, on its own. */
const Line = ({ state, rules }: { state: TableState; rules: RulesControls }) => <EventLine state={state} rules={rules} plays={[]} onPlayDone={() => {}} onStack={() => {}} onLog={() => {}} onCard={() => {}} onCombat={() => {}} />;

it('keeps the chosen mode on the stack item and every phone reads it in the card\'s words', async () => {
  const g = new LiveTable(CARDS, [['Choice'], []]);
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Choice'), modes: [1], pay: { self: true } });
  const item = g.snap.stack.items[0];
  expect(item.modes).toEqual([1]);
  // Seen from Ana's phone too: the snapshot is public.
  render(<Line state={g.t} rules={controls(g)} />);
  expect(await screen.findByText(/• You gain 3 life\./)).toBeTruthy();
  expect(screen.queryByText(/Draw a card/)).toBeNull();
});

it('how a spell was cast shows as chips: X, kicked, the alternative cost, where from, for free', () => {
  const base = { id: 's1', kind: 'spell', controller: 1, source: { iid: null, oracleId: null, name: 'Zap' }, ability: null, effects: [], targets: {}, text: 'Zap', origin: 'engine', edited: false } as StackItem;
  const chips = castChips({ ...base, cast: { x: 7, kicked: 2, alt: 'flashback', from: 'graveyard', free: true } });
  expect(chips.map((c) => c.text)).toEqual(['X=7', 'Kicked ×2', 'Flashback', 'Without paying its mana cost', 'from the graveyard']);
  // The X and kicker chips carry the Mana font's symbol.
  expect(chips.find((c) => c.key === 'x')?.glyph).toBeTruthy();
  expect(chips.find((c) => c.key === 'kicked')?.glyph).toBeTruthy();
  // Cast from the hand says nothing; fields an engine keeps on the item itself are read too.
  expect(castChips({ ...base, cast: { from: 'hand' } })).toEqual([]);
  expect(castChips({ ...base, x: 2, alt: 'dash' } as StackItem).map((c) => c.text)).toEqual(['X=2', 'Dash']);
});

it('the stack list shows the chips under the item and puts them in the card peek caption', () => {
  const g = new LiveTable(CARDS, [[], ['Zap']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Zap', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
  const top = g.snap.stack.items[0];
  const snap = { ...g.snap, stack: { ...g.snap.stack, items: [{ ...top, cast: { ...(top.cast ?? {}), kicked: 1, from: 'exile' as const } }] } };
  const rules = controls(g, snap);
  render(<StackSheet visible state={g.t} rules={rules} onClose={() => {}} />);
  expect(screen.getByTestId('stack-chip-kicked')).toBeTruthy();
  expect(screen.getByText('from exile')).toBeTruthy();
  fireEvent.press(screen.getByLabelText(`${top.text}: show the card`));
  expect(rules.showPeek).toHaveBeenLastCalledWith(expect.objectContaining({ caption: expect.stringContaining('Kicked · from exile') }));
});

it("a counterspell's target is the spell's name; the history and the stack card say who countered it, with what", () => {
  jest.useFakeTimers();
  const g = new LiveTable(CARDS, [['Nope'], ['Zap']]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Zap', 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
  const zap = g.snap.stack.items[0];
  g.act({ kind: 'pass', seat: 1 });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Nope'), targets: { t0: [{ stackId: zap.id }] }, pay: { self: true } });
  const nope = g.snap.stack.items[1];
  expect(targetWords(g.t, nope.targets)).toBe("→ Ana's Zap");
  const { rerender } = render(<Line state={g.t} rules={controls(g)} />);
  g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
  const h = g.snap.stack.history.find((x) => x.item.id === zap.id)!;
  expect(h.outcome).toBe('countered');
  expect(leftWords(g.t, h, 0)).toBe('countered by you with Nope');
  // From Ana's side of the table (her seat as the viewer): by Gabo, with Nope.
  expect(leftWords(g.t, h, 1)).toBe('countered by Gabo with Nope');
  rerender(<Line state={g.t} rules={controls(g)} />);
  render(<StackSheet visible state={g.t} rules={controls(g)} onClose={() => {}} />);
  expect(screen.getByTestId(`stack-history-${zap.id}`).props.children).toBe('Zap — countered by you with Nope');
  act(() => { jest.advanceTimersByTime(4000); });
  jest.useRealTimers();
});

it('a fizzled spell says why, in the history and on the stack card for a few seconds', () => {
  jest.useFakeTimers();
  const g = new LiveTable(CARDS, [['Zap', 'Pup'], []]);
  g.put(0, 'Pup');
  g.act({ kind: 'start' });
  const pup = g.field('Pup')[0];
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ iid: pup }] }, pay: { self: true } });
  const { rerender } = render(<Line state={g.t} rules={controls(g)} />);
  // The target leaves before Zap resolves.
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [pup], to: 'hand' }] });
  for (let k = 0; k < 4 && g.snap.stack.items.length; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  const h = g.snap.stack.history[g.snap.stack.history.length - 1];
  expect(h.outcome).toBe('fizzled');
  expect(leftWords(g.t, h)).toBe('fizzled: no legal targets (608.2b)');
  rerender(<Line state={g.t} rules={controls(g)} />);
  expect(screen.getByText(/Fizzled: no legal targets/)).toBeTruthy();
  act(() => { jest.advanceTimersByTime(2000); });
  expect(screen.getByText(/Fizzled: no legal targets/)).toBeTruthy();
  for (const ms of [2000, 800, 300]) act(() => { jest.advanceTimersByTime(ms); });
  expect(screen.queryByText(/Fizzled/)).toBeNull();
  jest.useRealTimers();
});

it('an ability another card gave shows its words and the card that gave it (A-18)', async () => {
  const g = new LiveTable(CARDS, [['Pup', 'Zap'], []]);
  g.put(0, 'Pup');
  g.act({ kind: 'start' });
  const pup = g.field('Pup')[0];
  const giver = g.hand('Zap');
  const given = { kind: 'triggered', event: { kind: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] };
  const item = { id: 's9', kind: 'triggered', controller: 0, source: { iid: pup, oracleId: null, name: 'Pup' }, ability: { face: 0, index: 0 }, effects: given.effects, targets: {}, text: 'Pup (trigger)', origin: 'engine', edited: false } as unknown as StackItem;
  const snap = { ...g.snap, overlay: { ...g.snap.overlay, effects: [...(g.snap.overlay.effects ?? []), { kind: 'grant', iid: pup, source: giver, abilities: [given], seq: 5, until: 'end_of_turn' }] }, stack: { ...g.snap.stack, items: [item] } } as unknown as RulesControls['snap'];
  const info = stackInfo(g.t, snap, g.behaviourOf, item);
  expect(info.grantedBy).toBe('Zap');
  expect(info.words).toMatch(/gain/i);
  render(<Line state={g.t} rules={controls(g, snap)} />);
  expect(await screen.findByLabelText(new RegExp('given by Zap'))).toBeTruthy();
});
