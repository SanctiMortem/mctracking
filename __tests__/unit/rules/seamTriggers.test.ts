/**
 * Triggered abilities as a class (603): what triggers before a player would next receive priority is one batch, however
 * many pieces the thing they come of had; each batch counts its events, its copies and its "that many" once. Found by
 * the sweep over every place that makes a trigger; the scenes themselves: seamScenes.test.ts.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';
import { snapshotFor, viewFor } from '@/game/view';

jest.setTimeout(180000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });
type Made = { made?: unknown[]; behaviours?: Record<string, unknown> };
const table = (seats: SeamScene['seats'], o: Made = {}) => new Seam({ id: 't', seam: 't', setup: '', steps: [], seats, play: () => {}, facts: [], ...o } as unknown as SeamScene);
const card = (name: string, typeLine: string, oracleText = '') => ({ id: name, name, typeLine, oracleText, power: /Creature/.test(typeLine) ? '2' : null, toughness: /Creature/.test(typeLine) ? '2' : null, manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null });
const rec = (name: string, ...abilities: unknown[]) => ({ [name]: { oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } });
const trig = (event: unknown, effects: unknown[], extra: object = {}) => ({ kind: 'triggered', event, effects, ...extra });
const gain = { kind: 'gain_life', who: 'you', amount: 1 };
const draw = { kind: 'draw', who: 'you', amount: 1 };
const token = (name: string) => ({ kind: 'create_token', who: 'you', amount: 1, token: { name, power: '1', toughness: '1', colors: ['white'], types: ['creature', name] } });
const TREASURE = card('Treasure', 'Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.');
const WATCH = card('Watch', 'Enchantment', 'Whenever a creature enters, you gain 1 life.');
const LORE = card('Lore', 'Instant', 'Put a lore counter on target enchantment.');
const ENCHANTMENT = (name: string) => card(name, 'Enchantment');
/** What each "order your triggers" question offered, sorted. */
const ordered = (s: Seam) => s.asks.filter((a) => a.kind === 'order_items').map((a) => ({ seat: a.seat, of: a.offers.map((x) => x.replace(/ \((?:trigger|ward)\b.*| — .*/, '')).sort() }));
/** The stack from the bottom up, with whose each is. */
const whose = (s: Seam) => s.snap!.stack.items.map((i) => `${i.source.name}/${i.controller}`);
const pass = (s: Seam, n = 1) => { for (let i = 0; i < n; i++) { s.replies(); s.act({ kind: 'pass', seat: s.snap!.stack.priority! }); s.replies(); } };

describe('one batch each time a player would receive priority (603.3b, 117.5)', () => {
  it('casting and becoming a target: the active player\'s ward goes under the other player\'s cast trigger', () => {
    const s = table([{ battlefield: ['Hulking Raptor'] }, { battlefield: ['Birgi, God of Storytelling'], hand: ['Lab Kill'] }]);
    s.go('main1'); s.casts('Lab Kill', 1, { at: 'Hulking Raptor' });
    expect(whose(s)).toEqual(['Lab Kill/1', 'Hulking Raptor/0', 'Birgi, God of Storytelling/1']);
  });
  it('casting and becoming a target: one player orders all of theirs', () => {
    const s = table([{ battlefield: ['Shark Typhoon', 'Goldspan Dragon'], hand: ['Lab Blink'] }, {}]);
    s.go('main1'); s.casts('Lab Blink', 0, { at: 'Goldspan Dragon' });
    expect(ordered(s)).toEqual([{ seat: 0, of: ['Goldspan Dragon', 'Shark Typhoon'] }]);
  });
  it('an activated ability and its target', () => {
    const s = table([{ battlefield: ['Gun', 'Actor'] }, { battlefield: ['Hulking Raptor'] }], { made: [card('Gun', 'Artifact', '{1}: Gun deals 1 damage to target creature.'), ENCHANTMENT('Actor')], behaviours: rec('Actor', trig({ on: 'activates', who: 'any', manaAbility: false }, [gain])) });
    s.turnOf(1, 'main1'); s.activate('Gun', 0, 0, { at: 'Hulking Raptor' });
    expect(whose(s)).toEqual(['Gun/0', 'Hulking Raptor/1', 'Actor/0']);
  });
  it('ninjutsu: what its cost and what activating it set off are ordered together', () => {
    const s = table([{ battlefield: ['Lab Bear', 'Actor', 'Leaver'], hand: ['Nin'] }, {}], { made: [card('Nin', 'Creature — Ninja', 'Ninjutsu {1}'), ENCHANTMENT('Actor'), card('Leaver', 'Enchantment', 'Whenever a creature you control leaves the battlefield, you gain 1 life.')], behaviours: rec('Actor', trig({ on: 'activates', who: 'any', manaAbility: false }, [gain])) });
    s.attacks(['Lab Bear'], 1); s.blocks();
    const iid = s.t.players[0].zones.hand[0], i = s.behaviourOf('Nin')!.faces[0].abilities.findIndex((a) => /ninjutsu/.test(JSON.stringify(a)));
    s.act({ kind: 'activate', seat: 0, iid, index: i, pay: { self: true } } as never); s.replies();
    expect(ordered(s)).toEqual([{ seat: 0, of: ['Actor', 'Leaver'] }]);
  });
  it('the wards that the targets of two triggers set off wait for both, then go in turn order', () => {
    const tap = 'Whenever another creature enters, tap target creature an opponent controls.';
    const s = table([{ battlefield: ['A1', 'Own'], hand: ['Lab Bear'] }, { battlefield: ['Hulking Raptor', 'A2'] }], { made: [card('Own', 'Creature — Ox', 'Ward {1}'), card('A1', 'Enchantment', tap), card('A2', 'Enchantment', tap)] });
    s.go('main1'); s.choose(0, 'Hulking Raptor'); s.choose(1, 'Own'); s.casts('Lab Bear', 0); s.resolve(1); s.replies();
    expect(whose(s)).toEqual(['A1/0', 'A2/1', 'Own/0', 'Hulking Raptor/1']);
    expect(s.snap?.waiting).toBeUndefined();
  });
  it('a state trigger and the trigger of the same event (603.8)', () => {
    const s = table([{ battlefield: ['Mazemind Tome', 'All Will Be One'] }, {}]);
    s.counters('Mazemind Tome', 'page', 3); s.go('main1'); s.activate('Mazemind Tome', 0, 0);
    expect(ordered(s)).toEqual([{ seat: 0, of: ['All Will Be One', 'Mazemind Tome'] }]);
  });
  it('a state trigger goes on the stack after combat damage, once', () => {
    const none = trig({ on: 'state', condition: { kind: 'not', of: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['creature'] } } } }, [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'this' } }]);
    const s = table([{ battlefield: ['Lab Bear', 'Alone'] }, { battlefield: ['Lab Ox'] }], { made: [ENCHANTMENT('Alone')], behaviours: rec('Alone', none) });
    s.go('main1'); s.attacks(['Lab Bear'], 1); s.blocks([['Lab Ox', 'Lab Bear']]); pass(s, 2);
    expect([s.when(), s.stack()]).toEqual([expect.stringMatching(/combat.damage/), ['Alone']]);
  });
  it('a finished Saga leaves before the triggers of its last chapter go on the stack (704.5s)', () => {
    const s = table([{ battlefield: ['There and Back Again', 'Skittering Precursor', 'Enduring Courage'], hand: ['Lore'] }, {}], { made: [LORE] });
    s.counters('There and Back Again', 'lore', 2); s.go('main1'); s.casts('Lore', 0, { at: 'There and Back Again' }); s.resolve(2);
    expect(ordered(s)).toEqual([{ seat: 0, of: ['Enduring Courage', 'Skittering Precursor'] }]);
    expect(s.where('There and Back Again')).toBe('You graveyard');
  });
  it('the same with the other trigger an opponent\'s: turn order', () => {
    const s = table([{ battlefield: ['There and Back Again', 'Skittering Precursor'], hand: ['Lore'] }, { battlefield: ['Watch'] }], { made: [LORE, WATCH] });
    s.counters('There and Back Again', 'lore', 2); s.go('main1'); s.casts('Lore', 0, { at: 'There and Back Again' }); s.resolve(2);
    expect(whose(s)).toEqual(['Skittering Precursor/0', 'Watch/1']);
  });
  it('a payment while something resolves, and what it then makes', () => {
    const PAYER = card('Payer', 'Enchantment', 'Whenever you cast a spell, you may pay {1}. If you do, create a 1/1 white Soldier creature token.');
    const s = table([{ battlefield: ['Captain Lannery Storm', 'Payer', 'Treasure', 'Enduring Courage'], hand: ['Lab Rite'] }, {}], { made: [TREASURE, PAYER] });
    s.go('main1'); s.casts('Lab Rite', 0); s.yes(0); s.resolve();
    expect(ordered(s)).toEqual([{ seat: 0, of: ['Captain Lannery Storm', 'Enduring Courage'] }]);
    const o = table([{ battlefield: ['Captain Lannery Storm', 'Payer', 'Treasure'], hand: ['Lab Rite'] }, { battlefield: ['Watch'] }], { made: [TREASURE, PAYER, WATCH] });
    o.go('main1'); o.casts('Lab Rite', 0); o.yes(0); o.resolve();
    expect(whose(o).slice(-2)).toEqual(['Captain Lannery Storm/0', 'Watch/1']);
  });
  it('a countered card and what the counterspell makes', () => {
    const s = table([{ battlefield: ['Yard'], hand: ['No2', 'Lab Ox'] }, { battlefield: ['Watch'] }], { made: [WATCH, ENCHANTMENT('Yard'), card('No2', 'Instant', 'Counter target spell. Create a 1/1 white Soldier creature token.')], behaviours: rec('Yard', trig({ on: 'put_into_graveyard', what: { quantifier: 'a', noun: 'card', types: ['creature'] }, from: 'anywhere' }, [draw])) });
    s.go('main1'); s.casts('Lab Ox', 0); s.casts('No2', 0, { at: 'Lab Ox' }); s.resolve(1);
    expect(whose(s)).toEqual(['Yard/0', 'Watch/1']);
  });
  it('a copied spell and what the copier makes', () => {
    const s = table([{ battlefield: ['Mage', 'Watch'], hand: ['Lab Rite', 'Twin'] }, {}], { made: [WATCH, ENCHANTMENT('Mage'), card('Twin', 'Instant')], behaviours: { ...rec('Mage', trig({ on: 'cast', who: 'you', orCopy: true, what: { quantifier: 'a', types: ['sorcery'] } }, [draw])), ...rec('Twin', { kind: 'spell', effects: [{ kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell' } }, token('Soldier')] }) } });
    s.go('main1'); s.casts('Lab Rite', 0); s.casts('Twin', 0, { at: 'Lab Rite' }); s.resolve(1);
    expect(ordered(s)).toEqual([{ seat: 0, of: ['Mage', 'Watch'] }]);
  });
  it('a spell cast while another resolves, and what that one did', () => {
    const s = table([{ battlefield: ['Watch', 'Rite2'], hand: ['Free', 'Lab Rite'] }, {}], { made: [WATCH, card('Rite2', 'Enchantment', 'Whenever you cast a spell, draw a card.'), card('Free', 'Sorcery')], behaviours: rec('Free', { kind: 'spell', effects: [token('Soldier'), { kind: 'cast_free', who: 'you', what: { quantifier: 'a', zone: 'hand', noun: 'card' } }] }) });
    s.go('main1'); s.casts('Free', 0); s.resolve(1); s.choose(0, 'Lab Rite'); s.yes(0); s.resolve(1); s.replies();
    expect(ordered(s)).toEqual([{ seat: 0, of: ['Rite2', 'Watch'] }]);
  });
  it('a mana ability used by hand: its cost and its mana', () => {
    const s = table([{ battlefield: ['Tyvar the Bellicose', 'Elvish Mystic', 'TapMe'] }, {}], { made: [ENCHANTMENT('TapMe')], behaviours: rec('TapMe', trig({ on: 'becomes_tapped', what: { quantifier: 'a', types: ['creature'] } }, [gain])) });
    s.go('main1'); s.use('Elvish Mystic', 0, 0, { hold: true }); s.replies();
    expect(ordered(s)).toEqual([{ seat: 0, of: ['Elvish Mystic', 'TapMe'] }]);
  });
  it('what a cost to attack set off is ordered with the attack triggers (508.1i-m)', () => {
    const s = table([{ battlefield: ['Captain Lannery Storm', 'Treasure', 'Treasure'] }, { battlefield: ['Propaganda'] }], { made: [TREASURE] });
    s.will(/pay/i, (() => ({ sources: s.perms('Treasure', 0).map((iid) => ({ iid, index: 0, color: 'R' })) })) as never, 0, true);
    s.go('beginning_of_combat'); s.hands(false); s.act({ kind: 'hold', seat: 0, mode: 'all' }); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers' }); s.choose(0, 'Captain Lannery Storm'); s.replies();
    expect(ordered(s).map((o) => o.of.length)).toEqual([3]);
  });
  it('triggers for two different players are not the same trigger: the order is asked, and says whose is which', () => {
    const s = table([{ battlefield: ['Fynn, the Fangbearer', 'Dt'] }, {}, {}], { made: [card('Dt', 'Creature — Snake', 'Deathtouch')] });
    s.attacks([['Fynn, the Fangbearer', 1], ['Dt', 2]]); s.blocks(); pass(s, 3);
    const q = s.asks.filter((a) => a.kind === 'order_items');
    expect(q).toHaveLength(1);
    expect(new Set(q[0].offers).size).toBe(2);
  });
});

describe('how many times it triggers (603.2c, 603.2d)', () => {
  const two = (a: string, b: string) => ({ made: [card('Two', 'Sorcery')], behaviours: rec('Two', { kind: 'spell', effects: [token(a), token(b)] }) });
  it('"one or more": what covers any object of the batch makes it trigger again, whichever came first', () => {
    const BOOM = card('Boom', 'Sorcery', 'Destroy all lands.');
    for (const lands of [['Forest', 'Dryad Arbor'], ['Dryad Arbor', 'Forest']]) {
      const s = table([{ battlefield: ['The Gitrog Monster', 'Teysa Karlov', ...lands], hand: ['Boom'] }, {}], { made: [BOOM] });
      s.go('main1'); s.casts('Boom', 0); s.resolve();
      expect(s.stack()).toEqual(['The Gitrog Monster', 'The Gitrog Monster']);
    }
    for (const [a, b] of [['Soldier', 'Bird'], ['Bird', 'Soldier']]) {
      const s = table([{ battlefield: ['Welcoming Vampire', 'Traveling Chocobo'], hand: ['Two'] }, {}], two(a, b));
      s.go('main1'); s.casts('Two', 0); s.resolve();
      expect(s.stack()).toEqual(['Welcoming Vampire', 'Welcoming Vampire']);
    }
  });
  it('offspring, squad and evoke are triggered abilities like any other: doubled, and stopped', () => {
    const cast = (name: string, mine: string[], theirs: string[], how: (s: Seam) => void) => { const s = table([{ battlefield: mine, hand: [name, 'Lightning Bolt'] }, { battlefield: theirs }]); s.go('main1'); how(s); s.resolve(1); return s; };
    const offspring = (s: Seam) => { s.yes(0); s.casts('Iridescent Vinelasher', 0); };
    expect(cast('Iridescent Vinelasher', ['Starfield Vocalist'], [], offspring).stack()).toHaveLength(2);
    const squad = (s: Seam) => { s.number(0, 1); s.yes(0); s.casts('Galadhrim Brigade', 0); };
    expect(cast('Galadhrim Brigade', ['Starfield Vocalist'], [], squad).stack()).toHaveLength(2);
    const norn = ['Elesh Norn, Mother of Machines'];
    expect(cast('Iridescent Vinelasher', [], norn, offspring).stack()).toEqual([]);
    expect(cast('Galadhrim Brigade', [], norn, squad).stack()).toEqual([]);
    const s = cast('Fury', [], norn, (x) => x.casts('Fury', 0, { alt: 'evoke' } as never)); s.all_();
    expect(s.where('Fury')).toBe('You battlefield');
    expect(s.notes.join('\n')).toMatch(/Elesh Norn, Mother of Machines stops Fury/);
  });
  it('ward too (702.21a)', () => {
    const s = table([{ battlefield: ['Annie Joins Up', 'Captain Howler, Sea Scourge'] }, { hand: ['Lab Kill'] }]);
    s.go('main1'); s.casts('Lab Kill', 1, { at: 'Captain Howler, Sea Scourge' });
    expect(s.stack()).toEqual(['Lab Kill', 'Captain Howler, Sea Scourge', 'Captain Howler, Sea Scourge']);
  });
  it('"that many" counts the counters of the kind it names (122.6)', () => {
    const s = table([{ battlefield: ['Shalai and Hallar', 'Lab Bear'], hand: ['Pro'] }, {}], { made: [card('Pro', 'Sorcery', 'Proliferate.')] });
    s.counters('Lab Bear', '+1/+1', 1); s.counters('Lab Bear', 'shield', 1); s.go('main1'); const life = s.life(1);
    s.casts('Pro', 0); s.choose(0, 'Lab Bear'); s.all_();
    expect(s.life(1)).toBe(life - 1);
  });
  it('"for the first time each turn" counts the whole turn, also what happened before the creature had the ability', () => {
    const PLUS = card('Plus', 'Instant', 'Put a +1/+1 counter on target creature.');
    const s = table([{ battlefield: ['Lab Bear', 'Lab Ox'], hand: ['Danny Pink', 'Plus', 'Plus', 'Plus', 'Plus'] }, {}], { made: [PLUS] });
    const plus = (at: string) => { s.casts('Plus', 0, { at }); s.resolve(1); const k = s.stack().length; s.all_(); return k; };
    s.go('main1'); plus('Lab Bear'); s.casts('Danny Pink', 0); s.all_();
    expect(plus('Lab Bear')).toBe(0);
    expect([plus('Lab Ox'), plus('Lab Ox')]).toEqual([1, 0]);
  });
  it('… and a creature that left and came back starts afresh (400.7)', () => {
    const PLUS = card('Plus', 'Instant', 'Put a +1/+1 counter on target creature.');
    const s = table([{ battlefield: ['Lab Bear', 'Danny Pink'], hand: ['Lab Blink', 'Plus', 'Plus'] }, {}], { made: [PLUS] });
    const plus = () => { s.casts('Plus', 0, { at: 'Lab Bear' }); s.resolve(1); const k = s.stack().length; s.all_(); return k; };
    s.go('main1'); const first = plus(); s.casts('Lab Blink', 0, { at: 'Lab Bear' }); s.all_();
    expect([first, plus()]).toEqual([1, 1]);
  });
  it('"an opponent … one or more": one for each opponent', () => {
    const s = table([{ battlefield: ['Dis'], hand: ['Mind'] }, { hand: ['Forest', 'Forest'] }, { hand: ['Forest'] }], { made: [ENCHANTMENT('Dis'), card('Mind', 'Sorcery', 'Each opponent discards a card.')], behaviours: rec('Dis', trig({ on: 'discards', who: 'opponent', what: { quantifier: 'one_or_more', noun: 'card' } }, [gain])) });
    s.go('main1'); s.casts('Mind', 0); s.resolve(); s.replies();
    expect(s.stack()).toEqual(['Dis', 'Dis']);
  });
  it('"one or more" within an either-or event', () => {
    const more = { quantifier: 'one_or_more', types: ['creature'] };
    const s = table([{ battlefield: ['Any', 'Lab Bear', 'Lab Ox'], hand: ['Lab Wrath'] }, {}], { made: [ENCHANTMENT('Any')], behaviours: rec('Any', trig({ on: 'any_of', events: [{ on: 'enters', what: more }, { on: 'dies', what: more }] }, [gain])) });
    s.go('main1'); s.casts('Lab Wrath', 0); s.resolve();
    expect(s.stack()).toEqual(['Any']);
  });
  it('"one or more" of a delayed trigger', () => {
    const s = table([{ battlefield: ['Lab Bear', 'Lab Ox'], hand: ['Del'] }, {}], { made: [card('Del', 'Sorcery')], behaviours: rec('Del', { kind: 'spell', effects: [{ kind: 'delayed', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'one_or_more', types: ['creature'], controller: 'you' } }, repeatsUntil: 'end_of_turn', effects: [draw] }] }) });
    s.go('main1'); s.casts('Del', 0); s.all_(); s.attacks(['Lab Bear', 'Lab Ox'], 1); s.blocks(); pass(s, 2);
    expect(s.stack()).toEqual(['Del (delayed)']);
  });
});

describe('what it sees (603.4, 603.10a, 603.3d)', () => {
  it('permanents destroyed together are described as they were before any of them left, in either order', () => {
    for (const mine of [['Lord', 'Big'], ['Big', 'Lord']]) {
      const s = table([{ battlefield: [...mine, 'The Skullspore Nexus'], hand: ['Lab Wrath'] }, {}], { made: [card('Lord', 'Creature — Elf', 'Other creatures you control get +2/+2.'), card('Big', 'Creature — Ox')] });
      s.go('main1'); s.casts('Lab Wrath', 0); s.all_();
      expect(s.t.players[0].zones.battlefield.map((i) => s.label(i)).filter((x) => /Fungus/.test(x)).map((x) => s.pt(x))).toEqual(['6/6']);
    }
  });
  it('an intervening "if" is looked at as the event happens, not once the rest of the resolution is done', () => {
    const s = table([{ battlefield: ['If', 'Lab Bear'], hand: ['Swap'] }, {}], { made: [ENCHANTMENT('If'), card('Swap', 'Sorcery')], behaviours: { ...rec('If', trig({ on: 'gains_life', who: 'you' }, [draw], { condition: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['creature'] } } })), ...rec('Swap', { kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 2 }, { kind: 'destroy', what: { quantifier: 'each', types: ['creature'] } }] }) } });
    s.go('main1'); s.casts('Swap', 0); s.resolve(1);
    expect(s.stack()).toEqual(['If']);
    // (Looked at again as it resolves: nothing by then.)
    const hand = s.handSize(0); s.all_();
    expect(s.handSize(0)).toBe(hand);
  });
  it('a trigger that has to target a player and can\'t is removed', () => {
    const s = table([{ battlefield: ['Etb'], hand: ['Lab Bear'] }, { battlefield: ['Crystal Barricade'] }], { made: [card('Etb', 'Enchantment', 'Whenever another creature enters, target opponent loses 1 life and you gain 1 life.')] });
    s.go('main1'); const life = s.life(0); s.casts('Lab Bear', 0); s.resolve(1);
    expect(s.stack()).toEqual([]);
    expect(s.notes.join('\n')).toMatch(/Etb: no legal target, so the trigger is removed \(603\.3d\)/);
    s.all_();
    expect(s.life(0)).toBe(life);
  });
});

describe('nothing that triggered is lost while a target is asked during the cast', () => {
  const zap = (kw: string) => card('Jolt', 'Instant', `Jolt deals 1 damage to target creature.\n${kw}`);
  const after = (s: Seam) => s.snap!.stack.items.filter((i) => i.source.name === 'Jolt' && i.kind === 'triggered').length;
  it('storm (702.40a)', () => {
    const s = table([{ battlefield: ['Lab Ox'], hand: ['Lab Rite', 'Jolt'] }, {}], { made: [zap('Storm')] });
    s.go('main1'); s.casts('Lab Rite', 0); s.all_(); s.casts('Jolt', 0, { at: 'Lab Ox' });
    expect(after(s)).toBe(1);
  });
  it('replicate (702.56a)', () => {
    const s = table([{ battlefield: ['Lab Ox'], hand: ['Jolt'] }, {}], { made: [zap('Replicate {1}')] });
    s.go('main1'); s.number(0, 2); s.casts('Jolt', 0, { at: 'Lab Ox' });
    expect(after(s)).toBe(1);
    expect(s.snap!.stack.items.at(-1)!.text).toMatch(/replicate ×2/);
  });
  it('conspire (702.78a), with the state-based actions held by its cost', () => {
    const red = (n: string) => ({ ...card(n, 'Creature — Goblin'), colors: ['R'] });
    const s = table([{ battlefield: ['Lab Ox', 'Red1', 'Red2'], hand: ['Jolt'] }, {}], { made: [red('Red1'), red('Red2'), { ...zap('Conspire'), colors: ['R'], manaCost: '{R}' }] });
    s.go('main1'); s.choose(0, 'Red1', 'Red2'); s.casts('Jolt', 0, { at: 'Lab Ox' });
    expect([s.tapped('Red1'), after(s)]).toEqual([true, 1]);
    s.replies(); s.resolve(1); s.replies();
    expect(s.snap!.stack.items.filter((i) => i.kind === 'spell')).toHaveLength(2);
  });
  const SPRING = { made: [card('Spring', 'Land')], behaviours: rec('Spring', { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['R'], amount: 1 }, { kind: 'delayed', event: { on: 'mana_spent', what: { quantifier: 'a', noun: 'spell' } }, effects: [gain] }], isManaAbility: true }) };
  it('"when that mana is spent to cast a spell"', () => {
    const s = table([{ battlefield: ['Lab Ox', 'Spring'], hand: ['Jolt'] }, {}], { ...SPRING, made: [...SPRING.made, { ...zap(''), manaCost: '{R}' }] });
    s.go('main1'); s.casts('Jolt', 0, { at: 'Lab Ox', pay: ['Spring'] });
    expect(s.stack()).toEqual(['Jolt', 'Spring (mana spent)']);
  });
  it('… and a spell cast face down (702.37c)', () => {
    const s = table([{ battlefield: ['Spring', 'Spring', 'Spring'], hand: ['Hid'] }, {}], { ...SPRING, made: [...SPRING.made, card('Hid', 'Creature — Ox', 'Morph {1}')] });
    s.go('main1');
    s.act({ kind: 'cast', seat: 0, iid: s.t.players[0].zones.hand[0], info: { faceDown: 'morph' }, pay: { sources: s.perms('Spring', 0).map((iid) => ({ iid, index: 0 })) } } as never);
    expect([s.errors, s.perms('Spring', 0).map((x) => s.t.cards[x].tapped)]).toEqual([[], [true, true, true]]);
    expect(s.stack().filter((x) => x === 'Spring (mana spent)')).toHaveLength(3);
  });
  it('… and the copy of a prepare spell (723.3c)', () => {
    const face = (name: string, typeLine: string, oracleText: string) => ({ name, typeLine, oracleText, power: null, toughness: null, manaCost: '{1}' });
    const chaser = { ...card('Chaser', 'Creature — Human', 'This creature enters prepared.'), faces: [face('Chaser', 'Creature — Human', 'This creature enters prepared.'), face('Spark', 'Sorcery', '')] };
    const s = table([{ battlefield: ['Spring', 'Chaser'] }, {}], { made: [...SPRING.made, chaser], behaviours: { ...SPRING.behaviours, Chaser: { ...rec('Chaser').Chaser, faces: [{ name: 'Chaser', abilities: [] }, { name: 'Spark', abilities: [{ kind: 'spell', effects: [gain] }] }] } } });
    s.go('main1');
    const it = s.perms('Chaser', 0)[0];
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'choose', seat: 0, iid: it, key: 'prepared', value: '1' }] } as never);
    s.act({ kind: 'cast', seat: 0, iid: it, pay: { sources: [{ iid: s.perms('Spring', 0)[0], index: 0 }] } } as never);
    expect([s.errors, s.stack()]).toEqual([[], ['Spark', 'Spring (mana spent)']]);
  });
  const EAR = card('Ear', 'Enchantment', 'Whenever a player casts a spell, you gain 1 life.');
  const asking = (o: Made = {}) => {
    const s = table([{ battlefield: ['Lab Ox', 'Lab Bear', 'Ear', 'Mourner'], hand: ['Lab Kill'] }, { battlefield: ['Ear'] }, { battlefield: ['Ear'] }], { made: [EAR, card('Mourner', 'Enchantment', 'Whenever a creature dies, draw a card.')], ...o });
    s.go('main1'); s.hands(false); s.act({ kind: 'cast', seat: 0, iid: s.t.players[0].zones.hand[0], pay: { self: true } } as never);
    expect([s.snap!.pending?.kind, s.snap!.waiting?.triggered.length]).toEqual(['targets', 3]);
    return s;
  };
  const aim = (s: Seam, name: string) => s.act({ kind: 'answer', seat: 0, answer: [s.perms(name, 0)[0]] } as never);
  it('a player leaves while triggers wait: theirs are gone, the others\' stay (800.4a)', () => {
    const s = asking();
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] } as never);
    expect(s.snap!.pending?.kind).toBe('targets');
    aim(s, 'Lab Ox');
    expect(s.errors).toEqual([]);
    expect(whose(s)).toEqual(['Lab Kill/0', 'Ear/0', 'Ear/2']);
  });
  it('… and when it is the caster who leaves, the game goes on without the spell', () => {
    const s = asking();
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'player_lost', seat: 0, reason: 'conceded' }] } as never);
    expect([s.errors, s.snap!.pending, s.snap!.waiting, s.snap!.stuck]).toEqual([[], undefined, undefined, undefined]);
    expect(whose(s)).toEqual(['Ear/1', 'Ear/2']);
  });
  it('a move by hand during the target question: what it sets off waits with the rest, and nothing is lost', () => {
    const s = asking();
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.perms('Lab Bear', 0)[0]], to: 'graveyard' }] } as never);
    expect([s.snap!.pending?.kind, s.stack()]).toEqual(['targets', ['Lab Kill']]);
    aim(s, 'Lab Ox'); s.replies();
    expect(s.errors).toEqual([]);
    expect(whose(s).slice(1).sort()).toEqual(['Ear/0', 'Ear/1', 'Ear/2', 'Mourner/0']);
  });
  it('… also when it takes the source of one that waits away: the ability doesn\'t need it (113.7a)', () => {
    const s = asking();
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.perms('Ear', 0)[0]], to: 'graveyard' }] } as never);
    aim(s, 'Lab Ox'); s.replies();
    expect(whose(s)).toEqual(['Lab Kill/0', 'Ear/0', 'Ear/1', 'Ear/2']);
  });
  it('a resolution given up on: what its payment set off goes on the stack once the engine goes on', () => {
    const s = table([{ battlefield: ['Captain Lannery Storm', 'Treasure'], hand: ['Pay'], library: ['Forest', 'Forest', 'Forest'] }, {}], { made: [TREASURE, card('Pay', 'Sorcery', 'You may pay {1}. If you do, you gain 1 life.\nScry 1.')] });
    s.go('main1'); s.casts('Pay', 0); s.hands(false);
    for (let i = 0; i < 4 && !s.snap!.pending; i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    s.act({ kind: 'answer', seat: 0, answer: { sources: [{ iid: s.perms('Treasure', 0)[0], index: 0 }] } as never });
    const p = s.snap!.pending as { kind: string; held?: unknown[] } | undefined;
    expect([p?.kind, p?.held?.length]).toEqual(['resolve', 1]);
    s.act({ kind: 'cancel', seat: 0 });
    expect(s.snap?.stuck).toBeDefined();
    expect(s.snap?.waiting?.triggered.map((t) => t.behaviour.name)).toEqual(['Captain Lannery Storm']);
    s.act({ kind: 'resume', seat: 0 });
    expect(s.stack()).toContain('Captain Lannery Storm');
    expect(s.snap?.waiting).toBeUndefined();
  });
});

describe('the class', () => {
  const src = readFileSync(join(__dirname, '../../../rules/engine/live.ts'), 'utf8');
  it('there is one way for a trigger to the stack: the waiting list', () => {
    expect(src.match(/type: 'trigger'/g)).toHaveLength(1);
    expect(src.match(/this\.putOnStack\(/g)).toHaveLength(1);
  });
  it('what waits while targets are chosen shows no card its viewer can\'t see, and a cancel leaves nothing waiting', () => {
    const s = table([{ battlefield: ['Birgi, God of Storytelling', 'Lab Ox', 'Lab Bear'], hand: ['Lab Kill'] }, { hand: ['Forest'] }]);
    s.go('main1'); const iid = s.t.players[0].zones.hand[0];
    s.act({ kind: 'cast', seat: 0, iid });
    expect(s.snap?.pending?.kind).toBe('targets');
    const rules = { ...s.snap!, waiting: { triggered: [{ sourceIid: iid, context: { iid: s.t.players[1].zones.hand[0] } }], items: [] } } as unknown as NonNullable<typeof s.snap>;
    const seen = snapshotFor(rules, 0, s.t, viewFor(s.t, 0));
    expect(seen).not.toHaveProperty('waiting');
    expect(s.stack()).toEqual(['Lab Kill']);
    s.act({ kind: 'cancel', seat: 0 });
    expect([s.stack(), s.snap?.waiting, s.where('Lab Kill')]).toEqual([[], undefined, 'You hand']);
  });
});
