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
