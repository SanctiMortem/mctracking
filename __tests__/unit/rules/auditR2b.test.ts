/** Engine audit, round 2 (docs/ENGINE_AUDIT.md): faults the lead repaired. */
import { describe as say_ } from '../../../game/describe';
import { predefinedTokenDef } from '../../../rules/engine/tokens';
import { manaWords } from '../../../rules/engine/mana';
import { mayPlayWords } from '../../../rules/engine/live';
import { Stage } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

it('"modified creatures": those this spell itself just put a counter on too (608.2c, 700.9)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Forest', 'Forest'], hand: ['Silkguard'] }, {}]);
  s.will(/target/i, ['Lab Bear']);
  s.put('Silkguard', 0, { x: 1 }, { pay: ['Forest', 'Forest'] });
  s.settle();
  expect(s.chars(s.find('Lab Bear', 0, 'battlefield'))!.keywords).toContain('hexproof');
  expect(s.chars(s.find('Lab Elf', 0, 'battlefield'))!.keywords).not.toContain('hexproof');
});

describe('a land that enters tapped while another permanent has lands enter untapped (616.1e)', () => {
  const run = (answer: string) => {
    const s = new Stage('t', [{ battlefield: ['Spelunking'], hand: ['Sheltered Thicket'], library: Array(10).fill('Forest') }, {}]);
    s.will(/which do you apply last/i, answer);
    s.land('Sheltered Thicket');
    return { s, tapped: s.t.cards[s.find('Sheltered Thicket', 0, 'battlefield')].tapped };
  };
  it('its controller chooses; the answer is remembered', () => {
    const { s, tapped } = run('It enters untapped');
    expect(tapped).toBe(false);
    expect(s.lines.join('\n')).toMatch(/which do you apply last/);
    expect(Object.values(s.snap!.overlay.orderChoice ?? {})).toEqual([{ set: s.find('Spelunking', 0, 'battlefield'), order: ['untapped'] }]);
  });
  it('or tapped', () => { expect(run('It enters tapped').tapped).toBe(true); });
});

it('a "permanent card" in a graveyard is never an instant or a sorcery (110.4a)', () => {
  const s = new Stage('t', [{ battlefield: ['Evolution Witness', 'Forest', 'Forest'], graveyard: ['Explore', 'Lab Relic', 'Wood Elves'] }, {}]);
  s.will(/target for Evolution Witness/i, ['Wood Elves']);
  s.use('Evolution Witness', 0, 0, { pay: ['Forest', 'Forest'] }); s.settle();
  const asked = s.lines.filter((l) => /target for Evolution Witness.*\[/.test(l)).join();
  expect(asked).toContain('Lab Relic');
  expect(asked).not.toContain('Explore');
});

it('mana that something keeps is not said to float only until the end of the step (500.5)', () => {
  const s = new Stage('t', [{ battlefield: ['Electro, Assaulting Battery', 'Mountain'], hand: ['Lightning Bolt'] }, {}]);
  s.will(/target for Lightning Bolt/i, ['Opp']);
  s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
  const said = s.notes.filter((n) => /You add \{R\}/.test(n)).join();
  expect(said).toContain('(floating)');
});

it('marks the engine keeps are said in words, or not at all', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear'] }, {}]);
  const bear = s.find('Lab Bear', 0, 'battlefield');
  const say = (key: string, value: string | null) => say_(s.t, { type: 'choose', seat: 0, iid: bear, key, value } as never, null);
  expect(say('suspected', 'yes')).toBe('Lab Bear is suspected');
  expect(say('suspected', null)).toBe('Lab Bear is no longer suspected');
  expect(say('castBy', '0')).toBe('');
  expect(say('player', '1')).toBe('Chose Opp for Lab Bear');
  expect(say_(s.t, { type: 'life', seat: 0, delta: 0 } as never, null)).toBe('');
});

it('a kicker on a spell cast free as another resolves is paid from the lands there (118.9d, 608.2g)', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Dragon', ...Array(9).fill('Forest')], hand: ["Rishkar's Expertise"], library: ['Forest', 'Forest', 'Forest', 'Forest', 'Inscription of Abundance', ...Array(5).fill('Forest')] }, {}]);
  s.will(/without paying/i, ['Inscription of Abundance']); s.will(/kick/i, true); s.will(/choose 1 to 3/i, { modes: [0] }); s.will(/target/i, ['Lab Dragon']);
  s.put("Rishkar's Expertise", 0, {}, { pay: Array(6).fill('Forest') });
  s.settle();
  const lands = s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Forest');
  expect(lands.filter((x) => s.t.cards[x].tapped)).toHaveLength(9);
  expect(s.notes.join('\n')).not.toMatch(/pay it by hand/);
});

it('the note on what may be cast names every owner', () => {
  const table = { players: [{ name: 'You' }, { name: 'Opp' }, { name: 'Cara' }], cards: { c1: { owner: 1, defId: 'a' }, c2: { owner: 2, defId: 'b' } }, defs: { a: { name: 'A' }, b: { name: 'B' } } };
  const words = mayPlayWords(table as never, { tableEvents: [], overlayEvents: [{ type: 'may_play', grant: { seat: 0, iids: ['c1', 'c2'], mode: 'cast', until: 'end_of_turn', limit: 1 } }] } as never, 'Locke');
  expect(words).toEqual(["Locke: You may cast one of A, B this turn (Opp's and Cara's cards)"]);
});

it('a card over a total limit by itself is not offered (601.2c)', () => {
  const s = new Stage('t', [{ battlefield: ['Swamp', 'Swamp', 'Swamp'], hand: ['Call of the Death-Dweller'], graveyard: ['Lab Dragon', 'Lab Bear', 'Lab Elf'] }, {}]);
  s.will(/target/i, ['Lab Bear']);
  s.put('Call of the Death-Dweller', 0, {}, { pay: ['Swamp', 'Swamp', 'Swamp'] }); s.settle();
  const asked = s.lines.filter((l) => /choose a target for Call.*\[/.test(l)).join();
  expect(asked).toContain('Lab Elf');
  expect(asked).not.toContain('Lab Dragon');
});

it('"you may cast the discarded card": the card this ability just discarded is offered (608.2c, 608.2g)', () => {
  const s = new Stage('t', [{ battlefield: ['Malcolm, Alluring Scoundrel'], hand: ['Sign in Blood'], library: Array(12).fill('Forest') }, {}]);
  const mal = s.find('Malcolm, Alluring Scoundrel', 0, 'battlefield');
  s.setup({ type: 'counter', seat: 0, iid: mal, kind: 'chorus', delta: 3 });
  s.will(/discard/i, ['Sign in Blood']); s.will(/without paying/i, true); s.will(/target/i, ['You']);
  s.attack([mal]); s.to('main2'); s.settle();
  expect(s.notes.join('\n')).not.toMatch(/which card/);
  expect(s.lines.join('\n')).toMatch(/cast Sign in Blood without paying/);
  expect(s.t.players[0]).toMatchObject({ life: 38 });
  expect(s.t.players[0].zones.hand).toHaveLength(3);
});

it('a cast paid with Treasures is taken back whole when no target is chosen (734.1)', () => {
  const s = new Stage('t', [{ battlefield: ['Island'], hand: ['Cyclonic Rift'] }, { battlefield: ['Lab Relic'] }]);
  s.setup({ type: 'token_create', seat: 0, count: 2, def: predefinedTokenDef('Treasure')! });
  const field = () => s.t.players[0].zones.battlefield.map((x) => `${s.name(x)}${s.t.cards[x].tapped ? ' T' : ''}`);
  const was = field();
  s.put('Cyclonic Rift', 0, {}, { pay: ['Treasure:U', 'Treasure:U'], hold: true });
  expect(s.snap!.pending).toBeTruthy();
  expect(field()).toEqual(was); // (Asked for its target before anything is paid: the Treasures are still there, 601.2c before 601.2h.)
  s.act({ kind: 'cancel', seat: 0 } as never);
  expect(field()).toEqual(was);
  expect(s.t.players[0].zones.hand.map((x) => s.name(x))).toContain('Cyclonic Rift');
  expect(s.snap!.stack.items).toHaveLength(0);
});

it('a creature that left and came back has not attacked this turn (400.7)', () => {
  const s = new Stage('t', [{ battlefield: ['Fortune, Loyal Steed', 'Lab Elf', 'Lab Bear', ...Array(6).fill('Mountain')], hand: ['Full Throttle'] }, {}]);
  s.put('Full Throttle', 0, {}, { pay: Array(6).fill('Mountain') }); s.settle();
  const fortune = s.find('Fortune, Loyal Steed', 0, 'battlefield');
  s.will(/saddle 1/i, ['Lab Elf']); s.will(/exile up to one/i, []);
  s.use('Fortune, Loyal Steed', 3); s.settle();
  s.attack([fortune, s.find('Lab Bear', 0, 'battlefield')]);
  for (let i = 0; i < 12 && !s.lines.some((l) => /log: Untapped/.test(l)); i++) s.pass();
  expect(s.lines.filter((l) => /log: Untapped/.test(l)).join()).toMatch(/Lab Bear/);
  expect(s.lines.filter((l) => /log: Untapped/.test(l)).join()).not.toMatch(/Fortune/);
});

it('one ability that returns each of two different cards: their controller picks which first (603.3b)', () => {
  const s = new Stage('t', [{ battlefield: ['It That Betrays'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }]);
  s.will(/sacrifice/i, ['Lab Bear', 'Lab Elf']); s.will(/order your/i, ((q: { items: { id: string }[] }) => q.items.map((x) => x.id)) as never);
  s.attack(['It That Betrays']); s.settle();
  expect(s.lines.join('\n')).toMatch(/order your triggers/);
});

it('mana that waits for its colour is "any colour", never "any type" (106.1b)', () => { expect(manaWords({ any: 1 })).toBe('1 mana of any colour'); });

it('"third from the top": one move, said as it is', () => {
  const s = new Stage('t', [{ battlefield: ['Lab Bear'], library: ['Forest', 'Island', 'Swamp'] }, {}]);
  const bear = s.find('Lab Bear', 0, 'battlefield'), e = { type: 'move', seat: 0, iids: [bear], to: 'library', where: 'top', under: 2 } as const;
  expect(say_(s.t, e as never, null)).toBe('Put Lab Bear into the library, 2 cards below the top');
  s.setup(e as never);
  expect(s.t.players[0].zones.library.slice(0, 4).map((x) => s.name(x))).toEqual(['Forest', 'Island', 'Lab Bear', 'Swamp']);
});

it('a card that may be cast from the graveyard only "if …" is refused while that is not so (601.3)', () => {
  const s = new Stage('t', [{ battlefield: ['Swamp', 'Mountain'], graveyard: ['Undead Sprinter', 'Gravecrawler'] }, {}]);
  s.put('Undead Sprinter', 0, {}, { from: 'graveyard', pay: ['Swamp', 'Mountain'] });
  s.put('Gravecrawler', 0, {}, { from: 'graveyard', pay: ['Swamp'] });
  expect(s.snap!.stack.items).toHaveLength(0);
  expect(s.lines.filter((l) => /REFUSED/.test(l)).join('\n')).toMatch(/only if .*died[\s\S]*only if .*Zombie/i);
});

it('one ability that has each attacker deal the damage: their order is asked (603.3b); with twin attackers it is not', () => {
  const ordered = (a: string, b: string) => {
    const s = new Stage('t', [{ battlefield: ['Ingris Stingerquill', a, b] }, {}]);
    s.will(/order your/i, ((q: { items: { id: string }[] }) => q.items.map((x) => x.id)) as never);
    s.attack(s.t.players[0].zones.battlefield.filter((x) => s.name(x) !== 'Ingris Stingerquill')); s.settle();
    return /order your triggers/.test(s.lines.join('\n'));
  };
  expect(ordered('Lab Bear', 'Lab Elf')).toBe(true);
  expect(ordered('Lab Bear', 'Lab Bear')).toBe(false);
});

it('an emblem is not called a token (114.5)', () => {
  const s = new Stage('t', [{}, {}]);
  expect(say_(s.t, { type: 'token_create', seat: 0, count: 1, emblem: true, def: { id: 'e', name: 'Lab emblem', typeLine: 'Emblem' } } as never, null)).toBe('You: got a Lab emblem');
});
