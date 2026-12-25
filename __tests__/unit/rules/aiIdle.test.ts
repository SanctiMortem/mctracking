/**
 * The computer that pays for nothing (PC-70: an ability whose condition or card isn't there) and the computer that does
 * nothing (PC-71: mana, cards and abilities it had and left unused). Made-up cards, run through the real engine; a few
 * real cards by name, with the council's records.
 */
import { apply } from '@/game/core';
import { viewFor } from '@/game/view';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer, type AiOptions } from '@/rules/ai/player';
import type { Ability, CardBehaviour, Cost, Effect } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import RECORDS from '@/rules/data/records.json';
import { rec, spell, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const record = (name: string) => Object.values(RECORDS as unknown as Record<string, CardBehaviour>).find((r) => r.name === name)!;
const act = (costs: Cost[], effects: Effect[], mana = false): Ability => ({ kind: 'activated', costs, effects, isManaAbility: mana });
const pays = (m: string): Cost => ({ kind: 'mana', mana: m });
const TAP: Cost = { kind: 'tap' };
const BRIDGE = 'Mosswort Bridge', CLAMP = 'Skullclamp', LIMB = 'Life and Limb', CONFLUENCE = 'Mana Confluence', GROWTH = 'Primal Growth';
const CARDS: Record<string, CardSpec> = {
  [BRIDGE]: ['Land', '', undefined, 0],
  [CLAMP]: ['Artifact — Equipment', '', undefined, 1, '{1}'],
  [LIMB]: ['Enchantment', '', undefined, 4, '{3}{G}'],
  [CONFLUENCE]: ['Land', '', undefined, 0],
  [GROWTH]: ['Sorcery', '', undefined, 3, '{2}{G}'],
  Colossus: ['Creature — Giant', '', ['12', '12'], 9, '{8}{G}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Whelp: ['Creature — Lizard', '', ['3', '1'], 4, '{3}{G}'],
  Nester: ['Creature — Human Shaman', '', ['2', '3'], 4, '{3}{G}'],
  Giant: ['Creature — Giant', '', ['5', '5'], 5, '{4}{G}'],
  'Mercy Road': ['Sorcery', '', undefined, 1, '{G}'],
};
const RECS: Record<string, CardBehaviour> = {
  ...Object.fromEntries([BRIDGE, CLAMP, LIMB, CONFLUENCE, GROWTH].map((n) => [n, record(n)])),
  // {2}, {T}: create a 0/1 Egg.
  Nester: rec('Nester', [act([pays('{2}'), TAP], [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Egg', power: '0', toughness: '1', colors: ['green'], types: ['creature', 'Egg'], keywords: ['defender'] } } as Effect])]),
  // Destroy target creature. Its controller may search for a basic land.
  'Mercy Road': spell('Mercy Road', [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }, { kind: 'search_library', who: 'its_controller', what: { quantifier: 'a', types: ['land'], supertypes: ['basic'], noun: 'card' }, to: 'battlefield', tapped: true } as Effect]),
};
const many = (n: string, k: number) => Array<string>(k).fill(n);
const ai = (g: LiveTable, opts: AiOptions = {}, seat = 0) => new AiPlayer(seat, g.behaviourOf, opts);
const decide = (g: LiveTable, p: AiPlayer) => p.decide(viewFor(g.t, p.seat));
/** Seat 0's hand and battlefield, seat 1's battlefield; the engine on, seat 0's main phase 1. */
function scene(hand: string[], field: string[], theirs: string[] = [], life = 40) {
  const g = table(CARDS, [[...field, ...hand], theirs], RECS, false);
  if (field.length) g.put(0, ...field);
  if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  g.t = { ...g.t, players: g.t.players.map((p, i) => ({ ...p, life: i ? 40 : life })) };
  return g;
}
/** A card of seat 0's hand exiled face down, linked to the hideaway permanent as the engine does it (null: it has left exile). */
function hide(g: LiveTable, source: string, card: string | null) {
  const src = g.field(source)[0], iid = card ? g.hand(card) : 'gone';
  if (card) for (const e of [{ type: 'move', seat: 0, iids: [iid], to: 'exile' }, { type: 'flip', seat: 0, iid, faceDown: true }] as never[]) g.t = apply(g.t, e);
  const rules = g.t.rules as unknown as { overlay: object };
  g.t = { ...g.t, rules: { ...rules, overlay: { ...rules.overlay, hidden: card ? { [src]: iid } : {} } } as never };
  return src;
}
/** Seat 0's whole turn by the computer: every action it took. */
function turn(g: LiveTable, p = ai(g)) {
  const done: RulesAction[] = [], other = ai(g, {}, 1), at = g.t.turn;
  for (let i = 0; i < 60 && g.t.turn === at; i++) {
    const seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0;
    const step = aiStep(g.t, seat, seat ? other : p, g.behaviourOf)!;
    if (!seat && step.action) done.push(step.action);
    g.t = step.events.reduce(apply, g.t);
  }
  return done;
}

describe('PC-70: an ability whose condition is false, or whose card is gone, is not paid for', () => {
  it('hideaway with no creatures at all: the land is left alone, this turn and the next', () => {
    const g = scene(['Colossus'], [BRIDGE, 'Forest']);
    const src = hide(g, BRIDGE, 'Colossus');
    const p = ai(g);
    expect(decide(g, p)).toMatchObject({ kind: 'pass' });
    expect(turn(g, p).filter((a) => a.kind === 'activate' && a.iid === src)).toEqual([]);
  });
  it('with ten power out it plays the card', () => {
    const g = scene(['Giant'], [BRIDGE, 'Forest', 'Colossus']);
    const src = hide(g, BRIDGE, 'Giant');
    expect(decide(g, ai(g))).toMatchObject({ kind: 'activate', iid: src });
  });
  it('ten power, but the card was played already: nothing to pay for', () => {
    const g = scene([], [BRIDGE, 'Forest', 'Colossus']);
    hide(g, BRIDGE, null);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
  it('a land under it: worth it with the land play still there, not after it', () => {
    const g = scene([CONFLUENCE], [BRIDGE, 'Forest', 'Colossus']);
    const src = hide(g, BRIDGE, CONFLUENCE);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'activate', iid: src });
    const g2 = scene([CONFLUENCE, 'Forest'], [BRIDGE, 'Forest', 'Colossus']);
    hide(g2, BRIDGE, CONFLUENCE);
    g2.act({ kind: 'play_land', seat: 0, iid: g2.hand('Forest') });
    expect(decide(g2, ai(g2))).toMatchObject({ kind: 'pass' });
  });
});

describe('PC-71: Equipment', () => {
  it('+1/−1 is still for its own creature: cast with one out, and put on it', () => {
    const g = scene([CLAMP], ['Forest', 'Forest', 'Nester']);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'cast', iid: g.hand(CLAMP) });
  });
  it('never on a real creature that would die of it', () => {
    const g = scene([], ['Forest', CLAMP, 'Whelp']);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
    const g2 = scene([], ['Forest', CLAMP, 'Whelp', 'Bear']);
    const p = ai(g2);
    g2.act(decide(g2, p)!);
    expect((decide(g2, p) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual(g2.field('Bear'));
  });
});

describe('PC-71: a creature whose own ability does more than its attack stays home and uses it', () => {
  it('2 power and an Egg a turn: no attack, the Egg in main 2', () => {
    const g = scene([], ['Forest', 'Forest', 'Nester']);
    const done = turn(g);
    expect(done.filter((a) => a.kind === 'activate').map((a) => (a as { iid: string }).iid)).toEqual(g.field('Nester'));
    expect(g.field('Egg')).toHaveLength(1);
    expect(g.t.players[1].life).toBe(40);
  });
  it('without the mana for it, it attacks', () => {
    const g = scene([], ['Forest', 'Nester']);
    turn(g);
    expect(g.t.players[1].life).toBe(38);
  });
});

describe('PC-71: mana it has', () => {
  it('a land that asks 1 life for its mana pays for the spell, for real', () => {
    const g = scene(['Bear'], ['Forest', CONFLUENCE]);
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Bear') });
    g.act(a!);
    expect(g.t.players[0].life).toBe(39);
  });
  it('at 5 life it keeps its life', () => {
    const g = scene(['Bear'], ['Forest', CONFLUENCE], [], 5);
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
  it('every Forest a 1/1: one played this turn can\u2019t tap, and the others still pay', () => {
    const g = scene(['Forest', 'Bear', 'Giant'], [LIMB, 'Forest', 'Forest', 'Forest']);
    const p = ai(g);
    const done = turn(g, p);
    expect(done.filter((a) => a.kind === 'cast').map((a) => (a as { iid: string }).iid)).toEqual([g.field('Bear')[0]]);
    expect(g.field('Forest')).toHaveLength(4);
  });
});

describe('PC-71: spells', () => {
  it('a kicker that sacrifices a creature, with none: cast without it, not lost', () => {
    const g = scene([GROWTH], many('Forest', 3));
    const done = turn(g);
    expect(done.map((a) => a.kind)).toContain('cast');
    expect(done.map((a) => a.kind)).not.toContain('cancel');
    expect(g.t.players[0].zones.graveyard).toHaveLength(1);
  });
  it('a land the opponent may search for is not its own ramp', () => {
    const g = scene(['Mercy Road'], ['Forest'], ['Giant']);
    const p = ai(g);
    expect(decide(g, p)).toMatchObject({ kind: 'cast' });
    expect(p.why).not.toMatch(/mana first/);
  });
});
