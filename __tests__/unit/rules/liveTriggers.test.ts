/**
 * Trigger detection at the live table (judge-sim round 2: R03, R21, and the events the detector
 * never matched): face-down permanents have no abilities (708.2), only the face that is up triggers
 * (712.8), an optional trigger is asked not noted (603.5), and the events the vocabulary had but
 * nothing reported: leaving a graveyard, milling, becoming a target, activating an ability, a spell
 * copied, a player attacked, entering untapped, Saga chapters (714).
 * Cards are made up; their records are written here in the engine's vocabulary.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour, TriggerEvent } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const gain = (n: number) => ({ kind: 'gain_life' as const, who: 'you' as const, amount: n });
const record = (name: string, ...abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as CardBehaviour;
const listens = (name: string, event: TriggerEvent, n = 1, extra: Partial<Extract<Ability, { kind: 'triggered' }>> = {}) =>
  record(name, { kind: 'triggered', event, effects: [gain(n)], ...extra });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2']],
  'Slow Bear': ['Creature — Bear', 'This creature enters tapped.', ['2', '2']],
  Mourner: ['Creature — Cleric', 'Whenever a creature dies, you gain 1 life.', ['1', '1']],
  Tome: ['Artifact', '{T}: You gain 1 life.'],
  Scribe: ['Creature — Wizard', 'Whenever a creature dies, you may draw a card.', ['1', '1']],
  Grow: ['Instant', 'Target creature gets +1/+1 until end of turn.'],
  Heal: ['Instant', 'You gain 5 life.'],
  Watcher: ['Enchantment', ''],
  Tale: ['Enchantment — Saga', ''],
  Twin: ['Creature — Werewolf', '', ['2', '2']],
};
const life = (g: LiveTable) => g.t.players[0].life;
const solo = (hand: string[], overrides: Record<string, CardBehaviour> = {}) => new LiveTable(CARDS, [hand], overrides);
const byHand = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => g.act({ kind: 'manual', seat: 0, events });
const resolve = (g: LiveTable) => { for (let i = 0; i < 12 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 }); return g; };

describe('face-down permanents have no abilities (708.2, R03)', () => {
  it("a face-down creature's hidden trigger doesn't fire; face up again, it does", () => {
    const g = solo(['Mourner', 'Bear', 'Bear']).put(0, 'Mourner', 'Bear', 'Bear').act({ kind: 'start' });
    const [mourner] = g.field('Mourner');
    const [b1, b2] = g.field('Bear');
    byHand(g, { type: 'flip', seat: 0, iid: mourner, faceDown: true });
    byHand(g, { type: 'move', seat: 0, iids: [b1], to: 'graveyard' });
    expect(g.stackNames()).toEqual([]);
    expect(life(g)).toBe(40);
    byHand(g, { type: 'flip', seat: 0, iid: mourner, faceDown: false });
    byHand(g, { type: 'move', seat: 0, iids: [b2], to: 'graveyard' });
    resolve(g);
    expect(life(g)).toBe(41);
  });

  it("a face-down permanent can't activate its hidden card's abilities, mana abilities included", () => {
    const g = solo(['Tome', 'Forest']).put(0, 'Tome', 'Forest').act({ kind: 'start' });
    const [tome] = g.field('Tome');
    const [forest] = g.field('Forest');
    byHand(g, { type: 'flip', seat: 0, iid: tome, faceDown: true }, { type: 'flip', seat: 0, iid: forest, faceDown: true });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: tome, index: 0 })).toMatch(/no abilities \(708\.2\)/);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: forest, index: 0 })).toMatch(/no abilities \(708\.2\)/);
    expect(g.refusal({ kind: 'put_ability', seat: 0, iid: tome, index: 0 })).toMatch(/no abilities \(708\.2\)/);
    // The refusal never names the hidden card.
    expect(g.refusal({ kind: 'activate', seat: 0, iid: tome, index: 0 })).not.toMatch(/Tome/);
    byHand(g, { type: 'flip', seat: 0, iid: tome, faceDown: false });
    g.act({ kind: 'activate', seat: 0, iid: tome, index: 0 });
    resolve(g);
    expect(life(g)).toBe(41);
  });
});

describe('only the face that is up has abilities (712.8, R21)', () => {
  const TWIN = { oracleId: 'Twin', name: 'Twin', source: 'council', version: 1, schema: 1, faces: [
    { name: 'Twin', abilities: [] },
    { name: 'Twin Beast', abilities: [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'] } }, effects: [gain(1)] }] },
  ] } as unknown as CardBehaviour;

  it("the back face's trigger waits until the card has transformed", () => {
    const g = solo(['Twin', 'Bear', 'Bear'], { Twin: TWIN }).put(0, 'Twin', 'Bear', 'Bear');
    // A double-faced card: give the made-up def its two faces.
    const face = (name: string) => ({ name, typeLine: 'Creature — Werewolf', oracleText: '', imageNormal: null, imageSmall: null });
    g.t = { ...g.t, defs: { ...g.t.defs, Twin: { ...g.t.defs.Twin, faces: [face('Twin'), face('Twin Beast')] } } };
    g.act({ kind: 'start' });
    const [twin] = g.field('Twin');
    const [b1, b2] = g.field('Bear');
    byHand(g, { type: 'move', seat: 0, iids: [b1], to: 'graveyard' });
    expect(g.stackNames()).toEqual([]);
    byHand(g, { type: 'transform', seat: 0, iid: twin });
    byHand(g, { type: 'move', seat: 0, iids: [b2], to: 'graveyard' });
    resolve(g);
    expect(life(g)).toBe(41);
  });
});

describe('an optional trigger is asked as it resolves, not left as a note (603.5)', () => {
  it('"you may draw a card": no "optional" note; the question comes on resolution', () => {
    const g = solo(['Scribe', 'Bear']).put(0, 'Scribe', 'Bear').act({ kind: 'start' });
    byHand(g, { type: 'move', seat: 0, iids: g.field('Bear'), to: 'graveyard' });
    expect(g.snap.notes.join('\n')).not.toMatch(/optional/);
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'may' });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
    expect(g.snap.notes.join('\n')).not.toMatch(/optional/);
  });
});

describe('events the detector now sees', () => {
  it('a creature card leaving your graveyard', () => {
    const g = solo(['Watcher', 'Bear'], { Watcher: listens('Watcher', { on: 'leaves_graveyard', what: { quantifier: 'a', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' } }) });
    g.put(0, 'Watcher', 'Bear').act({ kind: 'start' });
    const [bear] = g.field('Bear');
    byHand(g, { type: 'move', seat: 0, iids: [bear], to: 'graveyard' });
    expect(g.stackNames()).toEqual([]);
    byHand(g, { type: 'move', seat: 0, iids: [bear], to: 'hand' });
    resolve(g);
    expect(life(g)).toBe(41);
    // A land leaving the graveyard isn't a creature card.
    const forest = g.t.players[0].zones.library[0];
    byHand(g, { type: 'move', seat: 0, iids: [forest], to: 'graveyard' });
    byHand(g, { type: 'move', seat: 0, iids: [forest], to: 'hand' });
    expect(g.stackNames()).toEqual([]);
  });

  it('milling: once per card milled', () => {
    const g = solo(['Watcher'], { Watcher: listens('Watcher', { on: 'mills', who: 'you' }) }).put(0, 'Watcher').act({ kind: 'start' });
    byHand(g, { type: 'mill', seat: 0, count: 2 });
    expect(g.stackNames()).toEqual(['Watcher', 'Watcher']);
    resolve(g);
    expect(life(g)).toBe(42);
  });

  it('becoming the target of a spell', () => {
    const g = solo(['Bear', 'Grow', 'Grow'], { Bear: listens('Bear', { on: 'becomes_target', what: { quantifier: 'this' }, by: 'spell' }) });
    g.put(0, 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grow') });
    if (g.question) g.act({ kind: 'answer', seat: 0, answer: g.field('Bear') });
    expect(g.stackNames()).toEqual(['Grow', 'Bear']);
    resolve(g);
    expect(life(g)).toBe(41);
  });

  it('activating an ability that isn\'t a mana ability (a mana ability doesn\'t count)', () => {
    const g = solo(['Watcher', 'Tome', 'Forest'], { Watcher: listens('Watcher', { on: 'activates', who: 'you', manaAbility: false }, 2) });
    g.put(0, 'Watcher', 'Tome', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    expect(g.stackNames()).toEqual([]);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Tome')[0], index: 0 });
    expect(g.stackNames()).toEqual(['Tome', 'Watcher']);
    resolve(g);
    expect(life(g)).toBe(43);
  });

  it('"cast or copy": a copy of a spell counts (magecraft)', () => {
    const echo = record('Echo', { kind: 'spell', effects: [{ kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell', anyTypes: ['instant', 'sorcery'] } }] });
    const cards = { ...CARDS, Echo: ['Instant', ''] as CardSpec };
    const g = new LiveTable(cards, [['Watcher', 'Heal', 'Echo']], { Echo: echo, Watcher: listens('Watcher', { on: 'cast', what: { quantifier: 'a', noun: 'spell', anyTypes: ['instant', 'sorcery'] }, who: 'you', orCopy: true }) });
    g.put(0, 'Watcher').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal') });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Echo') });
    if (g.question) g.act({ kind: 'answer', seat: 0, answer: [g.snap.stack.items.find((i) => i.source.name === 'Heal')!.id] });
    // Two casts so far: two triggers. They resolve, then Echo copies Heal: a third.
    resolve(g);
    // Heal ×2 (the spell and its copy) = 10, three Watcher triggers = 3.
    expect(life(g)).toBe(53);
  });

  it('"enters untapped": a creature that enters tapped doesn\'t count', () => {
    const g = solo(['Watcher', 'Bear', 'Slow Bear'], { Watcher: listens('Watcher', { on: 'enters', what: { quantifier: 'a', types: ['creature'] }, untapped: true }) });
    g.put(0, 'Watcher').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Slow Bear') });
    resolve(g);
    expect(g.t.cards[g.field('Slow Bear')[0]].tapped).toBe(true);
    expect(life(g)).toBe(40);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear') });
    resolve(g);
    expect(life(g)).toBe(41);
  });

  it('a player being attacked, and damage dealt to an opponent', () => {
    const g = solo(['Watcher', 'Tome', 'Bear'], {
      Watcher: listens('Watcher', { on: 'player_attacked', who: 'any' }),
      Tome: listens('Tome', { on: 'dealt_damage', what: 'each_opponent' }, 3),
    });
    g.put(0, 'Watcher', 'Tome', 'Bear').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bear') });
    expect(g.stackNames()).toEqual(['Watcher']);
    for (let i = 0; i < 20 && g.t.step !== 'main2' && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.overlay.goldfish?.life).toBe(38);
    expect(life(g)).toBe(44);
  });
});

describe('Sagas (714)', () => {
  const TALE = record('Tale',
    { kind: 'triggered', event: { on: 'chapter', chapters: [1] }, effects: [gain(1)] },
    { kind: 'triggered', event: { on: 'chapter', chapters: [2] }, effects: [gain(2)] });

  it('a lore counter as it enters and after each draw step; chapters trigger; sacrificed after the last one', () => {
    const g = solo(['Tale'], { Tale: TALE }).act({ kind: 'start' });
    const tale = g.hand('Tale');
    g.act({ kind: 'cast', seat: 0, iid: tale });
    g.act({ kind: 'pass', seat: 0 });
    // 714.3a: it entered with a lore counter, and chapter I triggered.
    expect(g.t.cards[tale].counters.lore).toBe(1);
    expect(g.stackNames()).toEqual(['Tale']);
    resolve(g);
    expect(life(g)).toBe(41);
    expect(g.field('Tale')).toEqual([tale]);
    // 714.3b: the next precombat main phase puts the second counter on; chapter II triggers.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.t.step).toBe('main1');
    expect(g.t.cards[tale].counters.lore).toBe(2);
    // 715.4: not sacrificed while its last chapter is on the stack.
    expect(g.field('Tale')).toEqual([tale]);
    resolve(g);
    expect(life(g)).toBe(43);
    expect(g.field('Tale')).toEqual([]);
    expect(g.t.players[0].zones.graveyard).toContain(tale);
  });
});
