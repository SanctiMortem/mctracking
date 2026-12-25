/**
 * Keywords that change how a spell is paid for: convoke (702.51), improvise (702.126), delve
 * (702.66), affinity (702.41), offering (702.48), and the extra costs of kicker (702.33), escalate
 * (702.120) and spree modes (702.172). Paid from the floating mana, as the phone's pay sheet does.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { spellCost } from '@/rules/engine/costs';
import { poolTotal } from '@/rules/engine/mana';
import { LiveTable, type CardSpec } from './liveTable';
import { names, resolveStack } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Elf': ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  'Trinket': ['Artifact', '', undefined, 1, '{1}'],
  'Gold Idol': ['Artifact', '', undefined, 3, '{2}{R}'],
  'Chorus of Many': ['Sorcery', 'Convoke\nYou gain 5 life.', undefined, 5, '{3}{G}{G}'],
  'Scrap Bolt': ['Sorcery', 'Improvise\nYou gain 3 life.', undefined, 4, '{3}{U}'],
  'Deep Dig': ['Sorcery', 'Delve\nYou gain 2 life.', undefined, 6, '{5}{B}'],
  'Thrifty Golem': ['Artifact Creature — Golem', 'Affinity for artifacts', ['4', '4'], 6, '{6}'],
  'Forge Dragon': ['Creature — Dragon Spirit', 'Flying', ['5', '5'], 7, '{4}{R}{R}{R}'],
  'Growth Rune': ['Instant', 'Kicker {2}{G}', undefined, 1, '{G}'],
  'Three Wishes': ['Sorcery', 'Escalate {1}\nChoose one or more —\n• You gain 1 life.\n• You gain 2 life.\n• You gain 4 life.', undefined, 2, '{1}{W}'],
  'Wild Spree': ['Sorcery', '', undefined, 1, '{R}'],
};
// A spree spell as a record gives it: each mode with its own cost.
const SPREE = { oracleId: 'Wild Spree', name: 'Wild Spree', source: 'council', version: 1, schema: 1, faces: [{ name: 'Wild Spree', abilities: [
  { kind: 'keyword', name: 'spree' },
  { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 2, modeCosts: ['{2}', '{R}'], modes: [[{ kind: 'gain_life', who: 'you', amount: 2 }], [{ kind: 'gain_life', who: 'you', amount: 3 }]] }] },
] }] } as unknown as CardBehaviour;

// "Kicker {2}{G}. You gain 1 life. If this spell was kicked, you gain 5 life instead."
const RUNE = { oracleId: 'Growth Rune', name: 'Growth Rune', source: 'council', version: 1, schema: 1, faces: [{ name: 'Growth Rune', abilities: [
  { kind: 'keyword', name: 'kicker', param: '{2}{G}' },
  { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'kicked' }, then: [{ kind: 'gain_life', who: 'you', amount: 5 }], else: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] },
] }] } as unknown as CardBehaviour;

// "Artifact offering" as the council record has it (the reader doesn't read "[quality] offering" yet).
const DRAGON = { oracleId: 'Forge Dragon', name: 'Forge Dragon', source: 'council', version: 1, schema: 1, faces: [{ name: 'Forge Dragon', abilities: [
  { kind: 'keyword', name: 'offering', param: 'artifact' }, { kind: 'keyword', name: 'flying' },
] }] } as unknown as CardBehaviour;

const green = (g: LiveTable, ...cards: string[]) => { for (const n of cards) g.t = { ...g.t, defs: { ...g.t.defs, [n]: { ...g.t.defs[n], colors: ['G'] } } }; return g; };
/** Float this much mana of one colour (as tapping lands on the pay sheet does). */
const float = (g: LiveTable, pool: Record<string, number>) => {
  const s = g.snap;
  g.t = { ...g.t, rules: { ...s, pool: { 0: pool } } as never };
  return g;
};
/** Floating mana left, in total. */
const left = (g: LiveTable) => poolTotal(g.snap.pool?.['0']);

describe('paying with something other than mana', () => {
  it('convoke (702.51a): tapped creatures pay for generic mana and for mana of their colour', () => {
    const g = green(new LiveTable(CARDS, [['Chorus of Many', 'Bears', 'Elf', 'Trinket']]).put(0, 'Bears', 'Elf', 'Trinket').act({ kind: 'start' }), 'Bears');
    float(g, { G: 1, C: 2 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Chorus of Many') });
    const q = g.question!;
    if (q.kind !== 'choose_objects') throw new Error('convoke not asked');
    // Creatures only (not the artifact).
    expect(q.among.sort()).toEqual([g.field('Bears')[0], g.field('Elf')[0]].sort());
    g.act({ kind: 'answer', seat: 0, answer: q.among });
    // The green Bear paid {G}, the colourless Elf {1}; the remaining {2}{G} came from the floating mana.
    expect(g.t.cards[g.field('Bears')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Elf')[0]].tapped).toBe(true);
    expect(left(g)).toBe(0);
    expect(g.snap.notes.join(' ')).toMatch(/convoke, 2 creatures paid \{1\}\{G\}/);
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover|engine expected/);
    expect(g.snap.stack.items[0].cast).toMatchObject({ manaSpent: 3 });
    resolveStack(g);
    expect(g.t.players[0].life).toBe(45);
  });

  it('convoke declined: the whole cost is paid with mana', () => {
    const g = new LiveTable(CARDS, [['Chorus of Many', 'Bears']]).put(0, 'Bears').act({ kind: 'start' });
    float(g, { G: 5 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Chorus of Many') });
    g.act({ kind: 'answer', seat: 0, answer: [] });
    expect(g.t.cards[g.field('Bears')[0]].tapped).toBe(false);
    expect(left(g)).toBe(0);
  });

  it('improvise (702.126a): tapped artifacts pay generic mana only', () => {
    const g = new LiveTable(CARDS, [['Scrap Bolt', 'Trinket', 'Gold Idol', 'Bears']]).put(0, 'Trinket', 'Gold Idol', 'Bears').act({ kind: 'start' });
    float(g, { U: 1, C: 1 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Scrap Bolt') });
    const q = g.question!;
    if (q.kind !== 'choose_objects') throw new Error('improvise not asked');
    expect(q.among.sort()).toEqual([g.field('Trinket')[0], g.field('Gold Idol')[0]].sort());
    g.act({ kind: 'answer', seat: 0, answer: q.among });
    expect(g.t.cards[g.field('Trinket')[0]].tapped).toBe(true);
    expect(left(g)).toBe(0);
    resolveStack(g);
    expect(g.t.players[0].life).toBe(43);
  });

  it('delve (702.66a): each card exiled from your graveyard pays {1}', () => {
    const g = new LiveTable(CARDS, [['Deep Dig', 'Bears', 'Elf', 'Trinket']]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Bears'), g.hand('Elf'), g.hand('Trinket')], to: 'graveyard' }] });
    float(g, { B: 1, C: 2 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Deep Dig') });
    const q = g.question!;
    if (q.kind !== 'choose_objects') throw new Error('delve not asked');
    g.act({ kind: 'answer', seat: 0, answer: q.among });
    expect(names(g, 'exile').sort()).toEqual(['Bears', 'Elf', 'Trinket']);
    expect(left(g)).toBe(0);
    resolveStack(g);
    expect(g.t.players[0].life).toBe(42);
  });

  it('affinity for artifacts (702.41a): {1} less for each artifact you control, said on the pay sheet', () => {
    const g = new LiveTable(CARDS, [['Thrifty Golem', 'Trinket', 'Gold Idol', 'Bears']]).put(0, 'Trinket', 'Gold Idol', 'Bears').act({ kind: 'start' });
    const cost = spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Thrifty Golem'));
    expect(cost?.total).toBe(4);
    expect(cost?.lines).toEqual(['{6}', '− 2 (affinity for artifacts)', '= 4']);
    float(g, { C: 4 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Thrifty Golem') });
    expect(left(g)).toBe(0);
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
  });

  it('offering (702.48a): sacrifice an artifact, its mana cost comes off; and it may be cast at instant speed that way', () => {
    // Ana holds the Dragon on Gabo's turn: with an artifact to offer she gets priority and may cast it.
    const g = new LiveTable(CARDS, [['Forest'], ['Forge Dragon', 'Gold Idol']], { 'Forge Dragon': DRAGON }).put(1, 'Gold Idol').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1);
    g.t = { ...g.t, rules: { ...g.snap, pool: { 1: { R: 2, C: 2 } } } as never };
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Forge Dragon', 1) });
    const q = g.question!;
    if (q.kind !== 'choose_objects') throw new Error('offering not asked');
    // Without the offering it can't be cast now.
    expect(g.refusal({ kind: 'answer', seat: 1, answer: [] })).toMatch(/only be cast with its offering/);
    g.act({ kind: 'answer', seat: 1, answer: q.among });
    // {4}{R}{R}{R} less the Idol's {2}{R} is {2}{R}{R}: exactly the floating mana.
    expect(names(g, 'graveyard', 1)).toEqual(['Gold Idol']);
    expect(poolTotal(g.snap.pool?.['1'])).toBe(0);
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
    expect(g.stackNames()).toEqual(['Forge Dragon']);
    // With nothing to offer, it is a sorcery-speed creature spell.
    const h = new LiveTable(CARDS, [['Forge Dragon', 'Bears'], ['Forest']], { 'Forge Dragon': DRAGON }).act({ kind: 'start' });
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Bears'), pay: { self: true } });
    expect(h.refusal({ kind: 'cast', seat: 0, iid: h.hand('Forge Dragon'), pay: { self: true } })).toMatch(/stack is empty/);
  });
});

describe('extra costs chosen while casting', () => {
  it('kicker (702.33): the kicker cost is charged, and the spell knows it was kicked', () => {
    const g = new LiveTable(CARDS, [['Growth Rune', 'Growth Rune']], { 'Growth Rune': RUNE }).act({ kind: 'start' });
    float(g, { G: 5 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Growth Rune') });
    expect(g.question).toMatchObject({ kind: 'pay' });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(left(g)).toBe(1);
    resolveStack(g);
    expect(g.t.players[0].life).toBe(45);
    // Not kicked: only {G}.
    float(g, { G: 5 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Growth Rune') });
    g.act({ kind: 'answer', seat: 0, answer: false });
    expect(left(g)).toBe(4);
    resolveStack(g);
    expect(g.t.players[0].life).toBe(46);
  });

  it('escalate {1} (702.120a): {1} more for each mode beyond the first', () => {
    const g = new LiveTable(CARDS, [['Three Wishes']]).act({ kind: 'start' });
    float(g, { W: 1, C: 5 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Three Wishes'), modes: [0, 1, 2] });
    // {1}{W} plus {1}{1}.
    expect(left(g)).toBe(2);
    resolveStack(g);
    expect(g.t.players[0].life).toBe(47);
  });

  it('spree (702.172a): each chosen mode\'s own cost is added', () => {
    const g = new LiveTable(CARDS, [['Wild Spree', 'Wild Spree']], { 'Wild Spree': SPREE }).act({ kind: 'start' });
    float(g, { R: 2, C: 2 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wild Spree'), modes: [0, 1] });
    // {R} + {2} + {R}.
    expect(left(g)).toBe(0);
    resolveStack(g);
    expect(g.t.players[0].life).toBe(45);
    float(g, { R: 2, C: 2 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wild Spree'), modes: [1] });
    expect(left(g)).toBe(2);
  });
});
