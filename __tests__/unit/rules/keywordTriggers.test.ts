/**
 * Keywords that are triggered abilities (702.x), spelled out when the catalog is built
 * (rules/engine/keywordAbilities.ts) and played from the phone: the real outcome on the table.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';
import { attack, chars, fish, names, passUntil, pt, resolveStack } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Big Beast': ['Creature — Beast', '', ['5', '5'], 5, '{4}{G}'],
  'Noble Squire': ['Creature — Human', 'Exalted', ['0', '1'], 1, '{G}'],
  'Second Squire': ['Creature — Human', 'Exalted', ['1', '1'], 1, '{W}'],
  'Battle Monk': ['Creature — Monk', 'Prowess', ['1', '2'], 2, '{1}{U}'],
  'Quick Thought': ['Instant', 'You gain 1 life.', undefined, 1, '{U}'],
  'Slime Sage': ['Creature — Ooze', 'Evolve', ['1', '1'], 2, '{1}{G}'],
  'Undying Wolf': ['Creature — Wolf', 'Undying', ['1', '1'], 3, '{2}{R}'],
  'Persistent Twig': ['Creature — Scarecrow', 'Persist', ['2', '2'], 3, '{3}'],
  'Doom': ['Instant', 'Destroy target creature.', undefined, 2, '{1}{B}'],
  'Tithe Ghost': ['Creature — Spirit', 'Afterlife 2', ['1', '1'], 2, '{W}{B}'],
  'World Eater': ['Creature — Eldrazi', 'Annihilator 2', ['7', '7'], 8, '{8}'],
  'War Caller': ['Creature — Goblin', 'Battle cry', ['2', '2'], 3, '{2}{R}'],
  'Old Teacher': ['Creature — Human', 'Mentor', ['3', '3'], 3, '{2}{W}'],
  'Trainee': ['Creature — Human', 'Training', ['1', '2'], 2, '{1}{W}'],
  'Samurai': ['Creature — Human Samurai', 'Bushido 1', ['2', '2'], 2, '{1}{W}'],
  'Servo Maker': ['Creature — Dwarf', 'Fabricate 2', ['1', '1'], 3, '{2}{W}'],
  'Usurper': ['Creature — Dragon', 'Flying\nDethrone', ['5', '5'], 6, '{4}{R}{R}'],
  'Rallying Banner': ['Enchantment', ''],
};
// "Creatures you control have exalted." as a record (the reader doesn't read granted exalted yet).
const BANNER = { oracleId: 'Rallying Banner', name: 'Rallying Banner', source: 'council', version: 1, schema: 1, faces: [{ name: 'Rallying Banner', abilities: [
  { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, keywords: ['exalted'], layer: '6' } },
] }] } as unknown as CardBehaviour;

describe('keyword triggers', () => {
  it('exalted (702.83a): a creature attacking alone gets +1/+1 for each instance; not when two attack', () => {
    const g = new LiveTable(CARDS, [['Bears', 'Noble Squire', 'Second Squire']]).put(0, 'Bears', 'Noble Squire', 'Second Squire').act({ kind: 'start' });
    const bears = g.field('Bears')[0];
    attack(g, [bears]);
    expect(g.snap.stack.items.length).toBe(2);
    resolveStack(g);
    // 2/2 with two exalted triggers hits for 4.
    passUntil(g, 'main2');
    expect(fish(g)).toBe(36);
    const h = new LiveTable(CARDS, [['Bears', 'Noble Squire', 'Second Squire']]).put(0, 'Bears', 'Noble Squire', 'Second Squire').act({ kind: 'start' });
    attack(h, [h.field('Bears')[0], h.field('Second Squire')[0]]);
    expect(h.snap.stack.items.length).toBe(0);
  });

  it('"creatures you control have exalted": each of them triggers for the lone attacker', () => {
    const g = new LiveTable(CARDS, [['Bears', 'Big Beast', 'Rallying Banner']], { 'Rallying Banner': BANNER }).put(0, 'Bears', 'Big Beast', 'Rallying Banner').act({ kind: 'start' });
    const bears = g.field('Bears')[0];
    expect(chars(g, bears)?.keywords).toContain('exalted');
    attack(g, [bears]);
    expect(g.snap.stack.items.length).toBe(2);
    resolveStack(g);
    expect(pt(g, bears)).toBe('4/4');
  });

  it('prowess (702.108a): +1/+1 until end of turn for a noncreature spell, not for a creature spell', () => {
    const g = new LiveTable(CARDS, [['Battle Monk', 'Quick Thought', 'Bears']]).put(0, 'Battle Monk').act({ kind: 'start' });
    const monk = g.field('Battle Monk')[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Quick Thought'), pay: { self: true } });
    expect(g.stackNames()).toEqual(['Quick Thought', 'Battle Monk']);
    resolveStack(g);
    expect(pt(g, monk)).toBe('2/3');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bears'), pay: { self: true } });
    expect(g.stackNames()).toEqual(['Bears']);
    resolveStack(g);
    expect(pt(g, monk)).toBe('2/3');
    // It wears off at end of turn.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(pt(g, monk)).toBe('1/2');
  });

  it('evolve (702.100a): a bigger creature entering puts a +1/+1 counter on it; a smaller one does not', () => {
    const g = new LiveTable(CARDS, [['Slime Sage', 'Bears', 'Noble Squire']]).put(0, 'Slime Sage').act({ kind: 'start' });
    const sage = g.field('Slime Sage')[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Noble Squire'), pay: { self: true } });
    resolveStack(g);
    expect(g.snap.stack.items.length).toBe(0);
    expect(g.t.cards[sage].counters['+1/+1'] ?? 0).toBe(0);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bears'), pay: { self: true } });
    resolveStack(g);
    expect(g.t.cards[sage].counters['+1/+1']).toBe(1);
    expect(pt(g, sage)).toBe('2/2');
  });

  it('undying (702.93a): it comes back with a +1/+1 counter, and stays dead the second time', () => {
    const g = new LiveTable(CARDS, [['Undying Wolf', 'Doom', 'Doom']]).put(0, 'Undying Wolf').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Doom'), targets: { t0: [{ iid: g.field('Undying Wolf')[0] }] }, pay: { self: true } });
    resolveStack(g);
    const wolf = g.field('Undying Wolf')[0];
    expect(wolf).toBeDefined();
    expect(g.t.cards[wolf].counters['+1/+1']).toBe(1);
    expect(pt(g, wolf)).toBe('2/2');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Doom'), targets: { t0: [{ iid: wolf }] }, pay: { self: true } });
    resolveStack(g);
    expect(g.field('Undying Wolf')).toHaveLength(0);
    expect(names(g, 'graveyard')).toContain('Undying Wolf');
  });

  it('persist (702.79a): it comes back with a -1/-1 counter', () => {
    const g = new LiveTable(CARDS, [['Persistent Twig', 'Doom']]).put(0, 'Persistent Twig').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Doom'), targets: { t0: [{ iid: g.field('Persistent Twig')[0] }] }, pay: { self: true } });
    resolveStack(g);
    const twig = g.field('Persistent Twig')[0];
    expect(g.t.cards[twig].counters['-1/-1']).toBe(1);
    expect(pt(g, twig)).toBe('1/1');
  });

  it('afterlife 2 (702.135a): two 1/1 flying Spirits when it dies', () => {
    const g = new LiveTable(CARDS, [['Tithe Ghost', 'Doom']]).put(0, 'Tithe Ghost').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Doom'), targets: { t0: [{ iid: g.field('Tithe Ghost')[0] }] }, pay: { self: true } });
    resolveStack(g);
    const spirits = g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken);
    expect(spirits).toHaveLength(2);
    expect(pt(g, spirits[0])).toBe('1/1');
    expect(chars(g, spirits[0])?.keywords).toContain('flying');
  });

  it('annihilator 2 (702.86a): the defending player sacrifices two permanents', () => {
    const g = new LiveTable(CARDS, [['World Eater'], ['Bears', 'Big Beast', 'Forest']]).put(0, 'World Eater').put(1, 'Bears', 'Big Beast', 'Forest').act({ kind: 'start' });
    attack(g, [g.field('World Eater')[0]]);
    expect(g.stackNames()).toEqual(['World Eater']);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    // The defender chooses which two.
    const q = g.question!;
    expect(q).toMatchObject({ kind: 'choose_objects', seat: 1, min: 2, max: 2 });
    g.act({ kind: 'answer', seat: 1, answer: [g.field('Bears', 1)[0], g.field('Forest', 1)[0]] });
    expect(names(g, 'battlefield', 1)).toEqual(['Big Beast']);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Bears', 'Forest']);
  });

  it('battle cry (702.91a): each other attacking creature gets +1/+0', () => {
    const g = new LiveTable(CARDS, [['War Caller', 'Bears', 'Big Beast']]).put(0, 'War Caller', 'Bears', 'Big Beast').act({ kind: 'start' });
    const [caller, bears, beast] = [g.field('War Caller')[0], g.field('Bears')[0], g.field('Big Beast')[0]];
    attack(g, [caller, bears]);
    resolveStack(g);
    expect(pt(g, bears)).toBe('3/2');
    expect(pt(g, caller)).toBe('2/2');
    expect(pt(g, beast)).toBe('5/5');
  });

  it('mentor (702.134a): a +1/+1 counter on an attacking creature with less power', () => {
    const g = new LiveTable(CARDS, [['Old Teacher', 'Bears', 'Big Beast']]).put(0, 'Old Teacher', 'Bears', 'Big Beast').act({ kind: 'start' });
    const [teacher, bears, beast] = [g.field('Old Teacher')[0], g.field('Bears')[0], g.field('Big Beast')[0]];
    attack(g, [teacher, bears, beast]);
    // Only the 2/2 has less power than the 3/3 teacher: the one legal target is taken.
    expect(g.snap.stack.items[0].targets.t0).toEqual([{ iid: bears }]);
    resolveStack(g);
    expect(g.t.cards[bears].counters['+1/+1']).toBe(1);
    expect(g.t.cards[beast].counters['+1/+1'] ?? 0).toBe(0);
  });

  it('training (702.149a): a counter when it attacks with a stronger creature, none when it attacks alone', () => {
    const g = new LiveTable(CARDS, [['Trainee', 'Big Beast']]).put(0, 'Trainee', 'Big Beast').act({ kind: 'start' });
    const trainee = g.field('Trainee')[0];
    attack(g, [trainee, g.field('Big Beast')[0]]);
    resolveStack(g);
    expect(g.t.cards[trainee].counters['+1/+1']).toBe(1);
    const h = new LiveTable(CARDS, [['Trainee', 'Big Beast']]).put(0, 'Trainee', 'Big Beast').act({ kind: 'start' });
    attack(h, [h.field('Trainee')[0]]);
    expect(h.snap.stack.items.length).toBe(0);
  });

  it('bushido 1 (702.45a): +1/+1 when it becomes blocked', () => {
    const g = new LiveTable(CARDS, [['Samurai'], ['Bears']]).put(0, 'Samurai').put(1, 'Bears').act({ kind: 'start' });
    const samurai = g.field('Samurai')[0];
    attack(g, [samurai]);
    for (let i = 0; i < 6 && g.question?.kind !== 'choose_objects'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    g.act({ kind: 'answer', seat: 1, answer: [g.field('Bears', 1)[0]] });
    if (g.question?.kind === 'choose_option' || g.question?.kind === 'choose_objects') g.act({ kind: 'answer', seat: 1, answer: g.question.kind === 'choose_option' ? 0 : [samurai] });
    expect(g.stackNames()).toEqual(['Samurai']);
    resolveStack(g);
    expect(pt(g, samurai)).toBe('3/3');
  });

  it('fabricate 2 (702.123a): counters on it, or two Servos', () => {
    const g = new LiveTable(CARDS, [['Servo Maker', 'Servo Maker']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Servo Maker'), pay: { self: true } });
    resolveStack(g); // the creature, then its trigger asks
    resolveStack(g);
    expect(g.question).toMatchObject({ kind: 'choose_option' });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    const first = g.field('Servo Maker')[0];
    expect(g.t.cards[first].counters['+1/+1']).toBe(2);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Servo Maker'), pay: { self: true } });
    resolveStack(g);
    resolveStack(g);
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    const servos = g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken);
    expect(servos).toHaveLength(2);
    expect(chars(g, servos[0])?.typeLine).toMatch(/Artifact Creature.* — Servo/);
    expect(pt(g, servos[0])).toBe('1/1');
  });

  it('dethrone (702.105a): a counter for attacking the player with the most life, none otherwise', () => {
    const g = new LiveTable(CARDS, [['Usurper'], ['Forest'], ['Forest']]).put(0, 'Usurper').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'life', seat: 2, delta: 5 }] });
    const dragon = g.field('Usurper')[0];
    attack(g, [dragon], 2);
    expect(g.stackNames()).toEqual(['Usurper']);
    resolveStack(g);
    expect(g.t.cards[dragon].counters['+1/+1']).toBe(1);
    const h = new LiveTable(CARDS, [['Usurper'], ['Forest'], ['Forest']]).put(0, 'Usurper').act({ kind: 'start' });
    h.act({ kind: 'manual', seat: 0, events: [{ type: 'life', seat: 2, delta: 5 }] });
    attack(h, [h.field('Usurper')[0]], 1);
    expect(h.snap.stack.items.length).toBe(0);
  });

  it('dethrone against the goldfish (solo): it has the most life, so the counter comes', () => {
    const g = new LiveTable(CARDS, [['Usurper']]).put(0, 'Usurper').act({ kind: 'start' });
    const dragon = g.field('Usurper')[0];
    attack(g, [dragon]);
    resolveStack(g);
    expect(g.t.cards[dragon].counters['+1/+1']).toBe(1);
  });
});
