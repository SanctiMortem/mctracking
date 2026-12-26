/** Engine audit, round 3 (docs/ENGINE_AUDIT.md): faults the round found. */
import { Stage } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

it('R3-075: a token made with "that token attacks this combat if able" can\'t stay home (508.1d)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', 'Legion Warboss'] }, {}]);
  s.to('beginning_of_combat'); s.settle();
  // (settle passes on through combat: nobody declared, so the engine attacks with the one that must.)
  const said = s.notes.join('\n');
  expect(said).toMatch(/Goblin attacks each combat if able/);
  expect(s.t.cards[s.find('Goblin', 0, 'battlefield')].tapped).toBe(true);
  expect(s.t.players[1].life).toBeLessThan(40);
});

it('R3-089: counters a permanent enters with for its impending cost go through replacement effects (122.6a, 614.12)', () => {
  const s = new Stage('t', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Swamp', 'Swamp'], hand: ['Overlord of the Balemurk'] }, {}]);
  s.put('Overlord of the Balemurk', 0, { alt: 'impending' }, { pay: ['Swamp', 'Swamp'] }); s.settle();
  expect(s.t.cards[s.find('Overlord of the Balemurk', 0, 'battlefield')].counters.time).toBe(10);
});

it('R3-090: the order question counts the counters the dead creature had (603.10a, 608.2h)', () => {
  const s = new Stage('t', [{ battlefield: ['Marketback Walker', 'Skullclamp', 'Mountain'], hand: ['Lightning Bolt'] }, {}]);
  const w = s.find('Marketback Walker', 0, 'battlefield');
  s.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: w, kind: '+1/+1', delta: 2 }, { type: 'attach', seat: 0, iid: s.find('Skullclamp', 0, 'battlefield'), to: w }] }, 'set up');
  s.will(/target/i, ['Marketback Walker']);
  s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
  const asked = s.lines.filter((l) => /order your triggers/.test(l)).join();
  expect(asked).toMatch(/Marketback Walker \(trigger\) — draw 2 cards/);
});
