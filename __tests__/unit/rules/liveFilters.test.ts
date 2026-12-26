/**
 * Object filters at the live table (judge-sim R11): "attacking" outside combat is false, "that
 * attacked this turn", a stat compared with a number worked out from the table, "has flying or
 * reach", "shares a creature type with this", limits on a whole choice (total mana value), and a
 * filter nobody can check is said out loud instead of quietly dropped.
 * Made-up cards, records written in the engine's vocabulary.
 */
import type { Ability, CardBehaviour, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const record = (name: string, ...abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as CardBehaviour;
const spell = (name: string, ...effects: Effect[]) => record(name, { kind: 'spell', effects });
const destroyEach = (what: Omit<ObjectSpec, 'quantifier'>): Effect => ({ kind: 'destroy', what: { quantifier: 'each', ...what } });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Wolf: ['Creature — Wolf', '', ['3', '3'], 3],
  Giant: ['Creature — Giant', '', ['5', '5'], 5],
  Hawk: ['Creature — Bird', 'Flying', ['1', '1'], 1],
  'Bear Cub': ['Creature — Bear', '', ['1', '1'], 1],
  Recon: ['Instant', 'Untap target attacking creature.'],
  Purge: ['Sorcery', ''],
  Elder: ['Creature — Bear Druid', '', ['1', '1']],
};
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard') => g.t.players[0].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name).sort();
const castAndResolve = (g: LiveTable, name: string) => { g.act({ kind: 'cast', seat: 0, iid: g.hand(name) }); if (!g.snap.pending) g.act({ kind: 'pass', seat: 0 }); return g; };
function attackWith(g: LiveTable, iids: string[]) {
  for (let i = 0; i < 6 && g.t.step !== 'beginning_of_combat' && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
  g.act({ kind: 'answer', seat: 0, answer: iids });
  for (let i = 0; i < 30 && g.t.step !== 'main2' && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
}

describe('combat words outside combat (R11)', () => {
  it('"target attacking creature" has no legal target in a main phase', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Recon']]).put(0, 'Bear').act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Recon') })).toMatch(/no legal target/);
  });

  it('"that attacked this turn": only the creature that attacked, in the second main phase', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Wolf', 'Purge']], { Purge: spell('Purge', destroyEach({ types: ['creature'], attackedThisTurn: true })) }).put(0, 'Bear', 'Wolf').act({ kind: 'start' });
    attackWith(g, g.field('Bear'));
    expect(g.t.step).toBe('main2');
    castAndResolve(g, 'Purge');
    expect(names(g, 'battlefield')).toEqual(['Wolf']);
  });
});

describe('filters the matcher now judges', () => {
  it('a stat compared with a number from the table ("power less than or equal to the number of lands you control")', () => {
    const purge = spell('Purge', destroyEach({ types: ['creature'], stat: { stat: 'power', op: '<=', value: { countOf: { quantifier: 'a', types: ['land'], controller: 'you' } } } }));
    const g = new LiveTable(CARDS, [['Bear', 'Wolf', 'Giant', 'Forest', 'Forest', 'Forest', 'Purge']], { Purge: purge }).put(0, 'Bear', 'Wolf', 'Giant', 'Forest', 'Forest', 'Forest').act({ kind: 'start' });
    castAndResolve(g, 'Purge');
    expect(names(g, 'battlefield').filter((n) => n !== 'Forest')).toEqual(['Giant']);
    expect(g.snap.notes.join('\n')).not.toMatch(/can't check/);
  });

  it('"with flying or reach" and "that shares a creature type with this"', () => {
    const elder = record('Elder', { kind: 'activated', costs: [], isManaAbility: false, effects: [destroyEach({ types: ['creature'], sharesCreatureTypeWith: 'this', notThis: true })] });
    const purge = spell('Purge', destroyEach({ types: ['creature'], hasKeywordAny: ['flying', 'reach'] }));
    const g = new LiveTable(CARDS, [['Bear', 'Wolf', 'Hawk', 'Elder', 'Purge']], { Purge: purge, Elder: elder }).put(0, 'Bear', 'Wolf', 'Hawk', 'Elder').act({ kind: 'start' });
    castAndResolve(g, 'Purge');
    expect(names(g, 'battlefield')).toEqual(['Bear', 'Elder', 'Wolf']);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Elder')[0], index: 0 }).act({ kind: 'pass', seat: 0 });
    expect(names(g, 'battlefield')).toEqual(['Elder', 'Wolf']);
  });

  it('"with total mana value 3 or less": a choice over the limit is refused, with the numbers', () => {
    const purge = spell('Purge', { kind: 'destroy', what: { quantifier: 'any_number_target', types: ['creature'], totalManaValue: { op: '<=', value: 3 } } });
    const g = new LiveTable(CARDS, [['Bear', 'Wolf', 'Bear Cub', 'Purge']], { Purge: purge }).put(0, 'Bear', 'Wolf', 'Bear Cub').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Purge') });
    expect(g.question?.text).toMatch(/mana values must add up to at most 3/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0], g.field('Wolf')[0]] })).toMatch(/add up to 5/);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0], g.field('Bear Cub')[0]] });
    g.act({ kind: 'pass', seat: 0 });
    expect(names(g, 'battlefield')).toEqual(['Wolf']);
  });
});

describe('a filter that compares with the object the trigger is about', () => {
  it('"creature card with lesser mana value than the creature that died": only smaller ones are offered', () => {
    const keeper = record('Elder', { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'], controller: 'you' } },
      effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'another_target', types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you', stat: { stat: 'mana_value', op: '<', value: { stat: 'mana_value', of: { quantifier: 'that' } } } }, to: 'battlefield' }] });
    const g = new LiveTable(CARDS, [['Elder', 'Wolf', 'Bear', 'Giant']], { Elder: keeper }).put(0, 'Elder', 'Wolf', 'Bear', 'Giant').act({ kind: 'start' });
    const [bear] = g.field('Bear');
    const [giant] = g.field('Giant');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear, giant], to: 'graveyard' }] });
    // Two triggers about two different cards: their controller orders them (603.3b).
    if (g.question?.kind === 'order_items') g.act({ kind: 'answer', seat: 0, answer: g.question.items.map((x) => x.id) });
    // The Bear's death (mana value 2) finds nothing smaller: its trigger is removed (603.3d). The Giant's
    // (mana value 5) finds the Bear, its only legal target, and not the Giant itself.
    expect(g.snap.stack.items).toHaveLength(1);
    expect(Object.values(g.snap.stack.items[0].targets).flat()).toEqual([{ iid: bear }]);
    expect(g.snap.notes.join('\n')).not.toMatch(/can't check/);
  });
});

describe('a filter nobody can check is said out loud (R11)', () => {
  it('names the card and the words, and leaves the choice to the players', () => {
    const purge = spell('Purge', destroyEach({ types: ['creature'], other: 'that was dealt damage this turn' }));
    const g = new LiveTable(CARDS, [['Bear', 'Purge']], { Purge: purge }).put(0, 'Bear').act({ kind: 'start' });
    castAndResolve(g, 'Purge');
    expect(g.snap.notes.join('\n')).toMatch(/Purge: the engine can't check "that was dealt damage this turn" — check by hand/);
  });
});
