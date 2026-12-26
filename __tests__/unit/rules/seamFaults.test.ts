/**
 * What the seam scenes asked for beside their own faults (docs/ENGINE_SEAMS.md): cancel at the engine's command-zone
 * question, and a counterspell that is countered. The scenes themselves: seamScenes.test.ts.
 */
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';

jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });
const table = (seats: SeamScene['seats']) => new Seam({ id: 't', seam: 't', setup: '', steps: [], seats, play: () => {}, facts: [] });

describe("cancel at the engine's command-zone question (903.9)", () => {
  for (const to of ['hand', 'library', 'graveyard', 'exile'] as const) {
    it(`takes the whole move by hand to the ${to} back`, () => {
      const s = table([{ command: ['Sun Titan'], battlefield: ['Lab Bear'] }, {}, {}]).bring('Sun Titan');
      s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.one('Sun Titan')], to }] }, 'moved by hand');
      expect(s.question?.kind).toBe('may');
      s.act({ kind: 'cancel', seat: 0 }, 'cancel');
      expect(s.where('Sun Titan')).toBe('You battlefield');
      expect(s.snap?.pending).toBeUndefined();
      expect(s.snap?.recent?.join()).toMatch(/taken back/);
    });
  }
  it('yes and no still do what they say', () => {
    for (const [say, at] of [[true, 'You command'], [false, 'You hand']] as const) {
      const s = table([{ command: ['Sun Titan'] }, {}]).bring('Sun Titan');
      s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.one('Sun Titan')], to: 'hand' }] }, 'moved by hand');
      s.act({ kind: 'answer', seat: 0, answer: say }, 'answer');
      expect(s.where('Sun Titan')).toBe(at);
    }
  });
});

it('a counterspell that is countered is said to be, with what countered it (701.6a)', () => {
  const s = table([{ hand: ['Lab Rite', 'Lab No'] }, { hand: ['Lab No'] }, {}]);
  s.casts('Lab Rite', 0); s.casts('Lab No', 1, { at: 'Lab Rite' }); s.casts('Lab No', 0, { at: 'Lab No' }); s.resolve();
  expect(s.notes.join('\n')).toMatch(/Lab No: countered by Lab No/);
  s.all_();
  expect(s.where('Lab Rite')).toBe('You graveyard');
  expect(s.notes.join('\n')).not.toMatch(/Lab Rite: countered/);
});
