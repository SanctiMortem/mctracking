/**
 * A hurt creature in its own numbers (the owner, 2026-12-29: "a 3/3 card receives 2 dmg… show it as 3/1 on red"; "yes the
 * whole box"): what is left of its toughness, on the red box, wherever its numbers are drawn. Played on the real engine.
 */
jest.mock('react-native-reanimated', () => jest.requireActual('../../helpers/thumb').reanimatedMock());
jest.mock('@/components/table/DragLayer', () => ({ DraggableCard: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));

import { render, renderHook, screen } from '@testing-library/react-native';
import { Fragment, type ReactElement } from 'react';
import { StyleSheet } from 'react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { BoardList } from '@/components/table/BoardList';
import { blowOf } from '@/components/table/combatBlow';
import { LightCard } from '@/components/table/CombatStage';
import { OpponentGlance } from '@/components/table/OpponentGlance';
import { ptOf, ptSaid, ptText, ptTone, type PtView } from '@/components/table/pt';
import { tableColors, useTableColors } from '@/components/table/Sheet';
import { apply } from '@/game';
import { themes } from '@/styles/themes';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { snapshotOf } from '@/rules/engine/live';

import { LiveTable, type CardSpec } from '../rules/liveTable';

const c = (text: string, pt: [string, string]): CardSpec => ['Creature — Bear', text, pt];
const CARDS: Record<string, CardSpec> = {
  Bear: c('', ['3', '3']), Elk: c('', ['3', '3']), Troll: c('', ['3', '3']), God: c('Indestructible', ['3', '3']), Knight: c('First strike', ['1', '1']), Rot: c('Wither', ['1', '1']),
  Shock: ['Instant', 'Shock deals 2 damage to any target.'], Bolt: ['Instant', 'Bolt deals 3 damage to any target.'], Growth: ['Instant', 'Target creature gets +2/+2 until end of turn.'], Forest: ['Basic Land — Forest', ''],
};
const TROLL = { oracleId: 'Troll', name: 'Troll', source: 'council', version: 1, schema: 1, faces: [{ name: 'Troll', abilities: [{ kind: 'activated', costs: [], effects: [{ kind: 'regenerate', what: { quantifier: 'this' } }], isManaAbility: false }] as Ability[] }] } as unknown as CardBehaviour;
const table = (mine: string[], theirs: string[], hand: string[]) => new LiveTable(CARDS, [[...mine, ...hand], theirs], { Troll: TROLL }).put(0, ...mine).put(1, ...theirs).act({ kind: 'start' });
function settle(g: LiveTable, at?: string) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: (g.question!.kind === 'choose_objects' && at ? [at] : true) as never });
    else if (!s.stack.items.length) return g;
    else g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, at: string) => settle(g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true } }), at);
const view = (g: LiveTable, iid: string): PtView => ptOf(g.t, iid, { overlay: snapshotOf(g.t)!.overlay, behaviourOf: g.behaviourOf })!;
const drawn = (g: LiveTable, iid: string) => [ptText(view(g, iid)), ptTone(view(g, iid))];

it.each([0, 1])('hurt and alive: 3/1 on red, whoever has it (seat %s); as printed again after cleanup', (seat) => {
  const g = table(['Bear'], ['Bear'], ['Shock']), bear = g.field('Bear', seat)[0];
  expect(drawn(g, bear)).toEqual(['3/3', 'same']);
  cast(g, 'Shock', bear);
  expect(drawn(g, bear)).toEqual(['3/1', 'down']);
  expect(ptSaid(view(g, bear))).toBe('3/1, 2 damage marked this turn');
  // The other one is as it was; the open card still says how it comes to that.
  expect(drawn(g, g.field('Bear', 1 - seat)[0])).toEqual(['3/3', 'same']);
  expect(view(g, bear).lines.slice(-2)).toEqual(['= 3/3', '2 damage marked this turn']);
  const turn = g.t.turn;
  for (let i = 0; i < 80 && g.t.turn === turn; i++) { const s = g.snap; if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: [] }); else if (s.stack.priority !== null && s.stack.priority !== undefined) g.act({ kind: 'pass', seat: s.stack.priority }); else g.act({ kind: 'advance', seat: g.t.activeSeat }); }
  expect(g.t.turn).toBeGreaterThan(turn);
  expect(drawn(g, bear)).toEqual(['3/3', 'same']);
});

it('beside a -1/-1 counter: both on red, the counter in its real size', () => {
  const g = table(['Bear', 'Elk'], [], ['Shock']), bear = g.field('Bear')[0], elk = g.field('Elk')[0];
  g.t = apply(g.t, { type: 'counter', seat: 0, iid: elk, kind: '-1/-1', delta: 1 });
  cast(g, 'Shock', bear);
  expect([drawn(g, bear), drawn(g, elk)]).toEqual([['3/1', 'down'], ['2/2', 'down']]);
  expect(view(g, elk).damage).toBe(0);
});

it('pumped and hurt: its pumped numbers less the damage, on red and not green', () => {
  const g = table(['Bear'], [], ['Growth', 'Shock']), bear = g.field('Bear')[0];
  cast(g, 'Growth', bear);
  expect(drawn(g, bear)).toEqual(['5/5', 'up']);
  cast(g, 'Shock', bear);
  expect(drawn(g, bear)).toEqual(['5/3', 'down']);
});

it('indestructible, hurt past its toughness: never below 0', () => {
  const g = table(['God'], [], ['Shock', 'Bolt']), god = g.field('God')[0];
  cast(g, 'Shock', god); cast(g, 'Bolt', god);
  expect(view(g, god)).toMatchObject({ toughness: 3, damage: 5 });
  expect(drawn(g, god)).toEqual(['3/0', 'down']);
});

it('regenerated: its damage is gone, and with it the red', () => {
  const g = table(['Troll'], [], ['Shock', 'Bolt']), troll = g.field('Troll')[0];
  cast(g, 'Shock', troll);
  expect(drawn(g, troll)).toEqual(['3/1', 'down']);
  settle(g.act({ kind: 'activate', seat: 0, iid: troll, index: 0, pay: { self: true } }));
  cast(g, 'Bolt', troll);
  expect(g.field('Troll')).toEqual([troll]);
  expect(drawn(g, troll)).toEqual(['3/3', 'same']);
});

it('in the lane the numbers change with the beat that lands; wither leaves counters, not damage', () => {
  const played = (theirs: string) => {
    const g = new LiveTable(CARDS, [['Bear'], [theirs]]).put(0, 'Bear').put(1, theirs).act({ kind: 'start' });
    let before = g.t;
    for (let i = 0; i < 80 && !(g.snap.overlay.lastCombat?.dealt?.length && !g.snap.overlay.combat); i++) {
      const q = g.snap.pending;
      if (g.t.activeSeat === 0 && q?.kind === 'combat') before = g.t;
      if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'combat' ? [g.field(q.seat === 0 ? 'Bear' : theirs, q.seat)[0]] : [] });
      else if (g.snap.stack.priority !== null && g.snap.stack.priority !== undefined) g.act({ kind: 'pass', seat: g.snap.stack.priority });
      else g.act({ kind: 'advance', seat: g.t.activeSeat });
    }
    return { bear: g.field('Bear')[0], b: blowOf(before, g.t)! };
  };
  const first = played('Knight');
  expect(first.b.beats.map((x) => [x.firstStrike, x.hurt[first.bear]])).toEqual([[true, 1], [false, 1]]);
  const rot = played('Rot');
  expect(rot.b.beats.map((x) => x.hurt[rot.bear] ?? 0)).toEqual([0]);
});

describe('drawn the same everywhere: red for hurt or lower, green for higher, gold for one of each', () => {
  const g = table([], ['Bear', 'Elk', 'Troll', 'Rot'], ['Shock']);
  const [hurt, plain, low, high] = ['Bear', 'Elk', 'Troll', 'Rot'].map((n) => g.field(n, 1)[0]);
  cast(g, 'Shock', hurt);
  g.t = apply(apply(g.t, { type: 'counter', seat: 1, iid: low, kind: '-1/-1', delta: 1 }), { type: 'counter', seat: 1, iid: high, kind: '+1/+1', delta: 5 });
  const mixed: PtView = { power: 5, toughness: 1, tone: 'mixed', damage: 0, lines: [] };
  const ptFor = (iid: string) => view(g, iid);
  const SAYS: [string, string][] = [['3/1', hurt], ['3/3', plain], ['2/2', low], ['6/6', high]];
  const boxOf = (text: string) => { let n = screen.getByText(text, { includeHiddenElements: true }); for (let i = 0; i < 3 && n; i++) { const bg = StyleSheet.flatten(n.props.style)?.backgroundColor; if (bg) return bg as string; n = n.parent!; } return undefined; };
  const T = renderHook(() => useTableColors()).result.current;
  const want = { '3/1': T.danger, '2/2': T.danger, '6/6': T.online };
  const check = () => { for (const [k, v] of Object.entries(want)) expect([k, boxOf(k)]).toEqual([k, v]); expect(Object.values(want)).not.toContain(boxOf('3/3')); };
  const each = (one: (iid: string, pt: PtView) => ReactElement) => <>{SAYS.map(([, iid]) => <Fragment key={iid}>{one(iid, ptFor(iid))}</Fragment>)}{one(plain, mixed)}</>;
  it('a card on the board, with no label beside it', () => {
    render(each((iid, pt) => <BoardCard def={g.t.defs[g.t.cards[iid].defId]} card={{ ...g.t.cards[iid], counters: {} }} width={80} pt={pt} />));
    check();
    expect(boxOf('5/1')).toBe(T.accent);
    expect(screen.queryByText(/dmg/)).toBeNull();
  });
  it('the lane', () => {
    render(each((iid, pt) => <LightCard def={g.t.defs[g.t.cards[iid].defId]} card={g.t.cards[iid]} width={44} count={1} pt={pt} />));
    check();
    expect(boxOf('5/1')).toBe(T.accent);
  });
  it('the small boards', () => {
    render(<OpponentGlance state={g.t} seats={[1]} width={260} height={260} top={0} tile={40} ptFor={ptFor} isCreature={() => true} onShow={() => {}} />);
    check();
  });
  it('the list, and read aloud', () => {
    render(<BoardList state={g.t} focused={null} watching={null} ptFor={ptFor} onTap={() => {}} onRead={() => {}} onZone={() => {}} onTable={() => {}} under={0} covered={0} />);
    check();
    expect(screen.getByTestId(`row-${hurt}`).props.accessibilityLabel).toMatch(/^Bear, 3\/1, 2 damage marked this turn/);
  });
  it('the digits read on every box, in every theme (4.5 to 1)', () => {
    const lum = (hex: string) => { const [r, g2, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g2 + 0.0722 * b; };
    const poor = Object.entries(themes).flatMap(([name, t]) => { const c2 = tableColors(t as never); return (['danger', 'online', 'accent'] as const).flatMap((k) => { const [a, b] = [lum(c2[k]), lum(c2.onAccent)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05); return r < 4.5 ? [`${name} ${k} ${r.toFixed(1)}`] : []; }); });
    expect(poor).toEqual([]);
  });
});
