/**
 * Attackers and blockers picked on the table (useCombatPick), against the real engine: the taps become the declaration,
 * and the engine's follow-up questions (attack whom? how many at each? blocks which attacker?) are answered from them.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { apply, type CardDef } from '@/game';
import { CombatPickBar, PickButtons } from '@/components/table/CombatPickBar';
import { useCombatPick } from '@/components/table/useCombatPick';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const bear = (n: string, text = ''): Record<string, CardSpec> => ({ [n]: ['Creature — Bear', text, ['2', '2']] });
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''], ...bear('Ash'), ...bear('Birch'), ...bear('Cedar'), ...bear('Rager', 'Rager attacks each combat if able.'), ...bear('Oak'), ...bear('Pine'), ...bear('Sneak', 'Menace'),
};

/** The board's hook on a live table: every accepted action comes back as a new state, as in the app. */
function phone(g: LiveTable) {
  const sent: unknown[] = [];
  const rules = { promptHidden: false } as { promptHidden: boolean };
  const build = () => ({
    snap: g.snap, catalog: { behaviourOf: g.behaviourOf }, ...rules, showPrompt: (s: boolean) => { rules.promptHidden = !s; },
    act: (a: Parameters<LiveTable['act']>[0]) => { sent.push((a as { answer?: unknown }).answer); g.act(a); return true; },
  }) as unknown as RulesControls;
  const h = renderHook(({ state, r }: { state: LiveTable['t']; r: RulesControls }) => useCombatPick(state, r), { initialProps: { state: g.t, r: build() } });
  const sync = () => { for (let i = 0; i < 8; i++) act(() => h.rerender({ state: g.t, r: build() })); };
  return { h, sent, sync, rules, pick: () => h.result.current, tap: (id: string) => act(() => { h.result.current.tap(id); }), do: (f: () => void) => { act(f); sync(); } };
}
function table(mine: string[], others: string[][]) {
  const g = new LiveTable(CARDS, [mine, ...others]).put(0, ...mine);
  others.forEach((o, i) => g.put(i + 1, ...o));
  return g.act({ kind: 'start' });
}
const toAttack = (g: LiveTable, seat = 0) => { for (let i = 0; i < 30 && !(g.snap.pending?.kind === 'combat' && /attack/.test(g.snap.pending.text)); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? seat }); return g; };
const attackers = (g: LiveTable) => Object.fromEntries(((g.snap.overlay.combat ?? g.snap.overlay.lastCombat)?.attackers ?? []).map((a) => [g.t.defs[g.t.cards[a.iid].defId].name, a.defender]));

it('one opponent: tap, they step forward, the button counts; tapped again one stays home', () => {
  const g = toAttack(table(['Ash', 'Birch'], [[]]));
  const p = phone(g);
  expect(p.pick().active).toBe(true);
  const [ash] = g.field('Ash'); const [birch] = g.field('Birch');
  p.tap(ash); p.tap(birch);
  expect([...p.pick().forward]).toEqual([ash, birch]);
  p.tap(ash);
  expect([...p.pick().pairs.keys()]).toEqual([birch]);
  p.do(() => p.pick().confirm());
  expect(attackers(g)).toEqual({ Birch: 1 });
  expect(p.pick().active).toBe(false);
});

it("Don't attack sends nobody", () => {
  const g = toAttack(table(['Ash'], [[]]));
  const p = phone(g);
  p.do(() => p.pick().none());
  expect(p.sent[0]).toEqual([]);
  expect(g.snap.overlay.combat?.attackers ?? []).toHaveLength(0);
});

it('two opponents: all at the first by default; split by choosing a name, with no question left over', () => {
  const g = toAttack(table(['Ash', 'Birch', 'Cedar'], [[], []]));
  const p = phone(g);
  p.tap(g.field('Ash')[0]); p.tap(g.field('Cedar')[0]);
  act(() => p.pick().target('p2'));
  p.tap(g.field('Birch')[0]);
  p.tap(g.field('Cedar')[0]); // it was going at Ana: now at Cara
  p.do(() => p.pick().confirm());
  expect(attackers(g)).toEqual({ Ash: 1, Birch: 2, Cedar: 2 });
  expect(g.snap.pending?.seat === 0).toBe(false);
});

it('two opponents, all at the second: one tap on the name first', () => {
  const g = toAttack(table(['Ash', 'Birch'], [[], []]));
  const p = phone(g);
  act(() => p.pick().target('p2'));
  p.tap(g.field('Ash')[0]); p.tap(g.field('Birch')[0]);
  p.do(() => p.pick().confirm());
  expect(attackers(g)).toEqual({ Ash: 2, Birch: 2 });
});

it('a creature that must attack stands forward from the start, with why; left out, the refusal is said and the picks stay', () => {
  const g = toAttack(table(['Ash', 'Rager'], [[]]));
  const p = phone(g);
  const [ash] = g.field('Ash'); const [rager] = g.field('Rager');
  expect([...p.pick().pairs.keys()]).toEqual([rager]);
  render(<><CombatPickBar pick={p.pick()} state={g.t} /><PickButtons pick={p.pick()} /></>);
  expect(screen.getByTestId('pick-forced')).toBeTruthy();
  expect(screen.getByText('Attack with 1')).toBeTruthy();
  p.tap(rager); p.tap(ash);
  p.do(() => p.pick().confirm());
  expect(p.pick().ask?.problem).toMatch(/Rager/);
  expect([...p.pick().pairs.keys()].sort()).toEqual([ash, rager].sort());
  p.do(() => p.pick().confirm());
  expect(attackers(g)).toEqual({ Ash: 1, Rager: 1 });
});

it('a pile of tokens: each tap sends one more, "All" the rest, the stepper fewer, at the opponent chosen', () => {
  const g = table(['Ash'], [[], []]);
  const def: CardDef = { ...g.t.defs.Oak ?? g.t.defs.Ash, id: 'token:elf', name: 'Elf' };
  g.behaviours['token:elf'] = null;
  g.t = apply(g.t, { type: 'token_create', seat: 0, def, count: 4 } as never);
  // Not summoning sick by the time Gabo's next turn comes round.
  for (let i = 0; i < 60 && !(g.t.turn > 1 && g.t.activeSeat === 0 && g.t.step === 'main1'); i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
  toAttack(g);
  const p = phone(g);
  const elves = g.field('Elf');
  p.tap(elves[0]);
  expect(p.pick().pile).toMatchObject({ n: 1, of: 4 });
  p.tap(elves[0]);
  expect(p.pick().pile).toMatchObject({ n: 2, of: 4 });
  const bar = render(<CombatPickBar pick={p.pick()} state={g.t} />);
  act(() => { fireEvent.press(screen.getByTestId('pick-pile-all')); });
  bar.unmount();
  expect(p.pick().pile).toMatchObject({ n: 4, of: 4 });
  // All of them sent: one more tap keeps the pile home.
  p.tap(elves[0]);
  expect(p.pick().pairs.size).toBe(0);
  p.tap(elves[0]);
  act(() => p.pick().setPileCount(3));
  act(() => p.pick().target('p2'));
  p.tap(g.field('Ash')[0]);
  p.do(() => p.pick().confirm());
  const at = ((g.snap.overlay.combat ?? g.snap.overlay.lastCombat)?.attackers ?? []).map((a) => `${elves.includes(a.iid) ? 'Elf' : 'Ash'}${a.defender}`).sort();
  expect(at).toEqual(['Ash2', 'Elf1', 'Elf1', 'Elf1']);
});

it('blocks: tap your creature, then the attacker; nothing is asked twice', () => {
  const g = table(['Oak', 'Pine'], [['Ash', 'Birch']]);
  g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
  for (let i = 0; i < 40 && !(g.t.activeSeat === 1 && g.snap.pending); i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
  g.act({ kind: 'answer', seat: 1, answer: [g.field('Ash', 1)[0], g.field('Birch', 1)[0]] });
  for (let i = 0; i < 10 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  // (The attacker holds priority: nobody divides this damage, so it would be dealt at once.)
  g.act({ kind: 'hold', seat: 1, on: true });
  const p = phone(g);
  expect(p.pick().ask?.kind).toBe('block');
  const [oak] = g.field('Oak'); const [pine] = g.field('Pine'); const [birch] = g.field('Birch', 1); const [ash] = g.field('Ash', 1);
  p.tap(oak);
  expect([...p.pick().ring].sort()).toEqual([ash, birch].sort());
  // The attackers stand in the bar as small cards: a tap there is the same.
  render(<CombatPickBar pick={p.pick()} state={g.t} />);
  act(() => { fireEvent.press(screen.getByTestId(`pick-attacker-${birch}`)); });
  p.tap(pine); p.tap(ash);
  p.do(() => p.pick().confirm());
  expect(g.snap.overlay.combat?.blockers ?? {}).toMatchObject({ [oak]: [birch], [pine]: [ash] });
});

/** "Creatures can't attack you unless their controller pays {2} for each." on Ana's side. */
const TOLL = { name: 'Toll', oracleId: 'Toll', source: 'council', version: 1, schema: 1, faces: [{ name: 'Toll', abilities: [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{2}' }] } } }] }] };
it('a tax on attacking: the picks go through, and each cost is asked in its own sheet; yes is the player\'s word, no keeps that one home', () => {
  const g = new LiveTable({ ...CARDS, Toll: ['Enchantment', ''] }, [['Ash', 'Birch'], ['Toll']]).put(0, 'Ash', 'Birch').put(1, 'Toll');
  g.behaviours.Toll = TOLL as never;
  toAttack(g.act({ kind: 'start' }));
  const p = phone(g);
  p.tap(g.field('Ash')[0]); p.tap(g.field('Birch')[0]);
  p.do(() => p.pick().confirm());
  // Not answered from the taps: the sheet has it.
  expect(g.question).toMatchObject({ kind: 'pay', costs: '{2}' });
  expect([p.pick().active, p.pick().follows]).toEqual([false, false]);
  p.do(() => g.act({ kind: 'answer', seat: 0, answer: true }));
  expect(g.question).toMatchObject({ kind: 'pay', costs: '{2}' });
  p.do(() => g.act({ kind: 'answer', seat: 0, answer: false }));
  expect(attackers(g)).toEqual({ Ash: 1 });
});

it('the engine stuck: nothing is picked on the table, so the buttons to go on by hand are there; Try again brings the picks back', () => {
  const g = toAttack(table(['Ash'], [[]]));
  const rules = (stuck: string | null) => ({ snap: g.snap, catalog: { behaviourOf: g.behaviourOf }, promptHidden: false, stuck, showPrompt: jest.fn(), act: () => false }) as unknown as RulesControls;
  const h = renderHook(({ r }: { r: RulesControls }) => useCombatPick(g.t, r), { initialProps: { r: rules('stuck') } });
  expect([h.result.current.active, h.result.current.follows]).toEqual([false, false]);
  act(() => h.rerender({ r: rules(null) }));
  expect(h.result.current.active).toBe(true);
});

it('the list: the sheet takes the picks over, and gives them back', () => {
  const g = toAttack(table(['Ash', 'Birch'], [[]]));
  const p = phone(g);
  p.tap(g.field('Ash')[0]);
  render(<CombatPickBar pick={p.pick()} state={g.t} />);
  p.do(() => fireEvent.press(screen.getByTestId('pick-list')));
  expect(p.pick().active).toBe(false);
  p.rules.promptHidden = true;
  p.sync();
  expect(p.pick().active).toBe(true);
  expect([...p.pick().pairs.keys()]).toEqual([g.field('Ash')[0]]);
});
