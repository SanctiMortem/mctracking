/**
 * Three more parts of the matrix:
 *  - DEEDS: what an ability does that is neither done to one object nor told to each player, by a source in each state;
 *  - spells on the stack in each state a spell can be in;
 *  - cards in a graveyard, whoever's they are.
 * A kind of the record schema with no row anywhere has its reason in EFFECTS_NOT_HERE (matrix.test.ts keeps that complete).
 */
import type { SeatId } from '@/game/types';
import { card, instant, type Bench, type Made } from './board';
import { CUB } from './effects';

export interface Deed {
  kind: string; as?: string; effects: object[]; more?: Record<string, string[]>[]; cards?: Made[];
  /** Before it is activated. */
  first?: (b: Bench) => void;
  /** Answers given as it resolves. */
  hands?: (b: Bench) => void;
  see: (b: Bench) => unknown; on: unknown; off: unknown;
  /** A state in which something else must come out, or that makes no sense. */
  but?: Record<string, unknown>;
}
const ZAPPED = instant('Spark', { kind: 'damage', to: 'any_target', amount: 1 });
const GROUND = card('Ground', 'Land');
const gain = (n: number) => ({ kind: 'gain_life', who: 'you', amount: n });
const spark = (b: Bench, by: SeatId, at: string) => { b.give('Spark', by); b.choose(by, at); b.prio(by); b.put('Spark', by, {}, { pay: 'self' }); b.resolve(); b.sweep('Spark'); };
const mine = (l: Record<string, string[]>) => [{}, l, {}];
const turns = (b: Bench) => { const l: number[] = []; for (let i = 0; i < 3; i++) { b.go('next_turn'); l.push(b.t.activeSeat); } return l.join(); };
const lib = (b: Bench) => b.t.players[1].zones.library.map((i) => b.name(i));

export const DEEDS: Deed[] = [
  { kind: 'add_mana', effects: [{ kind: 'add_mana', produces: ['{G}'], amount: 2 }], see: (b) => b.snap!.pool?.['1']?.G ?? 0, on: 2, off: 0 },
  { kind: 'search_library', more: mine({ library: ['Cub'] }), effects: [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', subtypes: ['Cub'] }, to: 'hand', shuffle: true }], hands: (b) => b.choose(1, 'Cub'), see: (b) => String(b.where('Cub')), on: 'Opp hand', off: 'Opp library' },
  { kind: 'shuffle', more: mine({ graveyard: ['Cub'] }), effects: [{ kind: 'shuffle', who: 'you', zones: ['graveyard'] }], see: (b) => String(b.where('Cub')), on: 'Opp library', off: 'Opp graveyard', but: { 'its player left': { na: 'its library is gone with it' } } },
  { kind: 'scry', more: mine({ library: ['Cub'] }), effects: [{ kind: 'scry', who: 'you', amount: 1 }], hands: (b) => b.none(1), see: (b) => lib(b).at(-1) === 'Cub', on: true, off: false },
  { kind: 'surveil', more: mine({ library: ['Cub'] }), effects: [{ kind: 'surveil', who: 'you', amount: 1 }], hands: (b) => b.none(1), see: (b) => String(b.where('Cub')), on: 'Opp graveyard', off: 'Opp library' },
  { kind: 'return_from_graveyard', more: mine({ graveyard: ['Cub'] }), effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'a', noun: 'card', types: ['Creature'], zone: 'graveyard', controller: 'you' }, to: 'battlefield' }], see: (b) => b.count('Cub', 1), on: 1, off: 0 },
  { kind: 'reveal_until', more: mine({ library: ['Lab Bolt', 'Cub'] }), effects: [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', noun: 'card', types: ['Creature'] }, to: 'hand', rest: 'graveyard' }], see: (b) => `${b.where('Cub')}, ${b.where('Lab Bolt')}`, on: 'Opp hand, Opp graveyard', off: 'Opp library, Opp library' },
  { kind: 'dig', more: mine({ library: ['Lab Bolt', 'Cub'] }), effects: [{ kind: 'dig', who: 'you', amount: 2, take: { upTo: 1, to: 'hand', what: { quantifier: 'a', noun: 'card', types: ['Creature'] } }, rest: 'graveyard' }], hands: (b) => b.choose(1, 'Cub'), see: (b) => `${b.where('Cub')}, ${b.where('Lab Bolt')}`, on: 'Opp hand, Opp graveyard', off: 'Opp library, Opp library' },
  { kind: 'impulse', more: mine({ library: ['Lab Bolt'] }), effects: [{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'play', until: 'end_of_turn', free: true }], see: (b) => { b.choose(1, 'Cara'); b.prio(1); const id = b.t.players[1].zones.exile.find((i) => b.name(i) === 'Lab Bolt'); return !!id && b.put(id, 1, { free: true }, { pay: [] }); }, on: true, off: false },
  { kind: 'may_play', more: mine({ graveyard: ['Spark'] }), cards: [ZAPPED], effects: [{ kind: 'may_play', who: 'you', what: { quantifier: 'each', noun: 'card', zone: 'graveyard', controller: 'you' }, mode: 'cast', until: 'end_of_turn' }], see: (b) => { b.choose(1, 'Cara'); b.prio(1); const id = b.t.players[1].zones.graveyard.find((i) => b.name(i) === 'Spark'); return !!id && b.tries(() => b.put(id, 1, {}, { pay: 'self' })) ; }, on: true, off: false },
  { kind: 'cast_free', more: mine({ hand: ['Spark'] }), cards: [ZAPPED], effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'hand', controller: 'you' }, mode: 'cast', optional: true }], hands: (b) => { b.yes(1).choose(1, 'Spark').choose(1, 'Cara'); }, see: (b) => { b.settle(); return b.life(2); }, on: 39, off: 40 },
  { kind: 'roll_die', effects: [{ kind: 'roll_die', who: 'you', sides: 6, results: [{ min: 1, max: 3, effects: [gain(1)] }, { min: 4, max: 6, effects: [gain(1)] }] }], see: (b) => b.life(1), on: 41, off: 40 },
  { kind: 'flip_coins', effects: [{ kind: 'flip_coins', players: ['you'], tails: [{ kind: 'lose_life', who: 'that_player', amount: 1 }] }], hands: (b) => b.rolls(1, 2), see: (b) => b.life(1), on: 39, off: 40 },
  { kind: 'exchange_life', effects: [{ kind: 'exchange_life', who: 'you', with: { quantifier: 'this' } }], see: (b) => b.life(1), on: 3, off: 40, but: { 'came back': 40, 'phased out': 40 } },
  { kind: 'end_turn', effects: [{ kind: 'end_turn' }], see: (b) => { b.go('main1'); return b.t.activeSeat; }, on: 1, off: 0 },
  { kind: 'prevent_damage', cards: [ZAPPED], effects: [{ kind: 'prevent_damage', to: 'you', amount: 'all', duration: 'end_of_turn' }], see: (b) => { spark(b, 2, 'Opp'); return b.life(1); }, on: 40, off: 39, but: { 'its player left': { na: 'nobody to protect' } } },
  { kind: 'grant_player', cards: [ZAPPED], effects: [{ kind: 'grant_player', who: 'you', keywords: ['hexproof'], duration: 'end_of_turn' }], see: (b) => { b.give('Spark', 2); b.choose(2, 'Cara'); b.prio(2); b.asks = []; b.put('Spark', 2, {}, { pay: 'self' }); return b.asks.at(-1)?.offers.includes('Opp') ?? 'not asked'; }, on: false, off: true, but: { 'its player left': { na: 'nobody there' } } },
  { kind: 'multiply_damage', cards: [ZAPPED], effects: [{ kind: 'multiply_damage', who: 'each_opponent', factor: 2, duration: 'end_of_turn' }], see: (b) => { spark(b, 2, 'You'); return b.life(0); }, on: 38, off: 39 },
  { kind: 'extra_land', more: [{ hand: ['Ground', 'Ground'] }, {}, {}], cards: [GROUND], effects: [{ kind: 'extra_land', who: 'each_player', amount: 1, duration: 'end_of_turn' }], see: (b) => { let n = 0; for (let i = 0; i < 2; i++) { b.prio(0); const id = b.t.players[0].zones.hand[0]; if (id && b.tries(() => b.land(id, 0))) n++; } return n; }, on: 2, off: 1 },
  { kind: 'extra_turn', effects: [{ kind: 'extra_turn', who: 'you' }], see: turns, on: '1,1,2', off: '1,2,0', but: { 'its player left': '2,0,2', 'four players': '1,1,2' } },
  { kind: 'reflexive', effects: [{ kind: 'reflexive', effects: [gain(1)] }], see: (b) => { b.settle(); return b.life(1); }, on: 41, off: 40 },
  { kind: 'win_game', effects: [{ kind: 'win_game', who: 'you' }], see: (b) => b.lost(0), on: true, off: false },
  { kind: 'choose_one', effects: [{ kind: 'choose_one', who: 'you', options: [[gain(1)], [gain(2)]] }], hands: (b) => b.modes(1, 1), see: (b) => b.life(1), on: 42, off: 40 },
  { kind: 'choose_modes', effects: [{ kind: 'choose_modes', min: 1, max: 1, modes: [[gain(1)], [gain(2)]] }], first: (b) => b.modes(1, 1), see: (b) => b.life(1), on: 42, off: 40 },
  { kind: 'skip', effects: [{ kind: 'skip', who: 'you', step: 'draw', next: true }], see: (b) => { const n = b.handSize(1); b.turnOf(1); return b.handSize(1) - n; }, on: 0, off: 1, but: { 'its player left': { na: 'no turn of theirs' } } },
  { kind: 'emblem', cards: [CUB], more: [{}, { battlefield: ['Cub'] }, { battlefield: ['Cub'] }], effects: [{ kind: 'emblem', who: 'you', abilities: [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['Creature'], controller: 'you', subtypes: ['Cub'] }, power: 1, toughness: 1, layer: '7c' } }] }], see: (b) => (b.lost(1) ? '4/4' : b.pt('Cub', 1)) + b.pt('Cub', 2), on: '5/54/4', off: '4/44/4' },
  { kind: 'repeat', effects: [{ kind: 'repeat', times: 3, effects: [gain(1)] }], see: (b) => b.life(1), on: 43, off: 40 },
  { kind: 'rule', effects: [{ kind: 'rule', rule: { kind: 'cant', who: 'each_opponent', action: 'gain_life' }, duration: 'end_of_turn' }], see: (b) => { b.does(0, [gain(1)]); return b.life(0); }, on: 40, off: 41 },
  { kind: 'choose', effects: [{ kind: 'choose', who: 'you', choice: 'object', what: { quantifier: 'a', types: ['Creature'], subtypes: ['Cub'] } }, { kind: 'destroy', what: { quantifier: 'chosen_this_way' } }], cards: [CUB], more: [{ battlefield: ['Cub'] }, {}, { battlefield: ['Cub'] }], hands: (b) => b.choose(1, b.one('Cub', 2)), see: (b) => `${b.count('Cub', 0)}${b.count('Cub', 2)}`, on: '10', off: '11' },
  { kind: 'pay', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'pay_life', amount: 2 }] }], hands: (b) => b.yes(1), see: (b) => b.life(1), on: 38, off: 40 },
  { kind: 'enter_tapped', effects: [{ kind: 'enter_tapped', what: { quantifier: 'each', types: ['Creature'], controller: 'any' }, duration: 'end_of_turn' }], see: (b) => { b.does(0, [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Imp', types: ['Creature'], subtypes: ['Imp'], power: '1', toughness: '1', colors: ['red'] } }]); return b.tapped('Imp', 0); }, on: true, off: false },
  { kind: 'exile_not_graveyard', cards: [CUB], more: [{}, {}, { battlefield: ['Cub'] }], effects: [{ kind: 'exile_not_graveyard', what: { quantifier: 'a', noun: 'card', owner: 'any' }, duration: 'end_of_turn' }], see: (b) => { b.does(0, [{ kind: 'destroy', what: { quantifier: 'target', noun: 'permanent' } }], b.one('Cub', 2)); return String(b.where('Cub')); }, on: 'Cara exile', off: 'Cara graveyard' },
  { kind: 'counter_spell', cards: [ZAPPED], first: (b) => { b.give('Spark', 0); b.choose(0, 'Cara'); b.prio(0); b.put('Spark', 0, {}, { pay: 'self' }); b.choose(1, 'Spark'); }, effects: [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }], see: (b) => { b.settle(); return b.life(2); }, on: 40, off: 39 },
  { kind: 'copy_spell', cards: [ZAPPED], first: (b) => { b.give('Spark', 0); b.choose(0, 'Cara'); b.prio(0); b.put('Spark', 0, {}, { pay: 'self' }); b.choose(1, 'Spark'); }, effects: [{ kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell' }, newTargets: true }], hands: (b) => { b.yes(1); b.choose(1, 'You'); }, see: (b) => { b.settle(); return `${b.life(0)}/${b.life(2)}`; }, on: '39/39', off: '40/39' },
  { kind: 'change_targets', cards: [ZAPPED], first: (b) => { b.give('Spark', 0); b.choose(0, 'Cara'); b.prio(0); b.put('Spark', 0, {}, { pay: 'self' }); b.choose(1, 'Spark'); }, effects: [{ kind: 'change_targets', what: { quantifier: 'target', noun: 'spell' } }], hands: (b) => { b.yes(1); b.choose(1, 'You'); }, see: (b) => { b.settle(); return `${b.life(0)}/${b.life(2)}`; }, on: '39/40', off: '40/39' },
];

/** What a spell on the stack can be, and what is done to it. */
export const SPELL_STATES = ['cast from hand', 'a copy', 'cast from a graveyard', "somebody else's card", 'gone before', 'its player left'] as const;
export const SPELL_DEEDS = [
  { kind: 'counter_spell', to: 'graveyard', effects: (w: object) => [{ kind: 'counter_spell', what: w }] },
  { kind: 'exile', to: 'exile', effects: (w: object) => [{ kind: 'exile', what: w }] },
  { kind: 'bounce', to: 'hand', effects: (w: object) => [{ kind: 'bounce', what: w, to: 'hand' }] },
  { kind: 'copy_spell', to: null, effects: (w: object) => [{ kind: 'copy_spell', what: w }] },
];
/** A card in a graveyard: whose, and what happened to it meanwhile. */
export const YARD_STATES = ["your own", "an opponent's", 'two faces', 'left and came back', 'its owner left', 'four players'] as const;
export const YARD_DEEDS = [
  { kind: 'return_from_graveyard', as: 'to its owner’s hand', effects: (w: object) => [{ kind: 'return_from_graveyard', what: w, to: 'hand' }], at: 'hand' },
  { kind: 'return_from_graveyard', as: 'under your control', effects: (w: object) => [{ kind: 'return_from_graveyard', what: w, to: 'battlefield', underControlOf: 'you' }], at: 'battlefield' },
  { kind: 'exile', effects: (w: object) => [{ kind: 'exile', what: w }], at: 'exile' },
  { kind: 'move', as: 'to the bottom of the library', effects: (w: object) => [{ kind: 'move', what: w, to: 'library', position: 'bottom' }], at: 'library' },
  { kind: 'cast_free', effects: (w: object) => [{ kind: 'cast_free', who: 'you', what: w, mode: 'cast' }], at: 'battlefield' },
];
export const RELIC = card('Relic', 'Creature — Relic', { power: '2', toughness: '5', manaCost: '{2}{W}', manaValue: 3, colors: ['W'] });

/** Kinds of effect of the schema without a row of their own, and why. */
export const EFFECTS_NOT_HERE: Record<string, string> = {
  must_attack_each_other: 'one card: the census plays it', join_attack: 'one card: the census plays it', sacrifice_rest: 'three cards: the census plays them; who chooses is the row "may"',
  trade_for_card: 'one card: the census plays it', reselect_attack_target: 'no card has it', trade_blocks: 'one card, in combat: __tests__/unit/rules/newDeckFaults.test.ts', search_player: 'one card: the census plays it',
  look_at: 'changes nothing: who sees what is tested in visibility tests', reveal: 'changes nothing: who sees what is tested in visibility tests',
  extra_combat: 'needs a combat: scenes S-DM', remove_from_combat: 'needs a combat: scenes S-DM', end_combat: 'needs a combat: scenes S-DM',
  cast_now: 'the row cast_free, with its costs paid: the census plays its two cards', target: 'only names a target for what follows, which has its own row', for_each: 'around the rows "may" for each player',
  piles: 'one card: the census plays it', level_up: 'Classes, their own layout: the census', random_counter: 'one card: the census plays it', next_spell: 'one card: the census plays it',
  turn_face_up: 'the row turn_face_down and the trigger row turned_face_up', unparsed: 'words left to the players',
};
