/**
 * While blockers are chosen on the table (Gabo, 2026-12-27, docs/design/combat step 2), against the real engine: what is
 * coming, what gets through with the blocks picked so far, what menace still needs before confirm, and a block the
 * rules refuse said in a word at the tap.
 */
import { act, render, renderHook, screen } from '@testing-library/react-native';
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { blockCount, blockWhyNot } from '@/components/table/blockCount';
import { CombatPickBar } from '@/components/table/CombatPickBar';
import { useCombatPick } from '@/components/table/useCombatPick';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const creature = (text = '', pt: [string, string] = ['2', '2']): CardSpec => ['Creature — Bear', text, pt];
const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Oak: creature(), Elm: creature(), Ash: creature('', ['3', '3']), Sneak: creature('Menace', ['5', '4']), Bird: creature('Flying', ['4', '4']) };

/** Ana attacks Gabo with these; Gabo (Oak and Elm, 2/2 each) is asked to block. */
function attacked(theirs: string[]) {
  const g = new LiveTable(CARDS, [['Oak', 'Elm'], theirs]).put(0, 'Oak', 'Elm').put(1, ...theirs);
  g.act({ kind: 'start' }).act({ kind: 'advance', seat: 0, until: 'next_turn' });
  for (let i = 0; i < 40 && !(g.t.activeSeat === 1 && g.snap.pending); i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
  g.act({ kind: 'answer', seat: 1, answer: theirs.flatMap((n) => g.field(n, 1)) });
  for (let i = 0; i < 10 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  return g;
}
const one = (g: LiveTable, name: string, seat = 0) => g.field(name, seat)[0];
const count = (g: LiveTable, pairs: [string, string[]][]) => blockCount(g.t, g.snap.overlay, g.behaviourOf, new Map(pairs));

it('counts what is coming and what gets through as blocks are picked', () => {
  const g = attacked(['Ash', 'Bird']);
  const life = g.t.players[0].life;
  expect(count(g, [])).toMatchObject({ coming: 7, through: 7, lifeBefore: life, life: life - 7, needs: [] });
  expect(count(g, [[one(g, 'Oak'), [one(g, 'Ash', 1)]]])).toMatchObject({ coming: 7, through: 4, life: life - 4, needs: [] });
  // Two on the same attacker change nothing more.
  expect(count(g, [[one(g, 'Oak'), [one(g, 'Ash', 1)]], [one(g, 'Elm'), [one(g, 'Ash', 1)]]])).toMatchObject({ through: 4 });
});

it('menace: one blocker is not a block yet, and it says what is needed before confirm', () => {
  const g = attacked(['Sneak', 'Ash']);
  const sneak = one(g, 'Sneak', 1);
  const single = count(g, [[one(g, 'Oak'), [sneak]]])!;
  expect(single.needs).toEqual(['Sneak needs 2 blockers']);
  expect(single.through).toBe(8);
  const both = count(g, [[one(g, 'Oak'), [sneak]], [one(g, 'Elm'), [sneak]]])!;
  expect(both).toMatchObject({ needs: [], through: 3 });
});

it('a block the rules refuse is said in a word', () => {
  const g = attacked(['Ash', 'Bird']);
  expect(blockWhyNot(g.t, g.snap.overlay, g.behaviourOf, one(g, 'Oak'), one(g, 'Bird', 1))).toBe('Flying');
  expect(blockWhyNot(g.t, g.snap.overlay, g.behaviourOf, one(g, 'Oak'), one(g, 'Ash', 1))).toBeNull();
});

it('a line drawn from your creature to an attacker blocks it; to one it cannot block, the word says why', () => {
  const g = attacked(['Ash', 'Bird']);
  const build = () => ({ snap: g.snap, catalog: { behaviourOf: g.behaviourOf }, promptHidden: false, showPrompt: () => {}, act: (a: Parameters<LiveTable['act']>[0]) => { g.act(a); return true; } }) as unknown as RulesControls;
  const h = renderHook(({ state, r }: { state: LiveTable['t']; r: RulesControls }) => useCombatPick(state, r, { current: true }), { initialProps: { state: g.t, r: build() } });
  act(() => { h.result.current.dropAt(one(g, 'Elm'), null, [one(g, 'Ash', 1)]); });
  expect([...h.result.current.pairs]).toEqual([[one(g, 'Elm'), [one(g, 'Ash', 1)]]]);
  act(() => { h.result.current.dropAt(one(g, 'Oak'), null, [one(g, 'Bird', 1)]); });
  // (Said at the attacker, not in the line above the buttons.)
  expect(h.result.current.refused).toEqual({ at: one(g, 'Bird', 1), text: 'Flying' });
  expect(h.result.current.why).toBeNull();
  expect(h.result.current.pairs.size).toBe(1);
});

it('on the phone: the bar keeps the count, a tap on the flyer says "Flying", menace shows before confirm', () => {
  const g = attacked(['Sneak', 'Bird']);
  const build = () => ({ snap: g.snap, catalog: { behaviourOf: g.behaviourOf }, promptHidden: false, showPrompt: () => {}, act: (a: Parameters<LiveTable['act']>[0]) => { g.act(a); return true; } }) as unknown as RulesControls;
  const h = renderHook(({ state, r }: { state: LiveTable['t']; r: RulesControls }) => useCombatPick(state, r), { initialProps: { state: g.t, r: build() } });
  const tap = (id: string) => { let took = false; act(() => { took = h.result.current.tap(id); }); return took; };
  const bar = () => render(<CombatPickBar pick={h.result.current} state={g.t} />);
  expect(h.result.current.count).toMatchObject({ coming: 9, through: 9 });

  tap(one(g, 'Oak'));
  // The Bird flies: refused at the tap, in a word; the same tap again is "read the card".
  expect(tap(one(g, 'Bird', 1))).toBe(true);
  expect(h.result.current.why).toBe('Flying');
  expect(tap(one(g, 'Bird', 1))).toBe(false);

  tap(one(g, 'Sneak', 1));
  expect(h.result.current.count).toMatchObject({ through: 9, needs: ['Sneak needs 2 blockers'] });
  let view = bar();
  expect(screen.getByTestId('pick-needs').props.children).toBe('Sneak needs 2 blockers');
  view.unmount();

  tap(one(g, 'Elm'));
  tap(one(g, 'Sneak', 1));
  expect(h.result.current.count).toMatchObject({ through: 4, needs: [] });
  view = bar();
  expect(screen.queryByTestId('pick-needs')).toBeNull();
  expect(screen.getByText('9 coming · 4 gets through')).toBeTruthy();
  expect(screen.getByTestId('pick-count')).toHaveTextContent(/you'd be at \d+/);
  view.unmount();
});

describe('the lane: lines drawn to block', () => {
  const lane = (theirs: string[]) => {
    const g = attacked(theirs);
    let last = g.snap, r: RulesControls | null = null;
    const now = () => { if (!r || last !== g.snap) { last = g.snap; r = { snap: g.snap, catalog: { behaviourOf: g.behaviourOf }, promptHidden: false, showPrompt: () => {}, act: (a: Parameters<LiveTable['act']>[0]) => { g.act(a); return true; } } as unknown as RulesControls; } return r; };
    const h = renderHook(() => useCombatPick(g.t, now(), { current: true }));
    const drop = (who: string, from: string | null, to: string | null) => act(() => { h.result.current.dropAt(one(g, who), from && one(g, from, 1), to ? [one(g, to, 1)] : null); });
    const at = () => Object.fromEntries([...h.result.current.pairs].map(([b, a]) => [g.t.defs[g.t.cards[b].defId].name, a.map((x) => g.t.defs[g.t.cards[x].defId].name)]));
    return { g, h, drop, at };
  };

  it('two lines to one attacker with menace: it blocks, one alone is said to need another', () => {
    const { h, drop, at } = lane(['Sneak', 'Ash']);
    drop('Oak', null, 'Sneak');
    expect(h.result.current.count?.needs).toEqual(['Sneak needs 2 blockers']);
    drop('Elm', null, 'Sneak');
    expect(at()).toEqual({ Oak: ['Sneak'], Elm: ['Sneak'] });
    expect(h.result.current.count?.needs).toEqual([]);
    // From the lane to another attacker it moves; to your own side it comes home.
    drop('Elm', 'Sneak', 'Ash');
    expect(at()).toEqual({ Oak: ['Sneak'], Elm: ['Ash'] });
    drop('Elm', 'Ash', null);
    expect(at()).toEqual({ Oak: ['Sneak'] });
  });

  it('from the lane to one it may not block: the word there, and it goes home', () => {
    const { g, h, drop, at } = lane(['Ash', 'Bird']);
    drop('Oak', null, 'Ash');
    drop('Oak', 'Ash', 'Bird');
    expect(h.result.current.refused).toEqual({ at: one(g, 'Bird', 1), text: 'Flying' });
    expect(at()).toEqual({});
  });

  it('by taps: a tap chooses it, a tap on the attacker sends it, a tap on it brings it home', () => {
    const { g, h, at } = lane(['Ash', 'Bird']);
    act(() => { h.result.current.tap(one(g, 'Oak')); });
    expect(h.result.current.blocker).toBe(one(g, 'Oak'));
    act(() => { h.result.current.tap(one(g, 'Ash', 1)); });
    expect(at()).toEqual({ Oak: ['Ash'] });
    act(() => { h.result.current.laneTap(one(g, 'Oak'), one(g, 'Ash', 1)); });
    expect(at()).toEqual({});
  });

  it('what the lane shows is what the engine is told', () => {
    const { g, h, drop } = lane(['Sneak', 'Ash']);
    const life = g.t.players[0].life, oak = one(g, 'Oak');
    drop('Oak', null, 'Ash');
    act(() => { h.result.current.confirm(); });
    // (The engine's follow-up, "Oak blocks which attacker?", is answered from the line drawn; nobody can respond, so the combat is played out.)
    for (let i = 0; i < 8 && g.snap.overlay.combat; i++) act(() => { h.rerender({}); });
    // Oak stood in front of Ash (3/3) and fell; Sneak's 5 went through.
    expect(g.snap.overlay.combat ?? null).toBeNull();
    expect(g.t.players[0].life).toBe(life - 5);
    expect(g.t.players[0].zones.graveyard).toContain(oak);
  });
});
