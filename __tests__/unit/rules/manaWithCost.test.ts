/** Mana abilities with a cost of their own, by the real cards of the decks (605.3a, 106.4): paid, their mana floats, and it pays a spell (Gabo, 2026-12-29: Shadowblood Ridge). */
import { Stage } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());
const pool = (s: Stage) => s.snap!.pool?.['0'] ?? {};

/** The card, its ability, what pays for it, what is answered, the mana it makes, the spell that mana pays (alone). */
it.each([
  ['Shadowblood Ridge', 0, ['Forest'], undefined, { B: 1, R: 1 }, 'Terminate'],
  ['Rakdos Signet', 0, ['Forest'], undefined, { B: 1, R: 1 }, 'Terminate'],
  ['Overflowing Basin', 0, ['Swamp'], undefined, { G: 1, U: 1 }, 'Coiling Oracle'],
  ['Izzet Signet', 0, ['Forest'], undefined, { U: 1, R: 1 }, 'Izzet Charm'],
  ['Flooded Grove', 1, ['Island'], '{U}{G}', { G: 1, U: 1 }, 'Coiling Oracle'],
] as const)('%s: its cost paid with another land, both mana pay for a spell', (name, index, pays, says, makes, spell) => {
  const s = new Stage('t', [{ battlefield: [name, ...pays], hand: [spell] }, { battlefield: ['Llanowar Elves'] }]);
  s.will(/target/i, ['Llanowar Elves'], 0);
  if (says) s.will(/which mana|add/i, (q) => (q.kind === 'choose_option' ? q.options.indexOf(says) : 0), 0);
  expect(s.use(name, index, 0, { pay: [...pays] })).toBe(true);
  expect(pool(s)).toEqual(makes);
  expect(s.put(spell, 0, {}, { pay: [], ...(spell === 'Izzet Charm' ? { modes: [1] } : {}) })).toBe(true);
  expect(pool(s)).toEqual({});
  expect(s.snap!.stack.items.map((i) => i.source.name)).toEqual([spell]);
  expect(s.notes.filter((n) => /doesn't cover|no mana was paid/.test(n))).toEqual([]);
});

it("mana already floating pays Shadowblood Ridge's {1}; what else floats stays", () => {
  const s = new Stage('t', [{ battlefield: ['Shadowblood Ridge', 'Forest', 'Forest'], hand: ['Terminate'] }, { battlefield: ['Llanowar Elves'] }]);
  for (const x of s.t.players[0].zones.battlefield.filter((y) => s.name(y) === 'Forest')) s.use(x, 0);
  expect(s.use('Shadowblood Ridge', 0, 0, { pay: [] })).toBe(true);
  expect(pool(s)).toEqual({ G: 1, B: 1, R: 1 });
});

it("Path of Ancestry's mana pays the {1} too, with no scry (it pays for no spell)", () => {
  const s = new Stage('t', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Shadowblood Ridge', 'Path of Ancestry', 'Island'] }, {}]);
  expect(s.use('Shadowblood Ridge', 0, 0, { pay: ['Path of Ancestry:U'] })).toBe(true);
  expect(pool(s)).toEqual({ B: 1, R: 1 });
  expect(s.put('Goro-Goro and Satoru', 0, {}, { pay: ['Island'] })).toBe(true);
  expect(s.snap!.stack.items.map((i) => i.source.name)).toEqual(['Goro-Goro and Satoru']);
});
