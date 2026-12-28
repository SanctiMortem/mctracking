/**
 * The combat lane's picking (Gabo's pick, 2026-12-27, docs/design/combat: "sent at a person"), against the real engine:
 * with several to attack a tap lifts, a tap on a person's place sends what is lifted; a pile is one creature per tap;
 * a sent creature comes home; "+ All here"; and what stands in the lane, while choosing and once the combat is on.
 */
import { act, renderHook } from '@testing-library/react-native';

import { COMBAT_TIMES } from '@/components/table/combatTimes';
import { attackPlaces, laneGroups, laneHeight } from '@/components/table/laneModel';
import { useCombatPick } from '@/components/table/useCombatPick';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { combatDamageOf } from '@/rules/engine/combat';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import type { TableEvent, TableState } from '@/game/types';
import { defOf, JudgeTable, type Spec } from '../rules/judgeSimTable';

const bear: Spec = ['Creature — Bear', '{1}{G}', ['2', '2'], ''];
const CARDS: Record<string, Spec> = { Oak: bear, Elm: ['Creature — Treefolk', '{2}{G}', ['4', '4'], ''], Ash: bear, Yew: bear, Fir: bear };
const GOBLIN = defOf('Goblin', ['Token Creature — Goblin', null, ['1', '1'], '']);

/** Gabo's turn (seat 0), `others` opponents; he is asked for his attackers. */
function attacking(others: number, goblins = 0) {
  const t = new JudgeTable(CARDS, [{ battlefield: ['Oak', 'Elm', 'Ash'] }, ...Array.from({ length: others }, () => ({ battlefield: ['Yew', 'Fir'] }))]);
  if (goblins) t.manual(0, [{ type: 'token_create', seat: 0, def: { ...GOBLIN, id: 'token:Goblin' }, count: goblins } as unknown as TableEvent]);
  const snap = () => t.t.rules as unknown as RulesSnapshot;
  if (goblins) {
    // (Made this turn they could not attack: once round the table, back to Gabo's next turn.)
    const from = t.t.turn;
    for (let i = 0; i < 80 && !(t.t.activeSeat === 0 && t.t.turn > from); i++) {
      const q = snap().pending;
      if (q) t.act(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction);
      else if (t.refusal(t.t.activeSeat, { kind: 'advance', seat: t.t.activeSeat, until: 'next_turn' } as RulesAction)) t.act(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
    }
  }
  for (let i = 0; i < 20 && !(snap().pending?.kind === 'combat' && snap().pending?.seat === 0); i++) {
    const q = snap().pending;
    if (q) t.act(q.seat, { kind: 'answer', seat: q.seat, answer: [] } as RulesAction);
    else if (i === 0) t.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' } as RulesAction);
    else t.act(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
  }
  if (snap().pending?.kind !== 'combat') throw new Error(`no attack question: ${JSON.stringify(snap().pending)} step ${t.t.step}`);
  return t;
}
function phone(t: JudgeTable, lane = true) {
  const view = () => t.view(0) as TableState;
  const build = () => ({ snap: view().rules as unknown as RulesSnapshot, catalog: t.catalog, promptHidden: false, showPrompt: () => {}, act: (a: RulesAction) => { t.act(0, a); return true; } }) as unknown as RulesControls;
  const ref = { current: lane };
  const h = renderHook(({ state, r }: { state: TableState; r: RulesControls }) => useCombatPick(state, r, ref), { initialProps: { state: view(), r: build() } });
  const sync = () => { for (let i = 0; i < 8; i++) act(() => h.rerender({ state: view(), r: build() })); };
  return {
    pick: () => h.result.current, view, sync,
    tap: (id: string) => { let took = false; act(() => { took = h.result.current.tap(id); }); return took; },
    do: (f: (p: ReturnType<typeof useCombatPick>) => void) => { act(() => f(h.result.current)); },
    at: () => Object.fromEntries([...h.result.current.pairs].map(([id, to]) => [view().defs[view().cards[id].defId].name + (view().cards[id].isToken ? `#${id}` : ''), to[0]])),
  };
}
const id = (t: JudgeTable, name: string) => t.find(0, name)[0];
const goblins = (t: JudgeTable) => t.t.players[0].zones.battlefield.filter((x) => t.t.cards[x].isToken);

it('several to attack: taps lift, a tap on a place sends them together; one comes home; "+ All here" sends the rest', () => {
  const t = attacking(2);
  const p = phone(t);
  const [first, second] = p.pick().ask!.targets.map((x) => x.key);
  expect(p.pick().ask!.targets.length).toBe(2);
  p.tap(id(t, 'Oak'));
  p.tap(id(t, 'Elm'));
  expect([...p.pick().lifted]).toEqual([id(t, 'Oak'), id(t, 'Elm')]);
  expect(p.pick().pairs.size).toBe(0);
  expect(p.pick().marks.get(id(t, 'Oak'))?.label).toBe('→ ?');
  // The same tap again puts it down.
  p.tap(id(t, 'Elm'));
  expect([...p.pick().lifted]).toEqual([id(t, 'Oak')]);
  p.tap(id(t, 'Elm'));
  p.do((x) => x.target(second));
  expect(p.at()).toEqual({ Oak: second, Elm: second });
  expect(p.pick().lifted.length).toBe(0);

  const damage = combatDamageOf({ table: p.view(), overlay: (p.view().rules as unknown as RulesSnapshot).overlay }, t.catalog.behaviourOf);
  const places = attackPlaces(p.view(), p.pick().ask!, p.pick().pairs, damage);
  expect(places.map((x) => [x.key, x.count, x.total, x.more])).toEqual([[first, 0, 0, 1], [second, 2, 6, 1]]);

  // A tap on the creature in the lane (or on its faint place in the row): home.
  p.do((x) => { x.laneTap(id(t, 'Oak'), second); });
  expect(p.at()).toEqual({ Elm: second });
  p.do((x) => x.allHere(first));
  expect(p.at()).toEqual({ Elm: second, Oak: first, Ash: first });

  // Sent: the engine has each where it was sent, and the lane groups them by whom they attack.
  p.do((x) => x.confirm());
  p.sync();
  const combat = (t.t.rules as unknown as RulesSnapshot).overlay.combat!;
  expect(combat.attackers.length).toBe(3);
  const groups = laneGroups(t.t, combat, 0, { damage: combatDamageOf({ table: t.t, overlay: (t.t.rules as unknown as RulesSnapshot).overlay }, t.catalog.behaviourOf) });
  expect(groups.map((g) => [g.key, g.fights.length, g.total])).toEqual([[first, 2, 4], [second, 1, 4]]);
});

it('a pile: a drag sends one, the bottom bar says how many; another player gets a pile of their own, and they join', () => {
  const t = attacking(3, 7);
  const p = phone(t);
  const [first, second] = p.pick().ask!.targets.map((x) => x.key);
  const g = goblins(t);
  const at = (key: string) => [...p.pick().pairs.values()].filter((x) => x[0] === key).length;
  let moved: readonly string[] | null = null;
  p.do((x) => { moved = x.dropAt(g[0], null, [first]); });
  expect(moved).toHaveLength(1);
  // (The card drawn at home is still that one: another of them went.)
  expect(p.pick().pairs.has(g[0])).toBe(false);
  expect(p.pick().there).toMatchObject({ at: first, n: 1, of: 7, most: 7 });
  p.do((x) => x.setThere(3));
  expect([at(first), p.pick().there!.n]).toEqual([3, 3]);
  // At a second player: a pile there with its own count, and the first keeps its three.
  p.do((x) => { x.dropAt(g[0], null, [second]); });
  expect(p.pick().there).toMatchObject({ at: second, n: 1, of: 7, most: 4 });
  p.do((x) => x.setThere(99));
  expect([at(first), at(second)]).toEqual([3, 4]);
  // Carried onto the other: one pile.
  const there = [...p.pick().pairs].find(([, x]) => x[0] === second)![0];
  p.do((x) => { x.dropAt(there, second, [first]); });
  expect([at(first), at(second)]).toEqual([7, 0]);
  expect(p.pick().there).toMatchObject({ at: first, n: 7, most: 7 });
  // The same card stays the pile's card while its count goes down; at none it is gone, and so is the control.
  const key = p.pick().there!.iid;
  p.do((x) => x.setThere(2));
  expect(p.pick().pairs.has(key)).toBe(true);
  p.do((x) => x.setThere(0));
  expect(p.pick().there).toBeNull();
  expect(p.pick().pairs.size).toBe(0);
});

it('a pile by taps: a tap lifts one, a tap on a player sends it, a tap on the pile there opens its count', () => {
  const t = attacking(2, 4);
  const p = phone(t);
  const [first] = p.pick().ask!.targets.map((x) => x.key);
  const g = goblins(t);
  p.tap(g[0]);
  expect(p.pick().lifted.length).toBe(1);
  p.tap(g[0]);
  expect(p.pick().lifted.length).toBe(0);
  p.tap(g[0]);
  p.do((x) => x.target(first));
  expect(p.pick().there).toMatchObject({ at: first, n: 1, of: 4 });
  p.do((x) => x.closeThere());
  expect(p.pick().there).toBeNull();
  const sent = [...p.pick().pairs.keys()][0];
  p.do((x) => { x.laneTap(sent, first); });
  expect(p.pick().there).toMatchObject({ at: first, n: 1 });
  // Any other card touched puts the bar back.
  p.tap(id(t, 'Oak'));
  expect(p.pick().there).toBeNull();
  p.do((x) => x.allHere(first));
  expect(p.pick().pairs.size).toBe(7);
  const damage = combatDamageOf({ table: p.view(), overlay: (p.view().rules as unknown as RulesSnapshot).overlay }, t.catalog.behaviourOf);
  const place = attackPlaces(p.view(), p.pick().ask!, p.pick().pairs, damage)[0];
  expect(place.cards.map((c) => c.iids.length).sort()).toEqual([1, 1, 1, 4]);
});

it('a creature carried to a player is sent there; to another it moves; to your own side it comes home', () => {
  const t = attacking(2);
  const p = phone(t);
  const [first, second] = p.pick().ask!.targets.map((x) => x.key);
  const elm = id(t, 'Elm');
  p.do((x) => { x.dropAt(elm, null, [second]); });
  expect(p.at()).toEqual({ Elm: second });
  p.do((x) => { x.dropAt(elm, second, [first]); });
  expect(p.at()).toEqual({ Elm: first });
  let moved: readonly string[] | null = null;
  p.do((x) => { moved = x.dropAt(elm, first, null); });
  expect(moved).toEqual([elm]);
  expect(p.pick().pairs.size).toBe(0);
  // A creature that is not asked about goes nowhere.
  p.do((x) => { moved = x.dropAt(t.find(1, 'Yew')[0], null, [first]); });
  expect(moved).toBeNull();
});

it('to a player it may not attack: a word there for a moment, and it stays home', () => {
  jest.useFakeTimers();
  try {
    const t = attacking(2);
    const p = phone(t);
    p.do((x) => { x.dropAt(id(t, 'Oak'), null, ['p9']); });
    expect(p.pick().refused).toEqual({ at: 'p9', text: "Can't go there" });
    expect(p.pick().pairs.size).toBe(0);
    act(() => { jest.advanceTimersByTime(COMBAT_TIMES.refusal + 10); });
    expect(p.pick().refused).toBeNull();
  } finally { jest.useRealTimers(); }
});

it('one to attack: the same gestures, a tap lifts and a tap on them sends', () => {
  const t = attacking(1);
  const p = phone(t);
  p.tap(id(t, 'Oak'));
  expect(p.pick().lifted.length).toBe(1);
  p.do((x) => x.target(p.pick().ask!.targets[0].key));
  expect(p.pick().pairs.size).toBe(1);
});

it('without the lane (a table with no second board) the taps are as before', () => {
  const t = attacking(2);
  const p = phone(t, false);
  p.tap(id(t, 'Oak'));
  expect(p.pick().pairs.size).toBe(1);
});

it('the band: one row while attackers are chosen, two rows for the combat, lower on a short table', () => {
  expect(laneHeight(600, 'fight')).toBe(162);
  expect(laneHeight(400, 'fight')).toBe(130);
  expect(laneHeight(600, 'attack')).toBe(124);
  // A short table (a small phone with its bars up): a lower band, so the two boards keep some room.
  expect(laneHeight(330, 'fight')).toBe(120);
  expect(laneHeight(330, 'attack')).toBe(104);
});
