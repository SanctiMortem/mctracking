/** Engine audit, round 4 (docs/ENGINE_AUDIT.md): faults the round found. */
import { Stage } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

it('R4-001: mana that lasts until end of turn is kept while mana lost sooner can pay (106.4, 601.2h)', () => {
  const s = new Stage('t', [{ battlefield: ['Birgi, God of Storytelling', 'Mountain', 'Mountain'], hand: ['Lightning Bolt', 'Lightning Bolt'] }, {}]);
  s.will(/target/i, ['p1'], 0, true);
  s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
  // Birgi's {R} floats until end of turn; a second Mountain is tapped for a plain {R}, which goes as the step ends.
  const second = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Mountain' && !s.t.cards[i].tapped)!;
  s.act({ kind: 'activate', seat: 0, iid: second, index: 0 }, 'taps a Mountain');
  const kept = () => (s.snap!.tied?.['0'] ?? []).reduce((n, t) => n + (t.mana.R ?? 0), 0);
  expect(kept()).toBe(1);
  expect(s.snap!.pool?.['0']?.R ?? 0).toBe(1);
  s.put('Lightning Bolt', 0, {}, { pay: [] });
  expect(kept()).toBe(1);
  expect(s.snap!.pool?.['0']?.R ?? 0).toBe(0);
});

it('R4-021: a number an earlier part of the same spell will change is told in words, not as it is now (608.2c, 608.2h)', () => {
  const s = new Stage('t', [{ battlefield: Array(5).fill('Forest'), hand: ["Bumi's Feast Lecture"] }, {}]);
  const asked: string[] = [];
  s.will(/target/i, (q) => { asked.push(q.text); return [s.find('Forest', 0, 'battlefield')]; }, 0);
  s.put("Bumi's Feast Lecture", 0, {}, { pay: Array(5).fill('Forest') });
  expect(asked).toHaveLength(1);
  expect(asked[0]).not.toMatch(/earthbend 0/);
  expect(asked[0]).toMatch(/Food/);
});

it('R4-029: a creature sacrificed and exiled for its finality counter is not "exiled with" the permanent (607.2a, 122.1h)', () => {
  const s = new Stage('t', [{ battlefield: ['Emperor of Bones'] }, { graveyard: ['Lab Dragon'] }]);
  const drag = s.find('Lab Dragon', 1, 'graveyard'), emp = s.find('Emperor of Bones', 0, 'battlefield');
  s.will(/target/i, [drag], 0); s.will(/choose/i, [drag], 0);
  s.to('beginning_of_combat'); s.resolveTop(); s.replies();
  expect(s.t.players[1].zones.exile).toContain(drag);
  s.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: emp, kind: '+1/+1', delta: 1 }] }, 'a +1/+1 counter'); s.replies(); s.settle();
  s.to('next_turn'); s.settle();
  expect(s.t.players[1].zones.exile).toContain(drag);
  const lines = s.lines.join('\n');
  expect(lines).toMatch(/Put Lab Dragon onto the battlefield/);
  expect(lines.match(/Lab Dragon is exiled with Emperor of Bones/g)).toHaveLength(1);
});
