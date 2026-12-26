/**
 * Engine audit, round 5 (docs/ENGINE_AUDIT.md): each fault the round found, on the very scene that found it
 * (rules/scripts/audit/rounds/r5-*.ts), judged by what the players see. R5_TRANSCRIPTS=dir reads transcripts from there
 * instead of playing: with those of the engine the round measured, every test here fails.
 */
import fs from 'node:fs';
import path from 'node:path';

jest.setTimeout(170000);
const SCENES: Record<string, string[]> = {
  a: ['R5-017', 'R5-017b', 'R5-023'], b: ['R5-034', 'R5-035', 'R5-037', 'R5-042'], c: ['R5-057', 'R5-058', 'R5-059', 'R5-069', 'R5-079', 'R5-081'],
  d: ['R5-112'], f: ['R5-150'], g: ['R5-169', 'R5-174'], h: ['R5-198', 'R5-205', 'R5-206', 'R5-212', 'R5-216'],
};
const said: Record<string, string> = {};
beforeAll(() => {
  const from = process.env.R5_TRANSCRIPTS, lines: string[] = [];
  const quiet = jest.spyOn(console, 'log').mockImplementation((l: string) => { lines.push(String(l)); });
  process.env.ONLY = Object.values(SCENES).flat().join();
  try {
    for (const f of Object.keys(SCENES)) {
      if (from) lines.push(fs.readFileSync(path.join(from, `${f}.txt`), 'utf8'));
      else jest.requireActual(`../../../rules/scripts/audit/rounds/r5-${f}`);
    }
  } finally { quiet.mockRestore(); delete process.env.ONLY; }
  for (const part of lines.join('\n').split('\n=== ')) { const id = part.match(/R5-\d+/)?.[0]; if (id) said[id] = `${said[id] ?? ''}\n${part}`; }
});
/** The questions asked in a scene (the line that shows one). */
const questions = (id: string) => said[id].split('\n').filter((l) => /^ {2}\? /.test(l));

it('every scene plays to its end', () => { for (const id of Object.values(SCENES).flat()) expect(`${id} ${said[id]}`).not.toMatch(/SCRIPT FAILED|STUCK|CRASH/); });

it('R5-017: a target on the stack is judged by the words again as the spell resolves (608.2b)', () => { expect(said['R5-017']).toMatch(/Beast Within: fizzled/); expect(said['R5-017']).toMatch(/Not of This World: fizzled/); });
it('R5-023: a card shuffled into the library is said to be shuffled in, not put on top', () => { expect(said['R5-023']).toMatch(/log: Shuffled Green Sun's Zenith into the library/); expect(said['R5-023']).not.toMatch(/Zenith on the top/); });
it('R5-034: a dig that takes one card of each kind says so', () => { expect(questions('R5-034').join('\n')).toMatch(/up to one creature card and up to one land card/); });
it('R5-035: one mana of any color: the color is asked as it is added (106.1b, 608.2d)', () => { expect(said['R5-035']).toMatch(/add one mana of which color\?/); expect(said['R5-035']).not.toMatch(/"any":/); });
it('R5-037, R5-169: "change the target of" is not told as "choose new targets" (115.7a)', () => { for (const id of ['R5-037', 'R5-169']) expect(questions(id).join('\n')).toMatch(/change the target of target spell or ability with a single target/); });
it('R5-042: "cards discarded this turn" counts cards, not how often', () => { expect(questions('R5-042').join('\n')).toMatch(/the number of cards you discarded this turn/); });
it('R5-057: discover names the cards it exiled on the way (701.57a)', () => { expect(said['R5-057']).toMatch(/discover 5 exiled .+, then .+: cast/); });
it('R5-058: madness: discarded into exile, and cast from there for its cost (702.35a)', () => { expect(said['R5-058']).toMatch(/Discarded Fiery Temper \(You\) → exile/); expect(said['R5-058']).toMatch(/log: Life −3 \(Opp\)/); expect(said['R5-058']).not.toMatch(/floating mana: \{"0":\{"R":1\}\}/); });
it('R5-059: an option that can\'t be done is not offered (608.2d)', () => { expect(questions('R5-059').filter((l) => /\(may\).*return it to the battlefield face down/.test(l))).toHaveLength(1); });
it('R5-069, R5-198: "other" targets are other than the ones chosen before, the source itself is one of them (115.3)', () => {
  for (const id of ['R5-069', 'R5-198']) expect(questions(id).filter((l) => /up to 2 other targets \[.*Drakuseth, Maw of Flames\(You\)/.test(l)).length).toBeGreaterThan(0);
});
it('R5-079: two of the same ability are told apart by their targets (603.3b)', () => { expect(questions('R5-079').join('\n')).toMatch(/exile target player's graveyard → You \| .*exile target player's graveyard → Opp/); });
it('R5-081: a choice in the middle of an effect shows the cards revealed before it (608.2c)', () => { expect(said['R5-081']).toMatch(/revealed so far: .*Sol Ring/); });
it('R5-112: a permanent that stops being a planeswalker loses its planeswalker types (205.1a)', () => { expect(said['R5-112']).toMatch(/"typeLine":"Legendary Creature"/); expect(said['R5-112']).not.toMatch(/Creature — Elspeth/); });
it('R5-150: one card coming back is told once', () => { expect(said['R5-150']).toMatch(/Llanowar Elves: exile → hand/); expect(said['R5-150']).not.toMatch(/a card → hand/); });
it('R5-174: a delayed trigger doesn\'t find the object that left and came back (400.7, 603.7c)', () => { expect(said['R5-174']).not.toMatch(/Lab Dragon: battlefield → hand/); });
it('R5-205: each player choosing what to keep sees what the ones before keep, forced or not (101.4b)', () => { expect(said['R5-205']).toMatch(/already answered: You: Cataclysmic Gearhulk, Bumi, Unleashed/); });
it('R5-206: one search for either kind, its place by what is found (701.23a)', () => { expect(questions('R5-206').filter((l) => /search\).*creature or land card \(a land card goes onto the battlefield tapped, any other into your hand\)/.test(l)).length).toBeGreaterThan(0); });
it('R5-212: X can\'t be more than the cards could pay (701.59b)', () => { expect(questions('R5-212').join('\n')).toMatch(/collect evidence X.* max \d/); expect(said['R5-212']).toMatch(/REFUSED: Choose a number no greater than/); });
it('R5-216: who lost because a card said another player wins is told so (104.2b)', () => { expect(said['R5-216']).toMatch(/another player won it/); expect(said['R5-216']).toMatch(/104\.2b/); });
it('mana in any combination of five colors: one question splits it as it is added (106.1b, 608.2d)', () => {
  const quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    const { Stage } = jest.requireActual('../../../rules/scripts/audit/stage') as typeof import('../../../rules/scripts/audit/stage');
    const s = new Stage('t', [{ battlefield: ['Klauth, Unrivaled Ancient'] }, {}]);
    const asked: string[] = [];
    s.will(/any combination/, (q) => { asked.push(`${q.kind} ${q.kind === 'divide' ? q.preset.join() : ''}`); return [0, 3, 1, 0, 0] as never; }, 0, true);
    s.attack(['Klauth, Unrivaled Ancient']); s.resolveTop(); s.replies();
    expect(asked).toEqual(['divide 1,1,1,1,0']);
    expect(s.snap!.stuck).toBeFalsy();
    expect(JSON.stringify([s.snap!.pool, s.snap!.tied])).not.toMatch(/"any"/);
    expect(JSON.stringify([s.snap!.pool, s.snap!.tied])).toMatch(/"U":3/);
  } finally { quiet.mockRestore(); }
});

it('nobody is asked to turn a face-down creature up when they have none (608.2d, 708.7)', () => {
  const quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    const { Stage } = jest.requireActual('../../../rules/scripts/audit/stage') as typeof import('../../../rules/scripts/audit/stage');
    const asked = (hidden: boolean) => {
      const s = new Stage('t', [{ battlefield: ["Ugin's Mastery", 'Lab Dragon', 'Lab Dragon', ...(hidden ? ['Lab Bear'] : [])] }, {}]);
      if (hidden) s.t.cards[s.find('Lab Bear', 0, 'battlefield')].faceDown = true;
      const seen: string[] = [];
      s.will(/face-down creature/, (q) => { seen.push(q.kind); return (q.kind === 'may' ? false : []) as never; }, 0, true);
      s.attack(['Lab Dragon', 'Lab Dragon']); s.settle();
      expect(s.snap!.stuck).toBeFalsy();
      return seen;
    };
    expect(asked(true)).toEqual(['may']);
    expect(asked(false)).toEqual([]);
  } finally { quiet.mockRestore(); }
});
