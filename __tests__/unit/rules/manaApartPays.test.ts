/**
 * Mana kept apart from the plain pool (Path of Ancestry's, Cavern of Souls's: 106.6) counts when the colours of the
 * other sources tapped for the same cost are picked (601.2g-h). Gabo's report of 2026-12-29: his commander cast from the
 * command zone with Path of Ancestry was "not covered", because a Command Tower made the colour Path had already made.
 */
import { Stage } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

const on = (s: Stage) => s.snap!.stack.items.map((i) => i.source.name);
const spent = 'Path of Ancestry (mana spent)';
/** Nothing left over, nothing said to be unpaid. */
const paidWhole = (s: Stage) => {
  expect(s.notes.filter((n) => /doesn't cover|no mana was paid/.test(n))).toEqual([]);
  expect(Object.values(s.snap!.pool?.['0'] ?? {}).reduce((n, v) => n + (v ?? 0), 0)).toBe(0);
  expect(s.snap!.tied?.['0'] ?? []).toEqual([]);
  expect(s.errors).toEqual([]);
};
/** The colour each of these makes, tapped before the cast (its mana floats), or named on the pay sheet. */
const ways = ['named on the sheet', 'floating first'] as const;
function castWith(s: Stage, name: string, apart: string, colour: string, index: number, others: string[], way: (typeof ways)[number]) {
  if (way === 'floating first') { s.use(apart, index, 0, { color: colour }); return s.put(name, 0, {}, { pay: others }); }
  return s.put(name, 0, {}, { pay: [`${apart}:${colour}`, ...others] });
}

describe.each(ways)('Path of Ancestry, %s', (way) => {
  it.each(['U', 'B', 'R'])('pays {%s} of a commander cast from the command zone, beside a Command Tower and a Signet; the scry triggers', (colour) => {
    const s = new Stage('t', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Command Tower', 'Arcane Signet', 'Path of Ancestry'] }, {}]);
    expect(castWith(s, 'Goro-Goro and Satoru', 'Path of Ancestry', colour, 1, ['Command Tower', 'Arcane Signet'], way)).toBe(true);
    paidWhole(s);
    expect(on(s)).toEqual(['Goro-Goro and Satoru', spent]);
  });

  it('pays for the second cast too, with its tax (903.8)', () => {
    const s = new Stage('t', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Command Tower', 'Arcane Signet', 'Path of Ancestry', 'Swamp', 'Swamp'] }, {}]);
    const id = s.t.players[0].zones.command[0];
    s.t = { ...s.t, players: s.t.players.map((p, i) => (i ? p : { ...p, commanderCasts: { [s.t.cards[id].defId]: 1 } })) };
    expect(castWith(s, 'Goro-Goro and Satoru', 'Path of Ancestry', 'U', 1, ['Command Tower', 'Arcane Signet', 'Swamp', 'Swamp'], way)).toBe(true);
    paidWhole(s);
    expect(on(s)).toEqual(['Goro-Goro and Satoru', spent]);
  });

  it('pays for any spell: a creature that shares no type with the commander, and one that is no creature, with no scry', () => {
    const s = new Stage('t', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Command Tower', 'Path of Ancestry', 'Swamp', 'Swamp', 'Swamp'], hand: ['Putrefy', 'Baleful Strix'] }, { battlefield: ['Llanowar Elves'] }]);
    expect(castWith(s, 'Baleful Strix', 'Path of Ancestry', 'U', 1, ['Command Tower'], way)).toBe(true);
    paidWhole(s);
    expect(on(s)).toEqual(['Baleful Strix']);
    const n = new Stage('t', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Command Tower', 'Path of Ancestry', 'Swamp'], hand: ['Putrefy'] }, { battlefield: ['Llanowar Elves'] }]);
    n.will(/target/i, ['Llanowar Elves'], 0);
    expect(castWith(n, 'Putrefy', 'Path of Ancestry', 'B', 1, ['Command Tower', 'Swamp'], way)).toBe(true);
    paidWhole(n);
    expect(on(n)).toEqual(['Putrefy']);
  });

  it.each(['Cavern of Souls', 'Unclaimed Territory', 'Secluded Courtyard'])('the same with %s, when the spell is of its chosen type', (land) => {
    const s = new Stage('t', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Command Tower', 'Arcane Signet', land] }, {}]);
    const id = s.find(land, 0, 'battlefield')!;
    s.t = { ...s.t, cards: { ...s.t.cards, [id]: { ...s.t.cards[id], chosen: { creature_type: 'Goblin' } } } };
    expect(castWith(s, 'Goro-Goro and Satoru', land, 'U', 2, ['Command Tower', 'Arcane Signet'], way)).toBe(true);
    paidWhole(s);
    expect(on(s)).toEqual(['Goro-Goro and Satoru']);
  });
});

it('mana that may not pay for this spell is not counted: the other sources make every colour it needs (106.6)', () => {
  const s = new Stage('t', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Command Tower', 'Arcane Signet', 'Mountain', 'Unclaimed Territory'] }, {}]);
  const id = s.find('Unclaimed Territory', 0, 'battlefield')!;
  s.t = { ...s.t, cards: { ...s.t.cards, [id]: { ...s.t.cards[id], chosen: { creature_type: 'Elf' } } } };
  s.use('Unclaimed Territory', 2, 0, { color: 'U' });
  expect(s.put('Goro-Goro and Satoru', 0, {}, { pay: ['Command Tower', 'Arcane Signet', 'Mountain'] })).toBe(true);
  expect(s.notes.filter((n) => /doesn't cover/.test(n))).toEqual([]);
  expect(s.snap!.pool?.['0'] ?? {}).toEqual({});
  expect(s.snap!.tied?.['0']).toHaveLength(1); // (still there, for an Elf)
});

it("Opal Palace's mana counts the same, and the commander still gets its counters", () => {
  const s = new Stage('t', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Command Tower', 'Arcane Signet', 'Opal Palace', 'Mountain'] }, {}]);
  s.use('Opal Palace', 1, 0, { color: 'U', pay: ['Mountain'] });
  expect(s.put('Goro-Goro and Satoru', 0, {}, { pay: ['Command Tower', 'Arcane Signet'] })).toBe(true);
  paidWhole(s);
  s.settle();
  expect(s.t.cards[s.find('Goro-Goro and Satoru', 0, 'battlefield')!].counters['+1/+1']).toBe(1);
});


it.each(ways)('a kicked spell is not refused for it (601.2b, 702.33d), %s', (way) => {
  const s = new Stage('t', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Command Tower', 'Path of Ancestry', 'Mountain', 'Mountain'], hand: ['Tear Asunder'] }, { battlefield: ['Llanowar Elves'] }]);
  s.will(/target/i, ['Llanowar Elves'], 0);
  if (way === 'floating first') s.use('Path of Ancestry', 1, 0, { color: 'G' });
  s.put('Tear Asunder', 0, { kicked: 1 }, { pay: [...(way === 'floating first' ? [] : ['Path of Ancestry:G']), 'Command Tower', 'Mountain', 'Mountain'] });
  paidWhole(s);
  expect(on(s)).toEqual(['Tear Asunder']);
});
