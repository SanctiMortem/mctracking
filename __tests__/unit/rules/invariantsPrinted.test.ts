/**
 * One source of characteristics (rules/scripts/invariants/printedReads.ts): faults where the engine read the printed card
 * for something on the battlefield or on the stack: a copy, a back face, a half, a bestowed, disturbed or prototyped spell,
 * a permanent an effect changed.
 */
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import { publicName } from '../../../game/faceDown';
import { altCosts } from '../../../rules/engine/altCosts';
import { charsFor } from '../../../rules/engine/characteristics';
import { optionalCosts, spellCost, spellPart } from '../../../rules/engine/costs';
import { objInfo } from '../../../rules/engine/objects';
import { choiceOptions, spellAsCast, stackItemFits } from '../../../rules/stack/resolve';
import { faceUpCost } from '../../../rules/engine/faceDown';
import { Stage } from '../../../rules/scripts/audit/stage';

jest.setTimeout(120000);
let quiet: jest.SpyInstance;
beforeAll(() => { quiet = jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => quiet.mockRestore());

const made = (name: string, typeLine: string, manaCost: string, manaValue: number, colors: string[], oracleText: string, extra: Partial<CardDef> = {}): CardDef => ({
  id: `made-${name}`, name, typeLine, manaCost, manaValue, colors, oracleText, imageNormal: null, imageSmall: null, faces: null, ...extra,
});
type Side = [name: string, typeLine: string, manaCost: string, colors: string[], text: string, pt?: [string, string]];
/** A modal double-faced card. */
const modal = (a: Side, b: Side, manaValue: number): CardDef => made(`${a[0]} // ${b[0]}`, `${a[1]} // ${b[1]}`, a[2], manaValue, a[3], `${a[4]}\n//\n${b[4]}`, {
  ...(a[5] ? { power: a[5][0], toughness: a[5][1] } : {}),
  faces: [a, b].map(([name, typeLine, manaCost, colors, oracleText, pt]) => ({ name, typeLine, manaCost, colors, oracleText, imageNormal: null, imageSmall: null, ...(pt ? { power: pt[0], toughness: pt[1] } : {}) })) as CardDef['faces'],
});
/** A big green creature with a small green Adventure that needs no target. */
const FOX = made('Quiz Fox // Small Talk', 'Creature — Fox // Sorcery — Adventure', '{4}{G}{G} // {G}', 6, ['G'], '\n//\nYou gain 2 life. (Then exile this card. You may cast the creature later from exile.)', { power: '6', toughness: '6' });
/** Records for made-up cards whose words the reader doesn't know. */
const rules = (of: Record<string, unknown[]>) => ({ behaviours: Object.fromEntries(Object.entries(of).map(([name, abilities]) => [name, { oracleId: name, name, source: 'reader', version: 1, schema: 1, faces: [{ name, abilities }] } as unknown as CardBehaviour])) });
/** "Permanents you control of this kind are … too" (layer 4, 5). */
const turns = (what: object, into: object) => ({ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'each', controller: 'you', ...what }, ...into, layer: '4' } });
/** An artifact creature card on a small Adventure frame, and the reverse: a small creature with a big Adventure. */
const WEE = made('Wee Fox // Grand Tale', 'Creature — Fox // Sorcery — Adventure', '{G} // {4}{G}{G}', 1, ['G'], '\n//\nYou gain 2 life. (Then exile this card. You may cast the creature later from exile.)', { power: '1', toughness: '1' });
const lands = (n: number, name = 'Forest') => Array<string>(n).fill(name);
const spellOn = (s: Stage, name: RegExp) => s.snap!.stack.items.find((i) => i.kind === 'spell' && name.test(i.source.name))!;
const life = (s: Stage, seat = 0) => s.t.players[seat].life;

describe('names (707.2, 712.6)', () => {
  it('a copy is named as what it is now in everyone\'s lines', () => {
    const s = new Stage('t', [{ battlefield: ['Lab Dragon', ...lands(4, 'Island')], hand: ['Clone'] }, {}]);
    s.will(/copy/i, ['Lab Dragon'], 0, true);
    s.put('Clone'); s.settle();
    const clone = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].copyOf)!;
    expect(publicName(s.t, clone)).toBe('Lab Dragon');
  });
  it('a permanent with its back face up has that face\'s name', () => {
    const s = new Stage('t', [{ battlefield: ['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'] }, {}]);
    const iid = s.t.players[0].zones.battlefield[0];
    s.setup({ type: 'transform', seat: 0, iid });
    expect(publicName(s.t, iid)).toBe('Reflection of Kiki-Jiki');
  });
});

describe('the spell as it is cast (601.2i, 709.3b, 712.8c, 702.103b, 702.146a, 719.3b)', () => {
  it('a prototyped spell has the prototype\'s colours for "whenever you cast a red spell" (719.3b)', () => {
    const s = new Stage('t', [{ battlefield: ['Red Watcher', ...lands(3, 'Mountain')], hand: ['Blitz Automaton'] }, {}], { extra: [made('Red Watcher', 'Enchantment', '{1}{R}', 2, ['R'], 'Whenever you cast a red spell, you gain 1 life.')] });
    s.put('Blitz Automaton', 0, { alt: 'prototype' }, { pay: lands(3, 'Mountain') }); s.settle();
    expect(life(s)).toBe(41);
  });
  it('"can\'t cast noncreature spells" stops the Adventure of a creature card, not the creature (601.3, 716.3a)', () => {
    const s = new Stage('t', [{ battlefield: ['Creatures Only', ...lands(8)], hand: ['Quiz Fox // Small Talk'] }, {}], { extra: [FOX, made('Creatures Only', 'Enchantment', '{W}', 1, ['W'], '')], ...rules({ 'Creatures Only': [{ kind: 'static', effect: { kind: 'cant', action: 'cast_spells', who: 'each_player', what: { quantifier: 'each', noun: 'spell', notTypes: ['creature'] } } }] }) });
    expect(s.put('Quiz Fox // Small Talk', 0, { half: 1 })).toBe(false);
    expect(s.put('Quiz Fox // Small Talk', 0, { half: 0 })).toBe(true);
  });
  it('"can\'t cast spells with even mana values" looks at the prototype\'s mana value (719.3b)', () => {
    const s = new Stage('t', [{ battlefield: lands(8), hand: ['Cradle Clearcutter'] }, { battlefield: ['Void Winnower'] }]);
    expect(s.put('Cradle Clearcutter', 0, {})).toBe(false);
    expect(s.put('Cradle Clearcutter', 0, { alt: 'prototype' })).toBe(true);
  });
  it('a bestowed spell is an Aura spell: "target creature spell" can\'t pick it (702.103b)', () => {
    const s = new Stage('t', [{ battlefield: ['Lab Bear', ...lands(4)], hand: ['Leafcrown Dryad'] }, { battlefield: lands(2, 'Island'), hand: ['Essence Scatter'] }]);
    s.act({ kind: 'hold', seat: 1, on: true }, 'hold');
    s.will(/target|enchant/i, ['Lab Bear'], 0);
    s.put('Leafcrown Dryad', 0, { alt: 'bestow' }); s.pass();
    expect(s.put('Essence Scatter', 1)).toBe(false);
  });
  it('a disturbed spell is its back face: "target creature spell" can\'t pick an Aura (702.146a)', () => {
    const s = new Stage('t', [{ battlefield: ['Lab Bear', ...lands(3, 'Plains'), ...lands(3, 'Island')], graveyard: ["Dorothea, Vengeful Victim // Dorothea's Retribution"] }, { battlefield: lands(2, 'Island'), hand: ['Essence Scatter'] }]);
    s.act({ kind: 'hold', seat: 1, on: true }, 'hold');
    s.will(/target|enchant/i, ['Lab Bear'], 0);
    expect(s.put('Dorothea, Vengeful Victim', 0, { alt: 'disturb' }, { from: 'graveyard' })).toBe(true); s.pass();
    expect(s.put('Essence Scatter', 1)).toBe(false);
  });
  it('a prototyped spell on the stack has the prototype\'s mana value and colours (719.3b)', () => {
    const s = new Stage('t', [{ battlefield: lands(2, 'Swamp'), hand: ['Goring Warplow'] }, {}]);
    s.put('Goring Warplow', 0, { alt: 'prototype' });
    expect(spellAsCast(s.t, spellOn(s, /Warplow/))).toMatchObject({ manaValue: 2, colors: ['B'] });
  });
  it('a cost change for red spells applies to a card prototyped red (719.3b, 601.2f)', () => {
    const s = new Stage('t', [{ battlefield: ['Red Helper', ...lands(3, 'Mountain')], hand: ['Blitz Automaton'] }, {}], { extra: [made('Red Helper', 'Artifact', '{2}', 2, [], 'Red spells you cast cost {1} less to cast.')] });
    expect(s.cost(s.find('Blitz Automaton', 0, 'hand'), 0, { alt: 'prototype' })?.total).toBe(2);
  });
  it('the kicker of one face isn\'t asked for the other (702.33a, 712.8c)', () => {
    const card = modal(['Kicking Front', 'Sorcery', '{1}{G}', ['G'], 'Kicker {2}\nYou gain 1 life. If this spell was kicked, you gain 5 life instead.'], ['Quiet Back', 'Sorcery', '{G}', ['G'], 'You gain 2 life.'], 2);
    const s = new Stage('t', [{ battlefield: lands(6), hand: [card.name] }, {}], { extra: [card] });
    const asked: string[] = [];
    s.will(/kick/i, (q) => { asked.push(q.text); return false; }, 0, true);
    s.put(card.name, 0, { face: 1 }, { pay: lands(1) }); s.settle();
    expect(asked).toEqual([]);
    expect(life(s)).toBe(42);
    expect(optionalCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, s.findAny(card.name, 0))).toHaveLength(1);
  });
  it('storm on a back face copies the spell; storm on the face not cast doesn\'t (702.40a)', () => {
    const card = modal(['Calm Front', 'Sorcery', '{1}{G}', ['G'], 'You gain 1 life.'], ['Stormy Back', 'Sorcery', '{G}', ['G'], 'You gain 2 life.\nStorm'], 2);
    const s = new Stage('t', [{ battlefield: [...lands(4), 'Mountain'], hand: ['Lab Bolt', card.name] }, {}], { extra: [card] });
    s.will(/target/i, ['p1'], 0);
    s.put('Lab Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
    s.put(card.name, 0, { face: 1 }, { pay: lands(1) }); s.settle();
    expect(life(s)).toBe(44);
  });
  it('flash on a back face gives the front none (702.8a, 712.8a)', () => {
    const card = modal(['Slow Front', 'Creature — Fox', '{G}', ['G'], '', ['1', '1']], ['Quick Back', 'Creature — Fox', '{1}{G}', ['G'], 'Flash', ['2', '2']], 1);
    const s = new Stage('t', [{}, { battlefield: lands(3), hand: [card.name] }], { extra: [card] });
    s.act({ kind: 'hold', seat: 1, on: true }, 'hold'); s.pass();
    expect(s.put(card.name, 1, {})).toBe(false);
    expect(s.put(card.name, 1, { face: 1 })).toBe(true);
  });
  it('"you may cast spells as though they had flash" covers a sorcery half too (601.3b, 709.3b)', () => {
    const s = new Stage('t', [{}, { battlefield: ['Leyline of Anticipation', ...lands(1)], hand: ['Quiz Fox // Small Talk'] }], { extra: [FOX] });
    s.act({ kind: 'hold', seat: 1, on: true }, 'hold'); s.pass();
    expect(s.put('Quiz Fox // Small Talk', 1, { half: 1 })).toBe(true);
  });
  it('an artifact card with a sorcery Adventure isn\'t a legendary sorcery (205.4e, 716.4)', () => {
    const card = made('Old Crown // Royal Word', 'Legendary Artifact // Sorcery — Adventure', '{2} // {G}', 2, ['G'], '\n//\nYou gain 2 life.');
    const s = new Stage('t', [{ battlefield: lands(3), hand: [card.name] }, {}], { extra: [card] });
    expect(s.put(card.name, 0, { half: 0 }, { pay: lands(2) })).toBe(true);
  });
  it('hexproof from a colour looks at the half cast, not the card (702.11d, 709.3b)', () => {
    const card = made('Red Fox // Blue Trick', 'Creature — Fox // Sorcery — Adventure', '{R} // {U}', 1, ['R'], "\n//\nTap target creature.", { power: '1', toughness: '1' });
    const s = new Stage('t', [{ battlefield: ['Island'], hand: [card.name] }, { battlefield: ['Red Shunner'] }], { extra: [card, made('Red Shunner', 'Creature — Bear', '{G}', 1, ['G'], 'Hexproof from red', { power: '2', toughness: '2' })] });
    expect(s.put(card.name, 0, { half: 1 }, { pay: ['Island'] })).toBe(true); s.settle();
    expect(s.t.cards[s.find('Red Shunner', 1, 'battlefield')].tapped).toBe(true);
  });
  it('split second on a permanent\'s back face holds (702.61a, 712.8c)', () => {
    const card = modal(['Open Front', 'Creature — Fox', '{G}', ['G'], '', ['1', '1']], ['Shut Back', 'Creature — Fox', '{1}{G}', ['G'], 'Split second', ['2', '2']], 1);
    const s = new Stage('t', [{ battlefield: lands(2), hand: [card.name] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { extra: [card] });
    s.act({ kind: 'hold', seat: 1, on: true }, 'hold');
    s.put(card.name, 0, { face: 1 }); s.pass();
    expect(s.put('Lab Bolt', 1)).toBe(false);
  });
  it('"when that mana is spent to cast a creature spell …": an Adventure is no creature spell (106.6, 716.3a)', () => {
    const boss = made('Fox Boss', 'Legendary Creature — Fox', '{1}{G}', 2, ['G'], '', { power: '2', toughness: '2' });
    const scry = (half: 0 | 1) => {
      const s = new Stage('t', [{ battlefield: ['Path of Ancestry', ...lands(5)], hand: ['Quiz Fox // Small Talk'], command: ['Fox Boss'] }, {}], { extra: [FOX, boss] });
      expect(s.put('Quiz Fox // Small Talk', 0, { half }, { pay: half ? ['Path of Ancestry'] : ['Path of Ancestry', ...lands(5)] })).toBe(true);
      return s.snap!.stack.items.filter((i) => i.kind === 'triggered').length;
    };
    expect(scry(1)).toBe(0);
    expect(scry(0)).toBe(1);
  });
  it('"spells you cast with mana value 6 or greater have cascade": the Adventure being cast is judged, and cascades (709.3b, 702.85a)', () => {
    const s = new Stage('t', [{ battlefield: ['Imoti, Celebrant of Bounty', ...lands(6)], hand: ['Wee Fox // Grand Tale'], library: ['Lab Dragon', 'Lab Bear'] }, {}], { extra: [WEE] });
    s.put('Wee Fox // Grand Tale', 0, { half: 1 }, { pay: lands(6) });
    expect(s.snap!.stack.items).toHaveLength(2);
    // (Lesser than the 6 of the Adventure, not than the 1 of the creature: the Dragon costs 6, the Bear 2.)
    s.settle();
    expect(s.t.players[0].zones.battlefield.map((i) => s.name(i))).toContain('Lab Bear');
  });
  it('a copy of the creature an adventurer card is isn\'t a sorcery spell for "cast or copy" (707.10, 709.3b)', () => {
    const watcher = made('Trick Watcher', 'Enchantment', '{G}', 1, ['G'], 'Whenever you cast or copy an instant or sorcery spell, you gain 1 life.');
    const twin = made('Twin Machine', 'Artifact', '{2}', 2, [], '{T}: Copy target creature spell you control.');
    const s = new Stage('t', [{ battlefield: ['Trick Watcher', 'Twin Machine', ...lands(6)], hand: ['Quiz Fox // Small Talk'] }, {}], { extra: [FOX, watcher, twin] });
    s.put('Quiz Fox // Small Talk', 0, { half: 0 }, { pay: lands(6) });
    s.will(/target/i, (q) => ('among' in q ? q.among.slice(0, 1) : []), 0);
    s.use('Twin Machine', 0); s.settle();
    expect(life(s)).toBe(40);
  });
  it('a card cast as something resolves is weighed as the half it would be (601.2c, 709.3b)', () => {
    const card = made('Red Pup // Blue Pull', 'Creature — Dog // Sorcery — Adventure', '{1}{R} // {U}', 2, ['R'], '\n//\nTap target creature.', { power: '1', toughness: '1' });
    const s = new Stage('t', [{ battlefield: ['Red Hater', ...lands(2, 'Mountain'), ...lands(2)], hand: ['Lab Cascader'], library: [card.name] }, {}],
      { extra: [card, made('Lab Cascader', 'Artifact', '{4}', 4, [], 'Cascade'), made('Red Hater', 'Creature — Bear', '{G}', 1, ['G'], 'Protection from red', { power: '2', toughness: '2' })] });
    let offered = '';
    s.will(/which part/i, (q) => { offered = JSON.stringify(q); return 0; }, 0);
    s.put('Lab Cascader'); s.settle();
    expect(offered).toMatch(/Blue Pull \{U\}/);
  });
  it('a face-down spell has mana value 0 for "can\'t cast spells with even mana values" (708.4, 202.3)', () => {
    const s = new Stage('t', [{ battlefield: lands(3), hand: ['Odd Morph'] }, { battlefield: ['Void Winnower'] }], { extra: [made('Odd Morph', 'Creature — Bear', '{2}{G}', 3, ['G'], 'Morph {G}', { power: '3', toughness: '3' })] });
    expect(s.put('Odd Morph', 0, { faceDown: 'morph' }, { pay: lands(3) })).toBe(false);
  });
  it('mana for creature spells only can\'t pay for a bestowed spell (106.6, 702.103b)', () => {
    const land = made('Beast Cave', 'Land', '', 0, [], '{T}: Add {G}. Spend this mana only to cast creature spells.');
    const s = new Stage('t', [{ battlefield: ['Lab Bear', ...Array<string>(4).fill('Beast Cave')], hand: ['Leafcrown Dryad'] }, {}], { extra: [land] });
    s.will(/target|enchant/i, ['Lab Bear'], 0);
    s.put('Leafcrown Dryad', 0, { alt: 'bestow' }, { pay: Array<string>(4).fill('Beast Cave') });
    expect(s.notes.join('\n')).toMatch(/none that may be spent on this/);
  });
  it('a spell with X in the other half has no X in its mana cost (709.3b, 107.3)', () => {
    const card = made('Plain Half // Big Half', 'Instant // Instant', '{G} // {X}{R}', 2, ['G', 'R'], 'You gain 1 life.\n//\nYou gain X life.');
    const s = new Stage('t', [{ battlefield: lands(1), hand: [card.name] }, {}], { extra: [card] });
    s.put(card.name, 0, { half: 0 });
    const item = spellOn(s, /Plain Half/);
    expect(stackItemFits(s.t, item, { quantifier: 'target', noun: 'spell', hasXInCost: true }, 1)).toBe(false);
    expect(stackItemFits(s.t, item, { quantifier: 'target', noun: 'spell' }, 1)).toBe(true);
  });
  it('a cost "equal to its mana cost" is the half\'s when a half is cast that way (118.9, 709.3b)', () => {
    const s = new Stage('t', [{ battlefield: ['Underworld Breach', ...lands(6)], graveyard: ['Quiz Fox // Small Talk', 'Lab Bear', 'Lab Elf', 'Lab Bolt'] }, {}], { extra: [FOX] });
    const view = { table: s.t, overlay: s.snap!.overlay }, iid = s.findAny('Quiz Fox', 0, 'graveyard');
    const alt = altCosts(view, s.behaviourOf, 0, iid).find((a) => a.alt === 'escape')!;
    expect(spellCost(view, s.behaviourOf, 0, iid, 0, alt, [], { spell: spellPart(FOX, { half: 1 }) })?.total).toBe(1);
  });
});

describe('permanents as they are now (613, 707.2, 712.6, 716.4)', () => {
  it('"spells with the same name as that creature": the name a copy has on the battlefield (201.2, 707.2, 603.10a)', () => {
    const s = new Stage('t', [{ battlefield: [...lands(1, 'Plains'), ...lands(2, 'Island')], hand: ['Reflector Mage'] }, { battlefield: ['Clone', 'Lab Dragon', ...lands(6, 'Mountain')], hand: ['Lab Dragon'] }]);
    const clone = s.find('Clone', 1, 'battlefield'), drag = s.find('Lab Dragon', 1, 'battlefield');
    s.setup({ type: 'become_copy', seat: 1, iid: clone, of: s.t.cards[drag].defId });
    s.will(/target/i, [clone], 0);
    s.put('Reflector Mage'); s.settle();
    s.to('next_turn'); s.to('main1');
    expect(s.put('Lab Dragon', 1, {}, { from: 'hand' })).toBe(false);
  });
  it('devotion counts only the permanent\'s own mana cost, not its Adventure\'s (700.5, 716.4)', () => {
    const s = new Stage('t', [{ battlefield: ['Quiz Fox // Small Talk'] }, {}], { extra: [FOX] });
    const info = objInfo(s.t, s.t.players[0].zones.battlefield[0])!;
    expect(info.manaCost).toBe('{4}{G}{G}');
  });
  it('a land with an Adventure has no mana cost of its own (716.4, 202.1b)', () => {
    const s = new Stage('t', [{ battlefield: ['Midgar, City of Mako // Reactor Raid'] }, {}]);
    expect(objInfo(s.t, s.t.players[0].zones.battlefield[0])!.manaCost).toBe('');
  });
  it('a creature enchanted by a bestowed creature is modified (700.9, 702.103b)', () => {
    const s = new Stage('t', [{ battlefield: ['Kodama of the West Tree', 'Lab Bear', ...lands(4)], hand: ['Leafcrown Dryad'] }, {}]);
    s.will(/target|enchant/i, ['Lab Bear'], 0);
    s.put('Leafcrown Dryad', 0, { alt: 'bestow' }); s.settle();
    expect(charsFor({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf)(s.find('Lab Bear', 0, 'battlefield'))!.keywords).toContain('trample');
  });
  it('an escape cost "equal to its mana cost" is the permanent half\'s for an adventurer card (716.4, 118.9)', () => {
    const s = new Stage('t', [{ battlefield: ['Underworld Breach', ...lands(6)], graveyard: ['Quiz Fox // Small Talk', 'Lab Bear', 'Lab Elf', 'Lab Bolt'] }, {}], { extra: [FOX] });
    const alt = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, s.findAny('Quiz Fox', 0, 'graveyard')).find((a) => a.alt === 'escape');
    expect(alt?.mana).toBe('{4}{G}{G}');
  });
  it('an ability\'s source has the types it has now (113.7, 613.1d)', () => {
    const s = new Stage('t', [{ battlefield: ['Ashaya, Soul of the Wild', 'Prodigal Sorcerer'] }, {}]);
    s.will(/target/i, ['p1'], 0);
    s.use('Prodigal Sorcerer', 0);
    const item = s.snap!.stack.items[0], chars = charsFor({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf);
    expect(stackItemFits(s.t, item, { quantifier: 'target', noun: 'ability', types: ['land'] }, 1, chars)).toBe(true);
    expect(stackItemFits(s.t, item, { quantifier: 'target', noun: 'ability', types: ['artifact'] }, 1, chars)).toBe(false);
  });
  it('"target spell that targets a creature you control" counts a land that is a creature now (115.1, 613.1d)', () => {
    const word = made('Shield Word', 'Instant', '{W}', 1, ['W'], 'Counter target spell that targets a creature you control.');
    const s = new Stage('t', [{ battlefield: ['Mountain'], hand: ['Lab Bolt'] }, { battlefield: ['Life and Limb', 'Forest', 'Plains'], hand: ['Shield Word'] }], { extra: [word] });
    const forest = s.find('Forest', 1, 'battlefield');
    s.act({ kind: 'hold', seat: 1, on: true }, 'hold');
    s.will(/target/i, [forest], 0);
    s.put('Lab Bolt'); s.pass();
    expect(s.put('Shield Word', 1, {}, { pay: ['Plains'] })).toBe(true);
  });
  it('an adventurer card can be put onto the battlefield: only a card whose own part is an instant or sorcery can\'t (716.4, 400.4a)', () => {
    const urn = made('Plain Urn // Odd Tale', 'Artifact // Sorcery — Adventure', '{2} // {G}', 2, [], '\n//\nYou gain 2 life.');
    const s = new Stage('t', [{ battlefield: lands(4, 'Plains'), hand: ['Refurbish'], graveyard: [urn.name] }, {}], { extra: [urn] });
    s.will(/target/i, [urn.name], 0);
    s.put('Refurbish'); s.settle();
    expect(s.t.players[0].zones.battlefield.map((i) => s.name(i))).toContain(urn.name);
  });
  it('damage dealt to a permanent that is a creature now is damage to a creature (613.1d, 120.3)', () => {
    const s = new Stage('t', [{ battlefield: ['Life and Limb', 'Forest', 'Hurt Watcher', 'Mountain'], hand: ['Lab Bolt'] }, {}], { extra: [made('Hurt Watcher', 'Enchantment', '{W}', 1, ['W'], 'Whenever a creature is dealt damage, you gain 1 life.')] });
    s.will(/target/i, [s.find('Forest', 0, 'battlefield')], 0);
    s.put('Lab Bolt', 0, {}, { pay: ['Mountain'] }); s.settle();
    expect(life(s)).toBe(41);
  });
  it('protection looks at the colour an Aura has now (702.16c, 613.1e)', () => {
    const extra = [made('Lab Shroud', 'Enchantment — Aura', '{W}', 1, ['W'], 'Enchant creature\nEnchanted creature gets +1/+1.'), made('Blue Hater', 'Creature — Bear', '{G}', 1, ['G'], 'Protection from blue', { power: '2', toughness: '2' }), made('Blue Paint', 'Artifact', '{1}', 1, [], '')];
    const s = new Stage('t', [{ battlefield: ['Lab Shroud', 'Blue Hater'], hand: ['Blue Paint'] }, {}], { extra, ...rules({ 'Blue Paint': [turns({ subtypes: ['Aura'] }, { colors: ['blue'] })] }) });
    const aura = s.find('Lab Shroud', 0, 'battlefield'), bear = s.find('Blue Hater', 0, 'battlefield');
    s.setup({ type: 'attach', seat: 0, iid: aura, to: bear });
    s.put('Blue Paint', 0, {}, { pay: 'self' }); s.settle();
    expect(s.t.players[0].zones.graveyard).toContain(aura);
  });
  it('a manifested card is turned up for its front\'s mana cost, and only when its front is a creature (701.40b, 712.8a, 716.4)', () => {
    const back = { ...modal(['Old Mask', 'Artifact', '{2}', [], ''], ['Awake Mask', 'Artifact Creature — Spirit', '', [], '', ['3', '3']], 2) };
    const s = new Stage('t', [{ battlefield: ['Quiz Fox // Small Talk', back.name] }, {}], { extra: [FOX, back] });
    const [fox, mask] = s.t.players[0].zones.battlefield;
    expect(faceUpCost(s.t, s.behaviourOf, fox, 'manifest')?.cost).toBe('{4}{G}{G}');
    expect(faceUpCost(s.t, s.behaviourOf, mask, 'manifest')).toBeNull();
  });
  it('a copy of a planeswalker\'s back face enters with that face\'s loyalty (306.5b, 707.2, 712.8)', () => {
    const walker = modal(['Young Seer', 'Creature — Human', '{G}', ['G'], '', ['1', '1']], ['Old Seer', 'Legendary Planeswalker — Seer', '{3}{G}', ['G'], '+1: You gain 1 life.'], 1);
    (walker.faces![1] as { loyalty?: string }).loyalty = '4';
    const s = new Stage('t', [{ battlefield: [...lands(3)], hand: ['Seer Double'] }, { battlefield: [walker.name] }], { extra: [walker, made('Seer Double', 'Creature — Bird', '{2}{G}', 3, ['G'], 'You may have this creature enter as a copy of any planeswalker on the battlefield.', { power: '0', toughness: '1' })] });
    const seer = s.t.players[1].zones.battlefield[0];
    s.setup({ type: 'transform', seat: 1, iid: seer }); s.setup({ type: 'counter', seat: 1, iid: seer, kind: 'loyalty', delta: 4 });
    s.will(/copy/i, [seer], 0); s.will(/copy/i, true, 0);
    s.put('Seer Double'); s.settle();
    const copy = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].copyOf);
    expect(copy && s.t.cards[copy].counters.loyalty).toBe(4);
  });
  it('the names offered for "choose a card name" are one half\'s or one face\'s, never both together (201.4b)', () => {
    const s = new Stage('t', [{ hand: ['Quiz Fox // Small Talk', 'Fable of the Mirror-Breaker // Reflection of Kiki-Jiki'] }, {}], { extra: [FOX] });
    const names = choiceOptions(s.t, 'card_name', 0);
    expect(names).toEqual(expect.arrayContaining(['Quiz Fox', 'Small Talk', 'Reflection of Kiki-Jiki']));
    expect(names.filter((n) => n.includes(' // '))).toEqual([]);
  });
  it('the mana value of a prototyped permanent is the prototype\'s (719.3b, 202.3)', () => {
    const s = new Stage('t', [{ battlefield: [...lands(2, 'Swamp'), 'Weigher'], hand: ['Goring Warplow'] }, {}], { extra: [made('Weigher', 'Artifact', '{1}', 1, [], '')], ...rules({ Weigher: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'gain_life', who: 'you', amount: { stat: 'mana_value', of: { quantifier: 'target', types: ['creature'] } } }], isManaAbility: false }] }) });
    s.put('Goring Warplow', 0, { alt: 'prototype' }); s.settle();
    s.will(/target/i, ['Goring Warplow'], 0);
    s.use('Weigher', 0); s.settle();
    expect(life(s)).toBe(42);
  });
});
