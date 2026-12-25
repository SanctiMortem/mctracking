/**
 * PC-68: no automatic choice of mana taps a land that is a creature while something else can pay (tapReluctance in
 * rules/engine/manaSources.ts): the pay sheet's suggestion, the engine's own payment, the computer's. Made-up cards
 * with records given directly, and two real records: an earthbend card and "all Forests are creatures".
 */
import RECORDS from '@/rules/data/records.json';
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import { CREATURE_LAND_RANK, parseCost, suggestSources, type ManaSource } from '@/rules/engine/mana';
import { autoPayment, strictSources } from '@/rules/engine/manaSources';
import { rec, settle, setup, spell, table, type CardSpec, type LiveTable } from './liveZonesKit';

const mana = (produces: string[], choice?: 'one_of'): Ability => ({ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces, ...(choice ? { choice } : {}) } as Effect], isManaAbility: true });
const real = (name: string) => {
  const hit = Object.values(RECORDS as unknown as Record<string, { name: string; faces: CardBehaviour['faces'] }>).find((r) => r.name === name);
  if (!hit) throw new Error(`no record for ${name}`);
  return rec(name, hit.faces[0].abilities);
};
const CARDS: Record<string, CardSpec> = {
  Island: ['Basic Land — Island', '({T}: Add {U}.)'],
  'Mixed Vale': ['Land', '', undefined, 0],
  'Lab Elf': ['Creature — Elf Druid', '', ['1', '1'], 1, '{G}'],
  'Lab Rock': ['Artifact', '', undefined, 2, '{2}'],
  'Lab Hoard': ['Artifact — Treasure', '', undefined, 0],
  'Green Note': ['Sorcery', '', undefined, 1, '{G}'],
  'Big Note': ['Sorcery', '', undefined, 3, '{2}{G}'],
  Toller: ['Enchantment', '', undefined, 1, '{G}'],
  'Life and Limb': ['Enchantment', '', undefined, 4, '{3}{G}'],
  'Earthbending Lesson': ['Sorcery', '', undefined, 4, '{3}{G}'],
  Cub: ['Creature — Bear', '', ['3', '3'], 3, '{2}{G}'],
};
const RECS: Record<string, CardBehaviour> = {
  'Mixed Vale': rec('Mixed Vale', [mana(['{G}', '{U}'], 'one_of')]),
  'Lab Elf': rec('Lab Elf', [mana(['{G}'])]),
  'Lab Rock': rec('Lab Rock', [mana(['{C}'])]),
  // {T}, sacrifice this: add one mana of any color.
  'Lab Hoard': rec('Lab Hoard', [{ ...mana(['{W}', '{U}', '{B}', '{R}', '{G}'], 'one_of'), costs: [{ kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'this' } }] } as Ability]),
  'Green Note': spell('Green Note', [{ kind: 'gain_life', who: 'you', amount: 1 }]),
  'Big Note': spell('Big Note', [{ kind: 'gain_life', who: 'you', amount: 3 }]),
  // {0}: you may pay {G}. If you do, you gain 1 life.
  Toller: rec('Toller', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{0}' }], isManaAbility: false, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{G}' }] }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] } as never]),
};

/** Seat 0's main 1, turn 1 over: these on the battlefield, those in hand. */
function scene(field: string[], hand: string[] = [], recs: Record<string, CardBehaviour> = {}): LiveTable {
  const g = table(CARDS, [[...field, ...hand, 'Bear', 'Bear', 'Bear'], ['Bear', 'Bear', 'Bear']], { ...RECS, ...recs }, false);
  const mine = [...g.t.players[0].zones.hand, ...g.t.players[0].zones.library];
  const taken: string[] = [];
  for (const n of field) taken.push(mine.find((i) => g.t.defs[g.t.cards[i].defId].name === n && !taken.includes(i))!);
  setup(g, { type: 'move', seat: 0, iids: taken, to: 'battlefield' });
  return g.act({ kind: 'start' });
}
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const pay = (g: LiveTable, cost: string) => autoPayment(view(g), g.behaviourOf, 0, parseCost(cost), {})?.map((s) => s.iid);
/** A land becomes a creature for good with N +1/+1 counters, as earthbend makes it. */
function earthbent(g: LiveTable, iid: string, n = 2) {
  const rules = { ...g.t.rules!, overlay: { ...g.snap.overlay, effects: [...(g.snap.overlay.effects ?? []), { kind: 'becomes', iid, until: 'permanent', by: 0, turn: g.t.turn, source: iid, addTypes: ['land', 'creature'], power: 0, toughness: 0, keywords: ['haste'] }] } };
  return setup(g, { type: 'counter', seat: 0, iid, kind: '+1/+1', delta: n }, { type: 'rules', seat: 0, state: rules } as never);
}

describe('the order (tapReluctance)', () => {
  it('a land that is a creature comes after lands, duals, mana creatures and rocks', () => {
    const g = scene(['Forest', 'Forest', 'Mixed Vale', 'Lab Elf', 'Lab Rock']);
    const [bent, plain] = g.field('Forest');
    earthbent(g, bent);
    const rank = (i: string) => strictSources(view(g), g.behaviourOf, 0).find((s) => s.iid === i)!.rank;
    expect(rank(bent)).toBeGreaterThanOrEqual(CREATURE_LAND_RANK);
    for (const i of [plain, ...g.field('Mixed Vale'), ...g.field('Lab Elf'), ...g.field('Lab Rock')]) expect(rank(i)).toBeLessThan(CREATURE_LAND_RANK);
    expect(pay(g, '{G}')).toEqual([plain]);
    expect(pay(g, '{3}{G}')).not.toContain(bent);
    expect(pay(g, '{4}{G}')).toContain(bent);
  });
  it('the {G} comes from a dual, not from the Forest that is a creature; colours still decide: {U}{G} with one dual needs it', () => {
    const g = scene(['Forest', 'Mixed Vale']);
    const [bent] = earthbent(g, g.field('Forest')[0]).field('Forest');
    expect(pay(g, '{G}')).toEqual(g.field('Mixed Vale'));
    expect([...pay(g, '{U}{G}')!].sort()).toEqual([bent, ...g.field('Mixed Vale')].sort());
  });
  it('among creature-lands: of two alike the smaller one first', () => {
    const g = scene(['Forest', 'Forest']);
    const [a, b] = g.field('Forest');
    earthbent(g, a, 3); earthbent(g, b, 1);
    expect(pay(g, '{G}')).toEqual([b]);
  });
  it('the search uses only the creature-lands it can\'t do without, whatever the order they are listed in', () => {
    const src = (iid: string, k: 'G' | 'U', rank: number): ManaSource => ({ iid, index: 0, makes: { [k]: 1 }, rank });
    const all = [src('c1', 'G', 16), src('c2', 'G', 10), src('c3', 'U', 14), src('f', 'G', 0)];
    expect(suggestSources({}, parseCost('{G}{G}'), all)!.map((s) => s.iid).sort()).toEqual(['c2', 'f']);
    expect(suggestSources({}, parseCost('{U}'), all)!.map((s) => s.iid)).toEqual(['c3']);
    expect(suggestSources({}, parseCost('{1}{U}'), all)!.map((s) => s.iid).sort()).toEqual(['c3', 'f']);
    expect(suggestSources({}, parseCost('{4}{G}'), all)).toBeNull();
  });
});

describe('the engine pays a question by itself', () => {
  it('a plain yes to "pay {G}" taps the Forest that is only a land', () => {
    const g = scene(['Forest', 'Forest', 'Toller']);
    const [bent, plain] = g.field('Forest');
    earthbent(g, bent);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Toller')[0], index: 0 });
    settle(g);
    expect(g.t.players[0].life).toBe(41);
    expect([bent, plain].map((i) => g.t.cards[i].tapped)).toEqual([false, true]);
  });
});

describe('real records', () => {
  it('an earthbend card: the land it made a creature is left out while another can pay', () => {
    const g = scene(['Forest', 'Forest', 'Forest'], ['Earthbending Lesson'], { 'Earthbending Lesson': real('Earthbending Lesson') });
    const [a, b, c] = g.field('Forest');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Earthbending Lesson'), pay: { self: true } });
    setup(g, { type: 'tap', seat: 0, iids: [c], tapped: true });
    settle(g, (q) => (q.kind === 'choose_objects' ? [q.among.includes(a) ? a : q.among[0]] : true));
    expect(charsFor(view(g), g.behaviourOf)(a)?.typeLine).toMatch(/Creature/);
    expect(pay(g, '{G}')).toEqual([b]);
    expect([...pay(g, '{1}{G}')!].sort()).toEqual([a, b].sort());
  });
  it('Life and Limb: every Forest is a creature, and they still pay; an Island and the one without counters go first', () => {
    const g = scene(['Forest', 'Forest', 'Island', 'Life and Limb'], [], { 'Life and Limb': real('Life and Limb') });
    const [a, b] = g.field('Forest');
    setup(g, { type: 'counter', seat: 0, iid: a, kind: '+1/+1', delta: 1 });
    expect(charsFor(view(g), g.behaviourOf)(b)?.typeLine).toMatch(/Creature/);
    expect(pay(g, '{1}')).toEqual(g.field('Island'));
    expect(pay(g, '{G}')).toEqual([b]);
    expect([...pay(g, '{1}{G}')!].sort()).toEqual([b, ...g.field('Island')].sort());
    expect(pay(g, '{2}{G}')).toHaveLength(3);
  });
});

describe('a source used up for good (a Treasure)', () => {
  it('Life and Limb: a 1/1 Forest pays before the Treasure is sacrificed; one with a counter only after it', () => {
    const g = scene(['Forest', 'Forest', 'Lab Hoard', 'Life and Limb'], [], { 'Life and Limb': real('Life and Limb') });
    const [a, b] = g.field('Forest'), hoard = g.field('Lab Hoard')[0];
    expect([...pay(g, '{1}{G}')!].sort()).toEqual([a, b].sort());
    setup(g, { type: 'counter', seat: 0, iid: a, kind: '+1/+1', delta: 1 });
    expect(pay(g, '{G}')).toEqual([b]);
    expect([...pay(g, '{1}{G}')!].sort()).toEqual([b, hoard].sort());
    expect(pay(g, '{2}{G}')).toHaveLength(3);
  });
  it('an earthbent land is kept, the Treasure goes; a plain land before both', () => {
    const g = scene(['Forest', 'Forest', 'Lab Hoard']);
    const [bent, plain] = g.field('Forest'), hoard = g.field('Lab Hoard')[0];
    earthbent(g, bent);
    expect(pay(g, '{G}')).toEqual([plain]);
    expect([...pay(g, '{1}{G}')!].sort()).toEqual([plain, hoard].sort());
    expect(pay(g, '{2}{G}')).toContain(bent);
  });
});

describe('the computer', () => {
  const decide = (g: LiveTable) => { const p = new AiPlayer(0, g.behaviourOf); return p.decide(viewFor(g.t, 0)); };
  it('casts from its other lands', () => {
    const g = scene(['Forest', 'Mixed Vale'], ['Green Note', 'Lab Elf']);
    const [bent] = earthbent(g, g.field('Forest')[0]).field('Forest');
    const a = decide(g) as { kind: string; pay?: { sources?: { iid: string }[] } };
    expect(a.kind).toBe('cast');
    expect(a.pay!.sources!.map((s) => s.iid)).toEqual(g.field('Mixed Vale'));
    expect(g.t.cards[bent].tapped).toBe(false);
  });
  it('an earthbent land that is about to attack isn\'t tapped for a spell first; after combat it may be', () => {
    const g = scene(['Forest', 'Forest', 'Forest'], ['Cub']);
    const [bent, ...others] = earthbent(g, g.field('Forest')[0], 4).field('Forest');
    // (The Cub would take all three: a Bear from the other two instead.)
    expect(decide(g)).toMatchObject({ kind: 'cast', iid: g.hand('Bear'), pay: { sources: others.map((iid) => ({ iid })) } });
    expect(g.t.cards[bent].tapped).toBe(false);
    setup(g, { type: 'step', seat: 0, step: 'main2' } as never);
    expect(decide(g)).toMatchObject({ kind: 'cast', iid: g.hand('Cub') });
  });
  it('with every Forest a 1/1 creature it casts its spells all the same', () => {
    const g = scene(['Forest', 'Forest', 'Forest', 'Life and Limb'], ['Cub'], { 'Life and Limb': real('Life and Limb') });
    expect(decide(g)).toMatchObject({ kind: 'cast', iid: g.hand('Cub') });
  });
});
