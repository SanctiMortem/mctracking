/**
 * Engine audit, round 6 (docs/ENGINE_AUDIT.md): each fault the round found, on the very scene that found it
 * (rules/scripts/audit/rounds/r6-*.ts), judged by what the players see. R6_TRANSCRIPTS=dir reads transcripts from there
 * instead of playing: with those of the engine the round measured, every test here fails.
 */
import fs from 'node:fs';
import path from 'node:path';

jest.setTimeout(170000);
const SCENES = ['009', '011', '032', '058', '068', '075', '098', '112', '113', '115', '118', '129', '137', '152', '174', '189', '190', '192', '198', '205'].map((n) => `R6-${n}`);
const said: Record<string, string> = {};
beforeAll(() => {
  const from = process.env.R6_TRANSCRIPTS, lines: string[] = [];
  const quiet = jest.spyOn(console, 'log').mockImplementation((l: string) => { lines.push(String(l)); });
  process.env.ONLY = SCENES.join();
  try {
    for (const f of 'abcdefgh') {
      if (from) lines.push(fs.readFileSync(path.join(from, `out-${f}.txt`), 'utf8'));
      else jest.requireActual(`../../../rules/scripts/audit/rounds/r6-${f}`);
    }
  } finally { quiet.mockRestore(); delete process.env.ONLY; }
  for (const part of lines.join('\n').split('\n=== ')) { const id = part.match(/R6-\d+/)?.[0]; if (id) said[id] = `${said[id] ?? ''}\n${part}`; }
});
/** The questions asked in a scene (the line that shows one). */
const questions = (id: string) => said[id].split('\n').filter((l) => /^ {2}\? /.test(l)).join('\n');

it('every scene plays to its end', () => { for (const id of SCENES) expect(`${id} ${said[id]}`).not.toMatch(/SCRIPT FAILED|STUCK|CRASH/); });

it('R6-009: each player asked the same thing knows what every player before them answered (101.4b)', () => { expect(said['R6-009']).toMatch(/already answered: You: yes\)/); expect(said['R6-009']).toMatch(/already answered: You: yes; Opp: yes\)/); });
it('R6-011: what depends on the permanent chosen is said as it is chosen', () => { expect(questions('R6-011')).toMatch(/return a land you control to its owner's hand\. Then: if another Desert was returned this way, surveil 1/); });
it('R6-032: a creature spell cast face down is a colorless one (708.2a)', () => { expect(said['R6-032']).toMatch(/Face-down spell \[You\] \|\| Ugin's Mastery \[You\]/); });
it('R6-075: a Saga whose last chapter was removed for want of a target is sacrificed before anyone gets priority (704.5s)', () => { expect(said['R6-075']).toMatch(/the original: Elspeth Conquers Death is in graveyard/); expect(said['R6-075']).not.toMatch(/the original: .*counters \{"lore":3\}/); });
it('R6-098: a face-down land is never called a creature (708.2a)', () => { expect(questions('R6-098')).toMatch(/Face-down land 1/); expect(questions('R6-098')).not.toMatch(/Face-down creature/); });
it('R6-112: the name of a face-down permanent is its own: turned up, no other gets it', () => {
  const up = said['R6-112'].match(/Turned (Face-down creature \d+) face up/)?.[1];
  expect(up).toBeTruthy();
  expect(said['R6-112'].split(`Turned ${up} face up`)[1].split('\n').slice(2).join('\n')).not.toContain(up);
});
it('R6-113: counters that stay through a zone change don\'t when the permanent had lost that ability (113.10, 122.2)', () => { expect(said['R6-113']).toMatch(/counters where it is now: \{\}/); });
it('R6-129: the target question says that the enchanted creature becomes a copy of what is exiled', () => { expect(questions('R6-129')).toMatch(/exile up to one target creature.*then enchanted creature becomes a copy of it/); });
it('R6-137: life that can\'t be lost isn\'t counted as lost (119.8)', () => { expect(said['R6-137']).toMatch(/log: Life \+5 \(You\)/); expect(said['R6-137']).not.toMatch(/log: Life \+10/); });
it('R6-189: backup says that only another creature gains the abilities (702.165a)', () => { expect(questions('R6-189')).toMatch(/if it's another creature, it gains deathtouch/); });
it('R6-190: "when you create a … token this way" triggers once for each token made (603.12a)', () => { expect(said['R6-190']).toMatch(/\(trigger\) → Opp \|\| Ajani, Nacatl Avenger \(when you do\) \[You\]: .*→ Lab Dragon/); });
it('R6-192: what a cost set off and what the state-based actions after it set off are ordered together (603.3b, 704.3)', () => { expect(questions('R6-192')).toMatch(/order your triggers.*Rancor.*Yedora, Grave Gardener|order your triggers.*Yedora, Grave Gardener.*Rancor/); });
it('R6-198: a trigger that waits only for this turn says so', () => { expect(questions('R6-198')).toMatch(/whenever one of them dies this turn, draw 1 card/); expect(questions('R6-198')).not.toMatch(/one of them dies, draw/); });
it('R6-205: what is exiled and comes right back is asked about with its return', () => { expect(questions('R6-205')).toMatch(/exile up to one creature that saddled it this turn\. Then: put each card exiled with this onto the battlefield/); });

it('remarks of the round: a target question goes on with what else happens to the target', () => {
  expect(questions('R6-115')).toMatch(/then whenever it deals combat damage to a player this turn, draw 1 card/);
  expect(questions('R6-118')).toMatch(/becomes a God in addition to its other types, then put a \+1\/\+1 counter on it/);
  expect(questions('R6-152')).toMatch(/becomes a Bear in addition to its other types, then if you control 3 or more Bears, draw 2 cards/);
  expect(said['R6-174']).toMatch(/Shields of Velis Vel: .*has every creature type until end of turn/);
});
// (On a trigger about another card, "if it is a Lesson spell" is about that spell, not about the land.)
it('a target question says nothing of the target that is about the card that set the trigger off', () => { expect(questions('R6-068')).toMatch(/earthbend 1 on target land you control \[/); });
it('the stage shows a note each time the table is told, also on a play tried again', () => { expect(said['R6-058'].match(/doesn't cover \{4\}; pay it by hand/g)).toHaveLength(2); });
