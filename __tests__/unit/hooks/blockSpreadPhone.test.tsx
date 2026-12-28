/**
 * A pile of identical creatures blocking several attackers, picked on the table (Gabo, 2026-12-25: "with 3 in the stack
 * you can block up to 3 attackers… how many to each"), against the real engine: the taps, the − n + by each attacker,
 * what is drawn on the cards, and the blocks the engine ends up with.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { apply, type CardDef } from '@/game';
import { BoardList } from '@/components/table/BoardList';
import { CombatPickBar, PickButtons } from '@/components/table/CombatPickBar';
import { spreadPile, type CombatAsk } from '@/components/table/combatPick';
import { draftAmounts, draftKeyOf, draftPicks, setDraftPicks } from '@/components/table/questionDraft';
import { DivideBody } from '@/components/table/RulesPanel';
import { useCombatPick } from '@/components/table/useCombatPick';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const creature = (text = ''): CardSpec => ['Creature — Bear', text, ['2', '2']];
const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Oak: creature(), Hydra: creature(), Ash: creature(), Birch: creature(), Cedar: creature(), Sneak: creature('Menace') };
const extra = (name: string) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'static', effect: { kind: 'extra_block', what: { quantifier: 'this' }, amount: 1 } }] }] }) as unknown as CardBehaviour;

const token = (g: LiveTable, seat: number, name: string, count: number, behaviour: CardBehaviour | null = null) => {
  const def: CardDef = { ...Object.values(g.t.defs).find((d) => d.name === (seat ? 'Ash' : 'Oak'))!, id: `token:${name}`, name };
  g.behaviours[def.id] = behaviour;
  g.t = apply(g.t, { type: 'token_create', seat, def, count } as never);
};
/** Ana attacks Gabo with all she has; Gabo's block question is open. `elves`: how many Elf tokens lie in his pile. */
function attacked(theirs: string[], o: { elves?: number; elf?: CardBehaviour; goblins?: number } = {}) {
  const g = new LiveTable(CARDS, [['Oak', 'Hydra'], ['Ash', ...theirs.filter((x) => x !== 'Ash')]], { Hydra: extra('Hydra') }).put(0, 'Oak', 'Hydra').put(1, ...theirs);
  if (o.elves) token(g, 0, 'Elf', o.elves, o.elf ?? null);
  if (o.goblins) token(g, 1, 'Goblin', o.goblins);
  g.act({ kind: 'start' }).act({ kind: 'advance', seat: 0, until: 'next_turn' });
  for (let i = 0; i < 40 && !(g.t.activeSeat === 1 && g.snap.pending); i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
  // (Ana holds: the blocks stand on the table for the test to read before damage.)
  g.act({ kind: 'hold', seat: 1, on: true, mode: 'all' });
  g.act({ kind: 'answer', seat: 1, answer: [...theirs, ...(o.goblins ? ['Goblin'] : [])].flatMap((n) => g.field(n, 1)) });
  for (let i = 0; i < 10 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  return g;
}
function phone(g: LiveTable) {
  const sent: unknown[] = [];
  const rules = { promptHidden: false };
  const build = () => ({
    snap: g.snap, catalog: { behaviourOf: g.behaviourOf }, ...rules, showPrompt: (s: boolean) => { rules.promptHidden = !s; },
    act: (a: Parameters<LiveTable['act']>[0]) => { sent.push((a as { answer?: unknown }).answer); g.act(a); return true; },
  }) as unknown as RulesControls;
  const h = renderHook(({ state, r }: { state: LiveTable['t']; r: RulesControls }) => useCombatPick(state, r), { initialProps: { state: g.t, r: build() } });
  const sync = () => { for (let i = 0; i < 8; i++) act(() => h.rerender({ state: g.t, r: build() })); };
  const bar = () => <><CombatPickBar pick={h.result.current} state={g.t} /><PickButtons pick={h.result.current} /></>;
  const p = {
    sent, sync, rules, bar, pick: () => h.result.current,
    tap: (id: string) => { let took = false; act(() => { took = h.result.current.tap(id); }); return took; },
    do: (f: () => void) => { act(f); sync(); },
    /** How many of the chosen pile are on each attacker, by name. */
    at: () => Object.fromEntries([...(h.result.current.spread?.at ?? [])].map(([a, n]) => [g.t.defs[g.t.cards[a].defId].name, n])),
    mark: (id: string) => h.result.current.marks.get(id)?.label,
  };
  return p;
}
/** What the engine has: attacker → how many of `name` block it. */
const blocked = (g: LiveTable, by: string[]) => Object.fromEntries((g.snap.overlay.combat ?? g.snap.overlay.lastCombat)!.attackers.map((a) => [g.t.defs[g.t.cards[a.iid].defId].name, a.blockedBy.filter((b) => by.includes(b)).length]));
const one = (g: LiveTable, name: string, seat = 1) => g.field(name, seat)[0];

it('a pile of 3 over 2 attackers: the pile stays chosen, both cards say it, and the engine gets those blocks', () => {
  const g = attacked(['Ash', 'Birch'], { elves: 3 });
  const p = phone(g);
  const elves = g.field('Elf');
  p.tap(elves[0]);
  expect(p.mark(elves[0])).toBe('Blocks whom?');
  p.tap(one(g, 'Ash'));
  expect(p.at()).toEqual({ Ash: 3 }); // as before: the first attacker gets them all
  p.tap(one(g, 'Birch'));
  expect(p.at()).toEqual({ Ash: 2, Birch: 1 });
  expect(p.pick().spread).toMatchObject({ of: 3, free: 0 });
  expect(p.mark(elves[0])).toBe('2 → Ash · 1 → Birch');
  expect([p.mark(one(g, 'Ash')), p.mark(one(g, 'Birch'))]).toEqual(['blocked · 2', 'blocked · 1']);
  // The pile again: done with it, nothing lost; and again: back to it.
  p.tap(elves[0]);
  expect([p.pick().blocker, p.pick().pairs.size]).toEqual([null, 3]);
  p.tap(elves[0]);
  expect(p.at()).toEqual({ Ash: 2, Birch: 1 });
  const picked = p.pick().pairs;
  p.do(() => p.pick().confirm());
  expect(p.sent).toEqual([elves, [2, 1]]); // the declaration, then the engine's own "how many block each?"
  expect(g.snap.pending?.kind === 'combat' && g.snap.pending.seat === 0).toBe(false);
  expect(blocked(g, elves)).toEqual({ Ash: 2, Birch: 1 });
  // The very creatures shown are the ones that block.
  for (const a of (g.snap.overlay.combat ?? g.snap.overlay.lastCombat)!.attackers) expect(a.blockedBy).toEqual(elves.filter((e) => picked.get(e)![0] === a.iid));
});

it('a pile of 3 over 3 attackers, one each', () => {
  const g = attacked(['Ash', 'Birch', 'Cedar'], { elves: 3 });
  const p = phone(g);
  p.tap(g.field('Elf')[2]);
  for (const n of ['Cedar', 'Ash', 'Birch']) p.tap(one(g, n));
  expect(p.at()).toEqual({ Ash: 1, Birch: 1, Cedar: 1 });
  p.do(() => p.pick().confirm());
  expect(blocked(g, g.field('Elf'))).toEqual({ Ash: 1, Birch: 1, Cedar: 1 });
});

it('the counts by each attacker: fewer leaves some free, more takes a free one first, then one from the most', () => {
  const g = attacked(['Ash', 'Birch'], { elves: 5 });
  const p = phone(g);
  const [ash, birch] = [one(g, 'Ash'), one(g, 'Birch')];
  p.tap(g.field('Elf')[0]);
  const v = render(p.bar());
  const press = (id: string) => { act(() => { fireEvent.press(screen.getByTestId(id)); }); v.rerender(p.bar()); };
  expect(screen.getByTestId('pick-free')).toHaveTextContent('5 of 5 still free');
  press(`pick-attacker-${ash}`); press(`pick-attacker-${birch}`);
  expect(screen.getByTestId(`pick-count-${ash}`)).toHaveTextContent('4');
  expect(screen.getByTestId('pick-free')).toHaveTextContent('All 5 are blocking');
  press(`pick-minus-${ash}`); press(`pick-minus-${ash}`);
  expect(p.at()).toEqual({ Ash: 2, Birch: 1 });
  expect(screen.getByTestId('pick-free')).toHaveTextContent('2 of 5 still free');
  expect(p.mark(g.field('Elf')[0])).toBe('2 free · 2 → Ash · 1 → Birch');
  press(`pick-plus-${birch}`); press(`pick-plus-${birch}`); press(`pick-plus-${birch}`);
  expect(p.at()).toEqual({ Ash: 1, Birch: 4 });
  // Never its last: Ash keeps one, so there is no more to give.
  expect(screen.getByTestId(`pick-plus-${birch}`)).toBeDisabled();
  press(`pick-minus-${birch}`);
  expect(screen.getByText('Block with 4')).toBeTruthy();
  p.do(() => p.pick().confirm());
  expect(blocked(g, g.field('Elf'))).toEqual({ Ash: 1, Birch: 3 });
});

it('an attacker tapped again is let go: its creatures are free, the others stay, and the pile stays chosen', () => {
  const g = attacked(['Ash', 'Birch'], { elves: 3 });
  const p = phone(g);
  p.tap(g.field('Elf')[0]); p.tap(one(g, 'Ash')); p.tap(one(g, 'Birch')); p.tap(one(g, 'Ash'));
  expect(p.at()).toEqual({ Birch: 1 });
  expect(p.pick().spread).toMatchObject({ free: 2 });
  p.do(() => p.pick().confirm());
  expect(blocked(g, g.field('Elf'))).toEqual({ Ash: 0, Birch: 1 });
});

it('a pile of 2 takes no third attacker, and says why; the attackers it can still change are the ringed ones', () => {
  const g = attacked(['Ash', 'Birch', 'Cedar'], { elves: 2 });
  const p = phone(g);
  const [ash, birch, cedar] = ['Ash', 'Birch', 'Cedar'].map((n) => one(g, n));
  p.tap(g.field('Elf')[0]); p.tap(ash); p.tap(birch);
  expect(p.tap(cedar)).toBe(true);
  expect(p.at()).toEqual({ Ash: 1, Birch: 1 });
  expect(p.pick().why).toMatch(/All 2 are needed/);
  expect([...p.pick().ring].sort()).toEqual([ash, birch].sort());
  expect(p.tap(cedar)).toBe(false); // again: the card opens, to be read
  p.tap(ash); p.tap(cedar);
  expect(p.at()).toEqual({ Birch: 1, Cedar: 1 });
  expect(p.pick().why).toBeNull();
});

it('one that can block an additional creature takes two attackers on the table, not three; no question is left over', () => {
  const g = attacked(['Ash', 'Birch', 'Cedar']);
  const p = phone(g);
  const hydra = one(g, 'Hydra', 0);
  const [ash, birch, cedar] = ['Ash', 'Birch', 'Cedar'].map((n) => one(g, n));
  p.tap(hydra); p.tap(ash); p.tap(birch); p.tap(cedar);
  expect(p.pick().pairs.get(hydra)).toEqual([ash, birch]);
  expect(p.pick().why).toMatch(/can block 2/);
  expect(p.mark(hydra)).toBe('Blocks Ash and Birch');
  p.do(() => p.pick().confirm());
  expect(g.snap.overlay.combat?.blockers).toEqual({ [hydra]: [ash, birch] });
});

it('a pile of 2 that can each block an additional creature spreads over three attackers', () => {
  const g = attacked(['Ash', 'Birch', 'Cedar'], { elves: 2, elf: extra('Elf') });
  const p = phone(g);
  p.tap(g.field('Elf')[0]);
  for (const n of ['Ash', 'Birch', 'Cedar']) p.tap(one(g, n));
  expect(p.at()).toEqual({ Ash: 2, Birch: 1, Cedar: 1 });
  p.do(() => p.pick().confirm());
  expect(blocked(g, g.field('Elf'))).toEqual({ Ash: 2, Birch: 1, Cedar: 1 });
});

it('a single creature as before: the attacker tapped, it is done; tapped again it stays home', () => {
  const g = attacked(['Ash', 'Birch'], { elves: 2 });
  const p = phone(g);
  const oak = one(g, 'Oak', 0);
  p.tap(oak); p.tap(one(g, 'Birch'));
  expect([p.pick().blocker, p.pick().spread, p.mark(oak)]).toEqual([null, null, 'Blocks Birch']);
  // Its attacker is let go by the creature, not by the attacker: nothing is chosen, so that tap reads the card.
  expect(p.tap(one(g, 'Birch'))).toBe(false);
  p.tap(oak);
  expect(p.pick().pairs.size).toBe(0);
});

it('one attacker: one tap sends the pile, another keeps it home', () => {
  const g = attacked(['Ash'], { elves: 3 });
  const p = phone(g);
  p.tap(g.field('Elf')[0]);
  expect(p.at()).toEqual({ Ash: 3 });
  expect(p.pick().ring.has(one(g, 'Oak', 0))).toBe(true);
  p.tap(g.field('Elf')[0]);
  expect(p.pick().pairs.size).toBe(0);
});

it("a pile of theirs: each tap goes on to the next one of it, and its card says how many are blocked", () => {
  const g = attacked(['Ash'], { elves: 3, goblins: 3 });
  const p = phone(g);
  const goblins = g.field('Goblin', 1);
  p.tap(g.field('Elf')[0]); p.tap(goblins[0]); p.tap(goblins[0]);
  expect(p.at()).toEqual({ Goblin: 1 }); // (by name: two of them, one each…)
  expect([...p.pick().spread!.at]).toEqual([[goblins[0], 2], [goblins[1], 1]]);
  expect(p.mark(goblins[0])).toBe('2 of 3 blocked · 3');
  expect(p.mark(g.field('Elf')[0])).toBe('3 → Goblin ×2');
  render(p.bar());
  act(() => { fireEvent.press(screen.getByTestId(`pick-one-${goblins[0]}`)); });
  expect([...p.pick().spread!.at]).toEqual([[goblins[1], 1]]);
});

it('menace: one creature on it is refused in the engine\'s words, and the spread is still there to fix', () => {
  const g = attacked(['Ash', 'Sneak'], { elves: 3 });
  const p = phone(g);
  p.tap(g.field('Elf')[0]); p.tap(one(g, 'Ash')); p.tap(one(g, 'Sneak'));
  p.do(() => p.pick().confirm());
  expect(p.pick().ask?.problem).toMatch(/Sneak/);
  p.tap(g.field('Elf')[0]);
  expect(p.at()).toEqual({ Ash: 2, Sneak: 1 });
  act(() => p.pick().bump(one(g, 'Sneak'), 1));
  p.do(() => p.pick().confirm());
  expect(blocked(g, g.field('Elf'))).toEqual({ Ash: 1, Sneak: 2 });
});

it('the list has the same picks, gives them back, and its "how many block each?" opens with the spread of the table', () => {
  const g = attacked(['Ash', 'Birch'], { elves: 3 });
  const p = phone(g);
  const elves = g.field('Elf');
  p.tap(elves[0]); p.tap(one(g, 'Birch')); p.tap(one(g, 'Ash')); p.tap(elves[0]);
  p.do(() => p.pick().openList());
  expect(draftPicks(draftKeyOf(g.snap))!.sort()).toEqual([...elves].sort());
  // Back to the table with one fewer: the rest is as it was.
  setDraftPicks(draftKeyOf(g.snap), [elves[0], elves[1]]);
  p.rules.promptHidden = true; p.sync();
  expect(p.pick().active).toBe(true);
  p.tap(elves[0]);
  expect(p.at()).toEqual({ Ash: 1, Birch: 1 });
  act(() => p.pick().bump(one(g, 'Birch'), 1));
  p.do(() => p.pick().openList());
  // Answered in the list this time.
  p.do(() => g.act({ kind: 'answer', seat: 0, answer: elves }));
  const q = g.question!;
  if (q.kind !== 'divide') throw new Error(q.text);
  expect(draftAmounts(draftKeyOf(g.snap)!)).toEqual([1, 2]);
  const answer = jest.fn();
  render(<DivideBody q={q} answer={answer} draftKey={draftKeyOf(g.snap)!} />);
  fireEvent.press(screen.getByText('Confirm'));
  expect(answer).toHaveBeenCalledWith([1, 2]);
});

it('the board as a list says the same words, once', () => {
  const g = attacked(['Ash', 'Birch'], { elves: 3 });
  const p = phone(g);
  p.tap(g.field('Elf')[0]); p.tap(one(g, 'Ash')); p.tap(one(g, 'Birch'));
  const none = () => {};
  render(<BoardList state={g.t} focused={null} choices={p.pick().ring} picks={p.pick().marks} watching={null} onTap={none} onLand={none} onRead={none} onZone={none} onTable={none} under={0} covered={0} />);
  expect(screen.getByText('2 → Ash · 1 → Birch')).toBeTruthy();
  expect(screen.getByText('blocked · 2')).toBeTruthy();
});

it('creatures that lie in one pile but may block different attackers are sent where they can go', () => {
  const ask = { targets: [], room: {}, options: { a: ['bird', 'bear'], b: ['bear'] } } as unknown as CombatAsk;
  // Only `a` reaches the bird, so `b` takes the bear, whichever is asked for first.
  expect([...spreadPile(ask, new Map(), ['a', 'b'], new Map([['bear', 1], ['bird', 1]]))!]).toEqual([['a', ['bird']], ['b', ['bear']]]);
  expect(spreadPile(ask, new Map(), ['a', 'b'], new Map([['bird', 2]]))).toBeNull();
  const flip = { ...ask, options: { a: ['bear', 'bird'], b: ['bear'] } } as CombatAsk;
  expect([...spreadPile(flip, new Map(), ['a', 'b'], new Map([['bear', 1], ['bird', 1]]))!]).toEqual([['a', ['bird']], ['b', ['bear']]]);
});
