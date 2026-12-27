/**
 * The coverage census's board: made-up cards ("Lab …") shaped so that the card under test has something to work on.
 *
 * Two parts. `kinFor` reads the card's own record for the creature types, colours, names and card types it talks about
 * and makes permanents that fit them ("Lab Kin" is a legendary creature of every type the record names), so a trigger
 * on "a Dragon you control" has a Dragon. `CONSOLE` is one permanent whose abilities cause every kind of event
 * (`press` puts one on the stack), so a trigger can be provoked without a real card for each.
 *
 * No printed card text and no real card anywhere here.
 */
import type { CardDef } from '@/game/types';
import type { Ability, CardBehaviour, Effect, ObjectSpec } from '../../behaviour/types';
import { CREATURE_TYPES } from '../../data/creatureTypes';

export const made = (name: string, typeLine: string, extra: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [], ...extra });
const behaviour = (name: string, abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, faces: [{ name, abilities }], source: 'council', version: 1, schema: 1 } as unknown as CardBehaviour);

export interface LabCard { def: CardDef; behaviour: CardBehaviour | null }

const COLOR_OF: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const LAND_TYPES = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Gate', 'Desert', 'Cave', 'Lair', 'Locus', 'Mine', 'Power-Plant', 'Sphere', 'Tower', 'Town', 'Urza’s', "Urza's", 'Planet', 'Lesson']);
const ARTIFACT_TYPES = new Set(['Equipment', 'Vehicle', 'Spacecraft', 'Treasure', 'Food', 'Clue', 'Blood', 'Map', 'Gold', 'Fortification', 'Contraption', 'Powerstone', 'Junk', 'Lander', 'Mutagen', 'Vibranium', 'Heartwood', 'Incubator', 'Infinity', 'Stone']);
const ENCHANTMENT_TYPES = new Set(['Aura', 'Saga', 'Class', 'Case', 'Room', 'Role', 'Shrine', 'Shard', 'Curse', 'Background', 'Rune', 'Cartouche']);

/** Everything the record names that an object can be: subtypes, colours, exact names, keywords, counters. */
export function mentions(b: CardBehaviour | null): { creature: string[]; land: string[]; artifact: string[]; enchantment: string[]; colors: string[]; names: string[]; keywords: string[]; counters: string[] } {
  const subs = new Set<string>(), colors = new Set<string>(), names = new Set<string>(), keywords = new Set<string>(), counters = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.subtypes) && typeof o.quantifier === 'string') o.subtypes.forEach((x) => typeof x === 'string' && subs.add(x));
    if (Array.isArray(o.colors) && typeof o.quantifier === 'string') o.colors.forEach((x) => typeof x === 'string' && colors.add(x));
    if (Array.isArray(o.named)) o.named.forEach((x) => typeof x === 'string' && names.add(x));
    if (typeof o.hasKeyword === 'string') keywords.add(o.hasKeyword.toLowerCase());
    if (typeof o.counter === 'string') counters.add(o.counter);
    if (typeof o.counters === 'string') counters.add(o.counters);
    if (typeof o.hasCounter === 'string' && o.hasCounter !== 'any') counters.add(o.hasCounter);
    Object.values(o).forEach(walk);
  };
  walk(b?.faces);
  const all = [...subs];
  const types = new Set(CREATURE_TYPES);
  return {
    creature: all.filter((s) => types.has(s)), land: all.filter((s) => LAND_TYPES.has(s)), artifact: all.filter((s) => ARTIFACT_TYPES.has(s)), enchantment: all.filter((s) => ENCHANTMENT_TYPES.has(s)),
    colors: [...new Set([...[...colors].flatMap((c) => (COLOR_OF[c] ? [COLOR_OF[c]] : [])), ...(colors.has('multicolored') ? ['R', 'G'] : [])])], names: [...names], keywords: [...keywords], counters: [...counters],
  };
}

const you = { controller: 'you' as const };
const each = (types?: string[]): ObjectSpec => ({ quantifier: 'each', ...(types ? { types } : {}), ...you });
/** The abilities of the console, by name. Each is a trigger that never happens by itself. */
export const BUTTONS = {
  gain: [{ kind: 'gain_life', who: 'you', amount: 3 }],
  lose: [{ kind: 'lose_life', who: 'each_player', amount: 1 }],
  drain: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }],
  draw: [{ kind: 'draw', who: 'you', amount: 1 }],
  draw2: [{ kind: 'draw', who: 'you', amount: 2 }],
  discard: [{ kind: 'discard', who: 'you', amount: 1 }],
  discardAll: [{ kind: 'discard', who: 'each_player', amount: 'hand' }],
  mill: [{ kind: 'mill', who: 'each_player', amount: 4 }],
  destroy: [{ kind: 'destroy', what: { quantifier: 'target', noun: 'permanent' } }],
  exile: [{ kind: 'exile', what: { quantifier: 'target', noun: 'permanent' } }],
  bounce: [{ kind: 'bounce', what: { quantifier: 'target', noun: 'permanent' }, to: 'hand' }],
  sacrifice: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', noun: 'permanent' } }],
  damage: [{ kind: 'damage', to: 'any_target', amount: 2 }],
  damageBig: [{ kind: 'damage', to: 'any_target', amount: 9 }],
  hitPlayers: [{ kind: 'damage', to: 'each_player', amount: 1 }],
  counters: [{ kind: 'add_counters', what: each(['creature']), counter: '+1/+1', amount: 1 }],
  tap: [{ kind: 'tap', what: { quantifier: 'target', noun: 'permanent' } }],
  untap: [{ kind: 'untap', what: { quantifier: 'target', noun: 'permanent' } }],
  scry: [{ kind: 'scry', who: 'you', amount: 2 }],
  surveil: [{ kind: 'surveil', who: 'you', amount: 2 }],
  proliferate: [{ kind: 'keyword_action', name: 'proliferate' }],
  explore: [{ kind: 'keyword_action', name: 'explore', what: { quantifier: 'target', types: ['creature'] } }],
  search: [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['land'], noun: 'card' }, to: 'battlefield', shuffle: true }],
  landDrop: [{ kind: 'move', what: { quantifier: 'chosen', types: ['land'], noun: 'card', zone: 'hand', ...you }, from: 'hand', to: 'battlefield' }],
  reanimate: [{ kind: 'return_from_graveyard', what: { quantifier: 'target', types: ['creature'], noun: 'card', zone: 'graveyard' }, to: 'battlefield' }],
  flicker: [{ kind: 'exile', what: { quantifier: 'target', noun: 'permanent' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield' }],
  grow: [{ kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: 1, toughness: 1, duration: 'end_of_turn' }],
  steal: [{ kind: 'gain_control', what: { quantifier: 'target', noun: 'permanent' }, duration: 'end_of_turn' }],
  treasure: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }],
  food: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Food', types: ['artifact', 'Food'] } }],
  tapped: [{ kind: 'create_token', who: 'you', amount: 1, tapped: true, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }],
  tappedCreature: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'], tapped: true } }],
  party: ['Cleric', 'Rogue', 'Warrior', 'Wizard'].map((x) => ({ kind: 'create_token', who: 'you', amount: 1, token: { name: x, power: '1', toughness: '1', colors: ['white'], types: ['creature', x] } })),
  impulse: [{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'cast', until: 'end_of_turn' }],
  hoard: [{ kind: 'create_token', who: 'you', amount: 32, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }],
  clue: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Clue', types: ['artifact', 'Clue'] } }],
} as unknown as Record<string, Effect[]>;
export type Button = string;
const NEVER = { on: 'chapter' as const, chapters: [99] };

export interface Kit {
  cards: LabCard[];
  board: string[]; hand: string[]; graveyard: string[]; library: string[];
  counters: string[];
  buttons: string[];
}

/** The lab cards for one card under test. */
export function kinFor(b: CardBehaviour | null): Kit {
  const m = mentions(b);
  const colors = m.colors.length ? m.colors : ['G'];
  const pip = colors.map((c) => `{${c}}`).join('');
  const kws = (more: string[] = []): Ability[] => [...new Set([...m.keywords.filter((k) => !['defender', 'changeling'].includes(k)), ...more])].map((name) => ({ kind: 'keyword', name } as Ability));
  const tokenOf = (types: string[], amount = 1): Effect[] => [{ kind: 'create_token', who: 'you', amount, token: { name: types[types.length - 1], power: '1', toughness: '1', colors: ['white'], types: ['creature', ...types] } } as Effect];
  const buttons: Record<string, Effect[]> = { ...BUTTONS, token: tokenOf(m.creature.length ? m.creature : ['Soldier']), crowd: tokenOf(m.creature.length ? m.creature : ['Soldier'], 16) };
  const names = Object.keys(buttons);
  const console: LabCard = { def: made('Lab Console', 'Enchantment', { manaCost: '{2}', manaValue: 2 }), behaviour: behaviour('Lab Console', [...names.map((n) => ({ kind: 'triggered', event: NEVER, effects: buttons[n] } as Ability)), { kind: 'static', effect: { kind: 'no_max_hand_size', who: 'you' } } as Ability]) };
  const kinTypes = [...new Set([...m.creature, 'Human', 'Bear'])].join(' ');
  const cards: LabCard[] = [
    console,
    { def: made('Lab Kin', `Legendary Creature — ${kinTypes}`, { power: '5', toughness: '5', manaCost: `{4}${pip}`, manaValue: 4 + colors.length, colors }), behaviour: behaviour('Lab Kin', kws()) },
    { def: made('Lab Cousin', `Creature — ${kinTypes}`, { power: '4', toughness: '4', manaCost: `{2}${pip}`, manaValue: 2 + colors.length, colors }), behaviour: behaviour('Lab Cousin', kws()) },
    { def: made('Lab Bear', 'Creature — Bear', { power: '2', toughness: '2', manaCost: '{1}{G}', manaValue: 2, colors: ['G'] }), behaviour: null },
    { def: made('Lab Elf', 'Creature — Elf Druid', { power: '1', toughness: '1', manaCost: '{G}', manaValue: 1, colors: ['G'] }), behaviour: behaviour('Lab Elf', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}'] }], isManaAbility: true } as unknown as Ability]) },
    { def: made('Lab Mask', `Creature — ${kinTypes}`, { power: '4', toughness: '4', manaCost: `{3}${pip}`, manaValue: 3 + colors.length, colors }), behaviour: behaviour('Lab Mask', [{ kind: 'keyword', name: 'morph', param: '{1}' } as Ability]) },
    { def: made('Lab Echo', 'Instant', { manaCost: '{U}', manaValue: 1, colors: ['U'] }), behaviour: behaviour('Lab Echo', [{ kind: 'spell', effects: BUTTONS.gain } as Ability, { kind: 'keyword', name: 'flashback', param: '{1}' } as Ability]) },
    { def: made('Lab Bird', 'Creature — Bird', { power: '1', toughness: '3', manaCost: '{1}{W}', manaValue: 2, colors: ['W'] }), behaviour: behaviour('Lab Bird', [{ kind: 'keyword', name: 'flying' } as Ability]) },
    { def: made('Lab Wall', 'Creature — Wall', { power: '0', toughness: '6', manaCost: '{1}{U}', manaValue: 2, colors: ['U'] }), behaviour: behaviour('Lab Wall', [{ kind: 'keyword', name: 'defender' } as Ability]) },
    { def: made('Lab Mythic', `Legendary Creature — ${kinTypes}`, { power: '8', toughness: '8', manaCost: `{6}${pip}`, manaValue: 6 + colors.length, colors }), behaviour: behaviour('Lab Mythic', kws(['trample'])) },
    { def: made('Lab Squire', `Legendary Creature — ${kinTypes}`, { power: '1', toughness: '1', manaCost: '{W}', manaValue: 1, colors: ['W'] }), behaviour: null },
    { def: made('Lab Blaze', 'Sorcery', { manaCost: '{4}{R}', manaValue: 5, colors: ['R'] }), behaviour: behaviour('Lab Blaze', [{ kind: 'spell', effects: [{ kind: 'damage', to: 'any_target', amount: 6 }] } as Ability]) },
    { def: made('Lab Golem', 'Artifact Creature — Golem', { power: '3', toughness: '3', manaCost: '{3}', manaValue: 3 }), behaviour: null },
    { def: made('Lab Relic', `Artifact${m.artifact.filter((s) => s !== 'Equipment' && s !== 'Vehicle').length ? ` — ${m.artifact.filter((s) => s !== 'Equipment' && s !== 'Vehicle').join(' ')}` : ''}`, { manaCost: '{2}', manaValue: 2 }), behaviour: null },
    { def: made('Lab Rune', `Enchantment${m.enchantment.filter((s) => s !== 'Aura').length ? ` — ${m.enchantment.filter((s) => !['Aura', 'Saga', 'Room', 'Class', 'Case'].includes(s)).join(' ')}` : ''}`.replace(/ — $/, ''), { manaCost: '{1}{W}', manaValue: 2, colors: ['W'] }), behaviour: null },
    { def: made('Lab Blade', 'Artifact — Equipment', { manaCost: '{1}', manaValue: 1 }), behaviour: behaviour('Lab Blade', [
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped' }, power: 1, toughness: 1, layer: '7c' } } as Ability,
      { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'attach', what: { quantifier: 'this' }, to: { quantifier: 'target', types: ['creature'], controller: 'you' } }], isManaAbility: false, timing: 'sorcery', keyword: 'equip' } as unknown as Ability]) },
    { def: made('Lab Cloak', 'Enchantment — Aura', { manaCost: '{W}', manaValue: 1, colors: ['W'] }), behaviour: behaviour('Lab Cloak', [{ kind: 'keyword', name: 'enchant', param: 'creature' } as Ability, { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted' }, power: 1, toughness: 1, layer: '7c' } } as Ability]) },
    { def: made('Lab Skiff', 'Artifact — Vehicle', { power: '3', toughness: '3', manaCost: '{2}', manaValue: 2 }), behaviour: null },
    { def: made('Lab Sage', 'Legendary Planeswalker — Sage', { loyalty: '4', manaCost: '{3}{U}', manaValue: 4, colors: ['U'] }), behaviour: behaviour('Lab Sage', [{ kind: 'activated', costs: [{ kind: 'loyalty', amount: 1 }], effects: [{ kind: 'gain_life', who: 'you', amount: 1 }], isManaAbility: false, timing: 'sorcery' } as unknown as Ability]) },
    { def: made('Lab Bolt', 'Instant', { manaCost: '{R}', manaValue: 1, colors: ['R'] }), behaviour: behaviour('Lab Bolt', [{ kind: 'spell', effects: [{ kind: 'damage', to: 'any_target', amount: 1 }] } as Ability]) },
    { def: made('Lab Growth', 'Instant', { manaCost: '{G}', manaValue: 1, colors: ['G'] }), behaviour: behaviour('Lab Growth', [{ kind: 'spell', effects: BUTTONS.grow } as Ability]) },
    { def: made('Lab Rite', 'Sorcery', { manaCost: '{1}{B}', manaValue: 2, colors: ['B'] }), behaviour: behaviour('Lab Rite', [{ kind: 'spell', effects: BUTTONS.draw } as Ability]) },
    // A modal spell: a dilemma for whoever casts it (700.17).
    { def: made('Lab Fork', 'Sorcery', { manaCost: '{1}', manaValue: 1 }), behaviour: behaviour('Lab Fork', [{ kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 1, modes: [BUTTONS.gain, BUTTONS.scry] }] } as Ability]) },
    { def: made('Lab Epic', 'Legendary Sorcery', { manaCost: '{5}{U}{B}', manaValue: 7, colors: ['U', 'B'] }), behaviour: behaviour('Lab Epic', [{ kind: 'spell', effects: BUTTONS.draw } as Ability]) },
    { def: made('Lab Crank', 'Creature — Construct', { power: '1', toughness: '1', manaCost: '{0}', manaValue: 0 }), behaviour: behaviour('Lab Crank', [{ kind: 'keyword', name: 'cycling', param: '{1}' } as Ability]) },
    { def: made('Lab Field', `Land${m.land.length ? ` — ${m.land.join(' ')}` : ''}`), behaviour: behaviour('Lab Field', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true } as unknown as Ability]) },
    ...['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].map((n) => ({ def: made(n, `Basic Land — ${n}`), behaviour: null })),
    ...m.names.map((n) => ({ def: made(n, 'Legendary Creature — Human', { power: '2', toughness: '2', manaCost: '{2}', manaValue: 2 }), behaviour: null })),
  ];
  const lands = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
  return {
    cards, counters: m.counters, buttons: names,
    board: ['Lab Console', 'Lab Kin', 'Lab Cousin', 'Lab Cousin', 'Lab Bear', 'Lab Elf', 'Lab Bird', 'Lab Wall', 'Lab Golem', 'Lab Relic', 'Lab Rune', 'Lab Blade', 'Lab Cloak', 'Lab Sage', 'Lab Field', 'Lab Skiff', ...m.names, ...lands, ...lands],
    hand: ['Lab Cousin', 'Lab Bear', 'Lab Bolt', 'Lab Rite', 'Lab Growth', 'Lab Relic', 'Lab Rune', 'Lab Crank', 'Lab Field', 'Forest', 'Lab Mask', 'Lab Blaze'],
    graveyard: ['Lab Echo', 'Lab Squire', 'Lab Cousin', 'Lab Bear', 'Lab Mythic', 'Lab Bolt', 'Lab Rite', 'Lab Relic', 'Lab Rune', 'Lab Skiff', 'Forest', 'Lab Field', 'Lab Sage', 'Island'],
    library: [...m.land.filter((l) => lands.includes(l)).flatMap((l) => Array.from({ length: 8 }, () => l)), 'Lab Wall', 'Lab Bear', 'Forest', 'Lab Bolt', 'Lab Cousin', 'Lab Relic', 'Island', 'Lab Epic', 'Lab Rune', 'Lab Rite', 'Lab Field', 'Lab Mythic', 'Lab Blade', 'Lab Cloak', 'Lab Skiff', 'Swamp', 'Lab Sage', 'Lab Bird', 'Plains', 'Lab Cousin', 'Mountain', ...m.names, 'Lab Elf', 'Forest', 'Lab Golem', 'Lab Bear', 'Lab Rite', 'Lab Bolt', 'Lab Cousin', 'Forest', 'Lab Relic', 'Island', 'Swamp', 'Lab Bear', 'Plains', 'Mountain', 'Forest', 'Lab Fork'],
  };
}
