/**
 * Judges council, area `casting` (601, 602, 118): regression tests. Made-up cards with records given directly;
 * council records are read by card name. Each test starts with the finding's id.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import RECORDS from '@/rules/data/records.json';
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
  expect(asked.join('\n')).toMatch(/promise which opponent the gift\? .*If you do, that player draws 1 card/);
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

// ─── Targets before costs (601.2c, 601.2f, 601.2i) ────────────────────────────

const KILL = { kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } } as unknown as Effect;
const taxTable = (tax: Ability) => {
  const g = table({ ...CARDS, Guard: ['Creature — Bird', '', ['1', '4'], 3] }, [['Lure'], ['Guard', 'Bear']], { Lure: spell('Lure', [KILL]), Guard: rec('Guard', [tax]) });
  field(g, 1, 'Guard', 'Bear');
  g.act({ kind: 'start' });
  return g;
};
const targetTax = (delta: string, more: object = {}) => costChange({ ...SPELLS, targets: { quantifier: 'this' } }, delta, { who: 'opponent', ...more });

it.each([['Guard', '{2}{U}'], ['Bear', '{U}']])('casting-01: a spell that targets %s costs %s: the targets come before the total', (name, cost) => {
  const g = taxTable(targetTax('+{2}'));
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Lure') });
  expect(g.question).toMatchObject({ kind: 'choose_objects', aim: { slot: 't0' } });
  settle(g, picking(g, name));
  expect(notes(g)).toContain(`no mana was paid for ${cost};`);
  expect(names(g, 'graveyard', 1)).toEqual([name]);
});

it('casting-01: an additional cost in life for targeting it is paid by the caster', () => {
  const g = taxTable(targetTax('', { extraCosts: [{ kind: 'pay_life', amount: 3 }] }));
  const life = g.t.players[0].life;
  cast(g, 'Lure', 0, [g.field('Guard', 1)[0]]);
  expect(g.t.players[0].life).toBe(life - 3);
  settle(g);
  expect(names(g, 'graveyard', 1)).toEqual(['Guard']);
});

it("casting-01: the tax a permanent gives to creatures with flying (Jubilant Skybonder's record): each flyer targeted counts, others don't", () => {
  const sky = Object.values(RECORDS as unknown as Record<string, CardBehaviour>).find((r) => r.name === 'Jubilant Skybonder')!;
  const start = () => {
    const g = table({ ...CARDS, 'Jubilant Skybonder': ['Creature — Human Wizard', '', ['2', '2'], 3], Bird: ['Creature — Bird', '', ['1', '1'], 1] }, [['Lure'], ['Jubilant Skybonder', 'Bird', 'Bear']], {
      Lure: spell('Lure', [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'], count: 2, min: 1 } } as unknown as Effect]), 'Jubilant Skybonder': sky, Bird: rec('Bird', [kw('flying')]) });
    field(g, 1, 'Jubilant Skybonder', 'Bird', 'Bear');
    g.act({ kind: 'start' });
    return g;
  };
  for (const [targets, cost] of [[['Bird', 'Jubilant Skybonder'], '{4}{U}'], [['Bird', 'Bear'], '{2}{U}'], [['Bear'], '{U}']] as const) {
    const g = start();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Lure') });
    g.act({ kind: 'answer', seat: 0, answer: targets.map((n) => g.field(n, 1)[0]) as never });
    settle(g);
    expect(notes(g)).toContain(`no mana was paid for ${cost};`);
  }
});

it('casting-01: before the targets are known the price says what each could add', () => {
  const g = taxTable(targetTax('+{2}'));
  const sc = spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Lure'))!;
  expect(sc.total).toBe(1);
  expect(sc.ifTargets).toEqual([{ iid: g.field('Guard', 1)[0], name: 'Guard', mana: '{2}', other: [] }]);
});

it('casting-09: "whenever you cast a spell that targets a permanent, gain control of those permanents" sees the targets', () => {
  const g = table({ ...CARDS, Thief: ['Enchantment', '', undefined, 1] }, [['Lure', 'Whirl', 'Thief'], ['Bear', 'Ogre']], {
    Lure: spell('Lure', [{ kind: 'tap', what: { quantifier: 'target', types: ['creature'] } } as unknown as Effect]),
    Whirl: spell('Whirl', [draw(1)]),
    Thief: rec('Thief', [{ kind: 'triggered', event: { on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell', targets: { quantifier: 'one_or_more', noun: 'permanent' } } }, effects: [{ kind: 'gain_control', what: { quantifier: 'that', noun: 'permanent' }, duration: 'permanent' }] } as unknown as Ability]),
  });
  field(g, 0, 'Thief');
  field(g, 1, 'Bear', 'Ogre');
  g.act({ kind: 'start' });
  cast(g, 'Whirl');
  expect(g.stackNames()).toEqual(['Whirl']);
  settle(g);
  const bear = g.field('Bear', 1)[0];
  cast(g, 'Lure', 0, [bear]);
  expect(g.stackNames()).toEqual(['Lure', 'Thief']);
  settle(g);
  expect(g.t.cards[bear].controller).toBe(0);
  expect(g.t.cards[g.field('Ogre', 1)[0]].controller).toBe(1);
});

// ─── The division is announced with the targets (601.2d, 603.3d) ──────────────

const divided = (amount: unknown): Effect => ({ kind: 'damage', to: { quantifier: 'any_number_target', types: ['creature'] }, amount, divided: true }) as unknown as Effect;
const divideTable = (records: Record<string, CardBehaviour>, hand: string[]) => {
  const g = table({ ...CARDS, Titan: ['Creature — Giant', '', ['6', '6'], 6] }, [hand, ['Ogre', 'Bear', 'Elf']], records);
  field(g, 1, 'Ogre', 'Bear', 'Elf');
  g.act({ kind: 'start' });
  return g;
};
const hurt = (g: LiveTable, iid: string) => g.snap.overlay.damage?.[iid] ?? 0;

it('casting-06: a spell announces its division as it is cast; a target gone loses its share, the other gets only its own', () => {
  const g = divideTable({ Blast: spell('Blast', [divided('X')]), Axe: spell('Axe', [KILL]) }, ['Blast', 'Axe']);
  const [ogre, bear] = [g.field('Ogre', 1)[0], g.field('Bear', 1)[0]];
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Blast'), info: { x: 4 }, pay: { self: true } });
  g.act({ kind: 'answer', seat: 0, answer: [ogre, bear] as never });
  expect(g.question).toMatchObject({ kind: 'divide', total: 4 });
  expect(g.refusal({ kind: 'answer', seat: 0, answer: [4, 0] as never })).toMatch(/601\.2d/);
  g.act({ kind: 'answer', seat: 0, answer: [3, 1] as never });
  expect(g.snap.stack.items[0].division).toEqual({ t0: [3, 1] });
  cast(g, 'Axe', 0, [bear]);
  const later: string[] = [];
  settle(g, (q) => { later.push(q.kind); return true; });
  expect(later).toEqual([]);
  expect(hurt(g, ogre)).toBe(3);
});

it('casting-06: no more targets than there is damage, and one target takes it all', () => {
  const g = divideTable({ Blast: spell('Blast', [divided('X')]) }, ['Blast']);
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Blast'), info: { x: 2 }, pay: { self: true } });
  expect(g.question).toMatchObject({ kind: 'choose_objects', max: 2 });
  const ogre = g.field('Ogre', 1)[0];
  g.act({ kind: 'answer', seat: 0, answer: [ogre] as never });
  expect(g.question).toBeUndefined();
  settle(g);
  expect(hurt(g, ogre)).toBe(2);
});

it('casting-06: giving up the division takes the spell back', () => {
  const g = divideTable({ Blast: spell('Blast', [divided(4)]) }, ['Blast']);
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Blast'), info: { x: 0 }, pay: { self: true } });
  g.act({ kind: 'answer', seat: 0, answer: [g.field('Ogre', 1)[0], g.field('Bear', 1)[0]] as never });
  expect(g.question?.kind).toBe('divide');
  g.act({ kind: 'cancel', seat: 0 });
  expect(g.snap.pending).toBeUndefined();
  expect(g.stackNames()).toEqual([]);
  expect(names(g, 'hand')).toContain('Blast');
});

it('open-06: a trigger announces its division as it is put on the stack (603.3d)', () => {
  const g = divideTable({ Titan: rec('Titan', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [divided(4)] } as unknown as Ability]) }, ['Titan']);
  const [ogre, bear] = [g.field('Ogre', 1)[0], g.field('Bear', 1)[0]];
  cast(g, 'Titan');
  while (!g.snap.pending) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  g.act({ kind: 'answer', seat: 0, answer: [ogre, bear] as never });
  expect(g.question).toMatchObject({ kind: 'divide', total: 4 });
  g.act({ kind: 'answer', seat: 0, answer: [2, 2] as never });
  expect(g.snap.stack.items[0]).toMatchObject({ kind: 'triggered', division: { t0: [2, 2] } });
  settle(g);
  expect(hurt(g, ogre)).toBe(2);
  expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
});

it('casting-06: distributed counters are announced the same way', () => {
  const g = divideTable({ Lure: spell('Lure', [{ kind: 'add_counters', what: { quantifier: 'target', count: 2, min: 1, types: ['creature'] }, counter: '+1/+1', amount: 3, distribute: true } as unknown as Effect]) }, ['Lure']);
  const [ogre, bear] = [g.field('Ogre', 1)[0], g.field('Bear', 1)[0]];
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Lure'), pay: { self: true } });
  g.act({ kind: 'answer', seat: 0, answer: [ogre, bear] as never });
  g.act({ kind: 'answer', seat: 0, answer: [1, 2] as never });
  settle(g);
  expect([g.t.cards[ogre].counters['+1/+1'], g.t.cards[bear].counters['+1/+1']]).toEqual([1, 2]);
});

// open-13, for "pay life equal to its mana value rather than its mana cost".
it('open-13: paying life instead of the mana cost at exactly that much life: the target is chosen, then the player loses (119.4, 704.3)', () => {
  const g = table({ ...CARDS, Vault: ['Enchantment', '', undefined, 1], Dart: ['Instant', '', undefined, 2, '{1}{R}'] }, [['Vault', 'Dart'], ['Bear']], {
    Vault: rec('Vault', [{ kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'card', exiledWith: 'this' }, zone: 'exile', mode: 'play', lifeForCost: true } } as unknown as Ability]),
    Dart: spell('Dart', [KILL]),
  });
  field(g, 0, 'Vault');
  field(g, 1, 'Bear');
  g.act({ kind: 'start' });
  const dart = g.hand('Dart');
  setup(g, { type: 'move', seat: 0, iids: [dart], to: 'exile' }, { type: 'life', seat: 0, delta: 2 - g.t.players[0].life });
  g.t = { ...g.t, cards: { ...g.t.cards, [dart]: { ...g.t.cards[dart], chosen: { exiledWith: g.field('Vault')[0] } } } };
  g.act({ kind: 'cast', seat: 0, iid: dart });
  expect(g.t.players[0].life).toBe(0);
  expect(g.t.players[0].lost).toBeFalsy();
  g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] as never });
  expect(g.t.players[0].lost).toBeTruthy();
});
