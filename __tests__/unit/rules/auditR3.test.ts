/** Engine audit, round 3 (docs/ENGINE_AUDIT.md): faults the round found. */
import { Stage } from '../../../rules/scripts/audit/stage';
import { declareBlockers } from '../../../rules/engine/combat';
import { applyOverlay } from '../../../rules/state/overlay';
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

it('R3-136: counters put before the permanent becomes a creature are put on a noncreature (608.2c, 614.1a)', () => {
  const s = new Stage('t', [{ battlefield: ['Hardened Scales', 'Crawling Barrens', ...Array(4).fill('Forest')] }, {}]);
  s.will(/Crawling Barrens/i, true);
  s.use('Crawling Barrens', 1, 0, { pay: Array(4).fill('Forest') }); s.resolveTop();
  const barrens = s.find('Crawling Barrens', 0, 'battlefield');
  expect(s.t.cards[barrens].counters['+1/+1']).toBe(2);
  expect(s.chars(barrens)!.typeLine).toMatch(/Creature/);
});

it('R3-123: attackers that died since don\'t take the declare blockers and combat damage steps away (508.8)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf', 'Mountain'], hand: ['Lightning Bolt'] }]);
  s.will(/target for Lightning Bolt/i, ['Lab Bear']);
  s.attack(['Lab Bear']);
  expect(s.t.step).toBe('declare_attackers');
  if (s.snap!.stack.priority === 0) s.pass();
  s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle();
  s.act({ kind: 'advance', seat: 0, until: 'main2' }, 'main 2');
  const said = s.lines.join('\n');
  expect(said).toMatch(/You: declare_blockers/);
  expect(said).toMatch(/You: combat_damage/);
});

it('R3-165: whom it attacks is asked with the revealed card in sight (608.2c, 508.4)', () => {
  const s = new Stage('t', [{ battlefield: ['Raph & Mikey, Troublemakers'], library: ['Forest', 'Lab Dragon'] }, {}, {}]);
  s.attack(['Raph & Mikey, Troublemakers']); s.resolveTop();
  expect(s.lines.join('\n')).toMatch(/Lab Dragon enters attacking: which player/);
});

it('R3-141, R3-164: why a creature can\'t block names the card that said so', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', 'Rogue\'s Passage', ...Array(4).fill('Forest')] }, { battlefield: ['Lab Elf'] }]);
  s.will(/target for Rogue/i, ['Lab Bear']);
  s.use('Rogue\'s Passage', 1, 0, { pay: Array(4).fill('Forest') }); s.settle();
  const bear = s.find('Lab Bear', 0, 'battlefield'), elf = s.find('Lab Elf', 1, 'battlefield');
  const view = { table: s.t, overlay: applyOverlay(s.snap!.overlay, { type: 'combat', combat: { attackingSeat: 0, attackers: [{ iid: bear, defender: 1, blockedBy: [], blocked: false }] } as never }) };
  expect(declareBlockers(view as never, s.behaviourOf, [{ blocker: elf, attacker: bear }] as never).problems.join()).toContain("Lab Bear can't be blocked (Rogue's Passage)");
});

it('R3-167: "that permanent\'s mana value" is the exiled one\'s, not the creature\'s that gets the counters (608.2h)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Elf', 'Forest', 'Forest', 'Forest', 'Forest'], hand: ['Ruinous Intrusion'] }, { battlefield: ['Wilderness Reclamation'] }]);
  s.will(/exile target/i, ['Wilderness Reclamation'], 0); s.will(/put X/i, ['Lab Elf'], 0);
  s.put('Ruinous Intrusion', 0, {}, { pay: Array(4).fill('Forest') }); s.settle();
  expect(s.t.cards[s.find('Lab Elf', 0, 'battlefield')].counters['+1/+1']).toBe(4);
  expect(s.lines.join('\n')).toMatch(/where X is that permanent's mana value/);
});

it('R3-172: "damage can\'t be prevented" is said of all damage, not of its controller (615.12)', () => {
  const s = new Stage('t', [{ battlefield: [...Array(4).fill('Forest'), 'Mountain', 'Mountain'], hand: ['Pyrewood Gearhulk'] }, {}]);
  s.put('Pyrewood Gearhulk', 0, {}, { pay: [...Array(4).fill('Forest'), 'Mountain', 'Mountain'] }); s.settle();
  const said = s.notes.join('\n');
  expect(said).toMatch(/damage can't be prevented until end of turn/);
  expect(said).not.toMatch(/You can't have damage/);
});

it('R3-176: evoke\'s trigger and the creature\'s own enters triggers go on the stack in the order their controller picks (603.3b, 702.74a)', () => {
  const s = new Stage('t', [{ hand: ['Fury', 'Lightning Bolt'] }, { battlefield: ['Lab Bear'] }]);
  s.will(/exile/i, ['Lightning Bolt'], 0); s.will(/target/i, ['Lab Bear'], 0);
  s.put('Fury', 0, { alt: 'evoke' }, { pay: [] }); s.resolveTop();
  expect(s.lines.filter((l) => /order your triggers/.test(l)).join()).toMatch(/evoke/);
  expect(s.snap!.stack.items).toHaveLength(2);
});

it('R3-182: a card from any graveyard goes to its owner\'s hand (400.3)', () => {
  const back = (what: object) => effectsWords([{ kind: 'return_from_graveyard', what: { quantifier: 'target', noun: 'card', zone: 'graveyard', ...what }, to: 'hand' }] as never);
  expect(back({})).toMatch(/to its owner's hand/);
  expect(back({ controller: 'you' })).toMatch(/to your hand/);
});

it('R3-198: a trigger\'s target is asked knowing the card drawn in the same resolution (603.3d)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Elf', 'Swamp', 'Swamp', 'Swamp'], hand: ['Sephiroth, Fabled SOLDIER'], library: ['Lab Dragon', 'Forest'] }, {}, {}]);
  const asked: { drawn?: string[] }[] = [];
  s.will(/sacrifice/i, (q) => (q.kind === 'may' ? true : [s.find('Lab Elf', 0, 'battlefield')]), 0, true);
  s.will(/which opponent/i, (q) => { asked.push(q as never); return ['p1']; }, 0);
  s.put('Sephiroth, Fabled SOLDIER', 0, {}, { pay: ['Swamp', 'Swamp', 'Swamp'] }); s.settle();
  expect(asked).toHaveLength(1);
  expect(asked[0].drawn).toEqual(['Lab Dragon']);
});

it('R3-039: after a trigger\'s target is chosen the active player has priority, not whoever chose it (117.3b, 603.3d)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Elf', 'Lab Bear', 'Plains', 'Plains', 'Plains', 'Plains'], hand: ['Restoration Angel'] }, { battlefield: ['Lab Dragon'] }]);
  s.act({ kind: 'hold', seat: 0, on: true }, 'hold on');
  s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'next turn'); s.replies();
  for (let k = 0; k < 12 && (s.t.activeSeat !== 1 || s.snap!.stack.priority !== 0); k++) s.pass();
  expect(s.t.activeSeat).toBe(1);
  s.will(/target/i, ['Lab Bear'], 0);
  s.put('Restoration Angel', 0, {}, { pay: Array(4).fill('Plains') }); s.resolveTop();
  expect(s.snap!.stack.items.map((x) => x.kind)).toEqual(['triggered']);
  expect(s.snap!.stack.priority).toBe(1);
});
