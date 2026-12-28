/**
 * Keyword abilities spelled out (702): nearly every keyword IS a triggered, activated or static
 * ability with a fixed meaning ("Cycling {2}" means "{2}, Discard this card: Draw a card", 702.29a).
 * Records and the reader keep a keyword as `{ kind: 'keyword', name, param }`; when the catalog is
 * built each one listed here gets its real abilities appended to the face, after the abilities the
 * card already has (so their numbers don't move). The keyword entry stays, for "has cycling" checks.
 *
 * Also here, because they belong to the same keywords:
 *   - `keywordAbilityAction`: what the few keyword triggers that need more than the effect
 *     vocabulary do as they resolve (myriad's attacking token copies, champion, cumulative upkeep…);
 *   - `grantedKeywordAbilities`: the same abilities for keywords a permanent was GIVEN
 *     ("creatures you control have exalted"), for the trigger detector;
 *   - small readers for keywords that are rules rather than abilities (toxic N, hexproof from,
 *     split second).
 *
 * Keywords that are only deck-building rules (partner, companion, "choose a background") or are
 * handled where they act (flying in combat, flash in timing, flashback in altCosts) are not listed.
 */
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { Ability, CardBehaviour, Condition, Cost, Effect, ObjectSpec, TokenSpec } from '../behaviour/types';
import type { Answer, KeywordHelpers, Question } from '../stack/resolve';
import type { OverlayEvent } from '../state/overlay';
import { liveStatics, choiceAllows, covers, withGrantedAbilities } from './statics';
import type { Listener } from '../stack/triggers';
import { charsFor, computeChars, printedKeywords } from './characteristics';
import { defIdOf, fitsObject, objInfo, rememberTable, type ObjInfo } from './objects';
import { countersBarred, ruleSource } from './restrictions';
import type { BehaviourOf, EngineView } from './run';
import { customTokenDef } from '@/game/actions';
import { publicName } from '@/game/faceDown';
import { askKey, kindOf, word } from '../stack/ask';
import { castPart, defManaValue, partInfo, type SpellPart } from './halves';
import { oncePerMoment } from './viewCache';

export type KeywordAbility = Extract<Ability, { kind: 'keyword' }>;

/** What an expansion may need to know about the face the keyword is printed on. */
export interface KeywordFace {
  name: string;
  typeLine: string;
  manaCost?: string | null;
  manaValue?: number | null;
}

type Expand = (k: KeywordAbility, face: KeywordFace) => Ability[];

const MANA = /^(\{[^}]+\})+$/;
const THIS: ObjectSpec = { quantifier: 'this' };
const THAT: ObjectSpec = { quantifier: 'that' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "2" → 2 (annihilator 2, afterlife 1); null when the number is X or missing. */
const numberOf = (k: KeywordAbility): number | null => (k.param && /^\d+$/.test(k.param.trim()) ? Number(k.param.trim()) : null);

/**
 * A keyword's cost: mana ("{2}"), the record's own `cost`, or the few worded costs that are plain
 * ("Pay 2 life"). Null when it is in words the engine can't pay exactly: the keyword then stays as it was.
 */
export function keywordCost(k: KeywordAbility): Cost[] | null {
  if (k.cost?.length) return k.cost.some((c) => c.kind === 'unparsed') ? null : k.cost;
  const p = (k.param ?? '').trim().replace(/\.$/, '');
  if (MANA.test(p)) return [{ kind: 'mana', mana: p }];
  const life = p.match(/^pay (\d+) life$/i);
  if (life) return [{ kind: 'pay_life', amount: Number(life[1]) }];
  return null;
}

const activated = (keyword: string, costs: Cost[], effects: Effect[], extra: Partial<Extract<Ability, { kind: 'activated' }>> = {}): Ability =>
  ({ kind: 'activated', costs, effects, isManaAbility: false, keyword, ...extra });
const triggered = (event: Extract<Ability, { kind: 'triggered' }>['event'], effects: Effect[], extra: Partial<Extract<Ability, { kind: 'triggered' }>> = {}): Ability =>
  ({ kind: 'triggered', event, effects, ...extra });
const action = (name: string, rule: string, param?: string): Effect => ({ kind: 'keyword_action', name, rule, ...(param !== undefined ? { param } : {}) });
const DISCARD_THIS: Cost = { kind: 'discard', amount: 1, what: THIS };
const greater = (stat: 'power' | 'toughness'): Condition => ({ kind: 'compare', left: { stat, of: THAT }, op: '>', right: { stat, of: THIS } });

/**
 * 702.62a: a suspended card's two triggers, from exile: "at the beginning of your upkeep, remove a time counter from it" and
 * "when the last one is removed, you may cast it without paying its mana cost". The same for a card that has suspend and
 * for one an effect gave it (`chosen.suspend`, which leaving exile clears).
 */
const whileSuspended = (): Ability[] => {
  const inExile: ObjectSpec = { quantifier: 'this', zone: 'exile' };
  return [
    triggered({ on: 'step', step: 'upkeep', whose: 'your' }, [{ kind: 'remove_counters', what: inExile, counter: 'time', amount: 1 }], { zone: 'exile', condition: { kind: 'compare', left: { counters: 'time', on: THIS }, op: '>=', right: 1 } }),
    triggered({ on: 'last_counter_removed', counter: 'time', what: THIS }, [{ kind: 'cast_free', who: 'you', what: inExile, optional: true, alt: 'suspend' }], { zone: 'exile' }),
  ];
};

const BASIC_LAND_TYPES = new Set(['plains', 'island', 'swamp', 'mountain', 'forest']);

/** 702.29e: what "[type]cycling" searches for ("basic landcycling", "forestcycling", "wizardcycling"). */
export function typecyclingSpec(name: string): ObjectSpec | null {
  const type = name.toLowerCase().replace(/cycling$/, '').trim();
  if (!type || type === 'type' || type === 'affinity') return null;
  if (type === 'basic land') return { quantifier: 'a', noun: 'card', types: ['land'], supertypes: ['basic'] };
  if (type === 'land') return { quantifier: 'a', noun: 'card', types: ['land'] };
  if (BASIC_LAND_TYPES.has(type) || /^[a-z]+$/.test(type)) return { quantifier: 'a', noun: 'card', subtypes: [cap(type)] };
  return null;
}

/** Tokens the rules name (702.135a afterlife, 702.123a fabricate). */
const SPIRIT: TokenSpec = { name: 'Spirit', power: '1', toughness: '1', colors: ['white', 'black'], types: ['creature', 'Spirit'], keywords: ['flying'] };
const SERVO: TokenSpec = { name: 'Servo', power: '1', toughness: '1', colors: [], types: ['artifact', 'creature', 'Servo'] };

const cycling: Expand = (k) => {
  const cost = keywordCost(k);
  if (!cost) return [];
  // 702.29a: "[Cost], Discard this card: Draw a card", from the hand only.
  return [activated('cycling', [...cost, DISCARD_THIS], [{ kind: 'draw', who: 'you', amount: 1 }], { zone: 'hand' })];
};

const typecycling: Expand = (k) => {
  const cost = keywordCost(k);
  const what = typecyclingSpec(k.name);
  if (!cost || !what) return [];
  // 702.29e: "[Cost], Discard this card: Search your library for a [type] card, reveal it, put it into your hand. Then shuffle."
  return [activated(k.name.toLowerCase(), [...cost, DISCARD_THIS], [{ kind: 'search_library', who: 'you', what, to: 'hand', reveal: true, shuffle: true }], { zone: 'hand' })];
};

/** A leaves-play return with a counter (702.93a undying, 702.79a persist). */
const comesBack = (counter: '+1/+1' | '-1/-1'): Expand => () => [
  triggered({ on: 'dies', what: { quantifier: 'this', lacksCounter: counter } },
    [{ kind: 'move', what: THIS, from: 'graveyard', to: 'battlefield', withCounters: { counter, amount: 1 } }]),
];

/** Keyword name (lower case) → the abilities it stands for. */
export const KEYWORD_ABILITIES: Record<string, Expand> = {
  cycling,
  // 702.83a: "Whenever a creature you control attacks alone, that creature gets +1/+1 until end of turn."
  exalted: () => [triggered({ on: 'attacks', what: { quantifier: 'a', types: ['creature'], controller: 'you' }, how: 'alone' },
    [{ kind: 'pump', what: THAT, power: 1, toughness: 1, duration: 'end_of_turn' }])],
  // 702.108a: "Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn."
  prowess: () => [triggered({ on: 'cast', who: 'you', what: { quantifier: 'a', notTypes: ['creature'] } },
    [{ kind: 'pump', what: THIS, power: 1, toughness: 1, duration: 'end_of_turn' }])],
  // 702.100a: "Whenever a creature you control enters, if that creature's power is greater than this
  // creature's power and/or that creature's toughness is greater than this creature's toughness, put a
  // +1/+1 counter on this creature." (An intervening "if": checked again as it resolves, 603.4.)
  evolve: () => [triggered({ on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } },
    [{ kind: 'add_counters', what: THIS, counter: '+1/+1', amount: 1 }], { condition: { kind: 'or', of: [greater('power'), greater('toughness')] } })],
  // 702.189a: "Whenever this creature attacks, add N {R}. Until end of combat, you don't lose this mana as
  // steps and phases end." (702.189b: the player has then firebended.) N may be worked out ("firebending X,
  // where X is its power"): the record gives it as the keyword's `amount`.
  firebending: (k) => {
    const n = k.amount ?? numberOf(k);
    return n === null ? [] : [triggered({ on: 'attacks', what: THIS }, [{ kind: 'add_mana', produces: ['{R}'], amount: n, persists: 'this_combat' }, action('firebend', '702.189')])];
  },
  undying: comesBack('+1/+1'),
  persist: comesBack('-1/-1'),
  // 702.135a: "When this permanent is put into a graveyard from the battlefield, create N 1/1 white and
  // black Spirit creature tokens with flying."
  afterlife: (k) => {
    const n = numberOf(k);
    return n === null ? [] : [triggered({ on: 'dies', what: THIS }, [{ kind: 'create_token', who: 'you', amount: n, token: SPIRIT }])];
  },
  // 702.86a: "Whenever this creature attacks, defending player sacrifices N permanents."
  annihilator: (k) => {
    const n = numberOf(k);
    return n === null ? [] : [triggered({ on: 'attacks', what: THIS }, [{ kind: 'sacrifice', who: 'defending_player', what: { quantifier: 'a', count: n, noun: 'permanent' } }])];
  },
  // 702.91a: "Whenever this creature attacks, each other attacking creature gets +1/+0 until end of turn."
  'battle cry': () => [triggered({ on: 'attacks', what: THIS },
    [{ kind: 'pump', what: { quantifier: 'another_each', types: ['creature'], is: ['attacking'] }, power: 1, toughness: 0, duration: 'end_of_turn' }])],
  // 702.134a: "Whenever this creature attacks, put a +1/+1 counter on target attacking creature with power
  // less than this creature's power."
  mentor: () => [triggered({ on: 'attacks', what: THIS },
    [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'], is: ['attacking'], stat: { stat: 'power', op: '<', value: { stat: 'power', of: THIS } } }, counter: '+1/+1', amount: 1 }])],
  // 702.149a: "Whenever this creature and at least one other creature with power greater than this
  // creature's power attack, put a +1/+1 counter on this creature."
  training: () => [triggered({ on: 'attacks', what: THIS }, [{ kind: 'add_counters', what: THIS, counter: '+1/+1', amount: 1 }],
    { condition: { kind: 'controls', who: 'you', what: { quantifier: 'another', types: ['creature'], is: ['attacking'], stat: { stat: 'power', op: '>', value: { stat: 'power', of: THIS } } } } })],
  // 702.45a: "Whenever this creature blocks or becomes blocked, it gets +N/+N until end of turn."
  bushido: (k) => {
    const n = numberOf(k);
    return n === null ? [] : [triggered({ on: 'any_of', events: [{ on: 'blocks', what: THIS }, { on: 'becomes_blocked', what: THIS }] },
      [{ kind: 'pump', what: THIS, power: n, toughness: n, duration: 'end_of_turn' }])];
  },
  // 702.112a: renown N. "When this creature deals combat damage to a player, if it isn't renowned, put N +1/+1
  // counters on it and it becomes renowned." (An intervening "if": checked again as it resolves, 603.4; a second
  // instance does nothing once the first has resolved, 702.112c.)
  renown: (k) => {
    const n = numberOf(k);
    return n === null ? [] : [triggered({ on: 'deals_combat_damage_to_player', what: THIS }, [action('renown', '702.112', String(n))], { condition: { kind: 'not', of: { kind: 'renowned' } } })];
  },
  // 702.130a: afflict N. When it becomes blocked, the defending player loses N life.
  afflict: (k) => {
    const n = numberOf(k);
    return n === null ? [] : [triggered({ on: 'becomes_blocked', what: THIS }, [{ kind: 'lose_life', who: 'defending_player', amount: n }])];
  },
  // 702.121a: melee. When it attacks, +1/+1 until end of turn for each opponent its controller attacked
  // with a creature this combat (players only; counted as the trigger resolves).
  melee: () => [triggered({ on: 'attacks', what: THIS },
    [{ kind: 'pump', what: THIS, power: { ref: 'opponents_attacked_this_combat' }, toughness: { ref: 'opponents_attacked_this_combat' }, duration: 'end_of_turn' }])],
  // 702.147a: decayed. It can't block (rules/engine/combat.ts); when it attacks, it is sacrificed at end of combat.
  decayed: () => [triggered({ on: 'attacks', what: THIS },
    [{ kind: 'delayed', event: { on: 'step', step: 'end_combat', whose: 'next' }, effects: [{ kind: 'sacrifice', who: 'you', what: THIS }] }])],
  // 702.124j: "partner with [name]". When it enters, target player may search their library for the
  // named card, reveal it and put it into their hand, then shuffle. (They are asked first: who declines neither looks nor shuffles.)
  'partner with': (k) => (k.param ? [triggered({ on: 'enters', what: THIS },
    [{ kind: 'may', who: 'target_player', effects: [{ kind: 'search_library', who: 'target_player', what: { quantifier: 'a', noun: 'card', named: [k.param] }, to: 'hand', reveal: true, optional: true, shuffle: true }] }])] : []),
  // 702.123a: "When this permanent enters, you may put N +1/+1 counters on it. If you don't, create N
  // 1/1 colorless Servo artifact creature tokens."
  fabricate: (k) => {
    const n = numberOf(k);
    return n === null ? [] : [triggered({ on: 'enters', what: THIS }, [action('fabricate', '702.123', String(n))])];
  },
  // 702.92a: living weapon. When this Equipment enters, create a 0/0 black Phyrexian Germ creature token, then attach it to that token.
  'living weapon': () => [triggered({ on: 'enters', what: THIS }, [action('living weapon', '702.92')])],
  // 702.105a: "Whenever this creature attacks the player with the most life or tied for most life, put a
  // +1/+1 counter on this creature." (Checked when it attacks; the engine checks it again as it resolves.)
  dethrone: () => [triggered({ on: 'attacks', what: THIS, target: 'player' }, [{ kind: 'add_counters', what: THIS, counter: '+1/+1', amount: 1 }],
    { condition: { kind: 'compare', left: { ref: 'life_total', of: 'that_player' }, op: '>=', right: { ref: 'greatest_life_total' } } })],
  // 702.116a: myriad (token copies attacking each other opponent, exiled at end of combat).
  myriad: () => [triggered({ on: 'attacks', what: THIS }, [action('myriad', '702.116')])],
  // 702.122a: "Tap any number of other untapped creatures you control with total power N or greater: This
  // permanent becomes an artifact creature until end of turn."
  crew: (k) => {
    const n = numberOf(k);
    return n === null ? [] : [activated('crew', [{ kind: 'keyword', name: 'crew', param: String(n) }], [{ kind: 'becomes', what: THIS, addTypes: ['artifact', 'creature'], duration: 'end_of_turn' }])];
  },
  // 702.171a: "Tap any number of other untapped creatures you control with total power N or greater: This
  // permanent becomes saddled until end of turn. Activate only as a sorcery."
  saddle: (k) => {
    const n = numberOf(k);
    return n === null ? [] : [activated('saddle', [{ kind: 'keyword', name: 'saddle', param: String(n) }], [action('saddle', '702.171')], { timing: 'sorcery' })];
  },
  // 702.184a: "Tap another untapped creature you control: Put a number of charge counters on this permanent
  // equal to the tapped creature's power. Activate only as a sorcery." (The tapped creature is "that creature".)
  station: () => [activated('station', [{ kind: 'keyword', name: 'station' }], [{ kind: 'add_counters', what: THIS, counter: 'charge', amount: { stat: 'power', of: THAT } }], { timing: 'sorcery' })],
  // 702.53a: "[Cost], Discard this card: Search your library for a card with the same mana value as the
  // discarded card, reveal that card, and put it into your hand. Then shuffle. Activate only as a sorcery."
  transmute: (k, face) => {
    const cost = keywordCost(k);
    if (!cost || typeof face.manaValue !== 'number') return [];
    return [activated('transmute', [...cost, DISCARD_THIS],
      [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', stat: { stat: 'mana_value', op: '==', value: face.manaValue } }, to: 'hand', reveal: true, shuffle: true }],
      { zone: 'hand', timing: 'sorcery' })];
  },
  // 702.72a: "When this permanent enters, sacrifice it unless you exile another [object] you control" and
  // "When this permanent leaves the battlefield, return the exiled card to the battlefield under its owner's control."
  champion: (k) => (k.param ? [triggered({ on: 'enters', what: THIS }, [action('champion', '702.72', k.param)])] : []),
  // 702.24a: "At the beginning of your upkeep, if this permanent is on the battlefield, put an age counter on
  // this permanent. Then you may pay [cost] for each age counter on it. If you don't, sacrifice it."
  // (The age counter doesn't depend on the cost: a cost that isn't a payment, "add {R}", triggers all the same.)
  'cumulative upkeep': (k) => [triggered({ on: 'step', step: 'upkeep', whose: 'your' }, [action('cumulative upkeep', '702.24', k.param ?? (k.cost ?? []).map((c) => (c.kind === 'unparsed' ? c.text : c.kind === 'mana' ? c.mana : c.kind.replace(/_/g, ' '))).join(', '))])],
  // 702.30a: "At the beginning of your upkeep, if this permanent came under your control since the beginning of your last upkeep, sacrifice it unless you pay [cost]."
  echo: (k) => {
    const cost = keywordCost(k);
    return cost ? [triggered({ on: 'step', step: 'upkeep', whose: 'your' }, [{ kind: 'unless_pays', who: 'you', costs: cost, effects: [{ kind: 'sacrifice', who: 'you', what: THIS }] } as Effect], { condition: { kind: 'new_since_last_upkeep' } })] : [];
  },
  // 702.151a: "[Cost]: Attach this permanent to another target creature you control. Activate only as a
  // sorcery" and "[Cost]: Unattach this permanent. Activate only if this permanent is attached to a creature
  // and only as a sorcery." 702.151b: while attached that way it isn't a creature.
  reconfigure: (k) => {
    const cost = keywordCost(k);
    if (!cost) return [];
    return [
      activated('reconfigure', cost, [{ kind: 'attach', what: THIS, to: { quantifier: 'another_target', types: ['creature'], controller: 'you' } }], { timing: 'sorcery' }),
      activated('reconfigure', cost, [action('unattach', '702.151')], { timing: 'sorcery', restriction: { kind: 'attached' } }),
      { kind: 'static', effect: { kind: 'animate', what: THIS, removeTypes: ['creature'], layer: '4' }, condition: { kind: 'attached' } },
    ];
  },
  // 702.129a / 702.128a: "[Cost], Exile this card from your graveyard: Create a token that's a copy of this
  // card, except it's black, it's 4/4, it has no mana cost, and it's a Zombie in addition to its other types.
  // Activate only as a sorcery." (Embalm: white, its own size.)
  eternalize: (k) => graveyardCopy(k, 'eternalize', { addSubtypes: ['Zombie'], power: 4, toughness: 4 }, 'black'),
  embalm: (k) => graveyardCopy(k, 'embalm', { addSubtypes: ['Zombie'] }, 'white'),
  // 702.176a: impending. "As long as this permanent's impending cost was paid and it has a time counter on
  // it, it's not a creature" and "At the beginning of your end step, if this permanent's impending cost was
  // paid and it has a time counter on it, remove a time counter from it." (Time counters come only from
  // paying the impending cost here: rules/engine/live.ts puts them on as it enters.)
  impending: () => {
    const timed: Condition = { kind: 'compare', left: { counters: 'time', on: THIS }, op: '>', right: 0 };
    return [
      { kind: 'static', effect: { kind: 'animate', what: THIS, removeTypes: ['creature'], layer: '4' }, condition: timed },
      triggered({ on: 'step', step: 'end', whose: 'your' }, [action('impending', '702.176')], { condition: timed }),
    ];
  },
  // 702.35a: madness. Discarded, it is exiled instead (rules/engine/replace.ts); its owner may then cast it for its madness cost, else it goes to the graveyard.
  madness: (k) => {
    const cost = keywordCost(k);
    return cost ? [triggered({ on: 'discards', who: 'you', what: THIS }, [action('madness', '702.35', k.param ?? '')], { zone: 'exile' })] : [];
  },
  // 702.94a: miracle. The reveal, as it is drawn, is the live table's question (rules/engine/live.ts `miracles`); this is
  // the triggered ability it sets off (603.11), from the hand.
  miracle: (k) => {
    const cost = keywordCost(k);
    return cost?.length && cost.every((c) => c.kind === 'mana') ? [triggered({ on: 'keyword_action', name: 'miracle', who: 'you', what: THIS }, [action('miracle', '702.94', cost.map((c) => (c.kind === 'mana' ? c.mana : '')).join(''))], { zone: 'hand' })] : [];
  },
  // 702.143a: "During your turn, you may pay {2} and exile this card from your hand face down" (a special
  // action, no stack: rules/engine/live.ts). Cast on a later turn for its foretell cost (rules/engine/altCosts.ts).
  foretell: (k) => (keywordCost(k) ? [activated('foretell', [{ kind: 'mana', mana: '{2}' }], [], { zone: 'hand' })] : []),
  // 702.62a: "Suspend N—[cost]": from the hand, a special action (no stack: rules/engine/live.ts) that pays [cost] and
  // exiles it with N time counters; "at the beginning of your upkeep, if this card is suspended, remove a time counter
  // from it"; "when the last time counter is removed from this card, if it's exiled, you may play it without paying
  // its mana cost" (a creature cast this way has haste while you control it).
  suspend: (k) => {
    const m = (k.param ?? '').trim().replace(/\.? X can't be 0\.?$/i, '').replace(/\.$/, '').match(/^(\d+|X)\s*[—–-]\s*((?:\{[^}]+\})+)$/);
    if (!m) return [];
    return [
      activated('suspend', [{ kind: 'mana', mana: m[2] }], [{ kind: 'add_counters', what: THIS, counter: 'time', amount: m[1] === 'X' ? 'X' : Number(m[1]) }], { zone: 'hand' }),
      ...whileSuspended(),
    ];
  },
  // 702.170a: "Plot [cost]": from the hand, any time you have priority in your main phase with an empty stack, a special
  // action (no stack: rules/engine/live.ts) that pays [cost] and exiles it face up; it becomes plotted (cast free on a later turn, 702.170d).
  plot: (k) => {
    const cost = keywordCost(k);
    return cost && cost.every((c) => c.kind === 'mana') ? [activated('plot', cost, [], { zone: 'hand', timing: 'sorcery' })] : [];
  },
  // 702.49d: commander ninjutsu works from the hand or the command zone (no commander tax: it isn't cast).
  'commander ninjutsu': (k) => {
    const cost = keywordCost(k);
    return cost ? [activated('ninjutsu', cost, [], { zone: 'hand' }), activated('ninjutsu', cost, [], { zone: 'command' })] : [];
  },
  // 702.107a: "[Cost], {T}: Put a +1/+1 counter on this creature. Activate only as a sorcery."
  outlast: (k) => {
    const cost = keywordCost(k);
    return cost ? [activated('outlast', [...cost, { kind: 'tap' }], [{ kind: 'add_counters', what: THIS, counter: '+1/+1', amount: 1 }], { timing: 'sorcery' })] : [];
  },
  // 702.84a: "[Cost]: Return this card from your graveyard to the battlefield. It gains haste. Exile it at
  // the beginning of the next end step. If it would leave the battlefield, exile it instead of putting it
  // anywhere else. Activate only as a sorcery."
  unearth: (k) => {
    const cost = keywordCost(k);
    return cost ? [activated('unearth', cost, [action('unearth', '702.84')], { zone: 'graveyard', timing: 'sorcery' })] : [];
  },
};

function graveyardCopy(k: KeywordAbility, name: string, exceptions: NonNullable<TokenSpec['exceptions']>, colour: string): Ability[] {
  const cost = keywordCost(k);
  if (!cost) return [];
  return [activated(name, [...cost, { kind: 'exile', what: THIS }],
    [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: THIS, exceptions: { ...exceptions, colors: [colour], noManaCost: true } } }],
    { zone: 'graveyard', timing: 'sorcery' })];
}

for (const name of ['typecycling', 'landcycling', 'basic landcycling', 'plainscycling', 'islandcycling', 'swampcycling', 'mountaincycling', 'forestcycling', 'wizardcycling', 'slivercycling', 'halflingcycling']) {
  KEYWORD_ABILITIES[name] = typecycling;
}

/** The abilities one keyword stands for (none when it isn't spelled out here, or its number or cost is in words). */
export function keywordAbilities(k: KeywordAbility, face: KeywordFace): Ability[] {
  const name = k.name.toLowerCase();
  const fn = KEYWORD_ABILITIES[name] ?? (/cycling$/.test(name) && name !== 'cycling' ? typecycling : undefined);
  return fn ? fn(k, face) : [];
}

/**
 * A face's abilities with every keyword's own abilities appended (in the order the keywords are
 * printed), and the few readings that only make sense with the keyword in view fixed:
 * "when you cycle this card" triggers from the graveyard (702.29c).
 */
export function expandFace(abilities: Ability[], face: KeywordFace): Ability[] {
  let changed = false;
  const fixed = abilities.map((a) => {
    // 702.29c: "When you cycle this card" triggers from wherever the card went (the graveyard).
    // (A record that marks it "from hand", where the card was cycled from, means the same: left as 'hand' it never triggered.)
    if (a.kind === 'triggered' && a.event.on === 'cycles' && a.event.what?.quantifier === 'this' && (a.zone === undefined || a.zone === 'hand')) { changed = true; return { ...a, zone: 'graveyard' as const }; }
    return a;
  });
  const extra = abilities.flatMap((a, i) => (a.kind !== 'keyword' ? [] : a.name.toLowerCase() === 'backup' ? backup(a, abilities.slice(i + 1)) : keywordAbilities(a, face)));
  return extra.length || changed ? [...fixed, ...extra] : abilities;
}

/**
 * 702.165a: "Backup N" means "When this creature enters, put N +1/+1 counters on target creature. If that's another
 * creature, it also gains the non-backup abilities of this creature printed below this one until end of turn."
 * `below`: the abilities printed after it (702.165c: only printed ones; 702.165d: fixed as it triggers).
 */
function backup(k: KeywordAbility, below: Ability[]): Ability[] {
  const n = numberOf(k);
  if (n === null) return [];
  const printed = below.filter((a) => !(a.kind === 'keyword' && a.name.toLowerCase() === 'backup'));
  const keywords = printed.flatMap((a) => (a.kind === 'keyword' ? [`${a.name.toLowerCase()}${a.param ? ` ${a.param}` : ''}`] : []));
  const others = printed.filter((a) => a.kind !== 'keyword');
  const effects: Effect[] = [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: n }];
  if (keywords.length || others.length) effects.push({ kind: 'grant', what: { quantifier: 'that', notThis: true }, keywords, ...(others.length ? { abilities: others } : {}), duration: 'end_of_turn' });
  return [triggered({ on: 'enters', what: THIS }, effects)];
}

/**
 * The abilities of keywords a permanent has now but not in print (granted by a static ability, an
 * effect or a counter: "creatures you control have exalted"): the same expansions, for the trigger
 * detector and the card menu. `has`: its keywords now; `printed`: the ones its own face lists.
 */
export function grantedKeywordAbilities(has: string[], printed: string[], face: KeywordFace, /** The printed keywords with their number or cost ("crew 3"). */ printedFull?: string[]): Ability[] {
  const own = new Set(printed.map((k) => k.toLowerCase()));
  const out: Ability[] = [];
  for (const raw of has) {
    const full = raw.toLowerCase();
    if (own.has(full)) continue;
    // 702.6a: a given equip ("Equipment you control have equip {1}") is an ability of its own beside any printed one (113.2c).
    const eq = full.match(/^equip ((?:\{[^}]+\})+)$/);
    if (eq) { out.push(activated('equip', [{ kind: 'mana', mana: eq[1].toUpperCase() }], [{ kind: 'attach', what: THIS, to: { quantifier: 'target', types: ['creature'], controller: 'you' } }], { timing: 'sorcery' })); continue; }
    // "annihilator 2", "afterlife 1", "toxic 1": the name, then its number or cost.
    const name = Object.keys(KEYWORD_ABILITIES).filter((n) => full === n || full.startsWith(`${n} `)).sort((a, b) => b.length - a.length)[0];
    if (!name) continue;
    const param = full.slice(name.length).trim();
    const made = keywordAbilities({ kind: 'keyword', name, ...(param ? { param } : {}) }, face);
    // 603.2c (702.189a, 702.86b, 702.135b…): a given instance of a triggered keyword it also has in print is a
    // second ability and triggers on its own (given ones carry their number; a printed one is listed bare).
    // 113.2c: the same keyword given with another number or cost is one more ability (crew 1 beside a printed crew 3).
    if (own.has(name) && !(param && made.some((a) => a.kind === 'triggered')) && (!param || !printedFull || printedFull.includes(full))) continue;
    out.push(...made);
  }
  return out;
}

/** What the card menu calls an expanded keyword ability: "Cycling {2}", "Crew 3". */
export function keywordLabel(a: Ability, abilities: Ability[]): string | null {
  if (a.kind !== 'activated' || !a.keyword) return null;
  // (702.6a: an equip cost that isn't only mana is named too: "Equip {2}, pay 2 life".)
  if (a.keyword === 'equip') return `Equip ${a.costs.map((c) => (c.kind === 'mana' ? c.mana : c.kind === 'pay_life' && typeof c.amount === 'number' ? `pay ${c.amount} life` : 'and another cost')).join(', ')}`.trim();
  const k = abilities.find((x): x is KeywordAbility => x.kind === 'keyword' && (x.name.toLowerCase() === a.keyword || x.name.toLowerCase() === `commander ${a.keyword}`));
  // (A crew ability given beside the printed one has its own number: named by its cost.)
  const own = a.keyword === 'crew' || a.keyword === 'saddle' ? a.costs.flatMap((c) => (c.kind === 'keyword' && c.param ? [c.param] : []))[0] : undefined;
  if (own && own !== k?.param) return `${cap(a.keyword)} ${own}: tap creatures with total power ${own} or more`;
  const what = a.keyword === 'crew' || a.keyword === 'saddle' ? `: tap creatures with total power ${k?.param ?? 'N'} or more`
    : a.keyword === 'station' ? ': tap another creature, charge counters equal to its power'
    : a.keyword === 'reconfigure' ? (a.effects[0]?.kind === 'attach' ? ': attach to a creature' : ': unattach')
    : a.keyword === 'suspend' ? ': exile it with its time counters'
    : a.keyword === 'plot' ? ': exile it, cast it free on a later turn'
    : /cycling$/.test(a.keyword) ? ', discard this' : '';
  return `${cap(k?.name.toLowerCase() ?? a.keyword)}${k?.param ? ` ${k.param}` : ''}${what}`;
}

// ─── Keywords that are rules, not abilities ──────────────────────────────────

/** The face of a card that is up, as text (for a printed keyword's number or quality, which the layers don't carry). */
function printedText(table: TableState, iid: string | undefined): string {
  const c = iid ? table.cards[iid] : undefined;
  if (!c || c.faceDown) return '';
  const d = table.defs[defIdOf(c)];
  return d?.faces?.[c.faceIndex]?.oracleText ?? d?.oracleText ?? '';
}

/**
 * 702.164b: a creature's total toxic value: the sum of every "toxic N" it has, printed ("Toxic 2" in
 * its text) or given ("toxic 1" among its keywords now: a token made with it, "gains toxic 1").
 */
export function toxicValue(table: TableState, source: { iid?: string; keywords?: string[] }): number {
  let n = 0;
  const kws = (source.keywords ?? []).map((k) => k.toLowerCase());
  for (const k of kws) { const m = k.match(/^toxic (\d+)$/); if (m) n += Number(m[1]); }
  if (kws.includes('toxic')) for (const m of printedText(table, source.iid).matchAll(/(?:^|[\n,;] ?)toxic (\d+)/gi)) n += Number(m[1]);
  return n;
}

const COLOR_WORDS: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const TYPE_WORDS = ['artifact', 'creature', 'enchantment', 'instant', 'sorcery', 'planeswalker', 'land', 'battle'];

/**
 * 702.11d: is the permanent protected from this spell or ability by a "hexproof from [quality]"? The
 * qualities the engine can judge: colours, monocolored / multicolored, card types, and "activated and
 * triggered abilities" (any ability, not a spell). Any other quality is left to the players (no).
 */
export function hexproofFrom(table: TableState, iid: string, keywords: string[], item: { kind: string; source: { iid: string | null } }, /** What its source, or the spell as it is cast, is now (113.7, 709.3b). */ of: { colors: string[]; typeLine: string } | null): boolean {
  const qualities: string[] = [];
  for (const k of keywords) { const m = k.toLowerCase().match(/^hexproof from (.+)$/); if (m) qualities.push(m[1]); }
  if (keywords.some((k) => k.toLowerCase() === 'hexproof from')) for (const m of printedText(table, iid).matchAll(/hexproof from ([^\n(.]+)/gi)) qualities.push(m[1].toLowerCase().trim());
  if (!qualities.length) return false;
  const colors = new Set(of?.colors ?? []);
  const types = (of?.typeLine ?? '').split(' — ')[0].toLowerCase();
  const ability = item.kind !== 'spell';
  for (const q of qualities) {
    // "activated and triggered abilities": any ability of those kinds (a loyalty ability is activated).
    if (/abilities$/.test(q)) { if (ability && (q === 'abilities' || (/activated/.test(q) && item.kind === 'activated') || (/triggered/.test(q) && item.kind === 'triggered'))) return true; continue; }
    for (const part of q.split(/,? and from |,? and |, from |, /).map((x) => x.replace(/^from /, '').trim()).filter(Boolean)) {
      if (!of) continue;
      if (COLOR_WORDS[part] && colors.has(COLOR_WORDS[part])) return true;
      if (part === 'each color' && colors.size > 0) return true;
      if (part === 'multicolored' && colors.size > 1) return true;
      if (part === 'monocolored' && colors.size === 1) return true;
      const type = TYPE_WORDS.find((t) => part === t || part === `${t}s`);
      if (type && new RegExp(`\\b${type}\\b`).test(types)) return true;
    }
  }
  return false;
}

/**
 * 702.61a: the name of a spell with split second on the stack, if there is one: while it is there,
 * players can't cast spells or activate abilities that aren't mana abilities (special actions and
 * triggers go on as usual, 702.61b).
 */
export function splitSecondOnStack(table: TableState, stack: { items: { kind: string; source: { iid: string | null; name: string }; ability: { face: number; index: number } | null; cast?: { splitSecond?: boolean; half?: 0 | 1 | 'fuse'; face?: number; alt?: string }; copy?: boolean }[] }, behaviourOf: BehaviourOf): string | null {
  for (const it of stack.items) {
    if (it.kind !== 'spell' || !it.source.iid) continue;
    if (it.cast?.splitSecond && !it.copy) return it.source.name; // given as it was cast
    const c = table.cards[it.source.iid];
    if (!c || c.faceDown) continue;
    const b = behaviourOf(defIdOf(c));
    // (A permanent spell has no spell ability to say its face: the part cast does, 712.8c.)
    const face = b?.faces[it.ability?.face ?? castPart(table.defs[defIdOf(c)], it.cast)?.face ?? 0] ?? b?.faces[0];
    if (face?.abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'split second')) return it.source.name;
  }
  return null;
}

/**
 * 702.131b: the players who get the city's blessing now: they control ten or more permanents, one of
 * them with ascend, and don't have it yet. (An instant or sorcery with ascend gives it as it resolves,
 * 702.131a: that part is the spell's own effect, not handled here.)
 */
export function ascended(view: EngineView, behaviourOf: BehaviourOf): SeatId[] {
  const out: SeatId[] = [];
  let chars: ReturnType<typeof charsFor> | null = null;
  for (const p of view.table.players) {
    if (p.lost || view.overlay.cityBlessing?.[String(p.seat)]) continue;
    const mine = view.table.players.flatMap((x) => x.zones.battlefield).filter((iid) => view.table.cards[iid]?.controller === p.seat);
    if (mine.length < 10) continue;
    chars ??= charsFor(view, behaviourOf);
    if (mine.some((iid) => chars!(iid)?.keywords.includes('ascend'))) out.push(p.seat);
  }
  return out;
}

/**
 * 702.82a devour N, 702.82c devour [quality] N: as it enters, its controller may sacrifice any number of
 * creatures (of permanents of that quality); it enters with N +1/+1 counters for each one sacrificed this
 * way. A replacement as it enters: the sacrifices and the counters are part of entering, nothing uses the stack.
 */
function devourEvents(
  iid: string, me: { keywords?: string[]; controller: SeatId },
  ctx: { view: EngineView; choose?: (q: Question) => Answer; notes: string[]; behaviourOf?: BehaviourOf; entering?: string[] },
): TableEvent[] {
  if (!(me.keywords ?? []).includes('devour')) return [];
  const { table } = ctx.view;
  const card = table.cards[iid];
  const name = publicName(table, iid, 'It');
  const printed = (card && ctx.behaviourOf?.(card.copyOf ?? card.defId)?.faces[card.faceIndex]?.abilities) || [];
  const instances = printed.flatMap((a) => (a.kind === 'keyword' && a.name.toLowerCase() === 'devour' ? [(a.param ?? '').trim()] : []));
  const byHand = (param: string) => { ctx.notes.push(`${name}: devour${param ? ` ${param}` : ''} — as it enters you may sacrifice permanents for +1/+1 counters: do it by hand (702.82a)`); };
  if (!instances.length || !ctx.behaviourOf) { byHand(''); return []; }
  const chars = charsFor(ctx.view, ctx.behaviourOf);
  const out: TableEvent[] = [];
  const gone = new Set<string>();
  for (const param of instances) {
    const m = param.match(/^(?:([A-Za-z]+) )?(\d+)$/);
    if (!m || !ctx.choose) { byHand(param); continue; }
    const quality = (m[1] ?? 'creature').toLowerCase();
    const n = Number(m[2]);
    const among = table.players.flatMap((p) => p.zones.battlefield).filter((x) => {
      if (x === iid || gone.has(x) || ctx.entering?.includes(x)) return false;
      const o = chars(x);
      return !!o && o.controller === me.controller && new RegExp(`\\b${quality}\\b`, 'i').test(o.typeLine);
    });
    if (!among.length) continue;
    const a = ctx.choose({ kind: 'choose_objects', seat: me.controller, among, min: 0, max: among.length, gives: 'sacrifice', none: 'Sacrifice nothing', text: `${table.players[me.controller]?.name}: devour ${param} — as ${name} enters, sacrifice which ${quality}s? It enters with ${n} +1/+1 counter${n === 1 ? '' : 's'} for each (702.82a)`, ask: askKey('devour', { x: param, card: name, n, kind: kindOf(quality, true) }) });
    const picks = [...new Set((Array.isArray(a) ? (a as string[]) : []).filter((x) => among.includes(x)))];
    if (!picks.length) continue;
    for (const x of picks) { gone.add(x); out.push({ type: 'move', seat: table.cards[x].owner, iids: [x], to: 'graveyard', sacrifice: true }); }
    out.push({ type: 'counter', seat: me.controller, iid, kind: '+1/+1', delta: n * picks.length });
  }
  return out;
}

/**
 * 702.136a riot: "This permanent enters with your choice of a +1/+1 counter or haste." Printed, or
 * given by a static ability that applies as it enters ("nontoken creatures you control have riot").
 * The choice is asked as it enters; the counter is part of entering, haste lasts while it stays.
 */
export function keywordEntryEvents(
  iid: string, me: { keywords?: string[]; controller: SeatId; typeLine: string },
  ctx: { view: EngineView; choose?: (q: Question) => Answer; notes: string[]; overlayOut?: OverlayEvent[]; behaviourOf?: BehaviourOf; /** Everything entering at the same time (none of it is on the battlefield yet). */ entering?: string[] },
): TableEvent[] {
  const devoured = devourEvents(iid, me, ctx);
  if (!(me.keywords ?? []).includes('riot')) return devoured;
  const { table } = ctx.view;
  // (A face-down creature — manifested, cloaked, cast for its morph — is named only as that: 708.2, no hidden card is told.)
  const name = publicName(table, iid, 'It');
  // 702.136b: each instance works separately: the printed ones, and one for each static ability that gives it.
  const card = table.cards[iid];
  const printed = ctx.behaviourOf && card && !card.faceDown ? (ctx.behaviourOf(defIdOf(card))?.faces[card.faceIndex]?.abilities ?? []).filter((x) => x.kind === 'keyword' && x.name.toLowerCase() === 'riot').length : 0;
  const given = ctx.behaviourOf ? liveStatics(ctx.view, ctx.behaviourOf).filter((s) => s.effect.kind === 'grant_all' && s.effect.keywords.some((k) => k.toLowerCase() === 'riot') && covers(s.effect.what, me as Parameters<typeof covers>[1], s) === true).length : 0;
  const times = Math.max(1, printed + given);
  if (!ctx.choose || !ctx.overlayOut) { ctx.notes.push(`${name}: riot${times > 1 ? ` (${times} times, 702.136b)` : ''} — it enters with your choice of a +1/+1 counter or haste${times > 1 ? ', chosen for each' : ''}: do it by hand (702.136a)`); return devoured; }
  let counters = 0, haste = false;
  // 614.17: a +1/+1 counter can't be put on it: it can't enter with one, so it gains haste, and nothing is asked.
  const barred = ctx.behaviourOf ? countersBarred(ctx.view, ctx.behaviourOf, iid, '+1/+1', { as: () => me as ObjInfo, ...(ctx.entering ? { entering: ctx.entering } : {}) }) : null;
  if (barred) { haste = true; ctx.notes.push(`${name} can't have +1/+1 counters put on it (${ruleSource(ctx.view, barred)})`); }
  for (let k = 1; k <= times && !barred; k++) {
    const a = ctx.choose({ kind: 'choose_option', seat: me.controller, options: ['A +1/+1 counter', 'Haste'], text: `${table.players[me.controller]?.name}: riot${times > 1 ? ` (${k} of ${times})` : ''} — ${name} enters with a +1/+1 counter or with haste? (702.136a)`, ask: askKey(times > 1 ? 'riotOf' : 'riot', { card: name, ...(times > 1 ? { k, of: times } : {}) }), optionAsks: [askKey('opt.plusCounter'), askKey('opt.haste')] });
    if (Number(a) === 1) haste = true; else counters++;
  }
  if (haste) ctx.overlayOut.push({ type: 'effect', effect: { kind: 'grant', iid, keywords: ['haste'], until: 'permanent', by: me.controller, turn: table.turn, source: iid } });
  return counters ? [...devoured, { type: 'counter', seat: me.controller, iid, kind: '+1/+1', delta: counters }] : devoured;
}

/**
 * A spell's behaviour with the triggered abilities of keywords a static ability gives it while it is
 * cast ("spells you cast with mana value 6 or greater have cascade", 702.85): the same trigger a
 * printed cascade gets, for the cast that is happening now. Also says which keywords the spell has.
 */
export function grantedSpellKeywords(
  view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, b: CardBehaviour | null, x = 0,
  /** What the cast knows about the spell (where it was cast from, whose mana paid) and the spells its controller cast earlier this turn. */
  spell: { info?: Partial<ObjInfo>; earlier?: ObjInfo[]; /** The part of the card being cast (a half, a back face, bestowed, prototyped). */ part?: SpellPart } = {},
): { behaviour: CardBehaviour | null; keywords: string[] } {
  const card = view.table.cards[iid];
  const def = card ? view.table.defs[defIdOf(card)] : undefined;
  const face = spell.part?.face ?? 0;
  const printed = (b?.faces[face]?.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [a.name.toLowerCase()] : []));
  if (!card || !def) return { behaviour: b, keywords: printed };
  const card0 = objInfo(view.table, iid);
  const base = card0 && spell.part ? { ...card0, ...partInfo(spell.part) } : card0;
  const xs = (base?.manaCost ?? '').match(/\{X\}/g)?.length ?? 0;
  const me = base ? { ...base, controller: seat, manaValue: (base.manaValue ?? defManaValue(def) ?? 0) + x * xs, ...(spell.info ?? {}) } : null;
  const given: string[] = [];
  if (me) for (const s of liveStatics(view, behaviourOf)) {
    if (s.effect.kind !== 'grant_all' || s.effect.what.noun !== 'spell' || !s.certain) continue;
    if (fitsObject({ ...s.effect.what, quantifier: 'a', noun: undefined, zone: undefined }, me, { controller: s.controller, sourceIid: s.sourceIid, ...(spell.earlier ? { earlierSpells: spell.earlier } : {}) }) === true) given.push(...s.effect.keywords.map((k) => k.toLowerCase()));
  }
  // "The next spell they cast this turn has cascade": on the player until this cast uses it up.
  // (702.85c: each instance of cascade triggers separately, so this one counts beside a printed one.)
  const once = (view.overlay.playerEffects ?? []).flatMap((pe) => (pe.seat === seat && pe.nextSpell ? pe.nextSpell.map((k) => k.toLowerCase()) : []));
  const extra = [...given.filter((k) => k === 'cascade'), ...once.filter((k) => k === 'cascade')]
    .map((): Ability => ({ kind: 'triggered', event: { on: 'cast', what: THIS, who: 'you' }, zone: 'stack', effects: [action('cascade', '702.85')] }));
  given.push(...once);
  if (!extra.length) return { behaviour: b, keywords: [...new Set([...printed, ...given])] };
  // (A spell cast face down has no name and shows nothing of its card, 708.4.)
  const name = card.faceDown ? publicName(view.table, iid) : def.name;
  const from: CardBehaviour = b ?? ({ oracleId: card.faceDown ? `facedown:${iid}` : card.defId, name, faces: [{ name, abilities: [] }], source: 'reader', version: 1, schema: 1 } as CardBehaviour);
  return { behaviour: { ...from, faces: from.faces.map((f, k) => (k === face ? { ...f, abilities: [...f.abilities, ...extra] } : f)) } as CardBehaviour, keywords: [...new Set([...printed, ...given])] };
}

// ─── Granted keywords ─────────────────────────────────────────────────────────

/** Could any of these keywords stand for abilities? (A quick no for the usual flying / haste.) */
const expandableMemo = new Map<string, boolean>();
const expandable = (kw: string) => {
  let hit = expandableMemo.get(kw);
  if (hit === undefined) { const k = kw.toLowerCase(); hit = Object.keys(KEYWORD_ABILITIES).some((n) => k === n || k.startsWith(`${n} `)) || /^equip \{/.test(k); expandableMemo.set(kw, hit); }
  return hit;
};

const grantedCache = new WeakMap<CardBehaviour, Map<string, CardBehaviour>>();

/**
 * A permanent's behaviour with the abilities of the keywords it was given (613.1f: "creatures you
 * control have exalted", an exalted counter, "gains prowess until end of turn"), appended after its
 * own so its own keep their numbers. The same object for the same card and keywords, so a trigger's
 * identity (once each turn) holds.
 */
export function withGrantedKeywords(view: EngineView, behaviourOf: BehaviourOf, iid: string, b: CardBehaviour | null): CardBehaviour | null {
  const c = view.table.cards[iid];
  if (!c) return b;
  const has = charsFor(view, behaviourOf)(iid)?.keywords ?? [];
  if (!has.some(expandable)) return b;
  // 708.2: a face-down permanent has no keyword of its card's: every one it has was given to it, on a card that says nothing.
  const def = c.faceDown ? undefined : view.table.defs[defIdOf(c)];
  const face: KeywordFace = c.faceDown ? { name: publicName(view.table, iid), typeLine: 'Creature', manaCost: null, manaValue: 0 } : { name: def?.name ?? '', typeLine: def?.faces?.[c.faceIndex]?.typeLine ?? def?.typeLine ?? '', manaCost: def?.manaCost ?? null, manaValue: defManaValue(def) ?? null };
  // A token's keywords are part of its definition, which nobody spelled out: all of them count as given.
  const printedFull = (c.faceDown ? [] : behaviourOf(defIdOf(c))?.faces[c.faceIndex]?.abilities ?? []).flatMap((a) => (a.kind === 'keyword' && a.param ? [`${a.name} ${a.param}`.toLowerCase()] : []));
  // (But a token's keywords with a number are spelled out already by rules/engine/tokens.ts: "crew 1", "afflict 1".)
  const extra = grantedKeywordAbilities(has, c.faceDown ? [] : c.defId.startsWith('token:') ? printedKeywords(view.table, behaviourOf, iid).filter((k) => /^[a-z]+ \d+$/.test(k)) : printedKeywords(view.table, behaviourOf, iid), face, printedFull);
  if (!extra.length) return b;
  const base: CardBehaviour = b ?? ({ oracleId: c.defId, name: face.name || 'a permanent', faces: [{ name: face.name, abilities: [] }], source: 'reader', version: 1, schema: 1 } as CardBehaviour);
  const key = `${c.faceIndex}|${has.filter(expandable).sort().join('|')}`;
  const byKey = grantedCache.get(base) ?? new Map<string, CardBehaviour>();
  grantedCache.set(base, byKey);
  let out = byKey.get(key);
  if (!out) {
    out = { ...base, faces: base.faces.map((f, k) => (k === (base.faces[c.faceIndex] ? c.faceIndex : 0) ? { ...f, abilities: [...f.abilities, ...extra] } : f)) } as CardBehaviour;
    byKey.set(key, out);
  }
  return out;
}

/**
 * A permanent's behaviour with everything it was given: the quoted abilities (rules/engine/statics.ts),
 * then the abilities of the keywords it was given ("Vehicles you control have crew 1"), in the order the
 * trigger detector uses. For activating: the index of a given ability is its place in this list.
 */
export function withAllGranted(view: EngineView, behaviourOf: BehaviourOf, iid: string, b: CardBehaviour | null): CardBehaviour | null {
  const quoted = withGrantedAbilities(view, behaviourOf, iid, b);
  return view.table.players.some((p) => p.zones.battlefield.includes(iid)) ? withGrantedKeywords(view, behaviourOf, iid, quoted) : quoted;
}

/**
 * Which permanents have other abilities now than their own face lists (613.1f): given ones, or none any more. Worked
 * out once per moment, for the trigger detector and for `abilitiesNow` (rules/engine/abilitiesNow.ts).
 */
export const giftsNow = oncePerMoment((view, behaviourOf) => {
  const { of: chars, plain } = computeChars(view, behaviourOf);
  // Quoted abilities other cards give it (613.1f): "creatures you control have 'Whenever this attacks, …'".
  const quoted = new Set<string>();
  for (const e of view.overlay.effects ?? []) if ((e.kind === 'grant' || e.kind === 'becomes') && e.abilities?.length) quoted.add(e.iid);
  // 707.9a: … and the ones a copy effect gave it ("except it has 'At the beginning of your upkeep, …'").
  for (const [iid, ex] of Object.entries(view.overlay.copyExceptions ?? {})) if (!view.table.cards[iid]?.faceDown && ex.abilities?.some((a) => a.kind !== 'keyword' && a.kind !== 'static')) quoted.add(iid);
  const granting = liveStatics(view, behaviourOf).filter((s) => (s.effect.kind === 'grant_all' || s.effect.kind === 'animate') && !!s.effect.abilities?.length);
  if (granting.length) {
    for (const p of view.table.players) for (const iid of p.zones.battlefield) {
      const o = chars(iid);
      if (o && granting.some((s) => (s.effect.kind === 'grant_all' || s.effect.kind === 'animate') && covers(s.effect.what, o, s) === true)) quoted.add(iid);
    }
  }
  // A permanent that lost all abilities (layer 6) has none of its own (rules/engine/statics.ts blanks them).
  const lost = (iid: string) => !!plain(iid)?.noAbilities;
  const expands = (iid: string) => { for (const k of plain(iid)?.keywords ?? []) if (expandable(k)) return true; return false; };
  return { quoted: (iid: string) => quoted.has(iid) || lost(iid), expands, changed: (iid: string) => quoted.has(iid) || lost(iid) || expands(iid), land: (iid: string) => /\bland\b/i.test(chars(iid)?.typeLine ?? '') };
}, (view) => rememberTable(view.table));

/** The trigger detector's listeners, each permanent with the abilities of the keywords it was given. */
export function grantedListeners(view: EngineView, behaviourOf: BehaviourOf, listeners: Listener[]): Listener[] {
  const gifts = giftsNow(view, behaviourOf);
  const given = gifts.changed;
  const both = (iid: string, b: CardBehaviour | null) => {
    // (708.2: never its card's own abilities while it is face down: `withGrantedAbilities` blanks them.)
    const withQuoted = gifts.quoted(iid) || view.table.cards[iid]?.faceDown ? withGrantedAbilities(view, behaviourOf, iid, b) : b;
    return gifts.expands(iid) ? withGrantedKeywords(view, behaviourOf, iid, withQuoted) : withQuoted;
  };
  const out = listeners.map((l) => {
    if (l.zone !== 'battlefield') return l;
    // "• Mardu — …": abilities of the side that wasn't chosen as it entered don't listen (blanked, numbers kept).
    const c = view.table.cards[l.iid];
    const face = l.behaviour?.faces[c?.faceIndex ?? 0];
    const sided = face?.abilities.some((a) => a.kind !== 'keyword' && a.kind !== 'spell' && a.kind !== 'unparsed' && a.chosen !== undefined && !choiceAllows(a, c));
    const own = sided && l.behaviour ? { ...l.behaviour, faces: l.behaviour.faces.map((f) => (f === face ? { ...f, abilities: f.abilities.map((a) => (a.kind !== 'keyword' && a.kind !== 'spell' && a.kind !== 'unparsed' && !choiceAllows(a, c) ? ({ kind: 'spell', effects: [] } as Ability) : a)) } : f)) } as CardBehaviour : l.behaviour;
    if (!given(l.iid)) return own === l.behaviour ? l : { ...l, behaviour: own };
    const b = both(l.iid, own);
    return b === l.behaviour ? l : { ...l, behaviour: b };
  });
  // A permanent with no abilities of its own (a vanilla creature, a token) that was given one.
  const listed = new Set(listeners.map((l) => l.iid));
  for (const p of view.table.players) for (const iid of p.zones.battlefield) {
    if (listed.has(iid) || !given(iid)) continue;
    const c = view.table.cards[iid];
    const b = c ? both(iid, behaviourOf(defIdOf(c))) : null;
    if (c && b) out.push({ iid, controller: c.controller, zone: 'battlefield', behaviour: b, attachedTo: c.attachedTo });
  }
  // 702.62a: a card in exile an effect gave suspend.
  for (const p of view.table.players) for (const iid of p.zones.exile) {
    const c = view.table.cards[iid];
    if (!c?.chosen?.suspend) continue;
    const b = behaviourOf(defIdOf(c)), name = publicName(view.table, iid);
    const base: CardBehaviour = b ?? ({ oracleId: c.defId, name, faces: [{ name, abilities: [] }], source: 'reader', version: 1, schema: 1 } as unknown as CardBehaviour);
    const k = out.findIndex((l) => l.iid === iid);
    const l: Listener = { iid, controller: c.owner, zone: 'exile', face: 0, behaviour: { ...base, faces: base.faces.map((f, n) => (n ? f : { ...f, abilities: [...f.abilities, ...whileSuspended()] })) } };
    if (k < 0) out.push(l); else out[k] = l;
  }
  return out;
}

// ─── Keyword triggers that need more than the effect vocabulary ───────────────

type KeywordEffect = Extract<Effect, { kind: 'keyword_action' }>;
const seatName = (h: KeywordHelpers, seat: SeatId) => h.table.players[seat]?.name ?? 'A player';
const cardName = (h: KeywordHelpers, iid: string) => publicName(h.table, iid, 'that card');

/**
 * Resolve a keyword ability's own action (the effects above that say `keyword_action`). True when
 * the name is one of ours (done, or left to the players with a plain note); false for any other name.
 */
export function keywordAbilityAction(e: KeywordEffect, i: number, h: KeywordHelpers): boolean {
  const fn = ACTIONS[e.name.toLowerCase()];
  if (!fn) return false;
  fn(e, i, h);
  return true;
}

/** "an Elf", "a creature", "a Faerie or Elemental": what champion exiles. */
function championSpec(param: string): ObjectSpec | null {
  const words = param.trim().replace(/^an? /i, '').split(/ or /i).map((w) => w.trim()).filter(Boolean);
  if (!words.length || words.some((w) => !/^[A-Za-z-]+$/.test(w))) return null;
  if (words.length === 1 && TYPE_WORDS.includes(words[0].toLowerCase())) return { quantifier: 'another', types: [words[0].toLowerCase()] };
  return { quantifier: 'another', subtypes: words.map(cap) };
}

const ACTIONS: Record<string, (e: KeywordEffect, i: number, h: KeywordHelpers) => void> = {
  // 702.72a: sacrifice it unless you exile another [object] you control; it comes back when this leaves.
  champion(e, _i, h) {
    const src = h.item.source.iid;
    const spec = championSpec(e.param ?? '');
    if (!src || h.zoneNow(src) !== 'battlefield') return;
    if (!spec) return h.manual(`champion ${e.param}: sacrifice it unless you exile another ${e.param} you control (it returns when this leaves the battlefield)`);
    const among = h.table.players.flatMap((p) => p.zones.battlefield).filter((x) => x !== src && h.zoneNow(x) === 'battlefield' && h.fits(x, { ...spec, controller: 'you' }, h.me));
    const a = among.length ? h.ask({ kind: 'choose_objects', seat: h.me, among, min: 0, max: 1, none: `Sacrifice ${cardName(h, src)}`, text: `${seatName(h, h.me)}: champion ${e.param} — exile which one? (It returns when ${cardName(h, src)} leaves the battlefield.)`, ask: askKey('champion', { x: e.param ?? '', card: cardName(h, src) }) }) : [];
    if (a === undefined) return h.manual(`champion ${e.param}: sacrifice it unless you exile another ${e.param} you control`);
    const pick = (a as string[]).find((x) => among.includes(x));
    if (!pick) { h.out.tableEvents.push({ type: 'move', seat: h.me, iids: [src], to: 'graveyard', sacrifice: true }); h.moved[src] = 'graveyard'; return; }
    h.moveEach([pick], 'exile');
    h.out.overlayEvents.push({ type: 'delayed_add', delayed: {
      id: `${h.item.id}:champion`, controller: h.me, source: src, sourceName: h.item.source.name,
      event: { on: 'leaves', what: { quantifier: 'this' } }, effects: [{ kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }],
      objects: [pick], turn: h.table.turn, ...(h.table.step ? { step: h.table.step } : {}),
    } });
  },
  // 702.24a: an age counter, then pay the cost once for each age counter or sacrifice it.
  'cumulative upkeep'(e, _i, h) {
    const src = h.item.source.iid;
    if (!src || h.zoneNow(src) !== 'battlefield') return;
    h.out.tableEvents.push({ type: 'counter', seat: h.me, iid: src, kind: 'age', delta: 1 });
    const n = h.countersNow(src, 'age');
    const cost = keywordCost({ kind: 'keyword', name: 'cumulative upkeep', param: e.param });
    // "Cumulative upkeep—Add {R}": the cost is adding that mana, once for each age counter (it empties as the step ends, 500.5).
    const adds = (e.param ?? '').trim().replace(/\.$/, '').match(/^add ((?:\{[WUBRGC]\})+)$/i);
    if (adds) {
      const made = Array.from({ length: n }, () => adds[1].toUpperCase().match(/\{[^}]+\}/g) ?? []).flat();
      const yes = h.ask({ kind: 'pay', seat: h.me, costs: `add ${made.join('')}`, text: `${seatName(h, h.me)}: cumulative upkeep — add ${made.join('')} for ${cardName(h, src)} (${n} age counter${n === 1 ? '' : 's'}), or sacrifice it (702.24a)`, ask: askKey('upkeepAdd', { mana: made.join(''), card: cardName(h, src), n }) });
      if (yes === undefined) return h.manual(`cumulative upkeep: add ${made.join('')} or sacrifice ${cardName(h, src)}`);
      if (yes === true) { (h.out.mana ??= []).push({ seat: h.me, effect: { kind: 'add_mana', produces: made } as never }); return; }
      h.out.tableEvents.push({ type: 'move', seat: h.me, iids: [src], to: 'graveyard', sacrifice: true });
      h.moved[src] = 'graveyard';
      return;
    }
    // The whole cost, once for each age counter: all of it is paid, or none (118.3).
    const text = (e.param ?? '').replace(/\.$/, '');
    const life = cost?.length === 1 && cost[0].kind === 'pay_life' && typeof cost[0].amount === 'number' ? cost[0].amount * n : null;
    // (No age counter could be put on it and it had none, 614.17: {0} may be paid.)
    const total: Cost[] = !n ? [{ kind: 'mana', mana: '{0}' }] : life !== null ? [{ kind: 'pay_life', amount: life }] : cost ? Array.from({ length: n }, () => cost).flat() : [{ kind: 'unparsed', text: n === 1 ? text : `${text}, ${n} times` }];
    const words = !n ? '{0}' : life !== null ? `${life} life` : n === 1 ? e.param ?? '' : cost ? `${e.param} ${n} times (${Array.from({ length: n }, () => e.param).join('')})` : `${text}, ${n} times`;
    const paid = h.payment(h.me, total, {
      costs: words, buys: { pay: false, words: `sacrifice ${cardName(h, src)}`, say: { do: 'sacrificed', name: cardName(h, src) } },
      text: `${seatName(h, h.me)}: cumulative upkeep — pay ${words} for ${cardName(h, src)} (${n} age counter${n === 1 ? '' : 's'}), or sacrifice it (702.24a)`,
      ask: askKey('upkeepPay', { cost: { en: words, costs: total.every((c) => c.kind === 'mana') ? [{ kind: 'mana', mana: total.map((c) => (c as { mana: string }).mana).join('') }] : total }, card: cardName(h, src), n }),
    });
    if (paid === undefined) return h.manual(`cumulative upkeep: pay ${words} or sacrifice ${cardName(h, src)}`);
    if (paid) return;
    h.out.tableEvents.push({ type: 'move', seat: h.me, iids: [src], to: 'graveyard', sacrifice: true });
    h.moved[src] = 'graveyard';
  },
  // 702.35a: "its owner may cast it by paying [cost] rather than paying its mana cost. If that player
  // doesn't, they put this card into their graveyard." One that left exile meanwhile is another card (400.7).
  madness(e, _i, h) {
    const src = h.item.source.iid;
    if (!src || h.zoneNow(src) !== 'exile') return;
    const paid = h.castPayment(h.me, src, { mana: e.param ?? '{0}', label: 'Madness', alt: 'madness' });
    if (paid === undefined) return h.manual(`madness: you may cast ${cardName(h, src)} for ${e.param}, else it goes to your graveyard`);
    if (paid) { (h.out.casts ??= []).push({ seat: h.me, iid: src, info: { alt: 'madness', from: 'exile', altCost: e.param }, pay: paid }); return; }
    h.out.tableEvents.push({ type: 'move', seat: h.me, iids: [src], to: 'graveyard' });
    h.moved[src] = 'graveyard';
  },
  // 702.94a: "you may cast it by paying [cost] rather than its mana cost": now, as this resolves (608.2g), so its card
  // type doesn't matter. One that left the hand meanwhile is another card (400.7).
  miracle(e, _i, h) {
    const src = h.item.source.iid;
    if (!src || !h.cardsIn(h.me, 'hand').includes(src)) return;
    const paid = h.castPayment(h.me, src, { mana: e.param ?? '{0}', label: 'Miracle', alt: 'miracle' });
    if (paid === undefined) return h.manual(`miracle: you may cast ${cardName(h, src)} for ${e.param}`);
    if (paid) (h.out.casts ??= []).push({ seat: h.me, iid: src, info: { alt: 'miracle', from: 'hand', altCost: e.param }, pay: paid });
  },
  // 702.176a: "remove a time counter from it."
  impending(_e, _i, h) {
    const src = h.item.source.iid;
    if (src && h.zoneNow(src) === 'battlefield' && h.countersNow(src, 'time') > 0) h.out.tableEvents.push({ type: 'counter', seat: h.me, iid: src, kind: 'time', delta: -1 });
  },
  // 702.151a: unattach this permanent (it is a creature again, 702.151b).
  unattach(_e, _i, h) {
    const src = h.item.source.iid;
    if (src && h.zoneNow(src) === 'battlefield' && h.table.cards[src]?.attachedTo) h.out.tableEvents.push({ type: 'attach', seat: h.me, iid: src, to: null });
  },
  // 702.84a: back from the graveyard with haste; exiled at the next end step.
  unearth(_e, _i, h) {
    const src = h.item.source.iid;
    if (!src || h.zoneNow(src) !== 'graveyard') return;
    h.moveEach([src], 'battlefield');
    h.out.overlayEvents.push({ type: 'effect', effect: { kind: 'grant', iid: src, keywords: ['haste'], until: 'permanent', by: h.me, turn: h.table.turn, source: src } });
    h.out.overlayEvents.push({ type: 'delayed_add', delayed: {
      id: `${h.item.id}:unearth`, controller: h.me, source: src, sourceName: h.item.source.name,
      event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }],
      // 400.7, 603.7c: about this permanent only: forgotten once it leaves the battlefield, even if the card comes back.
      objects: [src], tracked: [src], turn: h.table.turn, ...(h.table.step ? { step: h.table.step } : {}),
    } });
    // "If it would leave the battlefield, exile it instead of putting it anywhere else" (rules/engine/replace.ts).
    h.out.overlayEvents.push({ type: 'effect', effect: { kind: 'exile_if_leaves', iid: src, until: 'permanent', by: h.me, turn: h.table.turn, source: src } });
  },
  // 702.123a: "you may put N +1/+1 counters on it. If you don't, create N 1/1 colorless Servo artifact creature tokens."
  fabricate(e, _i, h) {
    const n = Number(e.param ?? 1);
    const src = h.item.source.iid;
    const here = !!src && h.zoneNow(src) === 'battlefield';
    // 608.2d: counters that can't be put can't be chosen: the Servos.
    const barred = here ? h.ctx.rules?.countersBarred?.(src!, '+1/+1') : null;
    if (barred) h.say(`${cardName(h, src!)} can't have +1/+1 counters put on it (${barred})`);
    const a = here && !barred ? h.ask({ kind: 'choose_option', seat: h.me, options: [`Put ${n} +1/+1 counter${n === 1 ? '' : 's'} on ${cardName(h, src!)}`, `Create ${n} 1/1 Servo${n === 1 ? '' : 's'}`], text: `${seatName(h, h.me)}: fabricate ${n} (702.123a)`, ask: askKey('fabricate', { x: n }), optionAsks: [askKey('opt.countersOn', { n, card: cardName(h, src!) }), askKey('opt.servos', { n })] }) : 1;
    if (a === undefined) return h.manual(`fabricate ${n}: put ${n} +1/+1 counters on it, or create ${n} 1/1 colorless Servo artifact creature tokens`);
    if (a === 0 && here) h.out.tableEvents.push({ type: 'counter', seat: h.me, iid: src!, kind: '+1/+1', delta: n });
    else h.mintTokens(h.me, customTokenDef({ name: SERVO.name, power: '1', toughness: '1', colors: [], typeLine: 'Token Artifact Creature — Servo' }), n);
  },
  // 702.92a: the Germ, then this attached to it (one step: state-based actions look only once it is attached, 704.4).
  // The Equipment gone by then: the Germ is created all the same.
  'living weapon'(_e, _i, h) {
    const src = h.item.source.iid;
    const [germ] = h.mintTokens(h.me, customTokenDef({ name: 'Phyrexian Germ', power: '0', toughness: '0', colors: ['B'], typeLine: 'Token Creature — Phyrexian Germ' }), 1);
    if (germ && src && h.zoneNow(src) === 'battlefield') h.out.tableEvents.push({ type: 'attach', seat: h.me, iid: src, to: germ });
  },
  // 702.116a: "for each opponent other than defending player, you may create a token that's a copy of this
  // creature that's tapped and attacking that player or a planeswalker they control. If one or more tokens
  // are created this way, exile the tokens at end of combat."
  myriad(_e, _i, h) {
    const src = h.item.source.iid;
    const card = src ? h.table.cards[src] : undefined;
    const combat = h.ctx.overlay?.combat;
    const defender = h.item.context?.player;
    if (!src || !card || !combat || defender === undefined) return h.manual('myriad: for each other opponent, you may create a token copy of it tapped and attacking them; exile the tokens at end of combat');
    const others = h.table.players.filter((p) => !p.lost && p.seat !== h.me && p.seat !== defender).map((p) => p.seat);
    const def = h.table.defs[defIdOf(card)];
    const made: string[] = [];
    let attackers = combat.attackers;
    for (const seat of others) {
      // "that player or a planeswalker they control": asked when they have one.
      const walkers = h.table.players.flatMap((p) => p.zones.battlefield).filter((x) => h.table.cards[x]?.controller === seat && /\bplaneswalker\b/i.test(h.ctx.charsOf?.(x)?.typeLine ?? h.table.defs[h.table.cards[x].defId]?.typeLine ?? ''));
      const options = [`A copy attacking ${seatName(h, seat)}`, ...walkers.map((x) => `A copy attacking ${cardName(h, x)}`), 'No copy'];
      const a = h.ask({ kind: 'choose_option', seat: h.me, options, text: `${seatName(h, h.me)}: myriad — create a token copy of ${cardName(h, src)} attacking ${seatName(h, seat)}? (702.116a)`, ask: askKey('myriad', { card: cardName(h, src), whom: seatName(h, seat) }) });
      if (a === undefined) return h.manual('myriad: for each other opponent, you may create a token copy of it tapped and attacking them; exile the tokens at end of combat');
      const k = Number(a);
      if (k >= options.length - 1) continue;
      const [iid] = h.mintTokens(h.me, def, 1);
      h.out.tableEvents.push({ type: 'tap', seat: h.me, iids: [iid], tapped: true, enters: true });
      // 508.4: it enters attacking; it never "attacked" (no attack triggers).
      attackers = [...attackers, { iid, defender: seat, ...(k > 0 ? { planeswalker: walkers[k - 1] } : {}), blockedBy: [], blocked: false }];
      made.push(iid);
    }
    if (!made.length) return;
    h.out.overlayEvents.push({ type: 'combat', combat: { ...combat, attackers } });
    h.out.overlayEvents.push({ type: 'delayed_add', delayed: {
      id: `${h.item.id}:myriad`, controller: h.me, source: src, sourceName: h.item.source.name,
      event: { on: 'step', step: 'end_combat', whose: 'each' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }],
      objects: made, turn: h.table.turn, ...(h.table.step ? { step: h.table.step } : {}),
    } });
  },
};
