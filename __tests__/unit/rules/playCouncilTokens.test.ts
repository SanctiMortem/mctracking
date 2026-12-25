/**
 * Play council (2026-12-24), token-creation replacement effects found with a real artifact-token deck.
 * Made-up cards and records only.
 *
 *  - PC-03 (614.1a, 111.4, 616.1): "instead create a <different token>" makes that token from its own
 *    description, nothing kept from the token it replaces; next to "those tokens plus an additional
 *    artifact token" the order changes the result, so the player creating them chooses.
 *  - PC-04 (614.1a): a replacement that makes several kinds of token instead of one ("instead create one of
 *    each"), that many of each for several tokens replaced.
 *  - PC-05 (614.5, 616.1f): a token added by "plus an additional token" goes through the other replacements too.
 *  - PC-06 (608.2c, 608.2h): "create a token, then +X/+0 where X is the number of artifacts you control"
 *    counts the tokens the replacement effects made with it.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import { LiveTable, type CardSpec } from './liveTable';

const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
function settle(g: LiveTable) {
  for (let i = 0; i < 30 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
const tokens = (g: LiveTable, seat = 0) => g.t.players[seat].zones.battlefield.filter((i) => g.t.cards[i].isToken).map((i) => g.t.defs[g.t.cards[i].defId].name).sort();
const defOf = (g: LiveTable, name: string) => g.t.defs[g.t.cards[g.field(name)[0]].defId];
const abilitiesOf = (g: LiveTable, name: string) => g.behaviourOf(defOf(g, name).id)!.faces[0].abilities;

const token = (name: string, types: string[], more: object = {}) => ({ name, types, ...more });
const create = (t: object, amount: unknown = 1) => ({ kind: 'create_token', who: 'you', amount, token: t });
const spell = (name: string, effects: unknown[]) => record(name, [{ kind: 'spell', effects }]);
const ARTIFACT_TOKEN = { quantifier: 'one_or_more', noun: 'token', types: ['artifact'] };

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Wyrmgate: ['Enchantment', ''],
  Factory: ['Artifact', ''],
  Larder: ['Enchantment', ''],
  Hangar: ['Artifact', ''],
  Stash: ['Sorcery', ''],
  Hoard: ['Sorcery', ''],
  Litter: ['Sorcery', ''],
  Brood: ['Sorcery', ''],
  Smuggle: ['Sorcery', ''],
  Twin: ['Enchantment', ''],
  Forger: ['Artifact Creature — Golem', '', ['2', '2']],
};
const RECORDS: Record<string, CardBehaviour> = {
  /** Artifact tokens you'd create are that many 4/4 blue Wyrm creature tokens with flying instead. */
  Wyrmgate: record('Wyrmgate', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'token_created', who: 'you', what: ARTIFACT_TOKEN }, effects: [create(token('Wyrm', ['creature', 'Wyrm'], { power: '4', toughness: '4', colors: ['blue'], keywords: ['flying'] }), { ref: 'that_much' })] } }]),
  /** A Clue, Food or Treasure token you'd create: one of each instead. */
  Factory: record('Factory', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'token_created', who: 'you', what: { quantifier: 'a', noun: 'token', subtypes: ['Clue', 'Food', 'Treasure'] } }, effects: [create(token('Clue', ['artifact', 'Clue'])), create(token('Food', ['artifact', 'Food'])), create(token('Treasure', ['artifact', 'Treasure']))] } }]),
  /** Tokens you'd create: those plus a Food. */
  Larder: record('Larder', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', who: 'you', also: token('Food', ['artifact', 'Food']) } }]),
  /** Artifact tokens you'd create: those plus a 1/1 colourless Drone artifact creature with flying. */
  Hangar: record('Hangar', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', who: 'you', filter: { quantifier: 'a', types: ['artifact'] }, also: token('Drone', ['artifact', 'creature', 'Drone'], { power: '1', toughness: '1', colors: ['colorless'], keywords: ['flying'] }) } }]),
  Stash: spell('Stash', [create(token('Treasure', ['artifact', 'Treasure']))]),
  Hoard: spell('Hoard', [create(token('Treasure', ['artifact', 'Treasure']), 2)]),
  /** A tapped Treasure. */
  Smuggle: spell('Smuggle', [create(token('Treasure', ['artifact', 'Treasure'], { tapped: true }))]),
  /** Twice as many tokens. */
  Twin: record('Twin', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', who: 'you', factor: 2 } }]),
  Litter: spell('Litter', [create(token('Cub', ['creature', 'Cub'], { power: '1', toughness: '1', colors: ['green'] }), 2)]),
  /** Create a 1/1 Cub, put two +1/+1 counters on it, then gain 1 life for each creature you control with power 3 or greater. */
  Brood: spell('Brood', [create(token('Cub', ['creature', 'Cub'], { power: '1', toughness: '1', colors: ['green'] })), { kind: 'add_counters', what: { quantifier: 'that' }, counter: '+1/+1', amount: 2 },
    { kind: 'gain_life', who: 'you', amount: { countOf: { quantifier: 'each', types: ['creature'], controller: 'you', stat: { stat: 'power', op: '>=', value: 3 } } } }]),
  /** {0}: create a Treasure, then this gets +X/+0 until end of turn, X the artifacts you control. */
  Forger: record('Forger', [{ kind: 'activated', isManaAbility: false, costs: [], effects: [create(token('Treasure', ['artifact', 'Treasure'])), { kind: 'pump', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', types: ['artifact'], controller: 'you' } }, toughness: 0, duration: 'end_of_turn' }] }]),
};
const table = (field: string[], hand: string[]) => {
  const g = new LiveTable(CARDS, [[...field, ...hand], []], RECORDS);
  g.put(0, ...field);
  return g.act({ kind: 'start' });
};
const cast = (g: LiveTable, name: string) => { g.act({ kind: 'cast', seat: 0, iid: g.hand(name) }); settle(g); return g; };

describe('PC-03: "instead create a different token" makes that token from its own description (614.1a, 111.4)', () => {
  it('a Treasure becomes a Wyrm: its own size, colour, type and flying; none of the Treasure\'s ability', () => {
    const g = cast(table(['Wyrmgate'], ['Stash']), 'Stash');
    expect(tokens(g)).toEqual(['Wyrm']);
    const d = defOf(g, 'Wyrm');
    expect([d.power, d.toughness, d.colors, d.typeLine]).toEqual(['4', '4', ['U'], 'Token Creature — Wyrm']);
    expect(d.oracleText ?? '').not.toMatch(/Sacrifice|mana/i);
    expect(abilitiesOf(g, 'Wyrm')).toEqual([{ kind: 'keyword', name: 'flying' }]);
    expect(charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(g.field('Wyrm')[0])!.keywords).toContain('flying');
  });

  it('two Treasures: two Wyrms', () => {
    const g = cast(table(['Wyrmgate'], ['Hoard']), 'Hoard');
    expect(tokens(g)).toEqual(['Wyrm', 'Wyrm']);
  });

  it('with "plus an additional artifact token" the order changes the result: the player is asked (616.1), the Drone first gives two Wyrms', () => {
    const g = table(['Wyrmgate', 'Hangar'], ['Stash']);
    cast(g, 'Stash');
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0 });
    expect(g.question!.text).toMatch(/616\.1/);
    const options = (g.question as { options: string[] }).options;
    expect(options).toHaveLength(2);
    const droneFirst = options.findIndex((o) => /^Hangar .* then Wyrmgate/.test(o));
    expect(droneFirst).toBe(0); // the one with the most tokens is the first, plain answer
    expect(options[droneFirst]).toMatch(/2 Wyrm$/);
    expect(options[1 - droneFirst]).toMatch(/^Wyrmgate .*: 1 Wyrm$/);
    answer(g, droneFirst);
    settle(g);
    expect(tokens(g)).toEqual(['Wyrm', 'Wyrm']);
  });

  it('… the Wyrm first: one Wyrm, which is no artifact, so no Drone (616.1f)', () => {
    const g = table(['Wyrmgate', 'Hangar'], ['Stash']);
    cast(g, 'Stash');
    const options = (g.question as { options: string[] }).options;
    answer(g, options.findIndex((o) => o.startsWith('Wyrmgate')));
    settle(g);
    expect(tokens(g)).toEqual(['Wyrm']);
  });
});

describe('PC-04: a replacement that makes several tokens instead of one (614.1a)', () => {
  it('a Treasure: a Clue, a Food and a Treasure, each with its own ability; nothing left by hand', () => {
    const g = cast(table(['Factory'], ['Stash']), 'Stash');
    expect(tokens(g)).toEqual(['Clue', 'Food', 'Treasure']);
    expect(g.snap.notes.join(' ')).not.toMatch(/by hand/);
    for (const n of ['Clue', 'Food', 'Treasure']) expect(abilitiesOf(g, n).some((a) => a.kind === 'activated')).toBe(true);
    expect(defOf(g, 'Clue').typeLine).toBe('Token Artifact — Clue');
  });

  it('two Treasures: two of each', () => {
    const g = cast(table(['Factory'], ['Hoard']), 'Hoard');
    expect(tokens(g)).toEqual(['Clue', 'Clue', 'Food', 'Food', 'Treasure', 'Treasure']);
  });

  it('beside a plain doubler every order gives two of each: nobody is asked', () => {
    const g = cast(table(['Factory', 'Twin'], ['Stash']), 'Stash');
    expect(g.snap.pending).toBeFalsy();
    expect(tokens(g)).toEqual(['Clue', 'Clue', 'Food', 'Food', 'Treasure', 'Treasure']);
  });

  it('a tapped Treasure: the three that replace it enter tapped', () => {
    const g = cast(table(['Factory'], ['Smuggle']), 'Smuggle');
    expect(['Clue', 'Food', 'Treasure'].map((n) => g.t.cards[g.field(n)[0]].tapped)).toEqual([true, true, true]);
  });

  it('tokens it isn\'t about are left alone', () => {
    const g = cast(table(['Factory'], ['Litter']), 'Litter');
    expect(tokens(g)).toEqual(['Cub', 'Cub']);
  });

  it('with the Wyrm effect the player chooses: the three tokens first become three Wyrms', () => {
    const g = table(['Factory', 'Wyrmgate'], ['Stash']);
    cast(g, 'Stash');
    const options = (g.question as { options: string[] }).options;
    expect(options[0]).toMatch(/^Factory .* then Wyrmgate .*: 3 Wyrm$/);
    answer(g, 0);
    settle(g);
    expect(tokens(g)).toEqual(['Wyrm', 'Wyrm', 'Wyrm']);
  });
});

describe('PC-05: a token added by "plus an additional token" goes through the other replacements (614.5, 616.1f)', () => {
  it('Cubs plus a Food: the Food becomes a Clue, a Food and a Treasure; any order gives that, nobody is asked', () => {
    const g = cast(table(['Larder', 'Factory'], ['Litter']), 'Litter');
    expect(g.snap.pending).toBeFalsy();
    expect(tokens(g)).toEqual(['Clue', 'Cub', 'Cub', 'Food', 'Treasure']);
  });

  it('… then the artifact one sees those artifacts and adds its Drone once', () => {
    const g = cast(table(['Larder', 'Factory', 'Hangar'], ['Litter']), 'Litter');
    expect(g.snap.pending).toBeFalsy();
    expect(tokens(g)).toEqual(['Clue', 'Cub', 'Cub', 'Drone', 'Food', 'Treasure']);
  });

  it('a Treasure plus a Food: the order matters; the Food added first means two of each', () => {
    const g = table(['Larder', 'Factory'], ['Stash']);
    cast(g, 'Stash');
    const options = (g.question as { options: string[] }).options;
    expect(options).toHaveLength(2);
    expect(options[0]).toMatch(/^Larder .* then Factory .*: 2 Clue, 2 Food, 2 Treasure$/);
    expect(options[1]).toMatch(/^Factory .* then Larder .*: 1 Clue, 2 Food, 1 Treasure$/);
    answer(g, 0);
    settle(g);
    expect(tokens(g)).toEqual(['Clue', 'Clue', 'Food', 'Food', 'Treasure', 'Treasure']);
  });
});

describe('PC-06: "+X/+0, X the artifacts you control" after creating a token counts what the replacements made (608.2c)', () => {
  const power = (g: LiveTable) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(g.field('Forger')[0])!.power;
  const activate = (g: LiveTable) => { g.act({ kind: 'activate', seat: 0, iid: g.field('Forger')[0], index: 0 }); settle(g); return g; };

  it('no replacement: itself and the Treasure, +2', () => {
    expect(power(activate(table(['Forger'], [])))).toBe(4);
  });

  it('the Drone added with the Treasure counts: +4', () => {
    const g = activate(table(['Forger', 'Hangar'], []));
    expect(tokens(g)).toEqual(['Drone', 'Treasure']);
    // Forger, Hangar, Treasure, Drone.
    expect(power(g)).toBe(2 + 4);
  });

  it('the Treasure replaced by three tokens: all three count', () => {
    const g = activate(table(['Forger', 'Factory'], []));
    expect(tokens(g)).toEqual(['Clue', 'Food', 'Treasure']);
    // Forger, Factory, Clue, Food, Treasure.
    expect(power(g)).toBe(2 + 5);
  });

  it.each([[0, ['Clue', 'Clue', 'Food', 'Food', 'Treasure', 'Treasure'], 8], [1, ['Clue', 'Food', 'Food', 'Treasure'], 6]])('an order to choose (option %i): asked once, and the count is of the tokens that order makes', (pick, made, artifacts) => {
    const g = activate(table(['Forger', 'Factory', 'Larder'], []));
    expect(g.question!.text).toMatch(/616\.1/);
    answer(g, pick);
    settle(g);
    expect(g.snap.pending).toBeFalsy();
    expect(tokens(g)).toEqual(made);
    // Forger and Factory too.
    expect(power(g)).toBe(2 + artifacts);
    expect(g.replayed()).toEqual(g.t);
  });

  // (Where the two councils' work meets: J-replace-04 gives the counters to every token made, PC-06 counts the tokens made.)
  it.each([[[], 1], [['Twin'], 2], [['Twin', 'Twin'], 4]] as [string[], number][])('counters put on "it" are on every token a doubler made, and what is counted next has them all (%j)', (field, n) => {
    const g = table([...field], ['Brood']);
    const life = g.t.players[0].life;
    cast(g, 'Brood');
    const cubs = g.field('Cub');
    expect(cubs.map((x) => g.t.cards[x].counters['+1/+1'])).toEqual(Array(n).fill(2));
    expect(g.t.players[0].life).toBe(life + n);
  });
});
