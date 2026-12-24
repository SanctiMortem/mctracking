/**
 * Judges council, area `casting` (601, 602, 118): regression tests. Made-up cards with records given directly;
 * council records are read by card name. Each test starts with the finding's id.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import { spellCost, spellPart } from '@/rules/engine/costs';
import { timingProblem } from '@/rules/engine/timing';
import { cast, type CardSpec, kw, names, notes, picking, printed, rec, settle, setup, spell, table } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const draw = (n: number): Effect => ({ kind: 'draw', who: 'you', amount: n }) as Effect;
const gain = (amount: unknown): Effect => ({ kind: 'gain_life', who: 'you', amount }) as Effect;
const HAND = { ref: 'cards_in_hand', who: 'you' };
const costChange = (what: object, delta: string, more: object = {}): Ability => ({ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', ...what }, delta, who: 'any', ...more } }) as unknown as Ability;
const SPELLS = { noun: 'spell' };
const ABILITIES = { noun: 'ability', abilityKind: 'activated' };

const CARDS: Record<string, CardSpec> = {
  Tally: ['Instant', '', undefined, 1, '{U}'],
  Lure: ['Sorcery', '', undefined, 1, '{U}'],
  Whirl: ['Sorcery', '', undefined, 1, '{U}'],
  Yard: ['Enchantment', '', undefined, 1],
  Weigher: ['Enchantment', '', undefined, 1],
  Cheaper: ['Enchantment', '', undefined, 1],
  Dearer: ['Enchantment', '', undefined, 1],
  Gizmo: ['Artifact', '', undefined, 1],
  Blast: ['Instant', '', undefined, 1, '{X}{R}'],
  Axe: ['Instant', '', undefined, 1, '{R}'],
  Cascader: ['Creature — Elf', '', ['3', '2'], 4, '{4}'],
  Present: ['Sorcery', '', undefined, 1, '{W}'],
  Troop: ['Creature — Soldier', '', ['1', '1'], 1, '{W}'],
  Deal: ['Sorcery', '', undefined, 1, '{W}'],
};
const g2 = (hand: string[], records: Record<string, CardBehaviour>, other: string[] = ['Bear']) => table(CARDS, [hand, other], records);
const field = (g: LiveTable, seat: number, ...cards: string[]) => setup(g, { type: 'move', seat, iids: cards.map((n) => g.hand(n, seat)), to: 'battlefield' });

// ─── Cards on the stack aren't in the zone they were cast from (601.2a) ───────

it('casting-08: a spell being resolved is not one of the cards in your hand', () => {
  const g = g2(['Tally', 'Bear', 'Bear'], { Tally: spell('Tally', [gain(HAND)]) });
  g.act({ kind: 'start' });
  cast(g, 'Tally');
  const before = g.t.players[0].life;
  settle(g);
  expect(g.t.players[0].life - before).toBe(2);
});

it('casting-X02: "draw a card, then … the number of cards in your hand" counts the card just drawn, and not the spell', () => {
  const g = g2(['Tally', 'Bear', ...Array(5).fill('Forest')], { Tally: spell('Tally', [draw(1), gain(HAND)]) });
  setup(g, { type: 'move', seat: 0, iids: g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Forest'), to: 'library' });
  g.act({ kind: 'start' });
  const life = g.t.players[0].life;
  cast(g, 'Tally');
  settle(g);
  expect(g.t.players[0].life - life).toBe(2);
});

it('casting-07: shuffling the hand and graveyard into the library leaves the spell itself on the stack: it ends in the graveyard', () => {
  const g = g2(['Whirl', 'Bear', 'Ogre'], { Whirl: spell('Whirl', [{ kind: 'shuffle', who: 'you', zones: ['hand', 'graveyard'] } as unknown as Effect]) });
  g.act({ kind: 'start' });
  cast(g, 'Whirl');
  settle(g);
  expect(names(g, 'library')).not.toContain('Whirl');
  expect(names(g, 'graveyard')).toEqual(['Whirl']);
});

it('casting-X01: a keyword given to cards in the graveyard is not given to permanents', () => {
  const g = g2(['Yard', 'Bear'], { Yard: rec('Yard', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], zone: 'graveyard', controller: 'you' }, keywords: ['escape'], layer: '6' } } as unknown as Ability]) });
  field(g, 0, 'Yard', 'Bear');
  g.act({ kind: 'start' });
  const bear = g.t.players[0].zones.battlefield.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Bear')!;
  expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(bear)?.keywords ?? []).not.toContain('escape');
});

// ─── The total cost (601.2f) ──────────────────────────────────────────────────

it('casting-04: a cost change that looks at the mana value counts the X chosen (202.3e)', () => {
  const g = g2(['Blast', 'Weigher'], {
    Blast: spell('Blast', [gain('X')]),
    Weigher: rec('Weigher', [costChange({ ...SPELLS, stat: { stat: 'mana_value', op: '>=', value: 4 } }, '+{2}')]),
  });
  field(g, 0, 'Weigher');
  g.act({ kind: 'start' });
  const total = (x: number) => spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Blast', 0), x)!.total;
  expect(total(2)).toBe(3);
  expect(total(3)).toBe(6);
});

it.each([[['Dearer', 'Cheaper']], [['Cheaper', 'Dearer']]])('casting-05: an activation cost takes every increase before any reduction (%j)', (order) => {
  const g = g2(['Gizmo', ...order], {
    Gizmo: rec('Gizmo', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [gain(1)], isManaAbility: false } as Ability]),
    Dearer: rec('Dearer', [costChange(ABILITIES, '+{1}')]),
    Cheaper: rec('Cheaper', [costChange(ABILITIES, '-{2}')]),
  });
  field(g, 0, 'Gizmo');
  for (const n of order) field(g, 0, n);
  g.act({ kind: 'start' });
  const life = g.t.players[0].life;
  g.act({ kind: 'activate', seat: 0, iid: g.t.players[0].zones.battlefield[0], index: 0 });
  expect(notes(g)).toMatch(/pay \{0\}/);
  expect(notes(g)).not.toMatch(/no mana was paid/);
  settle(g);
  expect(g.t.players[0].life - life).toBe(1);
});

it("casting-05: the ability's own reduction also comes after another permanent's increase", () => {
  const g = g2(['Gizmo', 'Dearer'], {
    Gizmo: rec('Gizmo', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], costChange: { delta: '-{2}' }, effects: [gain(1)], isManaAbility: false } as unknown as Ability]),
    Dearer: rec('Dearer', [costChange(ABILITIES, '+{1}')]),
  });
  field(g, 0, 'Gizmo', 'Dearer');
  g.act({ kind: 'start' });
  g.act({ kind: 'activate', seat: 0, iid: g.t.players[0].zones.battlefield[0], index: 0 });
  expect(notes(g)).toMatch(/pay \{0\}/);
});

const AXE = rec('Axe', [{ kind: 'spell', additionalCosts: [{ kind: 'one_of', options: [[{ kind: 'discard', amount: 1 }], [{ kind: 'mana', mana: '{5}' }]] }], effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }] } as unknown as Ability]);
const axeTable = () => {
  const g = g2(['Axe', 'Ogre', 'Cheaper'], { Axe: AXE, Cheaper: rec('Cheaper', [costChange(SPELLS, '-{1}')]) });
  field(g, 0, 'Cheaper');
  field(g, 1, 'Bear');
  g.act({ kind: 'start' });
  return g;
};

it('casting-02: a mana option of an additional cost is part of the total, so a reduction takes it off; it is chosen before the targets', () => {
  const g = axeTable();
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Axe', 0) });
  expect(g.question).toMatchObject({ kind: 'choose_option', options: ['discard a card', 'pay {5}'] });
  g.act({ kind: 'answer', seat: 0, answer: 1 as never });
  settle(g, picking(g, 'Bear'));
  expect(notes(g)).toMatch(/no mana was paid for \{4\}\{R\}/);
  expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
  expect(names(g, 'hand')).toEqual(['Ogre']);
});

it('casting-02: the other option is still paid as the cost, and the choice can come with the cast', () => {
  const g = axeTable();
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Axe', 0), info: { costChoice: 0 }, pay: { self: true } });
  expect(g.question?.kind).toBe('choose_objects');
  settle(g, picking(g, 'Ogre', 'Bear'));
  expect(names(g, 'graveyard').sort()).toEqual(['Axe', 'Ogre']);
  expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
});

// ─── Casting as an effect resolves (608.2g, 118.9d) ───────────────────────────

const freeFromHand = { kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'hand' } } as unknown as Effect;

it('casting-03: gift is offered for a spell cast as an effect resolves', () => {
  const g = g2(['Deal', 'Present'], { Deal: spell('Deal', [freeFromHand]), Present: rec('Present', [kw('gift', 'a card'), { kind: 'spell', effects: [gain(3)] }]) });
  g.act({ kind: 'start' });
  cast(g, 'Deal');
  const asked: string[] = [];
  settle(g, (q) => { asked.push(q.text ?? ''); return q.kind === 'choose_objects' ? q.among.slice(0, 1) : true; });
  expect(asked.join('\n')).toMatch(/promise which opponent the gift/);
});

it('casting-03: squad is offered there too, and paid', () => {
  const g = g2(['Deal', 'Troop'], { Deal: spell('Deal', [freeFromHand]), Troop: rec('Troop', [kw('squad', '{2}')]) });
  g.act({ kind: 'start' });
  cast(g, 'Deal');
  const asked: string[] = [];
  settle(g, (q) => { asked.push(q.text ?? ''); return q.kind === 'number' ? 1 : q.kind === 'choose_objects' ? q.among.slice(0, 1) : true; });
  expect(asked.join('\n')).toMatch(/squad \{2\}/);
  expect(names(g, 'battlefield')).toEqual(['Troop', 'Troop']);
  expect(notes(g)).toMatch(/\{2\}/);
});

// ─── The rule a refusal names ─────────────────────────────────────────────────

it.each([['Creature — Bear', '302.1'], ['Artifact Creature — Golem', '302.1'], ['Legendary Planeswalker — Bear', '306.1'], ['Battle — Siege', '310.1'], ['Enchantment', '303.1'], ['Artifact', '301.1'], ['Sorcery', '307.1']])('casting-10: %s cast at the wrong time names rule %s', (typeLine, rule) => {
  const g = g2(['Bear'], {});
  g.act({ kind: 'start' });
  const later = { ...g.t, activeSeat: 1 };
  expect(timingProblem({ table: later, overlay: g.snap.overlay }, { stack: g.snap.stack, pending: null } as never, g.behaviourOf, 0, g.hand('Bear', 0), { kind: 'cast', typeLine })).toContain(rule);
});

// ─── The part of a card being cast (712.6e, 712.11b, 709.3b) ──────────────────

it('open-07: a back face is priced as itself: changes that fit that face apply, the ones that fit only the front do not', () => {
  const g = g2(['Bear', 'Cheaper', 'Dearer'], {
    Cheaper: rec('Cheaper', [costChange({ ...SPELLS, types: ['artifact'] }, '-{1}')]),
    Dearer: rec('Dearer', [costChange({ ...SPELLS, types: ['creature'] }, '+{3}')]),
  });
  printed(g, 'Bear', { typeLine: 'Creature — Bear // Artifact', manaCost: '{1}{G}', faces: [{ name: 'Bear', typeLine: 'Creature — Bear', oracleText: '', manaCost: '{1}{G}' }, { name: 'Horn', typeLine: 'Artifact', oracleText: '', manaCost: '{4}{R}', colors: ['R'] }] as never, layout: 'modal_dfc' } as never);
  field(g, 0, 'Cheaper', 'Dearer');
  g.act({ kind: 'start' });
  const bear = g.hand('Bear', 0);
  const def = g.t.defs[g.t.cards[bear].defId];
  const back = spellPart(def, { back: true })!;
  expect(back).toMatchObject({ name: 'Horn', manaValue: 5, colors: ['R'], face: 1 });
  expect(spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, bear, 0, { mana: '{4}{R}', label: 'Horn' }, [], { spell: back })!.total).toBe(4);
  g.act({ kind: 'cast', seat: 0, iid: bear, info: { face: 1 } });
  expect(notes(g)).toMatch(/no mana was paid for \{3\}\{R\}/);
});
