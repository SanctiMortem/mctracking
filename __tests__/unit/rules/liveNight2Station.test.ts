/**
 * Night 2: station cards at the live table (702.184, 722). Made-up cards only, read by the reader.
 *
 *  - 722.2b: a station card is a creature, with the power and toughness of its box, exactly while it has as many
 *    charge counters as the station symbol the box sits with; 208.3 / 722.2c: no power or toughness otherwise.
 *  - 722.2a: the abilities of a station symbol are there only from its number on.
 *  - 702.184a: station taps another untapped creature (one that came this turn too), as a sorcery.
 *  - 302.6: once a creature it has summoning sickness like any other; 506.4: one that stops being a creature
 *    in combat is removed from it.
 */
import { currentPT, stationCreatureAt } from '@/rules/state/overlay';
import { computeChars } from '@/rules/engine/characteristics';
import { LiveTable, type CardSpec } from './liveTable';
import { ability, attack, chars, names, passUntil, pt, resolveStack } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bears: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  'Big Beast': ['Creature — Beast', '', ['5', '5'], 5, '{4}{G}'],
  Drone: ['Artifact Creature — Drone', '', ['3', '1'], 0, '{0}'],
  Zap: ['Instant', 'Zap deals 5 damage to target creature.', undefined, 0, '{0}'],
  'Star Skiff': ['Artifact — Spacecraft', 'Station\n3+ | Flying', ['4', '5'], 0, '{0}'],
  'Fast Skiff': ['Artifact — Spacecraft', 'Station\n{0}, Remove a charge counter from this Spacecraft: You gain 1 life.\n3+ | Flying, haste', ['4', '5'], 0, '{0}'],
  'Twin Deck': ['Artifact — Spacecraft', 'Station (An artifact creature at 2+.)\n2+ | Vigilance\n6+ | Flying\nWhenever this Spacecraft attacks, you gain 2 life.', ['3', '3'], 0, '{0}'],
  'Odd Hull': ['Artifact — Spacecraft', 'Station\n2+ | Vigilance\n6+ | Flying', ['3', '3'], 0, '{0}'],
  'Orbit Rock': ['Land — Planet', '{T}: Add {G}.\nStation\n4+ | {T}: You gain 2 life.'],
};

const isCreature = (g: LiveTable, iid: string) => /\bCreature\b/.test(chars(g, iid)!.typeLine.split(' — ')[0]);
/** Station `name` by tapping the creatures named, one activation each. */
const station = (g: LiveTable, name: string, ...with_: string[]) => {
  for (const w of with_) {
    g.act({ kind: 'activate', seat: 0, iid: g.field(name)[0], index: ability(g, name, 'station') });
    g.act({ kind: 'answer', seat: 0, answer: [g.field(w).find((x) => !g.t.cards[x].tapped)!] });
    resolveStack(g);
  }
  return g;
};
const cast = (g: LiveTable, name: string) => { g.act({ kind: 'cast', seat: 0, iid: g.hand(name) }); return g; };

describe('the reader: station symbols (722.2)', () => {
  it('"N+ | …" and the lines after it are held to N or more charge counters; the lines before are not', () => {
    const g = new LiveTable(CARDS, [['Twin Deck', 'Fast Skiff']]);
    const charged = (n: number) => ({ kind: 'compare', left: { counters: 'charge', on: { quantifier: 'this' } }, op: '>=', right: n });
    expect(g.behaviourOf('Twin Deck')!.faces[0].abilities).toMatchObject([
      { kind: 'keyword', name: 'station' },
      { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['vigilance'] }, condition: charged(2) },
      { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'this' }, keywords: ['flying'] }, condition: charged(6) },
      { kind: 'triggered', event: { on: 'attacks' }, condition: charged(6), conditionOnTrigger: true },
      { kind: 'activated', keyword: 'station' },
    ]);
    const fast = g.behaviourOf('Fast Skiff')!.faces[0].abilities;
    expect(fast[1]).toMatchObject({ kind: 'activated', costs: [{ kind: 'mana' }, { kind: 'remove_counters' }] });
    expect((fast[1] as { restriction?: unknown }).restriction).toBeUndefined();
    expect(fast[2]).toMatchObject({ kind: 'static', effect: { keywords: ['flying', 'haste'] }, condition: charged(3) });
  });

  it('where the box sits: what the card says, or its only symbol; a land with no box is never a creature', () => {
    const at = (n: string) => { const [typeLine, oracleText, p] = CARDS[n]; return stationCreatureAt({ typeLine, oracleText, power: p?.[0] ?? null, toughness: p?.[1] ?? null }); };
    expect(at('Star Skiff')).toBe(3);
    expect(at('Twin Deck')).toBe(2);
    expect(at('Odd Hull')).toBe('unknown');
    expect(at('Orbit Rock')).toBeNull();
    expect(at('Bears')).toBeNull();
  });
});

describe('a station card below its number (722.2b, 208.3)', () => {
  const setup = () => new LiveTable(CARDS, [['Star Skiff', 'Bears', 'Elf', 'Zap'], ['Bears']]).put(0, 'Star Skiff', 'Bears', 'Elf').act({ kind: 'start' });

  it('is not a creature and has no power or toughness, on the battlefield or anywhere else (722.2c)', () => {
    const g = setup();
    const skiff = g.field('Star Skiff')[0];
    expect(chars(g, skiff)!.typeLine).toBe('Artifact — Spacecraft');
    expect(pt(g, skiff)).toBe('undefined/undefined');
    expect(chars(g, skiff)!.keywords).not.toContain('flying');
    station(g, 'Star Skiff', 'Bears');
    expect(g.t.cards[skiff].counters.charge).toBe(2);
    expect(isCreature(g, skiff)).toBe(false);
    expect(pt(g, skiff)).toBe('undefined/undefined');
    const inHand = new LiveTable(CARDS, [['Star Skiff']]);
    expect(currentPT(inHand.t.cards[inHand.hand('Star Skiff')], inHand.t.defs['Star Skiff'])).toBeNull();
  });

  it("can't attack and isn't a creature to target", () => {
    const g = setup();
    const skiff = g.field('Star Skiff')[0];
    cast(g, 'Zap');
    const q = g.question as { kind: string; among?: string[] };
    expect(q.among).toEqual(expect.arrayContaining([g.field('Bears')[0], g.field('Elf')[0]]));
    expect(q.among).not.toContain(skiff);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Elf')[0]] });
    resolveStack(g);
    passUntil(g, 'declare_attackers');
    expect((g.question as { among?: string[] }).among).toEqual([g.field('Bears')[0]]);
  });
});

describe('a station card at its number (722.2b)', () => {
  it('is an artifact creature with the power and toughness of its box, and its symbol\'s abilities', () => {
    const g = new LiveTable(CARDS, [['Star Skiff', 'Bears', 'Elf'], ['Bears']]).put(0, 'Star Skiff', 'Bears', 'Elf').act({ kind: 'start' });
    const skiff = g.field('Star Skiff')[0];
    station(g, 'Star Skiff', 'Bears', 'Elf');
    expect(g.t.cards[skiff].counters.charge).toBe(3);
    expect(chars(g, skiff)!.typeLine).toBe('Artifact Creature — Spacecraft');
    expect(pt(g, skiff)).toBe('4/5');
    expect(chars(g, skiff)!.keywords).toContain('flying');
    expect(computeChars({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf).ptSteps(skiff)).toEqual([{ kind: 'set', power: 4, toughness: 5, source: 'Star Skiff' }]);
  });

  it('attacks the turn it becomes one when it was there since the turn began, and deals its damage (302.6)', () => {
    const g = new LiveTable(CARDS, [['Star Skiff', 'Big Beast'], ['Elf']]).put(0, 'Star Skiff', 'Big Beast').act({ kind: 'start' });
    const skiff = g.field('Star Skiff')[0];
    station(g, 'Star Skiff', 'Big Beast');
    const life = g.t.players[1].life;
    attack(g, [skiff]);
    passUntil(g, 'main2');
    for (let i = 0; i < 6 && g.snap.pending; i++) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); passUntil(g, 'main2'); }
    expect(g.t.players[1].life).toBe(life - 4);
  });

  it('cast this turn it has summoning sickness once it is a creature; haste from its symbol lets it attack (302.6)', () => {
    const g = new LiveTable(CARDS, [['Star Skiff', 'Fast Skiff', 'Big Beast', 'Bears', 'Elf'], ['Elf']]).put(0, 'Big Beast', 'Bears', 'Elf').act({ kind: 'start' });
    cast(g, 'Star Skiff'); resolveStack(g);
    cast(g, 'Fast Skiff'); resolveStack(g);
    station(g, 'Star Skiff', 'Big Beast');
    station(g, 'Fast Skiff', 'Bears', 'Elf');
    const slow = g.field('Star Skiff')[0], fast = g.field('Fast Skiff')[0];
    expect(isCreature(g, slow)).toBe(true);
    expect(isCreature(g, fast)).toBe(true);
    expect(chars(g, fast)!.keywords).toContain('haste');
    passUntil(g, 'declare_attackers');
    expect((g.question as { among?: string[] }).among).toEqual([fast]);
    expect(isCreature(g, slow)).toBe(true);
  });

  it('dies to lethal damage like any creature', () => {
    const g = new LiveTable(CARDS, [['Star Skiff', 'Big Beast', 'Zap'], ['Bears']]).put(0, 'Star Skiff', 'Big Beast').act({ kind: 'start' });
    const skiff = g.field('Star Skiff')[0];
    station(g, 'Star Skiff', 'Big Beast');
    cast(g, 'Zap');
    expect((g.question as { among?: string[] }).among).toContain(skiff);
    g.act({ kind: 'answer', seat: 0, answer: [skiff] });
    resolveStack(g);
    expect(names(g, 'graveyard')).toContain('Star Skiff');
  });

  it('the box sits with the symbol the card says, not always the highest', () => {
    const g = new LiveTable(CARDS, [['Twin Deck', 'Bears', 'Big Beast'], ['Elf']]).put(0, 'Twin Deck', 'Bears', 'Big Beast').act({ kind: 'start' });
    const deck = g.field('Twin Deck')[0];
    station(g, 'Twin Deck', 'Bears');
    expect(chars(g, deck)!.typeLine).toBe('Artifact Creature — Spacecraft');
    expect(pt(g, deck)).toBe('3/3');
    expect(chars(g, deck)!.keywords).toEqual(expect.arrayContaining(['vigilance']));
    expect(chars(g, deck)!.keywords).not.toContain('flying');
    station(g, 'Twin Deck', 'Big Beast');
    expect(chars(g, deck)!.keywords).toContain('flying');
  });

  it('several symbols and nothing saying where the box sits: not made a creature, and the table says so', () => {
    const g = new LiveTable(CARDS, [['Odd Hull', 'Big Beast', 'Bears'], ['Elf']]).put(0, 'Odd Hull', 'Big Beast', 'Bears').act({ kind: 'start' });
    station(g, 'Odd Hull', 'Big Beast', 'Bears');
    expect(isCreature(g, g.field('Odd Hull')[0])).toBe(false);
    expect(computeChars({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf).warnings.join('\n')).toMatch(/Odd Hull: which station symbol makes it a creature .*by hand \(722\.2b\)/);
  });

  it('a station land with no box is never a creature, whatever its counters', () => {
    const g = new LiveTable(CARDS, [['Orbit Rock', 'Big Beast'], ['Elf']]).put(0, 'Orbit Rock', 'Big Beast').act({ kind: 'start' });
    station(g, 'Orbit Rock', 'Big Beast');
    const rock = g.field('Orbit Rock')[0];
    expect(g.t.cards[rock].counters.charge).toBe(5);
    expect(chars(g, rock)!.typeLine).toBe('Land — Planet');
  });
});

describe('the station ability (702.184a)', () => {
  it('taps a creature that came this turn; the station card itself and tapped creatures are not offered', () => {
    const g = new LiveTable(CARDS, [['Star Skiff', 'Drone', 'Bears'], ['Elf']]).put(0, 'Star Skiff', 'Bears').act({ kind: 'start' });
    const skiff = g.field('Star Skiff')[0];
    cast(g, 'Drone'); resolveStack(g);
    g.act({ kind: 'activate', seat: 0, iid: skiff, index: ability(g, 'Star Skiff', 'station') });
    expect((g.question as { among?: string[] }).among?.sort()).toEqual([g.field('Drone')[0], g.field('Bears')[0]].sort());
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Drone')[0]] });
    resolveStack(g);
    expect(g.t.cards[g.field('Drone')[0]].tapped).toBe(true);
    expect(g.t.cards[skiff].counters.charge).toBe(3);
  });

  it('a station card that is a creature can be tapped to station another', () => {
    const g = new LiveTable(CARDS, [['Star Skiff', 'Fast Skiff', 'Big Beast'], ['Elf']]).put(0, 'Star Skiff', 'Fast Skiff', 'Big Beast').act({ kind: 'start' });
    station(g, 'Star Skiff', 'Big Beast');
    station(g, 'Fast Skiff', 'Star Skiff');
    expect(g.t.cards[g.field('Fast Skiff')[0]].counters.charge).toBe(4);
  });
});

describe('counters falling back below the number (722.2b, 506.4)', () => {
  const drop = (g: LiveTable) => g.act({ kind: 'activate', seat: 0, iid: g.field('Fast Skiff')[0], index: 1 });

  it('it stops being a creature and loses the power, toughness and abilities of its symbol', () => {
    const g = new LiveTable(CARDS, [['Fast Skiff', 'Bears', 'Elf'], ['Elf']]).put(0, 'Fast Skiff', 'Bears', 'Elf').act({ kind: 'start' });
    const skiff = g.field('Fast Skiff')[0];
    station(g, 'Fast Skiff', 'Bears', 'Elf');
    expect(isCreature(g, skiff)).toBe(true);
    drop(g);
    expect(g.t.cards[skiff].counters.charge).toBe(2);
    expect(chars(g, skiff)!.typeLine).toBe('Artifact — Spacecraft');
    expect(pt(g, skiff)).toBe('undefined/undefined');
    expect(chars(g, skiff)!.keywords).not.toContain('flying');
  });

  it('attacking, it is removed from combat and deals no damage', () => {
    const g = new LiveTable(CARDS, [['Fast Skiff', 'Bears', 'Elf'], ['Elf']]).put(0, 'Fast Skiff', 'Bears', 'Elf').act({ kind: 'start' });
    const skiff = g.field('Fast Skiff')[0];
    station(g, 'Fast Skiff', 'Bears', 'Elf');
    const life = g.t.players[1].life;
    attack(g, [skiff]);
    expect(g.snap.overlay.combat?.attackers.map((a) => a.iid)).toEqual([skiff]);
    drop(g);
    expect(g.snap.overlay.combat?.attackers ?? []).toEqual([]);
    resolveStack(g);
    passUntil(g, 'main2');
    for (let i = 0; i < 6 && g.snap.pending; i++) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); passUntil(g, 'main2'); }
    expect(g.t.players[1].life).toBe(life);
  });
});

// Judges' council 2026-12-24 (J-115): this used to throw, so the table could not go on.
describe('613.8 beside 722.2b', () => {
  it('a charged Spacecraft is a creature while another effect gives creatures a type', () => {
    const g = new LiveTable({ ...CARDS, Weaver: ['Enchantment', 'Creatures you control are Elves in addition to their other types.'] }, [['Star Skiff', 'Bears', 'Weaver']], {
      Weaver: { oracleId: 'weaver', name: 'Weaver', source: 'council', version: 1, schema: 1, faces: [{ name: 'Weaver', abilities: [
        { kind: 'static', effect: { kind: 'add_types', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, subtypes: ['Elf'] } }] }] } as never,
    });
    g.put(0, 'Weaver', 'Bears').act({ kind: 'start' });
    passUntil(g, 'main1');
    cast(g, 'Star Skiff'); resolveStack(g); // newer than the Weaver
    const [skiff] = g.field('Star Skiff');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: skiff, kind: 'charge', delta: 3 }] });
    expect(isCreature(g, skiff)).toBe(true);
    expect(chars(g, skiff)!.typeLine).toMatch(/Elf/);
    expect(chars(g, g.field('Bears')[0])!.typeLine).toMatch(/Elf/);
  });
});
