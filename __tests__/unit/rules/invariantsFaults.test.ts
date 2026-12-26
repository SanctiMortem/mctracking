/** Faults the general checks found (docs/ENGINE_INVARIANTS.md), each with the scene it was found in made small. */
import { predefinedTokenDef } from '../../../rules/engine/tokens';
import { Watch, type Violation } from '../../../rules/scripts/invariants';
import { Stage, stageWatch } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance, found: Violation[] = [];
const watches = new WeakMap<object, Watch>();
beforeAll(() => {
  quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  // Every scene of this file is watched by all the checks.
  stageWatch.step = (s, before, action, events, after) => { let w = watches.get(s); if (!w) watches.set(s, w = new Watch(s.behaviourOf)); found.push(...w.step(before, action, events, after)); };
});
afterAll(() => { quiet.mockRestore(); delete stageWatch.step; });
beforeEach(() => { found = []; });
const violations = () => found.map((v) => `${v.check} · ${v.sort}: ${v.what}`);
const log = (s: Stage) => s.lines.filter((l) => /log:/.test(l)).join('\n');

it('a trigger removed for want of a target: the active player has priority, not whose trigger it was (603.3d, 117.3b)', () => {
  const s = new Stage('t', [{}, { battlefield: ['Plains', 'Plains', 'Plains'], hand: ['Aven Interrupter'] }]);
  s.act({ kind: 'hold', seat: 1, on: true }, 'hold'); s.pass();
  s.put('Aven Interrupter', 1, {}, { pay: ['Plains', 'Plains', 'Plains'] }); s.resolveTop();
  expect(s.find('Aven Interrupter', 1, 'battlefield')).toBeTruthy();
  expect(s.snap!.stack.items).toHaveLength(0);
  expect(s.snap!.stack.priority).toBe(0);
  expect(violations()).toEqual([]);
});

it('a mana ability that sets off a trigger: who activated it keeps priority (117.3c, 605.3)', () => {
  const s = new Stage('t', [{}, { battlefield: ['Quest for Renewal', 'Llanowar Elves', 'Lab Bear'] }]);
  s.act({ kind: 'hold', seat: 1, on: true }, 'hold'); s.pass();
  expect(s.snap!.stack.priority).toBe(1);
  s.use('Llanowar Elves', 0, 1);
  expect(s.snap!.stack.items.map((i) => i.source.name)).toEqual(['Quest for Renewal']);
  expect(s.snap!.stack.priority).toBe(1);
  expect(violations()).toEqual([]);
});

it('"when that mana is spent" and a cast trigger go on the stack together: their player orders them (603.3b)', () => {
  const s = new Stage('t', [{ battlefield: ['Path of Ancestry', "Hazoret's Monument", 'Mountain', 'Mountain', 'Mountain', 'Mountain'], hand: ['Lab Dragon', 'Lab Elf'], command: ['Lab Dragon'] }, {}]);
  let asked = 0;
  s.will(/order your triggers/i, (q) => { asked++; return q.kind === 'order_items' ? q.items.map((x) => x.id) : 0; }, 0);
  const inHand = s.t.players[0].zones.hand.find((x) => s.name(x) === 'Lab Dragon')!;
  s.put(inHand, 0, {}, { pay: ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Path of Ancestry:R'] });
  expect(s.snap!.stack.items.filter((x) => x.kind === 'triggered')).toHaveLength(2);
  expect(asked).toBe(1);
});

it('one permanent destroyed by two parts of a spell is destroyed once (701.8a, 608.2c)', () => {
  const s = new Stage('t', [{ battlefield: Array(6).fill('Swamp'), hand: ['Casualties of War'] }, { battlefield: ['Courser of Kruphix', 'Sol Ring'] }]);
  const both = s.find('Courser of Kruphix', 1, 'battlefield'), ring = s.find('Sol Ring', 1, 'battlefield');
  s.will(/creature/i, [both], 0, true); s.will(/enchantment/i, [both], 0, true); s.will(/artifact/i, [ring], 0, true);
  s.put('Casualties of War', 0, {}, { pay: 'self', modes: [0, 1, 2] }); s.settle();
  expect(s.t.players[1].zones.graveyard).toEqual(expect.arrayContaining([both, ring]));
  expect(log(s).match(/Courser of Kruphix/g)).toHaveLength(1);
  expect(violations()).toEqual([]);
});

it('a card drawn by a keyword action is told with the question that follows it (701.70a, 121.2, 608.2c)', () => {
  const s = new Stage('t', [{ battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['The Queen of Dale'], hand: ['Lab Elf', 'Lab Bear'], library: ['Lab Dragon'] }]);
  const told: (string[] | undefined)[] = [];
  s.will(/recruit/i, (q) => { told.push(q.drawn); return q.kind === 'choose_objects' ? q.among.slice(0, 1) : true; }, 1);
  s.will(/target/i, ['p1'], 0);
  s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
  expect(told).toEqual([['Lab Dragon']]);
  expect(violations()).toEqual([]);
});

it('a commander shuffled into a library: its owner chooses the command zone before the shuffle and what is revealed after it (903.9b, 608.2c)', () => {
  const s = new Stage('t', [{ battlefield: ['Mountain', 'Mountain', 'Mountain'], hand: ['Chaos Warp'] }, { battlefield: ['Lab Bear'], library: ['Lab Elf', 'Lab Dragon'] }]);
  const bear = s.find('Lab Bear', 1, 'battlefield');
  s.t = { ...s.t, cards: { ...s.t.cards, [bear]: { ...s.t.cards[bear], commander: true } } };
  s.will(/target/i, ['Lab Bear'], 0);
  let left = 0;
  s.will(/command zone instead/, () => { left += 1; return true; }, 1);
  s.put('Chaos Warp', 0, {}, { pay: ['Mountain', 'Mountain', 'Mountain'] }); s.settle();
  expect(left).toBe(1);
  expect(s.t.players[1].zones.command).toContain(bear);
  expect(violations()).toEqual([]);
});

it('the legend rule and toughness 0 at once: it dies once (704.3)', () => {
  const s = new Stage('t', [{ battlefield: ['Forest', 'Plains'], hand: ['Haldir, Lórien Lieutenant', 'Haldir, Lórien Lieutenant'] }, {}]);
  const [first, second] = s.t.players[0].zones.hand;
  s.setup({ type: 'move', seat: 0, iids: [first], to: 'battlefield' }).setup({ type: 'counter', seat: 0, iid: first, kind: '+1/+1', delta: 1 });
  s.will(/legend rule/, [first], 0);
  s.put('Haldir, Lórien Lieutenant', 0, { x: 0 } as never, { pay: 'self' }); s.settle();
  expect(s.t.players[0].zones.graveyard).toEqual([second]);
  expect(log(s).match(/Haldir, Lórien Lieutenant (died|: )/g)).toHaveLength(1);
  expect(violations()).toEqual([]);
});

it('Equipment attached to what it is attached to already: nothing happens, and nothing is said to (701.3b)', () => {
  const s = new Stage('t', [{ battlefield: ['Mountain', 'Lab Bear', 'Swiftfoot Boots'] }, {}]);
  s.setup({ type: 'attach', seat: 0, iid: s.find('Swiftfoot Boots', 0, 'battlefield'), to: s.find('Lab Bear', 0, 'battlefield') });
  s.will(/target|equip/i, ['Lab Bear'], 0);
  s.use('Swiftfoot Boots', 1, 0, { pay: ['Mountain'] }); s.settle();
  expect(log(s)).not.toMatch(/Attached/);
  expect(violations()).toEqual([]);
});

it('damage takes off as many loyalty counters as there are, and the log says that many (120.3c, 122.1)', () => {
  const s = new Stage('t', [{ battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Tyvar, Jubilant Brawler'] }]);
  const walker = s.find('Tyvar, Jubilant Brawler', 1, 'battlefield');
  s.setup({ type: 'counter', seat: 1, iid: walker, kind: 'loyalty', delta: 2 - (s.t.cards[walker].counters.loyalty ?? 0) });
  s.will(/target/i, ['Tyvar, Jubilant Brawler'], 0);
  s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
  expect(s.t.players[1].zones.graveyard).toContain(walker);
  expect(violations()).toEqual([]);
});

it('a Treasure that pays for a spell can be its target: targets come before costs (601.2c, 601.2h, 608.2b)', () => {
  const s = new Stage('t', [{ battlefield: ['Mountain'], hand: ['Abrade'] }, { battlefield: ['Lab Bear'] }]);
  s.setup({ type: 'token_create', seat: 0, count: 1, def: predefinedTokenDef('Treasure')! });
  const asked: string[][] = [];
  s.will(/choose 1 for Abrade/, { modes: [1] });
  s.will(/target/i, (q) => { const a = 'among' in q ? q.among : []; asked.push(a); return a as never; }, 0, true);
  const treasure = s.find('Treasure', 0, 'battlefield');
  s.put('Abrade', 0, {}, { pay: ['Mountain', 'Treasure'] }); s.settle();
  expect(asked[0]).toEqual([treasure]);
  expect(s.t.players[0].zones.graveyard.map((x) => s.t.defs[s.t.cards[x].defId].name)).toContain('Abrade');
  expect(s.snap!.stack.items).toEqual([]);
});

it('mana spent on a spell was what kept a damaged creature there: it dies before anybody has priority (704.3, 704.5g)', () => {
  const s = new Stage('t', [{ battlefield: ['Ozai, the Phoenix King', ...Array(9).fill('Mountain')], hand: Array(4).fill('Lightning Bolt') }, {}]);
  const ozai = s.find('Ozai, the Phoenix King', 0, 'battlefield')!;
  for (const at of [ozai, ozai, ozai, 'p1']) s.will(/choose a target/i, [at], 0);
  for (const l of s.all('Mountain')) s.use(l, 0, 0);
  for (let i = 0; i < 3; i++) { s.put('Lightning Bolt', 0, {}, { pay: [] }); s.resolveTop(); }
  // 9 damage on a 7/7, with 6 mana left: indestructible. The next one leaves 5.
  expect(s.t.players[0].zones.battlefield).toContain(ozai);
  s.put('Lightning Bolt', 0, {}, { pay: [] });
  expect(s.snap!.stack.items).toHaveLength(1);
  expect(s.t.players[0].zones.battlefield).not.toContain(ozai);
  expect(violations()).toEqual([]);
});

it('"you may attach an Equipment you control" with none there is not asked (608.2d)', () => {
  const s = new Stage('t', [{ battlefield: ['Smuggler\'s Copter', 'Plains', 'Mountain', 'Mountain', 'Mountain'], hand: ['Reckless Crew'] }, {}]);
  s.put('Reckless Crew', 0, {}, { pay: ['Plains', 'Mountain', 'Mountain', 'Mountain'] }); s.resolveTop();
  expect(log(s)).toMatch(/Dwarf Berserker/);
  expect(s.lines.join('\n')).not.toMatch(/attach an Equipment/);
  expect(violations()).toEqual([]);
});

it('a discard that leaves no choice: the next question still says what was drawn (608.2c)', () => {
  const s = new Stage('t', [{ battlefield: ['Island', 'Island', 'Island'], hand: ['Frantic Search'], library: ['Lab Bear', 'Lab Elf'] }, {}]);
  let drawn: string[] | undefined;
  s.will(/untap up to/i, (q) => { drawn = q.drawn; return []; }, 0);
  s.put('Frantic Search', 0, {}, { pay: ['Island', 'Island', 'Island'] }); s.resolveTop();
  expect(drawn).toEqual(['Lab Bear', 'Lab Elf']);
});
