/** Engine audit, round 3 (docs/ENGINE_AUDIT.md): faults the round found. */
import { Stage } from '../../../rules/scripts/audit/stage';
import { altCosts } from '../../../rules/engine/altCosts';
import { predefinedTokenDef } from '../../../rules/engine/tokens';
import { effectsWords } from '../../../rules/stack/words';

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

it('R3-006: a plotted card has no other alternative cost (118.9a, 702.170d)', () => {
  const s = new Stage('t', [{ battlefield: Array(4).fill('Plains'), hand: ['Damn'] }, {}]);
  const iid = s.find('Damn', 0, 'hand');
  const alts = () => altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, iid).map((a) => a.alt);
  expect(alts()).toEqual(['overload']);
  s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'exile' }] }, 'exile it');
  const overlay = { ...s.snap!.overlay, mayPlay: [{ iids: [iid], seat: 0, mode: 'cast', until: 'rest_of_game', by: 0, turn: 1, free: true, plotted: true, zone: 'exile' }] };
  expect(altCosts({ table: s.t, overlay: overlay as never }, s.behaviourOf, 0, iid)).toEqual([]);
});

it('R3-009: the total cost is settled before mana is made for it (601.2f, 601.2g)', () => {
  // A Treasure that is a creature until end of turn is sacrificed for mana: with it the board had five creatures.
  const s = new Stage('t', [{ battlefield: ['Mountain', 'Mountain', 'Mountain', 'Vihaan, Goldwaker', 'Professional Face-Breaker'], hand: ['Blasphemous Act'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }]);
  s.act({ kind: 'manual', seat: 0, events: [{ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 1 }] }, 'a Treasure');
  s.will(/Vihaan|become|3\/3/i, true, 0, true);
  s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'combat'); s.resolveTop(); s.replies(); s.attack([]);
  expect(s.chars(s.find('Treasure', 0, 'battlefield'))!.typeLine).toMatch(/Creature/);
  s.put('Blasphemous Act', 0, {}, { pay: ['Mountain', 'Mountain', 'Mountain', 'Treasure:R'] });
  expect(s.notes.join('\n')).not.toMatch(/doesn't cover/);
  expect(s.snap!.stack.items.map((x) => x.source.name)).toEqual(['Blasphemous Act']);
});

it('R3-025: fused only from the hand (702.102a)', () => {
  const s = new Stage('t', [{ battlefield: ['Mountain', 'Mountain', 'Plains'], exile: ['Wear // Tear'] }, { battlefield: ['Lab Relic', 'Lab Shrine'] }]);
  s.put('Wear // Tear', 0, { half: 'fuse' }, { pay: ['Mountain', 'Mountain', 'Plains'] });
  expect(s.lines.join('\n')).toMatch(/REFUSED.*only from your hand \(702\.102a\)/);
});

it('R3-073: put onto the battlefield tapped while lands enter untapped: never said to be tapped (614.6)', () => {
  const s = new Stage('t', [{ battlefield: ['Spelunking', 'Forest', 'Forest', 'Forest'], hand: ['Rampant Growth'], library: Array(10).fill('Forest') }, {}]);
  s.put('Rampant Growth', 0, {}, { pay: ['Forest', 'Forest'] }); s.settle();
  const field = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest');
  expect(field).toHaveLength(4);
  expect(field.filter((i) => !s.t.cards[i].tapped)).toHaveLength(2);
  expect(s.lines.join('\n')).not.toMatch(/log: Untapped Forest/);
});

it('R3-043: "becomes" says what it gains too', () => {
  const effect = { kind: 'becomes', what: { quantifier: 'this' }, setTypes: ['artifact'], setSubtypes: ['Equipment'], loseAbilities: true, duration: 'permanent', abilities: [
    { kind: 'activated', costs: [{ kind: 'mana', mana: '{3}' }], effects: [{ kind: 'attach', what: { quantifier: 'this' }, to: { quantifier: 'target', types: ['creature'], controller: 'you' } }] },
    { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped' }, power: 3, toughness: 3 } }] };
  const said = effectsWords([effect as never]);
  expect(said).toContain('loses all other abilities and gains “{3}: attach');
  expect(said).toContain('+3/+3');
});
