import { atPath, loadCouncilFiles, recordProblems, runCheck, type CouncilRecord } from '@/rules/behaviour/store';
import { validateFaces } from '@/rules/behaviour/validate';

const drain: CouncilRecord = {
  name: 'Test Drainer',
  typeLine: 'Creature — Vampire',
  faces: [
    {
      name: 'Test Drainer',
      abilities: [
        { kind: 'keyword', name: 'flying', rule: '702.9' },
        {
          kind: 'triggered',
          event: { on: 'dies', what: { quantifier: 'this_or_another', types: ['creature'] } },
          effects: [{ kind: 'lose_life', who: 'target_player', amount: 1 }, { kind: 'gain_life', who: 'you', amount: 1 }],
        },
        { kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'add_mana', produces: ['{C}', '{C}'] }], isManaAbility: true },
      ],
    },
  ],
};

describe('validateFaces', () => {
  it('accepts a record that fits the schema', () => {
    expect(validateFaces(drain.faces)).toEqual([]);
  });

  it('reports unknown kinds, unknown fields, missing fields and wrong values, with their path', () => {
    const bad = [
      {
        name: 'Bad',
        abilities: [
          { kind: 'triggered', event: { on: 'explodes' }, effects: [] },
          { kind: 'spell', effects: [{ kind: 'draw', who: 'everyone', amount: 1 }, { kind: 'draw', who: 'you' }, { kind: 'destroy', what: { quantifier: 'target', colour: 'red' } }] },
        ],
      },
    ];
    const problems = validateFaces(bad);
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringContaining('unknown TriggerEvent on "explodes"'),
        expect.stringMatching(/effects\[0\]<draw>\.who: "everyone" is not one of/),
        expect.stringMatching(/effects\[1\]<draw>\.amount: missing/),
        expect.stringMatching(/what\.colour: unknown field/),
      ]),
    );
  });

  it('checks nested effects and amounts', () => {
    const nested = [{ name: 'N', abilities: [{ kind: 'spell', effects: [{ kind: 'unless_pays', who: 'that_player', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'draw', who: 'you', amount: { countOf: { quantifier: 'every' } } }] }] }] }];
    expect(validateFaces(nested)).toEqual([expect.stringMatching(/countOf\.quantifier: "every" is not one of/)]);
  });
});

describe('ruling checks', () => {
  it('reads a path out of a record', () => {
    expect(atPath(drain, 'faces[0].abilities[1].effects[0].amount')).toBe(1);
    expect(atPath(drain, 'faces[0].abilities[9].effects')).toBeUndefined();
  });

  it('pins a field, a trigger and a cause', () => {
    expect(runCheck(drain, { kind: 'field', says: 'the drain is for 1', path: 'faces[0].abilities[1].effects[0].amount', equals: 1 })).toBeNull();
    expect(runCheck(drain, { kind: 'field', says: 'the drain is for 2', path: 'faces[0].abilities[1].effects[0].amount', equals: 2 })).toMatch(/expected 2/);
    // Its own death counts, and so does another creature's; an artifact going to the graveyard does not.
    expect(runCheck(drain, { kind: 'triggers', says: 'triggers on a creature dying', face: 0, ability: 1, event: { kind: 'dies', types: ['creature'] }, expect: true })).toBeNull();
    expect(runCheck(drain, { kind: 'triggers', says: 'not for artifacts', face: 0, ability: 1, event: { kind: 'dies', types: ['artifact'] }, expect: false })).toBeNull();
    expect(runCheck(drain, { kind: 'causes', says: 'its sacrifice cost makes a creature die', face: 0, ability: 2, event: 'dies', expect: true })).toBeNull();
    expect(runCheck(drain, { kind: 'causes', says: 'it draws', face: 0, ability: 2, event: 'draws', expect: true })).toMatch(/cannot cause/);
  });

  it('a council record must be complete and pass its checks', () => {
    expect(recordProblems(drain)).toEqual([]);
    const half: CouncilRecord = { ...drain, faces: [{ name: 'x', abilities: [{ kind: 'unparsed', text: 'something new' }] }] };
    expect(recordProblems(half)).toEqual([expect.stringContaining('must describe every ability')]);
  });
});

describe('committed council records (rules/data/behaviours)', () => {
  const files = loadCouncilFiles();
  const records = files.flatMap((f) => Object.entries(f.records).map(([id, r]) => ({ batch: f.batch, id, r })));

  it('every record fits the schema, is complete, and passes its ruling checks', () => {
    const failures = records.flatMap(({ batch, r }) => recordProblems(r).map((p) => `${batch} · ${r.name}: ${p}`));
    expect(failures).toEqual([]);
  });

  it('is keyed by oracle id and holds no long stretches of text (card text stays out of the repo)', () => {
    const long: string[] = [];
    const walk = (v: unknown, name: string) => {
      if (typeof v === 'string' && v.length > 160) long.push(`${name}: "${v.slice(0, 50)}…"`);
      else if (v && typeof v === 'object') Object.values(v).forEach((x) => walk(x, name));
    };
    for (const { id, r } of records) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      walk(r.faces, r.name);
    }
    expect(long).toEqual([]);
  });
});

describe('vocabulary added for the first blocked list', () => {
  const ok = (abilities: unknown[]) => validateFaces([{ name: 'T', abilities }]);

  it('accepts the new amounts, filters and effects', () => {
    expect(
      ok([
        // Power equal to the number of differently named lands you control.
        { kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: { distinct: 'name', among: { quantifier: 'each', types: ['land'], controller: 'you' } }, layer: '7a' }, zone: 'battlefield' },
        // Mana only for creature spells of the chosen type, which can't be countered.
        {
          kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: true,
          effects: [{ kind: 'add_mana', produces: [], amount: 1, choice: 'any_color', spendOn: [{ quantifier: 'a', noun: 'spell', types: ['creature'], ofChosen: 'creature_type' }], grantsSpell: { cantBeCountered: true } }],
        },
        // A copy that isn't legendary and enters with an extra counter.
        { kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'], controller: 'you' }, optional: true, exceptions: { notLegendary: true, counters: { counter: '+1/+1', amount: 1 } } } },
        // Reveal until a creature card; it enters, the rest go to the bottom at random.
        { kind: 'triggered', event: { on: 'player_attacked', who: 'enchanted_player' }, effects: [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', types: ['creature'], noun: 'card' }, to: 'battlefield', rest: 'bottom_random' }] },
        // Can't be blocked by creatures with power 2 or less.
        { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'be_blocked', by: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '<=', value: 2 } } } },
        // One target, two kinds with their own restrictions.
        { kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', controller: 'opponent', anyOf: [{ quantifier: 'a', anyTypes: ['artifact', 'enchantment'] }, { quantifier: 'a', types: ['land'], notSupertypes: ['basic'] }] } }] },
        // A class ability that works from level 2, and the way to get there.
        { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}{R}' }], effects: [{ kind: 'level_up', to: 2 }], isManaAbility: false, timing: 'sorcery' },
        { kind: 'triggered', level: 2, event: { on: 'leaves', what: { quantifier: 'another', types: ['creature'], controller: 'you' }, withoutDying: true }, effects: [{ kind: 'draw', who: 'you', amount: { thisTurn: { on: 'discards', who: 'you' } } }] },
      ]),
    ).toEqual([]);
  });

  it('still rejects what is not in the schema', () => {
    expect(ok([{ kind: 'spell', effects: [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', types: ['creature'] }, to: 'battlefield', rest: 'wherever' }] }])).toEqual([
      expect.stringMatching(/rest: "wherever" is not one of/),
    ]);
    expect(ok([{ kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: { distinct: 'flavour', among: { quantifier: 'each' } }, layer: '7a' } }])).toEqual([
      expect.stringMatching(/distinct: "flavour" is not one of/),
    ]);
  });
});

describe('vocabulary added for the second blocked list', () => {
  const ok = (abilities: unknown[]) => validateFaces([{ name: 'T', abilities }]);

  it('accepts the new filters, amounts, conditions and effects', () => {
    expect(
      ok([
        // Return up to two creature cards from your graveyard (no targets), then draw for life gained this turn.
        { kind: 'spell', effects: [
          { kind: 'return_from_graveyard', what: { quantifier: 'up_to', count: 2, types: ['creature'], noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'hand' },
          { kind: 'draw', who: 'you', amount: { ref: 'life_gained_this_turn' } },
        ] },
        // Creatures without flying can't attack you.
        { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'], lacksKeyword: 'flying' }, action: 'attack_you' } },
        // Spells cast from anywhere other than a hand cost {2} more.
        { kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', notCastFrom: ['hand'] }, delta: '+{2}', who: 'any' } },
        // You may begin the game with this on the battlefield.
        { kind: 'replacement', effect: { kind: 'opening_hand', optional: true } },
        // One or two targets; the optional part only once each turn.
        { kind: 'triggered', event: { on: 'attack_declared', who: 'you', perPlayerAttacked: true }, effects: [
          { kind: 'may', who: 'you', oncePerTurn: true, effects: [{ kind: 'tap', what: { quantifier: 'target', count: 2, min: 1, types: ['creature'] } }] },
        ] },
        // Lands you control are also 1/1 green creatures.
        { kind: 'static', effect: { kind: 'animate', what: { quantifier: 'each', types: ['land'], controller: 'you' }, addTypes: ['creature'], colors: ['green'], power: 1, toughness: 1, layer: '4' } },
        // A poison counter on a player; goad that never ends.
        { kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'a', types: ['creature'], controller: 'you', hasKeyword: 'deathtouch' } }, effects: [
          { kind: 'add_counters', what: 'that_player', counter: 'poison', amount: 2 },
          { kind: 'keyword_action', name: 'goad', what: { quantifier: 'that' }, duration: 'rest_of_game' },
        ] },
        // Pay one of two additional costs.
        { kind: 'spell', additionalCosts: [{ kind: 'one_of', options: [[{ kind: 'discard', amount: 1 }], [{ kind: 'mana', mana: '{5}' }]] }], effects: [{ kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 5 }] },
      ]),
    ).toEqual([]);
  });

  it('still rejects what is not in the schema', () => {
    expect(ok([{ kind: 'replacement', effect: { kind: 'opening_hand' } }])).toEqual([expect.stringMatching(/optional: missing/)]);
    expect(ok([{ kind: 'spell', effects: [{ kind: 'draw', who: 'you', amount: { ref: 'vibes' } }] }])).toEqual([expect.stringMatching(/ref: "vibes" is not one of/)]);
  });
});
