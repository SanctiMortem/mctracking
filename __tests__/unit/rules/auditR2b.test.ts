/** Engine audit, round 2 (docs/ENGINE_AUDIT.md): faults the lead repaired. */
import { describe as say_ } from '../../../game/describe';
import { Stage } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

it('"modified creatures": those this spell itself just put a counter on too (608.2c, 700.9)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Forest', 'Forest'], hand: ['Silkguard'] }, {}]);
  s.will(/target/i, ['Lab Bear']);
  s.put('Silkguard', 0, { x: 1 }, { pay: ['Forest', 'Forest'] });
  s.settle();
  expect(s.chars(s.find('Lab Bear', 0, 'battlefield'))!.keywords).toContain('hexproof');
  expect(s.chars(s.find('Lab Elf', 0, 'battlefield'))!.keywords).not.toContain('hexproof');
});

describe('a land that enters tapped while another permanent has lands enter untapped (616.1e)', () => {
  const run = (answer: string) => {
    const s = new Stage('t', [{ battlefield: ['Spelunking'], hand: ['Sheltered Thicket'], library: Array(10).fill('Forest') }, {}]);
    s.will(/which do you apply last/i, answer);
    s.land('Sheltered Thicket');
    return { s, tapped: s.t.cards[s.find('Sheltered Thicket', 0, 'battlefield')].tapped };
  };
  it('its controller chooses; the answer is remembered', () => {
    const { s, tapped } = run('It enters untapped');
    expect(tapped).toBe(false);
    expect(s.lines.join('\n')).toMatch(/which do you apply last/);
    expect(Object.values(s.snap!.overlay.orderChoice ?? {})).toEqual([{ set: s.find('Spelunking', 0, 'battlefield'), order: ['untapped'] }]);
  });
  it('or tapped', () => { expect(run('It enters tapped').tapped).toBe(true); });
});

it('a "permanent card" in a graveyard is never an instant or a sorcery (110.4a)', () => {
  const s = new Stage('t', [{ battlefield: ['Evolution Witness', 'Forest', 'Forest'], graveyard: ['Explore', 'Lab Relic', 'Wood Elves'] }, {}]);
  s.will(/target for Evolution Witness/i, ['Wood Elves']);
  s.use('Evolution Witness', 0, 0, { pay: ['Forest', 'Forest'] }); s.settle();
  const asked = s.lines.filter((l) => /target for Evolution Witness.*\[/.test(l)).join();
  expect(asked).toContain('Lab Relic');
  expect(asked).not.toContain('Explore');
});

it('mana that something keeps is not said to float only until the end of the step (500.5)', () => {
  const s = new Stage('t', [{ battlefield: ['Electro, Assaulting Battery', 'Mountain'], hand: ['Lightning Bolt'] }, {}]);
  s.will(/target for Lightning Bolt/i, ['Opp']);
  s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
  const said = s.notes.filter((n) => /You add \{R\}/.test(n)).join();
  expect(said).toContain('(floating)');
});

it('marks the engine keeps are said in words, or not at all', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear'] }, {}]);
  const bear = s.find('Lab Bear', 0, 'battlefield');
  const say = (key: string, value: string | null) => say_(s.t, { type: 'choose', seat: 0, iid: bear, key, value } as never, null);
  expect(say('suspected', 'yes')).toBe('Lab Bear is suspected');
  expect(say('suspected', null)).toBe('Lab Bear is no longer suspected');
  expect(say('castBy', '0')).toBe('');
  expect(say('player', '1')).toBe('Chose Opp for Lab Bear');
  expect(say_(s.t, { type: 'life', seat: 0, delta: 0 } as never, null)).toBe('');
});
