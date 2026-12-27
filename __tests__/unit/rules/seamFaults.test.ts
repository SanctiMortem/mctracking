/**
 * What the seam scenes asked for beside their own faults (docs/ENGINE_SEAMS.md): cancel at the engine's command-zone
 * question, and a counterspell that is countered. The scenes themselves: seamScenes.test.ts.
 */
import { readEffects, readLine } from '../../../rules/behaviour/read';
import { evalCondition } from '../../../rules/engine/conditions';
import { Bench, card } from '../../../rules/scripts/matrix/board';
import { allCells } from '../../../rules/scripts/matrix/cells';
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';

const cellsOf = (part: string) => allCells().filter((c) => c.id.startsWith(part));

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

describe('what the first seam scenes and the matrix turned up', () => {
  it('a card cast from a graveyard leaves it as it is cast, once, and what targeted it there no longer finds it (601.2a, 608.2b)', () => {
    const kinds = cellsOf('trigger/leaves_graveyard').concat(cellsOf('trigger/put_into_graveyard'));
    expect(kinds.length).toBeGreaterThan(20);
    expect(kinds.flatMap((c) => c.play().off)).toEqual([]);
  });
  it('who is the monarch is read off the table (724.1)', () => {
    const s = table([{}, {}, {}]);
    const say = (c: string) => evalCondition(c, { table: s.t, overlay: s.snap!.overlay, controller: 0 } as never);
    expect([say('an opponent is the monarch'), say("you're the monarch"), say('there is no monarch')]).toEqual([false, false, true]);
    s.setup({ type: 'designation', seat: 1, which: 'monarch' });
    expect([say('an opponent is the monarch'), say("you're the monarch"), say("you aren't the monarch"), say('there is no monarch')]).toEqual([true, false, true, false]);
  });
  it('the reader: new targets are the copy\'s; whose graveyard; a sacrifice "of their choice"', () => {
    expect(readEffects('Copy target instant or sorcery spell. You may choose new targets for the copy.').effects).toMatchObject([{ kind: 'copy_spell', newTargets: true }]);
    expect(JSON.stringify(readEffects('Copy target instant or sorcery spell. You may choose new targets for the copy.'))).not.toMatch(/change_targets/);
    expect(readEffects('Each player sacrifices a creature of their choice.').effects).toMatchObject([{ kind: 'sacrifice', who: 'each_player' }]);
    expect(readLine('Whenever an opponent loses life, you gain 1 life.', false, { name: 'x', keywords: [], rules: new Map() } as never)).toMatchObject([{ kind: 'triggered', event: { on: 'loses_life', who: 'opponent' } }]);
    const line = readLine("If a card would be put into an opponent's graveyard from anywhere, exile it instead.", false, { name: 'x', keywords: [], rules: new Map() } as never);
    expect(line).toMatchObject([{ kind: 'replacement', effect: { event: { what: { owner: 'opponent', noun: 'card' } } } }]);
  });
  it('a number worked out below zero is zero (107.1b)', () => {
    const s = new Bench('t', card('Subject', 'Creature — Subject', { power: '1', toughness: '4' }), 'plain', 1, [{}, {}, {}]);
    s.does(0, [{ kind: 'pump', what: { quantifier: 'target', noun: 'permanent' }, power: -3, toughness: 0, duration: 'end_of_turn' }], s.it);
    const power = { stat: 'power', of: { quantifier: 'target', noun: 'permanent' } };
    for (const kind of ['gain_life', 'lose_life', 'draw', 'mill']) s.does(0, [{ kind: 'untap', what: { quantifier: 'target', noun: 'permanent' } }, { kind, who: 'you', amount: power }], s.it);
    expect([s.life(0), s.handSize(0), s.t.players[0].zones.library.length]).toEqual([40, 0, 12]);
  });
});
