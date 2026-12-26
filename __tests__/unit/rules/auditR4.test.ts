/** Engine audit, round 4 (docs/ENGINE_AUDIT.md): faults the round found. */
import { describe as describeEvent } from '../../../game/describe';
import { spellAsCast } from '../../../rules/stack/resolve';
import { devotion } from '../../../rules/engine/conditions';
import { blockRestriction } from '../../../rules/engine/combat';
import { viewFor } from '../../../game/view';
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

it('R4-067: the log names only what was untapped, never a permanent that wasn\'t tapped (701.26b)', () => {
  const s = new Stage('t', [{ battlefield: ['Aurelia, the Warleader', 'Lab Bear'] }, {}]);
  s.attack(['Aurelia, the Warleader', 'Lab Bear']); s.resolveTop(); s.replies();
  const line = s.lines.filter((l) => /log: Untapped/.test(l)).join();
  expect(line).toMatch(/Lab Bear/);
  expect(line).not.toMatch(/Aurelia/);
});

it('R4-082: "change the target to this": no other target is offered (115.7a, 608.2c)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', ...Array(5).fill('Island')], hand: ['Hydroelectric Specimen'] }, { battlefield: ['Mountain', 'Lab Dragon'], hand: ['Lightning Bolt'] }]);
  const bear = s.find('Lab Bear', 0, 'battlefield');
  s.act({ kind: 'hold', seat: 1, on: true }, 'hold'); s.pass();
  s.will(/target/i, [bear], 1);
  s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.pass();
  s.will(/change the target/i, true, 0);
  s.put('Hydroelectric Specimen', 0, {}, { pay: Array(3).fill('Island') }); s.resolveTop(); s.resolveTop();
  expect(s.lines.filter((l) => /new target for/.test(l))).toEqual([]);
  const bolt = s.snap!.stack.items.find((i) => i.source.name === 'Lightning Bolt')!;
  expect(Object.values(bolt.targets).flat()).toEqual([{ iid: s.findAny('Hydroelectric Specimen', 0, 'battlefield') }]);
});

it('R4-082: cast with its back face up, it enters that way: not said to transform (702.146b, 712.14a)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', ...Array(2).fill('Plains'), 'Island', 'Island'], graveyard: ['Dorothea, Vengeful Victim'] }, {}]);
  s.will(/target/i, ['Lab Bear'], 0);
  s.put('Dorothea, Vengeful Victim', 0, { alt: 'disturb' }, { from: 'graveyard', pay: ['Plains', 'Island', 'Plains'] }); s.settle();
  const lines = s.lines.join('\n');
  expect(lines).toMatch(/Dorothea's Retribution is face up/);
  expect(lines).not.toMatch(/Transformed/);
});

it('R4-130: a creature with disguise is cast face down from the top of the library, unnamed to the others (702.168a, 708.4)', () => {
  const s = new Stage('t', [{ battlefield: ['Yarus, Roar of the Old Gods', 'Elven Chorus', 'Forest', 'Forest', 'Forest'], library: ['Experiment Twelve', 'Forest'] }, {}]);
  const x = s.find('Experiment Twelve', 0, 'library');
  s.act({ kind: 'cast', seat: 0, iid: x, info: { faceDown: 'disguise' }, pay: { sources: s.sources(['Forest', 'Forest', 'Forest'], 0) } } as never, 'casts it face down');
  expect(s.snap!.stack.items.map((i) => i.source.name)).toEqual([expect.stringMatching(/^Face-down/)]);
  expect(JSON.stringify(viewFor(s.t, 1))).not.toContain('Experiment Twelve');
  s.settle();
  expect(s.t.players[0].zones.battlefield).toContain(x);
  expect(s.t.cards[x].faceDown).toBe(true);
  expect(s.lines.filter((l) => /^\s*(log|note):/.test(l)).join()).not.toMatch(/Experiment Twelve/);
});

it('R4-133: "doesn\'t untap during its controller\'s next untap step" is said as that, not "until" it (502.3)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear'] }, { battlefield: ['Wall of Frost'] }]);
  s.will(/block/i, [s.find('Wall of Frost', 1, 'battlefield')], 1);
  s.attack(['Lab Bear']); s.settle();
  const said = s.notes.join('\n');
  expect(said).toMatch(/Lab Bear can't untap during its controller's next untap step/);
});

it('R4-166: "that spell\'s mana value" later is that of the face that was cast (712.8c, 608.2h)', () => {
  const s = new Stage('t', [{ battlefield: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], hand: ['Esika, God of the Tree // The Prismatic Bridge'] }, { battlefield: ['Island', 'Island'], hand: ['Mana Drain'] }]);
  s.act({ kind: 'hold', seat: 1, on: true }, 'hold');
  s.put(s.findAny('Esika, God of the Tree', 0), 0, { face: 1 }, { pay: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'] }); s.pass();
  s.will(/target/i, (q) => [(q as { among: string[] }).among[0]], 1);
  s.put('Mana Drain', 1, {}, { pay: ['Island', 'Island'] }); s.settle();
  expect(s.snap!.overlay.delayed?.map((d) => (d.effects[0] as { amount?: unknown }).amount)).toEqual([5]);
});

it('R4-192: a spell cast from another player\'s library is a source its caster controls (112.2, 614.1a)', () => {
  const s = new Stage('t', [{ battlefield: ['Twinflame Tyrant', 'Etali, Primal Storm'], library: ['Forest'] }, { library: ['Lightning Bolt'] }, { library: ['Forest'] }]);
  s.will(/cast any|cast it|cast one/i, (q) => (q.kind === 'may' ? true : [(q as { among: string[] }).among[0]]), 0);
  s.will(/target/i, ['p2'], 0);
  s.attack([s.find('Etali, Primal Storm', 0, 'battlefield')], 1); s.settle();
  expect(s.t.players[2].life).toBe(34);
});

it('R4-162: "protection from mana value 3 or less": no target, no block, no damage from such a source (702.16b, e, f)', () => {
  const s = new Stage('t', [{ battlefield: ['Reaver Titan', 'Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Bear', 'Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }]);
  const titan = s.find('Reaver Titan', 0, 'battlefield');
  s.will(/crew/i, ['Lab Dragon'], 0); s.use('Reaver Titan', 3); s.settle();
  const offered: string[] = [];
  s.act({ kind: 'hold', seat: 1, on: true }, 'hold'); s.pass();
  s.will(/target/i, (q) => { offered.push(...(q as { among: string[] }).among); return [offered[0]]; }, 1);
  s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] });
  expect(offered.length).toBeGreaterThan(0);
  expect(offered).not.toContain(titan);
  s.act({ kind: 'hold', seat: 1, on: false }, 'hold'); s.settle();
  s.attack([titan]);
  const view = { table: s.t, overlay: s.snap!.overlay };
  expect(blockRestriction(view, s.behaviourOf, s.find('Lab Bear', 1, 'battlefield'), titan)).toMatch(/protection from mana value 3 or less/);
  expect(blockRestriction(view, s.behaviourOf, s.find('Lab Dragon', 1, 'battlefield'), titan)).toBeNull();
});

it('R4-058, R4-165: a copy of a permanent spell becomes a token: the log doesn\'t say one was created (608.3f)', () => {
  const s = new Stage('t', [{}, {}]);
  const def = Object.values(s.t.defs)[0] ?? { id: 'x', name: 'Bear', typeLine: 'Creature' };
  const event = { type: 'token_create', seat: 0, def, count: 1 } as never;
  expect(describeEvent(s.t, event)).toMatch(/^Created /);
  expect(describeEvent(s.t, { ...(event as object), notCreated: true } as never)).toMatch(/copy became a token/);
});

it('R4-213: "if it was a Hamster" about a sacrificed token is known, not asked (608.2h, 603.12)', () => {
  const s = new Stage('t', [{ battlefield: [...Array(2).fill('Mountain'), ...Array(2).fill('Forest')], hand: ['Minsc & Boo, Timeless Heroes'], library: ['Forest', 'Forest'] }, {}]);
  s.will(/create a legendary/i, true, 0);
  s.put('Minsc & Boo, Timeless Heroes', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.settle();
  const hand = s.t.players[0].zones.hand.length;
  s.will(/target/i, ['p1'], 0);
  s.use('Minsc & Boo, Timeless Heroes', 2); s.settle();
  expect(s.lines.join('\n')).not.toMatch(/is it true/);
  expect(s.t.players[1].life).toBe(39);
  expect(s.t.players[0].zones.hand.length).toBe(hand + 1);
});

it('R4-194: ward and another "becomes the target" trigger of one player are ordered by that player (603.3b)', () => {
  const s = new Stage('t', [{ battlefield: ['Venerated Rotpriest', 'Adrix and Nev, Twincasters'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
  s.act({ kind: 'hold', seat: 1, on: true }, 'hold'); s.pass();
  s.will(/target/i, ['Adrix and Nev, Twincasters'], 1); s.will(/target/i, ['p1'], 0);
  let labels: string[] = [];
  s.will(/order your triggers/i, (q) => { const items = (q as { items: { id: string; label: string }[] }).items; labels = items.map((i) => i.label); return items.map((i) => i.id).reverse(); }, 0);
  s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] });
  expect(labels).toEqual([expect.stringMatching(/Venerated Rotpriest/), expect.stringMatching(/ward \(\{2\}\)/)]);
  expect(s.snap!.stack.items.map((i) => i.text)).toEqual([expect.stringMatching(/Swords/), expect.stringMatching(/ward/), expect.stringMatching(/Rotpriest/)]);
});

it('R4-194: ward triggers for a trigger whose only legal target is taken without asking (702.21a)', () => {
  const s = new Stage('t', [{ battlefield: ['Adrix and Nev, Twincasters'] }, { battlefield: Array(4).fill('Swamp'), hand: ['Ravenous Chupacabra'] }]);
  s.to('next_turn'); s.settle();
  if (s.t.step !== 'main1') s.to('main1');
  s.put('Ravenous Chupacabra', 1, {}, { pay: Array(4).fill('Swamp') }); s.resolveTop();
  expect(s.snap!.stack.items.map((i) => i.text).join()).toMatch(/Chupacabra.*ward/);
});

it('R4-195: devotion doesn\'t count the mana cost of a locked door (700.5, 709.5)', () => {
  const s = new Stage('t', [{ battlefield: [...Array(4).fill('Mountain')], hand: ['Spiked Corridor // Torture Pit'] }, {}]);
  s.put(s.findAny('Spiked Corridor // Torture Pit', 0), 0, { half: 1 }, { pay: Array(4).fill('Mountain') }); s.settle();
  expect(devotion({ table: s.t, controller: 0, sourceIid: null } as never, 0, ['R'])).toBe(1);
});

it('R4-204: an artifact creature may be kept as the artifact, the creature or both: its controller chooses (608.2d)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', ...Array(5).fill('Plains')], hand: ['Cataclysmic Gearhulk'] }, {}]);
  s.will(/keep a creature/i, ['Cataclysmic Gearhulk'], 0);
  s.put('Cataclysmic Gearhulk', 0, {}, { pay: Array(5).fill('Plains') }); s.settle();
  expect(s.t.players[0].zones.graveyard.map((x) => s.name(x))).toEqual(['Lab Bear']);
});

it('a spell cast with the back face of a nonmodal card has the mana value of its front (202.3b)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', ...Array(2).fill('Plains'), 'Island'], graveyard: ['Dorothea, Vengeful Victim'] }, {}]);
  s.will(/target/i, ['Lab Bear'], 0);
  s.put('Dorothea, Vengeful Victim', 0, { alt: 'disturb' }, { from: 'graveyard', pay: ['Plains', 'Island', 'Plains'] });
  expect(spellAsCast(s.t, s.snap!.stack.items[0])).toMatchObject({ controller: 0, manaValue: 2 });
});
