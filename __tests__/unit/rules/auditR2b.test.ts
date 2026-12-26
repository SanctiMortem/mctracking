/** Engine audit, round 2 (docs/ENGINE_AUDIT.md): faults the lead repaired. */
import { Stage } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

it('"modified creatures": those this spell itself just put a counter on too (608.2c, 700.9)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Forest', 'Forest'], hand: ['Silkguard'] }, {}]);
  s.will(/target/i, ['Lab Bear']);
  s.put('Silkguard', 0, {}, { x: 1, pay: ['Forest', 'Forest'] });
  s.settle();
  expect(s.chars(s.find('Lab Bear', 0, 'battlefield')).keywords).toContain('hexproof');
  expect(s.chars(s.find('Lab Elf', 0, 'battlefield')).keywords).not.toContain('hexproof');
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
